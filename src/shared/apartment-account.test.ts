import { describe, it, expect } from 'vitest';
import {
  HELD_BACK_CONFIDENCE,
  apartmentAtCut,
  apartmentGlueInText,
  apartmentIsDateOrAmount,
  apartmentMissingFromText,
  apartmentSplitInText,
  apartmentWidthImplausible,
  composeApartmentAccount,
  isAccountSymbol,
  isLetteredApartment,
  letteredApartmentInText,
  needsExplicitAccount,
  resolveApartmentAccount,
  stripAddressCodes,
} from './apartment-account';

describe('isAccountSymbol — a well-formed symbol, not "anything with a dash"', () => {
  it.each(['204-000017', '204-00017A', '235-1', '20-1', '2040-1-2', ' 204-000017 '])(
    '%s is a symbol',
    (v) => {
      expect(isAccountSymbol(v)).toBe(true);
    }
  );

  it.each([
    '12-',
    '-5',
    '204-',
    '204--1',
    '1-1',
    '12345-1',
    'abc-1',
    '17',
    '17A',
    'ZGN',
    '',
    '204-1 2',
    null,
    undefined,
  ])('%s is not', (v) => {
    expect(isAccountSymbol(v)).toBe(false);
  });
});

describe('resolveApartmentAccount', () => {
  it('a plain number gets the convention, zero-padded to six', () => {
    expect(resolveApartmentAccount('17', null, '204')).toBe('204-000017');
    expect(resolveApartmentAccount(' 5 ', undefined, '205')).toBe('205-000005');
  });

  it('ZGN books to the all-zeros account', () => {
    expect(resolveApartmentAccount('zgn', null, '204')).toBe('204-000000');
  });

  it('a lettered apartment is never given an account we made up', () => {
    expect(resolveApartmentAccount('17A', null, '204')).toBeNull();
    expect(resolveApartmentAccount('5b', '', '204')).toBeNull();
  });

  it('an already-resolved symbol passes untouched, a malformed one does not', () => {
    expect(resolveApartmentAccount('235-1', null, '204')).toBe('235-1');
    expect(resolveApartmentAccount('12-', null, '204')).toBeNull();
    expect(resolveApartmentAccount('-5', null, '204')).toBeNull();
    expect(resolveApartmentAccount('17AB', null, '204')).toBeNull();
    expect(resolveApartmentAccount('', null, '204')).toBeNull();
  });

  it('an explicit override wins; an override that is no symbol blocks instead of falling back', () => {
    expect(resolveApartmentAccount('17A', '204-00017A', '204')).toBe('204-00017A');
    expect(resolveApartmentAccount('17', '204-00017A', '204')).toBe('204-00017A');
    expect(resolveApartmentAccount('17', '17A', '204')).toBeNull();
  });
});

describe('composeApartmentAccount', () => {
  it('prefix + typed suffix, used exactly as typed', () => {
    expect(composeApartmentAccount('204', '17A')).toBe('204-17A');
    expect(composeApartmentAccount('204', '00017A')).toBe('204-00017A');
  });
  it('the whole symbol pasted in is tolerated', () => {
    expect(composeApartmentAccount('204', '204-00017A')).toBe('204-00017A');
  });
  it('empty or unusable suffix → null', () => {
    expect(composeApartmentAccount('204', '  ')).toBeNull();
    expect(composeApartmentAccount('204', '17 A')).toBeNull();
    expect(composeApartmentAccount('204', '-')).toBeNull();
  });
});

describe('letter guard', () => {
  it('lettered apartments are told from plain ones', () => {
    expect(isLetteredApartment('17A')).toBe(true);
    expect(isLetteredApartment('5b')).toBe(true);
    expect(isLetteredApartment('17')).toBe(false);
    expect(isLetteredApartment('17AB')).toBe(false);
    expect(isLetteredApartment('204-17A')).toBe(false);
  });

  it('a letter is read from the text only where it reads as an apartment', () => {
    expect(letteredApartmentInText('CZYNSZ TESTOWA 1/17a')).toBe('17A');
    expect(letteredApartmentInText('OPLATA LOK. 5b STYCZEN')).toBe('5B');
    expect(letteredApartmentInText('CZYNSZ ZA M-C VII/2026r.')).toBeNull();
    expect(letteredApartmentInText('CZYNSZ TESTOWA 1 M 17')).toBeNull();
    expect(letteredApartmentInText(null)).toBeNull();
  });

  it('needsExplicitAccount holds the 17-vs-17A mis-booking and doubtful answers', () => {
    expect(needsExplicitAccount('17A', null, '')).toBe(true);
    // The matcher said 17, the text says 17A: the letter was lost.
    expect(needsExplicitAccount('17', null, 'CZYNSZ TESTOWA 1/17A')).toBe(true);
    // A range from the AI looks like a symbol by shape alone.
    expect(needsExplicitAccount('12-14', null, '')).toBe(true);
    expect(needsExplicitAccount('17', null, 'CZYNSZ TESTOWA 1/17 ZA 07/2026')).toBe(false);
    expect(needsExplicitAccount('ZGN', null, '')).toBe(false);
    expect(needsExplicitAccount('', null, 'TESTOWA 1/17A')).toBe(false);
  });

  it('the M of "5/7M143" is the apartment marker, not a letter of the building number', () => {
    expect(needsExplicitAccount('143', null, 'testowa 5/7 m 143 KOWALSKI JAN 00-001 WARSZAWA UL TESTOWA 5/7M143')).toBe(false);
    expect(needsExplicitAccount('98', null, 'TESTOWA 5/7m.98 00-001 WARSZAWA')).toBe(false);
    expect(needsExplicitAccount('85', null, 'TESTOWA 5/7M 85')).toBe(false);
    expect(needsExplicitAccount('143', null, 'TESTOWA 5/7M14300-001 WARSZAWA')).toBe(false);
  });

  it('a real letter still holds the row, next to an M marker or without one', () => {
    // Apartment 17M read as 17, and as the number of the postal code behind it.
    expect(needsExplicitAccount('17', null, 'TESTOWA 5/17M 02-692 WARSZAWA')).toBe(true);
    expect(needsExplicitAccount('2', null, 'TESTOWA 5/17M 02-692 WARSZAWA')).toBe(true);
    // The number behind the M is another apartment than the recognized one.
    expect(needsExplicitAccount('14', null, 'TESTOWA 5/7M143')).toBe(true);
    expect(needsExplicitAccount('143', null, 'TESTOWA 5/7M143A')).toBe(true);
    expect(needsExplicitAccount('143', null, 'TESTOWA 5/7M143 LOK 17A')).toBe(true);
  });

  it('an explicit account answers the question', () => {
    expect(needsExplicitAccount('17', '204-00017A', 'CZYNSZ TESTOWA 1/17A')).toBe(false);
  });
});

describe('glue guard — address codes and glued text', () => {
  it('postal codes and dashed NIPs are taken out before reading the apartment', () => {
    // "M.202-620" is apartment 2 in 02-620, not apartment 202.
    expect(stripAddressCodes('TESTOWA 5 M.202-620 WARSZAWA')).toBe('TESTOWA 5 M.2  WARSZAWA');
    // A code outside Warsaw (NN-NNN) splits the same way: "M.8322-300" is apartment 83 in 22-300.
    expect(stripAddressCodes('TESTOWA 5 M.8322-300 KRASNYSTAW')).toBe('TESTOWA 5 M.83  KRASNYSTAW');
    // The NIP goes first, so its dashes do not form a false postal code.
    expect(stripAddressCodes('NIP 123-456-32-18 LOK 7')).toBe('NIP   LOK 7');
    expect(stripAddressCodes(null)).toBe('');
  });

  it('text glued to the number is reported, a clean end is not', () => {
    expect(apartmentGlueInText('CZYNSZ LOK.12WARSZAWA', '12')).toBe('WARSZAWA');
    expect(apartmentGlueInText('CZYNSZ LOK. 12, WARSZAWA', '12')).toBeNull();
    expect(apartmentGlueInText('TESTOWA 5 M.202-620 WARSZAWA', '2')).toBeNull();
  });

  it('a dash before a word ends the number; before a digit or a lone letter it does not', () => {
    expect(apartmentGlueInText('czynsz m37-grudzień', '37')).toBeNull();
    expect(apartmentGlueInText('CZYNSZ LOK. 37-ŻWIRKI', '37')).toBeNull();
    expect(apartmentGlueInText('CZYNSZ LOK. 12-14', '12')).toBe('-14');
    expect(apartmentGlueInText('CZYNSZ LOK. 17-A', '17')).toBe('-A');
    expect(apartmentGlueInText('CZYNSZ LOK. 17-A 11/2026', '17')).toBe('-A 11/2026');
    expect(apartmentGlueInText('CZYNSZ LOK. 37-', '37')).toBe('-');
  });

  it('the number must be the whole digit run, and absence is not evidence', () => {
    expect(apartmentGlueInText('CZYNSZ LOK. 25X', '2')).toBeNull();
    expect(apartmentGlueInText('TESTOWA 116 10', '10')).toBeNull();
    expect(apartmentGlueInText('LOK.12WARSZAWA', 'ZGN')).toBeNull();
  });
});

describe('split guard — a number cut in two by line wrapping', () => {
  it('"lok1 0" and "114/1 2" are reported', () => {
    expect(apartmentSplitInText('CZYNSZ LOK1 0 STYCZEN', '1')).toBe('0');
    expect(apartmentSplitInText('TESTOWA 114/1 2', '1')).toBe('2');
  });

  it('the "m" may be glued to the building number: "4m8 9"', () => {
    expect(apartmentSplitInText('UL TESTOWA 4m8 9', '8')).toBe('9');
    expect(apartmentSplitInText('UL TESTOWA 4m89', '89')).toBeNull();
    expect(apartmentSplitInText('UL TESTOWA 4m8 00-001 WARSZAWA', '8')).toBeNull();
  });

  it('a following date, amount or year is not a tail', () => {
    expect(apartmentSplitInText('M. 5 08.2026', '5')).toBeNull();
    expect(apartmentSplitInText('M 9 02-7 92 WARSZAWA', '9')).toBeNull();
    expect(apartmentSplitInText('LOKAL 3 150,00', '3')).toBeNull();
    expect(apartmentSplitInText('LOK 5 2026', '5')).toBeNull();
    expect(apartmentSplitInText('M. 5 7/2026', '5')).toBeNull();
  });

  it('a long reference after the number is not one number in two pieces', () => {
    expect(apartmentSplitInText('M. 12 260826109199', '12')).toBeNull();
  });

  it('a lettered apartment has no tail', () => {
    expect(apartmentSplitInText('LOK 1A 0', '1A')).toBeNull();
  });
});

describe('a number the AI returned that the text does not contain', () => {
  it('catches digits eaten from a glued postal code', () => {
    expect(apartmentMissingFromText('TESTOWA ANNA UL WZOROWA 4M602-646 WARSZAWA', '60')).toBe(true);
    expect(apartmentMissingFromText('TESTOWA ANNA UL WZOROWA 4M602-646 WARSZAWA', '6')).toBe(false);
  });

  it('catches a number that is not in the text, or only inside a longer one', () => {
    expect(apartmentMissingFromText('opłata za wrzesień 2026 lokal 49', '70')).toBe(true);
    expect(apartmentMissingFromText('opłata za wrzesień 2026 lokal 149', '49')).toBe(true);
  });

  it('is quiet on a number that stands in the text', () => {
    expect(apartmentMissingFromText('opłata za wrzesień 2026lokal 49', '49')).toBe(false);
    expect(apartmentMissingFromText('LOKAL 007', '7')).toBe(false);
    expect(apartmentMissingFromText('Wzorowa 5/17A', '17A')).toBe(false);
    expect(apartmentMissingFromText('Wzorowa 5/7', null)).toBe(false);
    expect(apartmentMissingFromText('ZGN Testowo', 'ZGN')).toBe(false);
  });
});

describe('date and amount guard — an AI answer that is a month, a date or a price', () => {
  it('catches a number that only ever heads a year, a date or decimals', () => {
    expect(apartmentIsDateOrAmount('TESTOWA 5 12/2026', '12')).toBe(true);
    expect(apartmentIsDateOrAmount('CZYNSZ M 11.2026', '11')).toBe(true);
    expect(apartmentIsDateOrAmount('CZYNSZ TESTOWA 5 11-2026', '11')).toBe(true);
    expect(apartmentIsDateOrAmount('TESTOWA 5 12.11.2026', '12')).toBe(true);
    expect(apartmentIsDateOrAmount('LOK 12,50 ZL', '12')).toBe(true);
    expect(apartmentIsDateOrAmount('CZYNSZ 01/2026', '1')).toBe(true);
  });

  it('is quiet when the number also stands on its own', () => {
    expect(apartmentIsDateOrAmount('LOK 12 ZA 12/2026', '12')).toBe(false);
    expect(apartmentIsDateOrAmount('TESTOWA 5/43 11/2026', '43')).toBe(false);
    expect(apartmentIsDateOrAmount('LOKAL 5, 11/2026', '5')).toBe(false);
    expect(apartmentIsDateOrAmount('IDENTYFIKATOR: 27/4', '27')).toBe(false);
    expect(apartmentIsDateOrAmount('CZYNSZ LOK 3', '7')).toBe(false);
    expect(apartmentIsDateOrAmount('CZYNSZ 11/2026', null)).toBe(false);
  });
});

describe('width guard', () => {
  it('four digits and more is no apartment anyone lives at', () => {
    expect(apartmentWidthImplausible('1000')).toBe(true);
    expect(apartmentWidthImplausible('20262')).toBe(true);
    expect(apartmentWidthImplausible('1000A')).toBe(true);
    expect(apartmentWidthImplausible('999')).toBe(false);
    expect(apartmentWidthImplausible('17A')).toBe(false);
    expect(apartmentWidthImplausible('ZGN')).toBe(false);
    expect(apartmentWidthImplausible(null)).toBe(false);
  });

  it('a held-back reading sits under any review threshold', () => {
    expect(HELD_BACK_CONFIDENCE).toBeLessThan(50);
  });
});

describe('cut guard — the apartment read off the end of a field the bank cut', () => {
  // PKO BP keeps 27 characters per ~32/~33: "…AL TESTOWA 103M43" arrives as "…103M4".
  const ADDRESS = 'XXXXXXXXX A AL TESTOWA 103M4';
  const TEXT = `OPLATA ZA MIESZKANIE TESTOWY JAN 00-001 WARSZAWA ${ADDRESS}`;

  it('the number at the very end of a cut field is held', () => {
    expect(apartmentAtCut([ADDRESS], TEXT, '4')).toBe(ADDRESS);
  });

  it('a lettered number at the cut is held, case-insensitively', () => {
    const field = 'UL TESTOWA 7 LOK 12a';
    expect(apartmentAtCut([field], `CZYNSZ ${field}`, '12A')).toBe(field);
  });

  it('a different number at the cut is no evidence about the apartment', () => {
    expect(apartmentAtCut([ADDRESS], TEXT, '7')).toBeNull();
    // "4" is only part of the digit run at the cut.
    expect(apartmentAtCut(['UL TESTOWA 7 LOK 14'], 'UL TESTOWA 7 LOK 14', '4')).toBeNull();
  });

  it('a cut field ending in a word or a postal code is not about the apartment', () => {
    expect(apartmentAtCut(['TESTOWY JAN 00-001 WARSZAW'], 'TESTOWY JAN 00-001 WARSZAW LOK 4', '4')).toBeNull();
  });

  it('the same apartment stated anywhere else settles it', () => {
    expect(apartmentAtCut([ADDRESS], `CZYNSZ LOK. 4 LISTOPAD ${ADDRESS}`, '4')).toBeNull();
    expect(apartmentAtCut([ADDRESS], `CZYNSZ TESTOWA 103/4 ${ADDRESS}`, '4')).toBeNull();
    expect(apartmentAtCut([ADDRESS], `CZYNSZ M. 4 ${ADDRESS}`, '4')).toBeNull();
  });

  it('a longer number stated elsewhere does not settle it', () => {
    expect(apartmentAtCut([ADDRESS], `CZYNSZ LOK 43 ${ADDRESS}`, '4')).toBe(ADDRESS);
  });

  it('a postal code glued to the stated number is split off first', () => {
    // "M.400-001" is apartment 4 in 00-001, as the glue guard reads it.
    expect(apartmentAtCut([ADDRESS], `TESTOWA 5 M.400-001 WARSZAWA ${ADDRESS}`, '4')).toBeNull();
    // "/40-001" is a postal code, not apartment 4.
    expect(apartmentAtCut([ADDRESS], `TESTOWA 5/40-001 WARSZAWA ${ADDRESS}`, '4')).toBe(ADDRESS);
  });

  it('a field re-spaced in the text is still found', () => {
    expect(apartmentAtCut(['A AL TESTOWA  103M4'], 'TESTOWY JAN A AL TESTOWA 103M4', '4')).toBe(
      'A AL TESTOWA  103M4'
    );
  });

  it('a field missing from the text holds the row — nothing can corroborate it', () => {
    expect(apartmentAtCut([ADDRESS], 'CZYNSZ LOK 4', '4')).toBe(ADDRESS);
  });

  it('no cut fields, no number or a non-number apartment is never held', () => {
    expect(apartmentAtCut([], TEXT, '4')).toBeNull();
    expect(apartmentAtCut(undefined, TEXT, '4')).toBeNull();
    expect(apartmentAtCut([ADDRESS], TEXT, null)).toBeNull();
    expect(apartmentAtCut([ADDRESS], TEXT, 'ZGN')).toBeNull();
    expect(apartmentAtCut([ADDRESS], TEXT, '12-14')).toBeNull();
  });
});
