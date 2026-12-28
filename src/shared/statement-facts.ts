/**
 * What a bank statement file says about ITSELF, apart from its transactions:
 * the account, the days it declares to cover, its opening and closing balance
 * and its number. The Pulpit's "Niepełny miesiąc" reads these instead of the
 * first and last transaction — a quiet first week is not a missing one.
 *
 * Each bank says it differently, and not every bank says everything:
 *
 * | converter      | from              | to              | balances | number   |
 * |----------------|-------------------|-----------------|----------|----------|
 * | bnp_xml        | FrToDt            | FrToDt          | OPBD/CLBD| Stmt/Id  |
 * | bnp_xml range  | —                 | last day with operations | OPBD/CLBD | Stmt/Id |
 * | bos_xml        | FrToDt (user-set) | FrToDt          | —        | —        |
 * | santander_xml  | begin             | end             | values   | stmt-no  |
 * | pocztowy       | :60F: date        | :62F: date      | 60F/62F  | :28C:    |
 * | pko_mt940      | :60F: (1st banking day) | :62F: date | 60F/62F | :28C:   |
 * | pko_mt940 ZIP  | name `Raporty_MT940_<od>_<do>` | name | 1st 60F/last 62F | 1st :28C: |
 * | ing            | —  (60F = end)    | :62F: date      | 60F/62F  | :28C:    |
 * | alior          | —  (60F varies)   | :62F: date      | 60F/62F  | :28C:    |
 * | pko_sa         | —                 | 2nd #DATA#      | #SALDO#  | —        |
 *
 * PKO BP's ZIP of daily reports ("Raporty_MT940_20261102_20261130.zip") has a
 * file only for the days with operations, so its first and last report say
 * nothing about the range exported — the bank's name of the archive does: it is
 * the range picked in the export form. Renamed, the archive has no start of its
 * own and is judged like ING.
 *
 * BNP's export of a date range is likewise a statement per day with operations,
 * newest first (see converters/shared/camt-documents): it says neither where
 * the range starts nor where it ends. Its opening balance is the earliest
 * day's, its closing balance the latest day's.
 *
 * Where the file has no start of its own, the start comes from the previous
 * statement of the account: its closing balance must be this one's opening
 * balance (see `statementCoverage` in shared/bookings).
 */

export interface StatementFacts {
  /** Converter the file was read with — decides how far each fact can be trusted. */
  converter: string;
  /** The statement's account, digits only (26 for a Polish IBAN). */
  account: string | null;
  /** First day the statement declares to cover (`YYYY-MM-DD`), when it says so reliably. */
  from: string | null;
  /** Last day it declares to cover. */
  to: string | null;
  /** Opening balance in grosze (negative = debit). */
  opening: number | null;
  /** Closing balance in grosze. */
  closing: number | null;
  /** The statement's own number as written (`:28C:`, `stmt-no`…). */
  number: string | null;
}


/** Amount as banks write it ("19178,30", "-53239.39", "1 234,5") → grosze. */
export function amountToGrosze(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  const text = raw.replace(/\s/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d{1,2})?$/.test(text)) return null;
  const negative = text.startsWith('-');
  const [whole, fraction = ''] = text.replace('-', '').split('.');
  const grosze = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return negative ? -grosze : grosze;
}

const digitsOnly = (raw: string | null | undefined): string | null => {
  const digits = (raw ?? '').replace(/\D/g, '');
  return digits.length >= 10 ? digits : null;
};

/** `YYMMDD` → `YYYY-MM-DD`. */
function mt940Date(yymmdd: string): string | null {
  if (!/^\d{6}$/.test(yymmdd)) return null;
  const iso = `20${yymmdd.slice(0, 2)}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4, 6)}`;
  return validIso(iso) ? iso : null;
}

/** `DD/MM/YYYY` or `DD.MM.YYYY` → `YYYY-MM-DD`. */
function dmyDate(raw: string | null | undefined): string | null {
  const m = /^\s*(\d{2})[./-](\d{2})[./-](\d{4})\s*$/.exec(raw ?? '');
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  return validIso(iso) ? iso : null;
}

/** The date part of an ISO date or date-time. */
function isoDate(raw: string | null | undefined): string | null {
  const m = /^\s*(\d{4}-\d{2}-\d{2})/.exec(raw ?? '');
  return m && validIso(m[1]) ? m[1] : null;
}

function validIso(iso: string): boolean {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** A `:60F:`/`:62F:` balance: `C260930PLN19178,30`. */
function mt940Balance(value: string | undefined): { date: string | null; grosze: number | null } | null {
  const m = /^([CD])(\d{6})[A-Z]{3}([\d,.]+)/.exec((value ?? '').trim());
  if (!m) return null;
  const grosze = amountToGrosze(m[3]);
  return { date: mt940Date(m[2]), grosze: grosze == null ? null : m[1] === 'D' ? -grosze : grosze };
}

/**
 * The range PKO BP names its archive of daily reports after, as picked in the
 * export form: `Raporty_MT940_20261102_20261130.zip`, also with a browser's
 * " (2)" or a digit glued on ("…_202609301.zip").
 */
export function pkoReportRange(fileName: string | null | undefined): { from: string; to: string } | null {
  const m = /Raporty_MT940_(\d{8})_(\d{8})/i.exec(fileName ?? '');
  if (!m) return null;
  const iso = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
  const from = iso(m[1]);
  const to = iso(m[2]);
  return validIso(from) && validIso(to) && from <= to ? { from, to } : null;
}

function readMt940(converter: string, text: string, fileName: string | null): StatementFacts {
  const tag = (name: string): string[] =>
    [...text.matchAll(new RegExp(`^:${name}:(.*)$`, 'gm'))].map((m) => m[1].trim());
  // ING repeats the header after the last transaction; the first 60F and the
  // last 62F bound the statement either way.
  const opening = mt940Balance(tag('60F')[0] ?? tag('60M')[0]);
  const closings = tag('62F');
  const closing = mt940Balance(closings[closings.length - 1] ?? tag('62M').pop());
  // PKO BP's daily reports, joined (see the table above): one per day with operations.
  const dailyReports = converter === 'pko_mt940' && tag('20').length > 1;
  const named = converter === 'pko_mt940' ? pkoReportRange(fileName) : null;
  // Only these two put the first day of the period in :60F: (PKO BP: the first
  // banking day of the month). ING writes the end date there, Alior sometimes
  // the first transaction's date.
  const declaresStart = (converter === 'pko_mt940' && !dailyReports) || converter === 'pocztowy';
  return {
    converter,
    account: digitsOnly(tag('25')[0]),
    from: named?.from ?? (declaresStart ? opening?.date ?? null : null),
    to: named?.to ?? closing?.date ?? null,
    opening: opening?.grosze ?? null,
    closing: closing?.grosze ?? null,
    number: tag('28C')[0] ?? null,
  };
}

/** The text of the first `<name>` element, tags inside stripped. */
function xmlText(xml: string, name: string): string | null {
  const m = new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${name}>`).exec(xml);
  return m ? m[1].replace(/<[^>]+>/g, '').trim() : null;
}

function xmlBlocks(xml: string, name: string): string[] {
  return [...xml.matchAll(new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${name}>`, 'g'))].map(
    (m) => m[1],
  );
}

function readCamt(converter: string, xml: string): StatementFacts {
  const blocks = [...xmlBlocks(xml, 'Stmt'), ...xmlBlocks(xml, 'Rpt')];
  const all = (blocks.length > 0 ? blocks : [xml]).map((text) => {
    const range = xmlBlocks(text, 'FrToDt')[0] ?? '';
    return {
      text,
      iban: xmlText(text, 'IBAN'),
      from: isoDate(xmlText(range, 'FrDtTm') ?? xmlText(range, 'FrDt')),
      to: isoDate(xmlText(range, 'ToDtTm') ?? xmlText(range, 'ToDt')),
    };
  });
  // The converter books the first statement's account only (splitByAccount).
  const parts = all.filter((p) => p.iban === all[0].iban);
  const froms = parts.map((p) => p.from).filter((d): d is string => !!d).sort();
  const tos = parts.map((p) => p.to).filter((d): d is string => !!d).sort();
  // Newest first is turned round, then sorted by day, as the converter does.
  const dated = parts.every((p) => p.from);
  const ordered = dated && parts[0].from! > parts[parts.length - 1].from! ? [...parts].reverse() : [...parts];
  if (dated) ordered.sort((a, b) => a.from!.localeCompare(b.from!));
  const earliest = ordered[0].text;
  const latest = ordered[ordered.length - 1].text;
  // One statement per day with operations (a range may have a single such day):
  // the days say nothing about the range exported.
  const dailyStatements = converter === 'bnp_xml' && parts.every((p) => p.from && p.from === p.to);
  const balance = (text: string, code: string): number | null => {
    const bal = xmlBlocks(text, 'Bal').find((b) => new RegExp(`<(?:\\w+:)?Cd>\\s*${code}\\s*<`).test(b));
    if (!bal) return null;
    const grosze = amountToGrosze(xmlText(bal, 'Amt'));
    if (grosze == null) return null;
    return xmlText(bal, 'CdtDbtInd') === 'DBIT' ? -grosze : grosze;
  };
  return {
    converter,
    account: digitsOnly(xmlText(xml, 'IBAN')),
    from: dailyStatements ? null : froms[0] ?? null,
    to: tos[tos.length - 1] ?? null,
    opening: balance(earliest, 'OPBD'),
    closing: balance(latest, 'CLBD'),
    number: converter === 'bnp_xml' ? xmlText(earliest, 'Id') : null,
  };
}

function readErste(converter: string, xml: string): StatementFacts {
  const stmt = xmlBlocks(xml, 'stmt')[0] ?? '';
  return {
    converter,
    account: digitsOnly(xmlText(xml, 'iban') ?? xmlText(xml, 'account-no')),
    from: dmyDate(xmlText(stmt, 'begin')),
    to: dmyDate(xmlText(stmt, 'end')),
    opening: amountToGrosze(xmlText(stmt, 'begin-value')),
    closing: amountToGrosze(xmlText(stmt, 'end-value')),
    number: xmlText(stmt, 'stmt-no'),
  };
}

function readPkoSa(converter: string, text: string): StatementFacts {
  // #DATA# "export date" then #DATA# "statement date".
  const dates = [...text.matchAll(/^#DATA#\s+"([^"]*)"/gm)].map((m) => dmyDate(m[1]));
  const saldo = /^#SALDO#\s+"([^"]*)"\s+"([^"]*)"\s+"([^"]*)"/m.exec(text);
  return {
    converter,
    account: digitsOnly(saldo?.[1]),
    from: null,
    to: dates[1] ?? null,
    opening: amountToGrosze(saldo?.[2]),
    closing: amountToGrosze(saldo?.[3]),
    number: null,
  };
}

/**
 * Read the facts of a statement file's text (decoded the way its converter
 * reads it; a ZIP's entries joined). `fileName` — the name the bank gave the
 * file, which for PKO BP's daily reports is the range exported. Null for a
 * converter with no statement header worth reading (PKO Biznes Elixir).
 */
export function readStatementFacts(converter: string, text: string, fileName: string | null = null): StatementFacts | null {
  switch (converter) {
    case 'pko_mt940':
    case 'ing':
    case 'alior':
    case 'pocztowy':
      return readMt940(converter, text, fileName);
    case 'bnp_xml':
    case 'bos_xml':
      return readCamt(converter, text);
    case 'santander_xml':
      return readErste(converter, text);
    case 'pko_sa':
      return readPkoSa(converter, text);
    default:
      return null;
  }
}

/**
 * The facts of a statement that was read and says nothing about itself (no
 * header, unreadable) — stored so it is not read again every session; judged
 * like a statement without facts.
 */
export function noStatementFacts(converter: string): StatementFacts {
  return { converter, account: null, from: null, to: null, opening: null, closing: null, number: null };
}

/** A stored value (JSON from the database or a backup) as facts, or null. */
export function normalizeStatementFacts(raw: unknown): StatementFacts | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.converter !== 'string' || !r.converter) return null;
  const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
  const date = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const int = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) ? v : null);
  return {
    converter: r.converter,
    account: str(r.account),
    from: date(r.from),
    to: date(r.to),
    opening: int(r.opening),
    closing: int(r.closing),
    number: str(r.number),
  };
}
