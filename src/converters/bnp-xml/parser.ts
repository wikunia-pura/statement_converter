/**
 * BNP Paribas XML Parser
 * Parses ISO 20022 CAMT.053.001.02 bank statements into structured data.
 *
 * The XML uses namespace `urn:iso:std:iso:20022:tech:xsd:camt.053.001.02`.
 * The bank exports either one monthly statement or, for a date range, one
 * document per day glued into a single file — both are read here, see
 * ../shared/camt-documents.
 */

import { BnpStatement, BnpTransaction } from './types';
import { DroppedStatementLine } from '../../shared/types';
import { AppError } from '../../shared/app-errors';
import { asArray, entryExcerpt, isReversalEntry, readAmount, readEntryDetails, splitByAccount } from '../shared/camt';
import { assertEveryEntryRead, chronological, parseCamtDocuments } from '../shared/camt-documents';

export class BnpXmlParser {
  /**
   * Clean XML content — remove BOM, leading garbage before first `<`.
   */
  private cleanXmlContent(xmlContent: string): string {
    let cleaned = xmlContent.replace(/^\uFEFF/, '');
    cleaned = cleaned.replace(/^\uFFFE/, '');
    cleaned = cleaned.replace(/^\xEF\xBB\xBF/, '');

    const xmlStart = cleaned.indexOf('<');
    if (xmlStart > 0) {
      cleaned = cleaned.substring(xmlStart);
    } else if (xmlStart < 0) {
      throw new Error('No XML content found in file');
    }

    return cleaned.trim();
  }

  /**
   * Safely get a nested value from a parsed XML object.
   * Returns '' if any step is missing.
   */
  private get(obj: any, ...path: string[]): string {
    let current = obj;
    for (const key of path) {
      if (current == null || typeof current !== 'object') return '';
      current = current[key];
    }
    if (current == null) return '';
    if (typeof current === 'object') {
      // xml2js may wrap text in _ when attributes are present
      if ('_' in current) return String(current._);
      return '';
    }
    return String(current);
  }

  /**
   * Parse XML file content → BnpStatement
   */
  async parse(xmlContent: string): Promise<BnpStatement> {
    try {
      const cleanedContent = this.cleanXmlContent(xmlContent);

      const envelopes = (await parseCamtDocuments(cleanedContent)).map((doc) => {
        if (!doc.bktocstmrstmt) throw new Error('Missing <BkToCstmrStmt> element');
        return doc.bktocstmrstmt;
      });

      // A file may carry several <Stmt>, in one document or in several. The
      // entries of every statement of the first one's account are read, oldest
      // day first. A statement for another account is not merged in — its
      // entries go to `dropped` (see splitByAccount).
      const allStmts = envelopes.flatMap((envelope) => asArray(envelope.stmt));
      if (allStmts.length === 0) throw new Error('Missing <Stmt> element');
      const dropped: DroppedStatementLine[] = [];
      const stmts = chronological(splitByAccount(allStmts, dropped));
      const stmt = stmts[0];

      const grpHdr = envelopes[0].grphdr || {};

      // Account info
      const acct = stmt.acct || {};
      const iban = this.get(acct, 'id', 'iban');
      const ccy = this.get(acct, 'ccy');
      const acctName = this.get(acct, 'nm');
      const owner = acct.ownr || {};
      const ownerName = this.get(owner, 'nm');
      const ownerAddr = owner.pstladr || {};
      const ownerAddressLines: string[] = [];
      if (ownerAddr.adrline) {
        const lines = Array.isArray(ownerAddr.adrline) ? ownerAddr.adrline : [ownerAddr.adrline];
        lines.forEach((l: any) => ownerAddressLines.push(String(l)));
      }

      // Period: from the earliest statement to the latest.
      const periodStart = this.get(stmt, 'frtodt', 'frdttm');
      const periodEnd = this.get(stmts[stmts.length - 1], 'frtodt', 'todttm');

      // Balances (for the log): opening of the first statement, closing of the last.
      let openingBalance = 0;
      let closingBalance = 0;
      stmts.forEach((s: any, i: number) => {
        for (const bal of asArray(s.bal)) {
          const code = this.get(bal, 'tp', 'cdorprtry', 'cd');
          const amtVal = readAmount(bal.amt).amount ?? 0;
          if (code === 'OPBD' && i === 0) openingBalance = amtVal;
          if (code === 'CLBD' && i === stmts.length - 1) closingBalance = amtVal;
        }
      });

      // Transactions
      const transactions = stmts.flatMap((s: any) => this.parseEntries(s.ntry, dropped));
      assertEveryEntryRead(cleanedContent, transactions.length + dropped.length);

      return {
        messageId: this.get(grpHdr, 'msgid'),
        creationDateTime: this.get(grpHdr, 'credttm'),
        statementId: this.get(stmt, 'id'),
        periodStart,
        periodEnd,
        iban,
        currency: ccy,
        accountName: acctName,
        ownerName,
        ownerAddress: ownerAddressLines,
        openingBalance,
        closingBalance,
        transactions,
        dropped,
      };
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new Error(`Failed to parse BNP XML: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Parse <Ntry> elements into BnpTransaction[]. An entry whose amount or
   * direction cannot be read is recorded in `dropped`, never booked as 0,00 or
   * guessed onto a side.
   */
  private parseEntries(ntryNode: any, dropped: DroppedStatementLine[]): BnpTransaction[] {
    const transactions: BnpTransaction[] = [];

    for (const ntry of asArray(ntryNode)) {
      const { amount, currency, text: amountText } = readAmount(ntry.amt);
      const indicator = this.get(ntry, 'cdtdbtind');
      const status = this.get(ntry, 'sts');
      const bookingDate = this.get(ntry, 'bookgdt', 'dt');
      const valueDate = this.get(ntry, 'valdt', 'dt');
      const txCode = this.get(ntry, 'bktxcd', 'domn', 'cd');

      if (indicator !== 'CRDT' && indicator !== 'DBIT') {
        dropped.push({ excerpt: entryExcerpt(bookingDate, indicator, amountText), reason: 'direction' });
        continue;
      }
      if (amount === null) {
        dropped.push({ excerpt: entryExcerpt(bookingDate, indicator, amountText), reason: 'amount' });
        continue;
      }

      // Related parties (Dbtr for CRDT, Cdtr for DBIT) and remittance info, read
      // from every <TxDtls> of the entry — see readEntryDetails.
      // BNP puts the payer's first two lines into <Nm>, joined with a space
      // (35 + 1 + 35), and the rest into <AdrLine>.
      const details = readEntryDetails(ntry, indicator, { nameCapacity: 71 });

      transactions.push({
        amount,
        currency,
        creditDebitIndicator: indicator,
        status,
        bookingDate,
        valueDate,
        txCode,
        instrId: details.instrId,
        endToEndId: details.endToEndId,
        counterpartyName: details.counterpartyName,
        counterpartyAddress: details.counterpartyAddress,
        counterpartyCountry: details.counterpartyCountry,
        counterpartyAccount: details.counterpartyAccount,
        description: details.description,
        cutFields: details.cutFields,
        ...(details.batchCounterparties ? { batchCounterparties: true } : {}),
        ...(isReversalEntry(ntry) ? { reversal: true } : {}),
      });
    }

    return transactions;
  }

  /**
   * Filter transactions by criteria
   */
  filterTransactions(
    transactions: BnpTransaction[],
    options: {
      skipNegative?: boolean;
    } = {}
  ): BnpTransaction[] {
    return transactions.filter((trn) => {
      // Skip expenses (DBIT) if requested
      if (options.skipNegative && trn.creditDebitIndicator === 'DBIT') {
        return false;
      }

      return true;
    });
  }
}
