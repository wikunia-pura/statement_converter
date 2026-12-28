import { describe, expect, it } from 'vitest';
import { amountToGrosze, noStatementFacts, normalizeStatementFacts, pkoReportRange, readStatementFacts } from './statement-facts';

const ACCOUNT = '11222233334444555566667777';

const mt940 = (opening: string, closings: string[], number = '00009') =>
  [
    ':20:ST000001',
    `:25:/PL${ACCOUNT}`,
    `:28C:${number}`,
    `:60F:${opening}`,
    ':61:2609150915C100,00NTRFNONREF',
    ':86:020~00TEST',
    ...closings.map((c) => `:62F:${c}`),
    '-',
  ].join('\r\n');

describe('amountToGrosze', () => {
  it('reads the ways banks write amounts', () => {
    expect(amountToGrosze('19178,30')).toBe(1_917_830);
    expect(amountToGrosze('-53239.39')).toBe(-5_323_939);
    expect(amountToGrosze('1 234,5')).toBe(123_450);
    expect(amountToGrosze('12')).toBe(1200);
    expect(amountToGrosze('abc')).toBeNull();
    expect(amountToGrosze(null)).toBeNull();
  });
});

describe('readStatementFacts — MT940', () => {
  it('ING: the end and both balances, but no start (its :60F: carries the end date)', () => {
    const facts = readStatementFacts('ing', mt940('C260930PLN19178,30', ['C260930PLN24836,98']));
    expect(facts).toEqual({
      converter: 'ing',
      account: ACCOUNT,
      from: null,
      to: '2026-09-30',
      opening: 1_917_830,
      closing: 2_483_698,
      number: '00009',
    });
  });

  it('takes the last :62F: when the header repeats after the transactions', () => {
    const facts = readStatementFacts('ing', mt940('C260930PLN10,00', ['C260915PLN50,00', 'C260930PLN110,00']));
    expect(facts?.to).toBe('2026-09-30');
    expect(facts?.closing).toBe(11_000);
  });

  it('a debit balance is negative', () => {
    expect(readStatementFacts('alior', mt940('D260831PLN5,00', ['D260930PLN7,50']))?.opening).toBe(-500);
  });

  it('PKO BP and Pocztowy declare the start in :60F:', () => {
    expect(readStatementFacts('pko_mt940', mt940('C260803PLN1,00', ['C260831PLN2,00']))).toMatchObject({
      from: '2026-08-03',
      to: '2026-08-31',
    });
    expect(readStatementFacts('pocztowy', mt940('C260801PLN1,00', ['C260831PLN2,00']))?.from).toBe('2026-08-01');
    expect(readStatementFacts('alior', mt940('C260803PLN1,00', ['C260831PLN2,00']))?.from).toBeNull();
  });
});

describe('readStatementFacts — PKO BP daily reports (ZIP)', () => {
  // A file per day with operations, joined in name order as the converter reads them.
  const day = (n: number, date: string, opening: string, closing: string) =>
    [':20:MT940', `:25:/PL${ACCOUNT}`, `:28C:${n}`, `:60F:C${date}PLN${opening}`, `:62F:C${date}PLN${closing}`, '-'].join('\r\n');
  const zip = [day(146, '261103', '100,00', '150,00'), day(147, '261104', '150,00', '175,00'), day(162, '261127', '175,00', '200,00')].join(
    '\n',
  );

  it('the range is the one the archive is named after — the days with operations say nothing of it', () => {
    expect(readStatementFacts('pko_mt940', zip, 'Raporty_MT940_20261102_20261130(3).zip')).toEqual({
      converter: 'pko_mt940',
      account: ACCOUNT,
      from: '2026-11-02',
      to: '2026-11-30',
      opening: 10_000,
      closing: 20_000,
      number: '146',
    });
  });

  it('renamed, the archive has no start of its own: the balances chain it like ING', () => {
    expect(readStatementFacts('pko_mt940', zip, 'Gotarda_5_Eksploatacja_2026-11.zip')).toMatchObject({
      from: null,
      to: '2026-11-27',
      opening: 10_000,
      closing: 20_000,
    });
  });

  it('reads the range under the names browsers and people give the archive', () => {
    expect(pkoReportRange('Raporty_MT940_20260901_20260930 (6).zip')).toEqual({ from: '2026-09-01', to: '2026-09-30' });
    expect(pkoReportRange('Raporty_MT940_20260901_202609301.zip')).toEqual({ from: '2026-09-01', to: '2026-09-30' });
    expect(pkoReportRange('Raporty_MT940_20261131_20261130.zip')).toBeNull();
    expect(pkoReportRange('Raporty_MT940_20261130_20261101.zip')).toBeNull();
    expect(pkoReportRange('Gotarda_5_Eksploatacja_2026-11-03_2026-11-30.zip')).toBeNull();
  });

  it('a single monthly PKO BP statement keeps its :60F: start whatever its name', () => {
    expect(readStatementFacts('pko_mt940', mt940('C260803PLN1,00', ['C260831PLN2,00']), 'wyciag.sta')?.from).toBe('2026-08-03');
  });
});

describe('noStatementFacts', () => {
  it('is well-formed, so a statement read without a header is not read again', () => {
    expect(normalizeStatementFacts(noStatementFacts('pko_biznes'))).toEqual(noStatementFacts('pko_biznes'));
  });
});

describe('readStatementFacts — XML', () => {
  const camt = (stmt: string) =>
    `<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt>${stmt}</BkToCstmrStmt></Document>`;

  it('BNP camt.053: period, signed balances and statement id', () => {
    const facts = readStatementFacts(
      'bnp_xml',
      camt(`<Stmt><Id>09/2026/M</Id><FrToDt><FrDtTm>2026-09-01T00:00:00</FrDtTm><ToDtTm>2026-09-30T23:59:59</ToDtTm></FrToDt>
        <Acct><Id><IBAN>PL${ACCOUNT}</IBAN></Id></Acct>
        <Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="PLN">100.50</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
        <Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="PLN">20.00</Amt><CdtDbtInd>DBIT</CdtDbtInd></Bal></Stmt>`),
    );
    expect(facts).toEqual({
      converter: 'bnp_xml',
      account: ACCOUNT,
      from: '2026-09-01',
      to: '2026-09-30',
      opening: 10_050,
      closing: -2000,
      number: '09/2026/M',
    });
  });

  it('BNP range export: a document per day, newest first — balances of the range, no start of its own', () => {
    const day = (iso: string, id: string, opening: string, closing: string) =>
      camt(`<Stmt><Id>${id}</Id><FrToDt><FrDtTm>${iso}T00:00:00</FrDtTm><ToDtTm>${iso}T23:59:59</ToDtTm></FrToDt>
        <Acct><Id><IBAN>PL${ACCOUNT}</IBAN></Id></Acct>
        <Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="PLN">${opening}</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
        <Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="PLN">${closing}</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal></Stmt>`);
    const file = day('2026-09-15', '3/2026/BPL', '30.00', '45.00') + day('2026-09-08', '2/2026/BPL', '20.00', '30.00') + day('2026-09-02', '1/2026/BPL', '10.00', '20.00');
    expect(readStatementFacts('bnp_xml', file)).toEqual({
      converter: 'bnp_xml',
      account: ACCOUNT,
      from: null,
      to: '2026-09-15',
      opening: 1000,
      closing: 4500,
      number: '1/2026/BPL',
    });
    // The only day with operations in the range: still not the range itself.
    expect(readStatementFacts('bnp_xml', day('2026-09-08', '2/2026/BPL', '20.00', '30.00'))).toMatchObject({ from: null, to: '2026-09-08' });
  });

  it('BOŚ camt.052: the whole range over its reports, no balances', () => {
    const rpt = (from: string, to: string) =>
      `<Rpt><FrToDt><FrDtTm>${from}T00:00:00</FrDtTm><ToDtTm>${to}T23:59:59</ToDtTm></FrToDt><Acct><Id><IBAN>PL${ACCOUNT}</IBAN></Id></Acct></Rpt>`;
    const facts = readStatementFacts('bos_xml', camt(rpt('2026-08-16', '2026-08-31') + rpt('2026-08-01', '2026-08-15')));
    expect(facts).toMatchObject({ from: '2026-08-01', to: '2026-08-31', opening: null, closing: null, number: null });
  });

  it('Erste: begin/end and their values', () => {
    const facts = readStatementFacts(
      'santander_xml',
      `<statements><account-no>${ACCOUNT}</account-no><stmt><stmt-no>2026/009</stmt-no><begin>01/09/2026</begin><end>30/09/2026</end><begin-value>1234,56</begin-value><end-value>-10,00</end-value></stmt></statements>`,
    );
    expect(facts).toEqual({
      converter: 'santander_xml',
      account: ACCOUNT,
      from: '2026-09-01',
      to: '2026-09-30',
      opening: 123_456,
      closing: -1000,
      number: '2026/009',
    });
  });
});

describe('readStatementFacts — PKO SA', () => {
  it('the second #DATA# is the statement day; #SALDO# gives account and balances', () => {
    const text = ['#DATA# "02.10.2026"', '#DATA# "30.09.2026"', `#SALDO# "${ACCOUNT}" "100,00" "250,25"`].join('\r\n');
    expect(readStatementFacts('pko_sa', text)).toEqual({
      converter: 'pko_sa',
      account: ACCOUNT,
      from: null,
      to: '2026-09-30',
      opening: 10_000,
      closing: 25_025,
      number: null,
    });
  });

  it('has nothing to say for PKO Biznes', () => {
    expect(readStatementFacts('pko_biznes', 'whatever')).toBeNull();
  });
});

describe('normalizeStatementFacts', () => {
  it('keeps what is well-formed and drops the rest', () => {
    expect(
      normalizeStatementFacts({ converter: 'ing', account: ACCOUNT, from: 'x', to: '2026-09-30', opening: 1.5, closing: 10, number: '' }),
    ).toEqual({ converter: 'ing', account: ACCOUNT, from: null, to: '2026-09-30', opening: null, closing: 10, number: null });
    expect(normalizeStatementFacts(null)).toBeNull();
    expect(normalizeStatementFacts({ to: '2026-09-30' })).toBeNull();
  });
});
