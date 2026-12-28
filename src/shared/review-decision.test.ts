import { describe, it, expect } from 'vitest';
import { acceptDecision, isAcceptance, savedRuleDecision } from './review-decision';
import { TransactionForReview } from './types';

const row = (over: Partial<TransactionForReview['extracted']>, ruleSavedInReview?: boolean): TransactionForReview => ({
  index: 7,
  transactionType: 'income',
  original: { date: '2026-12-01', amount: 100, description: 'CZYNSZ', counterparty: 'JAN TESTOWY' },
  extracted: {
    apartmentNumber: '12',
    fullAddress: null,
    streetName: null,
    buildingNumber: null,
    tenantName: null,
    confidence: 95,
    ...over,
  },
  ruleSavedInReview,
});

describe('acceptDecision', () => {
  it('is a bare accept for a row read when the conversion ran', () => {
    expect(acceptDecision(row({}))).toEqual({ index: 7, action: 'accept' });
  });

  it('carries the apartment of a rule saved during the review', () => {
    expect(acceptDecision(row({}, true))).toEqual({ index: 7, action: 'manual', manualApartmentNumber: '12' });
  });

  it('carries the account when the rule has one', () => {
    expect(acceptDecision(row({ apartmentNumber: '7A', accountOverride: '204-000107' }, true)))
      .toEqual({ index: 7, action: 'manual', manualApartmentAccount: '204-000107' });
  });

  it('has nothing to carry when the rule names several apartments', () => {
    expect(acceptDecision(row({ apartmentNumber: null }, true))).toEqual({ index: 7, action: 'accept' });
  });

  it('says the same as saving the rule did', () => {
    expect(acceptDecision(row({}, true))).toEqual(savedRuleDecision(7, { apartmentNumber: '12' }));
  });
});

describe('isAcceptance', () => {
  it('counts the saved rule as an acceptance', () => {
    expect(isAcceptance(row({}, true), { index: 7, action: 'manual', manualApartmentNumber: '12' })).toBe(true);
    expect(isAcceptance(row({}), { index: 7, action: 'accept' })).toBe(true);
  });

  it('does not count another answer', () => {
    expect(isAcceptance(row({}, true), { index: 7, action: 'manual', manualApartmentNumber: '13' })).toBe(false);
    expect(isAcceptance(row({}, true), { index: 7, action: 'reject' })).toBe(false);
    expect(isAcceptance(row({}), { index: 7, action: 'manual', manualApartmentNumber: '12' })).toBe(false);
    expect(isAcceptance(row({}, true), undefined)).toBe(false);
  });
});
