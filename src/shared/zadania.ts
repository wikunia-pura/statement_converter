/**
 * Dates and attachment rules of the "Zadania" board — one place, because the
 * renderer (badges, the dashboard's three groups) and the main process (the
 * overdue notification, input validation) must agree on what "today" and "too
 * big" mean.
 */
import { foldText } from './text';
import type { Zadanie } from './types';

/** An attachment may not exceed this; the Supabase bucket enforces the same number. */
export const ZADANIE_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;

/**
 * A task's number as people see and quote it. It is the row's id: given once
 * when the task is added and kept by a backup restore. A deleted task's number is
 * not given out again — except after a restore of a backup older than that task.
 */
export function numerZadania(id: number): string {
  return `#${id}`;
}

/**
 * The task number in a typed phrase ("#12", "zadanie nr 12", "12"), or null.
 * `pewny` needs a "#" or "zadanie": "12" and "nr 12" may as well be part of a title.
 */
export function numerZFrazy(fraza: string): { id: number; pewny: boolean } | null {
  const m = /^((?:zadanie\s*)?(?:nr\.?|numer)?\s*#?)\s*(\d{1,9})$/i.exec(fraza.trim());
  return m ? { id: Number(m[2]), pewny: /#|zadanie/i.test(m[1]) } : null;
}

/**
 * The board's search box: a task by its number, or by words that all appear in
 * its title or description (any order, case and Polish letters ignored). Among
 * words "#12" is the number too: people paste "#12 Zamówić toner" as shown.
 * Nothing typed yet — also a lone "#" — lets every card through.
 */
export function pasujeDoSzukania(z: Pick<Zadanie, 'id' | 'tytul' | 'opis'>, fraza: string): boolean {
  const szukane = foldText(fraza);
  if (szukane === '' || szukane === '#') return true;
  const numer = numerZFrazy(szukane);
  if (numer?.id === z.id) return true;
  if (numer?.pewny) return false;
  const tekst = foldText(`${z.tytul} ${z.opis}`);
  return szukane.split(' ').every((slowo) => slowo === numerZadania(z.id) || tekst.includes(slowo));
}

/**
 * The due date as it is stored and compared: `YYYY-MM-DD`, in the machine's own
 * calendar. A task's deadline is a day, not an instant, so there is no time zone
 * to convert — "due on the 3rd" is the 3rd for whoever is looking.
 */
export function dayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** True for a real calendar day written as `YYYY-MM-DD` (rejects 2026-02-31). */
export function isValidDayKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

export type ZadanieDueBucket = 'overdue' | 'today' | 'upcoming';

/**
 * Where a deadline stands against today. Lexical comparison is exact for
 * `YYYY-MM-DD`, and avoids a Date round-trip per card.
 */
export function dueBucket(termin: string | null | undefined, today: string): ZadanieDueBucket | null {
  if (!termin) return null;
  if (termin < today) return 'overdue';
  if (termin === today) return 'today';
  return 'upcoming';
}

/** A finished task is never late, however old its date. */
export function isOverdue(z: Pick<Zadanie, 'termin' | 'status'>, today: string): boolean {
  return z.status !== 'done' && dueBucket(z.termin, today) === 'overdue';
}

/** `2026-10-03` → `03.10.2026` (pl) / `03/10/2026` (en). */
export function formatDayKey(value: string, locale: 'pl' | 'en'): string {
  const [y, m, d] = value.split('-');
  return locale === 'en' ? `${d}/${m}/${y}` : `${d}.${m}.${y}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Storage object keys are minted by the main process: a uuid plus a short lowercase extension. */
export const ZADANIE_STORAGE_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.[a-z0-9]{1,16})?$/;

/** The deadline filter of the board; `none` = tasks with no date at all. */
export type ZadaniaDueFilter = 'all' | 'overdue' | 'today' | 'upcoming' | 'none';

/**
 * Whether a task passes the deadline filter. A finished task is never due: it
 * is not late, not "for today" and not "still to come" — which is also how the
 * dashboard counts them, so a tile and the board it opens agree on the number.
 */
export function matchesDue(
  z: Pick<Zadanie, 'termin' | 'status'>,
  filter: ZadaniaDueFilter,
  today: string,
): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'none':
      return !z.termin;
    case 'overdue':
    case 'today':
    case 'upcoming':
      return z.status !== 'done' && dueBucket(z.termin, today) === filter;
  }
}

/**
 * The order of cards within a column: the place somebody dragged them to, and —
 * for cards never placed, or sharing a number — latest change on top, which is
 * how the board always looked before cards could be moved.
 */
export function compareZadaniaOrder(
  a: Pick<Zadanie, 'pozycja' | 'updatedAt' | 'id'>,
  b: Pick<Zadanie, 'pozycja' | 'updatedAt' | 'id'>,
): number {
  return (
    a.pozycja - b.pozycja ||
    b.updatedAt.localeCompare(a.updatedAt) ||
    b.id - a.id
  );
}

/**
 * A filter the dashboard hands to the board when one of its tiles is clicked:
 * whose tasks, and which deadlines. The board's own filter bar asks the same two
 * questions, so a tile lands on a view the person can read straight off the chips.
 */
export interface ZadaniaFilterSeed {
  who: 'all' | 'mine';
  due: ZadaniaDueFilter;
}

export const DEFAULT_ZADANIA_FILTER: ZadaniaFilterSeed = { who: 'all', due: 'all' };

/**
 * Image formats the app shows in place, by extension → the MIME type the bytes
 * are labelled with in the renderer. Only formats Chromium decodes on every
 * platform: HEIC is not one of them, and SVG stays a plain file on purpose.
 * The bucket stores every object as `application/octet-stream`, so the
 * extension is the only type information there is.
 */
const IMAGE_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
};

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).trim().toLowerCase();
}

/** The MIME type of an image file name the app can show in place, or null. */
export function imageMimeType(name: string | null | undefined): string | null {
  if (!name) return null;
  return IMAGE_MIME[extensionOf(name)] ?? null;
}

/**
 * Whether an attachment is shown as a picture. Both the name the user sees and
 * the storage key must say image: the key's extension is what the main process
 * checks before it hands the bytes over.
 */
export function isImageAttachment(z: { nazwa: string; sciezka: string }): boolean {
  return imageMimeType(z.nazwa) !== null && imageMimeType(z.sciezka) !== null;
}

/**
 * A picture's thumbnail is kept in the same bucket, made once by whoever first
 * sees the picture and read by everyone after: `miniatury/<uuid>.webp`. Only
 * pictures have one. It never changes, as the storage key it comes from never does.
 */
export function zadanieThumbnailKey(sciezka: string): string | null {
  if (!ZADANIE_STORAGE_KEY.test(sciezka) || !imageMimeType(sciezka)) return null;
  return `miniatury/${sciezka.slice(0, 36)}.webp`;
}

/** A thumbnail is a few dozen kilobytes; anything bigger is not one. */
export const ZADANIE_THUMB_MAX_BYTES = 256 * 1024;

/** True for WebP bytes: `RIFF`, four bytes of length, `WEBP`. */
export function isWebp(bytes: Uint8Array): boolean {
  const tag = (offset: number) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  return bytes.length >= 12 && tag(0) === 'RIFF' && tag(8) === 'WEBP';
}
