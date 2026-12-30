/**
 * Coming back to a minimized review: what the user changed elsewhere meanwhile
 * must not be booked the old way. A row carries what the conversion read — a
 * contractor with its account, an apartment from a rule — so both are compared
 * with the database again: a corrected account is taken over, and a row whose
 * rule is gone or changed shows what the rules say now and is decided again.
 */
import type { MatchedContractor } from './ai-types';
import type { BaseExtractedData } from './base-converter';
import type { ApartmentMapping, Kontrahent, TransactionForReview } from './types';
import { INVALID_ACCOUNT_WARNING, isAccountSymbol, isLetteredApartment } from './apartment-account';
import { mappingPhrases, mappingTargets, normalizeRecognizedApartment, phraseOccursIn, ruleFingerprint } from './apartment-mapping';

/** The part of a processed row that says where it is booked; BaseProcessedTransaction fits it. */
interface BookedRow {
  transactionType: 'income' | 'expense';
  status: string;
  matchedContractor?: MatchedContractor;
  extracted: Pick<
    BaseExtractedData,
    | 'apartmentNumber' | 'fullAddress' | 'tenantName' | 'confidence' | 'reasoning' | 'warnings'
    | 'accountOverride' | 'holdReason' | 'matchedByManualMapping' | 'incomeEntry'
  >;
}

const sameEntry = (a: { nazwa: string; konto: string }, b: { nazwa: string; konto: string }): boolean =>
  a.nazwa === b.nazwa && a.konto === b.konto;

/** The `invalid-account` hold follows the account the entry has now, whichever way it changed. */
function reviseAccountHold(row: BookedRow, account: string): void {
  const { extracted } = row;
  if (isAccountSymbol(account)) {
    if (extracted.holdReason !== 'invalid-account') return;
    delete extracted.holdReason;
    extracted.warnings = extracted.warnings.filter((w) => w !== INVALID_ACCOUNT_WARNING);
  } else if (!extracted.holdReason) {
    extracted.holdReason = 'invalid-account';
    extracted.warnings = [...extracted.warnings, INVALID_ACCOUNT_WARNING];
    if (row.status === 'auto-approved') row.status = 'needs-review';
  }
}

/** Same for an income row booked to an entry ("Pozostałe przychody", own transfers); true when it changed. */
function refreshIncomeEntry(row: BookedRow, byId: ReadonlyMap<number, Kontrahent>): boolean {
  const { extracted } = row;
  const { incomeEntry } = extracted;
  // An apartment rule that corrected the row answers for it, not the entry.
  if (!incomeEntry || extracted.matchedByManualMapping) return false;
  const now = byId.get(incomeEntry.id);
  if (!now || !now.typy.includes(incomeEntry.role)) {
    row.extracted = {
      ...extracted,
      apartmentNumber: null,
      accountOverride: null,
      fullAddress: null,
      tenantName: null,
      confidence: { address: 0, apartment: 0, tenantName: 0, overall: 0 },
      reasoning: undefined,
      incomeEntry: undefined,
    };
    row.status = 'needs-manual-input';
    return true;
  }
  const account = (now.kontoKontrahenta ?? '').trim();
  const before = extracted.tenantName ?? '';
  if (sameEntry({ nazwa: before, konto: extracted.accountOverride ?? '' }, { nazwa: now.nazwa, konto: account })) return false;
  row.extracted = {
    ...extracted,
    apartmentNumber: account,
    accountOverride: account,
    fullAddress: now.nazwa,
    tenantName: now.nazwa,
    reasoning: extracted.reasoning?.split(`"${before}"`).join(`"${now.nazwa}"`),
  };
  reviseAccountHold(row, account);
  return true;
}

/**
 * Give every row matched to a contractor entry that entry as it is now, in place.
 * Returns the indexes of the rows it changed; one whose entry was deleted is left
 * without any, like a row nobody was found for. Income booked to an apartment has
 * no entry and is not touched.
 */
export function refreshMatchedContractors(rows: BookedRow[], contractors: ReadonlyArray<Kontrahent>): number[] {
  const byId = new Map(contractors.map((k) => [k.id, k] as const));
  const changed: number[] = [];
  rows.forEach((row, index) => {
    if (row.transactionType === 'income') {
      if (refreshIncomeEntry(row, byId)) changed.push(index);
      return;
    }
    const match = row.matchedContractor;
    if (!match?.contractor) return;
    const now = byId.get(match.contractor.id);
    if (!now) {
      row.matchedContractor = { contractor: null, confidence: 0, matchedIn: 'none' };
      row.status = 'needs-manual-input';
      changed.push(index);
      return;
    }
    const { nazwa, kontoKontrahenta: konto } = match.contractor;
    if (!sameEntry({ nazwa, konto }, { nazwa: now.nazwa, konto: now.kontoKontrahenta })) {
      changed.push(index);
      reviseAccountHold(row, now.kontoKontrahenta);
    }
    row.matchedContractor = { ...match, contractor: now };
  });
  return changed;
}

/** A refreshed row that says no longer where it goes, so whatever was accepted on it has to be decided again. */
export function lostItsAccount(row: TransactionForReview): boolean {
  if (row.extracted.holdReason === 'invalid-account') return true;
  return row.transactionType === 'income' ? !row.extracted.apartmentNumber : !row.matchedContractor?.contractorName;
}

/** The row on the screen, with what the main process says about its contractor entry now. */
export function rowWithFreshContractor(row: TransactionForReview, now: TransactionForReview): TransactionForReview {
  return {
    ...row,
    // An apartment rule saved on the row during the review is newer than what the main process holds.
    extracted: row.ruleSavedInReview ? row.extracted : { ...now.extracted, statedApartments: row.extracted.statedApartments },
    matchedContractor: now.matchedContractor,
    titleContractorId: now.titleContractorId,
  };
}

/** The rules of `before` that are gone from `now` or answer something else there. */
export function changedRuleIds(
  before: ReadonlyArray<ApartmentMapping>,
  now: ReadonlyArray<ApartmentMapping>,
): Set<string> {
  const current = new Map(now.map((rule) => [rule.id, ruleFingerprint(rule)] as const));
  return new Set(before.filter((rule) => current.get(rule.id) !== ruleFingerprint(rule)).map((rule) => rule.id));
}

/**
 * A row whose rule was changed or deleted, with the answer the rules give now —
 * never the old one, which "Akceptuj" would still book. Only one rule matching the
 * row counts as an answer; with none, or several, the row has no apartment and
 * the user has to give one.
 */
export function rowUnderFreshRules(
  row: TransactionForReview,
  adresId: number,
  rules: ReadonlyArray<ApartmentMapping>,
): TransactionForReview {
  const read = normalizeRecognizedApartment(row.extracted.recognizedApartment);
  const matching = rules.filter(
    (rule) =>
      phraseOccursIn(row, mappingPhrases(rule)) && normalizeRecognizedApartment(rule.recognizedApartment) === read,
  );
  const rule = matching.length === 1 ? matching[0] : null;
  const targets = rule ? mappingTargets(rule) : [];
  // Several apartments are a shortlist to pick from, not an answer.
  const target = targets.length === 1 ? targets[0] : null;
  const { streetName, buildingNumber } = row.extracted;
  const stated = target
    ? row.extracted.statedApartments?.filter((n) => n.trim().toUpperCase() !== target.apartmentNumber.toUpperCase())
    : undefined;
  return {
    ...row,
    extracted: {
      ...row.extracted,
      apartmentNumber: target?.apartmentNumber ?? null,
      fullAddress: target && streetName ? `${streetName}${buildingNumber ? ` ${buildingNumber}/` : ' '}${target.apartmentNumber}` : null,
      accountOverride: target?.kontoLokalu ?? null,
      needsAccount: !!target && !target.kontoLokalu && isLetteredApartment(target.apartmentNumber),
      confidence: rule ? row.extracted.confidence : 0,
      matchedByManualMapping: !!rule,
      matchedRule: rule ? { adresId, ruleId: rule.id } : undefined,
      statedApartments: stated?.length ? stated : undefined,
    },
    ruleHitOnly: false,
    // The main process still holds the old answer, so an acceptance has to say the new one.
    ruleSavedInReview: !!target,
  };
}
