/**
 * The starting set of expense rules, worked out from what the office has already
 * booked (scripts/seed-expense-rules.ts): the counterpart of rule-seed.ts.
 *
 * Two things come out of the archived statements. For a rule that exists: in how many
 * months its expenses were booked to its contractor, and how often elsewhere. For a
 * recipient that has no rule: a proposal, when every transfer to that account was
 * booked to one contractor — the same condition the app sets before it offers a rule
 * itself. Nothing here marks a rule certain; the app does, from the record.
 */

import { RULE_TRUST_MONTHS } from './apartment-mapping';
import { ExpenseRuleHit, expenseRuleFingerprint, isSuspenseContractor, takesExpenses } from './expense-rules';
import type { ExpenseRule, Kontrahent } from './types';

/** An expense of an archived statement, next to where the accounting file booked it. */
export interface ArchivedExpense {
  /** Identifies the payment across statements that overlap; the community is part of it. */
  key: string;
  /** The statement's month (`YYYY-MM`). */
  month: string;
  community: string;
  /** The recipient's 26-digit account, or null when the file has none. */
  recipient: string | null;
  /** The account it was booked to; null when it was left unrecognized. */
  account: string | null;
  /** Whether the app books it by itself today. */
  automatic: boolean;
  /** A part of a loan instalment: capital and interest share the recipient and go to two accounts. */
  loan: boolean;
  /** The existing rule that decided it, if any. */
  hit: ExpenseRuleHit | null;
}

/** Each payment once, as the newest statement that has it booked says. `expenses` come newest conversion first. */
export function bookedOnce<T extends Pick<ArchivedExpense, 'key' | 'account'>>(expenses: ReadonlyArray<T>): T[] {
  const byKey = new Map<string, T>();
  for (const expense of expenses) {
    if (expense.account !== null && !byKey.has(expense.key)) byKey.set(expense.key, expense);
  }
  return [...byKey.values()];
}

export interface ExpenseRuleSeed {
  contractor: Kontrahent;
  rule: ExpenseRule;
  months: Map<string, { confirmed: number; deviated: number }>;
}

/** What the archive says about the rules that exist. */
export function seedExpenseRules(expenses: ReadonlyArray<ArchivedExpense>): ExpenseRuleSeed[] {
  const seeds = new Map<string, ExpenseRuleSeed>();
  for (const { hit, account, month } of bookedOnce(expenses)) {
    if (!hit) continue;
    const key = `${hit.contractor.id}:${hit.rule.id}`;
    const seed = seeds.get(key) ?? { ...hit, months: new Map() };
    const bucket = seed.months.get(month) ?? { confirmed: 0, deviated: 0 };
    if (account === hit.contractor.kontoKontrahenta.trim()) bucket.confirmed += 1;
    else bucket.deviated += 1;
    seed.months.set(month, bucket);
    seeds.set(key, seed);
  }
  return [...seeds.values()];
}

export interface ExpenseRuleProposal {
  recipient: string;
  contractor: Kontrahent;
  months: string[];
  count: number;
  /** How many of them the app does not book by itself today. */
  manual: number;
  communities: number;
}

export type NoProposalReason = 'has-rule' | 'loan' | 'many-accounts' | 'automatic-already' | 'few-months' | 'no-contractor' | 'many-contractors' | 'suspense';

export interface RecipientWithoutProposal {
  recipient: string;
  reason: NoProposalReason;
  accounts: string[];
  count: number;
  manual: number;
}

/** A rule for each recipient the office always booked the same way, and why the others get none. */
export function proposeExpenseRules(
  expenses: ReadonlyArray<ArchivedExpense>,
  contractors: ReadonlyArray<Kontrahent>,
): { proposals: ExpenseRuleProposal[]; without: RecipientWithoutProposal[] } {
  const byRecipient = new Map<string, ArchivedExpense[]>();
  for (const expense of bookedOnce(expenses)) {
    if (!expense.recipient) continue;
    byRecipient.set(expense.recipient, [...(byRecipient.get(expense.recipient) ?? []), expense]);
  }
  // Any rule on the account, a phrase beside it or not: a person has settled this recipient.
  const ruled = new Set(contractors.flatMap((c) => (c.reguly ?? []).flatMap((rule) => (rule.account ? [rule.account] : []))));

  const proposals: ExpenseRuleProposal[] = [];
  const without: RecipientWithoutProposal[] = [];
  for (const [recipient, paid] of byRecipient) {
    const accounts = [...new Set(paid.map((p) => p.account as string))].sort();
    const months = [...new Set(paid.map((p) => p.month))].sort();
    const manual = paid.filter((p) => !p.automatic).length;
    const owners = contractors.filter((c) => c.kontoKontrahenta.trim() === accounts[0] && takesExpenses(c));
    const reason: NoProposalReason | null = ruled.has(recipient)
      ? 'has-rule'
      : paid.some((p) => p.loan)
        ? 'loan'
        : accounts.length > 1
          ? 'many-accounts'
          : manual === 0
            ? 'automatic-already'
            : months.length < RULE_TRUST_MONTHS
              ? 'few-months'
              : owners.length === 0
                ? 'no-contractor'
                : owners.length > 1
                  ? 'many-contractors'
                  : isSuspenseContractor(owners[0])
                    ? 'suspense'
                    : null;
    if (reason) without.push({ recipient, reason, accounts, count: paid.length, manual });
    else proposals.push({ recipient, contractor: owners[0], months, count: paid.length, manual, communities: new Set(paid.map((p) => p.community)).size });
  }
  const byGain = (a: { manual: number; count: number }, b: { manual: number; count: number }) => b.manual - a.manual || b.count - a.count;
  return { proposals: proposals.sort(byGain), without: without.sort(byGain) };
}

/** How many months a rule's record keeps (as `reguly_wydatkow_zdarzenia` does). */
const MAX_MONTHS = 24;

/** The proposal as a rule with the record it starts from. */
export function ruleFromProposal(proposal: ExpenseRuleProposal, id: string): ExpenseRule {
  const bare = { id, account: proposal.recipient, phrases: [] };
  return {
    ...bare,
    stats: { fingerprint: expenseRuleFingerprint(bare, proposal.contractor), months: proposal.months.slice(-MAX_MONTHS), deviated: 0 },
  };
}
