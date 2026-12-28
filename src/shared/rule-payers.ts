/**
 * Payers a rule on their name goes wrong with, because their transfers belong to
 * many people. The lists are fixed: the same name always gets the same answer, in
 * both rule forms, in the import and for a phrase AI proposed.
 *
 *  - 'operator' — a company passing other people's payments on: no rule,
 *  - 'office'   — pays itself, but for whoever it happens to be this month (a district
 *                 office for its flats, a bailiff for debtors): no rule either,
 *  - 'company'  — may well pay for one apartment only (a parcel-locker company for
 *                 its machine): a rule is questioned, and allowed.
 *
 * None of them can be the payer of a rule marked certain (`canBeCertain`), which
 * would book their transfers without anybody looking.
 *
 * Matched on the folded text and by whole words, so a surname that merely contains
 * one of the names is left alone. "\S{1,3}" is a Polish letter some banks' files
 * damage ("URZ¤D").
 */

export type SharedPayerKind = 'operator' | 'office' | 'company';

export interface SharedPayer {
  name: string;
  kind: SharedPayerKind;
}

const SHARED_PAYERS: ReadonlyArray<readonly [kind: SharedPayerKind, name: string, pattern: RegExp]> = [
  ['operator', 'Autopay', /\bautopay\b/],
  ['operator', 'Blue Media', /\bblue media\b/],
  ['operator', 'Przelewy24', /\bprzelewy ?24\b|\bdialcom ?24\b/],
  ['operator', 'PayU', /\bpayu\b/],
  ['operator', 'PayPro', /\bpaypro\b/],
  ['operator', 'Tpay', /\btpay\b|\bkrajowy integrator platnosci\b/],
  ['operator', 'Dotpay', /\bdotpay\b/],
  ['operator', 'Revolut', /\brevolut\b/],
  ['operator', 'Wise', /\bwise (?:europe|payments)/],
  ['operator', 'Paysera', /\bpaysera\b/],
  ['operator', 'ZEN.COM', /\bzen\.com\b/],
  ['operator', 'Western Union', /\bwestern union\b/],
  ['operator', 'HSBC', /\bhsbc bank\b/],
  ['office', 'Urząd dzielnicy', /\burz\S{1,3}du? dzielnicy\b/],
  ['office', 'Komornik sądowy', /\bkomornik s\S{1,3}d/],
  ['company', 'InPost', /\binpost\b/],
];

/** The payer of many a phrase names, or null. Takes the phrase folded by `phraseNeedle`. */
export function sharedPayerIn(needle: string): SharedPayer | null {
  const text = needle.replace(/\s+/g, ' ');
  const found = SHARED_PAYERS.find(([, , pattern]) => pattern.test(text));
  return found ? { kind: found[0], name: found[1] } : null;
}
