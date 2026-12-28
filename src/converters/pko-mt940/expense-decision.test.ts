/**
 * The order in which an expense is decided, through the whole PKO BP MT940
 * converter: guards, names, and last the AI, which only proposes.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { PKOBPMT940Converter } from './index';
import type { Kontrahent } from '../../shared/types';

const NRB = '61109010140000071219812874';

const contractor = (id: number, nazwa: string, konto: string): Kontrahent => ({
  id, nazwa, kontoKontrahenta: konto, typy: ['Kontrahent'], alternativeNames: [], createdAt: '',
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

  it('holds a row whose title quotes the account of another contractor', async () => {
    const contractors = [contractor(2, 'Spółka Przykładowa', '402-09'), contractor(3, 'Dźwigi Testowe', '201-00026')];
    const held = await convert(statement(['NIP 0000000000 20100026 FV 7']), contractors);
    expect(held.matchedContractor?.contractor?.id).toBe(2);
    expect(held.extracted.holdReason).toBe('title-account');
    expect(held.status).not.toBe('auto-approved');
    const plain = await convert(statement(['FV 7']), contractors);
    expect(plain.extracted.holdReason ?? null).toBeNull();
  });

  it('tells loan interest from capital by an alternative name that carries the zero', async () => {
    const contractors = [
      { ...contractor(4, 'Odsetki od kredytu I', '850-7'), alternativeNames: ['KAPITAŁ: 0,00'] },
      { ...contractor(5, 'Kredyt Testowy', '138-1'), alternativeNames: ['ODSETKI: 0,00'] },
    ];
    const bookedTo = async (capital: string, interest: string) => {
      const trn = await convert(statement([`KAPITAL: ${capital}`, `ODSETKI: ${interest}`, 'ODSETKI SKAPIT.: 0,00'], ''), contractors);
      return trn.matchedContractor?.contractor?.id ?? null;
    };
    expect(await bookedTo('0,00', '250,00')).toBe(4);
    expect(await bookedTo('250,00', '0,00')).toBe(5);
    expect(await bookedTo('200,00', '50,00')).toBeNull();
  });

  describe('when nothing but the AI is left', () => {
    const contractors = [contractor(6, 'Ogrodnik Testowy', '201-00011')];
    const withAI = async (answer: () => Promise<unknown>) => {
      const converter = new PKOBPMT940Converter({ aiProvider: 'none', useCache: false, contractors, addresses: [] });
      (converter as unknown as { aiExtractor: unknown }).aiExtractor = { matchContractorsBatch: answer };
      const result = await converter.convert(statement(['FV 12/2026']));
      return { ...result.processed[0], aiError: result.expenseAiError };
    };

    it('keeps its pick for a person to accept, however sure it is', async () => {
      const trn = await withAI(async () => [{ contractor: contractors[0], confidence: 98, matchedIn: 'desc-opt' }]);
      expect(trn.matchedContractor?.contractor?.id).toBe(6);
      expect(trn.extracted.holdReason).toBe('ai-guess');
      expect(trn.status).not.toBe('auto-approved');
    });

    it('leaves the expense unmatched when the AI cannot be reached', async () => {
      const trn = await withAI(async () => { throw new Error('overloaded'); });
      expect(trn.matchedContractor?.contractor ?? null).toBeNull();
      expect(trn.extracted.holdReason ?? null).toBeNull();
      // The conversion went through, but the user has to hear why the row is empty.
      expect((trn.aiError as Error).message).toBe('overloaded');
    });
  });
});
