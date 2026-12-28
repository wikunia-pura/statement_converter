import { describe, expect, it } from 'vitest';
import {
  AddressBookingGroup,
  arrangeBySection,
  banksOnList,
  communityBankOf,
  groupByAddress,
  overlapsOfFiles,
  hasCommunityNotes,
  leavesMonthUncovered,
  accountMonthState,
  manualMarkOf,
  matchesBankFilter,
  priorConversionsOf,
  sectionOf,
  sortGroups,
  statementCoverage,
  statusSectionOf,
  toBookingRows,
} from './bookings';
import { Adres, Bank, ConversionHistory, KsiegowanieUwaga, KsiegowaniePlik, KsiegowaniePriorytet } from './types';
import type { StatementFacts } from './statement-facts';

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
  it('lets a statement skip only the weekends and holidays at the edges', () => {
    // 1 Jan a holiday, 2–3 Jan a weekend; 30–31 Jan a weekend.
    expect(leavesMonthUncovered('2027-01', [{ from: '2027-01-04', to: '2027-01-29' }])).toBe(false);
    // 2 Dec is a Wednesday: one banking day short is a hole (a wrong day picked in the export form).
    expect(leavesMonthUncovered(m, [{ from: '2026-12-02', to: '2026-12-31' }])).toBe(true);
    // 24–27 Dec are Christmas Eve, Christmas and a weekend, but 28–31 Dec are banking days.
    expect(leavesMonthUncovered(m, [{ from: '2026-12-01', to: '2026-12-23' }])).toBe(true);
  });
  it('a strict range (BOŚ export) may not leave out even a weekend', () => {
    expect(leavesMonthUncovered('2027-01', [{ from: '2027-01-04', to: '2027-01-31', strict: true }])).toBe(true);
    expect(leavesMonthUncovered('2027-01', [{ from: '2027-01-01', to: '2027-01-31', strict: true }])).toBe(false);
  });
  it('a balance that does not carry on from the previous statement leaves the month partial', () => {
    expect(
      leavesMonthUncovered(m, [
        {
          from: '2026-12-01',
          to: '2026-12-31',
          note: { kind: 'chain-broken', opening: 100, previousClosing: 50, previousTo: '2026-11-30' },
        },
      ]),
    ).toBe(true);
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

  // The period as the statement file declares it (PKO BP: :60F:/:62F:).
  const declared = (entry: ConversionHistory, from: string, to: string): ConversionHistory => ({
    ...entry,
    statementFacts: { converter: 'pko_mt940', account: null, from, to, opening: null, closing: null, number: null },
  });

  it('flags a community whose posted statement stops short of the month, and only that one', () => {
    const groups = groupsFor(adresy, [
      declared(posted(1, '2026-11-02', '2026-11-17', 'Alfa_Eksploatacja_20261118_100000.txt'), '2026-11-02', '2026-11-17'),
      declared(posted(2, '2026-11-05', '2026-11-27', 'Beta_Eksploatacja_20261118_100000.txt'), '2026-11-02', '2026-11-30'),
      posted(3, null, null, 'Gamma_Eksploatacja_20261118_100000.txt'),
    ]);
    expect(byName(groups, 'Alfa').partial).toBe(true);
    expect(byName(groups, 'Alfa').partialConversionIds.size).toBe(1);
    // The file covers the month; its operations' quiet days do not matter.
    expect(byName(groups, 'Beta').partial).toBe(false);
    // Nothing known about the days: never flagged on a guess.
    expect(byName(groups, 'Gamma').partial).toBe(false);
    expect(byName(groups, 'Gamma').unconfirmed).toBe(false);
  });

  it('days only from the operations are "unconfirmed", never "partial"', () => {
    const groups = groupsFor(adresy, [
      posted(1, '2026-11-02', '2026-11-17', 'Alfa_Eksploatacja_20261118_100000.txt'),
      posted(2, '2026-11-02', '2026-11-30', 'Beta_Eksploatacja_20261201_100000.txt'),
    ]);
    const alfa = byName(groups, 'Alfa');
    expect(alfa.partial).toBe(false);
    expect(alfa.unconfirmed).toBe(true);
    expect(alfa.unconfirmedConversionIds.size).toBe(1);
    // Operations on every banking day of the month leave nothing to doubt.
    expect(byName(groups, 'Beta').unconfirmed).toBe(false);
  });

  it('two accounts are judged apart: a full one does not cover for a short one', () => {
    const groups = groupsFor(adresy, [
      declared(posted(1, '2026-11-01', '2026-11-30', 'Alfa_Eksploatacja_20261118_100000.txt'), '2026-11-02', '2026-11-30'),
      declared(posted(1, '2026-11-01', '2026-11-10', 'Alfa_Remontowe_20261118_100000.txt'), '2026-11-02', '2026-11-10'),
    ]);
    expect(byName(groups, 'Alfa').partial).toBe(true);
    expect(byName(groups, 'Alfa').partialConversionIds.size).toBe(1);
  });

  it('halves of one account that join up are a full month', () => {
    const groups = groupsFor(adresy, [
      declared(posted(1, '2026-11-01', '2026-11-15', 'Alfa_Eksploatacja_20261116_100000.txt'), '2026-11-01', '2026-11-15'),
      declared(posted(1, '2026-11-16', '2026-11-30', 'Alfa_Eksploatacja_20261201_100000.txt'), '2026-11-16', '2026-11-30'),
    ]);
    expect(byName(groups, 'Alfa').partial).toBe(false);
    expect(byName(groups, 'Alfa').unconfirmed).toBe(false);
  });

  const ACCOUNT = '11222233334444555566667777';
  const ingFacts = (to: string, opening: number | null, closing: number | null, number: string | null = null): StatementFacts => ({
    converter: 'ing',
    account: ACCOUNT,
    from: null,
    to,
    opening,
    closing,
    number,
  });
  const withFacts = (entry: ConversionHistory, facts: StatementFacts): ConversionHistory => ({ ...entry, statementFacts: facts });

  it('a full-month statement whose first operation came late is not partial when the balance carries on', () => {
    const october = withFacts(
      { ...posted(1, '2026-10-01', '2026-10-31', 'Alfa_Eksploatacja_20261102_100000.txt'), monthKey: '2026-10' },
      ingFacts('2026-10-31', 1000, 5000),
    );
    const november = withFacts(posted(1, '2026-11-05', '2026-11-30', 'Alfa_Eksploatacja_20261201_100000.txt'), ingFacts('2026-11-30', 5000, 9000));
    const group = byName(groupsFor(adresy, [october, november]), 'Alfa');
    expect(group.partial).toBe(false);
    expect(group.periodByConversionId.get(november.id)).toMatchObject({ from: '2026-11-01', to: '2026-11-30', note: null });
  });

  it('a balance that does not match the previous statement flags the month, with both balances', () => {
    const october = withFacts(
      { ...posted(1, '2026-10-01', '2026-10-31', 'Alfa_Eksploatacja_20261102_100000.txt'), monthKey: '2026-10' },
      ingFacts('2026-10-31', 1000, 5000),
    );
    const november = withFacts(posted(1, '2026-11-02', '2026-11-30', 'Alfa_Eksploatacja_20261201_100000.txt'), ingFacts('2026-11-30', 4000, 9000));
    const group = byName(groupsFor(adresy, [october, november]), 'Alfa');
    expect(group.partial).toBe(true);
    expect(group.periodByConversionId.get(november.id)?.note).toEqual({
      kind: 'chain-broken',
      opening: 4000,
      previousClosing: 5000,
      previousTo: '2026-10-31',
    });
  });

  it('the first statement of an account: ING numbered by month starts on the 1st, otherwise on the first operation', () => {
    const numbered = withFacts(posted(1, '2026-11-09', '2026-11-30', 'Alfa_Eksploatacja_20261201_100000.txt'), ingFacts('2026-11-30', 0, 10, '00011'));
    expect(byName(groupsFor(adresy, [numbered]), 'Alfa').partial).toBe(false);
    const unnumbered = withFacts(posted(2, '2026-11-09', '2026-11-30', 'Beta_Eksploatacja_20261201_100000.txt'), {
      ...ingFacts('2026-11-30', 0, 10),
      account: '9'.repeat(26),
    });
    const beta = byName(groupsFor(adresy, [unnumbered]), 'Beta');
    expect(beta.partial).toBe(false);
    expect(beta.unconfirmed).toBe(true);
    expect(beta.periodByConversionId.get(unnumbered.id)?.note).toEqual({ kind: 'from-transactions' });
  });

  it('takes the days of the pinned statement when the record has none', () => {
    const plik = { ...statement(1, 'Alfa', null, 'ING'), periodFrom: '2026-11-01', periodTo: '2026-11-12' };
    const conv = { ...posted(1, null, null, 'Alfa_Eksploatacja_20261118_100000.txt'), fileName: plik.fileName, inputHash: plik.fileHash };
    const groups = groupsFor(adresy, [conv], [plik]);
    expect(byName(groups, 'Alfa').unconfirmed).toBe(true);
    expect(byName(groups, 'Alfa').periodByConversionId.get(conv.id)).toMatchObject({ from: '2026-11-01', to: '2026-11-12' });
  });

  it('prefers the pinned statement\'s facts, read under the name the bank gave the file', () => {
    const plik = {
      ...statement(1, 'Alfa', null, 'PKO BP'),
      periodFrom: '2026-11-04',
      periodTo: '2026-11-27',
      statementFacts: { converter: 'pko_mt940', account: null, from: '2026-11-03', to: '2026-11-30', opening: 1, closing: 2, number: '1' },
    };
    const conv = declared(
      { ...posted(1, null, null, 'Alfa_Eksploatacja_20261201_100000.txt'), fileName: plik.fileName, inputHash: plik.fileHash },
      '2026-11-04',
      '2026-11-27',
    );
    const group = byName(groupsFor(adresy, [conv], [plik]), 'Alfa');
    expect(group.periodByConversionId.get(conv.id)).toMatchObject({ from: '2026-11-03', to: '2026-11-30', note: null });
    // 2 November is a Monday: the export started a banking day late.
    expect(group.partial).toBe(true);
  });

  it('a pinned statement read without a header does not hide the record\'s own facts', () => {
    const plik = {
      ...statement(1, 'Alfa', null, 'PKO BP'),
      statementFacts: { converter: 'pko_mt940', account: null, from: null, to: null, opening: null, closing: null, number: null },
    };
    const conv = declared(
      { ...posted(1, null, null, 'Alfa_Eksploatacja_20261201_100000.txt'), fileName: plik.fileName, inputHash: plik.fileHash },
      '2026-11-02',
      '2026-11-30',
    );
    const group = byName(groupsFor(adresy, [conv], [plik]), 'Alfa');
    expect(group.periodByConversionId.get(conv.id)).toMatchObject({ from: '2026-11-02', to: '2026-11-30', note: null });
    expect(group.partial).toBe(false);
  });

  it('a record whose file was read nowhere takes the range PKO BP named its archive after', () => {
    const named = (entry: ConversionHistory, file: string): ConversionHistory => ({ ...entry, inputPath: `W:\\Wyciągi\\PKO\\${file}` });
    // The first part of the month read from its file, the whole month only by its name.
    const first = declared(posted(1, null, null, 'Alfa_Eksploatacja_20261113_100000.txt'), '2026-11-02', '2026-11-12');
    const whole = named(posted(1, '2026-11-03', '2026-11-27', 'Alfa_Eksploatacja_20261210_100000.txt'), 'Raporty_MT940_20261102_20261130(1).zip');
    const alfa = byName(groupsFor(adresy, [first, whole]), 'Alfa');
    expect(alfa.periodByConversionId.get(whole.id)).toMatchObject({ from: '2026-11-02', to: '2026-11-30', note: null });
    expect(alfa.partial).toBe(false);
    expect(alfa.unconfirmed).toBe(false);
    // A name the bank did not give it says nothing: the operations' days, as before.
    const renamed = named(posted(2, '2026-11-03', '2026-11-27', 'Beta_Eksploatacja_20261210_100000.txt'), 'Beta_Eksploatacja_2026-11.zip');
    expect(byName(groupsFor(adresy, [renamed]), 'Beta').periodByConversionId.get(renamed.id)?.note).toEqual({ kind: 'from-transactions' });
    // A range named short of the month is a statement exported short.
    const short = named(posted(3, '2026-11-03', '2026-11-12', 'Gamma_Eksploatacja_20261113_100000.txt'), 'Raporty_MT940_20261102_20261112.zip');
    expect(byName(groupsFor(adresy, [short]), 'Gamma').partial).toBe(true);
  });

  it('statements of one account number cover the month together whatever their output was named', () => {
    const onAccount = (entry: ConversionHistory, account: string | null, from: string, to: string): ConversionHistory => ({
      ...entry,
      statementFacts: { converter: 'pko_mt940', account, from, to, opening: null, closing: null, number: null },
    });
    const first = onAccount(posted(1, null, null, 'Alfa_Eksploatacja_2_20261113_100000.txt'), '111', '2026-11-02', '2026-11-12');
    const later = onAccount(posted(1, null, null, 'Alfa_Eksploatacja_20261207_100000.txt'), '111', '2026-11-02', '2026-11-30');
    // A middle report read without its number goes with the account its type was seen on.
    const middle = posted(1, '2026-11-13', '2026-11-19', 'Alfa_Eksploatacja_2_20261120_100000.txt');
    const alfa = byName(groupsFor(adresy, [first, middle, later]), 'Alfa');
    expect(alfa.partial).toBe(false);
    expect(alfa.unconfirmed).toBe(false);
    // Two account numbers never cover each other's days.
    const other = onAccount(posted(2, null, null, 'Beta_Eksploatacja_20261113_100000.txt'), '111', '2026-11-02', '2026-11-12');
    const second = onAccount(posted(2, null, null, 'Beta_Eksploatacja_20261207_100000.txt'), '222', '2026-11-02', '2026-11-30');
    expect(byName(groupsFor(adresy, [other, second]), 'Beta').partialConversionIds).toEqual(new Set([other.id]));
  });
});

describe('accountMonthState', () => {
  const m = '2026-11';
  it('a hole the files prove is partial; one only the operations show is unconfirmed', () => {
    expect(accountMonthState(m, [{ from: '2026-11-03', to: '2026-11-30', note: null }])).toBe('partial');
    expect(accountMonthState(m, [{ from: '2026-11-03', to: '2026-11-30', note: { kind: 'from-transactions' } }])).toBe('unconfirmed');
    expect(accountMonthState(m, [{ from: '2026-11-02', to: '2026-11-30', note: { kind: 'from-transactions' } }])).toBe('full');
  });
  it('an old conversion whose operations lie within a confirmed statement cannot excuse the days it leaves', () => {
    expect(
      accountMonthState(m, [
        { from: '2026-11-02', to: '2026-11-10', note: null },
        { from: '2026-11-03', to: '2026-11-08', note: { kind: 'from-transactions' } },
      ]),
    ).toBe('partial');
    expect(
      accountMonthState(m, [
        { from: '2026-11-02', to: '2026-11-10', note: null },
        { from: '2026-11-03', to: '2026-11-25', note: { kind: 'from-transactions' } },
      ]),
    ).toBe('unconfirmed');
  });
  it('a broken balance chain is partial even when the days look whole', () => {
    expect(
      accountMonthState(m, [
        { from: '2026-11-01', to: '2026-11-30', note: { kind: 'chain-broken', opening: 1, previousClosing: 2, previousTo: '2026-10-31' } },
      ]),
    ).toBe('partial');
  });
});

describe('statementCoverage', () => {
  const tx = { from: '2026-11-09', to: '2026-11-27' };
  const facts = (over: Partial<StatementFacts>): StatementFacts => ({
    converter: 'ing',
    account: '1'.repeat(26),
    from: null,
    to: '2026-11-30',
    opening: 500,
    closing: 900,
    number: null,
    ...over,
  });

  it('a file that states its period is taken at its word; BOŚ strictly', () => {
    expect(statementCoverage(facts({ converter: 'bnp_xml', from: '2026-11-01' }), tx, [])).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      strict: false,
      note: null,
    });
    expect(statementCoverage(facts({ converter: 'bos_xml', from: '2026-11-03' }), tx, [])?.strict).toBe(true);
  });

  it('the start is the day after a previous statement whose closing balance is this opening', () => {
    expect(statementCoverage(facts({}), tx, [{ to: '2026-10-31', closing: 500 }])).toMatchObject({ from: '2026-11-01', note: null });
    expect(statementCoverage(facts({ converter: 'pko_sa' }), tx, [{ to: '2026-11-15', closing: 500 }])).toMatchObject({
      from: '2026-11-16',
      note: null,
    });
  });

  it('a previous statement two months back says nothing about the month between', () => {
    expect(statementCoverage(facts({}), tx, [{ to: '2026-09-30', closing: 500 }])).toMatchObject({
      from: '2026-11-09',
      note: { kind: 'from-transactions' },
    });
  });

  it('ING/Alior statement number N in month N starts on the 1st; PKO SA has no number to go by', () => {
    expect(statementCoverage(facts({ converter: 'alior', number: '11' }), tx, [])).toMatchObject({ from: '2026-11-01', note: null });
    expect(statementCoverage(facts({ number: '00010' }), tx, [])?.note).toEqual({ kind: 'from-transactions' });
    expect(statementCoverage(facts({ converter: 'pko_sa' }), tx, [])?.note).toEqual({ kind: 'from-transactions' });
  });

  it('a start nobody knows — no previous statement, no operation dates — is unknown, not the last day', () => {
    expect(statementCoverage(facts({ converter: 'pko_sa' }), null, [])).toBeNull();
  });

  it('PKO BP daily reports without the bank\'s name start where the previous statement ends, by its balance — the end is the last operation', () => {
    const daily = facts({ converter: 'pko_mt940', to: '2026-11-27' });
    expect(statementCoverage(daily, tx, [{ to: '2026-10-30', closing: 500 }])).toMatchObject({
      from: '2026-10-31',
      to: '2026-11-27',
      note: { kind: 'end-from-transactions' },
    });
  });

  it('a BNP range export starts by the balance chain too, and its end is the last operation', () => {
    const range = facts({ converter: 'bnp_xml', to: '2026-11-27' });
    expect(statementCoverage(range, tx, [{ to: '2026-10-31', closing: 500 }])).toMatchObject({
      from: '2026-11-01',
      to: '2026-11-27',
      note: { kind: 'end-from-transactions' },
    });
  });

  it('a part of the month converted on its own does not break the chain an older statement carries on', () => {
    // Latest first: 1–20.11 converted alone (closing 700), then October (closing 500 = this opening).
    const previous = [
      { to: '2026-11-20', closing: 700 },
      { to: '2026-10-31', closing: 500 },
    ];
    expect(statementCoverage(facts({}), tx, previous)).toMatchObject({ from: '2026-11-01', note: null });
    // None carries on: broken against the latest.
    expect(statementCoverage(facts({ opening: 1 }), tx, previous)?.note).toEqual({
      kind: 'chain-broken',
      opening: 1,
      previousClosing: 700,
      previousTo: '2026-11-20',
    });
  });

  it('without facts, the transactions — noted as such; without either, nothing', () => {
    expect(statementCoverage(null, tx, [])).toEqual({ ...tx, strict: false, note: { kind: 'from-transactions' } });
    expect(statementCoverage(null, null, [])).toBeNull();
  });
});

describe('overlapping statements of one account', () => {
  const adresy = [adres(1, 'Alfa')];
  const MAIN = '1'.repeat(26);
  const REPAIR = '2'.repeat(26);
  const factsOf = (from: string | null, to: string, over: Partial<StatementFacts> = {}): StatementFacts => ({
    converter: 'pko_mt940',
    account: MAIN,
    from,
    to,
    opening: null,
    closing: null,
    number: null,
    ...over,
  });
  const made = (statementFacts: StatementFacts | null, over: Partial<ConversionHistory> = {}): ConversionHistory => {
    const entry = conversion(1, 'PKO BP');
    return {
      ...entry,
      outputPath: '/out/Alfa_Eksploatacja_20261118_100000.txt',
      inputHash: `hash-${entry.id}`,
      statementFacts,
      ...over,
    };
  };
  const pinned = (statementFacts: StatementFacts, over: Partial<KsiegowaniePlik> = {}): KsiegowaniePlik => ({
    ...statement(1, 'Alfa', 2, 'PKO BP'),
    accountNumber: statementFacts.account,
    periodFrom: statementFacts.from,
    periodTo: statementFacts.to,
    statementFacts,
    ...over,
  });
  const overlapsOf = (history: ConversionHistory[], pliki: KsiegowaniePlik[] = [], month = MONTH) =>
    groupByAddress(toBookingRows(history, adresy), adresy, month, [], [], pliki, banks).groups[0].overlaps;

  it('finds the overlaps of the files about to be booked, and says which side is in DOM', () => {
    const a = made(factsOf('2026-11-01', '2026-11-18'), { bookedInDom: true });
    const b = made(factsOf('2026-11-15', '2026-11-30'));
    const other = made(factsOf('2026-11-01', '2026-11-30', { account: REPAIR }));
    const waiting = pinned(factsOf('2026-11-17', '2026-11-20'));
    const overlaps = overlapsOf([b, a, other], [waiting]);
    const of = (files: Parameters<typeof overlapsOfFiles>[1]) => overlapsOfFiles({ overlaps, discardedOverlaps: [] }, files);
    expect(overlaps).toHaveLength(3);
    expect(of({ conversionIds: [a.id] })).toHaveLength(2);
    expect(of({ plikIds: [waiting.id] })).toHaveLength(2);
    expect(of({ conversionIds: [other.id] })).toEqual([]);
    expect(of({ plikIds: [a.id + 100000] })).toEqual([]);
    const ab = of({ conversionIds: [b.id] }).find((o) => o.first.conversionIds.includes(a.id));
    expect([ab?.first.inDom, ab?.second.inDom]).toEqual([true, false]);
  });

  it('one to the 18th and one from the 15th share 15–18', () => {
    const [a, b] = [made(factsOf('2026-11-01', '2026-11-18')), made(factsOf('2026-11-15', '2026-11-30'))];
    expect(overlapsOf([b, a])).toEqual([
      expect.objectContaining({
        from: '2026-11-15',
        to: '2026-11-18',
        account: MAIN,
        accountType: 'Eksploatacja',
        first: expect.objectContaining({ fileName: a.fileName, conversionIds: [a.id] }),
        second: expect.objectContaining({ fileName: b.fileName, conversionIds: [b.id] }),
      }),
    ]);
  });

  it('statements one after the other do not overlap', () => {
    expect(overlapsOf([made(factsOf('2026-11-01', '2026-11-14')), made(factsOf('2026-11-15', '2026-11-30'))])).toEqual([]);
  });

  it('two accounts are never compared, by number or by type', () => {
    expect(
      overlapsOf([made(factsOf('2026-11-01', '2026-11-30')), made(factsOf('2026-11-01', '2026-11-30', { account: REPAIR }))]),
    ).toEqual([]);
    const typed = (type: string, from: string, to: string) =>
      made(factsOf(from, to, { account: null }), { outputPath: `/out/Alfa_${type}_20261118_100000.txt` });
    expect(overlapsOf([typed('Eksploatacja', '2026-11-01', '2026-11-18'), typed('Remontowe', '2026-11-15', '2026-11-30')])).toEqual([]);
    expect(overlapsOf([typed('Remontowe', '2026-11-01', '2026-11-18'), typed('Remontowe', '2026-11-15', '2026-11-30')])).toMatchObject([
      { account: null, accountType: 'Remontowe' },
    ]);
  });

  it('one account under two output names is one account', () => {
    const second = made(factsOf('2026-11-15', '2026-11-30'), { outputPath: '/out/Alfa_Eksploatacja_2_20261201_100000.txt' });
    expect(overlapsOf([made(factsOf('2026-11-01', '2026-11-18')), second])).toHaveLength(1);
  });

  it('the same statement converted or downloaded again is no overlap', () => {
    const facts = factsOf('2026-11-01', '2026-11-18');
    expect(overlapsOf([made(facts, { inputHash: 'x' }), made(facts, { inputHash: 'x' })])).toEqual([]);
    expect(overlapsOf([made(facts), made(facts)])).toEqual([]);
    // An old record known only by its operations, all of them within the statement.
    expect(overlapsOf([made(facts), made(null, { periodFrom: '2026-11-03', periodTo: '2026-11-17' })])).toEqual([]);
  });

  it('a shared edge day is fine when the balance carries on, and an overlap when it does not', () => {
    const first = made(factsOf('2026-11-01', '2026-11-15', { opening: 100, closing: 500 }));
    expect(overlapsOf([first, made(factsOf('2026-11-15', '2026-11-30', { opening: 500, closing: 900 }))])).toEqual([]);
    expect(overlapsOf([first, made(factsOf('2026-11-15', '2026-11-30', { opening: 450, closing: 900 }))])).toHaveLength(1);
  });

  it('a bank that writes no start: the operations of the shared days show it', () => {
    const ing = (to: string, opening: number, closing: number, periodFrom: string) =>
      made(factsOf(null, to, { converter: 'ing', opening, closing }), { periodFrom, periodTo: to });
    expect(overlapsOf([ing('2026-11-18', 100, 500, '2026-11-02'), ing('2026-11-30', 300, 900, '2026-11-16')])).toMatchObject([
      { from: '2026-11-16', to: '2026-11-18' },
    ]);
  });

  it('a pinned statement counts before it is converted, and not once its conversion was discarded', () => {
    const [p, q] = [pinned(factsOf('2026-11-01', '2026-11-18')), pinned(factsOf('2026-11-15', '2026-11-30'))];
    expect(overlapsOf([], [p, q])).toMatchObject([
      { first: { plikIds: [p.id], conversionIds: [] }, second: { plikIds: [q.id], conversionIds: [] } },
    ]);
    const thrown = made(null, { inputHash: q.fileHash, discardedAt: '2026-12-01T10:00:00Z' });
    expect(overlapsOf([thrown], [p, q])).toEqual([]);
    // Discarded by mistake, it still waits for a conversion: converting IT warns, converting the other does not.
    const group = groupByAddress(toBookingRows([thrown], adresy), adresy, MONTH, [], [], [p, q], banks).groups[0];
    expect(group.statements.filter((s) => !s.conversion).map((s) => s.plik.id)).toContain(q.id);
    expect(overlapsOfFiles(group, { plikIds: [q.id] })).toMatchObject([{ from: '2026-11-15', to: '2026-11-18' }]);
    expect(overlapsOfFiles(group, { plikIds: [p.id] })).toEqual([]);
  });

  it('a discarded conversion resolves the overlap', () => {
    const a = made(factsOf('2026-11-01', '2026-11-18'));
    const b = made(factsOf('2026-11-15', '2026-11-30'), { discardedAt: '2026-12-01T10:00:00Z' });
    expect(overlapsOf([a, b])).toEqual([]);
  });

  it('runs across the edge of two months, and shows in both and in no other', () => {
    const history = [
      made(factsOf('2026-10-23', '2026-11-03'), { monthKey: '2026-10' }),
      made(factsOf('2026-11-02', '2026-11-30')),
    ];
    expect(overlapsOf(history)).toMatchObject([{ from: '2026-11-02', to: '2026-11-03' }]);
    expect(overlapsOf(history, [], '2026-10')).toHaveLength(1);
    expect(overlapsOf(history, [], '2026-12')).toEqual([]);
  });

  it('a conversion discarded long ago under a reused file name does not hide a new pinned statement', () => {
    const p = pinned(factsOf('2026-11-01', '2026-11-18'));
    const q = pinned(factsOf('2026-11-15', '2026-11-30'), { fileName: 'operacje.xml', originalName: 'export.xml' });
    const thrown = (convertedAt: string, fileName: string) =>
      made(null, { fileName, inputHash: undefined, convertedAt, discardedAt: '2026-12-01T10:00:00Z' });
    expect(overlapsOf([thrown('2026-06-10T10:00:00Z', 'operacje.xml')], [p, q])).toHaveLength(1);
    // Made after the file last changed, under the name it came with: that very statement.
    expect(overlapsOf([thrown('2026-11-20T10:00:00Z', 'export.xml')], [p, q])).toEqual([]);
  });

  it('a pinned statement is compared with an old conversion of its account type', () => {
    const old = made(null, { periodFrom: '2026-11-02', periodTo: '2026-11-18' });
    const p = pinned(factsOf('2026-11-15', '2026-11-30'), { accountTypeName: 'Eksploatacja' });
    expect(overlapsOf([old], [p])).toMatchObject([{ account: MAIN, from: '2026-11-15', to: '2026-11-18' }]);
    expect(overlapsOf([old], [{ ...p, accountTypeName: 'Remontowe' }])).toEqual([]);
  });

  it('a community renamed since: its old name is no account type', () => {
    const old = (name: string, from: string, to: string) =>
      made(factsOf(from, to, { account: null }), { adresNazwa: 'Dawna Alfa', outputPath: `/out/${name}_20261118_100000.txt` });
    expect(overlapsOf([old('Dawna_Alfa', '2026-11-01', '2026-11-18'), old('Dawna_Alfa', '2026-11-15', '2026-11-30')])).toEqual([]);
    const renamed = made(factsOf('2026-11-15', '2026-11-30', { account: null }), { adresNazwa: 'Alfa' });
    expect(overlapsOf([old('Dawna_Alfa_Eksploatacja', '2026-11-01', '2026-11-18'), renamed])).toHaveLength(1);
  });

  it('one statement pinned twice: both files are marked', () => {
    const p = pinned(factsOf('2026-11-01', '2026-11-18'), { fileName: 'a.xml' });
    const again = pinned(factsOf('2026-11-01', '2026-11-18'), { fileName: 'a.xml' });
    const found = overlapsOf([], [p, again, pinned(factsOf('2026-11-15', '2026-11-30'))]);
    expect(found).toHaveLength(1);
    expect([...found[0].first.plikIds].sort()).toEqual([p.id, again.id].sort());
  });

  it('once the shorter part is discarded, its balance no longer makes the month partial', () => {
    const ing = (to: string, opening: number, closing: number, over: Partial<ConversionHistory> = {}) =>
      made(factsOf(null, to, { converter: 'ing', number: '11', opening, closing }), { periodFrom: '2026-11-02', periodTo: to, ...over });
    const groupOf = (history: ConversionHistory[]) =>
      groupByAddress(toBookingRows(history, adresy), adresy, MONTH, [], [], [], banks).groups[0];
    const whole = ing('2026-11-30', 100, 900);
    expect(groupOf([ing('2026-11-12', 100, 500), whole]).partial).toBe(true);
    const resolved = groupOf([ing('2026-11-12', 100, 500, { discardedAt: '2026-12-01T10:00:00Z' }), whole]);
    expect(resolved.overlaps).toEqual([]);
    expect(resolved.partial).toBe(false);
  });

  it('the same file converted twice is one overlap naming both conversions', () => {
    const facts = factsOf('2026-11-01', '2026-11-18');
    const [a, b] = [made(facts, { fileName: 'a.zip', inputHash: 'x' }), made(facts, { fileName: 'a.zip', inputHash: 'x' })];
    const found = overlapsOf([a, b, made(factsOf('2026-11-15', '2026-11-30'))]);
    expect(found).toHaveLength(1);
    expect([...found[0].first.conversionIds].sort()).toEqual([a.id, b.id].sort());
  });
});
