import { describe, expect, it } from 'vitest';
import {
  ASYSTENT_MODELE,
  DOMYSLNY_LIMIT_USD,
  kosztZapytania,
  miesiacKlucz,
  normalizujLimit,
  poczatekMiesiaca,
  resolveAsystentModel,
} from './modele';

const haiku = resolveAsystentModel('claude-haiku-5-5');
const sonnet = resolveAsystentModel('claude-sonnet-5-5');

describe('resolveAsystentModel', () => {
  it('falls back to Haiku for anything unknown', () => {
    expect(resolveAsystentModel('claude-opus-5-5').id).toBe('claude-haiku-5-5');
    expect(resolveAsystentModel(undefined).id).toBe('claude-haiku-5-5');
    expect(ASYSTENT_MODELE.map((m) => m.id)).toEqual(['claude-haiku-5-5', 'claude-sonnet-5-5']);
  });
});

describe('kosztZapytania', () => {
  it('bills each kind of token at its own price', () => {
    const usage = { input_tokens: 1000, output_tokens: 500, cache_read_input_tokens: 20_000, cache_creation_input_tokens: 4000 };
    // Haiku: 1000×0.10 + 500×0.50 + 20000×0.01 + 4000×0.125 = 100 + 250 + 200 + 500 = 1050 per million
    expect(kosztZapytania(haiku, usage)).toBeCloseTo(0.00105, 8);
    // Sonnet: 1000×2 + 500×10 + 20000×0.1 + 4000×2.5 = 2000 + 5000 + 2000 + 10000
    expect(kosztZapytania(sonnet, usage)).toBeCloseTo(0.019, 8);
  });

  it('bills a Haiku request above 100K prompt tokens wholly at the long-context price', () => {
    const krotko = kosztZapytania(haiku, { input_tokens: 100_000, output_tokens: 1000 });
    const dlugo = kosztZapytania(haiku, { input_tokens: 100_001, output_tokens: 1000 });
    expect(krotko).toBeCloseTo((100_000 * 0.1 + 1000 * 0.5) / 1e6, 10);
    expect(dlugo).toBeCloseTo((100_001 * 0.5 + 1000 * 2.5) / 1e6, 10);
  });

  it('treats missing counts as zero', () => {
    expect(kosztZapytania(haiku, {})).toBe(0);
    expect(kosztZapytania(haiku, { input_tokens: null, output_tokens: 10 })).toBeCloseTo(0.000005, 10);
  });
});

describe('normalizujLimit', () => {
  it('keeps a sensible limit to the cent and defaults anything else', () => {
    expect(normalizujLimit(35.555)).toBe(35.56);
    expect(normalizujLimit('12,5')).toBe(12.5);
    expect(normalizujLimit(0)).toBe(0);
    expect(normalizujLimit(-1)).toBe(DOMYSLNY_LIMIT_USD);
    expect(normalizujLimit('abc')).toBe(DOMYSLNY_LIMIT_USD);
    expect(normalizujLimit(undefined)).toBe(DOMYSLNY_LIMIT_USD);
  });
});

describe('the month', () => {
  it('starts on the 1st at midnight, local time', () => {
    const now = new Date(2026, 11, 18, 13, 45);
    expect(poczatekMiesiaca(now)).toEqual(new Date(2026, 11, 1, 0, 0, 0, 0));
    expect(miesiacKlucz(now)).toBe('2026-12');
    expect(miesiacKlucz(new Date(2027, 0, 1, 0, 0, 1))).toBe('2027-01');
  });
});
