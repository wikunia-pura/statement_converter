/**
 * PKO BP MT940 Converter
 * Extends BaseConverter with MT940-specific parsing and extraction.
 *
 * Format-specific responsibilities:
 *   - Parse MT940 file (via PKOBPMT940Parser)
 *   - Normalize MT940Transaction → NormalizedTransaction
 *   - Regex extraction (always returns ExtractedData, never null)
 */

import { PKOBPMT940Parser } from './parser';
import { RegexExtractor } from './regex-extractor';
import { CsvExporter } from './csv-exporter';
import {
  MT940Transaction,
  ProcessedTransaction,
  ImportResult,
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
import { cutStream, mt940RawSubfields } from '../shared/field-cut';

/**
 * The fields PKO BP cut off at their length limit (see field-cut.ts). Both are
 * re-chunked streams: the name and address in `~32`/`~33`, 27 characters each,
 * and the title in `~20`…`~25` — five slots of 27 and a last one of 5, 140 in
 * all, the payer's 4 × 35. Measured on 4 342 credits of PKO BP and PKO Biznes
 * files: `~33` is full in about a third of them, and the PDF statement prints
 * the rest ("103M4" → "103M43", "20 11" → "20 114", "14AM1" → "14AM17A").
 */
/** Characters of the title's tail reported as cut — at least what the PDF check looks a field up by. */
const TITLE_TAIL = 16;

function cutFieldsOf(transaction: MT940Transaction): string[] {
  const sub = mt940RawSubfields(transaction.raw.field86, '~');
  return [
    ...cutStream([sub.get('32'), sub.get('33')], 27),
    // The title's last slot holds 5 characters — too few to find the payment in the
    // PDF by, or to tell the cut number from the same digits elsewhere: its tail
    // comes with the slot before it.
    ...cutStream(['20', '21', '22', '23', '24', '25'].map((tag) => sub.get(tag)), 5, TITLE_TAIL),
  ];
}

export class PKOBPMT940Converter extends BaseConverter<MT940Transaction> {
  private parser: PKOBPMT940Parser;
  private regexExtractor: RegexExtractor;

  constructor(config: Partial<ConverterConfig> = {}) {
    super(config);
    this.parser = new PKOBPMT940Parser();
    this.regexExtractor = new RegexExtractor(this.config.addresses || []);
  }

  // ── Abstract method implementations ────────────────────────

  protected getConverterName(): string {
    return 'PKO BP MT940';
  }

  protected async doParse(content: string): Promise<ParseResult<MT940Transaction>> {
    const statement = this.parser.parse(content);
    return {
      transactions: statement.transactions,
      dropped: statement.dropped,
      account: statement.accountIBAN,
      logExtra: `Opening balance: ${statement.openingBalance.amount} ${statement.openingBalance.debitCredit}, Closing balance: ${statement.closingBalance.amount} ${statement.closingBalance.debitCredit}`,
    };
  }

  protected doFilter(
    transactions: MT940Transaction[],
    opts: { skipNegative: boolean }
  ): MT940Transaction[] {
    return this.parser.filterTransactions(transactions, {
      skipNegative: opts.skipNegative,
      skipVirtualAccountTransfers: true,
    });
  }

  /**
   * A storno (RC/RD) is held for review, never booked automatically. So is a
   * debit marked as a virtual-account (SWRK) movement: the SWRK credits are left
   * to the Scalanie wpłat track (see filterTransactions), and a debit on such an
   * account — typically a payment returned to a resident — is unusual enough to
   * be looked at before it goes into the books.
   */
  protected holdReason(transaction: MT940Transaction): ReviewHoldReason | null {
    if (transaction.reversal) return 'reversal';
    if (
      transaction.debitCredit === 'D' &&
      transaction.details.additionalInfo.trim().toUpperCase().startsWith('SWRK')
    ) {
      return 'virtual-account-debit';
    }
    return null;
  }

  protected counterpartyAccounts(transaction: MT940Transaction): ReadonlyArray<string | undefined> {
    return [transaction.details.counterpartyIBAN, transaction.details.accountNumber];
  }

  protected isIncome(transaction: MT940Transaction): boolean {
    return transaction.debitCredit === 'C';
  }

  protected normalize(transaction: MT940Transaction): NormalizedTransaction {
    return {
      // Glued on purpose: the bank wraps its fixed-width subfields mid-word, and
      // the apartment regexes and their guards read the text as one string.
      // The subfields travel alongside for contractor matching only, so a name
      // ending where a subfield ends is still a whole word there.
      descBase: transaction.details.description.join(''),
      descOpt: transaction.details.counterpartyName,
      descBaseParts: transaction.details.description,
      descOptParts: transaction.details.counterpartyNameParts,
      cutFields: cutFieldsOf(transaction),
      exeDate: transaction.valueDate,
      creatDate: transaction.entryDate,
      value: transaction.amount,
      accValue: transaction.amount,
      realValue: transaction.amount,
      trnCode: transaction.transactionType,
    };
  }

  protected extractWithRegex(transaction: MT940Transaction): BaseExtractedData | null {
    // PKO regex extractor always returns ExtractedData (never null)
    return this.regexExtractor.extract(transaction) as unknown as BaseExtractedData;
  }

  protected buildRawData(transaction: MT940Transaction): Record<string, any> {
    return {
      description: transaction.details.description.join(''),
      counterpartyName: transaction.details.counterpartyName,
      counterpartyIBAN: transaction.details.counterpartyIBAN,
    };
  }

  protected createCsvExporter(options?: any): ICsvExporter<MT940Transaction> {
    return new CsvExporter(options);
  }

  // ── Hook overrides (PKO-specific behavior) ─────────────────

  /** PKO does not check cache before regex (relies on regex alone). */
  protected shouldCheckCacheBeforeRegex(): boolean {
    return false;
  }

  /** PKO does not cache regex results. */
  protected shouldCacheRegexResults(): boolean {
    return false;
  }

  /** PKO uses autoApprove threshold (85) for regex acceptance. */
  protected regexAcceptThreshold(): number {
    return this.config.confidenceThresholds.autoApprove;
  }
}

// Export everything
export * from './types';
export { PKOBPMT940Parser } from './parser';
export { RegexExtractor } from './regex-extractor';
export { CsvExporter } from './csv-exporter';
