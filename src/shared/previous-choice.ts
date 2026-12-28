/**
 * "Poprzednio wybrano": where the same payer or recipient was booked last time, for a
 * row nothing else decided. A hint with one click behind it — never applied by itself,
 * and it ranks below every rule, name and guard.
 *
 * It is quiet rather than wrong: when the past choices for the same payment disagree
 * there is nothing to offer, and a refund is never offered one (the last refund went
 * to another person's account).
 */

import { phraseNeedle } from './apartment-mapping';
import type { LoanPart } from './loan-instalment';
import type { PastBooking, PastExpense } from './payer-history';
import { normalizeRecipientAccount } from './recipient-account';

export interface PreviousChoice {
  /** The accounting symbol the payment was booked to. */
  account: string;
  /** Incomes only: the apartment of that account. */
  apartment?: string;
  /** The newest such booking's month (`YYYY-MM`). */
  month: string;
  /** How many past payments were booked there. */
  count: number;
  /** Every past payment of this payer or recipient went to this account, whatever its title. */
  unanimous: boolean;
}

/** Words of a transfer that repeat every month: no numbers, no month names, nothing under three letters. */
const MONTHS = /^(?:stycz|lut(?:y|ego)$|mar(?:zec|ca)$|kwie(?:cien|tnia)|maja?$|czerw(?:iec|ca)|lip(?:iec|ca)$|sierp|wrzes|pazdz|listopad|grud)/;
const PAPERWORK = new Set(['faktura', 'faktury', 'fvs', 'nip', 'idc', 'txt', 'inv', 'vat', 'przelew', 'pln', 'warszawa']);

/** The words of past payments: every row of a statement is held against the same few thousand. */
const pastWords = new WeakMap<object, Set<string>>();
function wordsOfPast(past: { text: string }): Set<string> {
  let words = pastWords.get(past);
  if (!words) {
    words = wordsOf(past.text);
    pastWords.set(past, words);
  }
  return words;
}

function wordsOf(text: string): Set<string> {
  return new Set(
    phraseNeedle(text)
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length >= 3 && !/\d/.test(word) && !MONTHS.test(word) && !PAPERWORK.has(word)),
  );
}

/** Shared words over all words of the two texts, 0–1. */
function likeness(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared++;
  return shared / (a.size + b.size - shared);
}

/** From here on two transfers of one recipient are the same kind of payment. */
const SAME_TITLE = 0.5;
/** With no account to tell the payer by, the text alone has to say more. */
const SAME_PAYMENT = 0.6;
/** One shared word ("PRZELEW") identifies nobody. */
const MIN_WORDS = 2;

const isRefund = (text: string): boolean => /\bzwrot|\bnadplat|\brefund/.test(phraseNeedle(text));

interface Past {
  account: string;
  apartment?: string;
  month: string;
}

/** The one account all of them share, or null. */
function agreed(past: ReadonlyArray<Past>, unanimous: boolean): PreviousChoice | null {
  if (past.length === 0 || past.some(({ account }) => account !== past[0].account)) return null;
  const month = past.reduce((newest, entry) => (entry.month > newest ? entry.month : newest), past[0].month);
  const { account, apartment } = past[0];
  return { account, ...(apartment ? { apartment } : {}), month, count: past.length, unanimous };
}

/** Where this expense's recipient was booked before; null when there is no single answer. */
export function previousExpenseChoice(
  row: { text: string; recipient?: string | null; loanPart?: LoanPart | null },
  allPast: ReadonlyArray<PastExpense>,
): PreviousChoice | null {
  if (isRefund(row.text)) return null;
  // Capital and interest differ by a few digits of the title and by the account.
  const history = allPast.filter((past) => (past.loanPart ?? null) === (row.loanPart ?? null));
  const words = wordsOf(row.text);
  const recipient = normalizeRecipientAccount(row.recipient);
  const known = recipient ? history.filter((past) => past.recipient === recipient) : [];
  if (known.length > 0) {
    return agreed(known, true) ?? agreed(known.filter((past) => likeness(words, wordsOfPast(past)) >= SAME_TITLE), false);
  }
  return agreed(alike(words, history), true);
}

/** Where this payer's transfers were booked before; null when there is no single answer. */
export function previousIncomeChoice(text: string, history: ReadonlyArray<PastBooking>): PreviousChoice | null {
  if (isRefund(text)) return null;
  const similar = alike(wordsOf(text), history);
  const all = agreed(similar, true);
  if (all) return all;
  // One payer, several apartments: only a transfer that repeats the numbers too says which.
  const numbers = numbersOf(text);
  return numbers ? agreed(similar.filter((past) => numbersOf(past.text) === numbers), false) : null;
}

function alike<P extends { text: string }>(words: Set<string>, history: ReadonlyArray<P>): P[] {
  if (words.size < MIN_WORDS) return [];
  return history.filter((past) => likeness(words, wordsOfPast(past)) >= SAME_PAYMENT);
}

/** The short numbers of a text (apartment, building), dates and references left out. */
function numbersOf(text: string): string {
  const undated = text.replace(/\d{1,4}[-./]\d{1,2}(?:[-./]\d{2,4})?/g, ' ');
  return [...new Set(undated.match(/(?<!\d)\d{1,3}[A-Za-z]?(?![\dA-Za-z])/g) ?? [])].sort().join(' ').toUpperCase();
}
