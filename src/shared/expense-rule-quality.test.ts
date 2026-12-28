import { describe, expect, it } from 'vitest';
import { expenseRuleWarnings } from './expense-rule-quality';
import type { PastExpense } from './payer-history';

const RECIPIENT = '61109010140000071219812874';
const past = (account: string, month: string, text = 'FAKTURA 1 ZIELEN SP Z O.O.'): PastExpense => ({
  text, recipient: RECIPIENT, account, month, payment: `${account}${month}${text}`,
});
const kinds = (...args: Parameters<typeof expenseRuleWarnings>) => expenseRuleWarnings(...args).map((w) => w.kind);

describe('expenseRuleWarnings', () => {
  it('has nothing to say about an account that always went to the same place', () => {
    expect(kinds({ account: RECIPIENT, phrases: [] }, '201-00001', { past: [past('201-00001', '2026-10')] })).toEqual([]);
  });

  it('names the other accounts this recipient was booked to', () => {
    expect(
      expenseRuleWarnings({ account: RECIPIENT, phrases: [] }, '201-00001', {
        past: [past('201-00001', '2026-08'), past('402-01', '2026-09'), past('402-01', '2026-11')],
      }),
    ).toEqual([{ kind: 'booked-elsewhere', accounts: [{ account: '402-01', count: 2, lastMonth: '2026-11' }] }]);
  });

  it('looks only at the transfers the phrase takes', () => {
    expect(
      kinds({ account: RECIPIENT, phrases: ['ZIELEN SP'] }, '201-00001', { past: [past('402-01', '2026-09', 'CZYNSZ')] }),
    ).toEqual([]);
  });

  it('warns about a phrase that fits one transfer only', () => {
    expect(kinds({ phrases: ['ZIELEN SP Z O.O. 12.10.2026'] }, '201-1')).toEqual(['dated']);
    expect(kinds({ phrases: ['WYNAGRODZENIE LISTOPAD'] }, '201-1')).toEqual(['month']);
  });

  it('minds a short phrase only when no account narrows it', () => {
    expect(kinds({ phrases: ['ABC'] }, '201-1')).toEqual(['short-phrase']);
    expect(kinds({ account: RECIPIENT, phrases: ['ABC'] }, '201-1')).toEqual([]);
  });

  it('names the statement rows the rule would take from another contractor', () => {
    const row = { description: 'CZYNSZ', counterparty: 'ZIELEN SP Z O.O.', recipient: RECIPIENT, account: '402-01' };
    expect(kinds({ account: RECIPIENT, phrases: [] }, '201-1', { payments: [row] })).toEqual(['catches-others']);
    expect(kinds({ account: RECIPIENT, phrases: [] }, '402-01', { payments: [row] })).toEqual([]);
  });

  it('warns that a loan account takes both parts of the instalment', () => {
    expect(kinds({ account: RECIPIENT, phrases: [] }, '850-7', { loanPart: 'interest' })).toEqual(['loan']);
    expect(kinds({ account: RECIPIENT, phrases: ['ODSETKI UMOWA'] }, '850-7', { loanPart: 'interest' })).toEqual([]);
  });
});
