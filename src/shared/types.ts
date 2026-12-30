// Shared types for the application

import type { NotificationPrefs } from './notifications';
import type { PodatekPit } from './podatki-pit';
import type { PodatekZusPlatnik, PodatekZusRozliczenie } from './podatki-zus';
import type { ZusSrodowisko, ZusWysylka } from './zus-ewd';
import type { EDeklaracjeSrodowisko, EDeklaracjeWysylka } from './e-deklaracje';
import type { Pozew, PozwyStawkaZapis } from './pozwy';
import type { AdresDokument } from './adres-dokumenty';
import type { KsiegowanieKontrola } from './ksiegowania-kontrole';
import type { Przeglad, PrzegladTyp, PrzegladWspolnota, PrzegladZalacznik } from './przeglady';
import type { AsystentRozmowaZWiadomosciami, AsystentUstawienia, AsystentZuzycieWpis } from './asystent/typy';
import type { PulpitUstawienia } from './pulpit';
import type { PocztaWiadomosc } from './poczta';
import type { StatementFacts } from './statement-facts';
import type { DoublePayment } from './double-payment';

export interface Bank {
  id: number;
  name: string;
  converterId: string;
  /** Substrings (typically account-number prefixes) used by the "Homebanking" module to identify which bank a deposit file belongs to. Matched as "contains" against file content. */
  accountPrefixes?: string[];
  createdAt: string;
}

/** Every role an entry can hold. The last one is the destination of transfers between a community's own accounts (own-transfer.ts); at most one entry has it. */
export const KONTRAHENT_TYPY = ['Kontrahent', 'Pozostałe przychody', 'Pozostałe koszty', 'Przelewy między własnymi kontami'] as const;
export type KontrahentTyp = (typeof KONTRAHENT_TYPY)[number];

/**
 * A globally-configured "account type" that maps a community bank account to a
 * pair of accounting symbols used when generating the accounting file:
 *   - `bankAccountSymbol` — the community's own bank-account side (e.g. `131-1`,
 *     `142-2`), replacing the previously hardcoded `131-1`.
 *   - `apartmentPrefix` — the prefix for per-apartment accounts (e.g. `204` for
 *     `131-1`, `205` for `142-2`), replacing the previously hardcoded `204`.
 * Each account number added to an Adres references one KontoTyp; the type of the
 * account matched during conversion selects which symbols the exporter emits.
 */
export interface KontoTyp {
  id: number;
  name: string;
  bankAccountSymbol: string;
  apartmentPrefix: string;
  /** Exactly one KontoTyp is the default, used when an account has no explicit type. */
  isDefault: boolean;
  createdAt: string;
}

/** The accounting symbols an exporter needs for one conversion. */
export interface AccountConfig {
  bankAccountSymbol: string;
  apartmentPrefix: string;
}

/** Fallback symbols matching the historical hardcoded behavior (no configured types). */
export const DEFAULT_ACCOUNT_CONFIG: AccountConfig = {
  bankAccountSymbol: '131-1',
  apartmentPrefix: '204',
};

export interface Kontrahent {
  id: number;
  nazwa: string;
  kontoKontrahenta: string;
  nip?: string;
  /**
   * One or more roles a contractor plays. A company can be several at once
   * (e.g. a `Kontrahent` we pay for electricity that also issues `Pozostałe
   * przychody` refunds). The matcher intersects these with the direction-allowed
   * types, so each transaction side (income/expense) draws only from the pool it
   * should. Never empty — defaults to `['Kontrahent']`.
   */
  typy: KontrahentTyp[];
  alternativeNames?: string[];
  /** No longer used: kept in the book, never matched or offered when booking. */
  nieaktywny?: boolean;
  createdAt: string;
}

/**
 * A user-defined rule that maps a "weird" recurring payment to an apartment
 * number under a specific address. Used for payers whose transfers the matcher
 * can't otherwise resolve (e.g. a tenant paying from a foreign account with a
 * different description every month). The `matchText` is compared as a
 * case-insensitive, Polish-diacritic-normalized substring against the combined
 * transaction text (counterparty name + description + counterparty address).
 */
export interface ApartmentMapping {
  /** Local identifier for React keys and edit/delete in the UI. */
  id: string;
  /** Phrase to look for in the transaction text (substring, normalized). */
  matchText: string;
  /**
   * More phrases for the same rule: the same payer as the bank writes them in other
   * transfers — another cut of the address, the postal code where `matchText` has
   * none. The rule fires when any of its phrases occurs. Absent for a one-phrase
   * rule, so those rows stay what they were; a build that predates the field
   * matches on `matchText` alone. Read through `mappingPhrases`
   * (shared/apartment-mapping.ts), never directly.
   */
  additionalMatchTexts?: string[];
  /**
   * The apartment number read from the text that this rule corrects — the rule
   * applies only when one of its phrases matches *and* the payment reads as this number,
   * whoever read it (regex, AI, cache). The bank cuts the payer's address at its
   * length limit, so "103M43" arrives as "103M4": "JAN TESTOWY", read 4 → 43.
   * The same payer paying for another apartment, with its number whole, is left
   * alone.
   *
   * Absent ⇒ the rule applies whenever a phrase matches, before the text is
   * read, exactly as before this field existed. Normalized by
   * `normalizeRecognizedApartment` (shared/apartment-mapping.ts).
   */
  recognizedApartment?: string;
  apartmentNumber: string;
  /**
   * Account symbol to book this apartment to, overriding the default
   * `prefix + zero-padded number` rule (e.g. "204-00017A" for apartment 17A).
   *
   * Required for lettered apartments: their numbering convention differs between
   * communities, so the app refuses to invent a symbol and books them only when
   * the user has stated one here or in the review screen.
   */
  kontoLokalu?: string;
  /**
   * Further apartments the same phrase may mean, beyond the primary one above.
   *
   * One payer often owns several apartments in the community and pays for all of
   * them from the same account with the same description, so the phrase alone
   * cannot say which one a given transfer is for. Listing them here keeps the
   * rule honest: the matcher stops guessing and the acceptance screen asks the
   * user to pick from exactly these apartments.
   *
   * Empty/absent ⇒ a single-apartment rule, matched and booked as before. Read
   * it through `mappingTargets()` (shared/apartment-mapping.ts) rather than
   * touching this field directly — the primary apartment is part of the list.
   */
  additionalApartments?: ApartmentMappingTarget[];
  /** Optional human-readable note. */
  note?: string;
  /**
   * The rule is vouched for: a payment it matches is booked without the
   * acceptance screen. The app vouches for it by itself once it has been confirmed
   * in enough months without an exception; a person may also do it earlier, and
   * take either mark back. Bound to the rule's fingerprint (`ruleFingerprint` in
   * shared/apartment-mapping.ts) — a change to a phrase, the apartment or the
   * account makes it stop counting, wherever the change was made, so a rule that
   * was edited has to be vouched for again. Read through `isRuleCertain`, never
   * directly. Only a single-apartment rule can carry it.
   */
  certain?: ApartmentMappingCertainty;
  /**
   * How often the user confirmed this rule on the acceptance screen, for the
   * automatic "certain" mark and the "are you sure?" question. Written by the
   * `reguly_lokali_zdarzenia` database function (supabase/reguly-lokali-licznik.sql),
   * never by the editors, which only pass it through. Bound to the fingerprint the
   * same way as `certain`.
   */
  stats?: ApartmentMappingStats;
}

/** Which rule decided a transaction: the address it belongs to and its id there (ids are only unique per address). */
export interface MatchedRuleRef {
  adresId: number;
  ruleId: string;
}

/** The mark of a rule the user vouched for — see ApartmentMapping.certain. */
export interface ApartmentMappingCertainty {
  /** The rule's fingerprint when it was marked; the mark counts only while it still matches. */
  fingerprint: string;
  /** When it was marked, ISO timestamp. */
  at: string;
  /** Who marked it, when the app knew. */
  by?: string;
  /**
   * The app marked it, not a person: the rule was confirmed in enough months
   * without an exception (see `applyAutoCertainty`). Such a mark is taken back by
   * the app too, the moment the rule is overruled; a mark a person made stays
   * until a person takes it back.
   */
  auto?: boolean;
}

/** The confirmation record of a rule — see ApartmentMapping.stats. */
export interface ApartmentMappingStats {
  /** The rule's fingerprint these numbers were counted for; other fingerprint = stale, counts as nothing. */
  fingerprint: string;
  /** Statement months (YYYY-MM) in which the rule was confirmed on the acceptance screen, each once, oldest first. */
  months: string[];
  /** How many times the user overruled the rule since it last changed. */
  deviated: number;
  /**
   * Other apartment numbers these payments state although the user confirmed the
   * rule's apartment (a payer who always writes their home number) — so a payment
   * is not questioned over the same number again. See `unfamiliarApartments` in
   * shared/rule-trust.ts. Absent = none seen.
   */
  numbers?: string[];
}

/** One apartment an ApartmentMapping may point at, with its optional account. */
export interface ApartmentMappingTarget {
  apartmentNumber: string;
  /** Account symbol for this apartment; see ApartmentMapping.kontoLokalu. */
  kontoLokalu?: string;
}

export interface Adres {
  id: number;
  nazwa: string;

  alternativeNames?: string[];
  /** Substring identifiers used by the "Scalanie wpłat" module — any one of these appearing anywhere in a file's content marks the file as belonging to this address. */
  swrkIdentifiers?: string[];
  /** Community bank account numbers used by the Converter to auto-pick the address when a statement file is uploaded. Stored as the canonical 26-digit form (no PL prefix, no spaces). Globally unique across all addresses — enforced at the DB layer in addAdres/updateAdres. */
  accountNumbers?: string[];
  /** Maps a canonical account number (from `accountNumbers`) to a KontoTyp id. Missing entry ⇒ default type. */
  accountTypes?: Record<string, number>;
  /** Optional link to a Bank. When set, the converter only shows this address for files whose bank matches; null/undefined ⇒ address is available for all banks. */
  bankId?: number | null;
  /** User-defined rules mapping recurring "weird" payments to apartment numbers. */
  apartmentMappings?: ApartmentMapping[];
  /** City unit ("jednostka ZGN") notified by the Mailing module when this community's rates change. Null ⇒ the address can't be mailed to a unit — either none is picked yet, or `bezZgn` says it has none. */
  zgnJednostkaId?: number | null;
  /** The community deliberately has no city unit: the list does not flag the missing unit. Never true together with `zgnJednostkaId`. */
  bezZgn?: boolean;
  /** The community's board — added to a meeting when the community is picked there. */
  zarzad?: ZarzadOsoba[];
  /** Who the community is for the tax office — the one place its NIP, full name and seat are kept. */
  identyfikacja?: AdresIdentyfikacja;
  /**
   * The areas the budget plan prints — kept here, never typed on the plan. For
   * each: null = not entered yet (the list flags it), a number = m². For the
   * city's and the leased areas 0 means the community has none (marked so in the form).
   */
  powierzchnie?: AdresPowierzchnie;
  createdAt: string;
}

/** The community's areas (m²), the source of every budget plan's header. See `Adres.powierzchnie`. */
export interface AdresPowierzchnie {
  /** Total usable area ("powierzchnia użytkowa całkowita"). */
  calkowita: number | null;
  /** Owned by M.St. Warszawa; 0 = the city owns nothing here. */
  miasto: number | null;
  /** Common property let out ("pożytki"); 0 = none let out. */
  pozytki: number | null;
}

/**
 * What the tax forms ask about a community and the Adresy list did not carry.
 * Kept on the address itself and maintained by hand in Adresy; the tax modules
 * read it instead of asking again for every return. All fields may be empty.
 */
export interface AdresIdentyfikacja {
  /** Digits only. */
  nip: string;
  /** Digits only. */
  regon: string;
  /** "Wspólnota Mieszkaniowa Al. Lotników 20" — as the forms print it. */
  nazwaPelna: string;
  /** The seat (forms: "Adres siedziby"). */
  siedziba: PodatekAdres;
  /** The tax office the community files to (CIT-8 poz. 6), e.g. "Urząd Skarbowy Warszawa-Mokotów". */
  urzadSkarbowy: string;
  /** That office's 4-digit code of the e-Deklaracje dictionary ("1433"), optional; the PIT-4R's KodUrzedu. */
  kodUrzedu: string;
  telefon: string;
  email: string;
}

/** What the one-time "fill from DN-1" did. */
export interface AdresyZasilenieResult {
  /** Addresses that got at least one field filled. */
  zasilone: number;
  /** Matched addresses that already had everything the DN-1 could give. */
  bezZmian: number;
  /** DN-1 communities no address matched (name as in the DN-1). */
  bezDopasowania: string[];
  /** DN-1 communities that fit more than one address — left alone. */
  niejednoznaczne: string[];
}

/**
 * Who owns how much of a community, as the budget plans remembered it per
 * community before the areas moved to the address (`Adres.powierzchnie`).
 * Legacy: no longer written; kept so backups still carry and restore it.
 */
export interface AdresUdzialy {
  /** m² owned by M.St. Warszawa. */
  miastoM2: number;
  /** m² of common property let out ("pożytki"). */
  pozytkiM2: number;
}

/**
 * What the Zebrania module remembers about a community, keyed by its NAME (like
 * the dashboard tables) so it survives a backup restore that renumbers `adresy`.
 */
export interface ZebraniaWspolnota {
  adresNazwa: string;
  /**
   * The community's number in vDom ("Nr wsp." on its statement) — how a
   * statement file is matched to it. Set the first time a statement is picked
   * by hand, then used for every later file.
   */
  vdomNr: number | null;
  /** Legacy ownership split — superseded by `Adres.powierzchnie`, no longer written (see `AdresUdzialy`). */
  udzialy: AdresUdzialy | null;
  updatedAt: string;
  updatedBy: string;
}

/** One member of a community's board (Adresy → Zarząd). */
export interface ZarzadOsoba {
  /** Stable within the list, so an edit or a delete hits the right person. */
  id: string;
  imieNazwisko: string;
  email: string;
}

/** A board member on a meeting — a snapshot, so it outlives a change to the board. */
export type SpotkanieZarzadOsoba = Pick<ZarzadOsoba, 'imieNazwisko' | 'email'>;

/**
 * A city unit that must be told when a housing community changes its monthly-fee
 * rates. One unit serves many communities, so it lives in its own dictionary and
 * every Adres references at most one of them.
 */
export interface ZgnJednostka {
  id: number;
  nazwa: string;
  email: string;
  createdAt: string;
}

/** A person acting for one city unit — managed under that unit in Adresy. */
export interface ZgnPelnomocnik {
  id: number;
  jednostkaId: number;
  imieNazwisko: string;
  email: string;
  createdAt: string;
}

export interface Converter {
  id: string;
  name: string;
  description: string;
}

export interface FileEntry {
  id: string;
  fileName: string;
  filePath: string;
  bankId: number | null;
  bankName: string | null;
  adresId: number | null;
  pdfPath?: string;  // Optional PDF bank statement for cross-reference
  status: 'pending' | 'processing' | 'success' | 'error' | 'needs-ai';
  errorMessage?: string;
  outputPath?: string;  // Base output path (without -podglad or -accounting suffix)
  conversionSummary?: ConversionSummary;
  /** True when adresId was set automatically by matching detectedAccounts against the address book — used by the UI to show a "auto" hint. */
  adresAutoMatched?: boolean;
  /** Community account number(s) extracted from the statement file at upload time. Used to power the "no match → add address with this account" affordance when adresId stays null. */
  detectedAccounts?: string[];
  /** Chosen KontoTyp id for this file's conversion. Defaults from the matched detected account's type; falls back to the default type. */
  accountTypeId?: number | null;
}

export interface ConversionSummary {
  totalTransactions: number;
  lowConfidenceCount: number;
  averageConfidence: number;
  needsAI: boolean;
}

// Transaction review types
export interface TransactionForReview {
  index: number; // Index in original transaction list
  transactionType: 'income' | 'expense';
  // Original data
  original: {
    date: string;
    amount: number;
    description: string;
    counterparty: string;
  };
  // AI/Regex extracted data
  extracted: {
    apartmentNumber: string | null;
    fullAddress: string | null;
    streetName: string | null;
    buildingNumber: string | null;
    tenantName: string | null;
    confidence: number;
    reasoning?: string;
    /** True when the apartment number came from a user-defined ApartmentMapping rule. */
    matchedByManualMapping?: boolean;
    /** The rule that decided the row, when `matchedByManualMapping` — what "mark as certain" and the confirmation counts attach to. */
    matchedRule?: MatchedRuleRef;
    /** Explicit account symbol from the matching rule's "konto lokalu", when set. */
    accountOverride?: string | null;
    /**
     * True when the recognized apartment number carries a letter (17A) and no
     * account symbol is known for it — the transaction cannot be booked until the
     * user supplies one. Drives the review screen's warning.
     */
    needsAccount?: boolean;
    /** Why the row was held for review although it may look matched; shown on its card. */
    holdReason?: ReviewHoldReason | null;
    /**
     * The bank field the apartment number was read from the very end of, when the
     * bank had cut that field off at its length limit — "…AL TESTOWA 103M4"
     * of "103M43". The number may be longer; the card looks it up in the PDF.
     */
    truncatedField?: string | null;
    /**
     * The number the text was read as, when an apartment rule then corrected that
     * reading — "4" on a row the rule booked to 43 (ApartmentMapping.recognizedApartment).
     */
    recognizedApartment?: string | null;
    /**
     * Other apartments the transfer states outright, not seen before on payments of
     * the rule that decided this row — "200" where the rule says 150. Such a row is
     * always shown, even when its rule is certain. Absent when there are none.
     * Without a rule: the apartments the title names instead of the one read, on a
     * row held as `other-apartment`.
     */
    statedApartments?: string[];
  };
  /**
   * True when being a hit of a single-apartment rule is the ONLY thing keeping this
   * row in acceptance (no hold, no cut field, no undecided account, nothing below
   * auto-approved, no other apartment stated in the transfer). Such a row can be accepted in one go ("Akceptuj wszystkie z
   * reguł"), and it is the kind a rule marked certain books on its own.
   */
  ruleHitOnly?: boolean;
  /**
   * Set on the review screen only, when an apartment rule was saved on this row: the
   * apartment shown is the rule's, while the main process still holds the reading
   * from before it. See review-decision.ts.
   */
  ruleSavedInReview?: boolean;
  // For expenses
  matchedContractor?: {
    contractorName: string | null;
    contractorAccount: string | null;
    confidence: number;
    manuallySelectedId?: number; // ID of contractor manually selected by user
  };
  /** The contractor whose accounting symbol the title quotes, when the row is not booked to it — offered with one click. */
  titleContractorId?: number;
  /** An earlier payment this expense seems to repeat (shared/double-payment.ts). Only a warning: it changes no account. */
  doublePayment?: DoublePayment;
}

/**
 * Special "do wyjaśnienia" (clarification) account. Records assigned here are
 * actually booked to this account in both the preview and accounting files,
 * instead of being left unrecognized.
 */
export const CLARIFICATION_ACCOUNT = '235-1';

/**
 * Why a transaction is held for review even though it may carry a match:
 *  - reversal: a storno — MT940 RC/RD, or a camt entry with RvslInd — the bank
 *    took a booking back;
 *  - batch-booking: one camt entry carrying several payments with different
 *    counterparties, so no single counterparty can be named;
 *  - invalid-account: the matched "Pozostałe przychody" entry has an account that
 *    is not a chart-of-accounts symbol;
 *  - ai-answer-missing: the AI reply had no usable answer for this transaction;
 *  - glued-name: the contractor was found only as a long name glued to the next
 *    word of the bank text — very likely right, but the text is damaged;
 *  - short-name: the contractor was found only by a two-character name ("FR")
 *    standing as a word — real, but too common a word to book on unseen;
 *  - foreign-address: the apartment number is the "m."/"lok." of a street
 *    address that is not the community's — the payer's own home;
 *  - other-apartment: the transfer's title names another apartment than the one
 *    recognized (usually from the payer's address) — see `statedApartments`;
 *  - split-number: the apartment number is followed by loose digits, as when the
 *    bank wraps a title inside it ("m8 9" for m89) — it may be only the head;
 *  - virtual-account-debit: a PKO MT940 debit marked as a virtual-account (SWRK)
 *    movement — money leaving such an account, e.g. a returned payment;
 *  - truncated-field: the apartment number ends exactly where the bank cut the
 *    field off at its length limit, so it may be the head of a longer number;
 *  - title-account: the transfer's title quotes the accounting symbol of another
 *    contractor than the one matched by name;
 *  - ai-guess: the AI picked the contractor of an expense (during the conversion,
 *    or replayed from the match cache) — a proposal until a person accepts it.
 */
export type ReviewHoldReason =
  | 'reversal'
  | 'batch-booking'
  | 'invalid-account'
  | 'ai-answer-missing'
  | 'glued-name'
  | 'short-name'
  | 'foreign-address'
  | 'other-apartment'
  | 'split-number'
  | 'virtual-account-debit'
  | 'truncated-field'
  | 'title-account'
  | 'ai-guess';

/**
 * A statement line the parser could not turn into a transaction. Such a line is
 * never dropped silently: the conversion goes to the review screen, which lists
 * it and asks for an explicit acknowledgement before the file is written.
 */
export interface DroppedStatementLine {
  /** Enough of the line to find it in the bank file (the :61: field, the amount column…). */
  excerpt: string;
  reason: 'amount' | 'structure' | 'direction' | 'date' | 'error';
  /** 1-based line number in the bank file, when the format is line-based. */
  line?: number;
}

export interface ReviewDecision {
  index: number; // Matches TransactionForReview.index
  action: 'accept' | 'reject' | 'manual' | 'clarify';
  manualApartmentNumber?: string; // Used when action is 'manual' for income
  /**
   * Full account symbol typed by the user in the review screen ("Konto lokalu"),
   * used when action is 'manual' for income. Mutually exclusive with
   * manualRemainingIncomeId — it is the way to book a lettered apartment, whose
   * symbol the app must not derive on its own.
   *
   * The one case where it travels together with `manualApartmentNumber` is a pick
   * from a multi-apartment rule: the rule states both, so they cannot disagree —
   * the symbol decides where the money goes, the number keeps the record readable.
   * Typed by hand the two stay mutually exclusive (the UI disables the other field).
   */
  manualApartmentAccount?: string;
  manualContractorId?: number; // Used when action is 'manual' for expense
  manualRemainingIncomeId?: number; // Used when action is 'manual' for income - "Pozostałe przychody" entry
  manualRemainingCostId?: number; // Used when action is 'manual' for expense - "Pozostałe koszty" entry
}

export interface ConversionReviewData {
  needsReview: true;
  tempConversionId: string;
  fileName: string;
  bankName: string;
  adresId: number | null;
  adresName: string | null;
  transactions: TransactionForReview[];
  pdfLines?: string[];  // Extracted PDF text lines for cross-reference
  /** The attached statement PDF itself, so the review screen can open it. */
  pdfPath?: string;
  /**
   * Apartment-account prefix resolved for this conversion ("204", "205"), taken
   * from the KontoTyp of the community account the file belongs to. The review
   * screen shows it as the fixed part of the "Konto lokalu" field, so the user
   * sees the exact symbol that will land in the accounting file.
   */
  apartmentPrefix?: string;
  /** Statement lines the parser could not read; the user must acknowledge them. */
  droppedLines?: DroppedStatementLine[];
  /**
   * Rows a rule marked certain booked on its own — they are NOT in `transactions`
   * and need no decision. The review screen lists them in a collapsed section so
   * the user can see what was let through and send any row back to acceptance.
   */
  autoRuleRows?: TransactionForReview[];
}

export interface ConversionHistory {
  id: number;
  fileName: string;
  bankName: string;
  converterName: string;
  status: 'success' | 'error';
  errorMessage?: string;
  inputPath: string;
  outputPath: string;
  convertedAt: string;
  /**
   * Community the statement was converted for. Recorded since the "Księgowania"
   * view; rows written before it carry null and are attributed from the output
   * filename instead (see shared/bookings.ts). A restore also nulls the id and
   * keeps only the name, so never treat the id as the only link.
   */
  adresId?: number | null;
  adresNazwa?: string | null;
  /**
   * The month the converted statement covers (`YYYY-MM`), read from its
   * transactions when it was converted. Only the dashboard's own records carry
   * it; absent on older rows, which then count in the month of conversion.
   */
  monthKey?: string | null;
  /**
   * The days the converted statement covers (`YYYY-MM-DD`, first and last
   * transaction), read from the file when it was converted. A month posted from
   * a statement that stops short of it is "niepełny miesiąc" on the Pulpit.
   * Dashboard records only; absent on older rows (filled in from the source
   * file where it is still readable, else taken from the pinned statement).
   */
  periodFrom?: string | null;
  periodTo?: string | null;
  /**
   * What the converted statement file says about itself — account, declared
   * period, opening/closing balance, number (see shared/statement-facts). The
   * Pulpit's "Niepełny miesiąc" reads it. Absent on older rows until the
   * source file is read again.
   */
  statementFacts?: StatementFacts | null;
  /**
   * SHA-1 of the converted input file — the hash the folder scan keeps in
   * `KsiegowaniePlik.fileHash` — so the conversion stays linked to its pinned
   * statement after the file is renamed or moved. Only the dashboard's own
   * records carry it; absent on older rows, which then link by file name.
   */
  inputHash?: string | null;
  /**
   * Whether the accounting file this conversion produced has been posted in the
   * external "DOM" program. The app cannot see into DOM, so this is the user's
   * own tick — set from the Księgowania view, shared across installs.
   */
  bookedInDom?: boolean;
  /** When the tick was set (ISO). Null whenever `bookedInDom` is false. */
  bookedInDomAt?: string | null;
  /** E-mail of the user who ticked it, so a shared team can tell who posted. */
  bookedInDomBy?: string | null;
  /**
   * Marked as posted without a conversion ("Oznacz jako zaksięgowane") — a
   * fallback for a statement posted some other way. Such a record has no
   * output file; undoing the mark deletes it. Dashboard records only.
   */
  manual?: boolean;
  /**
   * Discarded ("Odrzuć"): a conversion that must not be posted — a duplicate,
   * a test, a mistake. The record and its file stay, but it is no longer a file
   * to post. Null when not discarded. Dashboard records only.
   */
  discardedAt?: string | null;
  /** Who discarded it. */
  discardedBy?: string | null;
}

/**
 * A community flagged "do this first" on the Księgowania dashboard, for ONE
 * month. The queue is the month's rows ordered by `position`; the number shown
 * to the team (1st, 2nd, 3rd…) is the place in that order, not the stored
 * `position`, which may have gaps after a removal.
 *
 * Belongs to a month on purpose: a priority is a statement about this month's
 * work, and carried over it would pin communities that were finished weeks ago.
 * Like `ConversionHistory`, it keeps the community's NAME beside the id — a
 * restore renumbers the addresses and the name is what survives.
 */
export interface KsiegowaniePriorytet {
  id: number;
  /** `YYYY-MM`, the dashboard's month key. */
  monthKey: string;
  adresId: number | null;
  adresNazwa: string;
  position: number;
  /** Why this one before the others — written for whoever does the posting. */
  notatka: string;
  /**
   * Mailbox of whoever last wrote `notatka` — what lets the notifier skip a
   * note the signed-in person wrote themselves. Absent in backups written before
   * the notifications existed.
   */
  notatkaBy?: string;
  /**
   * Mailboxes tagged with @ in `notatka` — the text keeps the readable "@Anna
   * Nowak", this is what the notifier reads. Absent in older backups.
   */
  mentions?: string[];
  createdBy: string;
  createdAt: string;
}

/**
 * A community with nothing to post in one month — "nieksięgowalna": the bank
 * sent no statement, the account was closed… The dashboard counts it only under
 * its own tile and leaves it out of the month's progress. No row for a month =
 * the community is posted as usual that month. Why goes in an ordinary posting
 * note (`KsiegowanieUwaga`), not on the mark.
 */
export interface KsiegowanieNieksiegowalne {
  id: number;
  /** `YYYY-MM`, the dashboard's month key. */
  monthKey: string;
  adresId: number | null;
  adresNazwa: string;
  /** Who marked it, and when. */
  createdBy: string;
  createdAt: string;
}

/**
 * Who posts one community in one month — the dashboard's person picker and its
 * "Kto" filter. No row for a month = unassigned that month.
 */
export interface KsiegowaniePrzypisanie {
  id: number;
  /** `YYYY-MM`, the dashboard's month key. */
  monthKey: string;
  adresId: number | null;
  adresNazwa: string;
  /** The assignee's mailbox. */
  email: string;
  assignedBy: string;
  assignedAt: string;
}

/**
 * A remark about posting one community ("poczekaj na korektę faktury"). Not tied
 * to a month or to a priority: it stays open until someone resolves it, and the
 * Converter warns about it when that community's statement is dropped in.
 */
export interface KsiegowanieUwaga {
  id: number;
  adresId: number | null;
  adresNazwa: string;
  tresc: string;
  /** Mailboxes tagged with @ in `tresc`, as on a priority's note. Absent in older backups. */
  mentions?: string[];
  createdBy: string;
  createdAt: string;
  /** Null while the matter is open. */
  resolvedAt: string | null;
  resolvedBy: string | null;
}

/**
 * A file the folder scan ("Znajdź pliki księgowe") pinned to a community for
 * one month: a statement to convert, its PDF, or a statement that turned out to
 * be unreadable (`status: 'error'`).
 *
 * The month is the statement's own period, not the day it was found. The path
 * is relative to the statements folder and uses `/`, because the folder is
 * shared and mounted differently on every machine; each install joins it with
 * its own Settings → "Folder z wyciągami".
 *
 * Whether a statement has been converted is not stored: it is read from the
 * dashboard's conversion records (same community and the same content by
 * `fileHash`, or — for conversions that did not record it — the same file name,
 * converted after the file's last change; see `linkConversions`), so a
 * conversion made by dragging the file in by hand counts just the same.
 *
 * Like the other dashboard tables it keeps the community's NAME beside the id:
 * a restore renumbers the addresses and the name is what survives.
 */
export interface KsiegowaniePlik {
  id: number;
  /** `YYYY-MM` the statement covers. */
  monthKey: string;
  kind: 'statement' | 'pdf';
  status: 'ok' | 'error';
  /** What is wrong with an `error` row, written for the user. */
  errorMessage: string | null;
  adresId: number | null;
  adresNazwa: string;
  /** The community account the file is for, 26 digits. */
  accountNumber: string | null;
  /** Account type at the time of the scan ("Eksploatacja"), for display. */
  accountTypeName: string | null;
  /** Bank to convert with — statements only. */
  bankId: number | null;
  bankName: string | null;
  converterId: string | null;
  /** Relative to the statements folder, `/`-separated. */
  relPath: string;
  fileName: string;
  /** A renamed file's name as it was found. */
  originalName: string | null;
  fileSize: number;
  /** Last change of the file (ISO) — a conversion older than this is of an older version. */
  fileMtime: string;
  /** SHA-1 of the content: same hash = same file, wherever it lies. */
  fileHash: string;
  /**
   * Newer files the user chose NOT to swap in ("Zostaw obecny"), by hash — so
   * the next scan does not ask about the same file again.
   */
  ignoredHashes: string[];
  /** First and last day the file covers (`YYYY-MM-DD`). */
  periodFrom: string | null;
  periodTo: string | null;
  /** A statement's own header facts — declared period, balances (see shared/statement-facts). */
  statementFacts: StatementFacts | null;
  scannedAt: string;
  scannedBy: string | null;
}

/** A file the scan found, described for the report and the decision dialog. */
export interface ScanFoundFile {
  relPath: string;
  fileName: string;
  kind: 'statement' | 'pdf';
  adresNazwa: string;
  accountNumber: string | null;
  accountTypeName: string | null;
  periodFrom: string | null;
  periodTo: string | null;
  fileMtime: string;
  /** A file's name before the scan renamed it. */
  originalName?: string | null;
  /** What is wrong with a file pinned as an error. */
  errorMessage?: string | null;
}

/**
 * Why a file the scan looked at could not be pinned to a community. Codes, not
 * sentences, so the report speaks the user's language; `detail` carries what
 * the sentence needs (an account number, a converter, an error).
 */
export type ScanProblem =
  | 'unknown-account'
  | 'no-account'
  | 'ambiguous-account'
  | 'no-period'
  | 'unknown-bank'
  | 'no-bank-row'
  | 'unsupported-format'
  | 'parse-failed'
  | 'pdf-no-text'
  | 'read-failed';

export interface ScanUnrecognized {
  relPath: string;
  fileName: string;
  problem: ScanProblem;
  detail?: string;
  /** The community, when it was recognised and something else failed. */
  adresNazwa?: string;
}

/**
 * A found file that competes with one already pinned: the same account and
 * period (`version` — a newer copy of the same statement), or an overlapping
 * period (`overlap`). The user decides; nothing is replaced on its own.
 */
export interface ScanConflict {
  id: string;
  kind: 'version' | 'overlap';
  existing: KsiegowaniePlik;
  found: ScanFoundFile;
  /** The pinned statement was already converted (not yet ticked in DOM): replacing it outdates that accounting file. */
  existingConverted: boolean;
  /**
   * The found file covers only part of the pinned one's days (one daily report
   * against a month): replacing would lose the rest, so it is not offered.
   */
  narrower: boolean;
}

export type ScanDecision = 'replace' | 'keep' | 'add';

export interface ScanReport {
  monthKey: string;
  /** Files looked at (after skipping the ones too old to be this month's). */
  examined: number;
  added: ScanFoundFile[];
  /** Pinned before and unchanged. */
  unchanged: number;
  /** Same content as a pinned file, lying elsewhere — left alone. */
  duplicates: number;
  /** Newer files for statements already ticked in DOM — not offered. */
  skippedBooked: number;
  conflicts: ScanConflict[];
  /** Statements of a recognised community that could not be read — pinned as errors. */
  errors: ScanFoundFile[];
  unrecognized: ScanUnrecognized[];
  /** Files pinned under their old name because renaming failed. */
  renameFailures: { relPath: string; message: string }[];
}

export interface ScanProgress {
  phase: 'walk' | 'read';
  done: number;
  total: number;
}

/* ---------------- Odczyty liczników — operation history ---------------- */

export type OdczytySkipReason = 'no-device' | 'no-value' | 'no-wm' | 'no-date';

/** A source row that produced no reading, with everything needed to find it. */
export interface OdczytySkippedRow {
  /** Row number exactly as Excel shows it in the row gutter. */
  row: number;
  sheet: string;
  reason: OdczytySkipReason;
  /** Header of the column we read and found unusable, e.g. "30.06.2026". */
  column: string;
  deviceNumber: string;
  wm: string;
  context: { label: string; value: string }[];
  /** Newest older month that does hold a value, when there is one. */
  fallback?: { column: string; value: string };
}

/** One supplier workbook that fed an operation. */
export interface OdczytyHistorySource {
  fileName: string;
  filePath: string;
  supplierLabel: string | null;
  readingCount: number;
  skippedCount: number;
  skipped: OdczytySkippedRow[];
  error?: string;
}

/** One generated IMPEX file. */
export interface OdczytyHistoryOutput {
  wm: string;
  fileName: string;
  outputPath: string;
  date: string;
  readingCount: number;
}

/**
 * One "Konwertuj" click. A single operation may read several workbooks and emit
 * one file per housing community, so both sides are kept as lists.
 */
export interface OdczytyHistoryEntry {
  id: number;
  /** Supplier label, or "A + B" when one operation mixed several. */
  supplier: string;
  status: 'success' | 'error';
  errorMessage?: string;
  outputDir: string;
  sources: OdczytyHistorySource[];
  outputs: OdczytyHistoryOutput[];
  readingCount: number;
  skippedCount: number;
  convertedAt: string;
}

/* ----------------------- Mailing (rate-change mails) ----------------------- */

/**
 * Kind of mailing being sent — the stable `klucz` of a `MailingTypDef`. Drives
 * which templates are offered and who the mail goes to by default.
 *
 * A string rather than a union: the kinds are a dictionary the office defines
 * (Mailing → Typy mailingu). Templates and history rows store the key, not the
 * row id, so a restore — which renumbers every row — leaves them pointing at the
 * same kind, and renaming a kind never rewrites what a sent letter was filed as.
 */
export type MailingTyp = string;

/** The key every template and history row had before kinds were definable. */
export const MAILING_TYP_ZGN = 'zgn-zaliczki';
/**
 * The one built-in kind: a meeting notice. Fixed in code because the Kalendarz
 * and Zebrania flows look templates up by it — it cannot be deleted or renamed,
 * only its default recipients can be changed.
 */
export const MAILING_TYP_ZAWIADOMIENIE = 'zawiadomienie-o-zebraniu';
export const MAILING_TYP_ZAWIADOMIENIE_NAZWA = 'Zawiadomienie o zebraniu';
/**
 * The second built-in kind: a resolution. The "Uchwały" tab of a meeting offers
 * the templates of this kind (and, on request, any other) and keeps the same
 * key-based lookup contract as the notice — it cannot be deleted or renamed.
 */
export const MAILING_TYP_UCHWALA = 'uchwala';
export const MAILING_TYP_UCHWALA_NAZWA = 'Uchwała';

/**
 * Who a mailing goes to, per community. Every enabled group is resolved for each
 * community in the send and the addresses are merged (deduplicated by mailbox)
 * into one message:
 *
 *   `zgn`         — the community's city unit (the original and only recipient
 *                   before kinds existed),
 *   `pelnomocnik` — that unit's proxies; from a meeting, the proxy the meeting
 *                   names (or every proxy of the unit when it names none),
 *   `zarzad`      — the community's board members with a mailbox; from a
 *                   meeting, the board members on the meeting,
 *   `wlasne`      — fixed addresses typed by the user.
 *
 * The kind holds the default; the send screen can change it for one send.
 */
export interface MailingAdresaci {
  zgn: boolean;
  pelnomocnik: boolean;
  zarzad: boolean;
  wlasne: string[];
}

export const DEFAULT_MAILING_ADRESACI: MailingAdresaci = {
  zgn: true,
  pelnomocnik: false,
  zarzad: false,
  wlasne: [],
};

/** Which group a resolved recipient came from — kept on the history row. */
export type MailingOdbiorcaRodzaj = 'zgn' | 'pelnomocnik' | 'zarzad' | 'wlasne';

/** One resolved recipient of one community's mail. */
export interface MailingOdbiorca {
  rodzaj: MailingOdbiorcaRodzaj;
  /** Unit name, person's name — empty for a bare custom address. */
  nazwa: string;
  email: string;
  /**
   * On a sent mail: the SMTP server refused this address, the rest of the mail went out (a partly sent
   * mail — stored as a success, `mailing_history.status` allows nothing else). Absent = taken.
   */
  odrzucony?: boolean;
}

/** A kind of mailing, as defined in Mailing → Typy mailingu. */
export interface MailingTypDef {
  id: number;
  /** Stable key stored on templates and history rows — never changes. */
  klucz: MailingTyp;
  nazwa: string;
  opis: string;
  /** True for the built-in meeting notice: not deletable, not renamable. */
  systemowy: boolean;
  adresaci: MailingAdresaci;
  createdAt: string;
}

/**
 * Kind of value a dynamic field takes. `tekst` is the original behaviour and the
 * default — anything typed goes out verbatim; `data` and `godzina` swap the
 * send screen's box for a picker and fix the spelling of what it produces.
 */
export type MailingPoleTyp = 'tekst' | 'data' | 'godzina';

/**
 * A user-defined dynamic field usable in a subject or body as `{{nazwa}}`.
 * `tekst` is the fixed lead-in ("Zmianie uległa zaliczka na fundusz remontowy w
 * kwocie:"); the value completing it is typed once per send, so the same field
 * serves every month. Built-in fields (community address, today's date) are not
 * stored here — see `BUILTIN_MAILING_FIELDS` in shared/mailing-template.
 */
export interface MailingPole {
  id: number;
  nazwa: string;
  tekst: string;
  /**
   * How the value completing this field is entered and written out:
   * free text, a date (picked at send time, rendered dd.mm.rrrr) or a time
   * (rendered gg:mm). The dictionary decides it once, so a letter announcing a
   * meeting cannot go out with the date spelled three different ways.
   */
  typWartosci: MailingPoleTyp;
  /**
   * Unit written after the typed value ("zł/m²", "%", "zł") — the half of the
   * amount that never changes between sends, so it belongs to the field rather
   * than being retyped with every value. Empty ⇒ the value stands alone.
   *
   * Nothing to do with `ZgnJednostka`, the city unit a mail is addressed to.
   */
  jednostka: string;
  /**
   * The mailing kind (`MailingTypDef.klucz`) this field belongs to, or null for
   * a field every kind may use. A bound field is offered only in templates of
   * that kind — the dictionary runs to dozens of fields, and a resolution's
   * template has no use for a rate letter's positions.
   *
   * The key, not the row id, for the reason templates store it: a restore
   * renumbers rows, and the binding must survive one.
   */
  typ: MailingTyp | null;
  createdAt: string;
}

/** A reusable message: subject + body, both with `{{field}}` placeholders. */
export interface MailingSzablon {
  id: number;
  nazwa: string;
  typ: MailingTyp;
  temat: string;
  /** Body as HTML (authored in the rich-text editor). */
  tresc: string;
  /** Template default for "also attach the body as a PDF"; overridable per send. */
  attachPdf: boolean;
  /**
   * Dynamic fields this template offers for its `{{Tabela pól}}` table, in row
   * order — the shortlist, not the choice. The dictionary can hold dozens of
   * fields while one letter concerns five of them; the send screen then ticks
   * which of these five actually go out and types their values.
   *
   * Names, not ids: a placeholder in the body already refers to a field by name,
   * and matching stays case- and whitespace-insensitive throughout.
   */
  tableFields: string[];
  createdAt: string;
}

/** One field as it was resolved for a send — kept verbatim in the history. */
export interface MailingFieldValue {
  nazwa: string;
  tekst: string;
  /** The typed value alone, without the unit — see `jednostka`. */
  wartosc: string;
  /**
   * The field's unit at send time. Absent in rows written before units existed,
   * and kept per row rather than read back from the dictionary: renaming a
   * field's unit must not rewrite what an already sent letter said.
   */
  jednostka?: string;
  /** The field's kind at send time — same reasoning as `jednostka`. */
  typWartosci?: MailingPoleTyp;
}

export interface MailingAttachment {
  fileName: string;
  filePath: string;
  /** 'pdf' = generated from the body; 'custom' = a file the user attached. */
  kind: 'pdf' | 'custom';
}

/**
 * One (send, community) pair. Every selected address produces its own mail — the
 * body carries that community's address — so it gets its own history row with
 * the subject and body exactly as they went out.
 */
export interface MailingHistoryEntry {
  id: number;
  typ: MailingTyp;
  templateName: string;
  status: 'success' | 'error';
  errorMessage?: string;
  adresId: number | null;
  adresNazwa: string;
  jednostkaNazwa: string;
  jednostkaEmail: string;
  subject: string;
  /**
   * The rendered body as HTML, without the document wrapper and without the
   * letterhead — the logo is ~50 kB of base64 and re-adding it when displaying
   * costs nothing, so it isn't duplicated onto every row.
   */
  bodyHtml: string;
  bodyText: string;
  fieldValues: MailingFieldValue[];
  attachments: MailingAttachment[];
  /** The mailbox the message was sent from. */
  sentFrom: string;
  sentAt: string;
  /** The meeting this send was triggered from, when it was. */
  spotkanieId?: number | null;
  /**
   * Everyone this mail was addressed to. `jednostkaNazwa`/`jednostkaEmail` still
   * carry a readable summary (names / mailboxes joined with ", ") so old screens
   * and old rows read the same; absent in rows written before kinds had
   * recipients — those went to the unit in `jednostkaEmail` alone.
   */
  odbiorcy?: MailingOdbiorca[];
}

/**
 * SMTP credentials for the mailbox the app sends from. Machine-local (never
 * synced, never written to a backup) — see AppSettings.
 */
export interface MailingSmtpConfig {
  host: string;
  port: number;
  /** Implicit TLS (port 465). False ⇒ STARTTLS (port 587). */
  secure: boolean;
  user: string;
  /** Display name in the From header; falls back to the user when empty. */
  fromName: string;
  /** Send a copy to the sending mailbox, so a record lands in the inbox. */
  bccSelf: boolean;
}

/** What the UI needs to know about the stored SMTP config (password excluded). */
export interface MailingSmtpStatus extends MailingSmtpConfig {
  /** True when a password is stored on this machine. Never the password itself. */
  passwordSet: boolean;
}

/** Per-community outcome of one send, returned to the UI. */
export interface MailingSendResult {
  adresId: number;
  adresNazwa: string;
  jednostkaNazwa: string;
  jednostkaEmail: string;
  status: 'success' | 'error';
  errorMessage?: string;
  subject: string;
  attachments: MailingAttachment[];
  odbiorcy?: MailingOdbiorca[];
}

/**
 * Values the Kalendarz hands a letter — what the "… z kalendarza" fields and
 * "Adres zebrania" resolve to. Already spelled for the letter (dd.mm.rrrr, gg:mm)
 * so the preview, the PDF, the .eml and the sent mail cannot disagree. Built by
 * `buildKalendarzContext` in shared/mailing-template; every part may be empty
 * (a meeting with no location), and an empty part is then typed by hand.
 */
export interface MailingKalendarzContext {
  dataText: string;
  godzinaText: string;
  adresWspolnoty: string;
  adresZebrania: string;
}

/**
 * Values a meeting's version hands a letter made in the Zebrania module — what
 * the "… ze sprawozdania", "… z planu" and "Lista uchwał" fields resolve to.
 * Built by `buildZebranieContext` in shared/zebrania; already spelled for the
 * letter, so the editor, the PDF and the sent mail cannot disagree. A part the
 * version does not have (no statement linked, no plan yet) is empty, and the
 * field then shows as missing — these fields are never typed by hand.
 */
export interface MailingZebranieContext {
  /** The repair fund's balance at the statement's end ("12 345,60 zł"). */
  wynikFunduszuRemontowego: string;
  /** The running-costs result carried forward — advance "A"'s balance; a loss is negative. */
  saldoZaliczkiA: string;
  /**
   * The plan's lines that cover a loss. One ⇒ it is the value; several ⇒ the
   * letter picks one (its `klucz` is stored among the typed values).
   */
  pokrycieStraty: MailingZebranieOpcja[];
  /** The plan's advances by stretch of the year: one row per stretch with both rates. */
  zaliczki: { okres: string; zaliczkaA: string; zaliczkaB: string }[];
  /** The version's resolutions, in order, by their rendered titles. */
  uchwaly: string[];
}

/** One line a letter may pick for a field with several candidates. */
export interface MailingZebranieOpcja {
  /** What the choice is stored as — the line's name, stable across a regenerated plan. */
  klucz: string;
  etykieta: string;
  /** The amount as the letter prints it. */
  kwota: string;
}

/** What a letter is rendered for, beyond its text and the typed values. */
export interface MailingRecipientSource {
  /** Community the letter is about; null for a letter about none (custom addresses only). */
  adresId: number | null;
  /** The meeting it came from — its proxy and board members replace the community's. */
  spotkanieId?: number | null;
}

/**
 * "Pobierz jako e-mail / PDF": render one letter and save it to the user's
 * Downloads folder. Same rendering as a send; nothing goes over SMTP and nothing
 * is written to the mailing history.
 */
export interface MailingExportRequest {
  typ: MailingTyp;
  /** For the file name; the text below is the authority, as in a send. */
  templateName: string;
  temat: string;
  tresc: string;
  values: Record<string, string>;
  tableFields?: string[];
  kalendarz?: MailingKalendarzContext | null;
  /** The meeting version's statement, plan and resolutions — only for a letter made in Zebrania. */
  zebranie?: MailingZebranieContext | null;
  /** Community the letter is about — substitutes `{{Adres Wspólnoty}}` and picks recipients. */
  adresId: number | null;
  /** Used when `adresId` is null or no longer resolves (a standalone Zebranie). */
  adresNazwa?: string;
  spotkanieId?: number | null;
  adresaci: MailingAdresaci;
  /** Mailboxes (lower-cased) unticked for this letter. */
  wykluczeni?: string[];
  formats: ('pdf' | 'eml')[];
  /** Attach the letter as a PDF inside the .eml. Defaults to true. */
  attachPdf?: boolean;
}

export interface MailingExportResult {
  /** Absolute paths of the files written, in `formats` order. */
  files: { format: 'pdf' | 'eml'; filePath: string }[];
  /** Recipients written into the .eml's To header. */
  odbiorcy: MailingOdbiorca[];
}

/** Progress of a send, streamed to the renderer per community. */
export interface MailingProgressEvent {
  done: number;
  total: number;
  adresNazwa: string;
}

/* --------------------------- Kalendarz (spotkania) --------------------------- */

/**
 * An application account, as offered by the participant picker.
 *
 * Mirrored out of Supabase's `auth` schema into `public.app_users` by a trigger:
 * the publishable key cannot read `auth.users` (and must not be able to), so the
 * mirror is what the app sees — id, mailbox, display name, nothing else.
 */
export interface AppUser {
  id: string;
  email: string;
  /** From the account's metadata; most accounts are created without one. */
  displayName?: string | null;
  /**
   * The app's own name for the person, typed in Ustawienia → Użytkownicy.
   * Separate from `displayName` because the auth trigger owns that one and
   * overwrites it from the account metadata — see supabase/schema.sql.
   */
  firstName?: string | null;
  lastName?: string | null;
  /** `#rrggbb` chosen in Ustawienia → Użytkownicy; null = derived from the mailbox. */
  color?: string | null;
  /** What the person is responsible for, in a sentence — handed to the AI of "Poczta" to suggest who takes a mail. */
  zakres?: string | null;
  /** Takes no mail: the AI of "Poczta" never proposes the person (absent until poczta-ai-ulepszenia.sql is run). */
  pocztaWylaczona?: boolean | null;
  createdAt: string;
}

/**
 * A person's name — and the colour chosen for them — as they travel in a backup:
 * keyed by mailbox, never by id.
 *
 * The rows of `app_users` themselves are not restorable — a trigger owns them,
 * mirroring the Supabase accounts — but the names ARE authored in this app and
 * cannot be rebuilt from anything. So a restore carries them across and applies
 * them to whichever live account has that mailbox.
 */
/**
 * One person's notification switches (Ustawienia → Powiadomienia), keyed by
 * mailbox like everything else that belongs to a person. Lives in the cloud, so
 * the choice follows the account to any machine.
 */
export interface NotificationPrefsRow {
  email: string;
  prefs: NotificationPrefs;
}

export interface AppUserName {
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  /** The colour chosen for the person; absent in backups that predate colours. */
  color?: string | null;
  /** What the person is responsible for; absent in backups that predate the field. */
  zakres?: string | null;
  /** Takes no mail; absent in backups that predate the flag. */
  pocztaWylaczona?: boolean | null;
}

/**
 * A kind of meeting, defined by the user inside the calendar module. The colour
 * is part of the type rather than of the meeting: it is what makes a month of
 * meetings scannable, so every type carries one.
 */
export interface SpotkanieTyp {
  id: number;
  nazwa: string;
  /** `#rrggbb`. */
  kolor: string;
  opis: string;
  /**
   * How many days before a meeting of this kind its documents have to be out.
   *
   * A property of the KIND, not of one meeting: a community's annual assembly
   * has a notice period, an internal catch-up has none. Null means this kind
   * has no such rule — the deadline warning, its counter and its filter then
   * do not apply to these meetings at all.
   */
  dniNaDokumenty: number | null;
  createdAt: string;
}

/**
 * One participant, snapshotted from `AppUser` when the meeting is saved — so the
 * attendee list of a past meeting stays readable after an account is removed.
 */
export interface SpotkanieUczestnik {
  userId: string;
  email: string;
  /**
   * The name the person went by when the meeting was saved — their first and
   * last name once someone has been named, the account's own display name
   * before that. A snapshot on purpose: renaming a person later must not
   * rewrite who a past meeting says was in the room.
   */
  displayName?: string | null;
}

/**
 * Where meetings happen — a dictionary the office owns, the same shape as
 * `SpotkanieTyp`. Somewhere a meeting is held is a property of this world (a
 * community's own building, the ZGN office, the accountant's room), not
 * something to retype on every meeting.
 */
export interface SpotkanieLokalizacja {
  id: number;
  nazwa: string;
  /** Street address or "how to get there". Optional; shown under the name. */
  adres: string;
  opis: string;
  createdAt: string;
}

/**
 * Whether the meeting's date is settled or still being agreed.
 *
 * Confirmed is the default: every meeting written before this existed meant a
 * real date, and a tentative one is the deliberate exception.
 */
export type SpotkanieTerminStatus = 'potwierdzony' | 'wstepny';

/**
 * Materials for a meeting, handled like its documents. `brak`: none needed (the
 * form's "materials needed" unticked). `potrzebne`: needed, nothing marked yet —
 * where a meeting created in the app starts. Then the three steps the card's
 * buttons mark, each announced to everyone: ready to be prepared, prepared, sent.
 */
export type SpotkanieMaterialyStatus =
  | 'brak'
  | 'potrzebne'
  | 'do_przygotowania'
  | 'przygotowane'
  | 'wyslane';
export const SPOTKANIE_MATERIALY_STATUSES: readonly SpotkanieMaterialyStatus[] = [
  'brak',
  'potrzebne',
  'do_przygotowania',
  'przygotowane',
  'wyslane',
];
/** The step before each one — what "Cofnij" on the card goes back to. */
export const SPOTKANIE_MATERIALY_POPRZEDNI: Partial<
  Record<SpotkanieMaterialyStatus, SpotkanieMaterialyStatus>
> = {
  do_przygotowania: 'potrzebne',
  przygotowane: 'do_przygotowania',
  wyslane: 'przygotowane',
};

/** The three steps that are marked on the card — and notified. */
export type SpotkanieMaterialyKrok = 'do_przygotowania' | 'przygotowane' | 'wyslane';
export const SPOTKANIE_MATERIALY_KROKI: readonly SpotkanieMaterialyKrok[] = [
  'do_przygotowania',
  'przygotowane',
  'wyslane',
];

export interface Spotkanie {
  id: number;
  nazwa: string;
  /** Null once the type has been deleted; the meeting itself survives. */
  typId: number | null;
  /** Null when no community is attached, or once it has been deleted. */
  adresId: number | null;
  /** Kept alongside the id: a restore renumbers `adresy`, the name does not. */
  adresNazwa: string;
  /** Null when no location is attached, or once it has been deleted. */
  lokalizacjaId: number | null;
  /** Same reason as `adresNazwa`: the name is what survives a restore. */
  lokalizacjaNazwa: string;
  /** ISO instant. Date and time are one value — a meeting has both. */
  startsAt: string;
  /** ISO instant, or null for a meeting with no stated end. */
  endsAt: string | null;
  opis: string;
  uczestnicy: SpotkanieUczestnik[];
  terminStatus: SpotkanieTerminStatus;
  /**
   * The trail a moved date leaves. Set by the server when an edit actually
   * changes the start or the end — a meeting whose date moves is the one thing
   * in this module somebody has to be TOLD about, because everyone has already
   * written the old date down.
   *
   * `terminZmianaOdczytanaAt` is the acknowledgement: once a person says they
   * have seen it, the meeting goes back to looking ordinary and the record
   * stays readable in its details. Null everywhere ⇒ the date has not moved
   * since the meeting was created.
   */
  terminZmienionyAt: string | null;
  /** The start the meeting had before the last move. */
  terminZmienionyZ: string | null;
  terminZmienionyBy: string | null;
  terminZmianaOdczytanaAt: string | null;
  terminZmianaOdczytanaBy: string | null;
  /**
   * The day the materials have to be out by (`YYYY-MM-DD`), set on this meeting.
   * Null means "as the meeting's kind says" — its notice period before the start.
   */
  terminWysylki: string | null;
  /**
   * The city unit the meeting is with, or — with `zgnPelnomocnikId` set too —
   * one of that unit's proxies. Null when none. `zgnNazwa` is what the meeting
   * shows ("Jan Kowalski (ZGN Wola)" for a proxy), kept so a deleted unit or a
   * restore leaves the meeting readable. All absent in older rows and backups.
   */
  zgnJednostkaId: number | null;
  zgnPelnomocnikId: number | null;
  zgnNazwa: string;
  /**
   * The community's board members the meeting is with, filled in from the
   * community when it is picked and editable in the form. Absent in older rows
   * and backups — read as none.
   */
  zarzad: SpotkanieZarzadOsoba[];
  /** Absent in rows and backups written before the column existed — read as `brak`. */
  materialyStatus: SpotkanieMaterialyStatus;
  /** Who last moved the materials status, and when; null until somebody does. */
  materialyZmienioneAt: string | null;
  materialyZmienioneBy: string | null;
  /** E-mail of whoever created the meeting. */
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * What the add/edit form submits: a meeting minus everything the server owns.
 *
 * The date-change trail and the documents fields are excluded on purpose — they
 * are recorded by the actions that cause them (an edit that moves the date, a
 * tick on the meeting), never typed into the form.
 */
export type SpotkanieInput = Omit<
  Spotkanie,
  | 'id'
  | 'createdBy'
  | 'createdAt'
  | 'updatedAt'
  | 'terminZmienionyAt'
  | 'terminZmienionyZ'
  | 'terminZmienionyBy'
  | 'terminZmianaOdczytanaAt'
  | 'terminZmianaOdczytanaBy'
  | 'materialyStatus'
  | 'materialyZmienioneAt'
  | 'materialyZmienioneBy'
>;

/**
 * One Mailing send recorded against a meeting — the slim projection the
 * calendar shows. The full row lives in `mailing_history`, which stays the
 * authority on what actually went out.
 */
export interface SpotkanieMailing {
  id: number;
  spotkanieId: number;
  templateName: string;
  status: 'success' | 'error';
  errorMessage?: string;
  adresNazwa: string;
  jednostkaNazwa: string;
  jednostkaEmail: string;
  subject: string;
  /** File names only — the paths are in the mailing history itself. */
  attachmentNames: string[];
  sentFrom: string;
  sentAt: string;
}

/* ------------------------------- Zebrania -------------------------------- */

/**
 * Status of one version of a meeting's materials. Mirrors the meeting's own
 * materials status (see `zebranieStatusFromMaterialy` / `materialyFromZebranieStatus`
 * in shared/zebrania): the newest version and the meeting always say the same.
 */
export type ZebranieStatus = 'w_przygotowaniu' | 'przygotowane';
export const ZEBRANIE_STATUSES: readonly ZebranieStatus[] = ['w_przygotowaniu', 'przygotowane'];

/** The documents of a version, each marked ready on its own tab. */
export type ZebranieDokumentKlucz = 'zawiadomienie' | 'sprawozdanie' | 'plan' | 'uchwaly';
export const ZEBRANIE_DOKUMENTY: readonly ZebranieDokumentKlucz[] = [
  'zawiadomienie',
  'sprawozdanie',
  'plan',
  'uchwaly',
];
/** Which documents are marked ready; a missing key is "not yet". */
export type ZebranieGotowe = Partial<Record<ZebranieDokumentKlucz, boolean>>;

/**
 * Kind of material a version holds: the meeting notice (at most one) or a
 * resolution (as many as the meeting needs, in the order they are kept).
 */
export type ZebranieMaterialRodzaj = 'zawiadomienie' | 'uchwala';

/**
 * One prepared document — the meeting notice or a resolution. Self-contained: the
 * text is copied from the template when the material is created and edited here,
 * so changing or deleting the template later never rewrites a prepared document.
 * A resolution carries recipients it never uses (it is not mailed); they stay at
 * the defaults so both kinds share one shape and one jsonb column.
 */
export interface ZebranieMaterial {
  /** Stable within the version (uuid). */
  id: string;
  rodzaj: ZebranieMaterialRodzaj;
  typ: MailingTyp;
  /** Informational: the template the text started from. Null once it is gone. */
  szablonId: number | null;
  szablonNazwa: string;
  temat: string;
  /** Body HTML with `{{field}}` placeholders, as edited for this meeting. */
  tresc: string;
  /** Values typed in the visual editor, keyed by field name. */
  values: Record<string, string>;
  tableFields: string[];
  adresaci: MailingAdresaci;
  /** Mailboxes (lower-cased) unticked for this letter. */
  wykluczeni: string[];
  updatedAt: string;
  updatedBy: string;
  /** Downloads made from it, newest last — a record, not the files themselves. */
  pobrania: { at: string; by: string; pliki: string[] }[];
}

/**
 * One version of a meeting's materials — 1.0 first, then revisions 1.1, 1.2 …
 * after corrections. A new revision starts as a copy of the newest one. Every
 * version stays editable.
 */
export interface ZebranieWersja {
  id: number;
  zebranieId: number;
  major: number;
  minor: number;
  /** The revision's own name ("Po uwagach zarządu"); empty means just "Wersja 1.1". */
  nazwa: string;
  status: ZebranieStatus;
  /** What changed in this revision, in the author's words. */
  opis: string;
  materialy: ZebranieMaterial[];
  /**
   * Each document marked ready on its own. `status` is derived from it:
   * "przygotowane" only once every document is (see `wersjaStatusFromGotowe`).
   */
  gotowe: ZebranieGotowe;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
  /** The financial statement this version presents. */
  sprawozdanie: ZebranieSprawozdanie | null;
  /**
   * The statement was unlinked by hand: the tab no longer links one by itself
   * (see `sprawozdanieDlaZebrania`) until someone links one again.
   */
  sprawozdanieOdlaczone: boolean;
  /** The budget plan drafted from it. */
  plan: PlanGospodarczy | null;
}

/**
 * A meeting's materials being prepared ("Zebrania").
 *
 * Linked to a Kalendarz meeting (1:1) or standalone. When linked, the date,
 * community and location are READ FROM THE MEETING through `spotkanieId` — the
 * columns below are then only a fallback snapshot (refreshed when the meeting is
 * deleted, so the entry still says what it was about). When standalone, they
 * are the entry's own data, typed in the Zebrania module.
 */
export interface Zebranie {
  id: number;
  /** Null for a standalone entry, or once the meeting was deleted. */
  spotkanieId: number | null;
  nazwa: string;
  adresId: number | null;
  adresNazwa: string;
  lokalizacjaId: number | null;
  lokalizacjaNazwa: string;
  /** Location's street address, snapshotted alongside its name. */
  lokalizacjaAdres: string;
  startsAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  /** Oldest first; the last one is the current version. Never empty for a saved entry. */
  wersje: ZebranieWersja[];
}

/** What the standalone form edits. A linked entry's data comes from its meeting. */
export type ZebranieInput = Pick<
  Zebranie,
  | 'nazwa'
  | 'adresId'
  | 'adresNazwa'
  | 'lokalizacjaId'
  | 'lokalizacjaNazwa'
  | 'lokalizacjaAdres'
  | 'startsAt'
>;

/** What a version's edit form submits. */
export interface ZebranieWersjaInput {
  opis: string;
  materialy: ZebranieMaterial[];
}

/* ---------------------- Sprawozdania i plany gospodarcze ---------------------- */

/**
 * One row of a statement section: its label and one amount per column (null
 * where the column is empty). `podsumowanie` marks the rows under the section's
 * closing rule — "Razem", "Stan na dzień …", "Wynik finansowy …".
 */
export interface SprawozdanieWiersz {
  nazwa: string;
  kwoty: (number | null)[];
  podsumowanie: boolean;
  /** Printed in bold in vDom — the figures the section ends on. */
  wyroznienie: boolean;
  /** A row merged for a meeting (`SprawozdanieLaczenie`): the names of the rows it sums, as printed. */
  polaczone?: string[];
  /**
   * A subcategory made for a meeting: 'naglowek' is its heading row (its name and
   * the sums of its rows), 'pozycja' a row under it. Absent = a row of the section.
   */
  podkategoria?: 'naglowek' | 'pozycja';
}

/** One numbered section of a statement ("1. Fundusz remontowy", "Informacja o kredytach" …). */
export interface SprawozdanieSekcja {
  tytul: string;
  /** Column headings, left to right ("Przychód", "Koszty"). */
  kolumny: string[];
  wiersze: SprawozdanieWiersz[];
  /** An amount printed on the heading line itself ("4. Środki pieniężne 98.472,96"). */
  kwotaNaglowka: number | null;
}

/**
 * A community's financial statement, read from a vDom "RozliczenieWsp" PDF.
 * Kept as the sections vDom printed rather than a fixed schema: the content
 * changes between communities and years, the layout does not.
 */
export interface Sprawozdanie {
  nrWsp: number | null;
  /** The title as printed: "Wspólnota Mieszkaniowa Kolberga 8". */
  nazwa: string;
  /** ISO dates (YYYY-MM-DD). */
  okresOd: string;
  okresDo: string;
  powierzchnia: number | null;
  powierzchniaCo: number | null;
  sredniaLiczbaOsob: number | null;
  sekcje: SprawozdanieSekcja[];
  /** vDom's print stamp ("2026.10.02 10:43"). */
  wydruk: string;
}

/** A statement in the shared library — every community of every uploaded file. */
export interface SprawozdanieZapisane {
  id: number;
  nrWsp: number | null;
  nazwa: string;
  okresOd: string;
  okresDo: string;
  plikNazwa: string;
  importedAt: string;
  importedBy: string;
  /** Left out of the list; read one by id. */
  dane?: Sprawozdanie;
}

/** What one upload did: how many communities it held, and the library rows they became. */
export interface SprawozdaniaImportResult {
  plikNazwa: string;
  zapisane: SprawozdanieZapisane[];
}

/** "Pobierz PDF" / "Pobierz Excel" of a library statement, outside any meeting. */
export interface SprawozdanieExportRequest {
  sprawozdanieId: number;
  format: ZebranieDokumentFormat;
  /** The PDF opens with its introduction unless this is false. */
  wstep?: boolean;
}

/** A download made from a document — who, when, which files. */
export interface DokumentPobranie {
  at: string;
  by: string;
  pliki: string[];
}

/**
 * The statement one version of a meeting presents: a link to a library row
 * (`zebrania_wersje.sprawozdanie_id`). The figures and the file name are read
 * from the library — the Sprawozdania module is the source of truth, and a
 * newer print uploaded there shows here at once. The rest is the version's own.
 */
export interface ZebranieSprawozdanie {
  /** The library row's, as read with the version. */
  dane: Sprawozdanie;
  plikNazwa: string;
  /** The library row linked. */
  sprawozdanieId: number;
  /** When and by whom the statement was linked to the version. */
  dodano: string;
  dodal: string;
  pobrania: DokumentPobranie[];
  /** The introduction as edited for this version; null = the one computed from the figures. */
  wstep: SprawozdanieWstepTekst | null;
  /** Rows merged under one name for this version — applied over `dane` by `sprawozdanieWersji`. */
  laczenia: SprawozdanieLaczenie[];
  /** Rows grouped under a subcategory heading, over the merged rows — applied after `laczenia`. */
  podkategorie: SprawozdanieLaczenie[];
}

/**
 * The two ways a version regroups its statement's rows: merged into one row,
 * or kept and put under a subcategory heading ("Remonty bieżące").
 */
export type SprawozdanieGrupowanie = 'laczenia' | 'podkategorie';

/**
 * Item rows of one section shown as one (a merge), or under one heading (a
 * subcategory), under a name given for the meeting
 * ("Pomieszczenie zsypu" + "Czynsz części wspólnej" → "Najem części wspólnych").
 * Rows are named, not numbered: a newer print of the statement replaces the
 * library row in place, and its rows may sit elsewhere.
 */
export interface SprawozdanieLaczenie {
  /** The section's title, as printed. */
  sekcja: string;
  /** The rows' names, as printed — two or more, item rows only. */
  wiersze: string[];
  nazwa: string;
}

/** A merge the AI suggests — nothing is stored until somebody accepts it. */
export interface SprawozdanieLaczeniePropozycja extends SprawozdanieLaczenie {
  uzasadnienie: string;
}

/** The words of a statement's introduction, as someone edited them. The headline figures stay computed. */
export interface SprawozdanieWstepTekst {
  akapit: string;
  uwagi: string[];
}

/** Where a statement row goes in the budget plan. */
export type PlanKategoriaKosztu =
  | 'remonty'
  | 'energia'
  | 'porzadek'
  | 'zarzadzanie'
  | 'zarzad'
  | 'ubezpieczenie'
  | 'pozostale';
export type PlanKategoriaPrzychodu = 'reklamy' | 'pozytki' | 'inne';
/** A fixed line of the form plans had before they copied the statement — read only to convert those plans. */
export type PlanKategoria = PlanKategoriaKosztu | PlanKategoriaPrzychodu;

/**
 * Settings of the Zebrania module, shared by everyone. (Stored settings may
 * still carry `slownik` — the dictionary of plan lines, gone since the plan
 * copies the statement's items; it is ignored.)
 */
export interface ZebraniaUstawienia {
  /** Default number of the resolution adopting the plan; `{rok}` is the plan's year. */
  uchwalaPlanNr: string;
  /** Planned costs are rounded up to this (zł). */
  zaokraglenie: number;
  /**
   * The template meeting ("Zebranie-szablon"), named by its community — by NAME,
   * like the dashboard tables, so it survives a restore that renumbers rows.
   * Resolved live to that community's newest meeting holding materials (see
   * `zrodloSzablonu`): every new meeting starts with its notice and resolutions,
   * and a new plan with its cost rise and own growths. '' = no template.
   */
  szablonAdresNazwa: string;
}

/** One stretch of the year at one advance rate: "I–III at 2,50 zł/m²". */
export interface PlanOkresZaliczki {
  miesiace: number;
  stawka: number;
}

/** A repair paid from the repair fund, typed in by hand. */
export interface PlanRemontFR {
  id: string;
  opis: string;
  kwota: number;
}

/**
 * A position of the plan — a copy of an item of the statement's "Koszty
 * eksploatacji" (after the meeting version's merges and subcategories), with
 * the amount planned for it. A position typed in by hand has no printed rows.
 */
export interface PlanPozycja {
  id: string;
  strona: 'przychod' | 'koszt';
  nazwa: string;
  /** The rows as printed by vDom it stands for — what a regenerate matches by. Empty = typed in by hand. */
  wiersze: string[];
  /** The subcategory it sits under, as in the statement; '' = none. */
  grupa: string;
  /** Last year's amount for a full year (scaled up when the statement covers less). */
  kwotaRoczna: number;
  /** The planned amount — drafted from `kwotaRoczna`, then the user's. */
  kwota: number;
  /**
   * A statement cost's own growth over last year (%), e.g. 0 for a fixed
   * contract; absent = it shares the plan's index with the other costs.
   */
  wzrost?: number;
}

/**
 * The budget plan of one meeting version — generated from its statement, then
 * edited. Holds the inputs only; every total and per-m² figure is derived
 * (`planSumy` in shared/plan-gospodarczy), so an edit can never leave a stale sum.
 */
export interface PlanGospodarczy {
  rok: number;
  /** "ul. Kolberga 8 w Warszawie". */
  nieruchomosc: string;
  uchwalaNr: string;
  /** Date of the balances (the statement's end), ISO. */
  stanNaDzien: string;
  powierzchnia: number;
  miastoM2: number;
  pozytkiM2: number;
  /* Część I — zaliczka "A" */
  saldoA: number;
  /**
   * A positive balance of advance "A" moved over to the repair fund — part I
   * gives it up ("przeksięgowanie na f. remontowy"), part II takes it in. A
   * negative balance is always covered by the fund, flag or not.
   */
  saldoANaFundusz?: boolean;
  zaliczkaA: PlanOkresZaliczki[];
  /** Income (besides advance "A") and costs of part I — the statement's items, in its order. */
  pozycje: PlanPozycja[];
  /* Część II — zaliczka "B" (fundusz remontowy) */
  saldoB: number;
  zaliczkaB: PlanOkresZaliczki[];
  inneWplywyB: number;
  kredyt: number;
  remontyFR: PlanRemontFR[];
  /**
   * The reasons for the advance rates, by advance: an applied AI proposal's,
   * as the manager then edited them. For the manager only — not printed.
   * Absent = none (the rates were typed in or balanced by hand).
   */
  uzasadnienieA?: string;
  uzasadnienieB?: string;
  /* Provenance */
  wskaznik: number;
  sprawozdanieOkres: { od: string; do: string };
  zmieniono: string;
  zmienil: string;
  pobrania: DokumentPobranie[];
}

/** The AI's proposal of the advance "A" rate — applied to the plan only when the user says so. */
export interface PlanZaliczkaAiPropozycja {
  /** The year's stretches with their rate (zł/m² a month); their months add up to 12. */
  okresy: PlanOkresZaliczki[];
  /** Why this rate — a few sentences in Polish, for the manager. */
  uzasadnienie: string;
}

/**
 * The plan an editor started from, sent with its save: the plan's `zmieniono`
 * as loaded (null = there was no plan yet). A plan saved since by somebody
 * else is refused instead of overwritten.
 */
export interface PlanExpected {
  zmieniono: string | null;
}

/**
 * A budget plan of the Plany gospodarcze module — made outside any meeting,
 * from a library statement, for a community and year Zebrania has no plan for.
 */
export interface PlanWlasny {
  id: number;
  /** The community's vDom number — with `rok`, what tells plans apart. */
  nrWsp: number;
  /** The statement's printed name ("Wspólnota Mieszkaniowa Kolberga 8"). */
  nazwa: string;
  rok: number;
  plan: PlanGospodarczy;
  /**
   * The plan's own part of the statement it was drafted from — as a meeting
   * version keeps it: merges, subcategories, the introduction, downloads. The
   * statement itself is the library's row of the community and the plan's
   * period (`plan.sprawozdanieOkres`).
   */
  sprawozdanie: PlanSprawozdanieMeta;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

/** What a plan of the Plany gospodarcze module keeps of its statement. */
export interface PlanSprawozdanieMeta {
  pobrania: DokumentPobranie[];
  wstep: SprawozdanieWstepTekst | null;
  laczenia: SprawozdanieLaczenie[];
  podkategorie: SprawozdanieLaczenie[];
}

/** Whose statement is regrouped or introduced: a meeting version's, or a Plany gospodarcze plan's. */
export type SprawozdanieCel = { wersjaId: number } | { planId: number };

/** "Pobierz PDF" / "Pobierz Excel" of a plan of the Plany gospodarcze module, or of its statement. */
export interface PlanWlasnyExportRequest {
  planId: number;
  format: ZebranieDokumentFormat;
  /** Absent = the plan. */
  dokument?: 'plan' | 'sprawozdanie';
  /** The statement's PDF: open with the introduction (default yes). */
  wstep?: boolean;
}

/* ============================ Podatki — nieruchomości ============================ */

/**
 * The kinds of land the DN-1 taxes separately (part D.1, poz. 33–44). Each has
 * its own rate in the city's resolution; a ZDN-1 row says which one it is.
 */
export type GruntRodzaj = 'dzialalnosc' | 'wody' | 'pozostale' | 'rewitalizacja';

/** An address as the DN-1 asks for it (poz. 15–23 seat, 24–32 delivery). */
export interface PodatekAdres {
  kraj: string;
  wojewodztwo: string;
  powiat: string;
  gmina: string;
  ulica: string;
  nrDomu: string;
  nrLokalu: string;
  miejscowosc: string;
  kodPocztowy: string;
}

/** One plot of land: a row of the ZDN-1 attachment (part B.1, columns a–g). */
export interface PodatekGrunt {
  rodzaj: GruntRodzaj;
  /** a — "Położenie (adres, w tym dzielnica)". */
  polozenie: string;
  /** b — land register number(s), as typed ("WA1M/00012345/6"). */
  ksiegaWieczysta: string;
  /** c — precinct (obręb), with the map sheet when plots are numbered per sheet. */
  obreb: string;
  /** d — plot number(s). */
  dzialka: string;
  /** e — area in m² (in ha for land under water). Null = not known yet. */
  powierzchnia: number | null;
  /** g — form of holding: własność, użytkowanie wieczyste, posiadanie zależne… */
  formaWladania: string;
}

/** A downloaded DN-1 — who made the file and when. */
export interface PodatekPobranie {
  at: string;
  by: string;
  plik: string;
  /** Set when the file was signed in the app with a qualified certificate. */
  podpis?: PodpisSlad;
}

/** "Zaksięgowane w DOM" — the declaration's tax is posted in the DOM program; who ticked it and when. */
export interface PodatekDom {
  at: string;
  by: string;
}

/**
 * Everything one community's DN-1 for one year says, field by field. The amounts
 * (D.1 tax, poz. 97–111) are not stored: they follow from the plots and the
 * year's rates (`PodatkiStawki`), so a corrected rate reaches every declaration.
 */
export interface PodatekNieruchomosciDane {
  /** Poz. 4 — the tax authority's name and address. */
  organ: string;
  /** Poz. 5 — 1 złożenie deklaracji, 2 korekta deklaracji. */
  cel: 1 | 2;
  /** Poz. 6 — the month (1–12) the declaration applies from. */
  okresOd: number;
  /** Poz. 7 — 1 właściciel/użytkownik wieczysty/posiadacz, 2 współwłaściciel… */
  rodzajPodmiotu: 1 | 2;
  /** Poz. 8 — 1 osoba fizyczna, 2 osoba prawna, 3 jednostka organizacyjna. */
  rodzajPodatnika: 1 | 2 | 3;
  /** Poz. 9 / 10. */
  nazwaPelna: string;
  nazwaSkrocona: string;
  /** Poz. 11 — digits only. */
  regon: string;
  /** C.2 — seat (poz. 15–23). */
  siedziba: PodatekAdres;
  /** C.3 — delivery address (poz. 24–32), only when different from the seat. */
  doreczenia: PodatekAdres;
  /** D.1 and the ZDN-1 rows: the plots, each with its kind of land. */
  grunty: PodatekGrunt[];
  /** Poz. 98 — tax for the months a correction does not cover. Korekta only. */
  kwotaNieobjeta: number | null;
  /** G — contact (poz. 114–116). */
  telefon: string;
  email: string;
  /** Poz. 116 — "Inne (np. określenie zdarzenia…)". */
  inne: string;
  /** H.2 — the person signing for the community (poz. 121–123). */
  reprezentant: { imie: string; nazwisko: string; dataWypelnienia: string | null };
  /** Every PDF made of this declaration, oldest first. */
  pobrania: PodatekPobranie[];
  /** Ticked as posted in DOM — a statement of the user, set from the list, never from the form. */
  dom: PodatekDom | null;
}

/** One community's DN-1 data for one tax year. NIP and year tell rows apart. */
export interface PodatekNieruchomosci {
  id: number;
  /** Poz. 1 — the community's NIP, digits only. */
  nip: string;
  /** Poz. 3. */
  rok: number;
  dane: PodatekNieruchomosciDane;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

/** Rates of one year, per kind of land: zł per m² (per ha for land under water). */
export type PodatkiStawkiDane = Record<GruntRodzaj, number | null>;

/**
 * The year's rates from the city council's resolution — shared by every
 * declaration of that year. Rates carried over from the previous year stay
 * `potwierdzone: false` until somebody checks and saves them.
 */
export interface PodatkiStawki {
  rok: number;
  stawki: PodatkiStawkiDane;
  potwierdzone: boolean;
  updatedAt: string;
  updatedBy: string;
}

/** What "Importuj z Excela" did with the file. */
export interface PodatkiImportResult {
  plikNazwa: string;
  /** Declarations added, per year. */
  dodane: number;
  /** Rows of a community and year that already had a declaration — left alone. */
  istniejace: number;
  /** Rows the file could not use (no NIP, no year). */
  pominiete: number;
  lata: number[];
}

/** "Pobierz wszystkie" of one year — one PDF per community into one folder. */
export interface PodatkiPdfWszystkieResult {
  folder: string;
  zapisane: number;
  /** Communities whose declaration cannot be printed yet, with the reason. */
  pominiete: { nazwa: string; powod: string }[];
}

/* ================================ Podatki — PIT ================================ */

/** What "Importuj z plików XML" did with the folder of e-Deklaracje files. */
export interface PodatkiPitImportResult {
  folder: string;
  plikow: number;
  /** Communities added to the year. */
  dodane: number;
  /** Communities the year already had — left alone. */
  istniejace: number;
  osoby: number;
  /** People that need a look before they can be filed (wrong PESEL, year, amounts…). */
  doPrzegladu: number;
  pominiete: { plik: string; powod: string }[];
  ostrzezenia: string[];
}

/** What reading the filled Excel back did. */
export interface PodatkiPitExcelResult {
  plikNazwa: string;
  /** People / PIT-4Rs whose amounts changed. */
  zmienione: number;
  /** Rows the file could not use, with the reason. */
  pominiete: { wiersz: number; powod: string }[];
  ostrzezenia: string[];
}

/** One file of "Pobierz" / signing — which document it came from and where it went. */
export interface PodatkiPitPlik {
  /** Document id (`dokumentId`). */
  id: string;
  nazwa: string;
  sciezka: string;
}

/** "Pobierz" / "Podpisz" of ticked documents — what was written, what was not and why. */
export interface PodatkiPitPlikiResult {
  folder: string;
  zapisane: PodatkiPitPlik[];
  /** Not made, with the reason: a blocking problem, or the file failed. */
  pominiete: { id: string; nazwa: string; powod: string }[];
  /** The certificate that signed; null for plain files. */
  podpis: PodpisSlad | null;
  /** A signing run stopped early (card pulled out, "Przerwij") — why. */
  przerwano: string | null;
  /** Left unsigned because the run stopped. */
  niepodpisane: { id: string; nazwa: string }[];
  /** The signing run asked to send: one entry per signed XML, sent or held back. Absent elsewhere. */
  wysylki?: PodatkiPitWysylkaWynik[];
}

/** What happened to one PIT document sent to the e-Deklaracje gateway (or held back from it). */
export interface PodatkiPitWysylkaWynik {
  /** The document's id (`dokumentId`). */
  id: string;
  nazwa: string;
  srodowisko: EDeklaracjeSrodowisko;
  /** Null: the gateway did not take it (network, transmission error) or it was not sent at all. */
  refId: string | null;
  /** The gateway's status; null when it was never reached or the document was held back. */
  status: number | null;
  opis: string;
  /** No answer after the request went out — the gateway may have taken it; recorded as uncertain. */
  niepewna?: boolean;
  /** Sent, but the answer could not be saved on the document — `opis` carries the refId. */
  niezapisana?: boolean;
}

/** "Sprawdź UPO" of PIT documents (or the automat): what the gateway said this time. */
export interface PodatkiPitUpoResult {
  /** `zmiana`: the status differs from the one stored before this check. */
  wyniki: (PodatkiPitWysylkaWynik & { upoSciezka: string | null; zmiana: boolean })[];
  /** Sends that could not be asked about (network) — with the reason. */
  bledy: { id: string; nazwa: string; powod: string }[];
  /** The rows as they now are. */
  rekordy: PodatekPit[];
  folder: string;
}

/** Progress of signing PIT documents, sent before each one. */
export interface PodatkiPitPostep {
  zrobione: number;
  wszystkie: number;
  nazwa: string;
}

/* ================================ Podatki — ZUS ================================ */

/** What "Importuj KEDU z Płatnika" did with the chosen files. */
export interface PodatkiZusImportResult {
  plikow: number;
  dokumentow: number;
  dodaniPlatnicy: number;
  /** Payers already in the register that the files added people, titles or family members to. */
  zmienieniPlatnicy: number;
  /** People of the new and changed payers. */
  osoby: number;
  dodaneRozliczenia: number;
  /** Months the register already had — left alone. */
  istniejaceRozliczenia: number;
  /** People and months that need a look before their documents can be made. */
  doPrzegladu: number;
  pominiete: { plik: string; powod: string }[];
  ostrzezenia: string[];
}

/** What "Pobierz" makes of the ticked documents. */
export interface PodatkiZusPlikiOpcje {
  /** One KEDU per document, one KEDU with all of them (a single import in Płatnik), or none. */
  kedu: 'osobno' | 'razem' | 'brak';
  /** The printout of each month's settlement. */
  pdf: boolean;
}

/** "Pobierz" of ticked ZUS documents — what was written, what was not and why. */
export interface PodatkiZusPlikiResult {
  folder: string;
  zapisane: { id: string; nazwa: string; sciezka: string }[];
  pominiete: { id: string; nazwa: string; powod: string }[];
}

/** What happened to one document sent to ZUS (EWD) — or held back from it after it was signed. */
export interface PodatkiZusWysylkaWynik {
  /** The month list's document id. */
  id: string;
  nazwa: string;
  srodowisko: ZusSrodowisko;
  /** The stored send; null when nothing was recorded (held back before the reservation, or no database). */
  wysylkaId: number | null;
  /** ZUS's id of the przesyłka; null when ZUS did not take it (or no answer came). */
  idPrzesylki: string | null;
  opis: string;
  /** No answer after the request went out — ZUS may have taken it; recorded as uncertain. */
  niepewna?: boolean;
  /** Sent, but the answer could not be saved — `opis` carries the id, the one trace of it. */
  niezapisana?: boolean;
}

/**
 * "Wyślij do ZUS" — what one PIN signed and sent. Every document ticked is in exactly one of `wysylki`,
 * `pominiete` (held back before the PIN, or failed on its own) and `niepodpisane` (the run stopped).
 */
export interface PodatkiZusWyslijResult {
  /** Where the KEDU files that went are saved; '' when none. */
  folder: string;
  podpis: PodpisSlad | null;
  wysylki: PodatkiZusWysylkaWynik[];
  pominiete: { id: string; nazwa: string; powod: string }[];
  przerwano: string | null;
  niepodpisane: { id: string; nazwa: string }[];
}

/** "Sprawdź potwierdzenia" (or the automat): what ZUS answered about the sends asked about. */
export interface PodatkiZusPotwierdzeniaResult {
  wyniki: {
    wysylkaId: number;
    nazwa: string;
    srodowisko: ZusSrodowisko;
    /** Taken, refused, or no confirmation yet. */
    etap: 'przyjeta' | 'odrzucona' | 'czeka';
    opis: string;
    /** The confirmation saved this time, else null. */
    plik: string | null;
    /** The confirmation came now (the send's state changed). */
    zmiana: boolean;
  }[];
  bledy: { wysylkaId: number; nazwa: string; powod: string }[];
  /** The folder a confirmation was saved to this time; '' when none. */
  folder: string;
  /** The sends as they now are — the window swaps them in. */
  wysylki: ZusWysylka[];
}

/* ============================== Podatki — CIT-8 ============================== */

/**
 * Where a row of a financial statement goes in the CIT-8. A community's income
 * from running the housing stock is exempt (art. 17 ust. 1 pkt 44) — the owners'
 * charges, the repair fund — while renting out common parts, advertising on the
 * building and bank interest are taxed. Which row is which is the dictionary's
 * (and, row by row, the accountant's) call, never the code's.
 */
export type CitKategoria =
  /** Income from outside the housing stock's upkeep: rent, adverts, interest. */
  | 'przychod_opodatkowany'
  /** Income from running the housing stock: owners' advances, the repair fund. */
  | 'przychod_zwolniony'
  /** A cost that belongs wholly to the taxed income. */
  | 'koszt_opodatkowany'
  /** A cost that belongs wholly to the exempt income. */
  | 'koszt_zwolniony'
  /** A cost shared by both — split by the share of taxed income in all income. */
  | 'koszt_wspolny'
  /** Not a tax-deductible cost (transfers to funds, fines…). Left out. */
  | 'niekoszt'
  /** Not a flow of the year at all: opening balances, carried-over results. */
  | 'pomin';

/** Which column of the statement a row's amount comes from. */
export type CitStrona = 'przychod' | 'koszt';

/** Who said which category a row has. A suggestion of the AI counts only once somebody confirmed it. */
export type CitZrodloKlasyfikacji = 'regula' | 'ai' | 'reczne';

/** One decision on a statement row, kept in the declaration it was made for. */
export interface CitKlasyfikacja {
  /** Null = cleared by hand: the row waits for a decision (or the AI) even though a rule or the default would sort it. */
  kategoria: CitKategoria | null;
  zrodlo: CitZrodloKlasyfikacji;
  /** False only for an AI suggestion nobody has accepted yet. */
  potwierdzona: boolean;
  /** The AI's reason, shown next to its suggestion. */
  uzasadnienie?: string;
}

/** A dictionary rule: a row whose name contains `fraza` (accents and case ignored) gets `kategoria`. First match wins. */
export interface CitSlownikRegula {
  id: string;
  fraza: string;
  /** Which column the rule applies to — "Zaliczka A" is income, never a cost. */
  strona: CitStrona;
  kategoria: CitKategoria;
  /** Who put the rule in — absent on the built-in rules. Stamped by the main process on save. */
  dodal?: string;
  /** When it was put in (ISO timestamp); absent on the built-in rules. */
  dodano?: string;
}

/** The module's settings — one row for the whole office. */
export interface PodatkiCitUstawienia {
  slownik: CitSlownikRegula[];
}

/** The statement a declaration was drawn from — a snapshot, so a later upload never rewrites a filed return. */
export interface PodatekCitSprawozdanie {
  /** The library row it was taken from (informational — the row may be replaced later). */
  zrodloId: number | null;
  dane: Sprawozdanie;
  plikNazwa: string;
  dodano: string;
  dodal: string;
}

/** Everything one community's CIT-8 for one year says. The amounts follow from the statement and the decisions below. */
export interface PodatekCitDane {
  /** Poz. 1 — the community's NIP, digits only. Typed once; later years carry it over. */
  nip: string;
  /** Poz. 6 — the tax office the return is addressed to. */
  urzad: string;
  /** Poz. 6 as e-Deklaracje knows it — the office's four-digit code ("1433"); the XML carries only this. */
  kodUrzedu: string;
  /** Poz. 7 — 1 złożenie zeznania, 2 korekta zeznania. */
  cel: 1 | 2;
  /** Poz. 8 — only for a correction: 1 art. 81 Ordynacji, 2 art. 81b § 1a. */
  rodzajKorekty: 1 | 2 | null;
  /** Poz. 9. */
  nazwaPelna: string;
  /** B.2 — seat (poz. 10–18). */
  siedziba: PodatekAdres;
  /** The statement the figures come from; null until one is attached. */
  sprawozdanie: PodatekCitSprawozdanie | null;
  /**
   * A statement that does not span the whole year may be used on purpose (a test,
   * a mid-year estimate). The person accepts it for the period it covers —
   * "<od>|<do>" of the statement — so attaching another statement asks again.
   */
  zaakceptowanyOkres: string | null;
  /** Decisions on statement rows, by row key (`klucz` of `PozycjaCit`) — what overrides the dictionary. */
  klasyfikacja: Record<string, CitKlasyfikacja>;
  /** Poz. 142 — the rate: 9% for a small taxpayer, 19% otherwise. */
  stawka: 9 | 19;
  /** Poz. 28 — advances paid quarterly instead of monthly. */
  zaliczkiKwartalne: boolean;
  /**
   * Advances paid, whole złoty, by month (index 0 = January). With quarterly
   * advances only the quarter-ending months (3, 6, 9, 12) are used.
   */
  zaliczki: (number | null)[];
  /** Poz. 325, 327 — who is responsible for the calculation, and the day the return was filled in. */
  reprezentant: { imie: string; nazwisko: string; dataWypelnienia: string | null };
  /** Poz. 328 — that person's phone. */
  telefon: string;
  /** Every file made of this return (PDF and XML, plain or signed), oldest first. */
  pobrania: PodatekPobranie[];
  /**
   * Every sending of the signed XML to the e-Deklaracje gateway (test or production), oldest first — with the
   * gateway's refId, last status and the UPO. Written by the main process only, like `pobrania`.
   */
  wysylki: EDeklaracjeWysylka[];
  /**
   * Ticked as filed with the tax office — a statement of the user, set from the list, never from the form; also
   * set by the app when the production gateway issues the UPO.
   */
  zlozone: PodatekDom | null;
}

/**
 * One community's CIT-8 for one tax year. The community is one of the Adresy
 * list, kept by NAME (like the dashboard and Zebrania tables) so the row
 * survives a backup restore that renumbers `adresy`.
 */
export interface PodatekCit {
  id: number;
  /** `Adres.nazwa` of the community the return belongs to. */
  adresNazwa: string;
  /** Poz. 4 and 5 — the calendar year. */
  rok: number;
  dane: PodatekCitDane;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

/** "Pobierz wszystkie" of one year's CIT-8s — the XML and / or PDF of each community into one folder. */
export interface PodatkiCitPlikiResult {
  folder: string;
  /** Returns with at least one file written. */
  zapisane: number;
  pominiete: { nazwa: string; powod: string }[];
}

/** One statement row for the AI to sort. */
export interface CitAiPozycja {
  klucz: string;
  nazwa: string;
  strona: CitStrona;
  sekcja: 'fundusz' | 'eksploatacja';
  kwota: number;
  /** The amount is INTER-EJ's or holds it (`PozycjaCit.kwotaUkryta`) — the model gets the name only. */
  ukryta?: boolean;
  /**
   * The dictionary's current category for the row — set only by the rules'
   * check, where the model keeps it unless it is clearly wrong.
   */
  regula?: CitKategoria;
}

/** The AI's suggestion for one row. */
export interface CitAiPropozycja {
  klucz: string;
  kategoria: CitKategoria;
  uzasadnienie: string;
  /**
   * The model's two independent passes disagreed, or only one answered: a hint
   * for the accountant, never a category to apply by itself.
   */
  niepewne?: boolean;
  /** The other pass's answer when the two disagreed. */
  alternatywa?: { kategoria: CitKategoria; uzasadnienie: string };
}

/** One classification run's suggestions. */
export interface CitAiWynik {
  propozycje: CitAiPropozycja[];
}

/** A dictionary rule as the AI sees it: the office's own decision, an example to follow. */
export type CitAiPrzyklad = Pick<CitSlownikRegula, 'fraza' | 'strona' | 'kategoria'>;

/* ======================= Podpis kwalifikowany (karta Szafir) ======================= */

/**
 * A certificate on the card. Only the public objects are listed — the private
 * key behind it shows up after the PIN, so it is looked up at signing time.
 */
export interface PodpisCertyfikat {
  /** CKA_ID, hex — pairs the certificate with its private key. */
  id: string;
  /** Who it was issued to: "Jan Kowalski". */
  podmiot: string;
  /** The issuer's name: "COPE SZAFIR - Kwalifikowany". */
  wystawca: string;
  /** Hex, as the issuer prints it. */
  numerSeryjny: string;
  waznyOd: string;
  waznyDo: string;
  /** Carries the EU qualified-certificate statement (QcCompliance). */
  kwalifikowany: boolean;
  /** Key usage allows signing documents (non-repudiation). */
  doPodpisu: boolean;
  klucz: 'rsa' | 'ec' | 'inny';
}

/** One card reader, with the card in it (if any). */
export interface PodpisCzytnik {
  /** The PKCS#11 slot handle, hex — what a signature request names. */
  slot: string;
  /** The reader's name as the driver reports it. */
  nazwa: string;
  karta: {
    etykieta: string;
    producent: string;
    model: string;
    numer: string;
    /** The PIN is typed on the reader's own keypad, not in the app. */
    pinNaCzytniku: boolean;
    /** The driver counts failed PIN entries: some failed, last chance, blocked. */
    pinMaloProb: boolean;
    pinOstatniaProba: boolean;
    pinZablokowany: boolean;
  } | null;
  certyfikaty: PodpisCertyfikat[];
  /** The card's signing mechanisms, by name — for diagnosing an unsupported card. */
  mechanizmy: string[];
  /** Reading this card failed — the reason; the rest of the readers still list. */
  blad?: string;
}

/** One change made from a conversation with Claude, for the list in Settings. */
export interface McpZapis {
  /** ISO time. */
  kiedy: string;
  /** The tool's Polish name ("Akceptacja: zapisz decyzje"). */
  nazwa: string;
  /** The person's words Claude acted on. */
  polecenie: string;
  blad: boolean;
}

/** The connection with Claude on this computer (Settings → Claude). */
export interface McpStan {
  wlaczony: boolean;
  /** Whether Claude may change data, not only read it. */
  zapisy: boolean;
  dziala: boolean;
  /** Why it does not run though switched on. */
  blad: string | null;
  /** ISO time Claude last asked for anything since the app started. */
  kontakt: string | null;
  /** Claude Desktop is installed here. */
  claudeDesktop: boolean;
  /** Windows: the extension is added in Claude by hand, from the Downloads folder. */
  recznie: boolean;
  ostatnieZapisy: McpZapis[];
}

/**
 * What the app sees of the signing card: which PKCS#11 library it loaded (the
 * one Szafir installs) and every reader it reaches through it.
 */
export interface PodpisKartaStan {
  /** The library path picked in Settings, '' when none — even one that fails to load, so it can be undone. */
  reczna: string;
  biblioteka: {
    sciezka: string;
    /** Picked by hand in Settings, rather than found next to Szafir. */
    wskazana: boolean;
    producent: string;
    opis: string;
    wersja: string;
  } | null;
  /** Why no library is in use — not found, or failed to load. */
  blad?: string;
  czytniki: PodpisCzytnik[];
}

/** Which certificate signs, and the PIN (null when the reader takes it on its keypad). */
export interface PodpisWybor {
  slot: string;
  certId: string;
  pin: string | null;
}

/**
 * "Podpisz zaznaczone" — what one PIN signed, and what it did not, for the
 * summary after the run. Every declaration ticked is in exactly one list.
 */
/** What happened to one document sent to the e-Deklaracje gateway (or held back from it). */
export interface PodatkiWysylkaWynik {
  id: number;
  nazwa: string;
  srodowisko: EDeklaracjeSrodowisko;
  /** Null: the gateway did not take it (network, transmission error) or it was not sent at all. */
  refId: string | null;
  /** The gateway's status; null when it was never reached or the document was held back. */
  status: number | null;
  opis: string;
  /** No answer after the request went out — the gateway may have taken it; recorded as uncertain. */
  niepewna?: boolean;
  /**
   * The send happened but its record could not be saved on the return — `opis` says so with the refId,
   * the one trace of it the office then has. Shown as an error, never as a success.
   */
  niezapisana?: boolean;
}

/** "Sprawdź UPO": the answer for each send asked about, the UPO files saved, and the returns as they now are. */
export interface PodatkiCitUpoResult {
  /** `zmiana`: the status differs from the one stored before this check. */
  wyniki: (PodatkiWysylkaWynik & { upoSciezka: string | null; zmiana: boolean })[];
  /** Sends that could not be asked about (network) — with the reason. */
  bledy: { id: number; nazwa: string; powod: string }[];
  rekordy: PodatekCit[];
  folder: string;
}

export interface PodatkiPodpisWieleResult {
  /** Where the signed files are ('' when none got signed). */
  folder: string;
  /** The certificate that signed; null when the run never reached the card. */
  podpis: PodpisSlad | null;
  podpisane: { id: number; nazwa: string; sciezka: string }[];
  /** Not signed, with the reason: data missing for the PDF, or the PDF failed. */
  pominiete: { id: number; nazwa: string; powod: string }[];
  /** The run stopped early (card pulled out, "Przerwij") — why, as a sentence. */
  przerwano: string | null;
  /** Left unsigned because the run stopped. */
  niepodpisane: { id: number; nazwa: string }[];
  /** The CIT-8 run asked to send: one entry per signed return, sent or held back. Absent elsewhere. */
  wysylki?: PodatkiWysylkaWynik[];
}

/** Progress of "Podpisz zaznaczone", sent before each declaration. */
export interface PodatkiPodpisPostep {
  zrobione: number;
  wszystkie: number;
  /** The community being signed now. */
  nazwa: string;
}

/** A signature's trace kept with the file it signed — who signed, with which certificate. */
export interface PodpisSlad {
  podmiot: string;
  wystawca: string;
  numerSeryjny: string;
}

/* ---------------- Podpis kwalifikowany — signing any PDF or XML ---------------- */

/** What the module saw in a PDF or XML dropped into it, before the card is touched (`strony` is null for an XML). */
export interface PodpisPdfAnaliza {
  rozmiar: number;
  strony: number | null;
  /**
   * Why the file cannot be signed — null when it can. Signing means rewriting
   * the file, which would silently void a signature already on it, so a signed
   * (or encrypted, or unreadable) PDF is held back, never signed "anyway"; so is
   * an XML that is already signed, not UTF-8, or does not parse.
   */
  blokada: string | null;
}

/**
 * "Podpisz zaznaczone" in the Podpis module — what one PIN signed and what it
 * did not. Every file handed in is in exactly one list; `zrodlo` is the path it
 * came from, the key the screen's rows have.
 */
export interface PodpisPdfWynik {
  /** The certificate that signed; null when the run never reached the card. */
  podpis: PodpisSlad | null;
  podpisane: { zrodlo: string; nazwa: string; sciezka: string }[];
  /** Not signed, with the reason: held back by the check, or failed on its own. */
  pominiete: { zrodlo: string; nazwa: string; powod: string }[];
  /** The run stopped early (card pulled out, "Przerwij") — why, as a sentence. */
  przerwano: string | null;
  /** Left unsigned because the run stopped. */
  niepodpisane: { zrodlo: string; nazwa: string }[];
}

/** One file of a run in the history: what went in, what came out, or why nothing did. */
export interface PodpisHistoriaPlik {
  nazwa: string;
  /** Where the original was. */
  zrodlo: string;
  /** The signed copy ('' when the file was not signed). */
  wynik: string;
  status: 'podpisany' | 'pominiety' | 'niepodpisany';
  powod?: string;
}

/** One run of "Podpisz zaznaczone" — a single PIN, one certificate, one or more files. */
export interface PodpisHistoriaEntry {
  id: number;
  signedAt: string;
  signedBy: string;
  podpis: PodpisSlad | null;
  pliki: PodpisHistoriaPlik[];
  /** How many of `pliki` got signed — kept apart so the list needs no counting. */
  podpisanych: number;
  /** Why the run stopped early; null when it ran to the end. */
  przerwano: string | null;
}

/**
 * "Pakiet PDF" of one version: a cover summing the materials up, then the
 * parts asked for, in one file — what goes to the board, the owners or
 * anyone else, each with what they need.
 */
export interface ZebraniePakietRequest {
  wersjaId: number;
  zawiadomienie: boolean;
  sprawozdanie: boolean;
  /** The statement opens with its introduction. */
  wstep: boolean;
  plan: boolean;
  /** Resolutions of the version, one part each, in their order. */
  uchwaly: boolean;
  /** Only these (by id); absent = every resolution of the version. */
  uchwalyIds?: string[];
}

/** Which document to produce, in which format. */
export type ZebranieDokument = 'sprawozdanie' | 'plan';
export type ZebranieDokumentFormat = 'xlsx' | 'pdf';

/** Ask the main process for one document of one version. */
export interface ZebranieDokumentRequest {
  wersjaId: number;
  dokument: ZebranieDokument;
  format: ZebranieDokumentFormat;
  /** The meeting's date (ISO) — printed under the plan. */
  dataZebrania: string | null;
  /** The statement's PDF opens with its introduction unless this is false. */
  wstep?: boolean;
}

/**
 * "Pobierz PDF" in Kalendarz: a month or any period, as the user filtered it.
 * The meetings themselves are re-read by the main process; the renderer only
 * says which ones and which filters produced that selection, so the page can
 * say it is not everything in the period.
 */
export interface KalendarzPdfRequest {
  /** First day, `YYYY-MM-DD` — a whole month is its first to its last day. */
  okresOd: string;
  /** Last day, `YYYY-MM-DD`, inclusive. */
  okresDo: string;
  /** The period's meetings that pass the filters on screen. */
  spotkanieIds: number[];
  typId: number | null;
  stan: 'all' | 'overdue' | 'changed' | 'tentative';
  /** The materials-state filter; `null` when every state is shown. */
  materialy: SpotkanieMaterialyStatus | null;
  szukaj: string;
}

/* ------------------------- Notification inbox -------------------------- */

/** Where a click on a notification goes. */
export type NotificationTarget =
  | { view: 'zadania'; zadanieId?: number }
  | { view: 'ksiegowania' }
  | { view: 'poczta' }
  /** Null: the list of conversations. */
  | { view: 'czat'; rozmowaId: number | null }
  | { view: 'kalendarz'; spotkanieId: number };

/** One entry of the bell's list in the sidebar. */
export interface InboxNotification {
  id: string;
  /** What kind it was (a `NotificationId`, or 'test'). */
  kind: string;
  title: string;
  body: string;
  target: NotificationTarget;
  createdAt: string;
  read: boolean;
}

/* ------------------------------- Zadania ------------------------------- */

/** The three Kanban columns, in the order they are shown. */
export const ZADANIE_STATUSES = ['todo', 'in_progress', 'done'] as const;
export type ZadanieStatus = (typeof ZADANIE_STATUSES)[number];

/** How much a task matters, most urgent first. A new task is `normal`. */
export const ZADANIE_PRIORYTETY = ['high', 'normal', 'low'] as const;
export type ZadaniePriorytet = (typeof ZADANIE_PRIORYTETY)[number];
export const DEFAULT_ZADANIE_PRIORYTET: ZadaniePriorytet = 'normal';

/**
 * One card on the "Zadania" board.
 *
 * The assignee is stored as a MAILBOX, not an `app_users` id: the mailbox is the
 * key a backup already uses for people (`AppUserName`) and the one the session
 * carries, so "assigned to me" and a restore both resolve without a lookup. The
 * name shown is read from the live user list; a mailbox with no account behind
 * it any more is shown as the mailbox itself.
 */
export interface Zadanie {
  id: number;
  tytul: string;
  opis: string;
  status: ZadanieStatus;
  /** Absent in backups written before tasks had a priority — read as `normal`. */
  priorytet: ZadaniePriorytet;
  /**
   * Place in its column, lowest on top (see `compareZadaniaOrder`). Absent in
   * backups written before cards could be reordered — read as 0, which falls
   * back to "latest change on top".
   */
  pozycja: number;
  przypisanyEmail: string | null;
  /** Deadline as `YYYY-MM-DD` (a day, not an instant), or null for none. */
  termin: string | null;
  zalaczniki: ZadanieZalacznik[];
  /** Hidden from the board (and the notifier) but kept. Absent in older backups — read as false. */
  zarchiwizowane: boolean;
  /**
   * The meeting this task belongs to (Kalendarz), or null for a task of its
   * own. Absent in older backups — read as null. Deleting the meeting nulls it.
   */
  spotkanieId: number | null;
  /**
   * When the card entered its current column — set by the database whenever
   * `status` changes (trigger in pulpit-dashboard.sql), so an edit of the title
   * does not reset it. What the Pulpit measures "stuck in To do / In progress"
   * by. Absent in backups written before it existed — read as `updatedAt`.
   */
  statusOd: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  /**
   * Mailbox of whoever last changed the card — what lets the notifier skip a
   * change the signed-in person made themselves.
   */
  updatedBy: string;
}

/**
 * A file on a task. The bytes live in the Supabase Storage bucket
 * `zadania-zalaczniki` under `sciezka`; only this description sits in the row.
 * `sciezka` is minted by the main process (a uuid plus extension), never taken
 * from the file's own name.
 */
export interface ZadanieZalacznik {
  id: string;
  nazwa: string;
  rozmiar: number;
  sciezka: string;
  dodanyBy: string;
  dodanyAt: string;
}

/**
 * Pliki z historii w chmurze: where a file of a history entry came from. The
 * rules and the pure parts are in shared/archiwum.ts, the I/O in main/archiwum.ts.
 */
export type ArchiwumZrodlo = 'konwersja' | 'skan' | 'odczyty' | 'mailing' | 'podpis';

/**
 * A row of `archiwum_pliki`: one file of one history entry, whose bytes are in
 * the Supabase Storage bucket `archiwum` under `obiekt`. No id of another table
 * (a restore renumbers some of them): the file is found by `klucz` — the path
 * the history row records, normalised, or `skan:` + its path inside the
 * statements folder — and grouped with its entry's other files by `wpis`.
 */
export interface ArchiwumPlik {
  id: number;
  zrodlo: ArchiwumZrodlo;
  /** The entry the file belongs to: a key the app made when it archived the entry. */
  wpis: string;
  /** When the entry happened; a clean-up deletes the oldest entries' files first. */
  wpisAt: string;
  /** What the file is within its entry ('wyciag', 'ksiegowy', 'podglad', 'pdf', …). */
  rola: string;
  /** The file's own name — what it is opened and saved under. */
  nazwa: string;
  /** The path as recorded on the computer that sent it. */
  sciezka: string;
  klucz: string;
  sha256: string;
  obiekt: string;
  /** Bytes in the bucket, and before compression. */
  rozmiar: number;
  rozmiarOryginalu: number;
  gzip: boolean;
  adresNazwa: string | null;
  dodanyBy: string;
  dodanyAt: string;
}

/** What Settings shows about the cloud copies. Sizes in bytes; null when unknown. */
/**
 * "Otwórz" on a file this computer does not have: its cloud copy coming down,
 * as the window that asked is told. `start` only once a copy is known to exist;
 * `blad` with `przejsciowy` = no connection (a quiet note, not an error).
 */
export interface ArchiwumPobieranieZdarzenie {
  id: string;
  etap: 'start' | 'postep' | 'gotowe' | 'anulowane' | 'blad';
  /** The file's name; on `gotowe` the one it was saved under. */
  nazwa: string;
  /** Saved in Downloads for the person; false = only read by the app (a conversion). */
  doPobranych: boolean;
  /** On `gotowe`: Downloads could not take it, so the temporary copy is what opens. */
  tymczasowa?: boolean;
  pobrane: number;
  razem: number;
  przejsciowy?: boolean;
  blad?: string;
}

export interface ArchiwumStan {
  /**
   * Why nothing is being sent, if nothing is: the SQL has not been run, the
   * switch in app_config is off, nobody is signed in — or null when it works.
   */
  wstrzymane: 'brak-sql' | 'wylaczone' | 'brak-sesji' | 'pelne' | null;
  /** Every bucket of the project together — what the Free plan's limit counts. */
  zajete: number | null;
  /** The `archiwum` bucket alone. */
  archiwum: number | null;
  plikow: number | null;
  /** The oldest entry that still has files in the cloud. */
  najstarszyWpis: string | null;
  limit: number;
  progPorzadkow: number;
  progDocelowy: number;
  /** Files waiting on this computer to be sent. */
  kolejka: number;
  /** The last clean-up this computer made, if any. */
  ostatniePorzadki: { at: string; plikow: number; zwolnione: number } | null;
}

/** What the add/edit form submits. */
export type ZadanieInput = Pick<
  Zadanie,
  | 'tytul'
  | 'opis'
  | 'status'
  | 'priorytet'
  | 'przypisanyEmail'
  | 'termin'
  | 'zalaczniki'
  | 'spotkanieId'
> & {
  /**
   * Edit only: the storage paths of the files the person took off the card in
   * this edit. Only these are deleted from the bucket after the save — never a
   * file merely missing from a list that may be older than the card.
   */
  removedAttachments?: string[];
  /**
   * Edit only: the card's `updatedAt` as the form was opened on it. A save over
   * a card changed since is refused with the `zadanieConflict` AppError.
   */
  expectedUpdatedAt?: string | null;
};

/** A quick edit on the board: only the fields given are written. */
export type ZadaniePatch = Partial<Pick<ZadanieInput, 'tytul' | 'przypisanyEmail' | 'termin' | 'priorytet' | 'status'>>;

/**
 * One comment in a task's conversation.
 *
 * The text keeps the readable "@Anna Nowak"; `mentions` carries the tagged
 * MAILBOXES, which is what the notifier reads — so renaming a person never
 * un-tags them, and a typed "@" with no pick behind it tags nobody.
 */
export interface ZadanieKomentarz {
  id: number;
  zadanieId: number;
  /** Mailbox of the author, taken from the session — never from the renderer. */
  autorEmail: string;
  tresc: string;
  mentions: string[];
  createdAt: string;
}

/**
 * One comment in the conversation under a mail of the shared mailbox ("Poczta").
 * Same shape and rules as a task's comment (`mentions` are tagged MAILBOXES).
 */
export interface PocztaKomentarz {
  id: number;
  wiadomoscId: number;
  /** Mailbox of the author, taken from the session — never from the renderer. */
  autorEmail: string;
  tresc: string;
  mentions: string[];
  createdAt: string;
}

/** What the comment box under a mail submits. */
export type PocztaKomentarzInput = Pick<PocztaKomentarz, 'wiadomoscId' | 'tresc' | 'mentions'>;

/** A file of a chat message: described like a task's, its bytes in the bucket `czat-zalaczniki`. */
export type CzatZalacznik = ZadanieZalacznik;

/** A file on its way into a chat message, as the renderer hands it over. */
export interface CzatPlik {
  nazwa: string;
  bytes: Uint8Array;
}

/** One message of the office chat ("Czat"). `mentions` are tagged MAILBOXES, as in a task's comment. */
export interface CzatWiadomosc {
  id: number;
  /** Mailbox of the author, taken from the session — never from the renderer. */
  autorEmail: string;
  /** May be empty when the message is files alone. */
  tresc: string;
  mentions: string[];
  zalaczniki: CzatZalacznik[];
  createdAt: string;
}

/** A new message with where it was said — what the notifier goes by. */
export interface CzatNowa extends CzatWiadomosc {
  rozmowaId: number;
  rodzaj: CzatRodzaj;
  nazwa: string;
  /** The reader has already seen it in the chat. */
  przeczytana: boolean;
}

/** The channel of the whole office, two people, or a group. */
export type CzatRodzaj = 'ogolny' | 'osoba' | 'grupa';

/** One conversation as the list shows it — only those the person signed in is in. */
export interface CzatRozmowa {
  id: number;
  rodzaj: CzatRodzaj;
  /** A group's name; may be empty — then its people name it. */
  nazwa: string;
  /** Mailboxes, lower case, the reader's own included. Empty for the office channel: everybody. */
  uczestnicy: string[];
  createdAt: string;
  /** The newest message; null when nothing has been written yet. */
  ostatnia: { id: number; autorEmail: string; tresc: string; createdAt: string } | null;
  /** Other people's messages past the reader's last read one. */
  nieprzeczytane: number;
}

/** How far somebody has read a conversation. */
export interface CzatOdczyt {
  /** Mailbox, lower case. */
  email: string;
  przeczytaneId: number;
  /** Since when they have a reading place here. What was written earlier counts neither as read nor as unread. */
  dolaczylAt: string;
}

/** Whether somebody is there, as ages in seconds by the database's clock. */
export interface CzatObecnosc {
  /** Mailbox, lower case. */
  email: string;
  /** Since their app last reported. */
  widzianyS: number;
  /** Since the last keyboard or mouse input on their computer. */
  aktywnyS: number;
}

/** Which part of a conversation to read: newer than an id, older than an id, or (neither) the newest page. */
export interface CzatZakres {
  rozmowaId: number;
  poId?: number;
  przedId?: number;
}

/** A new group (`id` null) or a change to one: differences, so two people changing it at once both count. */
export interface CzatGrupaInput {
  id: number | null;
  /** null = the name stays as it is. */
  nazwa: string | null;
  dodaj: string[];
  usun: string[];
}

/** What the board shows on a card: how many comments it has, and the newest. */
export interface ZadanieKomentarzPodsumowanie {
  zadanieId: number;
  liczba: number;
  ostatni: ZadanieKomentarz;
}

/**
 * A note pinned to the Zadania view itself — a remark for the whole board, shown
 * under the filters, not tied to any card. Like a comment: a text, its author's
 * mailbox, and when it was written.
 */
export interface ZadanieNotatka {
  id: number;
  tresc: string;
  /** Mailbox of the author, taken from the session — never from the renderer. */
  autorEmail: string;
  createdAt: string;
}

/** Longest pinned note accepted; the form shows the same limit. */
export const ZADANIE_NOTATKA_MAX_LENGTH = 1000;

/** What the comment box submits. */
export type ZadanieKomentarzInput = Pick<ZadanieKomentarz, 'zadanieId' | 'tresc' | 'mentions'>;

/** Longest comment accepted; the box shows the same limit. */
export const ZADANIE_KOMENTARZ_MAX_LENGTH = 2000;

/** Ordering of the contractor pick-lists in the transaction review screen. */
export type ContractorSortOrder = 'name-asc' | 'name-desc' | 'account-asc' | 'account-desc';

export interface AppSettings {
  outputFolder: string;
  impexFolder: string;
  /** Default destination folder for "Scalanie wpłat" merged outputs. Empty string ⇒ ask the user during merge. */
  swrkFolder: string;
  /**
   * The parent folder "Znajdź pliki księgowe" scans, recursively, for statement
   * files and their PDFs. Machine-local: the shared folder is mounted under a
   * different path on every machine. Empty ⇒ the scan asks for it first.
   */
  statementsFolder: string;
  darkMode: boolean;
  language: 'pl' | 'en';
  aiConfidenceThreshold: number; // Minimum confidence to skip AI warning (default: 95)
  /**
   * Run every conversion with AI (default: true). AI only ever sees what the
   * income-contractor match, the extraction cache, regex and the user's mapping
   * rules did not resolve — i.e. exactly the rows that would otherwise land in
   * manual review — so leaving it on is both the cheaper and the faster default.
   * Turn it off only to convert without touching the API (offline, key down, or
   * a deliberately free run).
   */
  alwaysUseAI: boolean;
  /**
   * The Claude model every AI call uses — contractor matching and the
   * "Podsumowanie zaliczek" OCR alike. One of `AI_MODELS` (shared/ai-models.ts);
   * anything else, absent included, reads as `DEFAULT_AI_MODEL`.
   */
  aiModel: string;
  skipUserApproval: boolean; // Skip transaction review and generate files directly
  contractorSortOrder: ContractorSortOrder; // Ordering of contractor pick-lists in review (default: name-asc)
  sidebarCollapsed: boolean; // Collapse the navigation sidebar to an icon-only rail (default: true)
  /** View ids in the order the person arranged the menu; null = the default order. */
  sidebarOrder?: string[] | null;
  /** Dashboard: the filter tiles in the order the person arranged them; null = the default. */
  bookingsTileOrder?: string[] | null;
  /**
   * The month the Pulpit / Księgowania view was last left on (`YYYY-MM`), so
   * coming back — or restarting the app — lands on it. '' ⇒ the current month.
   */
  bookingsMonth: string;
  /**
   * Kalendarz: show the instant hover card over a meeting in the month grid
   * (default: false). Off by default because a card that follows the cursor is
   * a matter of taste — with it off, the chip keeps a plain browser tooltip.
   */
  calendarHoverCard: boolean;
  /**
   * Release-notes version this machine has already been shown ('' = never).
   * The "Co nowego" modal opens once whenever the notes are newer than this.
   */
  lastSeenVersion: string;

  /* --- Mailing: SMTP of the mailbox we send from (machine-local) --- */
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  /**
   * SMTP password. Deliberately excluded from backups and from every payload
   * sent to the renderer — `exportSettings`/`exportFullBackup` blank it out and
   * an import never overwrites the locally stored one with an empty value.
   */
  smtpPass: string;
  smtpFromName: string;
  smtpBccSelf: boolean;

  /**
   * Podatki → Nieruchomości: where DN-1 PDFs and signed PDFs go, each year in
   * its own "DN-1 <rok>" folder inside. Empty ⇒ Downloads, as before.
   */
  podatkiFolder: string;

  /**
   * Podpis kwalifikowany: the card's PKCS#11 library, picked by hand. Empty ⇒
   * look for it next to Szafir. Machine-local like the folders: a path from
   * another computer that does not exist here is ignored, not used.
   */
  podpisBiblioteka: string;

  /**
   * Which e-Deklaracje gateway signed returns are sent to: 'test' (the default — answers like the real one,
   * files nothing) or 'prod'. Settings → Administracja; machine-local, so every computer starts on test.
   */
  eDeklaracjeSrodowisko: EDeklaracjeSrodowisko;

  /**
   * Which ZUS service (EWD) documents are sent to: 'test' (the default — pt2.zus.pl, files nothing) or 'prod'.
   * Settings → Administracja; machine-local, and apart from the e-Deklaracje switch.
   */
  zusSrodowisko: ZusSrodowisko;
}

/**
 * The settings that may travel to another computer — through "Eksportuj
 * ustawienia", a backup, and back in through their import or restore. The list
 * is the rule on both ends: whatever a file carries beyond it is ignored, so
 * an old backup holding the full settings cannot bring them back either.
 *
 * Only how a person likes the app to look and behave belongs here. Everything
 * else is machine-local and never travels: folder paths (another computer
 * mounts the shared folder elsewhere), the PKCS#11 library (a native library
 * loaded into the main process), the e-Deklaracje gateway (restoring a
 * colleague's backup must not switch this computer to the production gateway),
 * the whole SMTP account (a mailbox's host, user and password belong to the
 * machine that sends from it), `lastSeenVersion` (what THIS machine was shown)
 * and `bookingsMonth` (where this screen was last left).
 *
 * A new `AppSettings` field is machine-local until it is added here.
 */
export const PORTABLE_SETTINGS = [
  'darkMode',
  'language',
  'aiConfidenceThreshold',
  'alwaysUseAI',
  'aiModel',
  'skipUserApproval',
  'contractorSortOrder',
  'sidebarCollapsed',
  'sidebarOrder',
  'bookingsTileOrder',
  'calendarHoverCard',
] as const satisfies readonly (keyof AppSettings)[];

export type PortableSettingKey = (typeof PORTABLE_SETTINGS)[number];

/** Settings as a backup or a settings file carries them. */
export type PortableSettings = Partial<Pick<AppSettings, PortableSettingKey>>;

/**
 * A full snapshot of everything the app persists: the shared Supabase tables
 * (banks, kontrahenci, adresy, konto typy, history) plus this machine's local
 * settings. Written as a single JSON file by manual export and by the daily
 * auto-backup; consumed by the restore flow, which replaces the cloud data
 * wholesale (remapping bank/konto-typ ids referenced from adresy).
 *
 * ────────────────────────────────────────────────────────────────────────────
 * ADDING PERSISTED DATA (do this in the SAME change that adds the table)
 * ────────────────────────────────────────────────────────────────────────────
 * A new Supabase table or a new `AppSettings` field is not "done" until it is
 * in the backup — an unbacked table is silently lost on restore, and restore
 * wipes the shared cloud data for EVERY install, so the gap only surfaces when
 * it is already too late. Touch all five places:
 *   1. `BackupData.data` here — new keys are OPTIONAL (`?`), so older backup
 *      files still validate; a missing key must mean "leave the live rows
 *      alone", never "wipe them".
 *   2. `BackupCounts` + `countBackup` below, so the summary names it.
 *   3. `DatabaseService.exportFullBackup` — read the rows.
 *   4. `DatabaseService.importFullBackup` — restore them, in an order that
 *      keeps foreign keys valid (see the insert/remap dance for adresy).
 *   5. `backupCounts` in renderer/translations.ts (pl + en) — and its
 *      `{placeholder}` replaced in `views/Settings.tsx`, which fills the
 *      summary by hand (a missing one prints the placeholder itself).
 * A table that a migration may not have created yet is read through
 * `optionalSection` in `exportFullBackup`: a missing table is then left out and
 * named in `meta.skippedSections` (shown in the backup summary) — any other
 * read error fails the backup instead of leaving a silent hole in it.
 *
 * `AppSettings` needs none of this: a new field stays on its machine until it
 * is added to `PORTABLE_SETTINGS`, the only settings a backup carries and the
 * only ones a restore or a settings import writes. A secret, a path or anything
 * tied to one computer must never be added there.
 *
 * Data that lives INSIDE an existing row needs no section of its own: rule
 * trust (`ApartmentMapping.certain` / `.stats`) is part of the rule's JSON in
 * `adresy.apartment_mappings`, so it goes out with the address in the backup and
 * comes back with it (the restore writes the rules as they are; the fingerprint
 * binding keeps a stale mark from counting).
 *
 * Out of scope on purpose: `app_config` and `restore_staging` (infrastructure,
 * not user data — the second only carries a restore's rows to
 * `restore_apply`, which empties it), the
 * ROWS of `app_users` (a trigger-maintained mirror of the Supabase auth
 * accounts, so they are rebuilt rather than restored — and the participants on
 * each meeting carry their own snapshot of the people; their NAMES are a
 * different matter and travel as `appUserNames`, because this app authors them
 * and nothing can rebuild them), the
 * files of the Zadania board in the Supabase Storage bucket `zadania-zalaczniki`
 * (a backup carries each task's attachment DESCRIPTIONS, so after a restore the
 * links still point at the same objects — but the bytes are not in the JSON, and
 * a bucket that is lost is lost; 5 MB per file would turn the backup into
 * something that no longer fits in a request), the bytes in the bucket
 * `archiwum` for the same reason (`archiwumPliki` carries their descriptions;
 * those files are an extra copy of what stays on the computers anyway), the
 * bytes in the bucket `adresy-dokumenty` (`adresyDokumenty` carries each
 * document's description and object key, so after a restore the list points at
 * the same scans; the scans themselves are kept only there, so the bucket is the
 * one copy — the same trade as the Zadania attachments), the bytes in the
 * bucket `przeglady-zalaczniki` for the same reason (`przegladyZalaczniki`
 * carries each attachment's description and object key), the bytes in the
 * bucket `czat-zalaczniki` (`czatWiadomosci` carries the descriptions of the
 * office channel's files; other conversations are not in a backup at all), the
 * `poczta_skan` row (the shared mailbox scan's lease and watermark: live state of
 * the running system, a restore must not rewind it), `czat_obecnosc` (who is at
 * the computer right now: worthless a minute later) and the texts of the mails in
 * `poczta_wiadomosci` (`pocztaWiadomosci` carries everything but the text: a
 * copy of what stays in the mailbox), the
 * module files on disk (mailing PDFs, attachment copies) — history entries stay
 * readable without them — and `userData/zaliczki-cache` (the per-page OCR
 * results for "Podsumowanie zaliczek"). That cache is derived, not authored: its
 * keys are content hashes of pages inside the user's own PDFs, every entry can be
 * rebuilt from those PDFs, and it is invalidated wholesale whenever the
 * extraction prompt changes. Losing it costs one re-run's money and minutes,
 * never information — so it is excluded deliberately, not by omission.
 *
 * Also per machine and excluded on purpose, each a record of what THIS computer
 * did or showed rather than the team's data: the `zadania-notifier` store (the
 * notifier's picture of what each person was already told about), the
 * `notification-inbox` store (the bell's list), the `tray` store (whether the
 * tray hint was shown), the `archiwum-kolejka` store (files of this computer
 * still waiting to be sent to the cloud, and whether it has caught up on its
 * older ones), `userData/pending-conversions.json` (reviews in
 * progress — tied to input files on this disk, and gone within hours anyway),
 * the `supabase-session` store (a login, never to be copied), and the
 * renderer's localStorage (folded sections, view modes, filters).
 */
export interface BackupData {
  format: 'filefunky-backup';
  formatVersion: 1;
  appVersion: string;
  createdAt: string;
  /** Absent in backups written before it existed. */
  meta?: BackupMeta;
  data: {
    banks: Bank[];
    kontrahenci: Kontrahent[];
    adresy: Adres[];
    kontoTypy: KontoTyp[];
    history: ConversionHistory[];
    /** Absent in backups written before the meter-readings module existed. */
    odczytyHistory?: OdczytyHistoryEntry[];
    /** Absent in backups written before the Mailing module existed. */
    zgnJednostki?: ZgnJednostka[];
    /** Proxies of the units above, by `jednostkaId`. Absent in backups written before they existed. */
    zgnPelnomocnicy?: ZgnPelnomocnik[];
    mailingPola?: MailingPole[];
    mailingSzablony?: MailingSzablon[];
    mailingHistory?: MailingHistoryEntry[];
    /** Absent in backups written before the Kalendarz module existed. */
    spotkaniaTypy?: SpotkanieTyp[];
    spotkania?: Spotkanie[];
    /** Absent in backups written before meetings had locations. */
    spotkaniaLokalizacje?: SpotkanieLokalizacja[];
    /** Absent in backups written before the Zadania board existed. */
    zadania?: Zadanie[];
    /**
     * Comments on the tasks above, tied to them by `zadanieId` (which a restore
     * remaps — tasks come back with fresh ids). Absent in backups written before
     * tasks had comments.
     */
    zadaniaKomentarze?: ZadanieKomentarz[];
    /** Notes pinned to the Zadania view. Absent in backups written before they existed. */
    zadaniaNotatki?: ZadanieNotatka[];
    /**
     * Names given to the accounts, keyed by mailbox. Only the names travel —
     * the accounts themselves belong to Supabase auth. Absent in backups
     * written before users could be named.
     */
    appUserNames?: AppUserName[];
    /** Absent in backups written before notifications could be switched per person. */
    notificationPrefs?: NotificationPrefsRow[];
    /** Absent in backups written before the dashboard had priorities and notes. */
    ksiegowaniaPriorytety?: KsiegowaniePriorytet[];
    ksiegowaniaUwagi?: KsiegowanieUwaga[];
    /** Who posts which community in which month. Absent in backups written before it existed. */
    ksiegowaniaPrzypisania?: KsiegowaniePrzypisanie[];
    /** Communities marked "nieksięgowalna" for a month. Absent in backups written before it existed. */
    ksiegowaniaNieksiegowalne?: KsiegowanieNieksiegowalne[];
    /** The booking audit's PDFs: only their descriptions; the bytes stay in the bucket `kontrole-ksiegowan`. */
    ksiegowaniaKontrole?: KsiegowanieKontrola[];
    /**
     * Files the folder scan pinned to communities. Only the records travel —
     * the files stay in the statements folder. Absent in backups written
     * before the scan existed.
     */
    ksiegowaniaPliki?: KsiegowaniePlik[];
    /**
     * The dashboard's own conversion records with the DOM ticks — the posting
     * state, kept apart from `history` (the log, which may be cleared). Absent
     * in backups written before the split; such a backup leaves the live
     * records alone.
     */
    ksiegowaniaKonwersje?: ConversionHistory[];
    /** Absent in backups written before mailing kinds were definable. */
    mailingTypy?: MailingTypDef[];
    /**
     * Zebrania entries, each carrying its versions in `wersje`. Re-pointed at the
     * restored meetings by `spotkanieId`. Absent in backups written before the
     * module existed.
     */
    zebrania?: Zebranie[];
    /**
     * The statement library (every community of every uploaded vDom file),
     * with the statements. Absent in backups written before it existed.
     */
    zebraniaSprawozdania?: SprawozdanieZapisane[];
    /** vDom numbers and ownership splits remembered per community, by name. */
    zebraniaWspolnoty?: ZebraniaWspolnota[];
    /** The module's settings; null when nobody has changed the defaults. */
    zebraniaUstawienia?: ZebraniaUstawienia | null;
    /** Plans made in Plany gospodarcze (not Zebrania's). Absent in backups written before it existed. */
    planyGospodarcze?: PlanWlasny[];
    /** DN-1 data of the Podatki module, per community and year. Absent in backups written before it existed. */
    podatkiNieruchomosci?: PodatekNieruchomosci[];
    /** The yearly property-tax rates. Absent in backups written before they existed. */
    podatkiStawki?: PodatkiStawki[];
    /** CIT-8 returns of the Podatki module, per community and year. Absent in backups written before it existed. */
    podatkiCit?: PodatekCit[];
    /** PIT-11 / PIT-4R of the Podatki module, per community and year. Absent in backups written before it existed. */
    podatkiPit?: PodatekPit[];
    /** The ZUS register of the Podatki module, one entry per payer. Absent in backups written before it existed. */
    podatkiZus?: PodatekZusPlatnik[];
    /** The ZUS monthly sets (DRA / RCA / RSA), per payer, month and identifier. Absent in backups written before it existed. */
    podatkiZusRozliczenia?: PodatekZusRozliczenie[];
    /** Sends of ZUS documents straight to ZUS (EWD), with their confirmations. Absent in backups written before it existed. */
    podatkiZusWysylki?: ZusWysylka[];
    /** The CIT dictionary; null when nobody has changed the defaults. */
    podatkiCitUstawienia?: PodatkiCitUstawienia | null;
    /** Runs of the Podpis module (signing any PDF). Absent in backups written before it existed. */
    podpisHistoria?: PodpisHistoriaEntry[];
    /** Entries of Pozwy sądowe, each with its whole data and last result. Absent in backups written before it existed. */
    pozwySadowe?: Pozew[];
    /** The statutory-interest periods taken from NBP. Absent in backups written before it existed. */
    pozwyStawki?: PozwyStawkaZapis[];
    /**
     * Descriptions of the history files kept in the bucket `archiwum` — only the
     * rows travel, the bytes stay in the bucket. Absent in backups written
     * before it existed.
     */
    archiwumPliki?: ArchiwumPlik[];
    /**
     * Documents of the communities (the resolutions electing a board) — the
     * descriptions; the bytes stay in the bucket `adresy-dokumenty`. Linked to
     * the community by id, or by name when the id is not among the backup's.
     * Absent in backups written before it existed.
     */
    adresyDokumenty?: AdresDokument[];
    /**
     * Przeglądy: the office's kinds of inspection, the inspections done, their
     * attachments (descriptions — the bytes stay in the bucket
     * `przeglady-zalaczniki`) and each community's settings per kind. The
     * community is linked by id, or by name when the id is not among the
     * backup's. Absent in backups written before the module existed.
     */
    przegladyTypy?: PrzegladTyp[];
    przeglady?: Przeglad[];
    przegladyZalaczniki?: PrzegladZalacznik[];
    przegladyWspolnoty?: PrzegladWspolnota[];
    /**
     * The AI assistant's conversations, each with its messages in `wiadomosci`.
     * Absent in backups written before the assistant existed.
     */
    asystentRozmowy?: AsystentRozmowaZWiadomosciami[];
    /** What each answer cost — kept apart, so the monthly limit survives a deleted conversation. */
    asystentZuzycie?: AsystentZuzycieWpis[];
    /** The office's monthly limit; null when nobody has changed the default. */
    asystentUstawienia?: AsystentUstawienia | null;
    /**
     * The Pulpit's thresholds for stuck tasks (one row for the team); null while
     * the defaults are in use. Absent in backups written before the Pulpit dashboard.
     */
    pulpitUstawienia?: PulpitUstawienia | null;
    /**
     * The mails of the shared mailbox ("Poczta") — who took each, what came of
     * it and the AI's card. NOT the text of the mails (a copy of the mailbox,
     * dropped 90 days after closing anyway), so a restored mail has no body.
     * Absent in backups written before it existed.
     */
    pocztaWiadomosci?: PocztaWiadomosc[];
    /**
     * The comments under the mails of the shared mailbox. Restored only for the
     * mails that came back with `pocztaWiadomosci`. Absent in older backups.
     */
    pocztaKomentarze?: PocztaKomentarz[];
    /** The chat's office channel; private conversations and groups are never in a backup (czat.sql). */
    czatWiadomosci?: CzatWiadomosc[];
    /**
     * Only the `PORTABLE_SETTINGS`. Backups written before the list existed carry
     * every setting, the machine-local ones too — a restore ignores those.
     */
    settings: PortableSettings;
  };
}

/** What a backup file says about itself, beyond the data. */
export interface BackupMeta {
  /**
   * Sections left out because their table (or a column of it) does not exist in
   * this database yet — a migration not run. Their key is absent from `data`, so
   * a restore of this file leaves those live rows alone.
   */
  skippedSections: BackupSectionKey[];
}

/** A section of `BackupData.data`. */
export type BackupSectionKey = Exclude<keyof BackupData['data'], 'settings'>;

/** Row counts of a backup / restore, for user-facing summaries. */
export interface BackupCounts {
  banks: number;
  kontrahenci: number;
  adresy: number;
  kontoTypy: number;
  history: number;
  odczytyHistory: number;
  zgnJednostki: number;
  zgnPelnomocnicy: number;
  mailingPola: number;
  mailingSzablony: number;
  mailingHistory: number;
  spotkaniaTypy: number;
  spotkania: number;
  spotkaniaLokalizacje: number;
  zadania: number;
  zadaniaKomentarze: number;
  zadaniaNotatki: number;
  appUserNames: number;
  notificationPrefs: number;
  ksiegowaniaPriorytety: number;
  ksiegowaniaUwagi: number;
  ksiegowaniaPrzypisania: number;
  ksiegowaniaNieksiegowalne: number;
  ksiegowaniaKontrole: number;
  ksiegowaniaPliki: number;
  ksiegowaniaKonwersje: number;
  mailingTypy: number;
  zebrania: number;
  zebraniaWersje: number;
  zebraniaSprawozdania: number;
  zebraniaWspolnoty: number;
  zebraniaUstawienia: number;
  pulpitUstawienia: number;
  planyGospodarcze: number;
  podatkiNieruchomosci: number;
  podatkiStawki: number;
  podatkiCit: number;
  podatkiPit: number;
  podatkiZus: number;
  podatkiZusRozliczenia: number;
  podatkiZusWysylki: number;
  podatkiCitUstawienia: number;
  podpisHistoria: number;
  pozwySadowe: number;
  pozwyStawki: number;
  archiwumPliki: number;
  adresyDokumenty: number;
  przegladyTypy: number;
  przeglady: number;
  przegladyZalaczniki: number;
  przegladyWspolnoty: number;
  asystentRozmowy: number;
  asystentWiadomosci: number;
  asystentZuzycie: number;
  pocztaWiadomosci: number;
  pocztaKomentarze: number;
  czatWiadomosci: number;
}

export function countBackup(data: BackupData): BackupCounts {
  return {
    banks: data.data.banks.length,
    kontrahenci: data.data.kontrahenci.length,
    adresy: data.data.adresy.length,
    kontoTypy: data.data.kontoTypy.length,
    history: data.data.history.length,
    odczytyHistory: data.data.odczytyHistory?.length ?? 0,
    zgnJednostki: data.data.zgnJednostki?.length ?? 0,
    zgnPelnomocnicy: data.data.zgnPelnomocnicy?.length ?? 0,
    mailingPola: data.data.mailingPola?.length ?? 0,
    mailingSzablony: data.data.mailingSzablony?.length ?? 0,
    mailingHistory: data.data.mailingHistory?.length ?? 0,
    spotkaniaTypy: data.data.spotkaniaTypy?.length ?? 0,
    spotkania: data.data.spotkania?.length ?? 0,
    spotkaniaLokalizacje: data.data.spotkaniaLokalizacje?.length ?? 0,
    zadania: data.data.zadania?.length ?? 0,
    zadaniaKomentarze: data.data.zadaniaKomentarze?.length ?? 0,
    zadaniaNotatki: data.data.zadaniaNotatki?.length ?? 0,
    appUserNames: data.data.appUserNames?.length ?? 0,
    notificationPrefs: data.data.notificationPrefs?.length ?? 0,
    ksiegowaniaPriorytety: data.data.ksiegowaniaPriorytety?.length ?? 0,
    ksiegowaniaUwagi: data.data.ksiegowaniaUwagi?.length ?? 0,
    ksiegowaniaPrzypisania: data.data.ksiegowaniaPrzypisania?.length ?? 0,
    ksiegowaniaNieksiegowalne: data.data.ksiegowaniaNieksiegowalne?.length ?? 0,
    ksiegowaniaKontrole: data.data.ksiegowaniaKontrole?.length ?? 0,
    ksiegowaniaPliki: data.data.ksiegowaniaPliki?.length ?? 0,
    ksiegowaniaKonwersje: data.data.ksiegowaniaKonwersje?.length ?? 0,
    mailingTypy: data.data.mailingTypy?.length ?? 0,
    zebrania: data.data.zebrania?.length ?? 0,
    zebraniaWersje: (data.data.zebrania ?? []).reduce((n, z) => n + (z.wersje?.length ?? 0), 0),
    zebraniaSprawozdania: data.data.zebraniaSprawozdania?.length ?? 0,
    zebraniaWspolnoty: data.data.zebraniaWspolnoty?.length ?? 0,
    zebraniaUstawienia: data.data.zebraniaUstawienia ? 1 : 0,
    pulpitUstawienia: data.data.pulpitUstawienia ? 1 : 0,
    planyGospodarcze: data.data.planyGospodarcze?.length ?? 0,
    podatkiNieruchomosci: data.data.podatkiNieruchomosci?.length ?? 0,
    podatkiStawki: data.data.podatkiStawki?.length ?? 0,
    podatkiCit: data.data.podatkiCit?.length ?? 0,
    podatkiPit: data.data.podatkiPit?.length ?? 0,
    podatkiZus: data.data.podatkiZus?.length ?? 0,
    podatkiZusRozliczenia: data.data.podatkiZusRozliczenia?.length ?? 0,
    podatkiZusWysylki: data.data.podatkiZusWysylki?.length ?? 0,
    podatkiCitUstawienia: data.data.podatkiCitUstawienia ? 1 : 0,
    podpisHistoria: data.data.podpisHistoria?.length ?? 0,
    pozwySadowe: data.data.pozwySadowe?.length ?? 0,
    pozwyStawki: data.data.pozwyStawki?.length ?? 0,
    archiwumPliki: data.data.archiwumPliki?.length ?? 0,
    adresyDokumenty: data.data.adresyDokumenty?.length ?? 0,
    przegladyTypy: data.data.przegladyTypy?.length ?? 0,
    przeglady: data.data.przeglady?.length ?? 0,
    przegladyZalaczniki: data.data.przegladyZalaczniki?.length ?? 0,
    przegladyWspolnoty: data.data.przegladyWspolnoty?.length ?? 0,
    asystentRozmowy: data.data.asystentRozmowy?.length ?? 0,
    asystentWiadomosci: (data.data.asystentRozmowy ?? []).reduce((n, r) => n + (r.wiadomosci?.length ?? 0), 0),
    asystentZuzycie: data.data.asystentZuzycie?.length ?? 0,
    pocztaWiadomosci: data.data.pocztaWiadomosci?.length ?? 0,
    pocztaKomentarze: data.data.pocztaKomentarze?.length ?? 0,
    czatWiadomosci: data.data.czatWiadomosci?.length ?? 0,
  };
}

/**
 * The Supabase project a run of the app talks to. `test`: not production — a run
 * started on the test database (docs/TEST_DATABASE.md), marked on screen.
 */
export interface SupabaseTargetInfo {
  test: boolean;
  /** The project's ref (`xyvltgegptamtlzsdjwo`), or the host of a custom one. */
  projectRef: string;
}

// IPC Channel names
export const IPC_CHANNELS = {
  // Database operations
  GET_BANKS: 'db:get-banks',
  ADD_BANK: 'db:add-bank',
  UPDATE_BANK: 'db:update-bank',
  DELETE_BANK: 'db:delete-bank',
  DELETE_ALL_BANKS: 'db:delete-all-banks',
  IMPORT_BANKS_FROM_FILE: 'db:import-banks-from-file',
  EXPORT_BANKS_TO_FILE: 'db:export-banks-to-file',
  
  // Kontrahenci operations
  GET_KONTRAHENCI: 'db:get-kontrahenci',
  ADD_KONTRAHENT: 'db:add-kontrahent',
  UPDATE_KONTRAHENT: 'db:update-kontrahent',
  SET_KONTRAHENT_NIEAKTYWNY: 'db:set-kontrahent-nieaktywny',
  DELETE_KONTRAHENT: 'db:delete-kontrahent',
  DELETE_ALL_KONTRAHENCI: 'db:delete-all-kontrahenci',
  IMPORT_KONTRAHENCI_FROM_FILE: 'db:import-kontrahenci-from-file',
  IMPORT_KONTRAHENCI_FROM_DOM: 'db:import-kontrahenci-from-dom',
  EXPORT_KONTRAHENCI_TO_FILE: 'db:export-kontrahenci-to-file',
  
  // Adresy operations
  GET_ADRESY: 'db:get-adresy',
  ADD_ADRES: 'db:add-adres',
  UPDATE_ADRES: 'db:update-adres',
  SET_RULE_CERTAIN: 'db:set-rule-certain',
  RULE_PAST_BOOKINGS: 'rules:past-bookings',
  RULE_PHRASE_AI: 'rules:phrase-ai',
  RULE_OWNER_AI: 'rules:owner-ai',
  SET_ADRES_ZARZAD: 'db:set-adres-zarzad',
  // Documents of a community (supabase/adresy-dokumenty.sql)
  ADRESY_DOKUMENTY_GET: 'adresy:dokumenty-get',
  ADRESY_DOKUMENT_PICK: 'adresy:dokument-pick',
  ADRESY_DOKUMENT_ADD: 'adresy:dokument-add',
  ADRESY_DOKUMENT_UPDATE: 'adresy:dokument-update',
  ADRESY_DOKUMENT_DELETE: 'adresy:dokument-delete',
  ADRESY_DOKUMENT_PREVIEW: 'adresy:dokument-preview',
  ADRESY_DOKUMENT_DOWNLOAD: 'adresy:dokument-download',
  SET_ADRES_IDENTYFIKACJA: 'db:set-adres-identyfikacja',
  SET_ADRES_POWIERZCHNIE: 'db:set-adres-powierzchnie',
  ADRESY_ZASIL_Z_DN1: 'db:adresy-zasil-z-dn1',
  DELETE_ADRES: 'db:delete-adres',
  DELETE_ALL_ADRESY: 'db:delete-all-adresy',
  IMPORT_ADRESY_FROM_FILE: 'db:import-adresy-from-file',
  EXPORT_ADRESY_TO_FILE: 'db:export-adresy-to-file',

  // Konto typy operations (global account-type configuration)
  GET_KONTO_TYPY: 'db:get-konto-typy',
  ADD_KONTO_TYP: 'db:add-konto-typ',
  UPDATE_KONTO_TYP: 'db:update-konto-typ',
  DELETE_KONTO_TYP: 'db:delete-konto-typ',
  IMPORT_KONTO_TYPY_FROM_FILE: 'db:import-konto-typy-from-file',
  EXPORT_KONTO_TYPY_TO_FILE: 'db:export-konto-typy-to-file',

  // Converters
  GET_CONVERTERS: 'converters:get-all',

  // App shell: version, zoom, updates, logs (names kept as they always were)
  GET_APP_VERSION: 'app:get-version',
  GET_SUPABASE_TARGET: 'app:get-supabase-target',
  ZOOM_IN: 'app:zoom-in',
  ZOOM_OUT: 'app:zoom-out',
  ZOOM_RESET: 'app:zoom-reset',
  CHECK_FOR_UPDATES: 'check-for-updates',
  DOWNLOAD_UPDATE: 'download-update',
  GET_PENDING_UPDATE: 'get-pending-update',
  RESTART_APP: 'app:restart',
  DOWNLOAD_INSTALLER: 'download-installer',
  OPEN_DOWNLOADS_FOLDER: 'open-downloads-folder',
  OPEN_LOGS_FOLDER: 'open-logs-folder',
  
  // File operations
  SELECT_FILES: 'files:select',
  SELECT_PDF: 'files:select-pdf',
  EXTRACT_PDF_TEXT: 'files:extract-pdf-text',
  SELECT_OUTPUT_FOLDER: 'files:select-output-folder',
  CONVERT_FILE: 'files:convert',
  CONVERT_FILE_WITH_AI: 'files:convert-with-ai',
  CANCEL_CONVERSION: 'files:cancel-conversion',
  FINALIZE_CONVERSION: 'files:finalize-conversion',
  RERUN_EXPENSE_AI: 'files:rerun-expense-ai',
  REFRESH_REVIEW_CONTRACTORS: 'files:refresh-review-contractors',
  TOUCH_CONVERSION: 'files:touch-conversion',
  OPEN_FILE: 'files:open',
  DETECT_ACCOUNT_NUMBERS: 'files:detect-account-numbers',
  FILE_HASH: 'files:hash',
  STATEMENT_MONTH: 'files:statement-month',
  STATEMENT_DROP_PROBLEM: 'files:statement-drop-problem',
  
  // Settings
  GET_SETTINGS: 'settings:get',
  SET_OUTPUT_FOLDER: 'settings:set-output-folder',
  SET_IMPEX_FOLDER: 'settings:set-impex-folder',
  SET_SWRK_FOLDER: 'settings:set-swrk-folder',
  SET_STATEMENTS_FOLDER: 'settings:set-statements-folder',
  SET_PODATKI_FOLDER: 'settings:set-podatki-folder',
  SET_DARK_MODE: 'settings:set-dark-mode',
  SET_LANGUAGE: 'settings:set-language',
  SET_SKIP_USER_APPROVAL: 'settings:set-skip-user-approval',
  SET_ALWAYS_USE_AI: 'settings:set-always-use-ai',
  SET_AI_MODEL: 'settings:set-ai-model',
  VERIFY_ADMIN_PASSWORD: 'settings:verify-admin-password',
  SET_E_DEKLARACJE_SRODOWISKO: 'settings:set-e-deklaracje-srodowisko',
  SET_CONTRACTOR_SORT_ORDER: 'settings:set-contractor-sort-order',
  SET_SIDEBAR_COLLAPSED: 'settings:set-sidebar-collapsed',
  SET_SIDEBAR_ORDER: 'settings:set-sidebar-order',
  SET_BOOKINGS_TILE_ORDER: 'settings:set-bookings-tile-order',
  SET_BOOKINGS_MONTH: 'settings:set-bookings-month',
  SET_CALENDAR_HOVER_CARD: 'settings:set-calendar-hover-card',
  GET_NOTIFICATION_PREFS: 'notifications:get-prefs',
  SET_NOTIFICATION_PREF: 'notifications:set-pref',
  SEND_TEST_NOTIFICATION: 'notifications:send-test',
  GET_INBOX: 'inbox:get',
  MARK_INBOX_READ: 'inbox:mark-read',
  DELETE_INBOX: 'inbox:delete',
  SET_LAST_SEEN_VERSION: 'settings:set-last-seen-version',
  EXPORT_SETTINGS: 'settings:export',
  IMPORT_SETTINGS: 'settings:import',
  
  // History
  GET_HISTORY: 'history:get-all',
  CLEAR_HISTORY: 'history:clear',
  IMPORT_HISTORY_FROM_FILE: 'history:import-from-file',
  EXPORT_HISTORY_TO_FILE: 'history:export-to-file',
  SET_KS_BOOKED_IN_DOM: 'ksiegowania:set-booked-in-dom',
  GET_KS_KONWERSJE: 'ksiegowania:get-konwersje',
  MARK_KS_PLIK_BOOKED: 'ksiegowania:mark-plik-booked',
  UNDO_KS_MANUAL: 'ksiegowania:undo-manual',
  SET_KS_DISCARDED: 'ksiegowania:set-discarded',

  // Backup (full snapshot: Supabase tables + local settings)
  BACKUP_EXPORT: 'backup:export',
  BACKUP_RESTORE: 'backup:restore',
  BACKUP_GET_STATUS: 'backup:get-status',
  BACKUP_OPEN_FOLDER: 'backup:open-folder',

  // Zaliczki (housing-community monthly fee summary)
  ZALICZKI_SELECT_PDFS: 'zaliczki:select-pdfs',
  ZALICZKI_EXTRACT_PDF: 'zaliczki:extract-pdf',
  ZALICZKI_GENERATE_XLSX: 'zaliczki:generate-xlsx',
  ZALICZKI_CACHE_STATS: 'zaliczki:cache-stats',
  ZALICZKI_CLEAR_CACHE: 'zaliczki:clear-cache',

  // Noty Świadczenia (correction notices for housing community settlements)
  NOTY_SELECT_PDFS: 'noty:select-pdfs',
  NOTY_SELECT_OUTPUT_DIR: 'noty:select-output-dir',
  NOTY_CONVERT: 'noty:convert',

  // Scalanie wpłat (merge daily-deposit files per community)
  SCALANIE_SELECT_FILES: 'scalanie:select-files',
  SCALANIE_ANALYZE_FILE: 'scalanie:analyze-file',
  SCALANIE_SELECT_OUTPUT_DIR: 'scalanie:select-output-dir',
  SCALANIE_MERGE: 'scalanie:merge',

  // Homebanking (merge multi-day, multi-bank homebanking files per bank)
  HOMEBANKING_SELECT_FILES: 'homebanking:select-files',
  HOMEBANKING_ANALYZE_FILE: 'homebanking:analyze-file',
  HOMEBANKING_SELECT_OUTPUT_DIR: 'homebanking:select-output-dir',
  HOMEBANKING_MERGE: 'homebanking:merge',

  // Odczyty liczników (supplier meter-reading workbooks → IMPEX txt)
  ODCZYTY_SELECT_FILES: 'odczyty:select-files',
  ODCZYTY_ANALYZE_FILE: 'odczyty:analyze-file',
  ODCZYTY_SELECT_OUTPUT_DIR: 'odczyty:select-output-dir',
  ODCZYTY_CONVERT: 'odczyty:convert',
  ODCZYTY_GET_HISTORY: 'odczyty:get-history',
  ODCZYTY_CLEAR_HISTORY: 'odczyty:clear-history',

  // Mailing (rate-change notifications to city units)
  MAILING_GET_ZGN: 'mailing:get-zgn',
  MAILING_ADD_ZGN: 'mailing:add-zgn',
  MAILING_UPDATE_ZGN: 'mailing:update-zgn',
  MAILING_DELETE_ZGN: 'mailing:delete-zgn',
  SET_ZGN_ADRESY: 'mailing:set-zgn-adresy',
  GET_ZGN_PELNOMOCNICY: 'zgn:get-pelnomocnicy',
  ADD_ZGN_PELNOMOCNIK: 'zgn:add-pelnomocnik',
  UPDATE_ZGN_PELNOMOCNIK: 'zgn:update-pelnomocnik',
  DELETE_ZGN_PELNOMOCNIK: 'zgn:delete-pelnomocnik',
  MAILING_GET_POLA: 'mailing:get-pola',
  MAILING_ADD_POLE: 'mailing:add-pole',
  MAILING_UPDATE_POLE: 'mailing:update-pole',
  MAILING_DELETE_POLE: 'mailing:delete-pole',
  MAILING_GET_SZABLONY: 'mailing:get-szablony',
  MAILING_ADD_SZABLON: 'mailing:add-szablon',
  MAILING_UPDATE_SZABLON: 'mailing:update-szablon',
  MAILING_DELETE_SZABLON: 'mailing:delete-szablon',
  MAILING_SELECT_ATTACHMENTS: 'mailing:select-attachments',
  MAILING_SEND: 'mailing:send',
  MAILING_GET_HISTORY: 'mailing:get-history',
  MAILING_CLEAR_HISTORY: 'mailing:clear-history',
  MAILING_GET_FILES_INFO: 'mailing:get-files-info',
  MAILING_CLEANUP_FILES: 'mailing:cleanup-files',
  MAILING_GET_SMTP: 'mailing:get-smtp',
  MAILING_SET_SMTP: 'mailing:set-smtp',
  MAILING_TEST_SMTP: 'mailing:test-smtp',
  MAILING_GET_TYPY: 'mailing:get-typy',
  MAILING_ADD_TYP: 'mailing:add-typ',
  MAILING_UPDATE_TYP: 'mailing:update-typ',
  MAILING_DELETE_TYP: 'mailing:delete-typ',
  MAILING_EXPORT: 'mailing:export',
  MAILING_RESOLVE_ODBIORCY: 'mailing:resolve-odbiorcy',
  MAILING_SHOW_IN_FOLDER: 'mailing:show-in-folder',

  // Zebrania (meeting materials, versioned)
  GET_ZEBRANIA: 'zebrania:get',
  ZEBRANIE_FROM_SPOTKANIE: 'zebrania:from-spotkanie',
  ZEBRANIE_ENSURE_FOR_SPOTKANIE: 'zebrania:ensure-for-spotkanie',
  ADD_ZEBRANIE: 'zebrania:add',
  UPDATE_ZEBRANIE: 'zebrania:update',
  DELETE_ZEBRANIE: 'zebrania:delete',
  ADD_ZEBRANIE_WERSJA: 'zebrania:add-wersja',
  DELETE_ZEBRANIE_WERSJA: 'zebrania:delete-wersja',
  UPDATE_ZEBRANIE_WERSJA: 'zebrania:update-wersja',
  SET_ZEBRANIE_DOKUMENT_GOTOWE: 'zebrania:set-dokument-gotowe',
  SET_ZEBRANIE_WERSJA_NAZWA: 'zebrania:set-wersja-nazwa',
  ZEBRANIA_SPRAWOZDANIA_LISTA: 'zebrania:sprawozdania-lista',
  ZEBRANIA_SPRAWOZDANIE_GET: 'zebrania:sprawozdanie-get',
  ZEBRANIE_WERSJA_ATTACH_SPRAWOZDANIE: 'zebrania:wersja-attach-sprawozdanie',
  ZEBRANIE_WERSJA_REMOVE_SPRAWOZDANIE: 'zebrania:wersja-remove-sprawozdanie',
  ZEBRANIE_WERSJA_SET_SPRAWOZDANIE_WSTEP: 'zebrania:wersja-set-sprawozdanie-wstep',
  ZEBRANIE_WERSJA_SET_SPRAWOZDANIE_LACZENIA: 'zebrania:wersja-set-sprawozdanie-laczenia',
  ZEBRANIE_SPRAWOZDANIE_LACZENIA_AI: 'zebrania:sprawozdanie-laczenia-ai',
  ZEBRANIE_SPRAWOZDANIE_WSTEP_AI: 'zebrania:sprawozdanie-wstep-ai',
  ZEBRANIA_PLAN_ZALICZKA_AI: 'zebrania:plan-zaliczka-ai',
  ZEBRANIE_WERSJA_SET_PLAN: 'zebrania:wersja-set-plan',
  ZEBRANIA_WSPOLNOTY_GET: 'zebrania:wspolnoty-get',
  ZEBRANIA_WSPOLNOTA_SET: 'zebrania:wspolnota-set',
  ZEBRANIA_USTAWIENIA_GET: 'zebrania:ustawienia-get',
  ZEBRANIA_USTAWIENIA_SET: 'zebrania:ustawienia-set',
  PULPIT_USTAWIENIA_GET: 'pulpit:ustawienia-get',
  PULPIT_USTAWIENIA_SET: 'pulpit:ustawienia-set',
  ZEBRANIA_DOKUMENT_EXPORT: 'zebrania:dokument-export',
  SPRAWOZDANIA_IMPORT: 'sprawozdania:import',
  SPRAWOZDANIE_DELETE: 'sprawozdania:delete',
  SPRAWOZDANIE_EXPORT: 'sprawozdania:export',
  ZEBRANIA_PAKIET_EXPORT: 'zebrania:pakiet-export',
  PLANY_WLASNE_GET: 'plany:get',
  PLAN_WLASNY_ADD: 'plany:add',
  PLAN_WLASNY_SET: 'plany:set',
  PLAN_WLASNY_DELETE: 'plany:delete',
  PLAN_WLASNY_EXPORT: 'plany:export',

  // Podatki — nieruchomości (DN-1)
  PODATKI_NIER_LISTA: 'podatki:nieruchomosci-lista',
  PODATKI_NIER_ADD: 'podatki:nieruchomosci-add',
  PODATKI_NIER_SET: 'podatki:nieruchomosci-set',
  PODATKI_NIER_DELETE: 'podatki:nieruchomosci-delete',
  PODATKI_NIER_PRZENIES: 'podatki:nieruchomosci-przenies',
  PODATKI_NIER_IMPORT: 'podatki:nieruchomosci-import',
  PODATKI_NIER_PDF: 'podatki:nieruchomosci-pdf',
  PODATKI_NIER_PDF_WSZYSTKIE: 'podatki:nieruchomosci-pdf-wszystkie',
  PODATKI_NIER_SET_DOM: 'podatki:nieruchomosci-set-dom',
  PODATKI_STAWKI_GET: 'podatki:stawki-get',
  PODATKI_STAWKI_SET: 'podatki:stawki-set',
  PODATKI_NIER_PODPISZ: 'podatki:nieruchomosci-podpisz',
  PODATKI_NIER_PODPISZ_WIELE: 'podatki:nieruchomosci-podpisz-wiele',
  PODATKI_NIER_PODPISZ_PRZERWIJ: 'podatki:nieruchomosci-podpisz-przerwij',

  // Podatki — CIT-8
  PODATKI_CIT_LISTA: 'podatki:cit-lista',
  PODATKI_CIT_ADD: 'podatki:cit-add',
  PODATKI_CIT_SET: 'podatki:cit-set',
  PODATKI_CIT_DELETE: 'podatki:cit-delete',
  PODATKI_CIT_PRZENIES: 'podatki:cit-przenies',
  PODATKI_CIT_PDF: 'podatki:cit-pdf',
  PODATKI_CIT_XML: 'podatki:cit-xml',
  PODATKI_CIT_PLIKI: 'podatki:cit-pliki',
  PODATKI_CIT_SET_ZLOZONE: 'podatki:cit-set-zlozone',
  PODATKI_CIT_PODPISZ_WIELE: 'podatki:cit-podpisz-wiele',
  PODATKI_CIT_PODPISZ_PRZERWIJ: 'podatki:cit-podpisz-przerwij',
  PODATKI_CIT_UPO: 'podatki:cit-upo',
  PODATKI_CIT_UPO_POBIERZ: 'podatki:cit-upo-pobierz',
  PODATKI_CIT_WYSYLKA_ROZSTRZYGNIJ: 'podatki:cit-wysylka-rozstrzygnij',
  PODATKI_CIT_USTAWIENIA_GET: 'podatki:cit-ustawienia-get',
  PODATKI_CIT_USTAWIENIA_SET: 'podatki:cit-ustawienia-set',
  PODATKI_CIT_KLASYFIKUJ_AI: 'podatki:cit-klasyfikuj-ai',
  PODATKI_CIT_PRZEGLAD: 'podatki:cit-przeglad',

  // Podatki — PIT (PIT-11 and PIT-4R)
  PODATKI_PIT_LISTA: 'podatki:pit-lista',
  PODATKI_PIT_ADD: 'podatki:pit-add',
  PODATKI_PIT_SET: 'podatki:pit-set',
  PODATKI_PIT_DELETE: 'podatki:pit-delete',
  PODATKI_PIT_PRZENIES: 'podatki:pit-przenies',
  PODATKI_PIT_IMPORT_XML: 'podatki:pit-import-xml',
  PODATKI_PIT_EXCEL_SZABLON: 'podatki:pit-excel-szablon',
  PODATKI_PIT_EXCEL_WCZYTAJ: 'podatki:pit-excel-wczytaj',
  PODATKI_PIT_PLIKI: 'podatki:pit-pliki',
  PODATKI_PIT_SET_ZLOZONE: 'podatki:pit-set-zlozone',
  PODATKI_PIT_PODPISZ_WIELE: 'podatki:pit-podpisz-wiele',
  PODATKI_PIT_PODPISZ_PRZERWIJ: 'podatki:pit-podpisz-przerwij',
  PODATKI_PIT_UPO: 'podatki:pit-upo',
  PODATKI_PIT_UPO_POBIERZ: 'podatki:pit-upo-pobierz',
  PODATKI_PIT_WYSYLKA_ROZSTRZYGNIJ: 'podatki:pit-wysylka-rozstrzygnij',

  // Podatki — ZUS (register, ZUA / ZZA / ZWUA / ZCNA, DRA + RCA + RSA as KEDU for Płatnik)
  PODATKI_ZUS_LISTA: 'podatki:zus-lista',
  PODATKI_ZUS_ADD: 'podatki:zus-add',
  PODATKI_ZUS_SET: 'podatki:zus-set',
  PODATKI_ZUS_DELETE: 'podatki:zus-delete',
  PODATKI_ZUS_ROZL_ADD: 'podatki:zus-rozl-add',
  PODATKI_ZUS_ROZL_SET: 'podatki:zus-rozl-set',
  PODATKI_ZUS_ROZL_DELETE: 'podatki:zus-rozl-delete',
  PODATKI_ZUS_PRZYGOTUJ: 'podatki:zus-przygotuj',
  PODATKI_ZUS_KOREKTA: 'podatki:zus-korekta',
  PODATKI_ZUS_IMPORT: 'podatki:zus-import',
  PODATKI_ZUS_PLIKI: 'podatki:zus-pliki',
  PODATKI_ZUS_SET_WYSLANE: 'podatki:zus-set-wyslane',
  PODATKI_ZUS_WYSLIJ: 'podatki:zus-wyslij',
  PODATKI_ZUS_WYSLIJ_PRZERWIJ: 'podatki:zus-wyslij-przerwij',
  PODATKI_ZUS_POTWIERDZENIA: 'podatki:zus-potwierdzenia',
  PODATKI_ZUS_POTWIERDZENIE_POBIERZ: 'podatki:zus-potwierdzenie-pobierz',
  PODATKI_ZUS_WYSYLKA_ROZSTRZYGNIJ: 'podatki:zus-wysylka-rozstrzygnij',
  PODATKI_ZUS_POLACZENIE: 'podatki:zus-polaczenie',
  SET_ZUS_SRODOWISKO: 'settings:set-zus-srodowisko',

  // Claude (MCP): the connection and its extension
  MCP_STAN: 'mcp:stan',
  MCP_WLACZ: 'mcp:wlacz',
  MCP_ZAPISY: 'mcp:zapisy',
  MCP_POLACZ: 'mcp:polacz',
  MCP_POKAZ_PLIK: 'mcp:pokaz-plik',

  // Podpis kwalifikowany (karta Szafir przez PKCS#11)
  PODPIS_KARTA_STAN: 'podpis:karta-stan',
  PODPIS_BIBLIOTEKA_WSKAZ: 'podpis:biblioteka-wskaz',
  PODPIS_BIBLIOTEKA_AUTO: 'podpis:biblioteka-auto',
  PODPIS_PDF_WYBIERZ: 'podpis:pdf-wybierz',
  PODPIS_PDF_ANALIZA: 'podpis:pdf-analiza',
  PODPIS_PDF_PODPISZ: 'podpis:pdf-podpisz',
  PODPIS_PDF_PRZERWIJ: 'podpis:pdf-przerwij',
  POZWY_LISTA: 'pozwy:lista',
  POZWY_GET: 'pozwy:get',
  POZWY_DODAJ: 'pozwy:dodaj',
  POZWY_ZAPISZ: 'pozwy:zapisz',
  POZWY_USUN: 'pozwy:usun',
  POZWY_XLS: 'pozwy:xls',
  POZWY_STAWKI_NBP: 'pozwy:stawki-nbp',
  POZWY_STAWKI_ZAPISANE: 'pozwy:stawki-zapisane',
  POZWY_KSIEGOWANIA: 'pozwy:ksiegowania',
  POZWY_DOCX: 'pozwy:docx',
  POZWY_PDF: 'pozwy:pdf',
  POZWY_STATUS: 'pozwy:status',
  POZWY_HISTORIA: 'pozwy:historia',
  POZWY_HISTORIA_POSTEP: 'pozwy:historia-postep',
  PRZEGLADY_STAN: 'przeglady:stan',
  PRZEGLADY_TYP_DODAJ: 'przeglady:typ-dodaj',
  PRZEGLADY_TYP_ZAPISZ: 'przeglady:typ-zapisz',
  PRZEGLADY_TYP_USUN: 'przeglady:typ-usun',
  PRZEGLADY_TYP_KOLEJNOSC: 'przeglady:typ-kolejnosc',
  PRZEGLADY_DODAJ: 'przeglady:dodaj',
  PRZEGLADY_ZAPISZ: 'przeglady:zapisz',
  PRZEGLADY_USUN: 'przeglady:usun',
  PRZEGLADY_WSPOLNOTA: 'przeglady:wspolnota',
  PRZEGLADY_ZALACZNIK_WYBIERZ: 'przeglady:zalacznik-wybierz',
  PRZEGLADY_ZALACZNIK_DODAJ: 'przeglady:zalacznik-dodaj',
  PRZEGLADY_ZALACZNIK_USUN: 'przeglady:zalacznik-usun',
  PRZEGLADY_ZALACZNIK_PODGLAD: 'przeglady:zalacznik-podglad',
  PRZEGLADY_ZALACZNIK_POBIERZ: 'przeglady:zalacznik-pobierz',
  PODPIS_HISTORIA_GET: 'podpis:historia-get',
  PODPIS_HISTORIA_CLEAR: 'podpis:historia-clear',
  KALENDARZ_PDF_EXPORT: 'kalendarz:pdf-export',
  RECORD_ZEBRANIE_POBRANIE: 'zebrania:record-pobranie',

  // Kalendarz (meetings, their user-defined types, and the account list the
  // participant picker reads)
  GET_APP_USERS: 'kalendarz:get-app-users',
  SET_APP_USER_NAME: 'users:set-name',
  SET_APP_USER_COLOR: 'users:set-color',
  // Poczta (the team's mailbox, read and analysed by the AI)
  POCZTA_GET: 'poczta:get',
  POCZTA_GET_ONE: 'poczta:get-one',
  POCZTA_LICZNIK: 'poczta:licznik',
  POCZTA_ASSIGN: 'poczta:assign',
  POCZTA_CLOSE: 'poczta:close',
  POCZTA_REOPEN: 'poczta:reopen',
  POCZTA_CLOSE_BULK: 'poczta:close-bulk',
  POCZTA_DELETE_SPAM: 'poczta:delete-spam',
  POCZTA_CREATE_TASK: 'poczta:create-task',
  POCZTA_ATTACH_TO_TASK: 'poczta:attach-to-task',
  POCZTA_SET_ADRES: 'poczta:set-adres',
  POCZTA_ORIGINAL: 'poczta:original',
  POCZTA_DOWNLOAD_ATTACHMENT: 'poczta:download-attachment',
  POCZTA_SCAN_NOW: 'poczta:scan-now',
  POCZTA_RETRY_AI: 'poczta:retry-ai',
  POCZTA_GET_SETTINGS: 'poczta:get-settings',
  POCZTA_SET_SETTINGS: 'poczta:set-settings',
  POCZTA_TEST: 'poczta:test',
  POCZTA_MOVE_TO_SHARED: 'poczta:move-to-shared',
  POCZTA_SKRZYNKA_SAVE: 'poczta:skrzynka-save',
  POCZTA_SKRZYNKA_REMOVE: 'poczta:skrzynka-remove',
  POCZTA_SKRZYNKA_TEST: 'poczta:skrzynka-test',
  POCZTA_GET_KOMENTARZE: 'poczta:get-komentarze',
  POCZTA_ADD_KOMENTARZ: 'poczta:add-komentarz',
  POCZTA_DELETE_KOMENTARZ: 'poczta:delete-komentarz',
  POCZTA_CHANGED: 'poczta:changed',
  SET_APP_USER_ZAKRES: 'users:set-zakres',
  SET_APP_USER_POCZTA_WYLACZONA: 'users:set-poczta-wylaczona',
  GET_SPOTKANIA_TYPY: 'kalendarz:get-typy',
  ADD_SPOTKANIE_TYP: 'kalendarz:add-typ',
  UPDATE_SPOTKANIE_TYP: 'kalendarz:update-typ',
  DELETE_SPOTKANIE_TYP: 'kalendarz:delete-typ',
  GET_SPOTKANIA_LOKALIZACJE: 'kalendarz:get-lokalizacje',
  ADD_SPOTKANIE_LOKALIZACJA: 'kalendarz:add-lokalizacja',
  UPDATE_SPOTKANIE_LOKALIZACJA: 'kalendarz:update-lokalizacja',
  DELETE_SPOTKANIE_LOKALIZACJA: 'kalendarz:delete-lokalizacja',
  GET_SPOTKANIA: 'kalendarz:get-spotkania',
  ADD_SPOTKANIE: 'kalendarz:add-spotkanie',
  UPDATE_SPOTKANIE: 'kalendarz:update-spotkanie',
  DELETE_SPOTKANIE: 'kalendarz:delete-spotkanie',
  ACK_SPOTKANIE_TERMIN: 'kalendarz:ack-termin',
  SET_SPOTKANIE_TERMIN_STATUS: 'kalendarz:set-termin-status',
  SET_SPOTKANIE_MATERIALY: 'kalendarz:set-materialy',
  SEND_TEST_MATERIALY_NOTIFICATION: 'notifications:send-test-materialy',
  GET_SPOTKANIA_MAILINGI: 'kalendarz:get-mailingi',

  // Zadania (Kanban)
  GET_ZADANIA: 'zadania:get',
  ADD_ZADANIE: 'zadania:add',
  REPORT_RECOGNITION_PROBLEM: 'zadania:report-recognition',
  UPDATE_ZADANIE: 'zadania:update',
  PATCH_ZADANIE: 'zadania:patch',
  MOVE_ZADANIE: 'zadania:move',
  DELETE_ZADANIE: 'zadania:delete',
  ARCHIVE_ZADANIE: 'zadania:archive',
  ZADANIA_PICK_ATTACHMENT: 'zadania:pick-attachment',
  ZADANIA_UPLOAD_ATTACHMENT: 'zadania:upload-attachment',
  ZADANIA_DOWNLOAD_ATTACHMENT: 'zadania:download-attachment',
  ZADANIA_DOWNLOAD_ALL_ATTACHMENTS: 'zadania:download-all-attachments',
  ZADANIA_DISCARD_ATTACHMENTS: 'zadania:discard-attachments',
  ZADANIA_ATTACHMENT_IMAGE: 'zadania:attachment-image',
  ZADANIA_ATTACHMENT_THUMB: 'zadania:attachment-thumb',
  ZADANIA_STORE_ATTACHMENT_THUMB: 'zadania:store-attachment-thumb',
  GET_ZADANIE_KOMENTARZE: 'zadania:get-komentarze',
  GET_ZADANIA_NOTATKI: 'zadania:get-notatki',
  ADD_ZADANIE_NOTATKA: 'zadania:add-notatka',
  DELETE_ZADANIE_NOTATKA: 'zadania:delete-notatka',
  UPDATE_ZADANIE_NOTATKA: 'zadania:update-notatka',
  GET_ZADANIA_KOMENTARZE_PODSUMOWANIE: 'zadania:get-komentarze-podsumowanie',
  ADD_ZADANIE_KOMENTARZ: 'zadania:add-komentarz',
  DELETE_ZADANIE_KOMENTARZ: 'zadania:delete-komentarz',
  CZAT_WIADOMOSCI: 'czat:wiadomosci',
  CZAT_ROZMOWY: 'czat:rozmowy',
  CZAT_PRZECZYTANO: 'czat:przeczytano',
  CZAT_ODCZYTY: 'czat:odczyty',
  CZAT_OBECNI: 'czat:obecni',
  CZAT_Z_OSOBA: 'czat:z-osoba',
  CZAT_GRUPA: 'czat:grupa',
  CZAT_OPUSC: 'czat:opusc',
  CZAT_WYSLIJ: 'czat:wyslij',
  CZAT_USUN: 'czat:usun',

  // Księgowania: priorities with a note, and notes on a community
  GET_KS_PRIORYTETY: 'ksiegowania:get-priorytety',
  GET_KS_PRZYPISANIA: 'ksiegowania:get-przypisania',
  SET_KS_PRZYPISANIE: 'ksiegowania:set-przypisanie',
  GET_KS_NIEKSIEGOWALNE: 'ksiegowania:get-nieksiegowalne',
  ADD_KS_NIEKSIEGOWALNE: 'ksiegowania:add-nieksiegowalne',
  REMOVE_KS_NIEKSIEGOWALNE: 'ksiegowania:remove-nieksiegowalne',
  // The booking audit's PDFs (supabase/ksiegowania-kontrole.sql)
  GET_KS_KONTROLE: 'ksiegowania:get-kontrole',
  SET_KS_KONTROLA_DONE: 'ksiegowania:set-kontrola-done',
  SET_KS_KONTROLA_OSOBA: 'ksiegowania:set-kontrola-osoba',
  PREVIEW_KS_KONTROLA: 'ksiegowania:preview-kontrola',
  PREVIEW_KS_SCIAGAWKA: 'ksiegowania:preview-sciagawka',
  ADD_KS_PRIORYTET: 'ksiegowania:add-priorytet',
  SET_KS_PRIORYTET_NOTATKA: 'ksiegowania:set-priorytet-notatka',
  REMOVE_KS_PRIORYTET: 'ksiegowania:remove-priorytet',
  REORDER_KS_PRIORYTETY: 'ksiegowania:reorder-priorytety',
  GET_KS_UWAGI: 'ksiegowania:get-uwagi',
  ADD_KS_UWAGA: 'ksiegowania:add-uwaga',
  UPDATE_KS_UWAGA: 'ksiegowania:update-uwaga',
  SET_KS_UWAGA_RESOLVED: 'ksiegowania:set-uwaga-resolved',
  DELETE_KS_UWAGA: 'ksiegowania:delete-uwaga',
  GET_KS_PLIKI: 'ksiegowania:get-pliki',
  SCAN_KS_PLIKI: 'ksiegowania:scan-pliki',
  RESOLVE_KS_SCAN: 'ksiegowania:resolve-scan',
  DELETE_KS_PLIK: 'ksiegowania:delete-plik',
  PREVIEW_PDF: 'files:preview-pdf',

  // Auth (Supabase-backed)
  AUTH_SIGN_IN: 'auth:sign-in',
  AUTH_SIGN_OUT: 'auth:sign-out',
  AUTH_GET_SESSION: 'auth:get-session',
  AUTH_CONSUME_EXPIRY_NOTICE: 'auth:consume-expiry-notice',

  // E-perf: lighter reads for views that need one row or one column
  GET_SPOTKANIE: 'kalendarz:get-spotkanie',
  GET_ZEBRANIA_STATUS: 'zebrania:get-status',
  GET_ZEBRANIE: 'zebrania:get-one',
  GET_ZADANIE: 'zadania:get-one',
  // Drop main's cached lists before a read meant to see other people's changes
  DATA_CACHE_INVALIDATE: 'data:cache-invalidate',
  // Pliki z historii w chmurze: what Settings shows about the cloud copies
  ARCHIWUM_STAN: 'archiwum:stan',
  ARCHIWUM_POBIERANIE_ANULUJ: 'archiwum:pobieranie-anuluj',
  // Asystent AI: asking (the answer streams as 'asystent:zdarzenie'), conversations, the limit
  ASYSTENT_ZAPYTAJ: 'asystent:zapytaj',
  ASYSTENT_ZATRZYMAJ: 'asystent:zatrzymaj',
  ASYSTENT_ROZMOWY: 'asystent:rozmowy',
  ASYSTENT_WIADOMOSCI: 'asystent:wiadomosci',
  ASYSTENT_USUN_ROZMOWE: 'asystent:usun-rozmowe',
  ASYSTENT_OCEN: 'asystent:ocen',
  ASYSTENT_LIMIT: 'asystent:limit',
  ASYSTENT_ADMIN_STAN: 'asystent:admin-stan',
  ASYSTENT_USTAW: 'asystent:ustaw',
  ASYSTENT_POPRAWIONE: 'asystent:poprawione',
} as const;

/**
 * A Zebrania entry as the calendar needs it: which meeting it belongs to and
 * where its newest version stands. `getZebrania` carries every version's
 * statement and plan JSON; the calendar only ever reads this much of it.
 */
export interface ZebranieStatusRow {
  id: number;
  spotkanieId: number | null;
  /** The newest version (highest number) — null for an entry with none. */
  wersja: Pick<ZebranieWersja, 'id' | 'major' | 'minor' | 'status' | 'gotowe'> | null;
}
