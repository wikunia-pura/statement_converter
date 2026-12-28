import { describe, expect, it } from 'vitest';
import type { PastBooking, PastExpense } from './payer-history';
import { previousExpenseChoice, previousIncomeChoice } from './previous-choice';

const NRB = '61109010140000071219812874';
const OTHER = '27114020040000300201355387';

const spent = (text: string, account: string, month: string, recipient: string | null = NRB): PastExpense => ({
  text, account, month, recipient, payment: `${text}|${month}`,
});
const paid = (text: string, apartment: string, month: string): PastBooking => ({
  text, apartment, account: `204-0000${apartment}`, month, payment: `${text}|${month}`,
});

describe('previousExpenseChoice', () => {
  it('goes by the recipient account, whatever the title says', () => {
    const history = [spent('FV 12/10 WODA', '201-00001', '2026-10'), spent('FV 9/11 WODA', '201-00001', '2026-11')];
    expect(previousExpenseChoice({ text: 'ROZLICZENIE 44', recipient: `PL${NRB}` }, history)).toEqual({
      account: '201-00001', month: '2026-11', count: 2, unanimous: true,
    });
  });

  it('tells two kinds of payment to one recipient apart by the title', () => {
    const history = [
      spent('PODATEK OD NIERUCHOMOSCI MIASTO TESTOWE', '220-3', '2026-10'),
      spent('GOSPODAROWANIE ODPADAMI MIASTO TESTOWE', '402-07', '2026-10'),
    ];
    expect(previousExpenseChoice({ text: 'GOSPODAROWANIE ODPADAMI 11/2026 MIASTO TESTOWE', recipient: NRB }, history)).toMatchObject({
      account: '402-07', unanimous: false,
    });
    expect(previousExpenseChoice({ text: 'OPLATA SKARBOWA', recipient: NRB }, history)).toBeNull();
  });

  it('offers nothing when the same payment went to two accounts', () => {
    const history = [spent('USLUGA SERWIS', '201-00001', '2026-10'), spent('USLUGA SERWIS', '201-00002', '2026-11')];
    expect(previousExpenseChoice({ text: 'USLUGA SERWIS', recipient: NRB }, history)).toBeNull();
  });

  it('falls back to the text when no account is known', () => {
    const history = [spent('WYNAGRODZENIE ZA LISTOPAD 2026 JAN TESTOWY', '231-1', '2026-11', null)];
    expect(previousExpenseChoice({ text: 'WYNAGRODZENIE ZA GRUDZIEN 2026 JAN TESTOWY' }, history)?.account).toBe('231-1');
    expect(previousExpenseChoice({ text: 'WYNAGRODZENIE ZA GRUDZIEN 2026 ANNA INNA' }, history)).toBeNull();
  });

  it('offers nothing for a refund', () => {
    const history = [spent('ZWROT NADPLATY JAN TESTOWY', '204-000011', '2026-11')];
    expect(previousExpenseChoice({ text: 'ZWROT NADPLATY JAN TESTOWY', recipient: NRB }, history)).toBeNull();
  });

  it('keeps the capital and the interest of a loan apart', () => {
    const capital = { ...spent('SPLATA KREDYTU KAPITAL', '138-1', '2026-11', null), loanPart: 'capital' as const };
    const interest = { ...spent('SPLATA KREDYTU KAPITAL', '850-7', '2026-11', null), loanPart: 'interest' as const };
    expect(previousExpenseChoice({ text: 'SPLATA KREDYTU KAPITAL', loanPart: 'capital' }, [capital, interest])?.account).toBe('138-1');
  });

  it('does not take another recipient for this one', () => {
    expect(previousExpenseChoice({ text: 'FV 1 WODA', recipient: OTHER }, [spent('FV 2 WODA', '201-00001', '2026-11')])).toBeNull();
  });
});

describe('previousIncomeChoice', () => {
  it('finds the apartment the payer was booked to', () => {
    const history = [paid('OPLATA ZA LISTOPAD ANNA TESTOWA', '15', '2026-11'), paid('OPLATA JAN INNY', '7', '2026-11')];
    expect(previousIncomeChoice('OPLATA ZA GRUDZIEN ANNA TESTOWA', history)).toMatchObject({ apartment: '15', month: '2026-11', unanimous: true });
  });

  it('needs the same numbers when one payer has several apartments', () => {
    const history = [paid('CZYNSZ LOK 15 ANNA TESTOWA', '15', '2026-11'), paid('CZYNSZ LOK 16 ANNA TESTOWA', '16', '2026-11')];
    expect(previousIncomeChoice('CZYNSZ LOK 16 ANNA TESTOWA', history)?.apartment).toBe('16');
    expect(previousIncomeChoice('CZYNSZ ANNA TESTOWA', history)).toBeNull();
  });
});
