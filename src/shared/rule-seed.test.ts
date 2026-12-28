import { describe, it, expect } from 'vitest';
import {
  bookedToRuleApartment,
  numbersEvent,
  parseAccountingIncomes,
  seedEvents,
  seedFromHits,
  whyNotSeeded,
  type BookedIncome,
  type StatementHit,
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
  incomeNo: null,
  ...extra,
});

const hit = (extra: Partial<StatementHit> = {}): StatementHit => ({
  rule: rule(),
  month: '2026-03',
  key: '5.03.2026|CZYNSZ JAN TESTOWY|500,00',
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
      { date: '3.03.2026', title: 'WPLATA BEZ LOKALU', amount: '120,00', account: null, incomeNo: 1 },
      { date: '5.03.2026', title: 'CZYNSZ JAN TESTOWY', amount: '500,00', account: '204-000014', incomeNo: null },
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
    expect(whyNotSeeded(rule({ matchText: 'INPOST PACZKOMATY' }))).toContain('wiele lokali');
  });

  it('does not seed a lettered apartment with no account of its own — its account cannot be derived', () => {
    expect(whyNotSeeded(rule({ apartmentNumber: '17A' }))).not.toBeNull();
    expect(whyNotSeeded(rule({ apartmentNumber: '17A', kontoLokalu: '204-001017' }))).toBeNull();
    const seeds = seedFromHits([rule({ apartmentNumber: '17A' })], [[hit({ rule: rule({ apartmentNumber: '17A' }), account: '204-000017' })]]);
    expect(seeds).toEqual([]);
  });
});

describe('seedFromHits', () => {
  const march = [hit(), hit({ key: '12.03.2026|CZYNSZ MARZEC|510,00' })];
  const february = [hit({ month: '2026-02', key: '4.02.2026|CZYNSZ LUTY|500,00' })];
  const january = [hit({ month: '2026-01', key: '6.01.2026|CZYNSZ STYCZEN|500,00' })];

  it('counts a payment booked to the rule’s apartment as a confirmation, per statement month', () => {
    const [seed] = seedFromHits([rule()], [march, february, january]);
    expect([...seed.months.entries()].sort()).toEqual([
      ['2026-01', { confirmed: 1, deviated: 0 }],
      ['2026-02', { confirmed: 1, deviated: 0 }],
      ['2026-03', { confirmed: 2, deviated: 0 }],
    ]);
    expect(seed.fingerprint).toBe(ruleFingerprint(rule()));
  });

  it('counts a payment booked elsewhere as a deviation, and one left unrecognized as nothing', () => {
    const [seed] = seedFromHits([rule()], [[hit({ account: '204-000020' }), hit({ key: 'x', account: null })]]);
    expect(seed.months.get('2026-03')).toEqual({ confirmed: 0, deviated: 1 });
    expect(seedFromHits([rule()], [[hit({ account: null })]])[0].months.size).toBe(0);
  });

  it('takes an older booking of a payment the newest statement left unrecognized', () => {
    const [seed] = seedFromHits([rule()], [[hit({ account: null })], [hit({ account: '204-000014' })]]);
    expect(seed.months.get('2026-03')).toEqual({ confirmed: 1, deviated: 0 });
  });

  it('gives a rule no payment decided a seed with no months — nothing to write', () => {
    const [seed] = seedFromHits([rule()], [[]]);
    expect(seed.months.size).toBe(0);
  });

  it('counts the same payment once — a statement converted again keeps the newest booking', () => {
    const [seed] = seedFromHits([rule()], [[hit({ account: '204-000014' })], [hit({ account: '204-000020' })]]);
    expect(seed.months.get('2026-03')).toEqual({ confirmed: 1, deviated: 0 });
  });

  it('keeps two rules’ payments apart even when their payments share a key', () => {
    const other = rule({ id: 'r2', matchText: 'ANNA', apartmentNumber: '15' });
    const [a, b] = seedFromHits([rule(), other], [[hit(), hit({ rule: other, account: '204-000015' })]]);
    expect(a.months.get('2026-03')).toEqual({ confirmed: 1, deviated: 0 });
    expect(b.months.get('2026-03')).toEqual({ confirmed: 1, deviated: 0 });
  });

  it('gives no seed to a rule it cannot judge, and ignores a hit of a rule it was not given', () => {
    const many = rule({ id: 'many', additionalApartments: [{ apartmentNumber: '15' }] });
    const reading = rule({ id: 'read', recognizedApartment: '1' });
    expect(seedFromHits([many, reading], [[hit({ rule: many }), hit({ rule: reading })]])).toEqual([]);
    expect(seedFromHits([rule()], [[hit({ rule: rule({ id: 'unknown' }) })]])[0].months.size).toBe(0);
  });
});

describe('seedEvents', () => {
  it('is one event per month with payments, oldest first, bound to the rule’s fingerprint', () => {
    const [seed] = seedFromHits(
      [rule()],
      [[hit()], [hit({ month: '2026-02', key: '4.02.2026|LUTY|500,00', account: '204-000020' })]],
    );
    expect(seedEvents(seed)).toEqual([
      { rule_id: 'r1', fp: ruleFingerprint(rule()), month: '2026-02', confirmed: 0, deviated: 1 },
      { rule_id: 'r1', fp: ruleFingerprint(rule()), month: '2026-03', confirmed: 1, deviated: 0 },
    ]);
  });
});

describe('other apartments stated by the payments', () => {
  const april = { month: '2026-04', key: 'april' };

  it('are kept when stated in two months, always booked to the rule, and travel with one event', () => {
    const [seed] = seedFromHits([rule()], [[hit({ stated: ['020'] }), hit({ ...april, stated: ['20', '7'] })]]);
    expect(seedEvents(seed).map((e) => e.numbers)).toEqual([undefined, ['20']]); // 7 was seen once
    expect(numbersEvent(seed)).toMatchObject({ rule_id: 'r1', month: '2026-04', confirmed: 0, deviated: 0, numbers: ['20'] });
  });

  it('are left to the user when a payment stating them was ever booked elsewhere', () => {
    const [seed] = seedFromHits([rule()], [[
      hit({ stated: ['20'] }),
      hit({ ...april, stated: ['20'] }),
      hit({ month: '2026-05', key: 'may', stated: ['20'], account: '204-000020' }),
    ]]);
    expect(numbersEvent(seed)).toBeNull();
  });
});
