import { describe, expect, it } from 'vitest';
import { kontroleNaLiscie, kontroleOsoby, kontrolePrzypisywalne, type KsiegowanieKontrola } from './ksiegowania-kontrole';

const pdf = (id: number, email: string, zrobioneAt: string | null = null): KsiegowanieKontrola => ({
  id,
  email,
  okres: `okres ${id}`,
  nazwa: `kontrola-${id}.pdf`,
  obiekt: `0000000${id}-0000-4000-8000-000000000000.pdf`,
  rozmiar: 1,
  dodanyAt: `2026-01-0${id}T10:00:00Z`,
  zrobioneAt,
  zrobioneBy: zrobioneAt ? email : '',
});

const list = [
  pdf(1, 'a@example.pl'),
  pdf(2, 'b@example.pl'),
  pdf(3, 'A@example.pl ', '2026-01-04T10:00:00Z'),
  pdf(4, 'a@example.pl'),
];
const ids = (rows: KsiegowanieKontrola[]) => rows.map((k) => k.id);

describe('the audit PDFs above the bookings', () => {
  it('"Moje" is the signed-in mailbox, whatever its letter case; without one it is empty', () => {
    expect(ids(kontroleOsoby(list, 'moje', 'a@Example.pl'))).toEqual([1, 3, 4]);
    expect(kontroleOsoby(list, 'moje', '')).toEqual([]);
    expect(kontroleOsoby(list, 'moje', undefined)).toEqual([]);
    expect(ids(kontroleOsoby(list, 'wszystkie', undefined))).toEqual([1, 2, 3, 4]);
  });

  it('"Niepodjęte" is what nobody has taken; "Moje" is what is assigned to me, whoever it is about', () => {
    const wziete = [
      { ...pdf(1, 'a@example.pl'), przypisanyEmail: 'B@example.pl' },
      { ...pdf(2, 'b@example.pl'), przypisanyEmail: null },
      { ...pdf(3, 'a@example.pl'), przypisanyEmail: 'a@example.pl' },
    ];
    expect(ids(kontroleOsoby(wziete, 'niepodjete', 'a@example.pl'))).toEqual([2]);
    expect(ids(kontroleOsoby(wziete, 'moje', 'a@example.pl'))).toEqual([3]);
    expect(ids(kontroleOsoby(wziete, 'moje', 'b@example.pl'))).toEqual([1]);
  });

  it('knows whether PDFs can be assigned at all', () => {
    expect(kontrolePrzypisywalne(list)).toBe(false);
    expect(kontrolePrzypisywalne([{ ...pdf(1, 'a@example.pl'), przypisanyEmail: null }])).toBe(true);
  });

  it('lists what is still to do, newest first, and the done ones under it', () => {
    expect(ids(kontroleNaLiscie(list, new Map()))).toEqual([4, 2, 1, 3]);
  });

  it('keeps a period together, people by name, also when one PDF of it was sent again', () => {
    const okresy = [
      { ...pdf(1, 'b@example.pl'), okres: 'grudzień' },
      { ...pdf(2, 'a@example.pl'), okres: 'grudzień' },
      { ...pdf(3, 'a@example.pl'), okres: 'listopad' },
      { ...pdf(4, 'b@example.pl'), okres: 'grudzień' },
    ];
    expect(ids(kontroleNaLiscie(okresy, new Map()))).toEqual([2, 4, 1, 3]);
    const names = (email: string) => (email.startsWith('a') ? 'Żaneta' : 'Adam');
    expect(ids(kontroleNaLiscie(okresy, new Map(), names))).toEqual([4, 1, 2, 3]);
  });

  it('keeps a PDF just marked or unmarked in its place', () => {
    expect(ids(kontroleNaLiscie(list, new Map([[3, false]])))).toEqual([4, 3, 2, 1]);
    expect(ids(kontroleNaLiscie(list, new Map([[4, true]])))).toEqual([2, 1, 4, 3]);
  });
});
