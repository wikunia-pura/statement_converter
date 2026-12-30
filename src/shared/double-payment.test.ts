import { describe, expect, it } from 'vitest';
import { findDoublePayments, parsePreviewExpenses, type PaidExpense } from './double-payment';

const pay = (date: string, title: string, over: Partial<PaidExpense> = {}): PaidExpense => ({
  date,
  amount: 1234.5,
  title,
  payee: 'CIEPŁO TESTOWE S.A.',
  payeeAccount: '11111111111111111111111111',
  contractorAccount: '201-00003',
  ...over,
});
const second = (later: PaidExpense, earlier: PaidExpense) => findDoublePayments([later], [earlier])[0];

const KSEF = '1111111111-20261103-ABCDEF000001-3F';

describe('findDoublePayments — the same invoice', () => {
  it.each([
    ['one e-invoice number, broken by the bank', `${KSEF} 20100001 ____/NIP/1111111111`, '1111111111-20261103-ABCDEF0 00001-3F20100001 12_2026'],
    ['one e-invoice number, its end cut off', KSEF, '1111111111-20261103-ABCDEF000001-3'],
    ['one invoice number', 'FV 88/2026 TESTEX', 'R 88/2026 TESTEX DEZYNSEKCJA'],
    ['one number written with a zero', 'FVS/0081/03/26', 'FV NR81/03/2026'],
    ['one month, with and without the slash', 'ODPADY 08/2026', 'ODPADY M-C 082026'],
    ['the number a direct debit prints bare', `${KSEF} 225500000001`, '082000011111/NRR225500000001 ZAN8120000001'],
    ['one tax period', '/TI/N1111111111/OKR/26M10/SFP/PIT-4', '/TI/N1111111111/OKR/26M10/S FP/PIT-4'],
  ])('%s', (_, later, earlier) => {
    expect(second(pay('2026-11-28', later), pay('2026-11-02', earlier))).toMatchObject({ date: '2026-11-02', sameInvoice: true });
  });

  it('is looked for over 62 days', () => {
    expect(second(pay('2026-09-01', 'FV 88/2026'), pay('2026-07-01', 'FV 88/2026'))).not.toBeNull();
    expect(second(pay('2026-09-02', 'FV 88/2026'), pay('2026-07-01', 'FV 88/2026'))).toBeNull();
  });
});

describe('findDoublePayments — different invoices of one amount', () => {
  it.each([
    ['two e-invoices', KSEF, '1111111111-20261103-ABCDEF000002-11'],
    ['two numbers', 'FV 88/2026', 'FV 89/2026'],
    ['two months', 'ODPADY 07/2026', 'ODPADY 08/2026'],
    ['numbers that differ after the slash', 'FV 017733/262', 'FV 017733/263'],
    ['a letter added to the number', 'FV 05/09/2026', 'FV 05/09/2026/A'],
    ['two tax periods', 'N 1111111111 26M08 PIT-4', 'N 1111111111 26M07 PIT-4'],
    ['two quarters', 'N 1111111111 26K03 VAT-7K', 'N 1111111111 26K02 VAT-7K'],
    ['an e-invoice issued after the first payment', KSEF, 'fv 1234567890'],
  ])('%s', (_, later, earlier) => {
    expect(second(pay('2026-11-10', later), pay('2026-11-02', earlier))).toBeNull();
  });
});

describe('findDoublePayments — nothing to compare', () => {
  const debit = '/NIP/1111111111/IDP/5-1111/TYT/NRK';

  it('is reported within 13 days and says the numbers were not compared', () => {
    expect(second(pay('2026-11-17', debit), pay('2026-11-16', KSEF))).toMatchObject({ sameInvoice: false });
    expect(second(pay('2026-11-29', debit), pay('2026-11-16', KSEF))).not.toBeNull();
    expect(second(pay('2026-11-30', debit), pay('2026-11-16', KSEF))).toBeNull();
  });

  it('needs the same amount and the same payee', () => {
    expect(second(pay('2026-11-17', debit, { amount: 1234.51 }), pay('2026-11-16', KSEF))).toBeNull();
    const other = { payee: 'WODA TESTOWA', payeeAccount: '22', contractorAccount: '201-00004' };
    expect(second(pay('2026-11-17', debit, other), pay('2026-11-16', KSEF))).toBeNull();
    // Another account of one contractor, as with an account per invoice.
    expect(second(pay('2026-11-17', debit, { payeeAccount: '22' }), pay('2026-11-16', KSEF))).not.toBeNull();
    // 240-4 is shared by many people.
    const person = (payee: string, payeeAccount: string) => ({ payee, payeeAccount, contractorAccount: '240-4' });
    expect(second(pay('2026-11-17', 'dieta', person('ANNA TESTOWA', '1')), pay('2026-11-16', 'dieta', person('JAN PRÓBNY', '2')))).toBeNull();
  });

  it('leaves out money that pays no invoice', () => {
    for (const over of [
      { title: 'Założenie lokaty Overnight' },
      { title: 'SPŁATA KREDYTU 1/2026' },
      { title: 'zasilenie', contractorAccount: '140-1' },
      { title: 'zasilenie', payee: 'WSPÓLNOTA MIESZKANIOWA TESTOWA 1' },
    ]) {
      expect(second(pay('2026-11-17', '', over), pay('2026-11-16', '', over))).toBeNull();
    }
  });
});

describe('findDoublePayments — where the other payment is', () => {
  it('does not take a statement converted again for a second payment', () => {
    expect(second(pay('2026-11-16', 'FV 88/2026'), pay('2026-11-16', 'FV 88/2026'))).toBeNull();
  });

  it('reports the later of two in one statement, whatever their order', () => {
    const first = pay('2026-11-16', 'FV 88/2026');
    const later = pay('2026-11-18', 'FV 88/2026');
    expect(findDoublePayments([first, later], []).map(Boolean)).toEqual([false, true]);
    expect(findDoublePayments([later, first], []).map(Boolean)).toEqual([true, false]);
    expect(findDoublePayments([first, { ...first }], []).map(Boolean)).toEqual([false, true]);
  });

  it('prefers the payment with the same number to a nearer one without any', () => {
    const [found] = findDoublePayments([pay('2026-11-18', 'FV 88/2026')], [pay('2026-11-17', ''), pay('2026-11-02', 'FV 88/2026')]);
    expect(found).toMatchObject({ date: '2026-11-02', sameInvoice: true });
  });

  it('skips a payment without a date or an amount', () => {
    expect(second(pay('2026-11-16', 'FV 88/2026', { amount: NaN }), pay('2026-11-10', 'FV 88/2026'))).toBeNull();
    expect(second(pay('2026-11-16', 'FV 88/2026'), pay('2026-11-10', 'FV 88/2026', { amount: NaN }))).toBeNull();
    expect(second(pay('2026-11-16', 'FV 88/2026'), pay('2026-11-10', 'FV 88/2026', { date: null }))).toBeNull();
  });
});

describe('parsePreviewExpenses', () => {
  const rule = '━'.repeat(72);
  const file = (...blocks: string[]) =>
    `=== WPŁATY (INCOME) ===\n\n${rule}\n#1\n${rule}\n\n   Amount: 5 PLN\n\n=== WYDATKI (EXPENSES) ===\n${'='.repeat(80)}\n\n`
    + blocks.map((block, i) => `${rule}\n#${i + 1}\n${rule}\n\n${block}`).join('');
  const matched = '💼 MATCHED CONTRACTOR:\n   Contractor Name:       Testex\n   Contractor Account:    201-00007\n\n';
  const expected = {
    date: '2026-11-02', amount: 1234.5, title: 'FV 88/2026 usługa', payeeAccount: '11222233334444555566667777', contractorAccount: '201-00007',
  };
  const iban = 'PL11 2222 3333 4444 5555 6666 7777';

  it.each([
    ['MT940 (PKO BP, ING, Alior)',
      `📄 MT940 DATA:\n   Value Date:       261102\n   Entry Date:       1103\n   Transaction Type: D\n   Amount:           1234.5 PLN\n   Reference:        X\n\n   Description:\n   FV 88/2026 usługa\n\n   Counterparty:\n   TESTEX\n   UL. PRÓBNA 1\n   IBAN: ${iban}\n\n`,
      'TESTEX UL. PRÓBNA 1'],
    ['camt (BNP, BOŚ)',
      `📄 BNP DATA:\n   Booking Date:     2026-11-02\n   Value Date:       2026-11-01\n   Amount:           1234.5 PLN\n   TX Code:          T\n   Reference:        X\n\n   Description:\n   FV 88/2026 usługa\n\n   Counterparty:\n   TESTEX\n   (empty)\n   Account: ${iban}\n\n`,
      'TESTEX'],
    ['PKO SA',
      `📄 PKO SA EXP DATA:\n   Date:             02/11/2026\n   Amount:           1234.5 PLN\n   Transaction Code: 1\n   Raw Data:\n     Description:    FV 88/2026 usługa\n     Counterparty:   TESTEX\n     Account:        ${iban}\n\n`,
      'TESTEX'],
    ['PKO Biznes',
      `📄 PKO BIZNES DATA:\n   Date:             20261102\n   Operation Type:   Debit (Expense)\n   Amount:           1234.5 PLN\n   Reference:        X\n   Source File:      a.txt\n\n   Description:\n   FV 88/2026 usługa\n\n   Counterparty:\n   TESTEX\n   IBAN: ${iban}\n\n`,
      'TESTEX'],
    ['Bank Pocztowy',
      `📄 POCZTOWY DATA:\n   Value Date:       261102\n   Entry Date:       1102\n   Operation No.:    1\n   Amount:           1234.5 PLN\n   Bank Reference:   X\n\n   Description:\n   FV 88/2026 usługa\n\n   Counterparty:\n   TESTEX\n   IBAN: ${iban}\n\n   Account Owner:\n   WSPÓLNOTA TESTOWA\n\n`,
      'TESTEX'],
  ])('reads %s', (_, block, payee) => {
    expect(parsePreviewExpenses(file(block + matched, block))).toEqual([
      { ...expected, payee },
      { ...expected, payee, contractorAccount: null },
    ]);
  });

  it('reads Santander, which gives the payee as the second description and no account', () => {
    const block = '📄 XML DATA:\n   Transaction Code: 1\n   Execution Date:   2026-11-02\n   Creation Date:    2026-11-01\n   Amount:           1234.5 PLN\n   Account Value:    9 PLN\n   Real Value:       -1234.5 PLN\n\n   Description (base):\n   FV 88/2026 usługa\n\n   Description (optional):\n   TESTEX UL. PRÓBNA 1\n\n';
    expect(parsePreviewExpenses(file(block + matched))).toEqual([{ ...expected, payee: 'TESTEX UL. PRÓBNA 1', payeeAccount: '' }]);
  });

  it('keeps the place of an expense whose date and amount an older preview lost', () => {
    const [lost] = parsePreviewExpenses(file('   Date:             undefined\n   Amount:           undefined PLN\n   Raw Data:\n     Description:    opłata\n     Counterparty:   TESTEX\n     Account:        1\n\n'));
    expect(lost).toMatchObject({ date: null, amount: NaN, title: 'opłata' });
  });

  it('has nothing to say of a file without the section', () => {
    expect(parsePreviewExpenses('')).toEqual([]);
    expect(parsePreviewExpenses('=== WPŁATY (INCOME) ===\n')).toEqual([]);
  });
});
