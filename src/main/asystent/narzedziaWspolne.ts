/**
 * Small helpers the assistant's tools share: matching a phrase against fields,
 * reading a string argument, and the local day of a stored timestamp.
 */

const DIAKRYTYKI: Record<string, string> = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };
export const norm = (text: string) =>
  text
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (c) => DIAKRYTYKI[c] ?? c)
    .replace(/\s+/g, ' ')
    .trim();
export const tylkoCyfry = (text: string) => text.replace(/\D/g, '');

/** Every word of the phrase occurs in the text (diacritics and case aside); digits also match without spaces. */
export function pasuje(fraza: string, ...pola: (string | null | undefined)[]): boolean {
  const tekst = norm(pola.filter(Boolean).join(' | '));
  const cyfry = tylkoCyfry(fraza);
  if (cyfry.length >= 6 && tylkoCyfry(tekst).includes(cyfry)) return true;
  return norm(fraza)
    .split(' ')
    .filter((w) => w.length > 0)
    .every((w) => tekst.includes(w));
}

export const s = (value: unknown) => (typeof value === 'string' ? value.trim() : '');


const dwie = (n: number) => String(n).padStart(2, '0');

/**
 * A stored timestamp (an ISO string in UTC) as the local day, "2026-12-18" —
 * slicing the string would name the UTC day, so a conversion made at 00:30
 * local time would be reported a day early and the model would repeat it.
 */
export function dzienLokalny(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return `${d.getFullYear()}-${dwie(d.getMonth() + 1)}-${dwie(d.getDate())}`;
}

/** The same as `dzienLokalny`, with the local time: "2026-12-18 00:30". */
export function dzienIGodzinaLokalna(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16).replace('T', ' ');
  return `${dzienLokalny(iso)} ${dwie(d.getHours())}:${dwie(d.getMinutes())}`;
}

