/**
 * The AI assistant's data as the main process, the renderer and the database
 * share it (supabase/asystent.sql).
 *
 * A conversation belongs to the account that started it: the panel lists and
 * opens only the signed-in person's own (`autorEmail`), and only its author can
 * delete one. Usage is kept apart (`AsystentZuzycieWpis`), one row per answer,
 * so deleting a conversation never gives back what it cost — the monthly limit
 * counts every answer the office paid for.
 */

export type AsystentRola = 'user' | 'assistant';

/** What the assistant looked at in the app to answer — shown under the answer. */
export interface AsystentSprawdzenie {
  /** The tool's name (`kontrahenci`, `pulpit` …). */
  narzedzie: string;
  /** "Kontrahenci: „ENERGA”" — what was looked up, in the person's words. */
  opis: string;
}

export interface AsystentWiadomosc {
  id: number;
  rozmowaId: number;
  rola: AsystentRola;
  tresc: string;
  /** The app's data the answer is based on (assistant only). */
  sprawdzenia: AsystentSprawdzenie[];
  /** The assistant said the knowledge base does not cover the question (assistant only). */
  nieWiem: boolean;
  /** 1 = 👍, -1 = 👎, null = not rated (assistant only). */
  ocena: 1 | -1 | null;
  /** What was wrong, typed with a 👎. */
  ocenaKomentarz: string;
  /** Marked as dealt with on the "Do poprawy" list, and by whom. Read only by Administracja and the backup. */
  poprawioneAt?: string | null;
  poprawioneBy?: string;
  /** The model that answered (assistant only). */
  model: string | null;
  /** What the answer cost, USD (assistant only). */
  kosztUsd: number;
  createdAt: string;
}

export interface AsystentRozmowa {
  id: number;
  autorEmail: string;
  /** The first question, shortened — the list's label. */
  tytul: string;
  createdAt: string;
  updatedAt: string;
}

/** A conversation as a backup carries it: with its messages. */
export interface AsystentRozmowaZWiadomosciami extends AsystentRozmowa {
  wiadomosci: AsystentWiadomosc[];
}

/** One answer's bill. */
export interface AsystentZuzycieWpis {
  id: number;
  autorEmail: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  kosztUsd: number;
  createdAt: string;
}

/** The one row of the assistant's shared settings (Administracja). */
export interface AsystentUstawienia {
  /** The office's monthly limit for every account together, USD. */
  limitUsd: number;
  /** The assistant's Claude model, one of `ASYSTENT_MODELE` — the same at every desk. */
  model: string;
  updatedAt: string | null;
  updatedBy: string;
}

/** Where this month stands against the limit. */
export interface AsystentLimitStan {
  limitUsd: number;
  wydanoUsd: number;
  /** `YYYY-MM`. */
  miesiac: string;
  /** The limit is used up: no question goes to the model until next month or a higher limit. */
  wyczerpany: boolean;
}

/** An answer someone rated 👎, or one where the assistant did not know — for fixing the knowledge base. */
export interface AsystentDoPoprawy {
  wiadomoscId: number;
  rozmowaId: number;
  autorEmail: string;
  pytanie: string;
  odpowiedz: string;
  ocena: 1 | -1 | null;
  ocenaKomentarz: string;
  nieWiem: boolean;
  createdAt: string;
  /** Null: still to fix. */
  poprawioneAt: string | null;
  poprawioneBy: string;
}

/** How many answers marked as fixed Administracja lists. */
export const MAX_POPRAWIONYCH = 50;

/** Administracja → Asystent AI. */
export interface AsystentAdminStan {
  ustawienia: AsystentUstawienia;
  limit: AsystentLimitStan;
  /** This month, per account, most spent first. */
  wgKonta: { email: string; kosztUsd: number; odpowiedzi: number }[];
  /** Still to fix, newest first, at most 200. */
  doPoprawy: AsystentDoPoprawy[];
  /** Marked as dealt with, last marked first, at most MAX_POPRAWIONYCH. */
  poprawione: AsystentDoPoprawy[];
}

/**
 * What a view tells the assistant about the screen in front of the person —
 * the review of a statement's transactions, for one. Sent with a question and
 * handed to the model only when it asks for it (the `biezacy_ekran` tool), so a
 * question about something else sends none of it.
 */
export interface AsystentEkran {
  /** "Przegląd transakcji — wyciąg PKO 2026-11.txt". */
  tytul: string;
  /** The screen's data, written by the view as compact plain text. */
  dane: string;
}

/** Where the person is when they ask. */
export interface AsystentKontekst {
  /** The app's view id (`converter`, `pulpit` …). */
  widok: string;
  zakladka?: string;
  ekran?: AsystentEkran | null;
}

/** A photo sent with a question — a screenshot, say. Seen by the model in that message only, never stored. */
export interface AsystentZdjecie {
  mime: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
  /** Base64, no `data:` prefix. */
  dane: string;
}

export const ZDJECIE_MIME: AsystentZdjecie['mime'][] = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
/** Photos in one message. */
export const MAX_ZDJEC = 4;
/** One photo's base64 length (≈ 4.5 MB of image) — the panel shrinks photos well below it. */
export const MAX_ZDJECIE_ZNAKOW = 6_000_000;

/** What is saved in the conversation in place of the photos, which are not kept. */
export function znacznikZdjec(ile: number): string {
  return ile === 1 ? '📷 (dołączono zdjęcie)' : `📷 (dołączono zdjęcia: ${ile})`;
}

export interface AsystentPytanie {
  /** The renderer's id for this question, carried by every event of its answer. */
  requestId: string;
  /** null = start a new conversation. */
  rozmowaId: number | null;
  tresc: string;
  kontekst: AsystentKontekst;
  /** Photos for this question only (at most `MAX_ZDJEC`). */
  zdjecia?: AsystentZdjecie[];
}

/** How an answer reaches the panel while it is being written. */
export type AsystentZdarzenie =
  | { requestId: string; typ: 'start'; rozmowa: AsystentRozmowa; pytanie: AsystentWiadomosc }
  | { requestId: string; typ: 'tekst'; delta: string }
  | { requestId: string; typ: 'sprawdzam'; sprawdzenie: AsystentSprawdzenie }
  | { requestId: string; typ: 'koniec'; wiadomosc: AsystentWiadomosc; limit: AsystentLimitStan }
  | {
      requestId: string;
      typ: 'blad';
      /** `limit`: the month's limit is used up — a friendly notice, not an error. `siec`: no connection. */
      kod: 'limit' | 'siec' | 'brakKlucza' | 'inny';
      komunikat: string;
      limit?: AsystentLimitStan;
    };

/** The longest question the panel sends. */
export const MAX_PYTANIE = 4000;

/**
 * The most one question may cost (USD), whatever is left of the month: eight model steps with long
 * answers could otherwise eat a good part of the monthly limit in one go. Also capped by what is left.
 */
export const MAX_KOSZT_PYTANIA_USD = 1;

/** A conversation's label from its first question. */
export function tytulRozmowy(pytanie: string): string {
  const jedna = pytanie.replace(/\s+/g, ' ').trim();
  return jedna.length > 80 ? `${jedna.slice(0, 77).trimEnd()}…` : jedna;
}

/** Photos as the main process trusts them: a known image type, base64 only, bounded in number and size. */
export function zdjeciaZ(raw: unknown): AsystentZdjecie[] {
  if (!Array.isArray(raw)) return [];
  const out: AsystentZdjecie[] = [];
  for (const item of raw.slice(0, MAX_ZDJEC)) {
    const z = (item ?? {}) as Partial<AsystentZdjecie>;
    if (!ZDJECIE_MIME.includes(z.mime as AsystentZdjecie['mime'])) continue;
    if (typeof z.dane !== 'string' || z.dane.length === 0 || z.dane.length > MAX_ZDJECIE_ZNAKOW) continue;
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(z.dane)) continue;
    out.push({ mime: z.mime as AsystentZdjecie['mime'], dane: z.dane });
  }
  return out;
}
