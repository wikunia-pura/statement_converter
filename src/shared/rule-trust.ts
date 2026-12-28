/**
 * Trust in apartment rules, at the acceptance gate and after the user's answers.
 *
 * A rule hit is shown on the acceptance screen so the user confirms it. Most of
 * those confirmations change nothing (a payer who always pays for apartment 14 is
 * always booked to 14), and a user who has confirmed the same rule for months can
 * vouch for it: a "certain" rule books its payments unseen. This module decides
 *
 *  - which rows a certain rule lets through ({@link certainRuleHit}), and which
 *    rows are plain rule hits the user can accept in one go ({@link plainRuleHit});
 *  - what the user's answers say about the rules ({@link ruleEventsAfterReview}),
 *    counted per statement month and handed to the database function that keeps
 *    each rule's record (supabase/reguly-lokali-licznik.sql).
 *
 * A certain rule removes exactly one reason for review — that the row is a rule
 * hit — and nothing else: a held row (storno, batch booking, virtual account…),
 * a row whose account is undecided, a row without an apartment all stay in
 * acceptance, and so does a payment that states another apartment than the rule's
 * ({@link unfamiliarApartments}). Pure functions over structural views of a processed transaction, so
 * they are tested without the converters.
 */

import type { Adres, ApartmentMapping, MatchedRuleRef, ReviewDecision } from './types';
import { needsExplicitAccount } from './apartment-account';
import { isRuleCertain, mappingPhrases, mappingTargets, phraseNeedle, ruleFingerprint } from './apartment-mapping';
import { apartmentKey } from './payer-history';
import { parseLooseDate, periodOfDates } from './statement-scan';

/** The view of a processed transaction this module reads. */
export interface RuleTrustRow {
  transactionType: 'income' | 'expense';
  status: string;
  normalized?: { descBase?: string; descOpt?: string; exeDate?: string; creatDate?: string };
  extracted: {
    apartmentNumber?: string | null;
    accountOverride?: string | null;
    matchedByManualMapping?: boolean;
    matchedRule?: MatchedRuleRef;
    holdReason?: string | null;
    truncatedField?: string | null;
    needsAccount?: boolean;
    /** The apartments the transfer itself states, for a rule hit (rule-stated-apartment.ts). */
    statedApartments?: string[];
  };
  reviewedByUser?: { action: string } | null;
}

/** The rules the matcher could have decided with, by the address and id a row carries. */
export type RuleIndex = ReadonlyMap<string, ApartmentMapping>;

/** Rule ids are only unique inside an address, so every lookup is by both. */
export function ruleRefKey(ref: MatchedRuleRef): string {
  return `${ref.adresId}:${ref.ruleId}`;
}

/** The current rules of the given addresses, for lookups by {@link ruleRefKey}. */
export function indexRules(addresses: ReadonlyArray<Pick<Adres, 'id' | 'apartmentMappings'>>): RuleIndex {
  const index = new Map<string, ApartmentMapping>();
  for (const adres of addresses) {
    for (const rule of adres.apartmentMappings ?? []) {
      index.set(ruleRefKey({ adresId: adres.id, ruleId: rule.id }), rule);
    }
  }
  return index;
}

/**
 * True when the recognized apartment cannot be turned into an account symbol on
 * its own, so only the user can say where the money goes.
 *
 * Re-derived from the transaction rather than trusting `extracted.needsAccount`:
 * that flag comes from the regex matcher, and a result produced by the AI or read
 * back from the extraction cache does not carry it. The AI can also return a
 * confident plain "17" for text that says "17A" — so the transaction text is
 * re-read as the evidence.
 *
 * Except for a row a rule decided: there the apartment comes from a person, not
 * from the text, and a lettered number elsewhere in the text (the payer's home
 * address, usually) says nothing about it. The converters read it the same way. A
 * rule that itself leads to a lettered apartment still needs its account.
 */
export function rowNeedsAccount(trn: RuleTrustRow): boolean {
  const ruleDecided = trn.extracted?.matchedByManualMapping === true;
  const text = ruleDecided ? null : `${trn.normalized?.descBase ?? ''} ${trn.normalized?.descOpt ?? ''}`;
  return needsExplicitAccount(trn.extracted?.apartmentNumber, trn.extracted?.accountOverride, text);
}

const sameApartment = (a: string | null | undefined, b: string | null | undefined): boolean =>
  (a ?? '').trim().toUpperCase() === (b ?? '').trim().toUpperCase();

/**
 * The single-apartment rule that decided this row, when being a rule hit is the
 * ONLY thing keeping it in acceptance — or null. Such a row may be accepted in
 * one go, and, when its rule is certain, skips acceptance altogether.
 *
 * It is null for: an expense; a row no rule decided; a rule that has several
 * apartments (the user picks); a rule that changed since the conversion read it;
 * and any row held for another reason — a hold, a cut field, an undecided account,
 * no apartment, a status below auto-approved. Every guard beats a rule.
 */
export function plainRuleHit(trn: RuleTrustRow, rules: RuleIndex): ApartmentMapping | null {
  const ref = trn.extracted?.matchedRule;
  if (trn.transactionType !== 'income' || !ref || trn.extracted.matchedByManualMapping !== true) return null;
  const rule = rules.get(ruleRefKey(ref));
  if (!rule) return null;
  const targets = mappingTargets(rule);
  if (targets.length !== 1) return null;
  if (trn.status !== 'auto-approved') return null;
  if (trn.extracted.holdReason || trn.extracted.truncatedField) return null;
  if (!trn.extracted.apartmentNumber || rowNeedsAccount(trn)) return null;
  // What the row carries must still be what the rule says: a rule edited after the
  // conversion read it no longer vouches for this row.
  if (!sameApartment(trn.extracted.apartmentNumber, targets[0].apartmentNumber)) return null;
  if ((trn.extracted.accountOverride ?? '').trim() !== (targets[0].kontoLokalu ?? '').trim()) return null;
  return rule;
}

/**
 * The apartments the transfer states although the rule that decided it says another —
 * without the rule's own and those this rule's payments are known to carry (the
 * payer's home number, confirmed before; the reading the rule corrects). Every one
 * counts: "lokal 150 i 200" pays for 200 as well.
 *
 * A rule finds the payer, not what they pay for: whoever paid for 150 for half a year
 * may start paying for 200, and only the title says so. Nobody would see it on a rule
 * that is certain, so such a row is asked about — once per number.
 */
export function unfamiliarApartments(trn: RuleTrustRow, rule: ApartmentMapping): string[] {
  const stated = trn.extracted?.statedApartments ?? [];
  if (stated.length === 0) return [];
  const known = [
    ...mappingTargets(rule).map((target) => target.apartmentNumber),
    ...(rule.recognizedApartment ? [rule.recognizedApartment] : []),
    ...(rule.stats?.fingerprint === ruleFingerprint(rule) ? rule.stats.numbers ?? [] : []),
  ];
  const keys = new Set(known.map(apartmentKey));
  return stated.filter((number) => !keys.has(apartmentKey(number)));
}

/** A plain rule hit nobody needs to look at one by one: "Akceptuj wszystkie z reguł" may take it. */
export function bulkRuleHit(trn: RuleTrustRow, rules: RuleIndex): ApartmentMapping | null {
  const rule = plainRuleHit(trn, rules);
  return rule && unfamiliarApartments(trn, rule).length === 0 ? rule : null;
}

/** The certain rule that lets this row skip acceptance, or null — see {@link bulkRuleHit}. */
export function certainRuleHit(trn: RuleTrustRow, rules: RuleIndex): ApartmentMapping | null {
  const rule = bulkRuleHit(trn, rules);
  return rule && isRuleCertain(rule) ? rule : null;
}

/** The phrase of the rule that occurs in the row's text, for the trace — or the rule's first phrase. */
export function matchedPhraseOf(rule: ApartmentMapping, trn: Pick<RuleTrustRow, 'normalized'>): string {
  const haystack = phraseNeedle(`${trn.normalized?.descBase ?? ''} ${trn.normalized?.descOpt ?? ''}`);
  const phrases = mappingPhrases(rule);
  return phrases.find((phrase) => haystack.includes(phraseNeedle(phrase))) ?? phrases[0] ?? rule.matchText;
}

/** The month a statement belongs to, from its transactions' dates (as the dashboard reads it); null when none has a date. */
export function statementMonthOf(rows: ReadonlyArray<Pick<RuleTrustRow, 'normalized'>>): string | null {
  const dates = rows.map((t) => parseLooseDate(t.normalized?.exeDate) ?? parseLooseDate(t.normalized?.creatDate));
  return periodOfDates(dates)?.monthKey ?? null;
}

// ── What the answers say about the rules ───────────────────────────────────

/** A rule hit as it stood in acceptance, before the user's answers changed the row. */
export interface RuleHitSnapshot {
  index: number;
  ref: MatchedRuleRef;
  apartment: string;
  account: string;
  /** The other apartments the transfer states, not known for this rule yet — see {@link unfamiliarApartments}. */
  stated: string[];
}

/** Everything that happened to one rule in one statement month; what the database function takes. */
export interface RuleEvent {
  adresId: number;
  ruleId: string;
  /** The rule's fingerprint now — the record is kept per fingerprint. */
  fingerprint: string;
  /** The statement's month, `YYYY-MM`. */
  month: string;
  /** Rows the user accepted unchanged. */
  confirmed: number;
  /** Rows the user answered against the rule: another apartment, the clarification account, a rejection. */
  deviated: number;
  /** Other apartments stated by the rows confirmed all the same; absent when there were none. */
  numbers?: string[];
}

/**
 * The plain rule hits among the rows the user is about to answer, as they stand
 * before the answers are applied. Rows nobody answers (certain-rule rows that
 * stayed out of acceptance) are not here, and so are never counted.
 */
export function snapshotRuleHits(
  transactions: ReadonlyArray<RuleTrustRow>,
  decisionIndexes: ReadonlyArray<number>,
  rules: RuleIndex,
): RuleHitSnapshot[] {
  const out: RuleHitSnapshot[] = [];
  const seen = new Set<number>();
  for (const index of decisionIndexes) {
    if (seen.has(index)) continue;
    seen.add(index);
    const trn = transactions[index];
    const rule = trn && plainRuleHit(trn, rules);
    if (!rule) continue;
    out.push({
      index,
      ref: trn.extracted.matchedRule as MatchedRuleRef,
      apartment: (trn.extracted.apartmentNumber ?? '').trim(),
      account: (trn.extracted.accountOverride ?? '').trim(),
      stated: unfamiliarApartments(trn, rule),
    });
  }
  return out;
}

/**
 * What the user's answers say about each rule that decided a row: accepted as it
 * stood — or typed the same apartment and account — is a confirmation; anything
 * else (another apartment, "Wyjaśnij", a rejection) is an overruling. Rows without
 * an answer (the user left them, or a refused entry changed nothing) say nothing.
 *
 * Call it after the answers are applied, with the snapshot taken before — the
 * transactions then hold the user's final answer.
 */
export function ruleEventsAfterReview(
  snapshots: ReadonlyArray<RuleHitSnapshot>,
  transactions: ReadonlyArray<RuleTrustRow>,
  rules: RuleIndex,
  month: string | null,
): RuleEvent[] {
  if (!month) return [];
  const events = new Map<string, RuleEvent>();
  for (const snap of snapshots) {
    const trn = transactions[snap.index];
    const rule = rules.get(ruleRefKey(snap.ref));
    const action = trn?.reviewedByUser?.action;
    if (!trn || !rule || !action) continue;

    let confirmed: boolean;
    if (action === 'accept') {
      confirmed = true;
    } else if (action === 'manual') {
      confirmed =
        sameApartment(trn.extracted.apartmentNumber, snap.apartment) &&
        (trn.extracted.accountOverride ?? '').trim() === snap.account;
    } else {
      confirmed = false; // reject, clarify
    }

    const key = ruleRefKey(snap.ref);
    const event = events.get(key) ?? {
      adresId: snap.ref.adresId,
      ruleId: snap.ref.ruleId,
      fingerprint: ruleFingerprint(rule),
      month,
      confirmed: 0,
      deviated: 0,
    };
    if (confirmed) {
      event.confirmed += 1;
      if (snap.stated.length) event.numbers = [...new Set([...(event.numbers ?? []), ...snap.stated.map(apartmentKey)])];
    } else event.deviated += 1;
    events.set(key, event);
  }
  return [...events.values()];
}

/**
 * Whether the user's answer on a plain rule hit says what the rule says — the
 * client-side twin of {@link ruleEventsAfterReview}, so "are you sure?" and the
 * rule's record agree on what an overruling is.
 *
 * Accepting is agreeing. A typed apartment agrees when it is the rule's apartment
 * and the rule has no account symbol of its own (the typed number books the
 * derived account, which would differ from the rule's symbol). A typed account
 * agrees when it is the rule's symbol (and any number picked with it is the
 * rule's apartment). Rejecting, "Wyjaśnij" and another "Pozostałe przychody"
 * entry never agree.
 */
export function answerAgreesWithRule(
  decision: Pick<ReviewDecision, 'action' | 'manualApartmentNumber' | 'manualApartmentAccount' | 'manualRemainingIncomeId'>,
  rule: ApartmentMapping,
): boolean {
  if (decision.action === 'accept') return true;
  if (decision.action !== 'manual') return false;
  const target = mappingTargets(rule)[0];
  if (!target || decision.manualRemainingIncomeId) return false;
  const number = (decision.manualApartmentNumber ?? '').trim();
  const account = (decision.manualApartmentAccount ?? '').trim();
  const targetAccount = (target.kontoLokalu ?? '').trim();
  if (account) {
    return account === targetAccount && (!number || sameApartment(number, target.apartmentNumber));
  }
  return sameApartment(number, target.apartmentNumber) && targetAccount === '';
}

// ── The trace in the preview file ──────────────────────────────────────────

/** One payment a certain rule booked unseen, for the trace in the preview file. */
export interface AutoRuleItem {
  /** Index in the conversion's transaction list; the position printed is this + 1, as everywhere in the preview. */
  index: number;
  trn: RuleTrustRow & { extracted: RuleTrustRow['extracted'] & { tenantName?: string | null } };
  /** The rule that booked it; null when it no longer exists (deleted before the file was written). */
  rule: ApartmentMapping | null;
}

/**
 * The section of the preview file that lists what certain rules booked without
 * the acceptance screen: position, payer, and "phrase → apartment". Empty string
 * when there is nothing to list, so a conversion without certain rules is
 * byte-for-byte what it was.
 */
export function autoRulePreviewSection(items: ReadonlyArray<AutoRuleItem>): string {
  if (items.length === 0) return '';
  let out = '\n\n';
  out += '='.repeat(80) + '\n';
  out += '=== 🔒 ZATWIERDZONE AUTOMATYCZNIE Z REGUŁ PEWNYCH ===\n';
  out += '='.repeat(80) + '\n\n';
  out += `Liczba pozycji: ${items.length}\n`;
  out += 'Te wpłaty trafiły do księgowania bez ekranu akceptacji: reguła została uznana za pewną.\n\n';
  for (const { index, trn, rule } of items) {
    const payer = (trn.extracted.tenantName ?? '').trim() || (trn.normalized?.descOpt ?? '').trim() || '—';
    const phrase = rule ? matchedPhraseOf(rule, trn) : '—';
    const account = (trn.extracted.accountOverride ?? '').trim();
    out += `Pozycja #${index + 1}:\n`;
    out += `  Płatnik: ${payer}\n`;
    out += `  Reguła: „${phrase}” → lokal ${trn.extracted.apartmentNumber ?? '—'}${account ? ` (konto ${account})` : ''}\n\n`;
  }
  return out;
}
