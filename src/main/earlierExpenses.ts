/**
 * What a community has paid lately, read from the preview files of its past
 * conversions — the other side of the double-payment check (shared/double-payment.ts).
 *
 * Read-only and best effort, like payerHistory.ts: a file this computer does not have
 * comes from the cloud copy, one that is nowhere is left out. The check only adds a
 * warning, so what cannot be read in time never holds a conversion up.
 */
import log from 'electron-log';
import type DatabaseService from './database';
import { toBookingRows } from '../shared/bookings';
import { parsePreviewExpenses, SAME_INVOICE_DAYS, type PaidExpense } from '../shared/double-payment';
import { podgladOutputPath } from '../shared/outputPaths';
import { tekstZChmury } from './cloudText';
import { czytajTekst } from './pozwy/ksiegowania';

/** The newest conversions looked at — more than two months of a community with a weekly statement of two accounts. */
const CONVERSIONS_READ = 30;
const AT_ONCE = 4;
/** After this the conversion goes on with what has been read. */
const WAIT_MS = 10_000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** What each conversion paid, for the session: its preview does not change once written. */
const read = new Map<string, PaidExpense[]>();

export interface EarlierExpensesDeps {
  database: Pick<DatabaseService, 'getKsiegowaniaKonwersje' | 'getAllHistory' | 'getAllAdresy'>;
  /** A path from the database as safe to read, or null. */
  sprawdzSciezke: (sciezka: string) => string | null;
  zChmury?: (sciezka: string) => Promise<string | null>;
  waitMs?: number;
}

async function conversionExpenses(outputPath: string, deps: EarlierExpensesDeps): Promise<PaidExpense[]> {
  const known = read.get(outputPath);
  if (known) return known;
  const file = podgladOutputPath(outputPath);
  const local = deps.sprawdzSciezke(file);
  const text = (local ? czytajTekst(local) : null) ?? (await (deps.zChmury ?? tekstZChmury)(file).catch(() => null));
  // Not remembered: the file may be there, or the network back, the next time.
  if (text === null) return [];
  const expenses = parsePreviewExpenses(text);
  read.set(outputPath, expenses);
  return expenses;
}

/**
 * The expenses of the community's conversions that may hold a payment made up to
 * SAME_INVOICE_DAYS before `since` (YYYY-MM-DD, the first expense of the statement).
 */
export async function earlierExpenses(adresId: number, since: string, deps: EarlierExpensesDeps): Promise<PaidExpense[]> {
  const out: PaidExpense[] = [];
  let expired = false;

  const load = async () => {
    const { database } = deps;
    const [konwersje, historia, adresy] = await Promise.all([
      database.getKsiegowaniaKonwersje(),
      database.getAllHistory(),
      database.getAllAdresy(),
    ]);
    // A statement is converted after the payments it lists.
    const from = new Date(Date.parse(since) - SAME_INVOICE_DAYS * DAY_MS).toISOString();
    const paths = [...new Set(
      toBookingRows([...konwersje, ...historia], adresy)
        .filter((row) => row.isBooking && !row.manual && row.entry.outputPath && row.adresId === adresId && row.entry.convertedAt >= from)
        .sort((a, b) => b.entry.convertedAt.localeCompare(a.entry.convertedAt))
        .map((row) => row.entry.outputPath),
    )].slice(0, CONVERSIONS_READ);
    let next = 0;
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      while (next < paths.length && !expired) out.push(...(await conversionExpenses(paths[next++], deps)));
    }));
  };

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      expired = true;
      log.warn('[DOUBLE-PAYMENT] Earlier expenses not read in time; checking against those that were');
      resolve();
    }, deps.waitMs ?? WAIT_MS);
  });
  try {
    await Promise.race([load(), timeout]);
  } catch (error: unknown) {
    log.warn(`[DOUBLE-PAYMENT] Earlier expenses not read: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    clearTimeout(timer);
  }
  return [...out];
}
