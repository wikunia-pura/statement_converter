/**
 * BNP's two exports: the monthly statement (one document) and the date range
 * (one document per day, newest first, glued into one file). The second used to
 * be read as its first document alone — the last day of the range.
 */
import { describe, expect, it } from 'vitest';
import { BnpXmlParser } from '../bnp-xml/parser';
import { BosXmlParser } from '../bos-xml/parser';
import { hasAppErrorCode } from '../../shared/app-errors';
import { splitCamtDocuments } from './camt-documents';

const OURS = 'PL00123456780000000000000001';
const OTHER = 'PL00123456780000000000000002';

const entry = (day: string, amount: string, side: 'CRDT' | 'DBIT' = 'CRDT') =>
  `<Ntry><Amt Ccy="PLN">${amount}</Amt><CdtDbtInd>${side}</CdtDbtInd><BookgDt><Dt>${day}</Dt></BookgDt></Ntry>`;
const bal = (code: string, amount: string) =>
  `<Bal><Tp><CdOrPrtry><Cd>${code}</Cd></CdOrPrtry></Tp><Amt Ccy="PLN">${amount}</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>`;
const document = (from: string, to: string, opening: string, closing: string, entries: string, iban = OURS) =>
  `<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><GrpHdr><MsgId>1</MsgId></GrpHdr>
<Stmt><Id>1</Id><FrToDt><FrDtTm>${from}T00:00:00</FrDtTm><ToDtTm>${to}T23:59:59</ToDtTm></FrToDt>
<Acct><Id><IBAN>${iban}</IBAN></Id></Acct>${bal('OPBD', opening)}${bal('CLBD', closing)}${entries}</Stmt></BkToCstmrStmt></Document>`;

const HEAD = '<?xml version="1.0" encoding="windows-1250"?>\n';
const D15 = document('2026-09-15', '2026-09-15', '130.00', '100.00', entry('2026-09-15', '30.00', 'DBIT'));
const D08 = document('2026-09-08', '2026-09-08', '110.00', '130.00', entry('2026-09-08', '15.00') + entry('2026-09-08', '5.00'));
const D02 = document('2026-09-02', '2026-09-02', '100.00', '110.00', entry('2026-09-02', '10.00'));

const parse = (xml: string) => new BnpXmlParser().parse(xml);
const refusal = (xml: string) => parse(xml).then(() => null, (error: unknown) => error);

describe('BNP: monthly statement and date-range export', () => {
  it('reads the monthly statement, one document', async () => {
    const s = await parse(HEAD + document('2026-09-01', '2026-09-30', '100.00', '115.00', entry('2026-09-02', '10.00') + entry('2026-09-08', '5.00')));
    expect(s.transactions.map((t) => t.amount)).toEqual([10, 5]);
    expect(s).toMatchObject({ periodStart: '2026-09-01T00:00:00', periodEnd: '2026-09-30T23:59:59', openingBalance: 100, closingBalance: 115 });
  });

  it.each([
    ['glued', HEAD + D15 + D08 + D02],
    ['on separate lines, with a trailing newline', `${HEAD}${D15}\r\n${D08}\r\n${D02}\r\n`],
    ['each with its own declaration', HEAD + D15 + HEAD + D08 + HEAD + D02],
    ['already oldest first', HEAD + D02 + D08 + D15],
  ])('reads every day of a range, oldest first (%s)', async (_how, xml) => {
    const s = await parse(xml);
    expect(s.transactions.map((t) => [t.bookingDate, t.amount])).toEqual([
      ['2026-09-02', 10],
      ['2026-09-08', 15],
      ['2026-09-08', 5],
      ['2026-09-15', 30],
    ]);
    expect(s.dropped).toEqual([]);
    expect(s).toMatchObject({ periodStart: '2026-09-02T00:00:00', periodEnd: '2026-09-15T23:59:59', openingBalance: 100, closingBalance: 100 });
  });

  it('keeps another account\'s day out of the books and lists its entries', async () => {
    const s = await parse(HEAD + D15 + document('2026-09-03', '2026-09-03', '0.00', '7.00', entry('2026-09-03', '7.00'), OTHER) + D02);
    expect(s.transactions.map((t) => t.amount)).toEqual([10, 30]);
    expect(s.dropped).toHaveLength(1);
  });

  it('refuses a range cut off in the middle of a day', async () => {
    expect(hasAppErrorCode(await refusal(HEAD + D15 + D08.slice(0, -60)), 'statementIncomplete')).toBe(true);
  });

  it('refuses entries outside the place they are read from', async () => {
    const stray = D02.replace('</BkToCstmrStmt>', `${entry('2026-09-02', '1.00')}</BkToCstmrStmt>`);
    expect(hasAppErrorCode(await refusal(HEAD + stray), 'statementIncomplete')).toBe(true);
  });

  it('ignores what follows the last document only when it is no element', () => {
    expect(splitCamtDocuments(`${D15}<!-- <Document> --><?end x?>`)).toHaveLength(1);
    expect(splitCamtDocuments(`${D15}${D02}\r\n\u001a`)).toHaveLength(2);
    expect(splitCamtDocuments(`${D15}${D02}<Document>`)).toHaveLength(3);
  });
});

describe('BOŚ: several documents in one file', () => {
  it('reads the entries of every one, oldest first', async () => {
    const bos = (day: string, amount: string) =>
      `<Document><BkToCstmrAcctRpt><Rpt><FrToDt><FrDtTm>${day}T00:00:00</FrDtTm><ToDtTm>${day}T23:59:59</ToDtTm></FrToDt><Acct><Id><IBAN>${OURS}</IBAN></Id></Acct><Ntry><Amt Ccy="PLN">${amount}</Amt><CdtDbtInd>CRDT</CdtDbtInd><BookgDt><DtTm>${day}T00:00:00</DtTm></BookgDt></Ntry></Rpt></BkToCstmrAcctRpt></Document>`;
    const s = await new BosXmlParser().parse(HEAD + bos('2026-09-03', '20.00') + bos('2026-09-02', '10.00'));
    expect(s.transactions.map((t) => t.amount)).toEqual([10, 20]);
    expect(s).toMatchObject({ periodStart: '2026-09-02', periodEnd: '2026-09-03' });
  });
});
