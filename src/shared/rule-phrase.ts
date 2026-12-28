/**
 * What a rule's phrase should be made of: the payer, and nothing that changes from
 * one transfer to the next.
 *
 * The bank's "counterparty" field is offered as the phrase of a new rule, and it is
 * not always a payer:
 *  - it can end with the booking date ("… WARSZAWA ELIXIR 24-11-2026"), and such a
 *    rule never fires again — one community collected twelve rules for two people,
 *  - it can start with the name of the bank that passed the transfer on,
 *  - it can be a payment operator (Autopay, Revolut …) behind which every payment
 *    is somebody else's: a rule on it books strangers to one apartment,
 *  - it can be an office paying for a different person each time (rule-payers.ts).
 *
 * All of it is decided by fixed rules, not by a model: the same text always gets the
 * same answer, offline, and the reason can be shown to the user.
 *
 * A phrase is only ever cut at its ends. The matcher looks for it as one piece of
 * the transfer's text, so taking something out of the middle would break the rule.
 */

import { phraseNeedle, phraseOccursIn } from './apartment-mapping';
import { SharedPayer, sharedPayerIn } from './rule-payers';

/** Shorter than this, what is left after cutting is no longer a payer's name. */
const MIN_LEFT = 5;

/** The booking date a bank appends to the payer, with or without its clearing system. */
const DATE = String.raw`(?:\d{1,2}[-.\/]\d{1,2}[-.\/]20\d{2}|20\d{2}[-.\/]\d{1,2}[-.\/]\d{1,2})`;
const DATE_TAIL = new RegExp(String.raw`[\s,;]+(?:(?:ELIXIR|EXPRESS ELIXIR|SORBNET|BLUECASH)\b[\s,;]*)?(?:z dnia\s+)?${DATE}(?!\d).*$`, 'is');
const ANY_DATE = new RegExp(String.raw`(?<!\d)${DATE}(?!\d)`);
/** "od Bank Pocztowy S.A. w imieniu:   JAN TESTOWY" → "JAN TESTOWY". */
const ON_BEHALF_HEAD = /^(?:od\s+[^:]{0,40}?\s)?w imieniu\s*:?\s*/i;

/** The phrase without a date at its end and a passing bank at its start. */
export function cleanRulePhrase(raw: string): string {
  const phrase = raw.trim();
  const cut = phrase.replace(DATE_TAIL, '').replace(ON_BEHALF_HEAD, '').trim();
  return cut.length >= MIN_LEFT ? cut : phrase;
}

/** Whether the phrase holds a full date, wherever it stands. */
export const hasDate = (phrase: string): boolean => ANY_DATE.test(phrase);

/** A payer no rule may be built on (rule-payers.ts), or null when the phrase names none. */
export function refusedPayer(phrase: string): SharedPayer | null {
  const payer = sharedPayerIn(phraseNeedle(phrase));
  return payer && payer.kind !== 'company' ? payer : null;
}

/** A payer who usually pays for many but may be given a rule, or null when the phrase names none. */
export function paysForMany(phrase: string): string | null {
  const payer = sharedPayerIn(phraseNeedle(phrase));
  return payer?.kind === 'company' ? payer.name : null;
}

/**
 * The person behind an operator's transfer, where the title names them:
 * "/OPF/AN/PL…/JAN TESTOWY/1/.PL/…" (Revolut, Wise). Returned exactly as it stands,
 * the bank's line break included — the matcher compares spacing too.
 */
function originalPayer(description: string): string {
  const name = /\/\s*OPF\s*\/\s*[A-Z]{2}\s*\/[^/]*\/([^/]+)\//i.exec(description)?.[1].trim() ?? '';
  return name.length >= MIN_LEFT && /\p{L}{3}/u.test(name) ? name : '';
}

export interface SuggestedPhrase {
  /** Empty when the transfer names nobody a rule could be built on. */
  phrase: string;
  /** The payer no rule may be built on, when the transfer came from one: an operator, an office. */
  refused: SharedPayer | null;
}

/** The phrase a transfer offers a new rule. */
export function suggestRulePhrase(counterparty: string, description: string): SuggestedPhrase {
  const refused = refusedPayer(counterparty);
  return {
    phrase: refused ? originalPayer(description) : cleanRulePhrase(counterparty),
    refused,
  };
}

/**
 * Month names as they stand in transfer titles. "maja" alone is left out (a first
 * name), and so is a genitive without a year: "1 Sierpnia" and "3 Maja" are streets.
 */
const MONTH = /\b(?:styczen|luty|marzec|kwiecien|czerwiec|lipiec|sierpien|wrzesien|pazdziernik|listopad|grudzien)\b|\b(?:stycznia|lutego|marca|kwietnia|maj|maja|czerwca|lipca|sierpnia|wrzesnia|pazdziernika|listopada|grudnia)\s+20\d{2}\b/;

/** Whether the phrase names a month, so that it fits that month's transfer only. */
export const namesMonth = (phrase: string): boolean => MONTH.test(phraseNeedle(phrase).replace(/\s+/g, ' '));

/** Words that say which apartment, or what for, but not who pays. */
export const NOT_A_PAYER: ReadonlySet<string> = new Set([
  'lokal', 'lokalu', 'lok', 'mieszkanie', 'mieszkania', 'miesz', 'identyfikator', 'numer', 'nr', 'ident',
  'ul', 'ulica', 'aleja', 'al', 'wspolnota', 'wspolnoty', 'czynsz', 'oplata', 'zaliczka', 'zaliczki', 'wplata',
  'eksploatacja', 'fundusz', 'remontowy', 'za', 'front', 'warszawa',
]);

/** Whether nothing in the phrase is left once the apartment, the address and the purpose are taken away. */
export function namesNoPayer(phrase: string, communityName = ''): boolean {
  const words = (text: string) => phraseNeedle(text).split(/[^a-z]+/).filter((word) => word.length > 1);
  const known = new Set(words(communityName));
  return !words(phrase).some((word) => !NOT_A_PAYER.has(word) && !known.has(word));
}

/** The transfer a phrase is asked for (main/rulePhraseAi.ts). */
export interface RulePhraseQuestion {
  community: string;
  apartment: string;
  payer: string;
  title: string;
}

/** 'off' = AI is switched off in Settings; 'unavailable' = no key, no network, no answer. */
export type RulePhraseAnswer =
  | { status: 'found'; phrase: string }
  | { status: 'none' | 'off' | 'unavailable' };

/**
 * A phrase the model proposed, held to the fixed checks: it stands in the transfer,
 * names a payer whose transfers are their own, and holds nothing that changes with the month.
 * Null when it fails any of them — then the user types the phrase.
 */
export function acceptProposedPhrase(proposed: string, { community, payer, title }: RulePhraseQuestion): string | null {
  const phrase = cleanRulePhrase(proposed);
  const usable =
    phrase.length >= MIN_LEFT
    && phraseOccursIn({ original: { counterparty: payer, description: title } }, [phrase])
    && !sharedPayerIn(phraseNeedle(phrase))
    && !hasDate(phrase)
    && !namesMonth(phrase)
    && !namesNoPayer(phrase, community);
  return usable ? phrase : null;
}
