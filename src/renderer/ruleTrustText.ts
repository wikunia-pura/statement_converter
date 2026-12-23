/**
 * How a rule's trust is worded wherever the app shows it — the acceptance screen's
 * questions and the rules list. One place, so "confirmed in 3 months" reads the
 * same in both.
 */

import { ApartmentMapping } from '../shared/types';
import { mappingTargets, ruleTrustStats } from '../shared/apartment-mapping';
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
