/**
 * Picking, before the model is called, the part of the knowledge base a
 * question is about — so a question costs the same whether the base has 100
 * or 400 thousand characters, and the model does not have to guess which
 * module to open.
 *
 * Two kinds of find: whole sections ranked by the free search the panel's
 * "Z pomocy — bez AI" uses (`szukajWPomocy`), and single entries of the error
 * catalogue — a person pastes an error message word for word, so it is matched
 * by how much of an entry the question repeats, not by topic.
 */

import { POMOC, modulPomocy, rdzen, slowa, szukajWPomocy } from './index';

export interface DobranaSekcja {
  /** `modul#sekcja`, as the model addresses it. */
  id: string;
  modulTytul: string;
  tytul: string;
  tresc: string;
}

export interface OpcjeDoboru {
  /** Modules the model already has whole (the view's, the glossary) and the catalogue — never picked again. */
  pomin?: ReadonlySet<string>;
  maxSekcji?: number;
  /** Characters of sections to send; the best section goes in even when it alone is larger. */
  maxZnakow?: number;
  /** A section scoring below this share of the best one is left out. */
  progWzgledny?: number;
}

export const DOMYSLNY_DOBOR = { maxSekcji: 5, maxZnakow: 14_000, progWzgledny: 0.3 } as const;

/** The sections most likely to answer `fraza`, best first, within the budget. */
export function dobierzSekcje(fraza: string, opcje: OpcjeDoboru = {}): DobranaSekcja[] {
  const { maxSekcji, maxZnakow, progWzgledny } = { ...DOMYSLNY_DOBOR, ...opcje };
  const pomin = opcje.pomin ?? new Set<string>();
  // All the results, then the filter: the view's own module often owns the best-scoring sections.
  const kandydaci = szukajWPomocy(fraza, Number.MAX_SAFE_INTEGER).filter((w) => !pomin.has(w.modulId) && !modulPomocy(w.modulId)?.katalog);
  if (kandydaci.length === 0) return [];
  const prog = kandydaci[0].wynik * progWzgledny;
  const wybrane: DobranaSekcja[] = [];
  let znaki = 0;
  for (const w of kandydaci) {
    if (wybrane.length >= maxSekcji || w.wynik < prog) break;
    const sekcja = modulPomocy(w.modulId)?.sekcje.find((s) => s.id === w.sekcjaId);
    if (!sekcja) continue;
    const tresc = sekcja.tresc.trim();
    if (wybrane.length > 0 && znaki + tresc.length > maxZnakow) continue;
    wybrane.push({ id: `${w.modulId}#${w.sekcjaId}`, modulTytul: w.modulTytul, tytul: w.sekcjaTytul, tresc });
    znaki += tresc.length;
  }
  return wybrane;
}

// ---------------------------------------------------------------------------
// The error catalogue, entry by entry
// ---------------------------------------------------------------------------

interface WpisKatalogu {
  tekst: string;
  rdzenie: Set<string>;
}

let wpisyKatalogu: WpisKatalogu[] | null = null;

function katalog(): WpisKatalogu[] {
  wpisyKatalogu ??= POMOC.filter((m) => m.katalog).flatMap((m) =>
    m.sekcje.flatMap((s) =>
      s.tresc
        .split('\n')
        .filter((linia) => linia.startsWith('- '))
        .map((linia) => ({
          tekst: linia.slice(2).trim(),
          // `{file}`-style placeholders are filled in differently in every message: only the fixed words count.
          rdzenie: new Set(slowa(linia.replace(/\{[^}]*\}/g, ' ')).map(rdzen)),
        })),
    ),
  );
  return wpisyKatalogu;
}

/**
 * The catalogue entries a question repeats: most of an entry's words are in
 * the question (a pasted message), not merely some of them.
 */
export function dobierzKomunikaty(fraza: string, limit = 2): string[] {
  const pytanie = new Set(slowa(fraza).map(rdzen));
  if (pytanie.size < 3) return [];
  const trafione: { tekst: string; wynik: number }[] = [];
  for (const wpis of katalog()) {
    if (wpis.rdzenie.size < 3) continue;
    let wspolne = 0;
    for (const w of wpis.rdzenie) if (pytanie.has(w)) wspolne++;
    const pokrycie = wspolne / wpis.rdzenie.size;
    const krotki = wpis.rdzenie.size < 7;
    if (wspolne < (krotki ? 3 : 4) || pokrycie < (krotki ? 0.8 : 0.6)) continue;
    trafione.push({ tekst: wpis.tekst, wynik: pokrycie * Math.log(1 + wspolne) });
  }
  return trafione
    .sort((a, b) => b.wynik - a.wynik)
    .slice(0, limit)
    .map((t) => t.tekst);
}

// ---------------------------------------------------------------------------
// As the model reads it
// ---------------------------------------------------------------------------

/** The picked sections and catalogue entries as one block for the question's prefix; '' when nothing fits. */
export function blokFragmentow(sekcje: DobranaSekcja[], komunikaty: string[]): string {
  if (sekcje.length === 0 && komunikaty.length === 0) return '';
  const czesci = [
    '[Fragmenty bazy wiedzy dobrane automatycznie do tego pytania — to NIE cała baza: gdy nie wystarczają, sprawdź spis treści i użyj czytaj_pomoc albo szukaj_w_pomocy.',
    ...sekcje.map((s) => `## ${s.tytul} [${s.id}]\n${s.tresc}`),
  ];
  if (komunikaty.length > 0) {
    czesci.push(`## Komunikaty z katalogu błędów, które pasują do pytania [bledy]\n${komunikaty.map((k) => `- ${k}`).join('\n')}`);
  }
  return `${czesci.join('\n\n')}]`;
}
