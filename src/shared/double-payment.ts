/**
 * An expense that looks like a second payment of an invoice paid already.
 *
 * It happens when an invoice goes out by an ordinary transfer and the supplier also
 * collects it by direct debit, or when one invoice is ordered twice. Both payments are
 * real and both have to be booked — so this never holds a booking back or changes an
 * account. It only tells the user, while the money can still be claimed back.
 *
 * Both sides are read from the preview files (the statement being converted and the
 * community's earlier ones), so a payment looks the same whichever bank it came from.
 *
 * Two payments of one amount to one payee are common and mostly right: a monthly fee,
 * two lifts under two invoices. What tells them apart is the title:
 *  - the same invoice number in both        → a double payment, up to 62 days apart;
 *  - different numbers or different months  → two invoices, never reported;
 *  - no number to compare in one of them (a direct debit quotes only the contract)
 *                                           → reported when less than two weeks apart.
 */

import { foldText } from './text';

/** An expense as a preview file shows it. */
export interface PaidExpense {
  /** `YYYY-MM-DD`; null when the preview does not say. */
  date: string | null;
  /** Always positive; NaN in a PKO SA preview written before 16.0.0. */
  amount: number;
  title: string;
  payee: string;
  /** The payee's bank account, digits only. */
  payeeAccount: string;
  /** The contractor symbol the app matched, before the user's review. */
  contractorAccount: string | null;
}

/** What the review card says about the other payment. */
export interface DoublePayment {
  date: string;
  title: string;
  payee: string;
  /** Both titles carry the same invoice number; otherwise only the payee, the amount and the days agree. */
  sameInvoice: boolean;
}

/** How far apart two payments of one invoice are looked for. */
export const SAME_INVOICE_DAYS = 62;
/** The same when no number can be compared: short of the two weeks a regular payment may come after. */
export const NO_NUMBER_DAYS = 13;

const DAY_MS = 24 * 60 * 60 * 1000;

/** "260909", "2026-09-09", "9.09.2026", "09/09/2026" → "2026-09-09". */
function isoDate(raw: string): string | null {
  const text = raw.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const short = /^(\d{2})(\d{2})(\d{2})$/.exec(text);
  if (short) return `20${short[1]}-${short[2]}-${short[3]}`;
  const long = /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  if (long) return `${long[1]}-${long[2]}-${long[3]}`;
  const local = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(text);
  return local ? `${local[3]}-${local[2].padStart(2, '0')}-${local[1].padStart(2, '0')}` : null;
}

/** The expenses of a preview file, in its order. */
export function parsePreviewExpenses(preview: string): PaidExpense[] {
  const expenses = preview.replace(/\r\n/g, '\n').split(/^=== WYDATKI \(EXPENSES\) ===$/m)[1];
  if (expenses === undefined) return [];
  return expenses.split(/^━{20,}\n#\d+\n━{20,}$/m).slice(1).map((block) => {
    const statement = block.split(/^(?:💼|📊)/mu)[0];
    const field = (name: string) => new RegExp(`^\\s*(?:${name}):[ \\t]*(\\S.*)$`, 'm').exec(statement)?.[1].trim() ?? '';
    /** The lines under a heading, or the rest of its own line (PKO SA), up to the next field. */
    const section = (name: string) =>
      (new RegExp(`^\\s*${name}:([\\s\\S]*?)(?=^\\s*(?:Description \\(optional\\)|Counterparty|IBAN|Account|Account Owner):|$(?![\\s\\S]))`, 'm')
        .exec(statement)?.[1] ?? '')
        .split('\n').map((line) => line.trim()).filter((line) => line && line !== '(empty)').join(' ');
    const amount = field('Amount').replace(/[^\d.,]/g, '').replace(',', '.');
    return {
      date: isoDate(field('Booking Date|Execution Date|Value Date|Date')),
      amount: /\d/.test(amount) ? Number(amount) : NaN,
      title: section('Description(?: \\(base\\))?'),
      payee: section('Counterparty') || section('Description \\(optional\\)'),
      payeeAccount: field('IBAN|Account').replace(/\D/g, ''),
      contractorAccount: /^\s*Contractor Account:\s*(\d+-\S+)/m.exec(block)?.[1] ?? null,
    };
  });
}

/** The numbers that tell one invoice from another, read from a title the bank may have broken with spaces. */
interface InvoiceMarks {
  /** National e-invoice numbers: one invoice each. */
  ksef: Set<string>;
  /** "88/2026", "08/2026", "1/8/2026", "26M08": invoice numbers and months, without leading zeros. */
  dated: Set<string>;
  /** A long number right after "FV", "NRR"…: the supplier's own invoice number, digits only. */
  named: Set<string>;
  /** Letters and digits of the whole title. */
  all: string;
}

/** Without its two check characters when the bank cut the title there. */
const KSEF = /(\d{10})-?(20\d{6})-?([0-9A-F]{12})(?:-?[0-9A-F]{1,2})?/g;

function invoiceMarks(title: string): InvoiceMarks {
  let text = foldText(title).toUpperCase().replace(/\s+/g, '');
  const ksef = new Set<string>();
  text = text.replace(KSEF, (_, nip: string, day: string, id: string) => {
    ksef.add(`${nip}${day}${id}`);
    return '|';
  });
  text = text
    // The contractor's symbol the office's program adds ("20100005____"), which otherwise
    // runs into the number before it.
    .replace(/201\d{5,6}(?=_{2,}|\/NIP|$)/g, '|')
    .replace(/_{2,}/g, '|')
    .replace(/\/?(?:NIP|IDC|IDP|VAT)\/?[\d,.-]+/g, '|');

  const dated = new Set<string>();
  // A tax transfer's period ("26M08", "26K03"), read before the spaces are gone: it stands
  // right after the taxpayer's number.
  for (const [period] of title.toUpperCase().matchAll(/(?<![A-Z\d])\d\d[MKR]\d\d(?![A-Z\d])/g)) dated.add(period);
  const year = /^(?:20)?2\d$/;
  for (const [number] of text.matchAll(/\d+(?:[/._]\d+)+(?:\/[A-Z](?![A-Z]))?/g)) {
    const parts = number.split(/[/._]/).map((part) => part.replace(/^0+(?=\d)/, ''));
    if (parts.some((part) => year.test(part))) dated.add(parts.map((part) => part.replace(/^20(?=\d\d$)/, '')).join('/'));
  }
  // "082026" — a month without the slash.
  for (const [, month, y] of text.matchAll(/(?<![\d/._])(0[1-9]|1[0-2])20(2\d)(?![\d/._])/g)) dated.add(`${Number(month)}/${y}`);

  const named = new Set<string>();
  for (const [, number] of text.matchAll(/(?:FVS?|FA|FS|FAKTUR[AY]|NRR)(?:NR|NO)?[.:/-]?(\d{6,}(?:[/._-]\d+)*)/g)) {
    named.add(number.replace(/\D/g, ''));
  }
  return { ksef, dated, named, all: text.replace(/[^A-Z0-9]/g, '') };
}

/** An invoice that reached the e-invoice system after `date` is not the one paid that day. */
function issuedAfter(marks: InvoiceMarks, date: string): boolean {
  return marks.ksef.size > 0 && [...marks.ksef].every((number) => number.slice(10, 18) > date.replace(/-/g, ''));
}

type Verdict = 'same' | 'different' | 'unknown';

/** Two sets of numbers: any shared and nothing left over on both sides is the same invoice. */
function compareSets(a: ReadonlySet<string>, b: ReadonlySet<string>): Verdict {
  if (a.size === 0 || b.size === 0) return 'unknown';
  const shared = [...a].filter((mark) => b.has(mark)).length;
  if (shared === 0) return 'different';
  return shared < a.size && shared < b.size ? 'different' : 'same';
}

function sameInvoice(a: InvoiceMarks, b: InvoiceMarks): Verdict {
  const ksef = compareSets(a.ksef, b.ksef);
  if (ksef !== 'unknown') return ksef;
  // An invoice number of one side anywhere in the other: a direct debit prints it bare.
  if ([...a.named].some((n) => b.all.includes(n)) || [...b.named].some((n) => a.all.includes(n))) return 'same';
  const dated = compareSets(a.dated, b.dated);
  if (dated !== 'unknown') return dated;
  return compareSets(a.named, b.named);
}

/** Not an invoice: deposits, overnight placements, transfers between the community's accounts, loan instalments. */
const OWN_MONEY_ACCOUNT = /^(?:13\d|140|404)-/;
const OWN_MONEY_TEXT = /\blokat|\bovernight\b|\bprzelew wlasny\b|\b(?:rata|splata) (?:kapitalu|kredytu|odsetek)/;
const COMMUNITY_NAME = /^\s*(?:wspolnota|wsp\.? ?miesz|wm\b)/;

function ownMoney(payment: PaidExpense): boolean {
  return (payment.contractorAccount !== null && OWN_MONEY_ACCOUNT.test(payment.contractorAccount))
    || OWN_MONEY_TEXT.test(foldText(payment.title))
    || COMMUNITY_NAME.test(foldText(payment.payee));
}

const nameKey = (payee: string): string => foldText(payee).replace(/[^a-z0-9]/g, '').slice(0, 12);

function samePayee(a: PaidExpense, b: PaidExpense): boolean {
  if (a.payeeAccount && a.payeeAccount === b.payeeAccount) return true;
  // One supplier often has an account per invoice or per customer; only the contractor
  // or the name shows it is the same one. 240-4 and the like are shared by many payees.
  if (a.contractorAccount && a.contractorAccount === b.contractorAccount && a.contractorAccount.startsWith('201-')) return true;
  const key = nameKey(a.payee);
  return key.length >= 6 && key === nameKey(b.payee);
}

const daysBetween = (a: string, b: string): number => Math.abs(Date.parse(a) - Date.parse(b)) / DAY_MS;

/**
 * For each expense of a statement, the payment it seems to repeat — an earlier one of
 * the community, or an earlier line of the same statement. Null for all the others.
 *
 * `earlier` may hold the same operations again (a statement converted twice, or one that
 * shares days with this one). Such a copy has the same date, so a payment of the same day
 * counts only within the statement itself.
 */
export function findDoublePayments(
  statement: ReadonlyArray<PaidExpense>,
  earlier: ReadonlyArray<PaidExpense>,
): Array<DoublePayment | null> {
  const marks = new Map<PaidExpense, InvoiceMarks>();
  const marksOf = (payment: PaidExpense) => {
    const known = marks.get(payment) ?? invoiceMarks(payment.title);
    marks.set(payment, known);
    return known;
  };

  return statement.map((payment, at) => {
    const { date, amount } = payment;
    if (!date || !(amount > 0) || ownMoney(payment)) return null;
    let found: (DoublePayment & { days: number }) | null = null;
    const consider = (other: PaidExpense) => {
      if (!other.date || !(Math.abs(other.amount - amount) < 0.005) || other.date > date) return;
      const days = daysBetween(date, other.date);
      if (days > SAME_INVOICE_DAYS || !samePayee(payment, other) || ownMoney(other)) return;
      const verdict = sameInvoice(marksOf(payment), marksOf(other));
      if (verdict === 'different' || (verdict === 'unknown' && (days > NO_NUMBER_DAYS || issuedAfter(marksOf(payment), other.date)))) return;
      const same = verdict === 'same';
      if (found && (found.sameInvoice !== same ? found.sameInvoice : found.days <= days)) return;
      found = { date: other.date, title: other.title, payee: other.payee, sameInvoice: same, days };
    };
    statement.forEach((other, i) => {
      // The later one of a pair is reported; on one day, the one further down.
      if (i !== at && (other.date !== date || i < at)) consider(other);
    });
    for (const other of earlier) if (other.date !== date) consider(other);
    if (!found) return null;
    const { days: _days, ...result } = found as DoublePayment & { days: number };
    return result;
  });
}
