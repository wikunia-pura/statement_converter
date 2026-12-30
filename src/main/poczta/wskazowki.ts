/**
 * What the code itself can say about a mail before the AI reads it: whom the
 * mail greets, who of the office wrote the reply it quotes, who has the thread,
 * whose community the subject names. Exact where the model would only guess — and
 * each costs a line of the request, not a list. They go to the model as hints;
 * the model still reads the mail and decides.
 */
import { normalizeAccount } from '../../shared/account-extractor';
import { bezDiakrytykow, bezOgonkow, czyMianownikImienia, czyToImie, czyToNazwisko, czyWolaczImienia } from '../../shared/imiona';
import { czyOsobista, type PocztaHistoriaNadawcy, type PocztaWiadomosc, type PocztaWiadomoscSzczegoly } from '../../shared/poczta';
import type { AiAdres, AiOsoba, KontekstAi } from './pocztaAi';

/** An address as compared. */
export const maly = (email: string | null | undefined): string => (email ?? '').trim().toLowerCase();

/** "Kasia Test <kasia@example.test>", as a hint names a person. */
export function opisOsoby(o: AiOsoba): string {
  return o.imie ? `${o.imie} <${maly(o.email)}>` : maly(o.email);
}

/** The addresses written in a text, lower-cased — compared whole: "ola@" is not inside "karola@". */
function emaileWTekscie(tekst: string): Set<string> {
  return new Set((tekst.toLowerCase().match(/[^\s<>()[\],;:"']+@[^\s<>()[\],;:"']+/g) ?? []).map((e) => e.replace(/\.+$/, '')));
}

function imieINazwisko(o: AiOsoba): { imie: string; nazwisko: string } {
  const slowa = o.imie.trim().split(/\s+/).filter(Boolean);
  return { imie: slowa[0] ?? '', nazwisko: slowa.length > 1 ? slowa[slowa.length - 1] : '' };
}

/* ------------------------------ People ------------------------------ */

/**
 * Whose personal mailbox the mail is in: the person of its address, or else the
 * account it was connected from — one computer may read a colleague's mailbox.
 * Null for the shared mailbox and for a mailbox of nobody on the list.
 */
export function wlascicielSkrzynki(
  w: Pick<PocztaWiadomosc, 'skrzynkaKlucz' | 'wlascicielEmail'>,
  osoby: readonly AiOsoba[],
): AiOsoba | null {
  if (!czyOsobista(w)) return null;
  const adres = maly(w.skrzynkaKlucz?.split(':').pop());
  const poAdresie = (email: string): AiOsoba | undefined => osoby.find((o) => maly(o.email) !== '' && maly(o.email) === email);
  return poAdresie(adres) ?? poAdresie(maly(w.wlascicielEmail)) ?? null;
}

const GRZECZNOSCI = new Set(
  'dzien dobry wieczor witam witaj czesc hej hejka szanowna szanowny droga drogi mila mily pani pan panie panu do'.split(' '),
);
const PAN = new Set(['pani', 'pan', 'panie', 'panu']);
/** Words a mail ends with: a name after them is who signs, not who is greeted. */
const ZAKONCZENIE = /^(?:pozdraw|dziekuj|dzieki|z powaz|z wyraz|z gory|serdeczn|lacze)/;
const CIAG_DALSZY = new Set('dziekuje dziekujemy dzieki bardzo serdecznie pozdrawiam'.split(' '));
/** A greeting stands at the top; further down a name is somebody the mail talks about. */
const POWITANIE_LINIE = 3;

/**
 * The people of the office a mail greets by name: "Dzień dobry, Pani Katarzyno"
 * is Kasia. Several when the name alone fits several ("Panie Pawle"); empty when
 * the greeting names nobody, or somebody with another surname. A name the
 * sentence goes on after counts only in the form of address: "Pani Kasiu proszę"
 * greets, "Pani Kasia obiecała" talks about her. `nadawca`: the sender's own
 * name — "Dzień dobry, Jan Kowalski" introduces, it does not greet.
 */
export function adresaciPowitania(tekst: string, osoby: readonly AiOsoba[], nadawca = ''): AiOsoba[] {
  const linie = tekst
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, POWITANIE_LINIE);
  const nadawcy = nadawca.match(/\p{L}+/gu) ?? [];
  for (const [nrLinii, linia] of linie.entries()) {
    const koniec = ZAKONCZENIE.test(bezOgonkow(linia));
    const znalezione = powitaniWLinii(linia, osoby, nadawcy, { pierwsza: nrLinii === 0, koniec });
    if (znalezione.length) return znalezione;
    if (koniec) break;
  }
  return [];
}

function powitaniWLinii(
  linia: string,
  osoby: readonly AiOsoba[],
  nadawcy: readonly string[],
  gdzie: { pierwsza: boolean; koniec: boolean },
): AiOsoba[] {
  const slowa = [...linia.matchAll(/\p{L}+/gu)].map((m) => ({ s: m[0], k: bezOgonkow(m[0]), od: m.index, do: m.index + m[0].length }));
  let i = 0;
  while (i < slowa.length && (GRZECZNOSCI.has(slowa[i].k) || (gdzie.koniec && CIAG_DALSZY.has(slowa[i].k)))) i++;
  const imieSlowo = slowa[i];
  if (!imieSlowo) return [];
  const poPan = i > 0 && PAN.has(slowa[i - 1].k);
  const wielka = (s: string): boolean => /^\p{Lu}/u.test(s);
  /** The phrase ends after this word: the line does, or a mark that is not an apostrophe or a bracket. */
  const zamkniete = (n: number): boolean => /^\s*(?:$|[,!.:;–-])/.test(linia.slice(slowa[n].do));
  const nastepne = slowa[i + 1];
  const obok = nastepne && wielka(nastepne.s) && /^\s+$/.test(linia.slice(imieSlowo.do, nastepne.od)) ? nastepne.s : null;
  const obokZamkniete = obok !== null && zamkniete(i + 1);

  const poImieniu = osoby.filter((o) => {
    const { imie, nazwisko } = imieINazwisko(o);
    if (!imie || !czyToImie(imieSlowo.s, imie)) return false;
    const wolacz = czyWolaczImienia(imieSlowo.s, imie);
    // "ale", "ola" inside a sentence are no names; a mail typed without capitals still says "pani kasiu".
    if (!wielka(imieSlowo.s) && !(wolacz && poPan)) return false;
    // Another surname, when the phrase ends with it; "Pani Aleksandro Wysyłam pismo" has none.
    const toNazwisko = obok !== null && nazwisko !== '' && czyToNazwisko(obok, nazwisko);
    if (obokZamkniete && nazwisko && !toNazwisko) return false;
    if (wolacz) return i > 0 || zamkniete(i) || obokZamkniete;
    if (gdzie.koniec || nadawcy.some((n) => czyMianownikImienia(n, imie))) return false;
    if (i > 0) return zamkniete(i) || obokZamkniete;
    // "Kasia," alone at the very top greets; anywhere else it is a signature.
    return gdzie.pierwsza && /^\s*[,!]\s*$/.test(linia.slice(slowa[toNazwisko ? i + 1 : i].do));
  });
  // A surname written beside the name tells two colleagues apart also in the middle of a sentence.
  const zNazwiskiem = obok === null ? [] : poImieniu.filter((o) => czyToNazwisko(obok, imieINazwisko(o).nazwisko));
  if (zNazwiskiem.length) return zNazwiskiem;
  if (poImieniu.length) return poImieniu;
  if (!poPan || !wielka(imieSlowo.s) || !zamkniete(i)) return [];
  return osoby.filter((o) => {
    const { nazwisko } = imieINazwisko(o);
    return nazwisko !== '' && czyToNazwisko(imieSlowo.s, nazwisko);
  });
}

const LINIA_AUTORA = /^\W*(?:od|from|nadawca)\W*:|(?:pisze|napisa[łl]\(?a?\)?|wrote)\s*:?\s*$/iu;

/** The person of the office who wrote the newest quoted message that is the office's: by its header or its signature. */
export function autorZBiura(cytat: string, osoby: readonly AiOsoba[]): AiOsoba | null {
  for (const surowa of cytat.split('\n')) {
    const linia = surowa.trim();
    if (!linia) continue;
    const autor = LINIA_AUTORA.test(linia);
    const slowa = linia.match(/\p{L}+/gu) ?? [];
    for (const o of osoby) {
      if (autor && emaileWTekscie(linia).has(maly(o.email))) return o;
      const { imie, nazwisko } = imieINazwisko(o);
      if (!imie || !nazwisko) continue;
      const podpis = slowa.length === 2;
      if (!autor && !podpis) continue;
      if (slowa.some((s, n) => czyMianownikImienia(s, imie) && n + 1 < slowa.length && bezOgonkow(slowa[n + 1]) === bezOgonkow(nazwisko))) return o;
    }
  }
  return null;
}

/** Who already has the thread: assigned by a person, or — with nobody assigned — proposed for its last mail. */
function prowadzacyWatek(watek: readonly PocztaWiadomosc[], osoby: readonly AiOsoba[]): { osoba: AiOsoba; przypisana: boolean } | null {
  const znajdz = (email: string | null | undefined): AiOsoba | undefined => (email ? osoby.find((o) => maly(o.email) === maly(email)) : undefined);
  const odKonca = [...watek].reverse();
  for (const w of odKonca) {
    const osoba = znajdz(w.przypisanyEmail);
    if (osoba) return { osoba, przypisana: true };
  }
  for (const w of odKonca) {
    const osoba = znajdz(w.ai?.proponowanyEmail);
    if (osoba) return { osoba, przypisana: false };
  }
  return null;
}

/**
 * Who takes the next matter among colleagues who answer for exactly the same thing: the
 * one with the fewest open mails (ties: the order of the list). Decided here, so
 * the model neither compares numbers nor explains its choice with them.
 */
export function kolejka(k: KontekstAi): string[] {
  const grupy = new Map<string, AiOsoba[]>();
  for (const o of k.osoby) {
    const zakres = bezOgonkow(o.zakres).replace(/\s+/g, ' ').trim();
    if (zakres) grupy.set(zakres, [...(grupy.get(zakres) ?? []), o]);
  }
  const wynik: string[] = [];
  for (const grupa of grupy.values()) {
    if (grupa.length < 2) continue;
    const otwarte = (o: AiOsoba): number => k.obciazenie?.[maly(o.email)] ?? 0;
    const nastepna = grupa.reduce((a, b) => (otwarte(b) < otwarte(a) ? b : a));
    wynik.push(`For matters of "${grupa[0].zakres.trim()}" propose ${opisOsoby(nastepna)}, unless another colleague already deals with it.`);
  }
  return wynik;
}

/* ----------------------------- History ----------------------------- */

/** How many kinds of matter the hint on a sender's earlier mails lists. */
const HISTORIA_MAX_SPRAW = 4;

/**
 * What the office's own decisions on a sender's earlier mails teach: who took
 * which kind of matter (the latest decision of each kind), and the community the
 * people — not the AI — put there. The community is said only when all those
 * mails point at one, and never fills an empty field by itself: a contractor
 * writes about many buildings. Not for a colleague, whose mails are about
 * everything, nor in a personal mailbox, which has its owner.
 */
export function zHistorii(
  w: PocztaWiadomoscSzczegoly,
  historia: readonly PocztaHistoriaNadawcy[],
  k: Pick<KontekstAi, 'osoby' | 'adresy'>,
): string[] {
  if (czyOsobista(w) || k.osoby.some((o) => maly(o.email) === maly(w.odEmail))) return [];
  const wspolne = historia.filter((h) => !maly(h.wlascicielEmail));
  const sprawy = new Map<string, AiOsoba>();
  for (const h of wspolne) {
    const osoba = h.przypisanyEmail ? k.osoby.find((o) => maly(o.email) === maly(h.przypisanyEmail)) : undefined;
    if (osoba && !sprawy.has(h.kategoria)) sprawy.set(h.kategoria, osoba);
  }
  const wynik: string[] = [];
  if (sprawy.size) {
    const lista = [...sprawy].slice(0, HISTORIA_MAX_SPRAW).map(([kategoria, o]) => `${opisOsoby(o)}${kategoria ? ` (${kategoria})` : ''}`);
    wynik.push(`The office gave earlier mails of this sender to: ${lista.join(', ')}.`);
  }
  const adresy = new Set(wspolne.flatMap((h) => (h.adresId == null ? [] : [h.adresId])));
  const poprawione = wspolne.some((h) => h.adresId != null && h.adresId !== h.aiAdresId);
  const adres = adresy.size === 1 && poprawione ? k.adresy.find((a) => adresy.has(a.id)) : undefined;
  if (adres) wynik.push(`The office marked the earlier mails of this sender as being about community ${adres.id} ${adres.nazwa}.`);
  return wynik;
}

/* ---------------------------- Communities ---------------------------- */

/** Bank account numbers written in a text (NRB, with or without spaces and "PL"), as 26 digits. */
export function kontaWTekscie(tekst: string): string[] {
  const wynik = new Set<string>();
  for (const m of tekst.matchAll(/(?<!\d)(?:PL ?)?\d{2}(?:[ -]?\d{4}){6}(?!\d)/gi)) {
    const nr = normalizeAccount(m[0]);
    if (nr) wynik.add(nr);
  }
  return [...wynik];
}

/** Before a street's name: with one of these it is an address also in small letters. */
const PRZED_ULICA = /(?:^|[^\p{L}])(?:ul|ulic[aey]|al|ale[ij][aei]?|os|osiedl[aeu]|pl|plac[u]?)\.?\s*$/u;
const PRZED_ODMIENIONA = /(?:^|[^\p{L}])(?:na|przy)\s+$/u;

interface WzorAdresu {
  re: RegExp;
  /** The street's last word as it stands in the name, no diacritics, lower case. */
  ulica: string;
  /** The building's letter ("a" of 5A), '' when it has none. */
  litera: string;
}

/** "Aleja Testowa 5/7" as a pattern: the stem of the street's last word, any case ending, that exact number. */
function wzorzecAdresu(nazwa: string): WzorAdresu | null {
  const m = /^(.*?\p{L})[\s.,]*(\d+)\s*([a-z]?)(?:\s*\/\s*(\d+))?(?![\da-z])/u.exec(bezOgonkow(nazwa));
  if (!m) return null;
  const ulica = m[1].match(/\p{L}+/gu)?.pop() ?? '';
  if (ulica.length < 4) return null;
  const rdzen = ulica.slice(0, ulica.length > 5 ? -2 : -1);
  // "3 Maja 8": the number of the name belongs to it, or every day of May would fit.
  const liczba = /(\d+)[\s-]*(?:go\s+)?\p{L}+$/u.exec(m[1])?.[1];
  const przed = liczba ? `(?<!\\d)${liczba}[\\s-]*(?:go\\s+)?` : '(?<!\\p{L})';
  const numer = `${m[2]}${m[3] ? `(?<odstep>\\s?)${m[3]}` : ''}${m[4] ? `\\s*/\\s*${m[4]}` : ''}`;
  return {
    // Not an hour ("8:00") nor a day of a date ("5.12").
    re: new RegExp(`${przed}(?<ulica>${rdzen}\\p{L}{0,4})[\\s_.,]*(?:nr[\\s.]*)?${numer}(?![\\da-z]|[:.]\\d)`, 'gu'),
    ulica,
    litera: m[3],
  };
}

/** Whether a hit of the pattern is written as an address, not as words that only look like one ("nowych 5 liczników"). */
function czyAdres(tekst: string, m: RegExpExecArray, wzor: WzorAdresu): boolean {
  const slowo = m.groups?.ulica ?? '';
  // A street in the singular ("Nowa") is never "nowych" or "nowymi".
  if (wzor.ulica.endsWith('a') && /(?:[yi]ch|[yi]mi|[yi]m)$/.test(slowo)) return false;
  // "5 a nie 7": a small letter after a space is the building's only when the address ends with it.
  const koniec = m.index + m[0].length;
  if (wzor.litera && m.groups?.odstep) {
    const litera = tekst.slice(m.index, koniec).match(/\p{L}(?=[^\p{L}]*$)/u)?.[0] ?? '';
    if (litera === litera.toLowerCase() && !/^\s*(?:$|[\n,.;:)/])/.test(tekst.slice(koniec))) return false;
  }
  const od = m.index + m[0].indexOf(slowo);
  if (/^\p{Lu}/u.test(tekst.slice(od)) || slowo === wzor.ulica) return true;
  const przed = tekst.slice(Math.max(0, m.index - 12), m.index).toLowerCase();
  return PRZED_ULICA.test(przed) || (slowo.endsWith('ej') && PRZED_ODMIENIONA.test(przed));
}

/**
 * The communities whose address — street in any case, with the exact building
 * number — stands in a text. "Testowa 5/7" is the building 5/7 when there is
 * one, and flat 7 of building 5 otherwise.
 */
export function adresyWTekscie(tekst: string, adresy: readonly AiAdres[]): AiAdres[] {
  const zWielkimi = bezDiakrytykow(tekst);
  const t = zWielkimi.toLowerCase();
  const trafienia: { a: AiAdres; od: number; do: number }[] = [];
  for (const a of adresy) {
    for (const nazwa of [a.nazwa, ...(a.alternatywneNazwy ?? [])]) {
      const wzor = wzorzecAdresu(nazwa);
      if (!wzor) continue;
      for (const m of t.matchAll(wzor.re)) {
        if (czyAdres(zWielkimi, m, wzor)) trafienia.push({ a, od: m.index, do: m.index + m[0].length });
      }
    }
  }
  const dluzsze = (x: (typeof trafienia)[number]): boolean => trafienia.some((y) => y.a.id !== x.a.id && y.od === x.od && y.do > x.do);
  const wynik = new Map<number, AiAdres>();
  for (const x of trafienia) if (!dluzsze(x)) wynik.set(x.a.id, x.a);
  return [...wynik.values()];
}

const listaAdresow = (adresy: readonly AiAdres[]): string => adresy.map((a) => `${a.id} ${a.nazwa}`).join(', ');

/* ------------------------------- All ------------------------------- */

export interface TrescWskazowek {
  /** What the sender wrote now (or, in a bare forward, what is forwarded). */
  tekst: string;
  /** The quoted history under it. */
  cytat: string;
  /** The text of the PDF attachments. */
  pdf: string;
}

interface ZnalezioneWspolnoty {
  /** By an account number, with the number. */
  konta: { a: AiAdres; nr: string }[];
  /** In the subject or a name of an attachment. */
  temat: AiAdres[];
  /** The community the earlier mails of the thread are about. */
  watek: AiAdres[];
  /** The sender sits on its board. */
  zarzad: AiAdres[];
  /** In the text, and not in the subject. */
  tekst: AiAdres[];
}

function znajdzWspolnoty(
  w: PocztaWiadomoscSzczegoly,
  tresc: TrescWskazowek,
  watek: readonly PocztaWiadomosc[],
  adresy: readonly AiAdres[],
): ZnalezioneWspolnoty {
  const od = maly(w.odEmail);
  const numery = kontaWTekscie([w.temat, tresc.tekst, tresc.cytat, tresc.pdf].join('\n'));
  const temat = adresyWTekscie([w.temat, ...w.zalaczniki.map((z) => z.nazwa)].join('\n'), adresy);
  const zWatku = [...watek].reverse().find((e) => e.adresId != null)?.adresId;
  return {
    konta: adresy.flatMap((a) => {
      const nr = numery.find((n) => a.konta?.includes(n));
      return nr ? [{ a, nr }] : [];
    }),
    temat,
    watek: zWatku == null ? [] : adresy.filter((a) => a.id === zWatku),
    zarzad: adresy.filter((a) => a.zarzadEmaile.some((e) => maly(e) === od)),
    tekst: adresyWTekscie(tresc.tekst, adresy).filter((a) => !temat.includes(a)),
  };
}

/**
 * The one community the mail is about by what the code found, the surest sign
 * first; null when that sign names several (a mail about many buildings).
 */
export function wspolnotaZeWskazowek(
  w: PocztaWiadomoscSzczegoly,
  tresc: TrescWskazowek,
  watek: readonly PocztaWiadomosc[],
  adresy: readonly AiAdres[],
): number | null {
  const z = znajdzWspolnoty(w, tresc, watek, adresy);
  for (const lista of [z.konta.map((k) => k.a), z.temat, z.watek, z.zarzad, z.tekst]) {
    if (lista.length) return lista.length === 1 ? lista[0].id : null;
  }
  return null;
}

/** Whether anything in the mail points at a community of the office, one or several. */
export function wspolnotaWskazana(
  w: PocztaWiadomoscSzczegoly,
  tresc: TrescWskazowek,
  watek: readonly PocztaWiadomosc[],
  adresy: readonly AiAdres[],
): boolean {
  return Object.values(znajdzWspolnoty(w, tresc, watek, adresy)).some((lista) => lista.length > 0);
}

interface ZnalezioneOsoby {
  /** Who has the thread, assigned by a person of the office. */
  przypisana: AiOsoba | null;
  /** Whom the mail greets. */
  powitani: AiOsoba[];
  /** Who wrote the office's message the mail quotes. */
  autor: AiOsoba | null;
  /** The one person to whose own address it was sent. */
  adresat: AiOsoba | null;
  /** Whom the AI proposed for the thread's previous mail — the weakest sign, a guess of its own. */
  proponowana: AiOsoba | null;
}

function znajdzOsoby(
  w: PocztaWiadomoscSzczegoly,
  tresc: TrescWskazowek,
  watek: readonly PocztaWiadomosc[],
  osoby: readonly AiOsoba[],
): ZnalezioneOsoby {
  const doAdresow = emaileWTekscie(w.doAdresy);
  const wNaglowku = (o: AiOsoba): boolean => maly(o.email) !== '' && doAdresow.has(maly(o.email));
  const prowadzi = prowadzacyWatek(watek, osoby);
  const powitani = adresaciPowitania(tresc.tekst, osoby, w.odNazwa ?? '');
  // Two colleagues of one first name: the header tells which.
  const zNaglowka = powitani.filter(wNaglowku);
  const wlasne = osoby.filter(wNaglowku);
  return {
    przypisana: prowadzi?.przypisana ? prowadzi.osoba : null,
    powitani: powitani.length > 1 && zNaglowka.length ? zNaglowka : powitani,
    autor: autorZBiura(tresc.cytat, osoby),
    adresat: wlasne.length === 1 ? wlasne[0] : null,
    proponowana: prowadzi && !prowadzi.przypisana ? prowadzi.osoba : null,
  };
}

/** The people the mail itself (or a colleague who assigned its thread) names; the AI's own guesses are not among them. */
export function wskazaneOsoby(
  w: PocztaWiadomoscSzczegoly,
  tresc: TrescWskazowek,
  watek: readonly PocztaWiadomosc[],
  osoby: readonly AiOsoba[],
): AiOsoba[] {
  const { przypisana, powitani, autor, adresat } = znajdzOsoby(w, tresc, watek, osoby);
  return [przypisana, ...powitani, autor, adresat].filter((o): o is AiOsoba => o !== null);
}

/** Everything the code found about one mail, a sentence each. */
export function wskazowki(
  w: PocztaWiadomoscSzczegoly,
  tresc: TrescWskazowek,
  watek: readonly PocztaWiadomosc[],
  k: Pick<KontekstAi, 'osoby' | 'adresy'>,
): string[] {
  const wynik: string[] = [];
  const o = znajdzOsoby(w, tresc, watek, k.osoby);
  if (o.przypisana) wynik.push(`The thread is already assigned to ${opisOsoby(o.przypisana)}.`);
  if (o.powitani.length) wynik.push(`The mail greets by name: ${o.powitani.map(opisOsoby).join(' or ')}.`);
  if (o.autor) wynik.push(`The office's earlier message quoted in the mail was written by ${opisOsoby(o.autor)}.`);
  if (o.adresat) wynik.push(`The mail was sent to the own address of ${opisOsoby(o.adresat)}.`);
  // Said only when nothing better is known, and not in a mailbox that has its owner.
  if (o.proponowana && wynik.length === 0 && !czyOsobista(w)) {
    wynik.push(`The previous mail of the thread was proposed to ${opisOsoby(o.proponowana)}.`);
  }

  const z = znajdzWspolnoty(w, tresc, watek, k.adresy);
  if (z.zarzad.length) wynik.push(`The sender is a board member of: ${listaAdresow(z.zarzad)}.`);
  for (const { a, nr } of z.konta) wynik.push(`Account …${nr.slice(-8)} named in the mail belongs to community ${a.id} ${a.nazwa}.`);
  if (z.temat.length) wynik.push(`The subject or an attachment's name gives the address of: ${listaAdresow(z.temat)}.`);
  if (z.tekst.length) {
    // Beside another community the address may be only where the sender lives.
    const podpis = z.temat.length ? " (it may be only the sender's own address in the signature)" : '';
    wynik.push(`The text gives the address of: ${listaAdresow(z.tekst)}${podpis}.`);
  }
  if (z.watek.length && !z.temat.includes(z.watek[0])) wynik.push(`The earlier mails of the thread are about community ${listaAdresow(z.watek)}.`);
  return wynik;
}
