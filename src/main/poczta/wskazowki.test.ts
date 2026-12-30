import { describe, expect, it } from 'vitest';
import type { PocztaHistoriaNadawcy, PocztaWiadomosc, PocztaWiadomoscSzczegoly } from '../../shared/poczta';
import {
  adresaciPowitania,
  adresyWTekscie,
  autorZBiura,
  kolejka,
  kontaWTekscie,
  wlascicielSkrzynki,
  wskazowki,
  wspolnotaZeWskazowek,
  zHistorii,
} from './wskazowki';

const osoba = (email: string, imie: string, zakres = '') => ({ email: `${email}@example.test`, imie, zakres });
const KASIA = osoba('kasia', 'Kasia Testowa', 'dyrektor');
const MAREK = osoba('marek', 'Marek Próbny', 'księgowość');
const MAREK2 = osoba('m.drugi', 'Marek Drugi', 'księgowość');
const OSOBY = [KASIA, MAREK, MAREK2];

const adres = (id: number, nazwa: string, zarzadEmaile: string[] = []) => ({ id, nazwa, zarzadEmaile });
const ADRESY = [adres(1, 'Testowa 5'), adres(2, 'Testowa 5/7'), adres(3, 'Aleja Próbna 20', ['zarzad@example.test'])];

const mail = (over: Partial<PocztaWiadomoscSzczegoly> = {}): PocztaWiadomoscSzczegoly =>
  ({ odEmail: 'jan@example.test', doAdresy: 'biuro@example.test', temat: 'Pytanie', zalaczniki: [], ...over }) as PocztaWiadomoscSzczegoly;
const tresc = (tekst = '', cytat = '', pdf = '') => ({ tekst, cytat, pdf });

describe('adresaciPowitania', () => {
  it('knows the person by the formal name, in any case', () => {
    for (const t of ['Dzień dobry, Pani Katarzyno,\nproszę o fakturę.', 'Szanowna Pani Katarzyno', 'Kasiu,\nprzesyłam', 'Pani Kasiu!']) {
      expect(adresaciPowitania(t, OSOBY)).toEqual([KASIA]);
    }
  });
  it('gives everybody a bare first name fits, and one when the surname tells', () => {
    expect(adresaciPowitania('Panie Marku,', OSOBY)).toEqual([MAREK, MAREK2]);
    expect(adresaciPowitania('Szanowny Panie Marku Drugi,', OSOBY)).toEqual([MAREK2]);
    expect(adresaciPowitania('Pani Testowa,', OSOBY)).toEqual([KASIA]);
  });
  it('names nobody without a greeting, for a stranger, or for a name in the signature', () => {
    expect(adresaciPowitania('Dzień dobry,\nproszę o fakturę.', OSOBY)).toEqual([]);
    expect(adresaciPowitania('Pani Katarzyno Obca,', OSOBY)).toEqual([]);
    expect(adresaciPowitania('Katarzyna nie odebrała wczoraj telefonu.', OSOBY)).toEqual([]);
    expect(adresaciPowitania('Dzień dobry,\nproszę o fakturę.\nDziękuję\nPozdrawiam\nKatarzyna', OSOBY)).toEqual([]);
  });
});

describe('adresaciPowitania: a name that greets nobody', () => {
  const OLA = osoba('ola', 'Ola Testowa');
  const kto = (t: string, nadawca = '') => adresaciPowitania(t, [...OSOBY, OLA], nadawca).map((o) => o.imie);
  it('is not taken from a sentence about the person', () => {
    expect(kto('Dzień dobry, Pani Kasia obiecała kontakt.')).toEqual([]);
    expect(kto('Dzień dobry, Pani Kasi nie ma.')).toEqual([]);
    expect(kto('Dzień dobry, ola boga, znowu leje się z rury.')).toEqual([]);
  });
  it('is not taken from the sender introducing or signing themselves', () => {
    expect(kto('Dzień dobry, Marek Inny z lokalu 5 prosi o fakturę.')).toEqual([]);
    expect(kto('Dzień dobry, Marek z lokalu 5.', 'Marek Inny')).toEqual([]);
    expect(kto('Potwierdzam.\nDziękuję\nKasia Testowa')).toEqual([]);
    expect(kto('Potwierdzam.\nKasia Testowa')).toEqual([]);
    expect(kto('W załączeniu.\nPozdrawiam, Kasia')).toEqual([]);
  });
  it('is still found when the sentence goes on, without capitals and in thanks', () => {
    expect(kto('Dzień dobry Pani Aleksandro Wysyłam w załączeniu pismo')).toEqual(['Ola Testowa']);
    expect(kto('dzień dobry pani kasiu proszę o fakturę')).toEqual(['Kasia Testowa']);
    expect(kto('Kasiu, przesyłam fakturę za listopad.')).toEqual(['Kasia Testowa']);
    expect(kto('Dziękuję, Pani Kasiu!')).toEqual(['Kasia Testowa']);
    expect(kto('Pani Kasiu,\nproszę', 'Kasia Inna')).toEqual(['Kasia Testowa']);
    expect(kto('Szanowny Panie Marku Próbny proszę o kontakt')).toEqual(['Marek Próbny']);
  });
});

describe('autorZBiura', () => {
  it('reads the author of the quoted message from its header or its signature', () => {
    expect(autorZBiura('Od: Kasia Testowa <biuro@example.test>\nTreść', OSOBY)).toEqual(KASIA);
    expect(autorZBiura('From: <marek@example.test>', OSOBY)).toEqual(MAREK);
    expect(autorZBiura('Przesyłam pismo.\nKatarzyna Testowa\nBiuro', OSOBY)).toEqual(KASIA);
    // A greeting is no signature, and one address is not a part of another.
    expect(autorZBiura('Katarzyno Testowa,', OSOBY)).toBeNull();
    expect(autorZBiura('Od: <jarmarek@example.test>', OSOBY)).toBeNull();
    expect(autorZBiura('Rozmawiałem o tym, że Katarzyna Testowa ma urlop.', OSOBY)).toBeNull();
  });
});

describe('wlascicielSkrzynki', () => {
  it('is the person of the mailbox address, then the account it was connected from', () => {
    const w = (skrzynkaKlucz: string, wlascicielEmail: string | null) => wlascicielSkrzynki({ skrzynkaKlucz, wlascicielEmail }, OSOBY);
    expect(w('os:marek@example.test:kasia@example.test', 'marek@example.test')).toEqual(KASIA);
    expect(w('os:marek@example.test:prywatny@example.test', 'marek@example.test')).toEqual(MAREK);
    expect(w('os:obcy@example.test:obcy@example.test', 'obcy@example.test')).toBeNull();
    expect(w('wspolna', null)).toBeNull();
  });
});

describe('kolejka', () => {
  it('names the least loaded of the colleagues who answer for the same', () => {
    const obciazenie = { 'marek@example.test': 3, 'm.drugi@example.test': 1 };
    const k = kolejka({ osoby: OSOBY, adresy: [], obciazenie });
    expect(k).toHaveLength(1);
    expect(k[0]).toContain('m.drugi@example.test');
    expect(kolejka({ osoby: [KASIA, MAREK], adresy: [] })).toEqual([]);
  });
});

describe('kontaWTekscie', () => {
  it('finds account numbers in any spacing, never inside a longer number', () => {
    expect(kontaWTekscie('konto 38 1020 1026 0000 1111 2222 3333 i 98124000009999888877776666')).toEqual([
      '38102010260000111122223333',
      '98124000009999888877776666',
    ]);
    expect(kontaWTekscie('nr 1234567890123456789012345678')).toEqual([]);
  });
});

describe('adresyWTekscie', () => {
  const id = (t: string) => adresyWTekscie(t, ADRESY).map((a) => a.id);
  it('finds the street in any case with the exact number', () => {
    expect(id('przy ul. Testowej 5 m 3')).toEqual([1]);
    expect(id('zebranie w Alei Próbnej 20')).toEqual([3]);
    expect(id('Testowa 50 i Próbna 2')).toEqual([]);
    expect(id('na Testowej')).toEqual([]);
  });
  it('takes 5/7 as the building when there is one, as a flat otherwise', () => {
    expect(id('Testowa 5/7')).toEqual([2]);
    expect(id('Testowa 5/9')).toEqual([1]);
  });
});

describe('adresyWTekscie: words that only look like an address', () => {
  const INNE = [adres(1, 'Testowa 5'), adres(2, 'Testowa 5A'), adres(3, 'Nowa 5'), adres(4, '3 Maja 8'), adres(5, 'Polna 4')];
  const id = (t: string) => adresyWTekscie(t, INNE).map((a) => a.id);
  it('leaves out counted things, hours and dates', () => {
    for (const t of ['montaż nowych 5 liczników', 'Nowych 5 liczników', 'wymiana polnych 4 kabli', 'zebranie 12 maja 8:00', 'zebranie 12 maja 8', 'Nowa 5:30', 'Testowa 5.12']) {
      expect(id(t), t).toEqual([]);
    }
  });
  it('takes the letter of a building only when it is one', () => {
    expect(id('Testowa 5 a nie 7')).not.toContain(2);
    for (const t of ['Testowa 5A', 'Testowa 5a', 'Testowa 5 A', 'Testowa 5 a, lokal 3']) expect(id(t), t).toEqual([2]);
  });
  it('knows an address in small letters and in a file name', () => {
    expect(id('awaria na testowej 5')).toEqual([1]);
    expect(id('ul. polnej 4')).toEqual([5]);
    expect(id('skan_testowa_5.pdf')).toEqual([1]);
    expect(id('wspólnota 3 Maja 8, lokal 2')).toEqual([4]);
  });
});

describe('wspolnotaZeWskazowek', () => {
  const id = (w: Partial<PocztaWiadomoscSzczegoly>, tekst = '', watek: PocztaWiadomosc[] = []) =>
    wspolnotaZeWskazowek(mail(w), tresc(tekst), watek, ADRESY);
  it('takes the surest sign first: the subject before the thread, the sender and the text', () => {
    expect(id({ temat: 'Testowa 5', odEmail: 'zarzad@example.test' })).toBe(1);
    expect(id({}, 'Testowa 5', [{ adresId: 3 } as PocztaWiadomosc])).toBe(3);
    expect(id({ odEmail: 'ZARZAD@example.test' }, 'Testowa 5')).toBe(3);
    expect(id({}, 'mieszkam przy Testowej 5')).toBe(1);
  });
  it('is empty when nothing or several are named', () => {
    expect(id({})).toBeNull();
    expect(id({ temat: 'Testowa 5 i Próbna 20', odEmail: 'zarzad@example.test' })).toBeNull();
  });
});

describe('wskazowki', () => {
  const k = { osoby: OSOBY, adresy: ADRESY };
  const watek = (over: object) => [{ adresId: null, przypisanyEmail: null, ai: null, ...over } as unknown as PocztaWiadomosc];
  it('puts the assigned person first and tells who greets, wrote and was written to', () => {
    const h = wskazowki(
      mail({ doAdresy: 'kasia@example.test' }),
      tresc('Panie Marku Próbny,', 'Od: Kasia Testowa'),
      watek({ przypisanyEmail: 'm.drugi@example.test' }),
      k,
    );
    expect(h[0]).toContain('already assigned to Marek Drugi');
    expect(h[1]).toContain('greets by name: Marek Próbny');
    expect(h[2]).toContain('written by Kasia Testowa');
    expect(h[3]).toContain('own address of Kasia Testowa');
  });
  it("mentions the AI's own earlier proposal only when nothing better is known", () => {
    const w = watek({ ai: { proponowanyEmail: 'marek@example.test' } });
    expect(wskazowki(mail(), tresc('Dzień dobry'), w, k).join()).toContain('proposed to Marek Próbny');
    expect(wskazowki(mail(), tresc('Dzień dobry', 'Od: Kasia Testowa'), w, k).join()).not.toContain('proposed to');
  });
  it('warns that an address in the text beside another in the subject may be only the sender\'s', () => {
    const h = wskazowki(mail({ temat: 'Testowa 5' }), tresc('Jan, Próbna 20'), [], k).join('\n');
    expect(h).toContain('subject or an attachment\'s name gives the address of: 1 Testowa 5');
    expect(h).toContain("3 Aleja Próbna 20 (it may be only the sender's own address");
  });
});

describe('zHistorii', () => {
  const wpis = (over: Partial<PocztaHistoriaNadawcy>): PocztaHistoriaNadawcy => ({
    przypisanyEmail: null, zadanieId: null, adresId: null, aiAdresId: null, kategoria: 'faktura', oszustwo: false, wlascicielEmail: null, ...over,
  });
  const k = { osoby: OSOBY, adresy: ADRESY };
  const obcy = mail({ odEmail: 'firma@obca.test' });

  it('names the latest person of each kind of matter, and nobody who left or got it in a personal mailbox', () => {
    const [h, ...reszta] = zHistorii(obcy, [
      wpis({ przypisanyEmail: 'Kasia@example.test' }),
      wpis({ przypisanyEmail: MAREK.email }),
      wpis({ przypisanyEmail: MAREK2.email, kategoria: 'awaria' }),
      wpis({ przypisanyEmail: 'byly@example.test', kategoria: 'umowa' }),
      wpis({ przypisanyEmail: MAREK.email, kategoria: 'oferta', wlascicielEmail: MAREK.email }),
    ], k);
    expect(reszta).toEqual([]);
    expect(h).toContain('Kasia Testowa <kasia@example.test> (faktura), Marek Drugi <m.drugi@example.test> (awaria).');
    expect(h).not.toContain('Próbny');
    expect(h).not.toMatch(/umowa|oferta/);
  });

  it("repeats a community only when a person corrected the AI and all the mails agree", () => {
    const poprawka = wpis({ adresId: 1, aiAdresId: 2 });
    expect(zHistorii(obcy, [poprawka, wpis({ adresId: 1, aiAdresId: 1 })], k)[0]).toContain('community 1 Testowa 5');
    expect(zHistorii(obcy, [wpis({ adresId: 1, aiAdresId: 1 })], k)).toEqual([]);
    expect(zHistorii(obcy, [poprawka, wpis({ adresId: 3, aiAdresId: 3 })], k)).toEqual([]);
  });

  it('says nothing about a colleague or in a personal mailbox', () => {
    const h = [wpis({ przypisanyEmail: KASIA.email })];
    expect(zHistorii(mail({ odEmail: MAREK.email }), h, k)).toEqual([]);
    expect(zHistorii(mail({ odEmail: 'firma@obca.test', skrzynkaKlucz: 'os:a:b', wlascicielEmail: 'a' }), h, k)).toEqual([]);
  });
});
