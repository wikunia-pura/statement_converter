/**
 * PKO Biznes ELIXIR Converter
 * Extends BaseConverter with PKO Biznes ELIXIR-specific parsing and extraction.
 *
 * Format: CSV files in ZIP archive (one statement = multiple CSV files)
 * Encoding: Windows-1250 (Polish)
 *
 * Format-specific responsibilities:
 *   - Parse ZIP archive containing CSV files (via PKOBiznesParser)
 *   - Normalize PKOBiznesTransaction → NormalizedTransaction
 *   - Regex extraction via shared AddressMatcher
 */

import { PKOBiznesParser } from './parser';
import { cutLines } from '../shared/field-cut';
import { RegexExtractor } from './regex-extractor';
import { CsvExporter } from './csv-exporter';
import {
  PKOBiznesTransaction,
  ConverterConfig,
} from './types';
import {
  BaseConverter,
  BaseConverterConfig,
  BaseExtractedData,
  NormalizedTransaction,
  ParseResult,
  ICsvExporter,
  ConvertOptions,
} from '../../shared/base-converter';

/** An ELIXIR line of name, address or title: at most 35 characters, `|` between lines. */
const ELIXIR_LINE_WIDTH = 35;

/**
 * The lines of the ELIXIR file the payer's bank cut off at 35 characters (see
 * field-cut.ts): a full line with no line after it to carry the rest. The file
 * keeps each line as the payer's bank sent it, `|` between them, so the name
 * (field 8) and the title (field 12) are read line by line.
 *
 * Written from the ELIXIR layout; no ELIXIR export is among the test files yet.
 */
function cutFieldsOf(transaction: PKOBiznesTransaction): string[] {
  const lines = (field: string | undefined) =>
    (field ?? '').trim().replace(/["']/g, '').split('|');
  return [
    ...cutLines(lines(transaction.raw.fields[7]), ELIXIR_LINE_WIDTH),
    ...cutLines(lines(transaction.raw.fields[11]), ELIXIR_LINE_WIDTH),
  ];
}

export class PKOBiznesConverter extends BaseConverter<PKOBiznesTransaction> {
  private parser: PKOBiznesParser;
  private regexExtractor: RegexExtractor;
  private localConfig: ConverterConfig;

  constructor(config: Partial<ConverterConfig> = {}) {
    super(config);
    this.localConfig = {
      ...this.config,
    } as ConverterConfig;
    this.parser = new PKOBiznesParser();
    this.regexExtractor = new RegexExtractor(this.config.addresses || []);
  }

  // ── Override convert to accept Buffer ──────────────────────

  /**
   * Override convert() to accept Buffer (ZIP file) instead of string
   */
  async convert(content: string | Buffer, opts?: ConvertOptions): Promise<any> {
    // Convert string to Buffer if needed
    const buffer = typeof content === 'string' ? Buffer.from(content, 'binary') : content;

    // Call parent convert with Buffer (will be passed to doParse)
    return super.convert(buffer as any, opts);
  }

  // ── Abstract method implementations ────────────────────────

  protected getConverterName(): string {
    return 'PKO Biznes ELIXIR';
  }

  protected async doParse(content: string | Buffer): Promise<ParseResult<PKOBiznesTransaction>> {
    // For PKO Biznes, content should be a Buffer (ZIP file)
    const buffer = typeof content === 'string' ? Buffer.from(content, 'binary') : content;
    
    const statement = this.parser.parse(buffer);
    
    return {
      transactions: statement.transactions,
      dropped: statement.dropped,
      logExtra: `Files: ${statement.filesCount}, Accounts: ${statement.accountNumbers.join(', ')}, Date range: ${statement.startDate} - ${statement.endDate}`,
    };
  }

  protected doFilter(
    transactions: PKOBiznesTransaction[],
    opts: { skipNegative: boolean }
  ): PKOBiznesTransaction[] {
    return this.parser.filterTransactions(transactions, {
      skipNegative: opts.skipNegative,
    });
  }

  /** One ZIP may hold several accounts, so each transaction names its own. */
  protected ownAccount(transaction: PKOBiznesTransaction): string | undefined {
    return transaction.ownAccountNumber;
  }

  protected counterpartyAccounts(transaction: PKOBiznesTransaction): ReadonlyArray<string | undefined> {
    return [transaction.counterpartyIBAN];
  }

  protected isIncome(transaction: PKOBiznesTransaction): boolean {
    return transaction.operationType === '111';
  }

  protected normalize(transaction: PKOBiznesTransaction): NormalizedTransaction {
    // Counterparty info for descOpt: combine name + extra info
    const descOpt = [transaction.counterpartyName, transaction.counterpartyNameExtra]
      .filter(Boolean)
      .join(' ');

    // Convert amount: 111 (credit/income) = positive, 222 (debit/expense) = negative
    const value = transaction.operationType === '111' ? transaction.amount : -transaction.amount;

    // Format date from YYYYMMDD to YYYY-MM-DD for consistency
    const formattedDate = `${transaction.date.substring(0, 4)}-${transaction.date.substring(4, 6)}-${transaction.date.substring(6, 8)}`;

    return {
      descBase: transaction.description,
      descOpt,
      cutFields: cutFieldsOf(transaction),
      exeDate: formattedDate,
      creatDate: formattedDate, // PKO Biznes doesn't distinguish execution vs creation date
      value,
      accValue: 0, // not available in PKO Biznes ELIXIR
      realValue: transaction.amount,
      trnCode: transaction.operationType,
    };
  }

  protected extractWithRegex(transaction: PKOBiznesTransaction): BaseExtractedData | null {
    return this.regexExtractor.extract(transaction) as unknown as BaseExtractedData | null;
  }

  protected buildRawData(transaction: PKOBiznesTransaction): Record<string, any> {
    return {
      description: transaction.description,
      counterpartyName: transaction.counterpartyName,
      counterpartyNameExtra: transaction.counterpartyNameExtra,
      counterpartyIBAN: transaction.counterpartyIBAN,
    };
  }

  protected createCsvExporter(options?: any): ICsvExporter<PKOBiznesTransaction> {
    return new CsvExporter(options);
  }

  // ── Hook overrides (PKO Biznes-specific behavior) ───────────────

  /** PKO Biznes checks cache before regex. */
  protected shouldCheckCacheBeforeRegex(): boolean {
    return this.config.useCache;
  }

  /** PKO Biznes caches successful regex results. */
  protected shouldCacheRegexResults(): boolean {
    return this.config.useCache;
  }

  /** PKO Biznes uses 90% threshold for regex acceptance. */
  protected regexAcceptThreshold(): number {
    return 90;
  }
}

// Re-exports
export * from './types';
export { PKOBiznesParser } from './parser';
export { RegexExtractor } from './regex-extractor';
export { CsvExporter } from './csv-exporter';
