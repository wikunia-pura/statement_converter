/**
 * The work of reading the shared mailbox over IMAP — plain functions, run in a
 * utility process (main/pocztaWorker.ts) so a big mail or a slow server never
 * stalls the window, and inline as a fallback (main/pocztaWatek.ts).
 *
 * The mailbox is only READ: INBOX is opened with EXAMINE (read-only), mails are
 * fetched with BODY.PEEK (imapflow's way), nothing is flagged, moved or deleted.
 * Every call is one short connection — opened, used, closed — so the server's
 * per-address connection limit (shared with the Outlook clients of the office)
 * is never held for long. Nothing here touches electron, the store or the log.
 */
import { ImapFlow, type ImapFlowOptions, type MessageStructureObject } from 'imapflow';
import { simpleParser, type AddressObject, type Attachment, type ParsedMail } from 'mailparser';
import {
  POCZTA_PDF_MAX_BYTES,
  POCZTA_PDF_MAX_PLIKOW,
  POCZTA_PDF_MAX_STRON,
  POCZTA_TEKST_ZALACZNIKOW_MAX,
  POCZTA_TRESC_MAX,
  POCZTA_ZALACZNIK_MAX_BYTES,
  adresZNaglowka,
  czyKrotkaTresc,
  liczbaLiter,
  idWiadomosci,
  przytnij,
  rozpoznajAutomatyczna,
  watekId,
  type PocztaNowaWiadomosc,
  type PocztaZalacznik,
} from '../../shared/poczta';

export interface ImapKonfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
}

export type ImapBlad = { ok: false; kod: 'auth' | 'siec' | 'uidvalidity' | 'brak' | 'inny'; blad: string };

export interface ZadanieSkanu {
  konfig: ImapKonfig;
  /** What the cloud knows: null = never scanned this mailbox. */
  uidvalidityZnane: number | null;
  ostatniUid: number | null;
  /** First run / changed UIDVALIDITY: read from this day (ISO). */
  odDaty: string;
  /** How many mails at most in this go. */
  limit: number;
  /** The mailbox and the sending account: copies of our own mails are automatic. */
  wlasneAdresy: string[];
  /**
   * Leave the PDF attachments unread. Set when the scan runs inline in the main
   * process (the background one died or hung): a file that broke the reader there
   * must not freeze the whole app.
   */
  bezPdf?: boolean;
}

export interface WynikSkanu {
  ok: true;
  uidvalidity: number;
  wiadomosci: PocztaNowaWiadomosc[];
  /** Mails of the range still to read after these. */
  pozostalo: number;
  /** The highest UID read in this go (the new watermark when everything before it is stored). */
  ostatniUid: number | null;
  /** True when the UID watermark was not usable and the date was used. */
  odNowa: boolean;
}

export interface ZadanieOryginalu {
  konfig: ImapKonfig;
  uid: number;
  uidvalidity: number;
}

export interface WynikOryginalu {
  ok: true;
  /** The HTML body with inline images embedded, or null for a plain-text mail. */
  html: string | null;
  tekst: string;
}

export interface ZadanieZalacznika extends ZadanieOryginalu {
  nazwa: string;
  rozmiar: number;
}

export interface WynikZalacznika {
  ok: true;
  nazwa: string;
  typ: string;
  dane: Uint8Array;
}

export interface WynikTestu {
  ok: true;
  liczba: number;
}

const LIMIT_CZASU_MS = 30_000;
/**
 * A mail read for the list: the text part is at the start. Its PDF attachments
 * are read from this same source, so it holds a whole `POCZTA_PDF_MAX_BYTES`
 * file (base64 adds a third) — a bigger one arrives cut and is skipped.
 */
const LIMIT_ZRODLA_LISTA = 1_500_000;
/** A mail opened or an attachment fetched. */
const LIMIT_ZRODLA_PELNE = 30_000_000;

/** The connection's options. Exported for the tests. */
export function opcjeImap(konfig: ImapKonfig): ImapFlowOptions {
  return {
    host: konfig.host,
    port: konfig.port,
    secure: konfig.secure,
    // Without direct TLS (port 143) the upgrade is required: the password never crosses the wire in clear.
    ...(konfig.secure ? {} : { doSTARTTLS: true }),
    auth: { user: konfig.user, pass: konfig.pass },
    logger: false,
    connectionTimeout: LIMIT_CZASU_MS,
    greetingTimeout: LIMIT_CZASU_MS,
    socketTimeout: 120_000,
    disableCompression: true,
  };
}

function polacz(konfig: ImapKonfig): ImapFlow {
  return new ImapFlow(opcjeImap(konfig));
}

export function opisBledu(error: unknown): ImapBlad {
  const e = error as { authenticationFailed?: boolean; code?: string; responseText?: string; message?: string };
  const message = (e?.responseText || e?.message || String(error)).slice(0, 300);
  if (e?.authenticationFailed) return { ok: false, kod: 'auth', blad: message };
  if (/^(ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|EPIPE|ECONNRESET)|Timeout|timed out/i.test(`${e?.code ?? ''} ${message}`)) {
    return { ok: false, kod: 'siec', blad: message };
  }
  return { ok: false, kod: 'inny', blad: message };
}

/** Attachments as the server's BODYSTRUCTURE describes them: names and (encoded) sizes only. */
export function zalacznikiZeStruktury(struct: MessageStructureObject | undefined): PocztaZalacznik[] {
  const out: PocztaZalacznik[] = [];
  const walk = (n: MessageStructureObject): void => {
    if (n.childNodes?.length) {
      n.childNodes.forEach(walk);
      return;
    }
    const nazwa = n.dispositionParameters?.filename ?? n.parameters?.name ?? '';
    const jestZalacznikiem =
      n.disposition === 'attachment' || (nazwa !== '' && n.disposition !== 'inline') || (nazwa !== '' && !n.id);
    if (!jestZalacznikiem || /^message\/delivery-status$/i.test(n.type)) return;
    out.push({ nazwa: nazwa || 'zalacznik', rozmiar: n.size ?? 0, typ: n.type || 'application/octet-stream' });
  };
  if (struct) walk(struct);
  return out;
}

function tekstNaglowka(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    const v = value as { value?: unknown; text?: unknown };
    if (typeof v.value === 'string') return v.value;
    if (typeof v.text === 'string') return v.text;
    return 'x';
  }
  return String(value);
}

const NAGLOWKI = [
  'auto-submitted',
  'x-autoreply',
  'x-autorespond',
  'x-auto-response-suppress',
  'content-type',
  'list-unsubscribe',
  'list-id',
  'precedence',
];

function adresy(value: AddressObject | AddressObject[] | undefined): { email: string; nazwa: string }[] {
  const list = Array.isArray(value) ? value : value ? [value] : [];
  return list.flatMap((a) => a.value).map((v) => ({ email: (v.address ?? '').toLowerCase(), nazwa: v.name ?? '' }));
}

/** One parsed mail → what the app stores. `uid`/`uidvalidity` say where it sits. */
export function wiadomoscZMaila(
  parsed: ParsedMail,
  zalaczniki: PocztaZalacznik[],
  uid: number,
  uidvalidity: number,
  dataSerwera: Date | undefined,
  wlasneAdresy: readonly string[],
): PocztaNowaWiadomosc {
  const od = adresy(parsed.from)[0] ?? { email: '', nazwa: '' };
  const naglowki: Record<string, string> = {};
  for (const klucz of NAGLOWKI) {
    const v = tekstNaglowka(parsed.headers.get(klucz));
    if (v) naglowki[klucz] = v;
  }
  // mailparser folds every `List-*` header into one structured `list` entry.
  const lista = parsed.headers.get('list');
  if (lista && typeof lista === 'object') {
    for (const k of ['unsubscribe', 'id']) {
      if ((lista as Record<string, unknown>)[k] && !naglowki[`list-${k}`]) naglowki[`list-${k}`] = 'x';
    }
  }
  const odEmail = od.email || adresZNaglowka(tekstNaglowka(parsed.headers.get('from')));
  const messageId = idWiadomosci(parsed.messageId, uidvalidity, uid);
  const references = Array.isArray(parsed.references) ? parsed.references : parsed.references ? [parsed.references] : [];
  const automatyczna = rozpoznajAutomatyczna({ odEmail, naglowki, wlasneAdresy, temat: parsed.subject ?? '' }) !== null;
  const data = parsed.date ?? dataSerwera ?? new Date();
  return {
    messageId,
    uid,
    uidvalidity,
    watekId: watekId(messageId, references, parsed.inReplyTo),
    odEmail,
    odNazwa: od.nazwa,
    doAdresy: adresy(parsed.to).map((a) => a.email).filter(Boolean).join(', ').slice(0, 500),
    temat: (parsed.subject ?? '').slice(0, 500),
    dataWiadomosci: Number.isNaN(data.getTime()) ? new Date().toISOString() : data.toISOString(),
    // An automatic mail keeps only the beginning: nobody is going to work on it.
    trescTekst: przytnij(parsed.text ?? '', automatyczna ? 2_000 : POCZTA_TRESC_MAX),
    zalaczniki,
    rodzaj: automatyczna ? 'automatyczna' : 'zwykla',
  };
}

/** The text layer of one PDF (its first pages), or '' when it has none or cannot be read. */
export type CzytnikPdf = (dane: Buffer) => Promise<string>;

/** How long one PDF may take: a broken file must not hold the scan (and the mailbox's connection). */
const PDF_LIMIT_MS = 10_000;

const czytajPdf: CzytnikPdf = async (dane) => {
  // Lazy, like the other readers: pdf-parse touches browser globals at load time.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pdfParse = require('pdf-parse');
  let stoper: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<string>((resolve) => {
    stoper = setTimeout(() => resolve(''), PDF_LIMIT_MS);
  });
  try {
    // A small Buffer is a slice of Node's shared 8 KB pool; pdf.js reads the pool from offset 0 and
    // fails with "bad XRef entry". A Uint8Array copy owns its memory, so it reads the same everywhere.
    const odczyt = (pdfParse(new Uint8Array(dane), { max: POCZTA_PDF_MAX_STRON }) as Promise<{ text?: string }>).then((r) => r.text ?? '');
    return await Promise.race([odczyt, limit]);
  } finally {
    clearTimeout(stoper);
  }
};

function czyPdf(z: Pick<Attachment, 'contentType' | 'filename'>): boolean {
  return /\bapplication\/pdf\b/i.test(z.contentType ?? '') || /\.pdf$/i.test(z.filename ?? '');
}

/**
 * A PDF that ends where a PDF ends (`%%EOF` near its end). The list's source is
 * capped, so an attachment past the cap arrives cut: such a file is not handed
 * to the reader, which would fail on it or read only its first part.
 */
export function czyPelnyPdf(dane: Buffer): boolean {
  return dane.subarray(Math.max(0, dane.length - 2048)).includes('%%EOF');
}

/**
 * The text of a mail. The parser makes it from the HTML only when the HTML is the
 * whole mail: with a file attached, or an empty plain part beside it (newsletters,
 * utilities' notices), the text came out empty and the AI had nothing to read.
 * So the HTML is parsed once more, as a mail of its own.
 */
export async function tekstMaila(parsed: Pick<ParsedMail, 'text' | 'html'>): Promise<string> {
  const tekst = parsed.text ?? '';
  if (liczbaLiter(tekst) > 0 || typeof parsed.html !== 'string' || !parsed.html.trim()) return tekst;
  const zrodlo = `Content-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${Buffer.from(parsed.html, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n')}`;
  try {
    const zHtml = (await simpleParser(zrodlo)).text ?? '';
    // Links of a button or a picture are hundreds of characters that say nothing.
    return zHtml.replace(/ ?\[(?:https?|cid|data):[^\]]*\]/gi, '').replace(/\n{3,}/g, '\n\n').trim();
  } catch {
    return tekst;
  }
}

/**
 * The text of a mail's PDF attachments, for the AI of a mail that says next to
 * nothing itself ("W załączniku faktura."): each PDF's name and its text layer,
 * collapsed, cut to `POCZTA_TEKST_ZALACZNIKOW_MAX` in all. null when the mail has
 * text of its own, no PDF, or only PDFs without text (scans: there is no OCR).
 * A PDF that cannot be read is skipped — never a reason to skip the mail.
 */
export async function tekstZalacznikowPdf(
  trescTekst: string,
  zalaczniki: readonly Pick<Attachment, 'contentType' | 'filename' | 'content'>[],
  czytaj: CzytnikPdf = czytajPdf,
): Promise<string | null> {
  if (!czyKrotkaTresc(trescTekst)) return null;
  const pdfy = zalaczniki
    .filter((z) => czyPdf(z) && Buffer.isBuffer(z.content) && z.content.length > 0 && z.content.length <= POCZTA_PDF_MAX_BYTES && czyPelnyPdf(z.content))
    .slice(0, POCZTA_PDF_MAX_PLIKOW);
  const czesci: string[] = [];
  for (const z of pdfy) {
    let tekst: string;
    try {
      tekst = await czytaj(z.content);
    } catch {
      continue;
    }
    const zwiezly = tekst
      .replace(/[ \t\u00a0]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (liczbaLiter(zwiezly) === 0) continue;
    czesci.push(`[${z.filename || 'PDF'}]\n${zwiezly}`);
  }
  return czesci.length ? przytnij(czesci.join('\n\n'), POCZTA_TEKST_ZALACZNIKOW_MAX) : null;
}

/**
 * Reads the next mails of the mailbox: those after the watermark, or — on the
 * first run, or when the server renumbered the mailbox (UIDVALIDITY changed) —
 * those since the given day. Oldest first, at most `limit`; `pozostalo` says how
 * many are left, so the caller can go on (and show "37 z 120").
 */
export async function skanuj(zadanie: ZadanieSkanu): Promise<WynikSkanu | ImapBlad> {
  const klient = polacz(zadanie.konfig);
  try {
    await klient.connect();
    const blokada = await klient.getMailboxLock('INBOX', { readOnly: true });
    try {
      const mailbox = klient.mailbox;
      if (!mailbox) return { ok: false, kod: 'inny', blad: 'INBOX did not open' };
      const uidvalidity = Number(mailbox.uidValidity);
      const odNowa =
        zadanie.ostatniUid == null || zadanie.uidvalidityZnane == null || zadanie.uidvalidityZnane !== uidvalidity;
      let uidy: number[];
      if (odNowa) {
        const znalezione = await klient.search({ since: new Date(zadanie.odDaty) }, { uid: true });
        uidy = znalezione || [];
      } else {
        const od = (zadanie.ostatniUid ?? 0) + 1;
        // `N:*` always includes the newest mail even when it is older than N.
        const znalezione = await klient.search({ uid: `${od}:*` }, { uid: true });
        uidy = (znalezione || []).filter((u) => u >= od);
      }
      uidy.sort((a, b) => a - b);
      const wziete = uidy.slice(0, Math.max(1, zadanie.limit));
      const wiadomosci: PocztaNowaWiadomosc[] = [];
      for (const uid of wziete) {
        const m = await klient.fetchOne(
          String(uid),
          { uid: true, bodyStructure: true, internalDate: true, source: { maxLength: LIMIT_ZRODLA_LISTA } },
          { uid: true },
        );
        if (!m || !m.source) continue;
        // A mail that cannot be parsed is skipped, not fatal: the watermark moves past
        // it, or every scan would stop on the same message for good.
        try {
          const parsed = await simpleParser(m.source);
          const data = m.internalDate instanceof Date ? m.internalDate : m.internalDate ? new Date(m.internalDate) : undefined;
          parsed.text = await tekstMaila(parsed);
          const w = wiadomoscZMaila(parsed, zalacznikiZeStruktury(m.bodyStructure), uid, uidvalidity, data, zadanie.wlasneAdresy);
          if (w.rodzaj === 'zwykla' && !zadanie.bezPdf) w.zalacznikiTekst = await tekstZalacznikowPdf(w.trescTekst, parsed.attachments ?? []);
          wiadomosci.push(w);
        } catch (error: unknown) {
          console.warn(`[POCZTA] mail UID ${uid} skipped, could not be parsed: ${String(error).slice(0, 200)}`);
        }
      }
      return {
        ok: true,
        uidvalidity,
        wiadomosci,
        pozostalo: uidy.length - wziete.length,
        // A date search that found nothing still needs a watermark, or every scan would repeat it.
        ostatniUid:
          wziete.length > 0
            ? wziete[wziete.length - 1]
            : odNowa && Number(mailbox.uidNext) > 1
              ? Number(mailbox.uidNext) - 1
              : null,
        odNowa,
      };
    } finally {
      blokada.release();
    }
  } catch (error: unknown) {
    return opisBledu(error);
  } finally {
    await klient.logout().catch(() => klient.close());
  }
}

async function pobierzZrodlo(
  zadanie: ZadanieOryginalu,
): Promise<{ ok: true; parsed: ParsedMail } | ImapBlad> {
  const klient = polacz(zadanie.konfig);
  try {
    await klient.connect();
    const blokada = await klient.getMailboxLock('INBOX', { readOnly: true });
    try {
      if (Number(klient.mailbox && klient.mailbox.uidValidity) !== zadanie.uidvalidity) {
        return { ok: false, kod: 'uidvalidity', blad: 'The mailbox was renumbered by the server' };
      }
      const m = await klient.fetchOne(String(zadanie.uid), { uid: true, source: { maxLength: LIMIT_ZRODLA_PELNE } }, { uid: true });
      if (!m || !m.source) return { ok: false, kod: 'brak', blad: 'The message is no longer in the mailbox' };
      return { ok: true, parsed: await simpleParser(m.source) };
    } finally {
      blokada.release();
    }
  } catch (error: unknown) {
    return opisBledu(error);
  } finally {
    await klient.logout().catch(() => klient.close());
  }
}

/** The original of one mail — its HTML (inline pictures embedded) and its text. */
export async function pobierzOryginal(zadanie: ZadanieOryginalu): Promise<WynikOryginalu | ImapBlad> {
  const wynik = await pobierzZrodlo(zadanie);
  if (!wynik.ok) return wynik;
  const { parsed } = wynik;
  let html = typeof parsed.html === 'string' ? parsed.html : null;
  if (html) {
    // Inline pictures (cid:) become data URIs, up to a budget; remote ones are left
    // as they are — the view never loads them.
    let budzet = 4_000_000;
    for (const a of parsed.attachments) {
      if (!a.cid || !/^image\//i.test(a.contentType) || a.size > 1_000_000 || budzet < a.size) continue;
      budzet -= a.size;
      const cid = a.cid.replace(/^<|>$/g, '');
      html = html.split(`cid:${cid}`).join(`data:${a.contentType};base64,${a.content.toString('base64')}`);
    }
  }
  return { ok: true, html, tekst: parsed.text ?? '' };
}

/** The bytes of one attachment, found by its name (and size, when several share a name). */
export async function pobierzZalacznik(zadanie: ZadanieZalacznika): Promise<WynikZalacznika | ImapBlad> {
  const wynik = await pobierzZrodlo(zadanie);
  if (!wynik.ok) return wynik;
  const kandydaci = wynik.parsed.attachments.filter(
    (a) => (a.filename ?? 'zalacznik') === zadanie.nazwa && a.contentDisposition !== 'inline-cid',
  );
  const a = kandydaci.find((k) => Math.abs(k.size - zadanie.rozmiar) < Math.max(64, zadanie.rozmiar * 0.5)) ?? kandydaci[0];
  if (!a) return { ok: false, kod: 'brak', blad: 'The attachment is not in the message' };
  if (a.size > Math.max(POCZTA_ZALACZNIK_MAX_BYTES, 25 * 1024 * 1024)) {
    return { ok: false, kod: 'inny', blad: 'The attachment is too big' };
  }
  return { ok: true, nazwa: a.filename ?? 'zalacznik', typ: a.contentType, dane: new Uint8Array(a.content) };
}

/** A login and a look at INBOX — the "Sprawdź połączenie" button. */
export async function testuj(konfig: ImapKonfig): Promise<WynikTestu | ImapBlad> {
  const klient = polacz(konfig);
  try {
    await klient.connect();
    const blokada = await klient.getMailboxLock('INBOX', { readOnly: true });
    try {
      return { ok: true, liczba: klient.mailbox ? klient.mailbox.exists : 0 };
    } finally {
      blokada.release();
    }
  } catch (error: unknown) {
    return opisBledu(error);
  } finally {
    await klient.logout().catch(() => klient.close());
  }
}
