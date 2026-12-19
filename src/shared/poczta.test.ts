import { describe, expect, it } from 'vitest';
import {
  adresZNaglowka,
  czyDoAnalizy,
  czyOsobista,
  czyZamknieta,
  granicaRetencji,
  idWiadomosci,
  kluczSkrzynkiOsobistej,
  odKiedyPierwszySkan,
  oczyscCytat,
  pasujeDoFiltra,
  powodBrakuSkanu,
  przytnij,
  rozpoznajAutomatyczna,
  stanDzierzawy,
  walidujKarteAi,
  watekId,
  wZakresie,
} from './poczta';

describe('adresZNaglowka', () => {
  it('takes the address out of a display form, lower-cased', () => {
    expect(adresZNaglowka('Jan Test <Jan.Test@Example.Test>')).toBe('jan.test@example.test');
    expect(adresZNaglowka('brak adresu')).toBe('');
  });
});

describe('rozpoznajAutomatyczna', () => {
  const baza = { odEmail: 'jan@example.test', naglowki: {}, wlasneAdresy: ['biuro@example.test'] };
  it('lets a normal mail through', () => {
    expect(rozpoznajAutomatyczna(baza)).toBeNull();
  });
  it('recognises the own mailbox, auto replies, bounces and bulk mail', () => {
    expect(rozpoznajAutomatyczna({ ...baza, odEmail: 'BIURO@example.test' })).toBe('wlasna');
    expect(rozpoznajAutomatyczna({ ...baza, naglowki: { 'auto-submitted': 'auto-replied' } })).toBe('auto-submitted');
    expect(rozpoznajAutomatyczna({ ...baza, naglowki: { 'auto-submitted': 'no' } })).toBeNull();
    expect(rozpoznajAutomatyczna({ ...baza, odEmail: 'mailer-daemon@example.test' })).toBe('zwrot');
    expect(rozpoznajAutomatyczna({ ...baza, naglowki: { 'content-type': 'multipart/report; report-type=delivery-status' } })).toBe('zwrot');
    expect(rozpoznajAutomatyczna({ ...baza, naglowki: { 'list-unsubscribe': 'x' } })).toBe('masowa');
    expect(rozpoznajAutomatyczna({ ...baza, naglowki: { precedence: 'bulk' } })).toBe('masowa');
  });
});

describe('watekId / idWiadomosci', () => {
  it('threads by the first reference, then the reply target, then the mail itself', () => {
    expect(watekId('<c>', ['<a>', '<b>'], '<b>')).toBe('<a>');
    expect(watekId('<c>', [], '<b>')).toBe('<b>');
    expect(watekId('<c>', [], null)).toBe('<c>');
  });
  it('invents a stable id only when the header is missing', () => {
    expect(idWiadomosci(' <x@y> ', 1, 2)).toBe('<x@y>');
    expect(idWiadomosci(undefined, 7, 9)).toBe('<uid-7-9@poczta.local>');
  });
});

describe('oczyscCytat / przytnij', () => {
  it('cuts the quoted history', () => {
    const t = 'Dzień dobry,\n\n> stare\nproszę o zgodę.\n\nW dniu 1.12.2026 Jan Test napisał:\n> coś\n';
    expect(oczyscCytat(t)).toBe('Dzień dobry,\n\nproszę o zgodę.');
    expect(oczyscCytat('Tak.\n\nOn Mon, 1 Dec 2026, Jan <j@example.test> wrote:\nstare')).toBe('Tak.');
    expect(oczyscCytat('Tak.\nFrom: Jan\nstare')).toBe('Tak.');
  });
  it('marks a cut text', () => {
    expect(przytnij('abc', 5)).toBe('abc');
    expect(przytnij('abcdef', 3)).toBe('abc\n[…]');
  });
});

describe('stanDzierzawy', () => {
  const teraz = Date.parse('2026-12-18T10:00:00Z');
  it('tells whose the lease is', () => {
    expect(stanDzierzawy({ dzierzawaKlucz: null, dzierzawaDo: null }, 'k', teraz)).toBe('wolna');
    expect(stanDzierzawy({ dzierzawaKlucz: 'k', dzierzawaDo: '2020-01-01T00:00:00Z' }, 'k', teraz)).toBe('moja');
    expect(stanDzierzawy({ dzierzawaKlucz: 'x', dzierzawaDo: '2026-12-18T10:05:00Z' }, 'k', teraz)).toBe('cudza');
    expect(stanDzierzawy({ dzierzawaKlucz: 'x', dzierzawaDo: '2026-12-18T09:55:00Z' }, 'k', teraz)).toBe('wolna');
  });
});

describe('powodBrakuSkanu', () => {
  const ok = { wlaczone: true, skonfigurowane: true, skrzynkaLokalna: 'A@example.test', skrzynkaZespolu: null };
  it('explains why a computer does not scan', () => {
    expect(powodBrakuSkanu(ok)).toBeNull();
    expect(powodBrakuSkanu({ ...ok, wlaczone: false })).toBe('wylaczone');
    expect(powodBrakuSkanu({ ...ok, skonfigurowane: false })).toBe('nieskonfigurowane');
    expect(powodBrakuSkanu({ ...ok, skrzynkaZespolu: 'b@example.test' })).toBe('inna-skrzynka');
    expect(powodBrakuSkanu({ ...ok, skrzynkaZespolu: 'a@EXAMPLE.test' })).toBeNull();
  });
});

describe('dates', () => {
  it('first scan starts at local midnight a week back', () => {
    const d = odKiedyPierwszySkan(new Date(2026, 11, 18, 15, 30));
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 11, 11, 0]);
  });
  it('retention boundary is 90 days back', () => {
    expect(granicaRetencji(new Date('2026-12-18T00:00:00Z'))).toBe('2026-09-19T00:00:00.000Z');
  });
});

describe('statuses and filters', () => {
  it('knows the closed statuses', () => {
    expect(czyZamknieta('zadanie')).toBe(true);
    expect(czyZamknieta('nowa')).toBe(false);
    expect(czyZamknieta('automatyczna')).toBe(false);
  });
  it('sends to the AI only real, pending mails with a body', () => {
    const w = { rodzaj: 'zwykla' as const, aiStatus: 'oczekuje' as const, aiProby: 0, maTresc: true };
    expect(czyDoAnalizy(w)).toBe(true);
    expect(czyDoAnalizy({ ...w, rodzaj: 'automatyczna' })).toBe(false);
    expect(czyDoAnalizy({ ...w, aiProby: 5 })).toBe(false);
    expect(czyDoAnalizy({ ...w, aiStatus: 'gotowe' })).toBe(false);
    expect(czyDoAnalizy({ ...w, maTresc: false })).toBe(false);
  });
  it('filters the queue', () => {
    const w = (status: never, przypisanyEmail: string | null = null) => ({ status, rodzaj: 'zwykla' as const, przypisanyEmail });
    expect(pasujeDoFiltra(w('zalatwiona' as never, 'x@example.test'), 'wszystkie', 'me@example.test')).toBe(true);
    expect(pasujeDoFiltra(w('nowa' as never), 'do-przejrzenia', 'me@example.test')).toBe(true);
    expect(pasujeDoFiltra(w('przypisana' as never, 'ME@example.test'), 'moje', 'me@example.test')).toBe(true);
    expect(pasujeDoFiltra(w('przypisana' as never, 'x@example.test'), 'moje', 'me@example.test')).toBe(false);
    expect(pasujeDoFiltra(w('przypisana' as never, 'x@example.test'), 'przypisane', 'me@example.test')).toBe(true);
    expect(pasujeDoFiltra(w('bez_akcji' as never), 'zamkniete', 'me@example.test')).toBe(true);
    expect(pasujeDoFiltra(w('zadanie' as never), 'zamkniete', 'me@example.test')).toBe(false);
    expect(pasujeDoFiltra(w('automatyczna' as never), 'automatyczne', 'me@example.test')).toBe(true);
  });
});

describe('walidujKarteAi', () => {
  const znane = { adresyIds: new Set([5]), osobyEmaile: new Set(['anna@example.test']) };
  it('rejects an answer without a verdict', () => {
    expect(walidujKarteAi(null, znane)).toBeNull();
    expect(walidujKarteAi([], znane)).toBeNull();
    expect(walidujKarteAi({ streszczenie: 'x' }, znane)).toBeNull();
  });
  it('keeps the proposed steps trimmed, without empty ones and at most four', () => {
    const k = walidujKarteAi(
      { wymagaDzialania: true, kroki: [' Sprawdzić wpłatę ', '', 5, 'Odpisać', 'Trzeci', 'Czwarty', 'Piąty'] },
      znane,
    );
    expect(k?.kroki).toEqual(['Sprawdzić wpłatę', 'Odpisać', 'Trzeci', 'Czwarty']);
    expect(walidujKarteAi({ wymagaDzialania: false, kroki: 'nie lista' }, znane)?.kroki).toEqual([]);
    expect(walidujKarteAi({ wymagaDzialania: false }, znane)?.kroki).toEqual([]);
  });
  it('keeps what is valid and empties what the code cannot vouch for', () => {
    const k = walidujKarteAi(
      {
        wymagaDzialania: true,
        pewnosc: 'wysoka',
        adresId: 99,
        proponowanyEmail: 'ktos@example.test',
        priorytet: 'urgent',
        termin: '2026-02-30',
        tytulZadania: ' Odpowiedzieć ',
      },
      znane,
    );
    expect(k).toMatchObject({
      wymagaDzialania: true,
      pewnosc: 'wysoka',
      adresId: null,
      proponowanyEmail: null,
      priorytet: 'normal',
      termin: null,
      tytulZadania: 'Odpowiedzieć',
    });
    const dobra = walidujKarteAi(
      { wymagaDzialania: false, adresId: 5, proponowanyEmail: 'Anna@example.test', priorytet: 'low', termin: '2026-12-31' },
      znane,
    );
    expect(dobra).toMatchObject({ adresId: 5, proponowanyEmail: 'anna@example.test', priorytet: 'low', termin: '2026-12-31', pewnosc: 'srednia' });
  });
});

describe('personal mailboxes', () => {
  it('a mailbox key is the owner and the address, lower-cased', () => {
    expect(kluczSkrzynkiOsobistej(' Jan@Example.test ', 'Ania@Example.test')).toBe('os:jan@example.test:ania@example.test');
  });

  it('a mail is private while it has an owner; the shared view holds the public ones, moved ones included', () => {
    const prywatna = { skrzynkaKlucz: 'os:jan@example.test:a@example.test', wlascicielEmail: 'jan@example.test' };
    const przeniesiona = { skrzynkaKlucz: 'os:jan@example.test:a@example.test', wlascicielEmail: null };
    const wspolna = { skrzynkaKlucz: 'wspolna', wlascicielEmail: null };
    expect(czyOsobista(prywatna)).toBe(true);
    expect(czyOsobista(przeniesiona)).toBe(false);
    expect(wZakresie(prywatna, 'wspolna')).toBe(false);
    expect(wZakresie(przeniesiona, 'wspolna')).toBe(true);
    expect(wZakresie(wspolna, 'wspolna')).toBe(true);
    expect(wZakresie(prywatna, prywatna.skrzynkaKlucz)).toBe(true);
    expect(wZakresie(przeniesiona, przeniesiona.skrzynkaKlucz)).toBe(false);
    expect(wZakresie(prywatna, 'os:jan@example.test:inna@example.test')).toBe(false);
  });

  it('keeps the "fit for the team" verdict only when the model gave a real boolean', () => {
    const znane = { adresyIds: new Set<number>(), osobyEmaile: new Set<string>() };
    expect(walidujKarteAi({ wymagaDzialania: true }, znane)).not.toHaveProperty('dlaZespolu');
    expect(walidujKarteAi({ wymagaDzialania: true, dlaZespolu: 'tak' }, znane)).not.toHaveProperty('dlaZespolu');
    expect(walidujKarteAi({ wymagaDzialania: true, dlaZespolu: false, dlaZespoluPowod: ' Prywatne finanse ' }, znane)).toMatchObject({
      dlaZespolu: false,
      dlaZespoluPowod: 'Prywatne finanse',
    });
  });
});
