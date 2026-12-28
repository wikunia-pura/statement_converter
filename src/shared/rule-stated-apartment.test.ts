import { describe, expect, it } from 'vitest';
import { certaintyFor } from './apartment-mapping';
import { markStatedApartments } from './rule-stated-apartment';
import { certainRuleHit, indexRules, type RuleTrustRow } from './rule-trust';
import type { Adres, ApartmentMapping } from './types';

const setup = (matchText = 'JAN TESTOWY') => {
  const rule: ApartmentMapping = { id: 'r1', matchText, apartmentNumber: '150' };
  const adres = {
    id: 7,
    nazwa: 'Testowa 5',
    alternativeNames: [],
    apartmentMappings: [{ ...rule, certain: certaintyFor(rule) }],
  } as unknown as Adres;
  return { adres, rules: indexRules([adres]) };
};

const row = (descBase: string, descOpt: string): RuleTrustRow => ({
  transactionType: 'income',
  status: 'auto-approved',
  normalized: { descBase, descOpt },
  extracted: { apartmentNumber: '150', matchedByManualMapping: true, matchedRule: { adresId: 7, ruleId: 'r1' } },
});

const stated = (descBase: string, descOpt = 'JAN TESTOWY', phrase?: string) => {
  const { adres, rules } = setup(phrase);
  const trn = row(descBase, descOpt);
  markStatedApartments([trn], [adres], rules);
  return trn.extracted.statedApartments;
};

describe('markStatedApartments', () => {
  it.each([
    ['CZYNSZ LOKAL 200', '', ['200']],
    ['CZYNSZ MIESZKANIE NR 200', '', ['200']],
    ['CZYNSZ LOKAL200', '', ['200']],
    ['IDENTYFIKATOR LOKALU 200', '', ['200']],
    ['IDENTYFIKATOR: 27/200', '', ['200']],
    // the community's code stands before the apartment
    ['ID LOKALU 106/32', '', ['32']],
    ['ID. LOKALU 102/3CZYNSZ', '', ['3']],
    ['ID LOKALU 12/26', '', ['26']],
    ['IDENTYFIKATOR 67 79 OPLATA', '', ['79']],
    ['IDENTYFIKATOR 67 09 2026', '', ['67']],
    ['ZA 11/2026-LOKAL 81/1-REMONT', '', ['1']],
    ['CZYNSZ LOKAL 45/24', '', ['24']],
    ['CZYNSZ LOKAL 2008', '', ['2008']],
    ['CZYNSZ TESTOWA 5/200', '', ['200']],
    ['CZYNSZ TESTOWA 5M200', '', ['200']],
    ['CZYNSZ UL. TESTOWA 5 LOKAL 200', '', ['200']],
    ['CZYNSZ UL. TESTOWA 5 MIESZKANIE 200', '', ['200']],
    ['CZYNSZ LOKAL 5/200', '', ['200']],
    ['CZYNSZ TESTOWA 5/200 12/2026', '', ['200']],
    ['LOKAL 200 ZA 12/2026', '', ['200']],
    ['LOKAL 200 - 12/2026', '', ['200']],
    ['LOKAL 200, 12/2026', '', ['200']],
    // two apartments, in every way people write them
    ['CZYNSZ LOKAL 150 I LOKAL 200', '', ['150', '200']],
    ['CZYNSZ LOKALE 150 I 200', '', ['150', '200']],
    ['CZYNSZ LOK. 150, 200', '', ['150', '200']],
    ['CZYNSZ LOK. 150,200', '', ['150', '200']],
    ['TESTOWA 5/150 I 5/200', '', ['150', '200']],
    ['LOKAL 200 JAN TESTOWY UL. TESTOWA 5/150', '', ['200', '150']],
    // the title before the payer's address, whole or cut by the bank
    ['CZYNSZ LOKAL 200', 'JAN TESTOWY UL. TESTOWA 5/150', ['200']],
    ['CZYNSZ LOKAL 150', 'JAN TESTOWY UL. TESTOWA 5/15', ['150']],
    ['CZYNSZ', 'JAN TESTOWY UL. TESTOWA 5/200', ['200']],
  ])('reads "%s" | "%s"', (title, payer, expected) => expect(stated(title, payer)).toEqual(expected));

  it.each([
    ['CZYNSZ', 'JAN TESTOWY'],
    ['12 2026 CZYNSZ', ''],
    ['CZYNSZ TESTOWA 5 12/2026', ''],
    ['CZYNSZ TESTOWA 5 2026', ''],
    ['CZYNSZ TESTOWA 5/2026', ''],
    ['CZYNSZ TESTOWA 5 500,00 PLN', ''],
    ['CZYNSZ M. 12/2026', ''],
    ['ZA LOKAL 11 2026 FR', ''],
    ['CZYNSZ ZA MIESZKANIE 12/26R.', ''],
    ['CZYNSZ M 12.2026', ''],
    ['LOKAL 500,00 ZL', ''],
    ['TESTOWA 55/7', ''],
    ['TESTOWA 5A/7', ''],
    ['CZYNSZ', 'JAN TESTOWY UL. INNA 9 M.89'],
    ['CZYNSZ', 'JAN TESTOWY UL. INNA 9/89'],
  ])('reads nothing from "%s" | "%s"', (title, payer) => expect(stated(title, payer)).toEqual([]));

  it('passes over a number that is part of the rule\'s phrase', () => {
    expect(stated('JAN TESTOWY LOKAL 12', '', 'JAN TESTOWY LOKAL 12')).toEqual([]);
    expect(stated('JAN TESTOWY LOKAL 12 ZA LOKAL 200', '', 'JAN TESTOWY LOKAL 12')).toEqual(['200']);
  });

  it('keeps a payment of a certain rule in acceptance once it states another apartment', () => {
    const { adres, rules } = setup();
    const rows = [row('CZYNSZ LOKAL 150', 'JAN TESTOWY'), row('CZYNSZ', 'JAN TESTOWY'), row('CZYNSZ LOKAL 200', 'JAN TESTOWY')];
    markStatedApartments(rows, [adres], rules);
    expect(rows.map((trn) => certainRuleHit(trn, rules) !== null)).toEqual([true, true, false]);
  });

  it('leaves a row no rule decided alone', () => {
    const { adres, rules } = setup();
    const trn = { ...row('CZYNSZ LOKAL 200', 'JAN TESTOWY'), extracted: { apartmentNumber: '200' } };
    markStatedApartments([trn], [adres], rules);
    expect(trn.extracted).toEqual({ apartmentNumber: '200' });
  });
});
