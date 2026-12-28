/**
 * What went wrong with Pan Funky: every answer rated 👎 or marked "I don't know"
 * (the list Administracja shows), each with the question that led to it, what the
 * assistant looked at, and the comment the user left — printed so a developer can
 * work through them and turn each into a fix.
 *
 *   npm run assistant:feedback                  # last 30 days
 *   npm run assistant:feedback -- --days 7
 *   npm run assistant:feedback -- --all         # every rated or "don't know" answer, any age
 *   npm run assistant:feedback -- --conversation 42   # one whole conversation, in order
 *   npm run assistant:feedback -- --with-fixed  # also those marked "Poprawione" in Administracja
 *   npm run assistant:feedback -- --json        # machine-readable
 *
 * READ-ONLY, against the office's production database, with the access token the
 * desktop app keeps for the signed-in person (never printed, never refreshed:
 * refreshing would rotate the session and sign the app out). When the token has
 * expired, open the app once — it renews the session — and run this again.
 *
 * Once an answer is dealt with, mark it "Poprawione" in Ustawienia → Administracja →
 * "Pan Funky" (this script cannot: it only reads) — the next run then leaves it out.
 *
 * The output holds real office conversations: read it, do not paste it into
 * commits, tickets or the repo. The regression questions it leads to
 * (scripts/assistant-eval.ts) must use made-up data.
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'https://xyvltgegptamtlzsdjwo.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY ?? 'sb_publishable_7iJwmFOM5lUI4tOTzbYLcg_VVOS5CXF';
const SESSION_KEY = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

interface Wiadomosc {
  id: number;
  rozmowa_id: number;
  rola: 'user' | 'assistant';
  tresc: string;
  sprawdzenia: Array<{ narzedzie: string; opis: string }>;
  nie_wiem: boolean;
  ocena: number | null;
  ocena_komentarz: string;
  model: string | null;
  koszt_usd: number;
  created_at: string;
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
  if (sesja.expires_at && sesja.expires_at * 1000 < Date.now() + 30_000) {
    throw new Error('Token sesji wygasł. Otwórz aplikację (odnowi sesję) i uruchom skrypt ponownie. Nie odświeżam tokenu sam — wylogowałoby to aplikację.');
  }
  return sesja.access_token;
}

async function pobierz<T>(tabela: string, zapytanie: string, jwt: string): Promise<T[]> {
  const wynik: T[] = [];
  // PostgREST caps a response (1000 rows by default); page until a short page.
  for (let od = 0; ; od += 1000) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${tabela}?${zapytanie}`, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${jwt}`, Range: `${od}-${od + 999}`, 'Range-Unit': 'items' },
    });
    if (!res.ok) throw new Error(`${tabela}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    const strona = (await res.json()) as T[];
    wynik.push(...strona);
    if (strona.length < 1000) return wynik;
  }
}

function argument(nazwa: string): string | undefined {
  const i = process.argv.indexOf(`--${nazwa}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flaga = (nazwa: string) => process.argv.includes(`--${nazwa}`);

const KOLUMNY = 'id,rozmowa_id,rola,tresc,sprawdzenia,nie_wiem,ocena,ocena_komentarz,model,koszt_usd,created_at';

/** Whether supabase/asystent-poprawione.sql has been run there; without it nothing can be marked as fixed. */
async function maPoprawione(jwt: string): Promise<boolean> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/asystent_wiadomosci?select=poprawione_at&limit=1`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${jwt}` },
  });
  if (res.ok) return true;
  const tresc = await res.text();
  if (/does not exist/i.test(tresc)) return false;
  throw new Error(`asystent_wiadomosci: HTTP ${res.status} ${tresc.slice(0, 200)}`);
}

async function main(): Promise<void> {
  const jwt = token();
  const rozmowa = argument('conversation');
  let doPoprawy: Wiadomosc[];
  if (rozmowa) {
    doPoprawy = await pobierz<Wiadomosc>('asystent_wiadomosci', `select=${KOLUMNY}&rozmowa_id=eq.${Number(rozmowa)}&order=id.asc`, jwt);
  } else {
    const dni = flaga('all') ? null : Number(argument('days') ?? 30);
    const od = dni === null ? '' : `&created_at=gte.${new Date(Date.now() - dni * 86_400_000).toISOString()}`;
    const bezPoprawionych = !flaga('with-fixed') && (await maPoprawione(jwt)) ? '&poprawione_at=is.null' : '';
    doPoprawy = await pobierz<Wiadomosc>(
      'asystent_wiadomosci',
      `select=${KOLUMNY}&rola=eq.assistant&or=(ocena.eq.-1,nie_wiem.eq.true)${od}${bezPoprawionych}&order=created_at.desc`,
      jwt,
    );
  }

  // The question each flagged answer replied to: the user message just before it in the same conversation.
  const rozmowy = [...new Set(doPoprawy.map((w) => w.rozmowa_id))];
  const wszystkie = new Map<number, Wiadomosc[]>();
  if (!rozmowa && rozmowy.length) {
    const wiadomosci = await pobierz<Wiadomosc>(
      'asystent_wiadomosci',
      `select=${KOLUMNY}&rozmowa_id=in.(${rozmowy.join(',')})&order=id.asc`,
      jwt,
    );
    for (const w of wiadomosci) wszystkie.set(w.rozmowa_id, [...(wszystkie.get(w.rozmowa_id) ?? []), w]);
  } else if (rozmowa) {
    wszystkie.set(Number(rozmowa), doPoprawy);
  }
  const kontekst = (w: Wiadomosc) => {
    const wiersze = wszystkie.get(w.rozmowa_id) ?? [];
    const i = wiersze.findIndex((x) => x.id === w.id);
    return {
      pytanie: i > 0 ? wiersze.slice(0, i).reverse().find((x) => x.rola === 'user') : undefined,
      wczesniej: wiersze.slice(Math.max(0, i - 4), Math.max(0, i - 1)),
    };
  };

  const wybrane = rozmowa ? doPoprawy : doPoprawy.filter((w) => w.rola === 'assistant');
  const opisane = wybrane.map((w) => ({ odpowiedz: w, ...kontekst(w) }));

  if (flaga('json')) {
    console.log(JSON.stringify(opisane, null, 2));
    return;
  }
  const minusy = wybrane.filter((w) => w.ocena === -1).length;
  const nieWiem = wybrane.filter((w) => w.nie_wiem).length;
  console.log(`Do poprawy: ${wybrane.length} odpowiedzi (👎 ${minusy}, „nie wiem” ${nieWiem}), rozmów: ${rozmowy.length}.\n`);
  for (const o of opisane) {
    const w = o.odpowiedz;
    const znaczniki = [w.ocena === -1 ? '👎' : null, w.nie_wiem ? 'nie wiem' : null, w.ocena === 1 ? '👍' : null].filter(Boolean).join(' + ');
    console.log(`━━ #${w.id} · rozmowa ${w.rozmowa_id} · ${w.created_at.slice(0, 16).replace('T', ' ')} · ${znaczniki || '—'} · ${w.model ?? '?'}`);
    if (w.rola === 'user') console.log(`UŻYTKOWNIK: ${w.tresc}`);
    if (!rozmowa && o.pytanie) console.log(`PYTANIE: ${o.pytanie.tresc}`);
    if (w.rola === 'assistant') {
      console.log(`SPRAWDZIŁ: ${w.sprawdzenia.length ? w.sprawdzenia.map((s) => `${s.narzedzie} (${s.opis})`).join('; ') : '— nic (sama baza wiedzy)'}`);
      console.log(`ODPOWIEDŹ: ${w.tresc}`);
      if (w.ocena_komentarz) console.log(`KOMENTARZ UŻYTKOWNIKA: ${w.ocena_komentarz}`);
    }
    console.log('');
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
