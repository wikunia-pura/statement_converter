/**
 * "Kontrola księgowań": the PDFs of the booking audit, one per employee and
 * period, listed above the filters of Księgowania. The rows are in
 * `ksiegowania_kontrole`, the bytes in the private bucket `kontrole-ksiegowan`
 * (supabase/ksiegowania-kontrole.sql). scripts/booking-audit-pdf.ts puts them
 * there; the app opens them and marks them done.
 */

/** Private bucket created by supabase/ksiegowania-kontrole.sql. */
export const KONTROLE_BUCKET = 'kontrole-ksiegowan';

/** An object key as the audit script makes it. */
export const KONTROLA_OBIEKT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/;

export interface KsiegowanieKontrola {
  id: number;
  /** Whose bookings the PDF is about. */
  email: string;
  /** The period as people read it ("17–28 grudnia 2026"). */
  okres: string;
  /** The file's own name. */
  nazwa: string;
  /** The object in the bucket. */
  obiekt: string;
  rozmiar: number;
  dodanyAt: string;
  /** When it was marked done, and by whom; null = still to go through. */
  zrobioneAt: string | null;
  zrobioneBy: string;
}

/** The PDFs, and whether the feature is there at all (its SQL run). */
export interface KsiegowaniaKontroleStan {
  dostepne: boolean;
  kontrole: KsiegowanieKontrola[];
}

const mailbox = (email: string | null | undefined): string => String(email ?? '').trim().toLowerCase();

/** One person's PDFs, or everyone's. */
export function kontroleOsoby(
  list: readonly KsiegowanieKontrola[],
  zakres: 'moje' | 'wszystkie',
  email: string | null | undefined,
): KsiegowanieKontrola[] {
  if (zakres === 'wszystkie') return [...list];
  const me = mailbox(email);
  return me ? list.filter((k) => mailbox(k.email) === me) : [];
}

/**
 * What the bar lists, newest first: the PDFs still to go through, or the done
 * ones. `trzymane` are those (un)marked since the list was last chosen — they
 * stay in place, so a click never makes the thing just clicked disappear.
 */
export function kontroleNaLiscie(
  list: readonly KsiegowanieKontrola[],
  zrobione: boolean,
  trzymane: ReadonlySet<number>,
): KsiegowanieKontrola[] {
  return list
    .filter((k) => (k.zrobioneAt !== null) === zrobione || trzymane.has(k.id))
    .sort((a, b) => b.dodanyAt.localeCompare(a.dodanyAt) || b.id - a.id);
}
