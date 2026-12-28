import { describe, it, expect } from 'vitest';
import { apartmentKey, bookedElsewhere, parsePreviewIncomes, pastBookings, pastExpenses } from './payer-history';

const LINE = '━'.repeat(40);

/** A preview file as the converter writes it; an amount of null is the old PKO SA "undefined". */
const preview = (incomes: Array<{ amount: string | null; title: string; payer: string }>): string =>
  [
    '=== PRZYCHODY (INCOMES) ===',
    ...incomes.flatMap(({ amount, title, payer }, at) => [
      LINE,
      `#${at + 1}`,
      LINE,
      `  Amount: ${amount ?? 'undefined'}`,
      `  Description: ${title}`,
      `  Counterparty: ${payer}`,
      '  IBAN: 00000000000000000000000000',
      '🔍 EXTRACTED:',
      '  Apartment: 99',
    ]),
    '=== WYDATKI (EXPENSES) ===',
    LINE,
    '#1',
    LINE,
    '  Amount: 10.00',
  ].join('\n');

const HEADER = 'nr_dok\tnr_poz\tdata_p\ttresc\tkwota\tk_wn\tk_ma';
const booked = (no: number, title: string, amount: string, account: string): string[] => [
  `1\t${no}\t5.11.2026\t${title}\t${amount}\t131-1\t   -`,
  `1\t${no + 1}\t5.11.2026\t${title}\t${amount}\t   -\t${account}`,
];

const apartmentOf = (account: string): string | null =>
  account.startsWith('204-') ? apartmentKey(account.slice(4)) : null;

const two = [
  { amount: '500.00', title: 'CZYNSZ', payer: 'ANNA TESTOWA' },
  { amount: '300.00', title: 'OPLATA', payer: 'JAN INNY' },
];

describe('parsePreviewIncomes', () => {
  it('keeps the title and the payer, not the account number or what the app recognised', () => {
    expect(parsePreviewIncomes(preview(two))).toEqual([
      { amount: 500, text: 'CZYNSZ ANNA TESTOWA', recipient: null },
      { amount: 300, text: 'OPLATA JAN INNY', recipient: null },
    ]);
  });
});

describe('pastBookings', () => {
  it('lays the two files side by side', () => {
    const accounting = [HEADER, ...booked(1, 'CZYNSZ', '500,00', '204-000015'), ...booked(3, 'OPLATA', '300,00', '204-000007')].join('\n');
    expect(pastBookings(preview(two), accounting, apartmentOf)?.map(({ text, apartment, month }) => [text, apartment, month])).toEqual([
      ['CZYNSZ ANNA TESTOWA', '15', '2026-11'],
      ['OPLATA JAN INNY', '7', '2026-11'],
    ]);
  });

  it('is not used when an amount or the number of incomes differs', () => {
    const wrongAmount = [HEADER, ...booked(1, 'CZYNSZ', '501,00', '204-000015'), ...booked(3, 'OPLATA', '300,00', '204-000007')].join('\n');
    expect(pastBookings(preview(two), wrongAmount, apartmentOf)).toBeNull();
    const oneMissing = [HEADER, ...booked(1, 'CZYNSZ', '500,00', '204-000015')].join('\n');
    expect(pastBookings(preview(two), oneMissing, apartmentOf)).toBeNull();
  });

  it('compares titles where an old preview has no amount', () => {
    const old = preview(two.map((income) => ({ ...income, amount: null })));
    const accounting = [HEADER, ...booked(1, 'CZYNSZ', '500,00', '204-000015'), ...booked(3, 'OPLATA', '300,00', '204-000007')].join('\n');
    expect(pastBookings(old, accounting, apartmentOf)).toHaveLength(2);
    expect(pastBookings(old, accounting.replaceAll('OPLATA', 'ZALICZKA'), apartmentOf)).toBeNull();
  });
});

describe('bookedElsewhere', () => {
  const history = ['15', '15', '7'].map((apartment, at) => ({
    text: 'CZYNSZ Anna  Testową',
    account: `204-0000${apartment.padStart(2, '0')}`,
    apartment,
    month: `2026-0${at + 1}`,
    payment: String(at),
  }));

  it('counts what went to apartments the rule does not book to', () => {
    expect(bookedElsewhere('ANNA TESTOWA', [{ apartmentNumber: '007' }], history)).toEqual([
      { apartment: '15', account: '204-000015', count: 2, lastMonth: '2026-02' },
    ]);
  });

  it('knows the rule’s apartment by its own account too', () => {
    expect(bookedElsewhere('ANNA TESTOWA', [{ apartmentNumber: 'X', kontoLokalu: '204-000015' }, { apartmentNumber: '7' }], history)).toEqual([]);
  });
});

describe('pastExpenses', () => {
  const spent = [
    '=== WYDATKI (EXPENSES) ===',
    ...[
      ['-10.00', 'FV 1', 'FIRMA A', 'PL61109010140000071219812874'],
      ['-20.00', 'FV 2', 'FIRMA B', ''],
    ].flatMap(([amount, title, payee, iban], at) => [
      LINE, `#${at + 1}`, LINE, `  Amount: ${amount}`, `  Description: ${title}`, `  Counterparty: ${payee}`, `  IBAN: ${iban}`,
      '💼 MATCHED CONTRACTOR:', '   Contractor Name: X', '',
    ]),
  ].join('\n');
  const line = (title: string, amount: string, debit: string) => `1\t1\t5.11.2026\t${title}\t${amount}\t${debit}\t131-1`;

  it('takes the account each expense was finally booked to', () => {
    const accounting = [HEADER, ...booked(1, 'CZYNSZ', '500,00', '204-000015'), line('NIEROZPOZNANY KONTRAHENT #1 FV 1', '10,00', '   -'), line('FV 2', '20,00', '201-00002')].join('\n');
    expect(pastExpenses(spent, accounting)).toEqual([
      { text: 'FV 2 FIRMA B', recipient: null, account: '201-00002', month: '2026-11', payment: '5.11.2026|20,00|FV 2' },
    ]);
    const both = [HEADER, line('FV 1', '10,00', '201-00001'), line('FV 2', '20,00', '201-00002')].join('\n');
    expect(pastExpenses(spent, both)?.[0]).toMatchObject({ recipient: '61109010140000071219812874', account: '201-00001' });
  });

  it('is not used when an amount differs', () => {
    expect(pastExpenses(spent, [HEADER, line('FV 1', '11,00', '201-00001'), line('FV 2', '20,00', '201-00002')].join('\n'))).toBeNull();
  });
});
