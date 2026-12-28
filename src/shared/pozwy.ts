/**
 * Pozwy sądowe — what a flat owes the community, with statutory interest, worked
 * out from the bookkeeping system's export of the flat's account ("lokinfo" XLS).
 *
 * Everything here is pure and shared: the renderer computes the result live as the
 * user edits, the main process prints the same result into the DOCX, and the tests
 * pin the arithmetic. An error here goes to court, so the rules are spelled out:
 *
 * THE FILE. One sheet per year: `mies | wn | wn_r | ma | saldo | saldo_nar`, month 0
 * the opening balance, months 1–12, row 13 the totals. `wn` is the month's charge
 * (rent), `wn_r` the utilities settlement (a surcharge, or an overpayment when
 * negative), `ma` the payments, `saldo` the month's change and `saldo_nar` the
 * running balance. The year comes from the file name ("lokinfo_007_20261208_…").
 *
 * THE CHECKS. Every row must satisfy `saldo = wn + wn_r − ma`, `saldo_nar` must be
 * the running sum of `saldo`, the totals row must equal the sums, and each later
 * year must open where the previous one closed. A gap in the first identity is
 * money the columns do not show — in practice interest the system booked itself.
 * The user names every such gap (booked interest, left out; or another charge,
 * with its due date) before a card can be printed; nothing is guessed.
 *
 * THE ALLOCATION (art. 451 § 2 KC). Payments and utilities overpayments go to the
 * debts due longest ago — unless the transfer's title names a month ("czynsz za
 * luty"), then to that month's rent. What a payment cannot place stays as credit
 * for the next charges. Interest booked by the system is never part of the
 * principal, and no interest runs on interest (art. 482 KC).
 *
 * THE TRANSFERS. A month's payments split into one part per transfer only when
 * the transfers add up to its `ma` exactly — Księgowania's first, else those of a
 * bank account history the user attached (a PDF, for months whose statements are
 * not in Księgowania), else both together; otherwise the month stays one part.
 *
 * PAYMENTS ADDED BY HAND. The user may add a payment to a month that the file does
 * not show (`wplatyDopisane`) — typed in, or a Księgowania transfer of a month the
 * file has no payments for, confirmed. It counts as the month's payment on top of
 * `ma` (the transfers split it just the same), the self-check expects the file's
 * balance less it, and the card says so. It goes when the file's `ma` of that month
 * changes (a fresh export most likely has it booked already).
 *
 * THE INTEREST (art. 481 § 2 KC). The statutory rate for delay: NBP's reference
 * rate + 5.5 p.p., changing on the day the reference rate changes. It runs on what
 * is still unpaid, from the day after the due date to the chosen day inclusive,
 * a year of 365 days, rounded to the grosz per rate period. Late payments that
 * were made carry no interest here (the file has no payment days).
 *
 * Money is kept in grosze (integers) all the way through; the file's złoty go in
 * through `gr` and come out through the formatters.
 */

import { toDayKey } from './calendar';

/* ================================ Money & days ================================ */

/** Złoty (as the file has them) → grosze. */
export const gr = (zl: number): number => Math.round(zl * 100);

/** Grosze → złoty. */
export const zl = (grosze: number): number => grosze / 100;

/** "1 234,56" — grouped like the rest of the app's reports. */
export function formatGr(grosze: number): string {
  const sign = grosze < 0 ? '−' : '';
  const abs = Math.abs(grosze);
  const whole = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${sign}${whole},${String(abs % 100).padStart(2, '0')}`;
}

/** A month: "YYYY-MM". */
export type MiesiacKey = string;

export const miesiacKey = (rok: number, mies: number): MiesiacKey => `${rok}-${String(mies).padStart(2, '0')}`;

export function miesiacParts(key: MiesiacKey): { rok: number; mies: number } {
  const [r, m] = key.split('-');
  return { rok: Number(r), mies: Number(m) };
}

/** "02.2026" — how the card prints a month. */
export function miesiacLabel(key: MiesiacKey): string {
  const { rok, mies } = miesiacParts(key);
  return `${String(mies).padStart(2, '0')}.${rok}`;
}

export function nastepnyMiesiac(key: MiesiacKey, delta = 1): MiesiacKey {
  const { rok, mies } = miesiacParts(key);
  const n = rok * 12 + (mies - 1) + delta;
  return miesiacKey(Math.floor(n / 12), (n % 12) + 1);
}

/** Days since 1970-01-01 of a "YYYY-MM-DD" date (calendar arithmetic, no time zones). */
export function dzien(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function dataZDnia(n: number): string {
  return new Date(n * 86_400_000).toISOString().slice(0, 10);
}

export function poprawnaData(iso: string | null | undefined): iso is string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  return dataZDnia(dzien(iso)) === iso;
}

/** "05.03.2026". */
export function dataLabel(iso: string): string {
  return poprawnaData(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : iso;
}

/** The due date of a month's charge: day `dzien` of that month, the month's last day when it has fewer. */
export function terminPlatnosci(rok: number, mies: number, dzienPlatnosci: number): string {
  const ostatni = new Date(Date.UTC(rok, mies, 0)).getUTCDate();
  const d = Math.min(Math.max(1, Math.trunc(dzienPlatnosci) || 1), ostatni);
  return `${rok}-${String(mies).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/* ================================ Stored shapes ================================ */

export type PozewTryb = '' | 'epu' | 'nakazowe' | 'upominawcze';

export const POZEW_TRYBY: Exclude<PozewTryb, ''>[] = ['epu', 'nakazowe', 'upominawcze'];

/**
 * Where the case stands, as the office sets it by hand: being prepared, sent to
 * court, the court asked for a supplement, a payment order issued, paid off.
 */
export type PozewStatus = 'przygotowanie' | 'wyslane' | 'uzupelnienie' | 'nakaz' | 'splacone';

export const POZEW_STATUSY: PozewStatus[] = ['przygotowanie', 'wyslane', 'uzupelnienie', 'nakaz', 'splacone'];

/** A change of the status: to what, when and by whom (the main process fills `by` in on save). */
export interface PozewStatusZmiana {
  status: PozewStatus;
  at: string;
  by: string;
}

export interface PozewDluznik {
  imieNazwisko: string;
  /** Digits only, one per owner sued (a flat owned jointly has several); never empty — `['']` when none was typed. */
  pesele: string[];
  /** The flat's number as the books have it ("22", "17A") — finds its transfers in Księgowania. */
  lokal: string;
  /** Where the debtor is served; filled from the community's seat and the flat, editable. */
  adres: string;
}

/** The community as the card names it — a copy of Adresy's identification, with what was missing typed in. */
export interface PozewWierzyciel {
  nazwa: string;
  adres: string;
  /** Digits only. */
  nip: string;
  /** Digits only. */
  regon: string;
}

/** One row of the XLS, in złoty as the file has them. */
export interface PozewWierszXls {
  mies: number;
  wn: number;
  wnR: number;
  ma: number;
  saldo: number;
  saldoNar: number;
}

/** A flat's account export as read from disk — the year is null when the file name has no date stamp. */
export interface PozwyXlsPlik {
  nazwa: string;
  rok: number | null;
  wiersze: PozewWierszXls[];
  podsumowanie: PozewWierszXls | null;
}

/** The files read, and a message for each that could not be. */
export interface PozwyXlsWynik {
  pliki: PozwyXlsPlik[];
  bledy: string[];
  /** Who read them in (the session's user) — the files' `wczytal`. */
  kto: string;
}

/** What reading bank histories (PDF) gave: the histories read, and a reason for each file that failed. */
export interface PozwyHistoriaWynik {
  historie: PozewHistoria[];
  bledy: string[];
}

/** Where reading bank histories has got to: file `nr` of `z`, and its step. */
export interface PozwyHistoriaPostep {
  plik: string;
  nr: number;
  z: number;
  /** Reading the PDF's text, the model listing the transfers, checking them against the text. */
  etap: 'tekst' | 'ai' | 'sprawdzanie';
}

/** One year's export of the flat's account. */
export interface PozewPlik {
  nazwa: string;
  rok: number;
  /** Months 0–12 in order. */
  wiersze: PozewWierszXls[];
  /** The totals row (13), when the file has one. */
  podsumowanie: PozewWierszXls | null;
  wczytano: string;
  wczytal: string;
}

/** What a gap between `saldo` and `wn + wn_r − ma` is — the user's call, never the app's. */
export type PozewRoznicaRodzaj = 'odsetki' | 'naleznosc';

export interface PozewRoznicaDecyzja {
  rodzaj: PozewRoznicaRodzaj;
  /**
   * The gap it was made for, grosze. A decision holds only while the month's gap
   * is still this amount — a replaced file with another gap there asks again.
   */
  kwota: number;
  /** For 'naleznosc': how the card names it ("Koszty upomnienia"). */
  nazwa: string;
  /** For 'naleznosc': when it fell due. */
  termin: string;
}

/** A transfer read from an accounting file of Księgowania, booked onto the flat. */
export interface PozewPrzelew {
  /** The day it was booked, "YYYY-MM-DD". */
  data: string;
  /** Złoty. */
  kwota: number;
  tytul: string;
  /** The account it was booked to ("204-000022"). */
  konto: string;
  /** The accounting file it came from (file name only) — or the bank history PDF, for one read from there. */
  plik: string;
  /** Read from a bank account history (PDF) the user attached, not from Księgowania; absent otherwise. */
  zHistorii?: true;
}

/**
 * A bank account history the user attached (a PDF from online banking) — the
 * transfers' titles for months Księgowania has no statements of. Only incoming
 * transfers, each one confirmed in the PDF's own text: date, amount and title.
 */
export interface PozewHistoria {
  /** The PDF's file name. */
  plik: string;
  wczytano: string;
  wczytal: string;
  /** Its incoming transfers (`zHistorii`, `konto` blank). */
  przelewy: PozewPrzelew[];
  /** Transfers the reading found that the PDF's text did not confirm — left out. */
  pominiete: number;
}

/** What a look into Księgowania found, kept with the entry (the files live on one computer's disk). */
export interface PozewKsiegowania {
  sprawdzono: string;
  sprawdzil: string;
  /** The community it was searched in (Adresy's name). */
  adresNazwa: string;
  /** The flat number it was searched for. */
  lokal: string;
  /** The years it covered. */
  lata: number[];
  przelewy: PozewPrzelew[];
  /** Months ("YYYY-MM") with a booked statement whose accounting file this computer could not read. */
  nieczytelne: MiesiacKey[];
  /** Months with any booked statement of the community. */
  miesiace: MiesiacKey[];
}

export interface PozewPostepowanie {
  sadSygnatura: string;
  dataPozwu: string;
  wystawienieNoty: string;
  nakazZaplaty: string;
  wowe: string;
  notatki: string;
}

/** Where the rates of a result came from. */
export interface PozewStawkiZrodlo {
  /** 'nbp' — confirmed against NBP when computed; 'zapisane' — NBP did not answer and the user chose the stored table. */
  rodzaj: 'nbp' | 'zapisane';
  /** When the stored table was last confirmed against NBP. */
  sprawdzono: string | null;
  /** Who chose the stored table (for 'zapisane'). */
  zatwierdzil?: string;
  at: string;
}

/** One period of the statutory rate for delay. */
export interface PozwyStawka {
  /** "YYYY-MM-DD". */
  obowiazujeOd: string;
  /** NBP reference rate, % a year. */
  stopaReferencyjna: number;
  /** Statutory interest for delay, % a year (reference + 5.5). */
  stawka: number;
}

/** The rate table as stored, with when it was last confirmed against NBP. */
export interface PozwyStawkiStan {
  stawki: PozwyStawka[];
  sprawdzono: string | null;
}

/** A row of `pozwy_stawki` as a backup carries it. */
export interface PozwyStawkaZapis extends PozwyStawka {
  id: number;
  zrodlo: string;
  pobranoAt: string | null;
  sprawdzonoAt: string | null;
}

/** The result as it was when the entry was last saved — what the list shows and the DOCX prints. */
export interface PozewWynikZapis {
  obliczono: string;
  stawkiZrodlo: PozewStawkiZrodlo | null;
  wynik: PozewWynik;
}

export interface PozewDane {
  dluznik: PozewDluznik;
  wierzyciel: PozewWierzyciel;
  tryb: PozewTryb;
  /** Where the case stands. */
  status: PozewStatus;
  /** Its changes, oldest first. */
  statusy: PozewStatusZmiana[];
  /** The demand for payment ("wezwanie do zapłaty"), "YYYY-MM-DD" or ''. */
  wezwanieData: string;
  pliki: PozewPlik[];
  /** The day of the month rent falls due (1–31, the month's last day when it has fewer). */
  dzienPlatnosci: number;
  /** The day interest is counted to, inclusive. */
  odsetkiNaDzien: string;
  /**
   * The first month the claim covers, set by hand ('' = from the oldest unpaid month). Debts of
   * earlier months stay in the allocation (payments still go to them) but are not claimed.
   */
  odMiesiaca: MiesiacKey | '';
  /** Due dates of the utilities settlements, by `${rok}-${mies}` — default: payment day of the next month. */
  terminyMediow: Record<string, string>;
  /** The user's reading of each gap, by `${rok}-${mies}`. */
  roznice: Record<string, PozewRoznicaDecyzja>;
  /**
   * Where each payment goes, by part id: 'najstarsze', a month, or several months joined by ','
   * (see `celMiesiace`). Absent = the title's months, else the oldest.
   */
  przypisania: Record<string, 'najstarsze' | MiesiacKey>;
  /**
   * Payments the file does not show, added by the user, by month — grosze, counted on
   * top of the month's `ma` (see THE FILE / PAYMENTS ADDED BY HAND above).
   */
  wplatyDopisane: Record<MiesiacKey, number>;
  /** The resolution behind each rent, by `uchwalaKlucz` (the rent in grosze). */
  uchwaly: Record<string, string>;
  ksiegowania: PozewKsiegowania | null;
  /** Bank account histories attached for the transfers' titles (see `PozewHistoria`). */
  historie: PozewHistoria[];
  postepowanie: PozewPostepowanie;
  wynik: PozewWynikZapis | null;
  pobrania: { at: string; by: string; plik: string }[];
}

export interface Pozew {
  id: number;
  /** The community, by its Adresy name (survives a restore that renumbers addresses). */
  adresNazwa: string;
  dane: PozewDane;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

/** A row of the list: who, where, the case and the last saved result's totals (grosze). */
export interface PozewSkrot {
  id: number;
  adresNazwa: string;
  dluznik: PozewDluznik;
  tryb: PozewTryb;
  status: PozewStatus;
  /** The last change of the status, if it was ever changed. */
  statusZmiana: PozewStatusZmiana | null;
  wezwanieData: string;
  sadSygnatura: string;
  obliczono: string | null;
  naleznoscGlowna: number | null;
  odsetki: number | null;
  odKiedy: MiesiacKey | null;
  /** The last month the saved computation covers (null for a result saved before it was recorded). */
  doKiedy: MiesiacKey | null;
  odsetkiNaDzien: string | null;
  gotowy: boolean | null;
  ostatniePobranie: string | null;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export const DZIEN_PLATNOSCI_DOMYSLNY = 10;

export function pustyPozew(dzisiaj: string): PozewDane {
  return {
    dluznik: { imieNazwisko: '', pesele: [''], lokal: '', adres: '' },
    wierzyciel: { nazwa: '', adres: '', nip: '', regon: '' },
    tryb: '',
    status: 'przygotowanie',
    statusy: [],
    wezwanieData: '',
    pliki: [],
    dzienPlatnosci: DZIEN_PLATNOSCI_DOMYSLNY,
    odsetkiNaDzien: dzisiaj,
    odMiesiaca: '',
    terminyMediow: {},
    roznice: {},
    przypisania: {},
    wplatyDopisane: {},
    uchwaly: {},
    ksiegowania: null,
    historie: [],
    postepowanie: { sadSygnatura: '', dataPozwu: '', wystawienieNoty: '', nakazZaplaty: '', wowe: '', notatki: '' },
    wynik: null,
    pobrania: [],
  };
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

const czyStatus = (v: unknown): v is PozewStatus => POZEW_STATUSY.includes(v as PozewStatus);

/** A stored status history, whatever it holds: entries with a known status, in the order kept. */
export function normalizeStatusy(v: unknown): PozewStatusZmiana[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => {
    const z = obj(x);
    return czyStatus(z.status) ? [{ status: z.status, at: str(z.at), by: str(z.by) }] : [];
  });
}

function normalizeWiersz(v: unknown): PozewWierszXls {
  const o = obj(v);
  return { mies: num(o.mies), wn: num(o.wn), wnR: num(o.wnR), ma: num(o.ma), saldo: num(o.saldo), saldoNar: num(o.saldoNar) };
}

/** Months to amounts in grosze: a key "YYYY-MM", a positive whole number. */
function dopisaneMap(v: unknown): Record<MiesiacKey, number> {
  const out: Record<MiesiacKey, number> = {};
  for (const [k, val] of Object.entries(obj(v))) {
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(k) && Number.isInteger(val) && (val as number) > 0) out[k] = val as number;
  }
  return out;
}

function stringMap(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(obj(v))) if (typeof val === 'string') out[k] = val;
  return out;
}

function normalizePrzelew(v: unknown): PozewPrzelew {
  const t = obj(v);
  return { data: str(t.data), kwota: num(t.kwota), tytul: str(t.tytul), konto: str(t.konto), plik: str(t.plik) };
}

/** Whatever a stored row or a backup holds, as a complete `PozewDane` — a missing field gets its default. */
export function normalizePozewDane(raw: unknown, dzisiaj = toDayKey(new Date())): PozewDane {
  const o = obj(raw);
  const base = pustyPozew(dzisiaj);
  const dl = obj(o.dluznik);
  const wz = obj(o.wierzyciel);
  const po = obj(o.postepowanie);
  const tryb = str(o.tryb) as PozewTryb;
  const roznice: Record<string, PozewRoznicaDecyzja> = {};
  for (const [k, v] of Object.entries(obj(o.roznice))) {
    const d = obj(v);
    if (d.rodzaj === 'odsetki' || d.rodzaj === 'naleznosc') {
      roznice[k] = { rodzaj: d.rodzaj, kwota: Math.round(num(d.kwota)), nazwa: str(d.nazwa), termin: str(d.termin) };
    }
  }
  const ks = obj(o.ksiegowania);
  const wynik = obj(o.wynik);
  return {
    dluznik: {
      imieNazwisko: str(dl.imieNazwisko),
      pesele: normalizePesele(dl),
      lokal: str(dl.lokal),
      adres: str(dl.adres),
    },
    wierzyciel: { nazwa: str(wz.nazwa), adres: str(wz.adres), nip: str(wz.nip), regon: str(wz.regon) },
    tryb: POZEW_TRYBY.includes(tryb as Exclude<PozewTryb, ''>) ? tryb : '',
    status: czyStatus(o.status) ? o.status : base.status,
    statusy: normalizeStatusy(o.statusy),
    wezwanieData: str(o.wezwanieData),
    pliki: Array.isArray(o.pliki)
      ? o.pliki.map((p) => {
          const f = obj(p);
          return {
            nazwa: str(f.nazwa),
            rok: num(f.rok),
            wiersze: Array.isArray(f.wiersze) ? f.wiersze.map(normalizeWiersz) : [],
            podsumowanie: f.podsumowanie ? normalizeWiersz(f.podsumowanie) : null,
            wczytano: str(f.wczytano),
            wczytal: str(f.wczytal),
          };
        })
      : [],
    dzienPlatnosci:
      Number.isInteger(o.dzienPlatnosci) && (o.dzienPlatnosci as number) >= 1 && (o.dzienPlatnosci as number) <= 31
        ? (o.dzienPlatnosci as number)
        : base.dzienPlatnosci,
    odsetkiNaDzien: poprawnaData(str(o.odsetkiNaDzien)) ? str(o.odsetkiNaDzien) : base.odsetkiNaDzien,
    odMiesiaca: /^\d{4}-(0[1-9]|1[0-2])$/.test(str(o.odMiesiaca)) ? str(o.odMiesiaca) : '',
    terminyMediow: stringMap(o.terminyMediow),
    roznice,
    przypisania: stringMap(o.przypisania),
    wplatyDopisane: dopisaneMap(o.wplatyDopisane),
    uchwaly: stringMap(o.uchwaly),
    ksiegowania:
      o.ksiegowania && typeof o.ksiegowania === 'object'
        ? {
            sprawdzono: str(ks.sprawdzono),
            sprawdzil: str(ks.sprawdzil),
            adresNazwa: str(ks.adresNazwa),
            lokal: str(ks.lokal),
            lata: Array.isArray(ks.lata) ? ks.lata.filter((r): r is number => Number.isInteger(r)) : [],
            przelewy: Array.isArray(ks.przelewy) ? ks.przelewy.map(normalizePrzelew) : [],
            nieczytelne: Array.isArray(ks.nieczytelne) ? ks.nieczytelne.filter((m): m is string => typeof m === 'string') : [],
            miesiace: Array.isArray(ks.miesiace) ? ks.miesiace.filter((m): m is string => typeof m === 'string') : [],
          }
        : null,
    historie: Array.isArray(o.historie)
      ? o.historie.map((h) => {
          const x = obj(h);
          return {
            plik: str(x.plik),
            wczytano: str(x.wczytano),
            wczytal: str(x.wczytal),
            przelewy: Array.isArray(x.przelewy)
              ? x.przelewy.map((p): PozewPrzelew => ({ ...normalizePrzelew(p), konto: '', zHistorii: true }))
              : [],
            pominiete: num(x.pominiete),
          };
        })
      : [],
    postepowanie: {
      sadSygnatura: str(po.sadSygnatura),
      dataPozwu: str(po.dataPozwu),
      wystawienieNoty: str(po.wystawienieNoty),
      nakazZaplaty: str(po.nakazZaplaty),
      wowe: str(po.wowe),
      notatki: str(po.notatki),
    },
    wynik: wynik.wynik && typeof wynik.wynik === 'object' ? (wynik as unknown as PozewWynikZapis) : null,
    pobrania: Array.isArray(o.pobrania)
      ? o.pobrania.map((p) => {
          const b = obj(p);
          return { at: str(b.at), by: str(b.by), plik: str(b.plik) };
        })
      : [],
  };
}

/**
 * A copy for "Duplikuj": everything that describes the debt, nothing of the case
 * (its status, court, dates, notes), the downloads or the saved result — a
 * duplicate is a new case to work out, typically the next debtor of the same community.
 */
export function duplikatPozwu(dane: PozewDane): PozewDane {
  const kopia = normalizePozewDane(JSON.parse(JSON.stringify(dane)) as unknown, dane.odsetkiNaDzien);
  return {
    ...kopia,
    status: 'przygotowanie',
    statusy: [],
    // The demand for payment is the case's own; the card prints its date.
    wezwanieData: '',
    // So is the month the claim starts from.
    odMiesiaca: '',
    postepowanie: { sadSygnatura: '', dataPozwu: '', wystawienieNoty: '', nakazZaplaty: '', wowe: '', notatki: '' },
    wynik: null,
    pobrania: [],
  };
}

/* ================================ PESEL ================================ */

/** The stored PESEL numbers: `pesele`, or the single `pesel` an entry saved before owners could be several had. */
function normalizePesele(dl: Record<string, unknown>): string[] {
  const lista = Array.isArray(dl.pesele) ? dl.pesele.filter((x): x is string => typeof x === 'string') : [str(dl.pesel)];
  return lista.length > 0 ? lista : [''];
}

/** The PESEL numbers typed in, empty ones left out. */
export const peseleWpisane = (dl: PozewDluznik): string[] => dl.pesele.map((p) => p.trim()).filter(Boolean);

/** True for 11 digits with a valid check digit. */
export function poprawnyPesel(pesel: string): boolean {
  if (!/^\d{11}$/.test(pesel)) return false;
  const wagi = [1, 3, 7, 9, 1, 3, 7, 9, 1, 3];
  const suma = wagi.reduce((s, w, i) => s + w * Number(pesel[i]), 0);
  return (10 - (suma % 10)) % 10 === Number(pesel[10]);
}

/* ================================ The XLS ================================ */

/** The year a "lokinfo_007_20261208_120000.xls" file covers: the YYYYMMDD stamp's year. Null when the name has none. */
export function rokZNazwyPliku(nazwa: string): number | null {
  const m = /(?:^|\D)(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?!\d)/.exec(nazwa);
  return m ? Number(m[1]) : null;
}

export type XlsBlad =
  | { kod: 'brakNaglowka' }
  | { kod: 'brakMiesiaca'; mies: number }
  | { kod: 'powtorzonyMiesiac'; mies: number }
  | { kod: 'zlaWartosc'; wiersz: number; kolumna: string };

const KOLUMNY = ['mies', 'wn', 'wn_r', 'ma', 'saldo', 'saldo_nar'] as const;

/**
 * The sheet's rows (as SheetJS `header: 1` gives them) → the year's months and
 * totals. The header row is found by its column names, wherever it is; month 0–12
 * must all be there, each once, and every amount a number.
 */
export function parsujArkusz(rows: unknown[][]): { wiersze: PozewWierszXls[]; podsumowanie: PozewWierszXls | null } | XlsBlad {
  const norm = (v: unknown) => String(v ?? '').trim().toLowerCase();
  const headerIdx = rows.findIndex((r) => Array.isArray(r) && KOLUMNY.every((k) => r.some((c) => norm(c) === k)));
  if (headerIdx < 0) return { kod: 'brakNaglowka' };
  const header = rows[headerIdx].map(norm);
  const col = Object.fromEntries(KOLUMNY.map((k) => [k, header.indexOf(k)])) as Record<(typeof KOLUMNY)[number], number>;
  const liczba = (v: unknown): number | null => {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string') {
      const t = v.replace(/\s/g, '').replace(',', '.');
      if (t === '') return 0;
      const n = Number(t);
      return Number.isFinite(n) ? n : null;
    }
    if (v === null || v === undefined) return 0;
    return null;
  };
  const byMies = new Map<number, PozewWierszXls>();
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!Array.isArray(r) || r.every((c) => c === null || c === undefined || String(c).trim() === '')) continue;
    // A row with no month (a label, a "Razem" line) is not a month row — never month 0.
    const surowyMies = r[col.mies];
    if (surowyMies === null || surowyMies === undefined || String(surowyMies).trim() === '') continue;
    const mies = liczba(surowyMies);
    if (mies === null || !Number.isInteger(mies) || mies < 0 || mies > 13) continue;
    // A repeated month (a doubled block, a stray subtotal) would silently replace the first.
    if (byMies.has(mies)) return { kod: 'powtorzonyMiesiac', mies };
    const vals: Record<string, number> = {};
    for (const k of ['wn', 'wn_r', 'ma', 'saldo', 'saldo_nar'] as const) {
      const v = liczba(r[col[k]]);
      if (v === null) return { kod: 'zlaWartosc', wiersz: i + 1, kolumna: k };
      vals[k] = v;
    }
    byMies.set(mies, {
      mies,
      wn: vals.wn,
      wnR: vals.wn_r,
      ma: vals.ma,
      saldo: vals.saldo,
      saldoNar: vals.saldo_nar,
    });
  }
  for (let m = 0; m <= 12; m++) if (!byMies.has(m)) return { kod: 'brakMiesiaca', mies: m };
  return {
    wiersze: Array.from({ length: 13 }, (_, m) => byMies.get(m) as PozewWierszXls),
    podsumowanie: byMies.get(13) ?? null,
  };
}

/* ================================ The transfer title ================================ */

const BEZ_OGONKOW: Record<string, string> = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };

const NAZWY: { re: RegExp; mies: number; kontekst?: boolean }[] = [
  { re: /stycz(?:en|nia|niu|niem)/, mies: 1 },
  { re: /lut(?:y|ego|ym)/, mies: 2 },
  { re: /mar(?:zec|ca|cu|cem)/, mies: 3 },
  { re: /kwie(?:cien|tnia|tniu|tniem)/, mies: 4 },
  // "Maja" is also a first name — taken only with a year or a word saying it is a month.
  { re: /maj(?:a|u|em)?/, mies: 5, kontekst: true },
  { re: /czerw(?:iec|ca|cu|cem)/, mies: 6 },
  { re: /lip(?:iec|ca|cu|cem)/, mies: 7 },
  { re: /sierp(?:ien|nia|niu|niem)/, mies: 8 },
  { re: /wrze(?:sien|snia|sniu|sniem)/, mies: 9 },
  { re: /pazdziernik(?:a|u|iem)?/, mies: 10 },
  { re: /listopad(?:a|zie|em)?/, mies: 11 },
  { re: /grud(?:zien|nia|niu|niem)/, mies: 12 },
];

const RZYMSKIE = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'];
const RZYMSKIE_RE = '(xii|xi|x|ix|viii|vii|vi|v|iv|iii|ii|i)';
const ZNACZNIK = '(?:m-?c|mc|m\\.c\\.|miesiac|miesiaca|mies\\.?)';
const ROK_RE = '(20\\d{2}|\\d{2})';

/**
 * The month a transfer was earmarked for, if its title names exactly one: "czynsz
 * za luty", "OPŁATA ZA M-C 01/2026", "za m-c VII/2026r.", "czynsz 03.2026". A year
 * the title leaves out is the one that puts the month within the twelve months
 * from ten before the payment to one after it. Dates ("10.02.2026") do not count. A title
 * naming several months ("za styczeń i luty", "08-09.2026") earmarks the payment for all
 * of them, oldest first.
 */
export function miesiaceZTytulu(tytul: string, miesiacWplaty: MiesiacKey): MiesiacKey[] {
  const t = tytul.toLowerCase().replace(/[ąćęłńóśźż]/g, (c) => BEZ_OGONKOW[c] ?? c);
  const found = new Set<MiesiacKey>();
  const zRokiem = (mies: number, rokTxt: string | undefined) => {
    if (mies < 1 || mies > 12) return;
    let rok: number;
    if (rokTxt) {
      rok = rokTxt.length === 2 ? 2000 + Number(rokTxt) : Number(rokTxt);
    } else {
      const { rok: rokWplaty } = miesiacParts(miesiacWplaty);
      const kandydaci = [rokWplaty - 1, rokWplaty, rokWplaty + 1].map((r) => miesiacKey(r, mies));
      const od = nastepnyMiesiac(miesiacWplaty, -10);
      const doM = nastepnyMiesiac(miesiacWplaty, 1);
      const k = kandydaci.find((c) => c >= od && c <= doM);
      if (!k) return;
      rok = miesiacParts(k).rok;
    }
    found.add(miesiacKey(rok, mies));
  };

  // Month names, inflected, optionally with a year. A two-digit year only with a
  // separator ("luty/26", "luty '26") or "r."/"roku" after it ("luty 26r.") — never
  // a bare number, which is as likely the amount ("czynsz za luty 50 zł").
  for (const { re, mies, kontekst } of NAZWY) {
    const full = new RegExp(
      `(^|[^a-z])(${re.source})(?![a-z])` +
        `(?:\\s*(20\\d{2})(?!\\d)\\s*(?:r\\.?|roku)?|\\s*[/.'-]\\s*(\\d{2})(?!\\d)|\\s*(\\d{2})(?!\\d)\\s*(?:roku|r\\.?)(?![a-z]))?`,
      'g',
    );
    let m: RegExpExecArray | null;
    while ((m = full.exec(t))) {
      const rok = m[3] ?? m[4] ?? m[5];
      if (kontekst && !rok) {
        const przed = t.slice(Math.max(0, m.index - 24), m.index + m[1].length);
        if (!/(za|czynsz|oplata|oplaty|m-?c|mc|miesiac|mies\.?)\s*$/.test(przed)) continue;
      }
      zRokiem(mies, rok);
    }
  }
  // Roman numerals after a "month" word: "m-c VII", "mc. XII/2025".
  for (const m of t.matchAll(new RegExp(`(?:^|[^a-z])${ZNACZNIK}\\s*${RZYMSKIE_RE}(?![a-z])(?:\\s*[/.-]\\s*${ROK_RE}(?!\\d))?`, 'g'))) {
    zRokiem(RZYMSKIE.indexOf(m[1]) + 1, m[2]);
  }
  // "za VII/2026" — after "za" only with a year or two letters and more ("za i" is Polish for "for and"),
  // and never a quarter or a half-year ("za IV kwartał", "za II półrocze").
  for (const m of t.matchAll(
    new RegExp(`(?:^|[^a-z])za\\s+${RZYMSKIE_RE}(?![a-z])(?!\\s*\\.?\\s*(?:kw|polr))(?:\\s*[/.-]\\s*${ROK_RE}(?!\\d))?`, 'g'),
  )) {
    if (!m[2] && m[1].length < 2) continue;
    zRokiem(RZYMSKIE.indexOf(m[1]) + 1, m[2]);
  }
  // A bare Roman month with a 4-digit year: "VII/2026".
  for (const m of t.matchAll(new RegExp(`(?:^|[^a-z0-9])${RZYMSKIE_RE}\\s*[/.-]\\s*(20\\d{2})(?!\\d)`, 'g'))) {
    zRokiem(RZYMSKIE.indexOf(m[1]) + 1, m[2]);
  }
  // "08-09.2026", "01–03/2026": a span of months with one year — every month in it.
  for (const m of t.matchAll(/(?<![\d./-])(0?[1-9]|1[0-2])\s*[-–]\s*(0?[1-9]|1[0-2])\s*[./]\s*(20\d{2})(?![\d./-])/g)) {
    const [od, doM] = [Number(m[1]), Number(m[2])];
    if (od < doM) for (let k = od; k <= doM; k++) zRokiem(k, m[3]);
  }
  // "02/2026", "2.2026", "02-2026" — not the tail of a date ("10.02.2026").
  for (const m of t.matchAll(/(?<![\d./-])(0?[1-9]|1[0-2])\s*[/.-]\s*(20\d{2})(?![\d./-])/g)) {
    zRokiem(Number(m[1]), m[2]);
  }
  // "2026-02", "2026.02" — not a full date ("2026-02-10").
  for (const m of t.matchAll(/(?<![\d./-])(20\d{2})[./-](0[1-9]|1[0-2])(?![\d./-]?\d)/g)) {
    zRokiem(Number(m[2]), m[1]);
  }
  // "m-c 02", "mies. 3" — a number after a "month" word.
  for (const m of t.matchAll(new RegExp(`(?:^|[^a-z])${ZNACZNIK}\\s*(0?[1-9]|1[0-2])(?!\\d)(?:\\s*[/.-]\\s*${ROK_RE}(?!\\d))?`, 'g'))) {
    zRokiem(Number(m[1]), m[2]);
  }
  return [...found].sort();
}

/* ================================ Rates ================================ */

/** Since 1 January 2016 the statutory rate for delay is NBP's reference rate + 5.5 p.p. (art. 481 § 2 KC). */
export const STAWKI_OD = '2016-01-01';
export const MARZA_USTAWOWA = 5.5;

/**
 * NBP's archive of base rates (static.nbp.pl/dane/stopy/stopy_procentowe_archiwum.xml)
 * → the reference rate's changes, oldest first. Null when the text is not that file
 * (an error page answers with status 200 too) or holds no reference rate.
 */
export function parsujStopyNbp(xml: string): { obowiazujeOd: string; stopa: number }[] | null {
  const tekst = xml.replace(/^﻿/, '');
  if (!/<stopy_procentowe(?:_archiwum)?[\s>]/.test(tekst)) return null;
  const out = new Map<string, number>();
  // Archive: <pozycje obowiazuje_od="…"> <pozycja id="ref" oprocentowanie="…"/> … </pozycje>
  for (const blok of tekst.matchAll(/<pozycje\s+obowiazuje_od="(\d{4}-\d{2}-\d{2})"\s*>([\s\S]*?)<\/pozycje>/g)) {
    const ref = /<pozycja\s+id="ref"\s+oprocentowanie="([\d,.]+)"/.exec(blok[2]);
    if (ref) out.set(blok[1], Number(ref[1].replace(',', '.')));
  }
  // Current rates: <pozycja id="ref" … oprocentowanie="…" … obowiazuje_od="…" />
  for (const p of tekst.matchAll(/<pozycja\s+([^>]*?)\/?>/g)) {
    const attrs = p[1];
    if (!/\bid="ref"/.test(attrs)) continue;
    const opr = /oprocentowanie="([\d,.]+)"/.exec(attrs);
    const od = /obowiazuje_od="(\d{4}-\d{2}-\d{2})"/.exec(attrs);
    if (opr && od) out.set(od[1], Number(opr[1].replace(',', '.')));
  }
  const lista = [...out.entries()]
    .filter(([, s]) => Number.isFinite(s))
    .map(([obowiazujeOd, stopa]) => ({ obowiazujeOd, stopa }))
    .sort((a, b) => a.obowiazujeOd.localeCompare(b.obowiazujeOd));
  return lista.length > 0 ? lista : null;
}

/**
 * The reference rate's changes → the statutory rate's periods from 1 January 2016:
 * the first period starts that day with the reference rate then in force; a change
 * that does not move the rate is not a new period.
 */
export function stawkiUstawowe(stopy: { obowiazujeOd: string; stopa: number }[]): PozwyStawka[] {
  const sorted = [...stopy].sort((a, b) => a.obowiazujeOd.localeCompare(b.obowiazujeOd));
  const out: PozwyStawka[] = [];
  const wStartowym = [...sorted].reverse().find((s) => s.obowiazujeOd <= STAWKI_OD);
  const push = (obowiazujeOd: string, stopa: number) => {
    const stawka = Math.round((stopa + MARZA_USTAWOWA) * 100) / 100;
    if (out.length > 0 && out[out.length - 1].stawka === stawka) return;
    out.push({ obowiazujeOd, stopaReferencyjna: stopa, stawka });
  };
  if (wStartowym) push(STAWKI_OD, wStartowym.stopa);
  for (const s of sorted) if (s.obowiazujeOd > STAWKI_OD) push(s.obowiazujeOd, s.stopa);
  return out;
}

/* ================================ The computation ================================ */

export type PozycjaRodzaj = 'saldo' | 'czynsz' | 'media' | 'inne';

/** One period of an item's interest. */
export interface PozewOkresOdsetek {
  od: string;
  do: string;
  dni: number;
  stawka: number;
  /** Grosze. */
  kwota: number;
}

/** A debt: a month's rent, the unpaid opening balance, a utilities settlement, another charge. */
export interface PozewPozycja {
  /** 'saldo:2025-12', 'czynsz:2026-01', 'media:2026-06', 'inne:2026-09', 'korekta:2026-03'. */
  id: string;
  rodzaj: PozycjaRodzaj;
  /** The month it belongs to (for the opening balance: December of the year before). */
  miesiac: MiesiacKey;
  /** What was charged, grosze. */
  naliczenie: number;
  /** When it fell due. */
  termin: string;
  /** What is still unpaid after the allocation, grosze — the interest's base. */
  pozostalo: number;
  /** Interest to the chosen day, grosze. */
  odsetki: number;
  okresy: PozewOkresOdsetek[];
  /** Due before the interest day (so interest runs). */
  wymagalna: boolean;
  /** For 'inne': the name the user gave it. */
  nazwa?: string;
}

/**
 * The months a payment's target names, in order: one ("2026-08"), or several a title
 * earmarked it for ("2026-08,2026-09" — paid in that order, the rest to the oldest).
 */
export const celMiesiace = (cel: MiesiacKey): MiesiacKey[] => cel.split(',').filter(Boolean);

/** A target's months for people: "sierpień 2026, wrzesień 2026". */
export const celLabel = (cel: MiesiacKey): string => celMiesiace(cel).map(miesiacLabel).join(', ');

export type CzescZrodlo = 'xls' | 'przelew';
export type CelZ = 'domyslny' | 'tytul' | 'uzytkownik';

/** A payment, or a part of one month's payments, and where it went. */
export interface PozewWplata {
  /** `${rok}-${mm}` for a month's payments as a whole, `${rok}-${mm}#${n}` for one transfer. */
  id: string;
  miesiac: MiesiacKey;
  /** Grosze. */
  kwota: number;
  zrodlo: CzescZrodlo;
  przelew?: PozewPrzelew;
  /** Months the title names. */
  wykryte: MiesiacKey[];
  /** Where it was meant to go: the oldest debts, or a month or months (see `celMiesiace`). */
  cel: 'najstarsze' | MiesiacKey;
  celZ: CelZ;
  /** Where it went: items and amounts (grosze). Whatever is missing stayed as credit. */
  zaliczono: { pozycjaId: string; kwota: number }[];
  /** The target months had no rent to pay (paid already, or not in the files): it went to the oldest instead. */
  celNiedostepny?: boolean;
}

/** One month of the files, as the month-by-month table shows it. */
export interface PozewMiesiac {
  klucz: MiesiacKey;
  rok: number;
  mies: number;
  /** Grosze, as the file has them. */
  wn: number;
  wnR: number;
  ma: number;
  saldo: number;
  saldoNar: number;
  /** `saldo − (wn + wn_r − ma)`, grosze; 0 when the row adds up. */
  roznica: number;
  /** Transfers Księgowania booked onto the flat in this month. */
  przelewy: PozewPrzelew[];
  /** Their sum differs from the month's payments (so they are shown, but the payments stay one part). */
  przelewyNiezgodne: boolean;
  /**
   * A payment the user added to the month, grosze (`PozewDane.wplatyDopisane`) — paid on top of `ma`.
   * Absent in a result saved before payments could be added.
   */
  dopisane?: number;
  /** No statement of the community is booked for this month in Księgowania. */
  bezKsiegowania: boolean;
}

/** A row of the rent table: consecutive months of the same rent and the same unpaid amount. */
export interface PozewGrupa {
  od: MiesiacKey;
  do: MiesiacKey;
  miesiecy: number;
  /** The monthly rent, grosze; null for the opening balance (its months are not in the files). */
  czynsz: number | null;
  /** Unpaid, grosze — the interest's base. */
  zaleglosc: number;
  odsetki: number;
  /** Key of `PozewDane.uchwaly`; null for the opening balance. */
  uchwalaKlucz: string | null;
  pozycje: string[];
}

export type PozewProblem =
  | { kod: 'brakPlikow'; blokuje: true }
  | { kod: 'lukaLat'; rok: number; blokuje: true }
  | { kod: 'saldoOtwarcia'; rok: number; oczekiwane: number; jest: number; blokuje: true }
  | { kod: 'roznicaBezDecyzji'; miesiac: MiesiacKey; kwota: number; blokuje: true }
  | { kod: 'saldoNarastajace'; miesiac: MiesiacKey; oczekiwane: number; jest: number; blokuje: true }
  | { kod: 'podsumowanie'; rok: number; kolumna: 'wn' | 'wn_r' | 'ma' | 'saldo_nar'; oczekiwane: number; jest: number; blokuje: true }
  | { kod: 'brakStawki'; data: string; blokuje: true }
  | { kod: 'zlyTermin'; pozycjaId: string; blokuje: true }
  | { kod: 'kontrola'; oczekiwane: number; jest: number; blokuje: true }
  | { kod: 'celNiedostepny'; wplataId: string; cel: MiesiacKey; blokuje: false }
  | { kod: 'przelewyNiezgodne'; miesiac: MiesiacKey; suma: number; ma: number; blokuje: false };

export interface PozewWynik {
  pozycje: PozewPozycja[];
  grupy: PozewGrupa[];
  /** Utilities and other charges still unpaid, in due order. */
  inne: PozewPozycja[];
  wplaty: PozewWplata[];
  miesiace: PozewMiesiac[];
  /** Grosze. */
  naleznoscGlowna: number;
  odsetki: number;
  razem: number;
  /** The oldest unpaid month claimed. */
  odKiedy: MiesiacKey | null;
  /**
   * The first month claimed as the user set it. Absent when the claim runs from the oldest unpaid
   * month — so a result saved before the month could be set still equals the one computed now.
   */
  odMiesiaca?: MiesiacKey;
  /** Unpaid principal of months before `odMiesiaca`, grosze — left out of the claim, no interest on it. Set with `odMiesiaca`. */
  pominieto?: number;
  /**
   * The last month the files charge anything for — what the claim is counted to.
   * A later claim for the arrears that follow starts the month after.
   */
  doKiedy: MiesiacKey | null;
  /** Gaps the user called booked interest — left out, grosze. */
  odsetkiZaksiegowane: number;
  /** Money no debt was left to take, grosze. */
  nadplata: number;
  /** The last file's closing balance, grosze. */
  saldoKoncowe: number;
  /** The rate periods the interest used. */
  stawkiUzyte: PozwyStawka[];
  odsetkiNaDzien: string;
  dzienPlatnosci: number;
  problemy: PozewProblem[];
  /** True when nothing blocks printing. */
  gotowy: boolean;
}

export interface PozewWejscie {
  pliki: PozewPlik[];
  dzienPlatnosci: number;
  odsetkiNaDzien: string;
  terminyMediow: Record<string, string>;
  roznice: Record<string, PozewRoznicaDecyzja>;
  przypisania: Record<string, 'najstarsze' | MiesiacKey>;
  /** `PozewDane.wplatyDopisane`; absent = none. */
  wplatyDopisane?: Record<MiesiacKey, number>;
  ksiegowania: PozewKsiegowania | null;
  /** Attached bank histories (`PozewDane.historie`); absent = none. */
  historie?: PozewHistoria[];
  stawki: PozwyStawka[];
  /** The first month claimed (`PozewDane.odMiesiaca`); absent or null = all unpaid months. */
  odMiesiaca?: MiesiacKey | null;
}

/** Key of a month in `terminyMediow` / `roznice`. */
export const kluczRoku = (rok: number, mies: number) => `${rok}-${mies}`;

/** The utilities settlement's due date unless the user set one: the payment day of the next month. */
export function domyslnyTerminMediow(rok: number, mies: number, dzienPlatnosci: number): string {
  const nast = miesiacParts(nastepnyMiesiac(miesiacKey(rok, mies)));
  return terminPlatnosci(nast.rok, nast.mies, dzienPlatnosci);
}

export const uchwalaKlucz = (czynsz: number) => `czynsz:${czynsz}`;

/** Round half up of `licznik / mianownik` for non-negative BigInts. */
function zaokraglij(licznik: bigint, mianownik: bigint): number {
  return Number((licznik * 2n + mianownik) / (mianownik * 2n));
}

/**
 * Interest on `kwota` grosze from the day after `termin` to `naDzien` inclusive,
 * period by period of the rate table. Null when a day has no rate.
 */
export function odsetkiOd(
  kwota: number,
  termin: string,
  naDzien: string,
  stawki: PozwyStawka[],
): { okresy: PozewOkresOdsetek[]; suma: number } | { brakStawki: string } {
  const start = dzien(termin) + 1;
  const koniec = dzien(naDzien);
  if (kwota <= 0 || start > koniec) return { okresy: [], suma: 0 };
  const sorted = [...stawki].sort((a, b) => a.obowiazujeOd.localeCompare(b.obowiazujeOd));
  if (sorted.length === 0 || dzien(sorted[0].obowiazujeOd) > start) return { brakStawki: dataZDnia(start) };
  const okresy: PozewOkresOdsetek[] = [];
  let d = start;
  while (d <= koniec) {
    let idx = -1;
    for (let i = 0; i < sorted.length; i++) if (dzien(sorted[i].obowiazujeOd) <= d) idx = i;
    const stawka = sorted[idx].stawka;
    const nast = idx + 1 < sorted.length ? dzien(sorted[idx + 1].obowiazujeOd) - 1 : koniec;
    const doDnia = Math.min(nast, koniec);
    const dni = doDnia - d + 1;
    const bp = BigInt(Math.round(stawka * 100));
    const odsetki = zaokraglij(BigInt(kwota) * bp * BigInt(dni), 3_650_000n);
    okresy.push({ od: dataZDnia(d), do: dataZDnia(doDnia), dni, stawka, kwota: odsetki });
    d = doDnia + 1;
  }
  return { okresy, suma: okresy.reduce((s, o) => s + o.kwota, 0) };
}

/* ================================ Transfers ================================ */

/** Valid transfers (a day, a positive amount) by the month they were booked in, each month in a fixed order. */
function przelewyWgMiesiecy(przelewy: PozewPrzelew[]): Map<MiesiacKey, PozewPrzelew[]> {
  const out = new Map<MiesiacKey, PozewPrzelew[]>();
  for (const p of przelewy) {
    if (!poprawnaData(p.data) || !(p.kwota > 0)) continue;
    const k = p.data.slice(0, 7);
    const lista = out.get(k) ?? [];
    lista.push(p);
    out.set(k, lista);
  }
  for (const lista of out.values()) {
    lista.sort((a, b) => a.data.localeCompare(b.data) || a.kwota - b.kwota || a.tytul.localeCompare(b.tytul));
  }
  return out;
}

const tytulKlucz = (tytul: string) => tytul.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Every attached history's transfers. Two histories of overlapping periods show the
 * same transfers: a transfer is counted as many times as the one history that shows
 * it most often has it — never once per history.
 */
export function przelewyHistorii(historie: PozewHistoria[]): PozewPrzelew[] {
  const najwiecej = new Map<string, PozewPrzelew[]>();
  for (const h of historie) {
    const tu = new Map<string, PozewPrzelew[]>();
    for (const p of h.przelewy) {
      const k = `${p.data}~${gr(p.kwota)}~${tytulKlucz(p.tytul)}`;
      tu.set(k, [...(tu.get(k) ?? []), p]);
    }
    for (const [k, lista] of tu) if (lista.length > (najwiecej.get(k)?.length ?? 0)) najwiecej.set(k, lista);
  }
  return [...najwiecej.values()].flat();
}

/** How far apart (days) Księgowania and a bank history may date one transfer. */
const TEN_SAM_PRZELEW_DNI = 3;

/**
 * The transfers that stand for one month's payments (`ma`, grosze), from Księgowania
 * and the attached bank histories — whichever adds up to `ma`, the month's payments
 * then going one part per transfer:
 *
 * 1. Księgowania's, when they add up (a history never overrides what the books show);
 * 2. else the histories', when they add up (the month's statement is not in Księgowania);
 * 3. else both together, a history transfer Księgowania also has (the same amount,
 *    at most 3 days apart) counted once, when that adds up.
 *
 * When nothing adds up, Księgowania's (shown for information when there are any). A
 * history that does not add up is left out of the month altogether: it is most
 * likely not the flat's alone (a whole account's statement), and its transfers
 * would only bury the month under other payers' rows (see `uzycieHistorii`).
 */
export function przelewyMiesiaca(ma: number, ksiegowane: PozewPrzelew[], zHistorii: PozewPrzelew[]): PozewPrzelew[] {
  if (zHistorii.length === 0) return ksiegowane;
  const suma = (lista: PozewPrzelew[]) => lista.reduce((s, p) => s + gr(p.kwota), 0);
  if (ksiegowane.length > 0 && suma(ksiegowane) === ma) return ksiegowane;
  if (suma(zHistorii) === ma) return zHistorii;
  if (ksiegowane.length > 0) {
    const wolne = [...ksiegowane];
    const nowe = zHistorii.filter((h) => {
      const i = wolne.findIndex(
        (k) => gr(k.kwota) === gr(h.kwota) && Math.abs(dzien(k.data) - dzien(h.data)) <= TEN_SAM_PRZELEW_DNI,
      );
      if (i < 0) return true;
      wolne.splice(i, 1);
      return false;
    });
    const razem = [...ksiegowane, ...nowe];
    if (nowe.length > 0 && suma(razem) === ma) {
      return razem.sort((a, b) => a.data.localeCompare(b.data) || a.kwota - b.kwota || a.tytul.localeCompare(b.tytul));
    }
  }
  return ksiegowane;
}

/** How the pozew used one attached history, month by month (months with payments only). */
export interface PozewHistoriaUzycie {
  /** Months its transfers stand for. */
  uzyte: MiesiacKey[];
  /** Months it covers that Księgowania already explains — it was not needed there. */
  zKsiegowan: MiesiacKey[];
  /** Months it covers where its transfers do not add up to the month's payments — left out. */
  niepasujace: MiesiacKey[];
}

/**
 * What became of a history's transfers in the result: for every month with payments
 * that the history has a transfer in, whether the history's transfers stand for it,
 * Księgowania's already did, or neither added up. Month by month: when two histories
 * cover one month, both count as used there.
 */
export function uzycieHistorii(wynik: PozewWynik, historia: PozewHistoria): PozewHistoriaUzycie {
  const objete = new Set(historia.przelewy.filter((p) => poprawnaData(p.data)).map((p) => p.data.slice(0, 7)));
  const out: PozewHistoriaUzycie = { uzyte: [], zKsiegowan: [], niepasujace: [] };
  for (const m of wynik.miesiace) {
    if (m.mies === 0 || m.ma + (m.dopisane ?? 0) <= 0 || !objete.has(m.klucz)) continue;
    if (!m.przelewyNiezgodne && m.przelewy.some((p) => p.zHistorii)) out.uzyte.push(m.klucz);
    else if (!m.przelewyNiezgodne && m.przelewy.length > 0) out.zKsiegowan.push(m.klucz);
    else out.niepasujace.push(m.klucz);
  }
  return out;
}

/** The payment the user added to a month, grosze (0 = none). */
export function dopisanaWplata(dopisane: Record<MiesiacKey, number> | undefined, klucz: MiesiacKey): number {
  const v = dopisane?.[klucz];
  return typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 0;
}

/** Parts of each month's payments: one per transfer when Księgowania's transfers add up to `ma`, else the month as a whole. */
function czesciMiesiaca(
  klucz: MiesiacKey,
  ma: number,
  przelewy: PozewPrzelew[],
): { czesci: Omit<PozewWplata, 'cel' | 'celZ' | 'zaliczono'>[]; niezgodne: boolean } {
  const suma = przelewy.reduce((s, p) => s + gr(p.kwota), 0);
  if (przelewy.length > 0 && suma === ma) {
    return {
      niezgodne: false,
      czesci: przelewy.map((p, i) => ({
        id: `${klucz}#${i + 1}`,
        miesiac: klucz,
        kwota: gr(p.kwota),
        zrodlo: 'przelew' as const,
        przelew: p,
        wykryte: miesiaceZTytulu(p.tytul, klucz),
      })),
    };
  }
  return {
    niezgodne: przelewy.length > 0,
    czesci: [{ id: klucz, miesiac: klucz, kwota: ma, zrodlo: 'xls' as const, wykryte: [] }],
  };
}

/** The whole computation — see the file's head for the rules. */
export function obliczPozew(we: PozewWejscie): PozewWynik {
  const problemy: PozewProblem[] = [];
  const pliki = [...we.pliki].sort((a, b) => a.rok - b.rok);
  const dzienPl = we.dzienPlatnosci;

  // ---- Checks of the files ----
  for (let i = 1; i < pliki.length; i++) {
    if (pliki[i].rok !== pliki[i - 1].rok + 1) problemy.push({ kod: 'lukaLat', rok: pliki[i - 1].rok + 1, blokuje: true });
  }
  if (pliki.length === 0) problemy.push({ kod: 'brakPlikow', blokuje: true });

  const ksiegowaneWMiesiacu = przelewyWgMiesiecy(we.ksiegowania?.przelewy ?? []);
  const zHistoriiWMiesiacu = przelewyWgMiesiecy(przelewyHistorii(we.historie ?? []));
  const miesiaceKsiegowan = new Set(we.ksiegowania?.miesiace ?? []);

  // ---- Allocation ----
  const pozycje: PozewPozycja[] = [];
  const otwarte: PozewPozycja[] = [];
  const czynszMiesiaca = new Map<MiesiacKey, PozewPozycja>();
  /** Payments held for a month still to come, with the target months after it. */
  const zarezerwowane = new Map<MiesiacKey, { wplata: PozewWplata; kwota: number; dalej: MiesiacKey[] }[]>();
  const kredyt: { wplata: PozewWplata | null; kwota: number }[] = [];
  const wplaty: PozewWplata[] = [];
  const miesiace: PozewMiesiac[] = [];
  let odsetkiZaksiegowane = 0;
  /** Payments the user added, grosze — the file's balance does not know them. */
  let dopisaneRazem = 0;
  let seq = 0;
  const kolejnosc = new Map<string, number>();

  const dodajPozycje = (p: Omit<PozewPozycja, 'pozostalo' | 'odsetki' | 'okresy' | 'wymagalna'>) => {
    const poz: PozewPozycja = { ...p, pozostalo: p.naliczenie, odsetki: 0, okresy: [], wymagalna: false };
    kolejnosc.set(poz.id, seq++);
    pozycje.push(poz);
    otwarte.push(poz);
    return poz;
  };
  const zalicz = (wplata: PozewWplata | null, poz: PozewPozycja, kwota: number): number => {
    const ile = Math.min(kwota, poz.pozostalo);
    if (ile <= 0) return 0;
    poz.pozostalo -= ile;
    if (wplata) {
      const ist = wplata.zaliczono.find((z) => z.pozycjaId === poz.id);
      if (ist) ist.kwota += ile;
      else wplata.zaliczono.push({ pozycjaId: poz.id, kwota: ile });
    }
    return ile;
  };
  /** What no target month took goes to the oldest debts; when none took anything, the card says so. */
  const doNajstarszych = (wplata: PozewWplata, kwota: number) => {
    if (wplata.zaliczono.length === 0) {
      wplata.celNiedostepny = true;
      problemy.push({ kod: 'celNiedostepny', wplataId: wplata.id, cel: wplata.cel as MiesiacKey, blokuje: false });
    }
    kredyt.push({ wplata, kwota });
  };
  /**
   * Sends a payment (or what is left of it) to its target months in order, as of month `biezacy`:
   * each month's rent takes what it still owes; a month still to come holds the rest until the
   * allocation reaches it.
   */
  const skieruj = (wplata: PozewWplata, kwota: number, cele: MiesiacKey[], biezacy: MiesiacKey) => {
    let reszta = kwota;
    for (let i = 0; i < cele.length && reszta > 0; i++) {
      const m = cele[i];
      if (m > biezacy) {
        // Paid in advance for a month still to come: held for it.
        const lista = zarezerwowane.get(m) ?? [];
        lista.push({ wplata, kwota: reszta, dalej: cele.slice(i + 1) });
        zarezerwowane.set(m, lista);
        return;
      }
      const poz = czynszMiesiaca.get(m);
      if (poz) reszta -= zalicz(wplata, poz, reszta);
    }
    if (reszta > 0) doNajstarszych(wplata, reszta);
  };
  const rozliczKredyt = () => {
    const kolej = otwarte
      .filter((p) => p.pozostalo > 0)
      .sort((a, b) => a.termin.localeCompare(b.termin) || (kolejnosc.get(a.id) ?? 0) - (kolejnosc.get(b.id) ?? 0));
    for (const poz of kolej) {
      while (poz.pozostalo > 0 && kredyt.length > 0) {
        const k = kredyt[0];
        k.kwota -= zalicz(k.wplata, poz, k.kwota);
        if (k.kwota <= 0) kredyt.shift();
      }
      if (kredyt.length === 0) break;
    }
  };

  let poprzedniKoniec: number | null = null;
  pliki.forEach((plik, iPliku) => {
    const wiersze = plik.wiersze;
    let narastajace = 0;
    for (const w of wiersze) {
      const klucz = miesiacKey(plik.rok, w.mies);
      const [wn, wnR, ma, saldo, saldoNar] = [gr(w.wn), gr(w.wnR), gr(w.ma), gr(w.saldo), gr(w.saldoNar)];
      const roznica = saldo - (wn + wnR - ma);
      // A decision made for another amount (the file was replaced since) does not count.
      const zapisana = we.roznice[kluczRoku(plik.rok, w.mies)];
      const decyzja = zapisana && zapisana.kwota === roznica ? zapisana : undefined;

      // The running balance: month 0 opens it (the previous year's close), each month adds its `saldo`.
      if (w.mies === 0) {
        narastajace = saldoNar;
        if (saldoNar !== saldo) problemy.push({ kod: 'saldoNarastajace', miesiac: klucz, oczekiwane: saldo, jest: saldoNar, blokuje: true });
        if (poprzedniKoniec !== null && saldoNar !== poprzedniKoniec) {
          problemy.push({ kod: 'saldoOtwarcia', rok: plik.rok, oczekiwane: poprzedniKoniec, jest: saldoNar, blokuje: true });
        }
      } else {
        narastajace += saldo;
        if (narastajace !== saldoNar) {
          problemy.push({ kod: 'saldoNarastajace', miesiac: klucz, oczekiwane: narastajace, jest: saldoNar, blokuje: true });
          narastajace = saldoNar;
        }
      }

      const dopisane = w.mies === 0 ? 0 : dopisanaWplata(we.wplatyDopisane, klucz);
      dopisaneRazem += dopisane;
      // What the month paid: the file's payments and the one the user added.
      const wplacono = Math.max(ma, 0) + dopisane;
      const przelewy =
        w.mies === 0 ? [] : przelewyMiesiaca(wplacono, ksiegowaneWMiesiacu.get(klucz) ?? [], zHistoriiWMiesiacu.get(klucz) ?? []);
      const wiersz: PozewMiesiac = {
        klucz,
        rok: plik.rok,
        mies: w.mies,
        wn,
        wnR,
        ma,
        saldo,
        saldoNar,
        roznica,
        przelewy,
        przelewyNiezgodne: false,
        bezKsiegowania: w.mies > 0 && we.ksiegowania !== null && !miesiaceKsiegowan.has(klucz),
        ...(dopisane > 0 ? { dopisane } : {}),
      };
      miesiace.push(wiersz);

      // A gap the columns do not explain: the user's reading decides; none yet blocks the card.
      let roznicaNaleznosc = 0;
      if (roznica !== 0 && (w.mies > 0 || iPliku === 0)) {
        if (!decyzja) {
          problemy.push({ kod: 'roznicaBezDecyzji', miesiac: klucz, kwota: roznica, blokuje: true });
        } else if (decyzja.rodzaj === 'odsetki') {
          odsetkiZaksiegowane += roznica;
        } else {
          roznicaNaleznosc = roznica;
        }
      }

      if (w.mies === 0) {
        // Only the first file's opening balance is debt; a later file's is the previous year's close.
        if (iPliku === 0) {
          const otwarcie = wn + wnR - ma + roznicaNaleznosc;
          if (otwarcie > 0) {
            const grudzien = miesiacKey(plik.rok - 1, 12);
            const poz = dodajPozycje({
              id: `saldo:${grudzien}`,
              rodzaj: 'saldo',
              miesiac: grudzien,
              naliczenie: otwarcie,
              termin: terminPlatnosci(plik.rok - 1, 12, dzienPl),
            });
            czynszMiesiaca.set(grudzien, poz);
          } else if (otwarcie < 0) {
            kredyt.push({ wplata: null, kwota: -otwarcie });
          }
        }
        continue;
      }

      // ---- Charges of the month ----
      if (wn > 0) {
        const poz = dodajPozycje({
          id: `czynsz:${klucz}`,
          rodzaj: 'czynsz',
          miesiac: klucz,
          naliczenie: wn,
          termin: terminPlatnosci(plik.rok, w.mies, dzienPl),
        });
        czynszMiesiaca.set(klucz, poz);
      } else if (wn < 0) {
        kredyt.push({ wplata: null, kwota: -wn });
      }
      if (wnR > 0) {
        const wlasny = we.terminyMediow[kluczRoku(plik.rok, w.mies)];
        dodajPozycje({
          id: `media:${klucz}`,
          rodzaj: 'media',
          miesiac: klucz,
          naliczenie: wnR,
          termin: poprawnaData(wlasny) ? wlasny : domyslnyTerminMediow(plik.rok, w.mies, dzienPl),
        });
      } else if (wnR < 0) {
        kredyt.push({ wplata: null, kwota: -wnR });
      }
      if (roznicaNaleznosc > 0 && decyzja) {
        dodajPozycje({
          id: `inne:${klucz}`,
          rodzaj: 'inne',
          miesiac: klucz,
          naliczenie: roznicaNaleznosc,
          termin: poprawnaData(decyzja.termin) ? decyzja.termin : terminPlatnosci(plik.rok, w.mies, dzienPl),
          nazwa: decyzja.nazwa.trim(),
        });
      } else if (roznicaNaleznosc < 0) {
        kredyt.push({ wplata: null, kwota: -roznicaNaleznosc });
      }
      if (ma < 0) {
        dodajPozycje({
          id: `korekta:${klucz}`,
          rodzaj: 'inne',
          miesiac: klucz,
          naliczenie: -ma,
          termin: terminPlatnosci(plik.rok, w.mies, dzienPl),
          nazwa: 'Korekta wpłat',
        });
      }

      // Payments made earlier for this month.
      const rez = zarezerwowane.get(klucz);
      if (rez) {
        zarezerwowane.delete(klucz);
        for (const r of rez) skieruj(r.wplata, r.kwota, [klucz, ...r.dalej], klucz);
      }

      // ---- Payments of the month ----
      if (wplacono > 0) {
        const { czesci, niezgodne } = czesciMiesiaca(klucz, wplacono, przelewy);
        wiersz.przelewyNiezgodne = niezgodne;
        if (niezgodne) {
          problemy.push({
            kod: 'przelewyNiezgodne',
            miesiac: klucz,
            suma: przelewy.reduce((s, p) => s + gr(p.kwota), 0),
            ma: wplacono,
            blokuje: false,
          });
        }
        for (const c of czesci) {
          const decyzjaCelu = we.przypisania[c.id];
          const [cel, celZ]: ['najstarsze' | MiesiacKey, CelZ] = decyzjaCelu
            ? [decyzjaCelu, 'uzytkownik']
            : c.wykryte.length > 0
              ? [c.wykryte.join(','), 'tytul']
              : ['najstarsze', 'domyslny'];
          const wplata: PozewWplata = { ...c, cel, celZ, zaliczono: [] };
          wplaty.push(wplata);
          if (cel === 'najstarsze') kredyt.push({ wplata, kwota: c.kwota });
          else skieruj(wplata, c.kwota, celMiesiace(cel), klucz);
        }
      }

      rozliczKredyt();
    }

    // ---- The totals row ----
    if (plik.podsumowanie) {
      const s = plik.podsumowanie;
      const suma = (f: (w: PozewWierszXls) => number) => wiersze.reduce((a, w) => a + gr(f(w)), 0);
      const sprawdz = (kolumna: 'wn' | 'wn_r' | 'ma' | 'saldo_nar', oczekiwane: number, jest: number) => {
        if (oczekiwane !== jest) problemy.push({ kod: 'podsumowanie', rok: plik.rok, kolumna, oczekiwane, jest, blokuje: true });
      };
      sprawdz('wn', suma((w) => w.wn), gr(s.wn));
      sprawdz('wn_r', suma((w) => w.wnR), gr(s.wnR));
      sprawdz('ma', suma((w) => w.ma), gr(s.ma));
      sprawdz('saldo_nar', gr(wiersze[wiersze.length - 1].saldoNar), gr(s.saldoNar));
    }
    poprzedniKoniec = gr(wiersze[wiersze.length - 1]?.saldoNar ?? 0);
  });

  // Advance payments for months the files never reached: they are payments all the same.
  for (const rez of zarezerwowane.values()) {
    for (const r of rez) doNajstarszych(r.wplata, r.kwota);
  }
  zarezerwowane.clear();
  rozliczKredyt();
  const nadplata = kredyt.reduce((s, k) => s + k.kwota, 0);

  // ---- Interest ----
  const odMiesiaca = we.odMiesiaca && /^\d{4}-(0[1-9]|1[0-2])$/.test(we.odMiesiaca) ? we.odMiesiaca : null;
  const pominieta = (p: PozewPozycja) => odMiesiaca !== null && p.miesiac < odMiesiaca;
  const naDzien = we.odsetkiNaDzien;
  const uzyte = new Map<string, PozwyStawka>();
  for (const poz of pozycje) {
    if (!poprawnaData(poz.termin)) {
      // A debt left out of the claim does not block it.
      if (!pominieta(poz)) problemy.push({ kod: 'zlyTermin', pozycjaId: poz.id, blokuje: true });
      continue;
    }
    poz.wymagalna = poz.termin < naDzien;
    if (poz.pozostalo <= 0 || !poz.wymagalna || pominieta(poz)) continue;
    const r = odsetkiOd(poz.pozostalo, poz.termin, naDzien, we.stawki);
    if ('brakStawki' in r) {
      if (!problemy.some((p) => p.kod === 'brakStawki')) problemy.push({ kod: 'brakStawki', data: r.brakStawki, blokuje: true });
      continue;
    }
    poz.okresy = r.okresy;
    poz.odsetki = r.suma;
    for (const o of r.okresy) {
      const s = [...we.stawki].filter((x) => x.obowiazujeOd <= o.od).sort((a, b) => b.obowiazujeOd.localeCompare(a.obowiazujeOd))[0];
      if (s) uzyte.set(s.obowiazujeOd, s);
    }
  }

  // ---- What the card shows ----
  const wszystkieNiezaplacone = pozycje.filter((p) => p.pozostalo > 0);
  const niezaplacone = wszystkieNiezaplacone.filter((p) => !pominieta(p));
  const pominieto = wszystkieNiezaplacone.filter(pominieta).reduce((s, p) => s + p.pozostalo, 0);
  const czynszowe = niezaplacone
    .filter((p) => p.rodzaj === 'saldo' || p.rodzaj === 'czynsz')
    .sort((a, b) => a.miesiac.localeCompare(b.miesiac));
  const grupy: PozewGrupa[] = [];
  // A month joins the row above when it follows it, has the same rent and the same unpaid amount —
  // a month paid in part stands alone, so the card shows exactly what interest runs on.
  const pozostaloWGrupie = new Map<PozewGrupa, number>();
  for (const p of czynszowe) {
    const ost = grupy[grupy.length - 1];
    if (
      ost &&
      p.rodzaj === 'czynsz' &&
      ost.czynsz === p.naliczenie &&
      nastepnyMiesiac(ost.do) === p.miesiac &&
      pozostaloWGrupie.get(ost) === p.pozostalo
    ) {
      ost.do = p.miesiac;
      ost.miesiecy += 1;
      ost.zaleglosc += p.pozostalo;
      ost.odsetki += p.odsetki;
      ost.pozycje.push(p.id);
      continue;
    }
    const grupa: PozewGrupa = {
      od: p.miesiac,
      do: p.miesiac,
      miesiecy: 1,
      czynsz: p.rodzaj === 'czynsz' ? p.naliczenie : null,
      zaleglosc: p.pozostalo,
      odsetki: p.odsetki,
      uchwalaKlucz: p.rodzaj === 'czynsz' ? uchwalaKlucz(p.naliczenie) : null,
      pozycje: [p.id],
    };
    pozostaloWGrupie.set(grupa, p.pozostalo);
    grupy.push(grupa);
  }
  const inne = niezaplacone
    .filter((p) => p.rodzaj === 'media' || p.rodzaj === 'inne')
    .sort((a, b) => a.termin.localeCompare(b.termin) || a.miesiac.localeCompare(b.miesiac));

  const naleznoscGlowna = niezaplacone.reduce((s, p) => s + p.pozostalo, 0);
  const odsetki = niezaplacone.reduce((s, p) => s + p.odsetki, 0);
  const saldoKoncowe = pliki.length > 0 ? gr(pliki[pliki.length - 1].wiersze[12]?.saldoNar ?? 0) : 0;

  // The self-check: the file's closing balance, less the interest it booked and the payments it does not
  // know, is the principal we left unpaid.
  const bezDecyzji = problemy
    .filter((p): p is Extract<PozewProblem, { kod: 'roznicaBezDecyzji' }> => p.kod === 'roznicaBezDecyzji')
    .reduce((s, p) => s + p.kwota, 0);
  const oczekiwane = saldoKoncowe - odsetkiZaksiegowane - bezDecyzji - dopisaneRazem;
  // Months left out of the claim are still the books' debt.
  const zadluzenie = naleznoscGlowna + pominieto;
  if (pliki.length > 0 && !problemy.some((p) => p.blokuje) && oczekiwane !== zadluzenie - nadplata) {
    problemy.push({ kod: 'kontrola', oczekiwane, jest: zadluzenie - nadplata, blokuje: true });
  }

  const odKiedy = niezaplacone.length > 0 ? niezaplacone.map((p) => p.miesiac).sort()[0] : null;
  const naliczone = pozycje.filter((p) => p.naliczenie > 0).map((p) => p.miesiac).sort();
  const doKiedy = naliczone.length > 0 ? naliczone[naliczone.length - 1] : null;
  return {
    pozycje,
    grupy,
    inne,
    wplaty,
    miesiace,
    naleznoscGlowna,
    odsetki,
    razem: naleznoscGlowna + odsetki,
    odKiedy,
    ...(odMiesiaca ? { odMiesiaca, pominieto } : {}),
    doKiedy,
    odsetkiZaksiegowane,
    nadplata,
    saldoKoncowe,
    stawkiUzyte: [...uzyte.values()].sort((a, b) => a.obowiazujeOd.localeCompare(b.obowiazujeOd)),
    odsetkiNaDzien: naDzien,
    dzienPlatnosci: dzienPl,
    problemy,
    gotowy: !problemy.some((p) => p.blokuje),
  };
}

/** The computation's input from an entry and the rate table. */
export function wejscieZPozwu(dane: PozewDane, stawki: PozwyStawka[]): PozewWejscie {
  return {
    pliki: dane.pliki,
    dzienPlatnosci: dane.dzienPlatnosci,
    odsetkiNaDzien: dane.odsetkiNaDzien,
    terminyMediow: dane.terminyMediow,
    roznice: dane.roznice,
    przypisania: dane.przypisania,
    wplatyDopisane: dane.wplatyDopisane,
    ksiegowania: dane.ksiegowania,
    historie: dane.historie,
    stawki,
    odMiesiaca: dane.odMiesiaca || null,
  };
}

/** Months a payment may be earmarked for: those with rent (or the unpaid opening balance), oldest first. */
export function miesiaceDoWyboru(wynik: PozewWynik): MiesiacKey[] {
  return wynik.pozycje
    .filter((p) => p.rodzaj === 'czynsz' || p.rodzaj === 'saldo')
    .map((p) => p.miesiac)
    .sort();
}

/** Every gap the files hold, by `${rok}-${mies}`, with its amount — for the decisions' editor. */
export function roznicePlikow(pliki: PozewPlik[]): { klucz: string; miesiac: MiesiacKey; kwota: number }[] {
  const out: { klucz: string; miesiac: MiesiacKey; kwota: number }[] = [];
  const sorted = [...pliki].sort((a, b) => a.rok - b.rok);
  sorted.forEach((plik, i) => {
    for (const w of plik.wiersze) {
      if (w.mies === 0 && i > 0) continue;
      const roznica = gr(w.saldo) - (gr(w.wn) + gr(w.wnR) - gr(w.ma));
      if (roznica !== 0) out.push({ klucz: kluczRoku(plik.rok, w.mies), miesiac: miesiacKey(plik.rok, w.mies), kwota: roznica });
    }
  });
  return out;
}

/** A flat number as compared: "17a " and "17A" are one flat. */
export const lokalKlucz = (lokal: string) => lokal.trim().toUpperCase();

/** What `uporzadkujDecyzje` took back, for the user to read. */
export interface PozewWycofane {
  /** Months whose payment targets went back to automatic. */
  przypisania: MiesiacKey[];
  /** Months whose gap decision no longer fits the gap. */
  roznice: MiesiacKey[];
  /** Months whose added payment went, the file's payments of the month having changed. */
  wplaty: MiesiacKey[];
  /** The Księgowania check was for another community or flat, so it was dropped. */
  ksiegowania: boolean;
}

export const nicNieWycofano = (w: PozewWycofane) =>
  w.przypisania.length === 0 && w.roznice.length === 0 && w.wplaty.length === 0 && !w.ksiegowania;

/** Each month's payments as they stand — `ma` and the transfers that stand for it — to tell when they changed. */
function podpisyWplat(dane: PozewDane): Map<MiesiacKey, string> {
  const ksiegowane = przelewyWgMiesiecy(dane.ksiegowania?.przelewy ?? []);
  const zHistorii = przelewyWgMiesiecy(przelewyHistorii(dane.historie));
  const out = new Map<MiesiacKey, string>();
  for (const plik of dane.pliki) {
    for (const w of plik.wiersze) {
      if (w.mies === 0) continue;
      const k = miesiacKey(plik.rok, w.mies);
      const dopisane = dopisanaWplata(dane.wplatyDopisane, k);
      const przelewy = przelewyMiesiaca(Math.max(gr(w.ma), 0) + dopisane, ksiegowane.get(k) ?? [], zHistorii.get(k) ?? []);
      out.set(k, `${gr(w.ma)}+${dopisane}|${przelewy.map((p) => `${p.data}~${gr(p.kwota)}~${p.tytul}`).sort().join('|')}`);
    }
  }
  return out;
}

/** Each month's `ma` in the files, grosze. */
function maMiesiecy(pliki: PozewPlik[]): Map<MiesiacKey, number> {
  const out = new Map<MiesiacKey, number>();
  for (const plik of pliki) for (const w of plik.wiersze) if (w.mies > 0) out.set(miesiacKey(plik.rok, w.mies), gr(w.ma));
  return out;
}

/**
 * The user's decisions after a change of what they were made on — a file added
 * or replaced, Księgowania checked again, a bank history attached or removed,
 * another community or flat:
 *
 * - the Księgowania check goes when it was for another community or flat (its
 *   transfers would allocate, and print, another flat's payments);
 * - a month's payment targets go back to automatic when its payments changed
 *   (`ma` or its transfers): their keys count that month's transfers, so they
 *   would land on other transfers;
 * - a gap decision goes when the month's gap is no longer the amount it was made for;
 * - a payment the user added goes when the file's `ma` of that month changed or the
 *   month left the files (a fresh export most likely books it already).
 *
 * `poprzednie` is the entry before the change, `dane` after it.
 */
export function uporzadkujDecyzje(
  poprzednie: PozewDane,
  dane: PozewDane,
  adresNazwa: string,
): { dane: PozewDane; wycofane: PozewWycofane } {
  const wycofane: PozewWycofane = { przypisania: [], roznice: [], wplaty: [], ksiegowania: false };
  let ksiegowania = dane.ksiegowania;
  if (ksiegowania && (ksiegowania.adresNazwa !== adresNazwa || lokalKlucz(ksiegowania.lokal) !== lokalKlucz(dane.dluznik.lokal))) {
    ksiegowania = null;
    wycofane.ksiegowania = true;
  }

  const maPrzed = maMiesiecy(poprzednie.pliki);
  const maTeraz = maMiesiecy(dane.pliki);
  const wplatyDopisane: Record<MiesiacKey, number> = {};
  for (const [m, kwota] of Object.entries(dane.wplatyDopisane ?? {})) {
    const teraz = maTeraz.get(m);
    // Added in this very change (no amount before it) or on a month whose payments did not move: it stays.
    if (teraz !== undefined && (poprzednie.wplatyDopisane?.[m] !== kwota || teraz === maPrzed.get(m))) wplatyDopisane[m] = kwota;
    else wycofane.wplaty.push(m);
  }
  wycofane.wplaty.sort();
  const po = { ...dane, ksiegowania, wplatyDopisane };

  const przed = podpisyWplat(poprzednie);
  const teraz = podpisyWplat(po);
  const przypisania: Record<string, 'najstarsze' | MiesiacKey> = {};
  const miesiacePrzypisan = new Set<MiesiacKey>();
  for (const [id, cel] of Object.entries(dane.przypisania)) {
    const m = id.split('#')[0];
    const podpis = teraz.get(m);
    if (podpis !== undefined && podpis === przed.get(m)) przypisania[id] = cel;
    else miesiacePrzypisan.add(m);
  }
  wycofane.przypisania = [...miesiacePrzypisan].sort();

  const luki = new Map(roznicePlikow(dane.pliki).map((r) => [r.klucz, r.kwota]));
  const roznice: Record<string, PozewRoznicaDecyzja> = {};
  const miesiaceRoznic: MiesiacKey[] = [];
  for (const [klucz, d] of Object.entries(dane.roznice)) {
    if (luki.get(klucz) === d.kwota) {
      roznice[klucz] = d;
    } else {
      const [rok, mies] = klucz.split('-').map(Number);
      miesiaceRoznic.push(miesiacKey(rok, mies));
    }
  }
  wycofane.roznice = miesiaceRoznic.sort();

  return { dane: { ...po, przypisania, roznice }, wycofane };
}
