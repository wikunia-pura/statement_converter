import { describe, expect, it } from 'vitest';
import { contractorFromTitle, titleAccountIndex } from './title-account';
import type { Kontrahent } from './types';

const contractor = (id: number, kontoKontrahenta: string): Kontrahent => ({
  id, nazwa: `K${id}`, kontoKontrahenta, typy: ['Kontrahent'], createdAt: '',
});
const index = titleAccountIndex([contractor(1, '201-00026'), contractor(2, '201-00027'), contractor(3, '402-09'), contractor(4, '202-60315')]);

const titled = (descBase: string, descBaseParts?: string[]) => contractorFromTitle({ descBase, descBaseParts }, index);

describe('contractorFromTitle', () => {
  it('reads an account written without its dash', () => {
    expect(titled('FV 12/2026 20100026 KSEF')?.id).toBe(1);
  });

  it('finds the account at a seam between two lines of the title, and one split by it', () => {
    expect(titled('FV 7/202620100026', ['FV 7/2026', '20100026'])?.id).toBe(1);
    expect(titled('FV 7 20100026', ['FV 7 2010', '0026'])?.id).toBe(1);
  });

  it('says nothing for unknown codes, dates, longer numbers and two different accounts', () => {
    expect(titled('FV 20100099')).toBeNull();
    expect(titled('Z DNIA 20260315')).toBeNull();
    expect(titled('NR 1201000269')).toBeNull();
    expect(titled('20100026 20100027')).toBeNull();
  });
});
