/**
 * Where a community's payments have been booked before — what the rule forms hold a
 * new rule against ("this payer was already booked to another apartment"), and what
 * the review screen offers as the previous choice (previous-choice.ts).
 *
 * Neither file of a conversion says it alone: the preview has the transfer's text
 * with the payer, but only what the app recognised before the user's review; the
 * accounting file has the final account, but only the transfer's title. Both list
 * the incomes in statement order, so the two are laid side by side; the expenses
 * likewise, on their own. The accounting file puts the unrecognised rows first, each
 * with its number on its side ("NIEROZPOZNANE #n"), and the booked ones after them
 * in order.
 *
 * A pair of files that does not agree on the count and on every amount is not used
 * at all: a shifted pairing would say of one payer what is true of another.
 */

import type { ApartmentMappingTarget } from './types';
import { loanPartOf, type LoanPart } from './loan-instalment';
import { phraseNeedle } from './apartment-mapping';
import { normalizeRecipientAccount } from './recipient-account';
import { parseAccountingExpenses, parseAccountingIncomes } from './rule-seed';

/** One past payment: what the transfer said, and where it was finally booked. */
export interface PastBooking {
  /** The transfer's title and payer, as the preview shows them. */
  text: string;
  account: string;
  /** The apartment of that account ("204-000022" → "22"). */
  apartment: string;
  /** The payment's month (`YYYY-MM`). */
  month: string;
  /** Tells the same payment in a repeated conversion: date, amount and title. */
  payment: string;
}

/** One past expense: who was paid, and the account it was finally booked to. */
export interface PastExpense {
  /** The transfer's title and recipient, as the preview shows them. */
  text: string;
  /** The recipient's bank account (26 digits), where the bank's file has one. */
  recipient: string | null;
  /** The contractor's accounting symbol the expense was booked to. */
  account: string;
  /** The part of a loan instalment it was; the titles of the two look alike and go to different accounts. */
  loanPart?: LoanPart;
  month: string;
  payment: string;
}

/** Both sides of a community's past conversions. */
export interface PastPayments {
  incomes: PastBooking[];
  expenses: PastExpense[];
}

/** A payer's past bookings to one apartment that a rule would not book to. */
export interface OtherApartment {
  apartment: string;
  account: string;
  count: number;
  /** The newest payment's month (`YYYY-MM`). */
  lastMonth: string;
}

/** "22", "022", "17a" → "22", "22", "17A" — how an apartment number compares. */
export function apartmentKey(value: string): string {
  return value.trim().toUpperCase().replace(/^0+(?=\w)/, '');
}

/** Text as it compares across files: case, Polish marks and spacing aside. */
const squeeze = (text: string): string => phraseNeedle(text).replace(/\s+/g, '');

/** Letters and digits only. */
const lettersOf = (text: string): string => phraseNeedle(text).replace(/[^a-z0-9]+/g, '');

/** "1 234,50", "+1234.5 PLN" → 1234.5; NaN when there is no number. */
const amountOf = (raw: string): number => {
  const digits = raw.replace(/[^\d.,-]/g, '').replace(',', '.');
  return /\d/.test(digits) ? Number(digits) : NaN;
};

/** How much of the accounting title has to stand in the preview when there is no amount to compare. */
const TITLE_HEAD = 15;

interface PreviewRow {
  /** NaN in a PKO SA preview written before 2026-12: it printed "undefined". */
  amount: number;
  text: string;
  /** The other side's bank account, where the preview has a whole one. */
  recipient: string | null;
}

const EXPENSES_HEADING = /^=== WYDATKI \(EXPENSES\) ===$/m;

/** The numbered blocks of one half of a preview; `verdict` opens what the app added to the bank's data. */
function previewRows(section: string, verdict: RegExp): PreviewRow[] {
  const blocks = section.split(/^━{20,}\n#\d+\n━{20,}$/m).slice(1);
  return blocks.map((block) => {
    const statement = block.split(verdict)[0];
    const amount = /^\s*Amount:\s*(\S.*)$/m.exec(statement)?.[1] ?? '';
    const recipient = normalizeRecipientAccount(/^\s*(?:IBAN|Account):\s*(\S.*)$/m.exec(statement)?.[1]);
    const from = statement.search(/^\s*Description\b/m);
    const text = (from < 0 ? '' : statement.slice(from))
      // Our own side of the transfer (Bank Pocztowy), not the payer's.
      .split(/^\s*Account Owner:/m)[0]
      .split('\n')
      .filter((line) => !/^\s*(?:IBAN|Account):/.test(line))
      .map((line) => line.replace(/^\s*(?:Description(?: \((?:base|optional)\))?|Counterparty):/, '').trim())
      .filter((line) => line && line !== '(empty)')
      .join(' ');
    return { amount: amountOf(amount), text, recipient };
  });
}

/** The incomes of a preview file, in its order. */
export function parsePreviewIncomes(preview: string): PreviewRow[] {
  return previewRows(preview.replace(/\r\n/g, '\n').split(EXPENSES_HEADING)[0], /^🔍/m);
}

/** The expenses of a preview file, in its order. */
export function parsePreviewExpenses(preview: string): PreviewRow[] {
  return previewRows(preview.replace(/\r\n/g, '\n').split(EXPENSES_HEADING)[1] ?? '', /^💼/m);
}

/** Whether the two files speak of the same payment: by amount, or by title where the preview has none. */
function samePayment(row: { amount: string; title: string }, income: PreviewRow): boolean {
  if (Number.isNaN(income.amount)) {
    // The accounting file drops some punctuation ("A + B" is "A B" there).
    const head = lettersOf(row.title).slice(0, TITLE_HEAD);
    return head.length > 0 && lettersOf(income.text).includes(head);
  }
  return Math.abs(Math.abs(amountOf(row.amount)) - Math.abs(income.amount)) < 0.005;
}

/** "5.03.2026", "05/03/2026", "2026-03-05" → "2026-03". */
function monthOf(date: string): string | null {
  const iso = /^(\d{4})-(\d{2})-\d{2}$/.exec(date.trim());
  if (iso) return `${iso[1]}-${iso[2]}`;
  const local = /^\d{1,2}[./](\d{1,2})[./](\d{4})$/.exec(date.trim());
  return local ? `${local[2]}-${local[1].padStart(2, '0')}` : null;
}

/** A row of the accounting file, whichever side it is on. */
interface AccountingRow {
  date: string;
  title: string;
  amount: string;
  account: string | null;
}

/**
 * The two files laid side by side, row by row — or null when they do not match.
 * `numberOf` is an unrecognised row's own number; the others follow in order.
 */
function paired<Row extends AccountingRow>(
  previewed: PreviewRow[],
  booked: Row[],
  numberOf: (row: Row) => number | null,
): Array<{ preview: PreviewRow; row: Row }> | null {
  if (previewed.length === 0 || previewed.length !== booked.length) return null;
  const byPosition: Array<Row | undefined> = new Array(previewed.length).fill(undefined);
  for (const row of booked) {
    const number = numberOf(row);
    if (number === null) continue;
    const at = number - 1;
    if (at < 0 || at >= previewed.length || byPosition[at]) return null;
    byPosition[at] = row;
  }
  const inOrder = booked.filter((row) => numberOf(row) === null);
  const out: Array<{ preview: PreviewRow; row: Row }> = [];
  for (const [at, preview] of previewed.entries()) {
    const row = byPosition[at] ?? inOrder.shift();
    if (!row || !samePayment(row, preview)) return null;
    out.push({ preview, row });
  }
  return out;
}

const paymentKey = (row: AccountingRow): string => `${row.date}|${row.amount}|${row.title}`;

/**
 * The bookings of one conversion, from its preview and its accounting file; null
 * when the two do not match income by income. `apartmentOf` names the apartment of
 * an account, null for an account that is no apartment's (235-1, other income).
 */
export function pastBookings(
  preview: string,
  accounting: string,
  apartmentOf: (account: string) => string | null,
): PastBooking[] | null {
  const pairs = paired(parsePreviewIncomes(preview), parseAccountingIncomes(accounting), (row) => row.incomeNo);
  if (!pairs) return null;
  const out: PastBooking[] = [];
  for (const { preview: income, row } of pairs) {
    const apartment = row.account ? apartmentOf(row.account) : null;
    const month = monthOf(row.date);
    if (row.account && apartment && month && income.text) {
      out.push({ text: income.text, account: row.account, apartment, month, payment: paymentKey(row) });
    }
  }
  return out;
}

/** The booked expenses of one conversion; null when its two files do not match expense by expense. */
export function pastExpenses(preview: string, accounting: string): PastExpense[] | null {
  const pairs = paired(parsePreviewExpenses(preview), parseAccountingExpenses(accounting), (row) => row.expenseNo);
  if (!pairs) return null;
  const out: PastExpense[] = [];
  for (const { preview: expense, row } of pairs) {
    const month = monthOf(row.date);
    if (row.account && month && expense.text) {
      const loanPart = loanPartOf(expense.text, amountOf(row.amount));
      out.push({
        text: expense.text, recipient: expense.recipient, account: row.account, month, payment: paymentKey(row),
        ...(loanPart ? { loanPart } : {}),
      });
    }
  }
  return out;
}

/**
 * The apartments the payments a phrase fits were booked to, other than the rule's
 * own — most payments first.
 */
export function bookedElsewhere(
  phrase: string,
  targets: ReadonlyArray<ApartmentMappingTarget>,
  history: ReadonlyArray<PastBooking>,
): OtherApartment[] {
  const needle = squeeze(phrase);
  if (!needle) return [];
  const own = new Set(
    targets.flatMap((target) => [
      apartmentKey(target.apartmentNumber),
      ...(target.kontoLokalu ? [apartmentKey(target.kontoLokalu.trim().replace(/^\d+-/, ''))] : []),
    ]),
  );
  const found = new Map<string, OtherApartment>();
  for (const { text, account, apartment, month } of history) {
    if (own.has(apartment) || !squeeze(text).includes(needle)) continue;
    const entry = found.get(apartment);
    if (!entry) found.set(apartment, { apartment, account, count: 1, lastMonth: month });
    else {
      entry.count += 1;
      if (month > entry.lastMonth) entry.lastMonth = month;
    }
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.apartment.localeCompare(b.apartment, 'pl', { numeric: true }));
}
