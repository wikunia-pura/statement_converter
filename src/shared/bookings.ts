/**
 * "Księgowania" — conversion history read from the communities' side.
 *
 * The single determinant of a booking is the generated accounting file: a
 * history row that succeeded and has an `outputPath` produced one, so it counts
 * as a booking for its community. Errors produced nothing, so they are counted
 * separately and never as work done.
 *
 * The rows come from the dashboard's own table (`ksiegowania_konwersje`, read
 * with `getKsiegowaniaKonwersje()`), NOT from the history log: the Historia
 * module may clear its log, and the posting state must survive that.
 *
 * Everything here is pure and dependency-free (no Node, no Electron) so the
 * renderer can derive the whole dashboard from those records + `getAdresy()`
 * without another round trip.
 */

import {
  Adres,
  Bank,
  ConversionHistory,
  KontoTyp,
  KsiegowanieNieksiegowalne,
  KsiegowaniePlik,
  KsiegowaniePriorytet,
  KsiegowanieUwaga,
} from './types';
import { adresPartOfOutputPath, sanitizeForFilename } from './outputPaths';
import { pdfForStatement } from './statement-scan';
import { normalizeName } from './text';
import { isNonBankingDay } from './polish-holidays';
import { pkoReportRange, type StatementFacts } from './statement-facts';

/* ------------------------------- Months -------------------------------- */

/** Local `YYYY-MM` key — grouping must follow the user's calendar, not UTC. */
export function monthKeyOf(iso: string | Date): string {
  const d = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function currentMonthKey(): string {
  return monthKeyOf(new Date());
}

/** Neighbouring month key: `shiftMonthKey('2026-01', -1) === '2025-12'`. */
export function shiftMonthKey(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number);
  if (!y || !m) return key;
  const d = new Date(y, m - 1 + delta, 1);
  return monthKeyOf(d);
}

/** "wrzesień 2026" / "September 2026", capitalized. */
export function monthLabel(key: string, locale: string): string {
  const [y, m] = key.split('-').map(Number);
  if (!y || !m) return key;
  const label = new Date(y, m - 1, 1).toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric',
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/* ---------------------- Attributing rows to addresses ------------------- */

interface AdresIndex {
  byId: Map<number, Adres>;
  byName: Map<string, Adres>;
  /** Sanitized name → address, to read the community back out of a filename. */
  byFilenamePart: Map<string, Adres>;
}

export function buildAdresIndex(adresy: Adres[]): AdresIndex {
  const byId = new Map<number, Adres>();
  const byName = new Map<string, Adres>();
  const byFilenamePart = new Map<string, Adres>();
  for (const a of adresy) {
    byId.set(a.id, a);
    byName.set(normalizeName(a.nazwa), a);
    byFilenamePart.set(sanitizeForFilename(a.nazwa).toLowerCase(), a);
    for (const alt of a.alternativeNames ?? []) {
      if (!alt.trim()) continue;
      if (!byName.has(normalizeName(alt))) byName.set(normalizeName(alt), a);
    }
  }
  return { byId, byName, byFilenamePart };
}

/**
 * Which community a history row belongs to. Three sources, in order of trust:
 *   1. `adresId` — written by the conversion itself.
 *   2. `adresNazwa` — survives a restore, which renumbers the addresses.
 *   3. the generated filename, which starts with the sanitized address name —
 *      the only signal rows written before this feature carry.
 */
export function resolveHistoryAdres(
  entry: ConversionHistory,
  index: AdresIndex,
): { adresId: number | null; adresNazwa: string | null } {
  if (entry.adresId != null) {
    const byId = index.byId.get(entry.adresId);
    if (byId) return { adresId: byId.id, adresNazwa: byId.nazwa };
  }
  if (entry.adresNazwa) {
    const byName = index.byName.get(normalizeName(entry.adresNazwa));
    if (byName) return { adresId: byName.id, adresNazwa: byName.nazwa };
    // Address deleted since — keep the name so the row stays readable.
    return { adresId: null, adresNazwa: entry.adresNazwa };
  }
  const part = adresPartOfOutputPath(entry.outputPath);
  if (part) {
    const byPart = index.byFilenamePart.get(part.toLowerCase());
    if (byPart) return { adresId: byPart.id, adresNazwa: byPart.nazwa };
  }
  return { adresId: null, adresNazwa: null };
}

/**
 * The group key (`id:…` / `name:…`) a priority or note belongs to — the same
 * keys `groupByAddress` gives its groups, so an item lands on the row it was
 * written for. Like `resolveHistoryAdres`, the id is tried first and the name
 * second: a restore renumbers the addresses, and the name is what survives.
 */
export function groupKeyOfAdresRef(
  ref: { adresId: number | null; adresNazwa: string },
  index: AdresIndex,
): string {
  if (ref.adresId != null) {
    const byId = index.byId.get(ref.adresId);
    if (byId) return `id:${byId.id}`;
  }
  const byName = index.byName.get(normalizeName(ref.adresNazwa));
  if (byName) return `id:${byName.id}`;
  // Community deleted since — the key a history row of it would get.
  return `name:${ref.adresNazwa}`;
}

/**
 * The open notes of every community, keyed by address id — what the Converter
 * asks when it has recognised a community: "is there something to know before
 * this one is posted?". Resolved notes never come back through here.
 */
export function openUwagiByAdresId(
  adresy: Adres[],
  uwagi: KsiegowanieUwaga[],
): Map<number, KsiegowanieUwaga[]> {
  const index = buildAdresIndex(adresy);
  const out = new Map<number, KsiegowanieUwaga[]>();
  for (const u of uwagi) {
    if (u.resolvedAt) continue;
    const key = groupKeyOfAdresRef(u, index);
    if (!key.startsWith('id:')) continue; // a deleted community cannot be converted for
    const id = Number(key.slice(3));
    const bucket = out.get(id);
    if (bucket) bucket.push(u);
    else out.set(id, [u]);
  }
  for (const bucket of out.values()) bucket.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return out;
}

/* ------------------------------ Booking rows ---------------------------- */

/** One history row, resolved: which community, which month, booked or not. */
export interface BookingRow {
  entry: ConversionHistory;
  adresId: number | null;
  /** Null only when nothing could attribute the row to a community. */
  adresNazwa: string | null;
  monthKey: string;
  /** An accounting file was generated and not discarded — this row IS a booking. */
  isBooking: boolean;
  /**
   * Discarded as a duplicate: the file was generated, but it is not one to
   * post, so it counts nowhere — not as generated, not as waiting.
   */
  discarded: boolean;
  bookedInDom: boolean;
  /**
   * Marked as posted without a conversion: a booking with no accounting file.
   * Counts as generated and posted; it has nothing to open.
   */
  manual: boolean;
}

export function toBookingRows(history: ConversionHistory[], adresy: Adres[]): BookingRow[] {
  const index = buildAdresIndex(adresy);
  return history.map((entry) => {
    const { adresId, adresNazwa } = resolveHistoryAdres(entry, index);
    return {
      entry,
      adresId,
      adresNazwa,
      // The statement's own month when the conversion recorded it; older rows
      // fall back to the day they were converted.
      monthKey: entry.monthKey || monthKeyOf(entry.convertedAt),
      isBooking:
        entry.status === 'success' && (!!entry.outputPath || entry.manual === true) && !entry.discardedAt,
      discarded: !!entry.discardedAt,
      bookedInDom: entry.bookedInDom === true,
      manual: entry.manual === true,
    };
  });
}

/** Months that hold at least one row, newest first. */
export function monthsWithData(rows: BookingRow[]): string[] {
  const keys = new Set<string>();
  for (const row of rows) if (row.monthKey) keys.add(row.monthKey);
  return [...keys].sort((a, b) => b.localeCompare(a));
}

/* ------------------------ Files pinned by the scan ----------------------- */

/**
 * How far a file's timestamp may run ahead of the conversion's and still count
 * as converted: the file server's clock and the database's are not the same
 * clock. Two minutes is far below any real "re-downloaded a newer version".
 */
const CLOCK_SKEW_MS = 2 * 60 * 1000;

function sameCommunity(row: BookingRow, plik: KsiegowaniePlik): boolean {
  if (row.adresId != null && plik.adresId != null) return row.adresId === plik.adresId;
  return !!row.adresNazwa && normalizeName(row.adresNazwa) === normalizeName(plik.adresNazwa);
}

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').toLowerCase();
}

/**
 * Which pinned statement each conversion converted. Read from the history
 * rather than stored, so a statement dragged into the Converter by hand counts
 * just as one opened from the dashboard.
 *
 * A conversion that recorded its input file's hash belongs to the pinned
 * statement with that hash — the same content, whatever the file is called or
 * wherever it was moved since. Otherwise (older rows, or a file changed since)
 * it belongs to a pinned statement of the same community and file
 * name, made after that file last changed. When several pinned files share the
 * name (banks reuse "operacje_260601_260630 (1).xml" month after month), the
 * converted path decides first, and otherwise the newest version that already
 * existed at the time of the conversion — so each conversion lands on exactly
 * one file, and a newer version of a file is "not converted" again.
 */
export function linkConversions(
  pliki: KsiegowaniePlik[],
  rows: BookingRow[],
): {
  byPlik: Map<number, BookingRow>;
  /** Every conversion of each pinned statement, newest first — re-conversions included. */
  allByPlik: Map<number, BookingRow[]>;
  monthByHistoryId: Map<number, string>;
} {
  const byName = new Map<string, KsiegowaniePlik[]>();
  const byHash = new Map<string, KsiegowaniePlik[]>();
  const push = (map: Map<string, KsiegowaniePlik[]>, key: string, p: KsiegowaniePlik) => {
    const bucket = map.get(key);
    if (bucket) bucket.push(p);
    else map.set(key, [p]);
  };
  for (const p of pliki) {
    if (p.kind !== 'statement' || p.status !== 'ok') continue;
    push(byName, p.fileName.toLowerCase(), p);
    // The scan renames what it pins; a conversion of the file under the name it came with still counts.
    if (p.originalName && p.originalName.toLowerCase() !== p.fileName.toLowerCase()) {
      push(byName, p.originalName.toLowerCase(), p);
    }
    if (p.fileHash) push(byHash, p.fileHash, p);
  }
  const byPlik = new Map<number, BookingRow>();
  const allByPlik = new Map<number, BookingRow[]>();
  const monthByHistoryId = new Map<number, string>();
  if (byName.size === 0) return { byPlik, allByPlik, monthByHistoryId };

  for (const row of rows) {
    if (!row.isBooking) continue;
    const at = Date.parse(row.entry.convertedAt);
    const input = normalizePath(row.entry.inputPath ?? '');
    // Same content needs no timestamp check: it is exactly what was converted.
    const sameContent = row.entry.inputHash
      ? (byHash.get(row.entry.inputHash) ?? []).filter((p) => sameCommunity(row, p))
      : [];
    const candidates =
      sameContent.length > 0
        ? sameContent
        : (byName.get(row.entry.fileName.toLowerCase()) ?? []).filter(
            (p) => sameCommunity(row, p) && at >= Date.parse(p.fileMtime) - CLOCK_SKEW_MS,
          );
    if (candidates.length === 0) continue;
    const onPath = candidates.filter((p) => input.endsWith(`/${p.relPath.toLowerCase()}`));
    const pool = onPath.length > 0 ? onPath : candidates;
    const plik = pool.reduce((a, b) => (Date.parse(b.fileMtime) > Date.parse(a.fileMtime) ? b : a));
    monthByHistoryId.set(row.entry.id, plik.monthKey);
    const best = byPlik.get(plik.id);
    if (!best || row.entry.convertedAt > best.entry.convertedAt) byPlik.set(plik.id, row);
    const all = allByPlik.get(plik.id);
    if (all) all.push(row);
    else allByPlik.set(plik.id, [row]);
  }
  for (const all of allByPlik.values()) all.sort((a, b) => b.entry.convertedAt.localeCompare(a.entry.convertedAt));
  return { byPlik, allByPlik, monthByHistoryId };
}

/**
 * The pinned statements whose only conversions were discarded as duplicates —
 * so the statement itself is one. A conversion is matched to its file the way
 * `linkConversions` does it: by content, else by name (the original one too)
 * and only when made after the file last changed, as banks reuse names.
 */
function discardedStatements(
  pliki: KsiegowaniePlik[],
  rows: BookingRow[],
  allByPlik: Map<number, BookingRow[]>,
): Set<number> {
  const discarded = rows.filter((r) => r.discarded);
  const out = new Set<number>();
  if (discarded.length === 0) return out;
  for (const p of pliki) {
    if (p.kind !== 'statement' || p.status !== 'ok' || allByPlik.has(p.id)) continue;
    const names = [p.fileName, p.originalName].map((n) => n?.toLowerCase());
    const since = Date.parse(p.fileMtime) - CLOCK_SKEW_MS;
    const isOfPlik = (r: BookingRow) =>
      sameCommunity(r, p) &&
      (r.entry.inputHash && p.fileHash
        ? r.entry.inputHash === p.fileHash
        : names.includes(r.entry.fileName.toLowerCase()) && Date.parse(r.entry.convertedAt) >= since);
    if (discarded.some(isOfPlik)) out.add(p.id);
  }
  return out;
}

/** The account a conversion posted to: the account type it was converted as, and that type's bank account symbol. */
export interface ConversionAccount {
  name: string;
  /** Null when the type has been renamed or removed since — only its name is left in the file name. */
  symbol: string | null;
}

/**
 * Which account type a conversion was made as. Not stored on the record: it is
 * read back from the generated file's name, `{address}_{accountType}_{timestamp}.txt`
 * (see `generateOutputFileName`), and looked up in the account types for its
 * symbol. A file named before account types existed, or a manual mark, has none.
 */
export function conversionAccount(row: BookingRow, kontoTypy: KontoTyp[]): ConversionAccount | null {
  if (!row.isBooking || row.manual || !row.entry.outputPath) return null;
  const stem = fileNameOf(row.entry.outputPath)
    .replace(/\.[^.]+$/, '')
    .replace(/_\d{8}_\d{6}$/, '');
  const lower = stem.toLowerCase();
  // Longest name first: "…_Eksploatacja_2" must not read as "Eksploatacja".
  const byLength = [...kontoTypy].sort((a, b) => b.name.length - a.name.length);
  for (const k of byLength) {
    const part = sanitizeForFilename(k.name).toLowerCase();
    if (part && lower.endsWith(`_${part}`)) return { name: k.name, symbol: k.bankAccountSymbol || null };
  }
  // A type renamed since: whatever follows the address is its old name.
  const adresPart = row.adresNazwa ? `${sanitizeForFilename(row.adresNazwa).toLowerCase()}_` : null;
  if (adresPart && lower.startsWith(adresPart) && stem.length > adresPart.length) {
    return { name: stem.slice(adresPart.length).replace(/_/g, ' '), symbol: null };
  }
  return null;
}

/** "Eksploatacja 2 (131-2)", or just the name when the symbol is unknown. */
export function conversionAccountLabel(account: ConversionAccount): string {
  return account.symbol ? `${account.name} (${account.symbol})` : account.name;
}

/** The conversions of one statement to one account. */
export interface AccountConversions {
  /** Null when the file name does not say. */
  account: ConversionAccount | null;
  /** What stands for this account: the conversion ticked in DOM, else the newest one. */
  row: BookingRow;
  /** All of them, newest first. */
  rows: BookingRow[];
}

/**
 * One statement's conversions per account, the newest account first. A
 * statement converted again to another account is two postings; converted
 * again to the same account, it is the same posting once more — so per account
 * the question is only "is it in DOM yet?". Manual marks have no account and
 * are left out.
 */
export function conversionsByAccount(rows: BookingRow[], kontoTypy: KontoTyp[]): AccountConversions[] {
  const byKey = new Map<string, AccountConversions>();
  const sorted = rows
    .filter((r) => r.isBooking && !r.manual)
    .sort((a, b) => b.entry.convertedAt.localeCompare(a.entry.convertedAt));
  for (const r of sorted) {
    const account = conversionAccount(r, kontoTypy);
    const key = account ? conversionAccountLabel(account) : '';
    const bucket = byKey.get(key);
    if (bucket) bucket.rows.push(r);
    else byKey.set(key, { account, row: r, rows: [r] });
  }
  for (const group of byKey.values()) group.row = group.rows.find((r) => r.bookedInDom) ?? group.rows[0];
  return [...byKey.values()];
}

/**
 * The earlier bookings of a statement about to be converted: those of the
 * same content (by hash), and — for records written before hashes were kept —
 * of the same file name. A record with a hash that differs is another file,
 * whatever it is called: banks reuse names month after month. A manual mark
 * ("Oznacz jako zaksięgowane" on the Pulpit) counts too: it records the
 * pinned statement's name and hash, and the statement is already in DOM.
 */
export function priorConversionsOf(
  rows: BookingRow[],
  file: { fileName: string; hash: string | null },
): BookingRow[] {
  const name = file.fileName.toLowerCase();
  return rows.filter((r) => {
    if (!r.isBooking) return false;
    if (file.hash && r.entry.inputHash) return r.entry.inputHash === file.hash;
    return r.entry.fileName.toLowerCase() === name;
  });
}

/** The newest manual mark among a statement's bookings — it was posted in DOM without a conversion. */
export function manualMarkOf(rows: BookingRow[]): BookingRow | null {
  let newest: BookingRow | null = null;
  for (const r of rows) {
    if (!r.isBooking || !r.manual) continue;
    if (!newest || r.entry.convertedAt > newest.entry.convertedAt) newest = r;
  }
  return newest;
}

/**
 * The month a conversion counts in. A conversion of a pinned statement counts
 * in the statement's own month — the June statement converted on 10 July is
 * June's work — and every other conversion in the month it was made, as before.
 */
export function attributeToStatementMonths(rows: BookingRow[], pliki: KsiegowaniePlik[]): BookingRow[] {
  const { monthByHistoryId } = linkConversions(pliki, rows);
  if (monthByHistoryId.size === 0) return rows;
  return rows.map((row) => {
    if (row.entry.monthKey) return row; // recorded at conversion — already the statement's month
    const month = monthByHistoryId.get(row.entry.id);
    return month && month !== row.monthKey ? { ...row, monthKey: month } : row;
  });
}

/** One pinned statement, read against the history and the month's PDFs. */
export interface PlikStatus {
  plik: KsiegowaniePlik;
  /** The newest conversion of it. */
  conversion: BookingRow | null;
  /** Every conversion of it, newest first — a statement converted again, to another account, has several. */
  conversions: BookingRow[];
  /** The PDF that goes with it, when one was found. */
  pdf: KsiegowaniePlik | null;
}

/** Last path segment, both separators. */
function fileNameOf(p: string): string {
  const cut = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
  return cut < 0 ? p : p.slice(cut + 1);
}

/** The part of an output name between the address and the timestamp — the account type, when there is one. */
function typeOfOutput(row: BookingRow): string {
  return fileNameOf(row.entry.outputPath).replace(/_\d{8}_\d{6}.*$/, '').toLowerCase();
}

/**
 * Which pinned PDF goes with each accounting file of the month. A file made
 * from a pinned statement takes that statement's PDF. One made from a
 * statement the scan never saw — converted from another folder, or from a
 * bank file no scan reads — still deserves its PDF: it is matched by the
 * account type its name carries ("…_Eksploatacja_…"), and when a community
 * with a single account has one such file and one such PDF, the two simply go
 * together.
 */
function pdfsOfConversions(
  statements: PlikStatus[],
  bookings: BookingRow[],
  pdfs: KsiegowaniePlik[],
  singleAccount: boolean,
): Map<number, KsiegowaniePlik> {
  const out = new Map<number, KsiegowaniePlik>();
  for (const s of statements) {
    if (s.conversion && s.pdf) out.set(s.conversion.entry.id, s.pdf);
  }
  const taken = new Set(statements.map((s) => s.pdf?.id).filter((id): id is number => id != null));
  const linked = new Set(statements.map((s) => s.conversion?.entry.id).filter((id): id is number => id != null));
  const free = pdfs.filter((p) => !taken.has(p.id));
  const used = new Set<number>();
  const open = bookings.filter((r) => !linked.has(r.entry.id));
  const unmatched: BookingRow[] = [];
  for (const row of open) {
    const name = fileNameOf(row.entry.outputPath).toLowerCase();
    const ofType = (p: KsiegowaniePlik) =>
      !!p.accountTypeName && name.includes(`_${sanitizeForFilename(p.accountTypeName).toLowerCase()}_`);
    // The month's only PDF of that type is that file's PDF, even if a pinned
    // statement shows it too (the file was converted from another copy).
    const onlyOfType = pdfs.filter(ofType);
    const byType = onlyOfType.length === 1 ? onlyOfType : free.filter(ofType);
    if (byType.length >= 1) {
      // Several PDFs of one type (partial periods): the latest period first.
      // Not used up — converting the same statement again is another file of
      // the same type, and it has the same PDF.
      const pdf = [...byType].sort((a, b) => (b.periodTo ?? '').localeCompare(a.periodTo ?? ''))[0];
      out.set(row.entry.id, pdf);
      used.add(pdf.id);
    } else unmatched.push(row);
  }
  const left = free.filter((p) => !used.has(p.id));
  if (singleAccount && unmatched.length >= 1 && left.length === 1 && new Set(unmatched.map(typeOfOutput)).size === 1) {
    // A community with one account, one kind of file and one PDF: they belong
    // together. With more accounts, a PDF found for one of them says nothing
    // about the files of the other.
    for (const row of unmatched) out.set(row.entry.id, left[0]);
  }
  return out;
}

/* ------------------------ Months posted in part -------------------------- */

/** The days a statement covers, `YYYY-MM-DD`, both counted. */
export interface StatementDays {
  from: string;
  to: string;
}

/**
 * What the Pulpit makes of one statement: the days it covers and how sure that
 * is. `strict` — a range the user typed into the bank's export form (BOŚ), so
 * not even a Sunday may be left out. `note` — why the days are not the file's
 * own word: the start came from the transactions, or the balance does not carry
 * on from the previous statement (then the month is partial, whatever the days).
 */
export interface StatementCoverage extends StatementDays {
  strict: boolean;
  note: CoverageNote | null;
}

export type CoverageNote =
  /** Opening balance ≠ the previous statement's closing balance: operations are missing in between. */
  | { kind: 'chain-broken'; opening: number; previousClosing: number; previousTo: string }
  /** Nothing in the file or before it confirms the start: the days are the first and last operation. */
  | { kind: 'from-transactions' }
  /** The start follows from the previous statement, but the file names no end: the end is the last operation (PKO BP's daily reports renamed, BNP's range export). */
  | { kind: 'end-from-transactions' };

/** A statement's end and closing balance, as the next statement of the account checks against. */
export interface StatementLink {
  to: string;
  closing: number | null;
  /** Known only from conversions discarded as duplicates: its balance may confirm a start, never break the chain. */
  discarded?: boolean;
}

function dayNumber(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

function isoOfDay(day: number): string {
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}

/**
 * The days a statement covers, from what its file says about itself
 * (`facts`, see shared/statement-facts) rather than from its first and last
 * transaction — a quiet first week is not a missing one:
 * - the file's own period where the bank writes one (BNP, Erste, Pocztowy,
 *   PKO BP; BOŚ too, strictly — its range is typed in by whoever exports);
 * - ING, Alior, PKO SA (and PKO BP's daily reports renamed, and BNP's export
 *   of a date range — a statement per day with operations) write only the
 *   end: the start is the day after the previous statement of the account
 *   whose closing balance is exactly this one's opening balance (`previous`,
 *   the statements of the account ending before this one, latest first — an
 *   earlier part of the month converted on its own, or a statement overlapping
 *   this one, does not break the chain while an older one carries on). No
 *   statement with that balance = operations missing;
 * - of these, the daily ones (PKO BP, BNP) write no end either: the last is
 *   the last day with operations, so the end is a guess, noted as such;
 * - with no previous statement (a new community, a new account): ING and
 *   Alior number statements by month, so number N in month N starts on the 1st;
 *   otherwise the first operation's day, noted as such.
 * Without facts (a record whose file is nowhere, not even in the cloud) the
 * days are the transactions', noted as such too. Days noted `from-transactions`
 * or `end-from-transactions` are a guess: they never make the month "Niepełny miesiąc", only "Okres
 * niepotwierdzony" (see `accountMonthState`). Null when nothing is known.
 */
export function statementCoverage(
  facts: StatementFacts | null | undefined,
  transactions: StatementDays | null,
  previous: readonly StatementLink[],
): StatementCoverage | null {
  const fromTransactions = (): StatementCoverage | null =>
    transactions ? { ...transactions, strict: false, note: { kind: 'from-transactions' } } : null;
  if (!facts) return fromTransactions();
  const to = facts.to ?? transactions?.to ?? null;
  if (!to) return fromTransactions();
  if (facts.from) return { from: facts.from, to, strict: facts.converter === 'bos_xml', note: null };
  const [y, m] = to.split('-').map(Number);
  const monthStart = Date.UTC(y, m - 1, 1) / 86_400_000;
  const previousMonthStart = Date.UTC(y, m - 2, 1) / 86_400_000;
  // PKO BP's daily reports under a name not the bank's, or BNP's export of a
  // date range (its monthly statement has a start, returned above): the end is
  // the last day with operations, not a declared one.
  const endGuessed = facts.converter === 'pko_mt940' || facts.converter === 'bnp_xml';
  // Only statements ending since the previous month count: one ending two
  // months back says nothing about the month in between.
  const candidates =
    facts.opening != null
      ? previous.filter((p) => p.closing != null && dayNumber(p.to) >= previousMonthStart)
      : [];
  if (candidates.length > 0) {
    const chained = candidates.find((p) => p.closing === facts.opening);
    if (chained) {
      const note: CoverageNote | null = endGuessed ? { kind: 'end-from-transactions' } : null;
      return { from: isoOfDay(dayNumber(chained.to) + 1), to, strict: false, note };
    }
    const latest = candidates.find((p) => !p.discarded);
    if (latest) {
      return {
        from: transactions?.from ?? to,
        to,
        strict: false,
        note: { kind: 'chain-broken', opening: facts.opening!, previousClosing: latest.closing!, previousTo: latest.to },
      };
    }
  }
  if ((facts.converter === 'ing' || facts.converter === 'alior') && facts.number && Number.parseInt(facts.number, 10) === m) {
    return { from: isoOfDay(monthStart), to, strict: false, note: null };
  }
  // Neither the file, the previous statement nor the operations say when it
  // starts: unknown, and the dashboard never flags on a guess.
  return transactions ? { from: transactions.from, to, strict: false, note: { kind: 'from-transactions' } } : null;
}

/** Days `from`…`to` (day numbers, both counted) left out: allowed only when no bank works on any of them. */
function holeMatters(from: number, to: number, strict: boolean): boolean {
  if (from > to) return false;
  if (strict) return true;
  for (let day = from; day <= to; day++) if (!isNonBankingDay(isoOfDay(day))) return true;
  return false;
}

/**
 * Whether the statements of ONE account leave days of the month unposted: the
 * first one starts late, the last one ends early, or there is a hole between
 * two of them — counting only days a bank works on (a Saturday, Sunday or
 * holiday at the edge is no hole), and every day for a `strict` range. A
 * statement whose balance does not follow from the previous one leaves the
 * month partial whatever its days. Statements are clipped to the month, so one
 * that runs over its edge is not "late". Several statements that follow each
 * other (1–15, then 16–31) cover it together.
 */
export function leavesMonthUncovered(
  monthKey: string,
  periods: (StatementDays & { strict?: boolean; note?: CoverageNote | null })[],
): boolean {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m || periods.length === 0) return false;
  if (periods.some((p) => p.note?.kind === 'chain-broken')) return true;
  const strict = periods.some((p) => p.strict === true);
  const first = Date.UTC(y, m - 1, 1) / 86_400_000;
  const last = Date.UTC(y, m, 0) / 86_400_000;
  const clipped = periods
    .map((p) => ({ from: Math.max(dayNumber(p.from), first), to: Math.min(dayNumber(p.to), last) }))
    .filter((p) => p.from <= p.to)
    .sort((a, b) => a.from - b.from);
  if (clipped.length === 0) return true; // posted from a statement of another month entirely
  if (holeMatters(first, clipped[0].from - 1, strict)) return true;
  let to = clipped[0].to;
  for (const p of clipped.slice(1)) {
    if (holeMatters(to + 1, p.from - 1, strict)) return true;
    to = Math.max(to, p.to);
  }
  return holeMatters(to + 1, last, strict);
}

/**
 * How the statements of ONE account cover the month:
 * - `partial` — a balance that does not carry on, or a hole the files' own
 *   periods prove (`leavesMonthUncovered`);
 * - `full` — no hole, even where some days are only the operations';
 * - `unconfirmed` — a hole appears only by days taken from the operations
 *   (no statement file to read them from): maybe a quiet week, maybe a
 *   statement exported short — nobody can tell, so it is not called partial.
 * A guessed statement whose operations all fall within the confirmed days
 * (typically the same statement converted before its file was read) adds no
 * day, so it cannot excuse a hole the confirmed statements leave.
 */
export function accountMonthState(
  monthKey: string,
  periods: (StatementDays & { strict?: boolean; note?: CoverageNote | null })[],
): 'full' | 'partial' | 'unconfirmed' {
  if (!leavesMonthUncovered(monthKey, periods)) return 'full';
  if (periods.some((p) => p.note?.kind === 'chain-broken')) return 'partial';
  const guessed = (p: (typeof periods)[number]) => p.note?.kind === 'from-transactions' || p.note?.kind === 'end-from-transactions';
  const confirmed = periods.filter((p) => !guessed(p));
  const within = (p: StatementDays) => confirmed.some((c) => c.from <= p.from && p.to <= c.to);
  return periods.some((p) => guessed(p) && !within(p)) ? 'unconfirmed' : 'partial';
}

/**
 * Every statement of every account the app knows of — pinned by the scan or
 * converted — by account, ordered by end: where the next statement of an
 * account looks for the balance it must open with.
 */
export function statementLinks(
  pliki: KsiegowaniePlik[],
  rows: BookingRow[],
  discardedPliki: ReadonlySet<number> = new Set(),
): Map<string, StatementLink[]> {
  const out = new Map<string, StatementLink[]>();
  const add = (facts: StatementFacts | null | undefined, discarded: boolean) => {
    if (!facts?.account || !facts.to) return;
    const list = out.get(facts.account);
    const link: StatementLink = { to: facts.to, closing: facts.closing, ...(discarded ? { discarded } : {}) };
    if (list) list.push(link);
    else out.set(facts.account, [link]);
  };
  for (const p of pliki) if (p.kind === 'statement' && p.status === 'ok') add(p.statementFacts, discardedPliki.has(p.id));
  for (const r of rows) if (r.entry.status === 'success' && !r.manual) add(r.entry.statementFacts, r.discarded);
  for (const list of out.values()) list.sort((a, b) => a.to.localeCompare(b.to));
  return out;
}

/** The statements of the account ending before `to`, latest first. */
export function previousStatements(
  links: Map<string, StatementLink[]>,
  facts: StatementFacts | null | undefined,
): StatementLink[] {
  if (!facts?.account || !facts.to) return [];
  const before = (links.get(facts.account) ?? []).filter((link) => link.to < facts.to!);
  return before.reverse();
}

/**
 * A conversion whose statement was never read — not on this computer, not in
 * the cloud — still has the name of the file it was made from. PKO BP names
 * its archive of daily reports after the range picked in the export form
 * (`Raporty_MT940_20261102_20261130.zip`), the same range the scan reads from
 * a pinned archive. Null for any other name.
 */
export function factsFromSourceName(inputPath: string | null | undefined): StatementFacts | null {
  const name = (inputPath ?? '').replace(/\\/g, '/').split('/').pop() ?? '';
  const range = pkoReportRange(name);
  return range
    ? { converter: 'pko_mt940', account: null, from: range.from, to: range.to, opening: null, closing: null, number: null }
    : null;
}

/** Facts that say anything — not the empty record of a file read without a header (`noStatementFacts`). */
function informative(facts: StatementFacts | null | undefined): StatementFacts | null {
  return facts && (facts.to || facts.from || facts.opening != null || facts.closing != null) ? facts : null;
}

/* ------------------------ Statements that overlap ------------------------ */

/** One of the two statements that share days, as the Pulpit names it. */
export interface OverlapSide extends StatementDays {
  fileName: string;
  /** The month the statement stands in — an overlap may run across the edge of two. */
  monthKey: string | null;
  /** Its pinned file, when the scan has it — two, when the same statement is pinned twice. */
  plikIds: number[];
  /** Every conversion of it; empty for a statement still waiting for one. */
  conversionIds: number[];
  /** Marked as posted in DOM already (any of its conversions, or by hand). */
  inDom: boolean;
  /** Pinned, with its only conversions discarded (see `discardedStatements`). */
  discarded: boolean;
}

/** Two statements of ONE account covering the same days — those operations would be posted twice. */
export interface StatementOverlap extends StatementDays {
  /** Same for every overlap of one account: its number, or `type:…` where only the type is known. */
  accountKey: string;
  /** The account's number, or null where only the account type is known. */
  account: string | null;
  /** The account type's name, when a pinned file or an output name says it. */
  accountType: string | null;
  /** The one that starts earlier. */
  first: OverlapSide;
  second: OverlapSide;
}

/**
 * The community's overlaps that have one of these files on either side — what
 * to warn about before booking them. A statement whose conversion was discarded
 * no longer shows as overlapping, but it can still be converted again: booking
 * that very statement warns all the same.
 */
export function overlapsOfFiles(
  group: Pick<AddressBookingGroup, 'overlaps' | 'discardedOverlaps'>,
  { plikIds = [], conversionIds = [] }: { plikIds?: number[]; conversionIds?: number[] },
): StatementOverlap[] {
  const has = (side: OverlapSide) =>
    side.plikIds.some((id) => plikIds.includes(id)) || side.conversionIds.some((id) => conversionIds.includes(id));
  return [
    ...group.overlaps.filter((o) => has(o.first) || has(o.second)),
    ...group.discardedOverlaps.filter((o) => (o.first.discarded && has(o.first)) || (o.second.discarded && has(o.second))),
  ];
}

/** One statement with everything made of it: a pinned file and its conversions, or a conversion on its own. */
interface StatementEntry {
  key: string;
  monthKey: string | null;
  plik: KsiegowaniePlik | null;
  rows: BookingRow[];
  facts: StatementFacts | null;
  discarded: boolean;
  days: StatementDays;
}

const accountDigits = (raw: string | null | undefined): string | null => {
  const digits = (raw ?? '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-26) : null;
};

const entryNames = (e: StatementEntry): string[] =>
  [e.plik?.fileName, e.plik?.originalName, ...e.rows.map((r) => r.entry.fileName)]
    .filter((n): n is string => !!n)
    .map((n) => n.toLowerCase());

const entryHashes = (e: StatementEntry): string[] =>
  [e.plik?.fileHash, ...e.rows.map((r) => r.entry.inputHash)].filter((h): h is string => !!h);

/** The account type's name as the output name carries it, after the address. */
function typeNameOf(e: StatementEntry): string | null {
  for (const r of e.rows) {
    const name = fileNameOf(r.entry.outputPath).replace(/_\d{8}_\d{6}.*$/, '');
    // The name the community had when the file was made comes first: it may have been renamed since.
    for (const nazwa of [r.entry.adresNazwa, r.adresNazwa]) {
      const prefix = nazwa ? `${sanitizeForFilename(nazwa)}_` : null;
      if (prefix && name.length > prefix.length && name.toLowerCase().startsWith(prefix.toLowerCase())) {
        return name.slice(prefix.length).replace(/_/g, ' ');
      }
    }
  }
  return null;
}

/**
 * Whether two entries are, or may well be, the SAME statement — converted
 * again, or downloaded again — which is a repeat and not an overlap. Where the
 * records cannot tell (an old conversion whose file was never read), the
 * answer is yes: a warning must rest on evidence.
 */
function maybeSameStatement(a: StatementEntry, b: StatementEntry): boolean {
  const hashesA = entryHashes(a);
  const hashesB = entryHashes(b);
  if (hashesA.some((h) => hashesB.includes(h))) return true;
  if (hashesA.length === 0 || hashesB.length === 0) {
    const names = entryNames(b);
    if (entryNames(a).some((n) => names.includes(n))) return true;
  }
  const conflict = (x: number | null | undefined, y: number | null | undefined) => x != null && y != null && x !== y;
  const balancesConflict = conflict(a.facts?.opening, b.facts?.opening) || conflict(a.facts?.closing, b.facts?.closing);
  if (a.days.from === b.days.from && a.days.to === b.days.to && !balancesConflict) return true;
  if (
    a.facts?.to && a.facts.to === b.facts?.to &&
    a.facts.opening != null && a.facts.opening === b.facts.opening &&
    a.facts.closing != null && a.facts.closing === b.facts.closing
  ) return true;
  // Known only by its operations, all of them within the other's days: most
  // likely that very statement, converted before its file was read.
  const within = (x: StatementDays, y: StatementDays) => y.from <= x.from && x.to <= y.to;
  return (!a.facts && !!b.facts && within(a.days, b.days)) || (!b.facts && !!a.facts && within(b.days, a.days));
}

/** The days two statements share, or null when they share none (or one merely carries on from the other). */
function sharedDays(a: StatementEntry, b: StatementEntry): StatementDays | null {
  const from = a.days.from > b.days.from ? a.days.from : b.days.from;
  const to = a.days.to < b.days.to ? a.days.to : b.days.to;
  if (from > to) return null;
  // Some banks date the opening balance with the previous statement's last day:
  // one shared day at the edge, and the balance carries on — no repeat.
  if (from === to) {
    const carriesOn = (x: StatementEntry, y: StatementEntry) =>
      x.days.to === from && y.days.from === from && x.facts?.closing != null && x.facts.closing === y.facts?.opening;
    if (carriesOn(a, b) || carriesOn(b, a)) return null;
  }
  return { from, to };
}

/**
 * The statements of each community that overlap — one running to the 18th, the
 * next starting on the 15th — keyed like the groups, for one month: at least
 * one side stands in it, the other may belong to the month beside it.
 *
 * Each account is judged on its own: Eksploatacja and Remontowe are separate
 * files with separate ranges, and both covering the 1st to the 30th is how it
 * should be. The account is the number the statement carries (else the one the
 * scan matched it to); an old record without a number takes the number its
 * account type stands for in this community, and with no way to tell it is
 * compared with nothing.
 *
 * Days come from `statementCoverage`. Where they are only the operations' they
 * are a part of the real period, so days shared by them are shared indeed.
 * A discarded duplicate is out — discarding one is how an overlap is resolved —
 * so the overlaps of a pinned statement discarded that way come separately, for
 * the warning before it is converted after all.
 */
function overlapsByCommunity(
  monthKey: string,
  pliki: KsiegowaniePlik[],
  rows: BookingRow[],
  linked: ReturnType<typeof linkConversions>,
  discardedPliki: ReadonlySet<number>,
  links: Map<string, StatementLink[]>,
  keyOfRow: (row: BookingRow) => string,
  keyOfPlik: (plik: KsiegowaniePlik) => string,
): Map<string, { active: StatementOverlap[]; discarded: StatementOverlap[] }> {
  const out = new Map<string, { active: StatementOverlap[]; discarded: StatementOverlap[] }>();
  const entries = new Map<string, StatementEntry[]>();
  const add = (e: Omit<StatementEntry, 'days'>, transactions: StatementDays | null) => {
    const days = statementCoverage(e.facts, transactions, previousStatements(links, e.facts));
    if (!days) return;
    const entry = { ...e, days: { from: days.from, to: days.to } };
    const bucket = entries.get(e.key);
    if (bucket) bucket.push(entry);
    else entries.set(e.key, [entry]);
  };
  const span = (from: string | null | undefined, to: string | null | undefined): StatementDays | null =>
    from && to ? { from: from.slice(0, 10), to: to.slice(0, 10) } : null;

  for (const p of pliki) {
    if (p.kind !== 'statement' || p.status !== 'ok') continue;
    const own = linked.allByPlik.get(p.id) ?? [];
    const facts =
      informative(p.statementFacts) ??
      own.map((r) => informative(r.entry.statementFacts)).find((f) => f) ??
      factsFromSourceName(p.originalName ?? p.fileName);
    const converted = own.find((r) => r.entry.periodFrom && r.entry.periodTo)?.entry;
    add(
      { key: keyOfPlik(p), monthKey: p.monthKey, plik: p, rows: own, facts, discarded: discardedPliki.has(p.id) },
      span(p.periodFrom, p.periodTo) ?? span(converted?.periodFrom, converted?.periodTo),
    );
  }
  for (const r of rows) {
    if (!r.isBooking || r.manual || linked.monthByHistoryId.has(r.entry.id)) continue;
    const facts = informative(r.entry.statementFacts) ?? factsFromSourceName(r.entry.inputPath);
    add(
      { key: keyOfRow(r), monthKey: r.monthKey ?? null, plik: null, rows: [r], facts, discarded: false },
      span(r.entry.periodFrom, r.entry.periodTo),
    );
  }

  for (const [key, list] of entries) {
    if (key === 'unassigned' || !list.some((e) => e.monthKey === monthKey)) continue;
    const ownNumber = (e: StatementEntry) => accountDigits(e.facts?.account) ?? accountDigits(e.plik?.accountNumber);
    // What an entry says about its account besides the number: the account
    // type (the pinned file's, the output name's) and the whole output name.
    // The type alone is a key; the whole name only leads to a number — with no
    // type in it, it says nothing about the account.
    const typesOf = (e: StatementEntry): string[] =>
      [e.plik?.accountTypeName, typeNameOf(e)]
        .filter((n): n is string => !!n)
        .map((n) => `type:${sanitizeForFilename(n).toLowerCase()}`);
    const hintsOf = (e: StatementEntry): string[] => {
      const row = e.rows.find((r) => !r.manual && r.entry.outputPath);
      return [...typesOf(e), ...(row ? [`name:${typeOfOutput(row)}`] : [])];
    };
    const numbersOfHint = new Map<string, Set<string>>();
    for (const e of list) {
      const number = ownNumber(e);
      if (!number) continue;
      for (const hint of hintsOf(e)) numbersOfHint.set(hint, (numbersOfHint.get(hint) ?? new Set()).add(number));
    }
    const byAccount = new Map<string, StatementEntry[]>();
    for (const e of list) {
      let account = ownNumber(e);
      if (!account) {
        const numbers = new Set(hintsOf(e).flatMap((hint) => [...(numbersOfHint.get(hint) ?? [])]));
        // Several numbers: no telling which of them this is.
        if (numbers.size > 1) continue;
        account = [...numbers][0] ?? typesOf(e)[0] ?? null;
        if (!account) continue;
      }
      const bucket = byAccount.get(account);
      if (bucket) bucket.push(e);
      else byAccount.set(account, [e]);
    }
    const found: StatementOverlap[] = [];
    for (const [account, own] of byAccount) {
      // One name for the account, whatever each output file was called at the time.
      const accountType =
        own.find((e) => e.plik?.accountTypeName)?.plik?.accountTypeName ?? own.map(typeNameOf).find((n) => n) ?? null;
      own.sort((a, b) => a.days.from.localeCompare(b.days.from) || a.days.to.localeCompare(b.days.to));
      for (let i = 0; i < own.length; i++) {
        for (let j = i + 1; j < own.length && own[j].days.from <= own[i].days.to; j++) {
          const [a, b] = [own[i], own[j]];
          if (a.monthKey !== monthKey && b.monthKey !== monthKey) continue;
          const days = sharedDays(a, b);
          if (!days || maybeSameStatement(a, b)) continue;
          const side = (e: StatementEntry): OverlapSide => ({
            ...e.days,
            fileName: e.plik?.fileName ?? e.rows[0].entry.fileName,
            monthKey: e.monthKey,
            plikIds: e.plik ? [e.plik.id] : [],
            conversionIds: e.rows.map((r) => r.entry.id),
            inDom: e.rows.some((r) => r.bookedInDom),
            discarded: e.discarded,
          });
          const [first, second] = [side(a), side(b)];
          // The same file converted twice makes two entries: one line for the
          // reader, every conversion of it marked.
          const sameSide = (x: OverlapSide, y: OverlapSide) =>
            x.fileName === y.fileName && x.from === y.from && x.to === y.to && x.monthKey === y.monthKey &&
            x.discarded === y.discarded;
          const known = found.find(
            (o) => o.accountKey === account && sameSide(o.first, first) && sameSide(o.second, second),
          );
          if (known) {
            for (const [into, more] of [[known.first, first], [known.second, second]]) {
              into.conversionIds = [...new Set([...into.conversionIds, ...more.conversionIds])];
              into.plikIds = [...new Set([...into.plikIds, ...more.plikIds])];
              into.inDom ||= more.inDom;
            }
            continue;
          }
          found.push({
            ...days,
            accountKey: account,
            account: account.startsWith('type:') ? null : account,
            accountType,
            first,
            second,
          });
        }
      }
    }
    const isDiscarded = (o: StatementOverlap) => o.first.discarded || o.second.discarded;
    if (found.length > 0) {
      out.set(key, { active: found.filter((o) => !isDiscarded(o)), discarded: found.filter(isDiscarded) });
    }
  }
  return out;
}

/* --------------------------- Per-address groups ------------------------- */

export type AddressBookingState = 'missing' | 'todo' | 'partial' | 'done';

export interface AddressBookingGroup {
  /** Null for a community that no longer exists (or was never resolved). */
  adresId: number | null;
  /** Stable key for React / selection, including the unattributed bucket. */
  key: string;
  nazwa: string;
  /** True for the "nieprzypisane" bucket — rows with no community at all. */
  unassigned: boolean;
  /** Every row of the selected month, newest first (bookings and errors). */
  rows: BookingRow[];
  /** Accounting files generated in the month. */
  generated: number;
  /** …of which already ticked as posted in DOM. */
  booked: number;
  /** …still waiting for the DOM tick. */
  todo: number;
  /** Failed conversions in the month — nothing was generated for these. */
  errors: number;
  state: AddressBookingState;
  /** Newest row in the month, for sorting and the "last activity" line. */
  lastAt: string | null;
  /** Newest booking in ANY month — the answer to "when was it last done?". */
  lastBookingEverAt: string | null;
  /** Banks of the month's rows (conversions and errors), by the name they were made with. */
  banks: string[];
  /** The community's bank — what the row's chip shows and the bank sort and sections use. */
  bank: CommunityBank;
  /**
   * Place in this month's priority queue — 1 for the first community to do, 2
   * for the next — or null when it is not flagged. The number is the place in
   * the order, not a stored value, so it never has gaps.
   */
  priorityRank: number | null;
  /** The priority row behind `priorityRank`, for editing and removing it. */
  priority: KsiegowaniePriorytet | null;
  /**
   * Marked "nieksięgowalna" for this month (nothing to post — the bank sent no
   * statement…); null when posted as usual. The mark wins: the community counts
   * only under the "Nieksięgowalne" tile, whatever its files.
   */
  nieksiegowalne: KsiegowanieNieksiegowalne | null;
  /** Every note on this community, newest first — open and resolved. */
  uwagi: KsiegowanieUwaga[];
  /** …of which still open: what the Converter warns about. */
  openUwagi: number;
  /** The month's statements pinned by the folder scan, with their state. */
  statements: PlikStatus[];
  /** The month's pinned PDFs. */
  pdfs: KsiegowaniePlik[];
  /** Pinned statements still waiting for a conversion — "Gotowe do zaksięgowania". */
  ready: number;
  /**
   * The PDF of each accounting file of the month, by conversion record id —
   * through its pinned statement, or matched directly when the file was made
   * from a statement the scan never pinned (converted from elsewhere).
   */
  pdfByConversionId: Map<number, KsiegowaniePlik>;
  /** Pinned statements and accounting files with no PDF beside them — "Bez PDF". */
  noPdf: number;
  /** Pinned files no converter could read (still unresolved) — part of `errors`. */
  fileErrors: KsiegowaniePlik[];
  /**
   * The days each accounting file's statement covers, by conversion record id —
   * read from the statement file's own header and balances (see
   * `statementCoverage`), else from its transactions. Files whose period is
   * unknown are absent.
   */
  periodByConversionId: Map<number, StatementCoverage>;
  /**
   * The month is posted in part: the files of some account do not cover it
   * (see `leavesMonthUncovered`) — "Niepełny miesiąc". False when nothing is
   * known about the days, so a community is never flagged on a guess.
   */
  partial: boolean;
  /** The files of the accounts that leave the month uncovered — the ones to mark. */
  partialConversionIds: Set<number>;
  /**
   * Some account seems to leave days out, but only by days read from its
   * operations — no statement file says what it covers (see
   * `accountMonthState`): "Okres niepotwierdzony", not "Niepełny miesiąc".
   */
  unconfirmed: boolean;
  /** The files of those accounts. */
  unconfirmedConversionIds: Set<number>;
  /**
   * Statements of one account that share days, at least one of them of this
   * month (see `overlapsByCommunity`) — "Nakładające się wyciągi".
   */
  overlaps: StatementOverlap[];
  /** …and those of a pinned statement whose conversion was discarded: not shown, only warned about before booking it (`overlapsOfFiles`). */
  discardedOverlaps: StatementOverlap[];
}

/**
 * The bank a community banks with, as the Pulpit names, sorts and groups it.
 *
 * Read from the address first: `Adres.bankId` is set by hand and is what the
 * Converter itself trusts. A community without one takes the banks of its files
 * — the month's pinned statements and conversions, or, in a month with none
 * yet, the bank of its newest conversion of any month. Nothing is guessed from
 * account numbers.
 */
export interface CommunityBank {
  /** One bank, several (accounts in more than one bank), or none known. */
  kind: 'bank' | 'multi' | 'none';
  /** The section key: `bank:<normalised name>`, `multi` or `none`. */
  key: string;
  /** The bank names, sorted — one for `bank`, two or more for `multi`. */
  names: string[];
  /** Where it was read from: the address's own bank, or its files. Null when none. */
  source: 'adres' | 'files' | null;
}

const NO_BANK: CommunityBank = { kind: 'none', key: 'none', names: [], source: null };

/** Names → the community's bank; duplicates (case, spacing) count once. */
export function communityBankOf(
  names: (string | null | undefined)[],
  source: 'adres' | 'files',
  locale = 'pl',
): CommunityBank {
  const byKey = new Map<string, string>();
  for (const raw of names) {
    const name = raw?.trim();
    if (!name) continue;
    const key = normalizeName(name);
    if (!byKey.has(key)) byKey.set(key, name);
  }
  const unique = [...byKey.values()].sort((a, b) => a.localeCompare(b, locale));
  if (unique.length === 0) return NO_BANK;
  if (unique.length === 1) return { kind: 'bank', key: `bank:${normalizeName(unique[0])}`, names: unique, source };
  return { kind: 'multi', key: 'multi', names: unique, source };
}

/** Bank order: by name, then "several banks", then "no bank". */
export function compareCommunityBanks(a: CommunityBank, b: CommunityBank, locale: string): number {
  const rank = { bank: 0, multi: 1, none: 2 } as const;
  if (a.kind !== b.kind) return rank[a.kind] - rank[b.kind];
  return a.names.join(', ').localeCompare(b.names.join(', '), locale);
}

/* -------------------------- Sections of the list -------------------------- */

/** How the Pulpit cuts its list: not at all, one section per bank, or per status. */
export type BookingGrouping = 'none' | 'bank' | 'status';

/**
 * A status section — the community's next step, in the dashboard's own words:
 * - `todo` "Oczekujące na DOM" (the tile of that name): an accounting file
 *   waits for its DOM tick;
 * - `ready` "Do zaksięgowania" (the tile "Gotowe do zaksięgowania"): a pinned
 *   statement waits for its conversion;
 * - `missing` "Niezaksięgowane" (the tile of that name): no accounting file and
 *   no statement waiting;
 * - `done` "Zaksięgowane": every file ticked in DOM, nothing waiting;
 * - `excluded` "Nieksięgowalne": marked as having nothing to post this month —
 *   the mark wins over the files, as it does in the tiles.
 * A community with both a file for DOM and a statement to convert is `todo`:
 * the work already half done comes first.
 */
export type StatusSection = 'todo' | 'ready' | 'missing' | 'done' | 'excluded';

export function statusSectionOf(group: AddressBookingGroup): StatusSection {
  if (group.nieksiegowalne) return 'excluded';
  if (group.state === 'todo' || group.state === 'partial') return 'todo';
  if (group.ready > 0) return 'ready';
  if (group.state === 'done') return 'done';
  return 'missing';
}

export type BookingSection =
  | { grouping: 'bank'; key: string; bank: CommunityBank }
  | { grouping: 'status'; key: string; status: StatusSection };

export function sectionOf(group: AddressBookingGroup, grouping: 'bank' | 'status'): BookingSection {
  if (grouping === 'bank') return { grouping, key: group.bank.key, bank: group.bank };
  const status = statusSectionOf(group);
  return { grouping, key: `status:${status}`, status };
}

const STATUS_ORDER: Record<StatusSection, number> = { todo: 0, ready: 1, missing: 2, done: 3, excluded: 4 };

/** Section order: banks by name (then several, then none); statuses as the work goes. */
export function compareSections(a: BookingSection, b: BookingSection, locale: string): number {
  if (a.grouping === 'bank' && b.grouping === 'bank') return compareCommunityBanks(a.bank, b.bank, locale);
  if (a.grouping === 'status' && b.grouping === 'status') return STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
  return 0;
}

/**
 * The list cut into sections: sections in their order (see `compareSections`),
 * the rows inside each in the order they came in — so the chosen sort, or the
 * order the list is being held in, still decides within a section.
 * `sectionFor` lets the caller hold a row in the section it was settled in.
 */
export function arrangeBySection(
  groups: AddressBookingGroup[],
  locale: string,
  sectionFor: (g: AddressBookingGroup) => BookingSection,
): AddressBookingGroup[] {
  const sections = new Map<string, { section: BookingSection; groups: AddressBookingGroup[] }>();
  for (const g of groups) {
    const section = sectionFor(g);
    const bucket = sections.get(section.key);
    if (bucket) bucket.groups.push(g);
    else sections.set(section.key, { section, groups: [g] });
  }
  return [...sections.values()]
    .sort((a, b) => compareSections(a.section, b.section, locale))
    .flatMap((s) => s.groups);
}

/**
 * The bank filter: `all`, `multi` (several banks), `none` (no bank known) or
 * `bank:<normalised name>` — a community with several banks counts under each.
 * The "Nieprzypisane" bucket is no community: only `all` shows it, as
 * `banksOnList` offers `none` for real communities only.
 */
export function matchesBankFilter(group: AddressBookingGroup, filter: string): boolean {
  if (filter === 'all') return true;
  if (group.unassigned) return false;
  if (filter === 'multi' || filter === 'none') return group.bank.kind === filter;
  return group.bank.names.some((name) => `bank:${normalizeName(name)}` === filter);
}

/**
 * The "Z notatkami" filter: the community has a note on the Pulpit — an open
 * note (`uwaga`) or a written note on this month's priority. A resolved note is
 * history and does not count; a "nieksięgowalna" community keeps its notes, so
 * it counts too.
 */
export function hasCommunityNotes(group: AddressBookingGroup): boolean {
  return group.openUwagi > 0 || (group.priority?.notatka ?? '').trim().length > 0;
}

/** The banks the list's communities bank with — the bank filter's choices. */
export function banksOnList(
  groups: AddressBookingGroup[],
  locale: string,
): { banks: { key: string; name: string }[]; multi: boolean; none: boolean } {
  const byKey = new Map<string, string>();
  for (const g of groups) {
    for (const name of g.bank.names) {
      const key = `bank:${normalizeName(name)}`;
      if (!byKey.has(key)) byKey.set(key, name);
    }
  }
  return {
    banks: [...byKey].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name, locale)),
    multi: groups.some((g) => g.bank.kind === 'multi'),
    none: groups.some((g) => g.bank.kind === 'none' && !g.unassigned),
  };
}

export interface BookingTotals {
  /** Rows on the list: every community, plus the catch-all bucket when present. */
  rows: number;
  /**
   * The month's denominator: every community on the list. That is the address
   * book, plus any community that has work this month but has since been
   * removed from the book — its work is real and still shown, so counting it
   * keeps `dom` a subset of this and the progress bar inside 100%. Communities
   * marked "nieksięgowalna" for the month are left out — of this and of every
   * community count below — and counted in `excluded` alone.
   */
  addresses: number;
  /** Communities marked "nieksięgowalna" for the month. */
  excluded: number;
  /** Communities with no accounting file at all this month. */
  unbooked: number;
  /** Communities whose file is generated but not (fully) ticked in DOM. */
  waiting: number;
  /** Communities whose every file is ticked in DOM. */
  dom: number;
  /** Communities with a failed conversion this month (nothing was generated). */
  withErrors: number;
  /** Accounting files generated this month. */
  generated: number;
  /** …of which ticked in DOM. */
  booked: number;
  /** …still waiting for the tick. */
  todo: number;
  /** Failed conversions this month. */
  errors: number;
  /** Communities with a pinned statement still to convert. */
  ready: number;
  /** Communities with no pinned statement and no accounting file. */
  noFiles: number;
  /** Communities with a pinned statement that has no PDF. */
  noPdf: number;
  /**
   * Share of the communities that are fully posted in DOM (0–100).
   *
   * Communities, not files — the same unit as the tiles and the list beside it.
   * Measured against files it read "37 files, 12 posted", which answered a
   * question nobody asked: the 37 was however many statements happened to be
   * converted, so the denominator moved every time work was done and the bar
   * could sit at 100% while half the communities had nothing at all. Against
   * the address book the bar means "how much of the month is behind us", and it
   * only reaches 100% when every community is actually done.
   */
  domPercent: number;
}

function newestFirst(list: KsiegowanieUwaga[]): KsiegowanieUwaga[] {
  return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id);
}

function stateOf(generated: number, booked: number): AddressBookingState {
  if (generated === 0) return 'missing';
  if (booked >= generated) return 'done';
  if (booked > 0) return 'partial';
  return 'todo';
}

/**
 * One group per community — every address in the book, so "what's still
 * missing this month" is answerable, plus a bucket for rows that couldn't be
 * attributed to any community.
 */
export function groupByAddress(
  rows: BookingRow[],
  adresy: Adres[],
  monthKey: string,
  priorities: KsiegowaniePriorytet[] = [],
  uwagi: KsiegowanieUwaga[] = [],
  pliki: KsiegowaniePlik[] = [],
  banks: Bank[] = [],
  nieksiegowalne: KsiegowanieNieksiegowalne[] = [],
): { groups: AddressBookingGroup[]; totals: BookingTotals } {
  const inMonth = new Map<string, BookingRow[]>();
  const lastBookingEver = new Map<string, string>();
  /** The bank of each community's newest conversion, any month — the last fallback. */
  const lastBankEver = new Map<string, { at: string; name: string }>();
  const unassignedRows: BookingRow[] = [];

  const keyOf = (row: BookingRow): string =>
    row.adresId != null ? `id:${row.adresId}` : row.adresNazwa ? `name:${row.adresNazwa}` : 'unassigned';

  for (const row of rows) {
    const key = keyOf(row);
    if (row.isBooking) {
      const best = lastBookingEver.get(key);
      if (!best || row.entry.convertedAt > best) lastBookingEver.set(key, row.entry.convertedAt);
    }
    if (row.entry.bankName) {
      const last = lastBankEver.get(key);
      if (!last || row.entry.convertedAt > last.at) {
        lastBankEver.set(key, { at: row.entry.convertedAt, name: row.entry.bankName });
      }
    }
    if (row.monthKey !== monthKey) continue;
    if (key === 'unassigned') {
      unassignedRows.push(row);
      continue;
    }
    const bucket = inMonth.get(key);
    if (bucket) bucket.push(row);
    else inMonth.set(key, [row]);
  }

  // Priorities of THIS month and every note, each under the key of its row.
  const refIndex = buildAdresIndex(adresy);
  const priorityByKey = new Map<string, KsiegowaniePriorytet>();
  for (const p of priorities) {
    if (p.monthKey !== monthKey) continue;
    const key = groupKeyOfAdresRef(p, refIndex);
    // Unique per community and month in the table; keep the first if not.
    if (!priorityByKey.has(key)) priorityByKey.set(key, p);
  }
  // This month's "nieksięgowalna" marks, the same way.
  const excludedByKey = new Map<string, KsiegowanieNieksiegowalne>();
  for (const n of nieksiegowalne) {
    if (n.monthKey !== monthKey) continue;
    const key = groupKeyOfAdresRef(n, refIndex);
    if (!excludedByKey.has(key)) excludedByKey.set(key, n);
  }
  const uwagiByKey = new Map<string, KsiegowanieUwaga[]>();
  for (const u of uwagi) {
    const key = groupKeyOfAdresRef(u, refIndex);
    const bucket = uwagiByKey.get(key);
    if (bucket) bucket.push(u);
    else uwagiByKey.set(key, [u]);
  }
  const accountsById = new Map(adresy.map((a) => [a.id, (a.accountNumbers ?? []).length]));
  // The banks table names a bank as it is called today; a file carries the
  // name it had then. A statement knows its bank's id, so it takes today's name.
  const bankNameById = new Map(banks.map((b) => [b.id, b.name]));
  const bankIdByAdres = new Map(adresy.map((a) => [a.id, a.bankId ?? null]));
  const bankOfGroup = (
    key: string,
    adresId: number | null,
    groupRows: BookingRow[],
    statements: KsiegowaniePlik[],
  ): CommunityBank => {
    const ownId = adresId != null ? bankIdByAdres.get(adresId) : null;
    const own = ownId != null ? bankNameById.get(ownId) : undefined;
    if (own) return communityBankOf([own], 'adres');
    const fromFiles = communityBankOf(
      [
        ...statements.map((p) => (p.bankId != null ? bankNameById.get(p.bankId) : undefined) ?? p.bankName),
        ...groupRows.map((r) => r.entry.bankName),
      ],
      'files',
    );
    if (fromFiles.kind !== 'none') return fromFiles;
    return communityBankOf([lastBankEver.get(key)?.name], 'files');
  };
  // Every pinned statement's conversion (any month), and the month's files
  // under the key of their community's row.
  const linkedConversions = linkConversions(pliki, rows);
  const { byPlik: conversions, allByPlik: allConversions } = linkedConversions;
  // Every statement's end and closing balance, by account — the chain each
  // month's statements are checked against.
  const discardedPliki = discardedStatements(pliki, rows, allConversions);
  const links = statementLinks(pliki, rows, discardedPliki);
  const overlaps = overlapsByCommunity(monthKey, pliki, rows, linkedConversions, discardedPliki, links, keyOf, (p) =>
    groupKeyOfAdresRef(p, refIndex),
  );
  const plikiByKey = new Map<string, KsiegowaniePlik[]>();
  for (const p of pliki) {
    if (p.monthKey !== monthKey) continue;
    const key = groupKeyOfAdresRef(p, refIndex);
    const bucket = plikiByKey.get(key);
    if (bucket) bucket.push(p);
    else plikiByKey.set(key, [p]);
  }

  const groups: AddressBookingGroup[] = [];
  const seen = new Set<string>();

  const build = (
    key: string,
    adresId: number | null,
    nazwa: string,
    groupRows: BookingRow[],
    unassigned = false,
  ): AddressBookingGroup => {
    const sorted = [...groupRows].sort(
      (a, b) => new Date(b.entry.convertedAt).getTime() - new Date(a.entry.convertedAt).getTime(),
    );
    const bookings = sorted.filter((r) => r.isBooking);
    const booked = bookings.filter((r) => r.bookedInDom).length;
    // A failed attempt stops needing attention once the community has a file for
    // the month (generated, or already ticked in DOM): the retry worked, so the
    // old error is history. The rows stay in `rows`; only the alarm goes.
    const conversionErrors =
      bookings.length > 0
        ? 0
        : sorted.filter((r) => r.entry.status === 'error' && !r.bookedInDom).length;

    // Files pinned by the scan. An unreadable statement stops being an error the
    // same way: once a good statement of the same account is pinned too.
    const groupPliki = unassigned ? [] : plikiByKey.get(key) ?? [];
    const pdfs = groupPliki.filter((p) => p.kind === 'pdf' && p.status === 'ok');
    const statements: PlikStatus[] = groupPliki
      .filter((p) => p.kind === 'statement' && p.status === 'ok')
      .sort((a, b) => (a.periodFrom ?? '').localeCompare(b.periodFrom ?? '') || a.id - b.id)
      .map((plik) => ({
        plik,
        conversion: conversions.get(plik.id) ?? null,
        conversions: allConversions.get(plik.id) ?? [],
        pdf: pdfForStatement(plik, pdfs),
      }));
    const accountCount = adresId != null ? (accountsById.get(adresId) ?? 0) : 0;
    const pdfByConversionId = pdfsOfConversions(statements, bookings, pdfs, accountCount === 1);
    // Accounting files with no PDF, among those not made from a pinned
    // statement (those are counted through the statement itself).
    const linked = new Set(statements.map((s) => s.conversion?.entry.id).filter((id): id is number => id != null));
    const bookingsWithoutPdf = bookings.filter(
      (r) => !linked.has(r.entry.id) && !pdfByConversionId.has(r.entry.id),
    ).length;
    const goodAccounts = new Set(statements.map((s) => s.plik.accountNumber));
    const fileErrors = groupPliki.filter(
      (p) => p.status === 'error' && !goodAccounts.has(p.accountNumber),
    );
    const errors = conversionErrors + fileErrors.length;

    // The days each file covers. Its transactions' first and last day and the
    // file's own header come from its record, else from the statement it was
    // made from (an older record the source file could not be read for).
    const transactionDays = new Map<number, StatementDays>();
    const pinnedFacts = new Map<number, StatementFacts>();
    for (const s of statements) {
      for (const r of s.conversions) {
        if (s.plik.periodFrom && s.plik.periodTo) {
          transactionDays.set(r.entry.id, { from: s.plik.periodFrom, to: s.plik.periodTo });
        }
        if (s.plik.statementFacts) pinnedFacts.set(r.entry.id, s.plik.statementFacts);
      }
    }
    const periodByConversionId = new Map<number, StatementCoverage>();
    const accountByConversionId = new Map<number, string>();
    for (const r of bookings) {
      if (r.entry.periodFrom && r.entry.periodTo) {
        transactionDays.set(r.entry.id, { from: r.entry.periodFrom, to: r.entry.periodTo });
      }
      // The pinned statement's facts first: the scan read them under the name the
      // bank gave the file (PKO BP's daily reports carry their range in it),
      // before the file was renamed after its community. A file read nowhere:
      // the range PKO BP put in the name of its archive.
      const facts =
        informative(pinnedFacts.get(r.entry.id)) ??
        informative(r.entry.statementFacts) ??
        (r.manual ? null : factsFromSourceName(r.entry.inputPath));
      const coverage = statementCoverage(facts, transactionDays.get(r.entry.id) ?? null, previousStatements(links, facts));
      if (coverage) periodByConversionId.set(r.entry.id, coverage);
      if (facts?.account) accountByConversionId.set(r.entry.id, facts.account);
    }
    // Per account: two statements of one account may cover the month between
    // them, two accounts never do. The account is the number the statement
    // itself carries; the type in the file's name ("…_Eksploatacja_…") stands in
    // only for a file read without it — that name changed over time
    // ("Eksploatacja_2" then "Eksploatacja" for one account), so a type already
    // seen with a number takes that number.
    const accountOfType = new Map<string, string>();
    for (const r of bookings) {
      const account = accountByConversionId.get(r.entry.id);
      if (account && !accountOfType.has(typeOfOutput(r))) accountOfType.set(typeOfOutput(r), account);
    }
    const postedByAccount = new Map<string, BookingRow[]>();
    for (const r of bookings) {
      if (r.manual || !periodByConversionId.has(r.entry.id)) continue;
      const type = typeOfOutput(r);
      const account = accountByConversionId.get(r.entry.id) ?? accountOfType.get(type) ?? `type:${type}`;
      const bucket = postedByAccount.get(account);
      if (bucket) bucket.push(r);
      else postedByAccount.set(account, [r]);
    }
    const partialConversionIds = new Set<number>();
    const unconfirmedConversionIds = new Set<number>();
    for (const accountRows of postedByAccount.values()) {
      const days = accountRows.map((r) => periodByConversionId.get(r.entry.id)!);
      const state = accountMonthState(monthKey, days);
      if (state === 'full') continue;
      const marked = state === 'partial' ? partialConversionIds : unconfirmedConversionIds;
      for (const r of accountRows) marked.add(r.entry.id);
    }
    return {
      adresId,
      key,
      nazwa,
      unassigned,
      rows: sorted,
      generated: bookings.length,
      booked,
      todo: bookings.length - booked,
      errors,
      state: stateOf(bookings.length, booked),
      lastAt: sorted[0]?.entry.convertedAt ?? null,
      lastBookingEverAt: lastBookingEver.get(key) ?? null,
      banks: [...new Set(sorted.map((r) => r.entry.bankName).filter(Boolean))],
      // The catch-all bucket is no community, so it has no bank: in the bank
      // sort and in the bank sections it goes last, with "Bez banku".
      bank: unassigned ? NO_BANK : bankOfGroup(key, adresId, sorted, statements.map((s) => s.plik)),
      // The rank is settled for the whole list below, once every group exists.
      priorityRank: null,
      priority: unassigned ? null : priorityByKey.get(key) ?? null,
      nieksiegowalne: unassigned ? null : excludedByKey.get(key) ?? null,
      uwagi: unassigned ? [] : newestFirst(uwagiByKey.get(key) ?? []),
      openUwagi: unassigned ? 0 : (uwagiByKey.get(key) ?? []).filter((u) => !u.resolvedAt).length,
      statements,
      pdfs,
      ready: statements.filter((s) => !s.conversion).length,
      pdfByConversionId,
      noPdf: statements.filter((s) => !s.pdf).length + bookingsWithoutPdf,
      fileErrors,
      periodByConversionId,
      partial: partialConversionIds.size > 0,
      partialConversionIds,
      unconfirmed: unconfirmedConversionIds.size > 0,
      unconfirmedConversionIds,
      overlaps: unassigned ? [] : overlaps.get(key)?.active ?? [],
      discardedOverlaps: unassigned ? [] : overlaps.get(key)?.discarded ?? [],
    };
  };

  for (const adres of adresy) {
    const key = `id:${adres.id}`;
    seen.add(key);
    groups.push(build(key, adres.id, adres.nazwa, inMonth.get(key) ?? []));
  }

  // Rows naming a community that is no longer in the address book.
  for (const [key, groupRows] of inMonth) {
    if (seen.has(key)) continue;
    seen.add(key);
    groups.push(build(key, null, groupRows[0]?.adresNazwa ?? key, groupRows));
  }

  // Files pinned to such a community, with no conversion this month.
  for (const [key, groupPliki] of plikiByKey) {
    if (seen.has(key)) continue;
    groups.push(build(key, null, groupPliki[0]?.adresNazwa ?? key, []));
  }

  if (unassignedRows.length > 0) {
    groups.push(build('unassigned', null, '', unassignedRows, true));
  }

  // The queue's numbers: a priority's place among the ones that landed on a row
  // — so a flag on a community that has since been deleted does not leave a hole
  // in "1, 2, 4".
  groups
    .filter((g) => g.priority)
    .sort(
      (a, b) => a.priority!.position - b.priority!.position || a.priority!.id - b.priority!.id,
    )
    .forEach((g, i) => {
      g.priorityRank = i + 1;
    });

  // Communities are the unit of this screen: that is what the list shows, what a
  // filter selects, what the tiles count and what the progress bar measures. The
  // file counters (`generated`, `booked`, `todo`, `errors`) stay as they are —
  // they are the volume of work behind those communities, named as files
  // wherever they are shown. The catch-all bucket is a row, not a community, so
  // it never inflates the community counters, but its files are real accounting
  // files and do count as such.
  //
  // A community marked "nieksięgowalna" leaves every community count and the
  // progress bar: it has nothing to post this month, so it must not stand among
  // the work still to do, nor keep the bar from 100%. It counts in `excluded`
  // alone — the tile that lists it. (Its files, if any came anyway, stay in the
  // file counters: they are real files.)
  const listed = groups.filter((g) => !g.unassigned);
  const communities = listed.filter((g) => !g.nieksiegowalne);
  const generated = groups.reduce((sum, g) => sum + g.generated, 0);
  const booked = groups.reduce((sum, g) => sum + g.booked, 0);

  const totals: BookingTotals = {
    rows: groups.length,
    addresses: communities.length,
    excluded: listed.length - communities.length,
    unbooked: communities.filter((g) => g.state === 'missing').length,
    waiting: communities.filter((g) => g.todo > 0).length,
    dom: communities.filter((g) => g.state === 'done').length,
    withErrors: communities.filter((g) => g.errors > 0).length,
    generated,
    booked,
    todo: generated - booked,
    errors: groups.reduce((sum, g) => sum + g.errors, 0),
    ready: communities.filter((g) => g.ready > 0).length,
    noFiles: communities.filter((g) => g.statements.length === 0 && g.generated === 0).length,
    noPdf: communities.filter((g) => g.noPdf > 0).length,
    domPercent:
      communities.length === 0
        ? 0
        : Math.round((communities.filter((g) => g.state === 'done').length / communities.length) * 100),
  };

  return { groups, totals };
}

/* -------------------------------- Filters ------------------------------- */

/**
 * The four questions the dashboard is for, plus "everything":
 *   unbooked — no accounting file this month, so nothing to post yet,
 *   waiting  — the file exists and is not (fully) ticked in DOM,
 *   dom      — every file of the community is ticked,
 *   errors   — a conversion failed (or a pinned statement is unreadable), so
 *              no file was produced at all.
 * And three about the files the folder scan pinned:
 *   ready    — a statement is pinned and waits to be converted,
 *   nofiles  — no statement pinned and nothing converted: the bank's file has
 *              not turned up yet,
 *   nopdf    — a pinned statement has no PDF beside it.
 */
export type BookingFilter =
  | 'all'
  | 'unbooked'
  | 'waiting'
  | 'dom'
  | 'errors'
  | 'ready'
  | 'nofiles'
  | 'nopdf'
  | 'excluded';

/**
 * The dashboard's filter tiles, left to right, until the person arranges them:
 * the whole month, then the work in the order it is done, then the problems.
 */
export const DEFAULT_BOOKING_TILE_ORDER: readonly BookingFilter[] = [
  'all',
  'unbooked',
  'ready',
  'waiting',
  'dom',
  'nofiles',
  'nopdf',
  'errors',
  'excluded',
];

/**
 * A saved tile order made whole: unknown ids dropped, tiles the save predates
 * appended in their default place in the order.
 */
export function resolveBookingTileOrder(saved: readonly string[] | null | undefined): BookingFilter[] {
  const known = new Set<string>(DEFAULT_BOOKING_TILE_ORDER);
  const kept = (saved ?? []).filter(
    (id, i, all): id is BookingFilter => known.has(id) && all.indexOf(id) === i,
  );
  const missing = DEFAULT_BOOKING_TILE_ORDER.filter((id) => !kept.includes(id));
  return [...kept, ...missing];
}

export function matchesBookingFilter(group: AddressBookingGroup, filter: BookingFilter): boolean {
  // A "nieksięgowalna" community is under its own tile only (and "Wszystkie") —
  // the same rule as the counts in `groupByAddress`.
  if (group.nieksiegowalne) return filter === 'all' || filter === 'excluded';
  switch (filter) {
    case 'excluded':
      return false;
    case 'unbooked':
      return group.state === 'missing' && !group.unassigned;
    case 'waiting':
      return group.todo > 0;
    case 'dom':
      return group.generated > 0 && group.state === 'done';
    case 'errors':
      return group.errors > 0;
    case 'ready':
      return group.ready > 0;
    case 'nofiles':
      return !group.unassigned && group.statements.length === 0 && group.generated === 0;
    case 'nopdf':
      return group.noPdf > 0;
    case 'all':
    default:
      return true;
  }
}

/** Free-text search over the community and everything under it. */
export function matchesBookingSearch(group: AddressBookingGroup, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    group.nazwa,
    ...group.banks,
    ...group.bank.names,
    ...group.uwagi.map((u) => u.tresc),
    group.priority?.notatka ?? '',
    ...group.rows.map((r) => `${r.entry.fileName} ${r.entry.converterName} ${r.entry.outputPath}`),
    ...group.statements.map((s) => `${s.plik.fileName} ${s.plik.relPath}`),
    ...group.pdfs.map((p) => `${p.fileName} ${p.originalName ?? ''}`),
  ]
    .join(' ')
    .toLowerCase();
  return q.split(/\s+/).every((term) => haystack.includes(term));
}

export type BookingSort = 'todo-first' | 'name' | 'recent' | 'bank';

/** Comparators kept here so the list order is part of the tested logic. */
export function sortGroups(groups: AddressBookingGroup[], sort: BookingSort, locale: string): AddressBookingGroup[] {
  const byName = (a: AddressBookingGroup, b: AddressBookingGroup) => {
    if (a.unassigned !== b.unassigned) return a.unassigned ? 1 : -1;
    return a.nazwa.localeCompare(b.nazwa, locale);
  };
  const rank: Record<AddressBookingState, number> = { todo: 0, partial: 1, missing: 2, done: 3 };
  const copy = [...groups];
  if (sort === 'name') return copy.sort(byName);
  if (sort === 'bank') {
    // The catch-all bucket is no community: last, whatever its files' bank.
    return copy.sort((a, b) => {
      if (a.unassigned !== b.unassigned) return a.unassigned ? 1 : -1;
      return compareCommunityBanks(a.bank, b.bank, locale) || byName(a, b);
    });
  }
  if (sort === 'recent') {
    return copy.sort((a, b) => {
      const at = a.lastAt ? new Date(a.lastAt).getTime() : 0;
      const bt = b.lastAt ? new Date(b.lastAt).getTime() : 0;
      return bt - at || byName(a, b);
    });
  }
  // A "nieksięgowalna" community has nothing to do this month: below them all.
  const rankOf = (g: AddressBookingGroup) => (g.nieksiegowalne ? 4 : rank[g.state]);
  const failed = (g: AddressBookingGroup) => g.errors > 0 && !g.nieksiegowalne;
  return copy.sort((a, b) => {
    // Errors bubble to the very top: they mean nothing was generated at all.
    if (failed(a) !== failed(b)) return failed(a) ? -1 : 1;
    if (rankOf(a) !== rankOf(b)) return rankOf(a) - rankOf(b);
    return byName(a, b);
  });
}

/**
 * Nothing left to do for the community this month: it has accounting files,
 * every one is ticked in DOM, no pinned statement waits for a conversion and
 * nothing failed. A priority on such a row has done its job — the dashboard
 * takes it off when a row turns finished (see the Pulpit).
 */
export function isBookingFinished(group: AddressBookingGroup): boolean {
  return !group.unassigned && group.state === 'done' && group.ready === 0 && group.errors === 0;
}

/**
 * Stick the priority queue on top of whatever order the list already has.
 *
 * Not a sort of its own: the chosen sort (and the order the list is being held
 * in) decides everything below the queue, and the queue — in its own order, 1st,
 * 2nd, 3rd… — sits above it. Applying it AFTER the held order is what lets a
 * flag pull a row to the top without re-sorting the rest of the list, and lets
 * an unflagged row fall back to the place it was held in.
 */
export function pinPriorities(groups: AddressBookingGroup[]): AddressBookingGroup[] {
  const queue = groups
    .filter((g) => g.priorityRank !== null)
    .sort((a, b) => a.priorityRank! - b.priorityRank!);
  if (queue.length === 0) return groups;
  return [...queue, ...groups.filter((g) => g.priorityRank === null)];
}
