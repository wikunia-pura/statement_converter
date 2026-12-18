import { describe, expect, it } from 'vitest';
import { opisPrzegladu } from './ekran-przegladu';
import type { ReviewDecision, TransactionForReview } from '../types';

const wplyw = (index: number, over: Partial<TransactionForReview['extracted']> = {}): TransactionForReview => ({
  index,
  transactionType: 'income',
  original: { date: '2026-11-05', amount: 350, description: 'CZYNSZ LOKAL 17', counterparty: 'JAN TESTOWY' },
  extracted: {
    apartmentNumber: '17',
    fullAddress: null,
    streetName: null,
    buildingNumber: null,
    tenantName: 'JAN TESTOWY',
    confidence: 72,
    ...over,
  },
});

const wydatek = (index: number): TransactionForReview => ({
  index,
  transactionType: 'expense',
  original: { date: '2026-11-06', amount: -120.5, description: 'FAKTURA 1/11', counterparty: 'FIRMA TESTOWA' },
  extracted: { apartmentNumber: null, fullAddress: null, streetName: null, buildingNumber: null, tenantName: null, confidence: 0 },
  matchedContractor: { contractorName: 'Firma Testowa Sp. z o.o.', contractorAccount: '201-5', confidence: 90 },
});

describe('opisPrzegladu', () => {
  it('writes one numbered line per transaction with the decision so far', () => {
    const decisions = new Map<number, ReviewDecision>([[8, { index: 8, action: 'accept' }]]);
    const tekst = opisPrzegladu({
      fileName: 'wyciag.txt',
      bankName: 'Bank Testowy',
      adresName: 'Wspólnota Testowa 1',
      transactions: [wplyw(4, { holdReason: 'short-name' }), wydatek(8)],
      decisions,
      powodWstrzymania: (t) => (t.extracted.holdReason ? 'krótka nazwa' : null),
    });
    const linie = tekst.split('\n');
    expect(linie[0]).toContain('Wspólnota Testowa 1');
    expect(linie[0]).toContain('bez decyzji: 1');
    expect(linie[1]).toMatch(/^#1 \| wpływ \| 2026-11-05 \| 350\.00 PLN/);
    expect(linie[1]).toContain('lokal 17');
    expect(linie[1]).toContain('Wstrzymana, bo: krótka nazwa');
    expect(linie[1]).toContain('Decyzja: jeszcze brak');
    expect(linie[2]).toMatch(/^#2 \| wydatek/);
    expect(linie[2]).toContain('Dopasowany kontrahent: Firma Testowa Sp. z o.o. (konto 201-5), pewność 90%');
    expect(linie[2]).toContain('Decyzja: zaakceptowana');
  });

  it('stops before the cap and says how many are left out', () => {
    const transactions = Array.from({ length: 400 }, (_, i) =>
      wplyw(i, { reasoning: 'x'.repeat(200) }),
    );
    const tekst = opisPrzegladu({
      fileName: 'duzy.txt',
      bankName: 'Bank Testowy',
      adresName: null,
      transactions,
      decisions: new Map(),
      powodWstrzymania: () => null,
    });
    expect(tekst.length).toBeLessThan(51_000);
    expect(tekst).toMatch(/…i \d+ kolejnych transakcji/);
  });
});
