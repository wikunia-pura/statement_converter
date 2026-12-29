import { describe, expect, it } from 'vitest';
import type { AddressBookingGroup } from './bookings';
import type { PocztaWiadomosc } from './poczta';
import type { PrzegladTyp, PrzegladWiersz } from './przeglady';
import {
  bezUkrytychWidzetow,
  dniOd,
  isZadanieUtkniete,
  itemyOsoby,
  ksiegowaniaDoOznaczenia,
  liczniki,
  licznikiZespolu,
  miesiacePulpitu,
  normalizujUstawieniaPulpitu,
  normalizujWidzety,
  osobaPoczty,
  sortKsiegowaniaPulpitu,
  wierszeWidzetow,
  wymagaUwagi,
  doZrobieniaMiesiaca,
  stanKsiegowania,
  stanMiesiaca,
  type PulpitWejscie,
} from './pulpit';
import type { Spotkanie, Zadanie } from './types';

const TERAZ = new Date(2026, 11, 21, 10, 0, 0); // 21 Dec 2026, 10:00 local
const USTAWIENIA = normalizujUstawieniaPulpitu(null);
const daysAgo = (n: number) => new Date(TERAZ.getTime() - n * 86_400_000).toISOString();

const zadanie = (id: number, extra: Partial<Zadanie> = {}): Zadanie =>
  ({
    id,
    tytul: `Z${id}`,
    opis: '',
    status: 'todo',
    priorytet: 'normal',
    pozycja: 0,
    przypisanyEmail: 'ala@x.pl',
    termin: null,
    zalaczniki: [],
    zarchiwizowane: false,
    spotkanieId: null,
    statusOd: daysAgo(1),
    createdBy: '',
    createdAt: daysAgo(30),
    updatedAt: daysAgo(1),
    updatedBy: '',
    ...extra,
  }) as Zadanie;

const spotkanie = (id: number, startsAt: Date, extra: Partial<Spotkanie> = {}): Spotkanie =>
  ({
    id,
    nazwa: `S${id}`,
    typId: null,
    startsAt: startsAt.toISOString(),
    endsAt: null,
    uczestnicy: [{ userId: 'u', email: 'Ala@x.pl' }],
    terminStatus: 'potwierdzony',
    terminZmienionyAt: null,
    terminZmianaOdczytanaAt: null,
    terminWysylki: null,
    materialyStatus: 'brak',
    ...extra,
  }) as unknown as Spotkanie;

const group = (nazwa: string, extra: Partial<AddressBookingGroup> = {}): AddressBookingGroup =>
  ({
    adresId: 1,
    key: nazwa,
    nazwa,
    unassigned: false,
    generated: 1,
    booked: 0,
    todo: 1,
    errors: 0,
    ready: 0,
    state: 'todo',
    priorityRank: null,
    nieksiegowalne: null,
    ...extra,
  }) as AddressBookingGroup;

const mail = (id: number, extra: Partial<PocztaWiadomosc> = {}): PocztaWiadomosc =>
  ({
    id,
    temat: `M${id}`,
    status: 'nowa',
    przypisanyEmail: null,
    wlascicielEmail: null,
    dataWiadomosci: daysAgo(id),
    ai: { wymagaDzialania: true, proponowanyEmail: 'ola@x.pl' },
    ...extra,
  }) as PocztaWiadomosc;

const wejscie = (extra: Partial<PulpitWejscie> = {}): PulpitWejscie => ({
  teraz: TERAZ,
  ustawienia: USTAWIENIA,
  zadania: [],
  spotkania: [],
  spotkaniaTypy: [],
  ksiegowania: [],
  poczta: [],
  przeglady: [],
  ...extra,
});

describe('settings', () => {
  it('falls back to the defaults for values out of range', () => {
    expect(normalizujUstawieniaPulpitu({ todoDni: 0, inProgressDni: 3.4 })).toMatchObject({ todoDni: 14, inProgressDni: 3 });
    expect(normalizujUstawieniaPulpitu({ todoDni: '30' as unknown as number, inProgressDni: 400 })).toMatchObject({
      todoDni: 30,
      inProgressDni: 7,
    });
  });
});

describe('stuck tasks', () => {
  it('counts from when the card entered its column, not its last edit', () => {
    const z = zadanie(1, { status: 'in_progress', statusOd: daysAgo(8), updatedAt: daysAgo(0) });
    expect(isZadanieUtkniete(z, USTAWIENIA, TERAZ)).toBe(true);
    expect(isZadanieUtkniete({ ...z, statusOd: daysAgo(7) }, USTAWIENIA, TERAZ)).toBe(false);
    expect(isZadanieUtkniete({ ...z, status: 'todo' }, USTAWIENIA, TERAZ)).toBe(false);
    expect(isZadanieUtkniete({ ...z, status: 'todo', statusOd: daysAgo(15) }, USTAWIENIA, TERAZ)).toBe(true);
    expect(isZadanieUtkniete({ ...z, status: 'done', statusOd: daysAgo(90) }, USTAWIENIA, TERAZ)).toBe(false);
    expect(isZadanieUtkniete({ ...z, zarchiwizowane: true }, USTAWIENIA, TERAZ)).toBe(false);
  });

  it('measures whole days', () => {
    expect(dniOd(daysAgo(2.5), TERAZ)).toBe(2);
    expect(dniOd('not a date', TERAZ)).toBe(0);
  });
});

describe('Księgowania', () => {
  it('chases the current month and the three before it', () => {
    expect(miesiacePulpitu(TERAZ)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
    expect(miesiacePulpitu(new Date(2026, 1, 3))).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
  });

  it('keeps only what still waits for DOM, with its assignee of that month', () => {
    const list = ksiegowaniaDoOznaczenia(
      [
        {
          monthKey: '2026-12',
          groups: [
            group('Lipowa 1'),
            group('Done 2', { state: 'done', todo: 0, booked: 1 }),
            group('Nieks 3', { nieksiegowalne: {} as never }),
            group('', { unassigned: true }),
            group('Pusta 4', { generated: 0, todo: 0, state: 'missing' }),
          ],
        },
        { monthKey: '2026-11', groups: [group('Lipowa 1')] },
      ],
      [
        { id: 1, monthKey: '2026-12', adresId: 1, adresNazwa: ' lipowa 1 ', email: 'Ala@x.pl', assignedBy: '' } as never,
      ],
    );
    expect(list.map((k) => [k.monthKey, k.group.nazwa, k.osoba, k.bezKonwersji])).toEqual([
      ['2026-12', 'Lipowa 1', 'ala@x.pl', false],
      ['2026-12', 'Pusta 4', '', true],
      ['2026-11', 'Lipowa 1', '', false],
    ]);
  });

  it('orders the widget by the priority queue, then files to tick, then name', () => {
    const wpis = (g: AddressBookingGroup) => ({ monthKey: '2026-12', group: g, osoba: '', bezKonwersji: g.generated === 0 });
    const sorted = sortKsiegowaniaPulpitu([
      wpis(group('C', { generated: 0, todo: 0 })),
      wpis(group('B')),
      wpis(group('A', { generated: 0, todo: 0 })),
      wpis(group('Z', { priorityRank: 2 })),
      wpis(group('Y', { priorityRank: 1, generated: 0, todo: 0 })),
    ]);
    expect(sorted.map((k) => k.group.nazwa)).toEqual(['Y', 'Z', 'B', 'A', 'C']);
  });
});

describe('mail', () => {
  it('belongs to its assignee, else to the owner or the proposal when action is needed', () => {
    expect(osobaPoczty(mail(1, { status: 'przypisana', przypisanyEmail: 'Ala@x.pl' }))).toBe('ala@x.pl');
    expect(osobaPoczty(mail(2))).toBe('ola@x.pl');
    expect(osobaPoczty(mail(3, { wlascicielEmail: 'ela@x.pl' }))).toBe('ela@x.pl');
    expect(osobaPoczty(mail(4, { ai: { wymagaDzialania: false } as never }))).toBeNull();
    expect(osobaPoczty(mail(5, { ai: null }))).toBeNull();
    expect(osobaPoczty(mail(6, { status: 'zalatwiona' }))).toBeNull();
    expect(osobaPoczty(mail(7, { ai: { wymagaDzialania: true, proponowanyEmail: null } as never }))).toBe('');
  });
});

describe('Wymaga uwagi', () => {
  const typ = { id: 9, nazwa: 'Kominiarski', dniOstrzezenia: 30 } as PrzegladTyp;
  const wiersz = (adresId: number, termin: string, status: PrzegladWiersz['status']) =>
    ({ adresId, adresNazwa: `A${adresId}`, termin, status }) as PrzegladWiersz;

  const d = wejscie({
    zadania: [
      zadanie(1, { termin: '2026-12-10' }),
      zadanie(2, { termin: '2026-12-01', przypisanyEmail: 'ola@x.pl' }),
      zadanie(3, { termin: '2026-12-21' }),
      // Overdue AND stuck: listed once, as overdue.
      zadanie(4, { termin: '2026-12-15', status: 'in_progress', statusOd: daysAgo(40) }),
      zadanie(5, { status: 'in_progress', statusOd: daysAgo(10) }),
      zadanie(6, { status: 'todo', statusOd: daysAgo(20), przypisanyEmail: null }),
      zadanie(7, { termin: '2026-12-01', status: 'done' }),
      zadanie(8, { termin: '2026-12-01', zarchiwizowane: true }),
      zadanie(9, { status: 'done', statusOd: daysAgo(3) }),
      zadanie(10, { status: 'done', statusOd: daysAgo(8) }),
    ],
    spotkania: [
      spotkanie(1, new Date(2026, 11, 21, 15, 0)),
      spotkanie(2, new Date(2026, 11, 28, 15, 0), { materialyStatus: 'w_przygotowaniu', terminWysylki: '2026-12-14' } as never),
      spotkanie(3, new Date(2026, 11, 20, 15, 0)),
      spotkanie(4, new Date(2026, 11, 21, 18, 0), { uczestnicy: [] }),
    ],
    przeglady: [{ typ, wiersze: [wiersz(1, '2026-11-30', 'po_terminie'), wiersz(2, '2026-12-21', 'wkrotce'), wiersz(3, '2027-01-10', 'wkrotce')] }],
    ksiegowania: [
      { monthKey: '2026-12', group: group('Lipowa 1'), osoba: 'ala@x.pl', bezKonwersji: false },
      { monthKey: '2026-10', group: group('Lipowa 1'), osoba: 'ala@x.pl', bezKonwersji: false },
      { monthKey: '2026-10', group: group('Brzozowa 2'), osoba: 'ala@x.pl', bezKonwersji: false },
      { monthKey: '2026-11', group: group('Lipowa 1'), osoba: '', bezKonwersji: false },
    ],
    poczta: [mail(2), mail(5, { status: 'przypisana', przypisanyEmail: 'ala@x.pl' }), mail(1, { ai: null })],
  });
  const items = wymagaUwagi(d);

  it('lists the groups in the agreed order, the longest-waiting first within each', () => {
    expect(items.map((i) => `${i.grupa}:${i.id}`)).toEqual([
      'po_terminie:p9-1', // 2026-11-30
      'po_terminie:z2', // 2026-12-01
      'po_terminie:z1', // 2026-12-10
      'po_terminie:s2', // materials due 2026-12-14
      'po_terminie:z4', // 2026-12-15
      'dom_zalegle:d2026-10|ala@x.pl',
      'dom_zalegle:d2026-11|',
      'dzis:p9-2',
      'dzis:z3',
      'dzis:s1',
      'dzis:s4',
      'utkniete:z6', // 20 days in To do
      'utkniete:z5', // 10 days in In progress
      'poczta:m5',
      'poczta:m2',
    ]);
    const dom = items.find((i) => i.id === 'd2026-10|ala@x.pl');
    expect(dom?.rodzaj === 'dom' && dom.wpisy.map((w) => w.group.nazwa)).toEqual(['Lipowa 1', 'Brzozowa 2']);
  });

  it("splits by person: mine, plus what nobody owns by nature; '' = given to nobody", () => {
    expect(itemyOsoby(items, 'ALA@x.pl').map((i) => i.id)).toEqual([
      'p9-1', 'z1', 's2', 'z4', 'd2026-10|ala@x.pl', 'p9-2', 'z3', 's1', 's4', 'z5', 'm5',
    ]);
    expect(itemyOsoby(items, 'ola@x.pl').map((i) => i.id)).toEqual(['p9-1', 'z2', 'p9-2', 's4', 'm2']);
    expect(itemyOsoby(items, '').map((i) => i.id)).toEqual(['d2026-11|', 'z6']);
  });

  it('leaves out what belongs to the widgets turned off', () => {
    expect(bezUkrytychWidzetow(items, [])).toEqual(items);
    expect(bezUkrytychWidzetow(items, ['poczta', 'zadania']).map((i) => i.id)).toEqual([
      'p9-1', 's2', 'd2026-10|ala@x.pl', 'd2026-11|', 'p9-2', 's1', 's4',
    ]);
    expect(bezUkrytychWidzetow(items, ['ksiegowania', 'kalendarz', 'przeglady']).every((i) => i.rodzaj === 'zadanie' || i.rodzaj === 'poczta')).toBe(true);
    expect(bezUkrytychWidzetow(items, ['ksiegowania', 'zadania', 'kalendarz', 'poczta', 'przeglady'])).toEqual([]);
  });

  it('counts the strip for a person, for nobody and for the team', () => {
    expect(liczniki(d, items, 'ala@x.pl')).toEqual({
      domBiezacy: 1,
      domZalegle: 2,
      zadaniaPoTerminie: 2,
      zadaniaUtkniete: 2, // 4 (also overdue) and 5
      spotkaniaDzis: 2, // 1, and 4 with nobody invited
      materialyPoTerminie: 1,
      poczta: 1,
      przegladyPoTerminie: 1,
      doneTydzien: 2, // 7 and 9; 10 left Done's week
    });
    expect(liczniki(d, items, null)).toMatchObject({ domBiezacy: 1, domZalegle: 3, zadaniaPoTerminie: 3, zadaniaUtkniete: 3, poczta: 2 });
    expect(liczniki(d, items, '')).toMatchObject({ domZalegle: 1, zadaniaUtkniete: 1, spotkaniaDzis: 0, przegladyPoTerminie: 0 });
    // The team view puts what nobody owns on the "nobody" row, once.
    expect(liczniki(d, items, 'ala@x.pl', true)).toMatchObject({ spotkaniaDzis: 1, przegladyPoTerminie: 0 });
    expect(liczniki(d, items, '', true)).toMatchObject({ spotkaniaDzis: 1, przegladyPoTerminie: 1 });
  });

  it('gives the team view a row per person with work, and one for nobody', () => {
    const rows = licznikiZespolu(d, items, ['ola@x.pl', 'ala@x.pl', 'ela@x.pl']);
    expect(rows.map((r) => r.email)).toEqual(['ola@x.pl', 'ala@x.pl', '']);
  });

  it('gives nobody a row for what only a widget turned off counts', () => {
    const osoby = (ukryte: Parameters<typeof licznikiZespolu>[3]) => licznikiZespolu(d, items, ['ola@x.pl', 'ala@x.pl'], ukryte).map((r) => r.email);
    // Ola has an overdue task and a mail, no communities.
    expect(osoby(['poczta'])).toEqual(['ola@x.pl', 'ala@x.pl', '']);
    expect(osoby(['poczta', 'zadania'])).toEqual(['ala@x.pl', '']);
    expect(osoby(['ksiegowania', 'zadania', 'kalendarz', 'poczta', 'przeglady'])).toEqual([]);
  });
});

describe('widget settings', () => {
  it('starts with Księgowania and Zadania only, the team table off', () => {
    const domyslne = {
      kolejnosc: ['ksiegowania', 'zadania', 'kalendarz', 'poczta', 'przeglady'],
      ukryte: ['kalendarz', 'poczta', 'przeglady'],
      zespol: false,
    };
    expect(normalizujWidzety(null)).toEqual(domyslne);
    expect(normalizujWidzety('garbage')).toEqual(domyslne);
    expect(normalizujWidzety({ kolejnosc: 'x', ukryte: 3 })).toEqual(domyslne);
  });

  it('keeps a choice saved before, which had no team table in it', () => {
    const kolejnosc = ['poczta', 'zadania', 'ksiegowania', 'kalendarz', 'przeglady'];
    expect(normalizujWidzety({ kolejnosc, ukryte: ['zadania'] })).toEqual({ kolejnosc, ukryte: ['zadania'], zespol: false });
    expect(normalizujWidzety({ kolejnosc, ukryte: [], zespol: true })).toEqual({ kolejnosc, ukryte: [], zespol: true });
  });

  it('drops what it does not know and hides a widget the saved choice never saw, unless on by default', () => {
    expect(normalizujWidzety({ kolejnosc: ['poczta', 'dawny', 'poczta'], ukryte: ['dawny'] })).toEqual({
      kolejnosc: ['poczta', 'ksiegowania', 'zadania', 'kalendarz', 'przeglady'],
      ukryte: ['kalendarz', 'przeglady'],
      zespol: false,
    });
  });
});

describe('wierszeWidzetow', () => {
  const maly = (w: string) => w === 'kalendarz';

  it('pairs left widgets with right groups, the calendar joining the widget after it', () => {
    expect(wierszeWidzetow(['ksiegowania', 'zadania'], ['kalendarz', 'poczta', 'przeglady'], maly)).toEqual([
      [['ksiegowania'], ['kalendarz', 'poczta']],
      [['zadania'], ['przeglady']],
    ]);
  });

  it('stacks a side\'s surplus into its last row', () => {
    expect(wierszeWidzetow(['ksiegowania'], ['kalendarz', 'poczta', 'przeglady'], maly)).toEqual([
      [['ksiegowania'], ['kalendarz', 'poczta', 'przeglady']],
    ]);
    expect(wierszeWidzetow(['ksiegowania', 'zadania'], ['poczta'], maly)).toEqual([[['ksiegowania', 'zadania'], ['poczta']]]);
  });

  it('a trailing calendar joins the widget before it', () => {
    expect(wierszeWidzetow(['ksiegowania', 'zadania'], ['poczta', 'przeglady', 'kalendarz'], maly)).toEqual([
      [['ksiegowania'], ['poczta']],
      [['zadania'], ['przeglady', 'kalendarz']],
    ]);
  });

  it('one empty side gives a single row', () => {
    expect(wierszeWidzetow([], ['kalendarz', 'poczta'], maly)).toEqual([[[], ['kalendarz', 'poczta']]]);
    expect(wierszeWidzetow([], [], maly)).toEqual([[[], []]]);
  });
});

describe('month bar and blockers', () => {
  const brak = (nazwa: string, extra: Partial<AddressBookingGroup> = {}) =>
    group(nazwa, { generated: 0, todo: 0, state: 'missing', statements: [], ...extra });

  it('puts each community in one state, in the order of the work', () => {
    expect(stanKsiegowania(group('A', { errors: 1, ready: 1 }))).toBe('errors');
    expect(stanKsiegowania(group('A', { ready: 1 }))).toBe('ready');
    expect(stanKsiegowania(group('A'))).toBe('waiting');
    expect(stanKsiegowania(group('A', { todo: 0, booked: 1, state: 'done' }))).toBe('dom');
    // A statement ticked without a conversion is done too.
    expect(stanKsiegowania(brak('A', { state: 'done' }))).toBe('dom');
    expect(stanKsiegowania(brak('A'))).toBe('nofiles');
    expect(stanKsiegowania(group('A', { errors: 1, nieksiegowalne: {} as AddressBookingGroup['nieksiegowalne'] }))).toBe('excluded');
  });

  it('counts the month without the bucket of rows with no community', () => {
    expect(stanMiesiaca([group('A'), group('B'), brak('C'), group('?', { unassigned: true })])).toEqual({
      errors: 0,
      ready: 0,
      waiting: 2,
      dom: 0,
      nofiles: 1,
      excluded: 0,
    });
  });

  it('lists what can be converted (K) or marked in DOM (Z) now', () => {
    const grupy = [
      group('Z zwykła'),
      group('K zwykła', { ready: 1, todo: 0 }),
      group('Z z priorytetem', { priorityRank: 1 }),
      group('Zrobiona', { todo: 0, booked: 1, state: 'done' }),
      group('Bez wyciągu', { generated: 0, todo: 0, state: 'missing', statements: [] }),
      group('Tylko błąd', { errors: 1, todo: 0, generated: 0 }),
      group('Nieksięgowalna', { ready: 1, nieksiegowalne: {} as AddressBookingGroup['nieksiegowalne'] }),
      group('?', { unassigned: true }),
    ];
    const lista = doZrobieniaMiesiaca('2026-12', grupy, [{ monthKey: '2026-12', adresNazwa: 'k zwykła', email: 'Ania@biuro.pl' }] as never);
    expect(lista.map((k) => k.group.nazwa)).toEqual(['Z z priorytetem', 'Z zwykła', 'K zwykła']);
    expect(lista[2].osoba).toBe('ania@biuro.pl');
  });
});
