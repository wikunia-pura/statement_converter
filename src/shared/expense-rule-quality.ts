/**
 * What looks off about an expense rule about to be saved — the contractor twin of
 * rule-quality.ts. Warnings only: the user sees them on the first click of Save and
 * the second click saves.
 */

import { cleanPhrases, phraseNeedle } from './apartment-mapping';
import { expenseRuleFits, type ExpenseText } from './expense-rules';
import type { LoanPart } from './loan-instalment';
import type { PastExpense } from './payer-history';
import { cleanRulePhrase, hasDate, namesMonth } from './rule-phrase';
import { SHORT_PHRASE_MIN } from './rule-quality';
import type { ExpenseRule } from './types';

/** An account the same recipient's transfers went to, other than the rule's. */
export interface OtherAccount {
  account: string;
  count: number;
  /** `YYYY-MM` */
  lastMonth: string;
}

export type ExpenseRuleWarning =
  | { kind: 'short-phrase'; phrase: string }
  /** `cleaned`: the phrase without its date, when only the end had to go. */
  | { kind: 'dated'; phrase: string; cleaned: string | null }
  | { kind: 'month'; phrase: string }
  /** The transfers this rule takes were already booked to other accounts. */
  | { kind: 'booked-elsewhere'; accounts: OtherAccount[] }
  /** Other expenses of this statement the rule takes too, matched to another account. */
  | { kind: 'catches-others'; others: ExpenseReading[] }
  /** One loan account takes capital and interest, which go to two accounts. */
  | { kind: 'loan' };

/** An expense of the statement on screen and the account it was matched to. */
export interface ExpenseReading extends ExpenseText {
  account: string;
}

export interface ExpenseRuleContext {
  past?: ReadonlyArray<PastExpense>;
  /** The statement's other matched expenses. */
  payments?: ReadonlyArray<ExpenseReading>;
  /** The part of a loan instalment the row the rule is made from is. */
  loanPart?: LoanPart | null;
}

export function expenseRuleWarnings(
  rule: Pick<ExpenseRule, 'account' | 'phrases'>,
  bookedTo: string,
  { past = [], payments = [], loanPart }: ExpenseRuleContext = {},
): ExpenseRuleWarning[] {
  const warnings: ExpenseRuleWarning[] = [];
  const own = bookedTo.trim();
  const phrases = cleanPhrases(rule.phrases);
  for (const phrase of phrases) {
    if (hasDate(phrase)) {
      const cleaned = cleanRulePhrase(phrase);
      warnings.push({ kind: 'dated', phrase, cleaned: !cleaned || hasDate(cleaned) ? null : cleaned });
    } else if (namesMonth(phrase)) {
      warnings.push({ kind: 'month', phrase });
    } else if (!rule.account && phraseNeedle(phrase).length < SHORT_PHRASE_MIN) {
      warnings.push({ kind: 'short-phrase', phrase });
    }
  }

  const elsewhere = new Map<string, OtherAccount>();
  for (const { text, recipient, account, month } of past) {
    if (account.trim() === own || !expenseRuleFits(rule, { description: text, counterparty: '', recipient })) continue;
    const entry = elsewhere.get(account);
    if (!entry) elsewhere.set(account, { account, count: 1, lastMonth: month });
    else {
      entry.count += 1;
      if (month > entry.lastMonth) entry.lastMonth = month;
    }
  }
  if (elsewhere.size > 0) {
    warnings.push({
      kind: 'booked-elsewhere',
      accounts: [...elsewhere.values()].sort((a, b) => b.count - a.count || a.account.localeCompare(b.account)),
    });
  }

  const others = payments.filter((payment) => payment.account.trim() !== own && expenseRuleFits(rule, payment));
  if (others.length > 0) warnings.push({ kind: 'catches-others', others });
  if (loanPart && phrases.length === 0) warnings.push({ kind: 'loan' });
  return warnings;
}

/** Tells the same set of warnings on the second click from a new one. */
export function expenseRuleWarningsKey(warnings: ReadonlyArray<ExpenseRuleWarning>): string {
  return JSON.stringify(warnings);
}
