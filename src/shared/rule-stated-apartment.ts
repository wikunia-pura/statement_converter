/**
 * Which apartments a transfer states for itself, when an apartment rule has decided it.
 *
 * The matcher asks the rules first and then never reads the number in the title, so
 * nothing downstream could tell that the payer of "150" now writes "lokal 200". This
 * reads it, apart from the rules, for the acceptance gate to compare
 * (`unfamiliarApartments` in rule-trust.ts).
 */

import { AddressMatcher } from './address-matcher';
import { mappingPhrases, phraseNeedle } from './apartment-mapping';
import type { RuleIndex, RuleTrustRow } from './rule-trust';
import { ruleRefKey } from './rule-trust';
import type { Adres, ApartmentMapping } from './types';

/** The text without the rule's phrases; unchanged when a letter does not fold one to one. */
function withoutPhrases(text: string, phrases: string[]): string {
  // The needle trims, so the text is folded between two marks that keep its spaces.
  const folded = phraseNeedle(`|${text}|`).slice(1, -1);
  if (folded.length !== text.length) return text;
  let out = text;
  for (const phrase of phrases.map(phraseNeedle)) {
    if (!phrase) continue;
    for (let at = folded.indexOf(phrase); at >= 0; at = folded.indexOf(phrase, at + phrase.length)) {
      out = out.slice(0, at) + ' '.repeat(phrase.length) + out.slice(at + phrase.length);
    }
  }
  return out;
}

/**
 * The apartments the transfer states: in its title, or — when the title names none —
 * anywhere in it, the payer's address included. The title goes first because it says
 * what is paid for, and the address where the payer lives: someone living in 150 may
 * pay for 200, and a bank may cut the address short of its last digit.
 *
 * A number that stands only in the rule's own phrase says nothing new: whoever wrote
 * the rule had it in front of them.
 */
function statedIn(matcher: AddressMatcher, trn: RuleTrustRow, rule: ApartmentMapping): string[] {
  const title = trn.normalized?.descBase ?? '';
  const phrases = mappingPhrases(rule);
  for (const text of [title, `${title} ${trn.normalized?.descOpt ?? ''}`]) {
    const stated = matcher.statedApartments(text);
    if (stated.length === 0) continue;
    const besides = new Set(matcher.statedApartments(withoutPhrases(text, phrases)));
    const inPhrase = (number: string) =>
      phrases.some((phrase) => new RegExp(String.raw`(?<!\d)${number}(?![0-9a-z])`, 'i').test(phrase));
    const news = stated.filter((number) => besides.has(number) || !inPhrase(number));
    if (news.length > 0) return news;
  }
  return [];
}

/** Puts `extracted.statedApartments` on every row an apartment rule decided; the other rows are left alone. */
export function markStatedApartments(
  transactions: ReadonlyArray<RuleTrustRow>,
  addresses: ReadonlyArray<Adres>,
  rules: RuleIndex,
): void {
  const matchers = new Map<number, AddressMatcher>();
  for (const trn of transactions) {
    const ref = trn.extracted?.matchedRule;
    const rule = ref && rules.get(ruleRefKey(ref));
    const adres = ref && addresses.find((a) => a.id === ref.adresId);
    if (!ref || !rule || !adres) continue;
    let matcher = matchers.get(ref.adresId);
    if (!matcher) matchers.set(ref.adresId, (matcher = new AddressMatcher([{ ...adres, apartmentMappings: [] }])));
    trn.extracted.statedApartments = statedIn(matcher, trn, rule);
  }
}
