import { describe, expect, it } from 'vitest';
import { loanInterestContractor, loanPartOf } from './loan-instalment';
import type { Kontrahent } from './types';

const contractor = (id: number, nazwa: string, kontoKontrahenta: string): Kontrahent => ({
  id, nazwa, kontoKontrahenta, typy: ['Kontrahent'], createdAt: '',
});

describe('loanPartOf', () => {
  it('reads the split, glued fields included', () => {
    expect(loanPartOf('KAPITAŁ: 0,00ODSETKI: 4520,73ODSETKI SKAPIT.: 0,00ODSETKI KARNE: 0,00', -4520.73)).toBe('interest');
    expect(loanPartOf('SPŁATA KAPITAŁ: 1 200,50 ODSETKI: 0,00 ODSETKI SKAPIT.: 0,00 ODSETKI KARNE: 0,00', -1200.5)).toBe('capital');
  });

  it('leaves anything unclear to the user', () => {
    expect(loanPartOf('KAPITAŁ: 100,00 ODSETKI: 20,00', -120)).toBeNull();
    expect(loanPartOf('KAPITAŁ: 0,00 ODSETKI: 20,00', -25)).toBeNull();
    expect(loanPartOf('KAPITAŁ: 0,00 ODSETKI: 20,00 ODSETKI SKAPIT.: 0,00 ODSETKI KARNE: 1,50', -20)).toBeNull();
    expect(loanPartOf('KAPITAŁ: 0,00 ODSETKI KARNE: 20,00', -20)).toBeNull();
    expect(loanPartOf('RATA KREDYTU NR 12', -20)).toBeNull();
  });
});

describe('loanInterestContractor', () => {
  it('is certain only when there is one account, and suggests the first loan otherwise', () => {
    const one = contractor(1, 'Odsetki od kredytu I', '850-7');
    expect(loanInterestContractor([one, contractor(2, 'Woda', '402-01')])).toEqual({ contractor: one, certain: true });
    expect(loanInterestContractor([contractor(3, 'Odsetki od kredytu  II', '850-8'), one])).toEqual({ contractor: one, certain: false });
    expect(loanInterestContractor([])).toBeNull();
  });
});
