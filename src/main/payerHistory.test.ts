import { describe, it, expect, vi } from 'vitest';
import { payerHistory, PayerHistoryDeps } from './payerHistory';

vi.mock('electron-log', () => ({ default: { info: vi.fn() } }));
const asked: string[] = [];
vi.mock('./cloudText', () => ({ tekstZChmury: async (file: string) => { asked.push(file); return ''; } }));

const conversion = (month: number) => ({
  id: month,
  fileName: `wyciag-${month}.sta`,
  status: 'success',
  adresId: 1,
  adresNazwa: 'Testowa 1',
  outputPath: `/brak/wynik-${month}.txt`,
  convertedAt: `2026-0${month}-10T10:00:00Z`,
  monthKey: `2026-0${month}`,
});

describe('payerHistory', () => {
  it('reads a conversion made after the previous question', async () => {
    const history = [conversion(1)];
    const deps = {
      database: {
        getKsiegowaniaKonwersje: async () => [],
        getAllHistory: async () => history,
        getAllAdresy: async () => [{ id: 1, nazwa: 'Testowa 1' }],
        getKontoTypy: async () => [],
      },
      sprawdzSciezke: () => null,
    } as unknown as PayerHistoryDeps;

    await payerHistory('Testowa 1', deps);
    await payerHistory('Testowa 1', deps);
    expect(asked).toHaveLength(2); // the preview and the accounting file, once

    history.push(conversion(2));
    await payerHistory('Testowa 1', deps);
    expect(asked.some((file) => file.includes('wynik-2'))).toBe(true);
  });
});
