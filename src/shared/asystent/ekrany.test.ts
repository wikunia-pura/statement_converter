import { describe, expect, it } from 'vitest';
import { opisPulpitu } from './ekran-pulpitu';
import { opisZebrania } from './ekran-zebrania';
import { opisZadan } from './ekran-zadan';
import type { AddressBookingGroup } from '../bookings';

const grupa = (over: Partial<AddressBookingGroup>): AddressBookingGroup =>
  ({
    nazwa: 'Wspólnota Testowa 1',
    unassigned: false,
    state: 'todo',
    partial: false,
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
        { nazwa: 'Do zrobienia', karty: [{ tytul: 'Zadzwonić do banku', priorytet: 'Wysoki', kto: 'ania@biuro.pl', termin: '2026-12-01', zalegle: true }] },
        { nazwa: 'Zrobione', karty: [] },
      ],
    });
    expect(tekst).toContain('Kart na ekranie: 1 z 5');
    expect(tekst).toContain('czyje: moje');
    expect(tekst).toContain('Zadzwonić do banku | priorytet: Wysoki | przypisane: ania@biuro.pl | termin 2026-12-01 (PO TERMINIE)');
    expect(tekst).toContain('Zrobione (0):');
  });

  it('marks the archive view', () => {
    expect(opisZadan({ filtry: [], archiwum: true, wszystkich: 0, otwarta: 'X', kolumny: [] })).toContain('ARCHIWUM');
  });
});
