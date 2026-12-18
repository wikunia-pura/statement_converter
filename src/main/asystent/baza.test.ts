import { describe, expect, it, vi } from 'vitest';

const zapytanie = { ilike: vi.fn(), rows: [] as Record<string, unknown>[] };
vi.mock('../supabaseClient', () => ({
  getSupabase: () => ({
    from: () => {
      const q = {
        select: () => q,
        ilike: (col: string, wzor: string) => {
          zapytanie.ilike(col, wzor);
          return q;
        },
        order: () => q,
        limit: async () => ({ data: zapytanie.rows, error: null }),
      };
      return q;
    },
  }),
}));

import { rozmowyAutora, wzorDoslowny } from './baza';

const rozmowa = (id: number, autor: string) => ({ id, autorEmail: autor, tytul: `t${id}`, createdAt: '', updatedAt: '' });

describe('rozmowyAutora', () => {
  it('escapes ILIKE wildcards so the address matches only itself', () => {
    expect(wzorDoslowny('jan_k%x\\y@firma.pl')).toBe('jan\\_k\\%x\\\\y@firma.pl');
  });

  it("never lists another person's conversations, whatever the pattern matched", async () => {
    zapytanie.rows = [rozmowa(1, 'Jan_K@firma.pl'), rozmowa(2, 'janek@firma.pl')];
    const lista = await rozmowyAutora(' jan_k@firma.pl ');
    expect(zapytanie.ilike).toHaveBeenCalledWith('autor_email', 'jan\\_k@firma.pl');
    expect(lista.map((r) => r.id)).toEqual([1]);
  });
});
