import { describe, expect, it } from 'vitest';
import { NARZEDZIA, wykonajNarzedzie, type ZrodlaDanych } from './narzedzia';
import { NAZWY_NARZEDZI_MODULOW, type ZrodlaModulow } from './narzedziaModuly';
import { RELEASES } from '../../shared/release-notes';
import type { Adres, Spotkanie, Zebranie } from '../../shared/types';
import type { PozewSkrot } from '../../shared/pozwy';

const dzis = new Date();
const za = (dni: number) => new Date(dzis.getTime() + dni * 86_400_000).toISOString();

const spotkanie = (over: Partial<Spotkanie>): Spotkanie =>
  ({
    id: 1,
    nazwa: 'Zebranie roczne',
    typId: 1,
    adresNazwa: 'Wspólnota Testowa 1',
    lokalizacjaNazwa: 'Sala parafialna',
    startsAt: za(3),
    terminStatus: 'wstepny',
    materialyStatus: 'do_przygotowania',
    terminWysylki: null,
    terminZmienionyAt: null,
    terminZmienionyZ: null,
    terminZmianaOdczytanaAt: null,
    uczestnicy: [{ userId: 'u1', email: 'ania@biuro.pl', nazwa: 'Ania' }],
    zgnNazwa: '',
    ...over,
  }) as unknown as Spotkanie;

const pozew = (over: Partial<PozewSkrot>): PozewSkrot =>
  ({
    id: 1,
    adresNazwa: 'Wspólnota Testowa 1',
    dluznik: { imieNazwisko: 'Jan Przykładowy', lokal: '12', pesele: [''], adres: '' },
    tryb: 'epu',
    status: 'wyslane',
    sadSygnatura: 'I Nc 1/26',
    obliczono: '2026-12-01',
    naleznoscGlowna: 1234.5,
    odsetki: 55.1,
    odsetkiNaDzien: '2026-12-01',
    wezwanieData: '2026-10-01',
    updatedAt: '2026-12-02T10:00:00Z',
    updatedBy: 'ania@biuro.pl',
    ...over,
  }) as unknown as PozewSkrot;

const modulowe = (): ZrodlaModulow => ({
  wersjaAplikacji: () => '13.3.3',
  limitAsystenta: async () => ({ limitUsd: 20, wydanoUsd: 4.5, miesiac: '2026-12', wyczerpany: false }),
  spotkania: async () => [spotkanie({}), spotkanie({ id: 2, nazwa: 'Dawne', startsAt: za(-40) }), spotkanie({ id: 3, nazwa: 'Daleko', startsAt: za(200) })],
  typySpotkan: async () => [{ id: 1, nazwa: 'Zebranie wspólnoty', kolor: '#fff', opis: '', dniNaDokumenty: 14, createdAt: '' }],
  lokalizacjeSpotkan: async () => [{ id: 1, nazwa: 'Sala parafialna', adres: 'Kościelna 1', opis: '', createdAt: '' }],
  zebrania: async () =>
    [
      {
        id: 1,
        spotkanieId: 1,
        nazwa: 'Zebranie roczne',
        adresNazwa: 'Wspólnota Testowa 1',
        lokalizacjaNazwa: '',
        startsAt: za(3),
        createdAt: '2026-12-01T10:00:00Z',
        wersje: [{ major: 1, minor: 2, nazwa: 'Po uwagach', status: 'w_przygotowaniu', materialy: [{}, {}], sprawozdanie: {}, plan: null }],
      },
    ] as unknown as Zebranie[],
  sprawozdania: async () => [
    { id: 1, nrWsp: 12, nazwa: 'Wspólnota Testowa 1', okresOd: '2025-01-01', okresDo: '2025-12-31', plikNazwa: 'a.xlsx', importedAt: '2026-02-01T10:00:00Z', importedBy: 'ania@biuro.pl' },
  ],
  plany: async () => [{ id: 1, nrWsp: 12, nazwa: 'Wspólnota Testowa 1', rok: 2026, createdAt: '2026-01-05T10:00:00Z', createdBy: 'ania@biuro.pl' } as never],
  pozwy: async () => [pozew({}), pozew({ id: 2, status: 'splacone', dluznik: { imieNazwisko: 'Ewa Inna', lokal: '3', pesele: [''], adres: '' }, sadSygnatura: '' })],
  podatki: async () => ({
    nieruchomosci: [{ nip: '1234567890', rok: 2026, updatedAt: '2026-11-01T10:00:00Z', updatedBy: 'ania@biuro.pl' }],
    cit: [{ adresNazwa: 'Wspólnota Testowa 1', rok: 2025, updatedAt: '2026-03-01T10:00:00Z', updatedBy: 'ania@biuro.pl' }],
    pit: [],
    zus: [{ nip: '1234567890', updatedAt: '2026-11-01T10:00:00Z', updatedBy: 'ania@biuro.pl' }],
  }),
  mailingHistoria: async () =>
    [
      { id: 1, templateName: 'Zmiana stawek', adresNazwa: 'Wspólnota Testowa 1', jednostkaNazwa: 'ZGN Wola', jednostkaEmail: 'zgn@wola.pl', subject: 'Nowe stawki', status: 'error', errorMessage: 'SMTP odrzucił', sentAt: za(-2) },
    ] as never,
  odczytyHistoria: async () => [{ id: 1, supplier: 'Dostawca A', status: 'success', readingCount: 40, skippedCount: 2, convertedAt: za(-1) } as never],
  podpisHistoria: async () => [{ id: 1, signedAt: za(-1), signedBy: 'ania@biuro.pl', podpisanych: 3, pliki: [{}, {}, {}, {}], przerwano: 'Karta wyjęta' } as never],
  typyKont: async () => [{ id: 1, name: 'Eksploatacyjne', bankAccountSymbol: '131-1', apartmentPrefix: '204', isDefault: true, createdAt: '' }],
  zgn: async () => [{ id: 1, nazwa: 'ZGN Wola', email: 'zgn@wola.pl', createdAt: '' }],
});

const adres = { id: 5, nazwa: 'Wspólnota Testowa 1', accountNumbers: [], alternativeNames: [], apartmentMappings: [] } as unknown as Adres;

const zrodla = (over: Partial<ZrodlaDanych> = {}): ZrodlaDanych => ({
  kontrahenci: async () => [],
  adresy: async () => [],
  banki: async () => [],
  historia: async () => [],
  pulpit: async () => ({
    konwersje: [],
    adresy: [adres],
    priorytety: [],
    uwagi: [],
    pliki: [],
    banki: [],
    nieksiegowalne: [],
    przypisania: [
      { id: 1, monthKey: '2026-12', adresId: 5, adresNazwa: 'Wspólnota Testowa 1', email: 'ania@biuro.pl', assignedBy: 'b', assignedAt: '' },
      { id: 2, monthKey: '2026-11', adresId: 5, adresNazwa: 'Wspólnota Testowa 1', email: 'stary@biuro.pl', assignedBy: 'b', assignedAt: '' },
    ],
  }),
  zadania: async () => [],
  komentarzeZadania: async () => [],
  uzytkownicy: async () => [],
  zalacznikZadania: async () => Buffer.alloc(0),
  ...modulowe(),
  ...over,
});

const uruchom = (nazwa: string, input: Record<string, unknown> = {}, z: ZrodlaDanych = zrodla()) => wykonajNarzedzie(nazwa, input, z, null);

describe('module tools', () => {
  it('are listed, read-only by name and each one runs', async () => {
    expect(NAZWY_NARZEDZI_MODULOW.length).toBe(10);
    for (const nazwa of NAZWY_NARZEDZI_MODULOW) {
      expect(NARZEDZIA.map((n) => n.name)).toContain(nazwa);
      expect(nazwa).not.toMatch(/zapisz|usun|wyslij|zmien|dodaj|ustaw/);
    }
    const dane: Record<string, Record<string, unknown>> = { odczyty_i_podpisy: { modul: 'odczyty' }, slowniki: { slownik: 'zgn' } };
    for (const nazwa of NAZWY_NARZEDZI_MODULOW) {
      const w = await uruchom(nazwa, dane[nazwa] ?? {});
      expect(w.tresc, nazwa).not.toMatch(/Nie ma narzędzia/);
    }
  });

  it('co_nowego gives the installed version and the latest release', async () => {
    const w = await uruchom('co_nowego');
    expect(w.tresc).toContain('Zainstalowana wersja aplikacji: 13.3.3');
    expect(w.tresc).toContain(`Wydanie ${RELEASES[0].version}`);
  });

  it('co_nowego with a phrase searches every release and says when nothing matches', async () => {
    expect((await uruchom('co_nowego', { fraza: 'pozwy' })).tresc).toMatch(/Pozwy/i);
    expect((await uruchom('co_nowego', { fraza: 'zzzqqq' })).tresc).toContain('Żadna zmiana');
  });

  it('limit_asystenta reports spend and what is left', async () => {
    const w = await uruchom('limit_asystenta');
    expect(w.tresc).toContain('4.50 USD z firmowego limitu 20.00 USD (zostało 15.50 USD)');
    const wyczerpany = await uruchom('limit_asystenta', {}, zrodla({ limitAsystenta: async () => ({ limitUsd: 20, wydanoUsd: 21, miesiac: '2026-12', wyczerpany: true }) }));
    expect(wyczerpany.tresc).toContain('wyczerpany');
  });

  it('spotkania lists the coming ones in the window, with the date status and the materials step', async () => {
    const w = await uruchom('spotkania');
    expect(w.tresc).toContain('Zebranie roczne');
    expect(w.tresc).toContain('termin wstępny');
    expect(w.tresc).toContain('materiały do przygotowania');
    expect(w.tresc).toContain('Zebranie wspólnoty');
    expect(w.tresc).not.toContain('Dawne');
    expect(w.tresc).not.toContain('Daleko');
    expect((await uruchom('spotkania', { fraza: 'nieistniejace' })).tresc).toContain('Brak spotkań');
  });

  it('zebrania shows the latest version, its status and what it holds', async () => {
    const w = await uruchom('zebrania', { fraza: 'roczne' });
    expect(w.tresc).toContain('wersja 1.2 „Po uwagach”: w przygotowaniu, materiałów: 2, ze sprawozdaniem');
    expect(w.tresc).toContain('powiązane ze spotkaniem w Kalendarzu');
  });

  it('sprawozdania_i_plany finds a community’s statement and plan by year', async () => {
    const w = await uruchom('sprawozdania_i_plany', { fraza: 'testowa', rok: 2026 });
    expect(w.tresc).toContain('Plany gospodarcze (1)');
    expect(w.tresc).toContain('Sprawozdania: brak pasujących');
    const spr = await uruchom('sprawozdania_i_plany', { fraza: 'testowa', rok: 2025 });
    expect(spr.tresc).toContain('okres 2025-01-01 – 2025-12-31');
  });

  it('pozwy filters by status and spells out the debt', async () => {
    const w = await uruchom('pozwy', { status: 'wyslane' });
    expect(w.tresc).toContain('Jan Przykładowy');
    expect(w.tresc).toContain('należność główna: 1234.50 zł, odsetki: 55.10 zł na dzień 2026-12-01');
    expect(w.tresc).not.toContain('Ewa Inna');
  });

  it('podatki lists which returns exist and never an amount or a person', async () => {
    const w = await uruchom('podatki', { rodzaj: 'cit' });
    expect(w.tresc).toContain('CIT-8 (1)');
    expect(w.tresc).not.toContain('DN-1');
    const wszystko = await uruchom('podatki', { rok: 2026 });
    expect(wszystko.tresc).toContain('NIP 1234567890, rok 2026');
    expect(wszystko.tresc).toContain('PIT (PIT-11 / PIT-4R): brak pasujących');
  });

  it('mailing_historia shows a failed send with its error', async () => {
    const w = await uruchom('mailing_historia', { fraza: 'wola' });
    expect(w.tresc).toContain('BŁĄD: SMTP odrzucił');
  });

  it('odczyty_i_podpisy reads either history', async () => {
    expect((await uruchom('odczyty_i_podpisy', { modul: 'odczyty' })).tresc).toContain('odczytów: 40, pominiętych: 2');
    expect((await uruchom('odczyty_i_podpisy', { modul: 'podpis' })).tresc).toContain('PRZERWANO: Karta wyjęta');
  });

  it('slowniki reads each dictionary', async () => {
    expect((await uruchom('slowniki', { slownik: 'typy_kont' })).tresc).toContain('131-1');
    expect((await uruchom('slowniki', { slownik: 'zgn' })).tresc).toContain('zgn@wola.pl');
    expect((await uruchom('slowniki', { slownik: 'typy_spotkan' })).tresc).toContain('14 dni przed spotkaniem');
    expect((await uruchom('slowniki', { slownik: 'lokalizacje' })).tresc).toContain('Kościelna 1');
  });

  it('pulpit says who books a community this month and finds a community by the person', async () => {
    const miesiac = '2026-12';
    const w = await uruchom('pulpit', { miesiac, ksiegujacy: 'ania' });
    expect(w.tresc).toContain('księguje: ania@biuro.pl');
    expect(w.tresc).not.toContain('stary@biuro.pl');
    const nikt = await uruchom('pulpit', { miesiac, ksiegujacy: 'nikt' });
    expect(nikt.tresc).toContain('Brak wyników');
  });
});
