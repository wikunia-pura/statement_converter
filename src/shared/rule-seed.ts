/**
 * The starting counters of the apartment rules, rebuilt from what the office has
 * already booked (scripts/seed-rule-counters.ts).
 *
 * A rule's record — in how many statement months it was confirmed, how often it
 * was overruled — only starts filling in when this release is installed. The cloud
 * archive holds, for a past conversion, both the bank statement and the accounting
 * file the user's answers produced. So the script runs the real converter on the
 * statement with today's rules, takes every payment a single-apartment rule decided
 * on its own, and looks up where the accounting file booked that same payment: to
 * the rule's apartment is a confirmation, to another account an overruling. A
 * payment left unrecognized says nothing: nobody booked it elsewhere, the rule may
 * simply not have existed yet. Matching is the converter's own, name field included — nothing here
 * re-implements it.
 *
 * What this is NOT: a record of what the rules did back then — it judges the rules
 * as they are today, which is what the counters are about (a changed rule has a new
 * fingerprint and starts again anyway). A rule that decided no payment of the
 * archived statements gets no record — never a wrong one. A deviation only holds
 * back the app's marking of the rule as certain. The seed never marks anything
 * certain — the app does, from the record, at the next conversion the rule decides
 * a payment of; the output is read by the user before anything is written.
 */

import type { ApartmentMapping } from './types';
import { canBeCertain, mappingTargets, ruleFingerprint } from './apartment-mapping';

/** One income as the accounting file booked it. */
export interface BookedIncome {
  /** The date column as the file prints it (`D.MM.YYYY`). */
  date: string;
  /** The title, without the "NIEROZPOZNANE #n" prefix of an unrecognized row. */
  title: string;
  amount: string;
  /** The account credited; null for a row booked as unrecognized. */
  account: string | null;
  /** For an unrecognized row, its number among the statement's incomes ("#n"); null for a booked one. */
  incomeNo: number | null;
}

const UNRECOGNIZED = /^NIEROZPOZNANE #(\d+) /;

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

    const unrecognized = UNRECOGNIZED.exec(title);
    if (unrecognized) {
      out.push({ date, title: title.replace(UNRECOGNIZED, ''), amount, account: null, incomeNo: Number(unrecognized[1]) });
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
      out.push({ date, title, amount, account: credit, incomeNo: null });
      bankLine = null;
    } else {
      bankLine = null;
    }
  }
  return out;
}

/** One expense as the accounting file booked it. */
export interface BookedExpense {
  date: string;
  title: string;
  amount: string;
  /** The contractor's account debited; null for a row booked as unrecognized. */
  account: string | null;
  /** For an unrecognized row, its number among the statement's expenses; null for a booked one. */
  expenseNo: number | null;
}

const UNRECOGNIZED_EXPENSE = /^NIEROZPOZNANY KONTRAHENT #(\d+) /;

/**
 * The expenses of one accounting file: a booked one is the only kind of line with
 * an account on both sides (the contractor's, then the bank's); an unrecognized one
 * is the single "NIEROZPOZNANY KONTRAHENT #n …" line.
 */
export function parseAccountingExpenses(text: string): BookedExpense[] {
  const out: BookedExpense[] = [];
  for (const line of text.split(/\r?\n/)) {
    const cols = line.split('\t');
    if (cols.length < 7 || cols[0] === 'nr_dok') continue;
    const [, , date, title, amount] = cols;
    const debit = cols[5].trim();
    const credit = cols[6].trim();
    const unrecognized = UNRECOGNIZED_EXPENSE.exec(title);
    if (unrecognized) {
      out.push({ date, title: title.replace(UNRECOGNIZED_EXPENSE, ''), amount, account: null, expenseNo: Number(unrecognized[1]) });
    } else if (debit !== '-' && credit !== '-' && debit && credit) {
      out.push({ date, title, amount, account: debit, expenseNo: null });
    }
  }
  return out;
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
  /** Per statement month: payments the rule decided, booked to its apartment / elsewhere. */
  months: Map<string, { confirmed: number; deviated: number }>;
}

/**
 * Why a rule is not seeded, or null when it can be: only a rule with exactly one
 * apartment and no reading to correct is judged by where its payment was booked.
 */
export function whyNotSeeded(rule: ApartmentMapping): string | null {
  if (mappingTargets(rule).length !== 1) return 'kilka lokali do wyboru';
  // The account of such an apartment cannot be told from its number, so a booking
  // to "another account" could not be told from a booking to this one.
  if (!canBeCertain(rule)) return 'lokal z literą bez własnego konta';
  if (rule.recognizedApartment) return 'reguła z „rozpoznanym lokalem” — zależy od odczytu, którego plik nie zna';
  return null;
}

/** A payment of an archived statement that a single-apartment rule decided on its own. */
export interface StatementHit {
  rule: ApartmentMapping;
  /** The statement's month (`YYYY-MM`). */
  month: string;
  /** Identifies the payment across statements that overlap (date, title, amount as the accounting file prints them). */
  key: string;
  /** The account the accounting file credited for it; null when it left the payment unrecognized. */
  account: string | null;
}

/**
 * The counters the archive gives each rule. `statements` are the hits of one
 * archived statement each, newest first: when two statements hold the same
 * payment (a statement converted again), the newest one's booking counts. A payment left
 * unrecognized is passed over, so an older statement that has it booked still counts.
 */
export function seedFromHits(rules: ReadonlyArray<ApartmentMapping>, statements: ReadonlyArray<ReadonlyArray<StatementHit>>): RuleSeed[] {
  const seeds = new Map<string, RuleSeed>();
  for (const rule of rules) {
    if (whyNotSeeded(rule) !== null) continue;
    seeds.set(rule.id, { rule, fingerprint: ruleFingerprint(rule), months: new Map() });
  }
  const seen = new Set<string>();
  for (const hits of statements) {
    for (const hit of hits) {
      const seed = seeds.get(hit.rule.id);
      if (!seed || hit.account === null) continue;
      const key = `${hit.rule.id}|${hit.month}|${hit.key}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const bucket = seed.months.get(hit.month) ?? { confirmed: 0, deviated: 0 };
      if (bookedToRuleApartment(hit.account, seed.rule)) bucket.confirmed += 1;
      else bucket.deviated += 1;
      seed.months.set(hit.month, bucket);
    }
  }
  return [...seeds.values()];
}

/** The events the database function takes for a rule's seed — one per month that has any payment. */
export function seedEvents(seed: RuleSeed): Array<{ rule_id: string; fp: string; month: string; confirmed: number; deviated: number }> {
  return [...seed.months.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, n]) => ({ rule_id: seed.rule.id, fp: seed.fingerprint, month, confirmed: n.confirmed, deviated: n.deviated }));
}
