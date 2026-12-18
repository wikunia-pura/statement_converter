import { describe, expect, it } from 'vitest';
import { MAX_ZDJEC, MAX_ZDJECIE_ZNAKOW, znacznikZdjec, zdjeciaZ } from './typy';

describe('zdjeciaZ', () => {
  it('keeps real images and drops everything else', () => {
    const dobre = { mime: 'image/png', dane: 'QUJDRA==' };
    const wynik = zdjeciaZ([
      dobre,
      { mime: 'application/pdf', dane: 'QUJD' },
      { mime: 'image/png', dane: 'nie base64!' },
      { mime: 'image/png', dane: '' },
      { mime: 'image/png', dane: 'A'.repeat(MAX_ZDJECIE_ZNAKOW + 1) },
      null,
    ]);
    expect(wynik).toEqual([dobre]);
  });

  it('takes no more than the limit and nothing from a non-list', () => {
    const wiele = Array.from({ length: MAX_ZDJEC + 3 }, () => ({ mime: 'image/jpeg', dane: 'QUJD' }));
    expect(zdjeciaZ(wiele)).toHaveLength(MAX_ZDJEC);
    expect(zdjeciaZ('x')).toEqual([]);
    expect(zdjeciaZ(undefined)).toEqual([]);
  });

  it('notes how many photos were there', () => {
    expect(znacznikZdjec(1)).toContain('zdjęcie');
    expect(znacznikZdjec(3)).toContain('3');
  });
});
