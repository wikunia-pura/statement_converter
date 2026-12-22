import { describe, expect, it } from 'vitest';
import { easterSunday, isNonBankingDay, polishHolidays } from './polish-holidays';

describe('polish holidays', () => {
  it('finds Easter', () => {
    expect(easterSunday(2026)).toBe('2026-04-05');
    expect(easterSunday(2027)).toBe('2027-03-28');
  });

  it('has the movable feasts and Christmas Eve from 2025', () => {
    const h = polishHolidays(2026);
    for (const day of ['2026-04-06', '2026-05-24', '2026-06-04', '2026-12-24', '2026-11-01', '2026-11-11']) {
      expect(h.has(day)).toBe(true);
    }
    expect(polishHolidays(2024).has('2024-12-24')).toBe(false);
  });

  it('a bank does not work on weekends and holidays', () => {
    expect(isNonBankingDay('2026-12-05')).toBe(true); // Saturday
    expect(isNonBankingDay('2026-12-06')).toBe(true); // Sunday
    expect(isNonBankingDay('2026-12-24')).toBe(true); // Christmas Eve
    expect(isNonBankingDay('2026-12-02')).toBe(false); // Wednesday
  });
});
