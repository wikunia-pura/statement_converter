import { describe, it, expect } from 'vitest';
import {
  applyRuleEdit,
  buildApartmentMapping,
  conflictingRule,
  formatApartmentMappingLine,
  mappingPhrases,
  mappingRuleKeys,
  normalizeRecognizedApartment,
  parseApartmentMappingLine,
  phraseNeedle,
  sanitizeApartmentMappings,
} from './apartment-mapping';
import { AddressMatcher } from './address-matcher';
import type { Adres, ApartmentMapping } from './types';

describe('normalizeRecognizedApartment — the reading a rule corrects', () => {
  it.each([
    ['4', '4'],
    [' 17a ', '17A'],
    ['103', '103'],
  ])('"%s" → "%s"', (raw, expected) => {
    expect(normalizeRecognizedApartment(raw)).toBe(expected);
  });

  it.each(['', '   ', '12-14', 'ZGN', '4 5', '17AB', '12345', null, undefined])('"%s" is no reading', (raw) => {
    expect(normalizeRecognizedApartment(raw)).toBeNull();
  });
});

describe('a rule with a recognized apartment', () => {
  it('is stored with the reading, normalized', () => {
    const rule = buildApartmentMapping({ id: 'r', phrases: ['JAN TESTOWY'], recognizedApartment: ' 4 ' }, [
      { apartmentNumber: '43' },
    ]);
    expect(rule).toEqual({ id: 'r', matchText: 'JAN TESTOWY', recognizedApartment: '4', apartmentNumber: '43' });
  });

  it('drops an unusable reading and stays a plain phrase rule, byte for byte', () => {
    const rule = buildApartmentMapping({ id: 'r', phrases: ['JAN TESTOWY'], recognizedApartment: 'xx' }, [
      { apartmentNumber: '43' },
    ]);
    expect(rule).toEqual({ id: 'r', matchText: 'JAN TESTOWY', apartmentNumber: '43' });
  });

  it('one phrase may have one rule per reading, never two for the same', () => {
    const [plain] = mappingRuleKeys({ matchText: 'Jan Testowy' });
    const [read4] = mappingRuleKeys({ matchText: 'JAN TESTOWY', recognizedApartment: '4' });
    const [read5] = mappingRuleKeys({ matchText: 'jan testowy', recognizedApartment: '5' });
    expect(new Set([plain, read4, read5]).size).toBe(3);
    expect(mappingRuleKeys({ matchText: ' jan testowy ', recognizedApartment: ' 4' })).toEqual([read4]);
  });
});

describe('MAP: line with ROZPOZNANY', () => {
  it('round-trips the reading, apart from the note', () => {
    const rule = buildApartmentMapping(
      { id: '', phrases: ['JAN TESTOWY'], recognizedApartment: '4', note: 'bank ucina adres' },
      [{ apartmentNumber: '43' }],
    )!;
    const line = formatApartmentMappingLine(rule);
    expect(line).toBe('MAP: JAN TESTOWY => 43 | ROZPOZNANY: 4 | bank ucina adres');
    expect(parseApartmentMappingLine(line)).toEqual(rule);
  });

  it('keeps the account segment and the reading apart', () => {
    const rule = parseApartmentMappingLine('MAP: JAN TESTOWY => 17A | KONTO: 204-00017A | ROZPOZNANY: 17 | notatka');
    expect(rule).toMatchObject({
      matchText: 'JAN TESTOWY',
      recognizedApartment: '17',
      apartmentNumber: '17A',
      kontoLokalu: '204-00017A',
      note: 'notatka',
    });
  });

  it('a line without the segment reads as before', () => {
    expect(parseApartmentMappingLine('MAP: ANNA ZWYKLA => 25 | wpłaca z konta w AT')).toEqual({
      id: '',
      matchText: 'ANNA ZWYKLA',
      apartmentNumber: '25',
      note: 'wpłaca z konta w AT',
    });
  });
});

describe('AddressMatcher — a rule fires on its reading only', () => {
  const adres = (mappings: ApartmentMapping[]) =>
    ({ id: 1, nazwa: 'Al. Testowa 103', apartmentMappings: mappings }) as unknown as Adres;
  const read4 = { id: 'r4', matchText: 'JAN TESTOWY', recognizedApartment: '4', apartmentNumber: '43' } as ApartmentMapping;

  it('is not asked before the text is read', () => {
    const matcher = new AddressMatcher([adres([read4])]);
    const result = matcher.match('CZYNSZ AL TESTOWA 103M4', 'JAN TESTOWY');
    expect(result.matchedByManualMapping).toBe(false);
    expect(result.apartmentNumber).toBe('4');
  });

  it('answers for the reading it corrects, and only for the phrase', () => {
    const matcher = new AddressMatcher([adres([read4])]);
    expect(matcher.matchRecognizedApartmentRule('CZYNSZ AL TESTOWA 103M4', 'JAN TESTOWY', '4')).toMatchObject({
      apartmentNumber: '43',
      matchedByManualMapping: true,
    });
    expect(matcher.matchRecognizedApartmentRule('CZYNSZ AL TESTOWA 103M7', 'JAN TESTOWY', '7')).toBeNull();
    expect(matcher.matchRecognizedApartmentRule('CZYNSZ AL TESTOWA 103M4', 'ANNA INNA', '4')).toBeNull();
    expect(matcher.matchRecognizedApartmentRule('CZYNSZ', 'JAN TESTOWY', null)).toBeNull();
  });

  it('a plain phrase rule still answers before the text is read, and not afterwards', () => {
    const plain = { id: 'p', matchText: 'JAN TESTOWY', apartmentNumber: '43' } as ApartmentMapping;
    const matcher = new AddressMatcher([adres([plain])]);
    expect(matcher.match('CZYNSZ AL TESTOWA 103M4', 'JAN TESTOWY')).toMatchObject({
      apartmentNumber: '43',
      matchedByManualMapping: true,
    });
    expect(matcher.matchRecognizedApartmentRule('CZYNSZ AL TESTOWA 103M4', 'JAN TESTOWY', '4')).toBeNull();
  });
});

describe('a rule with several phrases', () => {
  const FIRST = 'JAN TESTOWY 00-001 WARSZAWA';
  const SECOND = 'TESTOWY JAN AL TESTOWA 103M4';

  it('keeps the first phrase in matchText and the rest beside it', () => {
    const rule = buildApartmentMapping({ id: 'r', phrases: [` ${FIRST} `, SECOND, '', 'jan testowy 00-001 warszawa'] }, [
      { apartmentNumber: '43' },
    ]);
    expect(rule).toEqual({ id: 'r', matchText: FIRST, additionalMatchTexts: [SECOND], apartmentNumber: '43' });
    expect(mappingPhrases(rule!)).toEqual([FIRST, SECOND]);
  });

  it('with one phrase stays byte for byte what it was', () => {
    expect(buildApartmentMapping({ id: 'r', phrases: [FIRST] }, [{ apartmentNumber: '43' }])).toEqual({
      id: 'r',
      matchText: FIRST,
      apartmentNumber: '43',
    });
  });

  it('counts a phrase spelled without diacritics as the same phrase', () => {
    const rule = buildApartmentMapping({ id: 'r', phrases: ['ŁĄKOWA JAN', 'lakowa jan'] }, [{ apartmentNumber: '1' }]);
    expect(mappingPhrases(rule!)).toEqual(['ŁĄKOWA JAN']);
  });

  it('tells phrases apart exactly as the matcher does — spacing counts', () => {
    // The matcher looks for "jan  testowy" (two spaces) as written, so a phrase
    // differing only in spacing is another phrase, not a duplicate to drop.
    expect(phraseNeedle(' ŁĄKOWA Jan ')).toBe('lakowa jan');
    expect(phraseNeedle('JAN  TESTOWY')).not.toBe(phraseNeedle('JAN TESTOWY'));
    const rule = buildApartmentMapping({ id: 'r', phrases: ['JAN TESTOWY', 'JAN  TESTOWY'] }, [{ apartmentNumber: '4' }])!;
    expect(mappingPhrases(rule)).toEqual(['JAN TESTOWY', 'JAN  TESTOWY']);
    expect(mappingPhrases(sanitizeApartmentMappings([rule])[0])).toEqual(['JAN TESTOWY', 'JAN  TESTOWY']);
  });

  it('collides with another rule through any phrase, for the same reading only', () => {
    const other = { id: 'o', matchText: 'ANNA INNA', additionalMatchTexts: [SECOND], apartmentNumber: '7' } as ApartmentMapping;
    expect(conflictingRule([other], { matchText: FIRST, additionalMatchTexts: [SECOND.toLowerCase()] })).toEqual({
      rule: other,
      phrase: SECOND.toLowerCase(),
    });
    expect(conflictingRule([other], { matchText: FIRST, additionalMatchTexts: [SECOND], recognizedApartment: '4' })).toBeNull();
    expect(conflictingRule([other], { matchText: SECOND }, 'o')).toBeNull();
  });

  it('round-trips through a MAP: line, each further phrase in a FRAZA: segment', () => {
    const rule = buildApartmentMapping(
      { id: '', phrases: [FIRST, SECOND], recognizedApartment: '4', note: 'bank ucina adres' },
      [{ apartmentNumber: '43', kontoLokalu: '204-000043' }],
    )!;
    const line = formatApartmentMappingLine(rule);
    expect(line).toBe(`MAP: ${FIRST} => 43 | FRAZA: ${SECOND} | KONTO: 204-000043 | ROZPOZNANY: 4 | bank ucina adres`);
    expect(parseApartmentMappingLine(line)).toEqual(rule);
  });

  it('fires on any of its phrases', () => {
    const rule = { id: 'r', matchText: FIRST, additionalMatchTexts: [SECOND], apartmentNumber: '43' } as ApartmentMapping;
    const matcher = new AddressMatcher([{ id: 1, nazwa: 'Al. Testowa 103', apartmentMappings: [rule] } as unknown as Adres]);
    expect(matcher.match('CZYNSZ', `${FIRST} AL TESTOWA 103M43`).apartmentNumber).toBe('43');
    expect(matcher.match('CZYNSZ', SECOND).apartmentNumber).toBe('43');
    expect(matcher.match('CZYNSZ', 'ANNA INNA AL TESTOWA 103M4').matchedByManualMapping).toBe(false);
  });
});

describe('sanitizeApartmentMappings — what a save stores', () => {
  it('keeps every phrase, the reading and the apartments', () => {
    const rule = {
      id: 'r',
      matchText: ' JAN TESTOWY ',
      additionalMatchTexts: ['TESTOWY JAN AL TESTOWA 103M4', ''],
      recognizedApartment: '4',
      apartmentNumber: '43',
      kontoLokalu: '204-000043',
      note: 'bank ucina adres',
    } as ApartmentMapping;
    expect(sanitizeApartmentMappings([rule])).toEqual([
      {
        id: 'r',
        matchText: 'JAN TESTOWY',
        additionalMatchTexts: ['TESTOWY JAN AL TESTOWA 103M4'],
        recognizedApartment: '4',
        apartmentNumber: '43',
        kontoLokalu: '204-000043',
        note: 'bank ucina adres',
      },
    ]);
  });

  it('drops a phrase an earlier rule answers, and a rule left with none', () => {
    const first = { id: 'a', matchText: 'ANNA INNA', apartmentNumber: '7' } as ApartmentMapping;
    const second = { id: 'b', matchText: 'JAN TESTOWY', additionalMatchTexts: ['anna inna'], apartmentNumber: '43' } as ApartmentMapping;
    const third = { id: 'c', matchText: 'Jan Testowy', apartmentNumber: '12' } as ApartmentMapping;
    expect(sanitizeApartmentMappings([first, second, third]).map((m) => [m.id, mappingPhrases(m)])).toEqual([
      ['a', ['ANNA INNA']],
      ['b', ['JAN TESTOWY']],
    ]);
  });

  it('ignores a malformed phrase list instead of spreading it', () => {
    const rule = { id: 'r', matchText: 'JAN TESTOWY', additionalMatchTexts: 'ZLE' as unknown as string[], apartmentNumber: '1' } as ApartmentMapping;
    expect(sanitizeApartmentMappings([rule])).toEqual([{ id: 'r', matchText: 'JAN TESTOWY', apartmentNumber: '1' }]);
  });
});

describe('applyRuleEdit — a rule changed elsewhere while the form was open', () => {
  const base: ApartmentMapping = { id: 'r', matchText: 'JAN TESTOWY', apartmentNumber: '12' };
  const form = (phrases: string[], extra = {}) => ({
    phrases, recognizedApartment: null, targets: [{ apartmentNumber: '12' }], ...extra,
  });

  it('keeps a phrase another card added meanwhile, next to the one added here', () => {
    const stored = { ...base, additionalMatchTexts: ['TESTOWY JAN'] };
    expect(applyRuleEdit(base, form(['JAN TESTOWY', 'TESTWY JAM']), stored).phrases)
      .toEqual(['JAN TESTOWY', 'TESTWY JAM', 'TESTOWY JAN']);
  });

  it('adds one phrase once when both added it, whatever the case', () => {
    const stored = { ...base, additionalMatchTexts: ['Testowy Jan'] };
    expect(applyRuleEdit(base, form(['JAN TESTOWY', 'TESTOWY JAN']), stored).phrases).toEqual(['JAN TESTOWY', 'TESTOWY JAN']);
  });

  it('removes what the form removed and does not bring back what was removed elsewhere', () => {
    const wide = { ...base, additionalMatchTexts: ['A FRAZA', 'B FRAZA'] };
    const stored = { ...base, additionalMatchTexts: ['A FRAZA'] };
    expect(applyRuleEdit(wide, form(['JAN TESTOWY', 'B FRAZA', 'NOWA FRAZA']), stored).phrases).toEqual(['JAN TESTOWY', 'NOWA FRAZA']);
  });

  it('takes the stored reading and apartments unless the form changed them', () => {
    const stored: ApartmentMapping = { ...base, apartmentNumber: '13', recognizedApartment: '1' };
    expect(applyRuleEdit(base, form(['JAN TESTOWY']), stored))
      .toMatchObject({ recognizedApartment: '1', targets: [{ apartmentNumber: '13' }] });
    expect(applyRuleEdit(base, form(['JAN TESTOWY'], { recognizedApartment: '2', targets: [{ apartmentNumber: '14' }] }), stored))
      .toMatchObject({ recognizedApartment: '2', targets: [{ apartmentNumber: '14' }] });
  });
});
