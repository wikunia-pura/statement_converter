/**
 * Which file the check reads: the accounting file beside the record's base name,
 * and the cloud copy when this computer does not have it — on invented data.
 */
import { describe, expect, it } from 'vitest';
import type { Adres, ConversionHistory } from '../../shared/types';
import { przelewyLokalu } from './ksiegowania';

const adresy = [{ id: 1, nazwa: 'Testowa 1' }] as Adres[];
const naglowek = 'nr_dok\tnr_poz\tdata_p\ttresc\tkwota\tk_wn\tk_ma';
const plik = `${naglowek}\nBNK/1\t5\t7.05.2026\tCzynsz m32\t450,00\t -\t204-000032\n`;

const rekord = (outputPath: string, monthKey: string): ConversionHistory =>
  ({
    id: 1,
    fileName: 'w.xml',
    bankName: 'B',
    converterName: 'C',
    status: 'success',
    inputPath: '',
    outputPath,
    convertedAt: '2026-06-01T10:00:00Z',
    adresId: 1,
    adresNazwa: 'Testowa 1',
    monthKey,
  }) as ConversionHistory;

describe('przelewyLokalu', () => {
  const baza = 'C:\\Users\\Ktos\\Documents\\StatementConverter\\Testowa_1_20260601_100000.txt';
  const ksiegowy = 'C:\\Users\\Ktos\\Documents\\StatementConverter\\accounting\\Testowa_1_20260601_100000-accounting.txt';

  it('takes a file this computer lacks from the cloud, by its accounting path', async () => {
    const zadane: string[] = [];
    const wynik = await przelewyLokalu(
      [rekord(baza, '2026-05')],
      adresy,
      'Testowa 1',
      '32',
      [2026],
      'x',
      () => null,
      undefined,
      async (sciezka) => {
        zadane.push(sciezka);
        return plik;
      },
    );
    expect(zadane).toEqual([ksiegowy]);
    expect(wynik.przelewy).toHaveLength(1);
    expect(wynik.przelewy[0].kwota).toBe(450);
    expect(wynik.nieczytelne).toEqual([]);
  });

  it('reports the month unreadable when neither the disk nor the cloud has the file', async () => {
    const wynik = await przelewyLokalu(
      [rekord(baza, '2026-05')],
      adresy,
      'Testowa 1',
      '32',
      [2026],
      'x',
      () => null,
      undefined,
      async () => null,
    );
    expect(wynik.przelewy).toEqual([]);
    expect(wynik.nieczytelne).toEqual(['2026-05']);
  });
});
