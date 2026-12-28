import { describe, it, expect } from 'vitest';
import {
  acceptProposedPhrase,
  cleanRulePhrase,
  hasDate,
  namesMonth,
  namesNoPayer,
  paysForMany,
  refusedPayer,
  suggestRulePhrase,
} from './rule-phrase';

describe('cleanRulePhrase — cut at the ends only', () => {
  it.each([
    ['TESTOWA ANNA UL. INNA 5 M. 3 02-661 WARSZAWA ELIXIR 24-11-2026', 'TESTOWA ANNA UL. INNA 5 M. 3 02-661 WARSZAWA'],
    ['TESTOWA ANNA 2026-11-24', 'TESTOWA ANNA'],
    ['TESTOWA ANNA 24.11.2026 r.', 'TESTOWA ANNA'],
    ['od Bank Pocztowy S.A. w imieniu:   JAN TESTOWY', 'JAN TESTOWY'],
    ['w imieniu: JAN TESTOWY', 'JAN TESTOWY'],
  ])('%s', (raw, clean) => expect(cleanRulePhrase(raw)).toBe(clean));

  it.each(['JAN TESTOWY UL. INNA 12/24 02-661 WARSZAWA', 'ELIXIR SPÓŁKA Z O.O.', '24-11-2026', 'JAN  TESTO WY'])(
    'leaves %s alone',
    (raw) => expect(cleanRulePhrase(raw)).toBe(raw),
  );
});

describe('refusedPayer — no rule may be built on these', () => {
  it.each([
    ['AUTOPAY SPÓŁKA AKCYJNA UL.POWSTAŃCÓW WARSZAWY 6', 'Autopay'],
    ['Revolut Bank UAB Konstitucijos 21B', 'Revolut'],
    ['HSBC BANK PLC 8 CANADA SQUARE', 'HSBC'],
    ['WISE EUROPERUE DU TRONE 100', 'Wise'],
  ])('%s is an operator', (phrase, name) => expect(refusedPayer(phrase)).toEqual({ kind: 'operator', name }));

  it.each([
    ['URZĄD DZIELNICY MOKOTÓW UL. INNA 5', 'Urząd dzielnicy'],
    ['URZ¤D DZIELNICY MOKOTŕW', 'Urząd dzielnicy'],
    ['WPŁATA Z URZĘDU DZIELNICY WOLA', 'Urząd dzielnicy'],
    ['KOMORNIK SĄDOWY PRZY S.R. DLA M.ST. WARSZAWY', 'Komornik sądowy'],
    ['KOMORNIK S¤DOWY PRZY SR', 'Komornik sądowy'],
  ])('%s is an office', (phrase, name) => expect(refusedPayer(phrase)).toEqual({ kind: 'office', name }));

  it.each([
    'WISEŁKA ANNA', 'JAN PAYUK', 'REVOLUTOWSKI ADAM', 'JAN TESTOWY', 'JAN KOMORNICZAK', 'KOMORNIK STANISŁAW',
    'ZARZĄD MIENIA SKARBU PAŃSTWA', 'INPOST PACZKOMATY SP. Z O.O.',
  ])('is not triggered by %s', (phrase) => expect(refusedPayer(phrase)).toBeNull());
});

describe('suggestRulePhrase', () => {
  it('takes the person named in an operator\'s title, with the bank\'s own spacing', () => {
    expect(suggestRulePhrase('Revolut Bank UAB', '/OPF/AN/PL#123/ANNA TESTO WA/1/.PL/ANNA TESTOWA czynsz'))
      .toEqual({ phrase: 'ANNA TESTO WA', refused: { kind: 'operator', name: 'Revolut' } });
  });

  it('offers nothing when the title names no person', () => {
    expect(suggestRulePhrase('AUTOPAY SPÓŁKA AKCYJNA', 'Wspolnota nr 1 - Identyfikator lokalu 70'))
      .toEqual({ phrase: '', refused: { kind: 'operator', name: 'Autopay' } });
  });

  it('does not offer an office that pays for many', () => {
    expect(suggestRulePhrase('URZĄD DZIELNICY MOKOTÓW UL. INNA 5', 'opłata za lokal'))
      .toEqual({ phrase: '', refused: { kind: 'office', name: 'Urząd dzielnicy' } });
  });

  it('cleans an ordinary payer', () => {
    expect(suggestRulePhrase('JAN TESTOWY ELIXIR 24-11-2026', 'czynsz')).toEqual({ phrase: 'JAN TESTOWY', refused: null });
  });
});

describe('what the phrase says', () => {
  it('sees a date, but not a postal code or an apartment', () => {
    expect(hasDate('ANNA 24-11-2026')).toBe(true);
    expect(hasDate('ANNA 02-661 WARSZAWA 12/24')).toBe(false);
  });

  it('sees a month, but not a street or a first name', () => {
    expect(namesMonth('czynsz listopad ANNA')).toBe(true);
    expect(namesMonth('czynsz sierpnia 2026')).toBe(true);
    expect(namesMonth('ANNA UL. 1 SIERPNIA 5')).toBe(false);
    expect(namesMonth('MAJA TESTOWA UL. 3 MAJA 7')).toBe(false);
  });

  it('sees a phrase without a payer', () => {
    expect(namesNoPayer('LOKAL NR 1')).toBe(true);
    expect(namesNoPayer('SŁONECZNA 5 M 5A', 'Słoneczna 5')).toBe(true);
    expect(namesNoPayer('SŁONECZNA 5 M 5A')).toBe(false);
    expect(namesNoPayer('NOWAK LOK 5', 'Słoneczna 5')).toBe(false);
  });
});

describe('paysForMany — questioned, but allowed', () => {
  it.each([
    ['INPOST PACZKOMATY SP. Z O.O.', 'InPost'],
  ])('%s', (phrase, name) => expect(paysForMany(phrase)).toBe(name));

  it.each(['JAN KOMORNICZAK', 'KOMORNIK STANISŁAW', 'JAN TESTOWY', 'od Bank Pocztowy S.A. w imieniu: JAN TESTOWY'])(
    'says nothing of %s',
    (phrase) => expect(paysForMany(phrase)).toBeNull(),
  );
});

describe('acceptProposedPhrase — the model only proposes', () => {
  const transfer = {
    community: 'Testowa 5',
    apartment: '7',
    payer: 'AUTOPAY SPÓŁKA AKCYJNA',
    title: 'Opłata za lokal ANNA TESTOWA listopad 24-11-2026',
  };

  it('takes a phrase that stands in the transfer', () => {
    expect(acceptProposedPhrase('ANNA TESTOWA', transfer)).toBe('ANNA TESTOWA');
  });

  it.each(['URZĄD DZIELNICY MOKOTÓW', 'KOMORNIK SĄDOWY PRZY SR', 'INPOST PACZKOMATY'])(
    'refuses %s, but takes the person its transfer names',
    (payer) => {
      const paid = { ...transfer, payer };
      expect(acceptProposedPhrase(payer, paid)).toBeNull();
      expect(acceptProposedPhrase('ANNA TESTOWA', paid)).toBe('ANNA TESTOWA');
    },
  );

  it.each([
    ['', 'nothing proposed'],
    ['ANNA', 'too short'],
    ['BARBARA TESTOWA', 'not in the transfer'],
    ['AUTOPAY SPÓŁKA AKCYJNA', 'an operator'],
    ['ANNA TESTOWA listopad', 'a month'],
  ])('refuses "%s" (%s)', (phrase) => expect(acceptProposedPhrase(phrase, transfer)).toBeNull());
});
