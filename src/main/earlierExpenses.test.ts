import { describe, expect, it, vi } from 'vitest';

vi.mock('electron-log', () => ({ default: { info: vi.fn(), warn: vi.fn() } }));
vi.mock('./cloudText', () => ({ tekstZChmury: vi.fn(async () => null) }));

import { earlierExpenses, type EarlierExpensesDeps } from './earlierExpenses';

const rule = '━'.repeat(72);
const preview = (title: string) =>
  `=== WYDATKI (EXPENSES) ===\n\n${rule}\n#1\n${rule}\n\n   Date:   2026-11-02\n   Amount: 10 PLN\n   Description:\n   ${title}\n\n`;

let n = 0;
const entry = (convertedAt: string, over: Record<string, unknown> = {}) => ({
  id: ++n, status: 'success', outputPath: `/out/t${n}.txt`, convertedAt, adresId: 1, fileName: 'a', bankName: 'b', ...over,
});
const deps = (rows: unknown[], over: Partial<EarlierExpensesDeps> = {}): EarlierExpensesDeps => ({
  database: {
    getKsiegowaniaKonwersje: async () => rows,
    getAllHistory: async () => [],
    getAllAdresy: async () => [{ id: 1, nazwa: 'Testowa 1' }, { id: 2, nazwa: 'Próbna 2' }],
  } as unknown as EarlierExpensesDeps['database'],
  sprawdzSciezke: () => null,
  zChmury: async (file) => preview(file),
  ...over,
});

describe('earlierExpenses', () => {
  it('reads the previews of the community from the last two months', async () => {
    const rows = [
      entry('2026-11-20T10:00:00Z'),
      entry('2026-08-01T10:00:00Z'),
      entry('2026-11-20T10:00:00Z', { adresId: 2 }),
      entry('2026-11-20T10:00:00Z', { discardedAt: '2026-11-21T10:00:00Z' }),
      entry('2026-11-20T10:00:00Z', { status: 'error' }),
    ];
    const found = await earlierExpenses(1, '2026-12-01', deps(rows));
    expect(found.map((expense) => expense.title)).toEqual([expect.stringContaining(`t${n - 4}`)]);
  });

  it('gives what it has when a file is missing, slow, or the database is down', async () => {
    const rows = () => [entry('2026-11-20T10:00:00Z'), entry('2026-11-19T10:00:00Z')];
    expect(await earlierExpenses(1, '2026-12-01', deps(rows(), { zChmury: async () => null }))).toEqual([]);
    let call = 0;
    const slow = async (file: string) => (call++ === 0 ? preview(file) : new Promise<string>(() => undefined));
    expect(await earlierExpenses(1, '2026-12-01', deps(rows(), { zChmury: slow, waitMs: 20 }))).toHaveLength(1);
    const down = deps([]);
    down.database.getAllAdresy = async () => { throw new Error('offline'); };
    expect(await earlierExpenses(1, '2026-12-01', down)).toEqual([]);
  });
});
