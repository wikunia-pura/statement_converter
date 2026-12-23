/**
 * A bank account history (a PDF from online banking) attached to a pozew: the
 * transfers' titles for months Księgowania has no statements of.
 *
 * The model reads the transfers off the PDF; nothing it reads is taken on its
 * word. A transfer stays only when the PDF's own text shows its amount, its day
 * and every word of its title close together — a reading the text does not bear
 * out (a misread amount, a title "tidied up", a row made up) is left out and
 * counted, never repaired. Whether the transfers then stand for a month is the
 * computation's call: they must add up to the month's `ma` (see `przelewyMiesiaca`).
 */

import { amountPattern, fold } from './pdf-cut-check';
import { PozewPrzelew, poprawnaData } from './pozwy';

/** The most pages a history may have — a longer one is a whole account, not one flat's payments. */
export const HISTORIA_MAX_STRON = 50;

/** Lines searched on each side of a line carrying the amount. */
const OKNO = 8;

/** The day "YYYY-MM-DD" however a bank prints it, spaces dropped. */
function wariantyDaty(data: string): string[] {
  const [r, m, d] = data.split('-');
  return [`${d}.${m}.${r}`, `${r}-${m}-${d}`, `${d}-${m}-${r}`, `${d}/${m}/${r}`, `${r}.${m}.${d}`, `${r}/${m}/${d}`];
}

const bezSpacji = (s: string) => s.replace(/\s+/g, '');

/** What the model said a transfer is. */
export interface PrzelewOdczytany {
  data: string;
  kwota: number;
  tytul: string;
}

/**
 * True when the PDF's text shows the transfer: a line with its amount, and within
 * a few lines of it its day and every word of its title (letters folded, spaces
 * and line breaks ignored — a PDF wraps a title wherever its column ends).
 */
export function potwierdzonyPrzelew(tekst: string, p: PrzelewOdczytany): boolean {
  if (!poprawnaData(p.data) || !(p.kwota > 0)) return false;
  // Folded first: a bank may group the thousands with a no-break space ("1 450,00").
  const linie = fold(tekst).split(/\r?\n/);
  const kwota = amountPattern(p.kwota);
  const daty = wariantyDaty(p.data);
  const slowa = fold(p.tytul).split(/\s+/).filter(Boolean);
  for (let i = 0; i < linie.length; i++) {
    if (!kwota.test(linie[i])) continue;
    const okno = bezSpacji(linie.slice(Math.max(0, i - OKNO), i + OKNO + 1).join(''));
    if (daty.some((d) => okno.includes(d)) && slowa.every((s) => okno.includes(s))) return true;
  }
  return false;
}

/**
 * The model's answer — `{"przelewy": [["YYYY-MM-DD", 123.45, "title"], …]}` — as
 * readings, or null when it is not that. Rows of another shape are dropped.
 */
export function odczytajOdpowiedz(tekst: string): PrzelewOdczytany[] | null {
  const start = tekst.indexOf('{');
  const koniec = tekst.lastIndexOf('}');
  if (start < 0 || koniec <= start) return null;
  let json: unknown;
  try {
    json = JSON.parse(tekst.slice(start, koniec + 1));
  } catch {
    return null;
  }
  const lista = (json as { przelewy?: unknown } | null)?.przelewy;
  if (!Array.isArray(lista)) return null;
  return lista.flatMap((w): PrzelewOdczytany[] => {
    if (!Array.isArray(w)) return [];
    const [data, kwota, tytul] = w as unknown[];
    const zl = typeof kwota === 'number' ? kwota : typeof kwota === 'string' ? Number(kwota.replace(/\s/g, '').replace(',', '.')) : NaN;
    if (typeof data !== 'string' || !Number.isFinite(zl)) return [];
    return [{ data: data.trim(), kwota: Math.round(Math.abs(zl) * 100) / 100, tytul: typeof tytul === 'string' ? tytul.trim() : '' }];
  });
}

/** The readings the PDF's text confirms, as the pozew keeps them, and how many were left out. */
export function przelewyZHistorii(
  tekst: string,
  odczytane: PrzelewOdczytany[],
  plik: string,
): { przelewy: PozewPrzelew[]; pominiete: number } {
  const przelewy: PozewPrzelew[] = [];
  for (const p of odczytane) {
    if (potwierdzonyPrzelew(tekst, p)) przelewy.push({ data: p.data, kwota: p.kwota, tytul: p.tytul, konto: '', plik, zHistorii: true });
  }
  return { przelewy, pominiete: odczytane.length - przelewy.length };
}
