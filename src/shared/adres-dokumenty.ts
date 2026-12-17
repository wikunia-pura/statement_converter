/**
 * Documents kept on a community (Adresy): for now the resolutions electing its
 * board ("uchwała o wyborze zarządu"), scanned and signed. The rows are in
 * `adresy_dokumenty`, the bytes in the private bucket `adresy-dokumenty`
 * (supabase/adresy-dokumenty.sql); main/adresDokumenty.ts moves them.
 */

/** Private bucket created by supabase/adresy-dokumenty.sql. */
export const ADRES_DOKUMENTY_BUCKET = 'adresy-dokumenty';

/** The bucket's `file_size_limit`: a scan of a few pages fits many times over. */
export const ADRES_DOKUMENT_MAX_BYTES = 10 * 1024 * 1024;

/**
 * What a document is. One kind so far; the column is there so another kind of
 * paper of a community does not need a table of its own.
 */
export const ADRES_DOKUMENT_RODZAJE = ['uchwala_zarzad'] as const;
export type AdresDokumentRodzaj = (typeof ADRES_DOKUMENT_RODZAJE)[number];

/**
 * The files taken: a scan comes as a PDF or a photo. Anything else is refused
 * at the picker — the list previews what it holds, and these are what the
 * app's viewer shows.
 */
export const ADRES_DOKUMENT_ROZSZERZENIA = ['.pdf', '.jpg', '.jpeg', '.png'] as const;

/** An object key as the app makes it: a uuid plus one of the extensions above. */
export const ADRES_DOKUMENT_OBIEKT =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|jpeg|png)$/;

/** One document of a community, as the app reads it. */
export interface AdresDokument {
  id: number;
  adresId: number;
  /** The community's name when the document was added — what a restore links it by when the id is gone. */
  adresNazwa: string;
  rodzaj: AdresDokumentRodzaj;
  /** The file's own name: what it is shown and saved under. */
  nazwa: string;
  /** The resolution's number as written on it ("9/2023"); empty when not given. */
  numer: string;
  /** The day the document is dated, `YYYY-MM-DD`; null when not given. */
  dataDokumentu: string | null;
  /** The object in the bucket. */
  obiekt: string;
  rozmiar: number;
  dodanyBy: string;
  dodanyAt: string;
}

/** The documents of every community, and whether the feature is there at all (its SQL run). */
export interface AdresDokumentyStan {
  dostepne: boolean;
  dokumenty: AdresDokument[];
}

/** What a person types about a document: its number and date. */
export interface AdresDokumentOpis {
  numer: string;
  dataDokumentu: string | null;
}

/** Why a picked file was refused, as a code the renderer words in the user's language. */
export type AdresDokumentOdmowa = 'too_large' | 'not_a_file' | 'unreadable' | 'wrong_type';

/** The extension the app keeps a file under, or null for a file it does not take. */
export function dokumentRozszerzenie(nazwa: string): string | null {
  const m = /\.[^./\\]+$/.exec(String(nazwa ?? '').trim().toLowerCase());
  if (!m) return null;
  return (ADRES_DOKUMENT_ROZSZERZENIA as readonly string[]).includes(m[0]) ? m[0] : null;
}

/**
 * Whether the bytes are what the extension says: a PDF starts with `%PDF-`, a
 * JPEG with FF D8 FF, a PNG with its eight-byte signature. A renamed file of
 * another kind would only fail later, in the viewer.
 */
export function dokumentZgodnyZTypem(rozszerzenie: string, bytes: Uint8Array): boolean {
  const starts = (sig: number[]) => bytes.length >= sig.length && sig.every((b, i) => bytes[i] === b);
  switch (rozszerzenie) {
    case '.pdf': {
      // A few producers put a little junk before the header; readers allow 1 KB.
      const sig = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
      const end = Math.min(bytes.length, 1024) - sig.length;
      for (let i = 0; i <= end; i++) {
        if (sig.every((b, j) => bytes[i + j] === b)) return true;
      }
      return false;
    }
    case '.jpg':
    case '.jpeg':
      return starts([0xff, 0xd8, 0xff]);
    case '.png':
      return starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    default:
      return false;
  }
}

/** A real calendar day as `YYYY-MM-DD`, or null. */
function dzien(value: unknown): string | null {
  const s = String(value ?? '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : null;
}

/** A document's number and date as stored: trimmed, a real day or none. */
export function normalizeDokumentOpis(value: unknown): AdresDokumentOpis {
  const v = (value ?? {}) as Partial<AdresDokumentOpis>;
  return {
    numer: String(v.numer ?? '').trim().slice(0, 60),
    dataDokumentu: dzien(v.dataDokumentu),
  };
}

/** Newest first by the document's date, then by when it was added; an undated one after the dated. */
export function sortDokumenty(list: AdresDokument[]): AdresDokument[] {
  return [...list].sort((a, b) => {
    if (a.dataDokumentu !== b.dataDokumentu) {
      if (!a.dataDokumentu) return 1;
      if (!b.dataDokumentu) return -1;
      return b.dataDokumentu.localeCompare(a.dataDokumentu);
    }
    return b.dodanyAt.localeCompare(a.dodanyAt) || b.id - a.id;
  });
}

/** The documents by community, each list sorted. */
export function dokumentyWedlugAdresu(list: AdresDokument[]): Map<number, AdresDokument[]> {
  const out = new Map<number, AdresDokument[]>();
  for (const d of list) out.set(d.adresId, [...(out.get(d.adresId) ?? []), d]);
  for (const [id, docs] of out) out.set(id, sortDokumenty(docs));
  return out;
}
