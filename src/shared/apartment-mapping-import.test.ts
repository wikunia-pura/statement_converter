import { describe, it, expect } from 'vitest';
import {
  checkImportedMappings,
  describeMappingImportDoubt,
  describeMappingImportProblem,
  isMappingLine,
} from './apartment-mapping-import';
import { formatApartmentMappingLine } from './apartment-mapping';
import type { ApartmentMapping } from './types';

const lines = (...texts: string[]) => texts.map((text, i) => ({ lineNumber: i + 1, text }));

describe('checkImportedMappings — rules read from an address-book file', () => {
  it('takes correct rules, several apartments and a trailing CR included', () => {
    const check = checkImportedMappings(
      lines(
        '  MAP: JAN TESTOWY => 17',
        '  MAP: ANNA TESTOWA => 17A | KONTO: 204-00017A\r',
        '  MAP: EWA TESTOWA => 3; 5=204-000005 | notatka',
      ),
      [],
    );
    expect(check.problems).toEqual([]);
    expect(check.doubts).toEqual([]);
    expect(check.mappings?.map((m) => m.apartmentNumber)).toEqual(['17', '17A', '3']);
  });

  it('holds back every rule of the address when one line cannot be read', () => {
    const check = checkImportedMappings(lines('  MAP: JAN TESTOWY => 17', '  MAP: ANNA TESTOWA 18'), []);
    expect(check.mappings).toBeNull();
    expect(check.problems).toEqual([{ kind: 'unreadable', lineNumber: 2, text: 'MAP: ANNA TESTOWA 18' }]);
  });

  it('refuses a lettered apartment without an account, also as a further apartment', () => {
    const check = checkImportedMappings(lines('  MAP: JAN TESTOWY => 17A', '  MAP: ANNA TESTOWA => 3; 5B'), []);
    expect(check.mappings).toBeNull();
    expect(check.problems).toEqual([
      { kind: 'lettered-without-account', lineNumber: 1, apartment: '17A' },
      { kind: 'lettered-without-account', lineNumber: 2, apartment: '5B' },
    ]);
  });

  it('refuses a payer no rule may be built on, unless the rule is stored already', () => {
    const line = '  MAP: URZĄD DZIELNICY MOKOTÓW => 17';
    const check = checkImportedMappings(lines(line), []);
    expect(check.mappings).toBeNull();
    expect(check.problems).toEqual([{ kind: 'refused-payer', lineNumber: 1, name: 'Urząd dzielnicy' }]);
    const stored = { id: 'r', matchText: 'URZĄD DZIELNICY MOKOTÓW', apartmentNumber: '17' };
    expect(checkImportedMappings(lines(line), [stored]).problems).toEqual([]);
  });

  it('refuses an account that is not a symbol instead of dropping it, and reports it once', () => {
    const check = checkImportedMappings(lines('  MAP: JAN TESTOWY => 17 | KONTO: 204000017', '  MAP: ANNA TESTOWA => 5B | KONTO: 5B'), []);
    expect(check.mappings).toBeNull();
    expect(check.problems).toEqual([
      { kind: 'invalid-account', lineNumber: 1, apartment: '17', account: '204000017' },
      { kind: 'invalid-account', lineNumber: 2, apartment: '5B', account: '5B' },
    ]);
  });

  it('imports an account of an unusual width but reports it', () => {
    const check = checkImportedMappings(lines('  MAP: JAN TESTOWY => 9 | KONTO: 204-0090004'), []);
    expect(check.mappings).toHaveLength(1);
    expect(check.doubts).toEqual([{ lineNumber: 1, apartment: '9', account: '204-0090004', width: 7, expected: [6] }]);
  });

  it('accepts a width the stored rules already use', () => {
    const stored: ApartmentMapping[] = [{ id: 'a', matchText: 'EWA TESTOWA', apartmentNumber: '3', kontoLokalu: '204-0000003' }];
    expect(checkImportedMappings(lines('  MAP: JAN TESTOWY => 9 | KONTO: 204-0000009'), stored).doubts).toEqual([]);
  });

  it('does not question a rule that is already stored just as it is', () => {
    const stored: ApartmentMapping[] = [{ id: 'a', matchText: 'JAN TESTOWY', apartmentNumber: '17A' }];
    const check = checkImportedMappings(lines(`  ${formatApartmentMappingLine(stored[0])}`), stored);
    expect(check.problems).toEqual([]);
    expect(check.mappings).toHaveLength(1);
  });

  it('recognizes a rule line written carelessly, so it is reported and not taken for an address', () => {
    expect(isMappingLine('  map: JAN => 17')).toBe(true);
    expect(isMappingLine('MAP : JAN => 17')).toBe(true);
    expect(isMappingLine('Mapowa 5')).toBe(false);
    expect(checkImportedMappings(lines('MAP : JAN TESTOWY => 17'), []).problems).toHaveLength(1);
  });

  it('describes what to correct with the line number', () => {
    const { problems } = checkImportedMappings(lines('  MAP: JAN TESTOWY => 17A'), []);
    expect(describeMappingImportProblem(problems[0])).toBe('wiersz 1: lokal 17A ma literę, więc reguła musi podać konto lokalu');
    const { doubts } = checkImportedMappings(lines('  MAP: JAN TESTOWY => 9 | KONTO: 204-0090004'), []);
    expect(describeMappingImportDoubt(doubts[0])).toContain('204-0090004');
  });
});
