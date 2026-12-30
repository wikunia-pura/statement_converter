/**
 * "Kontrola księgowań AI": the PDFs of the booking audit, one per employee and
 * period, listed above the filters of Księgowania. The rows are in
 * `ksiegowania_kontrole`, the bytes in the private bucket `kontrole-ksiegowan`
 * (supabase/ksiegowania-kontrole.sql). scripts/booking-audit-pdf.ts puts them
 * there; the app opens them and marks them done.
 */

/** Private bucket created by supabase/ksiegowania-kontrole.sql. */
export const KONTROLE_BUCKET = 'kontrole-ksiegowan';

/** An object key as the audit script makes it. */
export const KONTROLA_OBIEKT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/;

/**
 * "Ściągawka": the one permanent list of payers to watch, for everybody. A fixed
 * key in the same bucket and no row, so it is on nobody's list of PDFs to do;
 * `booking-audit-pdf.ts --sciagawka --upload` replaces it in place.
 */
export const SCIAGAWKA_OBIEKT = 'sciagawka.pdf';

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
  /**
   * Who takes care of it; null = nobody yet ("Niepodjęte"). Absent while
   * supabase/ksiegowania-kontrole-przypisania.sql has not been run, and in
   * backups made before it.
   */
  przypisanyEmail?: string | null;
}

/** Whose PDFs the list shows, in the order of its switch. */
export type KontroleZakres = 'wszystkie' | 'niepodjete' | 'moje';

/** The PDFs, and whether the feature is there at all (its SQL run). */
export interface KsiegowaniaKontroleStan {
  dostepne: boolean;
  kontrole: KsiegowanieKontrola[];
}

const mailbox = (email: string | null | undefined): string => String(email ?? '').trim().toLowerCase();

/** Whether PDFs can be assigned: the column is there (its SQL run). */
export const kontrolePrzypisywalne = (list: readonly KsiegowanieKontrola[]): boolean =>
  list.some((k) => k.przypisanyEmail !== undefined);

/**
 * Everyone's PDFs, the ones nobody has taken, or one person's: those assigned to
 * them. Whose bookings a PDF is about counts only while nothing can be assigned
 * (no column yet).
 */
export function kontroleOsoby(
  list: readonly KsiegowanieKontrola[],
  zakres: KontroleZakres,
  email: string | null | undefined,
): KsiegowanieKontrola[] {
  if (zakres === 'wszystkie') return [...list];
  if (zakres === 'niepodjete') return list.filter((k) => !mailbox(k.przypisanyEmail));
  const me = mailbox(email);
  return me ? list.filter((k) => mailbox(k.przypisanyEmail === undefined ? k.email : k.przypisanyEmail) === me) : [];
}

/**
 * The rows of the list, one per PDF: those still to go through on top, the done
 * ones under them. The newest period comes first, and within a period people go
 * by name. `miejsca` holds, for each PDF (un)marked since the list was last
 * chosen, whether it was done before that: it stays where it stood, so a click
 * never moves the thing just clicked.
 */
export function kontroleNaLiscie(
  list: readonly KsiegowanieKontrola[],
  miejsca: ReadonlyMap<number, boolean>,
  nameOf: (email: string) => string = (email) => email,
): KsiegowanieKontrola[] {
  /** A period is as new as its last PDF: one person's file sent again must not split it. */
  const newest = new Map<string, string>();
  for (const k of list) if (k.dodanyAt > (newest.get(k.okres) ?? '')) newest.set(k.okres, k.dodanyAt);
  const added = (k: KsiegowanieKontrola) => newest.get(k.okres) ?? '';
  const down = (k: KsiegowanieKontrola) => Number(miejsca.get(k.id) ?? k.zrobioneAt !== null);
  return [...list].sort(
    (a, b) =>
      down(a) - down(b) ||
      added(b).localeCompare(added(a)) ||
      a.okres.localeCompare(b.okres) ||
      nameOf(a.email).localeCompare(nameOf(b.email), 'pl') ||
      b.id - a.id,
  );
}
