import { describe, expect, it } from 'vitest';
import { obrazKropki, obrazZKropka } from './lampkaObraz';

/** One pixel as BGRA. */
const piksel = (b: Buffer, bok: number, x: number, y: number) => [...b.subarray((y * bok + x) * 4, (y * bok + x) * 4 + 4)];
const CZERWONY = [0x37, 0x2f, 0xc6, 0xff];

describe('lampkaObraz', () => {
  it('draws a red dot on a transparent square', () => {
    const kropka = obrazKropki(32);
    expect(kropka).toHaveLength(32 * 32 * 4);
    expect(piksel(kropka, 32, 16, 16)).toEqual(CZERWONY);
    expect(piksel(kropka, 32, 0, 0)).toEqual([0, 0, 0, 0]);
  });

  it('puts the dot in the bottom-right corner of a copy of the icon', () => {
    const ikona = Buffer.alloc(32 * 32 * 4, 0x80);
    const zKropka = obrazZKropka(ikona, 32);
    expect(piksel(zKropka, 32, 23, 23)).toEqual(CZERWONY);
    expect(piksel(zKropka, 32, 4, 4)).toEqual([0x80, 0x80, 0x80, 0x80]);
    expect(ikona.every((bajt) => bajt === 0x80)).toBe(true);
  });
});
