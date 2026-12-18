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
}

/** Administracja → Asystent AI. */
export interface AsystentAdminStan {
  ustawienia: AsystentUstawienia;
  limit: AsystentLimitStan;
  /** This month, per account, most spent first. */
  wgKonta: { email: string; kosztUsd: number; odpowiedzi: number }[];
  /** Newest first, at most 200. */
  doPoprawy: AsystentDoPoprawy[];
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

export interface AsystentPytanie {
  /** The renderer's id for this question, carried by every event of its answer. */
  requestId: string;
  /** null = start a new conversation. */
  rozmowaId: number | null;
  tresc: string;
  kontekst: AsystentKontekst;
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

/** A conversation's label from its first question. */
export function tytulRozmowy(pytanie: string): string {
  const jedna = pytanie.replace(/\s+/g, ' ').trim();
  return jedna.length > 80 ? `${jedna.slice(0, 77).trimEnd()}…` : jedna;
}
