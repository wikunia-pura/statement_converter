import { describe, expect, it } from 'vitest';
import { NARZEDZIA, wykonajNarzedzie, type ZrodlaDanych } from './narzedzia';
import type { Adres, Bank, ConversionHistory, Kontrahent } from '../../shared/types';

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

  it('biezacy_ekran hands over the screen, or says there is none', async () => {
    const z = zrodla();
    const jest = await wykonajNarzedzie('biezacy_ekran', {}, z, { tytul: 'Przegląd', dane: '#1 | wpływ' });
    expect(jest.tresc).toBe('Przegląd\n#1 | wpływ');
    const brak = await wykonajNarzedzie('biezacy_ekran', {}, z, null);
    expect(brak.tresc).toMatch(/nie przekazuje/);
  });

  it('czytaj_pomoc reads a module and names the others when the id is wrong', async () => {
    const w = await wykonajNarzedzie('czytaj_pomoc', { modul: 'pulpit' }, zrodla(), null);
    expect(w.tresc).toMatch(/^# Pulpit/);
    const zle = await wykonajNarzedzie('czytaj_pomoc', { modul: 'xyz' }, zrodla(), null);
    expect(zle.tresc).toContain('Dostępne:');
  });

  it('oznacz_brak_wiedzy marks the answer', async () => {
    const w = await wykonajNarzedzie('oznacz_brak_wiedzy', { powod: 'brak sekcji' }, zrodla(), null);
    expect(w.nieWiem).toBe(true);
  });
});
