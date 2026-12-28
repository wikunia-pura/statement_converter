import { describe, it, expect } from 'vitest';
import {
  RULE_TRUST_MONTHS,
  applyAutoCertainty,
  autoCertaintyFor,
  buildApartmentMapping,
  canBeCertain,
  certaintyFor,
  inheritRuleTrust,
  isRuleCertain,
  ruleFingerprint,
  ruleTrustStats,
  sanitizeApartmentMappings,
  losesRuleTrust,
  shouldAskBeforeDeviating,
  shouldSuggestCertain,
  takeCertaintyBack,
  withStoredTrust,
} from './apartment-mapping';
import { AddressMatcher } from './address-matcher';
import type { Adres, ApartmentMapping, ApartmentMappingStats } from './types';

const rule = (extra: Partial<ApartmentMapping> = {}): ApartmentMapping => ({
  id: 'r1',
  matchText: 'JAN TESTOWY',
  apartmentNumber: '14',
  ...extra,
});

const statsFor = (r: ApartmentMapping, months: string[], deviated = 0): ApartmentMappingStats => ({
  fingerprint: ruleFingerprint(r),
  months,
  deviated,
});

describe('ruleFingerprint', () => {
  it('is stable and ignores what does not change the answer', () => {
    const base = rule();
    expect(ruleFingerprint(base)).toBe(ruleFingerprint({ ...base }));
    expect(ruleFingerprint(base)).toBe(ruleFingerprint({ ...base, id: 'other', note: 'a note' }));
    // Case, Polish letters and the order of phrases do not matter, as for the matcher.
    expect(ruleFingerprint(rule({ matchText: 'jan testowy' }))).toBe(ruleFingerprint(base));
    expect(
      ruleFingerprint(rule({ matchText: 'A PHRASE', additionalMatchTexts: ['B PHRASE'] })),
    ).toBe(ruleFingerprint(rule({ matchText: 'B PHRASE', additionalMatchTexts: ['A PHRASE'] })));
  });

  it.each([
    ['a phrase', { matchText: 'ANNA INNA' }],
    ['another phrase', { additionalMatchTexts: ['JAN T.'] }],
    ['the apartment', { apartmentNumber: '15' }],
    ['the account', { kontoLokalu: '204-000014' }],
    ['the reading it corrects', { recognizedApartment: '1' }],
    ['a second apartment', { additionalApartments: [{ apartmentNumber: '16' }] }],
  ])('changes with %s', (_what, change) => {
    expect(ruleFingerprint(rule(change as Partial<ApartmentMapping>))).not.toBe(ruleFingerprint(rule()));
  });
});

describe('canBeCertain', () => {
  it('accepts a single-apartment rule', () => {
    expect(canBeCertain(rule())).toBe(true);
  });

  it('refuses a rule with several apartments', () => {
    expect(canBeCertain(rule({ additionalApartments: [{ apartmentNumber: '16' }] }))).toBe(false);
  });

  it('refuses a lettered apartment without an account, accepts it with one', () => {
    expect(canBeCertain(rule({ apartmentNumber: '17A' }))).toBe(false);
    expect(canBeCertain(rule({ apartmentNumber: '17A', kontoLokalu: '204-00017A' }))).toBe(true);
  });

  it.each(['INPOST PACZKOMATY SP. Z O.O.', 'URZĄD DZIELNICY MOKOTÓW', 'KOMORNIK SĄDOWY PRZY SR', 'AUTOPAY S.A.'])(
    'refuses %s, who pays for many, also as a further phrase',
    (phrase) => {
      expect(canBeCertain(rule({ matchText: phrase }))).toBe(false);
      expect(canBeCertain(rule({ additionalMatchTexts: [phrase] }))).toBe(false);
    },
  );

  it('lets no mark or run of months make such a rule certain', () => {
    const inpost = rule({ matchText: 'INPOST PACZKOMATY' });
    const fingerprint = ruleFingerprint(inpost);
    const earned = {
      ...inpost,
      certain: certaintyFor(inpost, 'ola'),
      stats: { fingerprint, months: ['2026-01', '2026-02', '2026-03'], deviated: 0 },
    };
    expect(isRuleCertain(earned)).toBe(false);
    expect(applyAutoCertainty([earned]).rules.some(isRuleCertain)).toBe(false);
    expect(sanitizeApartmentMappings([earned])?.[0]).not.toHaveProperty('certain');
  });
});

describe('isRuleCertain', () => {
  it('is true only for a mark made for the rule as it is now', () => {
    const base = rule();
    const marked = { ...base, certain: certaintyFor(base, 'ola') };
    expect(isRuleCertain(marked)).toBe(true);
    expect(isRuleCertain(base)).toBe(false);
  });

  it('stops counting when the phrase, apartment or account changes', () => {
    const marked = { ...rule(), certain: certaintyFor(rule()) };
    expect(isRuleCertain({ ...marked, matchText: 'ANNA INNA' })).toBe(false);
    expect(isRuleCertain({ ...marked, apartmentNumber: '15' })).toBe(false);
    expect(isRuleCertain({ ...marked, kontoLokalu: '204-000014' })).toBe(false);
  });

  it('survives a note-only edit', () => {
    const marked = { ...rule(), certain: certaintyFor(rule()) };
    expect(isRuleCertain({ ...marked, note: 'new note' })).toBe(true);
  });

  it('is never true for a rule that cannot be certain, whatever it carries', () => {
    const multi = rule({ additionalApartments: [{ apartmentNumber: '16' }] });
    expect(isRuleCertain({ ...multi, certain: certaintyFor(multi) })).toBe(false);
  });
});

describe('certaintyFor', () => {
  it('records the fingerprint, the time and who (when known)', () => {
    const now = new Date('2026-12-23T10:00:00.000Z');
    expect(certaintyFor(rule(), ' Ola ', now)).toEqual({
      fingerprint: ruleFingerprint(rule()),
      at: '2026-12-23T10:00:00.000Z',
      by: 'Ola',
    });
    expect(certaintyFor(rule(), '  ', now)).not.toHaveProperty('by');
    expect(certaintyFor(rule(), undefined, now)).not.toHaveProperty('by');
  });
});

describe('ruleTrustStats, shouldSuggestCertain, shouldAskBeforeDeviating', () => {
  const months = ['2026-09', '2026-10', '2026-11'];

  it('counts nothing for a record made for another fingerprint', () => {
    const r = rule();
    const stale = { ...r, stats: { fingerprint: 'other', months, deviated: 0 } };
    expect(ruleTrustStats(stale)).toEqual({ confirmed: 0, deviated: 0 });
    expect(shouldSuggestCertain(stale)).toBe(false);
    expect(shouldAskBeforeDeviating(stale)).toBe(false);
  });

  it(`proposes certainty after ${RULE_TRUST_MONTHS} confirmed months without a deviation`, () => {
    const r = rule();
    expect(shouldSuggestCertain({ ...r, stats: statsFor(r, months.slice(0, 2)) })).toBe(false);
    expect(shouldSuggestCertain({ ...r, stats: statsFor(r, months) })).toBe(true);
  });

  it('does not propose after a deviation, but still asks before deviating again', () => {
    const r = rule();
    const withDeviation = { ...r, stats: statsFor(r, months, 1) };
    expect(shouldSuggestCertain(withDeviation)).toBe(false);
    expect(shouldAskBeforeDeviating(withDeviation)).toBe(true);
  });

  it('does not propose to an already certain rule, nor to one that cannot be', () => {
    const r = rule();
    expect(shouldSuggestCertain({ ...r, stats: statsFor(r, months), certain: certaintyFor(r) })).toBe(false);
    const multi = rule({ additionalApartments: [{ apartmentNumber: '16' }] });
    expect(shouldSuggestCertain({ ...multi, stats: statsFor(multi, months) })).toBe(false);
  });

  it('asks before deviating for a certain rule even with no history', () => {
    const r = rule();
    expect(shouldAskBeforeDeviating({ ...r, certain: certaintyFor(r) })).toBe(true);
    expect(shouldAskBeforeDeviating(r)).toBe(false);
    expect(shouldAskBeforeDeviating({ ...r, stats: statsFor(r, months.slice(0, 2)) })).toBe(false);
  });
});

describe('applyAutoCertainty and takeCertaintyBack', () => {
  const months = ['2026-09', '2026-10', '2026-11'];
  const now = new Date('2026-12-24T10:00:00.000Z');

  it('marks a rule that earned it, as the app\'s own mark, and nothing else', () => {
    const earned = rule({ id: 'a' });
    const young = rule({ id: 'b', matchText: 'ANNA INNA' });
    const { rules, changes } = applyAutoCertainty(
      [{ ...earned, stats: statsFor(earned, months) }, { ...young, stats: statsFor(young, months.slice(0, 2)) }],
      now,
    );
    expect(changes).toEqual([{ ruleId: 'a', change: 'certified' }]);
    expect(rules[0].certain).toEqual({ fingerprint: ruleFingerprint(earned), at: now.toISOString(), auto: true });
    expect(isRuleCertain(rules[0])).toBe(true);
    expect(rules[1].certain).toBeUndefined();
  });

  it('never marks a rule with an exception, with several apartments or one a person marked already', () => {
    const overruled = rule({ id: 'a' });
    const multi = rule({ id: 'b', additionalApartments: [{ apartmentNumber: '16' }] });
    const byHand = rule({ id: 'c' });
    const { rules, changes } = applyAutoCertainty(
      [
        { ...overruled, stats: statsFor(overruled, months, 1) },
        { ...multi, stats: statsFor(multi, months) },
        { ...byHand, stats: statsFor(byHand, months), certain: certaintyFor(byHand, 'ola', now) },
      ],
      now,
    );
    expect(changes).toEqual([]);
    expect(rules[2].certain).toEqual(certaintyFor(byHand, 'ola', now));
  });

  it('takes the app\'s own mark away once the rule was overruled — and only that one', () => {
    const own = rule({ id: 'a' });
    const hand = rule({ id: 'b', matchText: 'ANNA INNA' });
    const { rules, changes } = applyAutoCertainty([
      { ...own, stats: statsFor(own, months, 1), certain: autoCertaintyFor(own, now) },
      { ...hand, stats: statsFor(hand, months, 1), certain: certaintyFor(hand, 'ola', now) },
    ]);
    expect(changes).toEqual([{ ruleId: 'a', change: 'withdrawn' }]);
    expect(rules[0].certain).toBeUndefined();
    expect(isRuleCertain(rules[1])).toBe(true);
  });

  it('leaves a certain rule with a clean record alone and is idempotent', () => {
    const own = rule();
    const first = applyAutoCertainty([{ ...own, stats: statsFor(own, months) }], now);
    const second = applyAutoCertainty(first.rules, now);
    expect(second.changes).toEqual([]);
    expect(second.rules).toEqual(first.rules);
  });

  it('does not mark again a rule a person took the mark back from', () => {
    const r = rule();
    const marked = { ...r, stats: statsFor(r, months), certain: certaintyFor(r, 'ola', now) };
    const back = takeCertaintyBack(marked);
    expect(back.certain).toBeUndefined();
    expect(ruleTrustStats(back)).toEqual({ confirmed: 3, deviated: 1 });
    expect(applyAutoCertainty([back]).changes).toEqual([]);
    // Even after more clean months: it takes a person to mark it again.
    const later = { ...back, stats: { ...back.stats!, months: [...months, '2026-12'] } };
    expect(applyAutoCertainty([later]).changes).toEqual([]);
  });

  it('counts a take-back on a rule with no record yet, and a record of another fingerprint starts afresh', () => {
    const r = rule();
    expect(takeCertaintyBack({ ...r, certain: certaintyFor(r) }).stats).toEqual({ fingerprint: ruleFingerprint(r), months: [], deviated: 1 });
    const stale = { ...r, stats: { fingerprint: 'other', months, deviated: 5 } };
    expect(takeCertaintyBack(stale).stats).toEqual({ fingerprint: ruleFingerprint(r), months: [], deviated: 1 });
  });

  it('keeps the auto flag through storage', () => {
    const r = rule();
    const built = buildApartmentMapping(
      { id: 'r1', phrases: ['JAN TESTOWY'], certain: autoCertaintyFor(r, now) },
      [{ apartmentNumber: '14' }],
    );
    expect(built?.certain?.auto).toBe(true);
  });
});

describe('buildApartmentMapping and sanitizeApartmentMappings keep valid trust only', () => {
  const certainBase = rule();
  const certain = certaintyFor(certainBase, 'ola');
  const stats = statsFor(certainBase, ['2026-11', '2026-09', '2026-10', '2026-10'], 2);

  it('passes certainty and counts through for the same rule', () => {
    const built = buildApartmentMapping({ id: 'r1', phrases: ['JAN TESTOWY'], certain, stats }, [{ apartmentNumber: '14' }]);
    expect(built?.certain).toEqual(certain);
    // Months come out each once, oldest first.
    expect(built?.stats).toEqual({ fingerprint: ruleFingerprint(certainBase), months: ['2026-09', '2026-10', '2026-11'], deviated: 2 });
  });

  it('drops them when the phrase or the apartment changed', () => {
    const otherPhrase = buildApartmentMapping({ id: 'r1', phrases: ['ANNA INNA'], certain, stats }, [{ apartmentNumber: '14' }]);
    expect(otherPhrase).not.toHaveProperty('certain');
    expect(otherPhrase).not.toHaveProperty('stats');
    const otherApartment = buildApartmentMapping({ id: 'r1', phrases: ['JAN TESTOWY'], certain, stats }, [{ apartmentNumber: '15' }]);
    expect(otherApartment).not.toHaveProperty('certain');
    expect(otherApartment).not.toHaveProperty('stats');
  });

  it('never keeps certainty on a rule that cannot be certain', () => {
    const targets = [{ apartmentNumber: '14' }, { apartmentNumber: '16' }];
    const multi = buildApartmentMapping({ id: 'r1', phrases: ['JAN TESTOWY'] }, targets);
    const built = buildApartmentMapping(
      { id: 'r1', phrases: ['JAN TESTOWY'], certain: certaintyFor(multi as ApartmentMapping) },
      targets,
    );
    expect(built).not.toHaveProperty('certain');
  });

  it('a rule without trust is byte for byte what it was', () => {
    expect(buildApartmentMapping({ id: 'r1', phrases: ['JAN TESTOWY'] }, [{ apartmentNumber: '14' }])).toEqual({
      id: 'r1',
      matchText: 'JAN TESTOWY',
      apartmentNumber: '14',
    });
  });

  it('throws away malformed marks and counts from storage', () => {
    const [clean] = sanitizeApartmentMappings([
      {
        ...certainBase,
        certain: { fingerprint: '', at: '' },
        stats: { fingerprint: ruleFingerprint(certainBase), months: ['nope', '2026-13', 5 as unknown as string], deviated: -3 },
      } as ApartmentMapping,
    ]);
    expect(clean).not.toHaveProperty('certain');
    expect(clean).not.toHaveProperty('stats');
  });

  it('sanitize keeps trust that still belongs to the rule', () => {
    const [kept] = sanitizeApartmentMappings([{ ...certainBase, certain, stats }]);
    expect(isRuleCertain(kept)).toBe(true);
    expect(ruleTrustStats(kept)).toEqual({ confirmed: 3, deviated: 2 });
  });

  it('keeps only the newest months', () => {
    const many = Array.from({ length: 30 }, (_, i) => `${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`);
    const built = buildApartmentMapping(
      { id: 'r1', phrases: ['JAN TESTOWY'], stats: statsFor(certainBase, many) },
      [{ apartmentNumber: '14' }],
    );
    expect(built?.stats?.months).toHaveLength(24);
    expect(built?.stats?.months.at(-1)).toBe(many.at(-1));
  });
});

describe('inheritRuleTrust — what an address-book import keeps', () => {
  const existing = (() => {
    const r = rule();
    return { ...r, certain: certaintyFor(r, 'ola'), stats: statsFor(r, ['2026-09', '2026-10', '2026-11']) };
  })();

  it('gives an identical rule its mark and counts back', () => {
    const [result] = inheritRuleTrust([{ id: 'from-file', matchText: 'JAN TESTOWY', apartmentNumber: '14', note: 'file note' }], [existing]);
    expect(result.id).toBe('from-file');
    expect(result.note).toBe('file note');
    expect(isRuleCertain(result)).toBe(true);
    expect(ruleTrustStats(result)).toEqual({ confirmed: 3, deviated: 0 });
  });

  it('leaves a changed or new rule bare — a file cannot vouch for a rule', () => {
    const changed = { id: 'x', matchText: 'JAN TESTOWY', apartmentNumber: '15' };
    const brandNew = { id: 'y', matchText: 'ANNA INNA', apartmentNumber: '2' };
    expect(inheritRuleTrust([changed, brandNew], [existing])).toEqual([changed, brandNew]);
  });
});

describe('the matcher says which rule decided', () => {
  const adres = (rules: ApartmentMapping[]): Adres =>
    ({ id: 7, nazwa: 'Al. Testowa 103', apartmentMappings: rules }) as unknown as Adres;

  it('carries the address and the rule id on a single-apartment hit', () => {
    const matcher = new AddressMatcher([adres([rule({ id: 'rule-a' })])]);
    const result = matcher.match('CZYNSZ', 'JAN TESTOWY');
    expect(result.matchedByManualMapping).toBe(true);
    expect(result.matchedRule).toEqual({ adresId: 7, ruleId: 'rule-a' });
  });

  it('carries it on a several-apartment hit too (the user picks, but the rule is known)', () => {
    const matcher = new AddressMatcher([adres([rule({ id: 'rule-m', additionalApartments: [{ apartmentNumber: '16' }] })])]);
    const result = matcher.match('CZYNSZ', 'JAN TESTOWY');
    expect(result.apartmentChoices?.length).toBe(2);
    expect(result.matchedRule).toEqual({ adresId: 7, ruleId: 'rule-m' });
  });

  it('carries nothing when no rule matched', () => {
    const matcher = new AddressMatcher([adres([rule()])]);
    expect(matcher.match('CZYNSZ', 'ANNA INNA').matchedRule).toBeUndefined();
  });
});

describe('withStoredTrust', () => {
  const certainRule = (): ApartmentMapping => {
    const r = rule();
    return { ...r, certain: certaintyFor(r, 'ewa@example.com'), stats: statsFor(r, ['2026-01', '2026-02', '2026-03']) };
  };

  it('takes the mark and the counts from the stored rule, whatever the caller’s copy says', () => {
    const stored = [certainRule()];
    // A copy loaded before the colleague marked the rule certain and before the new months.
    const stale = [rule()];
    const [out] = withStoredTrust(stale, stored);
    expect(out.certain).toEqual(stored[0].certain);
    expect(out.stats).toEqual(stored[0].stats);
  });

  it('takes a mark back that a colleague withdrew since the caller loaded its copy', () => {
    const stale = [certainRule()];
    const stored = [rule()];
    const [out] = withStoredTrust(stale, stored);
    expect(out.certain).toBeUndefined();
    expect(out.stats).toBeUndefined();
    expect('certain' in out).toBe(false);
  });

  it('gives no trust to a rule with no stored twin — new, or edited into another rule', () => {
    const stored = [certainRule()];
    const edited = { ...certainRule(), matchText: 'ANNA INNA' };
    const added = { ...rule({ id: 'r2', matchText: 'KTOS INNY', apartmentNumber: '20' }), certain: certainRule().certain };
    const out = withStoredTrust([edited, added], stored);
    expect(out[0].certain).toBeUndefined();
    expect(out[0].stats).toBeUndefined();
    expect(out[1].certain).toBeUndefined();
  });

  it('matches by what the rule is, not by its id — a rule read from a file keeps the trust of the same stored rule', () => {
    const stored = [certainRule()];
    const [out] = withStoredTrust([rule({ id: 'new-id' })], stored);
    expect(out.id).toBe('new-id');
    expect(out.certain).toEqual(stored[0].certain);
  });

  it('leaves the rule itself as it was', () => {
    const incoming = rule({ note: 'a note', additionalMatchTexts: ['J. TESTOWY'] });
    const [out] = withStoredTrust([incoming], []);
    expect(out).toEqual(incoming);
  });
});

describe('losesRuleTrust', () => {
  const plain = { id: 'a', matchText: 'JAN TESTOWY', apartmentNumber: '14' };
  const certain = { ...plain, certain: certaintyFor(plain) };
  const confirmed = { ...plain, stats: { fingerprint: ruleFingerprint(plain), months: ['2026-11'], deviated: 0 } };

  it('is true when a certain or confirmed rule gets another apartment or phrase', () => {
    expect(losesRuleTrust(certain, { ...certain, apartmentNumber: '15' })).toBe(true);
    expect(losesRuleTrust(confirmed, { ...confirmed, additionalMatchTexts: ['TESTOWY JAN'] })).toBe(true);
  });

  it('is false when only the note changes, or there is nothing to lose', () => {
    expect(losesRuleTrust(certain, { ...certain, note: 'x' })).toBe(false);
    expect(losesRuleTrust(plain, { ...plain, apartmentNumber: '15' })).toBe(false);
  });
});
