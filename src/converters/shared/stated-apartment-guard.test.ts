/**
 * Two doubts about the apartment number that the converter must put to the user
 * instead of booking: the transfer title names another apartment than the one read
 * from the payer's address, and a number the bank cut in two ("m8 9").
 * All data below is synthetic.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { PKOBPMT940Converter } from '../pko-mt940/index';
import type { Adres, ApartmentMapping } from '../../shared/types';
import { HELD_BACK_CONFIDENCE } from '../../shared/apartment-account';

beforeAll(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterAll(() => vi.restoreAllMocks());

const run = async (title: string, address: string, mappings: ApartmentMapping[] = [], aiReads?: string) => {
  const community = { id: 1, nazwa: 'Testowa 4', alternativeNames: [], apartmentMappings: mappings } as unknown as Adres;
  const content = [
    ':20:TEST01',
    ':25:/PL00123456780000000000000001',
    ':28C:11',
    ':60F:C261101PLN1000,00',
    ':61:2611090109C765,88NU12NONREF//1',
    ':86:020',
    `~20${title}`,
    '~32JAN TESTOWY',
    `~33${address}`,
    '~38PL11102011110000110200111111',
    ':62F:C261130PLN1765,88',
    '-',
  ].join('\r\n');
  const converter = new PKOBPMT940Converter({ aiProvider: 'none', useCache: false, addresses: [community] });
  if (aiReads) {
    const confidence = { address: 95, apartment: 95, tenantName: 95, overall: 95 };
    const answer = { streetName: 'Testowa', buildingNumber: '4', fullAddress: 'Testowa 4', apartmentNumber: aiReads, confidence, warnings: [] };
    (converter as unknown as { aiExtractor: unknown }).aiExtractor = { extractBatch: async () => [answer] };
  }
  return (await converter.convert(content)).processed[0];
};

describe('the title names another apartment than the payer\'s address', () => {
  it('is held, with both numbers', async () => {
    const trn = await run('OPLATA ZA LOKAL 110', 'UL. TESTOWA 4/49');
    expect(trn.status).not.toBe('auto-approved');
    expect(trn.extracted.confidence.overall).toBeLessThanOrEqual(HELD_BACK_CONFIDENCE);
    const numbers = [trn.extracted.apartmentNumber, ...(trn.extracted.statedApartments ?? [])];
    expect(trn.extracted.holdReason).toBe('other-apartment');
    expect(numbers.sort()).toEqual(['110', '49']);
  });

  it('books the row as before when both agree', async () => {
    const trn = await run('OPLATA ZA LOKAL 49', 'UL. TESTOWA 4/49');
    expect(trn.extracted.apartmentNumber).toBe('49');
    expect(trn.extracted.holdReason ?? null).toBeNull();
    expect(trn.status).toBe('auto-approved');
  });

  it('leaves a row decided by a rule to the rule\'s own check', async () => {
    const rule = { id: 'r1', matchText: 'JAN TESTOWY', apartmentNumber: '49' } as ApartmentMapping;
    const trn = await run('OPLATA ZA LOKAL 110', 'UL. TESTOWA 4/49', [rule]);
    expect(trn.extracted.apartmentNumber).toBe('49');
    expect(trn.extracted.holdReason).not.toBe('other-apartment');
  });
});

describe('a number the bank cut in two', () => {
  it('"4m8 9" gets no number from the matcher', async () => {
    const trn = await run('CZYNSZ LISTOPAD', 'UL. TESTOWA 4m8 9');
    expect(trn.extracted.apartmentNumber).toBeNull();
    expect(trn.status).not.toBe('auto-approved');
  });

  it('is held when the AI answers 8, however sure it is', async () => {
    const trn = await run('CZYNSZ LISTOPAD', 'UL. TESTOWA 4m8 9', [], '8');
    expect(trn.extracted.apartmentNumber).toBe('8');
    expect(trn.extracted.holdReason).toBe('split-number');
    expect(trn.extracted.confidence.overall).toBeLessThanOrEqual(HELD_BACK_CONFIDENCE);
    expect(trn.status).not.toBe('auto-approved');
  });
});
