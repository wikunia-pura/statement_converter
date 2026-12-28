/**
 * Expense rules: a recipient's bank account (or a phrase) → a contractor.
 *
 * The counterpart of the apartment rules (apartment-mapping.ts, rule-trust.ts), and
 * deliberately the same in everything the user sees: a new rule's hits wait in
 * acceptance, the app marks the rule certain after RULE_TRUST_MONTHS months without
 * a deviation (or a person does it earlier), a certain rule books on its own, and
 * every guard beats a rule. The records of trust have the same shape and are read by
 * the same helpers.
 *
 * What differs: a rule belongs to a contractor, not to a community, so one recipient
 * always means one contractor in the whole office. Two rules that fit one transfer
 * and lead to different accounts decide nothing.
 */

import {
  cleanCertainty,
  cleanPhrases,
  cleanStats,
  hashText,
  phraseNeedle,
  phraseOccursIn,
  RULE_TRUST_MONTHS,
  RuleCertaintyChange,
} from './apartment-mapping';
import type { MatchedContractor } from './ai-types';
import { formatRecipientAccount, normalizeRecipientAccount } from './recipient-account';
import type { ExpenseRule, Kontrahent, KontrahentTyp, MatchedExpenseRuleRef, ReviewDecision } from './types';

/** The contractor types an expense may be booked to; a rule of any other contractor is not read. */
const EXPENSE_TYPES: ReadonlyArray<KontrahentTyp> = ['Kontrahent', 'Pozostałe koszty'];

/** What a rule of this contractor is certain at: above the auto-approval threshold, below a hand-made choice. */
export const EXPENSE_RULE_CONFIDENCE = 95;

export const takesExpenses = (contractor: Pick<Kontrahent, 'typy'>): boolean =>
  contractor.typy.some((typ) => EXPENSE_TYPES.includes(typ));

/** "Kwoty do wyjaśnienia": booking there means nobody knew yet, so it is never a reason for a rule. */
export const isSuspenseContractor = (contractor: Pick<Kontrahent, 'nazwa'>): boolean =>
  /\bdo wyjasnienia\b/.test(phraseNeedle(contractor.nazwa));

/** A rule as it is stored, from whatever a form or the database holds; null when it answers nothing. */
export function buildExpenseRule(raw: Partial<ExpenseRule> | null | undefined): ExpenseRule | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const account = normalizeRecipientAccount(typeof raw.account === 'string' ? raw.account : null);
  const phrases = cleanPhrases(Array.isArray(raw.phrases) ? raw.phrases : []);
  // An account that was given but is not one must not leave a broader rule behind.
  if (!id || (raw.account && !account) || (!account && phrases.length === 0)) return null;
  const note = typeof raw.note === 'string' ? raw.note.trim() : '';
  const certain = cleanCertainty(raw.certain);
  const stats = cleanStats(raw.stats);
  return {
    id,
    ...(account ? { account } : {}),
    phrases,
    ...(note ? { note } : {}),
    ...(certain ? { certain } : {}),
    ...(stats ? { stats } : {}),
  };
}

/** The rules of a contractor as the database hands them over: valid ones, each id once. */
export function sanitizeExpenseRules(raw: unknown): ExpenseRule[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ExpenseRule[] = [];
  for (const entry of raw) {
    const rule = buildExpenseRule(entry);
    if (!rule || seen.has(rule.id)) continue;
    seen.add(rule.id);
    out.push(rule);
  }
  return out;
}

type Owner = Pick<Kontrahent, 'id' | 'kontoKontrahenta'>;

/**
 * What a rule answers: its condition and the account it books to. Trust is valid only
 * for the fingerprint it was given for. The contractor's id is not part of it, so
 * trust survives a restore of a backup, which numbers contractors anew.
 */
export function expenseRuleFingerprint(rule: Pick<ExpenseRule, 'account' | 'phrases'>, owner: Pick<Owner, 'kontoKontrahenta'>): string {
  const phrases = cleanPhrases(rule.phrases).map(phraseNeedle).sort();
  return hashText(JSON.stringify(['wydatek', rule.account ?? '', phrases, owner.kontoKontrahenta.trim()]));
}

/** What the rule goes by, for lists and traces: the account, the first phrase, or both. */
export function expenseRuleLabel(rule: Pick<ExpenseRule, 'account' | 'phrases'>): string {
  const account = rule.account ? formatRecipientAccount(rule.account) : '';
  const phrases = rule.phrases.map((phrase) => `„${phrase}”`).join(', ');
  return [account, phrases].filter(Boolean).join(' + ');
}

// ── Trust ──────────────────────────────────────────────────────────────────

export function isExpenseRuleCertain(rule: ExpenseRule, owner: Owner): boolean {
  return !!rule.certain && rule.certain.fingerprint === expenseRuleFingerprint(rule, owner);
}

export function expenseRuleStats(rule: ExpenseRule, owner: Owner): { confirmed: number; deviated: number } {
  if (!rule.stats || rule.stats.fingerprint !== expenseRuleFingerprint(rule, owner)) return { confirmed: 0, deviated: 0 };
  return { confirmed: rule.stats.months.length, deviated: rule.stats.deviated };
}

/** The rule with a person's mark of certainty. */
export function markExpenseRuleCertain(rule: ExpenseRule, owner: Owner, by?: string, now: Date = new Date()): ExpenseRule {
  const who = (by ?? '').trim();
  return {
    ...rule,
    certain: { fingerprint: expenseRuleFingerprint(rule, owner), at: now.toISOString(), ...(who ? { by: who } : {}) },
  };
}

/** The mark taken back by a person; counted as overruled, so the app does not put it back by itself. */
export function takeExpenseCertaintyBack(rule: ExpenseRule, owner: Owner): ExpenseRule {
  const { certain: _dropped, ...rest } = rule;
  const fingerprint = expenseRuleFingerprint(rule, owner);
  const current = rule.stats?.fingerprint === fingerprint ? rule.stats : { fingerprint, months: [], deviated: 0 };
  return { ...rest, stats: { ...current, deviated: current.deviated + 1 } };
}

/** The app's own judgement from the rules' records — see applyAutoCertainty in apartment-mapping.ts. */
export function applyExpenseAutoCertainty(
  owner: Owner,
  rules: ReadonlyArray<ExpenseRule>,
  now: Date = new Date(),
): { rules: ExpenseRule[]; changes: RuleCertaintyChange[] } {
  const changes: RuleCertaintyChange[] = [];
  const next = rules.map((rule) => {
    const { confirmed, deviated } = expenseRuleStats(rule, owner);
    if (isExpenseRuleCertain(rule, owner)) {
      if (!rule.certain?.auto || deviated === 0) return rule;
      const { certain: _withdrawn, ...rest } = rule;
      changes.push({ ruleId: rule.id, change: 'withdrawn' });
      return rest;
    }
    if (confirmed < RULE_TRUST_MONTHS || deviated > 0) return rule;
    changes.push({ ruleId: rule.id, change: 'certified' });
    return { ...rule, certain: { fingerprint: expenseRuleFingerprint(rule, owner), at: now.toISOString(), auto: true as const } };
  });
  return { rules: next, changes };
}

/** True when answering against the rule deserves a "sure?". */
export function shouldAskBeforeDeviatingExpense(rule: ExpenseRule, owner: Owner): boolean {
  return isExpenseRuleCertain(rule, owner) || expenseRuleStats(rule, owner).confirmed >= RULE_TRUST_MONTHS;
}

/** The rules an editor hands back, with the trust of what is stored — never the editor's own copy (see withStoredTrust). */
export function withStoredExpenseTrust(
  owner: Owner,
  incoming: ReadonlyArray<ExpenseRule>,
  storedOwner: Owner,
  stored: ReadonlyArray<ExpenseRule>,
): ExpenseRule[] {
  const byFingerprint = new Map(stored.map((rule) => [expenseRuleFingerprint(rule, storedOwner), rule]));
  return incoming.map((rule) => {
    const { certain: _c, stats: _s, ...bare } = rule;
    const same = byFingerprint.get(expenseRuleFingerprint(rule, owner));
    return { ...bare, ...(same?.certain ? { certain: same.certain } : {}), ...(same?.stats ? { stats: same.stats } : {}) };
  });
}

// ── Matching ───────────────────────────────────────────────────────────────

export interface ExpenseRuleHit {
  contractor: Kontrahent;
  rule: ExpenseRule;
}

/** Contractor rules by the reference a row carries. */
export type ExpenseRuleIndex = ReadonlyMap<string, ExpenseRuleHit>;

export const expenseRuleKey = (ref: MatchedExpenseRuleRef): string => `${ref.kontrahentId}:${ref.ruleId}`;

export function indexExpenseRules(contractors: ReadonlyArray<Kontrahent>): ExpenseRuleIndex {
  const index = new Map<string, ExpenseRuleHit>();
  for (const contractor of contractors) {
    if (!contractor.reguly?.length || !takesExpenses(contractor)) continue;
    for (const rule of contractor.reguly) index.set(expenseRuleKey({ kontrahentId: contractor.id, ruleId: rule.id }), { contractor, rule });
  }
  return index;
}

/** A transfer as the rules read it. */
export interface ExpenseText {
  description: string;
  counterparty: string;
  recipient?: string | null;
}

export function expenseRuleFits(rule: Pick<ExpenseRule, 'account' | 'phrases'>, { description, counterparty, recipient }: ExpenseText): boolean {
  if (rule.account && normalizeRecipientAccount(recipient) !== rule.account) return false;
  if (rule.phrases.length > 0) return phraseOccursIn({ original: { description, counterparty } }, rule.phrases);
  return !!rule.account;
}

/** An account says more than a phrase, and the two together more than either. */
const weight = (rule: ExpenseRule): number => (rule.account ? 2 : 0) + (rule.phrases.length > 0 ? 1 : 0);

/**
 * The rule that decides this expense: the most exact one that fits. Null when none
 * fits, and when equally exact ones book to different accounts — that is a question
 * for the user, not for the order of the list.
 */
export function findExpenseRule(row: ExpenseText, index: ExpenseRuleIndex): ExpenseRuleHit | null {
  let best: ExpenseRuleHit | null = null;
  let undecided = false;
  for (const hit of index.values()) {
    if (!expenseRuleFits(hit.rule, row)) continue;
    const lead = best ? weight(hit.rule) - weight(best.rule) : 1;
    if (lead > 0) {
      best = hit;
      undecided = false;
    } else if (lead === 0 && best && hit.contractor.kontoKontrahenta.trim() !== best.contractor.kontoKontrahenta.trim()) {
      undecided = true;
    } else if (lead === 0 && best && isExpenseRuleCertain(hit.rule, hit.contractor) && !isExpenseRuleCertain(best.rule, best.contractor)) {
      best = hit;
    }
  }
  return undecided ? null : best;
}

/** The rule's answer as the rest of the pipeline reads a matched contractor. */
export function matchedByExpenseRule({ contractor, rule }: ExpenseRuleHit): MatchedContractor {
  return {
    contractor,
    confidence: EXPENSE_RULE_CONFIDENCE,
    matchedIn: rule.account ? 'desc-opt' : 'desc-base',
    matchedText: expenseRuleLabel(rule),
    reasoning: `Reguła wydatku: ${expenseRuleLabel(rule)}`,
  };
}

/**
 * Another contractor's rule with the same condition — saving both would leave every
 * such transfer undecided. Null when there is none, or it books to the same account.
 */
export function conflictingExpenseRule(
  candidate: Pick<ExpenseRule, 'id' | 'account' | 'phrases'>,
  owner: Owner,
  contractors: ReadonlyArray<Kontrahent>,
): ExpenseRuleHit | null {
  const phrases = new Set(cleanPhrases(candidate.phrases).map(phraseNeedle));
  for (const hit of indexExpenseRules(contractors).values()) {
    const { contractor, rule } = hit;
    if (contractor.id === owner.id && rule.id === candidate.id) continue;
    if ((rule.account ?? '') !== (candidate.account ?? '')) continue;
    const sameCondition = phrases.size === 0 && rule.phrases.length === 0
      ? true
      : rule.phrases.some((phrase) => phrases.has(phraseNeedle(phrase)));
    if (sameCondition && (contractor.id === owner.id || contractor.kontoKontrahenta.trim() !== owner.kontoKontrahenta.trim())) return hit;
  }
  return null;
}

// ── Acceptance ─────────────────────────────────────────────────────────────

/** The part of a processed expense the trust logic reads. */
export interface ExpenseTrustRow {
  transactionType: 'income' | 'expense';
  status: string;
  normalized?: { descBase?: string; descOpt?: string; counterpartyAccount?: string };
  extracted: { matchedExpenseRule?: MatchedExpenseRuleRef; holdReason?: string | null };
  matchedContractor?: { contractor: Pick<Kontrahent, 'id' | 'nazwa' | 'kontoKontrahenta'> | null };
  reviewedByUser?: { action: string } | null;
}

/** The rule that decided this expense, when being its hit is the only thing keeping the row in acceptance. */
export function plainExpenseRuleHit(trn: ExpenseTrustRow, rules: ExpenseRuleIndex): ExpenseRuleHit | null {
  const ref = trn.extracted?.matchedExpenseRule;
  if (trn.transactionType !== 'expense' || !ref || trn.status !== 'auto-approved' || trn.extracted.holdReason) return null;
  const hit = rules.get(expenseRuleKey(ref));
  if (!hit) return null;
  // Edited since the conversion read it: it no longer vouches for this row.
  if (trn.matchedContractor?.contractor?.kontoKontrahenta.trim() !== hit.contractor.kontoKontrahenta.trim()) return null;
  const fits = expenseRuleFits(hit.rule, {
    description: trn.normalized?.descBase ?? '',
    counterparty: trn.normalized?.descOpt ?? '',
    recipient: trn.normalized?.counterpartyAccount,
  });
  return fits ? hit : null;
}

export function certainExpenseRuleHit(trn: ExpenseTrustRow, rules: ExpenseRuleIndex): ExpenseRuleHit | null {
  const hit = plainExpenseRuleHit(trn, rules);
  return hit && isExpenseRuleCertain(hit.rule, hit.contractor) ? hit : null;
}

export interface ExpenseRuleHitSnapshot {
  index: number;
  ref: MatchedExpenseRuleRef;
  account: string;
}

/** Everything that happened to one rule in one statement month; what the database function takes. */
export interface ExpenseRuleEvent {
  kontrahentId: number;
  ruleId: string;
  fingerprint: string;
  month: string;
  confirmed: number;
  deviated: number;
}

/** The plain rule hits among the rows about to be answered, before the answers change them. */
export function snapshotExpenseRuleHits(
  transactions: ReadonlyArray<ExpenseTrustRow>,
  decisionIndexes: ReadonlyArray<number>,
  rules: ExpenseRuleIndex,
): ExpenseRuleHitSnapshot[] {
  return [...new Set(decisionIndexes)].flatMap((index) => {
    const trn = transactions[index];
    const hit = trn ? plainExpenseRuleHit(trn, rules) : null;
    if (!hit) return [];
    return [{ index, ref: { kontrahentId: hit.contractor.id, ruleId: hit.rule.id }, account: hit.contractor.kontoKontrahenta.trim() }];
  });
}

/** What the answers say about each rule: booked to its account is a confirmation, anything else an overruling. */
export function expenseRuleEventsAfterReview(
  snapshots: ReadonlyArray<ExpenseRuleHitSnapshot>,
  transactions: ReadonlyArray<ExpenseTrustRow>,
  rules: ExpenseRuleIndex,
  month: string | null,
): ExpenseRuleEvent[] {
  if (!month) return [];
  const events = new Map<string, ExpenseRuleEvent>();
  for (const { index, ref, account } of snapshots) {
    const trn = transactions[index];
    const hit = rules.get(expenseRuleKey(ref));
    const action = trn?.reviewedByUser?.action;
    if (!trn || !hit || !action) continue;
    const confirmed =
      action === 'accept' || (action === 'manual' && trn.matchedContractor?.contractor?.kontoKontrahenta.trim() === account);
    const key = expenseRuleKey(ref);
    const event = events.get(key) ?? {
      ...ref, fingerprint: expenseRuleFingerprint(hit.rule, hit.contractor), month, confirmed: 0, deviated: 0,
    };
    if (confirmed) event.confirmed += 1;
    else event.deviated += 1;
    events.set(key, event);
  }
  return [...events.values()];
}

/** Whether the user's answer on a rule hit books what the rule books — the client-side twin of the events above. */
export function answerAgreesWithExpenseRule(
  decision: Pick<ReviewDecision, 'action' | 'manualContractorId' | 'manualRemainingCostId'>,
  owner: Owner,
  contractors: ReadonlyArray<Owner>,
): boolean {
  if (decision.action === 'accept') return true;
  if (decision.action !== 'manual') return false;
  const id = decision.manualContractorId ?? decision.manualRemainingCostId;
  const chosen = contractors.find((contractor) => contractor.id === id);
  return !!chosen && chosen.kontoKontrahenta.trim() === owner.kontoKontrahenta.trim();
}

/** The trace, in the preview file, of the expenses certain rules booked without acceptance; '' when there are none. */
export function autoExpenseRulePreviewSection(
  items: ReadonlyArray<{ index: number; trn: ExpenseTrustRow; hit: ExpenseRuleHit | null }>,
): string {
  if (items.length === 0) return '';
  const line = '='.repeat(80);
  let out = `\n\n${line}\n=== 🔒 WYDATKI ZATWIERDZONE AUTOMATYCZNIE Z REGUŁ PEWNYCH ===\n${line}\n\n`;
  out += `Liczba pozycji: ${items.length}\n`;
  out += 'Te wydatki trafiły do księgowania bez ekranu akceptacji: reguła została uznana za pewną.\n\n';
  for (const { index, trn, hit } of items) {
    const contractor = trn.matchedContractor?.contractor;
    out += `Pozycja #${index + 1}:\n`;
    out += `  Odbiorca: ${(trn.normalized?.descOpt ?? '').trim() || '—'}\n`;
    out += `  Reguła: ${hit ? expenseRuleLabel(hit.rule) : '—'} → ${contractor ? `${contractor.nazwa} (${contractor.kontoKontrahenta})` : '—'}\n\n`;
  }
  return out;
}
