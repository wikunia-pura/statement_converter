import { describe, expect, it } from 'vitest';
import { NARZEDZIA, dzienIGodzinaLokalna, dzienLokalny, wykonajNarzedzie, type ZrodlaDanych } from './narzedzia';
import type { Adres, Bank, ConversionHistory, Kontrahent, Zadanie, ZadanieKomentarz } from '../../shared/types';

const kontrahent = (over: Partial<Kontrahent>): Kontrahent =>
  ({ id: 1, nazwa: 'Firma Testowa Sp. z o.o.', kontoKontrahenta: '201-5', typy: ['Kontrahent'], alternativeNames: [], ...over }) as Kontrahent;

const adres = (over: Partial<Adres>): Adres =>
  ({
    id: 1,
    nazwa: 'Wspólnota Testowa 1',
    accountNumbers: ['11 1111 1111 1111 1111 1111 1111'],
    bankId: 7,
    alternativeNames: [],
    apartmentMappings: [],
    ...over,
  }) as unknown as Adres;

const zadanie = (over: Partial<Zadanie>): Zadanie =>
  ({
    id: 1,
    tytul: 'Moduł pozwy — odsetki',
    opis: 'Odsetki nie liczą się dla lokalu 5',
    status: 'in_progress',
    priorytet: 'high',
    pozycja: 0,
    przypisanyEmail: 'ania@biuro.pl',
    termin: '2026-12-20',
    zalaczniki: [],
    zarchiwizowane: false,
    spotkanieId: null,
    createdBy: 'ania@biuro.pl',
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-02T10:00:00Z',
    updatedBy: 'ania@biuro.pl',
    ...over,
  }) as Zadanie;

const zrodla = (over: Partial<ZrodlaDanych> = {}): ZrodlaDanych => ({
  kontrahenci: async () => [
    kontrahent({}),
    kontrahent({ id: 2, nazwa: 'Energia Testowa SA', kontoKontrahenta: '202-1', alternativeNames: ['ENERGIA TEST'], nip: '1234567890' }),
  ],
  adresy: async () => [
    adres({
      apartmentMappings: [
        { id: 'r1', matchText: 'LOK 17A', apartmentNumber: '17A', kontoLokalu: '204-00017A' } as unknown as NonNullable<Adres['apartmentMappings']>[number],
      ],
    }),
  ],
  banki: async () => [{ id: 7, name: 'Bank Testowy' } as Bank],
  historia: async () => [],
  pulpit: async () => {
    throw new Error('not used here');
  },
  zadania: async () => [
    zadanie({}),
    zadanie({ id: 2, tytul: 'Faktury do akceptacji', opis: 'Bez związku', status: 'done', przypisanyEmail: 'ania@biuro.pl' }),
    zadanie({ id: 3, tytul: 'Stare', zarchiwizowane: true }),
  ],
  komentarzeZadania: async (id) =>
    id === 1
      ? [{ id: 9, zadanieId: 1, autorEmail: 'ania@biuro.pl', tresc: 'Brakuje salda z kwietnia', mentions: [], createdAt: '2026-12-10T10:00:00Z' } as ZadanieKomentarz]
      : [],
  zalacznikZadania: async () => Buffer.from('bytes'),
  uzytkownicy: async () => [{ id: 'u1', email: 'ania@biuro.pl', firstName: 'Ania', lastName: 'Nowak' } as never],
  ...over,
});

describe('the tools', () => {
  it('are all read-only by name: nothing that saves, deletes or sends', () => {
    for (const t of NARZEDZIA) expect(t.name).not.toMatch(/zapisz|usun|wyslij|zmien|dodaj|ustaw/);
  });

  it('kontrahenci finds by name, alternative name or NIP and says what it checked', async () => {
    const w = await wykonajNarzedzie('kontrahenci', { fraza: 'energia test' }, zrodla(), null);
    expect(w.tresc).toContain('Energia Testowa SA');
    expect(w.tresc).toContain('konto: 202-1');
    expect(w.tresc).not.toContain('Firma Testowa');
    expect(w.sprawdzenie).toEqual({ narzedzie: 'kontrahenci', opis: 'Kontrahenci: „energia test”' });
    const poNip = await wykonajNarzedzie('kontrahenci', { fraza: '123-456-78-90' }, zrodla(), null);
    expect(poNip.tresc).toContain('Energia Testowa SA');
    const brak = await wykonajNarzedzie('kontrahenci', { fraza: 'nieistniejąca' }, zrodla(), null);
    expect(brak.tresc).toMatch(/^Brak kontrahenta/);
  });

  it('wspolnoty shows the bank, the accounts and the flat rules', async () => {
    const w = await wykonajNarzedzie('wspolnoty', { fraza: 'testowa 1' }, zrodla(), null);
    expect(w.tresc).toContain('Wspólnota Testowa 1');
    expect(w.tresc).toContain('bank: Bank Testowy');
    expect(w.tresc).toContain('„LOK 17A”');
    expect(w.tresc).toContain('lokal 17A');
  });

  it('historia_konwersji lists recent conversions, newest first, errors spelled out', async () => {
    const teraz = new Date();
    const wpis = (id: number, dniTemu: number, status: 'success' | 'error'): ConversionHistory =>
      ({
        id,
        fileName: `wyciag-${id}.txt`,
        bankName: 'Bank Testowy',
        converterName: 'test',
        status,
        errorMessage: status === 'error' ? 'zły format' : undefined,
        inputPath: '',
        outputPath: '',
        convertedAt: new Date(teraz.getTime() - dniTemu * 86_400_000).toISOString(),
        adresNazwa: 'Wspólnota Testowa 1',
      }) as unknown as ConversionHistory;
    const w = await wykonajNarzedzie(
      'historia_konwersji',
      { dni: 10 },
      zrodla({ historia: async () => [wpis(1, 2, 'success'), wpis(2, 1, 'error'), wpis(3, 40, 'success')] }),
      null,
    );
    const linie = w.tresc.split('\n');
    expect(linie).toHaveLength(2);
    expect(linie[0]).toContain('wyciag-2.txt');
    expect(linie[0]).toContain('BŁĄD: zły format');
    expect(linie[1]).toContain('wyciag-1.txt');
  });

  it('zadania finds a task and spells out its description, assignee and comments', async () => {
    const w = await wykonajNarzedzie('zadania', { fraza: 'pozwy' }, zrodla(), null);
    expect(w.tresc).toContain('„Moduł pozwy — odsetki”');
    expect(w.tresc).toContain('W toku');
    expect(w.tresc).toContain('przypisane: Ania Nowak');
    expect(w.tresc).toContain('opis: Odsetki nie liczą się dla lokalu 5');
    expect(w.tresc).toContain('Ania Nowak: Brakuje salda z kwietnia');
    expect(w.tresc).not.toContain('Faktury');
    expect(w.sprawdzenie?.narzedzie).toBe('zadania');
  });

  it('zadania finds a task by its number', async () => {
    const z = zrodla({
      zadania: async () => [
        zadanie({ id: 12, tytul: 'Zamówić toner', opis: '' }),
        zadanie({ id: 31, tytul: 'Klucze do lokalu 12', opis: '' }),
      ],
    });
    const poNumerze = await wykonajNarzedzie('zadania', { fraza: '#12' }, z, null);
    expect(poNumerze.tresc).toContain('„Zamówić toner” (zadanie #12)');
    expect(poNumerze.tresc).not.toContain('Klucze');
    // A bare number may be a part of the title as well.
    const sama = await wykonajNarzedzie('zadania', { fraza: '12' }, z, null);
    expect(sama.tresc).toContain('Zamówić toner');
    expect(sama.tresc).toContain('Klucze do lokalu 12');
  });

  it('zadania opens picture, PDF and text attachments of a task, and only names the rest', async () => {
    const klucz = (ext: string) => `3f2b8c1e-0000-4000-8000-00000000000${ext.length}.${ext}`;
    const za = (nazwa: string, ext: string, rozmiar = 1000) => ({ id: nazwa, nazwa, rozmiar, sciezka: klucz(ext), dodanyBy: 'a', dodanyAt: '2026-12-01' });
    const pobrane: string[] = [];
    const w = await wykonajNarzedzie(
      'zadania',
      { fraza: 'pozwy' },
      zrodla({
        zadania: async () => [
          zadanie({
            zalaczniki: [za('blad.png', 'png'), za('umowa.pdf', 'pdf'), za('notatka.txt', 'txt'), za('arkusz.xlsx', 'xlsx'), za('wielki.jpg', 'jpg', 4_000_000)],
          }),
        ],
        zalacznikZadania: async (sciezka) => {
          pobrane.push(sciezka);
          return Buffer.from('Treść notatki');
        },
      }),
      null,
    );
    expect(w.pliki?.map((p) => [p.rodzaj, p.mime])).toEqual([
      ['obraz', 'image/png'],
      ['pdf', 'application/pdf'],
    ]);
    expect(w.pliki?.[0].dane).toBe(Buffer.from('Treść notatki').toString('base64'));
    expect(w.pliki?.[0].opis).toContain('blad.png');
    expect(w.tresc).toContain('Treść notatki'); // the text file is quoted
    expect(w.tresc).toContain('arkusz.xlsx');
    expect(w.tresc).toContain('nie umiem go otworzyć');
    expect(w.tresc).toContain('wielki.jpg');
    expect(w.tresc).toContain('za duży');
    expect(pobrane).toHaveLength(3); // the unsupported and the oversized are never downloaded
  });

  it('zadania survives an attachment that cannot be fetched and reads at most four', async () => {
    const za = (i: number) => ({ id: `z${i}`, nazwa: `f${i}.png`, rozmiar: 100, sciezka: `3f2b8c1e-0000-4000-8000-00000000000${i}.png`, dodanyBy: 'a', dodanyAt: '2026-12-01' });
    const w = await wykonajNarzedzie(
      'zadania',
      { fraza: 'pozwy' },
      zrodla({
        zadania: async () => [zadanie({ zalaczniki: [1, 2, 3, 4, 5, 6].map(za) })],
        zalacznikZadania: async (sciezka) => {
          if (sciezka.endsWith('1.png')) throw new Error('offline');
          return Buffer.from('x');
        },
      }),
      null,
    );
    expect(w.tresc).toContain('nie udało się go pobrać');
    expect(w.pliki).toHaveLength(4);
    expect(w.tresc).toContain('pominięty');
  });

  it('zadania skips archived tasks and lists many without descriptions', async () => {
    const wszystkie = await wykonajNarzedzie('zadania', {}, zrodla(), null);
    expect(wszystkie.tresc).not.toContain('Stare');
    expect(wszystkie.tresc).toContain('Faktury do akceptacji');
    const wiele = Array.from({ length: 5 }, (_, i) => zadanie({ id: 10 + i, tytul: `Zadanie ${i}`, opis: 'tajny opis' }));
    const lista = await wykonajNarzedzie('zadania', {}, zrodla({ zadania: async () => wiele }), null);
    expect(lista.tresc).not.toContain('tajny opis');
    expect(lista.tresc).toContain('Zawęź frazę');
    const poOsobie = await wykonajNarzedzie('zadania', { przypisany: 'nowak', status: 'done' }, zrodla(), null);
    expect(poOsobie.tresc).toContain('Faktury do akceptacji');
    expect(poOsobie.tresc).not.toContain('pozwy');
  });

  it('biezacy_ekran hands over the screen, or says there is none', async () => {
    const z = zrodla();
    const jest = await wykonajNarzedzie('biezacy_ekran', {}, z, { tytul: 'Przegląd', dane: '#1 | wpływ' });
    expect(jest.tresc).toBe('Przegląd\n#1 | wpływ');
    const brak = await wykonajNarzedzie('biezacy_ekran', {}, z, null);
    expect(brak.tresc).toMatch(/nie przekazuje/);
  });

  it('czytaj_pomoc reads a module and names the others when the id is wrong', async () => {
    const w = await wykonajNarzedzie('czytaj_pomoc', { modul: 'pulpit' }, zrodla(), null);
    expect(w.tresc).toMatch(/^# Księgowania/);
    const zle = await wykonajNarzedzie('czytaj_pomoc', { modul: 'xyz' }, zrodla(), null);
    expect(zle.tresc).toContain('Dostępne:');
  });

  it('czytaj_pomoc reads one section by title or id, and names the sections when it is wrong', async () => {
    const poId = await wykonajNarzedzie('czytaj_pomoc', { modul: 'pulpit', sekcja: 'nieksiegowalne' }, zrodla(), null);
    expect(poId.tresc).toContain('[pulpit#nieksiegowalne]');
    const poTytule = await wykonajNarzedzie('czytaj_pomoc', { modul: 'ogolne', sekcja: 'aktualizacje' }, zrodla(), null);
    expect(poTytule.tresc).toContain('[ogolne#aktualizacje]');
    const zle = await wykonajNarzedzie('czytaj_pomoc', { modul: 'pulpit', sekcja: 'xyz' }, zrodla(), null);
    expect(zle.tresc).toMatch(/nie ma sekcji „xyz”\. Są: /);
  });

  it('oznacz_brak_wiedzy marks the answer', async () => {
    const w = await wykonajNarzedzie('oznacz_brak_wiedzy', { powod: 'brak sekcji' }, zrodla(), null);
    expect(w.nieWiem).toBe(true);
  });

  it('prints stored UTC timestamps as the local day, not the UTC one', async () => {
    // 00:30 local time on 19 December is still 18 December in UTC for any zone ahead of it.
    const poPolnocy = new Date(2026, 11, 19, 0, 30).toISOString();
    expect(dzienLokalny(poPolnocy)).toBe('2026-12-19');
    expect(dzienIGodzinaLokalna(poPolnocy)).toBe('2026-12-19 00:30');
    expect(dzienLokalny('nie-data')).toBe('nie-data');
    const wpis = {
      id: 1,
      fileName: 'wyciag.txt',
      bankName: 'Bank Testowy',
      converterName: 'test',
      status: 'success',
      inputPath: '',
      outputPath: '',
      convertedAt: new Date().toISOString(),
      adresNazwa: 'Wspólnota Testowa 1',
    } as unknown as ConversionHistory;
    const w = await wykonajNarzedzie('historia_konwersji', { dni: 2 }, zrodla({ historia: async () => [wpis] }), null);
    expect(w.tresc).toContain(dzienIGodzinaLokalna(wpis.convertedAt));
  });
});
