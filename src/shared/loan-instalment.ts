/**
 * Loan operations whose title states how the instalment splits ("KAPITAŁ: 0,00
 * ODSETKI: 4520,73 ODSETKI SKAPIT.: 0,00 ODSETKI KARNE: 0,00", PKO BP).
 *
 * The bank books capital and interest as two operations, each with the split in the
 * title, so a title is unambiguous exactly when one of the two is the whole amount
 * and everything else is zero. Anything else — both parts in one operation, penalty
 * or capitalised interest, a sum that is not the amount — is left for the user.
 */

import { phraseNeedle } from './apartment-mapping';
import type { Kontrahent } from './types';

export type LoanPart = 'capital' | 'interest';

const AMOUNT = String.raw`\s*:?\s*(\d[\d ]*[.,]\d{2})`;
// The bank glues the fields together ("0,00ODSETKI: 4520,73ODSETKI SKAPIT.: 0,00").
const CAPITAL = new RegExp(`kapital${AMOUNT}`);
const INTEREST = new RegExp(`odsetki${AMOUNT}`);
const OTHER_INTEREST = new RegExp(String.raw`odsetki\s*(?:skapit|karne|umowne|przeterm)[a-z]*\.?${AMOUNT}`, 'g');

/** Amounts in grosze, so that sums compare exactly. */
const grosze = (raw: string): number => Math.round(Number(raw.replace(/ /g, '').replace(',', '.')) * 100);

/** Which part of a loan instalment this operation is, or null when the title does not settle it. */
export function loanPartOf(text: string, amount: number): LoanPart | null {
  const needle = phraseNeedle(text);
  const capital = CAPITAL.exec(needle);
  const interest = INTEREST.exec(needle);
  if (!capital || !interest) return null;
  if ([...needle.matchAll(OTHER_INTEREST)].some((match) => grosze(match[1]) !== 0)) return null;

  const total = Math.round(Math.abs(amount) * 100);
  const parts = { capital: grosze(capital[1]), interest: grosze(interest[1]) };
  if (total === 0) return null;
  if (parts.capital === total && parts.interest === 0) return 'capital';
  if (parts.interest === total && parts.capital === 0) return 'interest';
  return null;
}

/**
 * The contractor loan interest is booked to: the entry named "Odsetki od kredytu…".
 * With entries for a second loan ("… I", "… II") the title does not say which loan it
 * is, so the first one is only a suggestion (`certain` false) for the user to accept.
 */
export function loanInterestContractor(contractors: ReadonlyArray<Kontrahent>): { contractor: Kontrahent; certain: boolean } | null {
  const named = contractors.filter((contractor) =>
    [contractor.nazwa, ...(contractor.alternativeNames ?? [])].some((name) => /^odsetki od kredytu\b/.test(phraseNeedle(name))),
  );
  if (named.length === 0) return null;
  // "…kredytu" before "…kredytu I" before "…kredytu II".
  const [contractor] = [...named].sort((a, b) => a.nazwa.trim().length - b.nazwa.trim().length || a.id - b.id);
  return { contractor, certain: new Set(named.map((entry) => entry.kontoKontrahenta.trim())).size === 1 };
}
