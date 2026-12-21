import { describe, expect, it } from 'vitest';
import {
  chipStan,
  czyKategoriaFinansowa,
  czyKsiegowanieAuto,
  ksiegowanieNaMiesiac,
  ktoKsieguje,
  miesiacMaila,
  type KsiegowanieDane,
} from './poczta-ksiegowanie';
import type { Adres, ConversionHistory, KsiegowanieNieksiegowalne, KsiegowaniePlik, KsiegowaniePrzypisanie, KsiegowanieUwaga } from './types';

const MONTH = '2026-11';

const adres = (id: number, nazwa: string): Adres => ({ id, nazwa, createdAt: '2026-01-01T00:00:00Z' });

let nextId = 1;
const plik = (adresId: number, nazwa: string, kind: 'statement' | 'pdf', extra: Partial<KsiegowaniePlik> = {}): KsiegowaniePlik => ({
  id: nextId++,
  monthKey: MONTH,
  kind,
  status: 'ok',
  errorMessage: null,
  adresId,
  adresNazwa: nazwa,
  accountNumber: '1'.repeat(26),
  accountTypeName: 'Eksploatacja',
  bankId: null,
  bankName: 'ING',
  converterId: null,
  relPath: `x/${nextId}.${kind === 'pdf' ? 'pdf' : 'xml'}`,
  fileName: `${nextId}.${kind === 'pdf' ? 'pdf' : 'xml'}`,
  originalName: null,
  fileSize: 1,
  fileMtime: '2026-11-01T00:00:00Z',
  fileHash: `h${nextId}`,
  ignoredHashes: [],
  periodFrom: '2026-11-01',
  periodTo: '2026-11-30',
  scannedAt: '2026-12-01T00:00:00Z',
  scannedBy: null,
  ...extra,
});

const konwersja = (adresId: number, extra: Partial<ConversionHistory> = {}): ConversionHistory => ({
  id: nextId++,
  fileName: `wyciag-${nextId}.xml`,
  bankName: 'ING',
  converterName: 'conv',
  status: 'success',
  inputPath: '/in',
  outputPath: `/out/${nextId}.txt`,
  convertedAt: `${MONTH}-15T10:00:00Z`,
  adresId,
  monthKey: MONTH,
  ...extra,
});

const dane = (extra: Partial<KsiegowanieDane> = {}): KsiegowanieDane => ({
  history: [],
  adresy: [adres(1, 'Akacjowa'), adres(2, 'Brzozowa'), adres(3, 'Cisowa')],
  priorytety: [],
  uwagi: [],
  pliki: [],
  banki: [],
  przypisania: [],
  nieksiegowalne: [],
  ...extra,
});

describe('czyKategoriaFinansowa', () => {
  it('recognises money matters whatever the case and the diacritics', () => {
    for (const k of ['Faktura', 'wpłata', 'Nota obciążeniowa', 'rozliczenie', 'WPŁATA', 'zaliczki']) {
      expect(czyKategoriaFinansowa(k)).toBe(true);
    }
  });
  it('leaves other matters alone', () => {
    for (const k of ['zapytanie', 'awaria', 'zebranie', 'reklamacja', 'informacja', 'notatka', '', null, undefined]) {
      expect(czyKategoriaFinansowa(k)).toBe(false);
    }
  });
});

describe('czyKsiegowanieAuto', () => {
  const baza = { rodzaj: 'zwykla' as const, aiStatus: 'gotowe' as const, adresId: 1, ai: { kategoria: 'faktura' } as never };
  it('needs a real, analysed mail with a community and a financial category', () => {
    expect(czyKsiegowanieAuto(baza)).toBe(true);
    expect(czyKsiegowanieAuto({ ...baza, adresId: null })).toBe(false);
    expect(czyKsiegowanieAuto({ ...baza, rodzaj: 'automatyczna' })).toBe(false);
    expect(czyKsiegowanieAuto({ ...baza, aiStatus: 'oczekuje' })).toBe(false);
    expect(czyKsiegowanieAuto({ ...baza, ai: { kategoria: 'awaria' } as never })).toBe(false);
    expect(czyKsiegowanieAuto({ ...baza, ai: null })).toBe(false);
  });
  it('takes a plain question only when the AI read a month of money from it', () => {
    expect(czyKsiegowanieAuto({ ...baza, ai: { kategoria: 'zapytanie' } as never })).toBe(false);
    expect(czyKsiegowanieAuto({ ...baza, ai: { kategoria: 'zapytanie', miesiac: '2026-11' } as never })).toBe(true);
    expect(czyKsiegowanieAuto({ ...baza, ai: { kategoria: 'zapytanie', miesiac: 'bzdura' } as never })).toBe(false);
  });
  it('takes an older card with no month when its summary names a money matter', () => {
    const streszczenie = 'Lokator pyta, czym jest załączona nota obciążeniowa z listopada 2026.';
    expect(czyKsiegowanieAuto({ ...baza, ai: { kategoria: 'zapytanie', streszczenie } as never })).toBe(true);
    expect(czyKsiegowanieAuto({ ...baza, ai: { kategoria: 'zapytanie', streszczenie: 'Pyta o godziny pracy biura.' } as never })).toBe(false);
  });
});

describe('miesiacMaila', () => {
  it('takes the month the AI read from the mail', () => {
    expect(miesiacMaila({ miesiac: '2026-11' }, '2026-12-03T10:00:00')).toEqual({ monthKey: '2026-11', domyslny: false });
  });
  it('falls back to the month before the mail, marked as the default', () => {
    expect(miesiacMaila({ miesiac: null }, '2026-12-03T10:00:00')).toEqual({ monthKey: '2026-11', domyslny: true });
    expect(miesiacMaila(null, '2027-01-15T10:00:00')).toEqual({ monthKey: '2026-12', domyslny: true });
    expect(miesiacMaila({ miesiac: 'bzdura' }, '2026-03-15T10:00:00')).toEqual({ monthKey: '2026-02', domyslny: true });
  });
  it('uses today when the mail has no usable date', () => {
    expect(miesiacMaila(null, 'nie data', new Date(2026, 5, 10))).toEqual({ monthKey: '2026-05', domyslny: true });
  });
});

describe('ksiegowanieNaMiesiac', () => {
  const st = plik(1, 'Akacjowa', 'statement', { fileName: 'wyciag-akacjowa.xml' });
  const pdf = plik(1, 'Akacjowa', 'pdf');
  const przypisanie: KsiegowaniePrzypisanie = {
    id: 1,
    monthKey: MONTH,
    adresId: 1,
    adresNazwa: 'Akacjowa',
    email: 'ania@example.test',
    assignedBy: 'x@example.test',
    assignedAt: '2026-11-20T09:00:00Z',
  };
  const uwaga = (id: number, resolvedAt: string | null): KsiegowanieUwaga => ({
    id,
    adresId: 1,
    adresNazwa: 'Akacjowa',
    tresc: `uwaga ${id}`,
    createdBy: 'x@example.test',
    createdAt: '2026-11-02T09:00:00Z',
    resolvedAt,
    resolvedBy: resolvedAt ? 'x@example.test' : null,
  });
  const mark: KsiegowanieNieksiegowalne = {
    id: 1,
    monthKey: MONTH,
    adresId: 3,
    adresNazwa: 'Cisowa',
    createdBy: 'x@example.test',
    createdAt: '2026-11-20T09:00:00Z',
  };

  it('reads the pinned statement and PDF, who posts it and the open notes', () => {
    const karta = ksiegowanieNaMiesiac(
      dane({ pliki: [st, pdf], przypisania: [przypisanie], uwagi: [uwaga(1, null), uwaga(2, '2026-11-10T00:00:00Z')] }),
    )(MONTH, 1)!;
    expect(karta.nazwa).toBe('Akacjowa');
    expect(karta.wyciagi).toHaveLength(1);
    expect(karta.wyciagi[0]).toMatchObject({ fileName: 'wyciag-akacjowa.xml', skonwertowany: false, zaksiegowany: false, maPdf: true });
    expect(karta.pdfy).toHaveLength(1);
    expect(karta.kto).toBe('ania@example.test');
    expect(karta.uwagi.map((u) => u.id)).toEqual([1]);
    expect(karta.maWyciag).toBe(true);
    expect(chipStan(karta)).toBe('wyciag');
  });

  it('sees a converted and posted statement', () => {
    const history = [konwersja(1, { fileName: 'wyciag-akacjowa.xml', inputHash: st.fileHash, bookedInDom: true })];
    const karta = ksiegowanieNaMiesiac(dane({ pliki: [st], history }))(MONTH, 1)!;
    expect(karta.wyciagi[0]).toMatchObject({ skonwertowany: true, zaksiegowany: true });
    expect(karta.plikiKsiegowe).toBe(1);
    expect(karta.zaksiegowane).toBe(1);
    expect(karta.stan).toBe('done');
  });

  it('counts a statement converted from elsewhere as a statement', () => {
    const karta = ksiegowanieNaMiesiac(dane({ history: [konwersja(2)] }))(MONTH, 2)!;
    expect(karta.wyciagi).toHaveLength(0);
    expect(karta.maWyciag).toBe(true);
  });

  it('says "brak" for a month with nothing, and "nieksiegowalna" for a marked one', () => {
    const wez = ksiegowanieNaMiesiac(dane({ nieksiegowalne: [mark] }));
    expect(chipStan(wez(MONTH, 2)!)).toBe('brak');
    expect(chipStan(wez(MONTH, 3)!)).toBe('nieksiegowalna');
    // another month is another card
    expect(chipStan(wez('2026-10', 3)!)).toBe('brak');
  });

  it('has no card for an unknown community', () => {
    expect(ksiegowanieNaMiesiac(dane())(MONTH, 99)).toBeNull();
  });

  it('finds who posts by the name the Pulpit keys, in the right month', () => {
    expect(ktoKsieguje([przypisanie], ' akacjowa ', MONTH)).toBe('ania@example.test');
    expect(ktoKsieguje([przypisanie], 'Akacjowa', '2026-10')).toBeNull();
  });
});
