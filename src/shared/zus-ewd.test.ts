/**
 * What holds a ZUS document back from a second send — the rule behind the `aktywna` unique index.
 */
import { describe, expect, it } from 'vitest';
import { ZusWysylka, blokujeDokument, czekaNaPotwierdzenie, etapZusWysylki, kluczWysylki, normalizeDaneWysylki, odstepMs } from './zus-ewd';

const wysylka = (o: Partial<ZusWysylka> = {}): ZusWysylka => ({
  id: 1,
  nip: '5260250995',
  okres: '2026-10',
  dokument: 'r:7:2026-10',
  identyfikator: 1,
  nazwa: 'DRA 2026-10',
  srodowisko: 'prod',
  at: '2026-11-02T10:00:00.000Z',
  by: 'ktos',
  plik: 'x.xml',
  podpisal: 'Jan Test',
  idPrzesylki: null,
  opis: '',
  sprawdzono: null,
  potwierdzenie: null,
  niepewna: false,
  rozstrzygnieta: null,
  ...o,
});

const potwierdzenie = (przyjeta: boolean): NonNullable<ZusWysylka['potwierdzenie']> => ({
  at: '2026-11-02T11:00:00.000Z',
  id: 'p1',
  przyjeta,
  status: '',
  bledy: [],
  upowaznienie: '',
  podpisal: '',
  zarejestrowano: '',
  plik: '',
  tresc: '',
  kontener: '',
});

describe('blokujeDokument', () => {
  it('a send recorded before the POST holds the document', () => {
    expect(blokujeDokument(wysylka({ niepewna: true }))).toBe(true);
  });

  it('a send ZUS took holds it until the confirmation comes', () => {
    expect(blokujeDokument(wysylka({ idPrzesylki: 'A1' }))).toBe(true);
    expect(blokujeDokument(wysylka({ idPrzesylki: 'A1', potwierdzenie: potwierdzenie(true) }))).toBe(false);
  });

  it('a refused confirmation frees the document, a person settling an uncertain send too', () => {
    expect(blokujeDokument(wysylka({ idPrzesylki: 'A1', potwierdzenie: potwierdzenie(false) }))).toBe(false);
    expect(blokujeDokument(wysylka({ niepewna: true, rozstrzygnieta: { at: 'x', by: 'y', jak: 'nie_dotarla' } }))).toBe(false);
  });

  it('a send ZUS certainly did not take holds nothing', () => {
    expect(blokujeDokument(wysylka({ opis: 'Brak połączenia' }))).toBe(false);
  });

  it('only production holds', () => {
    expect(blokujeDokument(wysylka({ srodowisko: 'test', niepewna: true }))).toBe(false);
  });

  it('a send given up on no longer waits', () => {
    const w = wysylka({ idPrzesylki: 'A1', rozstrzygnieta: { at: 'x', by: 'y', jak: 'porzucona' } });
    expect(czekaNaPotwierdzenie(w)).toBe(false);
    expect(blokujeDokument(w)).toBe(false);
  });
});

describe('the rest of the send rules', () => {
  it('a correction is another document', () => {
    expect(kluczWysylki('r:7:2026-10', 1)).not.toBe(kluczWysylki('r:7:2026-10', 2));
    expect(kluczWysylki('z:7:a:b', null)).toBe('z:7:a:b');
  });

  it('the automat slows down with the send age', () => {
    const at = '2026-11-02T10:00:00.000Z';
    const w = wysylka({ at });
    const po = (ms: number) => odstepMs(w, Date.parse(at) + ms);
    expect(po(60_000)).toBe(60_000);
    expect(po(30 * 60_000)).toBe(5 * 60_000);
    expect(po(5 * 3600_000)).toBe(30 * 60_000);
    expect(po(3 * 24 * 3600_000)).toBe(2 * 3600_000);
  });

  it('the stage of a send follows its confirmation, then a settlement', () => {
    expect(etapZusWysylki(wysylka({ idPrzesylki: 'A1' }))).toBe('czeka');
    expect(etapZusWysylki(wysylka({ idPrzesylki: 'A1', potwierdzenie: potwierdzenie(true) }))).toBe('przyjeta');
    expect(etapZusWysylki(wysylka({ idPrzesylki: 'A1', potwierdzenie: potwierdzenie(false) }))).toBe('odrzucona');
    expect(etapZusWysylki(wysylka({ opis: 'x' }))).toBe('nie_wyslano');
  });

  it('a stored send is read back safely', () => {
    const d = normalizeDaneWysylki({ niepewna: 'yes', idPrzesylki: '', rozstrzygnieta: { jak: 'bogus', at: 'x' } });
    expect(d.niepewna).toBe(false);
    expect(d.idPrzesylki).toBeNull();
    expect(d.rozstrzygnieta).toBeNull();
  });
});
