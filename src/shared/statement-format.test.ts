import { describe, expect, it } from 'vitest';
import { hasAppErrorCode } from './app-errors';
import { statementFormatProblem } from './statement-format';

const MT940 = [
  ':20:ST261130',
  ':25:/PL82102010260000130206690756',
  ':28C:00330',
  ':60F:C261102PLN1000,00',
  ':61:2611031103C100,00S034NONREF',
  ':86:034^00PRZELEW',
  ':62F:C261130PLN1100,00',
].join('\r\n');
const ELIXIR = '111,20261103,10000,1020,0,"82102010260000130206690756","PL11222233334444555566667777",' +
  '"JAN KOWALSKI","",0,1020,"CZYNSZ 11/2026","","","51"\r\n';
const EXP = '#DATA# "2026-11-01"\r\n#DATA# "2026-11-30"\r\n#SALDO# "PL00" "100.00" "200.00" "PLN"\r\n';
const MT942 = ':20:INTRADAY\r\n:25:/PL82102010260000130206690756\r\n:28C:1\r\n:34F:PLN0,00\r\n:13D:2612021040+0100\r\n';
const CAMT = '<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt>';

const code = (text: string, converterId: string) => {
  const problem = statementFormatProblem(text, converterId);
  if (!problem) return null;
  for (const c of ['fileEmpty', 'statementWrongFormat', 'statementUnknownFormat'] as const) {
    if (hasAppErrorCode(problem, c)) return c;
  }
  return 'other';
};

describe('statementFormatProblem', () => {
  it('lets every bank read its own format', () => {
    expect(code(MT940, 'pko_mt940')).toBeNull();
    expect(code(MT940, 'ing')).toBeNull();
    expect(code(EXP, 'pko_sa')).toBeNull();
    expect(code(CAMT, 'bnp_xml')).toBeNull();
  });

  it('refuses an ELIXIR report given to the MT940 converter (Bukietowa 2, 12.2026)', () => {
    expect(code(ELIXIR, 'pko_mt940')).toBe('statementWrongFormat');
    expect(statementFormatProblem(ELIXIR, 'pko_mt940')?.params).toEqual({ expected: 'MT940', found: 'ELIXIR' });
  });

  it('refuses an MT942 given to the PKO SA converter (Kolberga 8, 12.2026)', () => {
    expect(code(MT942, 'pko_sa')).toBe('statementUnknownFormat');
    expect(code(MT940, 'pko_sa')).toBe('statementWrongFormat');
  });

  it('refuses an empty file and a document that is no statement', () => {
    expect(code('', 'pko_mt940')).toBe('fileEmpty');
    expect(code('  \r\n', 'pko_sa')).toBe('fileEmpty');
    expect(code('Karta zadłużenia lokalu 12', 'pko_mt940')).toBe('statementUnknownFormat');
    expect(code(MT940, 'bnp_xml')).toBe('statementWrongFormat');
  });

  it('leaves the PKO Biznes zip to its converter', () => {
    expect(statementFormatProblem(Buffer.from('PK\u0003\u0004'), 'pko_biznes')).toBeNull();
  });
});
