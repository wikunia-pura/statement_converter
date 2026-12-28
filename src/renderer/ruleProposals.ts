/**
 * "Nie proponuj więcej": the payers and recipients this computer's user does not
 * want a rule proposed for. A convenience only — the storage missing or full
 * means the question comes up again.
 */

const KEY = 'ruleProposal.dismissed';
/** Old answers make room for new ones. */
const MAX = 500;

function read(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((entry): entry is string => typeof entry === 'string') : [];
  } catch {
    return [];
  }
}

export const isRuleProposalDismissed = (key: string): boolean => key !== '' && read().includes(key);

export function dismissRuleProposal(key: string): void {
  if (!key) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([...read().filter((entry) => entry !== key), key].slice(-MAX)));
  } catch {
    // The proposal is still gone from the card on screen.
  }
}
