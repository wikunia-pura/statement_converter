import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Every update the code sends: the values and the filters it carries. */
const zapisy: Array<{ wartosci: Record<string, unknown>; filtry: string[] }> = [];
let wierszIstnieje = true;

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
      update: (wartosci: Record<string, unknown>) => {
        const zapis = { wartosci, filtry: [] as string[] };
        zapisy.push(zapis);
        const q = {
          eq: (kol: string, v: unknown) => {
            zapis.filtry.push(`${kol}=${String(v)}`);
            return q;
          },
          is: (kol: string, v: unknown) => {
            zapis.filtry.push(`${kol} is ${String(v)}`);
            return q;
          },
          select: async () => ({ data: wierszIstnieje ? [{ id: 7 }] : [], error: null }),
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

  it('writes no community when the card names none, or the mail is gone', async () => {
    await baza.setPocztaAnaliza(7, karta(null), 'm', null);
    expect(zapisy).toHaveLength(1);
    zapisy.length = 0;
    wierszIstnieje = false;
    await baza.setPocztaAnaliza(7, karta(12), 'm', 'X');
    expect(zapisy).toHaveLength(1);
  });
});
