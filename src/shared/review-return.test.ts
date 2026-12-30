import { describe, expect, it } from 'vitest';
import type { ApartmentMapping, Kontrahent, TransactionForReview } from './types';
import type { BaseExtractedData } from './base-converter';
import { INVALID_ACCOUNT_WARNING } from './apartment-account';
import { OWN_TRANSFER_TYP } from './own-transfer';
import { acceptDecision } from './review-decision';
import { changedRuleIds, lostItsAccount, refreshMatchedContractors, rowUnderFreshRules, rowWithFreshContractor } from './review-return';

const contractor = (id: number, konto: string, nazwa = `Firma ${id}`): Kontrahent => ({
  id,
  nazwa,
  kontoKontrahenta: konto,
  typy: ['Kontrahent'],
  createdAt: '',
});
const extracted = (over: Partial<BaseExtractedData> = {}): BaseExtractedData => ({
  streetName: null,
  buildingNumber: null,
  apartmentNumber: null,
  fullAddress: null,
  tenantName: null,
  confidence: { address: 100, apartment: 100, tenantName: 100, overall: 100 },
  extractionMethod: 'regex',
  warnings: [],
  rawData: {},
  ...over,
});
const income = (k: Kontrahent, over: Partial<BaseExtractedData> = {}) => ({
  transactionType: 'income' as const,
  status: 'auto-approved',
  extracted: extracted({
    apartmentNumber: k.kontoKontrahenta,
    accountOverride: k.kontoKontrahenta,
    fullAddress: k.nazwa,
    tenantName: k.nazwa,
    reasoning: `Dopasowano wpis "${k.nazwa}" (Pozostałe przychody)`,
    incomeEntry: { id: k.id, role: k.typy[0] },
    ...over,
  }),
});
const expense = (k: Kontrahent | null) => ({
  extracted: extracted(),
  transactionType: 'expense' as const,
  status: 'auto-approved',
  matchedContractor: { contractor: k, confidence: k ? 95 : 0, matchedIn: k ? ('desc-opt' as const) : ('none' as const) },
});

describe('refreshMatchedContractors', () => {
  it('takes over a corrected account and keeps the match', () => {
    const rows = [expense(contractor(1, '201-1')), expense(contractor(2, '201-2'))];
    expect(refreshMatchedContractors(rows, [contractor(1, '201-99'), contractor(2, '201-2')])).toEqual([0]);
    expect(rows[0].matchedContractor.contractor?.kontoKontrahenta).toBe('201-99');
    expect(rows[0].matchedContractor.confidence).toBe(95);
    expect(rows[0].status).toBe('auto-approved');
  });

  it('leaves a row without a contractor when that contractor was deleted', () => {
    const rows = [expense(contractor(1, '201-1'))];
    expect(refreshMatchedContractors(rows, [])).toEqual([0]);
    expect(rows[0]).toMatchObject({ status: 'needs-manual-input', matchedContractor: { contractor: null, confidence: 0 } });
  });

  it('does not touch unmatched expenses, nor income booked to an apartment or by a rule', () => {
    const flat = { transactionType: 'income' as const, status: 'auto-approved', extracted: extracted({ apartmentNumber: '5' }) };
    const ruled = income(contractor(1, '750-1'), { apartmentNumber: '7', matchedByManualMapping: true });
    expect(refreshMatchedContractors([flat, ruled, expense(null)], [])).toEqual([]);
    expect([flat.extracted.apartmentNumber, ruled.extracted.apartmentNumber]).toEqual(['5', '7']);
  });

  it('takes a corrected entry over on income too', () => {
    const entry = { ...contractor(1, '750-1', 'Odsetki'), typy: ['Pozostałe przychody' as const] };
    const rows = [income(entry), income({ ...entry, id: 2 })];
    const now = [{ ...entry, nazwa: 'Odsetki bankowe', kontoKontrahenta: '750-2' }, { ...entry, id: 2 }];
    expect(refreshMatchedContractors(rows, now)).toEqual([0]);
    expect(rows[0]).toMatchObject({
      status: 'auto-approved',
      extracted: {
        apartmentNumber: '750-2',
        accountOverride: '750-2',
        tenantName: 'Odsetki bankowe',
        reasoning: 'Dopasowano wpis "Odsetki bankowe" (Pozostałe przychody)',
      },
    });
  });

  it('leaves income without an account when its entry is gone or lost the role it was matched by', () => {
    const entry = { ...contractor(1, '149-1'), typy: [OWN_TRANSFER_TYP] };
    for (const now of [[], [{ ...entry, typy: ['Pozostałe przychody' as const] }]]) {
      const rows = [income(entry)];
      expect(refreshMatchedContractors(rows, now)).toEqual([0]);
      expect(rows[0]).toMatchObject({
        status: 'needs-manual-input',
        extracted: { apartmentNumber: null, accountOverride: null, confidence: { apartment: 0, overall: 0 } },
      });
      expect(refreshMatchedContractors(rows, now)).toEqual([]);
    }
  });

  it('drops the hold for a wrong account once it is corrected, and sets it when it breaks', () => {
    const bad = { ...contractor(1, '750'), typy: ['Pozostałe przychody' as const] };
    const held = { holdReason: 'invalid-account' as const, warnings: ['inne', INVALID_ACCOUNT_WARNING] };
    const paid = expense(bad);
    Object.assign(paid.extracted, held);
    const rows = [income(bad, held), paid];
    refreshMatchedContractors(rows, [{ ...bad, kontoKontrahenta: '750-1' }]);
    for (const row of rows) {
      expect(row.extracted.holdReason).toBeUndefined();
      expect(row.extracted.warnings).toEqual(['inne']);
      row.status = 'auto-approved';
    }
    refreshMatchedContractors(rows, [bad]);
    for (const row of rows) expect(row).toMatchObject({ status: 'needs-review', extracted: { holdReason: 'invalid-account' } });
  });

  it('keeps a hold that has another reason', () => {
    const storno = income(contractor(1, '750'), { holdReason: 'reversal' });
    refreshMatchedContractors([storno], [{ ...contractor(1, '750-1') }]);
    expect(storno.extracted).toMatchObject({ holdReason: 'reversal', accountOverride: '750-1' });
  });
});

describe('a refreshed row on the screen', () => {
  const row = (over: Partial<TransactionForReview> = {}, read: Partial<TransactionForReview['extracted']> = {}): TransactionForReview => ({
    index: 0,
    transactionType: 'income',
    original: { date: '2026-11-02', amount: 100, description: 'odsetki', counterparty: 'BANK' },
    extracted: { apartmentNumber: '750-1', fullAddress: null, streetName: null, buildingNumber: null, tenantName: null, confidence: 100, ...read },
    ...over,
  });

  it('has to be decided again when it says no longer where it goes', () => {
    const paid = (contractorName: string | null) =>
      row({ transactionType: 'expense', matchedContractor: { contractorName, contractorAccount: '201-1', confidence: 95 } });
    expect([row(), row({}, { apartmentNumber: null }), row({}, { holdReason: 'invalid-account' }), paid('Firma'), paid(null)].map(lostItsAccount))
      .toEqual([false, true, true, false, true]);
  });

  it('shows the new account, but not over an apartment rule saved on it meanwhile', () => {
    const now = row({}, { apartmentNumber: '750-2' });
    expect(rowWithFreshContractor(row(), now).extracted.apartmentNumber).toBe('750-2');
    expect(rowWithFreshContractor(row({ ruleSavedInReview: true }, { apartmentNumber: '8' }), now).extracted.apartmentNumber).toBe('8');
  });
});

describe('changedRuleIds', () => {
  const rule = (id: string, apartmentNumber: string, note?: string): ApartmentMapping => ({
    id,
    matchText: `Płatnik ${id}`,
    apartmentNumber,
    ...(note ? { note } : {}),
  });

  it('names rules that were edited or deleted, not added or annotated ones', () => {
    const before = [rule('a', '1'), rule('b', '2'), rule('c', '3')];
    const now = [rule('a', '1', 'notatka'), rule('b', '7'), rule('d', '4')];
    expect([...changedRuleIds(before, now)]).toEqual(['b', 'c']);
  });

  it('names nothing when the rules were not loaded before', () => {
    expect(changedRuleIds([], [rule('a', '1')]).size).toBe(0);
  });
});

describe('rowUnderFreshRules', () => {
  const rule = (over: Partial<ApartmentMapping> = {}): ApartmentMapping => ({
    id: 'r1',
    matchText: 'Zmyślony Jan',
    apartmentNumber: '5',
    ...over,
  });
  const row = (over: Partial<TransactionForReview['extracted']> = {}): TransactionForReview => ({
    index: 3,
    transactionType: 'income',
    original: { date: '2026-11-02', amount: 100, description: 'czynsz', counterparty: 'ZMYSLONY JAN' },
    extracted: {
      apartmentNumber: '5',
      fullAddress: 'Testowa 1/5',
      streetName: 'Testowa',
      buildingNumber: '1',
      tenantName: null,
      confidence: 95,
      matchedByManualMapping: true,
      matchedRule: { adresId: 7, ruleId: 'r1' },
      accountOverride: null,
      ...over,
    },
    ruleHitOnly: true,
  });

  it('accepts the new apartment of an edited rule, never the old one', () => {
    const now = rowUnderFreshRules(row(), 7, [rule({ apartmentNumber: '8' })]);
    expect(now.extracted).toMatchObject({ apartmentNumber: '8', fullAddress: 'Testowa 1/8', matchedByManualMapping: true });
    expect(now.ruleHitOnly).toBe(false);
    expect(acceptDecision(now)).toEqual({ index: 3, action: 'manual', manualApartmentNumber: '8' });
  });

  it('accepts the account the rule now gives', () => {
    const now = rowUnderFreshRules(row(), 7, [rule({ kontoLokalu: '204-000088' })]);
    expect(acceptDecision(now)).toEqual({ index: 3, action: 'manual', manualApartmentAccount: '204-000088' });
  });

  it.each([
    ['deleted', []],
    ['about another payer now', [rule({ matchText: 'Inny Płatnik' })]],
    ['about another reading now', [rule({ recognizedApartment: '4' })]],
    ['one of two that match', [rule(), rule({ id: 'r2', apartmentNumber: '9' })]],
  ])('leaves no apartment to accept when the rule is %s', (_name, rules) => {
    const now = rowUnderFreshRules(row(), 7, rules);
    expect(now.extracted).toMatchObject({ apartmentNumber: null, accountOverride: null, matchedByManualMapping: false, confidence: 0 });
    expect(now.extracted.matchedRule).toBeUndefined();
    expect(now.ruleSavedInReview).toBe(false);
  });

  it('takes the rule that replaced a deleted one', () => {
    const now = rowUnderFreshRules(row(), 7, [rule({ id: 'r2', apartmentNumber: '9' })]);
    expect(now.extracted).toMatchObject({ apartmentNumber: '9', matchedRule: { adresId: 7, ruleId: 'r2' } });
  });

  it('leaves the choice open when the rule now names several apartments', () => {
    const now = rowUnderFreshRules(row(), 7, [rule({ additionalApartments: [{ apartmentNumber: '6' }] })]);
    expect(now.extracted).toMatchObject({ apartmentNumber: null, matchedByManualMapping: true });
    expect(now.ruleSavedInReview).toBe(false);
  });

  it('asks for an account when the new apartment has a letter and none is given', () => {
    expect(rowUnderFreshRules(row(), 7, [rule({ apartmentNumber: '8A' })]).extracted.needsAccount).toBe(true);
  });

  it('no longer warns about the apartment the rule now gives', () => {
    const now = rowUnderFreshRules(row({ statedApartments: ['8', '12'] }), 7, [rule({ apartmentNumber: '8' })]);
    expect(now.extracted.statedApartments).toEqual(['12']);
  });
});
