/**
 * Where a community's payers have been booked before — what the rule forms hold a
 * new rule against ("this payer was already booked to another apartment").
 *
 * Neither file of a conversion says it alone: the preview has the transfer's text
 * with the payer, but only what the app recognised before the user's review; the
 * accounting file has the final account, but only the transfer's title. Both list
 * the incomes in statement order, so the two are laid side by side. The accounting
 * file puts the unrecognised rows first, each with its number among the incomes
 * ("NIEROZPOZNANE #n"), and the booked ones after them in order.
 *
 * A pair of files that does not agree on every income's count and amount is not
 * used at all: a shifted pairing would say of one payer what is true of another.
 */

import type { ApartmentMappingTarget } from './types';
import { phraseNeedle } from './apartment-mapping';
import { parseAccountingIncomes } from './rule-seed';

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

interface PreviewIncome {
  /** NaN in a PKO SA preview written before 2026-12: it printed "undefined". */
  amount: number;
  text: string;
}

/** The incomes of a preview file, in its order. */
export function parsePreviewIncomes(preview: string): PreviewIncome[] {
  const incomes = preview.replace(/\r\n/g, '\n').split(/^=== WYDATKI \(EXPENSES\) ===$/m)[0];
  const blocks = incomes.split(/^━{20,}\n#\d+\n━{20,}$/m).slice(1);
  return blocks.map((block) => {
    const statement = block.split(/^🔍/m)[0];
    const amount = /^\s*Amount:\s*(\S.*)$/m.exec(statement)?.[1] ?? '';
    const from = statement.search(/^\s*Description\b/m);
    const text = (from < 0 ? '' : statement.slice(from))
      // Our own side of the transfer (Bank Pocztowy), not the payer's.
      .split(/^\s*Account Owner:/m)[0]
      .split('\n')
      .filter((line) => !/^\s*(?:IBAN|Account):/.test(line))
      .map((line) => line.replace(/^\s*(?:Description(?: \((?:base|optional)\))?|Counterparty):/, '').trim())
      .filter((line) => line && line !== '(empty)')
      .join(' ');
    return { amount: amountOf(amount), text };
  });
}

/** Whether the two files speak of the same payment: by amount, or by title where the preview has none. */
function samePayment(row: { amount: string; title: string }, income: PreviewIncome): boolean {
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
  const incomes = parsePreviewIncomes(preview);
  const booked = parseAccountingIncomes(accounting);
  if (incomes.length === 0 || incomes.length !== booked.length) return null;

  const byPosition: Array<(typeof booked)[number] | undefined> = new Array(incomes.length).fill(undefined);
  for (const row of booked) {
    if (row.incomeNo === null) continue;
    const at = row.incomeNo - 1;
    if (at < 0 || at >= incomes.length || byPosition[at]) return null;
    byPosition[at] = row;
  }
  const inOrder = booked.filter((row) => row.incomeNo === null);
  for (let at = 0; at < byPosition.length; at++) byPosition[at] ??= inOrder.shift();

  const out: PastBooking[] = [];
  for (const [at, income] of incomes.entries()) {
    const row = byPosition[at];
    if (!row || !samePayment(row, income)) return null;
    const apartment = row.account ? apartmentOf(row.account) : null;
    const month = monthOf(row.date);
    if (row.account && apartment && month && income.text) {
      out.push({ text: income.text, account: row.account, apartment, month, payment: `${row.date}|${row.amount}|${row.title}` });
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
