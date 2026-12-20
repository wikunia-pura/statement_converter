/**
 * Przeglądy — the inspections every community must have done (chimney sweep,
 * gas, electrical, building…). The office keeps its own dictionary of kinds;
 * each kind lists every community with its next deadline, counted from the
 * inspections recorded or set by hand. The rows are in `przeglady_typy`,
 * `przeglady`, `przeglady_zalaczniki` and `przeglady_wspolnoty`, the attachment
 * bytes in the private bucket `przeglady-zalaczniki` (supabase/przeglady.sql).
 *
 * Everything here is pure, so the view and the tests share one reading of a
 * deadline.
 */

import { foldText, normalizeName } from './text';

/** Private bucket created by supabase/przeglady.sql. */
export const PRZEGLADY_BUCKET = 'przeglady-zalaczniki';

/** The bucket's `file_size_limit`: a protocol with photos fits many times over. */
export const PRZEGLAD_ZALACZNIK_MAX_BYTES = 20 * 1024 * 1024;

/** An object key as the app makes it: a uuid plus one of the extensions taken. */
export const PRZEGLAD_ZALACZNIK_OBIEKT =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|jpeg|png)$/;

/** How long a cycle may be, in months (ten years). */
export const PRZEGLAD_OKRES_MAX = 120;
/** How many days before a deadline a community may show as due soon. */
export const PRZEGLAD_OSTRZEZENIE_MAX = 365;
export const PRZEGLAD_OSTRZEZENIE_DOMYSLNE = 30;

/** A kind of inspection, from the office's dictionary. */
export interface PrzegladTyp {
  id: number;
  nazwa: string;
  /** How often it is due, in months; null when it has no fixed cycle. */
  okresMiesiace: number | null;
  /** How many days before the deadline a community shows as due soon. */
  dniOstrzezenia: number;
  opis: string;
  kolejnosc: number;
  createdBy: string;
  createdAt: string;
}

/** One inspection done. */
export interface Przeglad {
  id: number;
  typId: number;
  adresId: number;
  /** The community's name when the row was written — what a restore links it by when the id is gone. */
  adresNazwa: string;
  /** The day it was done, `YYYY-MM-DD`. */
  dataPrzegladu: string;
  /** When the next one is due, `YYYY-MM-DD`; null when not known. */
  terminNastepnego: string | null;
  wykonawca: string;
  opis: string;
  dodanyBy: string;
  dodanyAt: string;
  zmienionyBy: string;
  zmienionyAt: string;
}

/** A file of an inspection (a protocol, a photo). */
export interface PrzegladZalacznik {
  id: number;
  przegladId: number;
  /** The file's own name: what it is shown and saved under. */
  nazwa: string;
  /** The object in the bucket. */
  obiekt: string;
  rozmiar: number;
  dodanyBy: string;
  dodanyAt: string;
}

/** A community's settings for one kind. */
export interface PrzegladWspolnota {
  id: number;
  typId: number;
  adresId: number;
  adresNazwa: string;
  /** The kind does not apply to this community (no gas, no lift). */
  nieDotyczy: boolean;
  /** A deadline set by hand, `YYYY-MM-DD`; wins over the counted one until the next inspection is recorded. */
  terminReczny: string | null;
  zmienionyBy: string;
  zmienionyAt: string;
}

/** Everything the module shows, and whether it is there at all (its SQL run). */
export interface PrzegladyStan {
  dostepne: boolean;
  typy: PrzegladTyp[];
  przeglady: Przeglad[];
  zalaczniki: PrzegladZalacznik[];
  wspolnoty: PrzegladWspolnota[];
}

/** What a person types for a kind. */
export interface PrzegladTypDane {
  nazwa: string;
  okresMiesiace: number | null;
  dniOstrzezenia: number;
  opis: string;
}

/** What a person types for an inspection. */
export interface PrzegladDane {
  dataPrzegladu: string;
  terminNastepnego: string | null;
  wykonawca: string;
  opis: string;
}

/** A community's settings as a person sets them. */
export interface PrzegladWspolnotaDane {
  nieDotyczy: boolean;
  terminReczny: string | null;
}

/** Why a picked file was refused, as a code the renderer words in the user's language. */
export type PrzegladZalacznikOdmowa = 'too_large' | 'not_a_file' | 'unreadable' | 'wrong_type';

/* ------------------------------ Normalizing ------------------------------ */

/** A real calendar day as `YYYY-MM-DD`, or null. */
export function dzienPrzegladu(value: unknown): string | null {
  const s = String(value ?? '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : null;
}

function calkowita(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

const tekst = (value: unknown, max: number) => String(value ?? '').trim().slice(0, max);

/** A kind as stored: a trimmed name, a cycle in range or none, a warning in range or the default. */
export function normalizePrzegladTyp(value: unknown): PrzegladTypDane {
  const v = (value ?? {}) as Partial<Record<keyof PrzegladTypDane, unknown>>;
  return {
    nazwa: tekst(v.nazwa, 120).replace(/\s+/g, ' '),
    okresMiesiace: calkowita(v.okresMiesiace, 1, PRZEGLAD_OKRES_MAX),
    dniOstrzezenia: calkowita(v.dniOstrzezenia, 0, PRZEGLAD_OSTRZEZENIE_MAX) ?? PRZEGLAD_OSTRZEZENIE_DOMYSLNE,
    opis: tekst(v.opis, 2000),
  };
}

/**
 * An inspection as stored, or null when its date is not a real day. A next
 * deadline before the inspection itself is dropped — it can only be a typo.
 */
export function normalizePrzeglad(value: unknown): PrzegladDane | null {
  const v = (value ?? {}) as Partial<Record<keyof PrzegladDane, unknown>>;
  const dataPrzegladu = dzienPrzegladu(v.dataPrzegladu);
  if (!dataPrzegladu) return null;
  const termin = dzienPrzegladu(v.terminNastepnego);
  return {
    dataPrzegladu,
    terminNastepnego: termin && termin > dataPrzegladu ? termin : null,
    wykonawca: tekst(v.wykonawca, 200),
    opis: tekst(v.opis, 4000),
  };
}

export function normalizePrzegladWspolnota(value: unknown): PrzegladWspolnotaDane {
  const v = (value ?? {}) as Partial<Record<keyof PrzegladWspolnotaDane, unknown>>;
  return { nieDotyczy: v.nieDotyczy === true, terminReczny: dzienPrzegladu(v.terminReczny) };
}

/** Whether another kind already has this name (case and spacing ignored). */
export function nazwaTypuZajeta(typy: PrzegladTyp[], nazwa: string, poza?: number): boolean {
  const key = normalizeName(nazwa);
  return typy.some((t) => t.id !== poza && normalizeName(t.nazwa) === key);
}

/** The dictionary in its order: by `kolejnosc`, then by name. */
export function sortTypy(typy: PrzegladTyp[]): PrzegladTyp[] {
  return [...typy].sort((a, b) => a.kolejnosc - b.kolejnosc || a.nazwa.localeCompare(b.nazwa, 'pl') || a.id - b.id);
}

/* ------------------------------ Deadlines ------------------------------ */

/**
 * A day plus whole months; a day the target month lacks becomes its last day
 * (31 January + 1 month = 28 or 29 February), never a day of the month after.
 */
export function dodajMiesiace(dzien: string, miesiace: number): string {
  const [y, m, d] = dzien.split('-').map(Number);
  const total = y * 12 + (m - 1) + miesiace;
  const ny = Math.floor(total / 12);
  const nm = total - ny * 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  const nd = Math.min(d, last);
  return `${String(ny).padStart(4, '0')}-${String(nm + 1).padStart(2, '0')}-${String(nd).padStart(2, '0')}`;
}

/** The next deadline an inspection on this day suggests, from the kind's cycle; null without a cycle. */
export function proponowanyTermin(typ: Pick<PrzegladTyp, 'okresMiesiace'>, dataPrzegladu: string): string | null {
  if (!typ.okresMiesiace || !dzienPrzegladu(dataPrzegladu)) return null;
  return dodajMiesiace(dataPrzegladu, typ.okresMiesiace);
}

/** Whole days from `od` to `do` (negative when `do` is earlier). */
export function dniMiedzy(od: string, doDnia: string): number {
  const a = Date.UTC(Number(od.slice(0, 4)), Number(od.slice(5, 7)) - 1, Number(od.slice(8, 10)));
  const b = Date.UTC(Number(doDnia.slice(0, 4)), Number(doDnia.slice(5, 7)) - 1, Number(doDnia.slice(8, 10)));
  return Math.round((b - a) / 86_400_000);
}

/**
 * Where a community stands with one kind:
 *   - `po_terminie` — the deadline has passed;
 *   - `wkrotce` — it comes within the kind's warning days (today included);
 *   - `ok` — further off;
 *   - `brak` — no deadline known (no inspection recorded, or one without a next date);
 *   - `nie_dotyczy` — the kind does not apply to the community.
 */
export type PrzegladStatus = 'po_terminie' | 'wkrotce' | 'ok' | 'brak' | 'nie_dotyczy';

export const PRZEGLAD_STATUSY: readonly PrzegladStatus[] = ['po_terminie', 'wkrotce', 'ok', 'brak', 'nie_dotyczy'];

/** One community's line on a kind's list. */
export interface PrzegladWiersz {
  adresId: number;
  adresNazwa: string;
  status: PrzegladStatus;
  /** The deadline in force, `YYYY-MM-DD`, or null. */
  termin: string | null;
  /** Where the deadline comes from: set by hand, or the last inspection's next date. */
  zrodloTerminu: 'reczny' | 'przeglad' | null;
  /** Days left until the deadline (negative once it has passed); null without one. */
  dni: number | null;
  /** The newest inspection recorded, or null. */
  ostatni: Przeglad | null;
  /** Every inspection recorded, newest first. */
  historia: Przeglad[];
  ustawienia: PrzegladWspolnota | null;
}

/** Newest first by the day of the inspection, then by when it was recorded. */
export function sortPrzeglady(list: Przeglad[]): Przeglad[] {
  return [...list].sort(
    (a, b) => b.dataPrzegladu.localeCompare(a.dataPrzegladu) || b.dodanyAt.localeCompare(a.dodanyAt) || b.id - a.id,
  );
}

/** The status of a deadline on a day, for a kind's warning days. */
export function statusTerminu(termin: string | null, dzis: string, dniOstrzezenia: number): PrzegladStatus {
  if (!termin) return 'brak';
  const dni = dniMiedzy(dzis, termin);
  if (dni < 0) return 'po_terminie';
  return dni <= dniOstrzezenia ? 'wkrotce' : 'ok';
}

/** One community's line for one kind, from its inspections (any order) and its settings. */
export function wierszPrzegladu(
  typ: PrzegladTyp,
  adres: { id: number; nazwa: string },
  przeglady: Przeglad[],
  ustawienia: PrzegladWspolnota | null,
  dzis: string,
): PrzegladWiersz {
  const historia = sortPrzeglady(przeglady);
  const ostatni = historia[0] ?? null;
  const reczny = ustawienia?.terminReczny ?? null;
  const termin = reczny ?? ostatni?.terminNastepnego ?? null;
  const zrodloTerminu = reczny ? 'reczny' : termin ? 'przeglad' : null;
  const nieDotyczy = ustawienia?.nieDotyczy === true;
  return {
    adresId: adres.id,
    adresNazwa: adres.nazwa,
    status: nieDotyczy ? 'nie_dotyczy' : statusTerminu(termin, dzis, typ.dniOstrzezenia),
    termin: nieDotyczy ? null : termin,
    zrodloTerminu: nieDotyczy ? null : zrodloTerminu,
    dni: nieDotyczy || !termin ? null : dniMiedzy(dzis, termin),
    ostatni,
    historia,
    ustawienia,
  };
}

/** Every community's line for one kind — the full list, whether anything was recorded for it or not. */
export function wierszeTypu(
  typ: PrzegladTyp,
  adresy: { id: number; nazwa: string }[],
  stan: Pick<PrzegladyStan, 'przeglady' | 'wspolnoty'>,
  dzis: string,
): PrzegladWiersz[] {
  const przegladyAdresu = new Map<number, Przeglad[]>();
  for (const p of stan.przeglady) {
    if (p.typId !== typ.id) continue;
    przegladyAdresu.set(p.adresId, [...(przegladyAdresu.get(p.adresId) ?? []), p]);
  }
  const ustawienia = new Map<number, PrzegladWspolnota>();
  for (const w of stan.wspolnoty) if (w.typId === typ.id) ustawienia.set(w.adresId, w);
  return adresy.map((a) => wierszPrzegladu(typ, a, przegladyAdresu.get(a.id) ?? [], ustawienia.get(a.id) ?? null, dzis));
}

/** How many lines of each status. */
export function licznikiStatusow(wiersze: PrzegladWiersz[]): Record<PrzegladStatus, number> {
  const out: Record<PrzegladStatus, number> = { po_terminie: 0, wkrotce: 0, ok: 0, brak: 0, nie_dotyczy: 0 };
  for (const w of wiersze) out[w.status] += 1;
  return out;
}

/**
 * The list's order: the most urgent first — the earliest deadline at the top
 * (the longest overdue), then those without one, then those it does not apply
 * to; by name within the same day.
 */
export function sortWiersze(wiersze: PrzegladWiersz[], po: 'termin' | 'nazwa' = 'termin'): PrzegladWiersz[] {
  const byName = (a: PrzegladWiersz, b: PrzegladWiersz) => a.adresNazwa.localeCompare(b.adresNazwa, 'pl', { numeric: true });
  if (po === 'nazwa') return [...wiersze].sort(byName);
  const rank = (w: PrzegladWiersz) => (w.status === 'nie_dotyczy' ? 2 : w.termin ? 0 : 1);
  return [...wiersze].sort(
    (a, b) => rank(a) - rank(b) || (a.termin && b.termin ? a.termin.localeCompare(b.termin) : 0) || byName(a, b),
  );
}

/**
 * Whether a line matches what was typed in the search box: every word must
 * appear in the community's name, a contractor, or a description of its
 * inspections — case and Polish letters ignored.
 */
export function pasujeDoSzukania(w: PrzegladWiersz, fraza: string): boolean {
  const slowa = foldText(fraza).split(' ').filter(Boolean);
  if (slowa.length === 0) return true;
  const tekstWiersza = foldText(
    [w.adresNazwa, ...w.historia.flatMap((p) => [p.wykonawca, p.opis])].filter(Boolean).join(' '),
  );
  return slowa.every((s) => tekstWiersza.includes(s));
}
