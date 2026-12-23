/**
 * One-time starting counters for the apartment rules ("Reguły pewne"): from the
 * accounting files already in the cloud archive, for every single-apartment rule,
 * the months in which a payer the rule matches was booked to the rule's apartment
 * (a confirmation) and the payments booked elsewhere (deviations) — so the
 * "mark as certain" proposal does not start from zero on release day.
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
 * run changes nothing), and never marks any rule certain — certainty is the user's.
 *
 * The data comes through the access token the desktop app keeps for the signed-in
 * person (never printed, never refreshed — refreshing would sign the app out); when
 * it has expired, open the app once and run this again. The accounting file holds
 * the transfer's title but not the payer's name field, so a rule whose phrase lives
 * only in the name field finds nothing and is left without a record: see
 * src/shared/rule-seed.ts. The output holds real office data — read it, do not
 * paste it into commits or tickets.
 */
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as zlib from 'zlib';
import * as iconv from 'iconv-lite';
import { ARCHIWUM_BUCKET } from '../src/shared/archiwum';
import { mappingPhrases, mappingTargets, ruleFingerprint, sanitizeApartmentMappings } from '../src/shared/apartment-mapping';
import {
  parseAccountingIncomes,
  seedEvents,
  seedRules,
  whyNotSeeded,
  type BookedIncome,
  type RuleSeed,
} from '../src/shared/rule-seed';
import type { ApartmentMapping } from '../src/shared/types';

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'https://xyvltgegptamtlzsdjwo.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY ?? 'sb_publishable_7iJwmFOM5lUI4tOTzbYLcg_VVOS5CXF';
const SESSION_KEY = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

interface AdresRow {
  id: number;
  nazwa: string;
  apartment_mappings: ApartmentMapping[] | null;
}

interface ArchiwumRow {
  wpis: string;
  wpis_at: string;
  obiekt: string;
  sha256: string;
  gzip: boolean;
  adres_nazwa: string | null;
}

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

/** One archive file's text (the accounting file is Windows-1250), checked against its recorded hash. */
async function pobierzPlik(wiersz: ArchiwumRow, jwt: string): Promise<string | null> {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${ARCHIWUM_BUCKET}/${encodeURIComponent(wiersz.obiekt)}`, {
    headers: naglowki(jwt),
  });
  if (!res.ok) return null;
  let bytes: Buffer = Buffer.from(await res.arrayBuffer());
  if (wiersz.gzip) bytes = zlib.gunzipSync(bytes);
  if (crypto.createHash('sha256').update(bytes).digest('hex') !== wiersz.sha256) return null;
  return iconv.decode(bytes, 'win1250');
}

function argument(nazwa: string): string | undefined {
  const i = process.argv.indexOf(`--${nazwa}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flaga = (nazwa: string) => process.argv.includes(`--${nazwa}`);

const cel = (rule: ApartmentMapping): string => {
  const t = mappingTargets(rule)[0];
  return t ? `${t.apartmentNumber}${t.kontoLokalu ? ` (${t.kontoLokalu})` : ''}` : '?';
};

async function zapisz(adresId: number, seeds: RuleSeed[], jwt: string): Promise<void> {
  const zdarzenia = seeds.flatMap(seedEvents);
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

async function main(): Promise<void> {
  const jwt = token();
  const tylkoAdres = argument('address') ? Number(argument('address')) : null;
  const miesiace = argument('months') ? Number(argument('months')) : null;
  const zapis = flaga('zapisz');

  const adresy = await pobierz<AdresRow>('adresy', `select=id,nazwa,apartment_mappings${tylkoAdres ? `&id=eq.${tylkoAdres}` : ''}&order=nazwa.asc`, jwt);
  const od = miesiace ? `&wpis_at=gte.${new Date(Date.now() - miesiace * 30 * 86_400_000).toISOString()}` : '';
  const pliki = await pobierz<ArchiwumRow>(
    'archiwum_pliki',
    `select=wpis,wpis_at,obiekt,sha256,gzip,adres_nazwa&zrodlo=eq.konwersja&rola=eq.ksiegowy&order=wpis_at.desc${od}`,
    jwt,
  );

  console.log(zapis ? 'TRYB ZAPISU — liczniki zostaną zapisane w bazie.\n' : 'Próba na sucho — nic nie jest zapisywane (dodaj --zapisz, gdy tabela będzie sprawdzona).\n');
  console.log(`Adresów: ${adresy.length}, plików księgowych w archiwum: ${pliki.length}\n`);

  const cache = new Map<string, BookedIncome[] | null>();
  let doZapisu = 0;
  let zapisane = 0;

  for (const adres of adresy) {
    const reguly = sanitizeApartmentMappings(adres.apartment_mappings ?? undefined);
    if (reguly.length === 0) continue;
    const jego = pliki.filter((p) => p.adres_nazwa === adres.nazwa);
    const pliczki: BookedIncome[][] = [];
    let nieodczytane = 0;
    for (const p of jego) {
      if (!cache.has(p.obiekt)) {
        const tekst = await pobierzPlik(p, jwt).catch(() => null);
        cache.set(p.obiekt, tekst === null ? null : parseAccountingIncomes(tekst));
      }
      const incomes = cache.get(p.obiekt);
      if (incomes === null || incomes === undefined) nieodczytane += 1;
      else pliczki.push(incomes);
    }

    const wyniki = seedRules(reguly, pliczki);
    console.log(`── ${adres.nazwa} (id ${adres.id}) — plików: ${jego.length}${nieodczytane ? `, nieodczytanych: ${nieodczytane}` : ''}`);
    const doWpisania: RuleSeed[] = [];
    for (const rule of reguly) {
      const frazy = mappingPhrases(rule).join(' | ');
      const powod = whyNotSeeded(rule);
      if (powod) {
        console.log(`   · „${frazy}” → ${cel(rule)}: pominięta — ${powod}`);
        continue;
      }
      const wynik = wyniki.find((w) => w.rule.id === rule.id);
      const miesiaceReguly = wynik ? [...wynik.months.entries()].sort(([a], [b]) => a.localeCompare(b)) : [];
      if (!wynik || miesiaceReguly.length === 0) {
        console.log(`   · „${frazy}” → ${cel(rule)}: brak wpłat w archiwum (fraza może być tylko w polu nazwy płatnika)`);
        continue;
      }
      const potwierdzone = miesiaceReguly.filter(([, n]) => n.confirmed > 0).map(([m]) => m);
      const odchylenia = miesiaceReguly.reduce((s, [, n]) => s + n.deviated, 0);
      const maLicznik = rule.stats?.fingerprint === ruleFingerprint(rule);
      const uwagi = [
        odchylenia ? `wpłat gdzie indziej: ${odchylenia}` : null,
        wynik.ambiguous ? `niejednoznacznych (pominięto): ${wynik.ambiguous}` : null,
        maLicznik ? 'ma już licznik — nie ruszam' : null,
      ].filter(Boolean);
      console.log(
        `   · „${frazy}” → ${cel(rule)}: potwierdzona w ${potwierdzone.length} mies.` +
          (potwierdzone.length ? ` (${potwierdzone.slice(-6).join(', ')}${potwierdzone.length > 6 ? ', …' : ''})` : '') +
          (uwagi.length ? ` — ${uwagi.join('; ')}` : ''),
      );
      if (!maLicznik) doWpisania.push(wynik);
    }
    doZapisu += doWpisania.length;
    if (zapis && doWpisania.length > 0) {
      await zapisz(adres.id, doWpisania, jwt);
      zapisane += doWpisania.length;
    }
    console.log('');
  }

  console.log(zapis ? `Zapisano liczniki dla reguł: ${zapisane}.` : `Do zapisania po ${'`--zapisz`'}: ${doZapisu} reguł. Żadna nie zostanie oznaczona jako pewna.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
