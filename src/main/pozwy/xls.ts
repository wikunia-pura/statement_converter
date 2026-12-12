/**
 * Reading a flat's account export ("lokinfo_007_20261208_120000.xls") for Pozwy
 * sądowe: the first sheet, by its column names (see `parsujArkusz`). The year is
 * the file name's date stamp; a file without one comes back with `rok: null` and
 * the renderer asks for the year.
 */
import fs from 'fs';
import path from 'path';
import * as XLSX from 'xlsx';
import { AppError } from '../../shared/app-errors';
import { PozwyXlsPlik, parsujArkusz, rokZNazwyPliku } from '../../shared/pozwy';

export function czytajPlikPozwu(sciezka: string): PozwyXlsPlik {
  const nazwa = path.basename(sciezka);
  const wb = XLSX.read(fs.readFileSync(sciezka), { type: 'buffer' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws || !ws['!ref']) throw new AppError('pozwyXlsNotRecognized', { file: nazwa });
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null });
  const wynik = parsujArkusz(rows);
  if ('kod' in wynik) {
    if (wynik.kod === 'brakMiesiaca') throw new AppError('pozwyXlsMonthMissing', { file: nazwa, month: wynik.mies });
    if (wynik.kod === 'powtorzonyMiesiac') throw new AppError('pozwyXlsMonthRepeated', { file: nazwa, month: wynik.mies });
    if (wynik.kod === 'zlaWartosc') {
      throw new AppError('pozwyXlsBadValue', { file: nazwa, row: wynik.wiersz, column: wynik.kolumna });
    }
    throw new AppError('pozwyXlsNotRecognized', { file: nazwa });
  }
  return { nazwa, rok: rokZNazwyPliku(nazwa), wiersze: wynik.wiersze, podsumowanie: wynik.podsumowanie };
}
