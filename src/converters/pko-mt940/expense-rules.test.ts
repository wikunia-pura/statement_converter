/**
 * The order in which an expense is decided, through the whole PKO BP MT940
 * converter: guards, contractor rules, names, and what a title says by itself.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { PKOBPMT940Converter } from './index';
import type { ExpenseRule, Kontrahent } from '../../shared/types';

const NRB = '61109010140000071219812874';

const contractor = (id: number, nazwa: string, konto: string, reguly: ExpenseRule[] = []): Kontrahent => ({
  id, nazwa, kontoKontrahenta: konto, typy: ['Kontrahent'], alternativeNames: [], reguly, createdAt: '',
});

const statement = (title: string[], name = 'SPOLKA PRZYKLADOWA', amount = '250,00', kind = 'D') => [
  ':20:TEST01',
  ':25:/PL00123456780000000000000001',
  ':28C:1/2026',
  ':60F:C260101PLN9000,00',
  `:61:2601100110${kind}${amount}N641NONREF//1`,
  ':86:641',
  '~00PRZELEW',
  ...title.map((part, i) => `~${20 + i}${part}`),
  `~32${name}`,
  `~38PL${NRB}`,
  ':62F:C260131PLN8750,00',
  '-',
].join('\r\n');

const convert = async (content: string, contractors: Kontrahent[]) =>
  (await new PKOBPMT940Converter({ aiProvider: 'none', contractors, addresses: [] }).convert(content)).processed[0];

describe('PKO BP MT940 — how an expense is decided', () => {
  beforeAll(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterAll(() => vi.restoreAllMocks());

  it('a rule on the recipient account decides a transfer no name matches', async () => {
    const trn = await convert(statement(['FV 12/2026']), [contractor(1, 'Woda Testowa', '201-00001', [{ id: 'r', account: NRB, phrases: [] }])]);
    expect(trn.matchedContractor?.contractor?.id).toBe(1);
    expect(trn.extracted.matchedExpenseRule).toEqual({ kontrahentId: 1, ruleId: 'r' });
    expect(trn.status).toBe('auto-approved');
  });

  it('a rule beats a name that says otherwise', async () => {
    const trn = await convert(statement(['FV 12/2026']), [
      contractor(1, 'Woda Testowa', '201-00001', [{ id: 'r', account: NRB, phrases: [] }]),
      contractor(2, 'Spółka Przykładowa', '201-00002'),
    ]);
    expect(trn.matchedContractor?.contractor?.id).toBe(1);
  });

  it('a rule that agrees with the name leaves the row to the name', async () => {
    const trn = await convert(statement(['FV 12/2026']), [
      contractor(2, 'Spółka Przykładowa', '201-00002', [{ id: 'r', account: NRB, phrases: [] }]),
    ]);
    expect(trn.matchedContractor?.contractor?.id).toBe(2);
    expect(trn.extracted.matchedExpenseRule).toBeUndefined();
  });

  it('holds a row whose title quotes the account of another contractor', async () => {
    const contractors = [contractor(2, 'Spółka Przykładowa', '402-09'), contractor(3, 'Dźwigi Testowe', '201-00026')];
    const held = await convert(statement(['NIP 0000000000 20100026 FV 7']), contractors);
    expect(held.matchedContractor?.contractor?.id).toBe(2);
    expect(held.extracted.holdReason).toBe('title-account');
    expect(held.status).not.toBe('auto-approved');
    const plain = await convert(statement(['FV 7']), contractors);
    expect(plain.extracted.holdReason ?? null).toBeNull();
  });

  it('books loan interest by the split in the title and leaves capital to the user', async () => {
    const contractors = [contractor(4, 'Odsetki od kredytu I', '850-7')];
    const interest = await convert(statement(['KAPITAL: 0,00', 'ODSETKI: 250,00', 'ODSETKI SKAPIT.: 0,00'], 'BANK TESTOWY'), contractors);
    expect(interest.matchedContractor?.contractor?.id).toBe(4);
    expect(interest.status).toBe('auto-approved');
    const twoLoans = [...contractors, contractor(5, 'Odsetki od kredytu II', '850-71')];
    const unsure = await convert(statement(['KAPITAL: 0,00', 'ODSETKI: 250,00', 'ODSETKI SKAPIT.: 0,00'], 'BANK TESTOWY'), twoLoans);
    expect(unsure.matchedContractor?.contractor?.id).toBe(4);
    // From 70 up only a hold keeps an expense off the books, not the status.
    expect(unsure.extracted.holdReason).toBe('loan-choice');
    expect(interest.extracted.holdReason ?? null).toBeNull();
    const capital = await convert(statement(['KAPITAL: 250,00', 'ODSETKI: 0,00', 'ODSETKI SKAPIT.: 0,00'], 'BANK TESTOWY'), contractors);
    expect(capital.matchedContractor?.contractor ?? null).toBeNull();
  });
});
