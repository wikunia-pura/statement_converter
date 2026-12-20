/**
 * The Claude models the person can pick in Settings. One choice drives every
 * Claude call in the app — contractor matching during conversion, reading the
 * scanned PDFs in "Podsumowanie zaliczek" (re-asks included), the CIT
 * classification and the Zebrania helpers. Two exceptions run on their own
 * model: the assistant (its own setting) and the mail triage in Poczta, pinned
 * to Haiku (`POCZTA_AI_MODEL`, main/poczta/pocztaAi.ts).
 *
 * The two models differ in more than price, and the call sites must not have to
 * know which one is selected — so every per-model difference lives here.
 */

export interface AiModel {
  id: string;
  label: string;
  /**
   * Thinks unless told otherwise (adaptive thinking on by default): its reply may
   * open with `thinking` blocks, and those thinking tokens count against
   * `max_tokens`. Such a model also rejects any `temperature` other than 1 with an
   * HTTP 400 — with thinking switched off too, so the sampling cannot be pinned.
   */
  adaptiveThinking: boolean;
  /**
   * How hard an adaptive model thinks (`output_config.effort`). Haiku 5.5 runs at
   * `medium`, measured 2026-12-17 on real PKO MT940 income batches of 20: low
   * ~26 s, medium ~31 s, high ~45–53 s a batch, with the same apartment numbers
   * except a rare case where every level wavered between runs (and a wrong read
   * stayed at 50% confidence, below auto-approve). High doubled the wait for no
   * measurable gain. Sonnet 5.5 runs at `medium` too; it barely thinks there.
   */
  effort?: 'low' | 'medium' | 'high';
}

export const AI_MODELS: readonly AiModel[] = [
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5', adaptiveThinking: true, effort: 'medium' },
  // Sonnet 5.5 rejects `temperature` like Haiku 5.5 does, so it is adaptive too.
  { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', adaptiveThinking: true, effort: 'medium' },
];

/** Models a stored setting may still name, mapped to the model that replaced them. */
const REPLACED_MODELS: Readonly<Record<string, string>> = {
  'claude-sonnet-4-6': 'claude-sonnet-5-5',
};

/** Applies to installs that predate the setting, too: an absent value reads as this. */
export const DEFAULT_AI_MODEL = 'claude-haiku-5-5';

/**
 * The stored setting as a model id this build can call. Anything else — absent,
 * or an id from another build carried in by a restored backup — falls back to
 * the default rather than pinning a model the API no longer serves.
 */
export function resolveAiModel(value: unknown): string {
  if (typeof value === 'string' && REPLACED_MODELS[value]) return REPLACED_MODELS[value];
  return AI_MODELS.some((m) => m.id === value) ? (value as string) : DEFAULT_AI_MODEL;
}

function isAdaptive(model: string): boolean {
  return AI_MODELS.find((m) => m.id === model)?.adaptiveThinking === true;
}

function effortOf(model: string): 'low' | 'medium' | 'high' {
  return AI_MODELS.find((m) => m.id === model)?.effort ?? 'low';
}

/**
 * Request fields per model. An adaptive model gets its own effort (`AiModel.effort`)
 * since it would reject `temperature`. `deterministic` asks for `temperature: 0`
 * from the models that still take it. Models outside `AI_MODELS` (the escalation
 * model) get only that, exactly as before.
 *
 * Thinking stays on for the matching calls too. Switching it off on Haiku 5.5 was
 * measured on the ERSTE test statements and rejected: it raised the model's
 * confidence in wrong readings as much as in right ones, and pushed a date read
 * as an apartment number ("MIESZKANIE 28 052026" → 28) over the auto-approve
 * threshold, where thinking held it for review.
 *
 * SDK v0.32 does not type `output_config`, so the result is spread in untyped.
 */
export function modelRequestFields(
  model: string,
  { deterministic = false }: { deterministic?: boolean } = {},
): Record<string, unknown> {
  if (isAdaptive(model)) return { output_config: { effort: effortOf(model) } };
  return deterministic ? { temperature: 0 } : {};
}

/**
 * `max_tokens` sized for the answer alone, widened for an adaptive model: its
 * thinking draws on the same ceiling, and its tokenizer counts the same text as
 * roughly 30% more tokens. Higher effort thinks longer (a batch of 20 incomes on
 * Haiku 5.5: ~2.5k thinking tokens at low, ~3.4k at medium, up to ~8k at high), so
 * it gets more room — a reply cut at `max_tokens` loses its answer. The ceiling is not billed — only
 * what is generated — so the headroom costs nothing unless it is used.
 */
const THINKING_HEADROOM = { low: 4000, medium: 8000, high: 16000 } as const;

export function maxTokensFor(model: string, answerTokens: number): number {
  return isAdaptive(model) ? Math.ceil(answerTokens * 1.3) + THINKING_HEADROOM[effortOf(model)] : answerTokens;
}
