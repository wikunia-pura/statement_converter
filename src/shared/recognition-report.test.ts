import { describe, expect, it } from 'vitest';
import {
  RecognitionReportContext,
  RecognitionReportRequest,
  recognitionReportBody,
  recognitionReportTitle,
  rulesMatchingRow,
} from './recognition-report';
import type { TransactionForReview } from './types';

const row: TransactionForReview = {
  index: 7,
  transactionType: 'income',
  original: {
    date: '2026-01-15',
    amount: 123.45,
    description: 'Czynsz ul. Testowa 1/4',
    counterparty: 'JAN TESTOWY',
  },
  extracted: { apartmentNumber: '4', confidence: 70, holdReason: 'truncated-field', truncatedField: 'M4' },
};

const request: RecognitionReportRequest = {
  tempConversionId: 'tmp',
  position: 3,
  comment: '  To lokal 43, nie 4.  ',
  transaction: row,
  recognised: row,
  decision: { index: 7, action: 'manual', manualApartmentNumber: '43' },
  manualInput: '43',
  manualAccount: null,
  mappingChoice: null,
  pdfName: null,
  pdfFragment: null,
};

const context: RecognitionReportContext = {
  appVersion: '1.0.0',
  platform: 'win32',
  fileName: 'wyciag.txt',
  bankName: 'Bank Testowy',
  converterId: 'test_mt940',
  inputPath: '/tmp/wyciag.txt',
  adresId: 5,
  communityName: 'Wspólnota Testowa',
  apartmentPrefix: '204',
  matchedContractor: null,
  chosenContractor: null,
  matchingRules: [],
  attachmentNotes: ['wyciag.txt — dołączony'],
};

describe('recognition report', () => {
  it('names the community, amount and date in the title', () => {
    expect(recognitionReportTitle(request, context)).toBe(
      'Rozpoznanie: Wspólnota Testowa — 123.45 PLN, 2026-01-15',
    );
  });

  it('starts with the comment and carries what was recognised and what was chosen', () => {
    const body = recognitionReportBody(request, context);
    expect(body.startsWith('To lokal 43, nie 4.\n\n')).toBe(true);
    expect(body).toContain('TRANSAKCJA (#3 w przeglądzie)');
    expect(body).toContain('Lokal: 4');
    expect(body).toContain('Wstrzymana: pole ucięte przez bank');
    expect(body).toContain('Lokal wpisany ręcznie: 43');
    expect(body).toContain('Wspólnota: Wspólnota Testowa (id 5)');
    // Sections with nothing in them are left out.
    expect(body).not.toContain('REGUŁY LOKALI');
    expect(body).not.toContain('PDF WYCIĄGU');
  });

  it('calls a clicked apartment picked, not typed', () => {
    const body = recognitionReportBody(
      { ...request, manualInput: null, mappingChoice: { apartmentNumber: '43' } },
      context,
    );
    expect(body).toContain('Lokal wybrany na karcie: 43');
    expect(body).not.toContain('wpisany ręcznie');
  });

  it('keeps what was recognised apart from what a rule saved on the screen made of it', () => {
    const changed: TransactionForReview = {
      ...row,
      extracted: { apartmentNumber: '43', confidence: 100, matchedByManualMapping: true },
    };
    const body = recognitionReportBody({ ...request, transaction: changed }, context);
    expect(body).toContain('CO ROZPOZNAŁA APLIKACJA\nLokal: 4\n');
    expect(body).toContain('ZMIENIONE NA EKRANIE PRZEGLĄDU\nLokal: 43');
  });

  it('keeps only the rules whose phrase occurs in the row', () => {
    const rules = [
      { id: 'a', matchText: 'jan  testowy', apartmentNumber: '43' },
      { id: 'b', matchText: 'ktoś inny', apartmentNumber: '2' },
    ];
    expect(rulesMatchingRow(request.transaction, rules).map((r) => r.id)).toEqual(['a']);
  });
});
