/**
 * "Poczta" — the shared mailbox read into the app, analysed by AI and worked
 * through by people. The types of a message and of the scan, and the PURE rules
 * both processes agree on (which mail is automatic, which thread it belongs to,
 * who may scan now, when a body is dropped, whether the AI's card is usable) —
 * kept here, free of IMAP and of Supabase, so they can be tested on their own.
 */

/* ------------------------------ Constants ------------------------------ */

export const POCZTA_STATUSY = ['nowa', 'przypisana', 'zadanie', 'zalatwiona', 'bez_akcji', 'automatyczna'] as const;
export type PocztaStatus = (typeof POCZTA_STATUSY)[number];

/** Statuses a mail is "closed" in — the retention of its body counts from there. */
export const POCZTA_ZAMKNIETE: readonly PocztaStatus[] = ['zadanie', 'zalatwiona', 'bez_akcji'];

export const POCZTA_PRIORYTETY = ['high', 'normal', 'low'] as const;
export type PocztaPriorytet = (typeof POCZTA_PRIORYTETY)[number];

export const POCZTA_AI_STATUSY = ['oczekuje', 'gotowe', 'blad', 'pominieta'] as const;
export type PocztaAiStatus = (typeof POCZTA_AI_STATUSY)[number];

/** First run of the scan on a mailbox reads this many days back. */
export const POCZTA_PIERWSZY_SKAN_DNI = 7;
/** The body of a mail is dropped this many days after the mail was closed. */
export const POCZTA_RETENCJA_DNI = 90;
/** How often the scanner looks (a short connection each time, no IDLE). */
export const POCZTA_INTERWAL_MS = 2 * 60 * 1000;
/** How long a lease lasts without being renewed (the server clock decides). */
export const POCZTA_DZIERZAWA_S = 600;
/** After this many failed analyses the mail is left as 'blad' until someone retries by hand. */
export const POCZTA_MAX_PROB_AI = 5;
/** Mails read from the mailbox in one go (one short connection). */
export const POCZTA_PARTIA = 20;
/** The text stored per mail, and the part of it the AI gets. */
export const POCZTA_TRESC_MAX = 60_000;
export const POCZTA_TRESC_DLA_AI_MAX = 8_000;
/** An attachment fetched for download or for a task may not exceed this (the task bucket's own limit). */
export const POCZTA_ZALACZNIK_MAX_BYTES = 5 * 1024 * 1024;

/** The key of the team's own mailbox (`skrzynka_klucz` of its mails). */
export const POCZTA_WSPOLNA = 'wspolna';

/** At most this many proposed next steps are kept on a card. */
export const POCZTA_KROKI_MAX = 4;

/* -------------------------------- Types -------------------------------- */

export interface PocztaZalacznik {
  nazwa: string;
  rozmiar: number;
  typ: string;
}

/** What the AI says about a mail. Everything but the verdict may be empty. */
export interface PocztaAiKarta {
  wymagaDzialania: boolean;
  pewnosc: 'wysoka' | 'srednia' | 'niska';
  kategoria: string;
  streszczenie: string;
  /** A community from `adresy`, only when the mail is clearly about one. */
  adresId: number | null;
  /** The mailbox of the person who should take it — always one of `app_users`. */
  proponowanyEmail: string | null;
  uzasadnienie: string;
  priorytet: PocztaPriorytet;
  /** `YYYY-MM-DD`, only when the mail itself names a deadline. */
  termin: string | null;
  tytulZadania: string;
  opisZadania: string;
  /** The proposed next steps, in the order to take them (short, imperative). Older cards have none. */
  kroki: string[];
  /**
   * Only asked for mail read from a PERSONAL mailbox: whether the mail is a general
   * matter of the office (fine for the shared view) — false for anything private,
   * financial or personal. A suggestion the owner confirms by moving the mail.
   */
  dlaZespolu?: boolean;
  dlaZespoluPowod?: string;
}

/** A row of the list: everything but the text of the mail. */
export interface PocztaWiadomosc {
  id: number;
  messageId: string;
  uid: number;
  uidvalidity: number;
  watekId: string;
  odEmail: string;
  odNazwa: string;
  doAdresy: string;
  temat: string;
  dataWiadomosci: string;
  zalaczniki: PocztaZalacznik[];
  rodzaj: 'zwykla' | 'automatyczna';
  status: PocztaStatus;
  przypisanyEmail: string | null;
  przypisanaPrzez: string | null;
  przypisanaAt: string | null;
  zadanieId: number | null;
  adresId: number | null;
  adresNazwa: string | null;
  zamknietaPrzez: string | null;
  zamknietaAt: string | null;
  /** The mailbox it sits in: `POCZTA_WSPOLNA`, or `os:<owner>:<address>` for somebody's own. */
  skrzynkaKlucz: string;
  /** The label its owner gave that mailbox ("Ania"), for a mail that came from a personal one. */
  skrzynkaNazwa: string | null;
  /** NULL = the shared view; otherwise the one person who sees it. */
  wlascicielEmail: string | null;
  przeniesionaPrzez: string | null;
  przeniesionaAt: string | null;
  aiStatus: PocztaAiStatus;
  aiProby: number;
  aiBlad: string | null;
  aiModel: string | null;
  aiAt: string | null;
  ai: PocztaAiKarta | null;
  /** True while the body is still stored (after the retention it is gone). */
  maTresc: boolean;
  createdAt: string;
  updatedAt: string;
}

/** A mail opened: the list's row plus its text. */
export interface PocztaWiadomoscSzczegoly extends PocztaWiadomosc {
  trescTekst: string | null;
}

/** What the main process hands over for a new mail, before it is stored. */
export interface PocztaNowaWiadomosc {
  messageId: string;
  uid: number;
  uidvalidity: number;
  watekId: string;
  odEmail: string;
  odNazwa: string;
  doAdresy: string;
  temat: string;
  dataWiadomosci: string;
  trescTekst: string;
  zalaczniki: PocztaZalacznik[];
  rodzaj: 'zwykla' | 'automatyczna';
  /** The mailbox it was read from (`POCZTA_WSPOLNA`, or a person's own) and who sees it. Set by the scan. */
  skrzynkaKlucz?: string;
  skrzynkaNazwa?: string | null;
  wlascicielEmail?: string | null;
}

/** The single `poczta_skan` row, as the view's status line needs it. */
export interface PocztaSkanStan {
  skrzynka: string | null;
  dzierzawaKlucz: string | null;
  dzierzawaOsoba: string | null;
  dzierzawaKomputer: string | null;
  dzierzawaDo: string | null;
  uidvalidity: number | null;
  ostatniUid: number | null;
  postepZrobione: number;
  postepRazem: number;
  ostatniSkanAt: string | null;
  ostatniSkanOsoba: string | null;
  ostatniSkanKomputer: string | null;
  ostatniBlad: string | null;
  ostatniBladAt: string | null;
  porzadkiAt: string | null;
}

/** One row of `poczta_skrzynki`: a person's own mailbox as the cloud knows it. */
export interface PocztaSkrzynkaStan {
  klucz: string;
  wlascicielEmail: string;
  adres: string;
  nazwa: string;
  uidvalidity: number | null;
  ostatniUid: number | null;
  postepZrobione: number;
  postepRazem: number;
  ostatniSkanAt: string | null;
  ostatniSkanKomputer: string | null;
  ostatniBlad: string | null;
  ostatniBladAt: string | null;
  /** The lease on reading this mailbox (one computer of the owner at a time). */
  dzierzawaKlucz: string | null;
  dzierzawaKomputer: string | null;
  dzierzawaDo: string | null;
}

/** This computer's side: is the scanner on, and is the mailbox the team's one. */
export interface PocztaPolaczenie {
  /** Host, user and password are there (the SMTP account is reused). */
  skonfigurowane: boolean;
  wlaczone: boolean;
  host: string;
  port: number;
  /** `user@host` — what the watermark in the cloud belongs to. */
  skrzynka: string;
  /** The team's scan is of another mailbox than this computer has. */
  innaSkrzynka: boolean;
  /** This computer holds the lease right now. */
  skanuje: boolean;
}

export interface PocztaTestWynik {
  ok: boolean;
  /** Messages in INBOX when ok. */
  liczba?: number;
  blad?: string;
}

/** The result of the user asking for a scan now. */
export interface PocztaSkanWynik {
  wynik: 'zeskanowano' | 'zajety' | 'wylaczony' | 'nieskonfigurowany' | 'inna-skrzynka' | 'blad';
  nowe: number;
  komunikat?: string;
}

/** This computer's own settings of the scanner (machine-local, never in a backup). */
export interface PocztaUstawienia {
  wlaczone: boolean;
  /** Empty = the SMTP host of the mailing settings. */
  host: string;
  port: number;
  /** What an empty host falls back to, for the placeholder. */
  hostDomyslny: string;
  /** The SMTP account (host, login, password) is saved, which the scanner reuses. */
  kontoZapisane: boolean;
}

/** One of the signed-in person's own mailboxes, as the view shows it (never the password). */
export interface PocztaSkrzynkaOsobista {
  /** `os:<owner>:<address>` — what the mails carry. */
  klucz: string;
  /** Local id of the saved account on this computer. */
  id: string;
  /** The label the person gave it ("Ania", "Faktury"). */
  nazwa: string;
  /** `user@host`. */
  adres: string;
  host: string;
  port: number;
  /** Switched off = not read, its mails stay. */
  wlaczona: boolean;
  /** How far it was read and what went wrong last (from the cloud; null before the first scan). */
  stan: Pick<
    PocztaSkanStan,
    'ostatniSkanAt' | 'ostatniBlad' | 'ostatniBladAt' | 'postepZrobione' | 'postepRazem'
  > | null;
}

/** The answer to saving an own mailbox: its key, or what was wrong with the form. */
export type PocztaSkrzynkaZapis = { ok: true; klucz: string } | { ok: false; blad: 'dane' | 'duplikat' | 'brak' };

/** What the form of an own mailbox sends. `id` empty = a new one; `pass` empty on an edit = keep the stored one. */
export interface PocztaSkrzynkaOsobistaInput {
  id: string;
  nazwa: string;
  host: string;
  port: number;
  user: string;
  pass: string;
  wlaczona: boolean;
}

/** The list of the view: every mail in the window, the team's scan state and this computer's side. */
export interface PocztaLista {
  wiadomosci: PocztaWiadomosc[];
  skan: PocztaSkanStan | null;
  polaczenie: PocztaPolaczenie;
  /** The signed-in person's own mailboxes saved on this computer. */
  skrzynkiOsobiste: PocztaSkrzynkaOsobista[];
}

/** A mail opened with the earlier mails of its thread. */
export interface PocztaOtwarta {
  wiadomosc: PocztaWiadomoscSzczegoly | null;
  watek: PocztaWiadomoscSzczegoly[];
  /**
   * Whether THIS computer can read the original and the attachments: the mailbox
   * the mail sits in is the team's, or the person's own one saved here. A mail
   * moved from somebody else's mailbox is not.
   */
  zrodloDostepne: boolean;
}

/** The sidebar badge: public mails nobody looked at, mails handed to me, and my own unread ones. */
export interface PocztaLicznik {
  nowe: number;
  moje: number;
  osobiste: number;
}

export type PocztaOryginalWynik =
  | { ok: true; html: string | null; tekst: string }
  | { ok: false; kod: 'auth' | 'siec' | 'uidvalidity' | 'brak' | 'inny'; blad: string };

export type PocztaFiltr = 'wszystkie' | 'do-przejrzenia' | 'moje' | 'przypisane' | 'zadania' | 'zamkniete' | 'automatyczne';

/* ----------------------------- Pure rules ----------------------------- */

const ADRES_RE = /[A-Z0-9._%+'-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

/** The address inside `Name <a@b.c>` or a bare one, lower-cased; '' when there is none. */
export function adresZNaglowka(value: string): string {
  const m = ADRES_RE.exec(value ?? '');
  return m ? m[0].toLowerCase() : '';
}

/**
 * Why a mail is not for a person, or null when it is. Looks only at what the
 * mail itself says (headers, sender), never at its content — an automatic mail
 * is not shown in the queue and is never sent to the AI.
 *
 * `naglowki` keys are lower-case. `wlasneAdresy`: the mailbox the app reads and
 * the one it sends from — a copy the app itself mailed to the mailbox (the
 * "bccSelf" setting) is a record of a sent mail, not an incoming one.
 */
export function rozpoznajAutomatyczna(input: {
  odEmail: string;
  naglowki: Record<string, string>;
  wlasneAdresy: readonly string[];
}): string | null {
  const od = input.odEmail.trim().toLowerCase();
  const h = input.naglowki;
  if (od && input.wlasneAdresy.some((a) => a.trim().toLowerCase() === od)) return 'wlasna';
  const auto = (h['auto-submitted'] ?? '').trim().toLowerCase();
  if (auto && auto !== 'no') return 'auto-submitted';
  if (h['x-autoreply'] || h['x-autorespond'] || h['x-auto-response-suppress']) return 'auto-submitted';
  const lokalna = od.split('@')[0] ?? '';
  if (/^(mailer-daemon|postmaster|mail-daemon)$/.test(lokalna)) return 'zwrot';
  if (/multipart\/report/i.test(h['content-type'] ?? '')) return 'zwrot';
  if (h['list-unsubscribe'] || h['list-id']) return 'masowa';
  if (/^(bulk|list|junk)$/i.test((h['precedence'] ?? '').trim())) return 'masowa';
  return null;
}

/**
 * The thread a mail belongs to: the Message-ID of the first mail of the
 * conversation — the first of `References`, else what it replies to, else the
 * mail itself.
 */
export function watekId(messageId: string, references: readonly string[], inReplyTo: string | null | undefined): string {
  const first = references.map((r) => r.trim()).find((r) => r.length > 0);
  if (first) return first;
  const reply = (inReplyTo ?? '').trim();
  return reply || messageId;
}

/** The Message-ID of a mail, or a synthetic one that is stable for the same message. */
export function idWiadomosci(header: string | null | undefined, uidvalidity: number, uid: number): string {
  const h = (header ?? '').trim();
  return h || `<uid-${uidvalidity}-${uid}@poczta.local>`;
}

/**
 * The new text of a mail, without the quoted history under it — what the AI is
 * shown (the earlier mails of the thread come separately). Cuts at the first
 * "On … wrote:" / "W dniu … napisał(a):" / "Od:" / original-message line and
 * drops `>` lines.
 */
export function oczyscCytat(tekst: string): string {
  const lines = tekst.replace(/\r\n?/g, '\n').split('\n');
  const stop =
    /^\s*(On .{3,200} wrote:|W dniu .{3,200}(napisał|napisała|pisze).*|-{2,}\s*(Original Message|Oryginalna wiadomość|Wiadomość oryginalna)\s*-{2,}|(Od|From):\s.+|_{10,})\s*$/i;
  const out: string[] = [];
  for (const line of lines) {
    if (stop.test(line)) break;
    if (/^\s*>/.test(line)) continue;
    out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Cuts a text to `max` characters, marking the cut. */
export function przytnij(tekst: string, max: number): string {
  return tekst.length <= max ? tekst : `${tekst.slice(0, max)}\n[…]`;
}

export type StanDzierzawy = 'moja' | 'cudza' | 'wolna';

/**
 * Whose lease it is. `teraz` is only a local estimate (the server's clock
 * decides in the end), used for the status line and to skip a pointless try.
 */
export function stanDzierzawy(
  skan: Pick<PocztaSkanStan, 'dzierzawaKlucz' | 'dzierzawaDo'>,
  mojKlucz: string,
  teraz: number,
): StanDzierzawy {
  if (!skan.dzierzawaKlucz || !skan.dzierzawaDo) return 'wolna';
  if (skan.dzierzawaKlucz === mojKlucz) return 'moja';
  return Date.parse(skan.dzierzawaDo) > teraz ? 'cudza' : 'wolna';
}

export type PowodBrakuSkanu = 'wylaczone' | 'nieskonfigurowane' | 'inna-skrzynka';

/** Why this computer does not scan at all, or null when it may try. */
export function powodBrakuSkanu(input: {
  wlaczone: boolean;
  skonfigurowane: boolean;
  skrzynkaLokalna: string;
  skrzynkaZespolu: string | null;
}): PowodBrakuSkanu | null {
  if (!input.wlaczone) return 'wylaczone';
  if (!input.skonfigurowane) return 'nieskonfigurowane';
  const team = (input.skrzynkaZespolu ?? '').trim().toLowerCase();
  if (team && team !== input.skrzynkaLokalna.trim().toLowerCase()) return 'inna-skrzynka';
  return null;
}

/** The first run reads this far back (IMAP SINCE has day precision). */
export function odKiedyPierwszySkan(teraz: Date): Date {
  const d = new Date(teraz.getTime() - POCZTA_PIERWSZY_SKAN_DNI * 24 * 3600 * 1000);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Bodies of mails closed before this instant are due to be dropped. */
export function granicaRetencji(teraz: Date): string {
  return new Date(teraz.getTime() - POCZTA_RETENCJA_DNI * 24 * 3600 * 1000).toISOString();
}

/** The key of a person's own mailbox: owner and address, lower-cased. */
export function kluczSkrzynkiOsobistej(wlasciciel: string, adres: string): string {
  return `os:${wlasciciel.trim().toLowerCase()}:${adres.trim().toLowerCase()}`;
}

/** A mail only its owner sees (read from, and still in, a personal mailbox). */
export function czyOsobista(w: Pick<PocztaWiadomosc, 'wlascicielEmail'>): boolean {
  return (w.wlascicielEmail ?? '').trim() !== '';
}

/**
 * Whether a mail belongs to a view: the shared one (`POCZTA_WSPOLNA`: every mail
 * that is public, including those moved over from a personal mailbox) or one
 * personal mailbox (`os:…`: only the owner's mails still private there).
 */
export function wZakresie(w: Pick<PocztaWiadomosc, 'skrzynkaKlucz' | 'wlascicielEmail'>, zakres: string): boolean {
  return zakres === POCZTA_WSPOLNA ? !czyOsobista(w) : czyOsobista(w) && w.skrzynkaKlucz === zakres;
}

export function czyZamknieta(status: PocztaStatus): boolean {
  return POCZTA_ZAMKNIETE.includes(status);
}

/** A mail goes to the AI when it is a real one and the analysis is still to do. */
export function czyDoAnalizy(w: Pick<PocztaWiadomosc, 'rodzaj' | 'aiStatus' | 'aiProby' | 'maTresc'>): boolean {
  return w.rodzaj === 'zwykla' && w.aiStatus === 'oczekuje' && w.aiProby < POCZTA_MAX_PROB_AI && w.maTresc;
}

/** The pre-filtered queue a status or a filter shows. */
export function pasujeDoFiltra(
  w: Pick<PocztaWiadomosc, 'status' | 'rodzaj' | 'przypisanyEmail'>,
  filtr: PocztaFiltr,
  mojEmail: string,
): boolean {
  const moj = mojEmail.trim().toLowerCase();
  const przypisany = (w.przypisanyEmail ?? '').trim().toLowerCase();
  switch (filtr) {
    case 'wszystkie':
      return true;
    case 'do-przejrzenia':
      return w.status === 'nowa';
    case 'moje':
      return w.status === 'przypisana' && przypisany === moj;
    case 'przypisane':
      return w.status === 'przypisana';
    case 'zadania':
      return w.status === 'zadanie';
    case 'zamkniete':
      return w.status === 'zalatwiona' || w.status === 'bez_akcji';
    case 'automatyczne':
      return w.status === 'automatyczna';
  }
}

/** True when `YYYY-MM-DD` is a real calendar day. */
function prawdziwyDzien(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function tekst(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/**
 * The AI's answer, checked. Whatever the model says, the CODE decides what
 * reaches the screen: a person that is not a known account, a community that is
 * not in the list, a priority or a date that is not valid — all become empty.
 * Null when the answer cannot be read at all (no verdict).
 */
export function walidujKarteAi(
  raw: unknown,
  znane: { adresyIds: ReadonlySet<number>; osobyEmaile: ReadonlySet<string> },
): PocztaAiKarta | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.wymagaDzialania !== 'boolean') return null;

  const adresId = typeof r.adresId === 'number' && Number.isInteger(r.adresId) && znane.adresyIds.has(r.adresId) ? r.adresId : null;
  const email = tekst(r.proponowanyEmail, 200).toLowerCase();
  const proponowanyEmail = email && znane.osobyEmaile.has(email) ? email : null;
  const priorytet = (POCZTA_PRIORYTETY as readonly string[]).includes(r.priorytet as string)
    ? (r.priorytet as PocztaPriorytet)
    : 'normal';
  const termin = typeof r.termin === 'string' && prawdziwyDzien(r.termin.trim()) ? r.termin.trim() : null;
  const pewnosc = r.pewnosc === 'wysoka' || r.pewnosc === 'niska' ? r.pewnosc : 'srednia';

  return {
    wymagaDzialania: r.wymagaDzialania,
    pewnosc,
    kategoria: tekst(r.kategoria, 60),
    streszczenie: tekst(r.streszczenie, 800),
    adresId,
    proponowanyEmail,
    uzasadnienie: tekst(r.uzasadnienie, 600),
    priorytet,
    termin,
    tytulZadania: tekst(r.tytulZadania, 160),
    opisZadania: tekst(r.opisZadania, 4000),
    kroki: Array.isArray(r.kroki)
      ? r.kroki
          .map((k) => tekst(k, 200))
          .filter((k) => k !== '')
          .slice(0, POCZTA_KROKI_MAX)
      : [],
    ...(typeof r.dlaZespolu === 'boolean'
      ? { dlaZespolu: r.dlaZespolu, dlaZespoluPowod: tekst(r.dlaZespoluPowod, 400) }
      : {}),
  };
}
