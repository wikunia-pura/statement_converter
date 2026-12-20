/**
 * The little markdown the assistant writes (paragraphs, lists, **bold**,
 * *italic*, `code`, and links into the app), parsed into plain data the panel
 * draws as React elements — never as HTML, so nothing the model writes can
 * become markup.
 */

export type Wstawka =
  | { typ: 'tekst'; tekst: string }
  | { typ: 'pogrubienie'; dzieci: Wstawka[] }
  | { typ: 'kursywa'; dzieci: Wstawka[] }
  | { typ: 'kod'; tekst: string }
  | { typ: 'link'; tekst: string; cel: CelLinku };

export type Blok =
  | { typ: 'akapit'; wstawki: Wstawka[] }
  | { typ: 'lista'; numerowana: boolean; start: number; punkty: Wstawka[][] };

/** Where an `ff:widok/<view>[/<tab>]` link leads. */
export interface CelLinku {
  widok: string;
  zakladka?: string;
}

/** The views a link may open, and the tabs each one has (the app's navigation ids). */
export const WIDOKI_LINKOW: Readonly<Record<string, readonly string[]>> = {
  pulpit: [],
  zadania: [],
  kalendarz: ['calendar', 'types', 'places'],
  zebrania: [],
  sprawozdania: [],
  plany: [],
  podatki: ['nieruchomosci', 'cit', 'pit', 'zus'],
  pozwy: [],
  przeglady: ['typy'],
  converter: ['convert', 'bookings', 'history'],
  podsumowanie: [],
  noty: [],
  scalanie: [],
  homebanking: [],
  odczyty: ['convert', 'history'],
  mailing: ['send', 'templates', 'types', 'fields', 'history'],
  podpis: ['sign', 'history'],
  adresy: [],
  kontrahenci: [],
  banki: [],
  conowego: [],
  settings: [],
};

/** A link's target, or null when it does not lead to a known place in the app. */
export function celLinku(href: string): CelLinku | null {
  const m = /^ff:widok\/([a-z]+)(?:\/([a-z]+))?\/?$/.exec(href.trim());
  if (!m) return null;
  const zakladki = WIDOKI_LINKOW[m[1]];
  if (!zakladki) return null;
  if (m[2] && !zakladki.includes(m[2])) return { widok: m[1] };
  return m[2] ? { widok: m[1], zakladka: m[2] } : { widok: m[1] };
}

/** Bold, italic, code and links within one line. Unclosed markers stay as text. */
export function parsujWstawki(tekst: string): Wstawka[] {
  const out: Wstawka[] = [];
  let bufor = '';
  const wypchnij = () => {
    if (bufor) out.push({ typ: 'tekst', tekst: bufor });
    bufor = '';
  };
  let i = 0;
  while (i < tekst.length) {
    const reszta = tekst.slice(i);
    if (reszta.startsWith('`')) {
      const koniec = tekst.indexOf('`', i + 1);
      if (koniec > i + 1) {
        wypchnij();
        out.push({ typ: 'kod', tekst: tekst.slice(i + 1, koniec) });
        i = koniec + 1;
        continue;
      }
    }
    if (reszta.startsWith('**')) {
      const koniec = tekst.indexOf('**', i + 2);
      if (koniec > i + 2) {
        wypchnij();
        out.push({ typ: 'pogrubienie', dzieci: parsujWstawki(tekst.slice(i + 2, koniec)) });
        i = koniec + 2;
        continue;
      }
    }
    if ((reszta[0] === '*' || reszta[0] === '_') && reszta[1] && reszta[1] !== ' ' && reszta[1] !== reszta[0]) {
      const znak = reszta[0];
      const koniec = tekst.indexOf(znak, i + 1);
      // `_` inside a word (snake_case, a file name) is not emphasis.
      const wSlowie = znak === '_' && i > 0 && /[\p{L}\p{N}]/u.test(tekst[i - 1]);
      if (koniec > i + 1 && tekst[koniec - 1] !== ' ' && !wSlowie) {
        wypchnij();
        out.push({ typ: 'kursywa', dzieci: parsujWstawki(tekst.slice(i + 1, koniec)) });
        i = koniec + 1;
        continue;
      }
    }
    if (reszta[0] === '[') {
      const m = /^\[([^\]\n]+)\]\(([^)\s]+)\)/.exec(reszta);
      if (m) {
        wypchnij();
        const cel = celLinku(m[2]);
        // Only links into the app: any other address is shown as its text.
        out.push(cel ? { typ: 'link', tekst: m[1], cel } : { typ: 'tekst', tekst: m[1] });
        i += m[0].length;
        continue;
      }
    }
    bufor += tekst[i];
    i += 1;
  }
  wypchnij();
  return out;
}

const PUNKT = /^\s*[-*•]\s+(.*)$/;
const NUMER = /^\s*(\d{1,3})[.)]\s+(.*)$/;

/** The answer as blocks: paragraphs and lists. Headings become bold paragraphs. */
export function parsujMarkdown(tekst: string): Blok[] {
  const bloki: Blok[] = [];
  let akapit: string[] = [];
  let lista: { numerowana: boolean; start: number; punkty: string[] } | null = null;

  const zamknijAkapit = () => {
    if (akapit.length) bloki.push({ typ: 'akapit', wstawki: parsujWstawki(akapit.join(' ')) });
    akapit = [];
  };
  const zamknijListe = () => {
    if (lista) {
      bloki.push({
        typ: 'lista',
        numerowana: lista.numerowana,
        start: lista.start,
        punkty: lista.punkty.map(parsujWstawki),
      });
    }
    lista = null;
  };

  for (const surowa of tekst.replace(/\r\n?/g, '\n').split('\n')) {
    const linia = surowa.trimEnd();
    if (!linia.trim()) {
      zamknijAkapit();
      zamknijListe();
      continue;
    }
    const punkt = PUNKT.exec(linia);
    const numer = NUMER.exec(linia);
    if (punkt || numer) {
      zamknijAkapit();
      const numerowana = !!numer;
      if (!lista || lista.numerowana !== numerowana) {
        zamknijListe();
        lista = { numerowana, start: numer ? Number(numer[1]) : 1, punkty: [] };
      }
      lista.punkty.push((numer ? numer[2] : punkt![1]).trim());
      continue;
    }
    const naglowek = /^#{1,6}\s+(.*)$/.exec(linia);
    if (naglowek) {
      zamknijAkapit();
      zamknijListe();
      bloki.push({ typ: 'akapit', wstawki: [{ typ: 'pogrubienie', dzieci: parsujWstawki(naglowek[1]) }] });
      continue;
    }
    // An indented line right after a list item continues that item.
    if (lista && /^\s{2,}\S/.test(surowa)) {
      const ostatni = lista.punkty.length - 1;
      lista.punkty[ostatni] = `${lista.punkty[ostatni]} ${linia.trim()}`;
      continue;
    }
    zamknijListe();
    akapit.push(linia.trim());
  }
  zamknijAkapit();
  zamknijListe();
  return bloki;
}
