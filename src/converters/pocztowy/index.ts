/**
 * Bank Pocztowy MT940 Converter
 * Extends BaseConverter with the Pocztowy-specific parsing; everything else is shared.
 *
 * Format: MT940 (SWIFT) with `<XX` subfield lines in :86:
 * Encoding: Windows-1250
 *
 * Reuses ING's RegexExtractor and CsvExporter verbatim — after parsing, a
 * Pocztowy transaction carries exactly the fields those two read (see
 * PocztowyTransaction), so the only Pocztowy-specific piece is ./parser.
 * Same arrangement as BOŚ reusing BNP's.
 */

import { PocztowyMT940Parser } from './parser';
import { RegexExtractor } from '../ing/regex-extractor';
import { CsvExporter } from '../ing/csv-exporter';
import { PocztowyTransaction, ConverterConfig } from './types';
import {
  BaseConverter,
  BaseExtractedData,
  NormalizedTransaction,
  ParseResult,
  ICsvExporter,
} from '../../shared/base-converter';
import type { ReviewHoldReason } from '../../shared/types';
import {
  cutStream,
  cutStreamAtCapacity,
  ELIXIR_TEXT_CAPACITY,
  mt940RawSubfields,
} from '../shared/field-cut';

/**
 * The fields Bank Pocztowy cut off at their length limit (see field-cut.ts).
 * The payer's name and address is a re-chunked stream of `<32`/`<33`, 27
 * characters each, and so 54 in all, as at PKO BP — it is full in some of the
 * test files. The title's chunks `<20`…`<26` hold more than the payer's bank can
 * send, so only a title as long as that limit counts as cut.
 */
function cutFieldsOf(transaction: PocztowyTransaction): string[] {
  const sub = mt940RawSubfields(transaction.raw.field86, '<');
  return [
    ...cutStream([sub.get('32'), sub.get('33')], 27),
    ...cutStreamAtCapacity(
      ['20', '21', '22', '23', '24', '25', '26'].map((tag) => sub.get(tag)),
      ELIXIR_TEXT_CAPACITY,
    ),
  ];
}

export class PocztowyConverter extends BaseConverter<PocztowyTransaction> {
  private parser: PocztowyMT940Parser;
  private regexExtractor: RegexExtractor;
  private localConfig: ConverterConfig;

  constructor(config: Partial<ConverterConfig> = {}) {
    super(config);
    this.localConfig = {
      ...this.config,
    } as ConverterConfig;
    this.parser = new PocztowyMT940Parser();
    this.regexExtractor = new RegexExtractor(this.config.addresses || []);
  }

  // ── Abstract method implementations ────────────────────────

  protected getConverterName(): string {
    return 'Bank Pocztowy MT940';
  }

  protected async doParse(content: string): Promise<ParseResult<PocztowyTransaction>> {
    const statement = this.parser.parse(content);
    return {
      transactions: statement.transactions,
      dropped: statement.dropped,
      account: statement.accountIBAN,
      logExtra:
        `Account: ${statement.accountIBAN}, Statement: ${statement.statementNumber}, ` +
        `Opening: ${statement.openingBalance.amount} ${statement.openingBalance.debitCredit}, ` +
        `Closing: ${statement.closingBalance.amount} ${statement.closingBalance.debitCredit}`,
    };
  }

  protected doFilter(
    transactions: PocztowyTransaction[],
    opts: { skipNegative: boolean }
  ): PocztowyTransaction[] {
    return this.parser.filterTransactions(transactions, {
      skipNegative: opts.skipNegative,
    });
  }

  /** A storno (RC/RD) is held for review, never booked automatically. */
  protected holdReason(transaction: PocztowyTransaction): ReviewHoldReason | null {
    return transaction.reversal ? 'reversal' : null;
  }

  protected counterpartyAccounts(transaction: PocztowyTransaction): ReadonlyArray<string | undefined> {
    return [transaction.details.counterpartyIBAN];
  }

  protected isIncome(transaction: PocztowyTransaction): boolean {
    return transaction.debitCredit === 'C';
  }

  protected normalize(transaction: PocztowyTransaction): NormalizedTransaction {
    return {
      // The description chunks are cuts of one string — join without a separator.
      descBase: transaction.details.description.join(''),
      descOpt: transaction.details.counterpartyName,
      cutFields: cutFieldsOf(transaction),
      exeDate: transaction.valueDate,
      creatDate: transaction.entryDate,
      value: transaction.debitCredit === 'C' ? transaction.amount : -transaction.amount,
      accValue: 0, // not available in Pocztowy MT940
      realValue: transaction.amount,
      trnCode: transaction.transactionType,
    };
  }

  protected extractWithRegex(transaction: PocztowyTransaction): BaseExtractedData | null {
    return this.regexExtractor.extract(transaction) as unknown as BaseExtractedData | null;
  }

  protected buildRawData(transaction: PocztowyTransaction): Record<string, any> {
    return {
      description: transaction.details.description.join(''),
      counterpartyName: transaction.details.counterpartyName,
      counterpartyIBAN: transaction.details.counterpartyIBAN,
    };
  }

  protected createCsvExporter(options?: any): ICsvExporter<PocztowyTransaction> {
    return new CsvExporter(options);
  }

  // ── Hook overrides ─────────────────────────────────────────

  /** Checks the cache before regex (like ING/BNP/Alior). */
  protected shouldCheckCacheBeforeRegex(): boolean {
    return this.config.useCache;
  }

  /** Caches successful regex results. */
  protected shouldCacheRegexResults(): boolean {
    return this.config.useCache;
  }

  /** 90% threshold for accepting a regex extraction (like ING/Alior). */
  protected regexAcceptThreshold(): number {
    return 90;
  }
}

// Re-exports
export * from './types';
export { PocztowyMT940Parser } from './parser';
