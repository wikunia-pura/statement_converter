/**
 * What Księgowania knows of a flat's transfers, for Pozwy sądowe: which statements
 * of the community were converted, and in their accounting files the payments
 * booked onto the flat's account — with the transfer's title, which may earmark a
 * month ("czynsz za luty").
 *
 * The database keeps only the conversion records (the dashboard's own table and the
 * history log, deduplicated); the transfers live in the accounting files the converter
 * wrote next to the statement (`accounting/<name>-accounting.txt` — the record's
 * `outputPath` is only the base name). A file this computer does not have is taken
 * from the cloud copy the archive keeps; one with no copy either is reported per
 * month, so the user knows to choose by hand there.
 */
import fs from 'fs';
import iconv from 'iconv-lite';
import { toBookingRows } from '../../shared/bookings';
import { accountingOutputPath } from '../../shared/outputPaths';
import { DEFAULT_ACCOUNT_CONFIG } from '../../shared/types';
import type { Adres, ConversionHistory } from '../../shared/types';
import { MiesiacKey, PozewKsiegowania, PozewPrzelew } from '../../shared/pozwy';
import { normalizeName } from '../../shared/text';

/** "22", "022", "17a" → "22", "22", "17A" — how a flat number compares. */
function kluczLokalu(v: string): string {
  return v.trim().toUpperCase().replace(/^0+(?=\w)/, '');
}

/**
 * Which account symbols are flats' accounts: those under an apartment prefix of
 * the account types ("204", "205"), never a community's own bank symbol
 * ("131-1", "142-2"), which every expense line credits.
 */
export interface KontaLokali {
  prefiksy: string[];
  bankowe: string[];
}

/** The historical symbols, for when no account type is configured. */
export const DOMYSLNE_KONTA_LOKALI: KontaLokali = {
  prefiksy: [DEFAULT_ACCOUNT_CONFIG.apartmentPrefix],
  bankowe: [DEFAULT_ACCOUNT_CONFIG.bankAccountSymbol],
};

/** The flat an account symbol is for: "204-000022" → "22", "204-00017A" → "17A"; null for any other account. */
function lokalKonta(konto: string, konta: KontaLokali): string | null {
  const t = konto.trim();
  if (konta.bankowe.some((b) => b.trim().toUpperCase() === t.toUpperCase())) return null;
  const m = /^(\d{2,4})-([0-9A-Za-z]+)$/.exec(t);
  if (!m || !konta.prefiksy.some((p) => p.trim() === m[1])) return null;
  return kluczLokalu(m[2]);
}

/** "5.03.2026", "05/03/2026", "2026-03-05" → "2026-03-05". */
function dataIso(v: string): string | null {
  const t = v.trim();
  let m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(t) ?? /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  return m ? t : null;
}

/**
 * The payments an accounting file books onto `lokal`: the lines crediting a flat's
 * account (`k_ma`) — `nr_dok nr_poz data_p tresc kwota k_wn k_ma`, tab-separated.
 */
export function przelewyZPliku(
  tresc: string,
  lokal: string,
  plik: string,
  konta: KontaLokali = DOMYSLNE_KONTA_LOKALI,
): PozewPrzelew[] {
  const szukany = kluczLokalu(lokal);
  const linie = tresc.split(/\r?\n/);
  const naglowek = (linie[0] ?? '').split('\t').map((c) => c.trim().toLowerCase());
  const kol = (n: string, domyslna: number) => (naglowek.includes(n) ? naglowek.indexOf(n) : domyslna);
  const [cData, cTresc, cKwota, cKma] = [kol('data_p', 2), kol('tresc', 3), kol('kwota', 4), kol('k_ma', 6)];
  const out: PozewPrzelew[] = [];
  for (const linia of linie.slice(1)) {
    const c = linia.split('\t');
    if (c.length <= cKma) continue;
    const konto = c[cKma].trim();
    if (lokalKonta(konto, konta) !== szukany) continue;
    const data = dataIso(c[cData] ?? '');
    const kwota = Number(String(c[cKwota] ?? '').replace(/\s/g, '').replace(',', '.'));
    if (!data || !Number.isFinite(kwota) || kwota <= 0) continue;
    out.push({ data, kwota, tytul: (c[cTresc] ?? '').trim(), konto, plik });
  }
  return out;
}

export function czytajTekst(sciezka: string): string | null {
  try {
    const buf = fs.readFileSync(sciezka);
    const utf8 = buf.toString('utf8');
    // The converter writes UTF-8; an older or hand-made file may be Windows-1250.
    return utf8.includes('�') ? iconv.decode(buf, 'win1250') : utf8;
  } catch {
    return null;
  }
}

/**
 * The text of an accounting file that is not on this computer: the cloud copy of it,
 * or null when there is none. Reads and removes the downloaded temp file.
 */
export type CzytajZChmury = (sciezkaPliku: string) => Promise<string | null>;

/**
 * Every transfer booked onto `lokal` of `adresNazwa` in the statements of `lata`,
 * from both the dashboard's records and the history log. A conversion repeated
 * (the same statement converted twice) is counted once.
 */
export async function przelewyLokalu(
  rekordy: ConversionHistory[],
  adresy: Adres[],
  adresNazwa: string,
  lokal: string,
  lata: number[],
  kto: string,
  /** The path as safe to read, or null — paths come from rows any account may write. */
  sprawdzSciezke: (sciezka: string) => string | null,
  konta: KontaLokali = DOMYSLNE_KONTA_LOKALI,
  /** What this computer lacks, from the cloud archive. */
  zChmury?: CzytajZChmury,
): Promise<PozewKsiegowania> {
  const nazwa = normalizeName(adresNazwa);
  const rows = toBookingRows(rekordy, adresy).filter(
    // A year's last statement may be converted (and, in older records, dated) in the next January.
    (r) =>
      r.isBooking &&
      r.adresNazwa &&
      normalizeName(r.adresNazwa) === nazwa &&
      lata.some((rok) => rok === Number(r.monthKey.slice(0, 4)) || `${rok + 1}-01` === r.monthKey),
  );
  const miesiace = new Set<MiesiacKey>();
  const czytelne = new Set<MiesiacKey>();
  const nieczytelne = new Set<MiesiacKey>();
  const pliki = new Set<string>();
  // Per transfer key, the lines of the one file that has most of them: two equal
  // payments in one statement are two payments, the same one in a re-converted
  // statement is still one.
  const przelewy = new Map<string, PozewPrzelew[]>();
  for (const r of rows) {
    miesiace.add(r.monthKey);
    if (r.manual || !r.entry.outputPath) {
      nieczytelne.add(r.monthKey);
      continue;
    }
    // The record keeps the base name; the converter wrote the accounting file beside it.
    const plikKsiegowy = accountingOutputPath(r.entry.outputPath);
    const klucz = plikKsiegowy.replace(/\\/g, '/').toLowerCase();
    if (pliki.has(klucz)) {
      czytelne.add(r.monthKey);
      continue;
    }
    const lokalna = sprawdzSciezke(plikKsiegowy);
    let tresc = lokalna ? czytajTekst(lokalna) : null;
    if (tresc === null && zChmury) tresc = await zChmury(plikKsiegowy);
    if (tresc === null) {
      nieczytelne.add(r.monthKey);
      continue;
    }
    pliki.add(klucz);
    czytelne.add(r.monthKey);
    const wPliku = new Map<string, PozewPrzelew[]>();
    for (const p of przelewyZPliku(tresc, lokal, plikKsiegowy.split(/[\\/]/).pop() ?? plikKsiegowy, konta)) {
      const k = `${p.data}|${p.kwota}|${p.tytul}|${p.konto}`;
      wPliku.set(k, [...(wPliku.get(k) ?? []), p]);
      // The statement's own month, whatever month the record was filed under.
      miesiace.add(p.data.slice(0, 7));
      czytelne.add(p.data.slice(0, 7));
    }
    for (const [k, lista] of wPliku) {
      if (lista.length > (przelewy.get(k)?.length ?? 0)) przelewy.set(k, lista);
    }
  }
  return {
    sprawdzono: new Date().toISOString(),
    sprawdzil: kto,
    adresNazwa,
    lokal,
    lata: [...new Set(lata)].sort((a, b) => a - b),
    przelewy: [...przelewy.values()].flat().sort((a, b) => a.data.localeCompare(b.data) || a.kwota - b.kwota),
    // A month with one readable file and one unreadable re-conversion is readable.
    nieczytelne: [...nieczytelne].filter((m) => !czytelne.has(m)).sort(),
    miesiace: [...miesiace].sort(),
  };
}
