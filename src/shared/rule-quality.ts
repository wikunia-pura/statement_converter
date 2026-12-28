/**
 * Warnings about an apartment rule (or a typed apartment account) that is
 * saveable but probably wrong.
 *
 * The hard checks — no phrase, an apartment twice, a lettered apartment without
 * its account, a phrase another rule already answers — refuse the save outright
 * (apartment-mapping.ts, ApartmentTargetsEditor). What is here cannot refuse:
 * every case has a legitimate twin. A short phrase can be a unique payer code, two
 * overlapping phrases can be deliberate, an account can really be one character
 * wider. So these only stop the save once and say what looks off; the user
 * confirms with a second click, the same way the guards hold a payment for review
 * instead of "repairing" it.
 *
 * Each warning comes from a real mistake in the rules:
 *  - an account typed with one zero too many (204-0090004 for 204-009004),
 *  - the same payer saved twice as two rules, one character apart,
 *  - a phrase so short it also occurs in other payers' transfers,
 *  - two rules whose phrases contain one another but point at different
 *    apartments, so which one books a payment depends on their order in the list,
 *  - a phrase with a date or a month in it, which fits one transfer and never again,
 *  - a phrase naming an apartment instead of a payer ("LOKAL NR 1" is also in
 *    "LOKAL NR 11"),
 *  - a payer who pays for two apartments: the rule would book both to one,
 *  - a payer whose earlier payments were booked to another apartment,
 *  - an office, a bailiff or a company that usually pays for many apartments,
 *  - a whole account typed for an apartment the app numbers itself (205-000040 for
 *    40): the account fixes the fund, so rent and the renovation fund land on one.
 */

import { ApartmentMapping, ApartmentMappingTarget } from './types';
import { mappingPhrases, mappingTargets, normalizeRecognizedApartment, phraseNeedle } from './apartment-mapping';
import { isAccountSymbol } from './apartment-account';
import { cleanRulePhrase, hasDate, namesMonth, namesNoPayer, paysForMany } from './rule-phrase';
import { bookedElsewhere, OtherApartment, PastBooking } from './payer-history';

/** A phrase shorter than this (as the matcher compares it) is easily found in other transfers. */
export const SHORT_PHRASE_MIN = 8;

/**
 * Width of the part after the prefix in a derived apartment account: 17 → 204-000017.
 * resolveApartmentAccount pads every plain number to it, so it is the width every
 * community's chart already uses for most of its apartments.
 */
export const APARTMENT_ACCOUNT_WIDTH = 6;

/** Accounts of the renovation fund; rent is booked to 204. */
const RENOVATION_FUND_PREFIX = '205-';

export type RuleWarning =
  | { kind: 'short-phrase'; phrase: string }
  /** The phrase and another rule's phrase contain one another, and the rules point elsewhere. */
  | { kind: 'overlap'; phrase: string; other: ApartmentMapping; otherPhrase: string }
  /** One character away from another rule's phrase: most likely the same payer. */
  | { kind: 'near-duplicate'; phrase: string; other: ApartmentMapping; otherPhrase: string; sameTargets: boolean }
  /** Holds a date; `cleaned` is the phrase without it, or null when it cannot simply be cut. */
  | { kind: 'dated'; phrase: string; cleaned: string | null }
  | { kind: 'month'; phrase: string }
  /** Says which apartment, not who pays. */
  | { kind: 'no-payer'; phrase: string }
  /** Would also catch transfers of this statement that were read as other apartments. */
  | { kind: 'catches-others'; phrase: string; others: CaughtPayment[] }
  /** Names somebody who usually pays for many apartments (`name`, as shown to the user). */
  | { kind: 'pays-for-many'; phrase: string; name: string }
  /** Payments the phrase fits were booked to apartments the rule does not point at. */
  | { kind: 'booked-elsewhere'; phrase: string; apartments: OtherApartment[] }
  | { kind: 'account-width'; account: string; width: number; expected: number[] }
  /**
   * The rule fixes the whole account, and with it the fund. `derivable` when the app
   * builds the same account from the apartment number, so the field is better empty.
   */
  | { kind: 'fixed-account'; account: string; apartment: string; derivable: boolean };

/** The candidate rule as the forms hold it before saving. */
export interface RuleCandidate {
  phrases: ReadonlyArray<string>;
  recognizedApartment: string | null | undefined;
  targets: ReadonlyArray<ApartmentMappingTarget>;
}

/** Another transfer of the statement, as the rule about to be saved would see it. */
export interface CaughtPayment {
  payer: string;
  /** The apartment the transfer was read as without a rule. */
  apartment: string;
}

/** What is known around the rule; each part switches on the check that needs it. */
export interface RuleContext {
  /** The community's name: its street is not a payer. */
  communityName?: string | null;
  /** Transfers of the open statement read as an apartment without a rule, the rule's own row left out. */
  payments?: ReadonlyArray<CaughtPayment & { text: string }>;
  /** Where the community's earlier payments were booked, when their files could be read. */
  pastBookings?: ReadonlyArray<PastBooking>;
}

/** The part of an account symbol after its prefix ("009004" of "204-009004"), or null. */
function accountSuffix(account: string): string | null {
  const value = account.trim();
  if (!isAccountSymbol(value)) return null;
  const parts = value.split('-');
  // Only the two-part shape of an apartment account; anything else is not ours to judge.
  return parts.length === 2 ? parts[1] : null;
}

/**
 * The suffix widths this community's rules already use for their accounts. A
 * width a rule already holds counts as the community's convention, so a chart that
 * really writes 204-000017A is not warned about on every rule.
 */
export function knownAccountWidths(rules: ReadonlyArray<ApartmentMapping>): number[] {
  const widths = new Set<number>([APARTMENT_ACCOUNT_WIDTH]);
  for (const rule of rules) {
    for (const target of mappingTargets(rule)) {
      const suffix = target.kontoLokalu ? accountSuffix(target.kontoLokalu) : null;
      if (suffix) widths.add(suffix.length);
    }
  }
  return [...widths].sort((a, b) => a - b);
}

/**
 * The doubt about an apartment account's width, or null when it has a width the
 * community uses (or is not an apartment account shape at all).
 */
export function accountWidthDoubt(
  account: string | null | undefined,
  expected: ReadonlyArray<number>,
): { width: number; expected: number[] } | null {
  const suffix = accountSuffix(account ?? '');
  if (!suffix) return null;
  if (expected.includes(suffix.length)) return null;
  return { width: suffix.length, expected: [...expected] };
}

/**
 * The warning about an account that takes the fund out of the app's hands, or null.
 * With the field empty the statement decides: 204 on a rent statement, 205 on a
 * renovation fund one. A 204 account the app would not build itself (204-001087 for
 * apartment 87) is a community's own numbering and is left alone.
 */
function fixedAccount(target: ApartmentMappingTarget): Extract<RuleWarning, { kind: 'fixed-account' }> | null {
  const account = (target.kontoLokalu ?? '').trim();
  const apartment = target.apartmentNumber.trim();
  const suffix = accountSuffix(account);
  if (!suffix) return null;
  const derivable = /^\d+$/.test(apartment) && suffix === apartment.padStart(APARTMENT_ACCOUNT_WIDTH, '0');
  if (!derivable && !account.startsWith(RENOVATION_FUND_PREFIX)) return null;
  return { kind: 'fixed-account', account, apartment, derivable };
}

/** Levenshtein distance, given up as soon as it exceeds `limit`. */
function withinDistance(a: string, b: string, limit: number): boolean {
  if (Math.abs(a.length - b.length) > limit) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      if (row[j] < best) best = row[j];
    }
    if (best > limit) return false;
    prev = row;
  }
  return prev[b.length] <= limit;
}

const targetKey = (targets: ReadonlyArray<ApartmentMappingTarget>): string =>
  targets
    .map((target) => `${target.apartmentNumber.trim().toUpperCase()}=${(target.kontoLokalu ?? '').trim().toUpperCase()}`)
    .sort()
    .join(';');

/**
 * Everything that looks off about a rule about to be saved among `existing` (the
 * address's rules; `ignoreId` is the rule being edited). Empty when nothing does.
 * Rules correcting another reading are not compared: they never fire on the same
 * payment as this one.
 */
export function ruleWarnings(
  existing: ReadonlyArray<ApartmentMapping>,
  candidate: RuleCandidate,
  ignoreId?: string,
  context: RuleContext = {},
): RuleWarning[] {
  const warnings: RuleWarning[] = [];
  const phrases = mappingPhrases({ matchText: candidate.phrases[0] ?? '', additionalMatchTexts: [...candidate.phrases.slice(1)] });
  const reading = normalizeRecognizedApartment(candidate.recognizedApartment);
  const ownTargets = targetKey(mappingTargets({
    apartmentNumber: candidate.targets[0]?.apartmentNumber ?? '',
    kontoLokalu: candidate.targets[0]?.kontoLokalu,
    additionalApartments: [...candidate.targets.slice(1)],
  }));

  const apartments = new Set(candidate.targets.map((target) => target.apartmentNumber.trim().toUpperCase()));
  for (const phrase of phrases) {
    const needle = phraseNeedle(phrase);
    // One warning about what the phrase says is enough: a phrase without a payer is
    // usually short too, and both ask for the same thing — the payer's name.
    if (hasDate(phrase)) {
      const cleaned = cleanRulePhrase(phrase);
      warnings.push({ kind: 'dated', phrase, cleaned: hasDate(cleaned) ? null : cleaned });
    } else if (namesMonth(phrase)) {
      warnings.push({ kind: 'month', phrase });
    } else if (namesNoPayer(phrase, context.communityName ?? '')) {
      warnings.push({ kind: 'no-payer', phrase });
    } else if (needle.length < SHORT_PHRASE_MIN) {
      warnings.push({ kind: 'short-phrase', phrase });
    }
    // A rule correcting one reading fires on that reading only.
    const others = (context.payments ?? []).filter((payment) => {
      const apartment = payment.apartment.trim().toUpperCase();
      return !apartments.has(apartment)
        && (!reading || reading === apartment)
        && phraseNeedle(payment.text).includes(needle);
    });
    if (needle && others.length) {
      warnings.push({ kind: 'catches-others', phrase, others: others.map(({ payer, apartment }) => ({ payer, apartment })) });
    }
    const name = paysForMany(phrase);
    if (name) warnings.push({ kind: 'pays-for-many', phrase, name });
    // The files do not keep what a past payment was read as, so a rule correcting one
    // reading cannot be held against them: it may rightly leave those payments alone.
    const elsewhere = reading ? [] : bookedElsewhere(phrase, candidate.targets, context.pastBookings ?? []);
    if (elsewhere.length) warnings.push({ kind: 'booked-elsewhere', phrase, apartments: elsewhere });
  }

  const others = existing.filter(
    (rule) => rule.id !== ignoreId && normalizeRecognizedApartment(rule.recognizedApartment) === reading,
  );
  for (const phrase of phrases) {
    const needle = phraseNeedle(phrase);
    if (!needle) continue;
    let reported = false;
    for (const rule of others) {
      const sameTargets = targetKey(mappingTargets(rule)) === ownTargets;
      for (const otherPhrase of mappingPhrases(rule)) {
        const otherNeedle = phraseNeedle(otherPhrase);
        // Identical needles are the hard duplicate check's business.
        if (!otherNeedle || otherNeedle === needle) continue;
        if (!sameTargets && (needle.includes(otherNeedle) || otherNeedle.includes(needle))) {
          warnings.push({ kind: 'overlap', phrase, other: rule, otherPhrase });
          reported = true;
          break;
        }
        if (
          needle.length >= SHORT_PHRASE_MIN
          && otherNeedle.length >= SHORT_PHRASE_MIN
          && withinDistance(needle, otherNeedle, 1)
        ) {
          warnings.push({ kind: 'near-duplicate', phrase, other: rule, otherPhrase, sameTargets });
          reported = true;
          break;
        }
      }
      // One warning per phrase is enough to make the user look.
      if (reported) break;
    }
  }

  const widths = knownAccountWidths(existing.filter((rule) => rule.id !== ignoreId));
  for (const target of candidate.targets) {
    const doubt = accountWidthDoubt(target.kontoLokalu, widths);
    if (doubt) warnings.push({ kind: 'account-width', account: (target.kontoLokalu ?? '').trim(), ...doubt });
    const fixed = fixedAccount(target);
    if (fixed) warnings.push(fixed);
  }
  return warnings;
}

/**
 * A stable fingerprint of a warning list, so the form can tell "the same warnings
 * the user already saw" (second click saves) from new ones (shown first).
 */
export function ruleWarningsKey(warnings: ReadonlyArray<RuleWarning>): string {
  return warnings
    .map((w) => {
      if (w.kind === 'account-width' || w.kind === 'fixed-account') return `${w.kind}:${w.account}`;
      const about =
        'other' in w ? w.other.id
          : 'others' in w ? w.others.length
            : 'apartments' in w ? w.apartments.map((other) => other.apartment).join(',')
              : '';
      return `${w.kind}:${phraseNeedle(w.phrase)}:${about}`;
    })
    .join('|');
}
