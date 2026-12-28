/**
 * The accounting symbol an invoice transfer carries in its title.
 *
 * Payments made from the office's accounting program quote the supplier's account in
 * it, without the dash: "20100026" is 201-00026. When the contractor found by name
 * has another account, one of the two is wrong — and a row booked on the name alone
 * would be wrong without anybody seeing it.
 *
 * Only a number that is exactly some contractor's account counts: eight digits in a
 * title are more often a date or an invoice number. Nine-digit accounts never appear
 * whole (the program cuts them), so they are not looked for.
 */

import type { Kontrahent } from './types';

/** "201-00026" → "20100026"; null for an account whose code is not the eight digits a title carries. */
function codeOf(account: string): string | null {
  return /^\d{3}-\d{5}$/.test(account.trim()) ? account.trim().replace('-', '') : null;
}

/** "20260315" and "15032026" are dates first. */
function looksLikeDate(code: string): boolean {
  const valid = (year: string, month: string, day: string) =>
    /^20[2-4]\d$/.test(year) && Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31;
  return (
    valid(code.slice(0, 4), code.slice(4, 6), code.slice(6))
    || valid(code.slice(4), code.slice(2, 4), code.slice(0, 2))
  );
}

/** Every contractor account that can stand in a title, by its code. */
export function titleAccountIndex(contractors: ReadonlyArray<Kontrahent>): ReadonlyMap<string, Kontrahent> {
  const index = new Map<string, Kontrahent>();
  for (const contractor of contractors) {
    const code = codeOf(contractor.kontoKontrahenta);
    if (code && !index.has(code)) index.set(code, contractor);
  }
  return index;
}

/**
 * The contractor whose account the title quotes; null when it quotes none, or two
 * different ones. Some formats join a title's lines with nothing between them, so it is
 * read both ways: joined (a code split between two lines) and line by line (a code that
 * starts right after a line ending in a digit).
 */
export function contractorFromTitle(
  { descBase, descBaseParts }: { descBase?: string; descBaseParts?: string[] },
  index: ReadonlyMap<string, Kontrahent>,
): Kontrahent | null {
  const found = new Map<string, Kontrahent>();
  const text = [descBase ?? '', ...(descBaseParts ?? [])].join('\n');
  for (const [code] of text.matchAll(/(?<!\d)\d{8}(?!\d)/g)) {
    const contractor = looksLikeDate(code) ? undefined : index.get(code);
    if (contractor) found.set(code, contractor);
  }
  return found.size === 1 ? [...found.values()][0] : null;
}
