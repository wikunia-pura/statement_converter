import { isConversionCancelled, throwIfCancelled } from './conversion-cancel';
/**
 * AI contractor matching for expenses — the batching/fallback/caching policy in
 * one place.
 *
 * Extracted from BaseConverter because a second caller needs exactly the same
 * behaviour: the "przelicz AI" button in the acceptance screen re-runs matching
 * for expenses the user hasn't resolved, long after the converter that produced
 * them is gone. Copying the loop would let the two drift silently — both would
 * still return plausible matches, just with different batch sizes, a different
 * fallback rule, or no MatchCache write.
 */

import { AIExtractor } from './ai-extractor';
import { AITransaction, MatchedContractor } from './ai-types';
import { ContractorMatcher } from './contractor-matcher';
import { MatchCache } from './match-cache';
import { contractorFromTitle, titleAccountIndex } from './title-account';
import { KontrahentTyp } from './types';
import logger from './logger';

/** Contractor roles an expense may be booked to. */
export const EXPENSE_MATCH_TYPES: KontrahentTyp[] = ['Kontrahent', 'Pozostałe koszty'];

/** How many pre-filtered candidates are offered per transaction. */
const CANDIDATES_PER_TRANSACTION = 10;

/** The size the prompt was measured with on past bookings. */
export const DEFAULT_EXPENSE_AI_BATCH_SIZE = 25;
export const DEFAULT_EXPENSE_AI_CONCURRENCY = 3;

/**
 * Batch lifecycle, reported so callers can drive their own progress UI.
 * `planned` fires once, before any request goes out.
 */
export type ExpenseAiProgressEvent =
  | { type: 'planned'; batches: number }
  | { type: 'started' }
  | { type: 'completed' };

export interface ExpenseAiMatchOptions {
  aiExtractor: AIExtractor;
  contractorMatcher: ContractorMatcher;
  /**
   * When provided, positive matches are remembered so the same recurring
   * payment skips the AI next month. Nulls are deliberately not cached — see
   * MatchCache's header.
   */
  matchCache?: MatchCache;
  batchSize?: number;
  concurrency?: number;
  onProgress?: (event: ExpenseAiProgressEvent) => void;
  /**
   * Given, a batch the AI fails on is reported here and its transactions come back
   * unmatched, while the other batches keep their answers. Without it one failing
   * batch rejects the whole call.
   */
  onBatchError?: (error: unknown) => void;
  /** Stops starting new batches once aborted ("Anuluj"). */
  signal?: AbortSignal;
}

/**
 * Run `worker` over `items` with at most `limit` in flight, preserving order.
 * With a `signal`, no new item starts once it is aborted — the ones in flight
 * finish, and the call rejects with the cancel error.
 */
export async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
  signal?: AbortSignal
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      throwIfCancelled(signal);
      const i = cursor++;
      if (i >= items.length) return;
      results[i] = await worker(items[i], i);
    }
  });

  await Promise.all(runners);
  return results;
}

/** Split `items` into contiguous chunks of at most `batchSize`. */
export function createBatches<T>(items: T[], batchSize: number): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    batches.push(items.slice(i, i + batchSize));
  }
  return batches;
}

/**
 * Match each transaction to a contractor using the AI.
 *
 * Returns one result per input transaction, in input order. Batches are
 * contiguous slices and their results are concatenated, so index alignment is
 * preserved. For a failing batch see `onBatchError`.
 */
export async function matchExpensesWithAI(
  transactions: AITransaction[],
  options: ExpenseAiMatchOptions
): Promise<MatchedContractor[]> {
  const {
    aiExtractor,
    contractorMatcher,
    matchCache,
    batchSize = DEFAULT_EXPENSE_AI_BATCH_SIZE,
    concurrency = DEFAULT_EXPENSE_AI_CONCURRENCY,
    onProgress,
    onBatchError,
    signal,
  } = options;

  if (transactions.length === 0) return [];

  const everyone = contractorMatcher.getAllByTypes(EXPENSE_MATCH_TYPES);
  const titleAccounts = titleAccountIndex(everyone);

  const batches = createBatches(transactions, Math.max(1, batchSize));
  onProgress?.({ type: 'planned', batches: batches.length });

  console.log(
    `   Processing ${batches.length} expense batches (${batchSize} txns each, concurrency=${concurrency})...`
  );

  const batchResults = await runWithConcurrency(
    batches,
    concurrency,
    async (batch, batchIdx) => {
      try {
        onProgress?.({ type: 'started' });

        // Names that resemble the text. Only hints: the whole book goes with every
        // request (once, prompt-cached), because an account chosen by what a transfer
        // is for resembles nothing in its text.
        const candidatesPerTransaction = batch.map((t) => {
          const top = contractorMatcher.getTopCandidates(
            t,
            CANDIDATES_PER_TRANSACTION,
            EXPENSE_MATCH_TYPES
          );
          // The account the title quotes comes first; it needs no resemblance of names.
          const quoted = contractorFromTitle(t.descBase, titleAccounts);
          return quoted ? [quoted, ...top.filter((c) => c.id !== quoted.id)] : top;
        });

        const matchedContractors = await aiExtractor.matchContractorsBatch(
          batch,
          candidatesPerTransaction,
          everyone
        );

        // Diagnostic logging: what the AI was hinted at and what it answered, so that
        // "AI ran but didn't match X" can be read in main.log.
        batch.forEach((t, j) => {
          const mc = matchedContractors[j];
          const hints = candidatesPerTransaction[j].map((c) => `#${c.id}:${c.nazwa}`).join(' | ') || '(brak)';
          logger.info(
            `[EXPENSE-AI] desc-opt="${t.descOpt || ''}" desc-base="${t.descBase}" | podobne: ${hints} | ` +
              `AI => ${mc.contractor ? `MATCH #${mc.contractor.id} "${mc.contractor.nazwa}" (conf ${mc.confidence})` : 'NULL'}` +
              `${mc.reasoning ? ` | reasoning: ${mc.reasoning}` : ''}`
          );
        });

        // Remember positive matches so the same recurring payment doesn't go
        // to the AI again next month.
        if (matchCache) {
          batch.forEach((t, j) => {
            const mc = matchedContractors[j];
            if (mc.contractor && mc.confidence > 0) {
              matchCache.set(t.descBase, t.descOpt, {
                contractorId: mc.contractor.id,
                confidence: mc.confidence,
                matchedIn: mc.matchedIn,
                reasoning: mc.reasoning,
              });
            }
          });
        }

        onProgress?.({ type: 'completed' });
        return matchedContractors;
      } catch (error) {
        console.error(`   ❌ Expense batch ${batchIdx + 1} failed:`, error);
        if (!onBatchError || isConversionCancelled(error)) throw error;
        onBatchError(error);
        onProgress?.({ type: 'completed' });
        return batch.map((): MatchedContractor => ({ contractor: null, confidence: 0, matchedIn: 'none' }));
      }
    },
    signal
  );

  return batchResults.flat();
}
