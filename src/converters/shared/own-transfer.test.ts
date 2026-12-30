/**
 * A transfer between two accounts of one community goes to the contractor entry
 * marked for it, on both statements, whatever its title says.
 * All data below is synthetic; 149-7 is on purpose no account anybody uses.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { PKOBPMT940Converter } from '../pko-mt940/index';
import { OWN_TRANSFER_TYP } from '../../shared/own-transfer';
import type { Adres, Kontrahent, KontrahentTyp } from '../../shared/types';

beforeAll(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterAll(() => vi.restoreAllMocks());

const RUNNING = '00123456780000000000000001';
const FUND = '00123456780000000000000002';
const FOREIGN = '00123456780000000000000003';

const community = {
  id: 1, nazwa: 'Testowa 4', alternativeNames: [], apartmentMappings: [],
  accountNumbers: [RUNNING, FUND], accountTypes: { [RUNNING]: 4, [FUND]: 5 },
} as unknown as Adres;

const entry = (id: number, nazwa: string, kontoKontrahenta: string, typy: KontrahentTyp[]): Kontrahent =>
  ({ id, nazwa, kontoKontrahenta, typ: 'Kontrahent', typy, alternativeNames: [] }) as unknown as Kontrahent;
const marked = entry(1, 'Przelewy wewnętrzne', '149-7', [OWN_TRANSFER_TYP]);
/** The community itself among the contractors: the name match would take it. */
const itself = entry(2, 'Wspólnota Mieszkaniowa Testowa 4', '201-00777', ['Kontrahent', 'Pozostałe przychody']);

const run = async (own: string, other: string, mark: 'C' | 'D' | 'RC' | 'RD', contractors: Kontrahent[], title = 'ZASILENIE') => {
  const content = [
    ':20:TEST01',
    `:25:/PL${own}`,
    ':28C:11',
    ':60F:C261101PLN90000,00',
    `:61:2611090109${mark}10000,00NU12NONREF//1`,
    ':86:020',
    `~20${title}`,
    '~32WSPOLNOTA MIESZKANIOWA',
    '~33TESTOWA 4',
    `~38PL${other}`,
    ':62F:C261130PLN80000,00',
    '-',
  ].join('\r\n');
  const converter = new PKOBPMT940Converter({ aiProvider: 'none', useCache: false, addresses: [community], contractors });
  return (await converter.convert(content)).processed[0];
};

describe('a transfer between the community\'s own accounts', () => {
  it('is booked as an expense to the marked entry, ahead of the payee\'s name', async () => {
    const trn = await run(RUNNING, FUND, 'D', [itself, marked]);
    expect(trn.transactionType).toBe('expense');
    expect(trn.matchedContractor?.contractor?.kontoKontrahenta).toBe('149-7');
    expect(trn.status).toBe('auto-approved');
  });

  it('is booked as income to the same entry on the other statement', async () => {
    const trn = await run(FUND, RUNNING, 'C', [itself, marked]);
    expect(trn.transactionType).toBe('income');
    expect(trn.extracted.accountOverride).toBe('149-7');
    expect(trn.status).toBe('auto-approved');
  });

  it('changes nothing while no entry, or two, are marked', async () => {
    const second = entry(3, 'Drugi', '149-8', [OWN_TRANSFER_TYP]);
    for (const contractors of [[itself], [itself, marked, second]]) {
      const trn = await run(RUNNING, FUND, 'D', contractors);
      expect(trn.matchedContractor?.contractor?.kontoKontrahenta).toBe('201-00777');
    }
  });

  it('leaves an overnight deposit and a stranger\'s account alone', async () => {
    for (const other of [RUNNING, FOREIGN]) {
      const expense = await run(RUNNING, other, 'D', [marked]);
      expect(expense.matchedContractor?.contractor ?? null).toBeNull();
      const income = await run(RUNNING, other, 'C', [marked]);
      expect(income.extracted.accountOverride ?? null).toBeNull();
    }
  });

  it('holds a storno for review on both sides', async () => {
    for (const [own, other, mark] of [[RUNNING, FUND, 'RC'], [FUND, RUNNING, 'RD']] as const) {
      const trn = await run(own, other, mark, [marked]);
      expect(trn.status).not.toBe('auto-approved');
    }
  });

  it('holds the row when the entry\'s account is not an account symbol', async () => {
    const broken = { ...marked, kontoKontrahenta: 'brak' };
    expect((await run(RUNNING, FUND, 'D', [broken])).status).not.toBe('auto-approved');
    expect((await run(FUND, RUNNING, 'C', [broken])).status).not.toBe('auto-approved');
  });
});
