import { describe, expect, it } from 'vitest';
import { numerZadania, numerZFrazy, pasujeDoSzukania } from './zadania';

describe('task number', () => {
  it('is the card id behind a hash', () => {
    expect(numerZadania(12)).toBe('#12');
  });

  it('is read from what people type, and tells a sure number from a bare one', () => {
    for (const f of ['#12', '# 12', 'zadanie 12', 'Zadanie nr 12', 'numer #12']) {
      expect(numerZFrazy(f)).toEqual({ id: 12, pewny: true });
    }
    for (const f of [' 12 ', 'nr 12', 'numer 12']) expect(numerZFrazy(f)).toEqual({ id: 12, pewny: false });
  });

  it('leaves ordinary words alone', () => {
    for (const f of ['', 'Lipowa 12', '12 lokali', 'zadanie', '#', 'nr 12a']) expect(numerZFrazy(f)).toBeNull();
  });
});

describe('board search', () => {
  const toner = { id: 12, tytul: 'Zamówić toner', opis: 'Do drukarki w sekretariacie' };
  const klucze = { id: 31, tytul: 'Klucze do lokalu 12', opis: '' };

  it('finds exactly one card by "#12", and also titles by a bare 12', () => {
    expect([toner, klucze].filter((z) => pasujeDoSzukania(z, '#12'))).toEqual([toner]);
    expect([toner, klucze].filter((z) => pasujeDoSzukania(z, 'zadanie 12'))).toEqual([toner]);
    expect([toner, klucze].filter((z) => pasujeDoSzukania(z, '12'))).toEqual([toner, klucze]);
  });

  it('takes "nr 12" for a number or for words of a title', () => {
    const lokal = { id: 40, tytul: 'Klucze do lokalu nr 12', opis: '' };
    expect([toner, klucze, lokal].filter((z) => pasujeDoSzukania(z, 'nr 12'))).toEqual([toner, lokal]);
  });

  it('finds a card by its number and title together, as the app shows them', () => {
    expect([toner, klucze].filter((z) => pasujeDoSzukania(z, '#12 Zamówić toner'))).toEqual([toner]);
    expect(pasujeDoSzukania(toner, '#1 toner')).toBe(false);
  });

  it('finds words of the title and description, without Polish letters and in any order', () => {
    expect(pasujeDoSzukania(toner, 'TONER zamowic')).toBe(true);
    expect(pasujeDoSzukania(toner, 'sekretar toner')).toBe(true);
    expect(pasujeDoSzukania(toner, 'toner klucze')).toBe(false);
  });

  it('shows everything until something is typed', () => {
    for (const f of ['', '  ', '#']) expect(pasujeDoSzukania(klucze, f)).toBe(true);
  });
});
