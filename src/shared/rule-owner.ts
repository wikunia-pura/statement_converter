/**
 * Whether the payer of a transfer already has a rule, written the way the bank
 * spelled them another month — so the form for a new rule can offer to add the
 * phrase to that rule instead of starting a second one.
 *
 * The fixed comparison is strict on purpose: the same name words, whole and exact,
 * in any order. It tells "JAN TESTOWY" and "TESTOWY JAN UL. INNA 5" are one payer,
 * and leaves alone two people of one surname. What it cannot tell — a cut name, a
 * damaged letter, a second name — is asked of AI (main/ruleOwnerAi.ts).
 *
 * Either way it is a proposal: the user sees the rule in the form and saves it.
 */

import type { ApartmentMapping } from './types';
import { isRuleCertain, mappingPhrases, mappingTargets, normalizeRecognizedApartment, phraseNeedle } from './apartment-mapping';
import { apartmentKey } from './payer-history';
import { NOT_A_PAYER } from './rule-phrase';

/** The transfer a rule is being written for, as the form for a new rule holds it. */
export interface RuleOwnerRow {
  /** The phrase that names the payer. */
  phrase: string;
  /** The apartment the rule would point at; '' when it is not known yet. */
  apartment: string;
  /** The account stated for it, if any. */
  account: string;
  /** The number the transfer was read as: null for none, undefined when not known. */
  reading: string | null | undefined;
  /** The reading a new rule would be limited to; null for a rule on its phrase alone. */
  newRuleReading: string | null;
  communityName: string;
}

/** Asked of AI: which of the rules, if any, belongs to the payer of this transfer. */
export interface RuleOwnerQuestion {
  community: string;
  apartment: string;
  payer: string;
  title: string;
  phrase: string;
  rules: Array<{ id: string; phrases: string[]; apartments: string[] }>;
}

/** 'off' = AI is switched off in Settings; 'unavailable' = no key, no network, no answer. */
export type RuleOwnerAnswer =
  | { status: 'found'; ruleId: string }
  | { status: 'none' | 'off' | 'unavailable' };

/** Where the payer's name ends and their address begins. */
const ADDRESS_STARTS = new Set(['ul', 'ulica', 'al', 'aleja', 'aleje', 'pl', 'plac', 'os', 'osiedle', 'lok', 'lokal', 'miesz']);
/** Part of many payers' names, so it says nothing about whose it is. */
const COMMON_WORDS = new Set([
  'pan', 'pani', 'oraz', 'sp', 'oo', 'sa', 'spolka', 'akcyjna', 'ograniczona', 'odpowiedzialnoscia', 'firma',
]);

/** The words of a phrase that name the payer; the community's own words are not among them. */
export function payerNameWords(phrase: string, communityName = ''): Set<string> {
  const community = new Set(phraseNeedle(communityName).split(/[^a-z]+/));
  const names = new Set<string>();
  for (const word of phraseNeedle(phrase).split(/[^\p{L}\d]+/u)) {
    if (!word) continue;
    // Before any name there may be a purpose or a number ("czynsz lokal 5 Testowy").
    if (names.size && (ADDRESS_STARTS.has(word) || /\d/.test(word))) break;
    if (word.length > 1 && !/\d/.test(word) && !NOT_A_PAYER.has(word) && !COMMON_WORDS.has(word) && !community.has(word)) {
      names.add(word);
    }
  }
  return names;
}

/** Whether one name holds the whole other one: "JAN TESTOWY" and "TESTOWY JAN ADAM". */
function namesFit(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  return small.size > 0 && [...small].every((word) => big.has(word));
}

/**
 * Whether two names are surely one payer's. One shared word is not enough unless it is
 * all either of them says: "KOWALCZYK" may be any of the Kowalczyks, and a street
 * written without "ul." looks like a name.
 */
function samePayer(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return namesFit(a, b) && (Math.min(a.size, b.size) > 1 || a.size === b.size);
}

const targetFor = (rule: ApartmentMapping, apartment: string) =>
  mappingTargets(rule).find((target) => apartmentKey(target.apartmentNumber) === apartmentKey(apartment));

/**
 * The rules the payer's own could be among: those on the transfer's apartment, or all
 * of them while the apartment is not known. A rule limited to another reading than
 * this transfer's is left out — with the phrase added it would still not fire.
 */
export function ownerCandidates(rules: ReadonlyArray<ApartmentMapping>, row: RuleOwnerRow): ApartmentMapping[] {
  return rules.filter((rule) => {
    const reading = normalizeRecognizedApartment(rule.recognizedApartment);
    if (reading && row.reading !== undefined && reading !== row.reading) return false;
    return !row.apartment.trim() || !!targetFor(rule, row.apartment);
  });
}

/**
 * The candidate that names the same payer, or null. Null as well when the rules found
 * name different people (both spouses of a joint account), and, while the apartment is
 * not known, when several carry the name or it is one word: they may be two people.
 * Of several rules of one payer, one that can take the phrase goes first.
 */
export function findPayerRule(candidates: ReadonlyArray<ApartmentMapping>, row: RuleOwnerRow): ApartmentMapping | null {
  const known = !!row.apartment.trim();
  const payer = payerNameWords(row.phrase, row.communityName);
  if (!known && payer.size < 2) return null;
  const found = candidates.flatMap((rule) => {
    const names = mappingPhrases(rule)
      .map((phrase) => payerNameWords(phrase, row.communityName))
      .filter((name) => samePayer(payer, name));
    return names.length ? [{ rule, names }] : [];
  });
  if (!known && found.length > 1) return null;
  const names = found.flatMap((each) => each.names);
  if (names.some((a) => names.some((b) => !namesFit(a, b)))) return null;
  return (found.find(({ rule }) => canTakePhrase(rule, row)) ?? found[0])?.rule ?? null;
}

/**
 * Whether the form may choose by itself to add the phrase to this rule. Not when that
 * would cost something the user should decide on: the rule's certainty, the reading a
 * new rule would be limited to, the account stated for this transfer, or its apartment
 * — a rule for several asks which one it is, every time.
 */
export function canTakePhrase(rule: ApartmentMapping, row: RuleOwnerRow): boolean {
  if (isRuleCertain(rule)) return false;
  if (normalizeRecognizedApartment(rule.recognizedApartment) !== row.newRuleReading) return false;
  if (row.apartment.trim() && mappingTargets(rule).length > 1) return false;
  const account = row.account.trim();
  return !account || targetFor(rule, row.apartment)?.kontoLokalu === account;
}
