import { describe, expect, it } from 'vitest';
import { odczytajOdpowiedz, potwierdzonyPrzelew, przelewyZHistorii } from './pozwy-historia';

// An invented history, laid out the way online banking prints one: a title wrapped
// over two lines, the thousands grouped with a no-break space.
const TEKST = [
  'Historia rachunku 00 0000 0000 0000 0000 0000 0000',
  'Data operacji Data księgowania Opis Kwota',
  '12.03.2026 12.03.2026 PRZELEW PRZYCHODZĄCY',
  'Tytuł: CZYNSZ ZA LUTY 2026 LOK',
  '7 ŁĄCZNIE Z ZALEGŁOŚCIĄ',
  '+1 450,00 PLN',
  '2026-04-10 Przelew przychodzący',
  'Tytuł: opłaty kwiecień',
  '150.00',
].join('\n');

describe('potwierdzonyPrzelew', () => {
  it('confirms a transfer whose title wraps and whose amount has a no-break space', () => {
    expect(
      potwierdzonyPrzelew(TEKST, { data: '2026-03-12', kwota: 1450, tytul: 'CZYNSZ ZA LUTY 2026 LOK 7 ŁĄCZNIE Z ZALEGŁOŚCIĄ' }),
    ).toBe(true);
  });

  it('folds letters and finds an ISO date', () => {
    expect(potwierdzonyPrzelew(TEKST, { data: '2026-04-10', kwota: 150, tytul: 'Opłaty Kwiecień' })).toBe(true);
  });

  it('refuses a misread amount', () => {
    expect(potwierdzonyPrzelew(TEKST, { data: '2026-03-12', kwota: 1540, tytul: 'CZYNSZ ZA LUTY 2026' })).toBe(false);
  });

  it('refuses a wrong day', () => {
    expect(potwierdzonyPrzelew(TEKST, { data: '2026-03-13', kwota: 1450, tytul: 'CZYNSZ ZA LUTY 2026' })).toBe(false);
  });

  it('refuses a title the PDF does not print', () => {
    expect(potwierdzonyPrzelew(TEKST, { data: '2026-03-12', kwota: 1450, tytul: 'CZYNSZ ZA MARZEC 2026' })).toBe(false);
  });

  it('refuses an invalid date or amount', () => {
    expect(potwierdzonyPrzelew(TEKST, { data: '2026-02-30', kwota: 1450, tytul: '' })).toBe(false);
    expect(potwierdzonyPrzelew(TEKST, { data: '2026-03-12', kwota: 0, tytul: '' })).toBe(false);
  });
});

describe('odczytajOdpowiedz', () => {
  it('reads the rows, tolerating prose around the JSON and amounts as text', () => {
    expect(odczytajOdpowiedz('Here: {"przelewy":[["2026-03-12",1450,"A"],["2026-04-10","150,00","B"]]} done')).toEqual([
      { data: '2026-03-12', kwota: 1450, tytul: 'A' },
      { data: '2026-04-10', kwota: 150, tytul: 'B' },
    ]);
  });

  it('drops rows of another shape and makes amounts positive', () => {
    expect(odczytajOdpowiedz('{"przelewy":[["2026-03-12",-20.5],"x",[1,2,3],["2026-03-13","abc","C"]]}')).toEqual([
      { data: '2026-03-12', kwota: 20.5, tytul: '' },
    ]);
  });

  it('is null when the answer is not that JSON', () => {
    expect(odczytajOdpowiedz('no transfers')).toBeNull();
    expect(odczytajOdpowiedz('{"przelewy":')).toBeNull();
    expect(odczytajOdpowiedz('{"rows":[]}')).toBeNull();
  });
});

describe('przelewyZHistorii', () => {
  it('keeps what the text confirms, marked as from the history, and counts the rest', () => {
    const { przelewy, pominiete } = przelewyZHistorii(
      TEKST,
      [
        { data: '2026-04-10', kwota: 150, tytul: 'opłaty kwiecień' },
        { data: '2026-04-11', kwota: 999, tytul: 'made up' },
      ],
      'historia.pdf',
    );
    expect(przelewy).toEqual([
      { data: '2026-04-10', kwota: 150, tytul: 'opłaty kwiecień', konto: '', plik: 'historia.pdf', zHistorii: true },
    ]);
    expect(pominiete).toBe(1);
  });
});
