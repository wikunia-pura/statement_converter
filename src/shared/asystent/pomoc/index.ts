/**
 * The assistant's knowledge base: how FileFunky works, module by module,
 * written from the code (not from the release notes — those tell what changed,
 * not what is). Shipped with the app, so an answer always describes the build
 * the person is running.
 *
 * KEEP IT TRUE. A release that changes how something behaves fixes the module
 * describing it in the same commit as the version bump, and `npm run
 * assistant:eval` passes before the tag — the same standing rule as the "Co
 * nowego" entry. A wrong sentence here is a wrong answer in every office.
 *
 * How it reaches the model (src/main/asystent/prompt.ts): in three layers, so
 * a question costs the same however big the base grows. (1) Always, in cached
 * blocks: the rules, the table of contents and the glossary. (2) The module(s)
 * of the view the person is on. (3) The sections that fit THIS question, found
 * by the search below before the model is called (`dobierzFragmenty`,
 * dobor.ts) and put in front of the question — the model does not have to
 * guess which module to open. Anything else it reads itself with the
 * `czytaj_pomoc` / `szukaj_w_pomocy` tools. There is no size limit on the
 * base as a whole (only on the table of contents and on one module — see the
 * test): sending all of it with every question would grow the bill with the
 * base and, past 100K tokens, make Haiku 5.5 five times dearer.
 *
 * The same text feeds the panel's free search (`szukajWPomocy`), shown at once
 * while the model is still writing — and the only help there is when the
 * limit is used up or the network is down.
 *
 * HOW TO WRITE IT. People do not ask about screens, they ask how to get their
 * work done ("jak przekonwertować wyciąg?", "co znaczy szare kółko?", "Marysi
 * nie będzie w piątek, gdzie to wpisać?"). The first months of 👎 were all
 * questions like these, asked about things the base DID describe — under the
 * name of a screen, in words nobody uses, after three paragraphs of edge
 * cases. So, for every section:
 *  1. Start from the question. `pytania` holds 2–4 wordings a person who does
 *     not know the button's name would really type; write them BEFORE the text.
 *     They are how the search finds the section, so use the office's words,
 *     not the app's ("urlop", not "typ spotkania").
 *  2. The first sentence answers the first of them: what to click, starting
 *     from the menu. The usual way first, the manual or rare way second,
 *     exceptions and explanations last.
 *  3. What a person SEES (a colour, a badge, a dash, a greyed-out button) is
 *     described by its look and by what to do about it, not only by its name.
 *  4. Say what the app does NOT do when people will expect it to, with the
 *     way around it. Without that sentence the assistant can only say "nie wiem".
 *  5. One section, one matter. Past ~3,500 characters split it: five sections
 *     share the 14,000 characters a question gets (dobor.ts).
 *  6. A new everyday task ("how do I…" that any new employee will ask) also
 *     gets its line in the `poradnik` module, which goes with every question.
 *  7. A screen that was renamed or moved is renamed in every module: search
 *     the base for its old name.
 * Then put the plain question into scripts/assistant-eval.ts (made-up data),
 * asked from the views a person would be on — not only from the feature's own.
 */

import { MODULY } from './moduly';

export interface PomocSekcja {
  /** Unique within its module; `modul#sekcja` names it everywhere. */
  id: string;
  tytul: string;
  /**
   * What a person would type to get here, in their own words (2–4 wordings,
   * see "How to write it" above). Only the search reads them; they are not
   * sent to the model. Empty only in a reference catalogue's sections.
   */
  pytania: string[];
  /** Markdown-lite: paragraphs, `- ` lists, `**bold**`. */
  tresc: string;
}

export interface PomocModul {
  id: string;
  tytul: string;
  /** One line for the table of contents: what the module is for. */
  opis: string;
  /** The app's view ids this module describes; the first view's module goes into the prompt. */
  widoki: string[];
  /**
   * A reference catalogue (the error messages): the table of contents lists it
   * without its sections' titles, and the search finds its entries one by one
   * (`dobierzKomunikaty`) instead of whole sections.
   */
  katalog?: boolean;
  sekcje: PomocSekcja[];
}

export const POMOC: readonly PomocModul[] = MODULY;

/**
 * The release this knowledge base was last checked against. Every release that
 * changes what the app does updates the base (Wiktor: "koniecznie"), so a test
 * fails once release-notes.ts carries a newer release: go through that
 * release's changes, fix the modules they touch, then set this to its version.
 */
export const POMOC_WERSJA = '16.3.0';

export function modulPomocy(id: string): PomocModul | null {
  return POMOC.find((m) => m.id === id) ?? null;
}

/** The module describing a view, or null for a view without one. */
export function modulDlaWidoku(widok: string): PomocModul | null {
  return POMOC.find((m) => m.widoki.includes(widok)) ?? null;
}

/** A module as the model reads it. */
export function tekstModulu(m: PomocModul): string {
  return [`# ${m.tytul} [${m.id}]`, m.opis, '', ...m.sekcje.map((s) => `## ${s.tytul} [${m.id}#${s.id}]\n${s.tresc.trim()}\n`)].join(
    '\n',
  );
}

/** Every module and its sections' titles — what the model knows it can read. */
export function spisTresci(): string {
  return POMOC.map(
    (m) => `- ${m.id} — ${m.tytul}: ${m.opis}${m.katalog ? '' : `\n  Sekcje: ${m.sekcje.map((s) => s.tytul).join('; ')}`}`,
  ).join('\n');
}

// ---------------------------------------------------------------------------
// Search without AI
// ---------------------------------------------------------------------------

const DIAKRYTYKI: Record<string, string> = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };

function normalizuj(text: string): string {
  return text.toLowerCase().replace(/[ąćęłńóśźż]/g, (c) => DIAKRYTYKI[c] ?? c);
}

/** Words that say nothing about the topic — "program", "aplikacja" too: every question is about it. */
const POMIJANE = new Set(
  'a i o u w z ze na do od po za co jak jako jaki jaka jakie czy to jest sa są sie się nie tak ten ta te tego tej ktory który ktora która moge mogę mozna można mam ma byc być kiedy gdzie dlaczego czemu jesli jeśli albo lub oraz ale bo by mi mnie ja my wy oni ich jego jej tu tam juz już jeszcze tylko prosze proszę zrobic zrobić nam nas was umiem chce chcę trzeba program programu programie aplikacja aplikacje aplikację aplikacji the and'
    .split(' ')
    .map(normalizuj),
);

/** Polish inflects: two words match when they share a stem of up to 5 letters ("wyciągu" ~ "wyciągi"). */
export function rdzen(word: string): string {
  return word.length > 5 ? word.slice(0, 5) : word;
}

/** Verb prefixes that change a word's stem without changing its topic ("zaktualizować" ~ "aktualizacja"). */
const PRZEDROSTKI = ['prze', 'roz', 'za', 'wy', 'po', 'od', 'na', 'do', 'z'];

/**
 * The stems a question's word may match: its own and, for a long word, the one
 * without a verb prefix — but only a stem the base really uses, so a word that
 * merely starts like a prefixed verb ("zadłużenie") does not match by accident.
 */
function rdzenieZapytania(word: string, uzywane: Map<string, number>): string[] {
  if (word.length < 9) return [rdzen(word)];
  const bezPrzedrostka = PRZEDROSTKI.filter((p) => word.startsWith(p) && word.length - p.length >= 6)
    .map((p) => rdzen(word.slice(p.length)))
    .filter((r) => uzywane.has(r));
  return [rdzen(word), ...bezPrzedrostka];
}

export function slowa(text: string): string[] {
  return normalizuj(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !POMIJANE.has(w));
}

export interface WynikPomocy {
  modulId: string;
  modulTytul: string;
  sekcjaId: string;
  sekcjaTytul: string;
  /** The section's opening, for the result list. */
  fragment: string;
  wynik: number;
}

interface IndeksSekcji {
  modul: PomocModul;
  sekcja: PomocSekcja;
  tytul: Set<string>;
  /** The stems of each of the section's own questions. */
  pytania: Set<string>[];
  tresc: Map<string, number>;
}

interface Indeks {
  sekcje: IndeksSekcji[];
  /** How many sections use each stem — a word found everywhere ("wspólnota") says little. */
  wystapienia: Map<string, number>;
}

let indeks: Indeks | null = null;

function zbudujIndeks(): Indeks {
  const sekcje = POMOC.flatMap((modul) =>
    modul.sekcje.map((sekcja) => {
      const tresc = new Map<string, number>();
      for (const w of slowa(sekcja.tresc)) tresc.set(rdzen(w), (tresc.get(rdzen(w)) ?? 0) + 1);
      return {
        modul,
        sekcja,
        tytul: new Set(slowa(`${sekcja.tytul} ${modul.tytul}`).map(rdzen)),
        pytania: sekcja.pytania.map((p) => new Set(slowa(p).map(rdzen))),
        tresc,
      };
    }),
  );
  const wystapienia = new Map<string, number>();
  for (const s of sekcje) {
    for (const w of new Set([...s.tytul, ...s.pytania.flatMap((p) => [...p]), ...s.tresc.keys()])) wystapienia.set(w, (wystapienia.get(w) ?? 0) + 1);
  }
  return { sekcje, wystapienia };
}

function fragmentOf(tresc: string): string {
  const plain = tresc
    .replace(/\*\*/g, '')
    .replace(/^- /gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > 220 ? `${plain.slice(0, 217).trimEnd()}…` : plain;
}

/** Reference modules (glossary, error catalogue) answer a question only when nothing describes it better. */
const MODULY_POMOCNICZE = new Set(['slownik', 'bledy']);

/** How closely a question repeats one of the section's own: the shared share of their words, 0–1. */
function zgodnoscZPytaniem(rdzenie: Set<string>, pytania: Set<string>[]): number {
  let najlepsza = 0;
  for (const p of pytania) {
    if (p.size === 0) continue;
    let wspolne = 0;
    for (const r of p) if (rdzenie.has(r)) wspolne++;
    najlepsza = Math.max(najlepsza, wspolne / (p.size + rdzenie.size - wspolne));
  }
  return najlepsza;
}

/**
 * The sections a question is most likely about, best first. A word in a
 * section's title or in one of its `pytania` weighs more than one in its text,
 * a rare word more than a common one, repeats in the text less and less, and a
 * word the question repeats counts once. A question that repeats most of one of
 * the section's own questions lifts the section up to three times.
 */
export function szukajWPomocy(fraza: string, limit = 5): WynikPomocy[] {
  if (slowa(fraza).length === 0) return [];
  indeks ??= zbudujIndeks();
  const uzywane = indeks.wystapienia;
  const pytanie = [...new Map(slowa(fraza).map((w) => [rdzen(w), rdzenieZapytania(w, uzywane)] as const)).values()];
  const rdzeniePytania = new Set(slowa(fraza).map(rdzen));
  const n = indeks.sekcje.length;
  const wyniki: WynikPomocy[] = [];
  for (const s of indeks.sekcje) {
    let wynik = 0;
    let trafione = 0;
    for (const rdzenie of pytanie) {
      // Of a word's possible stems the one the section holds most firmly counts.
      const wPytaniach = (r: string) => s.pytania.some((p) => p.has(r));
      const w = rdzenie.find((r) => s.tytul.has(r)) ?? rdzenie.find(wPytaniach) ?? rdzenie.reduce((a, b) => ((s.tresc.get(b) ?? 0) > (s.tresc.get(a) ?? 0) ? b : a));
      const wTytule = s.tytul.has(w);
      const wTresci = s.tresc.get(w) ?? 0;
      const wPytaniu = wPytaniach(w);
      if (!wTytule && !wPytaniu && !wTresci) continue;
      trafione++;
      // A rare word decides more than a common one; repeats in the text add less and less.
      const waga = Math.log(1 + n / (indeks.wystapienia.get(w) ?? 1));
      wynik += waga * ((wTytule ? 4 : wPytaniu ? 3 : 0) + (wTresci ? Math.min(1 + Math.log2(wTresci), 2.5) : 0));
    }
    if (trafione === 0) continue;
    // A section that answers more of the question's words wins over one that repeats a single word.
    wynik *= trafione / pytanie.length;
    wynik *= 1 + 2 * zgodnoscZPytaniem(rdzeniePytania, s.pytania);
    if (MODULY_POMOCNICZE.has(s.modul.id)) wynik *= 0.1;
    wyniki.push({
      modulId: s.modul.id,
      modulTytul: s.modul.tytul,
      sekcjaId: s.sekcja.id,
      sekcjaTytul: s.sekcja.tytul,
      fragment: fragmentOf(s.sekcja.tresc),
      wynik,
    });
  }
  return wyniki.sort((a, b) => b.wynik - a.wynik).slice(0, limit);
}
