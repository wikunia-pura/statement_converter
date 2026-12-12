/**
 * The truncation guard through every converter.
 *
 * Each format keeps the payer's name, address and title in fields of a fixed
 * length, and each converter must report which of them the bank filled to the
 * last character (`NormalizedTransaction.cutFields`) — the shapes differ: PKO BP
 * and Bank Pocztowy re-chunk the name and address into 27-character slots, ING
 * has four of them, Alior keeps the payer's bank's 35-character lines, Pekao
 * (PKO SA EXP) one field of 54, ELIXIR files `|`-separated lines of 35, camt and
 * Santander's XML whole strings of 140. All data below is synthetic.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import AdmZip from 'adm-zip';
import { PKOBPMT940Converter } from '../pko-mt940/index';
import { INGConverter } from '../ing/index';
import { AliorConverter } from '../alior/index';
import { PocztowyConverter } from '../pocztowy/index';
import { PKOSAConverter } from '../pko-sa/index';
import { PKOBiznesConverter } from '../pko-biznes/index';
import { BnpXmlConverter } from '../bnp-xml/index';
import { BosXmlConverter } from '../bos-xml/index';
import { SantanderXmlConverter } from '../santander-xml/index';
import { INGMT940Parser } from '../ing/parser';
import { AliorMT940Parser } from '../alior/parser';
import type { Adres, ApartmentMapping } from '../../shared/types';
import { HELD_BACK_CONFIDENCE } from '../../shared/apartment-account';

const PAYER = '11102011110000110200111111';

const community = (mappings: ApartmentMapping[] = []): Adres =>
  ({
    id: 1,
    nazwa: 'Al. Testowa 103',
    alternativeNames: ['Aleja Testowa 103', 'Testowa 103'],
    apartmentMappings: mappings,
  }) as unknown as Adres;

/** A string of exactly `width` characters ending in `tail`. */
const fill = (tail: string, width: number, pad = 'X') => {
  if (tail.length > width) throw new Error(`"${tail}" is longer than ${width}`);
  return tail.padStart(width, pad);
};

beforeAll(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterAll(() => vi.restoreAllMocks());

// ── MT940 dialects ──────────────────────────────────────────────

const HEADER = [':20:TEST01', ':25:/PL00123456780000000000000001', ':28C:11', ':60F:C261101PLN1000,00'];
const FOOTER = [':62F:C261130PLN1765,88'];

/** 27 characters ending in "103M4" — the address cut in the middle of "103M43". */
const CUT_ADDRESS = 'MOKOTOW ALEJA TESTOWA 103M4';

function pko(lines: { title: string[]; name: string; address: string; account?: string }): string {
  return [
    ...HEADER,
    ':61:2611090109C765,88NU12NONREF//1',
    ':86:020',
    ...lines.title.map((part, i) => `~${20 + i}${part}`),
    `~32${lines.name}`,
    `~33${lines.address}`,
    `~38PL${lines.account ?? PAYER}`,
    ...FOOTER,
    '-',
  ].join('\r\n');
}

function ing(subfields: string): string {
  return [...HEADER, ':61:2611090109C765,88S020REF1', ':86:020', `:86:020~00PRZELEW${subfields}`, ...FOOTER, '-'].join(
    '\r\n'
  );
}

function alior(subfields: string): string {
  return ['{', ...HEADER, ':61:2611090109C765,88NTRFNONREF//1', `:86:0510<00PRZELEW${subfields}`, ...FOOTER, '-}'].join(
    '\r\n'
  );
}

function pocztowy(subfields: string[]): string {
  return [
    '{1:F01TESTPLPW}{2:I940TESTPLPW}{4:',
    ...HEADER,
    ':61:2611090109C765,88',
    ':86:',
    '<00202611090001',
    '<101',
    ...subfields,
    ...FOOTER,
    '-}',
  ].join('\r\n');
}

describe('PKO BP MT940 — ~32/~33 is one stream of 27-character slots', () => {
  const inspect = async (content: string) => (await new PKOBPMT940Converter({ aiProvider: 'none' }).inspect(content))[0];

  it('a full ~33 is cut', async () => {
    const trn = await inspect(pko({ title: ['CZYNSZ'], name: 'TESTOWY JAN 00-001 WARSZAWA', address: CUT_ADDRESS }));
    expect(trn.cutFields).toEqual([CUT_ADDRESS]);
  });

  it('a full ~32 is not — ~33 carries the rest', async () => {
    const trn = await inspect(pko({ title: ['CZYNSZ'], name: fill('JAN', 27), address: 'AL TESTOWA 103M43' }));
    expect(trn.cutFields).toEqual([]);
  });

  it('a ~33 ending in a space was cut between words', async () => {
    const trn = await inspect(pko({ title: ['CZYNSZ'], name: 'TESTOWY JAN', address: fill('103 ', 27) }));
    expect(trn.cutFields).toEqual([]);
  });

  it('the title is cut when its last slot ~25 (5 characters) is full — reported with the slot before it', async () => {
    const title = [fill('A', 27), fill('B', 27), fill('C', 27), fill('D', 27), fill('E', 27), 'LOK 4'];
    const trn = await inspect(pko({ title, name: 'TESTOWY JAN', address: 'UL TESTOWA 1' }));
    // Five characters are too few to find the payment in the PDF by; the tail is long enough.
    expect(trn.cutFields).toEqual([fill('E', 27) + 'LOK 4']);
  });
});

describe('PKO BP MT940 — the whole pipeline', () => {
  const run = async (content: string, mappings: ApartmentMapping[] = []) => {
    const converter = new PKOBPMT940Converter({ aiProvider: 'none', addresses: [community(mappings)] });
    return (await converter.convert(content)).processed[0];
  };
  const NAME = 'TESTOWY JAN 00-001 WARSZAWA';

  it('apartment 4 read off the cut "…103M4" is held for review', async () => {
    const trn = await run(pko({ title: ['OPLATA ZA MIESZKANIE'], name: NAME, address: CUT_ADDRESS }));
    expect(trn.extracted.apartmentNumber).toBe('4');
    expect(trn.extracted.truncatedField).toBe(CUT_ADDRESS);
    expect(trn.extracted.holdReason).toBe('truncated-field');
    expect(trn.extracted.confidence.overall).toBeLessThanOrEqual(HELD_BACK_CONFIDENCE);
    expect(trn.status).not.toBe('auto-approved');
  });

  it('the same address with room left is not held', async () => {
    const trn = await run(pko({ title: ['OPLATA ZA MIESZKANIE'], name: NAME, address: 'ALEJA TESTOWA 103M4' }));
    expect(trn.extracted.apartmentNumber).toBe('4');
    expect(trn.extracted.truncatedField ?? null).toBeNull();
    expect(trn.extracted.holdReason).not.toBe('truncated-field');
  });

  it('the title stating "lok. 4" settles it', async () => {
    const trn = await run(pko({ title: ['CZYNSZ LOK. 4 LISTOPAD'], name: NAME, address: CUT_ADDRESS }));
    expect(trn.extracted.apartmentNumber).toBe('4');
    expect(trn.extracted.truncatedField ?? null).toBeNull();
    expect(trn.extracted.holdReason).not.toBe('truncated-field');
  });

  it('an apartment rule decides, and the guard stays out of it', async () => {
    const rule = { id: 'r1', matchText: 'TESTOWY JAN', apartmentNumber: '43' } as ApartmentMapping;
    const trn = await run(pko({ title: ['OPLATA ZA MIESZKANIE'], name: NAME, address: CUT_ADDRESS }), [rule]);
    expect(trn.extracted.apartmentNumber).toBe('43');
    expect(trn.extracted.truncatedField ?? null).toBeNull();
    expect(trn.extracted.holdReason).not.toBe('truncated-field');
  });

  // A rule with a recognized apartment fires on the reading, not on the cut: this payer read as 4
  // is booked to 43 whatever field the 4 came from, and read as anything else is left alone.
  const READ_4 = { id: 'r4', matchText: 'TESTOWY JAN', recognizedApartment: '4', apartmentNumber: '43' } as ApartmentMapping;

  it('a rule for the reading 4 also corrects an address with room left', async () => {
    const trn = await run(pko({ title: ['OPLATA ZA MIESZKANIE'], name: NAME, address: 'ALEJA TESTOWA 103M4' }), [READ_4]);
    expect(trn.extracted.apartmentNumber).toBe('43');
    expect(trn.extracted.recognizedApartment).toBe('4');
  });

  it('a rule for the reading 4 leaves the same payer read as 7 alone', async () => {
    const trn = await run(pko({ title: ['OPLATA ZA MIESZKANIE'], name: NAME, address: 'ALEJA TESTOWA 103M7' }), [READ_4]);
    expect(trn.extracted.apartmentNumber).toBe('7');
    expect(trn.extracted.matchedByManualMapping).toBeFalsy();
    expect(trn.extracted.recognizedApartment ?? null).toBeNull();
  });
});

describe('ING — ~32 ~33 ~62 ~63 is one stream; the title runs to ~27', () => {
  const inspect = async (content: string) => (await new INGConverter({ aiProvider: 'none' }).inspect(content))[0];
  const slot = (tail: string) => fill(tail, 27);

  it('a full ~63 is cut, a full ~33 followed by ~62 is not', async () => {
    const trn = await inspect(ing(`~20CZYNSZ~32${slot('JAN')}~33${slot('00-001')}~62${slot('WARSZAWA')}~63${CUT_ADDRESS}`));
    expect(trn.cutFields).toEqual([CUT_ADDRESS]);
  });

  it('a full ~33 with nothing after it is cut', async () => {
    const trn = await inspect(ing(`~20CZYNSZ~32TESTOWY JAN~33${CUT_ADDRESS}`));
    expect(trn.cutFields).toEqual([CUT_ADDRESS]);
  });

  it('a title of 140 characters is cut at its last slot', async () => {
    const title = ['A', 'B', 'C', 'D', 'E'].map((c) => fill(c, 27)).join('') + 'M 4/5';
    const subfields = [0, 1, 2, 3, 4, 5].map((i) => `~${20 + i}${title.slice(i * 27, i * 27 + 27)}`).join('');
    const trn = await inspect(ing(`${subfields}~32TESTOWY JAN`));
    expect(trn.cutFields).toEqual(['M 4/5']);
  });

  it('the parser reads the title on into ~26/~27 and the address on into ~63', () => {
    const statement = new INGMT940Parser().parse(
      ing(`~20CZYNSZ ZA LOKAL~26 TESTOWA 103~274/7~32JAN TESTOWY~33UL.TESTOWA~62 1/3~6343`)
    );
    const details = statement.transactions[0].details;
    expect(details.description.join(' ')).toContain('TESTOWA 103');
    expect(details.description.join(' ')).toContain('4/7');
    expect(details.additionalInfo).toBe('1/343');
  });
});

describe('Alior — the payer’s bank’s lines, <29 going on in <60', () => {
  const inspect = async (content: string) => (await new AliorConverter({ aiProvider: 'none' }).inspect(content))[0];
  const LINE = fill('UL. TESTOWA 4/67', 35);

  it('a full last line is cut', async () => {
    const trn = await inspect(alior(`<20CZYNSZ<27JAN TESTOWY<28${LINE}`));
    expect(trn.cutFields).toEqual([LINE]);
  });

  it('a full <29 followed by <60 is not; a full <60 (27) is', async () => {
    const more = fill(' M 4', 27);
    const trn = await inspect(alior(`<20CZYNSZ<27JAN TESTOWY<28X<29${fill('00-001 WARSZAWA', 35)}<60${more}`));
    expect(trn.cutFields).toEqual([more.trim()]);
  });

  it('the parser glues <60 onto a full <29 and spaces it after a short one', () => {
    const parser = new AliorMT940Parser();
    const glued = parser.parse(alior(`<20CZYNSZ<27JAN TESTOWY<29${fill('00-001 Te', 35)}<60stowo`));
    expect(glued.transactions[0].details.counterpartyAddress.endsWith('00-001 Testowo')).toBe(true);
    const spaced = parser.parse(alior(`<20CZYNSZ<27JAN TESTOWY<29UL. TESTOWA 4<6000-001 WARSZAWA`));
    expect(spaced.transactions[0].details.counterpartyAddress).toBe('UL. TESTOWA 4 00-001 WARSZAWA');
  });
});

describe('Bank Pocztowy — <32/<33 is one stream of 27-character slots', () => {
  const inspect = async (content: string) => (await new PocztowyConverter({ aiProvider: 'none' }).inspect(content))[0];

  it('a full <33 is cut', async () => {
    const trn = await inspect(pocztowy(['<20CZYNSZ', '<32TESTOWY JAN', `<33${CUT_ADDRESS}`]));
    expect(trn.cutFields).toEqual([CUT_ADDRESS]);
  });

  it('a short <33 is not', async () => {
    const trn = await inspect(pocztowy(['<20CZYNSZ', '<32TESTOWY JAN', '<33ALEJA TESTOWA 103M43']));
    expect(trn.cutFields).toEqual([]);
  });
});

// ── PKO SA (Pekao) EXP ──────────────────────────────────────────

describe('PKO SA EXP — the name and address in one field of 54', () => {
  const exp = (counterparty: string, description = 'CZYNSZ ZA LISTOPAD') =>
    [
      '#DATA# "01/11/2026"',
      '#DATA# "30/11/2026"',
      '#SALDO# "PL00123456780000000000000001" "1000.00" "1765.88" "PLN"',
      `#OPERACJA# "765.88" "${description}" "${counterparty}" "PLN" "09/11/2026" "${PAYER}" "Z"`,
    ].join('\n');
  // The name padded to 35, the address after it: 54 in all.
  const party = (address: string) => `${'JAN TESTOWY'.padEnd(35)}${address}`;
  const CUT = party(fill('AL TESTOWA 103 M.4', 19, ' '));

  it('a counterparty of 54 characters is cut, a shorter one is not', async () => {
    const converter = new PKOSAConverter({ aiProvider: 'none' });
    expect(CUT.length).toBe(54);
    expect((await converter.inspect(exp(CUT)))[0].cutFields).toEqual([CUT]);
    expect((await converter.inspect(exp(party('AL TESTOWA 103 M.4'))))[0].cutFields).toEqual([]);
  });

  it('apartment 4 read off the cut "…M.4" is held for review', async () => {
    const converter = new PKOSAConverter({ aiProvider: 'none', addresses: [community()] });
    const [trn] = (await converter.convert(exp(CUT))).processed;
    expect(trn.extracted.apartmentNumber).toBe('4');
    expect(trn.extracted.truncatedField).toBe(CUT);
    expect(trn.extracted.holdReason).toBe('truncated-field');
    expect(trn.status).not.toBe('auto-approved');
  });
});

// ── PKO Biznes ELIXIR (ZIP of CSV) ──────────────────────────────

describe('PKO Biznes ELIXIR — `|`-separated lines of 35', () => {
  const zip = (name: string, title: string) => {
    const fields = [
      '111',
      '20261109',
      '76588',
      '0',
      '0',
      `"${PAYER}"`,
      '"00123456780000000000000001"',
      `"${name}"`,
      '""',
      '0',
      '10201111',
      `"${title}"`,
      '""',
      '"REF1"',
      '""',
    ];
    const archive = new AdmZip();
    archive.addFile('wyciag.txt', Buffer.from(`${fields.join(',')}\r\n`, 'latin1'));
    return archive.toBuffer();
  };
  const inspect = async (buffer: Buffer) =>
    (await new PKOBiznesConverter({ aiProvider: 'none' }).inspect(buffer as unknown as string))[0];
  const LINE = fill('AL TESTOWA 103 M 4', 35);

  it('a full last line of the name and address is cut', async () => {
    expect((await inspect(zip(`JAN TESTOWY|${LINE}`, 'CZYNSZ'))).cutFields).toEqual([LINE]);
  });

  it('a full line followed by another is not', async () => {
    expect((await inspect(zip(`${LINE}|00-001 WARSZAWA`, 'CZYNSZ'))).cutFields).toEqual([]);
  });

  it('a full last line of the title is cut', async () => {
    expect((await inspect(zip('JAN TESTOWY', `CZYNSZ|${LINE}`))).cutFields).toEqual([LINE]);
  });
});

// ── camt (BNP Paribas, BOŚ) ─────────────────────────────────────

const xmlEscape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

function ntry(party: { name: string; address?: string[] }, title: string): string {
  const adr = party.address?.length
    ? `<PstlAdr>${party.address.map((l) => `<AdrLine>${xmlEscape(l)}</AdrLine>`).join('')}</PstlAdr>`
    : '';
  return `<Ntry><Amt Ccy="PLN">765.88</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts>BOOK</Sts>
<BookgDt><Dt>2026-11-09</Dt></BookgDt><ValDt><Dt>2026-11-09</Dt></ValDt>
<NtryDtls><TxDtls><Refs><EndToEndId>E2E1</EndToEndId></Refs>
<RltdPties><Dbtr><Nm>${xmlEscape(party.name)}</Nm>${adr}</Dbtr><DbtrAcct><Id><Othr><Id>${PAYER}</Id></Othr></Id></DbtrAcct></RltdPties>
<RmtInf><Ustrd>${xmlEscape(title)}</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>`;
}

const ACCT = '<Acct><Id><IBAN>PL00123456780000000000000001</IBAN></Id><Ccy>PLN</Ccy></Acct>';
const bnp = (entry: string) => `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt>
<GrpHdr><MsgId>1</MsgId><CreDtTm>2026-11-30T00:00:00</CreDtTm></GrpHdr>
<Stmt><Id>1</Id>${ACCT}${entry}</Stmt></BkToCstmrStmt></Document>`;
const bos = (entry: string) => `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.052.001.02"><BkToCstmrAcctRpt>
<GrpHdr><MsgId>1</MsgId><CreDtTm>2026-11-30T00:00:00</CreDtTm></GrpHdr>
<Rpt><Id>1</Id>${ACCT}<FrToDt><FrDtTm>2026-11-01T00:00:00</FrDtTm><ToDtTm>2026-11-30T00:00:00</ToDtTm></FrToDt>${entry}</Rpt>
</BkToCstmrAcctRpt></Document>`;

describe('BNP Paribas camt.053 — two lines of 35 in <Nm>, the rest in <AdrLine>', () => {
  const inspect = async (content: string) => (await new BnpXmlConverter({ aiProvider: 'none' }).inspect(content))[0];
  // 35 + a space + 35: the payer's first two lines.
  const NAME = `${'JAN TESTOWY'.padEnd(35, ' ').trimEnd()} ${fill('AL TESTOWA 103 M 4', 35)}`.padStart(71, 'X');

  it('a full name with no address line after it is cut', async () => {
    expect(NAME.length).toBe(71);
    expect((await inspect(bnp(ntry({ name: NAME }, 'CZYNSZ')))).cutFields).toEqual([NAME]);
  });

  it('a full name followed by an address line is not', async () => {
    expect((await inspect(bnp(ntry({ name: NAME, address: ['00-001 WARSZAWA'] }, 'CZYNSZ')))).cutFields).toEqual([]);
  });

  it('a full address line of 70 is cut', async () => {
    const line = fill('AL TESTOWA 103 M 4', 70);
    expect((await inspect(bnp(ntry({ name: 'JAN TESTOWY', address: [line] }, 'CZYNSZ')))).cutFields).toEqual([line]);
  });

  it('a title of 140 is cut', async () => {
    const title = fill('LOKAL 4', 140);
    expect((await inspect(bnp(ntry({ name: 'JAN TESTOWY' }, title)))).cutFields).toEqual([title]);
  });

  it('apartment 4 read off the cut is held through the whole pipeline', async () => {
    const name = `JAN TESTOWY ${fill('ALEJA TESTOWA 103 M 4', 58, ' ')}`.padStart(71, 'X');
    expect(name.length).toBe(71);
    const converter = new BnpXmlConverter({ aiProvider: 'none', addresses: [community()] });
    const [trn] = (await converter.convert(bnp(ntry({ name }, 'OPLATA ZA MIESZKANIE')))).processed;
    expect(trn.extracted.apartmentNumber).toBe('4');
    expect(trn.extracted.holdReason).toBe('truncated-field');
  });
});

describe('BOŚ camt.052 — a name of 140, a title of 140', () => {
  const inspect = async (content: string) => (await new BosXmlConverter({ aiProvider: 'none' }).inspect(content))[0];

  it('a name of 140 is cut, a shorter one is not', async () => {
    const name = fill('AL TESTOWA 103 M 4', 140);
    expect((await inspect(bos(ntry({ name }, 'CZYNSZ')))).cutFields).toEqual([name]);
    expect((await inspect(bos(ntry({ name: 'JAN TESTOWY AL TESTOWA 103 M 4' }, 'CZYNSZ')))).cutFields).toEqual([]);
  });

  it('a title of 140 is cut', async () => {
    const title = fill('LOKAL 4', 140);
    expect((await inspect(bos(ntry({ name: 'JAN TESTOWY' }, title)))).cutFields).toEqual([title]);
  });
});

// ── Santander XML ───────────────────────────────────────────────

describe('Santander XML — title and name-and-address of 140, the clearing note aside', () => {
  const xml = (descBase: string, descOpt: string) => `<?xml version="1.0" encoding="UTF-8"?>
<statement><bank-unit><bank-name>TEST</bank-name></bank-unit><account><iban>PL00123456780000000000000001</iban></account>
<stmt><stmt-no>1</stmt-no><begin>2026-11-01</begin><end>2026-11-30</end><begin-value>1000.00</begin-value><end-value>1765.88</end-value></stmt>
<transactions><trn><trn-code>T1</trn-code><exe-date>2026-11-09</exe-date><creat-date>2026-11-09</creat-date>
<value>765.88</value><acc-value>1765.88</acc-value><real-value>765.88</real-value>
<desc-base>${xmlEscape(descBase)}</desc-base><desc-opt>${xmlEscape(descOpt)}</desc-opt></trn></transactions></statement>`;
  const inspect = async (content: string) => (await new SantanderXmlConverter({ aiProvider: 'none' }).inspect(content))[0];
  const ADDRESS = fill('AL TESTOWA 103 M 4', 140);

  it('a name and address of 140 before " ELIXIR <date>" is cut', async () => {
    expect((await inspect(xml('CZYNSZ', `${ADDRESS} ELIXIR 09-11-2026`))).cutFields).toEqual([ADDRESS]);
  });

  it('a shorter one is not, even with the clearing note pushing it past 140', async () => {
    const short = fill('AL TESTOWA 103 M 4', 130);
    expect((await inspect(xml('CZYNSZ', `${short} ELIXIR 09-11-2026`))).cutFields).toEqual([]);
  });

  it('a title of 140 is cut', async () => {
    const title = fill('LOKAL 4', 140);
    expect((await inspect(xml(title, 'JAN TESTOWY'))).cutFields).toEqual([title]);
  });
});

// ── The whole pipeline in the other formats ─────────────────────

describe('held, or settled by the title, through the whole pipeline', () => {
  const first = async (converter: { convert(content: string): Promise<{ processed: any[] }> }, content: string) =>
    (await converter.convert(content)).processed[0];
  const opts = (mappings: ApartmentMapping[] = []) => ({ aiProvider: 'none' as const, addresses: [community(mappings)] });

  const SA_CUT = `${'JAN TESTOWY'.padEnd(35)}${fill('AL TESTOWA 103 M.4', 19, ' ')}`;
  const sa = (title: string) =>
    [
      '#SALDO# "PL00123456780000000000000001" "1000.00" "1765.88" "PLN"',
      `#OPERACJA# "765.88" "${title}" "${SA_CUT}" "PLN" "09/11/2026" "${PAYER}" "Z"`,
    ].join('\n');
  const BNP_NAME = `JAN TESTOWY ${fill('ALEJA TESTOWA 103 M 4', 58, ' ')}`.padStart(71, 'X');
  const ALIOR_LINE = fill('ALEJA TESTOWA 103 M 4', 35, ' ');

  const formats: Array<[string, (title: string, mappings?: ApartmentMapping[]) => Promise<any>]> = [
    ['PKO BP', (title, m) => first(new PKOBPMT940Converter(opts(m)), pko({ title: [title], name: 'TESTOWY JAN 00-001 WARSZAWA', address: CUT_ADDRESS }))],
    ['PKO SA', (title, m) => first(new PKOSAConverter(opts(m)), sa(title))],
    ['BNP', (title, m) => first(new BnpXmlConverter(opts(m)), bnp(ntry({ name: BNP_NAME }, title)))],
    ['ING', (title, m) => first(new INGConverter(opts(m)), ing(`~20${title}~32TESTOWY JAN 00-001 WARSZAW~33${CUT_ADDRESS}`))],
    ['Alior', (title, m) => first(new AliorConverter(opts(m)), alior(`<20${title}<27JAN TESTOWY<28${ALIOR_LINE}`))],
    ['Pocztowy', (title, m) => first(new PocztowyConverter(opts(m)), pocztowy([`<20${title}`, '<32TESTOWY JAN', `<33${CUT_ADDRESS}`]))],
  ];

  it.each(formats)('%s: apartment 4 off the cut is held', async (_name, run) => {
    const trn = await run('OPLATA ZA MIESZKANIE');
    expect(trn.extracted.apartmentNumber).toBe('4');
    expect(trn.extracted.truncatedField).toBeTruthy();
    expect(trn.extracted.holdReason).toBe('truncated-field');
    expect(trn.status).not.toBe('auto-approved');
  });

  // The rule written against the cut: this payer, read as 4 → 43.
  const READ_4 = { id: 'r4', matchText: 'TESTOWY', recognizedApartment: '4', apartmentNumber: '43' } as ApartmentMapping;

  it.each(formats)('%s: a rule correcting the reading 4 books 43, and the guard stays out', async (_name, run) => {
    const trn = await run('OPLATA ZA MIESZKANIE', [READ_4]);
    expect(trn.extracted.apartmentNumber).toBe('43');
    expect(trn.extracted.matchedByManualMapping).toBe(true);
    expect(trn.extracted.recognizedApartment).toBe('4');
    expect(trn.extracted.truncatedField ?? null).toBeNull();
    expect(trn.extracted.holdReason ?? null).toBeNull();
    // Not booked unseen: converterRegistry sends every rule-decided row to review.
  });

  it.each(formats)('%s: a phrase added to the payer\'s rule catches the cut row', async (_name, run) => {
    // The rule was written for another spelling of the payer; this transfer's
    // phrase was added to it from the review card.
    const rule = {
      id: 'r2',
      matchText: 'PIERWSZA ANNA 00-001 WARSZAWA',
      additionalMatchTexts: ['TESTOWY'],
      recognizedApartment: '4',
      apartmentNumber: '43',
    } as ApartmentMapping;
    const trn = await run('OPLATA ZA MIESZKANIE', [rule]);
    expect(trn.extracted.apartmentNumber).toBe('43');
    expect(trn.extracted.matchedByManualMapping).toBe(true);
    expect(trn.extracted.holdReason ?? null).toBeNull();
  });

  it.each(formats)('%s: a rule for another payer leaves the cut row held', async (_name, run) => {
    const other = { ...READ_4, matchText: 'PIERWSZA ANNA' } as ApartmentMapping;
    const trn = await run('OPLATA ZA MIESZKANIE', [other]);
    expect(trn.extracted.apartmentNumber).toBe('4');
    expect(trn.extracted.holdReason).toBe('truncated-field');
  });

  it.each(formats)('%s: the title stating "lok. 4" settles it', async (_name, run) => {
    const trn = await run('CZYNSZ LOK. 4 LISTOPAD');
    expect(trn.extracted.apartmentNumber).toBe('4');
    expect(trn.extracted.truncatedField ?? null).toBeNull();
    expect(trn.extracted.holdReason).not.toBe('truncated-field');
  });
});

