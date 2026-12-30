import { describe, expect, it } from 'vitest';
import {
  adresZNaglowka,
  czyDoAnalizy,
  czyDoWiadomosci,
  czyOsobista,
  czySpam,
  czyZamknieta,
  granicaRetencji,
  idWiadomosci,
  kluczSkrzynkiOsobistej,
  odKiedyPierwszySkan,
  oczyscCytat,
  pasujeDoFiltra,
  pdfDoOdczytu,
  powodBrakuSkanu,
  czyKrotkaTresc,
  przytnij,
  rozdzielCytat,
  rozpoznajAutomatyczna,
  uprosTresc,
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
  it('recognises an autoresponder or a bounce by its subject when it sets no header', () => {
    expect(rozpoznajAutomatyczna({ ...baza, temat: 'Autoresponder: RWE004098471' })).toBe('auto-submitted');
    expect(rozpoznajAutomatyczna({ ...baza, temat: 'Automatyczna odpowiedź: Faktura' })).toBe('auto-submitted');
    expect(rozpoznajAutomatyczna({ ...baza, temat: 'Out of Office: urlop' })).toBe('auto-submitted');
    expect(rozpoznajAutomatyczna({ ...baza, temat: 'Undeliverable: Opłaty' })).toBe('zwrot');
    expect(rozpoznajAutomatyczna({ ...baza, temat: 'Nieobecność' })).toBeNull();
    expect(rozpoznajAutomatyczna({ ...baza, temat: 'Re: Autoresponder nie działa' })).toBeNull();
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
  it('cuts the reply headers of Polish webmail, Gmail, Apple Mail and Outlook, also in the middle of a line', () => {
    const cut = (t: string) => rozdzielCytat(t).nowy;
    expect(cut('Dziękuję. Dnia 16 grudnia 2026 09:29 Jan <j@example.test> napisał(a): Dzień dobry, stare')).toBe('Dziękuję.');
    expect(cut('Tak\n\nśr., 9 gru 2026 o 08:29 Biuro <b@example.test> napisał(a):\nstare')).toBe('Tak');
    expect(cut('Ok\n\nsob., 29 sie 2026, 11:00 użytkownik Jan <j@example.test>\nnapisał:\nstare')).toBe('Ok');
    expect(cut('Ok\n\nWiadomość napisana przez Jan <j@example.test> w dniu 2 gru 2026, o godz. 10:11:\nstare')).toBe('Ok');
    expect(cut('Ok\n*From:* Jan <j@example.test>\n*Sent:* Wednesday\nstare')).toBe('Ok');
    expect(cut('Ok\n-----Original Message-----\nstare')).toBe('Ok');
  });
  it('keeps the quote apart, without its marks, and drops a closing notice', () => {
    const { nowy, cytat } = rozdzielCytat(
      'Proszę o fakturę za grudzień, bez niej nie zaksięgujemy wpłaty.\nTreść tej wiadomości zawiera informacje poufne.\n\nOn Mon, 1 Dec 2026, Jan wrote:\n> pytanie\n> o fakturę',
    );
    expect(nowy).toBe('Proszę o fakturę za grudzień, bez niej nie zaksięgujemy wpłaty.');
    expect(cytat).toBe('On Mon, 1 Dec 2026, Jan wrote:\npytanie\no fakturę');
  });
  it('gives a forward its forwarded text', () => {
    expect(oczyscCytat('---------- Forwarded message ---------\nOd: Jan <j@example.test>\nProszę o zajęcie się sprawą.')).toContain(
      'Proszę o zajęcie się sprawą.',
    );
  });
  it('clears the noise of a converted body: entities, line marks, picture slots, link duplicates, long links', () => {
    expect(uprosTresc('A&nbsp;&amp;&#322;&#x105; B')).toBe('A &łą B');
    expect(uprosTresc('Zasady#n#Zawsze#n#Dalej')).toBe('Zasady\nZawsze\nDalej');
    expect(uprosTresc('Logo [cid:image001.png@01DA] biuro@example.test <mailto:biuro@example.test>')).toBe('Logo biuro@example.test');
    expect(uprosTresc(`Link https://example.test/${'a'.repeat(60)} koniec`)).toBe('Link https://example.test/… koniec');
    expect(uprosTresc('a\n\n\n\nb')).toBe('a\n\nb');
  });
  it('knows a mail that says next to nothing of its own', () => {
    expect(czyKrotkaTresc('')).toBe(true);
    expect(czyKrotkaTresc('W załączniku faktura.\n\nPozdrawiam\nJan\n\nWysłano z mojego iPhone')).toBe(true);
    expect(
      czyKrotkaTresc('Dzień dobry, proszę o sprawdzenie wpłaty za lokal 12 za listopad, bo w saldzie widzę niedopłatę.'),
    ).toBe(false);
    // A forward counts by what it forwards.
    expect(czyKrotkaTresc('\n---------- Forwarded message ---------\nFrom: Jan <jan@example.test>\nW załączniku.')).toBe(true);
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
    const w = (status: never, przypisanyEmail: string | null = null, ai: { wymagaDzialania: boolean } | null = null) => ({
      status,
      rodzaj: 'zwykla' as const,
      przypisanyEmail,
      zadanieId: null,
      ai: ai as never,
      aiStatus: 'gotowe' as const,
    });
    expect(pasujeDoFiltra(w('zalatwiona' as never, 'x@example.test'), 'wszystkie', 'me@example.test')).toBe(true);
    expect(pasujeDoFiltra(w('nowa' as never), 'do-przejrzenia', 'me@example.test')).toBe(true);
    expect(pasujeDoFiltra(w('przypisana' as never, 'ME@example.test'), 'moje', 'me@example.test')).toBe(true);
    expect(pasujeDoFiltra(w('przypisana' as never, 'x@example.test'), 'moje', 'me@example.test')).toBe(false);
    expect(pasujeDoFiltra(w('przypisana' as never, 'x@example.test'), 'przypisane', 'me@example.test')).toBe(true);
    expect(pasujeDoFiltra(w('bez_akcji' as never), 'zamkniete', 'me@example.test')).toBe(true);
    expect(pasujeDoFiltra(w('zadanie' as never), 'zamkniete', 'me@example.test')).toBe(false);
    expect(pasujeDoFiltra(w('kosz' as never), 'kosz', 'me@example.test')).toBe(true);
    expect(pasujeDoFiltra(w('nowa' as never), 'kosz', 'me@example.test')).toBe(false);
    for (const f of ['wszystkie', 'zamkniete', 'spam', 'do-przejrzenia', 'moje'] as const) {
      expect(pasujeDoFiltra(w('kosz' as never), f, 'me@example.test')).toBe(false);
    }
    expect(pasujeDoFiltra(w('automatyczna' as never), 'automatyczne', 'me@example.test')).toBe(true);
  });
  it('keeps a mail with an assigned task in Assigned and Mine, and filters tasks by the link alone', () => {
    const me = 'me@example.test';
    const base = { rodzaj: 'zwykla' as const, ai: null as never };
    const withTask = { ...base, status: 'zadanie' as never, przypisanyEmail: 'ME@example.test', zadanieId: 7 };
    expect(pasujeDoFiltra(withTask, 'przypisane', me)).toBe(true);
    expect(pasujeDoFiltra(withTask, 'moje', me)).toBe(true);
    expect(pasujeDoFiltra(withTask, 'zadania', me)).toBe(true);
    expect(pasujeDoFiltra({ ...withTask, przypisanyEmail: 'x@example.test' }, 'moje', me)).toBe(false);
    const noOwner = { ...withTask, przypisanyEmail: null };
    expect(pasujeDoFiltra(noOwner, 'przypisane', me)).toBe(false);
    expect(pasujeDoFiltra(noOwner, 'moje', me)).toBe(false);
    expect(pasujeDoFiltra(noOwner, 'zadania', me)).toBe(true);
    const assignedOnly = { ...base, status: 'przypisana' as never, przypisanyEmail: me, zadanieId: null };
    expect(pasujeDoFiltra(assignedOnly, 'zadania', me)).toBe(false);
  });
  it('keeps a mail with nothing to do apart from spam, and both apart from the review queue', () => {
    const w = (status: string, ai: { wymagaDzialania: boolean; spam?: boolean } | null, aiStatus = ai ? 'gotowe' : 'oczekuje') => ({
      status: status as never,
      rodzaj: 'zwykla' as const,
      przypisanyEmail: null,
      zadanieId: null,
      ai: ai as never,
      aiStatus: aiStatus as never,
    });
    const kolejki = (m: ReturnType<typeof w>) =>
      (['do-przejrzenia', 'do-wiadomosci', 'spam', 'wszystkie'] as const).filter((f) => pasujeDoFiltra(m, f, 'me@example.test'));
    expect(kolejki(w('nowa', { wymagaDzialania: true }))).toEqual(['do-przejrzenia', 'wszystkie']);
    expect(kolejki(w('nowa', { wymagaDzialania: false, spam: false }))).toEqual(['do-wiadomosci', 'wszystkie']);
    expect(kolejki(w('nowa', { wymagaDzialania: false, spam: true }))).toEqual(['spam']);
    // A card from before the field: "Spam" can be emptied for good, so never there.
    expect(kolejki(w('nowa', { wymagaDzialania: false }))).toEqual(['do-wiadomosci', 'wszystkie']);
    // Being analysed again: the old verdict does not put it where mails are deleted.
    expect(kolejki(w('nowa', { wymagaDzialania: false, spam: true }, 'oczekuje'))).not.toContain('spam');
    // Not analysed yet: stays in the review queue.
    expect(kolejki(w('nowa', null))).toEqual(['do-przejrzenia', 'wszystkie']);
    // Somebody took it: neither queue, whatever the AI said.
    expect(kolejki(w('przypisana', { wymagaDzialania: false, spam: true }))).toEqual(['wszystkie']);
    expect(czySpam(w('bez_akcji', { wymagaDzialania: false, spam: true }))).toBe(false);
    expect(czyDoWiadomosci(w('bez_akcji', { wymagaDzialania: false }))).toBe(false);
  });
});

describe('walidujKarteAi', () => {
  const znane = { adresyIds: new Set([5]), osobyEmaile: new Set(['anna@example.test']) };
  it('rejects an answer without a verdict', () => {
    expect(walidujKarteAi(null, znane)).toBeNull();
    expect(walidujKarteAi([], znane)).toBeNull();
    expect(walidujKarteAi({ streszczenie: 'x' }, znane)).toBeNull();
  });
  it('takes a mail for spam only on a clear yes, and never one that needs action', () => {
    expect(walidujKarteAi({ wymagaDzialania: false, spam: true }, znane)?.spam).toBe(true);
    expect(walidujKarteAi({ wymagaDzialania: true, spam: true }, znane)?.spam).toBe(false);
    for (const spam of ['true', 1, null, undefined]) expect(walidujKarteAi({ wymagaDzialania: false, spam }, znane)?.spam).not.toBe(true);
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
  it('keeps a category of the fixed list, files any other under "inne"', () => {
    expect(walidujKarteAi({ wymagaDzialania: true, kategoria: ' Awaria ' }, znane)?.kategoria).toBe('awaria');
    expect(walidujKarteAi({ wymagaDzialania: true, kategoria: 'pismo urzędowe' }, znane)?.kategoria).toBe('pismo urzędowe');
    expect(walidujKarteAi({ wymagaDzialania: true, kategoria: 'prośba o kontakt' }, znane)?.kategoria).toBe('inne');
    expect(walidujKarteAi({ wymagaDzialania: true }, znane)?.kategoria).toBe('');
  });
  it('keeps the month of a financial question only when it is a real YYYY-MM', () => {
    expect(walidujKarteAi({ wymagaDzialania: true, miesiac: ' 2026-11 ' }, znane)?.miesiac).toBe('2026-11');
    for (const zly of ['2026-13', '2026-00', '2026-1', 'listopad 2026', '2026-11-05', 11, null, undefined]) {
      expect(walidujKarteAi({ wymagaDzialania: true, miesiac: zly }, znane)?.miesiac).toBeNull();
    }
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

describe('pdfDoOdczytu', () => {
  const pdf = { nazwa: 'Skan.PDF', rozmiar: 1000, typ: 'application/octet-stream' };
  const w = (over = {}) => ({ trescTekst: 'W załączeniu.', zalacznikiTekst: null, zalaczniki: [pdf], ...over }) as never;
  it('is the PDF of a mail that says nothing and whose files gave no text', () => {
    expect(pdfDoOdczytu(w())).toBe(pdf);
    expect(pdfDoOdczytu(w({ zalacznikiTekst: 'Faktura' }))).toBeNull();
    expect(pdfDoOdczytu(w({ trescTekst: 'Proszę o korektę faktury za listopad, bo kwota się nie zgadza z umową. '.repeat(5) }))).toBeNull();
    expect(pdfDoOdczytu(w({ zalaczniki: [{ ...pdf, rozmiar: 50_000_000 }, { nazwa: 'a.jpg', rozmiar: 1, typ: 'image/jpeg' }] }))).toBeNull();
  });
});

describe('walidujKarteAi: a possible fraud', () => {
  it('takes only a plain true, with its reason', () => {
    const z = (oszustwo: unknown) => walidujKarteAi({ wymagaDzialania: true, oszustwo, oszustwoPowod: 'Zły adres' }, { osobyEmaile: new Set(), adresyIds: new Set() });
    expect(z(true)).toMatchObject({ oszustwo: true, oszustwoPowod: 'Zły adres' });
    expect(z('false')?.oszustwo).toBeFalsy();
  });
});
