import { describe, it, expect } from 'vitest';
import {
  ELIXIR_TEXT_CAPACITY,
  cutAtCapacity,
  cutLines,
  cutStream,
  cutStreamAtCapacity,
  fillsWidth,
  mt940RawSubfields,
} from './field-cut';

describe('fillsWidth — filled to the last character, with no space there', () => {
  it('a field of exactly its width ending in a token is full', () => {
    expect(fillsWidth('A AL TESTOWA 103M4'.padStart(27, 'X'), 27)).toBe(true);
  });

  it('a field ending in a space was cut between tokens, not inside one', () => {
    expect(fillsWidth('AL TESTOWA 103 '.padStart(27, 'X'), 27)).toBe(false);
  });

  it('a shorter field is not full', () => {
    expect(fillsWidth('AL TESTOWA 103M4', 27)).toBe(false);
  });

  it('line breaks do not count towards the width', () => {
    expect(fillsWidth(`${'X'.repeat(26)}\r\n`, 27)).toBe(false);
    expect(fillsWidth(`${'X'.repeat(27)}\r\n`, 27)).toBe(true);
  });

  it('an absent field is not full', () => {
    expect(fillsWidth(undefined, 27)).toBe(false);
    expect(fillsWidth(null, 27)).toBe(false);
  });
});

describe('cutAtCapacity', () => {
  it('reports the field trimmed when it fills its capacity', () => {
    expect(cutAtCapacity(`  ${'Y'.repeat(52)}`, 54)).toEqual(['Y'.repeat(52)]);
  });

  it('reports nothing when it does not', () => {
    expect(cutAtCapacity('JAN TESTOWY UL TESTOWA 1/4', 54)).toEqual([]);
  });
});

describe('cutStream — a re-chunked stream loses text only past its last slot', () => {
  const full = 'TESTOWY JAN 00-001 WARSZAWA'; // 27
  it('a full last slot is cut', () => {
    expect(cutStream(['ANYTHING', 'A AL TESTOWA 103M4'.padStart(27, 'Z')], 27)).toEqual([
      'A AL TESTOWA 103M4'.padStart(27, 'Z'),
    ]);
  });

  it('a full slot followed by another is not — the next slot carries the rest', () => {
    expect(cutStream([full, 'AL TESTOWA 103M43'], 27)).toEqual([]);
  });

  it('a missing last slot means nothing was cut', () => {
    expect(cutStream([full, undefined], 27)).toEqual([]);
  });

  it('a last slot too short to look up comes with the slots before it, joined as the parser joins them', () => {
    const title = ['CZYNSZ ZA LUTY WSPOLNOTA  ', 'MIESZKANIOWA UL TESTOWA 1 ', 'LOKA', 'L 43'.padEnd(5, '7')];
    // 'L 437' fills the 5-character slot; the tail takes the slots before it until 16 characters.
    expect(cutStream(title, 5, 16)).toEqual(['MIESZKANIOWA UL TESTOWA 1LOKAL 437']);
    expect(cutStream(title, 5)).toEqual(['L 437']);
    expect(cutStream([...title.slice(0, 3), 'L 4'], 5, 16)).toEqual([]);
  });
});

describe('cutStreamAtCapacity — a stream that reached the sender’s total', () => {
  it('reports the last non-empty slot when the total reaches the capacity', () => {
    const slots = ['A'.repeat(35), 'B'.repeat(35), 'C'.repeat(35), `${'D'.repeat(31)}M4/5`, '', undefined];
    expect(cutStreamAtCapacity(slots, ELIXIR_TEXT_CAPACITY)).toEqual([`${'D'.repeat(31)}M4/5`]);
  });

  it('reports nothing below the capacity', () => {
    expect(cutStreamAtCapacity(['A'.repeat(35), 'CZYNSZ LOK 4'], ELIXIR_TEXT_CAPACITY)).toEqual([]);
  });

  it('reports nothing when the stream ends in a space', () => {
    const slots = ['A'.repeat(35), 'B'.repeat(35), 'C'.repeat(35), `${'D'.repeat(34)} `];
    expect(cutStreamAtCapacity(slots, ELIXIR_TEXT_CAPACITY)).toEqual([]);
  });

  it('an empty stream is not cut', () => {
    expect(cutStreamAtCapacity([], ELIXIR_TEXT_CAPACITY)).toEqual([]);
  });
});

describe('cutLines — a line-kept field loses text where a full line has no next line', () => {
  const line35 = 'UL. TESTOWA 12 M. 4'.padStart(35, 'Q');

  it('a full last line is cut', () => {
    expect(cutLines(['JAN TESTOWY', line35], 35)).toEqual([line35]);
  });

  it('a full line followed by another is not', () => {
    expect(cutLines([line35, '00-001 WARSZAWA'], 35)).toEqual([]);
  });

  it('a full line followed by an empty one is cut', () => {
    expect(cutLines([line35, '   ', 'X'], 35)).toEqual([line35]);
  });

  it('takes a width per line, the last width for the lines past the list', () => {
    const short = 'TESTOWA 12/4'.padStart(27, 'R');
    expect(cutLines(['A', 'B', short], [35, 27])).toEqual([short]);
    expect(cutLines([short], [35])).toEqual([]);
  });
});

describe('mt940RawSubfields', () => {
  it('splits on the separator before two digits and keeps the raw values', () => {
    const fields = mt940RawSubfields('020~00TEST~20CZYNSZ ~32JAN TESTOWY~33UL TESTOWA 1', '~');
    expect(fields.get('20')).toBe('CZYNSZ ');
    expect(fields.get('32')).toBe('JAN TESTOWY');
    expect(fields.get('33')).toBe('UL TESTOWA 1');
  });

  it('joins wrapped lines before splitting', () => {
    const fields = mt940RawSubfields('020~20CZYNSZ ZA\r\n LISTOPAD~32JAN', '~');
    expect(fields.get('20')).toBe('CZYNSZ ZA LISTOPAD');
  });

  it('concatenates a repeated tag', () => {
    const fields = mt940RawSubfields('<20ABC<20DEF', '<');
    expect(fields.get('20')).toBe('ABCDEF');
  });

  it('does not split on a separator not followed by two digits', () => {
    const fields = mt940RawSubfields('~20A~B 1~322', '~');
    expect(fields.get('20')).toBe('A~B 1');
    expect(fields.get('32')).toBe('2');
  });
});
