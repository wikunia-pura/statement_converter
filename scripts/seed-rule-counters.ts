/**
 * One-time starting counters for the apartment rules ("Reguły pewne"), rebuilt from
 * the conversions the office has already done: for every conversion whose bank
 * statement AND accounting file are in the cloud archive, the real converter is run
 * on the statement with today's rules, and each payment a single-apartment rule
 * decided is compared with where the accounting file booked it — to the rule's
 * apartment (a confirmation) or elsewhere (a deviation). So the app's own marking
 * of rules as certain does not start from zero on release day.
 *
 *   npm run rules:seed                         # DRY RUN: reads, prints a table, writes nothing
 *   npm run rules:seed -- --address 12         # one address only (id)
 *   npm run rules:seed -- --months 18          # how far back to read (default: everything the archive has)
 *   npm run rules:seed -- --zapisz             # WRITES the counters (see below)
 *
 * Read-only unless `--zapisz` is given, and `--zapisz` is for after the table was
 * read and the SQL (supabase/reguly-lokali-licznik.sql) was run. It sends the same
 * events the app sends (the database function `reguly_lokali_zdarzenia`), skips a
 * rule that already has a record for its current phrases and apartment (so a second
 * run changes nothing) — such a rule only gets the other apartment numbers its payments
 * state (`stats.numbers`), which count nothing. It never marks a rule certain itself: the app does that
 * (`applyAutoCertainty`) at the next conversion the rule decides a payment of, for
 * every rule whose record shows enough months without an exception.
 *
 * The data comes through the access token the desktop app keeps for the signed-in
 * person (never printed, never refreshed — refreshing would sign the app out); when
 * it has expired, open the app once and run this again. A statement is found in the
 * conversion's own archive entry, or — when the folder scan pinned it — through the
 * hash the conversion recorded. Statements are written to a temporary folder
 * (SEED_TMP, default the system's) only to be read by the converter, and removed.
 * The output holds real office data — read it, do not paste it into commits or tickets.
 */
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as zlib from 'zlib';
import * as iconv from 'iconv-lite';
import { ARCHIWUM_BUCKET, kluczSciezki, kluczSkanu } from '../src/shared/archiwum';
import { accountingOutputPath } from '../src/shared/outputPaths';
import { mappingPhrases, mappingTargets, ruleFingerprint, sanitizeApartmentMappings } from '../src/shared/apartment-mapping';
import { readFileWithEncoding, readStatementText } from '../src/shared/encoding';
import { indexRules, plainRuleHit, statementMonthOf, unfamiliarApartments } from '../src/shared/rule-trust';
import { markStatedApartments } from '../src/shared/rule-stated-apartment';
import {
  bookedToRuleApartment,
  habitualNumbers,
  numbersEvent,
  parseAccountingIncomes,
  seedEvents,
  seedFromHits,
  whyNotSeeded,
  type BookedIncome,
  type RuleSeed,
  type SeedEvent,
  type StatementHit,
} from '../src/shared/rule-seed';
import type { Adres, ApartmentMapping } from '../src/shared/types';
import { SantanderXmlConverter } from '../src/converters/santander-xml';
import { PKOBPMT940Converter } from '../src/converters/pko-mt940';
import { BnpXmlConverter } from '../src/converters/bnp-xml';
import { BosXmlConverter } from '../src/converters/bos-xml';
import { AliorConverter } from '../src/converters/alior';
import { PKOBiznesConverter } from '../src/converters/pko-biznes';
import { PKOSAConverter } from '../src/converters/pko-sa';
import { INGConverter } from '../src/converters/ing';
import { PocztowyConverter } from '../src/converters/pocztowy';

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'https://xyvltgegptamtlzsdjwo.supabase.co';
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

function token(): string {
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

const naglowki = (jwt: string): Record<string, string> => ({ apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${jwt}` });

async function pobierz<T>(tabela: string, zapytanie: string, jwt: string): Promise<T[]> {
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

function argument(nazwa: string): string | undefined {
  const i = process.argv.indexOf(`--${nazwa}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flaga = (nazwa: string) => process.argv.includes(`--${nazwa}`);

const cel = (rule: ApartmentMapping): string => {
  const t = mappingTargets(rule)[0];
  return t ? `${t.apartmentNumber}${t.kontoLokalu ? ` (${t.kontoLokalu})` : ''}` : '?';
};

async function zapisz(adresId: number, zdarzenia: SeedEvent[], jwt: string): Promise<void> {
  if (zdarzenia.length === 0) return;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/reguly_lokali_zdarzenia`, {
    method: 'POST',
    headers: { ...naglowki(jwt), 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_adres_id: adresId, p_zdarzenia: zdarzenia }),
  });
  if (!res.ok) {
    const tekst = (await res.text()).slice(0, 300);
    if (res.status === 404) throw new Error('Funkcja reguly_lokali_zdarzenia nie istnieje — najpierw puść supabase/reguly-lokali-licznik.sql.');
    throw new Error(`reguly_lokali_zdarzenia (adres ${adresId}): HTTP ${res.status} ${tekst}`);
  }
}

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

async function main(): Promise<void> {
  const jwt = token();
  const tylkoAdres = argument('address') ? Number(argument('address')) : null;
  const miesiace = argument('months') ? Number(argument('months')) : null;
  const zapis = flaga('zapisz');

  const adresy = await pobierz<AdresRow>(
    'adresy',
    'select=id,nazwa,alternativeNames:alternative_names,swrkIdentifiers:swrk_identifiers,accountNumbers:account_numbers,accountTypes:account_types,bankId:bank_id,apartmentMappings:apartment_mappings&order=nazwa.asc',
    jwt,
  );
  const adresyApp = adresy.map((a) => ({
    ...a,
    alternativeNames: a.alternativeNames ?? [],
    swrkIdentifiers: a.swrkIdentifiers ?? [],
    accountNumbers: a.accountNumbers ?? [],
    accountTypes: a.accountTypes ?? {},
    bankId: a.bankId ?? null,
    apartmentMappings: a.apartmentMappings ?? [],
  })) as unknown as Adres[];
  const adresPoId = new Map(adresyApp.map((a) => [a.id, a]));
  const reguly = indexRules(adresyApp);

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

  console.log(zapis ? 'TRYB ZAPISU — liczniki zostaną zapisane w bazie.\n' : 'Próba na sucho — nic nie jest zapisywane (dodaj --zapisz, gdy tabela będzie sprawdzona).\n');

  const tmp = fs.mkdtempSync(path.join(process.env.SEED_TMP ?? os.tmpdir(), 'rules-seed-'));
  /** Per address, the hits of each statement — newest conversion first. */
  const trafienia = new Map<number, StatementHit[][]>();
  const licznik = { konwersji: konwersje.length, bezBanku: 0, bezWyciagu: 0, bezPlikuKsiegowego: 0, bezAdresu: 0, nieodczytane: 0, bledy: 0, przetworzone: 0, platnosci: 0, niezestawione: 0 };
  const bledy = new Map<string, number>();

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
        const adresyDoKonwersji = k.adres_id === null ? adresyApp : [adresPoId.get(k.adres_id) as Adres];
        const konwerter = bank.create({
          aiProvider: 'none',
          apiKey: '',
          batchSize: 20,
          confidenceThresholds: { autoApprove: 85, needsReview: 70 },
          contractors: [],
          addresses: adresyDoKonwersji,
          language: 'pl',
        });
        const wynik = await cicho(() => konwerter.convert(bank.read(plik)));
        const miesiac = statementMonthOf(wynik.processed);
        if (!miesiac) { licznik.nieodczytane += 1; continue; }
        markStatedApartments(wynik.processed, adresyDoKonwersji, reguly);

        // The booked incomes by date and amount; each is claimed by one payment only.
        const zaksiegowane = new Map<string, Array<{ income: BookedIncome; wziety: boolean }>>();
        for (const b of parseAccountingIncomes(iconv.decode(bajtyKsiegowego, 'win1250'))) {
          const klucz = `${b.date}|${b.amount}`;
          zaksiegowane.set(klucz, [...(zaksiegowane.get(klucz) ?? []), { income: b, wziety: false }]);
        }
        const wystapienia = new Map<string, number>();
        const hity = new Map<number, StatementHit[]>();
        for (const trn of wynik.processed) {
          const regula = plainRuleHit(trn, reguly);
          if (!regula) continue;
          licznik.platnosci += 1;
          const [wlasny] = parseAccountingIncomes(konwerter.exportToCsv([trn]));
          const pasujace = wlasny
            ? (zaksiegowane.get(`${wlasny.date}|${wlasny.amount}`) ?? []).filter((c) => !c.wziety && toSamaPlatnosc(c.income.title, jakWPliku(wlasny.title)))
            : [];
          // Two bookings that look the same (equal amounts, one title): the one on the rule's own account is this payment's.
          const kandydat = pasujace.find((c) => bookedToRuleApartment(c.income.account, regula)) ?? pasujace[0];
          if (!wlasny || !kandydat) { licznik.niezestawione += 1; continue; }
          kandydat.wziety = true;
          // The same payment seen in another statement file keeps one identity: date, amount, the title's beginning.
          const tozsamosc = `${wlasny.date}|${wlasny.amount}|${sama(wlasny.title).slice(0, 40)}`;
          const numer = wystapienia.get(tozsamosc) ?? 0;
          wystapienia.set(tozsamosc, numer + 1);
          const adresId = (trn.extracted.matchedRule as { adresId: number }).adresId;
          hity.set(adresId, [...(hity.get(adresId) ?? []), { rule: regula, month: miesiac, key: `${tozsamosc}#${numer}`, account: kandydat.income.account, stated: unfamiliarApartments(trn, regula) }]);
        }
        for (const [adresId, lista] of hity) trafienia.set(adresId, [...(trafienia.get(adresId) ?? []), lista]);
        licznik.przetworzone += 1;
      } catch (error) {
        licznik.bledy += 1;
        const opis = (error instanceof Error ? error.message : String(error)).slice(0, 120);
        bledy.set(opis, (bledy.get(opis) ?? 0) + 1);
      } finally {
        fs.rmSync(plik, { force: true });
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  console.log(
    `Konwersji udanych: ${licznik.konwersji}; przeczytanych i zestawionych z plikiem księgowym: ${licznik.przetworzone}\n` +
      `  pominięte: bez wyciągu w archiwum ${licznik.bezWyciagu}, bez pliku księgowego ${licznik.bezPlikuKsiegowego}, bez odczytu/miesiąca ${licznik.nieodczytane}, ` +
      `nieznany bank ${licznik.bezBanku}, usunięty adres ${licznik.bezAdresu}, błąd konwersji ${licznik.bledy}\n` +
      `  płatności rozstrzygnięte regułą: ${licznik.platnosci}, z tego bez wiersza w pliku księgowym: ${licznik.niezestawione}\n`,
  );
  for (const [opis, ile] of bledy) console.log(`  błąd (${ile}×): ${opis}`);
  if (bledy.size) console.log('');

  let nowychLicznikow = 0;
  let zNumerami = 0;
  let doPropozycji = 0;

  for (const adres of adresy) {
    if (tylkoAdres && adres.id !== tylkoAdres) continue;
    const reguly_adresu = sanitizeApartmentMappings(adres.apartmentMappings ?? undefined);
    if (reguly_adresu.length === 0) continue;
    const seeds = seedFromHits(reguly_adresu, trafienia.get(adres.id) ?? []);
    console.log(`── ${adres.nazwa} (id ${adres.id})`);
    const doWpisania: SeedEvent[] = [];
    for (const rule of reguly_adresu) {
      const frazy = mappingPhrases(rule).join(' | ');
      const powod = whyNotSeeded(rule);
      if (powod) {
        console.log(`   · „${frazy}” → ${cel(rule)}: pominięta — ${powod}`);
        continue;
      }
      const wynik = seeds.find((w) => w.rule.id === rule.id);
      const miesiaceReguly = wynik ? [...wynik.months.entries()].sort(([a], [b]) => a.localeCompare(b)) : [];
      if (!wynik || miesiaceReguly.length === 0) {
        console.log(`   · „${frazy}” → ${cel(rule)}: żadna płatność w archiwalnych wyciągach nie została rozstrzygnięta tą regułą`);
        continue;
      }
      const potwierdzone = miesiaceReguly.filter(([, n]) => n.confirmed > 0).map(([m]) => m);
      const odchylenia = miesiaceReguly.reduce((s, [, n]) => s + n.deviated, 0);
      const maLicznik = rule.stats?.fingerprint === ruleFingerprint(rule);
      const uwagi = [odchylenia ? `wpłat gdzie indziej: ${odchylenia}` : null, maLicznik ? 'ma już licznik — nie ruszam' : null, habitualNumbers(wynik).length ? `inne numery w opisach: ${habitualNumbers(wynik).join(', ')}` : null].filter(Boolean);
      if (potwierdzone.length >= 3 && odchylenia === 0) doPropozycji += 1;
      console.log(
        `   · „${frazy}” → ${cel(rule)}: potwierdzona w ${potwierdzone.length} mies.` +
          (potwierdzone.length ? ` (${potwierdzone.slice(-6).join(', ')}${potwierdzone.length > 6 ? ', …' : ''})` : '') +
          (uwagi.length ? ` — ${uwagi.join('; ')}` : ''),
      );
      const numery = numbersEvent(wynik);
      if (!maLicznik) doWpisania.push(...seedEvents(wynik));
      else if (numery) doWpisania.push(numery);
      if (!maLicznik) nowychLicznikow += 1;
      if (numery) zNumerami += 1;
    }
    if (zapis && doWpisania.length > 0) {
      await zapisz(adres.id, doWpisania, jwt);
    }
    console.log('');
  }

  console.log(
    zapis
      ? `Zapisano liczniki dla reguł: ${nowychLicznikow}; inne numery z opisów dla reguł: ${zNumerami}.`
      : `Do zapisania po ${'`--zapisz`'}: liczniki ${nowychLicznikow} reguł i inne numery z opisów ${zNumerami} reguł; ${doPropozycji} reguł spełnia już próg „pewna” (≥3 miesiące bez odstępstw) — aplikacja sama oznaczy je jako pewne przy najbliższej konwersji z wpłatą z tej reguły; skrypt niczego nie oznacza.`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
