import { describe, expect, it } from 'vitest';
import type { Zadanie } from '../../shared/types';
import { BEZ_RUCHU_MS, jestPrzyAplikacji, nowszaWersja } from './przeczytane';

describe('jestPrzyAplikacji', () => {
  it('needs the focus and a recent move', () => {
    expect(jestPrzyAplikacji(true, 1_000, 1_000 + BEZ_RUCHU_MS)).toBe(true);
    expect(jestPrzyAplikacji(true, 1_000, 1_001 + BEZ_RUCHU_MS)).toBe(false);
    expect(jestPrzyAplikacji(false, 1_000, 1_000)).toBe(false);
  });
});

describe('nowszaWersja', () => {
  const zadanie = (tytul: string, updatedAt: string) => ({ id: 1, tytul, updatedAt }) as Zadanie;

  it('keeps what the window has read when the board shows an older card', () => {
    const wOknie = zadanie('nowy', '2026-01-02T10:00:00.500+00:00');
    expect(nowszaWersja(wOknie, zadanie('stary', '2026-01-02T10:00:00+00:00'))).toBe(wOknie);
  });

  it('takes a later or equally old one', () => {
    const wOknie = zadanie('a', '2026-01-02T10:00:00+00:00');
    const pozniejsza = zadanie('b', '2026-01-02T11:00:00+00:00');
    const rowna = zadanie('c', '2026-01-02T10:00:00Z');
    expect(nowszaWersja(wOknie, pozniejsza)).toBe(pozniejsza);
    expect(nowszaWersja(wOknie, rowna)).toBe(rowna);
  });
});
