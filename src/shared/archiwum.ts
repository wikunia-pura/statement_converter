/**
 * Pliki z historii w chmurze — the rules and the pure parts: how a file is
 * keyed, whether it is compressed, what object it becomes, the space limits,
 * and which files a clean-up deletes. The I/O (queue, uploads, the clean-up,
 * "Otwórz" falling back to the cloud) is in main/archiwum.ts; the bucket, the
 * table and the functions in supabase/archiwum-pliki.sql.
 *
 * The cloud is an EXTRA copy: every file stays where it was written. When the
 * space runs short, the files of the oldest entries go — never a history row.
 */
import type { ArchiwumZrodlo } from './types';

/** Private bucket created by supabase/archiwum-pliki.sql. */
export const ARCHIWUM_BUCKET = 'archiwum';

/** The bucket's `file_size_limit` (the Free plan's maximum); a larger file is not sent. */
export const ARCHIWUM_MAX_BYTES = 50 * 1024 * 1024;

/** A compressed object never unpacks past this when it is opened. */
export const ARCHIWUM_MAX_UNPACKED_BYTES = 200 * 1024 * 1024;

/**
 * Defaults, each overridable by a row of app_config (`archiwum_limit_mb`,
 * `archiwum_prog_porzadkow`, `archiwum_prog_docelowy`) — signed-in users only
 * read app_config, so the override is a SQL line, not a click.
 */
export const ARCHIWUM_DOMYSLNE = { limitMb: 1000, progPorzadkow: 85, progDocelowy: 70 } as const;

/** What a file is within its entry. */
export type ArchiwumRola =
  | 'wyciag'
  | 'ksiegowy'
  | 'podglad'
  | 'pdf'
  | 'zrodlo'
  | 'wynik'
  | 'zalacznik'
  | 'podpisany';

/** An object name: the SHA-256 of the bytes, the extension, `.gz` when compressed. */
export const ARCHIWUM_OBIEKT = /^[0-9a-f]{64}(\.[a-z0-9]{1,16})?(\.gz)?$/;

/**
 * A path as "Otwórz" looks it up: forward slashes, no doubled or trailing ones,
 * lower case (Windows paths ignore case, and one office never has two files
 * differing only in it). A leading `//` (a network share) stays.
 */
export function kluczSciezki(p: string): string {
  return String(p ?? '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/(?!^)\/{2,}/g, '/')
    .replace(/(.)\/+$/, '$1')
    .toLowerCase();
}

/**
 * A file of the folder scan, by its path inside the statements folder — the
 * folder is shared but mounted differently on every computer, so the absolute
 * path would find it only on the computer that sent it.
 */
export function kluczSkanu(relPath: string): string {
  return `skan:${kluczSciezki(relPath).replace(/^\/+/, '')}`;
}

/**
 * `filePath` inside `root`, as a path relative to it with `/` — or null when it
 * is not inside (or is the folder itself). Compared like the keys: case and
 * separators do not matter.
 */
export function wzglednaWFolderze(root: string, filePath: string): string | null {
  const r = kluczSciezki(root);
  const f = kluczSciezki(filePath);
  if (!r || !f.startsWith(`${r}/`)) return null;
  const rest = f.slice(r.length + 1);
  return rest && !rest.split('/').includes('..') ? rest : null;
}

/**
 * Text compresses five to ten times; PDFs, archives and Office's zipped
 * formats do not, so they go as they are. The old binary `.xls` is mostly
 * padding and shrinks well.
 */
const KOMPRESOWANE = new Set([
  '.txt', '.xml', '.sta', '.mt940', '.940', '.942', '.exp', '.csv', '.json', '.htm', '.html', '.xls',
]);

export function kompresowac(nazwa: string): boolean {
  const m = /\.[a-z0-9]{1,16}$/.exec(String(nazwa ?? '').toLowerCase());
  return m !== null && KOMPRESOWANE.has(m[0]);
}

/** The object a file becomes; the same bytes under the same extension are one object. */
export function nazwaObiektu(sha256: string, nazwa: string, gzip: boolean): string {
  const m = /\.([a-z0-9]{1,16})$/.exec(String(nazwa ?? '').toLowerCase());
  return `${sha256.toLowerCase()}${m ? `.${m[1]}` : ''}${gzip ? '.gz' : ''}`;
}

/** The limits in bytes: the space counted on, where a clean-up starts, and where it stops. */
export interface ArchiwumProgi {
  limit: number;
  porzadki: number;
  docelowy: number;
}

/**
 * From app_config's text values (or the defaults). Nonsense — a negative
 * limit, a target above the start — falls back to the default rather than
 * letting a typo delete everything.
 */
export function progiZ(limitMb?: string | null, progPorzadkow?: string | null, progDocelowy?: string | null): ArchiwumProgi {
  const liczba = (v: string | null | undefined, def: number, min: number, max: number): number => {
    const n = Number(String(v ?? '').trim().replace(',', '.'));
    return Number.isFinite(n) && n >= min && n <= max ? n : def;
  };
  const mb = liczba(limitMb, ARCHIWUM_DOMYSLNE.limitMb, 50, 10_000_000);
  let start = liczba(progPorzadkow, ARCHIWUM_DOMYSLNE.progPorzadkow, 10, 99);
  let cel = liczba(progDocelowy, ARCHIWUM_DOMYSLNE.progDocelowy, 5, 98);
  if (cel >= start) {
    start = ARCHIWUM_DOMYSLNE.progPorzadkow;
    cel = ARCHIWUM_DOMYSLNE.progDocelowy;
  }
  const limit = Math.round(mb * 1024 * 1024);
  return { limit, porzadki: Math.floor((limit * start) / 100), docelowy: Math.floor((limit * cel) / 100) };
}

/** What a clean-up needs to know of a row. */
export interface WierszPorzadkow {
  id: number;
  wpis: string;
  wpisAt: string;
  obiekt: string;
  rozmiar: number;
}

export interface PlanPorzadkow {
  /** Rows to delete. */
  wiersze: number[];
  /** Objects no row will describe any more — to delete from the bucket. */
  obiekty: string[];
  /** Bytes the deleted objects held. */
  zwolnione: number;
  /** Entries whose files go. */
  wpisy: number;
}

/**
 * Which files go to free `potrzeba` bytes: whole entries, oldest first (an
 * entry's time is its newest row's, ties by key), until enough is freed. An
 * object several rows share (the same statement under two entries) is freed —
 * and counted — only when the last of them goes.
 */
export function planujPorzadki(wiersze: WierszPorzadkow[], potrzeba: number): PlanPorzadkow {
  const plan: PlanPorzadkow = { wiersze: [], obiekty: [], zwolnione: 0, wpisy: 0 };
  if (!(potrzeba > 0) || wiersze.length === 0) return plan;

  const odwolania = new Map<string, number>();
  const rozmiar = new Map<string, number>();
  const wpisy = new Map<string, { at: string; wiersze: WierszPorzadkow[] }>();
  for (const w of wiersze) {
    odwolania.set(w.obiekt, (odwolania.get(w.obiekt) ?? 0) + 1);
    rozmiar.set(w.obiekt, Math.max(rozmiar.get(w.obiekt) ?? 0, Number(w.rozmiar) || 0));
    const wpis = wpisy.get(w.wpis);
    if (wpis) {
      wpis.wiersze.push(w);
      if (w.wpisAt > wpis.at) wpis.at = w.wpisAt;
    } else {
      wpisy.set(w.wpis, { at: w.wpisAt, wiersze: [w] });
    }
  }

  const kolejnosc = [...wpisy.entries()].sort(([ka, a], [kb, b]) => {
    const ta = Date.parse(a.at);
    const tb = Date.parse(b.at);
    if (ta !== tb) return (Number.isNaN(ta) ? 0 : ta) - (Number.isNaN(tb) ? 0 : tb);
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });

  for (const [, wpis] of kolejnosc) {
    if (plan.zwolnione >= potrzeba) break;
    plan.wpisy += 1;
    for (const w of wpis.wiersze) {
      plan.wiersze.push(w.id);
      const zostalo = (odwolania.get(w.obiekt) ?? 1) - 1;
      odwolania.set(w.obiekt, zostalo);
      if (zostalo === 0) {
        plan.obiekty.push(w.obiekt);
        plan.zwolnione += rozmiar.get(w.obiekt) ?? 0;
      }
    }
  }
  return plan;
}

/**
 * A file waiting on this computer to be sent. The file is read only when it is
 * its turn, so a file that is gone by then is simply dropped.
 */
export interface ArchiwumZadanie {
  zrodlo: ArchiwumZrodlo;
  wpis: string;
  wpisAt: string;
  adresNazwa: string | null;
  rola: ArchiwumRola;
  /** Where the file is on this computer. */
  sciezka: string;
  /** What "Otwórz" will look it up by (see `kluczSciezki` / `kluczSkanu`). */
  klucz: string;
  /**
   * For a file of an older entry (catching up): proof the file is still the
   * one the entry made — its SHA-1 must be this (the statements' hashes the
   * history keeps)…
   */
  sha1?: string;
  /** …or it must not have changed after this instant. */
  najpozniej?: string;
  proby: number;
  dodano: string;
}

/** The queue never grows past this; the oldest waiting files make room. */
export const ARCHIWUM_KOLEJKA_MAX = 5000;

/**
 * The queue with `nowe` added: a file already waiting under the same key for
 * the same entry is not added twice, and past `max` the oldest go.
 */
/**
 * The catch-up's candidates, once per place: the newest entry's wins (a row
 * would move there anyway), newest first — what fits in the queue goes first,
 * and the clean-up takes the oldest anyway.
 */
export function kandydaciNadrabiania(kandydaci: ArchiwumZadanie[]): ArchiwumZadanie[] {
  const naKlucz = new Map<string, ArchiwumZadanie>();
  for (const k of kandydaci) {
    const jest = naKlucz.get(k.klucz);
    if (!jest || Date.parse(k.wpisAt) > Date.parse(jest.wpisAt)) naKlucz.set(k.klucz, k);
  }
  return [...naKlucz.values()].sort((a, b) => Date.parse(b.wpisAt) - Date.parse(a.wpisAt));
}

export function dodajDoKolejki(
  kolejka: ArchiwumZadanie[],
  nowe: ArchiwumZadanie[],
  max: number = ARCHIWUM_KOLEJKA_MAX,
): ArchiwumZadanie[] {
  const klucz = (z: ArchiwumZadanie) => `${z.wpis}|${z.klucz}`;
  const juz = new Set(kolejka.map(klucz));
  const dodane = [...kolejka];
  for (const z of nowe) {
    if (!z.klucz || !z.sciezka || juz.has(klucz(z))) continue;
    juz.add(klucz(z));
    dodane.push(z);
  }
  return dodane.length > max ? dodane.slice(dodane.length - max) : dodane;
}
