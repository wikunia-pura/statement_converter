/**
 * Past conversions read back from the cloud archive, for the scripts that compare
 * what the app decides today with what the office booked then (seed-rule-counters.ts,
 * seed-expense-rules.ts): for every conversion whose bank statement AND accounting
 * file are archived, the real converter is run on the statement with today's data.
 *
 * Reads only. The data comes through the access token the desktop app keeps for the
 * signed-in person (never printed, never refreshed — refreshing would sign the app
 * out); when it has expired, open the app once and run the script again. A statement
 * is found in the conversion's own archive entry, or — when the folder scan pinned
 * it — through the hash the conversion recorded. Statements are written to a
 * temporary folder (SEED_TMP, default the system's) only to be read by the
 * converter, and removed.
 */
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as zlib from 'zlib';
import * as iconv from 'iconv-lite';
import { ARCHIWUM_BUCKET, kluczSciezki, kluczSkanu } from '../src/shared/archiwum';
import { readFileWithEncoding, readStatementText } from '../src/shared/encoding';
import { accountingOutputPath } from '../src/shared/outputPaths';
import { statementMonthOf } from '../src/shared/rule-trust';
import type { Adres, ApartmentMapping, Kontrahent } from '../src/shared/types';
import { SantanderXmlConverter } from '../src/converters/santander-xml';
import { PKOBPMT940Converter } from '../src/converters/pko-mt940';
import { BnpXmlConverter } from '../src/converters/bnp-xml';
import { BosXmlConverter } from '../src/converters/bos-xml';
import { AliorConverter } from '../src/converters/alior';
import { PKOBiznesConverter } from '../src/converters/pko-biznes';
import { PKOSAConverter } from '../src/converters/pko-sa';
import { INGConverter } from '../src/converters/ing';
import { PocztowyConverter } from '../src/converters/pocztowy';

export const SUPABASE_URL = process.env.SUPABASE_URL ?? 'https://xyvltgegptamtlzsdjwo.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY ?? 'sb_publishable_7iJwmFOM5lUI4tOTzbYLcg_VVOS5CXF';
const SESSION_KEY = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

type AdresRow = Pick<Adres, 'id' | 'nazwa' | 'alternativeNames' | 'swrkIdentifiers' | 'accountNumbers' | 'accountTypes' | 'bankId'> & {
  apartmentMappings: ApartmentMapping[] | null;
};

interface ArchiwumRow {
  rola: string;
  nazwa: string;
  klucz: string;
  obiekt: string;
  sha256: string;
  gzip: boolean;
}

interface KonwersjaRow {
  converter_name: string;
  input_path: string;
  output_path: string;
  input_hash: string | null;
  adres_id: number | null;
  adres_nazwa: string | null;
  converted_at: string;
}

interface PlikRow {
  rel_path: string;
  file_hash: string | null;
}

/**
 * How the app reads and converts each bank's statement — the registry's table
 * (src/main/converterRegistry.ts, BANKS) cannot be imported here, it pulls in
 * Electron. Keep the two in step: a bank added there is added here.
 */
interface Bank {
  /** The conversion's own `converter_name` starts with this. */
  namePrefix: string;
  create: (config: Record<string, unknown>) => { convert(content: any): Promise<{ processed: any[] }>; exportToCsv(rows: any[]): string };
  read: (file: string) => string | Buffer;
}
const BANKS: Bank[] = [
  { namePrefix: 'Santander', create: (c) => new SantanderXmlConverter(c), read: (f) => readFileWithEncoding(f) },
  { namePrefix: 'PKO BP', create: (c) => new PKOBPMT940Converter(c), read: (f) => readStatementText(f) },
  { namePrefix: 'BNP', create: (c) => new BnpXmlConverter(c), read: (f) => readFileWithEncoding(f) },
  { namePrefix: 'Alior', create: (c) => new AliorConverter(c), read: (f) => readFileWithEncoding(f, 'cp852') },
  { namePrefix: 'PKO Biznes', create: (c) => new PKOBiznesConverter(c), read: (f) => fs.readFileSync(f) },
  { namePrefix: 'PKO SA', create: (c) => new PKOSAConverter(c), read: (f) => readFileWithEncoding(f) },
  { namePrefix: 'ING', create: (c) => new INGConverter(c), read: (f) => readFileWithEncoding(f, 'cp852') },
  { namePrefix: 'BOŚ', create: (c) => new BosXmlConverter(c), read: (f) => readFileWithEncoding(f) },
  { namePrefix: 'Bank Pocztowy', create: (c) => new PocztowyConverter(c), read: (f) => readFileWithEncoding(f, 'win1250') },
];

function sciezkaSesji(): string {
  const override = process.env.FILEFUNKY_SESSION_FILE;
  if (override) return override;
  const base =
    process.platform === 'darwin'
      ? path.join(os.homedir(), 'Library', 'Application Support')
      : process.platform === 'win32'
        ? (process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'))
        : (process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), '.config'));
  return path.join(base, 'statement-converter', 'supabase-session.json');
}

export function token(): string {
  const plik = sciezkaSesji();
  if (!fs.existsSync(plik)) throw new Error(`Brak sesji aplikacji (${plik}). Zaloguj się w aplikacji i spróbuj ponownie.`);
  const surowy = JSON.parse(fs.readFileSync(plik, 'utf8')) as { session?: Record<string, string> };
  const wpis = surowy.session?.[SESSION_KEY];
  if (!wpis) throw new Error('W pliku sesji nie ma zalogowanego użytkownika — zaloguj się w aplikacji.');
  const sesja = JSON.parse(wpis) as { access_token?: string; expires_at?: number };
  if (!sesja.access_token) throw new Error('Sesja nie ma tokenu — zaloguj się w aplikacji.');
  if (sesja.expires_at && sesja.expires_at * 1000 < Date.now() + 60_000) {
    throw new Error('Token sesji wygasł. Otwórz aplikację (odnowi sesję) i uruchom skrypt ponownie. Nie odświeżam tokenu sam — wylogowałoby to aplikację.');
  }
  return sesja.access_token;
}

export const naglowki = (jwt: string): Record<string, string> => ({ apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${jwt}` });

export async function pobierz<T>(tabela: string, zapytanie: string, jwt: string): Promise<T[]> {
  const wynik: T[] = [];
  // PostgREST caps a response (1000 rows by default); page until a short page.
  for (let od = 0; ; od += 1000) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${tabela}?${zapytanie}`, {
      headers: { ...naglowki(jwt), Range: `${od}-${od + 999}`, 'Range-Unit': 'items' },
    });
    if (!res.ok) throw new Error(`${tabela}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    const strona = (await res.json()) as T[];
    wynik.push(...strona);
    if (strona.length < 1000) return wynik;
  }
}

/** One archive file's bytes, checked against its recorded hash; null when it cannot be had. */
async function pobierzBajty(wiersz: ArchiwumRow, jwt: string): Promise<Buffer | null> {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${ARCHIWUM_BUCKET}/${encodeURIComponent(wiersz.obiekt)}`, {
    headers: naglowki(jwt),
  });
  if (!res.ok) return null;
  let bytes: Buffer = Buffer.from(await res.arrayBuffer());
  if (wiersz.gzip) bytes = zlib.gunzipSync(bytes);
  if (crypto.createHash('sha256').update(bytes).digest('hex') !== wiersz.sha256) return null;
  return bytes;
}

/** A title with only letters and digits left — the old accounting files cut a title at 50 characters and cleaned its punctuation. */
const sama = (text: string): string => text.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');

/**
 * Whether a booked title is this payment's: accounting files written before
 * "every bank writes the whole title" hold the first 50 characters, ending in "...",
 * with ":" and "#" turned into spaces. So the booked title only has to be the
 * beginning of the statement's, letters and digits alone.
 */
const toSamaPlatnosc = (zaksiegowany: string, wlasny: string): boolean => {
  const poczatek = sama(zaksiegowany.replace(/\.{3}$/, ''));
  return poczatek.length > 0 && sama(wlasny).startsWith(poczatek);
};

/** What the accounting file would hold of a string: it is written in Windows-1250, which turns what it lacks into "?". */
const jakWPliku = (text: string): string => iconv.decode(iconv.encode(text, 'win1250'), 'win1250');

export function argument(nazwa: string): string | undefined {
  const i = process.argv.indexOf(`--${nazwa}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
export const flaga = (nazwa: string) => process.argv.includes(`--${nazwa}`);

/** The archive row closest in time to the conversion — a file overwritten at the same path is archived once per version. */
function najblizszy<T extends { wpis_at: string }>(wiersze: T[] | undefined, kiedy: string): T | null {
  if (!wiersze || wiersze.length === 0) return null;
  const t = Date.parse(kiedy);
  return [...wiersze].sort((x, y) => Math.abs(Date.parse(x.wpis_at) - t) - Math.abs(Date.parse(y.wpis_at) - t))[0];
}

/** Runs `fn` with the converters' console chatter muted. */
async function cicho<T>(fn: () => Promise<T>): Promise<T> {
  const zachowane = { log: console.log, info: console.info, warn: console.warn };
  console.log = console.info = console.warn = () => undefined;
  try {
    return await fn();
  } finally {
    Object.assign(console, zachowane);
  }
}

/** Every community as the converters take them. */
export async function pobierzAdresy(jwt: string): Promise<Adres[]> {
  const adresy = await pobierz<AdresRow>(
    'adresy',
    'select=id,nazwa,alternativeNames:alternative_names,swrkIdentifiers:swrk_identifiers,accountNumbers:account_numbers,accountTypes:account_types,bankId:bank_id,apartmentMappings:apartment_mappings&order=nazwa.asc',
    jwt,
  );
  return adresy.map((a) => ({
    ...a,
    alternativeNames: a.alternativeNames ?? [],
    swrkIdentifiers: a.swrkIdentifiers ?? [],
    accountNumbers: a.accountNumbers ?? [],
    accountTypes: a.accountTypes ?? {},
    bankId: a.bankId ?? null,
    apartmentMappings: a.apartmentMappings ?? [],
  })) as unknown as Adres[];
}

interface Wpis {
  date: string;
  title: string;
  amount: string;
  account: string | null;
}

/** The rows an accounting file booked, each claimed by one payment of the statement only. */
export class Zaksiegowane<T extends Wpis> {
  private readonly wedlugKwoty = new Map<string, Array<{ wpis: T; wziety: boolean }>>();
  private readonly wystapienia = new Map<string, number>();

  constructor(wpisy: ReadonlyArray<T>) {
    for (const wpis of wpisy) {
      const klucz = `${wpis.date}|${wpis.amount}`;
      this.wedlugKwoty.set(klucz, [...(this.wedlugKwoty.get(klucz) ?? []), { wpis, wziety: false }]);
    }
  }

  /**
   * The booking of this payment, given as today's converter would write it, and a key
   * that stays the same when another statement file holds the payment too: date,
   * amount, the title's beginning. Among bookings that look the same, `wolany` goes first.
   */
  dla(wlasny: Wpis, wolany: (wpis: T) => boolean = () => false): { wpis: T; klucz: string } | null {
    const pasujace = (this.wedlugKwoty.get(`${wlasny.date}|${wlasny.amount}`) ?? []).filter(
      (c) => !c.wziety && toSamaPlatnosc(c.wpis.title, jakWPliku(wlasny.title)),
    );
    const kandydat = pasujace.find((c) => wolany(c.wpis)) ?? pasujace[0];
    if (!kandydat) return null;
    kandydat.wziety = true;
    const tozsamosc = `${wlasny.date}|${wlasny.amount}|${sama(wlasny.title).slice(0, 40)}`;
    const numer = this.wystapienia.get(tozsamosc) ?? 0;
    this.wystapienia.set(tozsamosc, numer + 1);
    return { wpis: kandydat.wpis, klucz: `${tozsamosc}#${numer}` };
  }
}

export interface PrzeczytanaKonwersja {
  konwersja: KonwersjaRow;
  konwerter: ReturnType<Bank['create']>;
  /** The statement's transactions as today's converter decides them. */
  wiersze: any[];
  /** `YYYY-MM` */
  miesiac: string;
  /** The archived accounting file's text. */
  plikKsiegowy: string;
}

export interface Licznik {
  konwersji: number;
  przetworzone: number;
  bezBanku: number;
  bezWyciagu: number;
  bezPlikuKsiegowego: number;
  bezAdresu: number;
  nieodczytane: number;
  bledy: Map<string, number>;
}

/** Hands every archived conversion to `przetworz`, newest first. */
export async function przeczytajKonwersje(
  opcje: { jwt: string; adresy: Adres[]; contractors: Kontrahent[]; miesiace: number | null; tylkoAdres: number | null },
  przetworz: (konwersja: PrzeczytanaKonwersja) => void,
): Promise<Licznik> {
  const { jwt, adresy, contractors, miesiace, tylkoAdres } = opcje;
  const adresPoId = new Map(adresy.map((a) => [a.id, a]));
  const od = miesiace ? `&converted_at=gte.${new Date(Date.now() - miesiace * 30 * 86_400_000).toISOString()}` : '';
  const konwersje = await pobierz<KonwersjaRow>(
    'ksiegowania_konwersje',
    `select=converter_name,input_path,output_path,input_hash,adres_id,adres_nazwa,converted_at&status=eq.success&order=converted_at.desc${od}${tylkoAdres ? `&adres_id=eq.${tylkoAdres}` : ''}`,
    jwt,
  );
  const archiwum = await pobierz<ArchiwumRow & { wpis_at: string }>(
    'archiwum_pliki',
    'select=rola,nazwa,klucz,obiekt,sha256,gzip,wpis_at&zrodlo=in.(konwersja,skan)&rola=in.(wyciag,ksiegowy)',
    jwt,
  );
  const poKluczu = new Map<string, Array<ArchiwumRow & { wpis_at: string }>>();
  for (const w of archiwum) poKluczu.set(w.klucz, [...(poKluczu.get(w.klucz) ?? []), w]);
  const plikiSkanu = await pobierz<PlikRow>('ksiegowania_pliki', 'select=rel_path,file_hash', jwt);
  const sciezkaPoHashu = new Map(plikiSkanu.filter((p) => p.file_hash).map((p) => [p.file_hash as string, p.rel_path]));

  const tmp = fs.mkdtempSync(path.join(process.env.SEED_TMP ?? os.tmpdir(), 'rules-seed-'));
  const licznik: Licznik = { konwersji: konwersje.length, przetworzone: 0, bezBanku: 0, bezWyciagu: 0, bezPlikuKsiegowego: 0, bezAdresu: 0, nieodczytane: 0, bledy: new Map() };

  try {
    for (const [i, k] of konwersje.entries()) {
      const bank = BANKS.find((b) => k.converter_name.startsWith(b.namePrefix));
      if (!bank) { licznik.bezBanku += 1; continue; }
      if (k.adres_id !== null && !adresPoId.has(k.adres_id)) { licznik.bezAdresu += 1; continue; }

      const ksiegowy = najblizszy(poKluczu.get(kluczSciezki(accountingOutputPath(k.output_path)))?.filter((w) => w.rola === 'ksiegowy'), k.converted_at);
      if (!ksiegowy) { licznik.bezPlikuKsiegowego += 1; continue; }
      let wyciag = najblizszy(poKluczu.get(kluczSciezki(k.input_path))?.filter((w) => w.rola === 'wyciag'), k.converted_at);
      if (!wyciag && k.input_hash) {
        const rel = sciezkaPoHashu.get(k.input_hash);
        if (rel) wyciag = najblizszy(poKluczu.get(kluczSkanu(rel))?.filter((w) => w.rola === 'wyciag'), k.converted_at);
      }
      if (!wyciag) { licznik.bezWyciagu += 1; continue; }

      const [bajtyWyciagu, bajtyKsiegowego] = await Promise.all([pobierzBajty(wyciag, jwt).catch(() => null), pobierzBajty(ksiegowy, jwt).catch(() => null)]);
      if (!bajtyWyciagu || !bajtyKsiegowego) { licznik.nieodczytane += 1; continue; }

      const plik = path.join(tmp, `${i}${path.extname(wyciag.nazwa)}`);
      fs.writeFileSync(plik, bajtyWyciagu);
      try {
        const konwerter = bank.create({
          aiProvider: 'none',
          apiKey: '',
          batchSize: 20,
          confidenceThresholds: { autoApprove: 85, needsReview: 70 },
          contractors,
          addresses: k.adres_id === null ? adresy : [adresPoId.get(k.adres_id) as Adres],
          language: 'pl',
        });
        const wynik = await cicho(() => konwerter.convert(bank.read(plik)));
        const miesiac = statementMonthOf(wynik.processed);
        if (!miesiac) { licznik.nieodczytane += 1; continue; }
        przetworz({ konwersja: k, konwerter, wiersze: wynik.processed, miesiac, plikKsiegowy: iconv.decode(bajtyKsiegowego, 'win1250') });
        licznik.przetworzone += 1;
      } catch (error) {
        const opis = (error instanceof Error ? error.message : String(error)).slice(0, 120);
        licznik.bledy.set(opis, (licznik.bledy.get(opis) ?? 0) + 1);
      } finally {
        fs.rmSync(plik, { force: true });
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return licznik;
}

export function wypiszLicznik(licznik: Licznik): void {
  const bledy = [...licznik.bledy.values()].reduce((s, n) => s + n, 0);
  console.log(
    `Konwersji udanych: ${licznik.konwersji}; przeczytanych i zestawionych z plikiem księgowym: ${licznik.przetworzone}\n` +
      `  pominięte: bez wyciągu w archiwum ${licznik.bezWyciagu}, bez pliku księgowego ${licznik.bezPlikuKsiegowego}, bez odczytu/miesiąca ${licznik.nieodczytane}, ` +
      `nieznany bank ${licznik.bezBanku}, usunięty adres ${licznik.bezAdresu}, błąd konwersji ${bledy}`,
  );
  for (const [opis, ile] of licznik.bledy) console.log(`  błąd (${ile}×): ${opis}`);
}
