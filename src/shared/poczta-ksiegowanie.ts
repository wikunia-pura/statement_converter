/**
 * The "karta księgowa" of a mail (variant A): for a mail about a community's
 * money matters, what the Pulpit already holds for that community and month —
 * the pinned bank statement and PDF, whether the statement was converted and
 * posted, who posts it, the open notes, the "nieksięgowalna" mark.
 *
 * It only READS the Pulpit's data through `groupByAddress` (the dashboard's own
 * rules), so the card can never disagree with the Pulpit. It does not read a
 * single transaction of a statement or a PDF — matching one concrete line is a
 * later step. Pure, free of Electron and Supabase, so it is tested on its own.
 */
import {
  attributeToStatementMonths,
  groupByAddress,
  monthKeyOf,
  shiftMonthKey,
  toBookingRows,
  type AddressBookingGroup,
  type AddressBookingState,
} from './bookings';
import { prawdziwyMiesiac, type PocztaWiadomosc } from './poczta';
import type {
  Adres,
  Bank,
  ConversionHistory,
  KsiegowanieNieksiegowalne,
  KsiegowaniePlik,
  KsiegowaniePriorytet,
  KsiegowaniePrzypisanie,
  KsiegowanieUwaga,
} from './types';

/* ------------------------------ Which mail ------------------------------ */

/** Strips Polish diacritics and lower-cases, so "Wpłata" and "wplata" meet. */
function bezOgonkow(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'l')
    .toLowerCase();
}

/**
 * Word stems of the AI's category ("faktura", "wpłata", "rozliczenie"…) that mark a
 * mail as a money matter. The category comes from a fixed list now, but cards made
 * before that carry free text of 1–3 words, so a stem is matched inside it rather
 * than the whole word. A plain "zapytanie" is NOT one: most questions are about
 * anything but money — one that is about a month's money carries that month
 * (see `czyKsiegowanieAuto`).
 */
const KATEGORIA_FINANSOWA_RE =
  /faktur|wplat|\bnot[aey]\b|obciazen|platnos|rozlicz|ksiegow|sald|naleznos|zaliczk|przelew|wyciag|oplat|czynsz|windyk|koryg|nadplat|niedoplat|zadluzen|odsetk|fundusz|finans|bank|przychod|koszt/;

/** Whether the AI's category names a financial matter. */
export function czyKategoriaFinansowa(kategoria: string | null | undefined): boolean {
  const k = bezOgonkow((kategoria ?? '').trim());
  return k !== '' && KATEGORIA_FINANSOWA_RE.test(k);
}

/**
 * Whether the row shows the card's chip on its own: a real mail, analysed, about
 * a recognised community, in a financial category — or one the AI read a month
 * from, which it does only for a financial or accounting question ("saldo za
 * listopad" filed as a plain "zapytanie") — or whose summary names a money matter
 * (older cards have no month). Any other mail can still get the card
 * by hand — "Dopnij księgowanie".
 */
export function czyKsiegowanieAuto(
  w: Pick<PocztaWiadomosc, 'rodzaj' | 'aiStatus' | 'adresId' | 'ai'>,
): boolean {
  return (
    w.rodzaj === 'zwykla' &&
    w.aiStatus === 'gotowe' &&
    w.adresId != null &&
    w.ai != null &&
    (czyKategoriaFinansowa(w.ai.kategoria) ||
      prawdziwyMiesiac((w.ai.miesiac ?? '').trim()) ||
      czyTrescFinansowa(w.ai))
  );
}

/**
 * Cards made before the AI read a month carry only a category — often a plain
 * "zapytanie" — and the problem sentence ("pyta, czym jest załączona nota
 * obciążeniowa z listopada") is the only place that says the mail is about money.
 * The same stems are looked for there, in the summary and the task title.
 */
function czyTrescFinansowa(ai: Pick<PocztaWiadomosc['ai'] & object, 'streszczenie' | 'tytulZadania'>): boolean {
  const tresc = bezOgonkow(`${ai.streszczenie ?? ''} ${ai.tytulZadania ?? ''}`);
  return tresc.trim() !== '' && KATEGORIA_FINANSOWA_RE.test(tresc);
}

/* -------------------------------- Month --------------------------------- */

export interface KsiegowanieMiesiac {
  /** `YYYY-MM`. */
  monthKey: string;
  /** True when the mail named no month and this is the guess (the month before the mail). */
  domyslny: boolean;
}

/**
 * The month the card is about: what the AI read from the mail; without it, the
 * month before the mail's date (a question in December is about November) —
 * marked as the default so the card can say it was a guess.
 */
export function miesiacMaila(
  ai: { miesiac?: string | null } | null | undefined,
  dataWiadomosci: string,
  teraz: Date = new Date(),
): KsiegowanieMiesiac {
  const z = (ai?.miesiac ?? '').trim();
  if (prawdziwyMiesiac(z)) return { monthKey: z, domyslny: false };
  const dataMaila = monthKeyOf(dataWiadomosci);
  const baza = dataMaila || monthKeyOf(teraz);
  return { monthKey: shiftMonthKey(baza, -1), domyslny: true };
}

/* -------------------------------- The card ------------------------------- */

/** What the Pulpit holds, as loaded from it — the same lists the Pulpit itself works on. */
export interface KsiegowanieDane {
  history: ConversionHistory[];
  adresy: Adres[];
  priorytety: KsiegowaniePriorytet[];
  uwagi: KsiegowanieUwaga[];
  pliki: KsiegowaniePlik[];
  banki: Bank[];
  przypisania: KsiegowaniePrzypisanie[];
  nieksiegowalne: KsiegowanieNieksiegowalne[];
}

export interface KsiegowanieWyciag {
  plikId: number;
  fileName: string;
  relPath: string;
  bankName: string | null;
  accountTypeName: string | null;
  periodFrom: string | null;
  periodTo: string | null;
  /** A conversion of exactly this statement exists. */
  skonwertowany: boolean;
  /** …and its accounting file is ticked as posted in DOM. */
  zaksiegowany: boolean;
  /** A PDF of the same account was found beside it. */
  maPdf: boolean;
}

export interface KsiegowaniePdf {
  plikId: number;
  fileName: string;
  relPath: string;
  accountTypeName: string | null;
}

export interface KsiegowanieOtwartaUwaga {
  id: number;
  tresc: string;
  createdBy: string;
}

export interface KsiegowanieKarta {
  monthKey: string;
  adresId: number;
  nazwa: string;
  /** The community is marked "nieksięgowalna" for the month: nothing to post. */
  nieksiegowalna: boolean;
  /** Bank statements pinned by the folder scan. */
  wyciagi: KsiegowanieWyciag[];
  pdfy: KsiegowaniePdf[];
  /** Accounting files made in the month, and how many of them are posted in DOM. */
  plikiKsiegowe: number;
  zaksiegowane: number;
  /** Mailbox of who posts the community this month; null = unassigned. */
  kto: string | null;
  /** Notes still open on the community. */
  uwagi: KsiegowanieOtwartaUwaga[];
  stan: AddressBookingState;
  /** There is a statement for the month: pinned by the scan, or converted from elsewhere. */
  maWyciag: boolean;
}

/** The mailbox that posts a community in a month, read the way the Pulpit keys it (by name). */
export function ktoKsieguje(przypisania: KsiegowaniePrzypisanie[], nazwa: string, monthKey: string): string | null {
  const key = nazwa.trim().toLowerCase();
  const p = przypisania.find((x) => x.monthKey === monthKey && x.adresNazwa.trim().toLowerCase() === key);
  return p?.email ?? null;
}

/** One group of the Pulpit read into the card. */
export function kartaZGrupy(group: AddressBookingGroup, kto: string | null, monthKey: string): KsiegowanieKarta | null {
  if (group.adresId == null) return null;
  return {
    monthKey,
    adresId: group.adresId,
    nazwa: group.nazwa,
    nieksiegowalna: group.nieksiegowalne != null,
    wyciagi: group.statements.map((s) => ({
      plikId: s.plik.id,
      fileName: s.plik.fileName,
      relPath: s.plik.relPath,
      bankName: s.plik.bankName,
      accountTypeName: s.plik.accountTypeName,
      periodFrom: s.plik.periodFrom,
      periodTo: s.plik.periodTo,
      skonwertowany: s.conversion != null,
      zaksiegowany: s.conversions.some((c) => c.bookedInDom),
      maPdf: s.pdf != null,
    })),
    pdfy: group.pdfs.map((p) => ({
      plikId: p.id,
      fileName: p.fileName,
      relPath: p.relPath,
      accountTypeName: p.accountTypeName,
    })),
    plikiKsiegowe: group.generated,
    zaksiegowane: group.booked,
    kto,
    uwagi: group.uwagi
      .filter((u) => !u.resolvedAt)
      .map((u) => ({ id: u.id, tresc: u.tresc, createdBy: u.createdBy })),
    stan: group.state,
    maWyciag: group.statements.length > 0 || group.generated > 0,
  };
}

/**
 * The Pulpit's groups of one month, built once and asked for many communities
 * — the list of the view can hold dozens of mails, all about a few months.
 */
export function ksiegowanieNaMiesiac(dane: KsiegowanieDane): (monthKey: string, adresId: number) => KsiegowanieKarta | null {
  // The same attribution the Pulpit does: a conversion counts in the month of its statement.
  const rows = attributeToStatementMonths(toBookingRows(dane.history, dane.adresy), dane.pliki);
  const cache = new Map<string, AddressBookingGroup[]>();
  return (monthKey, adresId) => {
    let groups = cache.get(monthKey);
    if (!groups) {
      groups = groupByAddress(
        rows,
        dane.adresy,
        monthKey,
        dane.priorytety,
        dane.uwagi,
        dane.pliki,
        dane.banki,
        dane.nieksiegowalne,
      ).groups;
      cache.set(monthKey, groups);
    }
    const group = groups.find((g) => g.adresId === adresId);
    if (!group) return null;
    return kartaZGrupy(group, ktoKsieguje(dane.przypisania, group.nazwa, monthKey), monthKey);
  };
}

/** The chip's verdict: what the one-glance line says about the month. */
export type KsiegowanieChipStan = 'wyciag' | 'brak' | 'nieksiegowalna';

export function chipStan(karta: KsiegowanieKarta): KsiegowanieChipStan {
  if (karta.nieksiegowalna) return 'nieksiegowalna';
  return karta.maWyciag ? 'wyciag' : 'brak';
}
