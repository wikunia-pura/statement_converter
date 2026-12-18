/**
 * The models the AI assistant can run on, and what an answer costs.
 *
 * The assistant has its own model setting, apart from the one every other AI
 * call reads (shared/ai-models.ts): conversion matching, CIT and the zaliczki
 * OCR stay on theirs, and the office may answer questions on a stronger model
 * without making every conversion slower and dearer.
 *
 * Effort was measured on 25 office questions (2026-12-16, a judge with the
 * knowledge base and a list of facts per question): Haiku 5.5 at `high` 22/25
 * with no invented behaviour, at `medium` 20/25 with three, at `max` it spent the
 * whole thinking budget on 9 questions and returned no text; Sonnet 5.5 at
 * `medium` 24/25.
 */

export interface AsystentModel {
  id: string;
  label: string;
  effort: 'low' | 'medium' | 'high';
  /** USD per million tokens: base input, output, a cache read, a 5-minute cache write. */
  cena: { input: number; output: number; cacheRead: number; cacheWrite: number };
  /**
   * Above this many prompt tokens (input + cache read + cache write of ONE
   * request) the whole request is billed at `cenaPowyzej`. Haiku 5.5 only.
   */
  progDlugiegoKontekstu?: number;
  cenaPowyzej?: { input: number; output: number; cacheRead: number; cacheWrite: number };
}

/** Prices from the Claude API reference (2026-11): cache read 0.1× input on Haiku, 0.05× on Sonnet 5.5; a 5-minute write 1.25×. */
export const ASYSTENT_MODELE: readonly AsystentModel[] = [
  {
    id: 'claude-haiku-5-5',
    label: 'Haiku 5.5',
    effort: 'high',
    cena: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
    progDlugiegoKontekstu: 100_000,
    cenaPowyzej: { input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite: 0.625 },
  },
  {
    id: 'claude-sonnet-5-5',
    label: 'Sonnet 5.5',
    effort: 'medium',
    cena: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  },
];

export const DOMYSLNY_MODEL_ASYSTENTA = 'claude-haiku-5-5';

/** The stored setting as a model this build can call; anything else is the default. */
export function resolveAsystentModel(value: unknown): AsystentModel {
  return ASYSTENT_MODELE.find((m) => m.id === value) ?? ASYSTENT_MODELE.find((m) => m.id === DOMYSLNY_MODEL_ASYSTENTA)!;
}

/** The `usage` of one API response, as far as the bill goes. */
export interface ZuzycieTokenow {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
}

/** What one API request cost, in USD. */
export function kosztZapytania(model: AsystentModel, usage: ZuzycieTokenow): number {
  const input = usage.input_tokens ?? 0;
  const output = usage.output_tokens ?? 0;
  const read = usage.cache_read_input_tokens ?? 0;
  const write = usage.cache_creation_input_tokens ?? 0;
  const prompt = input + read + write;
  const cena =
    model.progDlugiegoKontekstu && model.cenaPowyzej && prompt > model.progDlugiegoKontekstu
      ? model.cenaPowyzej
      : model.cena;
  return (input * cena.input + output * cena.output + read * cena.cacheRead + write * cena.cacheWrite) / 1_000_000;
}

/** The monthly limit the office starts with, until someone sets another in Administracja. */
export const DOMYSLNY_LIMIT_USD = 20;

/** A limit as stored or typed: a non-negative number of dollars, two decimals; anything else is the default. */
export function normalizujLimit(value: unknown): number {
  const n = typeof value === 'string' ? Number(value.replace(',', '.')) : Number(value);
  if (!Number.isFinite(n) || n < 0) return DOMYSLNY_LIMIT_USD;
  return Math.round(n * 100) / 100;
}

/**
 * The first moment of the calendar month `now` falls in, on this computer's
 * clock (the office is in one time zone) — the limit counts from here.
 */
export function poczatekMiesiaca(now: Date = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
}

/** `YYYY-MM` of a moment, on this computer's clock. */
export function miesiacKlucz(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}
