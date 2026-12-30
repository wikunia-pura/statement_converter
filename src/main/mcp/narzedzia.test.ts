import { describe, expect, it, vi } from 'vitest';
import { IPC_CHANNELS as C } from '../../shared/types';
import type { Adres, ApartmentMapping, ConversionReviewData, Kontrahent, TransactionForReview } from '../../shared/types';
import type { ZrodlaDanych } from '../asystent/narzedzia';
import { nowyStan, wykonajWywolanie, type Bramka, type Kontekst } from './narzedzia';
import { INSTRUKCJE, wszystkieNarzedzia } from './zestaw';

const NARZEDZIA = wszystkieNarzedzia();
const NAZWY = new Set(NARZEDZIA.map((n) => n.opis.name));

describe('the tool set', () => {
  it('has names Claude accepts, each once', () => {
    expect(NAZWY.size).toBe(NARZEDZIA.length);
    for (const n of NAZWY) expect(n).toMatch(/^[a-z0-9_]{1,64}$/);
  });

  it('asks for the order in every write, and says it is one', () => {
    for (const n of NARZEDZIA) {
      const schema = n.opis.inputSchema as { required: string[] };
      expect(schema.required.includes('polecenie_uzytkownika'), n.opis.name).toBe(n.zapis);
      expect(n.opis.description.startsWith('ZAPIS'), n.opis.name).toBe(n.zapis);
      expect(n.opis.annotations.readOnlyHint, n.opis.name).toBe(!n.zapis);
    }
  });

  it('requires only fields it describes', () => {
    for (const n of NARZEDZIA) {
      const s = n.opis.inputSchema as { required: string[]; properties: Record<string, unknown> };
      for (const p of s.required) expect(s.properties, `${n.opis.name}.${p}`).toHaveProperty(p);
    }
  });

  it('names only tools that exist', () => {
    // A tool name in a text is a word with an underscore that is not a field of any tool.
    const pola = new Set(['polecenie_uzytkownika', 'mimo_ostrzezen', 'do_wyjasnienia', 'konto_lokalu', 'z_regul', 'bez_kontrahenta', 'konflikt_id']);
    for (const n of NARZEDZIA) for (const p of Object.keys((n.opis.inputSchema as any).properties)) pola.add(p);
    const nieznane = (tekst: string) =>
      [...tekst.matchAll(/(?<![\p{L}\d_])[a-z]+(?:_[a-z]+)+(?![\p{L}\d_])/gu)].map((m) => m[0]).filter((x) => !NAZWY.has(x) && !pola.has(x) && !pola.has(`${x}s`));
    const moje = NARZEDZIA.filter((n) => !n.opis.title.startsWith('Odczyt: '));
    expect(nieznane([INSTRUKCJE, ...moje.map((n) => JSON.stringify(n.opis))].join('\n').replace(/"enum":\[[^\]]*\]/g, ''))).toEqual([]);
  });

  it('leaves out what is not for this conversation', () => {
    for (const n of ['pozwy', 'mailing_historia', 'biezacy_ekran', 'limit_asystenta']) expect(NAZWY.has(n)).toBe(false);
  });
});

// ---------------------------------------------------------------------------

const trn = (index: number, z: { typ?: 'income' | 'expense'; lokal?: string | null; kto?: string; tytul?: string } = {}): TransactionForReview => ({
  index,
  transactionType: z.typ ?? 'income',
  original: { date: '2026-11-05', amount: 350, description: z.tytul ?? 'czynsz', counterparty: z.kto ?? `PŁATNIK ${index}` },
  extracted: { apartmentNumber: z.lokal ?? null, fullAddress: null, streetName: null, buildingNumber: null, tenantName: null, confidence: 80 },
});

function swiat() {
  const adresy = [
    { id: 7, nazwa: 'Testowa 1', bankId: 1, accountNumbers: ['11'.repeat(13)], accountTypes: { ['11'.repeat(13)]: 1 }, alternativeNames: [], swrkIdentifiers: [], apartmentMappings: [] as ApartmentMapping[] },
    { id: 8, nazwa: 'Testowa 2', bankId: 1, accountNumbers: ['22'.repeat(13)], accountTypes: {}, alternativeNames: [], swrkIdentifiers: [], apartmentMappings: [] },
  ] as unknown as Adres[];
  const kontrahenci = [
    { id: 1, nazwa: 'Firma Testowa', kontoKontrahenta: '201-1', nip: null, alternativeNames: ['FT SP Z O O'], typy: ['Kontrahent'] },
    { id: 2, nazwa: 'Odsetki', kontoKontrahenta: '750-1', nip: null, alternativeNames: [], typy: ['Pozostałe przychody'] },
  ] as unknown as Kontrahent[];
  const wynik: { konwersja: unknown } = { konwersja: null };
  const kanaly: Record<string, (...a: any[]) => unknown> = {
    [C.GET_SETTINGS]: () => ({ alwaysUseAI: true, statementsFolder: '/w' }),
    [C.GET_KONTRAHENCI]: () => kontrahenci,
    [C.ADD_KONTRAHENT]: (nazwa, kontoKontrahenta, nip, alternativeNames, typy) => {
      const x = { id: 50, nazwa, kontoKontrahenta, nip, alternativeNames, typy } as unknown as Kontrahent;
      kontrahenci.push(x);
      return x;
    },
    [C.UPDATE_KONTRAHENT]: () => true,
    [C.UPDATE_ADRES]: (id, _n, _a, _s, _b, _k, reguly) => {
      adresy.find((x) => x.id === id)!.apartmentMappings = reguly;
      return true;
    },
    [C.RULE_PAST_BOOKINGS]: () => [],
    [C.STATEMENT_DROP_PROBLEM]: () => null,
    [C.DETECT_ACCOUNT_NUMBERS]: () => ['11'.repeat(13)],
    [C.STATEMENT_MONTH]: () => '2026-11',
    [C.FILE_HASH]: () => 'abc',
    [C.CONVERT_FILE_WITH_AI]: () => wynik.konwersja,
    [C.TOUCH_CONVERSION]: () => true,
    [C.REFRESH_REVIEW_CONTRACTORS]: () => [],
    [C.FINALIZE_CONVERSION]: () => ({ success: true, outputPath: '/out/w.txt' }),
    [C.GET_KS_KONWERSJE]: () => [{ id: 900, outputPath: '/out/w.txt' }],
  };
  const wywolaj = vi.fn(async (kanal: string, args: unknown[] = []) => {
    if (!kanaly[kanal]) throw new Error(`Nieoczekiwany kanał ${kanal}`);
    return kanaly[kanal](...args);
  });
  const k: Kontekst = {
    wywolaj: wywolaj as unknown as Kontekst['wywolaj'],
    zrodla: {
      adresy: async () => adresy,
      kontrahenci: async () => kontrahenci,
      banki: async () => [{ id: 1, name: 'Bank Testowy' }],
      typyKont: async () => [{ id: 1, name: 'Eksploatacja', bankAccountSymbol: '131-1', apartmentPrefix: '204', isDefault: true }],
      uzytkownicy: async () => [],
      pulpit: async () => ({ konwersje: [], adresy, priorytety: [], uwagi: [], pliki: [], banki: [], nieksiegowalne: [], przypisania: [] }),
    } as unknown as ZrodlaDanych,
    sprawdzSciezke: (s) => s,
    istnieje: () => true,
    czytajPlik: () => '',
    ja: async () => 'a@example.com',
    stan: nowyStan(),
    czekajMs: 2000,
  };
  const wpisy: Parameters<Bramka['zapisano']>[0][] = [];
  const bramka = { zapisy: true, aktualizacja: false };
  const wolaj = (nazwa: string, args: Record<string, unknown> = {}) => {
    const zapis = NARZEDZIA.find((n) => n.opis.name === nazwa)?.zapis;
    return wykonajWywolanie(NARZEDZIA, nazwa, { ...(zapis ? { polecenie_uzytkownika: 'zrób to' } : {}), ...args }, async () => k, {
      zapisyWlaczone: () => bramka.zapisy,
      aktualizacja: () => bramka.aktualizacja,
      zapisano: (w) => wpisy.push(w),
    });
  };
  const wyslane = (kanal: string) => wywolaj.mock.calls.filter(([x]) => x === kanal).map(([, a]) => a);
  const doAkceptacji = (transactions: TransactionForReview[], dane: Partial<ConversionReviewData> = {}) => {
    wynik.konwersja = {
      needsReview: true,
      reviewData: { needsReview: true, tempConversionId: 't1', fileName: 'w.txt', bankName: 'Bank Testowy', adresId: 7, adresName: 'Testowa 1', apartmentPrefix: '204', transactions, ...dane },
    };
  };
  const rozpocznij = async () => {
    const w = await wolaj('konwertuj_plik', { sciezka: '/w/w.txt', wspolnota_id: 7 });
    expect(w.blad, w.tekst).toBeFalsy();
    return /K1-[0-9a-f]+/.exec(w.tekst)![0];
  };
  return { k, adresy, kontrahenci, kanaly, wynik, wolaj, wyslane, bramka, wpisy, doAkceptacji, rozpocznij, wywolaj };
}

describe('gates', () => {
  it('writes nothing without an order, with writes off, or before an update', async () => {
    const s = swiat();
    const args = { nazwa: 'Nowy', konto: '201-5' };
    expect((await s.wolaj('kontrahent_dodaj', { ...args, polecenie_uzytkownika: null })).tekst).toContain('polecenie_uzytkownika');
    s.bramka.zapisy = false;
    expect((await s.wolaj('kontrahent_dodaj', args)).tekst).toContain('wyłączone');
    expect((await s.wolaj('kontrahenci_lista')).blad).toBeFalsy();
    s.bramka.zapisy = true;
    s.bramka.aktualizacja = true;
    expect((await s.wolaj('kontrahent_dodaj', args)).tekst).toContain('aktualizację');
    expect(s.wyslane(C.ADD_KONTRAHENT)).toEqual([]);
    expect(s.wpisy).toEqual([]);
  });

  it('logs a write with the order, also a refused one, and never a read', async () => {
    const s = swiat();
    await s.wolaj('kontrahenci_lista');
    await s.wolaj('kontrahent_dodaj', { nazwa: 'Nowy', konto: '201-5' });
    await s.wolaj('kontrahent_dodaj', { nazwa: 'Zły', konto: 'xyz' });
    expect(s.wpisy.map((w) => [w.narzedzie, w.polecenie, w.blad])).toEqual([
      ['kontrahent_dodaj', 'zrób to', false],
      ['kontrahent_dodaj', 'zrób to', true],
    ]);
    expect(s.wpisy[0].argumenty).toEqual({ nazwa: 'Nowy', konto: '201-5' });
  });

  it('turns a failure of the app into an answer', async () => {
    const s = swiat();
    s.kanaly[C.GET_KONTRAHENCI] = () => {
      throw new Error('padło');
    };
    expect(await s.wolaj('kontrahenci_lista')).toMatchObject({ blad: true, tekst: expect.stringContaining('padło') });
    expect((await s.wolaj('nie_ma')).blad).toBe(true);
  });
});

describe('from a statement to the accounting file', () => {
  it('goes through acceptance and writes exactly the decisions given', async () => {
    const s = swiat();
    s.doAkceptacji([trn(0, { lokal: '5' }), trn(1), trn(2, { typ: 'expense', kto: 'FT' })]);
    const konwersja = await s.rozpocznij();
    expect(s.wyslane(C.CONVERT_FILE_WITH_AI)).toEqual([['/w/w.txt', 1, 'w.txt', 7, 1]]);

    const decyzje = [
      { nr: 1, decyzja: 'akceptuj' },
      { nr: 2, decyzja: 'lokal', lokal: '12' },
      { nr: 3, decyzja: 'kontrahent', kontrahent_id: 1 },
    ];
    expect((await s.wolaj('przeglad_zdecyduj', { konwersja, decyzje })).tekst).toContain('nie był jeszcze pokazany');
    expect((await s.wolaj('przeglad_wiersze', { konwersja })).tekst).toContain('#1 WPŁATA');
    expect((await s.wolaj('przeglad_zdecyduj', { konwersja, decyzje: decyzje.slice(0, 2) })).blad).toBeFalsy();
    expect((await s.wolaj('przeglad_zakoncz', { konwersja, kod: 'abcd' })).tekst).toContain('bez decyzji są wiersze 3');
    await s.wolaj('przeglad_zdecyduj', { konwersja, decyzje: decyzje.slice(2) });
    expect((await s.wolaj('przeglad_zakoncz', { konwersja, kod: 'abcd1234' })).tekst).toContain('kod nie zgadza się');
    expect(s.wyslane(C.FINALIZE_CONVERSION)).toEqual([]);

    const kod = /KOD POTWIERDZENIA: (\w+)/.exec((await s.wolaj('przeglad_podsumowanie', { konwersja })).tekst)![1];
    const koniec = await s.wolaj('przeglad_zakoncz', { konwersja, kod });
    expect(koniec.tekst).toContain('konwersja_id 900');
    const [[id, wyslane]] = s.wyslane(C.FINALIZE_CONVERSION) as [[string, unknown[]]];
    expect(id).toBe('t1');
    expect(wyslane).toHaveLength(3);
    expect(wyslane).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ index: 0, action: 'accept' }),
        expect.objectContaining({ index: 1, action: 'manual', manualApartmentNumber: '12' }),
        expect.objectContaining({ index: 2, action: 'manual', manualContractorId: 1 }),
      ]),
    );
    expect((await s.wolaj('przeglad_zakoncz', { konwersja, kod })).tekst).toContain('nie jest w akceptacji');
  });

  it('writes the file once when asked twice at the same moment', async () => {
    const s = swiat();
    s.doAkceptacji([trn(0, { lokal: '5' })]);
    const konwersja = await s.rozpocznij();
    await s.wolaj('przeglad_wiersze', { konwersja });
    await s.wolaj('przeglad_zdecyduj', { konwersja, decyzje: [{ nr: 1, decyzja: 'akceptuj' }] });
    const kod = /KOD POTWIERDZENIA: (\w+)/.exec((await s.wolaj('przeglad_podsumowanie', { konwersja })).tekst)![1];
    const oba = await Promise.all([s.wolaj('przeglad_zakoncz', { konwersja, kod }), s.wolaj('przeglad_zakoncz', { konwersja, kod })]);
    expect(oba.filter((w) => w.blad)).toHaveLength(1);
    expect(s.wyslane(C.FINALIZE_CONVERSION)).toHaveLength(1);
  });

  it('asks the AI once when asked twice at the same moment', async () => {
    const s = swiat();
    s.kanaly[C.RERUN_EXPENSE_AI] = () => ({ success: true, updated: [], matchedCount: 0, processedCount: 1 });
    s.doAkceptacji([trn(0, { typ: 'expense' })]);
    const konwersja = await s.rozpocznij();
    await Promise.all([s.wolaj('przeglad_dopasuj_wydatki_ai', { konwersja }), s.wolaj('przeglad_dopasuj_wydatki_ai', { konwersja })]);
    expect(s.wyslane(C.RERUN_EXPENSE_AI)).toHaveLength(1);
  });

  it('does not write past lines the parser could not read until they are confirmed', async () => {
    const s = swiat();
    s.doAkceptacji([trn(0, { lokal: '5' })], { droppedLines: [{ line: 3, reason: 'amount', excerpt: 'zepsuta' }] as ConversionReviewData['droppedLines'] });
    const konwersja = await s.rozpocznij();
    await s.wolaj('przeglad_wiersze', { konwersja });
    await s.wolaj('przeglad_zdecyduj', { konwersja, decyzje: [{ nr: 1, decyzja: 'akceptuj' }] });
    const kod = /KOD POTWIERDZENIA: (\w+)/.exec((await s.wolaj('przeglad_podsumowanie', { konwersja })).tekst)![1];
    expect((await s.wolaj('przeglad_zakoncz', { konwersja, kod })).tekst).toContain('zepsuta');
    expect((await s.wolaj('przeglad_zakoncz', { konwersja, kod, potwierdzam_nieodczytane: true })).blad).toBeFalsy();
  });

  it('keeps the acceptance open when the file could not be written', async () => {
    const s = swiat();
    s.doAkceptacji([trn(0, { lokal: '5' })]);
    const konwersja = await s.rozpocznij();
    await s.wolaj('przeglad_wiersze', { konwersja });
    await s.wolaj('przeglad_zdecyduj', { konwersja, decyzje: [{ nr: 1, decyzja: 'akceptuj' }] });
    const kod = /KOD POTWIERDZENIA: (\w+)/.exec((await s.wolaj('przeglad_podsumowanie', { konwersja })).tekst)![1];
    s.kanaly[C.FINALIZE_CONVERSION] = () => ({ success: false, error: 'brak miejsca na dysku' });
    expect(await s.wolaj('przeglad_zakoncz', { konwersja, kod })).toMatchObject({ blad: true, tekst: expect.stringContaining('brak miejsca') });
    s.kanaly[C.FINALIZE_CONVERSION] = () => ({ success: true, outputPath: '/out/w.txt' });
    expect((await s.wolaj('przeglad_zakoncz', { konwersja, kod })).blad).toBeFalsy();
  });

  it('says so when the acceptance ran out', async () => {
    const s = swiat();
    s.doAkceptacji([trn(0, { lokal: '5' })]);
    const konwersja = await s.rozpocznij();
    s.kanaly[C.TOUCH_CONVERSION] = () => false;
    expect((await s.wolaj('przeglad_wiersze', { konwersja })).tekst).toContain('wygasła');
  });

  it('refuses a statement of another community, and warns once about an unknown account', async () => {
    const s = swiat();
    s.wynik.konwersja = { success: true, outputPath: '/out/w.txt' };
    const args = { sciezka: '/w/w.txt', wspolnota_id: 7 };
    s.kanaly[C.DETECT_ACCOUNT_NUMBERS] = () => ['22'.repeat(13)];
    expect((await s.wolaj('konwertuj_plik', { ...args, mimo_ostrzezen: true })).tekst).toContain('należy do wspólnoty „Testowa 2”');
    s.kanaly[C.DETECT_ACCOUNT_NUMBERS] = () => ['33'.repeat(13)];
    expect((await s.wolaj('konwertuj_plik', { ...args, mimo_ostrzezen: true })).tekst).toContain('WSTRZYMANE');
    expect(s.wyslane(C.CONVERT_FILE_WITH_AI)).toEqual([]);
    expect((await s.wolaj('konwertuj_plik', { ...args, mimo_ostrzezen: true })).tekst).toContain('plik księgowy gotowy');
  });
});

describe('contractors and rules', () => {
  it('does not add a contractor twice, nor one with a made-up account', async () => {
    const s = swiat();
    expect((await s.wolaj('kontrahent_dodaj', { nazwa: 'ft sp z o o', konto: '201-7' })).tekst).toContain('to już kontrahent „Firma Testowa”');
    expect((await s.wolaj('kontrahent_dodaj', { nazwa: 'Nowy', konto: 'może 201' })).tekst).toContain('nie jest poprawnym symbolem');
    expect(s.wyslane(C.ADD_KONTRAHENT)).toEqual([]);
  });

  it('warns before changing an account everyone books to', async () => {
    const s = swiat();
    const args = { kontrahent_id: 1, konto: '201-2' };
    expect((await s.wolaj('kontrahent_zmien', args)).tekst).toContain('WSTRZYMANE');
    expect(s.wyslane(C.UPDATE_KONTRAHENT)).toEqual([]);
    await s.wolaj('kontrahent_zmien', { ...args, mimo_ostrzezen: true });
    expect(s.wyslane(C.UPDATE_KONTRAHENT)).toEqual([[1, 'Firma Testowa', '201-2', undefined, ['FT SP Z O O'], ['Kontrahent']]]);
  });

  it('adds a name from a row, and refuses one the row does not hold', async () => {
    const s = swiat();
    s.doAkceptacji([trn(0, { typ: 'expense', kto: 'FIRMA T. ODDZIAŁ' })]);
    const konwersja = await s.rozpocznij();
    await s.wolaj('przeglad_wiersze', { konwersja });
    const args = { kontrahent_id: 1, konwersja, nr: 1 };
    expect((await s.wolaj('kontrahent_dodaj_nazwe', { ...args, nazwa: 'Zupełnie inna' })).blad).toBe(true);
    expect((await s.wolaj('kontrahent_dodaj_nazwe', { ...args, nazwa: 'FIRMA T. ODDZIAŁ' })).tekst).toContain('Wiersz 1 zaksięguje się');
    expect(s.wyslane(C.UPDATE_KONTRAHENT)[0]?.[4]).toEqual(['FT SP Z O O', 'FIRMA T. ODDZIAŁ']);
  });

  it('reads the preview as utf8 and the accounting file as win1250', async () => {
    const s = swiat();
    const kodowania: string[] = [];
    s.k.czytajPlik = (_p, kodowanie) => (kodowania.push(kodowanie), 'Wpłata');
    expect((await s.wolaj('plik_ksiegowy', { konwersja_id: 900 })).tekst).toContain('Wpłata');
    await s.wolaj('plik_ksiegowy', { konwersja_id: 900, ktory: 'ksiegowy' });
    expect(kodowania).toEqual(['utf8', 'win1250']);
  });

  it('shows a bank date the way people write it', async () => {
    const s = swiat();
    const t = trn(0);
    s.doAkceptacji([{ ...t, original: { ...t.original, date: '261030' } }]);
    const konwersja = await s.rozpocznij();
    expect((await s.wolaj('przeglad_wiersze', { konwersja })).tekst).toContain('| 2026-10-30 |');
  });

  it('refuses a rule for someone who pays for many, a taken phrase and a lettered apartment without an account', async () => {
    const s = swiat();
    s.adresy[0].apartmentMappings = [{ id: 'r1', matchText: 'JAN TESTOWY', apartmentNumber: '5' }];
    const zapisz = (frazy: string[], lokal: string) => s.wolaj('regula_zapisz', { wspolnota_id: 7, frazy, lokale: [{ lokal }], mimo_ostrzezen: true });
    expect((await zapisz(['KOMORNIK SĄDOWY'], '5')).blad).toBe(true);
    expect((await zapisz(['Jan Testowy'], '6')).tekst).toContain('jest już w regule');
    expect((await zapisz(['EWA PRZYKŁADOWA'], '17A')).tekst).toContain('ma literę');
    expect(s.wyslane(C.UPDATE_ADRES)).toEqual([]);
  });

  it('saves a rule next to one a colleague added meanwhile', async () => {
    const s = swiat();
    s.kanaly[C.RULE_PAST_BOOKINGS] = () => {
      s.adresy[0].apartmentMappings = [{ id: 'obca', matchText: 'KTOŚ INNY', apartmentNumber: '9' }];
      return [];
    };
    const w = await s.wolaj('regula_zapisz', { wspolnota_id: 7, frazy: ['EWA PRZYKŁADOWA'], lokale: [{ lokal: '12' }] });
    expect(w.blad, w.tekst).toBeFalsy();
    expect(s.adresy[0].apartmentMappings?.map((m) => m.matchText)).toEqual(['KTOŚ INNY', 'EWA PRZYKŁADOWA']);
  });

  it('remembers a payment as a rule and books the row by it', async () => {
    const s = swiat();
    s.doAkceptacji([trn(0, { kto: 'EWA PRZYKŁADOWA' }), trn(1, { typ: 'expense' })]);
    const konwersja = await s.rozpocznij();
    const args = { konwersja, nr: 1, fraza: 'EWA PRZYKŁADOWA', lokale: [{ lokal: '12' }] };
    expect((await s.wolaj('regula_z_wiersza', args)).tekst).toContain('nie był jeszcze pokazany');
    await s.wolaj('przeglad_wiersze', { konwersja });
    expect((await s.wolaj('regula_z_wiersza', { ...args, nr: 2 })).tekst).toContain('to wydatek');
    expect((await s.wolaj('regula_z_wiersza', { ...args, fraza: 'KTOŚ INNY' })).tekst).toContain('nie ma tekstu');
    const w = await s.wolaj('regula_z_wiersza', args);
    expect(w.blad, w.tekst).toBeFalsy();
    expect(s.adresy[0].apartmentMappings).toMatchObject([{ matchText: 'EWA PRZYKŁADOWA', apartmentNumber: '12' }]);
    // The rule saved here must not make the summary ask about its own row again.
    expect((await s.wolaj('przeglad_podsumowanie', { konwersja })).tekst).toMatch(/#1 .*lokal 12 → 204-/);
  });
});
