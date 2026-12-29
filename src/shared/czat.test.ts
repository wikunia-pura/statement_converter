import { describe, expect, it } from 'vitest';
import { CZAT_EMOTY, CZAT_STORAGE_KEY, CZAT_STRONA, buzkiNaEmoty, czatDoPowiadomienia, czatMiniaturaKey, doOznaczenia, ktoPrzeczytal, listaCzatu, nazwaRozmowy, odbiorcy, przerwaWCzacie, samaEmota, stanOsoby, toSamoNadanie, zastapOd, zlozCzat } from './czat';
import type { CzatNowa, CzatRozmowa, CzatWiadomosc } from './types';

const w = (id: number, tresc = `w${id}`): CzatWiadomosc => ({
  id,
  autorEmail: 'a@example.test',
  tresc,
  mentions: [],
  zalaczniki: [],
  createdAt: '2026-01-01T10:00:00.000Z',
});
const ids = (lista: CzatWiadomosc[]) => lista.map((x) => x.id);

describe('buzkiNaEmoty', () => {
  it('turns a smiley standing alone into an emoji', () => {
    expect(buzkiNaEmoty('Hej :) jak tam ;)')).toBe('Hej 🙂 jak tam 😉');
    expect(buzkiNaEmoty(':D :D')).toBe('😄 😄');
    expect(buzkiNaEmoty('dzięki <3\n:P')).toBe('dzięki ❤️\n😛');
  });

  it('leaves everything glued to other text alone', () => {
    for (const tekst of ['https://example.test', '(pkt 5:)', 'godz. 8:00', 'constructor', 'a :)b']) {
      expect(buzkiNaEmoty(tekst)).toBe(tekst);
    }
  });
});

describe('toSamoNadanie', () => {
  const n = { tresc: 'Hej', mentions: ['a@example.test', 'b@example.test'], pliki: [{ nazwa: 'a.pdf', rozmiar: 10 }] };

  it('knows a message sent again, whatever the order of the people', () => {
    expect(toSamoNadanie(n, { ...n, mentions: ['B@example.test', 'a@example.test'] })).toBe(true);
  });

  it('tells apart another text, person or file', () => {
    expect(toSamoNadanie(n, { ...n, tresc: 'Hej!' })).toBe(false);
    expect(toSamoNadanie(n, { ...n, mentions: [] })).toBe(false);
    expect(toSamoNadanie(n, { ...n, pliki: [{ nazwa: 'a.pdf', rozmiar: 11 }] })).toBe(false);
  });
});

describe('samaEmota', () => {
  it('knows a message of emoji only', () => {
    for (const emota of CZAT_EMOTY) expect(samaEmota(emota), emota).toBe(true);
    expect(samaEmota(' 👍 🎉 ')).toBe(true);
    expect(samaEmota('👍🏽')).toBe(true);
    expect(samaEmota('🇵🇱')).toBe(true);
  });

  it('is not fooled by digits, text or a long row', () => {
    for (const tekst of ['', '   ', '123', '#', 'ok 👍', '👍'.repeat(20)]) expect(samaEmota(tekst), tekst).toBe(false);
  });
});

describe('zastapOd', () => {
  it('drops a deleted message however far back it is, and keeps what lies below the read', () => {
    const naEkranie = Array.from({ length: CZAT_STRONA + 50 }, (_, i) => w(i + 1));
    const odczyt = naEkranie.slice(10).filter((x) => x.id !== 20);
    const po = ids(zastapOd(naEkranie, odczyt, 11));
    expect(po).not.toContain(20);
    expect(po).toContain(1);
    expect(po).toHaveLength(naEkranie.length - 1);
    expect(zastapOd([w(3), w(4)], [], 3)).toEqual([]);
  });
});

describe('zlozCzat', () => {
  it('adds newer and older messages once each, oldest first', () => {
    expect(ids(zlozCzat([w(3), w(4)], [w(4), w(5)]))).toEqual([3, 4, 5]);
    expect(ids(zlozCzat([w(3), w(4)], [w(1), w(2)]))).toEqual([1, 2, 3, 4]);
    // An own message (6) lands before somebody's earlier one (5) is read.
    expect(ids(zlozCzat([w(4), w(6)], [w(5), w(6)]))).toEqual([4, 5, 6]);
  });

  it('drops what a full read of the newest page no longer has', () => {
    expect(ids(zlozCzat([w(1), w(2), w(3)], [w(1), w(3)], true))).toEqual([1, 3]);
    expect(zlozCzat([w(1)], [], true)).toEqual([]);
  });

  it('keeps older messages the newest page does not reach', () => {
    const strona = Array.from({ length: CZAT_STRONA }, (_, i) => w(i + 11));
    const wynik = ids(zlozCzat([w(1), w(2), w(11), w(500)], strona, true));
    expect(wynik.slice(0, 3)).toEqual([1, 2, 11]);
    expect(wynik).not.toContain(500);
    expect(wynik).toHaveLength(CZAT_STRONA + 2);
  });

  it('starts over when more came than one page holds, rather than hide a hole', () => {
    const strona = Array.from({ length: CZAT_STRONA }, (_, i) => w(i + 300));
    expect(przerwaWCzacie([w(1), w(2)], strona)).toBe(true);
    expect(ids(zlozCzat([w(1), w(2)], strona, true))[0]).toBe(300);
    expect(przerwaWCzacie([w(1), w(300)], strona)).toBe(false);
    expect(przerwaWCzacie([], strona)).toBe(false);
    expect(przerwaWCzacie([w(1)], [w(5)])).toBe(false);
  });
});

describe('conversations', () => {
  const JA = 'Ja@example.test';
  const osoby = [
    { email: 'ja@example.test', firstName: 'Jan' },
    { email: 'Ola@example.test', firstName: 'Ola', lastName: 'Nowa' },
    { email: 'ewa@example.test', firstName: 'Ewa' },
  ];
  const r = (id: number, rodzaj: CzatRozmowa['rodzaj'], inni: string[], godzina: number | null, nazwa = ''): CzatRozmowa => ({
    id,
    rodzaj,
    nazwa,
    uczestnicy: rodzaj === 'ogolny' ? [] : ['ja@example.test', ...inni],
    createdAt: '2026-01-01T08:00:00.000Z',
    ostatnia:
      godzina === null
        ? null
        : { id: godzina, autorEmail: JA, tresc: 'x', createdAt: `2026-01-01T${godzina}:00:00.000Z` },
    nieprzeczytane: 0,
  });

  it('names a pair after the other person and a group after its name or its people', () => {
    expect(nazwaRozmowy(r(2, 'osoba', ['ola@example.test'], 10), JA, osoby)).toBe('Ola Nowa');
    expect(nazwaRozmowy(r(2, 'osoba', ['gone@example.test'], 10), JA, osoby)).toBe('gone@example.test');
    expect(nazwaRozmowy(r(3, 'grupa', ['ola@example.test', 'ewa@example.test'], 10), JA, osoby)).toBe('Ewa, Ola');
    expect(nazwaRozmowy(r(3, 'grupa', ['ola@example.test'], 10, 'Zarząd'), JA, osoby)).toBe('Zarząd');
    expect(nazwaRozmowy(r(3, 'grupa', [], 10), JA, osoby)).toBeNull();
  });

  it('offers for a tag only people who will see the message', () => {
    const emaile = (x: CzatRozmowa) => doOznaczenia(x, osoby).map((o) => o.email);
    expect(emaile(r(1, 'ogolny', [], null))).toEqual(osoby.map((o) => o.email));
    expect(emaile(r(3, 'grupa', ['ola@example.test'], null))).toEqual(['ja@example.test', 'Ola@example.test']);
  });

  it('keeps the office channel first, then the freshest; an empty pair is just a person', () => {
    const lista = listaCzatu(
      [r(2, 'osoba', ['ola@example.test'], 10), r(1, 'ogolny', [], null), r(4, 'osoba', ['ewa@example.test'], null), r(3, 'grupa', ['ewa@example.test'], 12)],
      JA,
      osoby,
    );
    expect(lista.rozmowy.map((x) => x.id)).toEqual([1, 3, 2]);
    expect(lista.osoby.map((o) => o.email)).toEqual(['ewa@example.test']);
  });
});

describe('chat file keys', () => {
  const uuid = '0f8fad5b-d9cb-469f-a165-70867728950e';

  it('takes a key in a conversation folder only', () => {
    expect(CZAT_STORAGE_KEY.test(`7/${uuid}.pdf`)).toBe(true);
    expect(CZAT_STORAGE_KEY.test(`7/${uuid}`)).toBe(true);
    for (const zly of [`${uuid}.pdf`, `0/${uuid}.pdf`, `7/../${uuid}.pdf`, `7/miniatury/${uuid}.webp`, `x/${uuid}`]) {
      expect(CZAT_STORAGE_KEY.test(zly), zly).toBe(false);
    }
  });

  it('keeps a picture thumbnail in the folder of its conversation', () => {
    expect(czatMiniaturaKey(`7/${uuid}.png`)).toBe(`7/miniatury/${uuid}.webp`);
    expect(czatMiniaturaKey(`7/${uuid}.pdf`)).toBeNull();
    expect(czatMiniaturaKey(`${uuid}.png`)).toBeNull();
  });
});

describe('read receipts', () => {
  const ola = { email: 'Ola@example.test', firstName: 'Ola' };
  const ewa = { email: 'ewa@example.test', firstName: 'Ewa' };
  const odczyt = (email: string, przeczytaneId: number, dolaczylAt = '2025-12-01T10:00:00.000Z') => ({ email, przeczytaneId, dolaczylAt });

  it('tells who has read a message and who has not', () => {
    const wynik = ktoPrzeczytal(w(5), [ewa, ola], [odczyt('ola@example.test', 5), odczyt('ewa@example.test', 4)]);
    expect(wynik).toEqual({ przeczytali: [ola], nie: [ewa] });
  });

  it('counts a person without a reading place as not having read', () => {
    expect(ktoPrzeczytal(w(5), [ola], [])).toEqual({ przeczytali: [], nie: [ola] });
  });

  it('says nothing about somebody who joined after the message', () => {
    expect(ktoPrzeczytal(w(5), [ola], [odczyt('ola@example.test', 9, '2026-01-02T10:00:00.000Z')])).toEqual({ przeczytali: [], nie: [] });
  });

  it('expects the whole office in the channel and only its people in a group, never the author', () => {
    const osoby = [{ email: 'JA@example.test' }, ola, ewa, { email: ' ' }];
    const r: CzatRozmowa = { id: 1, rodzaj: 'ogolny', nazwa: '', uczestnicy: [], createdAt: '', ostatnia: null, nieprzeczytane: 0 };
    expect(odbiorcy(r, 'ja@example.test', osoby)).toEqual([ewa, ola]);
    expect(odbiorcy({ ...r, rodzaj: 'grupa', uczestnicy: ['ja@example.test', 'ola@example.test'] }, 'ja@example.test', osoby)).toEqual([ola]);
  });
});

describe('stanOsoby', () => {
  it('needs input on the computer, not just a running app', () => {
    expect(stanOsoby({ widzianyS: 30, aktywnyS: 60 })).toBe('jest');
    expect(stanOsoby({ widzianyS: 30, aktywnyS: 1200 })).toBe('odszedl');
  });

  it('is off when the app has stopped reporting, however fresh the last input', () => {
    expect(stanOsoby({ widzianyS: 200, aktywnyS: 200 })).toBe('brak');
  });
});

describe('czatDoPowiadomienia', () => {
  const ja = 'ja@example.test';
  const n = (id: number, zmiany: Partial<CzatNowa> = {}): CzatNowa => ({
    ...w(id), rozmowaId: 2, rodzaj: 'osoba', nazwa: '', przeczytana: false, ...zmiany,
  });
  const wTle = (nowe: CzatNowa[]) => czatDoPowiadomienia(nowe, ja, false, new Set());

  it('announces what was written to me alone, and elsewhere only what tags me', () => {
    const wynik = wTle([
      n(1),
      n(2, { rozmowaId: 1, rodzaj: 'ogolny' }),
      n(3, { rozmowaId: 1, rodzaj: 'ogolny', mentions: ['JA@example.test'] }),
      n(4, { rozmowaId: 3, rodzaj: 'grupa' }),
    ]);
    expect(wynik.powiadomienia.map((p) => [p.ostatnia.id, p.oznaczenie])).toEqual([[1, false], [3, true]]);
    expect(wynik.doId).toBe(4);
  });

  it('says nothing about my own messages and those already read, but moves past them', () => {
    const wynik = wTle([n(1, { autorEmail: ja }), n(2, { przeczytana: true })]);
    expect(wynik.powiadomienia).toEqual([]);
    expect(wynik.doId).toBe(2);
    expect(wTle([]).doId).toBeNull();
  });

  it('puts the messages of one conversation together', () => {
    const wynik = wTle([n(1), n(2), n(3)]).powiadomienia;
    expect(wynik).toHaveLength(1);
    expect(wynik).toMatchObject([{ ile: 3, oznaczenie: false, ostatnia: { id: 3 } }]);
  });

  it('shows the message that tags me, not a later one that does not', () => {
    const wynik = wTle([n(1), n(2, { mentions: [ja] }), n(3)]).powiadomienia;
    expect(wynik).toMatchObject([{ ile: 3, oznaczenie: true, ostatnia: { id: 2 } }]);
  });

  it('with the app in front waits one round, for the open conversation to mark it read', () => {
    const pierwsza = czatDoPowiadomienia([n(1, { autorEmail: ja }), n(2), n(3)], ja, true, new Set());
    expect(pierwsza.powiadomienia).toEqual([]);
    expect(pierwsza.doId).toBe(1);

    const przeczytana = czatDoPowiadomienia([n(2, { przeczytana: true }), n(3, { przeczytana: true })], ja, true, pierwsza.odlozone);
    expect(przeczytana.powiadomienia).toEqual([]);
    expect(przeczytana.doId).toBe(3);

    const nadalNie = czatDoPowiadomienia([n(2), n(3), n(4)], ja, true, pierwsza.odlozone);
    expect(nadalNie.powiadomienia).toMatchObject([{ ile: 2, ostatnia: { id: 3 } }]);
    expect(nadalNie.doId).toBe(3);
    expect([...nadalNie.odlozone]).toEqual([4]);
  });
});
