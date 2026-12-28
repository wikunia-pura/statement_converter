import { describe, it, expect } from 'vitest';
import {
  APARTMENT_ACCOUNT_WIDTH,
  accountWidthDoubt,
  knownAccountWidths,
  ruleWarnings,
  ruleWarningsKey,
} from './rule-quality';
import type { ApartmentMapping } from './types';

const rule = (id: string, matchText: string, apartmentNumber: string, extra: Partial<ApartmentMapping> = {}): ApartmentMapping => ({
  id,
  matchText,
  apartmentNumber,
  ...extra,
});

describe('accountWidthDoubt — an account typed one character too wide or narrow', () => {
  const widths = [APARTMENT_ACCOUNT_WIDTH];

  it('flags the extra zero (204-0090004 for 204-009004)', () => {
    expect(accountWidthDoubt('204-0090004', widths)).toEqual({ width: 7, expected: [6] });
  });

  it('flags a short suffix', () => {
    expect(accountWidthDoubt('204-00107', widths)).toEqual({ width: 5, expected: [6] });
  });

  it.each(['204-009004', '204-00017A', '201-000030'])('leaves %s alone', (account) => {
    expect(accountWidthDoubt(account, widths)).toBeNull();
  });

  it('judges only the two-part apartment shape and complete symbols', () => {
    expect(accountWidthDoubt('235-1-2', widths)).toBeNull();
    expect(accountWidthDoubt('204-', widths)).toBeNull();
    expect(accountWidthDoubt('', widths)).toBeNull();
    expect(accountWidthDoubt(undefined, widths)).toBeNull();
  });

  it('accepts a width the community already uses in its rules', () => {
    const rules = [rule('a', 'JAN TESTOWY', '17A', { kontoLokalu: '204-000017A' })];
    const known = knownAccountWidths(rules);
    expect(known).toEqual([6, 7]);
    expect(accountWidthDoubt('204-000019B', known)).toBeNull();
  });
});

describe('ruleWarnings — saveable rules that probably are not what was meant', () => {
  const target = (apartmentNumber: string, kontoLokalu?: string) => [{ apartmentNumber, ...(kontoLokalu ? { kontoLokalu } : {}) }];

  it('says nothing about an ordinary rule', () => {
    const existing = [rule('a', 'ANNA PRZYKLADOWA UL TESTOWA 1', '3')];
    expect(ruleWarnings(existing, { phrases: ['JAN TESTOWY UL TESTOWA 5'], recognizedApartment: null, targets: target('14') })).toEqual([]);
  });

  it('warns about a short phrase', () => {
    const warnings = ruleWarnings([], { phrases: ['NOWAK'], recognizedApartment: null, targets: target('51') });
    expect(warnings).toEqual([{ kind: 'short-phrase', phrase: 'NOWAK' }]);
  });

  it('spots the same payer one character apart (digit 0 for the letter O) and says when the rule points at the same apartment', () => {
    const existing = [rule('a', 'JAN KOWALSKI UL TESTOWA 52 M 90', '90')];
    const warnings = ruleWarnings(existing, { phrases: ['JAN K0WALSKI UL TESTOWA 52 M 90'], recognizedApartment: null, targets: target('90') });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ kind: 'near-duplicate', sameTargets: true, otherPhrase: 'JAN KOWALSKI UL TESTOWA 52 M 90' });
  });

  it('flags a near duplicate pointing elsewhere as such', () => {
    const existing = [rule('a', 'JAN KOWALSKI UL TESTOWA 52', '99')];
    const [w] = ruleWarnings(existing, { phrases: ['JAN KOWALSKI UL TESTOWA 5'], recognizedApartment: null, targets: target('90') });
    // Contained one in the other, and pointing elsewhere: the order of the rules would decide.
    expect(w.kind).toBe('overlap');
  });

  it('warns when one phrase contains another rule\'s phrase and the rules point at different apartments', () => {
    const existing = [rule('a', 'NOWAK', '7')];
    const warnings = ruleWarnings(existing, { phrases: ['NOWAK ANNA UL TESTOWA 3'], recognizedApartment: null, targets: target('12') });
    expect(warnings).toEqual([expect.objectContaining({ kind: 'overlap', otherPhrase: 'NOWAK' })]);
  });

  it('does not call containment an overlap when both rules book the same apartment', () => {
    const existing = [rule('a', 'NOWAK ANNA', '12')];
    expect(ruleWarnings(existing, { phrases: ['NOWAK ANNA UL TESTOWA 3'], recognizedApartment: null, targets: target('12') })).toEqual([]);
  });

  it('compares case and Polish marks aside, as the matcher does', () => {
    const existing = [rule('a', 'ŁĄCKA ZOFIA', '4')];
    const [w] = ruleWarnings(existing, { phrases: ['lacka zofia ul testowa 9'], recognizedApartment: null, targets: target('8') });
    expect(w.kind).toBe('overlap');
  });

  it('ignores the rule being edited and rules correcting another reading', () => {
    const existing = [
      rule('self', 'NOWAK', '7'),
      rule('other-reading', 'NOWAK ANNA', '43', { recognizedApartment: '4' }),
    ];
    expect(ruleWarnings(existing, { phrases: ['NOWAK ANNA UL TESTOWA 3'], recognizedApartment: null, targets: target('12') }, 'self')).toEqual([]);
  });

  it('warns about an account wider than the community uses', () => {
    const warnings = ruleWarnings([], { phrases: ['JAN TESTOWY UL TESTOWA 2'], recognizedApartment: null, targets: target('2A', '204-0090004') });
    expect(warnings).toEqual([{ kind: 'account-width', account: '204-0090004', width: 7, expected: [6] }]);
  });

  it('warns about a whole account typed for an apartment the app numbers itself', () => {
    const check = (apartment: string, account: string) =>
      ruleWarnings([], { phrases: ['JAN TESTOWY UL TESTOWA 2'], recognizedApartment: null, targets: target(apartment, account) });
    expect(check('40', '205-000040')).toEqual([{ kind: 'fixed-account', account: '205-000040', apartment: '40', derivable: true }]);
    expect(check('40', '204-000040')).toEqual([{ kind: 'fixed-account', account: '204-000040', apartment: '40', derivable: true }]);
    // The renovation fund for good, on an account the app would not build itself.
    expect(check('7A', '205-000107')).toEqual([{ kind: 'fixed-account', account: '205-000107', apartment: '7A', derivable: false }]);
  });

  it('leaves a community\'s own numbering alone', () => {
    const check = (apartment: string, account: string) =>
      ruleWarnings([], { phrases: ['JAN TESTOWY UL TESTOWA 2'], recognizedApartment: null, targets: target(apartment, account) });
    expect(check('87', '204-001087')).toEqual([]);
    expect(check('17A', '204-000117')).toEqual([]);
  });

  it('gives a key that changes with the warnings and not otherwise', () => {
    const a = ruleWarnings([], { phrases: ['LOK 51'], recognizedApartment: null, targets: target('51') });
    const b = ruleWarnings([], { phrases: ['LOK 51'], recognizedApartment: null, targets: target('51') });
    const c = ruleWarnings([], { phrases: ['LOK 52'], recognizedApartment: null, targets: target('52') });
    expect(ruleWarningsKey(a)).toBe(ruleWarningsKey(b));
    expect(ruleWarningsKey(a)).not.toBe(ruleWarningsKey(c));
  });

  it('offers a dated phrase without its date', () => {
    expect(ruleWarnings([], { phrases: ['JAN TESTOWY ELIXIR 24-11-2026'], recognizedApartment: null, targets: target('5') }))
      .toEqual([{ kind: 'dated', phrase: 'JAN TESTOWY ELIXIR 24-11-2026', cleaned: 'JAN TESTOWY' }]);
  });

  it('gives one warning for a short phrase that names no payer', () => {
    expect(ruleWarnings([], { phrases: ['lok. 1'], recognizedApartment: null, targets: target('1') }))
      .toEqual([{ kind: 'no-payer', phrase: 'lok. 1' }]);
  });

  describe('a payer who pays for two apartments', () => {
    const payments = [{ payer: 'TESTOWA ANNA', apartment: '8A', text: 'TESTOWA ANNA zaliczka lok. 8a' }];
    const candidate = { phrases: ['TESTOWA ANNA'], recognizedApartment: null, targets: target('1') };

    it('is noticed from the other payment of the statement', () => {
      expect(ruleWarnings([], candidate, undefined, { payments }))
        .toEqual([{ kind: 'catches-others', phrase: 'TESTOWA ANNA', others: [{ payer: 'TESTOWA ANNA', apartment: '8A' }] }]);
    });

    it('is fine when the rule lists that apartment, or fires on another reading only', () => {
      expect(ruleWarnings([], { ...candidate, targets: [...target('1'), ...target('8a')] }, undefined, { payments })).toEqual([]);
      expect(ruleWarnings([], { ...candidate, recognizedApartment: '4' }, undefined, { payments })).toEqual([]);
    });
  });
});

describe('ruleWarnings — who else the payer pays for', () => {
  const booking = (apartment: string, month: string) => ({
    text: 'CZYNSZ ANNA TESTOWA',
    account: `204-${apartment.padStart(6, '0')}`,
    apartment,
    month,
    payment: `${month}|${apartment}`,
  });
  const candidate = { phrases: ['ANNA TESTOWA'], targets: [{ apartmentNumber: '7' }] };

  it('warns when earlier payments went to another apartment', () => {
    const pastBookings = [booking('7', '2026-09'), booking('15', '2026-10'), booking('15', '2026-11')];
    expect(ruleWarnings([], candidate, undefined, { pastBookings })).toEqual([
      {
        kind: 'booked-elsewhere',
        phrase: 'ANNA TESTOWA',
        apartments: [{ apartment: '15', account: '204-000015', count: 2, lastMonth: '2026-11' }],
      },
    ]);
  });

  it('is quiet when the rule books to every apartment the payer had', () => {
    const both = { ...candidate, targets: [{ apartmentNumber: '7' }, { apartmentNumber: '15' }] };
    expect(ruleWarnings([], both, undefined, { pastBookings: [booking('7', '2026-09'), booking('15', '2026-10')] })).toEqual([]);
  });

  it('does not hold the history against a rule for one recognized reading', () => {
    const narrowed = { ...candidate, recognizedApartment: '1' };
    expect(ruleWarnings([], narrowed, undefined, { pastBookings: [booking('15', '2026-10')] })).toEqual([]);
  });

  it('asks again when another apartment turns up', () => {
    const key = (apartment: string) =>
      ruleWarningsKey(ruleWarnings([], candidate, undefined, { pastBookings: [booking(apartment, '2026-10')] }));
    expect(key('15')).not.toBe(key('16'));
  });

  it('questions a payer who usually pays for many', () => {
    expect(ruleWarnings([], { ...candidate, phrases: ['KOMORNIK SĄDOWY PRZY SR'] })).toEqual([
      { kind: 'pays-for-many', phrase: 'KOMORNIK SĄDOWY PRZY SR', name: 'Komornik sądowy' },
    ]);
  });
});
