/**
 * "Poczta" — the shared mailbox read into the app, analysed by AI and worked
 * through by people. The types of a message and of the scan, and the PURE rules
 * both processes agree on (which mail is automatic, which thread it belongs to,
 * who may scan now, when a body is dropped, whether the AI's card is usable) —
 * kept here, free of IMAP and of Supabase, so they can be tested on their own.
 */

/* ------------------------------ Constants ------------------------------ */

export const POCZTA_STATUSY = ['nowa', 'przypisana', 'zadanie', 'zalatwiona', 'bez_akcji', 'automatyczna', 'kosz'] as const;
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
/** A mail deleted from "Spam" waits this many days in the bin before it is gone for good. */
export const POCZTA_KOSZ_DNI = 30;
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
/**
 * The text of a mail's PDF attachments kept for the AI when the mail itself says
 * next to nothing ("W załączniku faktura."): at most this many characters, read
 * from at most `POCZTA_PDF_MAX_PLIKOW` PDFs of at most `POCZTA_PDF_MAX_BYTES` each,
 * their first `POCZTA_PDF_MAX_STRON` pages. A scan without a text layer gives
 * nothing — there is no OCR.
 */
export const POCZTA_TEKST_ZALACZNIKOW_MAX = 6_000;
export const POCZTA_PDF_MAX_PLIKOW = 3;
/** 1 MB: the list's read of a mail is capped at 1.5 MB of source, and base64 adds a third. */
export const POCZTA_PDF_MAX_BYTES = 1024 * 1024;
export const POCZTA_PDF_MAX_STRON = 5;
/** An attachment fetched for download or for a task may not exceed this (the task bucket's own limit). */
export const POCZTA_ZALACZNIK_MAX_BYTES = 5 * 1024 * 1024;
/**
 * A scanned PDF (no text layer) of a mail that itself says next to nothing goes to the
 * AI as a document: one file per mail, its first pages, and at most this many mails per
 * scan, so a Monday backlog neither takes long nor costs much. 0 = scans are never sent.
 */
export const POCZTA_SKANY_NA_PRZEBIEG = 10;
export const POCZTA_SKAN_MAX_STRON = 3;

/** The key of the team's own mailbox (`skrzynka_klucz` of its mails). */
export const POCZTA_WSPOLNA = 'wspolna';

/** At most this many proposed next steps are kept on a card. */
export const POCZTA_KROKI_MAX = 4;

/**
 * The categories a card may carry — a fixed list, so the queue can be read and
 * filtered by them (a free 1-3 words gave 32 labels for 75 mails). The financial
 * ones match `czyKategoriaFinansowa` (shared/poczta-ksiegowanie).
 */
export const POCZTA_KATEGORIE = [
  'zapytanie',
  'awaria',
  'reklamacja',
  'faktura',
  'wpłata',
  'rozliczenie',
  'windykacja',
  'zmiana danych',
  'zaświadczenie',
  'przegląd',
  'remont',
  'media',
  'zebranie',
  'umowa',
  'oferta',
  'pismo urzędowe',
  'informacja',
  'powiadomienie systemowe',
  'inne',
] as const;
export type PocztaKategoria = (typeof POCZTA_KATEGORIE)[number];

/* -------------------------------- Types -------------------------------- */

export interface PocztaZalacznik {
  nazwa: string;
  rozmiar: number;
  typ: string;
}

/** What the AI says about a mail. Everything but the verdict may be empty. */
export interface PocztaAiKarta {
  wymagaDzialania: boolean;
  /**
   * An advertisement, a mass mailing or a fraud — the only thing "Spam" holds.
   * A mail that merely needs no action is NOT spam. Older cards have no verdict.
   */
  spam?: boolean;
  /**
   * A person took the mail back out of the bin: it is not spam, also when it is
   * analysed again, and the sender counts as known from then on.
   */
  nieSpam?: boolean;
  /** Signs of a fraud (phishing, a false demand for payment) — a warning to check, not a verdict. */
  oszustwo?: boolean;
  /** What looks suspicious, in one sentence. */
  oszustwoPowod?: string;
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
   * `YYYY-MM` — the month a financial question is about, only when the mail names
   * or clearly implies it ("nota obciążeniowa z listopada 2026"). Older cards have none.
   */
  miesiac?: string | null;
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
  /**
   * The text layer of the mail's PDF attachments, read at the scan only when the
   * mail itself says next to nothing (`czyKrotkaTresc`); null otherwise. For the
   * AI only, dropped with the text after the retention.
   */
  zalacznikiTekst?: string | null;
}

/** What the office did with an earlier mail of a sender — what the AI learns from. */
export interface PocztaHistoriaNadawcy {
  przypisanyEmail: string | null;
  zadanieId: number | null;
  adresId: number | null;
  /** The community the AI had put there; a different `adresId` is a person's correction. */
  aiAdresId: number | null;
  kategoria: string;
  /** The mail was marked as a possible fraud: that it was handled vouches for nobody. */
  oszustwo: boolean;
  wlascicielEmail: string | null;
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
  /** See `PocztaWiadomoscSzczegoly.zalacznikiTekst`. */
  zalacznikiTekst?: string | null;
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

export type PocztaFiltr = 'wszystkie' | 'do-przejrzenia' | 'do-wiadomosci' | 'spam' | 'kosz' | 'moje' | 'przypisane' | 'zadania' | 'zamkniete' | 'automatyczne';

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
  /** The subject: some autoresponders set no header at all, only "Autoresponder: …" in front of it. */
  temat?: string;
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
  const temat = (input.temat ?? '').trim();
  if (/^(autoresponder|auto-?reply|automatic reply|automatyczna odpowied[zź]|odpowied[zź] automatyczna|out of office)(?=$|[\s:])/i.test(temat)) {
    return 'auto-submitted';
  }
  if (/^(undeliverable|niedostarczon\w*|delivery status notification)(?=$|[\s:])/i.test(temat)) return 'zwrot';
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

const ENCJE: Record<string, string> = {
  nbsp: ' ',
  lt: '<',
  gt: '>',
  amp: '&',
  quot: '"',
  apos: "'",
  ndash: '–',
  mdash: '—',
  hellip: '…',
  bdquo: '„',
  rdquo: '”',
  ldquo: '“',
  rsquo: '’',
  lsquo: '‘',
  laquo: '«',
  raquo: '»',
  euro: '€',
  oacute: 'ó',
  Oacute: 'Ó',
  shy: '',
  zwnj: '',
};

/**
 * The noise of a converted mail body removed, before anything reads it: HTML
 * entities a sender left in its text part (`&lt;`, `&nbsp;`), the `#n#` line
 * marks of some billing systems, `[cid:…]` picture slots, `<mailto:…>` and
 * `<https://…>` duplicates of a link, long tracking links, hard spaces and
 * runs of blanks. The words stay as they are.
 */
export function uprosTresc(tekst: string): string {
  let t = tekst.replace(/\r\n?/g, '\n');
  // A billing system that writes its own line marks (Orange: "Zasady#n#Zawsze…").
  if ((t.match(/#n#/g) ?? []).length >= 2) t = t.replace(/#n#/g, '\n').replace(/#t#/g, '\t');
  t = t
    .replace(/&#(\d{1,6});/g, (m, d: string) => {
      const n = Number(d);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    })
    .replace(/&#x([0-9a-f]{1,6});/gi, (m, h: string) => {
      const n = parseInt(h, 16);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    })
    .replace(/&([a-z]{2,8});/gi, (m, name: string) => ENCJE[name] ?? ENCJE[name.toLowerCase()] ?? m);
  t = t
    .replace(/\[cid:[^\]\n]*\]/gi, '')
    .replace(/\s?<mailto:[^>\n]*>/gi, '')
    .replace(/\s?<https?:\/\/[^>\s]*>/gi, '')
    // A long link says nothing past its host.
    .replace(/\bhttps?:\/\/([^/\s<>]+)\/[^\s<>]{40,}/gi, 'https://$1/…')
    .replace(/[   ]/g, ' ')
    .replace(/[​-‍﻿]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+$/gm, '');
  return t.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Where the quoted history of a reply starts, as a regex over ONE line joined
 * with the next (a mail program may wrap "napisał(a):" onto its own line) — the
 * forms the office's correspondents' programs write: Gmail, Outlook, Apple Mail,
 * Thunderbird, WP/Onet/Interia webmail, in Polish and English. Anchored at the
 * start of the line or after a blank run, because an HTML mail converted to text
 * often puts the whole history on the line of the reply.
 */
const CYTAT_START: RegExp[] = [
  /(^|\s)On [^\n]{3,200}?\bwrote:/i,
  /(^|\s)W dniu [^\n]{3,200}?(napisał\(a\)|napisała|napisał|pisze)\s*:/i,
  /(^|\s)Dnia \d{1,2}[ .][^\n]{3,200}?napisał(\(a\)|a)?\s*:/i,
  /(^|\s)(pon|wt|śr|czw|pt|sob|niedz|ndz)\.?,? \d{1,2} [^\n]{3,200}?(napisał(\(a\)|a)?|użytkownik [^\n]{1,200}?napisał(\(a\)|a)?)\s*:/i,
  /(^|\s)Wiadomość napisana przez [^\n]{3,250}? w dniu [^\n]{3,80}?:/i,
  /(^|\s)-{2,}\s*(Original Message|Oryginalna wiadomość|Wiadomość oryginalna|Forwarded message|Wiadomość przekazana dalej|Przekazana wiadomość)\s*-{2,}/i,
  // Outlook's header block: "Od: … Wysłane: …" / "From: … Sent: …", on one line or two.
  /(^|\s)\*?(Od|From):\*?\s[^\n]{1,250}?\s\*?(Wysłane|Wysłano|Sent|Data|Date):\*?\s/i,
  // No capturing group here: group 1 of every other pattern is the blank before the header.
  /^\s*\*?(?:Od|From):\*?\s.+$/i,
  /^\s*_{10,}\s*$/,
];

/** Where a closing legal notice or a "sent from my phone" line starts — nothing after it is the message. */
const STOPKA_START =
  /(^|\s)(Treść tej wiadomości (zawiera|jest)|Ta wiadomość (może zawierać|zawiera) informacje poufne|The content of this message contains information|This (e-?mail|message)( and any attachments)? (is|are|may be|may contain) (confidential|privileged)|Klauzula informacyjna|Administratorem (Pani|Pana|Państwa) danych osobowych jest|Wysłane z (mojego )?(iPhone|iPada|telefonu|aplikacji)|Wysłano z (mojego )?(iPhone|iPada|telefonu|aplikacji)|Sent from my (iPhone|iPad|phone|Android|Galaxy))/i;

/** Fewer letters than this above the quote: a short reply or a forward, which the quote has to explain. */
export const POCZTA_KROTKI_TEKST = 60;

/** The letters of a text, for telling a real message from a greeting or a blank. */
export function liczbaLiter(tekst: string): number {
  return tekst.replace(/[^\p{L}]/gu, '').length;
}

export interface RozdzielonaTresc {
  /** What the sender wrote now. */
  nowy: string;
  /** The quoted history under it, `>` marks removed; '' when there is none. */
  cytat: string;
}

function bezZnakowCytatu(linie: string[]): string {
  return linie
    .map((l) => l.replace(/^\s*(>\s?)+/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function bezStopki(tekst: string): string {
  const m = STOPKA_START.exec(tekst);
  // A notice at the very top is not a closing one (a forward of a notice): leave it.
  if (!m || m.index < 40) return tekst;
  return tekst.slice(0, m.index).trim();
}

/**
 * A mail split into what its sender wrote now and the history it quotes. The
 * cut is the first reply header (`CYTAT_START`) or the `>` block that runs to
 * the end; a `>` line answered below it (an inline reply) is only dropped. A
 * legal notice or a "sent from my phone" line closing the new text goes too.
 */
export function rozdzielCytat(tekst: string): RozdzielonaTresc {
  const t = uprosTresc(tekst);
  const linie = t.split('\n');
  const nowe: string[] = [];
  for (let i = 0; i < linie.length; i++) {
    const line = linie[i];
    const zNastepna = i + 1 < linie.length ? `${line} ${linie[i + 1]}` : line;
    let ciecie = -1;
    for (const re of CYTAT_START) {
      const m = re.exec(zNastepna);
      if (m && m.index <= line.length) {
        const start = m.index + (m[1] ? m[1].length : 0);
        if (ciecie < 0 || start < ciecie) ciecie = start;
      }
    }
    if (ciecie < 0 && /^\s*>/.test(line)) {
      // Text of the sender's own further down: an inline reply — the quoted line is only dropped.
      if (linie.slice(i + 1).some((l) => l.trim() !== '' && !/^\s*>/.test(l))) continue;
      ciecie = 0;
    }
    if (ciecie < 0) {
      nowe.push(line);
      continue;
    }
    if (ciecie > 0) nowe.push(line.slice(0, ciecie));
    const nowy = bezStopki(nowe.join('\n').replace(/\n{3,}/g, '\n\n').trim());
    return { nowy, cytat: bezZnakowCytatu([line.slice(ciecie), ...linie.slice(i + 1)]) };
  }
  return { nowy: bezStopki(nowe.join('\n').replace(/\n{3,}/g, '\n\n').trim()), cytat: '' };
}

/**
 * The new text of a mail, without the quoted history under it — how an earlier
 * mail of the thread is shown to the AI. A forward (nothing written above the
 * quote) keeps what it forwards: that IS the message.
 */
export function oczyscCytat(tekst: string): string {
  const { nowy, cytat } = rozdzielCytat(tekst);
  return liczbaLiter(nowy) > 0 ? nowy : cytat;
}

/**
 * Whether a mail says next to nothing of its own — no text, or a line such as
 * "W załączniku faktura." above a signature — so its PDF attachments are what
 * it is about. A forward counts by what it forwards.
 */
export function czyKrotkaTresc(tekst: string): boolean {
  return liczbaLiter(oczyscCytat(tekst)) < POCZTA_KROTKI_TEKST;
}

/**
 * The PDF worth showing the AI as a document: the mail says next to nothing, no
 * text could be read from its attachments, and it carries a PDF — a scan, as a
 * rule. The first one that is not too large; null when there is none.
 */
export function pdfDoOdczytu(w: Pick<PocztaWiadomoscSzczegoly, 'trescTekst' | 'zalacznikiTekst' | 'zalaczniki'>): PocztaZalacznik | null {
  if (!czyKrotkaTresc(w.trescTekst ?? '') || (w.zalacznikiTekst ?? '').trim()) return null;
  // The size in the list is the encoded one (base64: a third more than the file).
  const limit = POCZTA_ZALACZNIK_MAX_BYTES * 1.37;
  return w.zalaczniki.find((z) => (/pdf/i.test(z.typ) || /\.pdf$/i.test(z.nazwa)) && z.rozmiar <= limit) ?? null;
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

/** Mails put in the bin before this instant are due to be deleted for good. */
export function granicaKosza(teraz: Date): string {
  return new Date(teraz.getTime() - POCZTA_KOSZ_DNI * 24 * 60 * 60 * 1000).toISOString();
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

/**
 * A new mail the AI called an advertisement, a mass mailing or a fraud. Only an
 * explicit verdict counts: "Spam" is emptied with one button, so a mail
 * that merely informs or thanks must never be here (see `czyDoWiadomosci`), nor
 * one being analysed again: its old verdict is what the person questioned.
 */
export function czySpam(w: Pick<PocztaWiadomosc, 'status' | 'ai' | 'aiStatus'>): boolean {
  return w.status === 'nowa' && w.aiStatus === 'gotowe' && w.ai?.spam === true;
}

/**
 * A new, real mail the AI judged to need nothing from anybody: it informs, thanks
 * or confirms. It waits in "Do wiadomości", apart from what has to be done; a mail
 * the AI has not analysed yet stays in the review queue.
 */
export function czyDoWiadomosci(w: Pick<PocztaWiadomosc, 'status' | 'ai' | 'aiStatus'>): boolean {
  return w.status === 'nowa' && w.ai != null && w.ai.wymagaDzialania === false && !czySpam(w);
}

/** The pre-filtered queue a status or a filter shows. */
export function pasujeDoFiltra(
  w: Pick<PocztaWiadomosc, 'status' | 'rodzaj' | 'przypisanyEmail' | 'zadanieId' | 'ai' | 'aiStatus'>,
  filtr: PocztaFiltr,
  mojEmail: string,
): boolean {
  const moj = mojEmail.trim().toLowerCase();
  const przypisany = (w.przypisanyEmail ?? '').trim().toLowerCase();
  switch (filtr) {
    // Everything but the advertisements and frauds, and what was deleted.
    case 'wszystkie':
      return !czySpam(w) && w.status !== 'kosz';
    case 'do-przejrzenia':
      return w.status === 'nowa' && !czySpam(w) && !czyDoWiadomosci(w);
    case 'do-wiadomosci':
      return czyDoWiadomosci(w);
    case 'spam':
      return czySpam(w);
    case 'kosz':
      return w.status === 'kosz';
    // A mail that became a task keeps its owner (the task's assignee), so it stays here.
    case 'moje':
      return (w.status === 'przypisana' || w.status === 'zadanie') && przypisany === moj;
    case 'przypisane':
      return w.status === 'przypisana' || (w.status === 'zadanie' && przypisany !== '');
    case 'zadania':
      return w.status === 'zadanie' || (w.zadanieId != null && w.status !== 'kosz');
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

/** True when `YYYY-MM` is a real month key. */
export function prawdziwyMiesiac(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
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
  znane: { adresyIds: ReadonlySet<number>; osobyEmaile: ReadonlySet<string>; domyslnyEmail?: string | null },
): PocztaAiKarta | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.wymagaDzialania !== 'boolean') return null;

  const adresId = typeof r.adresId === 'number' && Number.isInteger(r.adresId) && znane.adresyIds.has(r.adresId) ? r.adresId : null;
  const email = tekst(r.proponowanyEmail, 200).toLowerCase();
  // The AI is asked to always name somebody; when it still does not (or names a stranger), the
  // caller's default — the least loaded person — takes the mail, so every card carries a proposal.
  const proponowanyEmail = email && znane.osobyEmaile.has(email) ? email : (znane.domyslnyEmail ?? null);
  const priorytet = (POCZTA_PRIORYTETY as readonly string[]).includes(r.priorytet as string)
    ? (r.priorytet as PocztaPriorytet)
    : 'normal';
  const termin = typeof r.termin === 'string' && prawdziwyDzien(r.termin.trim()) ? r.termin.trim() : null;
  const miesiac = typeof r.miesiac === 'string' && prawdziwyMiesiac(r.miesiac.trim()) ? r.miesiac.trim() : null;
  const pewnosc = r.pewnosc === 'wysoka' || r.pewnosc === 'niska' ? r.pewnosc : 'srednia';
  const kat = tekst(r.kategoria, 60).toLowerCase();
  const kategoria = (POCZTA_KATEGORIE as readonly string[]).includes(kat) ? kat : kat ? 'inne' : '';

  return {
    wymagaDzialania: r.wymagaDzialania,
    // A mail somebody has to act on is not spam, whatever else the model says.
    ...(typeof r.spam === 'boolean' ? { spam: r.spam && !r.wymagaDzialania } : {}),
    ...(r.oszustwo === true ? { oszustwo: true, oszustwoPowod: tekst(r.oszustwoPowod, 300) } : {}),
    pewnosc,
    kategoria,
    streszczenie: tekst(r.streszczenie, 800),
    adresId,
    proponowanyEmail,
    uzasadnienie: tekst(r.uzasadnienie, 600),
    priorytet,
    termin,
    miesiac,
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
