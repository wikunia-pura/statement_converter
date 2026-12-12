import { describe, expect, it } from 'vitest';
import {
  AddressBookingGroup,
  BookingFilter,
  DEFAULT_BOOKING_TILE_ORDER,
  groupByAddress,
  matchesBookingFilter,
  resolveBookingTileOrder,
  sectionOf,
  sortGroups,
  statusSectionOf,
  toBookingRows,
} from './bookings';
import { Adres, ConversionHistory, KsiegowanieNieksiegowalne, KsiegowaniePlik } from './types';

/*
 * A community marked "nieksięgowalna" for one month: the bank sent no
 * statement, so there is nothing to post. The mark wins over whatever files the
 * community has — it is counted under its own tile and nowhere else.
 */

const MONTH = '2026-11';

const adres = (id: number, nazwa: string): Adres => ({ id, nazwa, createdAt: '2026-01-01T00:00:00Z' });

let nextId = 1;
const conversion = (adresId: number, extra: Partial<ConversionHistory> = {}): ConversionHistory => ({
  id: nextId++,
  fileName: `wyciag-${nextId}.xml`,
  bankName: 'ING',
  converterName: 'conv',
  status: 'success',
  inputPath: '/in',
  outputPath: `/out/${nextId}.txt`,
  convertedAt: `${MONTH}-15T10:00:00Z`,
  adresId,
  monthKey: MONTH,
  ...extra,
});

const mark = (adresId: number | null, adresNazwa: string, monthKey = MONTH): KsiegowanieNieksiegowalne => ({
  id: nextId++,
  monthKey,
  adresId,
  adresNazwa,
  createdBy: 'ania@example.com',
  createdAt: '2026-11-20T09:00:00Z',
});

function month(adresy: Adres[], history: ConversionHistory[], marks: KsiegowanieNieksiegowalne[]) {
  return groupByAddress(toBookingRows(history, adresy), adresy, MONTH, [], [], [], [], marks);
}

const byName = (groups: AddressBookingGroup[], nazwa: string) => groups.find((g) => g.nazwa === nazwa)!;

describe('a community marked "nieksięgowalna"', () => {
  // Akacjowa: nothing yet. Brzozowa: posted in DOM. Cisowa: marked, nothing to post.
  // Dębowa: marked although a file came anyway and is waiting for DOM.
  const adresy = [adres(1, 'Akacjowa'), adres(2, 'Brzozowa'), adres(3, 'Cisowa'), adres(4, 'Dębowa')];
  const history = [conversion(2, { bookedInDom: true }), conversion(4)];
  const marks = [mark(3, 'Cisowa'), mark(4, 'Dębowa')];
  const { groups, totals } = month(adresy, history, marks);

  it('carries its mark on the group', () => {
    expect(byName(groups, 'Cisowa').nieksiegowalne?.createdBy).toBe('ania@example.com');
    expect(byName(groups, 'Akacjowa').nieksiegowalne).toBeNull();
  });

  it('leaves every community count and the progress bar, and counts as excluded', () => {
    expect(totals.excluded).toBe(2);
    expect(totals.addresses).toBe(2);
    expect(totals.unbooked).toBe(1); // Akacjowa only — not Cisowa
    expect(totals.waiting).toBe(0); // Dębowa's file is not "waiting" under the mark
    expect(totals.dom).toBe(1);
    expect(totals.domPercent).toBe(50);
  });

  it('keeps its files in the file counters — they are real files', () => {
    expect(totals.generated).toBe(2);
    expect(totals.booked).toBe(1);
  });

  it('is listed under its own tile and "Wszystkie" only', () => {
    const tiles: BookingFilter[] = [...DEFAULT_BOOKING_TILE_ORDER];
    const under = (nazwa: string) => tiles.filter((f) => matchesBookingFilter(byName(groups, nazwa), f));
    expect(under('Cisowa')).toEqual(['all', 'excluded']);
    expect(under('Dębowa')).toEqual(['all', 'excluded']);
    expect(matchesBookingFilter(byName(groups, 'Akacjowa'), 'excluded')).toBe(false);
    expect(matchesBookingFilter(byName(groups, 'Akacjowa'), 'unbooked')).toBe(true);
  });

  it('has a status section of its own, last, whatever its files', () => {
    expect(statusSectionOf(byName(groups, 'Dębowa'))).toBe('excluded');
    expect(sectionOf(byName(groups, 'Cisowa'), 'status').key).toBe('status:excluded');
  });

  it('sorts below the work still to do, even with a failed conversion', () => {
    const failed = month(
      [adres(1, 'Akacjowa'), adres(2, 'Brzozowa'), adres(3, 'Cisowa')],
      [conversion(2, { bookedInDom: true }), conversion(3, { status: 'error', outputPath: '' })],
      [mark(3, 'Cisowa')],
    ).groups;
    expect(sortGroups(failed, 'todo-first', 'pl').map((g) => g.nazwa)).toEqual(['Akacjowa', 'Brzozowa', 'Cisowa']);
  });
});

describe('every tile counts exactly the communities it lists', () => {
  // A marked community that has everything a tile could catch: a pinned
  // statement without its PDF and a failed conversion — and one unmarked like it.
  const statement = (adresId: number, nazwa: string): KsiegowaniePlik => ({
    id: nextId++,
    monthKey: MONTH,
    kind: 'statement',
    status: 'ok',
    errorMessage: null,
    adresId,
    adresNazwa: nazwa,
    accountNumber: '1'.repeat(26),
    accountTypeName: null,
    bankId: null,
    bankName: 'ING',
    converterId: null,
    relPath: `x/${nextId}.xml`,
    fileName: `${nextId}.xml`,
    originalName: null,
    fileSize: 1,
    fileMtime: '2026-11-01T00:00:00Z',
    fileHash: `h${nextId}`,
    ignoredHashes: [],
    periodFrom: '2026-11-01',
    periodTo: '2026-11-30',
    scannedAt: '2026-12-01T00:00:00Z',
    scannedBy: null,
  });
  const adresy = [adres(1, 'Akacjowa'), adres(2, 'Brzozowa'), adres(3, 'Cisowa'), adres(4, 'Dębowa')];
  const failed = { status: 'error' as const, outputPath: '' };
  const { groups, totals } = groupByAddress(
    toBookingRows([conversion(1, failed), conversion(2, failed), conversion(4, { bookedInDom: true })], adresy),
    adresy,
    MONTH,
    [],
    [],
    [statement(1, 'Akacjowa'), statement(2, 'Brzozowa')],
    [],
    [mark(2, 'Brzozowa'), mark(3, 'Cisowa')],
  );
  const count: Record<BookingFilter, number> = {
    all: totals.rows,
    unbooked: totals.unbooked,
    ready: totals.ready,
    waiting: totals.waiting,
    dom: totals.dom,
    nofiles: totals.noFiles,
    nopdf: totals.noPdf,
    errors: totals.withErrors,
    excluded: totals.excluded,
  };

  it.each([...DEFAULT_BOOKING_TILE_ORDER])('%s', (tile) => {
    expect(count[tile]).toBe(groups.filter((g) => matchesBookingFilter(g, tile)).length);
  });

  it('leaves out a marked community that would have been under "Bez PDF" and "Błędy"', () => {
    const marked = byName(groups, 'Brzozowa');
    expect(marked.noPdf).toBeGreaterThan(0);
    expect(marked.errors).toBeGreaterThan(0);
    expect(totals.withErrors).toBe(1); // Akacjowa only
    expect(groups.filter((g) => matchesBookingFilter(g, 'nopdf')).map((g) => g.nazwa)).not.toContain('Brzozowa');
    expect(totals.excluded).toBe(2);
  });
});

describe('which mark belongs to the month', () => {
  const adresy = [adres(1, 'Akacjowa')];

  it('ignores a mark of another month — the community is back on the list', () => {
    const { groups, totals } = month(adresy, [], [mark(1, 'Akacjowa', '2026-10')]);
    expect(groups[0].nieksiegowalne).toBeNull();
    expect(totals.excluded).toBe(0);
    expect(totals.addresses).toBe(1);
  });

  it('finds the community by its name when the mark lost its id (a restored backup)', () => {
    const { groups } = month(adresy, [], [mark(null, 'Akacjowa')]);
    expect(groups[0].nieksiegowalne).not.toBeNull();
  });

  it('marks no catch-all bucket', () => {
    const { groups, totals } = month(adresy, [conversion(0, { adresId: null })], [mark(1, 'Akacjowa')]);
    const bucket = groups.find((g) => g.unassigned);
    expect(bucket?.nieksiegowalne ?? null).toBeNull();
    expect(totals.excluded).toBe(1);
  });
});

describe('the "Nieksięgowalne" tile', () => {
  it('is among the default tiles, and joins a saved order made before it existed', () => {
    expect(DEFAULT_BOOKING_TILE_ORDER).toContain('excluded');
    const saved = ['errors', 'all', 'unbooked', 'ready', 'waiting', 'dom', 'nofiles', 'nopdf'];
    expect(resolveBookingTileOrder(saved)).toEqual([...saved, 'excluded']);
  });
});
