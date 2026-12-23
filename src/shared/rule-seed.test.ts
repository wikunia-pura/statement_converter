import { describe, it, expect } from 'vitest';
import {
  bookedToRuleApartment,
  monthOfBookedIncomes,
  parseAccountingIncomes,
  seedEvents,
  seedRules,
  whyNotSeeded,
  type BookedIncome,
} from './rule-seed';
import { ruleFingerprint } from './apartment-mapping';
import type { ApartmentMapping } from './types';

const rule = (extra: Partial<ApartmentMapping> = {}): ApartmentMapping => ({
  id: 'r1',
  matchText: 'JAN TESTOWY',
  apartmentNumber: '14',
  ...extra,
});

const income = (extra: Partial<BookedIncome> = {}): BookedIncome => ({
  date: '5.03.2026',
  title: 'CZYNSZ JAN TESTOWY',
  amount: '500,00',
  account: '204-000014',
  ...extra,
});

const NO = '   -';
const line = (...cols: Array<string | number>) => cols.join('\t');

describe('parseAccountingIncomes', () => {
  const file = [
    'nr_dok\tnr_poz\tdata_p\ttresc\tkwota\tk_wn\tk_ma',
    line('BNK/0326', 1, '3.03.2026', 'NIEROZPOZNANE #1 WPLATA BEZ LOKALU', '120,00', '131-1', NO),
    line('BNK/0326', 2, '5.03.2026', 'CZYNSZ JAN TESTOWY', '500,00', '131-1', NO),
    line('BNK/0326', 3, '5.03.2026', 'CZYNSZ JAN TESTOWY', '500,00', NO, '204-000014'),
    line('BNK/0326', 4, '7.03.2026', 'NIEROZPOZNANY KONTRAHENT #1 FAKTURA', '80,00', NO, '131-1'),
    line('BNK/0326', 5, '9.03.2026', 'ZALICZKA ANNA INNA', '90,00', NO, '204-000015'),
    line('BNK/0326', 6, '10.03.2026', 'PRAD', '70,00', '202-1-3', '131-1'),
  ].join('\n');

  it('reads the second line of a recognized pair and the unrecognized single line', () => {
    expect(parseAccountingIncomes(file)).toEqual([
      { date: '3.03.2026', title: 'WPLATA BEZ LOKALU', amount: '120,00', account: null },
      { date: '5.03.2026', title: 'CZYNSZ JAN TESTOWY', amount: '500,00', account: '204-000014' },
    ]);
  });

  it('never takes an expense for an income — an unrecognized expense credits the bank too', () => {
    const titles = parseAccountingIncomes(file).map((i) => i.title);
    expect(titles).not.toContain('FAKTURA');
    expect(titles).not.toContain('PRAD');
  });

  it('does not take a credit line with no bank line before it', () => {
    // Line 5 above credits an apartment account but has no twin: not a booked income.
    expect(parseAccountingIncomes(file).some((i) => i.title.includes('ANNA INNA'))).toBe(false);
  });

  it('copes with Windows line endings, an empty file and a header only', () => {
    expect(parseAccountingIncomes(file.replace(/\n/g, '\r\n'))).toHaveLength(2);
    expect(parseAccountingIncomes('')).toEqual([]);
    expect(parseAccountingIncomes('nr_dok\tnr_poz\tdata_p\ttresc\tkwota\tk_wn\tk_ma')).toEqual([]);
  });
});

describe('monthOfBookedIncomes', () => {
  it('is the month holding most of the dates, null for none', () => {
    expect(
      monthOfBookedIncomes([income({ date: '30.03.2026' }), income({ date: '2.04.2026' }), income({ date: '31.03.2026' })]),
    ).toBe('2026-03');
    expect(monthOfBookedIncomes([])).toBeNull();
  });
});

describe('bookedToRuleApartment', () => {
  it('compares with the rule’s own account when it has one', () => {
    const r = rule({ kontoLokalu: '204-001014' });
    expect(bookedToRuleApartment('204-001014', r)).toBe(true);
    expect(bookedToRuleApartment('204-000014', r)).toBe(false);
  });

  it('derives the account of a numbered apartment otherwise, whatever its prefix', () => {
    expect(bookedToRuleApartment('204-000014', rule())).toBe(true);
    expect(bookedToRuleApartment('201-000014', rule())).toBe(true);
    expect(bookedToRuleApartment('204-000015', rule())).toBe(false);
  });

  it('is false for an unrecognized row, and for a lettered apartment with no account of its own', () => {
    expect(bookedToRuleApartment(null, rule())).toBe(false);
    expect(bookedToRuleApartment('204-000014', rule({ apartmentNumber: '14A' }))).toBe(false);
  });
});

describe('whyNotSeeded', () => {
  it('seeds only a single-apartment rule with no reading to correct', () => {
    expect(whyNotSeeded(rule())).toBeNull();
    expect(whyNotSeeded(rule({ additionalApartments: [{ apartmentNumber: '15' }] }))).not.toBeNull();
    expect(whyNotSeeded(rule({ recognizedApartment: '1' }))).not.toBeNull();
  });

  it('does not seed a lettered apartment with no account of its own — its account cannot be derived', () => {
    expect(whyNotSeeded(rule({ apartmentNumber: '17A' }))).not.toBeNull();
    expect(whyNotSeeded(rule({ apartmentNumber: '17A', kontoLokalu: '204-001017' }))).toBeNull();
    const seeds = seedRules([rule({ apartmentNumber: '17A' })], [[income({ account: '204-000017' })]]);
    expect(seeds).toEqual([]);
  });
});

describe('seedRules', () => {
  const march = [income(), income({ date: '12.03.2026', title: 'CZYNSZ MARZEC JAN TESTOWY', amount: '510,00' })];
  const february = [income({ date: '4.02.2026', title: 'CZYNSZ LUTY JAN TESTOWY' })];
  const january = [income({ date: '6.01.2026', title: 'CZYNSZ STYCZEN JAN TESTOWY' })];

  it('counts a payment booked to the rule’s apartment as a confirmation, per statement month', () => {
    const [seed] = seedRules([rule()], [march, february, january]);
    expect([...seed.months.entries()].sort()).toEqual([
      ['2026-01', { confirmed: 1, deviated: 0 }],
      ['2026-02', { confirmed: 1, deviated: 0 }],
      ['2026-03', { confirmed: 2, deviated: 0 }],
    ]);
    expect(seed.fingerprint).toBe(ruleFingerprint(rule()));
    expect(seed.ambiguous).toBe(0);
  });

  it('counts a payment booked elsewhere — or left unrecognized — as a deviation', () => {
    const [seed] = seedRules(
      [rule()],
      [[income({ account: '204-000020' }), income({ date: '9.03.2026', title: 'JAN TESTOWY ZALEGLOSC', account: null })]],
    );
    expect(seed.months.get('2026-03')).toEqual({ confirmed: 0, deviated: 2 });
  });

  it('leaves out a payment no phrase of the rule appears in', () => {
    const [seed] = seedRules([rule()], [[income({ title: 'CZYNSZ ANNA INNA' })]]);
    expect(seed.months.size).toBe(0);
  });

  it('matches like the matcher: case and Polish letters do not matter, any phrase of the rule will do', () => {
    const r = rule({ matchText: 'ŁUKASZ ĆMA', additionalMatchTexts: ['L. CMA'] });
    const [seed] = seedRules([r], [[income({ title: 'czynsz lukasz cma' }), income({ date: '6.03.2026', title: 'WPLATA L. CMA' })]]);
    expect(seed.months.get('2026-03')).toEqual({ confirmed: 2, deviated: 0 });
  });

  it('counts the same payment once — a statement converted again keeps the newest file’s booking', () => {
    const newest = [income({ account: '204-000014' })];
    const older = [income({ account: '204-000020' })];
    const [seed] = seedRules([rule()], [newest, older]);
    expect(seed.months.get('2026-03')).toEqual({ confirmed: 1, deviated: 0 });
  });

  it('leaves out a payment two rules of the address both match, and says how many', () => {
    const other = rule({ id: 'r2', matchText: 'TESTOWY', apartmentNumber: '15' });
    const [a, b] = seedRules([rule(), other], [[income()]]);
    expect(a.months.size).toBe(0);
    expect(b.months.size).toBe(0);
    expect(a.ambiguous).toBe(1);
    expect(b.ambiguous).toBe(1);
  });

  it('gives no seed to a rule it cannot judge', () => {
    const seeds = seedRules(
      [rule({ id: 'many', additionalApartments: [{ apartmentNumber: '15' }] }), rule({ id: 'read', recognizedApartment: '1' })],
      [[income()]],
    );
    expect(seeds).toEqual([]);
  });

  it('skips a file with no readable dates', () => {
    const [seed] = seedRules([rule()], [[income({ date: 'n/a' })]]);
    expect(seed.months.size).toBe(0);
  });
});

describe('seedEvents', () => {
  it('is one event per month with payments, oldest first, bound to the rule’s fingerprint', () => {
    const [seed] = seedRules(
      [rule()],
      [[income()], [income({ date: '4.02.2026', title: 'LUTY JAN TESTOWY', account: '204-000020' })]],
    );
    expect(seedEvents(seed)).toEqual([
      { rule_id: 'r1', fp: ruleFingerprint(rule()), month: '2026-02', confirmed: 0, deviated: 1 },
      { rule_id: 'r1', fp: ruleFingerprint(rule()), month: '2026-03', confirmed: 1, deviated: 0 },
    ]);
  });
});
