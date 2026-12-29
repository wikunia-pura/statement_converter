import { describe, expect, it } from 'vitest';
import { opisPulpitu } from './ekran-pulpitu';
import { opisZebrania } from './ekran-zebrania';
import { opisZadan } from './ekran-zadan';
import { opisPozwu, type PozewDoOpisu } from './ekran-pozwu';
import { opisKalendarza } from './ekran-kalendarza';
import { opisListy } from './ekran-listy';
import type { AddressBookingGroup } from '../bookings';
import { opisDashboardu } from './ekran-dashboardu';
import type { PulpitItem, PulpitKsiegowanie } from '../pulpit';
import type { Zadanie } from '../types';

const grupa = (over: Partial<AddressBookingGroup>): AddressBookingGroup =>
  ({
    nazwa: 'Wspólnota Testowa 1',
    unassigned: false,
    state: 'todo',
    partial: false, overlaps: [], discardedOverlaps: [],
    generated: 2,
    booked: 1,
    errors: 0,
    ready: 0,
    noPdf: 0,
    priorityRank: null,
    openUwagi: 0,
    banks: ['Bank Testowy'],
    nieksiegowalne: null,
    ...over,
  }) as AddressBookingGroup;

describe('opisPulpitu', () => {
  it('says the month, the filters and one line per listed community', () => {
    const tekst = opisPulpitu({
      miesiac: 'listopad 2026',
      filtry: ['kafelek „Niezaksięgowane”', 'szukaj: „test”'],
      widoczne: [grupa({}), grupa({ nazwa: 'Druga', partial: true, errors: 1, priorityRank: 1, nieksiegowalne: null })],
      wszystkich: 40,
      ktoKsieguje: (g) => (g.nazwa === 'Druga' ? 'ania@biuro.pl' : null),
      zaznaczone: 0,
    });
    expect(tekst).toContain('listopad 2026');
    expect(tekst).toContain('2 z 40');
    expect(tekst).toContain('Niezaksięgowane');
    expect(tekst).toContain('- Wspólnota Testowa 1: pliki czekają na zaksięgowanie w DOM');
    expect(tekst).toContain('NIEPEŁNY MIESIĄC');
    expect(tekst).toContain('księguje: ania@biuro.pl');
    expect(tekst).toContain('priorytet nr 1');
    expect(tekst).not.toContain('Zaznaczone wiersze');
  });

  it('says there are no filters, and cuts a very long list with a pointer to the pulpit tool', () => {
    const wiele = Array.from({ length: 2000 }, (_, i) => grupa({ nazwa: `Wspólnota numer ${i} z dosyć długą nazwą dla testu` }));
    const tekst = opisPulpitu({ miesiac: 'x', filtry: [], widoczne: wiele, wszystkich: 2000, ktoKsieguje: () => null, zaznaczone: 3 });
    expect(tekst).toContain('Żadnych filtrów');
    expect(tekst).toContain('Zaznaczone wiersze: 3');
    expect(tekst).toContain('więcej');
    expect(tekst.length).toBeLessThan(41_000);
  });
});

describe('opisZebrania', () => {
  it('names the version, the tab and each document with what it holds', () => {
    const tekst = opisZebrania({
      nazwa: 'Zebranie roczne',
      wspolnota: 'Wspólnota Testowa 1',
      termin: '2027-03-10 18:00',
      miejsce: 'Sala parafialna',
      zKalendarza: true,
      wersja: '1.1',
      nazwaWersji: 'Po uwagach zarządu',
      czyBiezaca: false,
      liczbaWersji: 2,
      status: 'W przygotowaniu',
      zakladka: 'Plan gospodarczy',
      dokumenty: [
        { nazwa: 'Zawiadomienie', gotowe: true, zawartosc: 'zawiadomienie zapisane' },
        { nazwa: 'Plan gospodarczy', gotowe: false, zawartosc: 'planu jeszcze nie ma' },
      ],
    });
    expect(tekst).toContain('Otwarta wersja: 1.1 („Po uwagach zarządu”) — starsza');
    expect(tekst).toContain('pochodzą ze spotkania w Kalendarzu');
    expect(tekst).toContain('- Zawiadomienie: oznaczone jako gotowe');
    expect(tekst).toContain('- Plan gospodarczy: jeszcze nie gotowe; planu jeszcze nie ma');
  });
});

describe('opisZadan', () => {
  it('lists the cards per column with the filters and flags a late one', () => {
    const tekst = opisZadan({
      filtry: ['czyje: moje'],
      archiwum: false,
      wszystkich: 5,
      otwarta: null,
      kolumny: [
        { nazwa: 'Do zrobienia', karty: [{ numer: 12, tytul: 'Zadzwonić do banku', priorytet: 'Wysoki', kto: 'ania@biuro.pl', termin: '2026-12-01', zalegle: true }] },
        { nazwa: 'Zrobione', karty: [] },
      ],
    });
    expect(tekst).toContain('Kart na ekranie: 1 z 5');
    expect(tekst).toContain('czyje: moje');
    expect(tekst).toContain('#12 Zadzwonić do banku | priorytet: Wysoki | przypisane: ania@biuro.pl | termin 2026-12-01 (PO TERMINIE)');
    expect(tekst).toContain('Zrobione (0):');
  });

  it('marks the archive view', () => {
    const tekst = opisZadan({ filtry: [], archiwum: true, wszystkich: 0, otwarta: { numer: 7, tytul: 'X' }, kolumny: [] });
    expect(tekst).toContain('ARCHIWUM');
    expect(tekst).toContain('„X” (zadanie #7)');
  });
});

describe('opisPozwu', () => {
  const baza: PozewDoOpisu = {
    wspolnota: 'Wspólnota Testowa 1',
    lokal: '12',
    dluznik: 'Jan Testowy',
    status: 'W przygotowaniu',
    tryb: '',
    wezwanieData: '',
    plikow: 2,
    dzienPlatnosci: 10,
    odsetkiNaDzien: '20.12.2026',
    wynik: null,
    niezapisane: false,
    nieaktualne: false,
    nowy: false,
  };

  it('says what blocks the download and flags unsaved or stale results', () => {
    const tekst = opisPozwu({
      ...baza,
      niezapisane: true,
      nieaktualne: true,
      wynik: {
        naleznoscGlowna: '1 000,00',
        odsetki: '12,34',
        razem: '1 012,34',
        odKiedy: 'styczeń 2026',
        doKiedy: 'listopad 2026',
        nadplata: null,
        gotowy: false,
        blokujace: ['Brakuje decyzji w sprawie różnicy za marzec.'],
        ostrzezenia: ['Brak wyciągu w Księgowaniach za maj.'],
      },
    });
    expect(tekst).toContain('Wspólnota Testowa 1, lokal 12');
    expect(tekst).toContain('razem 1 012,34 zł');
    expect(tekst).toContain('DO UZUPEŁNIENIA');
    expect(tekst).toContain('Co blokuje pobranie');
    expect(tekst).toContain('Brakuje decyzji w sprawie różnicy za marzec.');
    expect(tekst).toContain('niezapisane zmiany');
    expect(tekst).toContain('nowe stawki NBP');
  });

  it('handles a new entry without a result', () => {
    const tekst = opisPozwu({ ...baza, nowy: true, wspolnota: '' });
    expect(tekst).toContain('NOWY wpis');
    expect(tekst).toContain('nie wybrana');
    expect(tekst).toContain('Wyliczenie: brak');
  });
});

describe('opisKalendarza', () => {
  it('lists the month with its marks and says what the filters are', () => {
    const tekst = opisKalendarza({
      miesiac: 'grudzień 2026',
      widok: 'kalendarz miesięczny',
      filtry: ['termin wstępny'],
      wMiesiacuBezFiltrow: 5,
      alerty: { poTerminieMaterialy: 1, zmienionyTermin: 2, terminWstepny: 1 },
      spotkania: [
        { dzien: '2026-12-22', godziny: '10:00 – 11:30', nazwa: 'Zebranie roczne', typ: 'Zebranie', wspolnota: 'Wspólnota Testowa 1', miejsce: 'Sala A', uwagi: ['termin wstępny'], materialy: 'Materiały potrzebne', uczestnikow: 3 },
      ],
      wybranyDzien: { etykieta: 'wtorek, 22 grudnia', ile: 1 },
    });
    expect(tekst).toContain('grudzień 2026');
    expect(tekst).toContain('1 na ekranie z 5');
    expect(tekst).toContain('Włączone filtry: termin wstępny');
    expect(tekst).toContain('Zebranie roczne | Zebranie | Wspólnota Testowa 1 | miejsce: Sala A | termin wstępny');
    expect(tekst).toContain('Zaznaczony dzień: wtorek, 22 grudnia');
  });

  it('says so when nothing passes', () => {
    const tekst = opisKalendarza({ miesiac: 'styczeń 2027', widok: 'lista', filtry: [], wMiesiacuBezFiltrow: 0, alerty: { poTerminieMaterialy: 0, zmienionyTermin: 0, terminWstepny: 0 }, spotkania: [], wybranyDzien: null });
    expect(tekst).toContain('Żadnych filtrów');
    expect(tekst).toContain('Brak spotkań');
  });
});

describe('opisListy', () => {
  it('cuts a long list and points at the tool that reads it all', () => {
    const wiersze = Array.from({ length: 70 }, (_, i) => `Wspólnota ${i}`);
    const tekst = opisListy({ nazwa: 'Adresy wspólnot', filtry: [], wszystkich: 90, wiersze, narzedzie: 'wspolnoty' });
    expect(tekst).toContain('70 na ekranie z 90');
    expect(tekst).toContain('…i 10 więcej (użyj narzędzia wspolnoty)');
    expect(tekst).not.toContain('Wspólnota 69');
  });

  it('handles an empty list', () => {
    expect(opisListy({ nazwa: 'Sprawozdania', filtry: ['szukaj: „x”'], wszystkich: 4, wiersze: [] })).toContain('Lista jest pusta');
  });
});

describe('opisDashboardu', () => {
  const liczniki = {
    domBiezacy: 3,
    domZalegle: 2,
    zadaniaPoTerminie: 1,
    zadaniaUtkniete: 1,
    spotkaniaDzis: 0,
    materialyPoTerminie: 0,
    poczta: 0,
    przegladyPoTerminie: 0,
    doneTydzien: 4,
  };
  const zad = (over: Record<string, unknown>) =>
    ({ id: 1, tytul: 'Dach', status: 'in_progress', termin: null, ...over }) as unknown as Zadanie;

  it('says whose view it is, the counters with the thresholds, and one line per item with its owner', () => {
    const tekst = opisDashboardu({
      tryb: 'moje',
      email: 'ania@biuro.pl',
      miesiac: 'grudzień 2026',
      liczniki,
      items: [
        { rodzaj: 'zadanie', id: 'z1', grupa: 'po_terminie', osoby: ['ania@biuro.pl'], wspolne: false, od: '', zadanie: zad({ tytul: 'Dźwig', status: 'todo', termin: '2026-12-10' }), dni: 3 },
        { rodzaj: 'zadanie', id: 'z2', grupa: 'utkniete', osoby: ['ania@biuro.pl'], wspolne: false, od: '', zadanie: zad({}), dni: 9 },
      ] as unknown as PulpitItem[],
      filtr: null,
      progi: { todoDni: 14, inProgressDni: 7 },
      ksiegowania: {
        stany: { dom: 5, waiting: 2, ready: 0, errors: 1, nofiles: 0, excluded: 0 },
        lista: [{ group: { nazwa: 'Lipowa 3', ready: 2, todo: 0, priorityRank: 1 } }] as unknown as PulpitKsiegowanie[],
      },
      osoba: () => 'Ania',
    });
    expect(tekst).toContain('stan miesiąca: w DOM 5, do oznaczenia (Z) 2, błędy 1.');
    expect(tekst).toContain('Do zrobienia (1): Lipowa 3 (K — 2 do konwersji, priorytet 1).');
    expect(tekst).toContain('Moje (Ania)');
    expect(tekst).toContain('nieoznaczone w DOM 3 (+2 zaległe');
    expect(tekst).toContain('Do zrobienia > 14 dni, W toku > 7 dni');
    expect(tekst).toContain('- [po terminie] Zadanie „Dźwig” (Do zrobienia, termin 2026-12-10); czyje: Ania');
    expect(tekst).toContain('- [długo wisi] Zadanie „Dach” (W toku, w tej kolumnie od 9 dni); czyje: Ania');
  });

  it('names the counter filter and says when nothing needs attention', () => {
    const tekst = opisDashboardu({
      tryb: 'zespol',
      email: 'ania@biuro.pl',
      miesiac: 'grudzień 2026',
      liczniki,
      items: [],
      filtr: 'Zadania po terminie',
      ukryteWidzety: ['Poczta'],
      progi: { todoDni: 14, inProgressDni: 7 },
      ksiegowania: null,
      osoba: (e) => e,
    });
    expect(tekst).toContain('Zespół (wszyscy)');
    expect(tekst).toContain('zawężona kafelkiem: Zadania po terminie');
    expect(tekst).toContain('Wyłączone widżety: Poczta');
    expect(tekst.endsWith('(nic)')).toBe(true);
  });
});
