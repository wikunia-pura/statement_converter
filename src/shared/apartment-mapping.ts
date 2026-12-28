/**
 * Reading and building the apartment list of an ApartmentMapping rule.
 *
 * A rule may name several apartments, because one payer often owns several of
 * them and pays for all with the same description from the same account. The
 * storage shape keeps the first apartment in `apartmentNumber`/`kontoLokalu` and
 * the rest in `additionalApartments`, so every rule written before this existed
 * — and every reader that only knows about the single-apartment fields — keeps
 * working untouched.
 *
 * That shape is awkward to read, so nothing reads it directly: `mappingTargets`
 * returns the whole list (primary first) and `buildApartmentMapping` writes it
 * back. The database sanitizer, both rule forms and the matcher all go through
 * these two functions, which is what keeps one apartment and five apartments
 * from being two different code paths.
 *
 * The phrases are stored the same way — the first in `matchText`, the rest in
 * `additionalMatchTexts` — and read the same way, through `mappingPhrases`.
 */

import {
  ApartmentMapping,
  ApartmentMappingCertainty,
  ApartmentMappingStats,
  ApartmentMappingTarget,
} from './types';
import { isAccountSymbol, needsExplicitAccount } from './apartment-account';
import { sharedPayerIn } from './rule-payers';

/** Case-insensitive identity of an apartment number, for dedupe. */
const key = (apartmentNumber: string): string => apartmentNumber.trim().toUpperCase();

/**
 * The number a rule's `recognizedApartment` holds, as the pipeline compares it:
 * trimmed and upper-cased — or null when the value is empty or no apartment
 * number at all. Only what the text can be read as fits: digits, at most one
 * letter after them ("4", "17A").
 */
export function normalizeRecognizedApartment(raw: string | null | undefined): string | null {
  const value = (raw ?? '').trim().toUpperCase();
  return /^\d{1,4}[A-Z]?$/.test(value) ? value : null;
}

/**
 * A phrase as the matcher looks for it in a transfer: trimmed, lower-cased, the
 * Polish letters without their marks — and nothing else, spacing included. The
 * one definition the matcher, the duplicate checks and the review card share, so
 * two phrases are "the same" exactly when the matcher cannot tell them apart.
 */
export function phraseNeedle(phrase: string): string {
  return phrase
    .trim()
    .toLowerCase()
    .replace(/ą/g, 'a')
    .replace(/ć/g, 'c')
    .replace(/ę/g, 'e')
    .replace(/ł/g, 'l')
    .replace(/ń/g, 'n')
    .replace(/ó/g, 'o')
    .replace(/ś/g, 's')
    .replace(/[źż]/g, 'z');
}

/**
 * A list of phrases as a rule keeps them: trimmed, empty ones dropped, and each
 * phrase once — compared as the matcher compares them (phraseNeedle), so
 * "LAKOWA" and "Łąkowa" are one phrase.
 */
function cleanPhrases(raw: ReadonlyArray<string | null | undefined>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    const phrase = (typeof value === 'string' ? value : '').trim();
    if (!phrase || seen.has(phraseNeedle(phrase))) continue;
    seen.add(phraseNeedle(phrase));
    out.push(phrase);
  }
  return out;
}

/** Every phrase the rule fires on, the primary (`matchText`) first. */
export function mappingPhrases(mapping: Pick<ApartmentMapping, 'matchText' | 'additionalMatchTexts'>): string[] {
  return cleanPhrases([mapping.matchText, ...(mapping.additionalMatchTexts ?? [])]);
}

/**
 * Whether one of these phrases occurs in the row's text, as the matcher looks for
 * it. Some converters glue MT940 continuation lines together without a separator
 * and others join them with a space, so a phrase straddling a line break can
 * differ from this text by whitespace alone: it is retried without whitespace
 * before giving up.
 */
export function phraseOccursIn(
  row: { original: { description: string; counterparty: string } },
  phrases: string[],
): boolean {
  // Normalized as the matcher normalizes, so the answer is the matcher's.
  const hay = phraseNeedle(`${row.original.description} ${row.original.counterparty}`);
  const squeezed = hay.replace(/\s+/g, '');
  return phrases.some((phrase) => {
    const needle = phraseNeedle(phrase);
    return !!needle && (hay.includes(needle) || squeezed.includes(needle.replace(/\s+/g, '')));
  });
}

type RuleIdentity = Pick<ApartmentMapping, 'matchText' | 'additionalMatchTexts' | 'recognizedApartment'>;

/**
 * What a rule answers, one key per phrase: the phrase (case and diacritics
 * aside) with the number it corrects. One payer may have two rules with one
 * phrase — read 4 → 43 and read 5 → 51 — but never two that answer the same
 * payment. In the order of `mappingPhrases`.
 */
export function mappingRuleKeys(mapping: RuleIdentity): string[] {
  const reading = normalizeRecognizedApartment(mapping.recognizedApartment) ?? '';
  return mappingPhrases(mapping).map((phrase) => `${phraseNeedle(phrase)}|${reading}`);
}

/**
 * The other rule that already answers one of this rule's phrases for the same
 * reading, with that phrase — or null. Saving both would leave the matcher to
 * pick whichever comes first.
 */
export function conflictingRule(
  rules: ReadonlyArray<ApartmentMapping>,
  candidate: RuleIdentity,
  ignoreId?: string,
): { rule: ApartmentMapping; phrase: string } | null {
  const phrases = mappingPhrases(candidate);
  const keys = mappingRuleKeys(candidate);
  for (const rule of rules) {
    if (ignoreId !== undefined && rule.id === ignoreId) continue;
    const taken = new Set(mappingRuleKeys(rule));
    const index = keys.findIndex((k) => taken.has(k));
    if (index >= 0) return { rule, phrase: phrases[index] };
  }
  return null;
}

/**
 * Every apartment the rule points at, primary first: trimmed, deduplicated, and
 * carrying only account symbols that really are symbols (a bare "17A" in that
 * field would name the apartment while claiming to be its account).
 */
export function mappingTargets(
  mapping: Pick<ApartmentMapping, 'apartmentNumber' | 'kontoLokalu' | 'additionalApartments'>,
): ApartmentMappingTarget[] {
  const raw: ApartmentMappingTarget[] = [
    { apartmentNumber: mapping.apartmentNumber, kontoLokalu: mapping.kontoLokalu },
    ...(mapping.additionalApartments ?? []),
  ];

  const out: ApartmentMappingTarget[] = [];
  const seen = new Set<string>();
  for (const target of raw) {
    const apartmentNumber = (target?.apartmentNumber ?? '').trim();
    if (!apartmentNumber) continue;
    if (seen.has(key(apartmentNumber))) continue;
    seen.add(key(apartmentNumber));
    const konto = (target?.kontoLokalu ?? '').trim();
    out.push({
      apartmentNumber,
      ...(isAccountSymbol(konto) ? { kontoLokalu: konto } : {}),
    });
  }
  return out;
}

/**
 * True when the rule names more than one apartment, so the phrase says *who*
 * paid but not *for which* apartment — only the user can close that gap, on the
 * acceptance screen.
 */
export function hasApartmentChoice(mapping: ApartmentMapping): boolean {
  return mappingTargets(mapping).length > 1;
}

// ── Trust: a rule the user vouched for ─────────────────────────────────────

/**
 * How many different statement months a rule has to be confirmed in, without a
 * single overruling, before the app proposes to mark it certain — and from which
 * on it asks "are you sure?" before the user answers differently. Months, not
 * rows: six payments in one file are one confirmation, and converting the same
 * month twice does not count twice.
 */
export const RULE_TRUST_MONTHS = 3;

/** How many confirmed months a rule's record keeps — the newest; far more than the threshold. */
const MAX_STATS_MONTHS = 24;
/** The database function keeps as many (c_max_numbers). */
const MAX_STATS_NUMBERS = 12;

/** 53-bit string hash (cyrb53) as hex — deterministic and plenty for telling two rules apart. */
function hashText(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

/**
 * What a rule answers, as one short string: its phrases (as the matcher reads them,
 * order aside), the reading it corrects, and the apartments it books with their
 * accounts. Everything that changes the answer changes it; the note and the id do
 * not. A mark of certainty and a record of confirmations are valid only for the
 * fingerprint they were made for.
 */
export function ruleFingerprint(
  mapping: Pick<
    ApartmentMapping,
    'matchText' | 'additionalMatchTexts' | 'recognizedApartment' | 'apartmentNumber' | 'kontoLokalu' | 'additionalApartments'
  >,
): string {
  const phrases = mappingPhrases(mapping).map(phraseNeedle).sort();
  const reading = normalizeRecognizedApartment(mapping.recognizedApartment) ?? '';
  const targets = mappingTargets(mapping)
    .map((target) => `${key(target.apartmentNumber)}=${(target.kontoLokalu ?? '').trim()}`)
    .sort();
  return hashText(JSON.stringify([phrases, reading, targets]));
}

/**
 * True when the rule is clear enough to be vouched for: it names exactly one
 * apartment (a rule with several leaves the choice to the user, whatever they
 * think of the phrase), that apartment's account is settled — a lettered
 * apartment without a stated account still needs the user's answer — and the
 * phrase is not a payer of many (rule-payers.ts), whose next transfer may be for
 * another apartment however often the last ones were for this one.
 */
export function canBeCertain(mapping: ApartmentMapping): boolean {
  const targets = mappingTargets(mapping);
  if (targets.length !== 1) return false;
  if (mappingPhrases(mapping).some((phrase) => sharedPayerIn(phraseNeedle(phrase)))) return false;
  return !needsExplicitAccount(targets[0].apartmentNumber, targets[0].kontoLokalu, '');
}

/** True when the rule carries a mark of certainty that still belongs to it. */
export function isRuleCertain(mapping: ApartmentMapping): boolean {
  return (
    !!mapping.certain &&
    mapping.certain.fingerprint === ruleFingerprint(mapping) &&
    canBeCertain(mapping)
  );
}

/** The mark of certainty to store for a rule as it is now. */
export function certaintyFor(mapping: ApartmentMapping, by?: string, now: Date = new Date()): ApartmentMappingCertainty {
  const who = (by ?? '').trim();
  return { fingerprint: ruleFingerprint(mapping), at: now.toISOString(), ...(who ? { by: who } : {}) };
}

/** The mark the app puts on a rule by itself, once the rule has earned it. */
export function autoCertaintyFor(mapping: ApartmentMapping, now: Date = new Date()): ApartmentMappingCertainty {
  return { fingerprint: ruleFingerprint(mapping), at: now.toISOString(), auto: true };
}

/**
 * How often the rule was confirmed (different statement months) and overruled
 * since it last changed. A record made for another fingerprint counts as nothing.
 */
export function ruleTrustStats(mapping: ApartmentMapping): { confirmed: number; deviated: number } {
  const stats = mapping.stats;
  if (!stats || stats.fingerprint !== ruleFingerprint(mapping)) return { confirmed: 0, deviated: 0 };
  return { confirmed: stats.months.length, deviated: stats.deviated };
}

/**
 * True when the rule has earned its mark of certainty: single apartment, not yet
 * certain, confirmed in enough months and never overruled since it last changed.
 * The app then marks it by itself (`applyAutoCertainty`).
 */
export function shouldSuggestCertain(mapping: ApartmentMapping): boolean {
  if (!canBeCertain(mapping) || isRuleCertain(mapping)) return false;
  const { confirmed, deviated } = ruleTrustStats(mapping);
  return confirmed >= RULE_TRUST_MONTHS && deviated === 0;
}

/** What changed about a rule's certainty when the app weighed its record. */
export interface RuleCertaintyChange {
  ruleId: string;
  change: 'certified' | 'withdrawn';
}

/**
 * The app's own judgement of a rule's certainty, from the rule's record: a rule
 * that earned it (`shouldSuggestCertain`) gets the mark, and a rule the app marked
 * that has been overruled since loses it. A mark a person made is never taken away
 * here — the "are you sure?" question stands guard over it — and neither is a rule
 * a person took the mark back from given a second chance (`takeCertaintyBack`
 * leaves it overruled once, so it does not qualify again).
 */
export function applyAutoCertainty(
  rules: ReadonlyArray<ApartmentMapping>,
  now: Date = new Date(),
): { rules: ApartmentMapping[]; changes: RuleCertaintyChange[] } {
  const changes: RuleCertaintyChange[] = [];
  const next = rules.map((rule) => {
    if (isRuleCertain(rule)) {
      if (!rule.certain?.auto || ruleTrustStats(rule).deviated === 0) return rule;
      const { certain: _withdrawn, ...rest } = rule;
      changes.push({ ruleId: rule.id, change: 'withdrawn' });
      return rest;
    }
    if (!shouldSuggestCertain(rule)) return rule;
    changes.push({ ruleId: rule.id, change: 'certified' });
    return { ...rule, certain: autoCertaintyFor(rule, now) };
  });
  return { rules: next, changes };
}

/**
 * A person takes the mark of certainty back. The rule is counted as overruled once
 * more, so the app does not mark it again on its own the next day: from here on
 * only a person puts the mark back (or the rule is edited, which starts its record
 * afresh).
 */
export function takeCertaintyBack(rule: ApartmentMapping): ApartmentMapping {
  const { certain: _dropped, ...rest } = rule;
  const fingerprint = ruleFingerprint(rule);
  const current =
    rule.stats && rule.stats.fingerprint === fingerprint ? rule.stats : { fingerprint, months: [], deviated: 0 };
  return { ...rest, stats: { ...current, deviated: current.deviated + 1 } };
}

/**
 * True when answering against the rule deserves a "sure?": the rule is certain, or
 * it was confirmed in enough months to have earned the user's trust. Asked
 * whatever the overrulings so far — a rule that was overruled once is no less a
 * rule the user relied on.
 */
export function shouldAskBeforeDeviating(mapping: ApartmentMapping): boolean {
  return isRuleCertain(mapping) || ruleTrustStats(mapping).confirmed >= RULE_TRUST_MONTHS;
}

/**
 * True when saving `after` in place of `before` throws away something the rule had
 * earned: its certainty, or the months it was confirmed in. Both belong to the
 * phrases, apartments and accounts they were given for, so any change of those
 * starts the rule from zero — a changed note does not.
 */
export function losesRuleTrust(before: ApartmentMapping, after: ApartmentMapping): boolean {
  if (ruleFingerprint(before) === ruleFingerprint(after)) return false;
  return isRuleCertain(before) || ruleTrustStats(before).confirmed > 0;
}

/** A mark of certainty as storage may hand it over — or null when it is not one. */
function cleanCertainty(raw: ApartmentMappingCertainty | null | undefined): ApartmentMappingCertainty | null {
  if (!raw || typeof raw !== 'object') return null;
  const fingerprint = typeof raw.fingerprint === 'string' ? raw.fingerprint.trim() : '';
  const at = typeof raw.at === 'string' ? raw.at.trim() : '';
  if (!fingerprint || !at) return null;
  const by = typeof raw.by === 'string' ? raw.by.trim() : '';
  return { fingerprint, at, ...(by ? { by } : {}), ...(raw.auto === true ? { auto: true } : {}) };
}

/** A confirmation record as storage may hand it over: valid months only, each once, oldest first, capped. */
function cleanStats(raw: ApartmentMappingStats | null | undefined): ApartmentMappingStats | null {
  if (!raw || typeof raw !== 'object') return null;
  const fingerprint = typeof raw.fingerprint === 'string' ? raw.fingerprint.trim() : '';
  if (!fingerprint) return null;
  const months = Array.from(
    new Set((Array.isArray(raw.months) ? raw.months : []).filter((m): m is string => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m))),
  )
    .sort()
    .slice(-MAX_STATS_MONTHS);
  const deviated = Number.isFinite(raw.deviated) ? Math.max(0, Math.floor(raw.deviated)) : 0;
  const numbers = Array.from(
    new Set((Array.isArray(raw.numbers) ? raw.numbers : []).filter((n): n is string => typeof n === 'string' && !!n.trim())),
  ).slice(-MAX_STATS_NUMBERS);
  if (months.length === 0 && deviated === 0 && numbers.length === 0) return null;
  return { fingerprint, months, deviated, ...(numbers.length ? { numbers } : {}) };
}

/**
 * Carry the trust of the rules already stored over to rules that were read from a
 * file. The address-book TXT holds no mark of certainty (a file must not be able
 * to vouch for a rule), but a rule in it that is the same rule — same phrases,
 * reading, apartments and accounts — as one the user already vouched for is not a
 * new rule, and replacing it must not take the mark or the counts away.
 */
export function inheritRuleTrust(
  incoming: ReadonlyArray<ApartmentMapping>,
  existing: ReadonlyArray<ApartmentMapping>,
): ApartmentMapping[] {
  const byFingerprint = new Map<string, ApartmentMapping>();
  for (const rule of existing) byFingerprint.set(ruleFingerprint(rule), rule);
  return incoming.map((rule) => {
    const same = byFingerprint.get(ruleFingerprint(rule));
    if (!same) return rule;
    return buildApartmentMapping(
      {
        id: rule.id,
        phrases: mappingPhrases(rule),
        note: rule.note,
        recognizedApartment: rule.recognizedApartment,
        certain: same.certain,
        stats: same.stats,
      },
      mappingTargets(rule),
    ) ?? rule;
  });
}

/**
 * The rules an editor hands back, with their trust taken from what is stored — never
 * from the editor's own copy. An editor holds the list it loaded when it opened, and
 * a colleague may have un-marked a rule or finished a conversion (new confirmations)
 * since; writing the whole list back must not undo that. The mark and the counts
 * are written only by `setRuleCertain` and the database function, so the copy that
 * arrives is read for the rules themselves and its `certain` / `stats` are ignored:
 * a rule keeps the trust of the stored rule with the same fingerprint, and a rule
 * with no such twin (new, or edited into a different rule) starts with none.
 */
export function withStoredTrust(
  incoming: ReadonlyArray<ApartmentMapping>,
  stored: ReadonlyArray<ApartmentMapping>,
): ApartmentMapping[] {
  const byFingerprint = new Map<string, ApartmentMapping>();
  for (const rule of stored) {
    const fingerprint = ruleFingerprint(rule);
    if (!byFingerprint.has(fingerprint)) byFingerprint.set(fingerprint, rule);
  }
  return incoming.map((rule) => {
    const { certain: _certain, stats: _stats, ...rest } = rule;
    const same = byFingerprint.get(ruleFingerprint(rule));
    return {
      ...rest,
      ...(same?.certain ? { certain: same.certain } : {}),
      ...(same?.stats ? { stats: same.stats } : {}),
    };
  });
}

/** What a rule form edits: the phrases, the reading they answer for and the apartments. */
export interface RuleFormContent {
  phrases: string[];
  recognizedApartment: string | null;
  targets: ApartmentMappingTarget[];
}

/**
 * An edited rule put on top of the rule as it is stored now. A form holds the rule
 * as it was when it was loaded (`base`); another card, or a colleague, may have added
 * a phrase to it since, and saving the form whole would take that phrase away. So
 * only what the form changed is applied: phrases added or removed meanwhile stay
 * added or removed, and a reading or apartments the form left alone are the stored ones.
 */
export function applyRuleEdit(base: ApartmentMapping, form: RuleFormContent, stored: ApartmentMapping): RuleFormContent {
  const needles = (phrases: string[]) => new Set(phrases.map(phraseNeedle));
  const before = needles(mappingPhrases(base));
  const now = needles(mappingPhrases(stored));
  const inForm = needles(form.phrases);
  const reading = (rule: ApartmentMapping) => normalizeRecognizedApartment(rule.recognizedApartment);
  const key = (targets: ReadonlyArray<ApartmentMappingTarget>) =>
    JSON.stringify(targets.map((target) => [target.apartmentNumber, target.kontoLokalu ?? '']));
  return {
    phrases: [
      ...form.phrases.filter((phrase) => now.has(phraseNeedle(phrase)) || !before.has(phraseNeedle(phrase))),
      ...mappingPhrases(stored).filter((phrase) => !before.has(phraseNeedle(phrase)) && !inForm.has(phraseNeedle(phrase))),
    ],
    recognizedApartment: form.recognizedApartment === reading(base) ? reading(stored) : form.recognizedApartment,
    targets: key(form.targets) === key(mappingTargets(base)) ? mappingTargets(stored) : form.targets,
  };
}

/**
 * Assemble a storable rule from its phrases and a list of apartments, or null
 * when there is no phrase or no usable apartment (then there is no rule to save).
 *
 * The first phrase becomes `matchText` and the rest `additionalMatchTexts`; the
 * first usable apartment becomes the primary one and the rest go to
 * `additionalApartments`. Both lists are omitted entirely when empty, so a rule
 * with one phrase and one apartment stays byte-for-byte what it was before these
 * features. The same goes for `recognizedApartment`, kept only when it is a
 * usable number.
 */
export function buildApartmentMapping(
  base: {
    id: string;
    phrases: ReadonlyArray<string>;
    note?: string;
    recognizedApartment?: string | null;
    /** Passed through when it still belongs to the rule built here (see `ruleFingerprint`). */
    certain?: ApartmentMappingCertainty | null;
    stats?: ApartmentMappingStats | null;
  },
  targets: ApartmentMappingTarget[],
): ApartmentMapping | null {
  const [matchText, ...morePhrases] = cleanPhrases(base.phrases);
  if (!matchText) return null;

  const cleaned = mappingTargets({
    apartmentNumber: targets[0]?.apartmentNumber ?? '',
    kontoLokalu: targets[0]?.kontoLokalu,
    additionalApartments: targets.slice(1),
  });
  const [primary, ...extras] = cleaned;
  if (!primary) return null;

  const note = (base.note ?? '').trim();
  const recognizedApartment = normalizeRecognizedApartment(base.recognizedApartment);
  const rule: ApartmentMapping = {
    id: base.id,
    matchText,
    ...(morePhrases.length > 0 ? { additionalMatchTexts: morePhrases } : {}),
    ...(recognizedApartment ? { recognizedApartment } : {}),
    apartmentNumber: primary.apartmentNumber,
    ...(primary.kontoLokalu ? { kontoLokalu: primary.kontoLokalu } : {}),
    ...(extras.length > 0 ? { additionalApartments: extras } : {}),
    ...(note ? { note } : {}),
  };

  // Trust follows the rule only while the rule is still what it was vouched for
  // as: a mark or a count made for other phrases or another apartment is dropped
  // here, so no save path — the editors, the review form, an import — can keep
  // it alive by passing it through.
  const fingerprint = ruleFingerprint(rule);
  const certain = cleanCertainty(base.certain);
  if (certain && certain.fingerprint === fingerprint && canBeCertain(rule)) rule.certain = certain;
  const stats = cleanStats(base.stats);
  if (stats && stats.fingerprint === fingerprint) rule.stats = stats;
  return rule;
}

/**
 * An address's rules as they are stored: blank entries dropped, every rule with a
 * stable id and trimmed fields. A rule needs a phrase and at least one apartment
 * to be usable. Every field is rebuilt by name, so a field missing here is a
 * field every save strips — the phrases after the first included.
 *
 * The apartment list (one or many) is normalized by buildApartmentMapping: it
 * trims, deduplicates and keeps only real account symbols — a bare "17A" in the
 * account field would name the apartment while claiming to be its account, and
 * the exporters would have no way to tell the difference.
 */
export function sanitizeApartmentMappings(raw: ReadonlyArray<ApartmentMapping> | undefined): ApartmentMapping[] {
  if (!raw || raw.length === 0) return [];
  const out: ApartmentMapping[] = [];
  const seen = new Set<string>();
  for (const m of raw) {
    const base = {
      id: m.id || `${Date.now()}-${out.length}`,
      note: m.note,
      recognizedApartment: m.recognizedApartment,
      certain: m.certain,
      stats: m.stats,
    };
    const built = buildApartmentMapping(
      {
        ...base,
        phrases: mappingPhrases({
          matchText: m.matchText ?? '',
          additionalMatchTexts: Array.isArray(m.additionalMatchTexts) ? m.additionalMatchTexts : undefined,
        }),
      },
      mappingTargets(m),
    );
    if (!built) continue;
    // Guard against duplicate rules within one address: a phrase (case and
    // diacritics aside) an earlier rule already answers for the same reading is
    // dropped, and a rule left with no phrase with it — one payer may still have
    // a rule for "read 4" and another for "read 5".
    const keys = mappingRuleKeys(built);
    const phrases = mappingPhrases(built).filter((_, i) => !seen.has(keys[i]));
    if (phrases.length === 0) continue;
    const mapping = phrases.length === keys.length
      ? built
      : buildApartmentMapping({ ...base, phrases }, mappingTargets(built));
    if (!mapping) continue;
    for (const key of mappingRuleKeys(mapping)) seen.add(key);
    out.push(mapping);
  }
  return out;
}

// ── Address-book TXT format ────────────────────────────────────────────────
//
//   MAP: <phrase> => <apartments> [| FRAZA: <phrase>]… [| KONTO: <symbol>] [| ROZPOZNANY: <number>] [| <note>]
//
// <apartments> is one apartment, or several separated by ";", each able to carry
// its own account after "=":
//
//   MAP: ANNA ZWYKLA => 25 | KONTO: 204-000025 | wpłaca z konta w AT
//   MAP: JAN NOWAK => 12; 14; 17A=204-00017A | dwa lokale i strych
//
// A one-apartment rule is written exactly as it was before rules could hold more
// than one, account in its own "KONTO:" segment — so files exported by this build
// still import into older ones, and files exported by older ones still import
// here. The account segment is recognised by its tag rather than by position,
// because in files older still that slot holds the note.
//
// A rule that corrects one reading carries it in a "ROZPOZNANY:" segment:
//
//   MAP: JAN TESTOWY => 43 | ROZPOZNANY: 4 | bank ucina adres do „103M4”
//
// A build that predates the field reads that segment as part of the note, and the
// rule as a plain phrase rule — the phrase names one payer, so it still books
// that payer's apartment.
//
// Every phrase after the first has a "FRAZA:" segment of its own:
//
//   MAP: JAN TESTOWY 00-001 WARSZAWA => 43 | FRAZA: TESTOWY JAN UL TESTOWA 1M4 | KONTO: 204-000043
//
// A build that predates them reads them as note too, and matches on the first.

const MAPPING_LINE = /^\s*MAP:\s*(.+)=>\s*([^|]+?)((?:\s*\|\s*[^|]+)*)$/;

/** The `MAP:` line for one rule, without the leading indent. */
export function formatApartmentMappingLine(mapping: ApartmentMapping): string {
  const targets = mappingTargets(mapping);
  const multi = targets.length > 1;
  const apartments = multi
    ? targets
        .map(t => (t.kontoLokalu ? `${t.apartmentNumber}=${t.kontoLokalu}` : t.apartmentNumber))
        .join('; ')
    : targets[0]?.apartmentNumber ?? mapping.apartmentNumber;
  const recognized = normalizeRecognizedApartment(mapping.recognizedApartment);
  const [first, ...morePhrases] = mappingPhrases(mapping);
  const segments = [
    ...morePhrases.map((phrase) => `FRAZA: ${phrase}`),
    ...(!multi && targets[0]?.kontoLokalu ? [`KONTO: ${targets[0].kontoLokalu}`] : []),
    ...(recognized ? [`ROZPOZNANY: ${recognized}`] : []),
    ...(mapping.note ? [mapping.note] : []),
  ];
  const suffix = segments.length > 0 ? ` | ${segments.join(' | ')}` : '';
  return `MAP: ${first ?? mapping.matchText} => ${apartments}${suffix}`;
}

/** What a `MAP:` line says, exactly as written — accounts that are not symbols included. */
export interface MappingLineContent {
  phrases: string[];
  note: string;
  recognizedApartment: string | undefined;
  targets: ApartmentMappingTarget[];
}

/**
 * The raw content of a `MAP:` line, or null when it does not have the shape of one.
 * Building the rule quietly drops an account that is not a symbol; the import check
 * (apartment-mapping-import.ts) reads the line here to see it before it is lost.
 */
export function readMappingLine(line: string): MappingLineContent | null {
  const match = line.match(MAPPING_LINE);
  if (!match) return null;

  const segments = (match[3] || '')
    .split('|')
    .map(part => part.trim())
    .filter(part => part.length > 0);
  const kontoSegment = segments.find(part => /^KONTO:/i.test(part));
  const kontoLokalu = kontoSegment?.replace(/^KONTO:\s*/i, '').trim();
  const recognizedSegment = segments.find(part => /^ROZPOZNANY:/i.test(part));
  const recognizedApartment = recognizedSegment?.replace(/^ROZPOZNANY:\s*/i, '').trim();
  const phraseSegments = segments.filter(part => /^FRAZA:/i.test(part));
  const morePhrases = phraseSegments.map(part => part.replace(/^FRAZA:\s*/i, '').trim());
  const note = segments
    .filter(part => part !== kontoSegment && part !== recognizedSegment && !phraseSegments.includes(part))
    .join(' | ')
    .trim();

  const targets: ApartmentMappingTarget[] = match[2]
    .split(';')
    .map(item => item.trim())
    .filter(item => item.length > 0)
    .map(item => {
      const [apartmentNumber, inlineKonto] = item.split('=').map(part => part.trim());
      return { apartmentNumber, ...(inlineKonto ? { kontoLokalu: inlineKonto } : {}) };
    });
  // A trailing "KONTO:" segment belongs to the first apartment — that is where it
  // sat when a rule could only have one.
  if (kontoLokalu && targets[0] && !targets[0].kontoLokalu) {
    targets[0] = { ...targets[0], kontoLokalu };
  }

  return { phrases: [match[1].trim(), ...morePhrases], note, recognizedApartment, targets };
}

/**
 * Read a `MAP:` line back into a rule, or null when the line is not one (or names
 * no usable apartment). `id` is left empty — the database layer assigns a stable
 * one when the address is saved.
 */
export function parseApartmentMappingLine(line: string): ApartmentMapping | null {
  const content = readMappingLine(line);
  if (!content) return null;
  const { phrases, note, recognizedApartment, targets } = content;
  return buildApartmentMapping({ id: '', phrases, note, recognizedApartment }, targets);
}
