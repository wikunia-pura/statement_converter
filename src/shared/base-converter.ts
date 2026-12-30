/**
 * BaseConverter - Abstract base class for all bank statement converters
 * 
 * Provides the complete processing pipeline:
 *   parse → filter → split income/expense → regex/cache → AI → generate result
 * 
 * Subclasses only need to implement format-specific operations:
 *   - doParse(): parse the raw file
 *   - doFilter(): filter unwanted transactions
 *   - isIncome(): determine income vs. expense
 *   - normalize(): convert to NormalizedTransaction for AI/cache/matching
 *   - extractWithRegex(): format-specific regex extraction
 *   - buildRawData(): build rawData for ExtractedData
 *   - createCsvExporter(): return the format-specific CsvExporter
 */

import { ConversionCancelledError, throwIfCancelled } from './conversion-cancel';
import { AppError } from './app-errors';
import * as path from 'path';
import { AIExtractor } from './ai-extractor';
import { ExtractionCache, extractionCacheScope } from './extraction-cache';
import { MatchCache } from './match-cache';
import { AddressMatcher, AddressMatchResult } from './address-matcher';
import { ContractorMatcher, MatchedContractor, GLUED_MATCH_CONFIDENCE, SHORT_MATCH_CONFIDENCE } from './contractor-matcher';
import {
  EXPENSE_MATCH_TYPES,
  DEFAULT_EXPENSE_AI_BATCH_SIZE,
  createBatches,
  matchExpensesWithAI,
  runWithConcurrency,
} from './expense-ai-matcher';
import { Kontrahent, Adres, KontrahentTyp, DroppedStatementLine, MatchedRuleRef, ReviewHoldReason } from './types';
import { contractorFromTitle, titleAccountIndex } from './title-account';
import { isOwnTransfer, OWN_TRANSFER_TYP, ownTransferEntry } from './own-transfer';
import {
  INVALID_ACCOUNT_WARNING,
  needsExplicitAccount,
  apartmentGlueInText,
  apartmentSplitInText,
  apartmentWidthImplausible,
  apartmentIsDateOrAmount,
  apartmentMissingFromText,
  apartmentAtCut,
  isAccountSymbol,
  HELD_BACK_CONFIDENCE,
} from './apartment-account';

const INCOME_MATCH_TYPES: KontrahentTyp[] = ['Pozostałe przychody'];

const OWN_TRANSFER_REASON = 'Przelew między kontami tej samej wspólnoty (numery obu kont są w Adresach)';

/**
 * An expense whose contractor name the bank glued to the next word: booked
 * like 10.1.0's space-insensitive match (88), above the expense review gate.
 */
const GLUED_EXPENSE_CONFIDENCE = 88;

/** The warning a held row carries in the preview file, per reason. */
const HOLD_WARNINGS: Record<ReviewHoldReason, string> = {
  'reversal': 'Reversal (storno) entry - held for review, never booked automatically',
  'batch-booking': 'Batch entry with several counterparties - held for review',
  'invalid-account': INVALID_ACCOUNT_WARNING,
  'ai-answer-missing': 'AI returned no usable answer for this transaction - held for review',
  'glued-name': 'Contractor name glued to the neighbouring text - confirm the contractor',
  'short-name': 'Contractor found only by a two-character name - confirm the contractor',
  'foreign-address': 'Apartment number taken from an address on another street (the payer\'s own home?) - confirm the apartment',
  'other-apartment': 'The transfer title names another apartment than the one recognized - confirm the apartment',
  'split-number': 'The apartment number is followed by loose digits - the bank may have cut one number in two, confirm the apartment',
  'virtual-account-debit': 'Debit marked as a virtual-account (SWRK) movement - check it before booking',
  'truncated-field': 'The apartment number ends where the bank cut the field off at its length limit - it may be longer, check the PDF statement',
  'ai-guess': 'The AI picked this contractor - confirm it',
  'title-account': 'The title quotes the account of another contractor than the one matched - check which is right',
};

/**
 * The confidence an income row is gated on: its apartment confidence, but never
 * more than the overall score.
 *
 * The overall score is the average of address, apartment and tenant — so an
 * apartment the AI was only 40% sure of, next to a confident address and name,
 * averaged out at 80 and was booked without review. The apartment is what decides
 * where the money goes, so it is what the gate reads; taking the lower of the two
 * keeps every row the average used to hold back still held.
 */
export function incomeGateConfidence(extracted: {
  confidence: { apartment: number; overall: number };
}): number {
  const { apartment, overall } = extracted.confidence;
  return Math.min(
    Number.isFinite(apartment) ? apartment : 0,
    Number.isFinite(overall) ? overall : 0,
  );
}

// ============================================================
// Shared interfaces
// ============================================================

/**
 * Normalized transaction format used by AI extractor, cache, and contractor matcher.
 * Every converter normalizes its raw transactions into this before AI/matching.
 */
export interface NormalizedTransaction {
  descBase: string;
  descOpt: string;
  /** Subfields of a glued descBase / descOpt, for contractor matching only (see AITransaction). */
  descBaseParts?: string[];
  descOptParts?: string[];
  exeDate: string;
  creatDate: string;
  value: number;
  accValue: number;
  realValue: number;
  trnCode: string;
  /**
   * The text fields the bank cut off at the format's length limit in the middle
   * of a token, each as it reads in descBase / descOpt. Whatever stood past the
   * limit is gone, so the last token of each may be the head of a longer one
   * ("…103M4" of "103M43"). Set by every converter from the raw fields, which
   * alone show where the cut fell (see converters/shared/field-cut.ts); absent
   * when nothing was cut or the format has no fixed limit.
   */
  cutFields?: string[];
}

/**
 * Shared converter configuration.
 * Per-converter configs can extend this with extra fields.
 */
export interface BaseConverterConfig {
  aiProvider: 'anthropic' | 'openai' | 'ollama' | 'none';
  apiKey?: string;
  model?: string;
  useBatchProcessing: boolean;
  batchSize: number;
  confidenceThresholds: {
    autoApprove: number;
    needsReview: number;
  };
  useCache: boolean;
  useRegexFirst: boolean;
  skipNegativeAmounts: boolean;
  contractors?: Kontrahent[];
  addresses?: Adres[];
  language?: 'pl' | 'en';
  /** Optional file path for cross-session extraction cache persistence. */
  cachePath?: string;
  /** Max concurrent AI batches per phase. Defaults to 3. */
  aiConcurrency?: number;
}

/**
 * Extracted data from a transaction (shared structure).
 * rawData is converter-specific so it's typed as Record<string, any>.
 */
export interface BaseExtractedData {
  streetName: string | null;
  buildingNumber: string | null;
  apartmentNumber: string | null;
  fullAddress: string | null;
  tenantName: string | null;
  confidence: {
    address: number;
    apartment: number;
    tenantName: number;
    overall: number;
  };
  extractionMethod: 'regex' | 'ai' | 'hybrid' | 'cache' | 'manual';
  reasoning?: string;
  warnings: string[];
  rawData: Record<string, any>;
  /** True when the apartment number came from a user-defined ApartmentMapping rule. */
  matchedByManualMapping?: boolean;
  /** The rule that matched, when `matchedByManualMapping` — decided at the review gate, never cached. */
  matchedRule?: MatchedRuleRef;
  /**
   * Account symbol that overrides the default `prefix + zero-padded number` rule.
   * Set from an apartment rule's "konto lokalu", or by the user in the review screen.
   */
  accountOverride?: string | null;
  /**
   * True when the apartment number carries a letter (17A) and no account symbol is
   * known for it, so the transaction must not be booked automatically.
   */
  needsAccount?: boolean;
  /** Why the row is held for review whatever its confidence (storno, batch entry…). */
  holdReason?: ReviewHoldReason;
  /** The cut field the apartment number was read from the end of (see apartmentAtCut). */
  truncatedField?: string | null;
  /** The apartments the title names instead of the one read (hold `other-apartment`). */
  statedApartments?: string[];
  /**
   * The number the text was read as, when an apartment rule then corrected that
   * reading (ApartmentMapping.recognizedApartment): "4", where the rule booked 43.
   */
  recognizedApartment?: string | null;
  /**
   * The contractor entry an income row is booked to, and the role it was matched
   * by. The row itself carries only the entry's account, so without this a
   * correction made while the review waits could not reach it (review-return.ts).
   */
  incomeEntry?: { id: number; role: KontrahentTyp };
}

/**
 * Processed transaction (generic over the raw transaction type).
 */
export interface BaseProcessedTransaction<TRaw> {
  original: TRaw;
  normalized: NormalizedTransaction;
  extracted: BaseExtractedData;
  matchedContractor?: MatchedContractor;
  transactionType: 'income' | 'expense';
  status: 'auto-approved' | 'needs-review' | 'needs-manual-input' | 'skipped';
  corrected?: {
    fullAddress: string;
    tenantName: string;
    correctedBy: 'user';
    correctedAt: Date;
  };
  reviewedByUser?: {
    action: 'accept' | 'reject' | 'manual';
    originalValue?: string | null;
    manualValue?: string;
    extractedFrom?: string;
  };
}

/**
 * Import result (generic over the raw transaction type).
 */
export interface BaseImportResult<TRaw> {
  totalTransactions: number;
  processed: BaseProcessedTransaction<TRaw>[];
  summary: {
    autoApproved: number;
    needsReview: number;
    needsManualInput: number;
    skipped: number;
  };
  statistics: {
    averageConfidence: number;
    extractionMethods: {
      regex: number;
      ai: number;
      cache: number;
      manual: number;
    };
  };
  /** Statement lines the parser could not turn into transactions. */
  dropped: DroppedStatementLine[];
  /** Same list as `dropped`, kept under the older name. */
  errors: DroppedStatementLine[];
  /** Why the AI gave no answer for some or all of the expenses it was asked about. */
  expenseAiError?: unknown;
}

/**
 * A bank's accounting-file exporter (converters/shared/base-csv-exporter.ts).
 */
export interface ICsvExporter<TRaw> {
  export(transactions: BaseProcessedTransaction<TRaw>[]): string;
}

/**
 * Parse result returned by doParse().
 */
export interface ParseResult<TRaw> {
  /** All transactions before filtering */
  transactions: TRaw[];
  /** Extra info for logging (e.g., opening/closing balance) */
  logExtra?: string;
  /**
   * Lines the parser skipped because it could not read them (an amount that does
   * not parse, a line of the wrong shape). Never dropped silently: the conversion
   * goes to the review screen, which lists them for the user to acknowledge.
   */
  dropped?: DroppedStatementLine[];
  /** The bank account the statement is of, as the file writes it. */
  account?: string;
}

/**
 * Progress event emitted during conversion.
 */
export interface ConversionProgress {
  phase:
    | 'parse'
    | 'filter'
    | 'income-quick'
    | 'income-ai'
    | 'expense-quick'
    | 'expense-ai'
    | 'done';
  label: string;
  /** Completed AI batches so far (across both income & expense). */
  aiBatchesCompleted: number;
  /** Total AI batches planned for this conversion. May be 0 before planning. */
  aiBatchesTotal: number;
  /** Percent in [0,100]. */
  percent: number;
}

export type ConversionProgressCallback = (e: ConversionProgress) => void;

export interface ConvertOptions {
  onProgress?: ConversionProgressCallback;
  /** Aborted by "Anuluj": the conversion stops between stages and AI batches. */
  signal?: AbortSignal;
}

// ============================================================
// Utility functions
// ============================================================

/**
 * Check if error is a billing/quota error that should stop processing.
 */
export function isBillingError(error: any): boolean {
  if (!error) return false;

  const errorMessage = error.message || '';

  if (errorMessage.includes('💸')) return true;

  if (
    errorMessage.toLowerCase().includes('quota') ||
    errorMessage.toLowerCase().includes('billing') ||
    errorMessage.toLowerCase().includes('payment required')
  ) {
    return true;
  }

  // 429 alone is a rate limit, not an empty account: that one says "quota" (above).
  if (error.status === 402) return true;

  return false;
}

// ============================================================
// BaseConverter abstract class
// ============================================================

export abstract class BaseConverter<TRaw> {
  protected aiExtractor?: AIExtractor;
  protected cache: ExtractionCache;
  protected matchCache: MatchCache;
  protected config: BaseConverterConfig;
  protected contractorMatcher?: ContractorMatcher;
  /** Contractors by the account code a title may quote (shared/title-account.ts). */
  private titleAccounts: ReadonlyMap<string, Kontrahent> = new Map();
  private expenseAiError: unknown;
  /** Where transfers between the community's own accounts go; null = no entry has that role. */
  private ownTransferContractor: Kontrahent | null = null;
  private statementAccount: string | undefined;
  /** The community's own streets, for the foreign-address re-check of income rows. */
  private addressMatcher: AddressMatcher;
  private onProgress?: ConversionProgressCallback;
  private signal?: AbortSignal;
  private aiBatchesCompleted = 0;
  private aiBatchesStarted = 0;
  private aiBatchesTotal = 0;
  private totalTransactionsToPrepare = 0;
  private transactionsPrepared = 0;

  constructor(config: Partial<BaseConverterConfig> = {}) {
    this.config = {
      aiProvider: config.aiProvider || 'anthropic',
      apiKey: config.apiKey,
      model: config.model,
      useBatchProcessing: config.useBatchProcessing ?? true,
      batchSize: config.batchSize || 20,
      confidenceThresholds: config.confidenceThresholds || {
        autoApprove: 85,
        needsReview: 70,
      },
      useCache: config.useCache ?? true,
      useRegexFirst: config.useRegexFirst ?? true,
      skipNegativeAmounts: config.skipNegativeAmounts ?? false,
      contractors: config.contractors,
      addresses: config.addresses,
      language: config.language,
      cachePath: config.cachePath,
      aiConcurrency: config.aiConcurrency ?? 3,
    };

    // Scoped to the community this converter was built for, so one community's
    // answer for "CZYNSZ LOKAL 12" is never served to another.
    this.cache = new ExtractionCache(this.config.cachePath, extractionCacheScope(this.config.addresses));
    this.addressMatcher = new AddressMatcher(this.config.addresses ?? []);
    // Contractor matches live in their own file next to the extraction cache, so
    // every converter gets one without threading a second path through all the
    // construction sites in converterRegistry.
    this.matchCache = new MatchCache(
      this.config.cachePath
        ? path.join(path.dirname(this.config.cachePath), 'match-cache.json')
        : undefined,
      // Undefined (no list given) skips the per-entry check; there is then no
      // matcher either, so no cached id can be resolved and served anyway.
      this.config.contractors,
    );

    if (this.config.apiKey && this.config.aiProvider !== 'none') {
      this.aiExtractor = new AIExtractor(this.config);
    }

    if (this.config.contractors && this.config.contractors.length > 0) {
      this.contractorMatcher = new ContractorMatcher(this.config.contractors);
      const forExpenses = this.contractorMatcher.getAllByTypes(EXPENSE_MATCH_TYPES);
      this.titleAccounts = titleAccountIndex(forExpenses);
      this.ownTransferContractor = ownTransferEntry(this.config.contractors);
    }
  }

  // ============================================================
  // Abstract methods — each converter MUST implement these
  // ============================================================

  /** Converter display name for logs (e.g. "PKO BP MT940", "Santander XML") */
  protected abstract getConverterName(): string;

  /** Parse the raw file content and return all transactions. */
  protected abstract doParse(
    content: string
  ): Promise<ParseResult<TRaw>>;

  /**
   * Filter out transactions that are not this statement's own movements.
   * Bank fees are not filtered: they are ordinary expenses, matched against
   * contractors like any other and brought to acceptance when nothing matches.
   */
  protected abstract doFilter(
    transactions: TRaw[],
    opts: { skipNegative: boolean }
  ): TRaw[];

  /** Return true if the transaction is income (credit). */
  protected abstract isIncome(transaction: TRaw): boolean;

  /** Normalize raw transaction into format for AI/cache/contractor matching. */
  protected abstract normalize(transaction: TRaw): NormalizedTransaction;

  /** Regex extraction (may return null if confidence too low). */
  protected abstract extractWithRegex(
    transaction: TRaw
  ): BaseExtractedData | null;

  /** Build the rawData object for ExtractedData. */
  protected abstract buildRawData(transaction: TRaw): Record<string, any>;

  /** Create the format-specific CsvExporter instance. */
  protected abstract createCsvExporter(options?: any): ICsvExporter<TRaw>;

  // ============================================================
  // Overridable hooks — subclasses CAN override for custom behavior
  // ============================================================

  /**
   * Whether to check cache before regex extraction (income).
   * Default: true for converters that use the AI-result cache.
   */
  protected shouldCheckCacheBeforeRegex(): boolean {
    return this.config.useCache;
  }

  /**
   * Whether to cache successful regex extractions.
   * Default: true.
   */
  protected shouldCacheRegexResults(): boolean {
    return this.config.useCache;
  }

  /**
   * Minimum confidence for regex extraction to be accepted (income).
   * Default: 90.
   */
  protected regexAcceptThreshold(): number {
    return 90;
  }

  /**
   * Why this transaction must be held for review whatever it matches, or null.
   * Format-specific: an MT940 storno, a camt batch entry with several
   * counterparties. A held row is never auto-approved.
   */
  protected holdReason(_transaction: TRaw): ReviewHoldReason | null {
    return null;
  }

  /** The bank account this transaction is on. Default: the account the statement is of. */
  protected ownAccount(_transaction: TRaw): string | undefined {
    return this.statementAccount;
  }

  /**
   * The other side's bank account: every field of the format that may hold it.
   * Default: none, for a format that does not give it (Santander XML) — such a
   * transfer is never recognized as one between the community's own accounts.
   */
  protected counterpartyAccounts(_transaction: TRaw): ReadonlyArray<string | undefined> {
    return [];
  }

  // ============================================================
  // Shared pipeline
  // ============================================================

  /**
   * Parse only — no filtering, matching or AI. The folder scan
   * ("Znajdź pliki księgowe") uses it to learn which days a statement covers;
   * a file the parser cannot read throws, exactly as a conversion would.
   */
  async inspect(content: string): Promise<NormalizedTransaction[]> {
    const { transactions } = await this.doParse(content);
    return transactions.map((t) => this.normalize(t));
  }

  /**
   * Main conversion entry point.
   */
  async convert(
    content: string,
    opts: ConvertOptions = {}
  ): Promise<BaseImportResult<TRaw>> {
    this.onProgress = opts.onProgress;
    this.signal = opts.signal;
    this.aiBatchesCompleted = 0;
    this.aiBatchesStarted = 0;
    this.aiBatchesTotal = 0;
    this.totalTransactionsToPrepare = 0;
    this.transactionsPrepared = 0;

    try {
      return await this.runConversion(content);
    } finally {
      // A cancelled run leaves AI batches in flight; they must not report into
      // a conversion that is over.
      this.onProgress = undefined;
      this.signal = undefined;
    }
  }

  /**
   * The parse alone, refused as `runConversion` refuses it when nothing is read —
   * so the Converter can turn such a file away on drop, before it is listed.
   */
  async assertHasTransactions(content: string): Promise<void> {
    const { transactions, dropped = [] } = await this.doParse(content);
    this.refuseIfNothingRead(transactions.length, dropped.length);
  }

  private refuseIfNothingRead(transactions: number, dropped: number): void {
    if (transactions === 0 && dropped === 0) {
      throw new AppError('statementNoTransactions', { converter: this.getConverterName() });
    }
  }

  private async runConversion(content: string): Promise<BaseImportResult<TRaw>> {
    const name = this.getConverterName();
    console.log(`🔄 Starting ${name} conversion...`);

    throwIfCancelled(this.signal);
    this.emitProgress('parse', 'Parsowanie pliku...');
    const { transactions, logExtra, dropped = [], account } = await this.doParse(content);
    this.statementAccount = account;
    console.log(`📄 Parsed ${transactions.length} transactions`);
    if (logExtra) console.log(`   ${logExtra}`);
    // Nothing read at all: the parsers are lenient, so an empty file, a damaged
    // one, or another format (an ELIXIR report fed to the MT940 converter, a
    // .docx) parses to zero rows instead of failing — and used to come out as a
    // "converted" statement with a header-only accounting file, ready to be
    // ticked "W DOM". Refused here, before anything is written or recorded. A
    // month with genuinely no movement is marked "nieksięgowalna" on the Pulpit.
    this.refuseIfNothingRead(transactions.length, dropped.length);
    if (dropped.length > 0) {
      console.warn(`⚠️  ${dropped.length} statement line(s) could not be read - they go to review`);
    }

    throwIfCancelled(this.signal);
    this.emitProgress('filter', 'Filtrowanie transakcji...');
    const filtered = this.doFilter(transactions, {
      skipNegative: this.config.skipNegativeAmounts,
    });
    const skipped = transactions.length - filtered.length;
    console.log(`✂️  Filtered to ${filtered.length} transactions (skipped ${skipped})`);

    const processed = await this.untilCancelled(this.processTransactions(filtered));

    throwIfCancelled(this.signal);
    this.emitProgress('done', 'Generowanie wyników...', 97);
    const result = this.generateResult(processed, transactions.length, dropped);

    console.log('✅ Conversion complete');
    console.log(`   Auto-approved: ${result.summary.autoApproved}`);
    console.log(`   Needs review: ${result.summary.needsReview}`);
    console.log(`   Needs manual input: ${result.summary.needsManualInput}`);
    console.log(`   Skipped: ${result.summary.skipped}`);

    this.emitProgress('done', 'Gotowe', 100);

    return result;
  }

  /**
   * `work`, or the cancel error the moment the signal aborts — whichever comes
   * first. AI batches already in flight finish in the background; their
   * results are dropped, and no new batch starts (see `runWithConcurrency`).
   */
  private untilCancelled<T>(work: Promise<T>): Promise<T> {
    const signal = this.signal;
    if (!signal) return work;
    return new Promise<T>((resolve, reject) => {
      const onAbort = () => reject(new ConversionCancelledError());
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
      work.then(
        (value) => {
          signal.removeEventListener('abort', onAbort);
          resolve(value);
        },
        (error) => {
          signal.removeEventListener('abort', onAbort);
          reject(error);
        }
      );
    });
  }

  /**
   * Split transactions into income/expense and process each group in parallel.
   * Income and expense phases are independent and can safely run concurrently.
   */
  private async processTransactions(
    transactions: TRaw[]
  ): Promise<BaseProcessedTransaction<TRaw>[]> {
    const income = transactions.filter((t) => this.isIncome(t));
    const expenses = transactions.filter((t) => !this.isIncome(t));

    this.totalTransactionsToPrepare = income.length + expenses.length;
    this.transactionsPrepared = 0;

    const [incomeProcessed, expenseProcessed] = await Promise.all([
      income.length > 0
        ? this.processIncomeTransactions(income)
        : Promise.resolve([] as BaseProcessedTransaction<TRaw>[]),
      expenses.length > 0
        ? this.processExpenseTransactions(expenses)
        : Promise.resolve([] as BaseProcessedTransaction<TRaw>[]),
    ]);

    return [...incomeProcessed, ...expenseProcessed];
  }

  /**
   * Emit a progress event if a callback is attached.
   *
   * Percent buckets:
   *   parse:                 2%
   *   filter:                5%
   *   prepare (quick):       5% → 30%   (linear by transactionsPrepared / total)
   *   AI batches:           30% → 95%   (linear by aiBatchesCompleted / aiBatchesTotal)
   *   finalize (97%) → done (100%)
   *
   * Callers may pass explicitPercent to override (used for parse/filter/done).
   */
  private emitProgress(
    phase: ConversionProgress['phase'],
    label: string,
    explicitPercent?: number
  ): void {
    if (!this.onProgress) return;

    let percent: number;
    if (typeof explicitPercent === 'number') {
      percent = explicitPercent;
    } else if (phase === 'parse') {
      percent = 2;
    } else if (phase === 'filter') {
      percent = 5;
    } else if (phase === 'income-quick' || phase === 'expense-quick') {
      const total = Math.max(1, this.totalTransactionsToPrepare);
      const share = (this.transactionsPrepared / total) * 25;
      percent = Math.min(30, 5 + share);
    } else if (phase === 'income-ai' || phase === 'expense-ai') {
      if (this.aiBatchesTotal === 0) {
        percent = 30;
      } else {
        // In-flight batches get half credit so each batch start nudges the bar
        // immediately, instead of sitting still until the API call returns.
        const inFlight = this.aiBatchesStarted - this.aiBatchesCompleted;
        const effective = this.aiBatchesCompleted + inFlight * 0.5;
        const share = (effective / this.aiBatchesTotal) * 65;
        percent = Math.min(95, 30 + share);
      }
    } else {
      percent = 50;
    }

    try {
      this.onProgress({
        phase,
        label,
        aiBatchesCompleted: this.aiBatchesCompleted,
        aiBatchesTotal: this.aiBatchesTotal,
        percent: Math.round(percent),
      });
    } catch (e) {
      console.warn('onProgress callback threw:', e);
    }
  }

  /**
   * Yield to the event loop. Lets queued IPC messages flush so the UI
   * actually sees progress emitted from inside otherwise-synchronous loops.
   */
  private yieldEventLoop(): Promise<void> {
    return new Promise((resolve) => setImmediate(resolve));
  }

  /**
   * Process income transactions: regex → cache → AI → manual fallback.
   */
  private async processIncomeTransactions(
    transactions: TRaw[]
  ): Promise<BaseProcessedTransaction<TRaw>[]> {
    const processed: BaseProcessedTransaction<TRaw>[] = [];
    const needsAI: Array<{ transaction: TRaw; index: number }> = [];

    console.log('🔍 Phase 1: Quick extraction (regex + cache) for income...');
    this.emitProgress(
      'income-quick',
      `Szybka ekstrakcja przychodów: 0/${transactions.length}`
    );

    const tickEvery = 25;
    for (let i = 0; i < transactions.length; i++) {
      // Bump prepare counter at the top so it's visible even if the rest of
      // the body `continue`s. Emit + yield every `tickEvery` items so the
      // renderer actually sees the progress update.
      this.transactionsPrepared++;
      if (this.transactionsPrepared % tickEvery === 0) {
        this.emitProgress(
          'income-quick',
          `Szybka ekstrakcja przychodów: ${this.transactionsPrepared}/${this.totalTransactionsToPrepare}`
        );
        await this.yieldEventLoop();
      }

      const transaction = transactions[i];
      const norm = this.normalize(transaction);

      // Money from the community's other account: the account numbers say so,
      // whatever the title or the name reads as.
      const ownTransfer = this.ownTransferTarget(transaction);
      if (ownTransfer) {
        const extracted = this.buildIncomeCategoryExtracted(transaction, ownTransfer, OWN_TRANSFER_TYP, OWN_TRANSFER_REASON);
        processed.push(this.createProcessedTransaction(transaction, extracted, 'income'));
        continue;
      }

      // Income-side name match against 'Pozostałe przychody' entries.
      // Runs before cache/regex so categorized deposits (lokaty, odsetki, etc.)
      // route straight to the configured income account.
      if (this.contractorMatcher) {
        const incomeMatch = this.contractorMatcher.match(norm, INCOME_MATCH_TYPES);
        if (incomeMatch.contractor && incomeMatch.confidence >= 90) {
          const extracted = this.buildIncomeCategoryExtracted(transaction, incomeMatch.contractor);
          processed.push(
            this.createProcessedTransaction(transaction, extracted, 'income')
          );
          continue;
        }
      }

      // Regex runs before the cache is consulted, because it carries the user's
      // apartment rules and a rule must win over a remembered answer. The cache
      // holds what the AI said before the rule existed: a rule "ANNA NOWAK → 21"
      // added after the AI answered 12 used to be ignored until the entry expired.
      const fromRegex = this.config.useRegexFirst ? this.extractWithRegex(transaction) : null;
      if (fromRegex?.matchedByManualMapping) {
        processed.push(
          this.createProcessedTransaction(transaction, fromRegex, 'income')
        );
        continue;
      }

      // Optional: the remembered answer, once no rule applies.
      if (this.shouldCheckCacheBeforeRegex()) {
        const cached = this.cache.get(norm.descBase, norm.descOpt) as BaseExtractedData | null;
        if (cached) {
          processed.push(
            this.createProcessedTransaction(transaction, cached, 'income')
          );
          continue;
        }
      }

      // The regex reading itself, when it is confident enough.
      if (fromRegex && fromRegex.confidence.overall >= this.regexAcceptThreshold()) {
        // Optionally cache. A rule match never gets here (it returned above), and
        // must not be cached anyway: a cached rule match would freeze the rule's
        // answer, so editing the rule would change nothing until the entry expired.
        if (this.shouldCacheRegexResults()) {
          this.cache.set(norm.descBase, norm.descOpt, fromRegex as any);
        }
        processed.push(
          this.createProcessedTransaction(transaction, fromRegex, 'income')
        );
        continue;
      }

      needsAI.push({ transaction, index: i });
    }

    console.log(`   ✅ Quick extraction: ${processed.length}/${transactions.length}`);
    console.log(`   🤖 Needs AI: ${needsAI.length}`);

    // Phase 2: AI extraction
    if (needsAI.length > 0 && this.aiExtractor) {
      console.log('🤖 Phase 2: AI extraction...');
      await this.processWithAI(needsAI, processed);
    } else if (needsAI.length > 0 && !this.aiExtractor) {
      console.warn('⚠️  No AI provider configured, creating low-confidence entries');
      for (const { transaction } of needsAI) {
        const extracted = this.buildLowConfidenceExtracted(transaction, [
          'No AI provider configured',
        ]);
        processed.push(
          this.createProcessedTransaction(transaction, extracted, 'income')
        );
      }
    }

    return processed;
  }

  /**
   * Process expense transactions: contractor matcher → match cache → AI →
   * manual fallback.
   */
  private async processExpenseTransactions(
    transactions: TRaw[]
  ): Promise<BaseProcessedTransaction<TRaw>[]> {
    console.log(`💸 Processing ${transactions.length} expense transactions...`);
    const processed: BaseProcessedTransaction<TRaw>[] = [];
    const needsAI: Array<{ transaction: TRaw; index: number }> = [];
    let matchCacheHits = 0;

    console.log('🔍 Phase 1: Partial matching with contractors...');
    this.emitProgress(
      'expense-quick',
      `Dopasowanie kontrahentów: 0/${transactions.length}`
    );

    const tickEvery = 25;
    for (let i = 0; i < transactions.length; i++) {
      this.transactionsPrepared++;
      if (this.transactionsPrepared % tickEvery === 0) {
        this.emitProgress(
          'expense-quick',
          `Dopasowanie kontrahentów: ${this.transactionsPrepared}/${this.totalTransactionsToPrepare}`
        );
        await this.yieldEventLoop();
      }

      const transaction = transactions[i];
      const norm = this.normalize(transaction);

      // Money to the community's other account. Before the name match: the payee is
      // the community itself, which may well have an entry of its own.
      const ownTransfer = this.ownTransferTarget(transaction);
      if (ownTransfer) {
        const extracted = this.buildExpenseExtracted(transaction, 'manual', []);
        extracted.reasoning = OWN_TRANSFER_REASON;
        if (!isAccountSymbol(ownTransfer.kontoKontrahenta)) {
          extracted.holdReason = 'invalid-account';
          extracted.warnings.push(HOLD_WARNINGS['invalid-account']);
        }
        processed.push(
          this.createProcessedTransaction(transaction, extracted, 'expense', {
            contractor: ownTransfer,
            confidence: 100,
            matchedIn: 'none',
            reasoning: OWN_TRANSFER_REASON,
          })
        );
        continue;
      }

      const found = this.contractorMatcher
        ? this.contractorMatcher.match(norm, EXPENSE_MATCH_TYPES)
        : { contractor: null, confidence: 0, matchedIn: 'none' as const };
      // A long name glued to the next word ("…WARSZAWAPLAC BANKOWY") is booked
      // as 10.1.0 booked it, for expenses only: the matcher keeps it a hint (65)
      // so that it never routes an income to a "Pozostałe przychody" entry, and
      // a surer match in the other field still wins inside the matcher.
      const matchedContractor =
        found.contractor !== null && found.confidence === GLUED_MATCH_CONFIDENCE
          ? { ...found, confidence: GLUED_EXPENSE_CONFIDENCE }
          : found;

      if (matchedContractor.contractor !== null && matchedContractor.confidence > 0) {
        const extracted = this.buildExpenseExtracted(
          transaction,
          matchedContractor.confidence >= 90 ? 'manual' : 'regex',
          matchedContractor.confidence < 70
            ? ['Low confidence match - may need review']
            : []
        );
        // Found only by a two-character name ("FR"): the contractor stays picked,
        // but the row is held. Its confidence (60) already keeps it off
        // auto-approval, yet the Converter's "skip approval" mode accepts every
        // row as it stands — only a hold reason makes it open the review screen.
        // A format's own hold (storno, SWRK debit) says more, so it keeps its label.
        const hintOnly = matchedContractor.confidence === SHORT_MATCH_CONFIDENCE ? 'short-name' : null;
        if (hintOnly && this.holdReason(transaction) === null) {
          extracted.holdReason = hintOnly;
          extracted.warnings.push(HOLD_WARNINGS[hintOnly]);
        }
        processed.push(
          this.createProcessedTransaction(
            transaction,
            extracted,
            'expense',
            matchedContractor
          )
        );
        continue;
      }

      // The deterministic matcher gave up. Before paying for an AI call, check
      // whether this exact description was already matched in an earlier run —
      // housing communities pay the same vendors every month, so recurring
      // transfers hit here. The cached id is re-resolved against the current
      // database, so a renamed or deleted contractor can't resurrect stale data.
      const cachedMatch = this.config.useCache
        ? this.matchCache.get(norm.descBase, norm.descOpt)
        : null;
      const cachedContractor = cachedMatch
        ? this.contractorMatcher?.getById(cachedMatch.contractorId, EXPENSE_MATCH_TYPES)
        : undefined;

      if (cachedMatch && cachedContractor) {
        const fromCache: MatchedContractor = {
          contractor: cachedContractor,
          confidence: cachedMatch.confidence,
          matchedIn: cachedMatch.matchedIn,
          matchedText: cachedContractor.nazwa,
          reasoning: cachedMatch.reasoning,
        };
        const extracted = this.buildExpenseExtracted(transaction, 'cache', []);
        extracted.reasoning = cachedMatch.reasoning;
        processed.push(
          this.createProcessedTransaction(transaction, extracted, 'expense', fromCache)
        );
        matchCacheHits++;
        continue;
      }

      needsAI.push({ transaction, index: i });
    }

    const matchedCount = processed.length;
    console.log(
      `   ✅ Partial matching: ${matchedCount}/${transactions.length}` +
        (matchCacheHits > 0 ? ` (w tym ${matchCacheHits} z cache dopasowań)` : '')
    );
    console.log(`   🤖 Needs AI: ${needsAI.length}`);

    // Phase 2: AI matching
    if (needsAI.length > 0) {
      await this.processExpensesWithAI(needsAI, processed);
    }

    const finalMatchedCount = processed.filter(
      (p) => p.matchedContractor?.contractor !== null
    ).length;
    console.log(`   ✅ Total matched contractors: ${finalMatchedCount}/${transactions.length}`);

    return processed;
  }

  /** The entry a transfer between the community's own accounts is booked to; null for any other transaction. */
  private ownTransferTarget(transaction: TRaw): Kontrahent | null {
    if (!this.ownTransferContractor) return null;
    return isOwnTransfer(this.ownAccount(transaction), this.counterpartyAccounts(transaction), this.config.addresses)
      ? this.ownTransferContractor
      : null;
  }

  /** Whether the title quotes the account of another contractor than this one. */
  private titleNamesOther(norm: NormalizedTransaction, contractor: Kontrahent): boolean {
    const quoted = contractorFromTitle(norm, this.titleAccounts);
    return quoted !== null && quoted.kontoKontrahenta.trim() !== contractor.kontoKontrahenta.trim();
  }

  /**
   * Process income transactions with AI in batches.
   * Batches run with bounded concurrency (config.aiConcurrency, default 3).
   */
  private async processWithAI(
    needsAI: Array<{ transaction: TRaw; index: number }>,
    processed: BaseProcessedTransaction<TRaw>[]
  ): Promise<void> {
    if (!this.aiExtractor) return;

    const batchSize = this.config.useBatchProcessing ? this.config.batchSize : 1;
    const batches = createBatches(needsAI, batchSize);
    const concurrency = this.config.aiConcurrency ?? 3;

    this.aiBatchesTotal += batches.length;
    this.emitProgress(
      'income-ai',
      `AI: przychody — 0/${batches.length} batchy`
    );

    console.log(
      `   Processing ${batches.length} income batches (${batchSize} txns each, concurrency=${concurrency})...`
    );

    const batchResults = await runWithConcurrency(
      batches,
      concurrency,
      async (batch, batchIdx) => {
        try {
          this.aiBatchesStarted += 1;
          this.emitProgress(
            'income-ai',
            `AI: przychody — ${this.aiBatchesCompleted}/${this.aiBatchesTotal} batchy (w toku: ${this.aiBatchesStarted - this.aiBatchesCompleted})`
          );

          const transactionsForAI = batch.map((item) =>
            this.normalize(item.transaction)
          );
          const extracted =
            await this.aiExtractor!.extractBatch(transactionsForAI);

          // `extracted` has one slot per transaction of the batch, placed by the
          // index the model named (see AIExtractor.processAIResponse) — slot j is
          // transaction j whatever order the reply came in.
          const items: BaseProcessedTransaction<TRaw>[] = batch.map((b, j) => {
            const norm = transactionsForAI[j];
            const answer = extracted[j];
            if (!answer) {
              // No usable answer for this one: held for review, and nothing is
              // cached, so the next conversion asks again instead of serving a gap.
              const held = this.buildLowConfidenceExtracted(b.transaction, [
                HOLD_WARNINGS['ai-answer-missing'],
              ]);
              held.holdReason = 'ai-answer-missing';
              return this.createProcessedTransaction(b.transaction, held, 'income');
            }
            const aiText = `${norm.descBase} ${norm.descOpt}`;
            const aiApartment = answer.apartmentNumber;
            // The glue and split guards have to run again here, for the same
            // reason the letter check does: by this point the matcher's own result
            // is gone, and the model read the same unseparated "M.202-620" — or
            // the same cut-in-two "lok1 0" — the regexes did. An answer of 202, or
            // of 1, would arrive carrying the model's own confidence, so the
            // evidence is re-read from the text rather than trusted from the
            // producer — whichever producer it was.
            const doubtfulDigits =
              !!apartmentGlueInText(aiText, aiApartment) ||
              !!apartmentSplitInText(aiText, aiApartment) ||
              apartmentWidthImplausible(aiApartment) ||
              apartmentMissingFromText(aiText, aiApartment) ||
              apartmentIsDateOrAmount(aiText, aiApartment);
            const extractedData: BaseExtractedData = {
              ...answer,
              rawData: this.buildRawData(b.transaction),
              // The model is asked to keep the letter in "17A", but a dropped one
              // looks exactly like a correct plain number, so it is checked against
              // the text here. Without this, an AI answer of "17" for text saying
              // "17A" would be booked with the model's own high confidence.
              needsAccount: needsExplicitAccount(aiApartment, null, aiText),
              confidence: doubtfulDigits
                ? {
                    ...answer.confidence,
                    apartment: Math.min(
                      answer.confidence.apartment,
                      HELD_BACK_CONFIDENCE
                    ),
                    overall: Math.min(
                      answer.confidence.overall,
                      HELD_BACK_CONFIDENCE
                    ),
                  }
                : answer.confidence,
            };
            if (this.config.useCache) {
              this.cache.set(norm.descBase, norm.descOpt, extractedData as any);
            }
            return this.createProcessedTransaction(
              b.transaction,
              extractedData,
              'income'
            );
          });

          this.aiBatchesCompleted += 1;
          this.emitProgress(
            'income-ai',
            `AI: przychody — ${this.aiBatchesCompleted}/${this.aiBatchesTotal} batchy`
          );

          return items;
        } catch (error) {
          console.error(`   ❌ Income batch ${batchIdx + 1} failed:`, error);
          throw error;
        }
      },
      this.signal
    );

    for (const items of batchResults) {
      processed.push(...items);
    }
  }

  /**
   * Process expenses with AI contractor matching in batches.
   */
  private async processExpensesWithAI(
    needsAI: Array<{ transaction: TRaw; index: number }>,
    processed: BaseProcessedTransaction<TRaw>[]
  ): Promise<void> {
    if (!this.aiExtractor || !this.contractorMatcher) {
      console.warn('   ⚠️  AI not available, marking expenses as unrecognized');
      for (const { transaction } of needsAI) {
        const extracted = this.buildExpenseExtracted(transaction, 'manual', [
          'No contractor matched - needs manual assignment',
        ]);
        processed.push(
          this.createProcessedTransaction(transaction, extracted, 'expense', {
            contractor: null,
            confidence: 0,
            matchedIn: 'none' as const,
          })
        );
      }
      return;
    }

    const matchedContractors = await matchExpensesWithAI(
      needsAI.map((item) => this.normalize(item.transaction)),
      {
        aiExtractor: this.aiExtractor,
        contractorMatcher: this.contractorMatcher,
        matchCache: this.config.useCache ? this.matchCache : undefined,
        batchSize: this.config.useBatchProcessing ? DEFAULT_EXPENSE_AI_BATCH_SIZE : 1,
        concurrency: this.config.aiConcurrency ?? 3,
        signal: this.signal,
        // The AI only proposes here: without it the expenses wait for a person, as they
        // would have anyway. The conversion goes on, and the result says why they are empty.
        onBatchError: (error) => { this.expenseAiError ??= error; },
        onProgress: (event) => {
          if (event.type === 'planned') {
            this.aiBatchesTotal += event.batches;
            this.emitProgress('expense-ai', `AI: wydatki — 0/${event.batches} batchy`);
            return;
          }
          if (event.type === 'started') {
            this.aiBatchesStarted += 1;
            this.emitProgress(
              'expense-ai',
              `AI: wydatki — ${this.aiBatchesCompleted}/${this.aiBatchesTotal} batchy (w toku: ${this.aiBatchesStarted - this.aiBatchesCompleted})`
            );
            return;
          }
          this.aiBatchesCompleted += 1;
          this.emitProgress(
            'expense-ai',
            `AI: wydatki — ${this.aiBatchesCompleted}/${this.aiBatchesTotal} batchy`
          );
        },
      }
    );

    needsAI.forEach(({ transaction }, i) => {
      const matchedContractor = matchedContractors[i];
      const extracted: BaseExtractedData = {
        streetName: null,
        buildingNumber: null,
        apartmentNumber: null,
        fullAddress: null,
        tenantName: null,
        confidence: {
          address: 0,
          apartment: 0,
          tenantName: 0,
          overall: 0,
        },
        extractionMethod: 'ai',
        reasoning: matchedContractor.reasoning,
        warnings: matchedContractor.contractor ? [] : ['AI could not match contractor'],
        rawData: this.buildRawData(transaction),
      };
      processed.push(
        this.createProcessedTransaction(transaction, extracted, 'expense', matchedContractor)
      );
    });
  }

  // ============================================================
  // Helper methods
  // ============================================================

  /**
   * Create a ProcessedTransaction from extraction result.
   */
  protected createProcessedTransaction(
    transaction: TRaw,
    extracted: BaseExtractedData,
    transactionType: 'income' | 'expense',
    matchedContractor?: MatchedContractor
  ): BaseProcessedTransaction<TRaw> {
    const normalized = this.normalize(transaction);

    if (transactionType === 'income') {
      // A rule that corrects one reading ("JAN TESTOWY, read 4 → 43") is asked
      // here, once the number is known — whoever read it, regex, AI or the cache —
      // so it fires on exactly the reading it was written against. A rule's own
      // answer and a "Pozostałe przychody" entry's account are not readings.
      if (!extracted.matchedByManualMapping && !extracted.accountOverride) {
        const corrected = this.addressMatcher.matchRecognizedApartmentRule(
          `${normalized.descBase} ${normalized.descOpt}`,
          normalized.descOpt,
          extracted.apartmentNumber,
        );
        if (corrected) extracted = this.correctedByRule(extracted, corrected);
      }
      // Whatever produced the number — regex, AI, cache — an apartment that has no
      // account the convention can derive (17A, "12-14") is not booked unasked.
      // Re-read here, the one place every income row passes, so the exporter's
      // `needsAccount` check agrees with what the review screen shows.
      // An apartment rule's own answer is not second-guessed by the text: rules
      // exist for exactly the payers whose titles say something odd ("lok 12A"
      // for apartment 99), so only the value the rule gave is checked.
      const ruleDecided = extracted.matchedByManualMapping === true;
      const text = `${normalized.descBase} ${normalized.descOpt}`;
      // Same place, same reason: an apartment that is only the "m." of the payer's
      // own home address ("UL.SOSNOWA 109A M.89") is held for the user. The
      // matcher refuses that number itself, but then the AI or the cache supplies
      // it. The number stays as the suggestion; only the user decides.
      if (!ruleDecided && this.addressMatcher.apartmentAtForeignStreet(text, extracted.apartmentNumber)) {
        const hold = extracted.holdReason ?? this.holdReason(transaction) ?? 'foreign-address';
        extracted = {
          ...extracted,
          holdReason: hold,
          warnings: extracted.holdReason ? extracted.warnings : [...(extracted.warnings ?? []), HOLD_WARNINGS[hold]],
          confidence: {
            ...extracted.confidence,
            apartment: Math.min(extracted.confidence.apartment, HELD_BACK_CONFIDENCE),
            overall: Math.min(extracted.confidence.overall, HELD_BACK_CONFIDENCE),
          },
        };
      }
      // The same for a title that names another apartment than the one read — the
      // payer's address says 49, the title "ZA LOKAL 110" — and for a number whose
      // tail stands behind a space ("m8 9"). Rules answer to their own check of the
      // title (rule-stated-apartment.ts).
      if (!ruleDecided && !extracted.accountOverride) {
        const others = this.addressMatcher.otherApartmentsInTitle(normalized.descBase, extracted.apartmentNumber);
        const doubt: ReviewHoldReason | null = others.length > 0
          ? 'other-apartment'
          : apartmentSplitInText(text, extracted.apartmentNumber) ? 'split-number' : null;
        if (doubt) {
          const hold = extracted.holdReason ?? this.holdReason(transaction) ?? doubt;
          extracted = {
            ...extracted,
            ...(others.length > 0 ? { statedApartments: others } : {}),
            holdReason: hold,
            warnings: extracted.holdReason ? extracted.warnings : [...(extracted.warnings ?? []), HOLD_WARNINGS[hold]],
            confidence: {
              ...extracted.confidence,
              apartment: Math.min(extracted.confidence.apartment, HELD_BACK_CONFIDENCE),
              overall: Math.min(extracted.confidence.overall, HELD_BACK_CONFIDENCE),
            },
          };
        }
      }
      // And an apartment number read off the very end of a field the bank cut at
      // its length limit ("…103M4" of "103M43") is held, whoever read it. The cut
      // field travels with the row, so the review card can look the number up in
      // the PDF statement, which prints the field whole.
      const truncatedField = ruleDecided
        ? null
        : apartmentAtCut(normalized.cutFields, text, extracted.apartmentNumber);
      if (truncatedField) {
        const hold = extracted.holdReason ?? this.holdReason(transaction) ?? 'truncated-field';
        // The cut is said even when another reason holds the row first.
        const warnings = [...(extracted.warnings ?? [])];
        if (!extracted.holdReason) warnings.push(HOLD_WARNINGS[hold]);
        if (hold !== 'truncated-field') warnings.push(HOLD_WARNINGS['truncated-field']);
        extracted = {
          ...extracted,
          truncatedField,
          holdReason: hold,
          warnings,
          confidence: {
            ...extracted.confidence,
            apartment: Math.min(extracted.confidence.apartment, HELD_BACK_CONFIDENCE),
            overall: Math.min(extracted.confidence.overall, HELD_BACK_CONFIDENCE),
          },
        };
      }
      const needsAccount =
        extracted.needsAccount === true ||
        needsExplicitAccount(
          extracted.apartmentNumber,
          extracted.accountOverride,
          ruleDecided ? null : text
        );
      if (needsAccount) {
        extracted = {
          ...extracted,
          needsAccount: true,
          confidence: {
            ...extracted.confidence,
            apartment: Math.min(extracted.confidence.apartment, HELD_BACK_CONFIDENCE),
            overall: Math.min(extracted.confidence.overall, HELD_BACK_CONFIDENCE),
          },
        };
      }
    }

    // Whoever matched the contractor — name, cache or AI.
    if (
      transactionType === 'expense'
      && !extracted.holdReason
      && this.holdReason(transaction) === null
      && matchedContractor?.contractor
      && this.titleNamesOther(normalized, matchedContractor.contractor)
    ) {
      extracted = {
        ...extracted,
        holdReason: 'title-account',
        warnings: [...(extracted.warnings ?? []), HOLD_WARNINGS['title-account']],
      };
    }

    // A contractor the AI picked is a proposal, never a booking. The match cache
    // is written by the AI alone, so a replayed pick is the same guess.
    if (
      transactionType === 'expense'
      && !extracted.holdReason
      && this.holdReason(transaction) === null
      && matchedContractor?.contractor
      && (extracted.extractionMethod === 'ai' || extracted.extractionMethod === 'cache')
    ) {
      extracted = {
        ...extracted,
        holdReason: 'ai-guess',
        warnings: [...(extracted.warnings ?? []), HOLD_WARNINGS['ai-guess']],
      };
    }

    const holdReason = extracted.holdReason ?? this.holdReason(transaction);
    if (holdReason && !extracted.holdReason) {
      extracted = {
        ...extracted,
        holdReason,
        warnings: [...(extracted.warnings ?? []), HOLD_WARNINGS[holdReason]],
      };
    }

    const confidence =
      transactionType === 'income'
        ? incomeGateConfidence(extracted)
        : matchedContractor?.confidence || 0;

    let status: BaseProcessedTransaction<TRaw>['status'];
    if (confidence >= this.config.confidenceThresholds.autoApprove) {
      status = 'auto-approved';
    } else if (confidence >= this.config.confidenceThresholds.needsReview) {
      status = 'needs-review';
    } else {
      status = 'needs-manual-input';
    }
    // A held row keeps its match on display, but is never booked unseen.
    if (holdReason && status === 'auto-approved') {
      status = 'needs-review';
    }

    return {
      original: transaction,
      normalized,
      extracted,
      transactionType,
      matchedContractor,
      status,
    };
  }

  /**
   * Generate the final import result with statistics.
   */
  protected generateResult(
    processed: BaseProcessedTransaction<TRaw>[],
    totalTransactions: number,
    dropped: DroppedStatementLine[] = []
  ): BaseImportResult<TRaw> {
    // Single pass over `processed` instead of ~9 separate .filter().length scans.
    const summary = { autoApproved: 0, needsReview: 0, needsManualInput: 0, skipped: totalTransactions - processed.length };
    const extractionMethods = { regex: 0, ai: 0, cache: 0, manual: 0 };
    let totalConfidence = 0;
    for (const p of processed) {
      if (p.status === 'auto-approved') summary.autoApproved++;
      else if (p.status === 'needs-review') summary.needsReview++;
      else if (p.status === 'needs-manual-input') summary.needsManualInput++;

      const method = p.extracted.extractionMethod;
      if (method === 'regex') extractionMethods.regex++;
      else if (method === 'ai') extractionMethods.ai++;
      else if (method === 'cache') extractionMethods.cache++;
      else if (method === 'manual') extractionMethods.manual++;

      totalConfidence += p.transactionType === 'income'
        ? p.extracted.confidence.overall
        : (p.matchedContractor?.confidence || 0);
    }
    const averageConfidence =
      processed.length > 0 ? totalConfidence / processed.length : 0;

    return {
      totalTransactions,
      processed,
      summary,
      statistics: {
        averageConfidence,
        extractionMethods,
      },
      dropped,
      errors: dropped,
      ...(this.expenseAiError ? { expenseAiError: this.expenseAiError } : {}),
    };
  }

  /**
   * Build ExtractedData for an income transaction that matched a 'Pozostałe przychody' entry.
   *
   * The entry's account is the destination, so it travels as the account
   * override (and, for display, as the apartment value). As an override it is
   * used only when it is a real account symbol: an entry whose account was typed
   * as a bare "760" used to fall through the apartment rule and land on
   * 204-000760. Such an entry is held for review instead.
   */
  protected buildIncomeCategoryExtracted(
    transaction: TRaw,
    contractor: Kontrahent,
    role: KontrahentTyp = 'Pozostałe przychody',
    reasoning = `Dopasowano wpis "${contractor.nazwa}" (Pozostałe przychody)`
  ): BaseExtractedData {
    const account = (contractor.kontoKontrahenta ?? '').trim();
    const valid = isAccountSymbol(account);
    return {
      streetName: null,
      buildingNumber: null,
      apartmentNumber: account,
      fullAddress: contractor.nazwa,
      tenantName: contractor.nazwa,
      confidence: { address: 100, apartment: 100, tenantName: 100, overall: 100 },
      extractionMethod: 'regex',
      reasoning,
      warnings: valid ? [] : [HOLD_WARNINGS['invalid-account']],
      rawData: this.buildRawData(transaction),
      accountOverride: account,
      incomeEntry: { id: contractor.id, role },
      ...(valid ? {} : { holdReason: 'invalid-account' as const }),
    };
  }

  /**
   * A reading replaced by the answer of the rule that corrects it. The reading is
   * kept as `recognizedApartment`, so the card can say "read 4, the rule says 43";
   * anything that holds the row for another reason (a storno) still holds it.
   */
  private correctedByRule(extracted: BaseExtractedData, rule: AddressMatchResult): BaseExtractedData {
    const read = extracted.apartmentNumber;
    return {
      ...extracted,
      streetName: rule.streetName,
      buildingNumber: rule.buildingNumber,
      apartmentNumber: rule.apartmentNumber,
      fullAddress: rule.fullAddress,
      tenantName: rule.tenantName ?? extracted.tenantName,
      confidence: rule.confidence,
      warnings: [
        ...(extracted.warnings ?? []),
        `Read as apartment ${read} - an apartment rule corrects that reading`,
        ...rule.warnings,
      ],
      matchedByManualMapping: true,
      matchedRule: rule.matchedRule,
      accountOverride: rule.accountOverride,
      needsAccount: rule.needsAccount,
      recognizedApartment: read,
    };
  }

  /**
   * Build a low-confidence ExtractedData for manual fallback.
   */
  protected buildLowConfidenceExtracted(
    transaction: TRaw,
    warnings: string[]
  ): BaseExtractedData {
    return {
      streetName: null,
      buildingNumber: null,
      apartmentNumber: null,
      fullAddress: null,
      tenantName: null,
      confidence: { address: 0, apartment: 0, tenantName: 0, overall: 0 },
      extractionMethod: 'manual',
      warnings,
      rawData: this.buildRawData(transaction),
    };
  }

  /**
   * Build ExtractedData for expense transactions (address fields are N/A for expenses).
   */
  protected buildExpenseExtracted(
    transaction: TRaw,
    method: BaseExtractedData['extractionMethod'],
    warnings: string[]
  ): BaseExtractedData {
    return {
      streetName: null,
      buildingNumber: null,
      apartmentNumber: null,
      fullAddress: null,
      tenantName: null,
      confidence: { address: 0, apartment: 0, tenantName: 0, overall: 0 },
      extractionMethod: method,
      warnings,
      rawData: this.buildRawData(transaction),
    };
  }

  // ============================================================
  // Public export methods (delegate to per-converter CsvExporter)
  // ============================================================

  exportToCsv(
    transactions: BaseProcessedTransaction<TRaw>[],
    accountConfig?: { bankAccountSymbol?: string; apartmentPrefix?: string },
  ): string {
    const exporter = this.createCsvExporter({
      separator: '\t',
      dateFormat: 'D.MM.YYYY',
      decimalSeparator: ',',
      bankAccountSymbol: accountConfig?.bankAccountSymbol,
      apartmentPrefix: accountConfig?.apartmentPrefix,
    });
    return exporter.export(transactions);
  }

  getCacheStats() {
    return this.cache.getStats();
  }

  clearCache() {
    this.cache.clear();
  }
}
