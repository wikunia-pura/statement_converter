/**
 * Pozwy sądowe — the arithmetic that goes to court. The fixture is invented: the
 * shape of a real "lokinfo" export (an opening balance the year's payments do not
 * cover, months the payments overshoot, a utilities settlement mid-year, two gaps
 * the columns do not explain), none of its amounts.
 */
import { describe, expect, it } from 'vitest';
import {
  PozewHistoria,
  PozewPlik,
  PozewPrzelew,
  PozewWejscie,
  PozewWierszXls,
  PozwyStawka,
  dzien,
  duplikatPozwu,
  formatGr,
  miesiaceZTytulu,
  normalizePozewDane,
  obliczPozew,
  odsetkiOd,
  parsujArkusz,
  parsujStopyNbp,
  peseleWpisane,
  poprawnyPesel,
  przelewyHistorii,
  przelewyMiesiaca,
  uzycieHistorii,
  pustyPozew,
  rokZNazwyPliku,
  roznicePlikow,
  stawkiUstawowe,
  terminPlatnosci,
  uporzadkujDecyzje,
} from './pozwy';
import { kartaPozwu } from './pozwy-karta';

/** Rates as art. 481 § 2 KC gave them around the fixture's year (NBP reference + 5.5). */
const STAWKI: PozwyStawka[] = [
  { obowiazujeOd: '2016-01-01', stopaReferencyjna: 1.5, stawka: 7 },
  { obowiazujeOd: '2025-11-06', stopaReferencyjna: 4.25, stawka: 9.75 },
  { obowiazujeOd: '2025-12-04', stopaReferencyjna: 4.0, stawka: 9.5 },
  { obowiazujeOd: '2026-03-05', stopaReferencyjna: 3.75, stawka: 9.25 },
];

/** [wn, wn_r, ma, hidden gap] per month 0–12; saldo and saldo_nar follow. */
const MIESIACE: [number, number, number, number][] = [
  [1500, 0, 0, 0],
  [400, 0, 380, 0],
  [450, 0, 0, 0],
  [450, 0, 600, 0],
  [455.5, 0, 470, 0],
  [455.5, 0, 0, 0],
  [455.5, 210.4, 0, 0],
  [460, 0, 0, 0],
  [461.2, 0, 0, 0],
  [520, 0, 0, 180.55],
  [520, 0, 0, 0],
  [520, 0, 0, 90.1],
  [520, 0, 0, 0],
];

const r2 = (x: number) => Math.round(x * 100) / 100;

function plik(rok: number, miesiace = MIESIACE, otwarcie?: number): PozewPlik {
  let nar = 0;
  const wiersze: PozewWierszXls[] = miesiace.map(([wn0, wnR, ma, gap], mies) => {
    const wn = mies === 0 && otwarcie !== undefined ? otwarcie : wn0;
    const saldo = r2(wn + wnR - ma + gap);
    nar = r2(nar + saldo);
    return { mies, wn, wnR, ma, saldo, saldoNar: nar };
  });
  const suma = (f: (w: PozewWierszXls) => number) => r2(wiersze.reduce((s, w) => s + f(w), 0));
  return {
    nazwa: `lokinfo_007_${rok}1208_120000.xls`,
    rok,
    wiersze,
    podsumowanie: { mies: 13, wn: suma((w) => w.wn), wnR: suma((w) => w.wnR), ma: suma((w) => w.ma), saldo: 0, saldoNar: nar },
    wczytano: '2026-12-08T12:00:00.000Z',
    wczytal: 'test',
  };
}

function wejscie(extra: Partial<PozewWejscie> = {}): PozewWejscie {
  return {
    pliki: [plik(2026)],
    dzienPlatnosci: 10,
    odsetkiNaDzien: '2026-10-10',
    terminyMediow: {},
    roznice: {
      '2026-9': { rodzaj: 'odsetki', kwota: 18055, nazwa: '', termin: '' },
      '2026-11': { rodzaj: 'odsetki', kwota: 9010, nazwa: '', termin: '' },
    },
    przypisania: {},
    ksiegowania: null,
    stawki: STAWKI,
    ...extra,
  };
}

const poz = (w: ReturnType<typeof obliczPozew>, id: string) => w.pozycje.find((p) => p.id === id)!;

describe('obliczPozew — allocation', () => {
  it('pays the oldest debts first, so the year\'s payments only reduce the opening balance', () => {
    const w = obliczPozew(wejscie());
    expect(w.problemy).toEqual([]);
    expect(w.gotowy).toBe(true);
    // 1500 − (380 + 600 + 470) = 50 of last year's debt is left, booked to its December.
    expect(poz(w, 'saldo:2025-12')).toMatchObject({ naliczenie: 150000, pozostalo: 5000, termin: '2025-12-10' });
    expect(poz(w, 'czynsz:2026-01').pozostalo).toBe(40000);
    expect(poz(w, 'czynsz:2026-03').pozostalo).toBe(45000);
    expect(w.odKiedy).toBe('2025-12');
    expect(w.doKiedy).toBe('2026-12');
  });

  it('is counted to the last month the file charges, not to the last row it has', () => {
    const bezGrudnia = MIESIACE.map((m, i): [number, number, number, number] => (i === 12 ? [0, 0, 0, 0] : m));
    const w = obliczPozew(wejscie({ pliki: [plik(2026, bezGrudnia)] }));
    expect(w.doKiedy).toBe('2026-11');
    expect(obliczPozew(wejscie({ pliki: [] })).doKiedy).toBeNull();
  });

  it('leaves booked interest out of the principal and checks the rest against the closing balance', () => {
    const w = obliczPozew(wejscie());
    expect(w.odsetkiZaksiegowane).toBe(18055 + 9010);
    expect(w.saldoKoncowe).toBe(619875);
    expect(w.naleznoscGlowna).toBe(619875 - 27065);
    expect(w.nadplata).toBe(0);
  });

  it('blocks the card until every gap is named', () => {
    const w = obliczPozew(wejscie({ roznice: {} }));
    expect(w.gotowy).toBe(false);
    expect(w.problemy.filter((p) => p.kod === 'roznicaBezDecyzji').map((p) => p.kod === 'roznicaBezDecyzji' && p.miesiac)).toEqual([
      '2026-09',
      '2026-11',
    ]);
  });

  it('a gap named another charge becomes a debt of its own with its due date', () => {
    const w = obliczPozew(
      wejscie({
        roznice: {
          '2026-9': { rodzaj: 'naleznosc', kwota: 18055, nazwa: 'Koszty upomnienia', termin: '2026-09-20' },
          '2026-11': { rodzaj: 'odsetki', kwota: 9010, nazwa: '', termin: '' },
        },
      }),
    );
    expect(w.gotowy).toBe(true);
    expect(poz(w, 'inne:2026-09')).toMatchObject({ naliczenie: 18055, termin: '2026-09-20', nazwa: 'Koszty upomnienia' });
    expect(w.naleznoscGlowna).toBe(619875 - 9010);
  });

  it('a utilities settlement falls due on the payment day of the next month unless set', () => {
    const w = obliczPozew(wejscie());
    expect(poz(w, 'media:2026-06')).toMatchObject({ naliczenie: 21040, termin: '2026-07-10' });
    const own = obliczPozew(wejscie({ terminyMediow: { '2026-6': '2026-09-10' } }));
    expect(poz(own, 'media:2026-06').termin).toBe('2026-09-10');
    expect(own.inne.map((p) => p.id)).toEqual(['media:2026-06']);
  });

  it('a utilities overpayment goes to the oldest debt', () => {
    const miesiace = MIESIACE.map((m) => [...m] as [number, number, number, number]);
    miesiace[6][1] = -30;
    const w = obliczPozew(wejscie({ pliki: [plik(2026, miesiace)] }));
    expect(w.gotowy).toBe(true);
    expect(poz(w, 'saldo:2025-12').pozostalo).toBe(2000);
  });

  it('a payment whose title names a month pays that month; the rest goes to the oldest', () => {
    const w = obliczPozew(
      wejscie({
        ksiegowania: {
          sprawdzono: '2026-12-08T12:00:00.000Z',
          sprawdzil: 'test',
          adresNazwa: 'Wspólnota Testowa 1',
          lokal: '7',
          lata: [2026],
          miesiace: ['2026-01', '2026-03', '2026-04'],
          nieczytelne: [],
          przelewy: [
            { data: '2026-03-12', kwota: 450, tytul: 'CZYNSZ ZA LUTY 2026 LOK. 7', konto: '204-000007', plik: 'a.txt' },
            { data: '2026-03-20', kwota: 150, tytul: 'wplata', konto: '204-000007', plik: 'a.txt' },
          ],
        },
      }),
    );
    expect(w.gotowy).toBe(true);
    const marzec = w.wplaty.filter((x) => x.miesiac === '2026-03');
    expect(marzec.map((x) => [x.id, x.kwota, x.cel, x.celZ])).toEqual([
      ['2026-03#1', 45000, '2026-02', 'tytul'],
      ['2026-03#2', 15000, 'najstarsze', 'domyslny'],
    ]);
    expect(poz(w, 'czynsz:2026-02').pozostalo).toBe(0);
    // 1500 − 380 − 150 − 470 = 500 of the opening balance stays.
    expect(poz(w, 'saldo:2025-12').pozostalo).toBe(50000);
    // The principal does not change — only where it sits.
    expect(w.naleznoscGlowna).toBe(619875 - 27065);
  });

  it('the user\'s choice wins over the title, and "najstarsze" undoes an earmark', () => {
    const ks = {
      sprawdzono: 'x',
      sprawdzil: 'test',
      adresNazwa: 'Wspólnota Testowa 1',
      lokal: '7',
      lata: [2026],
      miesiace: ['2026-03'],
      nieczytelne: [],
      przelewy: [{ data: '2026-03-12', kwota: 600, tytul: 'czynsz za luty', konto: '204-000007', plik: 'a.txt' }],
    };
    const tytul = obliczPozew(wejscie({ ksiegowania: ks }));
    expect(poz(tytul, 'czynsz:2026-02').pozostalo).toBe(0);
    const user = obliczPozew(wejscie({ ksiegowania: ks, przypisania: { '2026-03#1': 'najstarsze' } }));
    expect(poz(user, 'czynsz:2026-02').pozostalo).toBe(45000);
    expect(user.wplaty.find((x) => x.id === '2026-03#1')?.celZ).toBe('uzytkownik');
  });

  it('confirming the automatic target keeps every amount where it was and makes it the user\'s', () => {
    const ks = {
      sprawdzono: 'x',
      sprawdzil: 'test',
      adresNazwa: 'Wspólnota Testowa 1',
      lokal: '7',
      lata: [2026],
      miesiace: ['2026-03'],
      nieczytelne: [],
      przelewy: [
        { data: '2026-03-12', kwota: 450, tytul: 'czynsz za luty', konto: '204-000007', plik: 'a.txt' },
        { data: '2026-03-20', kwota: 150, tytul: 'wplata', konto: '204-000007', plik: 'a.txt' },
      ],
    };
    const auto = obliczPozew(wejscie({ ksiegowania: ks }));
    // What "Potwierdź" does: each payment's current target becomes the user's choice — the title's month and the oldest alike.
    const przypisania = Object.fromEntries(auto.wplaty.map((x) => [x.id, x.cel]));
    expect(Object.values(przypisania)).toEqual(expect.arrayContaining(['2026-02', 'najstarsze']));
    const potwierdzone = obliczPozew(wejscie({ ksiegowania: ks, przypisania }));
    expect(potwierdzone.wplaty.every((x) => x.celZ === 'uzytkownik')).toBe(true);
    const bezZrodla = (w: typeof auto) => w.wplaty.map(({ celZ: _celZ, ...x }) => x);
    expect(bezZrodla(potwierdzone)).toEqual(bezZrodla(auto));
    expect(potwierdzone.pozycje).toEqual(auto.pozycje);
    expect(potwierdzone.naleznoscGlowna).toBe(auto.naleznoscGlowna);
    expect(potwierdzone.odsetki).toBe(auto.odsetki);
    expect(potwierdzone.grupy).toEqual(auto.grupy);
  });

  it('transfers that do not add up to the month\'s payments leave it one part, with a warning', () => {
    const w = obliczPozew(
      wejscie({
        ksiegowania: {
          sprawdzono: 'x',
          sprawdzil: 'test',
          adresNazwa: 'Wspólnota Testowa 1',
          lokal: '7',
          lata: [2026],
          miesiace: ['2026-03'],
          nieczytelne: [],
          przelewy: [{ data: '2026-03-12', kwota: 450, tytul: 'czynsz za luty', konto: '204-000007', plik: 'a.txt' }],
        },
      }),
    );
    expect(w.wplaty.find((x) => x.miesiac === '2026-03')).toMatchObject({ id: '2026-03', cel: 'najstarsze', zrodlo: 'xls' });
    expect(w.problemy.some((p) => p.kod === 'przelewyNiezgodne')).toBe(true);
    expect(w.gotowy).toBe(true);
    expect(w.miesiace.find((m) => m.klucz === '2026-01')?.bezKsiegowania).toBe(true);
  });

  it('a payment earmarked for a later month waits for that month\'s rent', () => {
    const w = obliczPozew(
      wejscie({
        przypisania: { '2026-04': '2026-05' },
      }),
    );
    expect(poz(w, 'czynsz:2026-05').pozostalo).toBe(0);
    expect(w.wplaty.find((x) => x.id === '2026-04')?.zaliczono).toEqual([
      { pozycjaId: 'czynsz:2026-05', kwota: 45550 },
      { pozycjaId: 'saldo:2025-12', kwota: 1450 },
    ]);
  });

  it('a payment held for a month with no rent goes to the oldest debts, and says so', () => {
    const bezCzynszuWMaju = MIESIACE.map((m, i) => (i === 5 ? ([0, m[1], m[2], m[3]] as typeof m) : m));
    const w = obliczPozew(wejscie({ pliki: [plik(2026, bezCzynszuWMaju)], przypisania: { '2026-04': '2026-05' } }));
    const wplata = w.wplaty.find((x) => x.id === '2026-04')!;
    expect(wplata.celNiedostepny).toBe(true);
    expect(w.problemy).toContainEqual({ kod: 'celNiedostepny', wplataId: '2026-04', cel: '2026-05', blokuje: false });
    expect(wplata.zaliczono.reduce((s, z) => s + z.kwota, 0)).toBe(47000);
  });
});

describe('obliczPozew — a bank history', () => {
  const zBanku = (data: string, kwota: number, tytul: string): PozewPrzelew => ({
    data,
    kwota,
    tytul,
    konto: '',
    plik: 'historia.pdf',
    zHistorii: true,
  });
  const historia = (przelewy: PozewPrzelew[], plik = 'historia.pdf'): PozewHistoria => ({
    plik,
    wczytano: '2026-12-23T10:00:00.000Z',
    wczytal: 'test',
    przelewy,
    pominiete: 0,
  });
  const ks = (przelewy: PozewPrzelew[]) => ({
    sprawdzono: 'x',
    sprawdzil: 'test',
    adresNazwa: 'Wspólnota Testowa 1',
    lokal: '7',
    lata: [2026],
    miesiace: ['2026-03'],
    nieczytelne: [],
    przelewy,
  });
  const zKsiegowan = (data: string, kwota: number, tytul: string): PozewPrzelew => ({ data, kwota, tytul, konto: '204-000007', plik: 'a.txt' });

  it('gives the titles of a month Księgowania has no statement of', () => {
    const w = obliczPozew(
      wejscie({
        ksiegowania: ks([]),
        historie: [historia([zBanku('2026-03-12', 450, 'CZYNSZ ZA LUTY 2026'), zBanku('2026-03-20', 150, 'wplata')])],
      }),
    );
    expect(w.gotowy).toBe(true);
    const marzec = w.wplaty.filter((x) => x.miesiac === '2026-03');
    expect(marzec.map((x) => [x.id, x.kwota, x.cel, x.przelew?.zHistorii])).toEqual([
      ['2026-03#1', 45000, '2026-02', true],
      ['2026-03#2', 15000, 'najstarsze', true],
    ]);
    expect(poz(w, 'czynsz:2026-02').pozostalo).toBe(0);
    expect(w.naleznoscGlowna).toBe(619875 - 27065);
  });

  it('works without any Księgowania check at all', () => {
    const w = obliczPozew(wejscie({ historie: [historia([zBanku('2026-03-12', 600, 'czynsz za luty')])] }));
    expect(w.wplaty.find((x) => x.miesiac === '2026-03')).toMatchObject({ id: '2026-03#1', cel: '2026-02', zrodlo: 'przelew' });
    expect(w.miesiace.find((m) => m.klucz === '2026-03')?.bezKsiegowania).toBe(false);
  });

  it('never overrides Księgowania\'s transfers when they add up', () => {
    const k = [zKsiegowan('2026-03-12', 600, 'wplata')];
    const w = obliczPozew(wejscie({ ksiegowania: ks(k), historie: [historia([zBanku('2026-03-12', 600, 'czynsz za luty')])] }));
    expect(w.miesiace.find((m) => m.klucz === '2026-03')?.przelewy).toEqual(k);
    expect(w.wplaty.find((x) => x.miesiac === '2026-03')?.cel).toBe('najstarsze');
  });

  it('completes Księgowania with what only the history has, counting a transfer both show once', () => {
    const k = [zKsiegowan('2026-03-12', 450, 'czynsz za luty'), zKsiegowan('2026-03-25', 100, 'odsetki')];
    const h = [zBanku('2026-03-13', 450, 'CZYNSZ ZA LUTY'), zBanku('2026-03-20', 150, 'wplata')];
    expect(przelewyMiesiaca(70000, k, h)).toEqual([k[0], h[1], k[1]]);
    // The history alone adds up: it stands for the month.
    expect(przelewyMiesiaca(60000, k, h)).toEqual(h);
    // Nothing adds up: Księgowania's are shown.
    expect(przelewyMiesiaca(80000, k, h)).toEqual(k);
    // Nothing in Księgowania and nothing adds up: the history stays out.
    expect(przelewyMiesiaca(80000, [], h)).toEqual([]);
  });

  it('a history that does not add up stays out of the month, which is left as it was', () => {
    const h = historia([zBanku('2026-03-12', 450, 'czynsz za luty'), zBanku('2026-03-14', 9999, 'other flat')]);
    const w = obliczPozew(wejscie({ ksiegowania: ks([]), historie: [h] }));
    const bez = obliczPozew(wejscie({ ksiegowania: ks([]) }));
    expect(w).toEqual(bez);
    expect(w.problemy.some((p) => p.kod === 'przelewyNiezgodne')).toBe(false);
  });

  it('tells where a history was used, not needed, or did not fit', () => {
    const h = historia([
      zBanku('2026-01-12', 1, 'other flat'),
      zBanku('2026-02-12', 50, 'a month without payments'),
      zBanku('2026-03-12', 600, 'czynsz za luty'),
      zBanku('2026-04-03', 470, 'wplata'),
      zBanku('2031-01-01', 5, 'out of the period'),
    ]);
    // The fixture pays 380 in January, 600 in March and 470 in April; Księgowania has April.
    const k = { ...ks([zKsiegowan('2026-04-03', 470, 'wplata')]), miesiace: ['2026-04'] };
    const w = obliczPozew(wejscie({ ksiegowania: k, historie: [h] }));
    expect(uzycieHistorii(w, h)).toEqual({ uzyte: ['2026-03'], zKsiegowan: ['2026-04'], niepasujace: ['2026-01'] });
  });

  it('two histories of overlapping periods count a transfer once, yet keep two equal transfers of one history', () => {
    const a = zBanku('2026-03-12', 300, 'czynsz');
    const b = zBanku('2026-04-02', 470, 'czynsz kwiecien');
    expect(przelewyHistorii([historia([a, a]), historia([{ ...a, tytul: ' CZYNSZ ' }, b], 'druga.pdf')])).toEqual([a, a, b]);
  });

  it('attaching or removing a history sends the targets of the months it changes back to automatic', () => {
    const d = {
      ...pustyPozew('2026-12-01'),
      dluznik: { imieNazwisko: 'Jan Testowy', pesele: [''], lokal: '7', adres: '' },
      pliki: [plik(2026)],
      roznice: wejscie().roznice,
      przypisania: { '2026-03': '2026-02', '2026-04': '2026-05' } as Record<string, string>,
    };
    const z = { ...d, historie: [historia([zBanku('2026-03-12', 600, 'czynsz za luty')])] };
    const dodana = uporzadkujDecyzje(d, z, 'Wspólnota Testowa 1');
    expect(dodana.wycofane.przypisania).toEqual(['2026-03']);
    expect(dodana.dane.przypisania).toEqual({ '2026-04': '2026-05' });
    // A history of a month Księgowania already explains changes nothing there.
    const zKs = { ...d, ksiegowania: ks([zKsiegowan('2026-03-12', 600, 'wplata')]) };
    const obie = { ...zKs, historie: [historia([zBanku('2026-03-12', 600, 'czynsz za luty')])] };
    expect(uporzadkujDecyzje(zKs, obie, 'Wspólnota Testowa 1').wycofane.przypisania).toEqual([]);
  });

  it('is kept by the record, its transfers marked as the history\'s', () => {
    const d = normalizePozewDane(
      { historie: [{ plik: 'h.pdf', wczytano: 'x', wczytal: 'y', pominiete: 2, przelewy: [{ data: '2026-03-12', kwota: 600, tytul: 't', konto: '1' }] }] },
      '2026-12-01',
    );
    expect(d.historie).toEqual([
      { plik: 'h.pdf', wczytano: 'x', wczytal: 'y', pominiete: 2, przelewy: [{ data: '2026-03-12', kwota: 600, tytul: 't', konto: '', plik: '', zHistorii: true }] },
    ]);
    expect(normalizePozewDane({}, '2026-12-01').historie).toEqual([]);
  });
});

describe('obliczPozew — several months in one title', () => {
  const ks = (tytul: string) => ({
    sprawdzono: '2026-12-08T12:00:00.000Z',
    sprawdzil: 'test',
    adresNazwa: 'Wspólnota Testowa 1',
    lokal: '7',
    lata: [2026],
    miesiace: ['2026-01', '2026-03', '2026-04'],
    nieczytelne: [],
    przelewy: [{ data: '2026-03-12', kwota: 600, tytul, konto: '204-000007', plik: 'a.txt' }],
  });

  it('pays the months in turn, oldest first, instead of the oldest debt', () => {
    const w = obliczPozew(wejscie({ ksiegowania: ks('CZYNSZ 01-02.2026 LOK. 7') }));
    expect(w.gotowy).toBe(true);
    const [wplata] = w.wplaty.filter((x) => x.miesiac === '2026-03');
    expect([wplata.cel, wplata.celZ, wplata.celNiedostepny ?? false]).toEqual(['2026-01,2026-02', 'tytul', false]);
    expect(poz(w, 'czynsz:2026-01').pozostalo).toBe(0);
    expect(poz(w, 'czynsz:2026-02').pozostalo).toBe(45000 - 20000);
    expect(w.naleznoscGlowna).toBe(619875 - 27065);
  });

  it('months still to come are held for them, and what they do not take goes to the oldest', () => {
    const w = obliczPozew(wejscie({ ksiegowania: ks('czynsz 04-05.2026') }));
    expect(w.gotowy).toBe(true);
    // April's 455,50 takes the first part, May the remaining 144,50.
    expect(poz(w, 'czynsz:2026-05').pozostalo).toBe(45550 - 14450);
    expect(w.naleznoscGlowna).toBe(619875 - 27065);
  });
});

describe('obliczPozew — counting from a month', () => {
  it('leaves earlier arrears out of the claim, with no interest, and still passes the check', () => {
    const caly = obliczPozew(wejscie());
    const w = obliczPozew(wejscie({ odMiesiaca: '2026-01' }));
    expect(w.gotowy).toBe(true);
    expect(w.odMiesiaca).toBe('2026-01');
    expect(w.pominieto).toBe(5000);
    expect(w.naleznoscGlowna).toBe(caly.naleznoscGlowna - 5000);
    expect(w.odKiedy).toBe('2026-01');
    expect(poz(w, 'saldo:2025-12').odsetki).toBe(0);
    expect(w.odsetki).toBe(caly.odsetki - poz(caly, 'saldo:2025-12').odsetki);
    expect(w.grupy[0].od).toBe('2026-01');
  });

  it('without a month set the result has no trace of it, so a result saved before the option still matches', () => {
    const w = obliczPozew(wejscie());
    expect('odMiesiaca' in w).toBe(false);
    expect('pominieto' in w).toBe(false);
    expect(obliczPozew(wejscie({ odMiesiaca: null }))).toEqual(w);
  });

  it('a month before every debt changes nothing', () => {
    const w = obliczPozew(wejscie({ odMiesiaca: '2020-01' }));
    expect(w.pominieto).toBe(0);
    expect(w.naleznoscGlowna).toBe(obliczPozew(wejscie()).naleznoscGlowna);
  });
});

describe('obliczPozew — the card', () => {
  it('groups consecutive months of one rent and one unpaid amount; a part-paid month stands alone', () => {
    const w = obliczPozew(wejscie());
    expect(w.grupy.map((g) => [g.od, g.do, g.czynsz, g.zaleglosc])).toEqual([
      ['2025-12', '2025-12', null, 5000],
      ['2026-01', '2026-01', 40000, 40000],
      ['2026-02', '2026-03', 45000, 90000],
      ['2026-04', '2026-06', 45550, 136650],
      ['2026-07', '2026-07', 46000, 46000],
      ['2026-08', '2026-08', 46120, 46120],
      ['2026-09', '2026-12', 52000, 208000],
    ]);
    expect(w.grupy[2].uchwalaKlucz).toBe('czynsz:45000');
  });

  it('counts interest from the day after the due date, period by period of the rate', () => {
    const w = obliczPozew(wejscie());
    // 400.00 due 10.01.2026: 53 days at 9.50% (11.01–04.03) + 220 days at 9.25% (05.03–10.10).
    expect(poz(w, 'czynsz:2026-01').okresy).toEqual([
      { od: '2026-01-11', do: '2026-03-04', dni: 53, stawka: 9.5, kwota: 552 },
      { od: '2026-03-05', do: '2026-10-10', dni: 220, stawka: 9.25, kwota: 2230 },
    ]);
    // 50.00 left of the opening balance, due 10.12.2025: 84 days at 9.50% + 220 at 9.25%.
    expect(poz(w, 'saldo:2025-12').odsetki).toBe(109 + 279);
    // Not yet due on the day: in the debt, no interest.
    expect(poz(w, 'czynsz:2026-10')).toMatchObject({ wymagalna: false, odsetki: 0 });
    expect(w.odsetki).toBe(w.pozycje.reduce((s, p) => s + p.odsetki, 0));
    expect(w.razem).toBe(w.naleznoscGlowna + w.odsetki);
    expect(w.stawkiUzyte.map((s) => s.obowiazujeOd)).toEqual(['2025-12-04', '2026-03-05']);
  });

  it('refuses a day no rate covers', () => {
    const w = obliczPozew(wejscie({ stawki: STAWKI.slice(3) }));
    expect(w.gotowy).toBe(false);
    expect(w.problemy.find((p) => p.kod === 'brakStawki')).toMatchObject({ data: '2025-12-11' });
  });
});

describe('obliczPozew — the checks', () => {
  it('names a row whose running balance breaks the chain and a totals row that does not add up', () => {
    const p = plik(2026);
    p.wiersze[4] = { ...p.wiersze[4], saldoNar: p.wiersze[4].saldoNar + 1 };
    p.podsumowanie = { ...p.podsumowanie!, ma: 1449 };
    const w = obliczPozew(wejscie({ pliki: [p] }));
    expect(w.gotowy).toBe(false);
    expect(w.problemy.map((x) => x.kod)).toEqual(expect.arrayContaining(['saldoNarastajace', 'podsumowanie']));
  });

  it('takes several years: the oldest file opens, each later one must open where the last closed', () => {
    const rok2025 = plik(2025, MIESIACE.map(([wn, , ma]) => [wn, 0, ma, 0] as [number, number, number, number]), 300);
    const zamkniecie = rok2025.wiersze[12].saldoNar;
    const w = obliczPozew(
      wejscie({ pliki: [plik(2026, MIESIACE, zamkniecie), rok2025], roznice: { '2026-9': { rodzaj: 'odsetki', kwota: 18055, nazwa: '', termin: '' }, '2026-11': { rodzaj: 'odsetki', kwota: 9010, nazwa: '', termin: '' } } }),
    );
    expect(w.problemy).toEqual([]);
    expect(poz(w, 'saldo:2024-12')).toBeDefined();
    expect(w.pozycje.some((p) => p.id === 'saldo:2025-12')).toBe(false);
    expect(w.naleznoscGlowna).toBe(w.saldoKoncowe - w.odsetkiZaksiegowane);

    const zly = obliczPozew(wejscie({ pliki: [rok2025, plik(2026, MIESIACE, zamkniecie + 10)] }));
    expect(zly.problemy.some((p) => p.kod === 'saldoOtwarcia')).toBe(true);
    const luka = obliczPozew(wejscie({ pliki: [plik(2024), plik(2026)] }));
    expect(luka.problemy.some((p) => p.kod === 'lukaLat' && p.rok === 2025)).toBe(true);
  });

  it('lists every gap of the files for the decisions', () => {
    expect(roznicePlikow([plik(2026)])).toEqual([
      { klucz: '2026-9', miesiac: '2026-09', kwota: 18055 },
      { klucz: '2026-11', miesiac: '2026-11', kwota: 9010 },
    ]);
  });
});

describe('obliczPozew — payments added by hand', () => {
  const ksCzerwiec = {
    sprawdzono: '2026-12-08T12:00:00.000Z',
    sprawdzil: 'test',
    adresNazwa: 'Wspólnota Testowa 1',
    lokal: '7',
    lata: [2026],
    miesiace: ['2026-06'],
    nieczytelne: [],
    przelewy: [{ data: '2026-06-14', kwota: 455.5, tytul: 'czynsz za maj', konto: '204-000007', plik: 'a.txt' }],
  };

  it('a transfer the printout lacks counts only once confirmed, then splits like any month and takes its title', () => {
    const bez = obliczPozew(wejscie({ ksiegowania: ksCzerwiec }));
    expect(bez.wplaty.some((x) => x.miesiac === '2026-06')).toBe(false);
    expect(bez.naleznoscGlowna).toBe(619875 - 27065);

    const w = obliczPozew(wejscie({ ksiegowania: ksCzerwiec, wplatyDopisane: { '2026-06': 45550 } }));
    expect(w.gotowy).toBe(true);
    expect(w.problemy).toEqual([]);
    expect(w.wplaty.filter((x) => x.miesiac === '2026-06').map((x) => [x.id, x.kwota, x.cel, x.zrodlo])).toEqual([
      ['2026-06#1', 45550, '2026-05', 'przelew'],
    ]);
    expect(w.miesiace.find((m) => m.klucz === '2026-06')?.dopisane).toBe(45550);
    expect(poz(w, 'czynsz:2026-05').pozostalo).toBe(0);
    expect(w.naleznoscGlowna).toBe(619875 - 27065 - 45550);
  });

  it('an amount typed by hand is one payment of the month, on top of what the printout shows', () => {
    const w = obliczPozew(wejscie({ wplatyDopisane: { '2026-08': 10000, '2026-03': 5000 } }));
    expect(w.gotowy).toBe(true);
    expect(w.wplaty.filter((x) => x.miesiac === '2026-08').map((x) => [x.id, x.kwota, x.cel])).toEqual([['2026-08', 10000, 'najstarsze']]);
    expect(w.wplaty.filter((x) => x.miesiac === '2026-03').reduce((s, x) => s + x.kwota, 0)).toBe(65000);
    expect(w.naleznoscGlowna).toBe(619875 - 27065 - 15000);
    expect(w.miesiace.find((m) => m.klucz === '2026-04')?.dopisane).toBeUndefined();
  });

  it('the card says which payments the printout does not show', () => {
    const d = { ...pustyPozew('2026-12-01'), pliki: [plik(2026)], roznice: wejscie().roznice, wplatyDopisane: { '2026-08': 10000 } };
    const wynik = obliczPozew(wejscie({ wplatyDopisane: d.wplatyDopisane }));
    const karta = kartaPozwu({ adresNazwa: 'Testowa 1', dane: d, wynik, stawkiZrodlo: null, teraz: '2026-12-08T10:00:00.000Z' });
    expect(karta.uwagi.some((u) => u.startsWith('Uwzględniono wpłaty, których nie ma na wydruku konta lokalu: 08.2026'))).toBe(true);
    expect(JSON.stringify(karta.wplaty)).toContain('wpłata spoza wydruku konta');
    const bez = kartaPozwu({ adresNazwa: 'Testowa 1', dane: { ...d, wplatyDopisane: {} }, wynik: obliczPozew(wejscie()), stawkiZrodlo: null, teraz: '2026-12-08T10:00:00.000Z' });
    expect(bez.uwagi.some((u) => u.startsWith('Uwzględniono wpłaty'))).toBe(false);
  });

  it('the record keeps only whole positive amounts of real months', () => {
    const d = normalizePozewDane(
      { wplatyDopisane: { '2026-06': 45550, '2026-13': 5, x: 5, '2026-07': -3, '2026-08': 1.5, '2026-09': 0, '2026-10': '100' } },
      '2026-12-01',
    );
    expect(d.wplatyDopisane).toEqual({ '2026-06': 45550 });
    expect(normalizePozewDane({}, '2026-12-01').wplatyDopisane).toEqual({});
  });
});

describe('stale decisions', () => {
  const KS = {
    sprawdzono: '2026-12-08T12:00:00.000Z',
    sprawdzil: 'test',
    adresNazwa: 'Wspólnota Testowa 1',
    lokal: '7',
    lata: [2026],
    miesiace: ['2026-03'],
    nieczytelne: [],
    przelewy: [
      { data: '2026-03-12', kwota: 450, tytul: 'czynsz za luty', konto: '204-000007', plik: 'a.txt' },
      { data: '2026-03-20', kwota: 150, tytul: 'wplata', konto: '204-000007', plik: 'a.txt' },
    ],
  };
  const dane = () => ({
    ...pustyPozew('2026-12-01'),
    dluznik: { imieNazwisko: 'Jan Testowy', pesele: [''], lokal: '7', adres: '' },
    pliki: [plik(2026)],
    ksiegowania: KS,
    roznice: wejscie().roznice,
    przypisania: { '2026-03#1': 'najstarsze', '2026-04': '2026-05' } as Record<string, string>,
  });

  it('a gap decision made for another amount does not count', () => {
    const w = obliczPozew(wejscie({ roznice: { ...wejscie().roznice, '2026-9': { rodzaj: 'odsetki', kwota: 100, nazwa: '', termin: '' } } }));
    expect(w.gotowy).toBe(false);
    expect(w.problemy.some((p) => p.kod === 'roznicaBezDecyzji' && p.miesiac === '2026-09')).toBe(true);
  });

  it('keeps everything when nothing they rest on changed', () => {
    const d = dane();
    const { dane: po, wycofane } = uporzadkujDecyzje(d, { ...d }, 'Wspólnota Testowa 1');
    expect(wycofane).toEqual({ przypisania: [], roznice: [], ksiegowania: false, wplaty: [] });
    expect(po.przypisania).toEqual(d.przypisania);
    expect(po.roznice).toEqual(d.roznice);
  });

  it('drops the Księgowania check of another flat or community, and the targets of its transfers', () => {
    const d = dane();
    const inny = uporzadkujDecyzje(d, { ...d, dluznik: { ...d.dluznik, lokal: '8' } }, 'Wspólnota Testowa 1');
    expect(inny.wycofane.ksiegowania).toBe(true);
    expect(inny.dane.ksiegowania).toBeNull();
    expect(inny.dane.przypisania).toEqual({ '2026-04': '2026-05' });
    expect(inny.wycofane.przypisania).toEqual(['2026-03']);
    expect(uporzadkujDecyzje(d, { ...d }, 'Wspólnota Testowa 2').wycofane.ksiegowania).toBe(true);
    expect(uporzadkujDecyzje(d, { ...d, dluznik: { ...d.dluznik, lokal: ' 7 ' } }, 'Wspólnota Testowa 1').wycofane.ksiegowania).toBe(false);
  });

  it('a month whose transfers changed goes back to automatic; the others stay', () => {
    const d = dane();
    const ks = { ...KS, przelewy: [{ ...KS.przelewy[1] }, { data: '2026-03-02', kwota: 450, tytul: 'czynsz marzec', konto: '204-000007', plik: 'b.txt' }] };
    const { dane: po, wycofane } = uporzadkujDecyzje(d, { ...d, ksiegowania: ks }, 'Wspólnota Testowa 1');
    expect(po.przypisania).toEqual({ '2026-04': '2026-05' });
    expect(wycofane.przypisania).toEqual(['2026-03']);
  });

  it('a replaced file drops the decisions of the months it changed', () => {
    const d = dane();
    const nowe = MIESIACE.map((m) => [...m] as [number, number, number, number]);
    nowe[4] = [455.5, 0, 500, 0];
    nowe[9] = [520, 0, 0, 200];
    const { dane: po, wycofane } = uporzadkujDecyzje(d, { ...d, pliki: [plik(2026, nowe)] }, 'Wspólnota Testowa 1');
    expect(wycofane.przypisania).toEqual(['2026-04']);
    expect(wycofane.roznice).toEqual(['2026-09']);
    expect(Object.keys(po.roznice)).toEqual(['2026-11']);
    expect(po.przypisania).toEqual({ '2026-03#1': 'najstarsze' });
  });

  it('a payment added by hand goes when the printout\'s payments of its month change, and stays otherwise', () => {
    const d = { ...dane(), wplatyDopisane: { '2026-06': 45550, '2026-08': 10000 } };
    expect(uporzadkujDecyzje(d, { ...d }, 'Wspólnota Testowa 1').dane.wplatyDopisane).toEqual(d.wplatyDopisane);
    const nowe = MIESIACE.map((m) => [...m] as [number, number, number, number]);
    nowe[6] = [455.5, 210.4, 100, 0];
    const { dane: po, wycofane } = uporzadkujDecyzje(d, { ...d, pliki: [plik(2026, nowe)] }, 'Wspólnota Testowa 1');
    expect(wycofane.wplaty).toEqual(['2026-06']);
    expect(po.wplatyDopisane).toEqual({ '2026-08': 10000 });
    // Typed in the same change as the new file: the user's amount stands.
    const zNowa = uporzadkujDecyzje(d, { ...d, pliki: [plik(2026, nowe)], wplatyDopisane: { ...d.wplatyDopisane, '2026-06': 20000 } }, 'Wspólnota Testowa 1');
    expect(zNowa.wycofane.wplaty).toEqual([]);
    // A month no file has any more takes its payment with it.
    expect(uporzadkujDecyzje(d, { ...d, pliki: [] }, 'Wspólnota Testowa 1').wycofane.wplaty).toEqual(['2026-06', '2026-08']);
  });
});

describe('odsetkiOd', () => {
  it('rounds each period half up to the grosz', () => {
    const r = odsetkiOd(100000, '2026-03-31', '2026-04-30', STAWKI);
    // 1000.00 × 9.25% × 30 / 365 = 7.6027…
    expect(r).toEqual({ okresy: [{ od: '2026-04-01', do: '2026-04-30', dni: 30, stawka: 9.25, kwota: 760 }], suma: 760 });
  });
  it('nothing when not yet due', () => {
    expect(odsetkiOd(100000, '2026-04-30', '2026-04-30', STAWKI)).toEqual({ okresy: [], suma: 0 });
  });
});

describe('miesiaceZTytulu', () => {
  const t = (tytul: string, wplata = '2026-03') => miesiaceZTytulu(tytul, wplata);
  it('reads month names in any case form', () => {
    expect(t('Czynsz za luty')).toEqual(['2026-02']);
    expect(t('OPLATA ZA LUTEGO 2026')).toEqual(['2026-02']);
    expect(t('czynsz za grudzień')).toEqual(['2025-12']);
    expect(t('za październik 2025 r.')).toEqual(['2025-10']);
    expect(t('czynsz kwiecien', '2026-03')).toEqual(['2026-04']);
  });
  it('reads Roman and numeric months, never a date', () => {
    expect(t('OPŁATA ZA M-C 01/2026 LOK 7')).toEqual(['2026-01']);
    expect(t('za m-c VII/2026r.')).toEqual(['2026-07']);
    expect(t('czynsz 03.2026')).toEqual(['2026-03']);
    expect(t('czynsz 2026-02')).toEqual(['2026-02']);
    expect(t('wpłata z dnia 10.02.2026')).toEqual([]);
    expect(t('przelew 2026-02-10')).toEqual([]);
  });
  it('"Maja" is a name unless it reads as the month', () => {
    expect(t('Maja Nowak lok 7', '2026-06')).toEqual([]);
    expect(t('czynsz za maja', '2026-06')).toEqual(['2026-05']);
    expect(t('Maj 2026')).toEqual(['2026-05']);
  });
  it('takes no quarter, half-year or amount for a month or a year', () => {
    expect(t('fundusz remontowy za IV kwartał')).toEqual([]);
    expect(t('za II półrocze 2025')).toEqual([]);
    expect(t('za IV kw. 2025')).toEqual([]);
    expect(t('czynsz za luty 50 zł')).toEqual(['2026-02']);
    expect(t('czynsz luty/25')).toEqual(['2025-02']);
    expect(t('czynsz luty 25r.')).toEqual(['2025-02']);
    expect(t('za XII')).toEqual(['2025-12']);
  });
  it('gives every month of a title that names several', () => {
    expect(t('za styczeń i luty')).toEqual(['2026-01', '2026-02']);
    expect(t('Czynsz 08-09.2026 lok. 7')).toEqual(['2026-08', '2026-09']);
    expect(t('za 11–12/2025')).toEqual(['2025-11', '2025-12']);
    expect(t('za 10-12.2025')).toEqual(['2025-10', '2025-11', '2025-12']);
    expect(t('wpłata 10-02.2026')).toEqual([]);
    expect(t('czynsz lok 7 i media')).toEqual([]);
  });
});

describe('the file', () => {
  it('reads the year from the stamp in the name', () => {
    expect(rokZNazwyPliku('lokinfo_007_20261208_120000.xls')).toBe(2026);
    expect(rokZNazwyPliku('lokinfo.xls')).toBeNull();
  });

  it('reads the sheet by its column names', () => {
    const rows: unknown[][] = [
      ['mies', 'wn', 'wn_r', 'ma', 'saldo', 'saldo_nar'],
      ...Array.from({ length: 13 }, (_, m) => [m, m === 0 ? 100 : 10, 0, '0', m === 0 ? 100 : 10, 100 + m * 10]),
      [13, 220, 0, 0, 0, 220],
    ];
    const r = parsujArkusz(rows);
    expect('wiersze' in r && r.wiersze.length).toBe(13);
    expect('podsumowanie' in r && r.podsumowanie?.saldoNar).toBe(220);
    expect(parsujArkusz([['a', 'b']])).toEqual({ kod: 'brakNaglowka' });
    expect(parsujArkusz([rows[0], rows[1]])).toEqual({ kod: 'brakMiesiaca', mies: 1 });
  });

  it('refuses a month listed twice, and skips a row with no month', () => {
    const rows: unknown[][] = [
      ['mies', 'wn', 'wn_r', 'ma', 'saldo', 'saldo_nar'],
      ...Array.from({ length: 13 }, (_, m) => [m, 10, 0, 0, 10, 10 * (m + 1)]),
    ];
    expect(parsujArkusz([...rows, [5, 99, 0, 0, 99, 99]])).toEqual({ kod: 'powtorzonyMiesiac', mies: 5 });
    const zEtykieta = parsujArkusz([...rows.slice(0, 2), ['', 5, 0, 0, 5, 5], ...rows.slice(2)]);
    expect('wiersze' in zEtykieta && zEtykieta.wiersze[0].wn).toBe(10);
  });
});

describe('rates', () => {
  const XML = `﻿<?xml version="1.0" encoding="utf-8"?>
<stopy_procentowe_archiwum data_publikacji="2015-03-04">
  <pozycje obowiazuje_od="2015-03-05"><pozycja id="ref" oprocentowanie="1,50" /><pozycja id="lom" oprocentowanie="2,50" /></pozycje>
  <pozycje obowiazuje_od="2020-03-18"><pozycja id="ref" oprocentowanie="1,00" /></pozycje>
  <pozycje obowiazuje_od="2025-12-04"><pozycja id="ref" oprocentowanie="4,00" /></pozycje>
</stopy_procentowe_archiwum>`;

  it('reads NBP\'s archive and refuses an HTML page', () => {
    expect(parsujStopyNbp(XML)).toEqual([
      { obowiazujeOd: '2015-03-05', stopa: 1.5 },
      { obowiazujeOd: '2020-03-18', stopa: 1 },
      { obowiazujeOd: '2025-12-04', stopa: 4 },
    ]);
    expect(parsujStopyNbp('<html><body>Moved</body></html>')).toBeNull();
  });

  it('reads the current-rates file too', () => {
    const cur = `<stopy_procentowe data_publikacji="2026-03-05"><tabela id="stoproc">
      <pozycja id="ref" nazwa="Stopa referencyjna" oprocentowanie="3,75" trend = "spadek" obowiazuje_od="2026-03-05" />
      <pozycja id="lom" oprocentowanie="4,25" obowiazuje_od="2026-03-05" /></tabela></stopy_procentowe>`;
    expect(parsujStopyNbp(cur)).toEqual([{ obowiazujeOd: '2026-03-05', stopa: 3.75 }]);
  });

  it('starts the statutory rate on 1 January 2016 at reference + 5.5', () => {
    expect(stawkiUstawowe(parsujStopyNbp(XML)!)).toEqual([
      { obowiazujeOd: '2016-01-01', stopaReferencyjna: 1.5, stawka: 7 },
      { obowiazujeOd: '2020-03-18', stopaReferencyjna: 1, stawka: 6.5 },
      { obowiazujeOd: '2025-12-04', stopaReferencyjna: 4, stawka: 9.5 },
    ]);
  });
});

describe('the record', () => {
  it('fills what a stored row lacks and drops what it should not hold', () => {
    const d = normalizePozewDane({ tryb: 'xyz', dzienPlatnosci: 40, dluznik: { imieNazwisko: 'Jan Testowy' } }, '2026-12-01');
    expect(d.tryb).toBe('');
    expect(d.dzienPlatnosci).toBe(10);
    expect(d.odsetkiNaDzien).toBe('2026-12-01');
    expect(d.dluznik).toEqual({ imieNazwisko: 'Jan Testowy', pesele: [''], lokal: '', adres: '' });
    expect(d.status).toBe('przygotowanie');
    expect(d.statusy).toEqual([]);
  });

  it('reads an old single PESEL as the list, keeps several, and checks the month to count from', () => {
    expect(normalizePozewDane({ dluznik: { pesel: '90010112349' } }, '2026-12-01').dluznik.pesele).toEqual(['90010112349']);
    const d = normalizePozewDane({ dluznik: { pesele: ['90010112349', ' 85020212345 ', ''] }, odMiesiaca: '2026-03' }, '2026-12-01');
    expect(d.dluznik.pesele).toEqual(['90010112349', ' 85020212345 ', '']);
    expect(peseleWpisane(d.dluznik)).toEqual(['90010112349', '85020212345']);
    expect(d.odMiesiaca).toBe('2026-03');
    expect(normalizePozewDane({ dluznik: { pesele: [] }, odMiesiaca: '2026-13' }, '2026-12-01')).toMatchObject({
      dluznik: { pesele: [''] },
      odMiesiaca: '',
    });
  });

  it('keeps a known status and its history, and drops an unknown one', () => {
    const d = normalizePozewDane({
      status: 'nakaz',
      statusy: [
        { status: 'wyslane', at: '2026-11-02T10:00:00Z', by: 'Anna Testowa' },
        { status: 'zgubione', at: 'x', by: 'y' },
        { status: 'nakaz', at: '2026-12-01T09:00:00Z' },
      ],
    });
    expect(d.status).toBe('nakaz');
    expect(d.statusy).toEqual([
      { status: 'wyslane', at: '2026-11-02T10:00:00Z', by: 'Anna Testowa' },
      { status: 'nakaz', at: '2026-12-01T09:00:00Z', by: '' },
    ]);
    expect(normalizePozewDane({ status: 'zgubione' }).status).toBe('przygotowanie');
  });

  it('a duplicate keeps the debt and drops the case', () => {
    const d = { ...pustyPozew('2026-12-01'), postepowanie: { ...pustyPozew('x').postepowanie, sadSygnatura: 'I C 1/26' } };
    d.pobrania = [{ at: 'x', by: 'y', plik: 'z' }];
    d.status = 'splacone';
    d.statusy = [{ status: 'splacone', at: 'x', by: 'y' }];
    d.wezwanieData = '2026-11-02';
    d.odMiesiaca = '2026-03';
    const k = duplikatPozwu(d);
    expect(k.wezwanieData).toBe('');
    expect(k.odMiesiaca).toBe('');
    expect(k.postepowanie.sadSygnatura).toBe('');
    expect(k.pobrania).toEqual([]);
    expect(k.status).toBe('przygotowanie');
    expect(k.statusy).toEqual([]);
    expect(k.odsetkiNaDzien).toBe('2026-12-01');
  });

  it('checks a PESEL\'s control digit', () => {
    expect(poprawnyPesel('90010112349')).toBe(true);
    expect(poprawnyPesel('90010112348')).toBe(false);
    expect(poprawnyPesel('9001011234')).toBe(false);
  });

  it('formats money and dates the card\'s way', () => {
    expect(formatGr(123456789)).toBe('1 234 567,89');
    expect(formatGr(-5)).toBe('−0,05');
    expect(terminPlatnosci(2026, 2, 31)).toBe('2026-02-28');
    expect(dzien('1970-01-02')).toBe(1);
  });
});
