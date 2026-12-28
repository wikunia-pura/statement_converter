import { describe, it, expect } from 'vitest';
import {
  answerAgreesWithRule,
  autoRulePreviewSection,
  bulkRuleHit,
  certainRuleHit,
  indexRules,
  matchedPhraseOf,
  plainRuleHit,
  rowNeedsAccount,
  ruleEventsAfterReview,
  snapshotRuleHits,
  statementMonthOf,
  unfamiliarApartments,
  type RuleTrustRow,
} from './rule-trust';
import { certaintyFor, ruleFingerprint } from './apartment-mapping';
import type { ApartmentMapping } from './types';

const ADRES = 7;

const rule = (extra: Partial<ApartmentMapping> = {}): ApartmentMapping => ({
  id: 'r1',
  matchText: 'JAN TESTOWY',
  apartmentNumber: '14',
  ...extra,
});

const certainRule = (extra: Partial<ApartmentMapping> = {}): ApartmentMapping => {
  const r = rule(extra);
  return { ...r, certain: certaintyFor(r) };
};

const rulesOf = (...rules: ApartmentMapping[]) => indexRules([{ id: ADRES, apartmentMappings: rules }]);

/** A rule-hit income row, as the converters hand it over; `extra` overrides parts of `extracted`. */
const hit = (extra: Partial<RuleTrustRow['extracted']> = {}, row: Partial<RuleTrustRow> = {}): RuleTrustRow => ({
  transactionType: 'income',
  status: 'auto-approved',
  normalized: { descBase: 'CZYNSZ', descOpt: 'JAN TESTOWY AL TESTOWA 103M14', exeDate: '2026-11-05' },
  extracted: {
    apartmentNumber: '14',
    matchedByManualMapping: true,
    matchedRule: { adresId: ADRES, ruleId: 'r1' },
    ...extra,
  },
  ...row,
});

describe('plainRuleHit', () => {
  const rules = rulesOf(rule());

  it('returns the rule when being a rule hit is the only reason for review', () => {
    expect(plainRuleHit(hit(), rules)?.id).toBe('r1');
  });

  it.each([
    ['an expense', hit({}, { transactionType: 'expense' })],
    ['a row no rule decided', hit({ matchedByManualMapping: false })],
    ['a row without a rule reference', hit({ matchedRule: undefined })],
    ['a rule that is gone', hit({ matchedRule: { adresId: ADRES, ruleId: 'deleted' } })],
    ['a rule of another address', hit({ matchedRule: { adresId: 99, ruleId: 'r1' } })],
    ['a status below auto-approved', hit({}, { status: 'needs-review' })],
    ['a held row', hit({ holdReason: 'storno' })],
    ['a cut field', hit({ truncatedField: '103M4' })],
    ['a row without an apartment', hit({ apartmentNumber: null })],
    ['an apartment the rule does not say (rule edited since)', hit({ apartmentNumber: '15' })],
    ['an account the rule does not say', hit({ accountOverride: '204-000014' })],
  ])('is null for %s', (_what, row) => {
    expect(plainRuleHit(row, rules)).toBeNull();
  });

  it('is null for a rule with several apartments', () => {
    const multi = rulesOf(rule({ additionalApartments: [{ apartmentNumber: '16' }] }));
    expect(plainRuleHit(hit(), multi)).toBeNull();
  });

  it('is null for a lettered apartment without an account, a hit with the rule account', () => {
    const lettered = rule({ apartmentNumber: '17A' });
    expect(plainRuleHit(hit({ apartmentNumber: '17A' }), rulesOf(lettered))).toBeNull();
    const withAccount = rule({ apartmentNumber: '17A', kontoLokalu: '204-00017A' });
    expect(plainRuleHit(hit({ apartmentNumber: '17A', accountOverride: '204-00017A' }), rulesOf(withAccount))?.id).toBe('r1');
  });

  it('trusts the rule over a lettered apartment the text merely mentions', () => {
    const row = hit({}, { normalized: { descBase: 'CZYNSZ', descOpt: 'JAN TESTOWY UL. INNA 3 M 7B', exeDate: '2026-11-05' } });
    expect(plainRuleHit(row, rules)?.id).toBe('r1');
  });

  it('compares apartments without case', () => {
    expect(plainRuleHit(hit({ apartmentNumber: ' 14 ' }), rules)?.id).toBe('r1');
  });
});

describe('rowNeedsAccount', () => {
  const text = { normalized: { descBase: 'CZYNSZ LOK 14A', descOpt: 'JAN TESTOWY', exeDate: '2026-11-05' } };

  it('re-reads the text when no rule decided: a plain number may hide a lettered apartment', () => {
    expect(rowNeedsAccount(hit({ matchedByManualMapping: false }, text))).toBe(true);
  });

  it('does not doubt the apartment a rule gave, but still asks for the account of a lettered one', () => {
    expect(rowNeedsAccount(hit({}, text))).toBe(false);
    expect(rowNeedsAccount(hit({ apartmentNumber: '14A' }, text))).toBe(true);
    expect(rowNeedsAccount(hit({ apartmentNumber: '14A', accountOverride: '204-00014A' }, text))).toBe(false);
  });
});

describe('certainRuleHit', () => {
  it('lets a row through only for a certain rule', () => {
    expect(certainRuleHit(hit(), rulesOf(rule()))).toBeNull();
    expect(certainRuleHit(hit(), rulesOf(certainRule()))?.id).toBe('r1');
  });

  it('every guard beats a certain rule', () => {
    const rules = rulesOf(certainRule());
    expect(certainRuleHit(hit({ holdReason: 'batch' }), rules)).toBeNull();
    expect(certainRuleHit(hit({ truncatedField: '103M4' }), rules)).toBeNull();
    expect(certainRuleHit(hit({ apartmentNumber: null }), rules)).toBeNull();
    expect(certainRuleHit(hit({}, { status: 'needs-review' }), rules)).toBeNull();
    expect(certainRuleHit(hit({}, { transactionType: 'expense' }), rules)).toBeNull();
  });

  it('a mark made for the rule before an edit lets nothing through', () => {
    const edited = { ...certainRule(), apartmentNumber: '15' };
    expect(certainRuleHit(hit({ apartmentNumber: '15' }), rulesOf(edited))).toBeNull();
  });
});

describe('matchedPhraseOf', () => {
  it('names the phrase that occurs in the text, not just the first', () => {
    const r = rule({ matchText: 'ANNA INNA', additionalMatchTexts: ['JAN TESTOWY'] });
    expect(matchedPhraseOf(r, hit())).toBe('JAN TESTOWY');
  });

  it('falls back to the first phrase', () => {
    expect(matchedPhraseOf(rule(), { normalized: { descBase: 'x', descOpt: 'y' } })).toBe('JAN TESTOWY');
  });
});

describe('statementMonthOf', () => {
  it('is the month holding most of the dates', () => {
    const rows = [
      { normalized: { exeDate: '2026-10-30' } },
      { normalized: { exeDate: '2026-11-03' } },
      { normalized: { exeDate: '2026-11-15' } },
    ];
    expect(statementMonthOf(rows)).toBe('2026-11');
  });

  it('reads the booking date when there is no execution date, and nothing without dates', () => {
    expect(statementMonthOf([{ normalized: { creatDate: '05.12.2026' } }])).toBe('2026-12');
    expect(statementMonthOf([{ normalized: {} }, {}])).toBeNull();
    expect(statementMonthOf([])).toBeNull();
  });
});

describe('what the answers say about the rules', () => {
  const rules = rulesOf(rule());
  const answered = (row: RuleTrustRow, action: string, extracted: Partial<RuleTrustRow['extracted']> = {}): RuleTrustRow => ({
    ...row,
    extracted: { ...row.extracted, ...extracted },
    reviewedByUser: { action },
  });

  it('snapshots only plain rule hits among the rows that get an answer', () => {
    const rows = [hit(), hit({ holdReason: 'storno' }), hit({}, { transactionType: 'expense' }), hit()];
    const snaps = snapshotRuleHits(rows, [0, 1, 2, 0], rules); // 3 is not answered; 0 listed twice
    expect(snaps.map((s) => s.index)).toEqual([0]);
    expect(snaps[0]).toMatchObject({ ref: { adresId: ADRES, ruleId: 'r1' }, apartment: '14', account: '' });
  });

  it('counts accepts and same-answer manual entries as confirmations, anything else as deviations', () => {
    const before = [hit(), hit(), hit(), hit(), hit()];
    const snaps = snapshotRuleHits(before, [0, 1, 2, 3, 4], rules);
    const after = [
      answered(before[0], 'accept'),
      answered(before[1], 'manual', { apartmentNumber: '14' }),
      answered(before[2], 'manual', { apartmentNumber: '15' }),
      answered(before[3], 'reject'),
      answered(before[4], 'clarify'),
    ];
    expect(ruleEventsAfterReview(snaps, after, rules, '2026-11')).toEqual([
      {
        adresId: ADRES,
        ruleId: 'r1',
        fingerprint: ruleFingerprint(rule()),
        month: '2026-11',
        confirmed: 2,
        deviated: 3,
      },
    ]);
  });

  it('a manual entry with another account is a deviation', () => {
    const before = [hit()];
    const snaps = snapshotRuleHits(before, [0], rules);
    const after = [answered(before[0], 'manual', { accountOverride: '204-000099' })];
    expect(ruleEventsAfterReview(snaps, after, rules, '2026-11')[0]).toMatchObject({ confirmed: 0, deviated: 1 });
  });

  it('says nothing about rows without an answer, and nothing without a month', () => {
    const before = [hit()];
    const snaps = snapshotRuleHits(before, [0], rules);
    expect(ruleEventsAfterReview(snaps, before, rules, '2026-11')).toEqual([]);
    expect(ruleEventsAfterReview(snaps, [answered(before[0], 'accept')], rules, null)).toEqual([]);
  });

  it('keeps one event per rule and month, whatever the number of rows', () => {
    const other = rule({ id: 'r2', matchText: 'ANNA INNA', apartmentNumber: '2' });
    const both = rulesOf(rule(), other);
    const second = hit({ apartmentNumber: '2', matchedRule: { adresId: ADRES, ruleId: 'r2' } });
    const before = [hit(), hit(), second];
    const snaps = snapshotRuleHits(before, [0, 1, 2], both);
    const events = ruleEventsAfterReview(
      snaps,
      before.map((row) => answered(row, 'accept')),
      both,
      '2026-11',
    );
    expect(events).toHaveLength(2);
    expect(events.find((e) => e.ruleId === 'r1')?.confirmed).toBe(2);
    expect(events.find((e) => e.ruleId === 'r2')?.confirmed).toBe(1);
  });
});

describe('answerAgreesWithRule', () => {
  const plain = rule();
  const withAccount = rule({ kontoLokalu: '204-000014' });

  it('accepting agrees', () => {
    expect(answerAgreesWithRule({ action: 'accept' }, plain)).toBe(true);
  });

  it.each(['reject', 'clarify'])('%s never agrees', (action) => {
    expect(answerAgreesWithRule({ action } as never, plain)).toBe(false);
  });

  it('a typed number agrees only when it is the rule apartment and the rule has no account of its own', () => {
    expect(answerAgreesWithRule({ action: 'manual', manualApartmentNumber: '14' }, plain)).toBe(true);
    expect(answerAgreesWithRule({ action: 'manual', manualApartmentNumber: '15' }, plain)).toBe(false);
    expect(answerAgreesWithRule({ action: 'manual', manualApartmentNumber: '14' }, withAccount)).toBe(false);
  });

  it('a typed account agrees only when it is the rule account', () => {
    expect(answerAgreesWithRule({ action: 'manual', manualApartmentAccount: '204-000014' }, withAccount)).toBe(true);
    expect(answerAgreesWithRule({ action: 'manual', manualApartmentAccount: '204-000099' }, withAccount)).toBe(false);
    expect(
      answerAgreesWithRule(
        { action: 'manual', manualApartmentNumber: '15', manualApartmentAccount: '204-000014' },
        withAccount,
      ),
    ).toBe(false);
  });

  it('another "Pozostałe przychody" entry never agrees', () => {
    expect(answerAgreesWithRule({ action: 'manual', manualRemainingIncomeId: 5 }, plain)).toBe(false);
  });
});

describe('autoRulePreviewSection', () => {
  it('is empty with nothing to list, so a conversion without certain rules is unchanged', () => {
    expect(autoRulePreviewSection([])).toBe('');
  });

  it('lists position, payer and phrase → apartment', () => {
    const trn = { ...hit(), extracted: { ...hit().extracted, tenantName: 'Jan Testowy' } };
    const section = autoRulePreviewSection([{ index: 3, trn, rule: rule() }]);
    expect(section).toContain('ZATWIERDZONE AUTOMATYCZNIE Z REGUŁ PEWNYCH');
    expect(section).toContain('Liczba pozycji: 1');
    expect(section).toContain('Pozycja #4:');
    expect(section).toContain('Płatnik: Jan Testowy');
    expect(section).toContain('Reguła: „JAN TESTOWY” → lokal 14');
  });

  it('still lists a row whose rule was deleted, and shows the account when the rule set one', () => {
    const trn = hit({ accountOverride: '204-00017A', apartmentNumber: '17A' });
    const section = autoRulePreviewSection([{ index: 0, trn, rule: null }]);
    expect(section).toContain('Reguła: „—” → lokal 17A (konto 204-00017A)');
  });
});

describe('a transfer that states another apartment than its rule', () => {
  const other = hit({ statedApartments: ['200'] });
  const withNumbers = (r: ApartmentMapping, numbers: string[]): ApartmentMapping => ({
    ...r,
    stats: { fingerprint: ruleFingerprint(r), months: ['2026-10'], deviated: 0, numbers },
  });

  it('is shown even when the rule is certain, and is left out of the bulk accept', () => {
    const rules = rulesOf(certainRule());
    expect(certainRuleHit(other, rules)).toBeNull();
    expect(bulkRuleHit(other, rules)).toBeNull();
    expect(plainRuleHit(other, rules)?.id).toBe('r1'); // the answer still counts for the rule
  });

  it.each([
    ['the rule\'s own apartment', '14', certainRule()],
    ['the same number with zeros in front', '014', certainRule()],
    ['no apartment', null, certainRule()],
    ['a number confirmed before', '200', withNumbers(certainRule(), ['200'])],
    ['the reading the rule corrects', '1', certainRule({ recognizedApartment: '1' })],
  ])('is no reason to ask with %s', (_name, stated, r) => {
    expect(certainRuleHit(hit({ statedApartments: stated ? [stated] : [] }), rulesOf(r))?.id).toBe('r1');
  });

  it('is asked about when it states the rule\'s apartment and another one', () => {
    expect(certainRuleHit(hit({ statedApartments: ['14', '200'] }), rulesOf(certainRule()))).toBeNull();
  });

  it('does not trust numbers recorded before the rule was edited', () => {
    const stale = { ...rule(), stats: { fingerprint: 'other', months: [], deviated: 0, numbers: ['200'] } };
    expect(unfamiliarApartments(other, stale)).toEqual(['200']);
  });

  it('is remembered when the user confirms the rule, not when they pick the other apartment', () => {
    const rules = rulesOf(certainRule());
    const events = (action: string, extracted: Partial<RuleTrustRow['extracted']> = {}) => {
      const snaps = snapshotRuleHits([other], [0], rules);
      return ruleEventsAfterReview(
        snaps,
        [{ ...other, extracted: { ...other.extracted, ...extracted }, reviewedByUser: { action } }],
        rules,
        '2026-12',
      )[0];
    };
    expect(events('accept')).toMatchObject({ confirmed: 1, deviated: 0, numbers: ['200'] });
    const overruled = events('manual', { apartmentNumber: '200' });
    expect(overruled).toMatchObject({ confirmed: 0, deviated: 1 });
    expect(overruled.numbers).toBeUndefined();
  });
});
