/**
 * ING Bank MT940 Converter
 * Extends BaseConverter with ING MT940-specific parsing and extraction.
 *
 * Format: MT940 (SWIFT) with `~XX` subfield delimiters in :86:
 * Encoding: CP852 (DOS Latin-2, Polish diacritics)
 *
 * Format-specific responsibilities:
 *   - Parse ING MT940 file (via INGMT940Parser)
 *   - Normalize INGTransaction → NormalizedTransaction
 *   - Regex extraction via shared AddressMatcher
 *
 * Key ING quirks handled:
 *   - Double :86: fields per transaction (short code + detailed)
 *   - :61: uses S separator before 3-digit transaction type
 *   - ~62 field contains continuation of counterparty address
 *   - Balance info entries (type 940) are filtered out
 */

import { INGMT940Parser } from './parser';
import { RegexExtractor } from './regex-extractor';
import { CsvExporter } from './csv-exporter';
import {
  INGTransaction,
  ConverterConfig,
} from './types';
import {
  BaseConverter,
  BaseConverterConfig,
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
 * The fields ING cut off at their length limit (see field-cut.ts). The name and
 * address is one re-chunked stream of 27-character slots, `~32` `~33` `~62`
 * `~63`, so a full slot followed by another lost nothing. It can end full in two
 * places: at `~63`, ING's own limit, and at `~33`, when the payer's side had no
 * more than 2 × 27 to send — a cash payment at a post office arrives as 54
 * characters with `~62` empty, and the PDF statement prints it as short. In
 * 1 193 credits of the test files a full `~33` went on in `~62` 527 times and
 * ended there 103 times. The title's slots are not of one width, so only a title
 * as long as the payer's bank can send counts as cut.
 */
function cutFieldsOf(transaction: INGTransaction): string[] {
  const sub = mt940RawSubfields(transaction.raw.field86, '~');
  const name = ['32', '33', '62', '63'].map((tag) => sub.get(tag));
  const goesOn = name.slice(2).some((slot) => (slot ?? '').trim());
  return [
    ...cutStream(goesOn ? name : name.slice(0, 2), 27),
    ...cutStreamAtCapacity(
      ['20', '21', '22', '23', '24', '25', '26', '27'].map((tag) => sub.get(tag)),
      ELIXIR_TEXT_CAPACITY,
    ),
  ];
}

export class INGConverter extends BaseConverter<INGTransaction> {
  private parser: INGMT940Parser;
  private regexExtractor: RegexExtractor;
  private localConfig: ConverterConfig;

  constructor(config: Partial<ConverterConfig> = {}) {
    super(config);
    this.localConfig = {
      ...this.config,
    } as ConverterConfig;
    this.parser = new INGMT940Parser();
    this.regexExtractor = new RegexExtractor(this.config.addresses || []);
  }

  // ── Abstract method implementations ────────────────────────

  protected getConverterName(): string {
    return 'ING Bank MT940';
  }

  protected async doParse(content: string): Promise<ParseResult<INGTransaction>> {
    const statement = this.parser.parse(content);
    return {
      transactions: statement.transactions,
      dropped: statement.dropped,
      account: statement.accountIBAN,
      logExtra: `IBAN: ${statement.accountIBAN}, Opening: ${statement.openingBalance.amount} ${statement.openingBalance.debitCredit}, Closing: ${statement.closingBalance.amount} ${statement.closingBalance.debitCredit}`,
    };
  }

  protected doFilter(
    transactions: INGTransaction[],
    opts: { skipNegative: boolean }
  ): INGTransaction[] {
    return this.parser.filterTransactions(transactions, {
      skipNegative: opts.skipNegative,
    });
  }

  /** A storno (RC/RD) is held for review, never booked automatically. */
  protected holdReason(transaction: INGTransaction): ReviewHoldReason | null {
    return transaction.reversal ? 'reversal' : null;
  }

  protected counterpartyAccounts(transaction: INGTransaction): ReadonlyArray<string | undefined> {
    return [transaction.details.counterpartyIBAN, transaction.details.counterpartyAccount, transaction.details.accountNumber];
  }

  protected isIncome(transaction: INGTransaction): boolean {
    return transaction.debitCredit === 'C';
  }

  protected normalize(transaction: INGTransaction): NormalizedTransaction {
    // Counterparty info for descOpt: name + ~62/~63 continuation
    const descOpt = [transaction.details.counterpartyName, transaction.details.additionalInfo]
      .filter(Boolean)
      .join(' ');

    return {
      descBase: transaction.details.description.join(' '),
      descOpt,
      // ~32 and ~33 are glued into one name (see the parser); kept apart here for
      // contractor matching only, so a name ending at the seam is a whole word.
      descOptParts: [
        ...(transaction.details.counterpartyNameParts ?? [transaction.details.counterpartyName]),
        transaction.details.additionalInfo,
      ].filter(Boolean),
      cutFields: cutFieldsOf(transaction),
      exeDate: transaction.valueDate,
      creatDate: transaction.entryDate,
      value: transaction.debitCredit === 'C' ? transaction.amount : -transaction.amount,
      accValue: 0, // not available in ING MT940
      realValue: transaction.amount,
      trnCode: transaction.transactionType,
    };
  }

  protected extractWithRegex(transaction: INGTransaction): BaseExtractedData | null {
    return this.regexExtractor.extract(transaction) as unknown as BaseExtractedData | null;
  }

  protected buildRawData(transaction: INGTransaction): Record<string, any> {
    return {
      description: transaction.details.description.join(' '),
      counterpartyName: transaction.details.counterpartyName,
      counterpartyIBAN: transaction.details.counterpartyIBAN,
      additionalInfo: transaction.details.additionalInfo,
    };
  }

  protected createCsvExporter(options?: any): ICsvExporter<INGTransaction> {
    return new CsvExporter(options);
  }

  // ── Hook overrides (ING-specific behavior) ─────────────────

  /** ING checks cache before regex (like BNP/Alior). */
  protected shouldCheckCacheBeforeRegex(): boolean {
    return this.config.useCache;
  }

  /** ING caches successful regex results. */
  protected shouldCacheRegexResults(): boolean {
    return this.config.useCache;
  }

  /** ING uses 90% threshold for regex acceptance (like Alior). */
  protected regexAcceptThreshold(): number {
    return 90;
  }
}

// Re-exports
export * from './types';
export { INGMT940Parser } from './parser';
export { RegexExtractor } from './regex-extractor';
export { CsvExporter } from './csv-exporter';
