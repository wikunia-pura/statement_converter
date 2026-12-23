/**
 * The starting counters of the apartment rules, read off the accounting files the
 * office has already booked (scripts/seed-rule-counters.ts).
 *
 * A rule's record — in how many statement months it was confirmed, how often it
 * was overruled — only starts filling in when this release is installed. The
 * accounting files in the archive say where each payment really went, so for every
 * rule they tell in which past months a payer the rule matches was booked to the
 * rule's apartment (a confirmation) and where to another one (an overruling).
 *
 * What this is NOT: a reconstruction of what the matcher did. The accounting file
 * carries the transfer's title but not the payer's name field, so a rule whose
 * phrase lives only in the name field finds nothing here and is left without a
 * record — never a wrong one. A rule that finds a payer booked elsewhere gets a
 * deviation, which only holds back the "mark as certain" proposal. The seed never
 * marks anything certain; the output is read by the user before anything is written.
 */

import type { ApartmentMapping } from './types';
import { canBeCertain, mappingPhrases, mappingTargets, phraseNeedle, ruleFingerprint } from './apartment-mapping';
import { parseLooseDate, periodOfDates } from './statement-scan';

/** One income as the accounting file booked it. */
export interface BookedIncome {
  /** The date column as the file prints it (`D.MM.YYYY`). */
  date: string;
  /** The title, without the "NIEROZPOZNANE #n" prefix of an unrecognized row. */
  title: string;
  amount: string;
  /** The account credited; null for a row booked as unrecognized. */
  account: string | null;
}

const UNRECOGNIZED = /^NIEROZPOZNANE #\d+ /;

/**
 * The incomes of one accounting file (tab-separated: nr_dok, nr_poz, data_p,
 * tresc, kwota, k_wn, k_ma). A recognized income is a pair of lines — the bank
 * debited, then the account credited — and counts as the second line of such a
 * pair; an unrecognized one is the single "NIEROZPOZNANE #n …" line. Expenses are
 * not read: an unrecognized expense also credits the bank with nothing on the
 * debit side, and only the pair keeps it from passing for an income.
 */
export function parseAccountingIncomes(text: string): BookedIncome[] {
  const out: BookedIncome[] = [];
  const NONE = '-';
  /** The first line of a pair: the bank debited, nothing credited. */
  let bankLine: { date: string; title: string; amount: string; bank: string } | null = null;

  for (const line of text.split(/\r?\n/)) {
    const cols = line.split('\t');
    if (cols.length < 7 || cols[0] === 'nr_dok') {
      bankLine = null;
      continue;
    }
    const [, , date, title, amount] = cols;
    const debit = cols[5].trim();
    const credit = cols[6].trim();

    if (UNRECOGNIZED.test(title)) {
      out.push({ date, title: title.replace(UNRECOGNIZED, ''), amount, account: null });
      bankLine = null;
    } else if (debit !== NONE && credit === NONE) {
      bankLine = { date, title, amount, bank: debit };
    } else if (
      debit === NONE &&
      /^\d+-\S+$/.test(credit) &&
      bankLine !== null &&
      bankLine.date === date &&
      bankLine.title === title &&
      bankLine.amount === amount &&
      bankLine.bank !== credit
    ) {
      out.push({ date, title, amount, account: credit });
      bankLine = null;
    } else {
      bankLine = null;
    }
  }
  return out;
}

/** The month a file's incomes belong to (the one holding most of their dates), or null. */
export function monthOfBookedIncomes(incomes: ReadonlyArray<BookedIncome>): string | null {
  return periodOfDates(incomes.map((i) => parseLooseDate(i.date)))?.monthKey ?? null;
}

/** True when the account is the one the rule books to (its own symbol, or the apartment's derived one). */
export function bookedToRuleApartment(account: string | null, rule: ApartmentMapping): boolean {
  if (!account) return false;
  const target = mappingTargets(rule)[0];
  if (!target) return false;
  const own = (target.kontoLokalu ?? '').trim();
  if (own) return account === own;
  const apartment = target.apartmentNumber.trim();
  if (!/^\d+$/.test(apartment)) return false;
  return account.replace(/^\d+-/, '') === apartment.padStart(6, '0');
}

/** What one rule found in the archive. */
export interface RuleSeed {
  rule: ApartmentMapping;
  fingerprint: string;
  /** Per statement month: payments of a payer the rule matches, booked to its apartment / elsewhere. */
  months: Map<string, { confirmed: number; deviated: number }>;
  /** Payments the rule matched together with another rule of the address — left out of every count. */
  ambiguous: number;
}

/**
 * Why a rule is not seeded, or null when it can be: only a rule with exactly one
 * apartment and no reading to correct is judged by the title alone.
 */
export function whyNotSeeded(rule: ApartmentMapping): string | null {
  if (mappingTargets(rule).length !== 1) return 'kilka lokali do wyboru';
  // The account of such an apartment cannot be told from its number, so a booking
  // to "another account" could not be told from a booking to this one.
  if (!canBeCertain(rule)) return 'lokal z literą bez własnego konta';
  if (rule.recognizedApartment) return 'reguła z „rozpoznanym lokalem” — zależy od odczytu, którego plik nie zna';
  return null;
}

/**
 * The counters the archive gives each rule of an address. `files` are the
 * address's accounting files, newest first: when two files hold the same payment
 * (a statement converted again), the newest one's booking counts.
 */
export function seedRules(rules: ReadonlyArray<ApartmentMapping>, files: ReadonlyArray<ReadonlyArray<BookedIncome>>): RuleSeed[] {
  const seeds = rules
    .filter((rule) => whyNotSeeded(rule) === null)
    .map((rule) => ({
      rule,
      fingerprint: ruleFingerprint(rule),
      needles: mappingPhrases(rule).map(phraseNeedle).filter(Boolean),
      months: new Map<string, { confirmed: number; deviated: number }>(),
      ambiguous: 0,
    }));
  const seen = new Set<string>();

  for (const incomes of files) {
    const month = monthOfBookedIncomes(incomes);
    if (!month) continue;
    for (const income of incomes) {
      const key = `${month}|${income.date}|${income.title}|${income.amount}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const text = phraseNeedle(income.title);
      const hits = seeds.filter((s) => s.needles.some((needle) => text.includes(needle)));
      if (hits.length === 0) continue;
      if (hits.length > 1) {
        for (const h of hits) h.ambiguous += 1;
        continue;
      }
      const [seed] = hits;
      const bucket = seed.months.get(month) ?? { confirmed: 0, deviated: 0 };
      if (bookedToRuleApartment(income.account, seed.rule)) bucket.confirmed += 1;
      else bucket.deviated += 1;
      seed.months.set(month, bucket);
    }
  }
  return seeds.map(({ rule, fingerprint, months, ambiguous }) => ({ rule, fingerprint, months, ambiguous }));
}

/** The events the database function takes for a rule's seed — one per month that has any payment. */
export function seedEvents(seed: RuleSeed): Array<{ rule_id: string; fp: string; month: string; confirmed: number; deviated: number }> {
  return [...seed.months.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, n]) => ({ rule_id: seed.rule.id, fp: seed.fingerprint, month, confirmed: n.confirmed, deviated: n.deviated }));
}
