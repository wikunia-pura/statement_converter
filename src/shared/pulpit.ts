/**
 * The Pulpit (dashboard): what each person should look at first. Pure logic
 * only — the view gathers the data, this file decides what counts and in which
 * order, so the counters, the "Wymaga uwagi" list and the team view agree.
 */

import type { AddressBookingGroup } from './bookings';
import { isBookingFinished, shiftMonthKey } from './bookings';
import { isMaterialyOverdue, terminWysylkiDeadline, toDayKey } from './calendar';
import type { PocztaWiadomosc } from './poczta';
import type { PrzegladTyp, PrzegladWiersz } from './przeglady';
import type { KsiegowaniePrzypisanie, Spotkanie, SpotkanieTyp, Zadanie } from './types';
import { dayKey } from './zadania';

// ---------------------------------------------------------------------------
// Settings (one row for the whole team, set in Administracja)
// ---------------------------------------------------------------------------

/** How long a task may sit in a column before the Pulpit calls it stuck. */
export interface PulpitUstawienia {
  /** Days in "To do" after which a card is stuck. */
  todoDni: number;
  /** Days in "In progress" after which a card is stuck. */
  inProgressDni: number;
  /** null while the defaults are in use (no row saved yet). */
  updatedAt: string | null;
  updatedBy: string;
}

export const PULPIT_TODO_DNI = 14;
export const PULPIT_IN_PROGRESS_DNI = 7;
export const PULPIT_DNI_MAX = 365;

/** A whole number of days in 1..365; anything else falls back to `fallback`. */
export function normalizujDni(value: unknown, fallback: number): number {
  const n = typeof value === 'string' ? Number(value.trim()) : Number(value);
  if (!Number.isFinite(n)) return fallback;
  const r = Math.round(n);
  return r < 1 || r > PULPIT_DNI_MAX ? fallback : r;
}

export function normalizujUstawieniaPulpitu(value: Partial<PulpitUstawienia> | null | undefined): PulpitUstawienia {
  return {
    todoDni: normalizujDni(value?.todoDni, PULPIT_TODO_DNI),
    inProgressDni: normalizujDni(value?.inProgressDni, PULPIT_IN_PROGRESS_DNI),
    updatedAt: value?.updatedAt ?? null,
    updatedBy: value?.updatedBy ?? '',
  };
}

// ---------------------------------------------------------------------------
// Focus items
// ---------------------------------------------------------------------------


/** How many months before the current one the Pulpit still chases for DOM marks. */
export const PULPIT_DOM_MIESIECY_WSTECZ = 3;
/** The "Done" tile looks this many days back. */
export const PULPIT_DONE_DNI = 7;

const DZIEN_MS = 24 * 60 * 60 * 1000;

/** A mailbox as the Pulpit compares it: trimmed, lower-case; '' for none. */
export function osobaKlucz(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase();
}

/** The current month and the ones before it the Pulpit chases, oldest first. */
export function miesiacePulpitu(teraz: Date): string[] {
  const biezacy = toDayKey(teraz).slice(0, 7);
  const out: string[] = [];
  for (let i = PULPIT_DOM_MIESIECY_WSTECZ; i >= 1; i--) out.push(shiftMonthKey(biezacy, -i));
  out.push(biezacy);
  return out;
}

/** Whole days since `iso` (0 on the same 24 hours); 0 for a value that is not a date. */
export function dniOd(iso: string | null | undefined, teraz: Date): number {
  const t = iso ? new Date(iso).getTime() : NaN;
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.floor((teraz.getTime() - t) / DZIEN_MS));
}

/** A task that sat in To do / In progress longer than the team allows. */
export function isZadanieUtkniete(z: Zadanie, ustawienia: PulpitUstawienia, teraz: Date): boolean {
  if (z.zarchiwizowane || z.status === 'done') return false;
  const prog = z.status === 'todo' ? ustawienia.todoDni : ustawienia.inProgressDni;
  return dniOd(z.statusOd || z.updatedAt, teraz) > prog;
}

// ---- Księgowania ----------------------------------------------------------

/** One community of one month still waiting for its DOM mark. */
export interface PulpitKsiegowanie {
  monthKey: string;
  group: AddressBookingGroup;
  /** Who posts it this month (lower-case), '' when nobody was assigned. */
  osoba: string;
  /** Nothing converted yet — the action is "Konwertuj", not the DOM tick. */
  bezKonwersji: boolean;
}

/**
 * The communities of the given months not yet marked in DOM: not finished, not
 * "nieksięgowalna" and not the bucket of rows with no community. `miesiace`
 * holds each month's `groupByAddress` result.
 */
export function ksiegowaniaDoOznaczenia(
  miesiace: { monthKey: string; groups: AddressBookingGroup[] }[],
  przypisania: KsiegowaniePrzypisanie[],
): PulpitKsiegowanie[] {
  const kto = new Map<string, string>();
  for (const p of przypisania) kto.set(`${p.monthKey}|${p.adresNazwa.trim().toLowerCase()}`, osobaKlucz(p.email));
  const out: PulpitKsiegowanie[] = [];
  for (const { monthKey, groups } of miesiace) {
    for (const group of groups) {
      if (group.unassigned || group.nieksiegowalne || isBookingFinished(group)) continue;
      out.push({
        monthKey,
        group,
        osoba: kto.get(`${monthKey}|${group.nazwa.trim().toLowerCase()}`) ?? '',
        bezKonwersji: group.generated === 0,
      });
    }
  }
  return out;
}

/**
 * Where a community of the month stands, one answer each — the segments of the
 * widget's month bar. The order is the order of the work: a failed conversion
 * first, then statements to convert (K), files to mark in DOM (Z), done, and
 * no statement yet.
 */
export type StanKsiegowania = 'errors' | 'ready' | 'waiting' | 'dom' | 'nofiles' | 'excluded';

export const STANY_KSIEGOWANIA: readonly StanKsiegowania[] = ['dom', 'waiting', 'ready', 'errors', 'nofiles', 'excluded'];

export function stanKsiegowania(g: AddressBookingGroup): StanKsiegowania {
  if (g.nieksiegowalne) return 'excluded';
  if (g.errors > 0) return 'errors';
  if (g.ready > 0) return 'ready';
  if (g.todo > 0) return 'waiting';
  // "Done" also covers a statement ticked without a conversion (nothing generated).
  if (g.state === 'done') return 'dom';
  return 'nofiles';
}

/** How many communities stand in each state; the bucket of rows with no community is left out. */
export function stanMiesiaca(groups: AddressBookingGroup[]): Record<StanKsiegowania, number> {
  const out: Record<StanKsiegowania, number> = { errors: 0, ready: 0, waiting: 0, dom: 0, nofiles: 0, excluded: 0 };
  for (const g of groups) if (!g.unassigned) out[stanKsiegowania(g)] += 1;
  return out;
}

/**
 * The Księgowania widget's list: the communities with something to do now — a
 * statement to convert (K) or a file to mark in DOM (Z). Z first (only the DOM
 * tick is left), then K; within each, the month's priority queue, then by name.
 */
export function doZrobieniaMiesiaca(
  monthKey: string,
  groups: AddressBookingGroup[],
  przypisania: KsiegowaniePrzypisanie[],
  locale = 'pl-PL',
): PulpitKsiegowanie[] {
  const kto = new Map<string, string>();
  for (const p of przypisania) {
    if (p.monthKey === monthKey) kto.set(p.adresNazwa.trim().toLowerCase(), osobaKlucz(p.email));
  }
  return groups
    .filter((g) => !g.unassigned && !g.nieksiegowalne && (g.ready > 0 || g.todo > 0))
    .map((group) => ({
      monthKey,
      group,
      osoba: kto.get(group.nazwa.trim().toLowerCase()) ?? '',
      bezKonwersji: group.generated === 0,
    }))
    .sort((a, b) => {
      // Z (only a DOM tick left) before K (still to convert).
      const za = a.group.ready === 0;
      if (za !== (b.group.ready === 0)) return za ? -1 : 1;
      const pa = a.group.priorityRank ?? Infinity;
      const pb = b.group.priorityRank ?? Infinity;
      if (pa !== pb) return pa - pb;
      return a.group.nazwa.localeCompare(b.group.nazwa, locale);
    });
}

/**
 * The Księgowania widget's order: the month's priority queue first (1st, 2nd…),
 * then the ones with files to tick, then the rest by name.
 */
export function sortKsiegowaniaPulpitu(list: PulpitKsiegowanie[], locale = 'pl-PL'): PulpitKsiegowanie[] {
  return [...list].sort((a, b) => {
    const pa = a.group.priorityRank ?? Infinity;
    const pb = b.group.priorityRank ?? Infinity;
    if (pa !== pb) return pa - pb;
    if (a.group.todo > 0 !== b.group.todo > 0) return a.group.todo > 0 ? -1 : 1;
    return a.group.nazwa.localeCompare(b.group.nazwa, locale);
  });
}

// ---- Mail -----------------------------------------------------------------

/**
 * Whose an open mail is, lower-case: its assignee once taken; before that the
 * owner of a private mailbox, or the person the AI proposed — only when the AI
 * says it needs action (the same reading as the mailbox's workload count).
 * '' = open and nobody's yet; null = nothing to do (closed, or no action needed).
 */
export function osobaPoczty(w: PocztaWiadomosc): string | null {
  if (w.status === 'przypisana') return osobaKlucz(w.przypisanyEmail);
  if (w.status !== 'nowa' || w.ai?.wymagaDzialania !== true) return null;
  return osobaKlucz(w.wlascicielEmail ?? w.ai.proponowanyEmail);
}

// ---- The list -------------------------------------------------------------

/**
 * The groups of "Wymaga uwagi", in the agreed order: what is past its date,
 * the DOM marks left in earlier months, today's, the stuck tasks, the mail.
 */
export type PulpitGrupa = 'po_terminie' | 'dom_zalegle' | 'dzis' | 'utkniete' | 'poczta';
export const PULPIT_GRUPY: readonly PulpitGrupa[] = ['po_terminie', 'dom_zalegle', 'dzis', 'utkniete', 'poczta'];

interface PulpitItemBase {
  /** Stable React key. */
  id: string;
  grupa: PulpitGrupa;
  /** Lower-case mailboxes it belongs to; empty = nobody's. */
  osoby: string[];
  /** Nobody owns it by nature (an inspection): shown in everyone's "Moje" too. */
  wspolne: boolean;
  /** Ascending = waiting the longest first, within its group. */
  od: string;
}

export type PulpitItem =
  | (PulpitItemBase & { rodzaj: 'zadanie'; zadanie: Zadanie; dni: number })
  | (PulpitItemBase & { rodzaj: 'spotkanie'; spotkanie: Spotkanie; powod: 'materialy' | 'dzis' })
  | (PulpitItemBase & { rodzaj: 'przeglad'; typ: PrzegladTyp; wiersz: PrzegladWiersz })
  | (PulpitItemBase & { rodzaj: 'dom'; monthKey: string; wpisy: PulpitKsiegowanie[] })
  | (PulpitItemBase & { rodzaj: 'poczta'; wiadomosc: PocztaWiadomosc });

export interface PulpitWejscie {
  teraz: Date;
  ustawienia: PulpitUstawienia;
  zadania: Zadanie[];
  spotkania: Spotkanie[];
  spotkaniaTypy: SpotkanieTyp[];
  /** From `ksiegowaniaDoOznaczenia` over `miesiacePulpitu`. */
  ksiegowania: PulpitKsiegowanie[];
  poczta: PocztaWiadomosc[];
  /** Every inspection kind with its communities' lines (`wierszeTypu`). */
  przeglady: { typ: PrzegladTyp; wiersze: PrzegladWiersz[] }[];
}

const uczestnicy = (s: Spotkanie) => [...new Set(s.uczestnicy.map((u) => osobaKlucz(u.email)).filter(Boolean))];

/** Everything that wants attention, for the whole team, in display order. */
export function wymagaUwagi(d: PulpitWejscie): PulpitItem[] {
  const dzis = dayKey(d.teraz);
  const biezacy = dzis.slice(0, 7);
  const items: PulpitItem[] = [];

  // Tasks: one item each, under the most pressing reason.
  for (const z of d.zadania) {
    if (z.zarchiwizowane || z.status === 'done') continue;
    const osoby = z.przypisanyEmail ? [osobaKlucz(z.przypisanyEmail)] : [];
    const base = { rodzaj: 'zadanie' as const, zadanie: z, osoby, wspolne: false, id: `z${z.id}` };
    if (z.termin && z.termin < dzis) {
      items.push({ ...base, grupa: 'po_terminie', od: z.termin, dni: dniOd(z.termin, d.teraz) });
    } else if (z.termin === dzis) {
      items.push({ ...base, grupa: 'dzis', od: z.termin, dni: 0 });
    } else if (isZadanieUtkniete(z, d.ustawienia, d.teraz)) {
      const od = z.statusOd || z.updatedAt;
      items.push({ ...base, grupa: 'utkniete', od, dni: dniOd(od, d.teraz) });
    }
  }

  // Meetings from today on: materials past their deadline, or the meeting is today.
  for (const s of d.spotkania) {
    const dzien = toDayKey(s.startsAt);
    if (!dzien || dzien < dzis) continue;
    const osoby = uczestnicy(s);
    const base = { rodzaj: 'spotkanie' as const, spotkanie: s, osoby, wspolne: osoby.length === 0 };
    if (isMaterialyOverdue(s, d.spotkaniaTypy, d.teraz)) {
      const deadline = terminWysylkiDeadline(s, d.spotkaniaTypy);
      items.push({ ...base, id: `s${s.id}`, grupa: 'po_terminie', powod: 'materialy', od: deadline ? dayKey(deadline) : dzien });
    } else if (dzien === dzis) {
      items.push({ ...base, id: `s${s.id}`, grupa: 'dzis', powod: 'dzis', od: s.startsAt });
    }
  }

  // Inspections: past the deadline, or due today. Nobody owns them.
  for (const { typ, wiersze } of d.przeglady) {
    for (const w of wiersze) {
      if (!w.termin || w.status === 'nie_dotyczy' || w.termin > dzis) continue;
      items.push({
        rodzaj: 'przeglad',
        typ,
        wiersz: w,
        id: `p${typ.id}-${w.adresId}`,
        grupa: w.termin < dzis ? 'po_terminie' : 'dzis',
        osoby: [],
        wspolne: true,
        od: w.termin,
      });
    }
  }

  // DOM marks left in earlier months: one item per month and person.
  const zalegle = new Map<string, PulpitKsiegowanie[]>();
  for (const k of d.ksiegowania) {
    if (k.monthKey >= biezacy) continue;
    const key = `${k.monthKey}|${k.osoba}`;
    zalegle.set(key, [...(zalegle.get(key) ?? []), k]);
  }
  for (const [key, wpisy] of zalegle) {
    const [monthKey, osoba] = key.split('|');
    items.push({
      rodzaj: 'dom',
      monthKey,
      wpisy,
      id: `d${key}`,
      grupa: 'dom_zalegle',
      osoby: osoba ? [osoba] : [],
      wspolne: false,
      od: monthKey,
    });
  }

  // Open mail somebody has to deal with.
  for (const w of d.poczta) {
    const osoba = osobaPoczty(w);
    if (osoba === null) continue;
    items.push({
      rodzaj: 'poczta',
      wiadomosc: w,
      id: `m${w.id}`,
      grupa: 'poczta',
      osoby: osoba ? [osoba] : [],
      wspolne: false,
      od: w.dataWiadomosci,
    });
  }

  const rank = new Map(PULPIT_GRUPY.map((g, i) => [g, i]));
  return items.sort((a, b) => rank.get(a.grupa)! - rank.get(b.grupa)! || a.od.localeCompare(b.od) || a.id.localeCompare(b.id));
}

/**
 * "Moje": what belongs to `email`, plus what nobody owns by nature. `''` picks
 * the items nobody was given (the team view's "Bez osoby" row).
 */
export function itemyOsoby(items: PulpitItem[], email: string): PulpitItem[] {
  const kto = osobaKlucz(email);
  if (!kto) return items.filter((i) => i.osoby.length === 0 && !i.wspolne);
  return items.filter((i) => i.wspolne || i.osoby.includes(kto));
}

// ---- Widgets --------------------------------------------------------------

export type PulpitWidzet = 'ksiegowania' | 'zadania' | 'kalendarz' | 'poczta' | 'przeglady';
export const PULPIT_WIDZETY: readonly PulpitWidzet[] = ['ksiegowania', 'zadania', 'kalendarz', 'poczta', 'przeglady'];
/** On until somebody chooses otherwise; the rest waits in the "Widżety" menu. */
export const PULPIT_WIDZETY_DOMYSLNE: readonly PulpitWidzet[] = ['ksiegowania', 'zadania'];

export interface PulpitWidzetyUstawienia {
  kolejnosc: PulpitWidzet[];
  ukryte: PulpitWidzet[];
  /** The "Zespół — podział na osoby" table, under the counters in the Zespół mode. Off by default. */
  zespol: boolean;
}

/** The choice saved on this computer (anything unreadable = the defaults). A saved choice wins over the defaults. */
export function normalizujWidzety(value: unknown): PulpitWidzetyUstawienia {
  const raw = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof PulpitWidzetyUstawienia, unknown>>;
  const znane = (l: unknown) => (Array.isArray(l) ? [...new Set(l.filter((x): x is PulpitWidzet => PULPIT_WIDZETY.includes(x)))] : []);
  const kolejnosc = znane(raw.kolejnosc);
  // Not in the saved choice (none saved, or a widget of a later version): to the end, shown only if on by default.
  const nowe = PULPIT_WIDZETY.filter((w) => !kolejnosc.includes(w));
  return {
    kolejnosc: [...kolejnosc, ...nowe],
    ukryte: [...new Set([...znane(raw.ukryte), ...nowe.filter((w) => !PULPIT_WIDZETY_DOMYSLNE.includes(w))])],
    zespol: raw.zespol === true,
  };
}

/** The widget whose module each kind of item comes from. */
const WIDZET_RODZAJU: Record<PulpitItem['rodzaj'], PulpitWidzet> = {
  dom: 'ksiegowania',
  zadanie: 'zadania',
  spotkanie: 'kalendarz',
  poczta: 'poczta',
  przeglad: 'przeglady',
};

/** "Wymaga uwagi" without what belongs to the widgets turned off on this computer. */
export function bezUkrytychWidzetow(items: PulpitItem[], ukryte: readonly PulpitWidzet[]): PulpitItem[] {
  return ukryte.length === 0 ? items : items.filter((i) => !ukryte.includes(WIDZET_RODZAJU[i.rodzaj]));
}

// ---- Counters -------------------------------------------------------------

export interface PulpitLiczniki {
  /** Communities of the current month still waiting for the DOM mark. */
  domBiezacy: number;
  /** …and of the earlier months the Pulpit chases. */
  domZalegle: number;
  zadaniaPoTerminie: number;
  zadaniaUtkniete: number;
  /** Meetings today — the whole day, those already over included. */
  spotkaniaDzis: number;
  /** Meetings whose materials are past their deadline. */
  materialyPoTerminie: number;
  poczta: number;
  przegladyPoTerminie: number;
  /** Tasks moved to Done in the last `PULPIT_DONE_DNI` days. */
  doneTydzien: number;
}

/**
 * The counter strip for one person (`email`), for nobody's items (`''`), or
 * for the whole team (`null`). What nobody owns by nature (inspections, a
 * meeting with nobody invited) counts in a person's own strip; the team view
 * (`wspolneOsobno`) puts it on the "nobody" row instead, so it is not counted
 * once per person.
 */
export function liczniki(
  d: PulpitWejscie,
  items: PulpitItem[],
  email: string | null,
  wspolneOsobno = false,
): PulpitLiczniki {
  const kto = email === null ? null : osobaKlucz(email);
  const czyja = (osoby: string[], wspolne: boolean) => {
    if (kto === null) return true;
    // Like `itemyOsoby`: shared items are a person's own, not nobody's —
    // except in the team view, which shows them once on the nobody row.
    if (wspolne) return wspolneOsobno ? kto === '' : kto !== '';
    return kto === '' ? osoby.length === 0 : osoby.includes(kto);
  };
  const mine = items.filter((i) => czyja(i.osoby, i.wspolne));
  const biezacy = dayKey(d.teraz).slice(0, 7);
  const ksieg = kto === null ? d.ksiegowania : d.ksiegowania.filter((k) => k.osoba === kto);
  const dzis = dayKey(d.teraz);
  const tydzien = d.teraz.getTime() - PULPIT_DONE_DNI * DZIEN_MS;
  return {
    domBiezacy: ksieg.filter((k) => k.monthKey === biezacy).length,
    domZalegle: ksieg.filter((k) => k.monthKey < biezacy).length,
    zadaniaPoTerminie: mine.filter((i) => i.rodzaj === 'zadanie' && i.grupa === 'po_terminie').length,
    zadaniaUtkniete: d.zadania.filter(
      (z) => isZadanieUtkniete(z, d.ustawienia, d.teraz) && czyja(z.przypisanyEmail ? [osobaKlucz(z.przypisanyEmail)] : [], false),
    ).length,
    spotkaniaDzis: d.spotkania.filter((s) => {
      if (toDayKey(s.startsAt) !== dzis) return false;
      const osoby = uczestnicy(s);
      return czyja(osoby, osoby.length === 0);
    }).length,
    materialyPoTerminie: mine.filter((i) => i.rodzaj === 'spotkanie' && i.powod === 'materialy').length,
    poczta: mine.filter((i) => i.rodzaj === 'poczta').length,
    przegladyPoTerminie: mine.filter((i) => i.rodzaj === 'przeglad' && i.grupa === 'po_terminie').length,
    doneTydzien: d.zadania.filter((z) => {
      if (z.status !== 'done' || z.zarchiwizowane) return false;
      const t = new Date(z.statusOd || z.updatedAt).getTime();
      return t >= tydzien && czyja(z.przypisanyEmail ? [osobaKlucz(z.przypisanyEmail)] : [], false);
    }).length,
  };
}

/**
 * The team view: one row per person who has anything (in `emails` order, then
 * anyone else found on the items), and a last row (`email: ''`) for what nobody
 * was given or nobody owns — omitted when empty. `ukryte` widgets take their
 * columns off the table, so they do not earn anybody a row either.
 */
export function licznikiZespolu(
  d: PulpitWejscie,
  items: PulpitItem[],
  emails: string[],
  ukryte: readonly PulpitWidzet[] = [],
): { email: string; liczniki: PulpitLiczniki }[] {
  const kolejnosc = emails.map(osobaKlucz).filter(Boolean);
  const znane = new Set(kolejnosc);
  const dodaj = (e: string) => {
    if (e && !znane.has(e)) {
      znane.add(e);
      kolejnosc.push(e);
    }
  };
  for (const i of items) i.osoby.forEach(dodaj);
  for (const k of d.ksiegowania) dodaj(k.osoba);
  const out = [...kolejnosc, ''].map((email) => ({ email, liczniki: liczniki(d, items, email, true) }));
  // Only the counters the team table shows decide whether a row is worth one:
  // a person whose only number is last week's Done would get a row of zeros.
  const kolumny: Record<PulpitWidzet, (l: PulpitLiczniki) => number> = {
    ksiegowania: (l) => l.domBiezacy + l.domZalegle,
    zadania: (l) => l.zadaniaPoTerminie + l.zadaniaUtkniete,
    kalendarz: (l) => l.spotkaniaDzis,
    poczta: (l) => l.poczta,
    przeglady: (l) => l.przegladyPoTerminie,
  };
  const widoczne = PULPIT_WIDZETY.filter((w) => !ukryte.includes(w));
  return out.filter(({ liczniki: l }) => widoczne.some((w) => kolumny[w](l) > 0));
}

/**
 * Lays the Pulpit's widgets out in rows, so a row's two sides share their top and bottom
 * edge: row n holds the n-th left widget and the n-th right group. A small widget
 * (`maly`, e.g. today's calendar) never takes a row of its own — it joins the widget after
 * it on its side, or the one before when it comes last. When a side has more groups, the
 * surplus stacks into that side's last row, so no row stands half empty.
 */
export function wierszeWidzetow<W>(lewa: W[], prawa: W[], maly: (w: W) => boolean): [W[], W[]][] {
  const grupuj = (ids: W[]): W[][] => {
    const grupy: W[][] = [];
    let czeka: W[] = [];
    for (const w of ids) {
      czeka.push(w);
      if (!maly(w)) {
        grupy.push(czeka);
        czeka = [];
      }
    }
    if (czeka.length) {
      if (grupy.length) grupy[grupy.length - 1].push(...czeka);
      else grupy.push(czeka);
    }
    return grupy;
  };
  const l = grupuj(lewa);
  const p = grupuj(prawa);
  const n = Math.max(1, Math.min(l.length, p.length));
  const wiersz = (g: W[][], i: number): W[] => (i < n - 1 ? (g[i] ?? []) : g.slice(i).flat());
  return Array.from({ length: n }, (_, i) => [wiersz(l, i), wiersz(p, i)]);
}
