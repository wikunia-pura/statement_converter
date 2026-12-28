/**
 * Where a community's payers and recipients were booked before, read from the files its past
 * conversions left behind (shared/payer-history.ts lays each pair side by side).
 *
 * Read-only and best effort: a file this computer does not have comes from the
 * cloud copy, one that is nowhere is left out, and the rule forms save without the
 * check when nothing can be read.
 */
import log from 'electron-log';
import type DatabaseService from './database';
import { toBookingRows } from '../shared/bookings';
import { accountingOutputPath, podgladOutputPath } from '../shared/outputPaths';
import { pastBookings, pastExpenses, PastPayments } from '../shared/payer-history';
import { normalizeName } from '../shared/text';
import { tekstZChmury } from './cloudText';
import { czytajTekst, DOMYSLNE_KONTA_LOKALI, KontaLokali, lokalKonta } from './pozwy/ksiegowania';

/** The newest conversions looked at — about a year of a community with two accounts. */
const CONVERSIONS_READ = 24;
/** Conversions read at once; each is two files, possibly two downloads. */
const AT_ONCE = 4;
/** How long a community's answer is reused while its conversions stay the same. */
const FRESH_MS = 10 * 60 * 1000;

/** What each conversion said, for the session: its files do not change once written. */
const read = new Map<string, PastPayments>();
const answers = new Map<string, { at: number; conversions: string; payments: Promise<PastPayments> }>();
const NONE: PastPayments = { incomes: [], expenses: [] };

export interface PayerHistoryDeps {
  database: DatabaseService;
  /** A path from the database as safe to read, or null. */
  sprawdzSciezke: (sciezka: string) => string | null;
}

async function fileText(file: string, deps: PayerHistoryDeps): Promise<string | null> {
  const local = deps.sprawdzSciezke(file);
  return (local ? czytajTekst(local) : null) ?? (await tekstZChmury(file).catch(() => null));
}

async function conversionPayments(outputPath: string, konta: KontaLokali, deps: PayerHistoryDeps): Promise<PastPayments> {
  const known = read.get(outputPath);
  if (known) return known;
  const [preview, accounting] = await Promise.all([
    fileText(podgladOutputPath(outputPath), deps),
    fileText(accountingOutputPath(outputPath), deps),
  ]);
  // Not remembered: the file may be there, or the network back, the next time.
  if (preview === null || accounting === null) return NONE;
  const payments: PastPayments = {
    incomes: pastBookings(preview, accounting, (account) => lokalKonta(account, konta)) ?? [],
    expenses: pastExpenses(preview, accounting) ?? [],
  };
  read.set(outputPath, payments);
  return payments;
}

/** A statement converted again repeats its payments: the newest conversion's word stands. */
function newestOnly<P extends { payment: string }>(perConversion: P[][]): P[] {
  const seen = new Set<string>();
  const out: P[] = [];
  for (const payments of perConversion) {
    const fresh = payments.filter(({ payment }) => !seen.has(payment));
    for (const { payment } of fresh) seen.add(payment);
    out.push(...fresh);
  }
  return out;
}

/** The output files of a community's newest conversions, and how its accounts are numbered. */
async function newestConversions(adresNazwa: string, { database }: PayerHistoryDeps) {
  const [konwersje, historia, adresy, typy] = await Promise.all([
    database.getKsiegowaniaKonwersje(),
    database.getAllHistory(),
    database.getAllAdresy(),
    database.getKontoTypy(),
  ]);
  const konta = typy.length
    ? { prefiksy: typy.map((typ) => typ.apartmentPrefix), bankowe: typy.map((typ) => typ.bankAccountSymbol) }
    : DOMYSLNE_KONTA_LOKALI;
  const name = normalizeName(adresNazwa);
  const paths = [...new Set(
    toBookingRows([...konwersje, ...historia], adresy)
      .filter((row) => row.isBooking && !row.manual && row.entry.outputPath && row.adresNazwa && normalizeName(row.adresNazwa) === name)
      .sort((a, b) => b.entry.convertedAt.localeCompare(a.entry.convertedAt))
      .map((row) => row.entry.outputPath),
  )].slice(0, CONVERSIONS_READ);
  return { paths, konta };
}

async function load(adresNazwa: string, paths: string[], konta: KontaLokali, deps: PayerHistoryDeps): Promise<PastPayments> {
  const perConversion: PastPayments[] = new Array(paths.length).fill(NONE);
  let next = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (next < paths.length) {
      const at = next++;
      perConversion[at] = await conversionPayments(paths[at], konta, deps);
    }
  }));

  const incomes = newestOnly(perConversion.map((payments) => payments.incomes));
  const expenses = newestOnly(perConversion.map((payments) => payments.expenses));
  log.info(`[RULES] ${incomes.length} past incomes and ${expenses.length} expenses read from ${paths.length} conversions of ${adresNazwa}`);
  return { incomes, expenses };
}

/** The past payments of a community, from its newest conversions. */
export async function payerHistory(adresNazwa: string, deps: PayerHistoryDeps): Promise<PastPayments> {
  // Listed every time: the month converted a minute ago is what the next review asks about.
  const { paths, konta } = await newestConversions(adresNazwa, deps);
  const conversions = paths.join('\n');
  const known = answers.get(adresNazwa);
  if (known && known.conversions === conversions && Date.now() - known.at < FRESH_MS) return known.payments;
  const payments = load(adresNazwa, paths, konta, deps);
  answers.set(adresNazwa, { at: Date.now(), conversions, payments });
  payments.catch(() => answers.delete(adresNazwa));
  return payments;
}
