/**
 * Where a community's payers were booked before, read from the files its past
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
import { PastBooking, pastBookings } from '../shared/payer-history';
import { normalizeName } from '../shared/text';
import { tekstZChmury } from './cloudText';
import { czytajTekst, DOMYSLNE_KONTA_LOKALI, KontaLokali, lokalKonta } from './pozwy/ksiegowania';

/** The newest conversions looked at — about a year of a community with two accounts. */
const CONVERSIONS_READ = 24;
/** Conversions read at once; each is two files, possibly two downloads. */
const AT_ONCE = 4;
/** How long a community's answer is reused, so that saving several rules reads the files once. */
const FRESH_MS = 10 * 60 * 1000;

/** What each conversion said, for the session: its files do not change once written. */
const read = new Map<string, PastBooking[]>();
const answers = new Map<string, { at: number; bookings: Promise<PastBooking[]> }>();

export interface PayerHistoryDeps {
  database: DatabaseService;
  /** A path from the database as safe to read, or null. */
  sprawdzSciezke: (sciezka: string) => string | null;
}

async function fileText(file: string, deps: PayerHistoryDeps): Promise<string | null> {
  const local = deps.sprawdzSciezke(file);
  return (local ? czytajTekst(local) : null) ?? (await tekstZChmury(file).catch(() => null));
}

async function conversionBookings(outputPath: string, konta: KontaLokali, deps: PayerHistoryDeps): Promise<PastBooking[]> {
  const known = read.get(outputPath);
  if (known) return known;
  const [preview, accounting] = await Promise.all([
    fileText(podgladOutputPath(outputPath), deps),
    fileText(accountingOutputPath(outputPath), deps),
  ]);
  // Not remembered: the file may be there, or the network back, the next time.
  if (preview === null || accounting === null) return [];
  const bookings = pastBookings(preview, accounting, (account) => lokalKonta(account, konta)) ?? [];
  read.set(outputPath, bookings);
  return bookings;
}

async function load(adresNazwa: string, deps: PayerHistoryDeps): Promise<PastBooking[]> {
  const { database } = deps;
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

  const perConversion: PastBooking[][] = new Array(paths.length).fill([]);
  let next = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (next < paths.length) {
      const at = next++;
      perConversion[at] = await conversionBookings(paths[at], konta, deps);
    }
  }));

  // A statement converted again repeats its payments: the newest conversion's word stands.
  const seen = new Set<string>();
  const out: PastBooking[] = [];
  for (const bookings of perConversion) {
    const fresh = bookings.filter((booking) => !seen.has(booking.payment));
    for (const { payment } of fresh) seen.add(payment);
    out.push(...fresh);
  }
  log.info(`[RULES] ${out.length} past bookings read from ${paths.length} conversions of ${adresNazwa}`);
  return out;
}

/** The past bookings of a community, from its newest conversions. */
export function payerHistory(adresNazwa: string, deps: PayerHistoryDeps): Promise<PastBooking[]> {
  const known = answers.get(adresNazwa);
  if (known && Date.now() - known.at < FRESH_MS) return known.bookings;
  const bookings = load(adresNazwa, deps);
  answers.set(adresNazwa, { at: Date.now(), bookings });
  bookings.catch(() => answers.delete(adresNazwa));
  return bookings;
}
