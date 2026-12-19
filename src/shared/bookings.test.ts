import { describe, expect, it } from 'vitest';
import {
  AddressBookingGroup,
  arrangeBySection,
  banksOnList,
  communityBankOf,
  groupByAddress,
  hasCommunityNotes,
  leavesMonthUncovered,
  manualMarkOf,
  matchesBankFilter,
  priorConversionsOf,
  sectionOf,
  sortGroups,
  statusSectionOf,
  toBookingRows,
} from './bookings';
import { Adres, Bank, ConversionHistory, KsiegowanieUwaga, KsiegowaniePlik, KsiegowaniePriorytet } from './types';

const MONTH = '2026-11';

const adres = (id: number, nazwa: string, bankId: number | null = null): Adres => ({
  id,
  nazwa,
  bankId,
  createdAt: '2026-01-01T00:00:00Z',
});

const bank = (id: number, name: string): Bank => ({ id, name, converterId: 'x', createdAt: '2026-01-01T00:00:00Z' });

let nextId = 1;
const conversion = (adresId: number, bankName: string, monthKey = MONTH): ConversionHistory => ({
  id: nextId++,
  fileName: `wyciag-${nextId}.xml`,
  bankName,
  converterName: 'conv',
  status: 'success',
  inputPath: '/in',
  outputPath: `/out/${nextId}.txt`,
  convertedAt: `${monthKey}-15T10:00:00Z`,
  adresId,
  monthKey,
});

const statement = (adresId: number, nazwa: string, bankId: number | null, bankName: string | null): KsiegowaniePlik => ({
  id: nextId++,
  monthKey: MONTH,
  kind: 'statement',
  status: 'ok',
  errorMessage: null,
  adresId,
  adresNazwa: nazwa,
  accountNumber: '1'.repeat(26),
  accountTypeName: null,
  bankId,
  bankName,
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

const banks = [bank(1, 'ING'), bank(2, 'PKO BP'), bank(3, 'Millennium')];

function groupsFor(adresy: Adres[], history: ConversionHistory[], pliki: KsiegowaniePlik[] = []): AddressBookingGroup[] {
  return groupByAddress(toBookingRows(history, adresy), adresy, MONTH, [], [], pliki, banks).groups;
}

const byName = (groups: AddressBookingGroup[], nazwa: string) => groups.find((g) => g.nazwa === nazwa)!;

describe('communityBankOf', () => {
  it('counts a bank once whatever its case and spacing', () => {
    expect(communityBankOf(['PKO BP', 'pko  bp', null, ''], 'files')).toEqual({
      kind: 'bank',
      key: 'bank:pko bp',
      names: ['PKO BP'],
      source: 'files',
    });
  });

  it('names several banks and none', () => {
    expect(communityBankOf(['PKO BP', 'ING'], 'files')).toMatchObject({ kind: 'multi', key: 'multi', names: ['ING', 'PKO BP'] });
    expect(communityBankOf([], 'files')).toMatchObject({ kind: 'none', key: 'none', names: [], source: null });
  });
});

describe('the community bank on the Pulpit', () => {
  it("takes the address's own bank over its files", () => {
    const groups = groupsFor([adres(10, 'Lipowa 1', 2)], [conversion(10, 'ING')]);
    expect(byName(groups, 'Lipowa 1').bank).toMatchObject({ kind: 'bank', names: ['PKO BP'], source: 'adres' });
  });

  it("falls back to the month's statements (by today's bank name) and conversions", () => {
    const groups = groupsFor(
      [adres(10, 'Lipowa 1'), adres(11, 'Klonowa 2')],
      [conversion(11, 'ING'), conversion(11, 'Millennium')],
      [statement(10, 'Lipowa 1', 3, 'Millennium (stara nazwa)')],
    );
    expect(byName(groups, 'Lipowa 1').bank).toMatchObject({ kind: 'bank', names: ['Millennium'], source: 'files' });
    expect(byName(groups, 'Klonowa 2').bank).toMatchObject({ kind: 'multi', names: ['ING', 'Millennium'] });
  });

  it('uses the newest conversion of any month when the month has none, and knows no bank without files', () => {
    const groups = groupsFor(
      [adres(10, 'Lipowa 1'), adres(11, 'Klonowa 2')],
      [conversion(10, 'ING', '2026-08'), conversion(10, 'PKO BP', '2026-10')],
    );
    expect(byName(groups, 'Lipowa 1').bank).toMatchObject({ kind: 'bank', names: ['PKO BP'] });
    expect(byName(groups, 'Klonowa 2').bank).toMatchObject({ kind: 'none' });
  });
});

describe('bank order and sections', () => {
  const adresy = [
    adres(1, 'Akacjowa', 2),
    adres(2, 'Brzozowa', 1),
    adres(3, 'Cisowa'),
    adres(4, 'Dębowa', 1),
    adres(5, 'Grabowa'),
  ];
  const history = [conversion(5, 'ING'), conversion(5, 'PKO BP')];

  it("sorts by bank, then several banks, then no bank — by name within", () => {
    const sorted = sortGroups(groupsFor(adresy, history), 'bank', 'pl');
    expect(sorted.map((g) => g.nazwa)).toEqual(['Brzozowa', 'Dębowa', 'Akacjowa', 'Grabowa', 'Cisowa']);
  });

  it('gives the catch-all bucket no bank, whatever its files', () => {
    const stray: ConversionHistory = { ...conversion(99, 'ING'), adresId: null, adresNazwa: null, outputPath: '' };
    const groups = groupsFor(adresy, [...history, stray]);
    const bucket = groups.find((g) => g.unassigned)!;
    expect(bucket.bank.kind).toBe('none');
    expect(arrangeBySection(sortGroups(groups, 'name', 'pl'), 'pl', (g) => sectionOf(g, 'bank')).at(-1)).toBe(bucket);
  });

  it('keeps the order it was given inside each bank section', () => {
    const byRecentName = sortGroups(groupsFor(adresy, history), 'name', 'pl').reverse();
    expect(arrangeBySection(byRecentName, 'pl', (g) => sectionOf(g, 'bank')).map((g) => g.nazwa)).toEqual([
      'Dębowa',
      'Brzozowa',
      'Akacjowa',
      'Grabowa',
      'Cisowa',
    ]);
  });
});

describe('the bank filter', () => {
  const adresy = [adres(1, 'Akacjowa', 2), adres(2, 'Brzozowa'), adres(3, 'Cisowa')];
  const groups = groupsFor(adresy, [conversion(2, 'ING'), conversion(2, 'PKO BP')]);

  it('counts a community with several banks under each of them', () => {
    const pko = groups.filter((g) => matchesBankFilter(g, 'bank:pko bp')).map((g) => g.nazwa);
    expect(pko).toEqual(['Akacjowa', 'Brzozowa']);
    expect(groups.filter((g) => matchesBankFilter(g, 'multi')).map((g) => g.nazwa)).toEqual(['Brzozowa']);
    expect(groups.filter((g) => matchesBankFilter(g, 'none')).map((g) => g.nazwa)).toEqual(['Cisowa']);
    expect(groups.filter((g) => matchesBankFilter(g, 'all'))).toHaveLength(3);
  });

  it("shows the catch-all bucket only under 'all', never as a community with no bank", () => {
    const stray: ConversionHistory = { ...conversion(99, 'ING'), adresId: null, adresNazwa: null, outputPath: '' };
    const withBucket = groupsFor(adresy, [conversion(2, 'ING'), conversion(2, 'PKO BP'), stray]);
    const bucket = withBucket.find((g) => g.unassigned)!;
    expect(matchesBankFilter(bucket, 'all')).toBe(true);
    expect(matchesBankFilter(bucket, 'none')).toBe(false);
    expect(withBucket.filter((g) => matchesBankFilter(g, 'none')).map((g) => g.nazwa)).toEqual(['Cisowa']);
  });

  it("offers the banks on the list, and 'several' and 'none' only when there are such", () => {
    expect(banksOnList(groups, 'pl')).toEqual({
      banks: [
        { key: 'bank:ing', name: 'ING' },
        { key: 'bank:pko bp', name: 'PKO BP' },
      ],
      multi: true,
      none: true,
    });
  });
});

describe('the notes filter', () => {
  const adresy = [adres(1, 'Akacjowa'), adres(2, 'Brzozowa'), adres(3, 'Cisowa'), adres(4, 'Dębowa'), adres(5, 'Jesionowa')];
  const uwaga = (id: number, adresId: number, resolved: boolean): KsiegowanieUwaga => ({
    id,
    adresId,
    adresNazwa: adresy[adresId - 1].nazwa,
    tresc: 'Sprawdź saldo',
    createdBy: 'a@b.pl',
    createdAt: '2026-11-02T00:00:00Z',
    resolvedAt: resolved ? '2026-11-03T00:00:00Z' : null,
    resolvedBy: resolved ? 'a@b.pl' : null,
  });
  const priorytet = (id: number, adresId: number, notatka: string): KsiegowaniePriorytet => ({
    id,
    monthKey: MONTH,
    adresId,
    adresNazwa: adresy[adresId - 1].nazwa,
    position: id,
    notatka,
  });
  const { groups } = groupByAddress(
    [],
    adresy,
    MONTH,
    [priorytet(1, 2, 'najpierw ta'), priorytet(2, 3, '   '), priorytet(3, 5, 'ta też')],
    [uwaga(1, 1, false), uwaga(2, 4, true)],
    [],
    banks,
    [
      {
        id: 1,
        monthKey: MONTH,
        adresId: 5,
        adresNazwa: 'Jesionowa',
        createdBy: 'a@b.pl',
        createdAt: '2026-11-02T00:00:00Z',
      },
    ],
  );

  it('counts an open note and a written priority note — not a resolved note or an empty one', () => {
    expect(groups.filter(hasCommunityNotes).map((g) => g.nazwa)).toEqual(['Akacjowa', 'Brzozowa', 'Jesionowa']);
  });

  it('keeps a community marked "nieksięgowalna" when it has notes', () => {
    expect(byName(groups, 'Jesionowa').nieksiegowalne).not.toBeNull();
    expect(hasCommunityNotes(byName(groups, 'Jesionowa'))).toBe(true);
  });
});

describe('status sections', () => {
  const adresy = [adres(1, 'Akacjowa'), adres(2, 'Brzozowa'), adres(3, 'Cisowa'), adres(4, 'Dębowa')];
  const booked: ConversionHistory = { ...conversion(4, 'ING'), bookedInDom: true };
  const groups = groupsFor(
    adresy,
    [conversion(1, 'ING'), booked],
    [statement(2, 'Brzozowa', 1, 'ING')],
  );

  it("puts each community by its next step: a file for DOM, a statement to convert, nothing yet, all done", () => {
    const status = Object.fromEntries(groups.map((g) => [g.nazwa, statusSectionOf(g)]));
    expect(status).toEqual({ Akacjowa: 'todo', Brzozowa: 'ready', Cisowa: 'missing', Dębowa: 'done' });
  });

  it('puts a file waiting for DOM before a statement waiting for conversion', () => {
    const both = groupsFor(
      [adres(1, 'Akacjowa')],
      [conversion(1, 'ING')],
      [statement(1, 'Akacjowa', 1, 'ING')],
    )[0];
    expect(both.ready).toBeGreaterThan(0);
    expect(statusSectionOf(both)).toBe('todo');
  });

  it('orders the sections as the work goes', () => {
    const arranged = arrangeBySection(sortGroups(groups, 'name', 'pl'), 'pl', (g) => sectionOf(g, 'status'));
    expect(arranged.map((g) => g.nazwa)).toEqual(['Akacjowa', 'Brzozowa', 'Cisowa', 'Dębowa']);
  });
});

describe('earlier bookings of a statement in the Converter', () => {
  const adresy = [adres(1, 'Akacjowa')];
  const converted = (over: Partial<ConversionHistory>): ConversionHistory => ({ ...conversion(1, 'ING'), ...over });
  // What "Oznacz jako zaksięgowane" writes: the pinned statement's name and hash, no file, already in DOM.
  const manualMark = (over: Partial<ConversionHistory>): ConversionHistory =>
    converted({
      outputPath: '',
      converterName: '',
      manual: true,
      bookedInDom: true,
      bookedInDomAt: '2026-12-10T09:00:00Z',
      bookedInDomBy: 'Anna',
      ...over,
    });
  const priorOf = (history: ConversionHistory[], file: { fileName: string; hash: string | null }) =>
    priorConversionsOf(toBookingRows(history, adresy), file);

  it('finds a statement marked by hand as posted, by its content', () => {
    const prior = priorOf([manualMark({ fileName: 'listopad.xml', inputHash: 'abc' })], {
      fileName: 'renamed.xml',
      hash: 'abc',
    });
    expect(prior).toHaveLength(1);
    expect(manualMarkOf(prior)?.entry.bookedInDomBy).toBe('Anna');
  });

  it('finds a manual mark by name when it carries no hash', () => {
    const prior = priorOf([manualMark({ fileName: 'Listopad.xml', inputHash: null })], {
      fileName: 'listopad.xml',
      hash: 'abc',
    });
    expect(manualMarkOf(prior)).not.toBeNull();
  });

  it('does not take a manual mark of another file of the same name', () => {
    const prior = priorOf([manualMark({ fileName: 'listopad.xml', inputHash: 'other' })], {
      fileName: 'listopad.xml',
      hash: 'abc',
    });
    expect(prior).toEqual([]);
  });

  it('keeps a manual mark apart from the conversions of the same statement', () => {
    const prior = priorOf(
      [
        converted({ fileName: 'listopad.xml', inputHash: 'abc', convertedAt: '2026-12-01T10:00:00Z' }),
        manualMark({ fileName: 'listopad.xml', inputHash: 'abc', convertedAt: '2026-12-05T10:00:00Z', bookedInDomBy: 'Old' }),
        manualMark({ fileName: 'listopad.xml', inputHash: 'abc', convertedAt: '2026-12-10T10:00:00Z' }),
      ],
      { fileName: 'listopad.xml', hash: 'abc' },
    );
    expect(prior).toHaveLength(3);
    expect(manualMarkOf(prior)?.entry.convertedAt).toBe('2026-12-10T10:00:00Z');
  });

  it('has no manual mark when the statement was only converted', () => {
    const prior = priorOf([converted({ fileName: 'listopad.xml', inputHash: 'abc' })], {
      fileName: 'listopad.xml',
      hash: 'abc',
    });
    expect(prior).toHaveLength(1);
    expect(manualMarkOf(prior)).toBeNull();
  });
});

describe('leavesMonthUncovered', () => {
  const m = '2026-12';
  it('a statement through the whole month covers it', () => {
    expect(leavesMonthUncovered(m, [{ from: '2026-12-01', to: '2026-12-31' }])).toBe(false);
  });
  it('lets the first and last banking day be a few days off the edges', () => {
    // 1 Jan on a holiday: the first transaction on the 4th, three days short.
    expect(leavesMonthUncovered('2027-01', [{ from: '2027-01-04', to: '2027-01-29' }])).toBe(false);
    expect(leavesMonthUncovered(m, [{ from: '2026-12-02', to: '2026-12-29' }])).toBe(false);
  });
  it('flags a statement that stops mid-month', () => {
    expect(leavesMonthUncovered(m, [{ from: '2026-12-01', to: '2026-12-17' }])).toBe(true);
    expect(leavesMonthUncovered(m, [{ from: '2026-12-10', to: '2026-12-31' }])).toBe(true);
  });
  it('two statements that follow each other cover it together; a hole between them does not', () => {
    expect(
      leavesMonthUncovered(m, [
        { from: '2026-12-01', to: '2026-12-15' },
        { from: '2026-12-16', to: '2026-12-31' },
      ]),
    ).toBe(false);
    expect(
      leavesMonthUncovered(m, [
        { from: '2026-12-01', to: '2026-12-10' },
        { from: '2026-12-20', to: '2026-12-31' },
      ]),
    ).toBe(true);
  });
  it('clips a statement that runs over the month edge', () => {
    expect(leavesMonthUncovered(m, [{ from: '2026-11-28', to: '2027-01-02' }])).toBe(false);
  });
});

describe('partial months on the group', () => {
  const adresy = [adres(1, 'Alfa'), adres(2, 'Beta'), adres(3, 'Gamma')];
  const posted = (adresId: number, from: string | null, to: string | null, output: string): ConversionHistory => ({
    ...conversion(adresId, 'ING'),
    outputPath: `/out/${output}`,
    periodFrom: from,
    periodTo: to,
  });

  it('flags a community whose posted statement stops short of the month, and only that one', () => {
    const groups = groupsFor(adresy, [
      posted(1, '2026-11-01', '2026-11-17', 'Alfa_Eksploatacja_20261118_100000.txt'),
      posted(2, '2026-11-01', '2026-11-30', 'Beta_Eksploatacja_20261118_100000.txt'),
      posted(3, null, null, 'Gamma_Eksploatacja_20261118_100000.txt'),
    ]);
    expect(byName(groups, 'Alfa').partial).toBe(true);
    expect(byName(groups, 'Alfa').partialConversionIds.size).toBe(1);
    expect(byName(groups, 'Beta').partial).toBe(false);
    // Nothing known about the days: never flagged on a guess.
    expect(byName(groups, 'Gamma').partial).toBe(false);
  });

  it('two accounts are judged apart: a full one does not cover for a short one', () => {
    const groups = groupsFor(adresy, [
      posted(1, '2026-11-01', '2026-11-30', 'Alfa_Eksploatacja_20261118_100000.txt'),
      posted(1, '2026-11-01', '2026-11-10', 'Alfa_Remontowe_20261118_100000.txt'),
    ]);
    expect(byName(groups, 'Alfa').partial).toBe(true);
    expect(byName(groups, 'Alfa').partialConversionIds.size).toBe(1);
  });

  it('halves of one account that join up are a full month', () => {
    const groups = groupsFor(adresy, [
      posted(1, '2026-11-01', '2026-11-15', 'Alfa_Eksploatacja_20261116_100000.txt'),
      posted(1, '2026-11-16', '2026-11-30', 'Alfa_Eksploatacja_20261201_100000.txt'),
    ]);
    expect(byName(groups, 'Alfa').partial).toBe(false);
  });

  it('takes the days of the pinned statement when the record has none', () => {
    const plik = { ...statement(1, 'Alfa', null, 'ING'), periodFrom: '2026-11-01', periodTo: '2026-11-12' };
    const conv = { ...posted(1, null, null, 'Alfa_Eksploatacja_20261118_100000.txt'), fileName: plik.fileName, inputHash: plik.fileHash };
    const groups = groupsFor(adresy, [conv], [plik]);
    expect(byName(groups, 'Alfa').partial).toBe(true);
  });
});
