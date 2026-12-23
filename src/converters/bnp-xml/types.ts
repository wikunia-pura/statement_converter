/**
 * BNP Paribas XML Converter - Type Definitions
 * Format: ISO 20022 CAMT.053.001.02 (camt.053)
 */

import { MatchedContractor } from '../../shared/contractor-matcher';
import { Kontrahent, Adres, MatchedRuleRef } from '../../shared/types';

export interface BnpTransaction {
  /** Amount (always positive — use creditDebitIndicator for direction) */
  amount: number;
  /** Currency code (e.g., "PLN") */
  currency: string;
  /** CRDT = credit (income), DBIT = debit (expense) */
  creditDebitIndicator: 'CRDT' | 'DBIT';
  /** Booking status (e.g., "BOOK") */
  status: string;
  /** Booking date (YYYY-MM-DD) */
  bookingDate: string;
  /** Value date (YYYY-MM-DD) */
  valueDate: string;
  /** Bank transaction code (domain code, e.g., "723", "225", "244") */
  txCode: string;
  /** Instruction ID */
  instrId: string;
  /** End-to-end ID */
  endToEndId: string;
  /** Counterparty name (Dbtr for CRDT, Cdtr for DBIT) */
  counterpartyName: string;
  /** Counterparty address lines joined */
  counterpartyAddress: string;
  /** Counterparty country */
  counterpartyCountry: string;
  /** Counterparty account number */
  counterpartyAccount: string;
  /** Remittance information (description) */
  description: string;
  /** Name, address and title lines the bank cut off at their limit (see field-cut.ts). */
  cutFields?: string[];
  /**
   * True for a batch entry whose transaction details name more than one
   * counterparty — no single one can be booked, so the row is held for review.
   */
  batchCounterparties?: boolean;
  /** <RvslInd>true</RvslInd>: a storno — held for review, direction as written. */
  reversal?: boolean;
}

export interface BnpStatement {
  /** Message ID */
  messageId: string;
  /** Statement creation date-time */
  creationDateTime: string;
  /** Statement ID (e.g., "02/2026/M") */
  statementId: string;
  /** Statement period start */
  periodStart: string;
  /** Statement period end */
  periodEnd: string;
  /** Account IBAN */
  iban: string;
  /** Account currency */
  currency: string;
  /** Account name */
  accountName: string;
  /** Account owner name */
  ownerName: string;
  /** Account owner address lines */
  ownerAddress: string[];
  /** Opening balance */
  openingBalance: number;
  /** Closing balance */
  closingBalance: number;
  /** All entries */
  transactions: BnpTransaction[];
  /** Entries that could not be read. */
  dropped?: import('../../shared/types').DroppedStatementLine[];
}

export interface ExtractedData {
  // Address info
  streetName: string | null;
  buildingNumber: string | null;
  apartmentNumber: string | null;
  fullAddress: string | null;

  // Tenant info
  tenantName: string | null;

  // Confidence scores (0-100)
  confidence: {
    address: number;
    apartment: number;
    tenantName: number;
    overall: number;
  };

  // Metadata
  extractionMethod: 'regex' | 'ai' | 'hybrid' | 'cache' | 'manual';
  reasoning?: string;
  warnings: string[];
  /** True when the apartment number came from a user-defined ApartmentMapping rule. */
  matchedByManualMapping?: boolean;
  /** The rule that matched, when `matchedByManualMapping`. */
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

  // Raw data for review
  rawData: {
    description: string;
    counterpartyName: string;
    counterpartyAddress: string;
  };
}

export interface ProcessedTransaction {
  original: BnpTransaction;
  extracted: ExtractedData;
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

export interface ImportResult {
  totalTransactions: number;
  processed: ProcessedTransaction[];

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

  errors: Array<{
    transaction: BnpTransaction;
    error: string;
  }>;
}

export interface ConverterConfig {
  aiProvider: 'openai' | 'anthropic' | 'ollama' | 'none';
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
  useAIForExpenses: boolean;
  contractors?: Kontrahent[];
  addresses?: Adres[];
  language?: 'pl' | 'en';
  cachePath?: string;
  aiConcurrency?: number;
}
