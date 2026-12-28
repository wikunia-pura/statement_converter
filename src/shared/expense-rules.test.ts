import { describe, expect, it } from 'vitest';
import {
  answerAgreesWithExpenseRule,
  applyExpenseAutoCertainty,
  buildExpenseRule,
  certainExpenseRuleHit,
  conflictingExpenseRule,
  expenseRuleEventsAfterReview,
  expenseRuleFingerprint,
  findExpenseRule,
  indexExpenseRules,
  isExpenseRuleCertain,
  markExpenseRuleCertain,
  sanitizeExpenseRules,
  snapshotExpenseRuleHits,
  takeExpenseCertaintyBack,
  withStoredExpenseTrust,
  type ExpenseTrustRow,
} from './expense-rules';
import type { ExpenseRule, Kontrahent } from './types';

const NRB = '61109010140000071219812874';
const OTHER = '27114020040000300201355387';

const contractor = (id: number, konto: string, reguly: ExpenseRule[] = [], typ: Kontrahent['typy'][number] = 'Kontrahent'): Kontrahent => ({
  id, nazwa: `Kontrahent ${id}`, kontoKontrahenta: konto, typy: [typ], alternativeNames: [], reguly, createdAt: '',
});
const byAccount: ExpenseRule = { id: 'a', account: NRB, phrases: [] };
const byPhrase: ExpenseRule = { id: 'p', phrases: ['OPLATA ABONAMENTOWA'] };
const row = (over: Partial<ExpenseTrustRow> & { by?: Kontrahent } = {}): ExpenseTrustRow => {
  const { by, ...rest } = over;
  return {
    transactionType: 'expense',
    status: 'auto-approved',
    normalized: { descBase: 'FV 1/12', descOpt: 'FIRMA TESTOWA', counterpartyAccount: `PL${NRB}` },
    extracted: { matchedExpenseRule: { kontrahentId: 1, ruleId: 'a' }, holdReason: null },
    matchedContractor: { contractor: by ?? contractor(1, '201-00001') },
    ...rest,
  };
};

describe('buildExpenseRule', () => {
  it('keeps the account as 26 digits', () => {
    expect(buildExpenseRule({ id: 'x', account: 'PL61 1090 1014 0000 0712 1981 2874', phrases: [] })).toEqual({ id: 'x', account: NRB, phrases: [] });
  });

  it('refuses a rule that would answer everything', () => {
    expect(buildExpenseRule({ id: 'x', phrases: [] })).toBeNull();
    expect(buildExpenseRule({ id: 'x', account: '123', phrases: ['WODA MIEJSKA'] })).toBeNull();
    expect(sanitizeExpenseRules([byAccount, byAccount, null, { id: 'y' }])).toHaveLength(1);
  });
});

describe('findExpenseRule', () => {
  const text = { description: 'OPLATA ABONAMENTOWA 12/2026', counterparty: 'FIRMA TESTOWA', recipient: NRB };

  it('prefers the recipient account to a phrase', () => {
    const index = indexExpenseRules([contractor(1, '201-00001', [byPhrase]), contractor(2, '201-00002', [byAccount])]);
    expect(findExpenseRule(text, index)?.contractor.id).toBe(2);
    expect(findExpenseRule({ ...text, recipient: OTHER }, index)?.contractor.id).toBe(1);
  });

  it('decides nothing when equally exact rules lead to different accounts', () => {
    const twice = [contractor(1, '201-00001', [byAccount]), contractor(2, '201-00002', [{ ...byAccount, id: 'b' }])];
    expect(findExpenseRule(text, indexExpenseRules(twice))).toBeNull();
  });

  it('needs both the account and the phrase when a rule has both', () => {
    const index = indexExpenseRules([contractor(1, '201-00001', [{ ...byAccount, phrases: ['ENERGIA CIEPLNA'] }])]);
    expect(findExpenseRule(text, index)).toBeNull();
    expect(findExpenseRule({ ...text, description: 'ENERGIA CIEPLNA' }, index)).not.toBeNull();
  });

  it('does not read the rules of a contractor for incomes only', () => {
    expect(indexExpenseRules([contractor(1, '760-1', [byAccount], 'Pozostałe przychody')]).size).toBe(0);
  });
});

describe('trust', () => {
  const owner = contractor(1, '201-00001');
  const stats = (months: string[], deviated = 0) => ({ fingerprint: expenseRuleFingerprint(byAccount, owner), months, deviated });

  it('makes a rule certain after three months without a deviation', () => {
    const two = applyExpenseAutoCertainty(owner, [{ ...byAccount, stats: stats(['2026-10', '2026-11']) }]);
    expect(two.changes).toEqual([]);
    const three = applyExpenseAutoCertainty(owner, [{ ...byAccount, stats: stats(['2026-10', '2026-11', '2026-12']) }]);
    expect(three.changes).toEqual([{ ruleId: 'a', change: 'certified' }]);
    expect(isExpenseRuleCertain(three.rules[0], owner)).toBe(true);
    const deviated = applyExpenseAutoCertainty(owner, [{ ...byAccount, stats: stats(['2026-10', '2026-11', '2026-12'], 1) }]);
    expect(deviated.changes).toEqual([]);
  });

  it('is lost when the contractor moves to another account', () => {
    const certain = markExpenseRuleCertain(byAccount, owner, 'Test');
    expect(isExpenseRuleCertain(certain, { ...owner, kontoKontrahenta: '201-00009' })).toBe(false);
  });

  it('is not put back by the app once a person took it back', () => {
    const back = takeExpenseCertaintyBack({ ...markExpenseRuleCertain(byAccount, owner), stats: stats(['2026-10', '2026-11', '2026-12']) }, owner);
    expect(back.certain).toBeUndefined();
    expect(applyExpenseAutoCertainty(owner, [back]).changes).toEqual([]);
  });

  it('comes from the stored rule, never from the editor', () => {
    const stored = markExpenseRuleCertain(byAccount, owner);
    expect(withStoredExpenseTrust(owner, [byAccount], owner, [stored])[0].certain).toEqual(stored.certain);
    const forged = markExpenseRuleCertain({ ...byAccount, account: OTHER }, owner);
    expect(withStoredExpenseTrust(owner, [forged], owner, [stored])[0].certain).toBeUndefined();
  });
});

describe('acceptance', () => {
  const owner = contractor(1, '201-00001', [byAccount]);
  const rules = indexExpenseRules([owner]);
  const certainRules = indexExpenseRules([{ ...owner, reguly: [markExpenseRuleCertain(byAccount, owner)] }]);

  it('lets a certain rule through, and never a held row', () => {
    expect(certainExpenseRuleHit(row(), rules)).toBeNull();
    expect(certainExpenseRuleHit(row(), certainRules)?.rule.id).toBe('a');
    expect(certainExpenseRuleHit(row({ extracted: { ...row().extracted, holdReason: 'reversal' } }), certainRules)).toBeNull();
  });

  it('counts an answer to the same account as a confirmation and any other as a deviation', () => {
    const before = [row(), row(), row(), row()];
    const hits = snapshotExpenseRuleHits(before, [0, 1, 2, 3], rules);
    const after = [
      row({ reviewedByUser: { action: 'accept' } }),
      row({ reviewedByUser: { action: 'manual' }, by: contractor(5, '201-00001') }),
      row({ reviewedByUser: { action: 'manual' }, by: contractor(6, '201-00006') }),
      row(),
    ];
    expect(expenseRuleEventsAfterReview(hits, after, rules, '2026-12')).toEqual([
      { kontrahentId: 1, ruleId: 'a', fingerprint: expenseRuleFingerprint(byAccount, owner), month: '2026-12', confirmed: 2, deviated: 1 },
    ]);
    expect(expenseRuleEventsAfterReview(hits, after, rules, null)).toEqual([]);
  });

  it('compares accounts, not contractors', () => {
    const all = [owner, contractor(5, '201-00001'), contractor(6, '201-00006')];
    expect(answerAgreesWithExpenseRule({ action: 'manual', manualContractorId: 5 }, owner, all)).toBe(true);
    expect(answerAgreesWithExpenseRule({ action: 'manual', manualRemainingCostId: 6 }, owner, all)).toBe(false);
    expect(answerAgreesWithExpenseRule({ action: 'reject' }, owner, all)).toBe(false);
  });

  it('points at another contractor that already has the same rule', () => {
    const second = contractor(2, '201-00002');
    expect(conflictingExpenseRule({ id: 'new', account: NRB, phrases: [] }, second, [owner, second])?.contractor.id).toBe(1);
    expect(conflictingExpenseRule({ id: 'new', account: OTHER, phrases: [] }, second, [owner, second])).toBeNull();
  });
});
