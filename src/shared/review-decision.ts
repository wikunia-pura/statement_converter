/**
 * What the review screen sends for an incoming payment whose apartment rule was
 * saved while the review was open.
 *
 * The main process holds each payment as it was read when the conversion ran. A
 * rule saved later is not part of that reading, so a bare 'accept' on such a row
 * books what was held — nothing at all, when the apartment came only from the new
 * rule. The row therefore has to say where it goes, every time it is accepted:
 * on saving the rule and on "Akceptuj" clicked afterwards (or after a rejection).
 */

import { ApartmentMappingTarget, ReviewDecision, TransactionForReview } from './types';

/** Books the row onto the one apartment its new rule names. */
export function savedRuleDecision(index: number, target: ApartmentMappingTarget): ReviewDecision {
  return target.kontoLokalu
    ? { index, action: 'manual', manualApartmentAccount: target.kontoLokalu }
    : { index, action: 'manual', manualApartmentNumber: target.apartmentNumber };
}

/** The decision behind "Akceptuj" on this row, as the card shows it. */
export function acceptDecision(trn: Pick<TransactionForReview, 'index' | 'extracted' | 'ruleSavedInReview'>): ReviewDecision {
  const { apartmentNumber, accountOverride } = trn.extracted;
  if (trn.ruleSavedInReview && apartmentNumber) {
    return savedRuleDecision(trn.index, { apartmentNumber, kontoLokalu: accountOverride ?? undefined });
  }
  return { index: trn.index, action: 'accept' };
}

/**
 * True when the row stands accepted: by "Akceptuj", or by the rule saved on it. An
 * apartment typed over the rule is the user's own answer, not an acceptance.
 */
export function isAcceptance(
  trn: Pick<TransactionForReview, 'index' | 'extracted' | 'ruleSavedInReview'>,
  decision: ReviewDecision | undefined,
): boolean {
  if (!decision) return false;
  if (decision.action === 'accept') return true;
  const accepted = acceptDecision(trn);
  return accepted.action === 'manual'
    && decision.action === 'manual'
    && decision.manualApartmentAccount === accepted.manualApartmentAccount
    && decision.manualApartmentNumber === accepted.manualApartmentNumber
    && decision.manualRemainingIncomeId === undefined;
}
