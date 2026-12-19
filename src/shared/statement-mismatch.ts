import { normalizeAccount } from './account-extractor';
import type { Adres, Bank } from './types';

/**
 * Why a statement loaded for a community is probably the wrong file. Each
 * reason is a sign that something does not agree — the account numbers in the
 * file, the earlier conversions of the same content, the bank — and none of
 * them blocks the conversion: the user may be doing it on purpose (a correction
 * to another community), so the Converter only says so.
 */
export type StatementMismatch =
  /** The same statement was converted before, for another community. */
  | { kind: 'prior-other-community'; name: string }
  /** The account number in the file is registered under another community. */
  | { kind: 'account-other-community'; name: string }
  /** The file has an account number and this community has registered accounts, but not this one. */
  | { kind: 'account-not-registered' }
  /** The community is tied to one bank and the file is loaded as another. */
  | { kind: 'bank'; adresBank: string; fileBank: string };

export interface MismatchInput {
  adresId: number | null;
  bankId: number | null;
  /** Account numbers read from the file, in any printed form. */
  detectedAccounts?: string[];
}

/** Earlier conversions of this statement's content: the community each one was booked for. */
export interface PriorOwner {
  adresId: number | null;
  adresNazwa: string | null;
}

export function statementMismatches(
  file: MismatchInput,
  adresy: Adres[],
  banks: Bank[],
  prior: PriorOwner[] = [],
): StatementMismatch[] {
  if (file.adresId == null) return [];
  const adres = adresy.find((a) => a.id === file.adresId);
  if (!adres) return [];
  const found: StatementMismatch[] = [];

  // Booked before — but never for this community. A file that was also booked
  // for this one is a correction or a second account, not a mix-up.
  const known = prior.filter((p) => p.adresId != null);
  if (known.length > 0 && !known.some((p) => p.adresId === adres.id)) {
    const other = known[0];
    const name = other.adresNazwa ?? adresy.find((a) => a.id === other.adresId)?.nazwa;
    if (name) found.push({ kind: 'prior-other-community', name });
  }

  const detected = new Set(
    (file.detectedAccounts ?? []).map(normalizeAccount).filter((x): x is string => !!x),
  );
  if (detected.size > 0) {
    const accountsOf = (a: Adres) =>
      (a.accountNumbers ?? []).map(normalizeAccount).filter((x): x is string => !!x);
    const own = accountsOf(adres);
    if (!own.some((acc) => detected.has(acc))) {
      const owner = adresy.find((a) => a.id !== adres.id && accountsOf(a).some((acc) => detected.has(acc)));
      if (owner) found.push({ kind: 'account-other-community', name: owner.nazwa });
      else if (own.length > 0) found.push({ kind: 'account-not-registered' });
    }
  }

  if (adres.bankId && file.bankId && adres.bankId !== file.bankId) {
    found.push({
      kind: 'bank',
      adresBank: banks.find((b) => b.id === adres.bankId)?.name ?? '?',
      fileBank: banks.find((b) => b.id === file.bankId)?.name ?? '?',
    });
  }
  return found;
}
