/**
 * Reading in the PDF statement what the bank file cut off. The layouts below are
 * synthetic copies of the three shapes the PDFs come in: PKO BP (the amount
 * first, the payer wrapped at word boundaries, the postal code moved after the
 * street), Pekao (the amount glued to the date, lines broken every 35 characters
 * mid-word) and Bank Pocztowy (the amount after the payer).
 */
import { describe, it, expect } from 'vitest';
import { checkCutInPdf } from './pdf-cut-check';

const AMOUNT = 765.88;
// The file: ~32 "PROBNY JAN 00-001 WARSZAWA", ~33 cut at 27 characters.
const CUT = 'MOKOTOW ALEJA TESTOWA 103M4';
const COUNTERPARTY = `PROBNY JAN 00-001 WARSZAWA ${CUT}`;
const query = (over: Partial<Parameters<typeof checkCutInPdf>[1]> = {}) => ({
  amount: AMOUNT,
  cutField: CUT,
  apartment: '4',
  counterparty: COUNTERPARTY,
  ...over,
});

describe('PKO BP layout — amount first, word wrap, postal code after the street', () => {
  const pdf = (address: string) => [
    'Data operacji Opis Kwota Saldo',
    '09.11.2026 PRZELEW NA RACHUNEK 765,88 1 765,88',
    'PROBNY JAN',
    address,
    'OPLATA ZA MIESZKANIE',
    '10.11.2026 PRZELEW NA RACHUNEK 120,00 1 885,88',
  ];

  it('reads the longer number', () => {
    expect(checkCutInPdf(pdf('MOKOTOW ALEJA TESTOWA 103M43 00-001 WARSZAWA'), query())).toEqual({
      kind: 'longer',
      apartment: '43',
      pdfText: 'MOKOTOW ALEJA TESTOWA 103M43',
    });
  });

  it('finds the field across a line the PDF broke inside it', () => {
    const lines = pdf('MOKOTOW ALEJA');
    lines.splice(4, 0, 'TESTOWA 103M43 00-001 WARSZAWA');
    expect(checkCutInPdf(lines, query())).toMatchObject({ kind: 'longer', apartment: '43' });
  });

  it('reports the same number when the PDF goes on with a postal code', () => {
    expect(checkCutInPdf(pdf('MOKOTOW ALEJA TESTOWA 103M4 00-001 WARSZAWA'), query())).toMatchObject({
      kind: 'same',
      apartment: '4',
    });
  });

  it('splits a postal code glued to the number off the continuation', () => {
    expect(checkCutInPdf(pdf('MOKOTOW ALEJA TESTOWA 103M4300-001 WARSZAWA'), query())).toMatchObject({
      kind: 'longer',
      apartment: '43',
    });
    expect(checkCutInPdf(pdf('MOKOTOW ALEJA TESTOWA 103M400-001 WARSZAWA'), query())).toMatchObject({
      kind: 'same',
      apartment: '4',
    });
  });

  it('a letter that ends the token completes a plain number', () => {
    expect(checkCutInPdf(pdf('MOKOTOW ALEJA TESTOWA 103M4A 00-001 WARSZAWA'), query())).toMatchObject({
      kind: 'longer',
      apartment: '4A',
    });
  });

  it('a lettered number with digits after it is not guessed', () => {
    const lines = pdf('UL TESTOWA 7 LOK 12A5 00-001 WARSZAWA');
    const q = query({ cutField: 'UL TESTOWA 7 LOK 12A', apartment: '12A', counterparty: 'PROBNY JAN UL TESTOWA 7 LOK 12A' });
    expect(checkCutInPdf(lines, q)).toMatchObject({ kind: 'unclear' });
  });
});

describe('Pekao layout — the amount glued to the date, a hard wrap every 35 characters', () => {
  const CUT_SA = 'PROBNY JAN                         UL. TESTOWA 38  M.1';
  const q = query({ cutField: CUT_SA, apartment: '1', counterparty: CUT_SA });

  it('reads the number going on in the same line', () => {
    const lines = ['09/11/2026765,881 765,88', 'PROBNY JAN UL. TESTOWA 38 M.11 CZYN', 'SZ ZA LISTOPAD'];
    expect(checkCutInPdf(lines, q)).toMatchObject({ kind: 'longer', apartment: '11' });
  });

  it('a line broken right after the number, the next line starting with a digit, is unclear', () => {
    const lines = ['09/11/2026765,881 765,88', 'PROBNY JAN UL. TESTOWA 38 M.1', '1 CZYNSZ ZA LISTOPAD'];
    expect(checkCutInPdf(lines, q)).toMatchObject({ kind: 'unclear' });
  });

  it('a line broken after the number, the next line starting a word, is the same number', () => {
    const lines = ['09/11/2026765,881 765,88', 'PROBNY JAN UL. TESTOWA 38 M.1', 'CZYNSZ ZA LISTOPAD'];
    expect(checkCutInPdf(lines, q)).toMatchObject({ kind: 'same', apartment: '1' });
  });
});

describe('Bank Pocztowy layout — the amount after the payer', () => {
  it('finds the payment above its amount', () => {
    const lines = ['PROBNY JAN 00-001 WARSZAWA', 'MOKOTOW ALEJA TESTOWA 103M43', 'CZYNSZ', '09.11.2026', '765,88'];
    expect(checkCutInPdf(lines, query())).toMatchObject({ kind: 'longer', apartment: '43' });
  });
});

describe('amounts as the PDFs write them', () => {
  const lines = (amountLine: string) => [amountLine, 'PROBNY JAN MOKOTOW ALEJA TESTOWA 103M43'];

  it.each([
    ['1 001,44', 1001.44],
    ['1.001,44', 1001.44],
    ['1001.44', 1001.44],
    ['7 082.00', 7082],
    ['-765,88', AMOUNT],
  ])('"%s"', (text, amount) => {
    expect(checkCutInPdf(lines(`09.11.2026 ${text}`), query({ amount }))).toMatchObject({ kind: 'longer' });
  });

  it('not the tail of a longer number', () => {
    expect(checkCutInPdf(lines('REF 99765,88'), query())).toBeNull();
  });
});

describe('the right payment', () => {
  it('a name field is read only next to the payer’s name', () => {
    const lines = [
      '09.11.2026 765,88',
      'PIERWSZA ANNA ALEJA TESTOWA 103M47',
      '09.11.2026 765,88',
      'PROBNY JAN ALEJA TESTOWA 103M43',
    ];
    const q = query({ cutField: 'ALEJA TESTOWA 103M4', counterparty: 'PROBNY JAN ALEJA TESTOWA 103M4' });
    expect(checkCutInPdf(lines, q)).toMatchObject({ kind: 'longer', apartment: '43' });
  });

  it('two payments that read differently are unclear, never one of them', () => {
    const lines = [
      '09.11.2026 765,88',
      'CZYNSZ ZA LOKAL TESTOWA 103 M 47',
      '09.11.2026 765,88',
      'CZYNSZ ZA LOKAL TESTOWA 103 M 43',
    ];
    const q = query({ cutField: 'CZYNSZ ZA LOKAL TESTOWA 103 M 4', counterparty: 'PROBNY JAN' });
    expect(checkCutInPdf(lines, q)).toMatchObject({ kind: 'unclear' });
  });

  it('null when the amount or the field is not there', () => {
    expect(checkCutInPdf(['09.11.2026 120,00', 'PROBNY JAN MOKOTOW ALEJA TESTOWA 103M43'], query())).toBeNull();
    expect(checkCutInPdf(['09.11.2026 765,88', 'PROBNY JAN UL INNA 5'], query())).toBeNull();
    expect(checkCutInPdf([], query())).toBeNull();
  });

  it('null for a field too short to find or a number that is no apartment', () => {
    expect(checkCutInPdf(['765,88 M4'], query({ cutField: 'M4' }))).toBeNull();
    expect(checkCutInPdf(['765,88'], query({ apartment: 'ZGN' }))).toBeNull();
  });
});
