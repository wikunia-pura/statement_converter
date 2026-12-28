import { describe, expect, it } from 'vitest';
import { normalizeRecipientAccount } from './recipient-account';
import { contractorFromTitle, titleAccountIndex } from './title-account';
import type { Kontrahent } from './types';

const contractor = (id: number, kontoKontrahenta: string): Kontrahent => ({
  id, nazwa: `K${id}`, kontoKontrahenta, typy: ['Kontrahent'], createdAt: '',
});
const index = titleAccountIndex([contractor(1, '201-00026'), contractor(2, '201-00027'), contractor(3, '402-09'), contractor(4, '202-60315')]);

describe('contractorFromTitle', () => {
  it('reads an account written without its dash', () => {
    expect(contractorFromTitle('FV 12/2026 20100026 KSEF', index)?.id).toBe(1);
  });

  it('says nothing for unknown codes, dates, longer numbers and two different accounts', () => {
    expect(contractorFromTitle('FV 20100099', index)).toBeNull();
    expect(contractorFromTitle('Z DNIA 20260315', index)).toBeNull();
    expect(contractorFromTitle('NR 1201000269', index)).toBeNull();
    expect(contractorFromTitle('20100026 20100027', index)).toBeNull();
  });
});

describe('normalizeRecipientAccount', () => {
  it('keeps 26 digits and nothing else', () => {
    expect(normalizeRecipientAccount('PL61 1090 1014 0000 0712 1981 2874')).toBe('61109010140000071219812874');
    expect(normalizeRecipientAccount('/61109010140000071219812874')).toBe('61109010140000071219812874');
    expect(normalizeRecipientAccount('DE89370400440532013000')).toBeNull();
    expect(normalizeRecipientAccount('0'.repeat(26))).toBeNull();
    expect(normalizeRecipientAccount(undefined)).toBeNull();
  });
});
