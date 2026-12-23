import { describe, expect, it } from 'vitest';
import { bankDocNumber } from '../converters/shared/export-text';
import { periodOfDates } from './statement-scan';

describe('periodOfDates', () => {
  it('files a statement under the month most of its transactions fall in', () => {
    expect(periodOfDates(['2026-10-23', '2026-11-02', '2026-11-03'])?.monthKey).toBe('2026-11');
  });

  it('breaks a tie towards the later month, as the document number BNK/MM does', () => {
    const dates = ['2026-10-30', '2026-10-31', '2026-11-02', '2026-11-03'];
    expect(periodOfDates(dates)?.monthKey).toBe('2026-11');
    expect(bankDocNumber(dates.map((d) => d.slice(0, 7)))).toBe('BNK/0011');
  });
});
