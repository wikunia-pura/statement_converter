import { describe, expect, it } from 'vitest';
import {
  dniMiedzy,
  dodajMiesiace,
  licznikiStatusow,
  nazwaTypuZajeta,
  normalizePrzeglad,
  normalizePrzegladTyp,
  normalizePrzegladWspolnota,
  pasujeDoSzukania,
  proponowanyTermin,
  sortWiersze,
  statusTerminu,
  wierszPrzegladu,
  wierszeTypu,
  type Przeglad,
  type PrzegladTyp,
  type PrzegladWspolnota,
} from './przeglady';

const typ = (over: Partial<PrzegladTyp> = {}): PrzegladTyp => ({
  id: 1,
  nazwa: 'Kominiarski',
  okresMiesiace: 12,
  dniOstrzezenia: 30,
  opis: '',
  kolejnosc: 0,
  createdBy: '',
  createdAt: '2026-01-01T00:00:00Z',
  ...over,
});

let nextId = 1;
const przeglad = (over: Partial<Przeglad> = {}): Przeglad => ({
  id: nextId++,
  typId: 1,
  adresId: 10,
  adresNazwa: 'Testowa 1',
  dataPrzegladu: '2026-01-15',
  terminNastepnego: '2027-01-15',
  wykonawca: '',
  opis: '',
  dodanyBy: '',
  dodanyAt: '2026-01-15T10:00:00Z',
  zmienionyBy: '',
  zmienionyAt: '2026-01-15T10:00:00Z',
  ...over,
});

const ustawienia = (over: Partial<PrzegladWspolnota> = {}): PrzegladWspolnota => ({
  id: 1,
  typId: 1,
  adresId: 10,
  adresNazwa: 'Testowa 1',
  nieDotyczy: false,
  terminReczny: null,
  zmienionyBy: '',
  zmienionyAt: '',
  ...over,
});

const ADRES = { id: 10, nazwa: 'Testowa 1' };

describe('dodajMiesiace', () => {
  it('adds whole months and years', () => {
    expect(dodajMiesiace('2026-03-10', 12)).toBe('2027-03-10');
    expect(dodajMiesiace('2026-11-30', 3)).toBe('2027-02-28');
    expect(dodajMiesiace('2026-12-05', 1)).toBe('2027-01-05');
  });

  it('keeps to the last day of a shorter month', () => {
    expect(dodajMiesiace('2027-01-31', 1)).toBe('2027-02-28');
    expect(dodajMiesiace('2028-01-31', 1)).toBe('2028-02-29');
    expect(dodajMiesiace('2026-08-31', 1)).toBe('2026-09-30');
  });
});

describe('proponowanyTermin', () => {
  it('counts from the kind cycle', () => {
    expect(proponowanyTermin({ okresMiesiace: 6 }, '2026-02-01')).toBe('2026-08-01');
  });
  it('suggests nothing without a cycle or a valid day', () => {
    expect(proponowanyTermin({ okresMiesiace: null }, '2026-02-01')).toBeNull();
    expect(proponowanyTermin({ okresMiesiace: 12 }, '2026-02-30')).toBeNull();
  });
});

describe('dniMiedzy and statusTerminu', () => {
  it('counts days across months', () => {
    expect(dniMiedzy('2026-12-19', '2027-01-18')).toBe(30);
    expect(dniMiedzy('2026-12-19', '2026-12-18')).toBe(-1);
  });

  it('tells overdue, due soon and further off apart', () => {
    expect(statusTerminu('2026-12-18', '2026-12-19', 30)).toBe('po_terminie');
    expect(statusTerminu('2026-12-19', '2026-12-19', 30)).toBe('wkrotce');
    expect(statusTerminu('2027-01-18', '2026-12-19', 30)).toBe('wkrotce');
    expect(statusTerminu('2027-01-19', '2026-12-19', 30)).toBe('ok');
    expect(statusTerminu(null, '2026-12-19', 30)).toBe('brak');
  });
});

describe('normalizing', () => {
  it('trims a kind and keeps numbers in range', () => {
    expect(normalizePrzegladTyp({ nazwa: '  Gazowy   roczny ', okresMiesiace: '12', dniOstrzezenia: 14, opis: ' x ' })).toEqual({
      nazwa: 'Gazowy roczny',
      okresMiesiace: 12,
      dniOstrzezenia: 14,
      opis: 'x',
    });
    expect(normalizePrzegladTyp({ nazwa: 'A', okresMiesiace: 0, dniOstrzezenia: 9999 })).toMatchObject({
      okresMiesiace: null,
      dniOstrzezenia: 30,
    });
    expect(normalizePrzegladTyp({ nazwa: 'A', okresMiesiace: '' })).toMatchObject({ okresMiesiace: null });
  });

  it('refuses an inspection without a real day and drops a deadline before it', () => {
    expect(normalizePrzeglad({ dataPrzegladu: '2026-02-30' })).toBeNull();
    expect(normalizePrzeglad({ dataPrzegladu: '2026-05-10', terminNastepnego: '2026-05-01' })).toMatchObject({
      terminNastepnego: null,
    });
    expect(normalizePrzeglad({ dataPrzegladu: '2026-05-10', terminNastepnego: '2027-05-10', wykonawca: ' Firma ' })).toEqual({
      dataPrzegladu: '2026-05-10',
      terminNastepnego: '2027-05-10',
      wykonawca: 'Firma',
      opis: '',
    });
  });

  it('reads the settings strictly', () => {
    expect(normalizePrzegladWspolnota({ nieDotyczy: 'true', terminReczny: 'jutro' })).toEqual({
      nieDotyczy: false,
      terminReczny: null,
    });
  });

  it('finds a name clash ignoring case and spacing', () => {
    const typy = [typ({ id: 1, nazwa: 'Kominiarski' }), typ({ id: 2, nazwa: 'Gazowy' })];
    expect(nazwaTypuZajeta(typy, ' kominiarski ')).toBe(true);
    expect(nazwaTypuZajeta(typy, 'Kominiarski', 1)).toBe(false);
    expect(nazwaTypuZajeta(typy, 'Elektryczny')).toBe(false);
  });
});

describe('wierszPrzegladu', () => {
  it('takes the deadline from the newest inspection', () => {
    const w = wierszPrzegladu(
      typ(),
      ADRES,
      [
        przeglad({ dataPrzegladu: '2025-01-10', terminNastepnego: '2026-01-10' }),
        przeglad({ dataPrzegladu: '2026-01-12', terminNastepnego: '2027-01-12' }),
      ],
      null,
      '2026-12-19',
    );
    expect(w).toMatchObject({ termin: '2027-01-12', zrodloTerminu: 'przeglad', status: 'wkrotce', dni: 24 });
    expect(w.ostatni?.dataPrzegladu).toBe('2026-01-12');
    expect(w.historia.map((p) => p.dataPrzegladu)).toEqual(['2026-01-12', '2025-01-10']);
  });

  it('lets a deadline set by hand win', () => {
    const w = wierszPrzegladu(typ(), ADRES, [przeglad({ terminNastepnego: '2027-06-01' })], ustawienia({ terminReczny: '2026-12-01' }), '2026-12-19');
    expect(w).toMatchObject({ termin: '2026-12-01', zrodloTerminu: 'reczny', status: 'po_terminie', dni: -18 });
  });

  it('has no deadline without inspections and none when it does not apply', () => {
    expect(wierszPrzegladu(typ(), ADRES, [], null, '2026-12-19')).toMatchObject({ status: 'brak', termin: null, dni: null });
    expect(
      wierszPrzegladu(typ(), ADRES, [przeglad({ terminNastepnego: '2026-01-01' })], ustawienia({ nieDotyczy: true }), '2026-12-19'),
    ).toMatchObject({ status: 'nie_dotyczy', termin: null, dni: null });
  });
});

describe('the list of a kind', () => {
  const adresy = [
    { id: 1, nazwa: 'Bukowa 2' },
    { id: 2, nazwa: 'Akacjowa 10' },
    { id: 3, nazwa: 'Cisowa 3' },
    { id: 4, nazwa: 'Dębowa 4' },
    { id: 5, nazwa: 'Akacjowa 9' },
  ];
  const stan = {
    przeglady: [
      przeglad({ adresId: 1, terminNastepnego: '2027-06-01', wykonawca: 'Kominy Test', opis: 'drożność przewodów' }),
      przeglad({ adresId: 2, terminNastepnego: '2026-11-01' }),
      przeglad({ adresId: 3, terminNastepnego: '2027-01-05' }),
      // Another kind: not on this list.
      przeglad({ typId: 2, adresId: 5, terminNastepnego: '2020-01-01' }),
    ],
    wspolnoty: [ustawienia({ adresId: 4, nieDotyczy: true })],
  };
  const wiersze = wierszeTypu(typ(), adresy, stan, '2026-12-19');

  it('lists every community, recorded or not', () => {
    expect(wiersze).toHaveLength(5);
    expect(licznikiStatusow(wiersze)).toEqual({ po_terminie: 1, wkrotce: 1, ok: 1, brak: 1, nie_dotyczy: 1 });
  });

  it('puts the most urgent first, then those without a deadline, then those it does not apply to', () => {
    expect(sortWiersze(wiersze).map((w) => w.adresNazwa)).toEqual([
      'Akacjowa 10',
      'Cisowa 3',
      'Bukowa 2',
      'Akacjowa 9',
      'Dębowa 4',
    ]);
    expect(sortWiersze(wiersze, 'nazwa').map((w) => w.adresNazwa)).toEqual([
      'Akacjowa 9',
      'Akacjowa 10',
      'Bukowa 2',
      'Cisowa 3',
      'Dębowa 4',
    ]);
  });

  it('searches the name, the contractor and the notes without Polish letters', () => {
    const bukowa = wiersze.find((w) => w.adresId === 1)!;
    expect(pasujeDoSzukania(bukowa, 'kominy')).toBe(true);
    expect(pasujeDoSzukania(bukowa, 'droznosc bukowa')).toBe(true);
    expect(pasujeDoSzukania(bukowa, 'gaz')).toBe(false);
    expect(pasujeDoSzukania(bukowa, '  ')).toBe(true);
  });
});
