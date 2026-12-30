/**
 * Shared AddressMatcher - Generic address/apartment extraction logic
 * 
 * Merges patterns from both Santander XML and PKO MT940 converters.
 * Both converters delegate to this module for address matching.
 * 
 * Confidence model: overall = (address + apartment + tenantName) / 3
 * Address validation: extracted addresses are validated against known properties
 * Polish char normalization: handles ąćęłńóśźż transparently
 * 
 * REVERSIBILITY: If this module causes regressions, each converter's
 * regex-extractor.ts has the original logic in git history. Just revert
 * the regex-extractor files to restore old behavior.
 */

import { Adres, ApartmentMappingTarget, MatchedRuleRef } from './types';
import {
  isLetteredApartment,
  letteredApartmentInText,
  stripAddressCodes,
  apartmentGlueInText,
  apartmentSplitInText,
  apartmentWidthImplausible,
  HELD_BACK_CONFIDENCE,
} from './apartment-account';
import { mappingPhrases, mappingTargets, normalizeRecognizedApartment, phraseNeedle } from './apartment-mapping';

/**
 * The letter part of an apartment number — the `A` in `17A`.
 *
 * Appended to every apartment capture group in this file. Two deliberate limits:
 *
 *  - **Glued only.** The letter must sit directly against the digits. A payer who
 *    writes "BOGUNKI 5/27 A" while their own address says "M.27" means apartment
 *    27, and treating the stray "A" as part of the number would invent a lokal
 *    27A — the same class of mis-booking, just in the other direction.
 *  - **Exactly one letter.** `(?![A-Za-z])` stops the group from eating into a
 *    following word, which matters because MT940 subfields are concatenated
 *    without a separator, so a field boundary can put text right after a number.
 *
 * Capturing the letter is not what makes this safe, though — see
 * letteredApartmentInText() and the needsAccount flag. If a lettered number ever
 * slipped past these groups, the result would be a bare "17", which is precisely
 * the bug. So the guard is built to notice the letter in the text independently
 * of whether any capture group managed to grab it.
 */
const APT_LETTER = String.raw`(?:[A-Za-z](?![A-Za-z]))?`;

/**
 * Apartment-extraction patterns, in the priority order extractApartmentNumber
 * applies them: explicit identifiers, then apartment prefixes, then address
 * shapes, then a bare leading number.
 *
 * Hoisted to module scope for the same two reasons as the generic patterns below:
 * they compile once instead of on every transaction, and the shared APT_LETTER
 * fragment is interpolated in exactly one place per pattern, so the letter cannot
 * be forgotten in one of them the way it originally was in all of them.
 */
const APT_PATTERNS = {
  /** "Wspolnotanr 27 - Identyfikator lokalu 26" (Santander-specific) */
  wspolnota: new RegExp(
    String.raw`wspolnotanr\s+(\d+)\s*-\s*identyfikator\s+lokalu\s+(\d+${APT_LETTER})`,
    'i',
  ),
  /** "identyfikator lokalu X/Y" or "identyfikator: X/Y" → building=X, apartment=Y */
  identSlash: new RegExp(
    String.raw`identyfikator(?:\s+lokalu)?[:\s]+(\d+)\/(\d+${APT_LETTER})`,
    'i',
  ),
  /** "identyfikator lokalu XX" (standalone, no slash) */
  identStandalone: new RegExp(
    String.raw`identyfikator\s+lokalu\s+(\d+${APT_LETTER})(?!\s*\/)`,
    'i',
  ),
  /** "lokal ID X/Y" (Santander-specific) */
  lokalId: new RegExp(String.raw`lokal\s+id\s+(\d+)\/(\d+${APT_LETTER})`, 'i'),
  /** "ID LOKALU X/Y" or "ID. LOKALU X/Y" */
  idLokaluSlash: new RegExp(String.raw`id\.?\s+lokalu\s+(\d+)\/(\d+${APT_LETTER})`, 'i'),
  /** "ID LOKALU XX" (standalone, no slash) */
  idLokaluStandalone: new RegExp(
    String.raw`id\.?\s+lokalu\s+(\d+${APT_LETTER})(?!\s*\/\d)`,
    'i',
  ),
  /** "ID: X/Y" or "ID.X/Y" (Santander-style, more general ID with slash) */
  idGeneralSlash: new RegExp(String.raw`\bid[:\s\.]+(\d+)\/(\d+${APT_LETTER})`, 'i'),
  /** "lokal numer: 111" / "lokal nr: 111" / "lokal: 111" / "lokal 111" */
  lokal: new RegExp(
    String.raw`lokal(?:\s+numer|\s+nr)?[:\s]+(\d+${APT_LETTER})(?![\d\/])`,
    'i',
  ),
  /** "lokalu: 17" / "lokalu 17" */
  lokalu: new RegExp(String.raw`lokalu[:\s]+(\d+${APT_LETTER})(?![\d\/])`, 'i'),
  /** "mieszkanie 111", "lok. 111", "loc. 111", "m. 111", "m.111" */
  prefix: new RegExp(
    String.raw`\b(?:mieszkanie|lok\.?|loc\.?|lokal)\s*(\d+${APT_LETTER})|\bm\.?\s*(\d+${APT_LETTER})(?!\s*pln)`,
    'i',
  ),
  /**
   * "AL. LOTNIKÓW 20/82", "ALEJA LOTNIKÓW20/51" — street prefix, building may
   * carry a letter (2A), apartment may too (17A). Years are excluded so a date
   * like "20/2026" is not read as apartment 2026.
   */
  addressWithPrefix: new RegExp(
    String.raw`(?:aleja|al\.|ulica|ul\.)\s*[\wąćęłńóśźżĄĆĘŁŃÓŚŹŻ\s]+?\s*(\d{1,3}[A-Z]?)\/(?!(?:19|20)\d{2})(\d{1,4}${APT_LETTER})`,
    'i',
  ),
  /** "Lotników 20/33" — no street prefix, street name must be 4+ chars. */
  streetSlash: new RegExp(
    String.raw`(?<!czynsz|zaliczka|zaliczki|fundusz|remontowy|remontowa|opłata|oplata|rata|wpłata|wplata|przelew|należność|naleznosc)\s+([a-ząćęłńóśźżA-ZĄĆĘŁŃÓŚŹŻ]{4,})\s+(\d{1,3}[A-Z]?)\/(?!(?:19|20)\d{2})(\d{1,4}${APT_LETTER})`,
    'i',
  ),
  /** Glued postal code: "lok. 5602-668" → apartment=56, postal=02-668 */
  postalGlued: new RegExp(
    String.raw`\b(?:mieszkanie|lok\.?|loc\.|lokal)\s*(\d{1,3}${APT_LETTER})(0[0-9]-\d{3})`,
    'i',
  ),
  /** Number at the very beginning of the text: "109 CZYNSZ ZA..." */
  leadingNumber: new RegExp(String.raw`^(\d{1,4}${APT_LETTER})(?!\s*pln)\s`, 'i'),
} as const;

/**
 * Matches a street-address clause ("ul. Lutomierska 109A ", "al. Lotników 20 ")
 * sitting immediately before the current position (used with a "before the
 * match" substring, anchored with `$`).
 *
 * Guards the `lokal`/`lokalu`/`prefix` apartment patterns: those keywords are
 * normally standalone lokal references ("CZYNSZ ZA LOKAL 15") and are trusted
 * as identifiers without address validation. But the same "m.NN"/"lokal NN"
 * shape also occurs glued to the end of an unrelated street address — most
 * commonly the payer's own home address in the counterparty field ("PIOTR
 * KOWALSKI UL. LUTOMIERSKA 109A M.89"). There the number is the payer's own
 * apartment on that street, not a reference to any managed property, and must
 * not be trusted as a bare identifier — see extractApartmentNumber.
 *
 * Requires the "ul."/"al." marker (rather than any word+number pair) to keep
 * false positives rare: Polish bank statements consistently prefix a real
 * street name this way, so requiring it only misses the guard for addresses
 * written without it, never adds a false trigger. The marker need not start a
 * word — banks glue it to the payer's name ("JANECZEKUL.PCK 25") — and the
 * building number may be glued to the street ("UL.KLONOWA112 M.2A").
 */
const FOREIGN_STREET_BEFORE_APARTMENT = new RegExp(
  String.raw`(?:ulica|aleja|ul\.?|al\.?)\s*[a-z]{3,}(?:[-\s][a-z]{3,})?\s*\d{1,4}[a-z]?\s*$`,
  'i',
);

// Generic fallback patterns — hoisted to module scope so they're compiled once,
// not rebuilt on every extractAddress() call.
const GENERIC_PATTERN_1 = new RegExp(
  String.raw`(?:aleja|al|ulica|ul)\.?\s+([\wąćęłńóśźż]+(?:\s+[\wąćęłńóśźż]+)?)\s+(\d+)\s*[/\s]?\s*(?:m\.?\s*)?(?:lok\.?\s*)?(\d+${APT_LETTER})?`,
  'i',
);
const GENERIC_PATTERN_2 = new RegExp(
  String.raw`([\wąćęłńóśźż]+(?:\s+[\wąćęłńóśźż]+)?)\s+(\d+)\s*[/\s]?\s*(?:m\.?\s*)?(?:lok\.?\s*)?(\d+${APT_LETTER})?`,
  'i',
);
/**
 * Splits a configured address name into street + building number: "Bogunki 5",
 * "Bachmacka 6A".
 *
 * The optional letter is load-bearing. Without it a name like "Bachmacka 6A"
 * parsed to *no* building number, and extractAddress skips every variation whose
 * building is unknown — so the known-address path silently never ran for such a
 * community, leaving it on the generic fallback patterns.
 *
 * So is the optional second number: "Jadźwingów 5/7" is ONE building, numbered
 * 5/7. Unparsed, it had no known-address pattern, and the generic patterns read
 * "UL. JADŹWINGÓW 5/7" in a payer's address as building 5, apartment 7.
 */
const ADDRESS_NAME = /^(.+?)\s+(\d+[A-Za-z]?(?:\/\d+[A-Za-z]?)?)$/;
/**
 * What {@link AddressMatcher.statedApartments} reads, on lower-case text without Polish
 * marks in which this community's own "street building" is replaced by one sign.
 */
const OWN_ADDRESS = '§';
/** The year of "12/2026" — but not apartment 2008, which exists. */
const YEAR = '20[23][0-9](?![0-9])';
/** Not a date ("11 2026", "01.2026", "1-2026"), an amount ("500,00", "50 zl") or part of a longer number. */
const STATED_NUMBER = String.raw`(?!(?:0?[1-9]|1[0-2])\s+${YEAR})[0-9]{1,4}${APT_LETTER}(?![0-9]|[.-][0-9]|,[0-9]{2}(?![0-9])|\s*\/\s*[0-9]|\s*(?:pln|zl)\b)`;
/** "200", or the last part of "5/200": before the slash is the building or the community's code. */
const STATED_ITEM = String.raw`(?:[0-9]{1,3}[a-z]?\s*\/\s*(?!${YEAR}))?${STATED_NUMBER}`;
/** "150", "150 i 200", "150, 5/200". */
const STATED_LIST = String.raw`(${STATED_ITEM}(?:\s*(?:,|\+|&|\bi\b|\boraz\b)\s*${STATED_ITEM})*)`;
const STATED_ITEMS = /(?:([0-9]{1,3})[a-z]?\s*\/\s*)?([0-9]{1,4}(?:[a-z](?![a-z]))?)/g;
const STATED_NAMED = new RegExp(
  String.raw`\b(?:lokal(?:e|i|u|ami)?|lok|loc|mieszkani[a-z]{1,3}|m)(?![a-z])[.:]?\s*(?:(?:nr|numer|id)\b[.:]?\s*)?${STATED_LIST}`,
  'g',
);
/** "identyfikator lokalu 26", "id: 27/26", "identyfikator 27 26" — of a pair the second is the apartment, the first the community's code. */
const STATED_IDENTIFIER = new RegExp(
  String.raw`\b(?:identyfikator|id)\b[.:]?\s*(?:(?:lokalu?\b[.:]?\s*)?[0-9]{1,3}\s*\/\s*|[0-9]{1,3}\s+(?=${STATED_NUMBER}))?(?:lokalu?\b[.:]?\s*)?(?!${YEAR})(${STATED_NUMBER})`,
  'g',
);
const STATED_AT_ADDRESS = new RegExp(String.raw`${OWN_ADDRESS}\s*\/\s*(?!${YEAR})${STATED_LIST}`, 'g');
const STREET_BLACKLIST =
  /^(czynsz|zaliczka|zaliczki|fundusz|remontowy|remontowa|opłata|oplata|rata|wpłata|wplata|przelew|należność|naleznosc|płatność|platnosc|faktura|rachunek|za\s+)/i;

// === PUBLIC TYPES ===

export interface ApartmentExtraction {
  building: string | null;
  apartment: string;
  source: 'identifier' | 'address-pattern' | 'prefix-pattern' | 'fallback';
}

export interface AddressExtraction {
  streetName: string | null;
  buildingNumber: string | null;
  apartmentNumber: string | null;
  fullAddress: string | null;
}

export interface ConfidenceScores {
  address: number;
  apartment: number;
  tenantName: number;
  overall: number;
}

export interface AddressMatchResult {
  streetName: string | null;
  buildingNumber: string | null;
  apartmentNumber: string | null;
  fullAddress: string | null;
  tenantName: string | null;
  isZGN: boolean;
  confidence: ConfidenceScores;
  warnings: string[];
  /** True when the apartment number came from a user-defined ApartmentMapping rule. */
  matchedByManualMapping: boolean;
  /** The rule that matched, when `matchedByManualMapping` — what the review screen counts confirmations of. */
  matchedRule?: MatchedRuleRef;
  /** Account symbol from the matching rule's "konto lokalu", when the rule set one. */
  accountOverride: string | null;
  /**
   * True when the apartment number carries a letter (17A) and no account symbol
   * is known for it, so the transaction must not be booked automatically. The
   * confidence is held below the review threshold whenever this is set.
   */
  needsAccount: boolean;
  /**
   * The apartments a matched rule offers, when the rule names more than one.
   * Empty for every other kind of match.
   *
   * While this is non-empty, `apartmentNumber` is deliberately null: the rule
   * recognized the payer, not the apartment, and picking one of several owned by
   * the same person is a decision only the user can make. Leaving the number out
   * is what keeps the money safe — nothing downstream can book a transaction with
   * no apartment, so an ignored row lands in "NIEROZPOZNANE" instead of on a
   * plausible-looking wrong account.
   */
  apartmentChoices: ApartmentMappingTarget[];
}

// === INTERNAL PRECOMPUTED TYPES ===

/** One name-variation of an address, with everything derivable precomputed. */
interface CompiledVariation {
  /** Building number for this variation (from the variation, or the main name). */
  building: string | null;
  /** Regex matching "street + building + optional apartment" — null when no building. */
  streetPattern: RegExp | null;
  /** Street (ascii, no diacritics, no spaces/hyphens) for validation containment checks. */
  knownWithoutSpaces: string;
}

/** One apartment a rule points at, normalized at build time. */
interface CompiledMappingTarget {
  apartment: string;
  /** Explicit account symbol from the rule, or null to use the default prefix rule. */
  accountOverride: string | null;
}

/** A precomputed apartment-mapping rule (street/building/apartments fixed at build time). */
interface CompiledMapping {
  /** The address and rule id this was compiled from. */
  ref: MatchedRuleRef;
  /** Every phrase of the rule, normalized; the rule fires when any one occurs. */
  needles: string[];
  /**
   * The reading this rule corrects (see ApartmentMapping.recognizedApartment), or
   * null for a rule that applies on its phrase alone.
   */
  recognized: string | null;
  streetName: string;
  buildingNumber: string | null;
  /** Address without an apartment — used when the rule offers several. */
  baseAddress: string;
  /** Never empty; more than one entry means the user has to pick. */
  targets: CompiledMappingTarget[];
}

/** All transaction-independent derived data for one address. */
interface CompiledAddress {
  mainStreet: string;
  variations: CompiledVariation[];
  mappings: CompiledMapping[];
  /**
   * "Street 5/7" for each name of this community whose building number holds a
   * slash — matched on the diacritic-free text, like `streetPattern`, to find
   * the slash maskCompoundBuildings takes out.
   */
  compoundPatterns: RegExp[];
  /** Each "street building" of this community on its own — "Testowa 5", never the beginning of "Testowa 55" or "5a". */
  ownAddress: RegExp[];
}

// === MAIN CLASS ===

export class AddressMatcher {
  private addresses: Adres[];
  /** Precomputed per-address regexes/normalized strings — built once, reused per transaction. */
  private compiled: CompiledAddress[];

  constructor(addresses: Adres[] = []) {
    this.addresses = addresses;
    this.compiled = addresses.map(addr => this.compileAddress(addr));
  }

  private compileAddress(addr: Adres): CompiledAddress {
    const mainParsed = addr.nazwa.match(ADDRESS_NAME);
    const mainStreet = mainParsed ? mainParsed[1] : addr.nazwa;
    const mainBuilding = mainParsed ? mainParsed[2] : null;

    const nameVariations = [addr.nazwa, ...(addr.alternativeNames || [])];
    const variations: CompiledVariation[] = nameVariations.map(addrName => {
      const addressMatch = addrName.match(ADDRESS_NAME);
      const street = addressMatch ? addressMatch[1].toLowerCase() : addrName.toLowerCase();
      const building = addressMatch ? addressMatch[2] : mainBuilding;

      // Build the street+building matching regex (only when a building is known).
      let streetPattern: RegExp | null = null;
      if (building) {
        const flexibleStreet = this.flexifyStreetName(street);
        // A building numbered "5/7" may be written "5 / 7".
        const buildingPattern = this.escapeRegex(building).replace('/', '\\s*\\/\\s*');
        streetPattern = new RegExp(
          `(${flexibleStreet})\\s*${buildingPattern}\\s*[/\\s]?\\s*(?:m\\.?\\s*)?(?:lok\\.?\\s*)?(?:loc\\.?\\s*)?([0-9]+${APT_LETTER})?`,
          'i',
        );
      }

      // Validation containment key (mirrors isAddressInKnownProperties).
      const knownStreet = (addressMatch ? addressMatch[1] : addrName).toLowerCase().trim();
      const normalizedKnown = knownStreet.replace(/^(?:aleja|al\.?|ulica|ul\.?)\s+/i, '');
      const knownWithoutSpaces = this.normalizePolishChars(normalizedKnown).replace(/[-\s]+/g, '');

      return { building, streetPattern, knownWithoutSpaces };
    });

    // Parse street/building context from the address name for apartment mappings.
    const parsed = addr.nazwa.match(ADDRESS_NAME);
    const mapStreet = parsed ? parsed[1] : addr.nazwa;
    const mapBuilding = parsed ? parsed[2] : null;
    const mappings: CompiledMapping[] = (addr.apartmentMappings || [])
      .map(mapping => {
        const needles = mappingPhrases(mapping).map(phraseNeedle);
        const targets: CompiledMappingTarget[] = mappingTargets(mapping)
          .map(target => ({
            apartment: this.normalizeApartment(target.apartmentNumber),
            accountOverride: (target.kontoLokalu || '').trim() || null,
          }))
          .filter(target => target.apartment.length > 0);
        if (needles.length === 0 || targets.length === 0) return null;
        return {
          ref: { adresId: addr.id, ruleId: mapping.id },
          needles,
          recognized: normalizeRecognizedApartment(mapping.recognizedApartment),
          streetName: mapStreet,
          buildingNumber: mapBuilding,
          baseAddress: mapBuilding ? `${mapStreet} ${mapBuilding}` : mapStreet,
          targets,
        };
      })
      .filter((m): m is CompiledMapping => m !== null);

    const compoundPatterns = nameVariations.flatMap((addrName) => {
      const named = addrName.match(ADDRESS_NAME);
      if (!named || !named[2].includes('/')) return [];
      const [first, second] = named[2].split('/').map((part) => this.escapeRegex(part));
      return [
        new RegExp(`(${this.flexifyStreetName(named[1].toLowerCase())}\\s*${first}\\s*)\\/\\s*${second}(?![0-9])`, 'gi'),
      ];
    });
    const ownAddress = nameVariations.flatMap((addrName) => {
      const named = addrName.match(ADDRESS_NAME);
      const street = named ? named[1] : addrName;
      const building = named ? named[2] : mainBuilding;
      if (!building) return [];
      const number = this.escapeRegex(building.toLowerCase()).replace('/', '\\s*[/-]\\s*');
      // After the number: no digit, and no letter of its own but the "m" of "5m200".
      return [new RegExp(`${this.flexifyStreetName(street.toLowerCase())}\\s*${number}(?![0-9]|[a-ln-z](?![a-z]))`, 'g')];
    });
    return { mainStreet, variations, mappings, compoundPatterns, ownAddress };
  }

  /**
   * The text with each managed building number that holds a slash, where it
   * stands after its own street ("Jadźwingów 5/7"), written "5-7": it names ONE
   * building, so neither the apartment patterns nor the lettered-apartment
   * guard may read it as "building 5, apartment 7" — or, glued to what follows
   * ("5/7M143"), as apartment 7M. The same number after another street stays.
   */
  private maskCompoundBuildings(text: string): string {
    // Found on the diacritic-free text — any Polish letter the payer typed (or
    // the bank's "?") — and edited at the same place in the text itself:
    // folding maps one character to one, so the positions agree.
    const folded = this.normalizePolishChars(text.toLowerCase());
    if (folded.length !== text.length) return text;
    const chars = [...text];
    if (chars.length !== text.length) return text;
    for (const compiled of this.compiled) {
      for (const pattern of compiled.compoundPatterns) {
        for (const m of folded.matchAll(pattern)) chars[m.index! + m[1].length] = '-';
      }
    }
    return chars.join('');
  }

  /**
   * Main entry point - extract address/apartment/tenant from transaction text.
   *
   * @param combinedText  All transaction text combined (description + counterparty etc.)
   * @param counterpartyName  Optional counterparty name for tenant name extraction.
   *                          For Santander: pass descOpt. For PKO: pass counterpartyName.
   */
  match(combinedText: string, counterpartyName?: string): AddressMatchResult {
    // 1. Check for ZGN (Zakład Gospodarki Nieruchomościami)
    if (combinedText.toUpperCase().includes('GOSP. NIERUCHOM')) {
      return {
        streetName: null,
        buildingNumber: null,
        apartmentNumber: 'ZGN',
        fullAddress: 'ZGN',
        tenantName: null,
        isZGN: true,
        confidence: { address: 100, apartment: 100, tenantName: 0, overall: 95 },
        warnings: [],
        matchedByManualMapping: false,
        accountOverride: null,
        needsAccount: false,
        apartmentChoices: [],
      };
    }

    // 1b. User-defined apartment mappings (highest priority — explicit rules for
    //     "weird" recurring payments the matcher can't otherwise resolve).
    //     High confidence (95) so the regex path accepts it and AI is skipped;
    //     the matchedByManualMapping flag still forces the transaction into review.
    //     A rule naming several apartments returns no number and offers them as
    //     `apartmentChoices` instead — see matchApartmentMapping.
    const mappingMatch = this.matchApartmentMapping(combinedText, counterpartyName);
    if (mappingMatch) {
      return mappingMatch;
    }

    // 2. Take the address codes out, then extract apartment/identifier from text.
    //    Both extractors below read the stripped text, because the glued postal
    //    code fools them in opposite directions: the apartment patterns read
    //    "M.202-620" as apartment 202, and the known-address path reads the plain
    //    "Puławska 116 02-620" as apartment 02. Stripping happens *after* the
    //    rules above, so a rule whose phrase contains a postal code still matches.
    //    The apartment is read with the managed buildings numbered "5/7" masked
    //    (maskCompoundBuildings); the known-address path below matches them as they are.
    const scanText = stripAddressCodes(combinedText);
    const maskedText = this.maskCompoundBuildings(combinedText);
    const apartmentResult = this.extractApartmentNumber(stripAddressCodes(maskedText));

    // 3. Match address against known properties
    const addressResult = this.extractAddress(
      scanText,
      apartmentResult?.apartment || null
    );

    // 4. Validate address against configured properties
    let isValidAddress = false;
    if (this.addresses.length === 0) {
      // No addresses configured → accept any detected address (testing/demo mode)
      isValidAddress = !!addressResult.streetName;
    } else if (addressResult.streetName) {
      isValidAddress = this.isAddressInKnownProperties(
        addressResult.streetName,
        addressResult.buildingNumber
      );
    }

    // 5. Determine data trust level
    //    Identifiers (IDENTYFIKATOR: X/Y, etc.) are trusted even without address validation
    //    Address/prefix patterns require address validation
    const hasIdentifier = apartmentResult?.source === 'identifier';
    const useData = isValidAddress || hasIdentifier;

    // 5a. Determine apartment source quality
    //     "confirmed" = apartment number came from known address match (extractAddress with match[2])
    //     "unconfirmed" = apartment came from extractApartmentNumber (may be tenant's home address)
    const apartmentFromKnownAddress = isValidAddress && !!addressResult.apartmentNumber;
    const apartmentFromIdentifier = hasIdentifier && !!apartmentResult?.apartment;
    const apartmentConfirmed = apartmentFromKnownAddress || apartmentFromIdentifier;

    // 6. Extract tenant name (from counterparty if provided, else from combined text)
    const tenantName = this.extractTenantName(counterpartyName || combinedText);

    // 7. Calculate confidence scores (CONSERVATIVE policy)
    const confidence = this.calculateConfidence(
      addressResult,
      tenantName,
      isValidAddress,
      hasIdentifier,
      apartmentConfirmed
    );

    // 8. Build warnings
    const warnings: string[] = [];
    if (!addressResult.fullAddress && !apartmentResult?.apartment) {
      warnings.push('No address or apartment found');
    }
    if (!tenantName) {
      warnings.push('No tenant name extracted');
    }
    if (!isValidAddress && addressResult.streetName) {
      warnings.push(
        `Address "${addressResult.streetName} ${addressResult.buildingNumber}" does not match managed properties`
      );
    }
    if (!apartmentConfirmed && apartmentResult?.apartment) {
      warnings.push(
        `Apartment "${apartmentResult.apartment}" extracted from generic pattern (not from known address) — needs verification`
      );
    }

    // 9. Build result
    let streetName: string | null = null;
    let buildingNumber: string | null = null;
    let apartmentNumber: string | null = null;
    let fullAddress: string | null = null;

    if (useData) {
      streetName = addressResult.streetName;
      buildingNumber = addressResult.buildingNumber || apartmentResult?.building || null;

      // When we matched a known address from the database, prefer its apartment number
      // over the one extracted by extractApartmentNumber (which may come from tenant's home address)
      if (apartmentFromKnownAddress) {
        apartmentNumber = addressResult.apartmentNumber;
      } else if (apartmentFromIdentifier) {
        apartmentNumber = apartmentResult!.apartment;
      } else {
        // Fallback: use whatever we have, but confidence will be low
        apartmentNumber = apartmentResult?.apartment || addressResult.apartmentNumber;
      }

      fullAddress = addressResult.fullAddress;

      // If apartment was overridden from addressResult, update fullAddress too
      if (apartmentFromKnownAddress && addressResult.streetName && addressResult.buildingNumber) {
        fullAddress = `${addressResult.streetName} ${addressResult.buildingNumber}/${addressResult.apartmentNumber}`;
      }

      // If we got identifier data but no address context, build fullAddress from identifier
      if (!fullAddress && hasIdentifier && apartmentResult) {
        if (apartmentResult.building) {
          fullAddress = `${apartmentResult.building}/${apartmentResult.apartment}`;
        } else {
          fullAddress = `Lokal ${apartmentResult.apartment}`;
        }
      }
    }

    // 10. Lettered-apartment guard.
    //
    // Two distinct dangers, and only the second one is about our own regexes:
    //
    //  a) We *did* read a letter ("17A"). The number is right, but no account
    //     symbol can be derived for it, so booking must wait for the user.
    //  b) The text clearly shows a lettered apartment while we ended up with a
    //     plain number. That is the mis-booking case — 17A landing on lokal 17 —
    //     and it must be caught even though no capture group produced the letter,
    //     because a missed letter looks exactly like a correct plain number.
    //
    // Both push the transaction below the review threshold. Under-booking costs a
    // click; over-confident booking moves money to the wrong owner.
    const letteredInText = letteredApartmentInText(maskedText);
    const apartmentIsLettered = isLetteredApartment(apartmentNumber);
    const letterLost = !!letteredInText && !!apartmentNumber && !apartmentIsLettered;
    const needsAccount = apartmentIsLettered || letterLost;

    if (apartmentIsLettered) {
      warnings.push(
        `Apartment "${apartmentNumber}" has a letter — its account symbol must be set by the user (apartment rule or review)`
      );
    } else if (letterLost) {
      warnings.push(
        `Text mentions apartment "${letteredInText}" but "${apartmentNumber}" was recognized — verify before booking`
      );
    }

    // 10b. Glue and split guards — the same shape of danger as (b) above, one
    // field over.
    //
    // Step 2 removes the address codes we can split deterministically. This
    // catches what is left: a number standing on a field boundary the bank did
    // not separate, one so wide it has plainly swallowed its neighbour, or — the
    // mirror case — a number the sender's bank cut in two when it wrapped the
    // title ("lok1 0" for lok10). Either way the digits we took may be only part
    // of the story, and a wrong apartment number is indistinguishable from a
    // right one once it reaches the books.
    const glueResidue = apartmentGlueInText(combinedText, apartmentNumber);
    const splitResidue = apartmentSplitInText(combinedText, apartmentNumber);
    const implausibleWidth = apartmentWidthImplausible(apartmentNumber);
    const doubtfulDigits = !!glueResidue || !!splitResidue || implausibleWidth;

    if (implausibleWidth) {
      warnings.push(
        `Apartment "${apartmentNumber}" is too wide to be a real one — it has absorbed glued text; verify before booking`
      );
    } else if (glueResidue) {
      warnings.push(
        `Apartment "${apartmentNumber}" runs straight into "${glueResidue.trim()}" — the field boundary is unclear; verify before booking`
      );
    } else if (splitResidue) {
      warnings.push(
        `Apartment "${apartmentNumber}" is followed by "${splitResidue}" after a space — the bank may have cut one number in two (${apartmentNumber}${splitResidue}?); verify before booking`
      );
    }

    return {
      streetName,
      buildingNumber,
      apartmentNumber,
      fullAddress,
      tenantName,
      isZGN: false,
      confidence:
        needsAccount || doubtfulDigits ? this.holdBackForReview(confidence) : confidence,
      warnings,
      matchedByManualMapping: false,
      accountOverride: null,
      needsAccount,
      apartmentChoices: [],
    };
  }

  /**
   * Push confidence below the review threshold (70) while keeping the relative
   * scores readable, so a held-back transaction still shows why it was matched.
   */
  private holdBackForReview(confidence: ConfidenceScores): ConfidenceScores {
    return {
      ...confidence,
      apartment: Math.min(confidence.apartment, HELD_BACK_CONFIDENCE),
      overall: Math.min(confidence.overall, HELD_BACK_CONFIDENCE),
    };
  }

  // ============================================================
  // USER-DEFINED APARTMENT MAPPINGS
  // Match the transaction text against each address's apartmentMappings.
  // Each of a rule's phrases is compared as a normalized (lowercase, no Polish
  // diacritics) substring of the combined text + counterparty name; any one
  // occurring fires the rule.
  // ============================================================

  /**
   * The rule a payment matches, as an answer. `recognized` picks which rules take
   * part: null asks the rules that apply on their phrase alone — before the text
   * is read, see match() — and a number asks the rules that correct exactly that
   * reading (see matchRecognizedApartmentRule).
   */
  private matchApartmentMapping(
    combinedText: string,
    counterpartyName?: string,
    recognized: string | null = null,
  ): AddressMatchResult | null {
    const haystack = this.normalizePolishChars(
      `${combinedText} ${counterpartyName || ''}`.toLowerCase()
    );

    for (const compiled of this.compiled) {
      for (const mapping of compiled.mappings) {
        if (mapping.recognized !== recognized) continue;
        if (!mapping.needles.some(needle => haystack.includes(needle))) continue;

        const tenantName = this.extractTenantName(counterpartyName || combinedText);

        // A rule naming several apartments identifies the payer but not which of
        // their apartments this transfer is for — one owner, one account, one
        // description, several apartments. So no number is returned at all and the
        // apartments travel as choices for the acceptance screen.
        //
        // The confidence stays high on purpose, even without a number: it is what
        // tells the pipeline the text is understood, so the transaction is not sent
        // to the AI to have the missing apartment invented. The empty number is
        // what keeps it out of the books until the user picks.
        if (mapping.targets.length > 1) {
          return {
            streetName: mapping.streetName,
            buildingNumber: mapping.buildingNumber,
            apartmentNumber: null,
            fullAddress: mapping.baseAddress,
            tenantName,
            isZGN: false,
            confidence: {
              address: 95,
              apartment: 95,
              tenantName: tenantName ? 95 : 0,
              overall: 95,
            },
            warnings: [
              `Rule matched ${mapping.targets.length} apartments (${mapping.targets
                .map(target => target.apartment)
                .join(', ')}) — the user picks one on the acceptance screen`,
            ],
            matchedByManualMapping: true,
            matchedRule: mapping.ref,
            accountOverride: null,
            needsAccount: false,
            apartmentChoices: mapping.targets.map(target => ({
              apartmentNumber: target.apartment,
              ...(target.accountOverride ? { kontoLokalu: target.accountOverride } : {}),
            })),
          };
        }

        const [target] = mapping.targets;

        // A rule pointing at a lettered apartment is only bookable when it also
        // carries the account symbol — otherwise the rule states *which* apartment
        // this is, but not where to book it, and the user still has to say.
        const needsAccount =
          isLetteredApartment(target.apartment) && !target.accountOverride;
        const warnings = needsAccount
          ? [
              `Rule matched apartment "${target.apartment}" but the rule has no account symbol ("konto lokalu") — set one to book it automatically`,
            ]
          : [];
        const confidence = {
          address: 95,
          apartment: needsAccount ? 40 : 95,
          tenantName: tenantName ? 95 : 0,
          overall: needsAccount ? 40 : 95,
        };

        return {
          streetName: mapping.streetName,
          buildingNumber: mapping.buildingNumber,
          apartmentNumber: target.apartment,
          fullAddress: mapping.buildingNumber
            ? `${mapping.streetName} ${mapping.buildingNumber}/${target.apartment}`
            : `${mapping.streetName} ${target.apartment}`,
          tenantName,
          isZGN: false,
          confidence,
          warnings,
          matchedByManualMapping: true,
          matchedRule: mapping.ref,
          accountOverride: target.accountOverride,
          needsAccount,
          apartmentChoices: [],
        };
      }
    }

    return null;
  }

  /**
   * The rule that corrects this reading of a payment, as an answer — or null.
   *
   * Asked once the text has been read, by whatever read it (regex, AI, cache):
   * a rule "JAN TESTOWY, read 4 → 43" exists because the bank cut the payer's
   * "103M43" to "103M4", and it must fire only when the payment reads as 4 — the
   * same payer paying for another apartment, its number whole, is left alone.
   */
  matchRecognizedApartmentRule(
    combinedText: string,
    counterpartyName: string | undefined,
    apartmentNumber: string | null | undefined,
  ): AddressMatchResult | null {
    const recognized = normalizeRecognizedApartment(apartmentNumber);
    return recognized ? this.matchApartmentMapping(combinedText, counterpartyName, recognized) : null;
  }

  // ============================================================
  // APARTMENT EXTRACTION
  // Merged patterns from both Santander and PKO converters.
  // Priority: Identifiers > Address patterns > Prefix patterns > Fallback
  // ============================================================

  private extractApartmentNumber(text: string): ApartmentExtraction | null {
    const normalized = text.toLowerCase();
    const found = (
      building: string | null,
      apartment: string,
      source: ApartmentExtraction['source'],
    ): ApartmentExtraction => ({
      building,
      apartment: this.normalizeApartment(apartment),
      source,
    });

    // === IDENTIFIERS (highest priority) ===
    // These are explicit building/apartment references from property management systems.

    const wspolnotaMatch = normalized.match(APT_PATTERNS.wspolnota);
    if (wspolnotaMatch) {
      return found(wspolnotaMatch[1], wspolnotaMatch[2], 'identifier');
    }

    const identSlash = normalized.match(APT_PATTERNS.identSlash);
    if (identSlash) {
      return found(identSlash[1], identSlash[2], 'identifier');
    }

    const identStandalone = normalized.match(APT_PATTERNS.identStandalone);
    if (identStandalone) {
      return found(null, identStandalone[1], 'identifier');
    }

    const lokalIdMatch = normalized.match(APT_PATTERNS.lokalId);
    if (lokalIdMatch) {
      return found(lokalIdMatch[1], lokalIdMatch[2], 'identifier');
    }

    const idLokaluSlash = normalized.match(APT_PATTERNS.idLokaluSlash);
    if (idLokaluSlash) {
      return found(idLokaluSlash[1], idLokaluSlash[2], 'identifier');
    }

    const idLokaluStandalone = normalized.match(APT_PATTERNS.idLokaluStandalone);
    if (idLokaluStandalone) {
      return found(null, idLokaluStandalone[1], 'identifier');
    }

    const idGeneralSlash = normalized.match(APT_PATTERNS.idGeneralSlash);
    if (idGeneralSlash) {
      return found(idGeneralSlash[1], idGeneralSlash[2], 'identifier');
    }

    const lokalMatch = normalized.match(APT_PATTERNS.lokal);
    if (lokalMatch && !this.gluedToForeignStreet(normalized, lokalMatch.index!)) {
      return found(null, lokalMatch[1], 'identifier');
    }

    const lokaluMatch = normalized.match(APT_PATTERNS.lokalu);
    if (lokaluMatch && !this.gluedToForeignStreet(normalized, lokaluMatch.index!)) {
      return found(null, lokaluMatch[1], 'identifier');
    }

    // === PREFIX PATTERNS (higher priority than address patterns) ===
    // "mieszkanie X", "lok. X", "m. X" etc. - explicit apartment references
    // These are treated as identifiers (trusted without address validation)
    // UNLESS they sit glued to a street clause — see FOREIGN_STREET_BEFORE_APARTMENT.
    const prefixMatch = normalized.match(APT_PATTERNS.prefix);
    if (prefixMatch) {
      const apt = prefixMatch[1] || prefixMatch[2];
      // Length is measured on the digits alone, so "128A" is not rejected as
      // 4-digits-plus for carrying a letter.
      if (
        apt &&
        this.apartmentDigits(apt).length <= 4 &&
        !this.gluedToForeignStreet(normalized, prefixMatch.index!)
      ) {
        return found(null, apt, 'identifier');
      }
    }

    // === ADDRESS-BASED PATTERNS ===
    // Extract apartment from address format: "Street XX/YY"
    // NOTE: Exclude dates (MM/20XX or XX/19XX patterns)
    // NOTE: Exclude common non-street words (CZYNSZ, ZALICZKA, FUNDUSZ, REMONTOWY, etc.)
    const addressWithPrefix = text.match(APT_PATTERNS.addressWithPrefix);
    if (addressWithPrefix && this.apartmentDigits(addressWithPrefix[2]).length <= 3) {
      return found(addressWithPrefix[1], addressWithPrefix[2], 'address-pattern');
    }

    const streetSlash = text.match(APT_PATTERNS.streetSlash);
    if (streetSlash && this.apartmentDigits(streetSlash[3]).length <= 3) {
      return found(streetSlash[2], streetSlash[3], 'address-pattern');
    }

    // === POSTAL CODE PATTERNS ===
    const postalGlued = normalized.match(APT_PATTERNS.postalGlued);
    if (postalGlued) {
      return found(null, postalGlued[1], 'identifier');
    }

    // === FALLBACK ===
    // Number at the very beginning of text (e.g., "109 CZYNSZ ZA...")
    const fallbackMatch = normalized.match(APT_PATTERNS.leadingNumber);
    if (fallbackMatch) {
      return found(null, fallbackMatch[1], 'fallback');
    }

    return null;
  }

  /**
   * True when the text immediately before `matchIndex` ends with a street
   * clause ("ul. Lutomierska 109A "). See FOREIGN_STREET_BEFORE_APARTMENT.
   */
  private gluedToForeignStreet(text: string, matchIndex: number): boolean {
    const before = this.normalizePolishChars(text.slice(0, matchIndex));
    return FOREIGN_STREET_BEFORE_APARTMENT.test(before);
  }

  /**
   * Every apartment the text states outright, whatever the rules say, in the order
   * they stand.
   *
   * Asked about a payment an apartment rule has already decided, to notice that the
   * payer now writes another number (rule-stated-apartment.ts). It reads more strictly
   * than match(), which is looking for its best guess: here a wrong number costs a
   * question every month, and a missed one a payment booked unseen. So a number counts
   * only when it is named ("lokal 200", "m. 200", "lokale 150 i 200", "ID lokalu
   * 106/200") or stands behind this community's own address and a slash ("Testowa 5/200").
   * A month, a year, an amount and the payer's home on another street do not.
   */
  statedApartments(text: string): string[] {
    let scan = this.normalizePolishChars(stripAddressCodes(text).toLowerCase());
    for (const compiled of this.compiled) {
      for (const own of compiled.ownAddress) scan = scan.replace(own, OWN_ADDRESS);
    }
    const found: string[] = [];
    const take = (list: string) => {
      for (const [, before, apartment] of list.matchAll(STATED_ITEMS)) {
        // "mieszkanie 12/26" is December 2026; "lokal 45/24" is apartment 24.
        if (before && Number(before) <= 12 && /^(?:2[4-9]|3[0-9])[a-z]?$/.test(apartment)) continue;
        found.push(this.normalizeApartment(apartment));
      }
    };
    const marks = [...scan.matchAll(STATED_IDENTIFIER), ...scan.matchAll(STATED_NAMED), ...scan.matchAll(STATED_AT_ADDRESS)];
    for (const mark of marks.sort((a, b) => a.index! - b.index!)) {
      if (mark[0].startsWith('id')) found.push(this.normalizeApartment(mark[1]));
      else if (!FOREIGN_STREET_BEFORE_APARTMENT.test(scan.slice(0, mark.index))) take(mark[1]);
    }
    return [...new Set(found)];
  }

  /**
   * The apartments a transfer's title names although another one was recognized, or []
   * when the title names none or agrees.
   *
   * The payer's address says where they live and the title what they pay for, so
   * "OPLATA ZA LOKAL 110" sent from apartment 49 must not be booked to 49 unasked —
   * nor to 110: the payer may as well have mistyped. The user decides.
   *
   * A title that names the recognized number too agrees with it, whatever else it
   * carries: "M 23, 02*693", "lok. 52 (id. 8 5/52)", "ZA MIESZKANIE 1 0.2026".
   *
   * Two more ways of writing the recognized number count as naming it: a number the
   * bank cut in two ("114/1 2" read as 12) and the office's account number, which is
   * the apartment plus a thousand ("22/1147" for 147, and the other way round).
   */
  otherApartmentsInTitle(title: string, apartment: string | null | undefined): string[] {
    const read = (apartment ?? '').trim().toUpperCase();
    if (!/^\d+[A-Z]?$/.test(read)) return [];
    const stated = this.statedApartments(title);
    const agrees = stated.some((entry) => {
      const number = entry.toUpperCase();
      if (number === read) return true;
      if (/^\d+$/.test(number) && /^\d+$/.test(read) && Math.abs(Number(number) - Number(read)) === 1000) return true;
      return `${number}${apartmentSplitInText(title, number) ?? ''}` === read;
    });
    return agrees ? [] : stated;
  }

  /**
   * True when every place the text names `apartment` is an "m."/"lok." glued to
   * a street clause that is not one of this matcher's addresses — the payer's
   * own home ("UL.SOSNOWA 109A M.89" on a payment to Puławska 117).
   *
   * extractApartmentNumber already refuses that number, but only for its own
   * reading. A row it refuses goes on to the AI, which reads the same "M.89" as
   * apartment 89 at its own confidence — and that answer is cached and served
   * back on the next conversion. So the evidence is re-read from the text for
   * whatever produced the number, the way the glue and split guards are.
   *
   * The community's own street is not foreign: "UL.PUŁAWSKA 117 M.12" in the
   * payer's address on a Puławska 117 payment is apartment 12. A number the text
   * also names some other way ("lokal 89", "117/89") has its own support and is
   * not doubted; one the text does not name at all is reported clean.
   */
  apartmentAtForeignStreet(text: string, apartment: string | null | undefined): boolean {
    const apt = (apartment ?? '').trim();
    // Digits plus at most one letter — safe to interpolate for that reason.
    if (!/^\d+[A-Za-z]?$/.test(apt)) return false;

    const scan = this.normalizePolishChars(stripAddressCodes(text));
    const markers = new RegExp(
      String.raw`(\/|\bm\.?\s*|\blok\.?\s*|\bloc\.?\s*|\blokal\s*|\blokalu[:\s]*|\bmieszkanie\s*)${apt}(?![0-9])`,
      'gi',
    );
    let found = false;
    for (const match of scan.matchAll(markers)) {
      found = true;
      if (match[1] === '/') return false;
      const clause = scan.slice(0, match.index).match(FOREIGN_STREET_BEFORE_APARTMENT);
      if (!clause) return false;
      const own = this.compiled.some(c =>
        c.variations.some(v => v.streetPattern?.test(clause[0].toLowerCase())),
      );
      if (own) return false;
    }
    return found;
  }

  // ============================================================
  // ADDRESS EXTRACTION
  // Match against known property addresses, then fall back to generic patterns.
  // ============================================================

  private extractAddress(
    text: string,
    existingApartment: string | null
  ): AddressExtraction {
    // Normalize text for better matching
    let normalizedText = text
      .replace(/\bal\.\s*/gi, 'aleja ')
      .replace(/\bul\.\s*/gi, 'ulica ')
      .replace(/\bm\.\s*/gi, ' ')
      .replace(/\blok\.\s*/gi, ' ')
      .replace(/\bloc\.\s*/gi, ' ')
      .replace(/([a-ząćęłńóśźżA-ZĄĆĘŁŃÓŚŹŻ])\.\s/g, '$1 ')
      .replace(/([a-ząćęłńóśźżA-ZĄĆĘŁŃÓŚŹŻ])(\d)/g, '$1 $2')
      .replace(/\s+/g, ' ')
      .trim();

    // ASCII-normalized version for matching without Polish chars
    const normalizedTextAscii = this.normalizePolishChars(normalizedText.toLowerCase());

    // --- Try known addresses first (highest confidence) ---
    for (const compiled of this.compiled) {
      const mainStreet = compiled.mainStreet;

      for (const variation of compiled.variations) {
        // Skip variations for which we couldn't determine a building number.
        if (!variation.building || !variation.streetPattern) continue;

        const match = normalizedTextAscii.match(variation.streetPattern);
        if (match) {
          // IMPORTANT: If the known address pattern itself captured an apartment number (match[2]),
          // prefer it over existingApartment which may come from an unrelated address
          // (e.g., tenant's home address like "Belwederska 5/7" vs managed property "Głogowa 26/9")
          const apartment = match[2]
            ? this.normalizeApartment(match[2])
            : existingApartment || null;
          const building = variation.building;

          return {
            streetName: mainStreet,
            buildingNumber: building,
            apartmentNumber: apartment,
            fullAddress: apartment
              ? `${mainStreet} ${building}/${apartment}`
              : `${mainStreet} ${building}`,
          };
        }
      }
    }

    // --- Generic patterns (no known address matched) ---

    // Pattern 1: "Aleja Lotników 20/100", "UL. Kowalska 5 M.12"
    const match1 = normalizedText.match(GENERIC_PATTERN_1);
    if (match1) {
      const streetName = this.capitalizeStreet(match1[1]);
      const buildingNumber = match1[2];
      const apartmentNumber =
        existingApartment || (match1[3] ? this.normalizeApartment(match1[3]) : null);

      return {
        streetName,
        buildingNumber,
        apartmentNumber,
        fullAddress: apartmentNumber
          ? `${streetName} ${buildingNumber}/${apartmentNumber}`
          : `${streetName} ${buildingNumber}`,
      };
    }

    // Pattern 2: "LOTNIKÓW 20 100" (street name without prefix)
    // BUT: Exclude common non-street words (CZYNSZ, FUNDUSZ, etc.)
    const match2 = normalizedText.match(GENERIC_PATTERN_2);
    if (match2 && match2[1].length > 3) {
      const streetCandidate = match2[1].trim();

      // Skip if matched word is in blacklist
      if (!STREET_BLACKLIST.test(streetCandidate)) {
        const streetName = this.capitalizeStreet(match2[1]);
        const buildingNumber = match2[2];
        const apartmentNumber =
          existingApartment || (match2[3] ? this.normalizeApartment(match2[3]) : null);

        return {
          streetName,
          buildingNumber,
          apartmentNumber,
          fullAddress: apartmentNumber
            ? `${streetName} ${buildingNumber}/${apartmentNumber}`
            : `${streetName} ${buildingNumber}`,
        };
      }
    }

    return {
      streetName: null,
      buildingNumber: null,
      apartmentNumber: null,
      fullAddress: null,
    };
  }

  // ============================================================
  // ADDRESS VALIDATION
  // Check if extracted address matches any managed property.
  // Supports main name (nazwa) and alternative names (alternativeNames).
  // ============================================================

  private isAddressInKnownProperties(
    streetName: string | null,
    buildingNumber: string | null
  ): boolean {
    if (!streetName || this.addresses.length === 0) {
      return true; // No validation possible → accept
    }

    const normalizedStreet = streetName.toLowerCase().trim();
    const normalizedExtracted = normalizedStreet.replace(/^(?:aleja|al\.?|ulica|ul\.?)\s+/i, '');
    // Extracted-street key — depends only on the transaction, computed once.
    const streetWithoutSpaces = this.normalizePolishChars(normalizedExtracted).replace(/[-\s]+/g, '');

    for (const compiled of this.compiled) {
      for (const variation of compiled.variations) {
        const knownWithoutSpaces = variation.knownWithoutSpaces;

        if (
          streetWithoutSpaces.includes(knownWithoutSpaces) ||
          knownWithoutSpaces.includes(streetWithoutSpaces)
        ) {
          // If both building numbers are known, they must match — a building
          // numbered "5/7" also when the bank cut the payer's address to "5".
          if (
            buildingNumber &&
            variation.building &&
            buildingNumber !== variation.building &&
            !variation.building.startsWith(`${buildingNumber}/`)
          ) {
            continue;
          }
          return true;
        }
      }
    }

    return false;
  }

  // ============================================================
  // TENANT NAME EXTRACTION
  // Cleans up counterparty name by removing address/postal code parts.
  // ============================================================

  private extractTenantName(text: string): string | null {
    if (!text) return null;

    let name = text.trim().replace(/\s+/g, ' ');

    // Remove postal codes and city: "KOWALSKI JAN 02-668 WARSZAWA" → "KOWALSKI JAN"
    name = name.replace(/\s+\d{2}-\d{3}\s+.+$/i, '');

    // Remove addresses: "KOWALSKI JAN UL. LOTNIKOW 20/33" → "KOWALSKI JAN"
    name = name.replace(/\s+(?:al\.|aleja|ul\.|ulica)\s+.+$/i, '');

    // Capitalize properly
    name = this.capitalizeName(name);

    return name.trim() || null;
  }

  // ============================================================
  // CONFIDENCE CALCULATION
  // CONSERVATIVE POLICY: High confidence (≥60) ONLY when:
  //   1. Identifier found (source='identifier') — always trusted
  //   2. Known address matched AND apartment from that same match
  //   3. ZGN marker (handled separately in match())
  // Everything else → <60 → requires manual review.
  // This prevents producing wrong output from tenant home addresses.
  //
  // To revert to old behavior: git checkout 8d07ece -- src/shared/address-matcher.ts
  // ============================================================

  private calculateConfidence(
    addressResult: AddressExtraction,
    tenantName: string | null,
    isValidAddress: boolean,
    hasIdentifier: boolean,
    apartmentConfirmed: boolean
  ): ConfidenceScores {
    let addressConfidence = 0;
    let apartmentConfidence = 0;
    let tenantNameConfidence = 0;

    // Tenant name confidence (independent of address/apartment)
    if (tenantName) {
      tenantNameConfidence = tenantName.split(' ').length >= 2 ? 95 : 70;
    }

    const hasConfiguredProperties = this.addresses.length > 0;

    // === CASE 1: Identifier found (e.g., "identyfikator lokalu 27/9") ===
    if (hasIdentifier && apartmentConfirmed) {
      apartmentConfidence = 95;
      addressConfidence = isValidAddress ? 95 : 50;
    }
    // === CASE 2: Known address matched + apartment from that match ===
    else if (isValidAddress && apartmentConfirmed) {
      addressConfidence = 95;
      apartmentConfidence = 95;
    }
    // === CASE 3: Known address matched but apartment from elsewhere (or missing) ===
    else if (isValidAddress && !apartmentConfirmed) {
      addressConfidence = 90;
      apartmentConfidence = 30; // Low — apartment source is unverified or missing
    }
    // === CASE 4: User has properties configured but no known address found ===
    else if (hasConfiguredProperties && !isValidAddress) {
      if (addressResult.streetName) {
        // Found a street but it's not in the database
        addressConfidence = 10;
        apartmentConfidence = 10;
      } else {
        // No street found at all
        addressConfidence = 20;
        apartmentConfidence = 20;
      }
    }
    // === CASE 5: No properties configured (demo/testing mode) ===
    else {
      if (addressResult.fullAddress) {
        addressConfidence = addressResult.streetName && addressResult.buildingNumber ? 80 : 50;
      }
      apartmentConfidence = apartmentConfirmed ? 80 : 40;
    }

    const overall = Math.round(
      (addressConfidence + apartmentConfidence + tenantNameConfidence) / 3
    );

    return {
      address: addressConfidence,
      apartment: apartmentConfidence,
      tenantName: tenantNameConfidence,
      overall,
    };
  }

  // ============================================================
  // UTILITIES
  // ============================================================

  /**
   * Canonical form of an apartment number: trimmed, letter upper-cased.
   *
   * Most patterns run against a lower-cased copy of the text, so a match yields
   * "17a". Left alone, "17a" and "17A" would become two different apartments and
   * therefore two different accounts for the same owner.
   */
  private normalizeApartment(value: string): string {
    return value.trim().toUpperCase();
  }

  /** The digits of an apartment number, without the optional trailing letter. */
  private apartmentDigits(value: string): string {
    return value.replace(/[A-Za-z]+$/, '');
  }

  private capitalizeStreet(street: string): string {
    return street
      .toLowerCase()
      .split(' ')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }

  private capitalizeName(name: string): string {
    return name
      .toLowerCase()
      .split(' ')
      .map((w) => {
        if (['von', 'van', 'de', 'da', 'di', 'del'].includes(w.toLowerCase())) {
          return w.toLowerCase();
        }
        return w.charAt(0).toUpperCase() + w.slice(1);
      })
      .join(' ');
  }

  /** Normalize Polish diacritics for comparison (ą→a, ć→c, etc.) */
  normalizePolishChars(str: string): string {
    return str
      .replace(/[ąĄ]/g, 'a')
      .replace(/[ćĆ]/g, 'c')
      .replace(/[ęĘ]/g, 'e')
      .replace(/[łŁ]/g, 'l')
      .replace(/[ńŃ]/g, 'n')
      .replace(/[óÓ]/g, 'o')
      .replace(/[śŚ]/g, 's')
      .replace(/[źŹżŻ]/g, 'z');
  }

  private escapeRegex(str: string): string {
    return str.replace(/[.*+?^${}()[\]\\]/g, '\\$&');
  }

  /**
   * A configured street name (lowercase, with its Polish letters) as a regex over
   * the diacritic-free text:
   * - hyphens and spaces are interchangeable (e.g., "Joliot-Curie" matches "joliot curie")
   * - dots are optional (e.g., "Al." matches "Al")
   * - a Polish letter also matches "?", which is what some payers' banks put in
   *   its place ("Jad?wingów"): the bank loses only letters outside ASCII, so a
   *   "?" exactly where the configured name has one is that name, not a guess.
   */
  private flexifyStreetName(name: string): string {
    let out = '';
    for (const c of name) {
      const ascii = this.normalizePolishChars(c);
      if (ascii !== c) out += `(?:${ascii}|\\?)`;
      else if (/[-\s]/.test(c)) out += out.endsWith('[-\\s]+') ? '' : '[-\\s]+';
      else if (c === '.') out += '\\.?';
      else out += this.escapeRegex(c);
    }
    return out;
  }
}
