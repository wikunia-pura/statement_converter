import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AIExtractor } from './ai-extractor';
import type { AITransaction } from './ai-types';
import { ContractorMatcher } from './contractor-matcher';
import { ConversionCancelledError } from './conversion-cancel';
import { matchExpensesWithAI } from './expense-ai-matcher';
import type { Kontrahent } from './types';

const supplier: Kontrahent = { id: 1, nazwa: 'Ogrodnik Testowy', kontoKontrahenta: '201-00011', typy: ['Kontrahent'], createdAt: '' };
const tx = (descBase: string): AITransaction => ({ descBase, descOpt: '', exeDate: '', value: 10 });

const run = (failure: Error, onBatchError?: (error: unknown) => void) =>
  matchExpensesWithAI([tx('FV 1'), tx('FV 2'), tx('FV 3')], {
    aiExtractor: {
      matchContractorsBatch: async ([only]: AITransaction[]) => {
        if (only.descBase === 'FV 2') throw failure;
        return [{ contractor: supplier, confidence: 90, matchedIn: 'desc-base' }];
      },
    } as unknown as AIExtractor,
    contractorMatcher: new ContractorMatcher([supplier]),
    batchSize: 1,
    onBatchError,
  });

describe('matchExpensesWithAI — a batch the AI fails on', () => {
  beforeAll(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterAll(() => vi.restoreAllMocks());

  it('costs only its own transactions, and is reported', async () => {
    const errors: unknown[] = [];
    const out = await run(new Error('overloaded'), (error) => errors.push(error));
    expect(out.map((match) => match.contractor?.id ?? null)).toEqual([1, null, 1]);
    expect(errors).toHaveLength(1);
  });

  it('rejects the call when nobody listens, and always when the user cancelled', async () => {
    await expect(run(new Error('overloaded'))).rejects.toThrow('overloaded');
    await expect(run(new ConversionCancelledError(), () => {})).rejects.toBeInstanceOf(ConversionCancelledError);
  });
});
