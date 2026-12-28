import { describe, it, expect } from 'vitest';
import { RuleOwnerRow, canTakePhrase, findPayerRule, ownerCandidates, payerNameWords } from './rule-owner';
import { certaintyFor } from './apartment-mapping';
import type { ApartmentMapping } from './types';

const rule = (id: string, matchText: string, apartmentNumber: string, extra: Partial<ApartmentMapping> = {}): ApartmentMapping => ({
  id,
  matchText,
  apartmentNumber,
  ...extra,
});

const row = (phrase: string, extra: Partial<RuleOwnerRow> = {}): RuleOwnerRow => ({
  phrase,
  apartment: '12',
  account: '',
  reading: null,
  newRuleReading: null,
  communityName: 'Kwiatowa 5',
  ...extra,
});

const found = (rules: ApartmentMapping[], asked: RuleOwnerRow) => findPayerRule(ownerCandidates(rules, asked), asked)?.id ?? null;

describe('payerNameWords', () => {
  it.each([
    ['TESTOWY JAN UL. INNA 5 M. 3 02-661 WARSZAWA', ['testowy', 'jan']],
    ['Jan Testowy Kwiatowa 5/12', ['jan', 'testowy']],
    ['czynsz lokal 12 Testowy', ['testowy']],
    ['PRZYKŁADOWA SPÓŁKA Z O.O. 00-001 WARSZAWA', ['przykladowa']],
    ['LOKAL 12', []],
  ])('%s', (phrase, words) => expect([...payerNameWords(phrase, 'Kwiatowa 5')]).toEqual(words));
});

describe('findPayerRule', () => {
  it('finds the payer written in another order, with an address', () => {
    expect(found([rule('a', 'JAN TESTOWY', '12')], row('TESTOWY JAN UL. INNA 5'))).toBe('a');
  });

  it('looks at every phrase of a rule', () => {
    expect(found([rule('a', 'czynsz za 12', '12', { additionalMatchTexts: ['Testowy Jan'] })], row('JAN TESTOWY'))).toBe('a');
  });

  it('takes a spouse of the same surname for another payer', () => {
    expect(found([rule('a', 'KOWALCZYK JAN', '12')], row('KOWALCZYK ANNA'))).toBeNull();
  });

  it('does not take a surname alone for a person of that surname', () => {
    expect(found([rule('a', 'KOWALCZYK UL. INNA 5', '12')], row('KOWALCZYK ANNA UL. INNA 5'))).toBeNull();
    expect(found([rule('a', 'DŁUGA 3', '12')], row('ANNA TESTOWA DŁUGA 3'))).toBeNull();
    expect(found([rule('a', 'JAN KOWALCZYK', '12'), rule('b', 'ANNA KOWALCZYK', '12')], row('KOWALCZYK UL. INNA 5'))).toBeNull();
  });

  it('takes one word for the same payer when neither says more', () => {
    expect(found([rule('a', 'PRZYKŁADEX SP. Z O.O.', '12')], row('PRZYKŁADEX UL. INNA 5'))).toBe('a');
  });

  it('does not choose between two people of a joint account', () => {
    const jan = rule('a', 'JAN KOWALCZYK', '12');
    const anna = rule('b', 'ANNA KOWALCZYK', '12');
    expect(found([jan, anna], row('KOWALCZYK JAN ANNA'))).toBeNull();
    expect(found([jan], row('KOWALCZYK JAN ANNA'))).toBe('a');
  });

  it('is not caught by the community\'s own street or an empty name', () => {
    expect(found([rule('a', 'KWIATOWA 5', '12')], row('JAN TESTOWY KWIATOWA 5'))).toBeNull();
    expect(found([rule('a', 'LOKAL 12', '12')], row(''))).toBeNull();
  });

  it('keeps to the rules of the apartment when it is known', () => {
    const rules = [rule('a', 'JAN TESTOWY', '7'), rule('b', 'TESTOWY JAN', '012')];
    expect(found(rules, row('JAN TESTOWY INNA 5'))).toBe('b');
  });

  describe('with no apartment known', () => {
    const unknown = { apartment: '' };
    it('finds a full name among all the rules', () => {
      expect(found([rule('a', 'ANNA INNA', '3'), rule('b', 'JAN TESTOWY', '7')], row('TESTOWY JAN', unknown))).toBe('b');
    });
    it('does not go by a surname alone', () => {
      expect(found([rule('a', 'TESTOWY', '7')], row('TESTOWY JAN', unknown))).toBeNull();
    });
    it('does not choose between two rules of one name', () => {
      expect(found([rule('a', 'JAN TESTOWY', '7'), rule('b', 'TESTOWY JAN', '9')], row('JAN TESTOWY INNA', unknown))).toBeNull();
    });
  });

  it('prefers a rule that can take the phrase over a certain one', () => {
    const certain = rule('a', 'JAN TESTOWY', '12');
    certain.certain = certaintyFor(certain);
    expect(found([certain, rule('b', 'TESTOWY JAN ADAM', '12')], row('TESTOWY JAN'))).toBe('b');
    expect(found([certain], row('TESTOWY JAN'))).toBe('a');
  });
});

describe('ownerCandidates — a rule for another reading would not fire on this transfer', () => {
  const limited = [rule('a', 'JAN TESTOWY', '12', { recognizedApartment: '1' })];
  it('is left out', () => {
    expect(ownerCandidates(limited, row('JAN TESTOWY', { reading: '2' }))).toEqual([]);
    expect(ownerCandidates(limited, row('JAN TESTOWY', { reading: null }))).toEqual([]);
  });
  it('stays for the same reading, or one not known', () => {
    expect(ownerCandidates(limited, row('JAN TESTOWY', { reading: '1' }))).toHaveLength(1);
    expect(ownerCandidates(limited, row('JAN TESTOWY', { reading: undefined }))).toHaveLength(1);
  });
});

describe('canTakePhrase', () => {
  const plain = rule('a', 'JAN TESTOWY', '12');
  it('takes the phrase when nothing is lost', () => expect(canTakePhrase(plain, row('X'))).toBe(true));
  it('not at the cost of certainty', () =>
    expect(canTakePhrase({ ...plain, certain: certaintyFor(plain) }, row('X'))).toBe(false));
  it('not when a new rule would be limited to a reading', () =>
    expect(canTakePhrase(plain, row('X', { reading: '1', newRuleReading: '1' }))).toBe(false));
  it('not when the rule asks which apartment and the row already says', () => {
    const several = { ...plain, additionalApartments: [{ apartmentNumber: '14' }] };
    expect(canTakePhrase(several, row('X'))).toBe(false);
    expect(canTakePhrase(several, row('X', { apartment: '' }))).toBe(true);
  });
  it('not when another account was stated', () => {
    expect(canTakePhrase({ ...plain, kontoLokalu: '204-000012' }, row('X', { account: '204-000013' }))).toBe(false);
    expect(canTakePhrase({ ...plain, kontoLokalu: '204-000012' }, row('X', { account: '204-000012' }))).toBe(true);
  });
});
