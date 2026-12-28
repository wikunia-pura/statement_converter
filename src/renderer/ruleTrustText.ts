/**
 * How a rule's trust is worded wherever the app shows it — the acceptance screen's
 * questions and the rules list. One place, so "confirmed in 3 months" reads the
 * same in both.
 */

import { ApartmentMapping, Kontrahent } from '../shared/types';
import { isRuleCertain, mappingPhrases, mappingTargets, ruleTrustStats } from '../shared/apartment-mapping';
import { translations, Language } from './translations';
import { plural } from './plural';

type Strings = (typeof translations)[Language];

/**
 * `{key}` placeholders filled in without String.replace's `$` patterns: the values
 * (a payer's phrase) come straight from bank text.
 */
export const fill = (template: string, values: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));

/** "3 miesiącach" / "3 months" — the count as a rule's history phrases it. */
export const monthsLabel = (n: number, language: Language): string =>
  plural(n, language, ['miesiącu', 'miesiącach', 'miesiącach'], ['month', 'months']);

/** "2 razy" / "2 times". */
export const timesLabel = (n: number, language: Language): string =>
  plural(n, language, ['raz', 'razy', 'razy'], ['time', 'times']);

/** "lokal 14" / "lokal 17A (konto 204-00017A)" — what a single-apartment rule books to. */
export const ruleTargetText = (rule: ApartmentMapping, t: Strings): string => {
  const target = mappingTargets(rule)[0];
  if (!target) return '';
  return target.kontoLokalu
    ? fill(t.ruleTargetApartmentAccount, { apartment: target.apartmentNumber, account: target.kontoLokalu })
    : fill(t.ruleTargetApartment, { apartment: target.apartmentNumber });
};

/** What the rule's record says: confirmed in N months, overruled N times — or that it has no record yet. */
export const ruleHistoryText = (rule: ApartmentMapping, t: Strings, language: Language): string => {
  const { confirmed, deviated } = ruleTrustStats(rule);
  const parts = [
    confirmed > 0 ? fill(t.ruleHistoryConfirmed, { months: monthsLabel(confirmed, language) }) : t.ruleHistoryNone,
  ];
  if (deviated > 0) parts.push(fill(t.ruleHistoryDeviated, { times: timesLabel(deviated, language) }));
  return parts.join(' ');
};

/** "Hydro Serwis (201-00026)" — a contractor with the account it books to. */
export const contractorText = (owner: Pick<Kontrahent, 'nazwa' | 'kontoKontrahenta'>): string =>
  owner.kontoKontrahenta.trim() ? `${owner.nazwa} (${owner.kontoKontrahenta.trim()})` : owner.nazwa;

/** A rule on one line: "phrase; phrase → apartment 14, apartment 15 (account …)". */
const ruleLine = (rule: ApartmentMapping, t: Strings): string => {
  const phrases = mappingPhrases(rule).map((phrase) => `„${phrase}”`).join('; ');
  const targets = mappingTargets(rule)
    .map((target) => ruleTargetText({ ...rule, ...target, additionalApartments: undefined }, t))
    .join(', ');
  const reading = rule.recognizedApartment ? ` (${fill(t.ruleChangeReading, { apartment: rule.recognizedApartment })})` : '';
  return `${phrases}${reading} → ${targets}`;
};

/** The question before a save that costs a rule its certainty or its confirmed months. */
export const ruleChangeQuestion = (
  before: ApartmentMapping,
  after: ApartmentMapping,
  t: Strings,
  language: Language,
): string =>
  [
    `${isRuleCertain(before) ? `${t.ruleChangeCertain} ` : ''}${ruleHistoryText(before, t, language)}`,
    `${t.ruleChangeBefore} ${ruleLine(before, t)}\n${t.ruleChangeAfter} ${ruleLine(after, t)}`,
    t.ruleChangeOutro,
  ].join('\n\n');
