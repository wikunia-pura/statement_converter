/**
 * The ZUS figures — contributions in grosze, the DRA's sums, the due date — on invented people.
 */
import { describe, expect, it } from 'vitest';
import {
  dniUbezpieczenia,
  obliczRozliczenie,
  obliczSkladki,
  pusteDaneZusPlatnika,
  pustyTytul,
  pustyUbezpieczony,
  swieta,
  terminRozliczenia,
  ZusPlatnikDane,
} from './podatki-zus';

const pracownik = { schemat: 'spoleczne', emerytalne: true, rentowe: true, wypadkowe: true, chorobowe: 'obowiazkowe' } as const;

describe('obliczSkladki', () => {
  it('an employee on 5000 zł: every part to the grosz', () => {
    const s = obliczSkladki(pracownik, 5000, 1.67);
    expect(s.emU).toBe(488);
    expect(s.emP).toBe(488);
    expect(s.renU).toBe(75);
    expect(s.renP).toBe(325);
    expect(s.chU).toBe(122.5);
    expect(s.wypP).toBe(83.5);
    expect(s.spoleczneU).toBe(685.5);
    expect(s.razem).toBe(1582);
    // The health base is the pay less the insured's social contributions; 9% of 4314.50 = 388.305, half up.
    expect(s.podstawaZdr).toBe(4314.5);
    expect(s.zdrowotna).toBe(388.31);
  });

  it('rounds each part half up to the grosz, not the sum', () => {
    // 1234.57 × 9.76% = 120.4...; 1234.57 × 1.5% = 18.5185.
    const s = obliczSkladki(pracownik, 1234.57, 1.67);
    expect(s.emU).toBe(120.49);
    expect(s.renU).toBe(18.52);
    expect(s.chU).toBe(30.25);
    expect(s.razem).toBe(Math.round((s.emU + s.renU + s.chU + s.emP + s.renP + s.wypP) * 100) / 100);
  });

  it('survives binary-float bases such as 1000.1 and 0.29', () => {
    expect(obliczSkladki(pracownik, 1000.1, 1.67).emU).toBe(97.61);
    expect(obliczSkladki(pracownik, 0.29, 1.67).emU).toBe(0.03);
  });

  it('a health-only title pays the health contribution on the whole base', () => {
    const s = obliczSkladki({ ...pracownik, schemat: 'zdrowotne' }, 1000, 1.67);
    expect(s.razem).toBe(0);
    expect(s.podstawaZdr).toBe(1000);
    expect(s.zdrowotna).toBe(90);
  });

  it('income only the health contribution is due on (sick pay) is added to the health base', () => {
    const s = obliczSkladki(pracownik, 3000, 1.67, null, 500);
    expect(s.podstawaZdr).toBe(3000 - 411.3 + 500);
  });

  it('a typed health contribution replaces the rule but the rule stays visible', () => {
    const s = obliczSkladki(pracownik, 3000, 1.67, 200);
    expect(s.zdrowotna).toBe(200);
    expect(s.zdrowotnaRegula).not.toBe(200);
  });

  it('a negative base is nothing', () => {
    expect(obliczSkladki(pracownik, -50, 1.67).razem).toBe(0);
  });

  it('the accident rate in hundredths of a per cent: 1.67% of 3000 = 50.10', () => {
    expect(obliczSkladki(pracownik, 3000, 1.67).wypP).toBe(50.1);
    expect(obliczSkladki(pracownik, 3000, 0.67).wypP).toBe(20.1);
  });
});

describe('obliczRozliczenie', () => {
  const osoba = (pesel: string) => {
    const o = { ...pustyUbezpieczony(), klucz: `o${pesel}`, pesel, nazwisko: 'Test', imie: 'Jan' };
    const t = { ...pustyTytul('0110'), klucz: `t${pesel}`, ...pracownik, od: '2020-01-01' };
    o.tytuly = [t];
    return { o, t };
  };
  const platnik = (fp: boolean, fgsp = false): ZusPlatnikDane => {
    const a = osoba('90010112349');
    const b = osoba('85050512345');
    return { ...pusteDaneZusPlatnika(), nazwaSkrocona: 'W', regon: '123456789', fp, fgsp, ubezpieczeni: [a.o, b.o] };
  };
  const pozycje = (p: ZusPlatnikDane, podstawy: number[]) =>
    ({ pozycje: p.ubezpieczeni.map((o, i) => ({ kluczOsoby: o.klucz, kluczTytulu: o.tytuly[0].klucz, podstawa: podstawy[i], przychodZdrowotny: null, zdrowotna: null })) });

  it('sums the people in grosze and adds FP / FGŚP to what is due', () => {
    const p = platnik(true, true);
    const w = obliczRozliczenie(p, pozycje(p, [5000, 6000]), '2026-10');
    expect(w.dra.fp).toBe(269.5); // 2.45% of 11000
    expect(w.dra.fgsp).toBe(11); // 0.10% of 11000
    const a = obliczSkladki(pracownik, 5000, 1.67);
    const b = obliczSkladki(pracownik, 6000, 1.67);
    expect(w.dra.spoleczne).toBe(Math.round((a.razem + b.razem) * 100) / 100);
    expect(w.dra.zdrowotna).toBe(Math.round((a.zdrowotna + b.zdrowotna) * 100) / 100);
    expect(w.dra.doZaplaty).toBe(Math.round((w.dra.spoleczne + w.dra.zdrowotna + w.dra.fp + w.dra.fgsp) * 100) / 100);
  });

  it('what is due keeps the grosze — contributions are never rounded to whole złoty', () => {
    const p = platnik(true, true);
    const w = obliczRozliczenie(p, pozycje(p, [5000, 6000]), '2026-10');
    expect(Number.isInteger(w.dra.doZaplaty)).toBe(false);
    expect(Math.round(w.dra.doZaplaty * 100) / 100).toBe(w.dra.doZaplaty);
  });

  it('FP is not due for a payer without it', () => {
    const p = platnik(false);
    expect(obliczRozliczenie(p, pozycje(p, [5000, 6000]), '2026-10').dra.fp).toBe(0);
  });

  it('a person under the minimum wage pays no FP', () => {
    const p = platnik(true);
    const w = obliczRozliczenie(p, pozycje(p, [4000, 6000]), '2026-10');
    expect(w.dra.fp).toBe(147); // only the 6000 base
  });

  it('a person of exempt age pays neither FP nor FGŚP', () => {
    const p = platnik(true, true);
    // 50010112343: a woman (10th digit even) born 1950 — past 55.
    const starsza = osoba('50010112343');
    p.ubezpieczeni = [p.ubezpieczeni[1], starsza.o];
    const w = obliczRozliczenie(p, pozycje(p, [6000, 6000]), '2026-10');
    expect(w.dra.fp).toBe(147); // only the younger person
    expect(w.dra.fgsp).toBe(6);
  });

  it('a person hired mid-month compares with the minimum wage for the days insured', () => {
    const p = platnik(true);
    p.ubezpieczeni[0].tytuly[0].od = '2026-10-16'; // 16 of 31 days
    const w = obliczRozliczenie(p, pozycje(p, [3000, 6000]), '2026-10');
    expect(w.dra.fp).toBe(220.5); // 2.45% of 9000: the 3000 for half a month is over the scaled threshold
  });

  it('a missing rate is worked at the default 1.67%', () => {
    const p = { ...platnik(false), stopaWypadkowa: null };
    expect(obliczRozliczenie(p, pozycje(p, [3000, 3000]), '2026-10').dra.iv[26]).toBe(100.2);
  });
});

describe('terminRozliczenia', () => {
  it('the 20th of the next month, moved past a weekend', () => {
    expect(terminRozliczenia('2026-09', '6')).toBe('2026-10-20'); // Tuesday
    expect(terminRozliczenia('2026-10', '6')).toBe('2026-11-20'); // Friday
    expect(terminRozliczenia('2026-07', '6')).toBe('2026-08-20'); // Thursday
    expect(terminRozliczenia('2026-04', '6')).toBe('2026-05-20'); // Wednesday
    expect(terminRozliczenia('2026-02', '2')).toBe('2026-03-10'); // Tuesday
    expect(terminRozliczenia('2026-05', '1')).toBe('2026-06-05'); // Friday
  });

  it('moves past Sunday and a holiday', () => {
    expect(terminRozliczenia('2026-01', '1')).toBe('2026-02-05'); // Thursday
    expect(terminRozliczenia('2026-02', '3')).toBe('2026-03-16'); // the 15th is a Sunday
    expect(terminRozliczenia('2026-10', '1')).toBe('2026-11-05'); // Thursday
    expect(terminRozliczenia('2026-04', '1')).toBe('2026-05-05'); // the 5th is a Tuesday
    expect(terminRozliczenia('2026-12', '1')).toBe('2027-01-05'); // Tuesday
  });

  it('Easter Monday, Pentecost and Corpus Christi are holidays', () => {
    const h = swieta(2026); // Easter is April 5
    for (const d of ['2026-04-05', '2026-04-06', '2026-05-24', '2026-06-04', '2026-12-24']) expect(h.has(d)).toBe(true);
    expect(swieta(2024).has('2024-12-24')).toBe(false); // Christmas Eve only since 2025
    expect(terminRozliczenia('2026-03', '1')).toBe('2026-04-07'); // Sunday the 5th, Easter Monday the 6th
  });
});

describe('dniUbezpieczenia', () => {
  it('counts the insured days of the month, overlapping titles once', () => {
    expect(dniUbezpieczenia([{ od: '2026-10-16', do: null }], '2026-10')).toBe(16);
    expect(dniUbezpieczenia([{ od: '2020-01-01', do: '2026-02-10' }], '2026-02')).toBe(10);
    expect(dniUbezpieczenia([{ od: '2026-10-01', do: '2026-10-10' }, { od: '2026-10-05', do: '2026-10-12' }], '2026-10')).toBe(12);
  });

  it('no dates, or none in the month, is the whole month', () => {
    expect(dniUbezpieczenia([{ od: null, do: null }], '2026-02')).toBe(28);
    expect(dniUbezpieczenia([{ od: '2027-01-01', do: null }], '2026-10')).toBe(31);
  });
});
