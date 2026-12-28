/**
 * The assistant's tables (supabase/asystent.sql): conversations, their
 * messages, what each answer cost, and the office's monthly limit.
 *
 * Every read and write that concerns one person's conversations takes that
 * person's mailbox and checks it against the row — the panel shows a person
 * only their own conversations, and only the author may delete one or rate an
 * answer in it. The mailbox always comes from the session (main.ts), never
 * from the renderer.
 */

import { AppError } from '../../shared/app-errors';
import {
  AsystentAdminStan,
  AsystentDoPoprawy,
  AsystentLimitStan,
  AsystentRola,
  AsystentRozmowa,
  AsystentRozmowaZWiadomosciami,
  AsystentSprawdzenie,
  AsystentUstawienia,
  AsystentWiadomosc,
  AsystentZuzycieWpis,
  tytulRozmowy,
} from '../../shared/asystent/typy';
import {
  DOMYSLNY_LIMIT_USD,
  DOMYSLNY_MODEL_ASYSTENTA,
  miesiacKlucz,
  normalizujLimit,
  poczatekMiesiaca,
  resolveAsystentModel,
} from '../../shared/asystent/modele';
import { getSupabase } from '../supabaseClient';

const ROZMOWA_COLS = 'id, autorEmail:autor_email, tytul, createdAt:created_at, updatedAt:updated_at';
const WIADOMOSC_COLS =
  'id, rozmowaId:rozmowa_id, rola, tresc, sprawdzenia, nieWiem:nie_wiem, ocena, ocenaKomentarz:ocena_komentarz, model, kosztUsd:koszt_usd, createdAt:created_at';
/** With the "Poprawione" mark (asystent-poprawione.sql) — see `kolumnyWiadomosci`. */
const WIADOMOSC_COLS_POPRAWIONE = `${WIADOMOSC_COLS}, poprawioneAt:poprawione_at, poprawioneBy:poprawione_by`;
const ZUZYCIE_COLS =
  'id, autorEmail:autor_email, model, inputTokens:input_tokens, outputTokens:output_tokens, cacheReadTokens:cache_read_tokens, cacheWriteTokens:cache_write_tokens, kosztUsd:koszt_usd, createdAt:created_at';

const PAGE = 1000;

/** The table or a column of it is missing: the migration has not been run. */
function brakTabeli(message: string): boolean {
  return /does not exist|could not find the table|schema cache/i.test(message);
}

/** A Supabase failure as the person reads it: a missing migration named, anything else as it came. */
function blad(context: string, error: { message: string }): Error {
  if (brakTabeli(error.message)) return new AppError('asystentBrakTabel');
  return new Error(`${context}: ${error.message}`);
}

/** Once the mark's columns are seen they stay; until then every read asks again (the migration may be run meanwhile). */
let maPoprawione = false;

/**
 * Whether asystent-poprawione.sql has been run. Only a missing column (or the whole table —
 * the read that follows reports that one) means "no": any other failure is thrown, as a
 * backup taken on a guess would drop every mark in silence.
 */
async function sprawdzPoprawione(): Promise<boolean> {
  if (maPoprawione) return true;
  const { error } = await getSupabase().from('asystent_wiadomosci').select('poprawione_at').limit(1);
  if (error && !/does not exist|could not find the table/i.test(error.message)) throw new Error(`asystent: poprawione: ${error.message}`);
  maPoprawione = !error;
  return maPoprawione;
}

/**
 * Every row, page by page. `kopia`: for a backup — the error keeps Supabase's
 * own message, so the backup can tell a missing table (leave the section out)
 * from any other failure.
 */
async function wszystkie<T>(
  context: string,
  query: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
  kopia = false,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw kopia ? new Error(`${context}: ${error.message}`) : blad(context, error);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

function sprawdzeniaZ(value: unknown): AsystentSprawdzenie[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((s): s is { narzedzie: unknown; opis: unknown } => !!s && typeof s === 'object')
    .map((s) => ({ narzedzie: String(s.narzedzie ?? ''), opis: String(s.opis ?? '') }))
    .filter((s) => s.opis);
}

function wiadomoscZ(r: Record<string, unknown>): AsystentWiadomosc {
  const ocena = Number(r.ocena);
  return {
    id: Number(r.id),
    rozmowaId: Number(r.rozmowaId),
    rola: r.rola === 'assistant' ? 'assistant' : 'user',
    tresc: String(r.tresc ?? ''),
    sprawdzenia: sprawdzeniaZ(r.sprawdzenia),
    nieWiem: r.nieWiem === true,
    ocena: ocena === 1 || ocena === -1 ? ocena : null,
    ocenaKomentarz: String(r.ocenaKomentarz ?? ''),
    poprawioneAt: r.poprawioneAt ? String(r.poprawioneAt) : null,
    poprawioneBy: String(r.poprawioneBy ?? ''),
    model: r.model ? String(r.model) : null,
    kosztUsd: Number(r.kosztUsd) || 0,
    createdAt: String(r.createdAt ?? ''),
  };
}

function rozmowaZ(r: Record<string, unknown>): AsystentRozmowa {
  return {
    id: Number(r.id),
    autorEmail: String(r.autorEmail ?? ''),
    tytul: String(r.tytul ?? ''),
    createdAt: String(r.createdAt ?? ''),
    updatedAt: String(r.updatedAt ?? ''),
  };
}

function zuzycieZ(r: Record<string, unknown>): AsystentZuzycieWpis {
  return {
    id: Number(r.id),
    autorEmail: String(r.autorEmail ?? ''),
    model: String(r.model ?? ''),
    inputTokens: Number(r.inputTokens) || 0,
    outputTokens: Number(r.outputTokens) || 0,
    cacheReadTokens: Number(r.cacheReadTokens) || 0,
    cacheWriteTokens: Number(r.cacheWriteTokens) || 0,
    kosztUsd: Number(r.kosztUsd) || 0,
    createdAt: String(r.createdAt ?? ''),
  };
}

const sameMailbox = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// ---------------------------------------------------------------------------
// Conversations
// ---------------------------------------------------------------------------

/** ILIKE pattern matching `text` literally — `_` and `%` are wildcards there, and `_` is common in addresses. */
export function wzorDoslowny(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** The person's conversations, the latest first. */
export async function rozmowyAutora(email: string): Promise<AsystentRozmowa[]> {
  const { data, error } = await getSupabase()
    .from('asystent_rozmowy')
    .select(ROZMOWA_COLS)
    .ilike('autor_email', wzorDoslowny(email.trim()))
    .order('updated_at', { ascending: false })
    .limit(200);
  if (error) throw blad('asystent: rozmowy', error);
  // Case-insensitive match only; never someone else's titles, whatever the pattern did.
  return (data ?? []).map((r) => rozmowaZ(r as Record<string, unknown>)).filter((r) => sameMailbox(r.autorEmail, email));
}

/** One conversation, if it is the person's. */
async function rozmowaAutora(id: number, email: string): Promise<AsystentRozmowa> {
  const { data, error } = await getSupabase().from('asystent_rozmowy').select(ROZMOWA_COLS).eq('id', id).maybeSingle();
  if (error) throw blad('asystent: rozmowa', error);
  const rozmowa = data ? rozmowaZ(data as Record<string, unknown>) : null;
  if (!rozmowa || !sameMailbox(rozmowa.autorEmail, email)) throw new AppError('asystentRozmowaNieznana');
  return rozmowa;
}

export async function wiadomosciRozmowy(rozmowaId: number, email: string): Promise<AsystentWiadomosc[]> {
  await rozmowaAutora(rozmowaId, email);
  const rows = await wszystkie<Record<string, unknown>>('asystent: wiadomości', (from, to) =>
    getSupabase()
      .from('asystent_wiadomosci')
      .select(WIADOMOSC_COLS)
      .eq('rozmowa_id', rozmowaId)
      .order('id', { ascending: true })
      .range(from, to),
  );
  return rows.map(wiadomoscZ);
}

/** The conversation a question goes into: the given one (the person's), or a new one titled by the question. */
export async function rozmowaDlaPytania(rozmowaId: number | null, email: string, pytanie: string): Promise<AsystentRozmowa> {
  if (rozmowaId != null) return rozmowaAutora(rozmowaId, email);
  const { data, error } = await getSupabase()
    .from('asystent_rozmowy')
    .insert({ autor_email: email, tytul: tytulRozmowy(pytanie) })
    .select(ROZMOWA_COLS)
    .single();
  if (error || !data) throw blad('asystent: nowa rozmowa', error ?? { message: 'no row' });
  return rozmowaZ(data as Record<string, unknown>);
}

export async function dodajWiadomosc(
  rozmowaId: number,
  rola: AsystentRola,
  tresc: string,
  extra: Partial<Pick<AsystentWiadomosc, 'sprawdzenia' | 'nieWiem' | 'model' | 'kosztUsd'>> = {},
): Promise<AsystentWiadomosc> {
  const { data, error } = await getSupabase()
    .from('asystent_wiadomosci')
    .insert({
      rozmowa_id: rozmowaId,
      rola,
      tresc,
      sprawdzenia: extra.sprawdzenia ?? [],
      nie_wiem: extra.nieWiem === true,
      model: extra.model ?? null,
      koszt_usd: extra.kosztUsd ?? 0,
    })
    .select(WIADOMOSC_COLS)
    .single();
  if (error || !data) throw blad('asystent: zapis wiadomości', error ?? { message: 'no row' });
  // The list is ordered by the last activity. The message is saved already, so a failure here
  // only leaves the conversation lower in the list — logged, not thrown.
  const { error: touchError } = await getSupabase()
    .from('asystent_rozmowy')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', rozmowaId);
  if (touchError) console.warn('[asystent] updated_at of conversation', rozmowaId, touchError.message);
  return wiadomoscZ(data as Record<string, unknown>);
}

export async function usunRozmowe(id: number, email: string): Promise<void> {
  await rozmowaAutora(id, email);
  const { error } = await getSupabase().from('asystent_rozmowy').delete().eq('id', id);
  if (error) throw blad('asystent: usunięcie rozmowy', error);
}

/** 👍 / 👎 (or null to take it back) on an answer in one of the person's conversations. */
export async function ocenOdpowiedz(
  wiadomoscId: number,
  ocena: 1 | -1 | null,
  komentarz: string,
  email: string,
): Promise<AsystentWiadomosc> {
  const { data: row, error: readError } = await getSupabase()
    .from('asystent_wiadomosci')
    .select('rozmowaId:rozmowa_id, rola')
    .eq('id', wiadomoscId)
    .maybeSingle();
  if (readError) throw blad('asystent: ocena', readError);
  const r = row as { rozmowaId?: number; rola?: string } | null;
  if (!r || r.rola !== 'assistant') throw new AppError('asystentRozmowaNieznana');
  await rozmowaAutora(Number(r.rozmowaId), email);
  const { data, error } = await getSupabase()
    .from('asystent_wiadomosci')
    .update({ ocena, ocena_komentarz: ocena === -1 ? komentarz.trim().slice(0, 2000) : '' })
    .eq('id', wiadomoscId)
    .select(WIADOMOSC_COLS)
    .single();
  if (error || !data) throw blad('asystent: ocena', error ?? { message: 'no row' });
  // A 👎 given after the answer was marked as fixed puts it back on the list. The rating is
  // saved already, so a failure here is only logged.
  if (ocena === -1) {
    try {
      if (await sprawdzPoprawione()) await zapiszPoprawione(wiadomoscId, null, '');
    } catch (err) {
      console.warn('[asystent] rating of', wiadomoscId, 'did not reopen it:', err instanceof Error ? err.message : err);
    }
  }
  return wiadomoscZ(data as Record<string, unknown>);
}

// ---------------------------------------------------------------------------
// Usage and the limit
// ---------------------------------------------------------------------------

export async function zapiszZuzycie(wpis: Omit<AsystentZuzycieWpis, 'id' | 'createdAt'>): Promise<void> {
  const { error } = await getSupabase().from('asystent_zuzycie').insert({
    autor_email: wpis.autorEmail,
    model: wpis.model,
    input_tokens: wpis.inputTokens,
    output_tokens: wpis.outputTokens,
    cache_read_tokens: wpis.cacheReadTokens,
    cache_write_tokens: wpis.cacheWriteTokens,
    koszt_usd: wpis.kosztUsd,
  });
  if (error) throw blad('asystent: zapis zużycia', error);
}

async function zuzycieOd(od: Date): Promise<AsystentZuzycieWpis[]> {
  const rows = await wszystkie<Record<string, unknown>>('asystent: zużycie', (from, to) =>
    getSupabase()
      .from('asystent_zuzycie')
      .select(ZUZYCIE_COLS)
      .gte('created_at', od.toISOString())
      .order('id', { ascending: true })
      .range(from, to),
  );
  return rows.map(zuzycieZ);
}

const USTAWIENIA_COLS = 'limitUsd:limit_usd, model, updatedAt:updated_at, updatedBy:updated_by';

type WierszUstawien = { limitUsd?: unknown; model?: unknown; updatedAt?: string; updatedBy?: string };

function ustawieniaZ(r: WierszUstawien): AsystentUstawienia {
  return {
    limitUsd: normalizujLimit(r.limitUsd),
    model: resolveAsystentModel(r.model).id,
    updatedAt: r.updatedAt ?? null,
    updatedBy: r.updatedBy ?? '',
  };
}

export async function ustawieniaAsystenta(): Promise<AsystentUstawienia> {
  const { data, error } = await getSupabase().from('asystent_ustawienia').select(USTAWIENIA_COLS).eq('id', 1).maybeSingle();
  if (error) throw blad('asystent: ustawienia', error);
  // A restore of a backup without the row leaves none: the defaults apply.
  if (!data) return { limitUsd: DOMYSLNY_LIMIT_USD, model: DOMYSLNY_MODEL_ASYSTENTA, updatedAt: null, updatedBy: '' };
  return ustawieniaZ(data as WierszUstawien);
}

/**
 * Saves the office's limit and/or model. A field left out keeps its saved
 * value: the row is read first, so saving the limit never resets the model.
 * The write is a compare-and-swap on `updated_at`: two admins saving at once
 * (one the limit, one the model) each re-read and re-apply, so neither change is lost.
 */
export async function ustawUstawienia(
  zmiana: { limitUsd?: number; model?: string },
  email: string,
): Promise<AsystentUstawienia> {
  for (let proba = 0; proba < 3; proba++) {
    const obecne = await ustawieniaAsystenta();
    const limit = zmiana.limitUsd === undefined ? obecne.limitUsd : normalizujLimit(zmiana.limitUsd);
    const model = zmiana.model === undefined ? obecne.model : resolveAsystentModel(zmiana.model).id;
    const wiersz = { limit_usd: limit, model, updated_at: new Date().toISOString(), updated_by: email };
    if (obecne.updatedAt === null) {
      // No row yet (or a restore left none): the first writer inserts, a second one loses on the key and retries.
      const { error } = await getSupabase().from('asystent_ustawienia').insert({ id: 1, ...wiersz });
      if (!error) return ustawieniaAsystenta();
      if (error.code === '23505') continue;
      throw blad('asystent: zapis ustawień', error);
    }
    const { data, error } = await getSupabase()
      .from('asystent_ustawienia')
      .update(wiersz)
      .eq('id', 1)
      .eq('updated_at', obecne.updatedAt)
      .select('id');
    if (error) throw blad('asystent: zapis ustawień', error);
    if ((data ?? []).length > 0) return ustawieniaAsystenta();
    // Someone saved in between: read their row and apply this change on top of it.
  }
  throw blad('asystent: zapis ustawień', { message: 'the settings kept changing under the save' });
}

const doCentow = (usd: number) => Math.round(usd * 1_000_000) / 1_000_000;

/** The office's settings and this month against the limit — read before every question. */
export async function stanMiesiaca(now: Date = new Date()): Promise<{ ustawienia: AsystentUstawienia; limit: AsystentLimitStan }> {
  const [ustawienia, wpisy] = await Promise.all([ustawieniaAsystenta(), zuzycieOd(poczatekMiesiaca(now))]);
  const wydanoUsd = doCentow(wpisy.reduce((sum, w) => sum + w.kosztUsd, 0));
  return {
    ustawienia,
    limit: { limitUsd: ustawienia.limitUsd, wydanoUsd, miesiac: miesiacKlucz(now), wyczerpany: wydanoUsd >= ustawienia.limitUsd },
  };
}

/** This month against the limit. */
export async function stanLimitu(now: Date = new Date()): Promise<AsystentLimitStan> {
  return (await stanMiesiaca(now)).limit;
}

// ---------------------------------------------------------------------------
// Administracja
// ---------------------------------------------------------------------------

/**
 * 👎-rated answers and "I don't know"s, each with the question it answered: those still
 * to fix (newest first) and those marked as fixed (last marked first). Read apart, so
 * the fixed ones never push an open one past the limit.
 */
async function doPoprawy(): Promise<{ doPoprawy: AsystentDoPoprawy[]; poprawione: AsystentDoPoprawy[] }> {
  const zeZnakiem = await sprawdzPoprawione();
  const zapytanie = () =>
    getSupabase()
      .from('asystent_wiadomosci')
      .select(zeZnakiem ? WIADOMOSC_COLS_POPRAWIONE : WIADOMOSC_COLS)
      .eq('rola', 'assistant')
      .or('ocena.eq.-1,nie_wiem.eq.true');
  const [otwarte, zrobione] = await Promise.all([
    (zeZnakiem ? zapytanie().is('poprawione_at', null) : zapytanie()).order('created_at', { ascending: false }).limit(200),
    zeZnakiem
      ? zapytanie().not('poprawione_at', 'is', null).order('poprawione_at', { ascending: false }).limit(50)
      : { data: [], error: null },
  ]);
  if (otwarte.error) throw blad('asystent: do poprawy', otwarte.error);
  if (zrobione.error) throw blad('asystent: do poprawy', zrobione.error);
  const wiersze = await zPytaniami(
    [...(otwarte.data ?? []), ...(zrobione.data ?? [])].map((r) => wiadomoscZ(r as unknown as Record<string, unknown>)),
  );
  return { doPoprawy: wiersze.filter((w) => !w.poprawioneAt), poprawione: wiersze.filter((w) => w.poprawioneAt) };
}

async function zapiszPoprawione(wiadomoscId: number, at: string | null, by: string): Promise<void> {
  const { data, error } = await getSupabase()
    .from('asystent_wiadomosci')
    .update({ poprawione_at: at, poprawione_by: by })
    .eq('id', wiadomoscId)
    .eq('rola', 'assistant')
    .select('id');
  if (error) throw blad('asystent: poprawione', error);
  if (!data || data.length === 0) throw new AppError('asystentRozmowaNieznana');
}

/** "Do poprawy": the answer is dealt with (the knowledge base says it now), or back on the list. */
export async function oznaczPoprawione(wiadomoscId: number, poprawione: boolean, email: string): Promise<void> {
  if (!(await sprawdzPoprawione())) throw new AppError('asystentBrakPoprawione');
  await zapiszPoprawione(wiadomoscId, poprawione ? new Date().toISOString() : null, poprawione ? email : '');
}

/** Each answer with the question it answered and its conversation's author. */
async function zPytaniami(odpowiedzi: AsystentWiadomosc[]): Promise<AsystentDoPoprawy[]> {
  if (odpowiedzi.length === 0) return [];
  const rozmowaIds = [...new Set(odpowiedzi.map((w) => w.rozmowaId))];
  const [{ data: rozmowy, error: e1 }, { data: pytania, error: e2 }] = await Promise.all([
    getSupabase().from('asystent_rozmowy').select(ROZMOWA_COLS).in('id', rozmowaIds),
    getSupabase()
      .from('asystent_wiadomosci')
      .select('id, rozmowaId:rozmowa_id, tresc')
      .in('rozmowa_id', rozmowaIds)
      .eq('rola', 'user')
      .order('id', { ascending: true }),
  ]);
  if (e1) throw blad('asystent: do poprawy', e1);
  if (e2) throw blad('asystent: do poprawy', e2);
  const autor = new Map((rozmowy ?? []).map((r) => [Number((r as { id: number }).id), String((r as { autorEmail?: string }).autorEmail ?? '')]));
  const pytaniaWg = new Map<number, { id: number; tresc: string }[]>();
  for (const p of (pytania ?? []) as { id: number; rozmowaId: number; tresc: string }[]) {
    const list = pytaniaWg.get(Number(p.rozmowaId)) ?? [];
    list.push({ id: Number(p.id), tresc: String(p.tresc ?? '') });
    pytaniaWg.set(Number(p.rozmowaId), list);
  }
  return odpowiedzi.map((w) => {
    // The question an answer answers is the last one asked before it.
    const wczesniejsze = (pytaniaWg.get(w.rozmowaId) ?? []).filter((p) => p.id < w.id);
    const pytanie = wczesniejsze[wczesniejsze.length - 1]?.tresc ?? '';
    return {
      wiadomoscId: w.id,
      rozmowaId: w.rozmowaId,
      autorEmail: autor.get(w.rozmowaId) ?? '',
      pytanie,
      odpowiedz: w.tresc,
      ocena: w.ocena,
      ocenaKomentarz: w.ocenaKomentarz,
      nieWiem: w.nieWiem,
      createdAt: w.createdAt,
      poprawioneAt: w.poprawioneAt ?? null,
      poprawioneBy: w.poprawioneBy ?? '',
    };
  });
}

export async function stanAdmina(now: Date = new Date()): Promise<AsystentAdminStan> {
  const [ustawienia, wpisy, lista] = await Promise.all([ustawieniaAsystenta(), zuzycieOd(poczatekMiesiaca(now)), doPoprawy()]);
  const wg = new Map<string, { email: string; kosztUsd: number; odpowiedzi: number }>();
  for (const w of wpisy) {
    const key = w.autorEmail.trim().toLowerCase();
    const row = wg.get(key) ?? { email: w.autorEmail, kosztUsd: 0, odpowiedzi: 0 };
    row.kosztUsd += w.kosztUsd;
    row.odpowiedzi += 1;
    wg.set(key, row);
  }
  const wydanoUsd = doCentow(wpisy.reduce((sum, w) => sum + w.kosztUsd, 0));
  return {
    ustawienia,
    limit: { limitUsd: ustawienia.limitUsd, wydanoUsd, miesiac: miesiacKlucz(now), wyczerpany: wydanoUsd >= ustawienia.limitUsd },
    wgKonta: [...wg.values()].map((r) => ({ ...r, kosztUsd: doCentow(r.kosztUsd) })).sort((a, b) => b.kosztUsd - a.kosztUsd),
    ...lista,
  };
}

// ---------------------------------------------------------------------------
// Backup
// ---------------------------------------------------------------------------

/** Every conversation of every account, with its messages. */
export async function wszystkieRozmowy(): Promise<AsystentRozmowaZWiadomosciami[]> {
  const kolumny = (await sprawdzPoprawione()) ? WIADOMOSC_COLS_POPRAWIONE : WIADOMOSC_COLS;
  const [rozmowy, wiadomosci] = await Promise.all([
    wszystkie<Record<string, unknown>>('asystent: kopia rozmów', (from, to) =>
      getSupabase().from('asystent_rozmowy').select(ROZMOWA_COLS).order('id', { ascending: true }).range(from, to),
      true,
    ),
    wszystkie<Record<string, unknown>>('asystent: kopia wiadomości', (from, to) =>
      getSupabase().from('asystent_wiadomosci').select(kolumny).order('id', { ascending: true }).range(from, to),
      true,
    ),
  ]);
  const wg = new Map<number, AsystentWiadomosc[]>();
  for (const w of wiadomosci.map(wiadomoscZ)) {
    const list = wg.get(w.rozmowaId) ?? [];
    list.push(w);
    wg.set(w.rozmowaId, list);
  }
  return rozmowy.map(rozmowaZ).map((r) => ({ ...r, wiadomosci: wg.get(r.id) ?? [] }));
}

export async function caleZuzycie(): Promise<AsystentZuzycieWpis[]> {
  const rows = await wszystkie<Record<string, unknown>>('asystent: kopia zużycia', (from, to) =>
    getSupabase().from('asystent_zuzycie').select(ZUZYCIE_COLS).order('id', { ascending: true }).range(from, to),
    true,
  );
  return rows.map(zuzycieZ);
}

/** The settings row as a backup carries it; null when there is none. */
export async function wierszUstawien(): Promise<AsystentUstawienia | null> {
  const { data, error } = await getSupabase().from('asystent_ustawienia').select(USTAWIENIA_COLS).eq('id', 1).maybeSingle();
  if (error) throw new Error(`asystent: kopia ustawień: ${error.message}`);
  return data ? ustawieniaZ(data as WierszUstawien) : null;
}
