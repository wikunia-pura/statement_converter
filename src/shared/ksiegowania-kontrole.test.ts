import { describe, expect, it } from 'vitest';
import { kontroleNaLiscie, kontroleOsoby, type KsiegowanieKontrola } from './ksiegowania-kontrole';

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

  it('lists what is still to do or what is done, newest first', () => {
    expect(ids(kontroleNaLiscie(list, false, new Set()))).toEqual([4, 2, 1]);
    expect(ids(kontroleNaLiscie(list, true, new Set()))).toEqual([3]);
  });

  it('keeps a PDF just marked in its place', () => {
    expect(ids(kontroleNaLiscie(list, false, new Set([3])))).toEqual([4, 3, 2, 1]);
  });
});
