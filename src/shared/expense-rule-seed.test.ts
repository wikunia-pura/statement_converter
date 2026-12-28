import { describe, expect, it } from 'vitest';
import { ArchivedExpense, proposeExpenseRules, ruleFromProposal, seedExpenseRules } from './expense-rule-seed';
import { applyExpenseAutoCertainty, isExpenseRuleCertain } from './expense-rules';
import type { Kontrahent } from './types';

const ACCOUNT = '61109010140000071219812874';
const contractor = (extra: Partial<Kontrahent> = {}): Kontrahent => ({
  id: 1,
  nazwa: 'Firma Testowa',
  kontoKontrahenta: '201-00001',
  typy: ['Kontrahent'],
  createdAt: '',
  ...extra,
});
let n = 0;
const paid = (month: string, extra: Partial<ArchivedExpense> = {}): ArchivedExpense => ({
  key: `k${n++}`,
  month,
  community: 'Testowa 1',
  recipient: ACCOUNT,
  account: '201-00001',
  automatic: false,
  loan: false,
  hit: null,
  ...extra,
});
const quarter = (extra: Partial<ArchivedExpense> = {}) => ['2026-03', '2026-02', '2026-01'].map((month) => paid(month, extra));
const reasonFor = (expenses: ArchivedExpense[], contractors = [contractor()]) => proposeExpenseRules(expenses, contractors).without[0]?.reason;

describe('proposeExpenseRules', () => {
  it('proposes a recipient always booked to one contractor, with the record it starts from', () => {
    const { proposals, without } = proposeExpenseRules([...quarter(), paid('2026-03', { community: 'Testowa 2', automatic: true })], [contractor()]);
    expect(without).toEqual([]);
    expect(proposals).toMatchObject([{ recipient: ACCOUNT, months: ['2026-01', '2026-02', '2026-03'], count: 4, manual: 3, communities: 2 }]);

    const rule = ruleFromProposal(proposals[0], 'r1');
    expect(isExpenseRuleCertain(rule, contractor())).toBe(false);
    // The app itself finds the record long enough.
    expect(applyExpenseAutoCertainty(contractor(), [rule]).changes).toEqual([{ ruleId: 'r1', change: 'certified' }]);
  });

  it('proposes nothing when the bookings do not settle it', () => {
    expect(reasonFor([...quarter(), paid('2026-03', { account: '402-09' })])).toBe('many-accounts');
    expect(reasonFor(quarter({ loan: true }))).toBe('loan');
    expect(reasonFor(quarter().slice(1))).toBe('few-months');
    expect(reasonFor(quarter({ automatic: true }))).toBe('automatic-already');
  });

  it('needs exactly one contractor that takes expenses, and no rule on the account yet', () => {
    expect(reasonFor(quarter(), [])).toBe('no-contractor');
    expect(reasonFor(quarter(), [contractor({ typy: ['Pozostałe przychody'] })])).toBe('no-contractor');
    expect(reasonFor(quarter(), [contractor(), contractor({ id: 2 })])).toBe('many-contractors');
    expect(reasonFor(quarter(), [contractor(), contractor({ id: 2, kontoKontrahenta: '201-2', reguly: [{ id: 'x', account: ACCOUNT, phrases: ['czynsz'] }] })])).toBe('has-rule');
  });

  it('never makes a rule of amounts booked as unexplained', () => {
    expect(reasonFor(quarter(), [contractor({ nazwa: 'Kwoty do wyjaśnienia' })])).toBe('suspense');
  });

  it('counts a payment repeated in another statement once, as the newest booking says', () => {
    const repeated = [paid('2026-03', { key: 'same', account: null }), paid('2026-03', { key: 'same' }), paid('2026-03', { key: 'same', account: '402-09' })];
    const { proposals } = proposeExpenseRules([...repeated, paid('2026-02'), paid('2026-01')], [contractor()]);
    expect(proposals[0].count).toBe(3);
  });

  it('leaves out transfers without a recipient account', () => {
    expect(proposeExpenseRules(quarter({ recipient: null }), [contractor()])).toEqual({ proposals: [], without: [] });
  });
});

describe('seedExpenseRules', () => {
  it('counts bookings to the contractor as confirmations and others as deviations', () => {
    const hit = { contractor: contractor(), rule: { id: 'r1', account: ACCOUNT, phrases: [] } };
    const [seed] = seedExpenseRules([paid('2026-03', { hit }), paid('2026-03', { hit, account: '402-09' }), paid('2026-02', { hit, account: null }), paid('2026-02')]);
    expect([...seed.months]).toEqual([['2026-03', { confirmed: 1, deviated: 1 }]]);
  });
});
