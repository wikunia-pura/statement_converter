import { describe, expect, it } from 'vitest';
import { certaintyFor } from '../../shared/apartment-mapping';
import type { ApartmentMapping, ConversionReviewData, Kontrahent, TransactionForReview } from '../../shared/types';
import {
  Odmowa,
  akceptujZRegul,
  cofnijAutomatyczny,
  kodDecyzji,
  niezdecydowane,
  nowaRecenzja,
  podsumowanie,
  przefiltruj,
  przyjmijKontrahentow,
  przyjmijReguly,
  zdecyduj,
  type Recenzja,
  type WejscieDecyzji,
} from './recenzja';

type Zmiany = Partial<Omit<TransactionForReview, 'extracted'>> & { extracted?: Partial<TransactionForReview['extracted']> };

const wplata = (index: number, lokal: string | null, z: Zmiany = {}): TransactionForReview => ({
  index,
  transactionType: 'income',
  original: { date: '2026-11-05', amount: 350, description: 'czynsz', counterparty: `PŁATNIK ${index}` },
  ...z,
  extracted: {
    apartmentNumber: lokal,
    fullAddress: null,
    streetName: null,
    buildingNumber: null,
    tenantName: null,
    confidence: 80,
    ...z.extracted,
  },
});
const wydatek = (index: number, nazwa: string | null = null, konto: string | null = null, z: Zmiany = {}): TransactionForReview => ({
  ...wplata(index, null, z),
  transactionType: 'expense',
  matchedContractor: { contractorName: nazwa, contractorAccount: konto, confidence: nazwa ? 90 : 0 },
});

const kontrahent = (id: number, nazwa: string, kontoKontrahenta: string, typy: Kontrahent['typy']): Kontrahent =>
  ({ id, nazwa, kontoKontrahenta, typy, alternativeNames: [] }) as unknown as Kontrahent;
const KONTRAHENCI = [
  kontrahent(1, 'Firma Testowa', '201-1', ['Kontrahent']),
  kontrahent(2, 'Odsetki bankowe', '750-1', ['Pozostałe przychody']),
  kontrahent(3, 'Opłaty', '401-1', ['Pozostałe koszty']),
  kontrahent(4, 'Bez konta', '', ['Kontrahent']),
];

const recenzja = (transactions: TransactionForReview[], dane: Partial<ConversionReviewData> = {}, reguly: ApartmentMapping[] = []): Recenzja =>
  nowaRecenzja(
    { needsReview: true, tempConversionId: 't1', fileName: 'w.txt', bankName: 'Bank', adresId: 7, adresName: 'Testowa 1', apartmentPrefix: '204', transactions, ...dane },
    reguly,
  );
const pokaz = (r: Recenzja) => {
  for (const t of r.wiersze) r.pokazane.add(t.index);
  return r;
};
const decyduj = (r: Recenzja, w: WejscieDecyzji[], mimo = false) => zdecyduj(r, w, KONTRAHENCI, mimo);

describe('decisions', () => {
  it('refuses a row that was not shown', () => {
    const r = recenzja([wplata(0, '5')]);
    expect(() => decyduj(r, [{ nr: 1, decyzja: 'akceptuj' }])).toThrow('nie był jeszcze pokazany');
    pokaz(r);
    expect(decyduj(r, [{ nr: 1, decyzja: 'akceptuj' }])[0].cel).toContain('lokal 5 → 204-');
  });

  it('takes the whole list or none of it', () => {
    const r = pokaz(recenzja([wplata(0, '5'), wplata(1, null)]));
    expect(() => decyduj(r, [{ nr: 1, decyzja: 'akceptuj' }, { nr: 2, decyzja: 'akceptuj' }])).toThrow(Odmowa);
    expect(r.decyzje.size).toBe(0);
    expect(() => decyduj(r, [{ nr: 1, decyzja: 'akceptuj' }, { nr: 1, decyzja: 'nierozpoznane' }])).toThrow('dwa razy');
    expect(() => decyduj(r, [{ nr: 9, decyzja: 'akceptuj' }])).toThrow('nie ma wiersza 9');
  });

  it('stops a held row once and lets it through only when repeated knowingly', () => {
    const r = pokaz(recenzja([wplata(0, '5', { extracted: { holdReason: 'foreign-address' } })]));
    const w: WejscieDecyzji[] = [{ nr: 1, decyzja: 'akceptuj' }];
    // Saying "despite warnings" ahead of the warning does not count.
    expect(() => decyduj(r, w, true)).toThrow('WSTRZYMANE');
    expect(() => decyduj(r, w, false)).toThrow('WSTRZYMANE');
    expect(r.decyzje.size).toBe(0);
    decyduj(r, w, true);
    expect(r.decyzje.get(0)?.action).toBe('accept');
  });

  it('does not let one warning excuse another decision', () => {
    const r = pokaz(recenzja([wplata(0, '5', { extracted: { holdReason: 'reversal' } })]));
    expect(() => decyduj(r, [{ nr: 1, decyzja: 'akceptuj' }])).toThrow('storno');
    expect(() => decyduj(r, [{ nr: 1, decyzja: 'lokal', lokal: '6' }], true)).toThrow('storno');
  });

  it('keeps the direction the contractor type sets', () => {
    const r = pokaz(recenzja([wplata(0, null), wydatek(1)]));
    expect(() => decyduj(r, [{ nr: 1, decyzja: 'kontrahent', kontrahent_id: 1 }])).toThrow('Pozostałe przychody');
    expect(() => decyduj(r, [{ nr: 2, decyzja: 'kontrahent', kontrahent_id: 2 }])).toThrow('kierunku');
    expect(() => decyduj(r, [{ nr: 2, decyzja: 'kontrahent', kontrahent_id: 4 }])).toThrow('nie jest poprawnym symbolem');
    expect(() => decyduj(r, [{ nr: 2, decyzja: 'kontrahent', kontrahent_id: 99 }])).toThrow('nie ma aktywnego kontrahenta');
    expect(() => decyduj(r, [{ nr: 2, decyzja: 'lokal', lokal: '5' }])).toThrow('to wydatek');
    decyduj(r, [{ nr: 1, decyzja: 'kontrahent', kontrahent_id: 2 }, { nr: 2, decyzja: 'kontrahent', kontrahent_id: 1 }]);
    expect(r.decyzje.get(0)).toMatchObject({ manualRemainingIncomeId: 2 });
    expect(r.decyzje.get(1)).toMatchObject({ manualContractorId: 1 });
    decyduj(r, [{ nr: 2, decyzja: 'kontrahent', kontrahent_id: 3 }]);
    expect(r.decyzje.get(1)).toMatchObject({ manualRemainingCostId: 3 });
  });

  it('asks for the full account of a lettered apartment, on this statement only', () => {
    const r = pokaz(recenzja([wplata(0, '17A', { extracted: { needsAccount: true } })]));
    expect(() => decyduj(r, [{ nr: 1, decyzja: 'akceptuj' }])).toThrow('ma literę');
    expect(() => decyduj(r, [{ nr: 1, decyzja: 'lokal', lokal: '17A' }])).toThrow('ma literę');
    expect(() => decyduj(r, [{ nr: 1, decyzja: 'konto_lokalu', konto_lokalu: '205-00017A' }])).toThrow('zaczynają się od „204-”');
    expect(decyduj(r, [{ nr: 1, decyzja: 'konto_lokalu', konto_lokalu: '204-00017A' }])[0].cel).toContain('204-00017A');
  });

  it('refuses a field that does not belong to the decision, and a number that is none', () => {
    const r = pokaz(recenzja([wplata(0, '5')]));
    expect(() => decyduj(r, [{ nr: 1, decyzja: 'akceptuj', lokal: '6' }])).toThrow('nie przyjmuje pola „lokal”');
    expect(() => decyduj(r, [{ nr: 1, decyzja: 'lokal', lokal: 'pięć' }])).toThrow('nie jest numerem lokalu');
    expect(() => decyduj(r, [{ nr: 1, decyzja: 'lokal' }])).toThrow(Odmowa);
  });

  it('warns before going against a certain rule', () => {
    const regula: ApartmentMapping = { id: 'r1', matchText: 'TESTOWY', apartmentNumber: '5' };
    regula.certain = certaintyFor(regula);
    const r = pokaz(recenzja([wplata(0, '5', { ruleHitOnly: true, extracted: { matchedByManualMapping: true, matchedRule: { adresId: 7, ruleId: 'r1' } } })], {}, [regula]));
    expect(() => decyduj(r, [{ nr: 1, decyzja: 'lokal', lokal: '6' }])).toThrow('reguła „TESTOWY” prowadzi na lokal 5');
    decyduj(r, [{ nr: 1, decyzja: 'akceptuj' }]);
  });
});

describe('rules in bulk and automatic rows', () => {
  it('accepts only shown rows that have nothing but a rule', () => {
    const r = recenzja([wplata(0, '5', { ruleHitOnly: true }), wplata(1, '6'), wplata(2, '7', { ruleHitOnly: true })]);
    expect(() => akceptujZRegul(r)).toThrow('1, 3');
    pokaz(r);
    expect(akceptujZRegul(r)).toEqual([1, 3]);
    expect(niezdecydowane(r).map((t) => t.index)).toEqual([1]);
  });

  it('takes a row of a certain rule back to acceptance', () => {
    const r = pokaz(recenzja([wplata(1, '6')], { autoRuleRows: [wplata(0, '5')] }));
    expect(() => decyduj(r, [{ nr: 1, decyzja: 'nierozpoznane' }])).toThrow('przeglad_cofnij_automatyczny');
    cofnijAutomatyczny(r, 1);
    expect(r.automatyczne).toEqual([]);
    expect(r.wiersze.map((t) => t.index)).toEqual([0, 1]);
    expect(przefiltruj(r, 'niezdecydowane')).toHaveLength(2);
  });
});

describe('summary', () => {
  it('gives the code only when every row is decided, and another one after a change', () => {
    const r = pokaz(recenzja([wplata(0, '5'), wydatek(1, 'Firma Testowa', '201-1')]));
    decyduj(r, [{ nr: 1, decyzja: 'akceptuj' }]);
    expect(podsumowanie(r, KONTRAHENCI)).toContain('BEZ DECYZJI (1): 2');
    decyduj(r, [{ nr: 2, decyzja: 'akceptuj' }]);
    const kod = kodDecyzji(r, KONTRAHENCI);
    expect(podsumowanie(r, KONTRAHENCI)).toContain(`KOD POTWIERDZENIA: ${kod}`);
    decyduj(r, [{ nr: 1, decyzja: 'do_wyjasnienia' }]);
    expect(kodDecyzji(r, KONTRAHENCI)).not.toBe(kod);
  });

  it('gives another code when the chosen contractor got another account', () => {
    const r = pokaz(recenzja([wydatek(0)]));
    decyduj(r, [{ nr: 1, decyzja: 'kontrahent', kontrahent_id: 1 }]);
    const inne = KONTRAHENCI.map((k) => (k.id === 1 ? { ...k, kontoKontrahenta: '201-9' } : k));
    expect(kodDecyzji(r, inne)).not.toBe(kodDecyzji(r, KONTRAHENCI));
  });

  it('lists the lines the parser could not read', () => {
    const r = recenzja([], { droppedLines: [{ line: 12, reason: 'amount', excerpt: 'zepsuta linia' }] as ConversionReviewData['droppedLines'] });
    expect(podsumowanie(r, [])).toContain('linia 12, kwota: zepsuta linia');
  });
});

describe('dictionaries changed meanwhile', () => {
  it('asks again about an accepted contractor that changed, and one that is gone', () => {
    const r = pokaz(recenzja([wydatek(0, 'Firma Testowa', '201-1'), wydatek(1), wydatek(2)]));
    decyduj(r, [{ nr: 1, decyzja: 'akceptuj' }, { nr: 2, decyzja: 'kontrahent', kontrahent_id: 3 }, { nr: 3, decyzja: 'nierozpoznane' }]);
    const nrs = przyjmijKontrahentow(r, [wydatek(0, 'Firma Testowa', '201-9')], KONTRAHENCI.filter((k) => k.id !== 3));
    expect(nrs).toEqual([1, 2]);
    expect(r.pokazane.has(0)).toBe(false);
    expect([...r.decyzje.keys()]).toEqual([2]);
  });

  it('asks again about income whose entry is gone, also one booked without a review', () => {
    const r = pokaz(recenzja([wplata(0, '750-1', { extracted: { accountOverride: '750-1' } })]));
    decyduj(r, [{ nr: 1, decyzja: 'akceptuj' }]);
    expect(przyjmijKontrahentow(r, [wplata(0, null), wplata(1, null)], KONTRAHENCI)).toEqual([1, 2]);
    expect(r.wiersze.map((t) => t.extracted.apartmentNumber)).toEqual([null, null]);
    expect(r.decyzje.size).toBe(0);
  });

  it('asks once about an apartment the rule does not know, unless the transfer names it', () => {
    const regula: ApartmentMapping = { id: 'r1', matchText: 'TESTOWY', apartmentNumber: '1', additionalApartments: [{ apartmentNumber: '201' }] };
    const matchedRule = { adresId: 7, ruleId: 'r1' };
    const r = pokaz(recenzja([wplata(0, null, { extracted: { matchedRule } }), wplata(1, null, { extracted: { matchedRule, statedApartments: ['50'] } })], {}, [regula]));
    expect(() => decyduj(r, [{ nr: 1, decyzja: 'lokal', lokal: '50' }])).toThrow('lokal 1 albo lokal 201');
    decyduj(r, [{ nr: 1, decyzja: 'lokal', lokal: '201' }, { nr: 2, decyzja: 'lokal', lokal: '50' }]);
    expect(r.decyzje.size).toBe(2);
  });

  it('asks again about rows of a changed rule, also those it booked on its own', () => {
    const regula: ApartmentMapping = { id: 'r1', matchText: 'TESTOWY', apartmentNumber: '5' };
    const zReguly = { ruleHitOnly: true, extracted: { matchedByManualMapping: true, matchedRule: { adresId: 7, ruleId: 'r1' } } };
    const r = pokaz(recenzja([wplata(1, '5', zReguly), wplata(2, '8')], { autoRuleRows: [wplata(0, '5', zReguly)] }, [regula]));
    decyduj(r, [{ nr: 2, decyzja: 'akceptuj' }, { nr: 3, decyzja: 'akceptuj' }]);
    expect(przyjmijReguly(r, [regula])).toEqual([]);
    expect(przyjmijReguly(r, [{ ...regula, apartmentNumber: '6' }])).toEqual([1, 2]);
    expect(r.automatyczne).toEqual([]);
    expect([...r.decyzje.keys()]).toEqual([2]);
  });
});
