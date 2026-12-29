/**
 * The chat's rules that need no window and no database: how pages of messages
 * are put together, what a typed ":)" becomes, which messages are nothing but
 * emoji, and what the list of conversations shows.
 */
import { comparePeople, greetingName, personLabel, type NamedPerson } from './app-users';
import { imageMimeType } from './zadania';
import type { CzatNowa, CzatObecnosc, CzatOdczyt, CzatRozmowa, CzatWiadomosc } from './types';

/** The office channel, fixed by supabase/czat.sql. */
export const CZAT_OGOLNY_ID = 1;

/** Longest name a group takes; czat_grupa cuts at the same. */
export const CZAT_NAZWA_MAX = 80;

/** Longest message the chat takes. */
export const CZAT_MAX_LENGTH = 2000;

/** How many messages one page brings: the newest ones on opening, then older ones on request. */
export const CZAT_STRONA = 100;

/** How many files one message carries. Each is limited as a task's file is. */
export const CZAT_ZALACZNIKI_MAX = 10;

/**
 * Storage key of a chat file, minted by the main process: the conversation's id
 * as a folder (the bucket's policies go by it), then a uuid and the extension.
 */
export const CZAT_STORAGE_KEY =
  /^([1-9]\d{0,14})\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(\.[a-z0-9]{1,16})?$/;

/** Where a picture's thumbnail is kept, in the folder of its conversation; null for anything but a picture. */
export function czatMiniaturaKey(sciezka: string): string | null {
  const czesci = CZAT_STORAGE_KEY.exec(sciezka);
  return czesci && imageMimeType(sciezka) ? `${czesci[1]}/miniatury/${czesci[2]}.webp` : null;
}

/** The picker's emoji: the ones an office conversation uses, not the whole catalogue. */
export const CZAT_EMOTY = [
  '🙂', '😀', '😄', '😂', '🤣', '😉', '😊', '😍',
  '😘', '😎', '🤔', '🙄', '😅', '😬', '😏', '😴',
  '😮', '😢', '😭', '😤', '😡', '🤯', '🥳', '🤩',
  '😇', '🤗', '🤫', '🤷', '🤦', '🙈', '👻', '💩',
  '👍', '👎', '👌', '👏', '🙏', '💪', '👋', '🤝',
  '❤️', '💔', '🔥', '✨', '🎉', '✅', '❌', '⚠️',
  '☕', '🍕', '🍰', '🍺', '🏠', '💰', '📎', '⏰',
] as const;

const BUZKI: Record<string, string> = {
  ':)': '🙂',
  ':-)': '🙂',
  ':D': '😄',
  ':-D': '😄',
  ';)': '😉',
  ';-)': '😉',
  ':(': '🙁',
  ':-(': '🙁',
  ':P': '😛',
  ':-P': '😛',
  ':p': '😛',
  ':-p': '😛',
  ':O': '😮',
  ':-O': '😮',
  ':o': '😮',
  ':-o': '😮',
  ':*': '😘',
  ':-*': '😘',
  ":'(": '😢',
  '<3': '❤️',
};

/** Typed smileys as emoji. Only when standing alone, so "art. 5:)" or an address with "://" stays as typed. */
export function buzkiNaEmoty(tekst: string): string {
  return tekst.replace(/(^|\s)(\S{2,3})(?=\s|$)/g, (calosc, przed: string, slowo: string) =>
    Object.prototype.hasOwnProperty.call(BUZKI, slowo) ? przed + BUZKI[slowo] : calosc,
  );
}

const SAME_EMOTY = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|‍|️|\s)+$/u;

/** A message of a few emoji and nothing else — shown large, without a bubble. */
export function samaEmota(tekst: string): boolean {
  const t = tekst.trim();
  return t.length <= 24 && SAME_EMOTY.test(t);
}

/**
 * Whether more messages came than the newest page holds since the last read:
 * what is on screen and the page would then sit side by side with a hole
 * between them that nothing shows.
 */
export function przerwaWCzacie(naEkranie: CzatWiadomosc[], strona: CzatWiadomosc[]): boolean {
  if (naEkranie.length === 0 || strona.length < CZAT_STRONA) return false;
  return Math.max(...naEkranie.map((w) => w.id)) < Math.min(...strona.map((w) => w.id));
}

/**
 * Messages from a read put into the ones on screen, oldest first, each once.
 *
 * `najnowsze` marks a full read of the newest page: it is the truth for the
 * stretch it covers, so a message on screen that is missing from it was
 * deleted. A shorter page than asked for covers the whole conversation, and a
 * page that starts past everything on screen replaces it (see `przerwaWCzacie`).
 * Any other read (newer than, older than) only adds.
 */
export function zlozCzat(
  naEkranie: CzatWiadomosc[],
  odczyt: CzatWiadomosc[],
  najnowsze = false,
): CzatWiadomosc[] {
  let zostaja = naEkranie;
  if (najnowsze) {
    const od = odczyt.length < CZAT_STRONA ? -Infinity : Math.min(...odczyt.map((w) => w.id));
    zostaja = przerwaWCzacie(naEkranie, odczyt) ? [] : naEkranie.filter((w) => w.id < od);
  }
  const poId = new Map(zostaja.map((w) => [w.id, w]));
  for (const w of odczyt) poId.set(w.id, w);
  return [...poId.values()].sort((a, b) => a.id - b.id);
}

/**
 * A read of everything from `od` on, put in place of that stretch of the screen:
 * a message missing from it was deleted, however old it is.
 */
export function zastapOd(naEkranie: CzatWiadomosc[], odczyt: CzatWiadomosc[], od: number): CzatWiadomosc[] {
  return zlozCzat(naEkranie.filter((w) => w.id < od), odczyt);
}

/** Mailboxes are compared, and stored among a conversation's people, in this form. */
export const kluczOsoby = (email: string): string => email.trim().toLowerCase();

/** A message as it is about to be sent. */
export interface CzatNadanie {
  tresc: string;
  mentions: string[];
  pliki: { nazwa: string; rozmiar: number }[];
}

/** Whether two messages say the same: text, tagged people, files by name and size. */
export function toSamoNadanie(a: CzatNadanie, b: CzatNadanie): boolean {
  const klucz = (n: CzatNadanie) =>
    JSON.stringify([n.tresc, n.mentions.map(kluczOsoby).sort(), n.pliki.map((p) => [p.nazwa, p.rozmiar])]);
  return klucz(a) === klucz(b);
}

/** The people of a conversation other than the reader, as accounts — or a bare mailbox for a removed one. */
export function inniWRozmowie(rozmowa: CzatRozmowa, ja: string, osoby: NamedPerson[]): NamedPerson[] {
  return rozmowa.uczestnicy
    .filter((email) => email !== kluczOsoby(ja))
    .map((email) => osoby.find((o) => kluczOsoby(o.email) === email) ?? { email })
    .sort(comparePeople);
}

/** What a conversation is called; null for a group whose other people have all left and which has no name. */
export function nazwaRozmowy(rozmowa: CzatRozmowa, ja: string, osoby: NamedPerson[]): string | null {
  if (rozmowa.rodzaj === 'grupa' && rozmowa.nazwa) return rozmowa.nazwa;
  const inni = inniWRozmowie(rozmowa, ja, osoby);
  if (inni.length === 0) return null;
  return rozmowa.rodzaj === 'osoba' ? personLabel(inni[0]) : inni.map(greetingName).join(', ');
}

/** Whom a message can tag: only people who will see it. */
export function doOznaczenia<T extends NamedPerson>(rozmowa: CzatRozmowa, osoby: T[]): T[] {
  if (rozmowa.rodzaj === 'ogolny') return osoby;
  return osoby.filter((o) => rozmowa.uczestnicy.includes(kluczOsoby(o.email)));
}

/**
 * The window's list: the conversations, the freshest first, and the people one
 * has not written with. A conversation of two in which nothing was written is
 * still just a person — opening somebody's window must not show up on theirs.
 */
export function listaCzatu<T extends NamedPerson>(
  rozmowy: CzatRozmowa[],
  ja: string,
  osoby: T[],
): { rozmowy: CzatRozmowa[]; osoby: T[] } {
  const kiedy = (r: CzatRozmowa) => new Date(r.ostatnia?.createdAt ?? r.createdAt).getTime();
  const widoczne = rozmowy
    .filter((r) => r.rodzaj !== 'osoba' || r.ostatnia !== null)
    .sort((a, b) => Number(b.rodzaj === 'ogolny') - Number(a.rodzaj === 'ogolny') || kiedy(b) - kiedy(a));
  const zRozmowa = new Set([kluczOsoby(ja)]);
  for (const r of widoczne) if (r.rodzaj === 'osoba') for (const email of r.uczestnicy) zRozmowa.add(email);
  return {
    rozmowy: widoczne,
    osoby: osoby.filter((o) => o.email.trim() !== '' && !zRozmowa.has(kluczOsoby(o.email))).sort(comparePeople),
  };
}

/** Who has read a message of the reader's own, and who has not yet. */
export interface CzatPrzeczytali {
  przeczytali: NamedPerson[];
  nie: NamedPerson[];
}

/**
 * Whoever joined after the message is in neither list: their reading place was
 * set at the end for them, so it does not say that they saw it.
 */
export function ktoPrzeczytal(
  wiadomosc: Pick<CzatWiadomosc, 'id' | 'createdAt'>,
  inni: NamedPerson[],
  odczyty: CzatOdczyt[],
): CzatPrzeczytali {
  const wynik: CzatPrzeczytali = { przeczytali: [], nie: [] };
  const napisana = new Date(wiadomosc.createdAt).getTime();
  for (const osoba of inni) {
    const odczyt = odczyty.find((o) => o.email === kluczOsoby(osoba.email));
    if (odczyt && new Date(odczyt.dolaczylAt).getTime() > napisana) continue;
    (odczyt && odczyt.przeczytaneId >= wiadomosc.id ? wynik.przeczytali : wynik.nie).push(osoba);
  }
  return wynik;
}

/** Everybody who sees the conversation, apart from the reader. */
export function odbiorcy(rozmowa: CzatRozmowa, ja: string, osoby: NamedPerson[]): NamedPerson[] {
  if (rozmowa.rodzaj !== 'ogolny') return inniWRozmowie(rozmowa, ja, osoby);
  return osoby.filter((o) => o.email.trim() !== '' && kluczOsoby(o.email) !== kluczOsoby(ja)).sort(comparePeople);
}

/** What one conversation has to say in a desktop notification. */
export interface CzatPowiadomienie {
  /** The newest of the messages worth announcing; of those that tag the reader, if any does. */
  ostatnia: CzatNowa;
  ile: number;
  /** One of them tags the reader. */
  oznaczenie: boolean;
}

/**
 * Which of the new messages (oldest first) the desktop announces, one entry per
 * conversation: everything somebody wrote to the reader alone, and elsewhere only
 * what tags them. Read messages are no news.
 *
 * With the app in front (`wOknie`) a message is held for one round (`odlozone`):
 * the reader may be looking at the conversation, which marks it read a moment
 * later. `doId` is how far the messages are dealt with; the next round reads on from it.
 */
export function czatDoPowiadomienia(
  nowe: CzatNowa[],
  ja: string,
  wOknie: boolean,
  odlozone: ReadonlySet<number>,
): { powiadomienia: CzatPowiadomienie[]; odlozone: Set<number>; doId: number | null } {
  const oznaczaMnie = (w: CzatNowa) => w.mentions.some((m) => kluczOsoby(m) === kluczOsoby(ja));
  const wazne = nowe.filter(
    (w) => !w.przeczytana && kluczOsoby(w.autorEmail) !== kluczOsoby(ja) && (w.rodzaj === 'osoba' || oznaczaMnie(w)),
  );
  const czekaja = wOknie ? wazne.filter((w) => !odlozone.has(w.id)) : [];
  const koniec = czekaja.length > 0 ? czekaja[0].id : Infinity;
  const gotowe = nowe.filter((w) => w.id < koniec);
  const wgRozmowy = new Map<number, CzatPowiadomienie>();
  for (const w of wazne) {
    if (w.id >= koniec) continue;
    const dotad = wgRozmowy.get(w.rozmowaId);
    const oznacza = oznaczaMnie(w);
    wgRozmowy.set(w.rozmowaId, {
      ostatnia: dotad?.oznaczenie && !oznacza ? dotad.ostatnia : w,
      ile: (dotad?.ile ?? 0) + 1,
      oznaczenie: oznacza || (dotad?.oznaczenie ?? false),
    });
  }
  return {
    powiadomienia: [...wgRozmowy.values()],
    odlozone: new Set(czekaja.map((w) => w.id)),
    doId: gotowe.length > 0 ? gotowe[gotowe.length - 1].id : null,
  };
}

/** Past this without a report the app is not running (or has no connection): two rounds of a minute missed. */
export const CZAT_WIDZIANY_S = 150;
/** Past this without keyboard or mouse the person is taken to be away from the computer. */
export const CZAT_AKTYWNY_S = 5 * 60;

/** At the computer; the app runs but nobody is at it; the app does not run. */
export type CzatStanOsoby = 'jest' | 'odszedl' | 'brak';

export function stanOsoby({ widzianyS, aktywnyS }: Pick<CzatObecnosc, 'widzianyS' | 'aktywnyS'>): CzatStanOsoby {
  if (widzianyS > CZAT_WIDZIANY_S) return 'brak';
  return aktywnyS > CZAT_AKTYWNY_S ? 'odszedl' : 'jest';
}
