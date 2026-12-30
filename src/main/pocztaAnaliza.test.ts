import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Every update the code sends: the values and the filters it carries. */
const zapisy: Array<{ wartosci: Record<string, unknown>; filtry: string[] }> = [];
let wierszIstnieje = true;
let bladZapisu: { code: string; message: string } | null = null;
/** The row a single read returns. */
let pojedynczy: unknown = null;
const usuniecia: string[][] = [];
/** The rows of a thread as the database returns them, and the order asked for. */
const watek: Array<{ id: number }> = [];
let kolejnosc: unknown = null;

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp', getVersion: () => '0' },
  safeStorage: { isEncryptionAvailable: () => false },
}));
vi.mock('electron-store', () => ({ default: class { get() { return undefined; } set() {} } }));
vi.mock('electron-log', () => ({ default: { info() {}, warn() {}, error() {}, debug() {} } }));
vi.mock('./supabaseClient', () => ({
  onTableWrite: () => undefined,
  getSupabase: () => ({
    from: () => ({
      delete: () => {
        const filtry: string[] = [];
        usuniecia.push(filtry);
        const q = {
          in: (kol: string, v: unknown[]) => (filtry.push(`${kol} in ${v.join(',')}`), q),
          eq: (kol: string, v: unknown) => (filtry.push(`${kol}=${String(v)}`), q),
          lt: (kol: string, v: unknown) => (filtry.push(`${kol}<${String(v)}`), q),
          select: async () => ({ data: [], error: null }),
        };
        return q;
      },
      select: () => {
        const q = {
          eq: () => q,
          order: (_kol: string, o: unknown) => ((kolejnosc = o), q),
          limit: () => q,
          maybeSingle: async () => ({ data: pojedynczy, error: null }),
          then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: watek, error: null }).then(ok),
        };
        return q;
      },
      update: (wartosci: Record<string, unknown>) => {
        const zapis = { wartosci, filtry: [] as string[] };
        zapisy.push(zapis);
        const q = {
          in: (kol: string, v: unknown[]) => {
            zapis.filtry.push(`${kol} in ${v.join(',')}`);
            return q;
          },
          eq: (kol: string, v: unknown) => {
            zapis.filtry.push(`${kol}=${String(v)}`);
            return q;
          },
          is: (kol: string, v: unknown) => {
            zapis.filtry.push(`${kol} is ${String(v)}`);
            return q;
          },
          select: async () => ({ data: wierszIstnieje ? [{ id: 7 }] : [], error: bladZapisu }),
          then: (ok: (r: { error: null }) => unknown) => Promise.resolve({ error: null }).then(ok),
        };
        return q;
      },
    }),
  }),
}));

import DatabaseService from './database';
import type { PocztaAiKarta } from '../shared/poczta';

const baza = Object.create(DatabaseService.prototype) as DatabaseService;
const karta = (adresId: number | null) => ({ adresId, podsumowanie: 'x' }) as unknown as PocztaAiKarta;

describe('the bin', () => {
  const WERSJA = '2026-12-20T10:00:00.000Z';
  beforeEach(() => {
    zapisy.length = 0;
    usuniecia.length = 0;
    bladZapisu = null;
  });
  it('takes only what is spam now: new, analysed to the end and called spam — and deletes nothing', async () => {
    await baza.usunSpamPoczty([1, 2], 'ja@example.test');
    expect(zapisy[0].wartosci).toMatchObject({ status: 'kosz', zamknieta_przez: 'ja@example.test' });
    expect(zapisy[0].filtry).toEqual(['id in 1,2', 'status=nowa', 'ai_status=gotowe', 'ai->>spam=true']);
    expect(usuniecia).toEqual([]);
  });
  it('says so when the database does not know the bin yet', async () => {
    bladZapisu = { code: '23514', message: 'check' };
    await expect(baza.usunSpamPoczty([1], 'ja@example.test')).rejects.toMatchObject({ code: 'pocztaKoszNiegotowy' });
  });
  it('is emptied only of what has waited out its days', async () => {
    await baza.oproznijStaryKosz();
    expect(usuniecia).toHaveLength(1);
    expect(usuniecia[0][0]).toBe('status=kosz');
    const granica = Date.parse(usuniecia[0][1].replace('zamknieta_at<', ''));
    expect(Math.round((Date.now() - granica) / 86_400_000)).toBe(30);
  });
  it('gives a mail back as "no spam"', async () => {
    pojedynczy = { updated_at: WERSJA, status: 'kosz', ai: { spam: true, streszczenie: 'x' } };
    await baza.otworzPoczte(7, WERSJA);
    expect(zapisy[0].wartosci).toMatchObject({ status: 'nowa', ai: { spam: false, nieSpam: true, streszczenie: 'x' } });
    zapisy.length = 0;
    pojedynczy = { updated_at: WERSJA, status: 'zalatwiona', ai: { spam: false } };
    await baza.otworzPoczte(7, WERSJA);
    expect(zapisy[0].wartosci).not.toHaveProperty('ai');
  });
});

describe('getPocztaWatek', () => {
  it('takes the newest mails of a long thread and hands them over oldest first', async () => {
    watek.splice(0, watek.length, { id: 3 }, { id: 2 });
    expect((await baza.getPocztaWatek('w')).map((m) => m.id)).toEqual([2, 3]);
    expect(kolejnosc).toEqual({ ascending: false });
  });
});

describe('setPocztaAnaliza', () => {
  beforeEach(() => {
    zapisy.length = 0;
    wierszIstnieje = true;
  });

  it('fills the community only where it is still empty, in a write of its own', async () => {
    await baza.setPocztaAnaliza(7, karta(12), 'claude-haiku-5-5', 'Wspólnota Lipowa 5');
    expect(zapisy).toHaveLength(2);
    expect(zapisy[0].wartosci).toMatchObject({ ai_status: 'gotowe', ai_model: 'claude-haiku-5-5' });
    expect(zapisy[0].wartosci).not.toHaveProperty('adres_id');
    expect(zapisy[1]).toEqual({
      wartosci: { adres_id: 12, adres_nazwa: 'Wspólnota Lipowa 5' },
      filtry: ['id=7', 'adres_id is null'],
    });
  });

  it('replaces on a repeated analysis only the community the AI itself had put there', async () => {
    await baza.setPocztaAnaliza(7, karta(12), 'm', 'Testowa 5', 3);
    expect(zapisy[1]).toEqual({ wartosci: { adres_id: 12, adres_nazwa: 'Testowa 5' }, filtry: ['id=7', 'adres_id=3'] });
    zapisy.length = 0;
    // The new card names none: the wrong one goes.
    await baza.setPocztaAnaliza(7, karta(null), 'm', null, 3);
    expect(zapisy[1]).toEqual({ wartosci: { adres_id: null, adres_nazwa: null }, filtry: ['id=7', 'adres_id=3'] });
    zapisy.length = 0;
    await baza.setPocztaAnaliza(7, karta(3), 'm', 'Testowa 1', 3);
    expect(zapisy).toHaveLength(1);
  });

  it('writes no community when the card names none, or the mail is gone', async () => {
    await baza.setPocztaAnaliza(7, karta(null), 'm', null);
    expect(zapisy).toHaveLength(1);
    zapisy.length = 0;
    wierszIstnieje = false;
    await baza.setPocztaAnaliza(7, karta(12), 'm', 'X');
    expect(zapisy).toHaveLength(1);
  });
});
