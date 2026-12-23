/**
 * A file the converter reads nothing from is refused, never "converted".
 *
 * The parsers are lenient: an empty file, an ELIXIR report fed to the MT940
 * converter or a .docx parse to zero rows. That used to come out as a
 * successful conversion with a header-only accounting file (December 2026:
 * Bukietowa 2 and Kolberga 8), which the Pulpit then offered to tick "W DOM".
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { PKOBPMT940Converter } from '../pko-mt940';
import { hasAppErrorCode } from '../../shared/app-errors';

const converter = () => new PKOBPMT940Converter({ aiProvider: 'none', contractors: [], addresses: [] });

const refusal = async (content: string): Promise<unknown> => {
  try {
    await converter().convert(content);
  } catch (error) {
    return error;
  }
  return null;
};

describe('no-transactions guard', () => {
  beforeAll(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterAll(() => vi.restoreAllMocks());

  it('refuses an empty file', async () => {
    expect(hasAppErrorCode(await refusal(''), 'statementNoTransactions')).toBe(true);
  });

  it('refuses an ELIXIR report given to the MT940 converter', async () => {
    const elixir = [
      '111,20261130,55677,10201026,0,"82102010260000130206690756","11114020040000300201355387","JAN TESTOWY","WSPOLNOTA","OPLATA LOK 5","","","51"',
      '111,20261130,12000,10201026,0,"82102010260000130206690756","11114020040000300201355388","ANNA TESTOWA","WSPOLNOTA","CZYNSZ LOK 7","","","51"',
    ].join('\r\n');
    expect(hasAppErrorCode(await refusal(elixir), 'statementNoTransactions')).toBe(true);
  });

  it('refuses a statement with a header and no entries', async () => {
    const headerOnly = [
      ':20:TEST01',
      ':25:/PL00123456780000000000000001',
      ':28C:1/2026',
      ':60F:C260101PLN1000,00',
      ':62F:C260131PLN1000,00',
      '-',
    ].join('\r\n');
    expect(hasAppErrorCode(await refusal(headerOnly), 'statementNoTransactions')).toBe(true);
  });

  it('converts a statement with entries', async () => {
    const statement = [
      ':20:TEST01',
      ':25:/PL00123456780000000000000001',
      ':28C:1/2026',
      ':60F:C260101PLN1000,00',
      ':61:2601100110D250,00N641NONREF//1',
      ':86:641',
      '~00PRZELEW',
      '~20Oplata za odpady 01/2026',
      '~32MIASTO STOLECZNE WARSZAWA',
      ':62F:C260131PLN750,00',
      '-',
    ].join('\r\n');
    const result = await converter().convert(statement);
    expect(result.processed).toHaveLength(1);
  });
});
