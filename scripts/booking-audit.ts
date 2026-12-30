/**
 * Daily audit of the bookings: what the office converted since the last audit, laid
 * out so that a reviewer only has to judge the rows worth judging.
 *
 *   npx tsx scripts/booking-audit.ts                     # everything new since the last closed audit
 *   npx tsx scripts/booking-audit.ts --from 2026-12-17   # from a date instead (first run, a repeat)
 *   npx tsx scripts/booking-audit.ts --done              # closes the last audit: the next one starts after it
 *
 * For every new conversion the real converter is run again on the archived statement,
 * with today's rules and without AI, and every payment is put next to
 *  - where the accounting file booked it,
 *  - what the user answered in acceptance (the "USER REVIEW SUMMARY" of the preview file),
 *  - where the same payer was booked in earlier conversions of the community,
 *  - what the title itself says: an apartment, or the contractor's account inside an invoice number.
 * Payers with more than one apartment get a section of their own.
 * Rules and contractors are compared with the snapshot of the last closed audit: a rule
 * carries neither its author nor its creation date.
 *
 * Reads only: the single POSTs are signing in and signing out. It signs in with its own
 * session (password in the macOS Keychain, item `filefunky-audyt`) and closes that one
 * session only (`scope=local`), so the desktop app stays signed in.
 *
 * Nothing it writes goes into the repo, which is public: reports, snapshots and the
 * booked rows it remembers hold real office data and stay in AUDIT_DIR (default
 * ~/Library/Application Support/filefunky-audyt).
 */
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as zlib from 'zlib';
import * as iconv from 'iconv-lite';
import { activeContractors } from '../src/shared/contractor-matcher';
import { mappingPhrases, mappingTargets, sanitizeApartmentMappings } from '../src/shared/apartment-mapping';
import { ARCHIWUM_BUCKET, kluczSciezki, kluczSkanu } from '../src/shared/archiwum';
import { readFileWithEncoding, readStatementText } from '../src/shared/encoding';
import { accountingOutputPath, podgladOutputPath } from '../src/shared/outputPaths';
import { ruleWarnings } from '../src/shared/rule-quality';
import type { Adres, ApartmentMapping, Kontrahent } from '../src/shared/types';
import { SantanderXmlConverter } from '../src/converters/santander-xml';
import { PKOBPMT940Converter } from '../src/converters/pko-mt940';
import { BnpXmlConverter } from '../src/converters/bnp-xml';
import { BosXmlConverter } from '../src/converters/bos-xml';
import { AliorConverter } from '../src/converters/alior';
import { PKOBiznesConverter } from '../src/converters/pko-biznes';
import { PKOSAConverter } from '../src/converters/pko-sa';
import { INGConverter } from '../src/converters/ing';
import { PocztowyConverter } from '../src/converters/pocztowy';
import { SUPABASE_URL, headers, signIn, signOut, type Session } from './booking-audit-session';

const AUDIT_DIR = process.env.AUDIT_DIR ?? path.join(os.homedir(), 'Library', 'Application Support', 'filefunky-audyt');
const ROWS_DIR = path.join(AUDIT_DIR, 'wiersze');
const REPORTS_DIR = path.join(AUDIT_DIR, 'raporty');
const STATE_FILE = path.join(AUDIT_DIR, 'stan.json');
const PENDING_FILE = path.join(AUDIT_DIR, 'stan-do-zatwierdzenia.json');
/** A conversion whose files have not reached the cloud is tried again on this many audits. */
const MAX_TRIES = 3;

// ── Production, read-only ──────────────────────────────────────────────────

async function select<T>(table: string, query: string, { jwt }: Session): Promise<T[]> {
  const out: T[] = [];
  // PostgREST caps a response (1000 rows by default); page until a short page.
  for (let from = 0; ; from += 1000) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, {
      headers: { ...headers(jwt), Range: `${from}-${from + 999}`, 'Range-Unit': 'items' },
    });
    if (!res.ok) throw new Error(`${table}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    const page = (await res.json()) as T[];
    out.push(...page);
    if (page.length < 1000) return out;
  }
}

interface ArchiveRow {
  rola: string;
  nazwa: string;
  klucz: string;
  obiekt: string;
  sha256: string;
  gzip: boolean;
  wpis_at: string;
  dodany_by: string;
}

/** One archive file's bytes, checked against its recorded hash; null when it cannot be had. */
async function download(row: ArchiveRow | null, { jwt }: Session): Promise<Buffer | null> {
  if (!row) return null;
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${ARCHIWUM_BUCKET}/${encodeURIComponent(row.obiekt)}`, { headers: headers(jwt) });
  if (!res.ok) return null;
  let bytes: Buffer = Buffer.from(await res.arrayBuffer());
  if (row.gzip) bytes = zlib.gunzipSync(bytes);
  return crypto.createHash('sha256').update(bytes).digest('hex') === row.sha256 ? bytes : null;
}

// ── Reading a conversion back ──────────────────────────────────────────────

interface ConversionRow {
  id: number;
  file_name: string;
  converter_name: string;
  status: string;
  input_path: string | null;
  output_path: string | null;
  input_hash: string | null;
  adres_id: number | null;
  adres_nazwa: string | null;
  month_key: string | null;
  converted_at: string;
  booked_in_dom: boolean;
  booked_in_dom_at: string | null;
  booked_in_dom_by: string | null;
  odrzucone_at: string | null;
  recznie: boolean | null;
}

/**
 * How the app reads and converts each bank's statement — the registry's table
 * (src/main/converterRegistry.ts, BANKS) cannot be imported here, it pulls in
 * Electron. Keep it in step with the one in seed-rule-counters.ts.
 */
interface Bank {
  namePrefix: string;
  create: (config: Record<string, unknown>) => {
    convert(content: any): Promise<{ processed: any[]; dropped?: unknown[] }>;
    exportToCsv(rows: any[], accounts?: { bankAccountSymbol?: string; apartmentPrefix?: string }): string;
  };
  read: (file: string) => string | Buffer;
}
const BANKS: Bank[] = [
  { namePrefix: 'Santander', create: (c) => new SantanderXmlConverter(c), read: (f) => readFileWithEncoding(f) },
  { namePrefix: 'PKO BP', create: (c) => new PKOBPMT940Converter(c), read: (f) => readStatementText(f) },
  { namePrefix: 'BNP', create: (c) => new BnpXmlConverter(c), read: (f) => readFileWithEncoding(f) },
  { namePrefix: 'Alior', create: (c) => new AliorConverter(c), read: (f) => readFileWithEncoding(f, 'cp852') },
  { namePrefix: 'PKO Biznes', create: (c) => new PKOBiznesConverter(c), read: (f) => fs.readFileSync(f) },
  { namePrefix: 'PKO SA', create: (c) => new PKOSAConverter(c), read: (f) => readFileWithEncoding(f) },
  { namePrefix: 'ING', create: (c) => new INGConverter(c), read: (f) => readFileWithEncoding(f, 'cp852') },
  { namePrefix: 'BOŚ', create: (c) => new BosXmlConverter(c), read: (f) => readFileWithEncoding(f) },
  { namePrefix: 'Bank Pocztowy', create: (c) => new PocztowyConverter(c), read: (f) => readFileWithEncoding(f, 'win1250') },
];

/** Runs `fn` with the converters' console chatter muted. */
async function quietly<T>(fn: () => Promise<T>): Promise<T> {
  const kept = { log: console.log, info: console.info, warn: console.warn };
  console.log = console.info = console.warn = () => undefined;
  try {
    return await fn();
  } finally {
    Object.assign(console, kept);
  }
}

type Kind = 'income' | 'expense';

interface Booking {
  kind: Kind;
  date: string;
  title: string;
  amount: string;
  /** The apartment's or the contractor's account; null for a row left unrecognized. */
  account: string | null;
  /** 1-based, among all payments of the user's conversion (see numberBookings). */
  position?: number;
  /** The document and the line of the accounting file ("BNK/0012", "34") that hold the account: how a person finds the entry in DOM. */
  document: string;
  line: string;
}

/**
 * The bookings of an accounting file, in the layout base-csv-exporter.ts writes: an
 * income is a pair of lines (bank debited, account credited), an expense one line
 * (account debited, bank credited), an unrecognized row one numbered line.
 */
function parseAccounting(text: string): { bookings: Booking[]; bank: string | null } {
  const bookings: Booking[] = [];
  let bank: string | null = null;
  let opened: { date: string; title: string; amount: string } | null = null;
  for (const row of text.split(/\r?\n/)) {
    const cols = row.split('\t');
    if (cols.length < 7 || cols[0] === 'nr_dok') continue;
    const [document, line, date, title, amount] = cols;
    const debit = cols[5].trim();
    const credit = cols[6].trim();
    const unrecognized = /^NIEROZPOZNAN(E|Y KONTRAHENT) #(\d+) /.exec(title);
    if (unrecognized) {
      bank = debit !== '-' ? debit : credit;
      bookings.push({ kind: unrecognized[1] === 'E' ? 'income' : 'expense', date, title: title.slice(unrecognized[0].length), amount, account: null, position: Number(unrecognized[2]), document, line });
      opened = null;
    } else if (credit === '-') {
      bank = debit;
      opened = { date, title, amount };
    } else if (debit === '-') {
      if (opened) bookings.push({ kind: 'income', ...opened, account: credit, document, line });
      opened = null;
    } else {
      bank = credit;
      bookings.push({ kind: 'expense', date, title, amount, account: debit, document, line });
      opened = null;
    }
  }
  numberBookings(bookings);
  return { bookings, bank };
}

/**
 * The position each booking had in the user's conversion, which the preview file
 * refers to. It cannot come from today's run: rows recognized without AI are
 * ordered differently. The accounting file keeps it: an unrecognized row carries
 * its number among the incomes (or expenses), and the recognized ones follow in
 * order, taking the numbers left. Incomes come before expenses.
 */
function numberBookings(bookings: Booking[]): void {
  const incomes = bookings.filter((b) => b.kind === 'income');
  for (const [rows, offset] of [[incomes, 0], [bookings.filter((b) => b.kind === 'expense'), incomes.length]] as const) {
    const taken = new Set(rows.flatMap((b) => (b.position ? [b.position] : [])));
    let next = 1;
    for (const b of rows) {
      if (!b.position) {
        while (taken.has(next)) next++;
        b.position = next++;
      }
    }
    for (const b of rows) b.position = (b.position ?? 0) + offset;
  }
}

/** The apartment prefix the conversion used (204, 205…): the one most of its incomes went to. */
function apartmentPrefix(bookings: ReadonlyArray<Booking>): string | undefined {
  const counts = new Map<string, number>();
  for (const b of bookings) {
    const prefix = b.kind === 'income' ? /^(20\d)-\d{6}$/.exec(b.account ?? '')?.[1] : undefined;
    if (prefix) counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

type Action = 'accept' | 'reject' | 'clarify' | 'manual';
interface Answer {
  action: Action;
  /** The lines of the summary under the answer, as the app wrote them. */
  details: string;
}

/** The user's answers by position in the statement (1-based), and the positions certain rules booked unseen. */
function parsePreview(text: string): { answers: Map<number, Answer>; unseen: Set<number> } {
  const answers = new Map<number, Answer>();
  const unseen = new Set<number>();
  const certainAt = text.indexOf('ZATWIERDZONE AUTOMATYCZNIE Z REGUŁ PEWNYCH');
  const summaryAt = text.indexOf('USER REVIEW SUMMARY');
  if (certainAt >= 0) for (const m of text.slice(certainAt).matchAll(/^Pozycja #(\d+):/gm)) unseen.add(Number(m[1]));
  if (summaryAt >= 0) {
    const summary = text.slice(summaryAt, certainAt > summaryAt ? certainAt : undefined);
    for (const block of summary.split(/^(?=Pozycja #\d+:)/m).slice(1)) {
      const position = Number(/^Pozycja #(\d+):/.exec(block)?.[1]);
      const action: Action | null = block.includes('ZAAKCEPTOWANO') ? 'accept'
        : block.includes('ODRZUCONO') ? 'reject'
          : block.includes('DO WYJAŚNIENIA') ? 'clarify'
            : /WPISANO RĘCZNIE|WYBRANO RĘCZNIE/.test(block) ? 'manual' : null;
      if (!action) continue;
      const details = block.split('\n').slice(2).map((l) => l.trim()).filter((l) => l && !/^[─=]+$/.test(l) && !/WYDATKI|WPŁATY/.test(l)).join('; ');
      answers.set(position, { action, details });
    }
  }
  return { answers, unseen };
}

const lettersOnly = (text: string): string => text.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');
/** Upper case without Polish letters, for comparing names. */
const fold = (text: string): string => text.toUpperCase().replace(/Ł/g, 'L').normalize('NFD').replace(/\p{M}/gu, '');
/** What the accounting file holds of a string: it is written in Windows-1250, which turns what it lacks into "?". */
const asInFile = (text: string): string => iconv.decode(iconv.encode(text, 'win1250'), 'win1250');

/** One payment of a statement: where it was booked, and what is known about it. */
interface AuditRow {
  /** 1-based, as the preview file counts. */
  position: number;
  kind: Kind;
  date: string;
  amount: string;
  text: string;
  /** Who paid / was paid: the other side's account number, else its name. */
  party: string | null;
  /** `undefined` when the accounting file has no such payment. */
  booked: string | null | undefined;
  /** The entry in the accounting file: document and line, null when the file has no such payment. */
  entry: { document: string; line: string } | null;
  answer: Answer | null;
  unseen: boolean;
  /** What today's converter would book on its own; null when it would not recognize it. */
  today: string | null;
  todayStatus: string;
  hold: string | null;
  rule: string | null;
}

interface AuditedConversion {
  id: number;
  adresId: number | null;
  convertedAt: string;
  /** The bank account's symbol in the accounting file, e.g. 131-1. */
  bankAccount: string | null;
  rows: AuditRow[];
  /** Bookings the statement does not explain. */
  extra: Booking[];
  dropped: number;
}

function partyOf(trn: any, ownAccounts: ReadonlySet<string>): string | null {
  const raw = JSON.stringify(trn.original ?? {});
  for (const m of raw.matchAll(/(?<!\d)(?:PL)?(\d{2}(?: ?\d{4}){6})(?!\d)/g)) {
    const digits = m[1].replace(/ /g, '');
    if (!ownAccounts.has(digits)) return digits;
  }
  const name = lettersOnly(fold(trn.extracted?.tenantName || trn.normalized?.descOpt || '')).slice(0, 30);
  return name.length >= 6 ? name : null;
}

async function readConversion(
  conversion: ConversionRow,
  files: { statement: Buffer; statementName: string; accounting: Buffer; preview: Buffer | null },
  adresy: ReadonlyArray<Adres>,
  contractors: ReadonlyArray<Kontrahent>,
  tmp: string,
): Promise<AuditedConversion> {
  const bank = BANKS.find((b) => conversion.converter_name.startsWith(b.namePrefix));
  if (!bank) throw new Error(`nieznany bank „${conversion.converter_name}”`);
  const adres = adresy.find((a) => a.id === conversion.adres_id);
  const converter = bank.create({
    aiProvider: 'none',
    apiKey: '',
    batchSize: 20,
    confidenceThresholds: { autoApprove: 85, needsReview: 70 },
    contractors: activeContractors(contractors),
    addresses: adres ? [adres] : adresy,
    language: 'pl',
  });
  const file = path.join(tmp, `${conversion.id}${path.extname(files.statementName)}`);
  fs.writeFileSync(file, files.statement);
  let result: { processed: any[]; dropped?: unknown[] };
  try {
    result = await quietly(() => converter.convert(bank.read(file)));
  } finally {
    fs.rmSync(file, { force: true });
  }

  const { bookings, bank: bankAccountSymbol } = parseAccounting(iconv.decode(files.accounting, 'win1250'));
  const accounts = { bankAccountSymbol: bankAccountSymbol ?? undefined, apartmentPrefix: apartmentPrefix(bookings) };
  const { answers, unseen } = parsePreview(files.preview?.toString('utf8') ?? '');
  const own = new Set((adres?.accountNumbers ?? []).map((n) => String(n).replace(/\D/g, '')));
  const free = [...bookings];

  const rows = result.processed.map((trn): AuditRow => {
    const [mine] = parseAccounting(converter.exportToCsv([trn], accounts)).bookings;
    const wanted = mine ? lettersOnly(asInFile(mine.title)) : '';
    const same = (b: Booking) =>
      !!mine && b.kind === mine.kind && b.date === mine.date && b.amount === mine.amount && wanted.startsWith(lettersOnly(b.title.replace(/\.{3}$/, '')));
    // Two payments can look alike; the one booked as today's converter would goes first.
    let at = free.findIndex((b) => same(b) && b.account === mine.account);
    if (at < 0) at = free.findIndex(same);
    const booking = at < 0 ? undefined : free.splice(at, 1)[0];
    const booked = booking?.account;
    const position = booking?.position ?? 0;
    const ref = trn.extracted?.matchedRule as { ruleId: string } | undefined;
    const rule = ref ? adres?.apartmentMappings?.find((r) => r.id === ref.ruleId) : undefined;
    return {
      position,
      kind: trn.transactionType,
      date: mine?.date ?? String(trn.normalized?.exeDate ?? ''),
      amount: mine?.amount ?? '',
      text: `${trn.normalized?.descBase ?? ''} | ${trn.normalized?.descOpt ?? ''}`.replace(/\s+/g, ' ').trim(),
      party: partyOf(trn, own),
      booked,
      entry: booking ? { document: booking.document, line: booking.line } : null,
      answer: answers.get(position) ?? null,
      unseen: unseen.has(position),
      today: mine?.account ?? null,
      todayStatus: trn.status,
      hold: trn.extracted?.holdReason ?? null,
      rule: rule ? `„${mappingPhrases(rule).join(' | ')}” → ${targetsText(rule)}` : null,
    };
  });
  return { id: conversion.id, adresId: conversion.adres_id, convertedAt: conversion.converted_at, bankAccount: bankAccountSymbol, rows, extra: free, dropped: result.dropped?.length ?? 0 };
}

// ── Judging what is worth a look ───────────────────────────────────────────

const targetsText = (rule: ApartmentMapping): string =>
  mappingTargets(rule).map((t) => `${t.apartmentNumber}${t.kontoLokalu ? ` (${t.kontoLokalu})` : ''}`).join(', ');

/** Where this payer was booked in earlier conversions of the community: account → payments. */
type History = Map<string, Map<string, Set<string>>>;

const paymentKey = (row: Pick<AuditRow, 'date' | 'amount' | 'text'>): string => `${row.date}|${row.amount}|${lettersOnly(row.text).slice(0, 60)}`;

function historyOf(earlier: ReadonlyArray<AuditedConversion>): History {
  const out: History = new Map();
  for (const row of earlier.flatMap((c) => c.rows)) {
    if (!row.party || !row.booked) continue;
    const key = `${row.kind}|${row.party}`;
    const accounts = out.get(key) ?? new Map<string, Set<string>>();
    // The same payment in two overlapping statements counts once.
    accounts.set(row.booked, (accounts.get(row.booked) ?? new Set<string>()).add(paymentKey(row)));
    out.set(key, accounts);
  }
  return out;
}

/** Whether the text itself says what was booked: the apartment's number, or the contractor's name. */
function textSupports(row: AuditRow, contractorsByAccount: ReadonlyMap<string, Kontrahent[]>): boolean {
  if (!row.booked) return true;
  if (row.kind === 'income' && /^20\d-/.test(row.booked)) {
    const apartment = /^20\d-0*(\d+)/.exec(row.booked)?.[1];
    return !!apartment && new RegExp(`(?<!\\d)0*${apartment}(?!\\d)`).test(row.text.replace(/(\d+)(?=\d{2}-\d{3})/g, '$1 '));
  }
  const text = lettersOnly(fold(row.text));
  return (contractorsByAccount.get(row.booked) ?? []).some((c) =>
    [c.nazwa, ...(c.alternativeNames ?? [])].some((name) => {
      const words = fold(name).split(/[^A-Z0-9]+/).filter((w) => w.length >= 4);
      const whole = lettersOnly(fold(name));
      return words.some((w) => text.includes(w)) || (whole.length >= 5 && text.includes(whole));
    }),
  );
}

/** The contractor's DOM account the office puts inside its invoice payments' numbers: 20100123 → 201-00123. */
function invoiceAccount(row: AuditRow): string | null {
  const digits = row.kind === 'expense' ? /(?<!\d)201(00\d{3})(?:\s*_{3,}|(?=\s|$))/.exec(row.text)?.[1] : undefined;
  return digits ? `201-${digits}` : null;
}

/** The apartment number of an apartment account, without the group. */
const apartmentOf = (account: string | null | undefined): number | null => {
  const digits = /^20[45]-0*(\d+)$/.exec(account ?? '')?.[1];
  return digits ? Number(digits) : null;
};

/** The apartment the title names in words ("lokal 12", "m. 12"); "lokal 11 2026" is a month. */
function titleApartment(row: AuditRow): number | null {
  if (row.kind !== 'income') return null;
  const title = fold(row.text.split(' | ')[0]);
  const found = new Set(
    [...title.matchAll(/(?<![A-Z])(?:LOKALU?|LOK|MIESZKANI[EA]|M)\b[. ]*(?:NR[. ]*)?(\d{1,3})(?!\d|,\d|\s*\/|[ .-]*20\d\d)/g)].map((m) => Number(m[1])),
  );
  return found.size === 1 ? [...found][0] : null;
}

/** Accounts "to clarify", which a payer known from other months should not land on. */
const CLARIFY = '235-1';

/** Whether the file holds what the user answered; a mismatch is an app error, or this script pairing them wrong. */
function contradicts(row: AuditRow): boolean {
  if (!row.answer || !row.booked) return false;
  const { action, details } = row.answer;
  if (action === 'clarify') return row.booked !== '235-1';
  const account = /(?:Konto kontrahenta|Konto): ([^;]+)/.exec(details)?.[1].trim();
  if (account) return account !== row.booked;
  const apartment = /(?:Finalna wartość|Numer mieszkania): (\d+)$/.exec(details)?.[1];
  const bookedApartment = /^20\d-0*(\d+)$/.exec(row.booked)?.[1];
  return !!apartment && !!bookedApartment && !/\(20\d-/.test(details) && Number(apartment) !== Number(bookedApartment);
}

/** The apartment account group ("204" rent, "205" renovation fund) nearly all incomes of one statement go to. */
function usualGroup(rows: readonly AuditRow[]): string | null {
  const groups = rows.flatMap((row) => /^(20[45])-/.exec(row.booked ?? '')?.[1] ?? []);
  const top = ['204', '205'].find((group) => groups.filter((g) => g === group).length >= groups.length * 0.8);
  return groups.length >= 5 && top ? top : null;
}

function reasonsToLook(row: AuditRow, history: History, contractorsByAccount: ReadonlyMap<string, Kontrahent[]>, group: string | null): string[] {
  const reasons: string[] = [];
  if (row.booked === undefined) return ['BRAK W PLIKU KSIĘGOWYM'];
  if (contradicts(row)) reasons.push('PLIK PRZECZY DECYZJI');
  // A rule with a fixed 205 account made on the fund's statement also catches the payer's rent.
  if (group && /^20[45]-/.test(row.booked ?? '') && !row.booked?.startsWith(group)) reasons.push(`INNA GRUPA KONT NIŻ RESZTA WYCIĄGU (${group})`);
  if (row.answer?.action === 'accept' && row.booked === null) reasons.push('ZAAKCEPTOWANO PUSTY WYNIK');
  if (row.booked === null) reasons.push('zaksięgowane jako nierozpoznane');
  const invoice = invoiceAccount(row);
  // Several payments booked the same way in spite of the title are a habit of the office, not a slip.
  const habit = (row.party && row.booked && history.get(`${row.kind}|${row.party}`)?.get(row.booked)?.size) || 0;
  if (invoice && row.booked && row.booked !== invoice && (row.booked === CLARIFY || habit < 3)) reasons.push(`W TYTULE FAKTURY STOI KONTO ${invoice}`);
  const named = titleApartment(row);
  const apartment = apartmentOf(row.booked);
  // The same apartment: 1072 is 72's corridor, 1005 is 5's, 107 is 7A. 125 is not 5.
  if (named && apartment && named !== apartment && apartment !== 1000 + Number(named) && String(apartment) !== `10${named}`) reasons.push(`W TYTULE JEST INNY LOKAL (${named})`);
  if (/\bLOKAT[AY]?\b|PRZELEW WLASNY|\bZASILENIE\b/.test(fold(row.text)) && /^20[145]-|^404-/.test(row.booked ?? '')) reasons.push('LOKATA ALBO PRZELEW WŁASNY NA KONCIE LOKALU, KONTRAHENTA LUB PROWIZJI');
  if (row.booked && row.todayStatus === 'auto-approved' && !row.hold && row.today !== row.booked) reasons.push('konwerter dziś księguje inaczej');
  const before = row.party ? history.get(`${row.kind}|${row.party}`) : undefined;
  const steady = [...(before ?? [])].filter(([account, paid]) => account !== CLARIFY && paid.size >= 2);
  if (row.booked === CLARIFY && steady.length) reasons.push(`235-1, A ZWYKLE ${steady.map(([account]) => account).join(' / ')}`);
  const supported = textSupports(row, contractorsByAccount);
  // A hand-made choice that repeats the payer's only account so far, named in the text too, needs no second look.
  const usual = !!row.booked && supported && before?.size === 1 && (before.get(row.booked)?.size ?? 0) >= 2;
  // Typing in what the app had read, or picking the contractor it picks by itself today.
  const typed = /Oryginalna wartość: (\S+); Ręcznie wpisano: (\S+?)(?:;|$)/.exec(row.answer?.details ?? '');
  // "27" and "205-000027" are the same answer when the file and today's run agree.
  const sameApartment = !!typed && typed[1] === typed[2].replace(/^\d{3}-0*/, '');
  const confirmed = row.answer?.action === 'manual' && row.today === row.booked && (row.kind === 'expense' ? supported : sameApartment);
  // A post office or a payment operator pays for many apartments; the text decides, not the account it came from.
  const intermediary = row.kind === 'income' && supported && new Set([...(before?.keys() ?? [])].map((a) => a.slice(4))).size >= 2;
  if (row.answer && row.answer.action !== 'accept' && !usual && !confirmed) reasons.unshift('decyzja użytkownika');
  if (row.booked && before && !before.has(row.booked) && !intermediary) reasons.push('wcześniej ten płatnik/odbiorca szedł gdzie indziej');
  if (row.booked && !row.rule && !supported && !before?.has(row.booked)) reasons.push('treść nie potwierdza konta');
  return reasons;
}

/** An apartment not paid for this long before the payer's newest payment is history, looked at by an earlier audit. */
const STALE_DAYS = 60;
/** More apartments than this from one account: a post office or a payment operator, not an owner. */
const MAX_OWNED = 4;

/**
 * Payers of the new statements whose payments went to more than one apartment so far:
 * they own several, or were moved from one to another. With dates, amounts and what
 * the rules know, because a rule that names fewer apartments books the rest wrong.
 */
function severalApartments(fresh: ReadonlyArray<AuditedConversion>, all: ReadonlyArray<AuditedConversion>, adresy: ReadonlyArray<Adres>): string[] {
  const out: string[] = [];
  // The files write 5.12.2026; sorting needs 2026-12-05.
  const day = (date: string): string => {
    const [d, m, y] = date.split('.');
    return y ? `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` : date;
  };
  for (const adresId of new Set(fresh.map((c) => c.adresId))) {
    const adres = adresy.find((a) => a.id === adresId);
    if (!adres) continue;
    const paid = (rows: readonly AuditRow[]) => rows.filter((r) => r.kind === 'income' && r.party && apartmentOf(r.booked));
    // A post office's account pays for many people: the name tells them apart.
    const payer = (r: AuditRow): string => `${r.party}|${lettersOnly(fold(r.text.split(' | ')[1] ?? '').replace(/^W IMIENIU:/, '')).slice(0, 12)}`;
    const current = new Set(paid(fresh.filter((c) => c.adresId === adresId).flatMap((c) => c.rows)).map(payer));
    const byPayer = new Map<string, Map<string, AuditRow>>();
    for (const row of paid(all.filter((c) => c.adresId === adresId).flatMap((c) => c.rows))) {
      if (!current.has(payer(row))) continue;
      const payments = byPayer.get(payer(row)) ?? new Map<string, AuditRow>();
      byPayer.set(payer(row), payments.set(`${paymentKey(row)}|${row.booked}`, row));
    }
    for (const payments of byPayer.values()) {
      const byApartment = new Map<number, AuditRow[]>();
      for (const row of payments.values()) {
        const apartment = apartmentOf(row.booked) as number;
        byApartment.set(apartment, [...(byApartment.get(apartment) ?? []), row]);
      }
      const newest = Math.max(...[...payments.values()].map((r) => Date.parse(day(r.date))));
      for (const [apartment, own] of byApartment) {
        if (own.every((r) => newest - Date.parse(day(r.date)) > STALE_DAYS * 86_400_000)) byApartment.delete(apartment);
      }
      if (byApartment.size < 2 || byApartment.size > MAX_OWNED) continue;
      const rows = [...payments.values()].sort((a, b) => day(a.date).localeCompare(day(b.date)));
      const rules = [...new Set(rows.flatMap((r) => r.rule ?? []))];
      out.push(`- ${adres.nazwa} · ${rows[rows.length - 1].text.split(' | ').slice(1).join(' | ').slice(0, 90)}`);
      for (const [apartment, own] of [...byApartment].sort((a, b) => a[0] - b[0])) {
        const dates = own.map((r) => day(r.date)).sort();
        const amounts = [...new Set(own.map((r) => r.amount))];
        out.push(`  - lokal ${apartment}: ×${own.length}, ${dates[0]} – ${dates[dates.length - 1]}, kwoty ${amounts.slice(0, 4).join(' / ')}${amounts.length > 4 ? ' …' : ''}; tytuł: ${own[own.length - 1].text.split(' | ')[0].slice(0, 90)}`);
      }
      out.push(`  - reguły: ${rules.length ? rules.join('; ') : 'żadna nie zadziałała'}`);
    }
  }
  return out;
}

// ── Rules and contractors since the last audit ─────────────────────────────

interface Snapshot {
  takenAt: string;
  adresy: Array<{ id: number; nazwa: string; reguly: ApartmentMapping[] }>;
  kontrahenci: Array<Pick<Kontrahent, 'id' | 'nazwa' | 'kontoKontrahenta' | 'nip' | 'typy' | 'alternativeNames' | 'nieaktywny'> & { reguly?: unknown }>;
}

/** A rule without its record, which grows with every conversion and is no edit. */
const ruleContent = (rule: ApartmentMapping): string => JSON.stringify([mappingPhrases(rule), rule.recognizedApartment ?? null, mappingTargets(rule), rule.note ?? null]);

const contractorContent = (k: Snapshot['kontrahenci'][number]): string =>
  JSON.stringify([k.nazwa, k.kontoKontrahenta, k.nip ?? null, [...(k.typy ?? [])].sort(), [...(k.alternativeNames ?? [])].sort(), k.reguly ?? null, k.nieaktywny ?? false]);

function rulesSection(before: Snapshot, now: Snapshot): string[] {
  const out: string[] = [];
  for (const adres of now.adresy) {
    const old = new Map((before.adresy.find((a) => a.id === adres.id)?.reguly ?? []).map((r) => [r.id, r]));
    for (const rule of adres.reguly) {
      const previous = old.get(rule.id);
      old.delete(rule.id);
      const certainNow = !previous?.certain && !!rule.certain;
      if (previous && ruleContent(previous) === ruleContent(rule) && !certainNow) continue;
      const describe = (r: ApartmentMapping) =>
        `„${mappingPhrases(r).join(' | ')}”${r.recognizedApartment ? ` [odczyt ${r.recognizedApartment}]` : ''} → ${targetsText(r)}${r.note ? ` (notatka: ${r.note})` : ''}`;
      const warnings = ruleWarnings(adres.reguly, { phrases: mappingPhrases(rule), recognizedApartment: rule.recognizedApartment, targets: mappingTargets(rule) }, rule.id, { communityName: adres.nazwa });
      const label = !previous ? 'NOWA' : ruleContent(previous) !== ruleContent(rule) ? 'ZMIENIONA' : 'OZNACZONA JAKO PEWNA';
      out.push(`- ${label} · ${adres.nazwa}: ${describe(rule)}${rule.certain ? ` · pewna: ${JSON.stringify(rule.certain)}` : ''}`);
      if (label === 'ZMIENIONA' && previous) out.push(`  - było: ${describe(previous)}`);
      if (warnings.length) {
        const text = warnings.map((w) => {
          const phrase = 'phrase' in w ? ` „${w.phrase}”` : ` ${w.account}`;
          const other = 'other' in w ? ` ↔ „${w.otherPhrase}” → ${targetsText(w.other)}` : '';
          return `${w.kind}${phrase}${other}`;
        });
        out.push(`  - ostrzeżenia: ${text.join('; ')}`);
      }
    }
    for (const gone of old.values()) {
      // Merged into another rule with the same targets: nothing was lost.
      const absorbed = adres.reguly.some((r) => targetsText(r) === targetsText(gone) && mappingPhrases(gone).every((p) => mappingPhrases(r).some((q) => p.includes(q))));
      if (!absorbed) out.push(`- USUNIĘTA · ${adres.nazwa}: „${mappingPhrases(gone).join(' | ')}” → ${targetsText(gone)}`);
    }
  }
  return out;
}

function contractorsSection(before: Snapshot, now: Snapshot): string[] {
  const old = new Map(before.kontrahenci.map((k) => [k.id, k]));
  const describe = (k: Snapshot['kontrahenci'][number]) =>
    `${k.nazwa} · konto ${k.kontoKontrahenta} · ${(k.typy ?? []).join('/')}${k.nip ? ` · NIP ${k.nip}` : ''}${k.alternativeNames?.length ? ` · nazwy: ${k.alternativeNames.join(' | ')}` : ''}${k.nieaktywny ? ' · NIEAKTYWNY' : ''}`;
  const out: string[] = [];
  for (const k of now.kontrahenci) {
    const previous = old.get(k.id);
    old.delete(k.id);
    if (previous && contractorContent({ ...previous, reguly: k.reguly && !previous.reguly ? k.reguly : previous.reguly }) === contractorContent(k)) continue;
    const twins = previous ? [] : now.kontrahenci.filter((o) => o.id !== k.id && (lettersOnly(fold(o.nazwa)) === lettersOnly(fold(k.nazwa)) || (k.nip && o.nip === k.nip)));
    out.push(`- ${previous ? 'ZMIENIONY' : 'NOWY'} · ${describe(k)}${twins.length ? ` · UWAGA, podobny już jest: ${twins.map((t) => `${t.nazwa} (${t.kontoKontrahenta})`).join('; ')}` : ''}`);
    if (previous) out.push(`  - było: ${describe(previous)}`);
  }
  for (const gone of old.values()) out.push(`- USUNIĘTY · ${describe(gone)}`);
  return out;
}

/** The first audit has no snapshot of its own: the app's newest local backup from before the period stands in. */
function snapshotFromBackup(before: string): Snapshot | null {
  const dir = path.join(os.homedir(), 'Library', 'Application Support', 'statement-converter', 'backups');
  if (!fs.existsSync(dir)) return null;
  const dated = fs.readdirSync(dir).flatMap((name) => {
    const day = /(\d{4}-\d{2}-\d{2})-\d{4}\.json$/.exec(name)?.[1];
    return day ? [{ name, day }] : [];
  }).sort((a, b) => a.name.localeCompare(b.name));
  const pick = dated.filter((f) => f.day < before.slice(0, 10)).at(-1) ?? dated[0];
  if (!pick) return null;
  const parsed = JSON.parse(fs.readFileSync(path.join(dir, pick.name), 'utf8'));
  const data = parsed.data ?? parsed;
  return {
    takenAt: `${pick.day} (kopia zapasowa ${pick.name})`,
    adresy: data.adresy.map((a: any) => ({ id: a.id, nazwa: a.nazwa, reguly: sanitizeApartmentMappings(a.apartmentMappings ?? undefined) })),
    kontrahenci: data.kontrahenci,
  };
}

// ── The report ─────────────────────────────────────────────────────────────

const ACTIONS: Record<Action, string> = { accept: 'zaakceptowano', reject: 'odrzucono', clarify: 'do wyjaśnienia (235-1)', manual: 'wpisano/wybrano ręcznie' };

/** Where a person finds the entry in DOM and which side of it to correct: an income is booked on the credit side (Ma), an expense on the debit side (Wn). */
const entryText = (row: AuditRow, bankAccount: string | null): string =>
  row.entry ? `dokument ${row.entry.document}, rachunek ${bankAccount ?? '?'}, poz. ${row.entry.line}, konto do poprawy po stronie ${row.kind === 'income' ? 'Ma' : 'Wn'}` : 'brak w pliku księgowym';

function rowText(row: AuditRow, reasons: string[], history: History, contractorsByAccount: ReadonlyMap<string, Kontrahent[]>, bankAccount: string | null): string {
  const named = (account: string | null | undefined): string => {
    if (account === undefined) return 'brak w pliku';
    if (account === null) return 'nierozpoznane';
    const names = [...new Set((contractorsByAccount.get(account) ?? []).map((c) => c.nazwa))];
    return names.length ? `${account} (${names.slice(0, 3).join(' / ')})` : account;
  };
  const before = row.party ? history.get(`${row.kind}|${row.party}`) : undefined;
  const lines = [
    `- #${row.position} ${row.kind === 'income' ? 'WPŁATA' : 'WYDATEK'} ${row.date} ${row.amount} zł → **${named(row.booked)}** — ${reasons.join(', ')}`,
    `  - treść: ${row.text.slice(0, 320)}`,
    `  - zapis: ${entryText(row, bankAccount)}`,
    `  - decyzja: ${row.answer ? `${ACTIONS[row.answer.action]}${row.answer.details ? ` [${row.answer.details}]` : ''}` : row.unseen ? 'bez ekranu akceptacji (reguła pewna)' : 'bez udziału użytkownika'}; konwerter dziś (bez AI): ${named(row.today)}, ${row.todayStatus}${row.hold ? `, wstrzymane: ${row.hold}` : ''}${row.rule ? `; reguła ${row.rule}` : ''}`,
  ];
  if (before) lines.push(`  - historia: ${[...before.entries()].map(([account, payments]) => `${named(account)} ×${payments.size}`).join(', ')}`);
  return lines.join('\n');
}

interface State {
  /** The newest conversion a closed audit has covered. */
  lastId: number;
  /** Conversions still due: files not in the cloud yet, or left out by `--from`. Id → audits that tried. */
  retry: Record<string, number>;
  snapshot: Snapshot;
}

const readJson = <T>(file: string): T | null => (fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as T) : null);
const writePrivate = (file: string, text: string): void => fs.writeFileSync(file, text, { encoding: 'utf8', mode: 0o600 });

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** The archive row closest in time to the conversion — a file overwritten at the same path is archived once per version. */
function closest(rows: ArchiveRow[] | undefined, role: string, when: string): ArchiveRow | null {
  const t = Date.parse(when);
  return [...(rows ?? [])].filter((r) => r.rola === role).sort((a, b) => Math.abs(Date.parse(a.wpis_at) - t) - Math.abs(Date.parse(b.wpis_at) - t))[0] ?? null;
}

async function audit(session: Session): Promise<void> {
  const state = readJson<State>(STATE_FILE);
  const from = argument('from');
  if (!state && !from) throw new Error('Pierwszy audyt: podaj datę, np. --from 2026-12-17.');
  if (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) throw new Error('--from: data w formacie RRRR-MM-DD.');

  const [conversions, archive, scanned, adresRows, contractorRows] = await Promise.all([
    select<ConversionRow>('ksiegowania_konwersje', 'select=id,file_name,converter_name,status,input_path,output_path,input_hash,adres_id,adres_nazwa,month_key,converted_at,booked_in_dom,booked_in_dom_at,booked_in_dom_by,odrzucone_at,recznie&order=id.asc', session),
    select<ArchiveRow>('archiwum_pliki', 'select=rola,nazwa,klucz,obiekt,sha256,gzip,wpis_at,dodany_by&zrodlo=in.(konwersja,skan)&rola=in.(wyciag,ksiegowy,podglad)&order=id.asc', session),
    select<{ rel_path: string; file_hash: string | null }>('ksiegowania_pliki', 'select=rel_path,file_hash&order=id.asc', session),
    select<any>('adresy', 'select=id,nazwa,alternativeNames:alternative_names,swrkIdentifiers:swrk_identifiers,accountNumbers:account_numbers,accountTypes:account_types,bankId:bank_id,apartmentMappings:apartment_mappings&order=nazwa.asc', session),
    // `*`: the expense rules' column is taken along as soon as the database has it.
    select<any>('kontrahenci', 'select=*&order=nazwa.asc,id.asc', session),
  ]);
  const adresy: Adres[] = adresRows.map((a) => ({
    ...a,
    alternativeNames: a.alternativeNames ?? [],
    swrkIdentifiers: a.swrkIdentifiers ?? [],
    accountNumbers: a.accountNumbers ?? [],
    accountTypes: a.accountTypes ?? {},
    apartmentMappings: a.apartmentMappings ?? [],
  }));
  const contractors: Kontrahent[] = contractorRows.map((k) => ({
    id: k.id,
    nazwa: k.nazwa,
    kontoKontrahenta: k.konto_kontrahenta,
    nip: k.nip ?? undefined,
    typy: Array.isArray(k.typy) && k.typy.length ? k.typy : [k.typ || 'Kontrahent'],
    alternativeNames: k.alternative_names ?? [],
    nieaktywny: k.nieaktywny === true,
    createdAt: k.created_at,
    ...(k.reguly ? { reguly: k.reguly } : {}),
  }));
  const contractorsByAccount = new Map<string, Kontrahent[]>();
  for (const k of contractors) contractorsByAccount.set(k.kontoKontrahenta, [...(contractorsByAccount.get(k.kontoKontrahenta) ?? []), k]);

  const byKey = new Map<string, ArchiveRow[]>();
  for (const row of archive) byKey.set(row.klucz, [...(byKey.get(row.klucz) ?? []), row]);
  const scanPathByHash = new Map(scanned.flatMap((p) => (p.file_hash ? [[p.file_hash, p.rel_path] as const] : [])));

  const retry = state?.retry ?? {};
  const isNew = (c: ConversionRow): boolean => (from ? c.converted_at >= from : c.id > (state as State).lastId || String(c.id) in retry);
  const fresh = conversions.filter(isNew);

  // Every readable conversion once; the older ones are the payers' history.
  const audited = new Map<number, AuditedConversion>();
  const failures = new Map<number, string>();
  const nextRetry: Record<string, number> = {};
  // Due, but before the `--from` date: closing this audit must not count them as covered.
  if (state) {
    for (const c of conversions) {
      if (!isNew(c) && (c.id > state.lastId || String(c.id) in retry)) nextRetry[c.id] = retry[c.id] ?? 0;
    }
  }
  const people = new Map<number, string>();
  let downloaded = 0;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'booking-audit-'));
  try {
    for (const c of conversions) {
      const mustRead = isNew(c);
      const cached = path.join(ROWS_DIR, `${c.id}.json`);
      const accounting = c.output_path ? closest(byKey.get(kluczSciezki(accountingOutputPath(c.output_path))), 'ksiegowy', c.converted_at) : null;
      if (accounting) people.set(c.id, accounting.dodany_by);
      if (c.status !== 'success' || c.recznie || !c.output_path) continue;
      if (!mustRead) {
        const known = readJson<AuditedConversion | { skipped: true }>(cached);
        if (known) {
          if (!('skipped' in known)) audited.set(c.id, known);
          continue;
        }
      }
      let statement = c.input_path ? closest(byKey.get(kluczSciezki(c.input_path)), 'wyciag', c.converted_at) : null;
      const scanPath = c.input_hash ? scanPathByHash.get(c.input_hash) : undefined;
      if (!statement && scanPath) statement = closest(byKey.get(kluczSkanu(scanPath)), 'wyciag', c.converted_at);
      const preview = closest(byKey.get(kluczSciezki(podgladOutputPath(c.output_path))), 'podglad', c.converted_at);
      let problem: string | null = null;
      if (!statement || !accounting) {
        problem = `w chmurze brakuje: ${[!statement && 'wyciągu', !accounting && 'pliku księgowego'].filter(Boolean).join(' i ')}`;
      } else {
        const [s, a, p] = await Promise.all([download(statement, session), download(accounting, session), download(preview, session)]);
        downloaded += (s?.length ?? 0) + (a?.length ?? 0) + (p?.length ?? 0);
        if (!s || !a) problem = 'plik z chmury nie dał się pobrać';
        else {
          try {
            const result = await readConversion(c, { statement: s, statementName: statement.nazwa, accounting: a, preview: p }, adresy, contractors, tmp);
            audited.set(c.id, result);
            writePrivate(cached, JSON.stringify(result));
            if (mustRead && !p) failures.set(c.id, 'brak pliku podglądu — nie widać decyzji użytkownika');
          } catch (error) {
            problem = `konwerter: ${(error instanceof Error ? error.message : String(error)).slice(0, 200)}`;
          }
        }
      }
      if (!problem) continue;
      if (mustRead) {
        failures.set(c.id, problem);
        const tries = (retry[c.id] ?? 0) + 1;
        if (tries < MAX_TRIES && !c.odrzucone_at) nextRetry[c.id] = tries;
      } else {
        writePrivate(cached, JSON.stringify({ skipped: true }));
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  const now: Snapshot = {
    takenAt: new Date().toISOString(),
    adresy: adresy.map((a) => ({ id: a.id, nazwa: a.nazwa, reguly: sanitizeApartmentMappings(a.apartmentMappings) })),
    kontrahenci: contractors as Snapshot['kontrahenci'],
  };
  const before = (from ? snapshotFromBackup(from) : null) ?? state?.snapshot ?? null;

  const discarded = new Set(conversions.filter((c) => c.odrzucone_at).map((c) => c.id));
  const out: string[] = [];
  let flagged = 0;
  let payments = 0;
  for (const c of fresh) {
    const who = people.get(c.id) || '—';
    const when = new Date(c.converted_at).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', dateStyle: 'short', timeStyle: 'short' });
    const dom = c.odrzucone_at ? 'konwersja odrzucona' : c.booked_in_dom ? `w DOM: tak${c.booked_in_dom_by && c.booked_in_dom_by !== who ? ` (${c.booked_in_dom_by})` : ''}` : 'w DOM: jeszcze nie';
    out.push('', `## ${c.id} · ${c.adres_nazwa ?? 'bez adresu'} · ${c.converter_name} · ${c.month_key ?? '?'} · ${when} · ${who} · ${dom}`);
    if (c.recznie) { out.push('Oznaczone ręcznie jako zaksięgowane, bez konwersji.'); continue; }
    if (c.status !== 'success') { out.push(`KONWERSJA NIEUDANA (status ${c.status}), plik: ${c.file_name}`); continue; }
    const failure = failures.get(c.id);
    if (failure) out.push(`UWAGA: ${failure}${nextRetry[c.id] ? ' (spróbuję przy następnym audycie)' : ''}`);
    const result = audited.get(c.id);
    if (!result) continue;
    if (c.odrzucone_at) { out.push(`${result.rows.length} operacji, nie oceniam: konwersja odrzucona.`); continue; }

    const siblings = [...audited.values()].filter((o) => o.id < c.id && o.adresId === c.adres_id && !discarded.has(o.id));
    const history = historyOf(siblings);
    // Overlapping statement files are everyday; the same payment ticked in DOM twice is not.
    // One statement converted again and ticked together with it is one booking. The moment alone
    // does not say so: the bookings screen ticks a whole month, different statements included, at once.
    const convertedAgain = (o: ConversionRow) =>
      !!c.booked_in_dom_at && o.booked_in_dom_at === c.booked_in_dom_at && ((!!c.input_hash && o.input_hash === c.input_hash) || o.file_name === c.file_name);
    const domIds = new Set(conversions.filter((o) => o.booked_in_dom && !convertedAgain(o)).map((o) => o.id));
    // The same fee on the community's two bank accounts is two payments.
    const otherAccount = (o: AuditedConversion) => !!o.bankAccount && !!result.bankAccount && o.bankAccount !== result.bankAccount;
    const bookedBefore = new Map(siblings.filter((o) => domIds.has(o.id) && !otherAccount(o)).flatMap((o) => o.rows.map((r) => [paymentKey(r), o.id] as const)));
    const repeated = result.rows.filter((r) => bookedBefore.has(paymentKey(r)));

    const count = (action: Action) => result.rows.filter((r) => r.answer?.action === action).length;
    payments += result.rows.length;
    out.push(
      `${result.rows.length} operacji (wpłaty ${result.rows.filter((r) => r.kind === 'income').length}, wydatki ${result.rows.filter((r) => r.kind === 'expense').length}); ` +
        `przegląd: zaakceptowano ${count('accept')}, ręcznie ${count('manual')}, do wyjaśnienia ${count('clarify')}, odrzucono ${count('reject')}; z reguł pewnych ${result.rows.filter((r) => r.unseen).length}`,
    );
    if (result.dropped) out.push(`UWAGA: linie wyciągu nieodczytane przez parser: ${result.dropped}`);
    if (repeated.length) out.push(`UWAGA: ${repeated.length} z ${result.rows.length} operacji jest też w konwersjach odhaczonych w DOM osobno, możliwe podwójne księgowanie: ${[...new Set(repeated.map((r) => bookedBefore.get(paymentKey(r))))].join(', ')}`);
    for (const b of result.extra) out.push(`- W PLIKU, A NIE NA WYCIĄGU: ${b.date} ${b.amount} zł → ${b.account ?? 'nierozpoznane'} — ${b.title.slice(0, 200)}`);
    const group = usualGroup(result.rows);
    const looked = result.rows.map((row) => ({ row, reasons: reasonsToLook(row, history, contractorsByAccount, group) })).filter((r) => r.reasons.length);
    flagged += looked.length;
    if (looked.length === 0) out.push('Nic do sprawdzenia.');
    // Ten identical bank fees read as one entry with ten positions.
    const groups = new Map<string, { text: string; positions: number[]; lines: string[] }>();
    for (const { row, reasons } of looked) {
      const key = JSON.stringify([row.kind, row.amount, row.text, row.booked, row.today, row.answer?.action, reasons]);
      const group = groups.get(key) ?? { text: rowText(row, reasons, history, contractorsByAccount, result.bankAccount), positions: [], lines: [] };
      group.positions.push(row.position);
      if (row.entry) group.lines.push(row.entry.line);
      groups.set(key, group);
    }
    for (const { text, positions, lines } of groups.values()) out.push(positions.length > 1 ? `${text}\n  - to samo ×${positions.length}: ${positions.map((n) => `#${n}`).join(', ')}; poz. w dokumencie: ${lines.join(', ')}` : text);
  }

  const live = [...audited.values()].filter((c) => !discarded.has(c.id));
  const freshIds = new Set(fresh.map((c) => c.id));
  const several = severalApartments(live.filter((c) => freshIds.has(c.id)), live, adresy);
  const rules = before ? rulesSection(before, now) : ['(brak punktu odniesienia)'];
  const contractorChanges = before ? contractorsSection(before, now) : ['(brak punktu odniesienia)'];
  const summary =
    `Konwersji od ostatniego audytu: ${fresh.length}; operacji: ${payments}; do oceny: ${flagged}; ` +
    `zmian w regułach: ${rules.filter((l) => l.startsWith('- ')).length}; zmian w kontrahentach: ${contractorChanges.filter((l) => l.startsWith('- ')).length}`;
  const report = [
    `# Audyt księgowań ${new Date().toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' })}`,
    summary,
    ...out,
    '',
    '## Płatnicy z więcej niż jednym lokalem (w nowych wyciągach)',
    ...(several.length ? several : ['Brak.']),
    '',
    `## Reguły lokali — zmiany od ${before?.takenAt ?? '—'}`,
    ...(rules.length ? rules : ['Bez zmian.']),
    '',
    `## Kontrahenci — zmiany od ${before?.takenAt ?? '—'}`,
    ...(contractorChanges.length ? contractorChanges : ['Bez zmian.']),
    '',
  ].join('\n');
  const file = path.join(REPORTS_DIR, `${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.md`);
  writePrivate(file, report);
  const next: State = { lastId: Math.max(state?.lastId ?? 0, ...conversions.map((c) => c.id)), retry: nextRetry, snapshot: now };
  writePrivate(PENDING_FILE, JSON.stringify(next));
  console.log(`${summary}\nPobrano z chmury: ${(downloaded / 1024 / 1024).toFixed(1)} MB\nRaport: ${file}\nPo ocenie zamknij audyt: npx tsx scripts/booking-audit.ts --done`);
}

async function main(): Promise<void> {
  for (const dir of [AUDIT_DIR, ROWS_DIR, REPORTS_DIR]) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (process.argv.includes('--done')) {
    if (!fs.existsSync(PENDING_FILE)) throw new Error('Nie ma audytu do zamknięcia.');
    fs.renameSync(PENDING_FILE, STATE_FILE);
    console.log('Audyt zamknięty — następny zacznie od nowszych konwersji.');
    return;
  }
  const session = await signIn();
  try {
    await audit(session);
  } finally {
    await signOut(session);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
