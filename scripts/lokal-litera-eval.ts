/**
 * Regression harness for apartment numbers the matcher can silently get wrong:
 * a lost letter (17A vs 17), address codes glued onto the number by a bank that
 * writes fixed-width fields with no separator (M.202-620 vs M.2 02-620), and a
 * number cut in two by the payer's bank wrapping the title (lok1 0 vs lok10).
 *
 * All three land in the same place — a plausible-looking number, high confidence,
 * no warning — so all three belong to the same gate.
 *
 * The bug this guards against moved real money: a payment for apartment 17A was
 * recognized as apartment 17 with 95% confidence, so it never surfaced for review
 * and was booked to 204-000017 — a different owner's account. The letter was lost
 * because every apartment capture group in the matcher ended at the digits.
 *
 * Two things are checked, because fixing only the first would not have prevented
 * the loss:
 *
 *   1. Cases — the letter survives where it should, is *not* invented where a
 *      stray letter merely sits nearby, and a lettered apartment never resolves to
 *      an account symbol unless one was stated explicitly. The same section covers
 *      rules that name several apartments of one payer: those must resolve to no
 *      apartment at all, so nothing is booked until the user picks one.
 *   2. Statement files — the whole pipeline over the real MT940 files, asserting
 *      what actually reaches k_ma in the accounting output. This is the layer that
 *      would have caught the original bug: the matcher is only half the story, the
 *      exporter decides where the money goes.
 *
 *   npx tsx scripts/lokal-litera-eval.ts
 *   npx tsx scripts/lokal-litera-eval.ts --verbose   # print every transaction
 *   npx tsx scripts/lokal-litera-eval.ts --cases-only # synthetic cases only, no statement files
 *
 * Exit code is non-zero when any check fails, so this works as a gate.
 */

import * as fs from 'fs';
import * as path from 'path';
import { AddressMatcher } from '../src/shared/address-matcher';
import {
  apartmentAtCut,
  apartmentSplitInText,
  composeApartmentAccount,
  isAccountSymbol,
  isLetteredApartment,
  letteredApartmentInText,
  needsExplicitAccount,
  resolveApartmentAccount,
} from '../src/shared/apartment-account';
import {
  buildApartmentMapping,
  formatApartmentMappingLine,
  hasApartmentChoice,
  mappingTargets,
  parseApartmentMappingLine,
} from '../src/shared/apartment-mapping';
import { PKOBPMT940Parser } from '../src/converters/pko-mt940/parser';
import { RegexExtractor } from '../src/converters/pko-mt940/regex-extractor';
import { CsvExporter } from '../src/converters/pko-mt940/csv-exporter';
import { PocztowyMT940Parser } from '../src/converters/pocztowy/parser';
import { parseLine61, walkMt940Entries } from '../src/converters/shared/mt940';
import { ContractorMatcher } from '../src/shared/contractor-matcher';
import { RegexExtractor as INGRegexExtractor } from '../src/converters/ing/regex-extractor';
import { INGMT940Parser } from '../src/converters/ing/parser';
import { INGConverter } from '../src/converters/ing';
import { readFileWithEncoding } from '../src/shared/encoding';
import { checkCutInPdf } from '../src/shared/pdf-cut-check';
import { Adres } from '../src/shared/types';

const VERBOSE = process.argv.includes('--verbose');
const CASES_ONLY = process.argv.includes('--cases-only');
const PREFIX = '204';

let failures = 0;

function check(name: string, actual: unknown, expected: unknown): void {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  const mark = ok ? '✓' : '✗';
  console.log(`  ${mark} ${name}`);
  if (!ok) console.log(`      oczekiwano ${JSON.stringify(expected)}, otrzymano ${JSON.stringify(actual)}`);
}

// ── 1. Matcher + account resolution ────────────────────────────────────────

const testowa: Adres[] = [{ id: 1, nazwa: 'Testowa 5', createdAt: '' }];
const bachmacka: Adres[] = [{ id: 2, nazwa: 'Bachmacka 6A', createdAt: '' }];
/** The BOŚ camt.052 community, whose payer names arrive with the postal code glued on. */
const pulawska: Adres[] = [{ id: 4, nazwa: 'Puławska 116', createdAt: '' }];
/** The Bank Pocztowy community, whose payers' titles arrive cut into fixed-width lines. */
const kwiatowa: Adres[] = [{ id: 5, nazwa: 'Kwiatowa 24A', createdAt: '' }];

/**
 * The statement files: test-data/ERSTE holds a whole quarter of real statements,
 * every bank, one folder per bank (and per month inside). Not in git.
 */
const DATA = path.join(__dirname, '..', 'test-data', 'ERSTE');

/** Files under DATA/<bank> whose name matches, in every month folder, sorted. */
function statementFiles(bank: string, name: RegExp): string[] {
  const walk = (dir: string): string[] =>
    fs.existsSync(dir)
      ? fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
          e.isDirectory() ? walk(path.join(dir, e.name)) : name.test(e.name) ? [path.join(dir, e.name)] : [],
        )
      : [];
  return walk(path.join(DATA, bank)).sort();
}
const withRules: Adres[] = [
  {
    id: 1,
    nazwa: 'Testowa 5',
    createdAt: '',
    apartmentMappings: [
      { id: 'r1', matchText: 'ADAM NOWAK', apartmentNumber: '17A', kontoLokalu: '204-00017A' },
      { id: 'r2', matchText: 'JAN BEZKONTA', apartmentNumber: '18B' },
      { id: 'r3', matchText: 'ANNA ZWYKLA', apartmentNumber: '25' },
    ],
  },
];

/** Rules whose phrase points at several apartments of the same payer. */
const withMultiRules: Adres[] = [
  {
    id: 3,
    nazwa: 'Testowa 5',
    createdAt: '',
    apartmentMappings: [
      {
        id: 'm1',
        matchText: 'MARIA WIELOLOKALOWA',
        apartmentNumber: '25',
        additionalApartments: [
          { apartmentNumber: '31' },
          { apartmentNumber: '17A', kontoLokalu: '204-00017A' },
        ],
      },
      {
        id: 'm2',
        matchText: 'PIOTR JEDEN',
        apartmentNumber: '12',
        // Same apartment twice plus a blank row: still a one-apartment rule.
        additionalApartments: [{ apartmentNumber: '12' }, { apartmentNumber: '  ' }],
      },
    ],
  },
];

interface Case {
  name: string;
  addresses: Adres[];
  description: string;
  counterparty: string;
  apartment: string | null;
  account: string | null;
  /** Whether the row must be held back for the user instead of booked silently. */
  heldBack: boolean;
  /** Apartments the user must choose between; empty unless the rule names several. */
  choices?: string[];
}

const CASES: Case[] = [
  {
    name: 'litera sklejona z numerem (~20 i ~33 zgodne)',
    addresses: testowa,
    description: 'TESTOWA 5M17A',
    counterparty: 'ADAM NOWAK 02-692 WARSZAWAUL.TESTOWA 5 M.17A',
    apartment: '17A',
    account: null,
    heldBack: true,
  },
  {
    name: 'litera zapisana małą literą → wielka',
    addresses: testowa,
    description: 'czynsz lokal 17a',
    counterparty: 'JAN K',
    apartment: '17A',
    account: null,
    heldBack: true,
  },
  {
    name: 'luźne "A" po spacji to nie lokal 27A',
    addresses: testowa,
    description: 'OPLATA ESPLOATACYJNA, TESTOWA 5/27 A, WARSZAWA, PIOTR KOWALSKI , ID 01234567',
    counterparty: 'PIOTR KOWALSKI 02-692 WARSZAWA UL. TESTOWA 5 M.27',
    apartment: '27',
    account: '204-000027',
    heldBack: false,
  },
  {
    name: 'zwykły numer księguje się jak dotąd',
    addresses: testowa,
    description: 'Czynsz',
    counterparty: 'EWA ZIELINSKA TESTOWA 5/21, 02-692 WARSZAWA',
    apartment: '21',
    account: '204-000021',
    heldBack: false,
  },
  {
    name: 'data VII/2026r. nie jest lokalem z literą',
    addresses: testowa,
    description:
      'Anna Testowa. W-wa ul. Testowa 5 m 22 oplata eksploatacyjna za m-c VII/2026r.w tym fundusz remontowy. doplata za IV.V.VI/2026r.',
    counterparty: 'WYKA ANNA WYKA PIOTR KONIECZNA 20 05-506 MAGDALENKA',
    apartment: '22',
    account: '204-000022',
    heldBack: false,
  },
  {
    name: 'budynek z literą: 6A/12 → budynek 6A, lokal 12',
    addresses: bachmacka,
    description: 'CZYNSZ UL. BACHMACKA 6A/12 JAN KOWALSKI',
    counterparty: 'JAN KOWALSKI',
    apartment: '12',
    account: '204-000012',
    heldBack: false,
  },
  {
    name: 'budynek z literą w formie "6A M.12"',
    addresses: bachmacka,
    description: 'CZYNSZ UL. BACHMACKA 6A M.12 JAN KOWALSKI',
    counterparty: 'JAN KOWALSKI',
    apartment: '12',
    account: '204-000012',
    heldBack: false,
  },
  {
    name: 'reguła z kontem lokalu księguje 17A',
    addresses: withRules,
    description: 'TESTOWA 5M17A',
    counterparty: 'ADAM NOWAK 02-692 WARSZAWA',
    apartment: '17A',
    account: '204-00017A',
    heldBack: true, // rules always show up for acceptance
  },
  {
    name: 'reguła bez konta nie księguje lokalu z literą',
    addresses: withRules,
    description: 'CZYNSZ',
    counterparty: 'JAN BEZKONTA',
    apartment: '18B',
    account: null,
    heldBack: true,
  },
  {
    name: 'reguła bez konta dla zwykłego numeru działa jak dotąd',
    addresses: withRules,
    description: 'CZYNSZ',
    counterparty: 'ANNA ZWYKLA',
    apartment: '25',
    account: '204-000025',
    heldBack: true, // rules always show up for acceptance
  },
  {
    // The multi-apartment case: the rule knows the payer, not which of her three
    // apartments this transfer is for. Booking any of them would be a guess with
    // somebody's money, so no number is returned and nothing is booked — the
    // apartments come back as choices for the acceptance screen instead.
    name: 'reguła z kilkoma lokalami nie księguje żadnego z nich',
    addresses: withMultiRules,
    description: 'OPLATA EKSPLOATACYJNA',
    counterparty: 'MARIA WIELOLOKALOWA 02-692 WARSZAWA',
    apartment: null,
    account: null,
    heldBack: true,
    choices: ['25', '31', '17A'],
  },
  {
    name: 'powtórzony lokal w regule to nadal jeden lokal (księguje się sam)',
    addresses: withMultiRules,
    description: 'CZYNSZ',
    counterparty: 'PIOTR JEDEN',
    apartment: '12',
    account: '204-000012',
    heldBack: true, // rules always show up for acceptance
    choices: [],
  },

  // ── Address codes glued onto the apartment number ────────────────────────
  //
  // The bank writes name, street, postal code and city into one field of fixed
  // width, so "M.2" and "02-620" arrive as "M.202-620". Read greedily that is
  // apartment 202 at 95% confidence, and 8 of 10 payers in a single statement
  // were booked to a stranger's lokal that way. The postal code's dash sits at a
  // fixed offset, so the split back is forced, not guessed.
  {
    name: 'sklejony kod pocztowy: M.202-620 to lokal 2, nie 202',
    addresses: pulawska,
    description: 'OPŁATA ZA CZYNSZ',
    counterparty:
      'JOANNA WOJCIECHOWSKA  GABINET STMATOLOGICZNYUL. PUŁAWSKA 116  M.202-620 WARSZAWA',
    apartment: '2',
    account: '204-000002',
    heldBack: false,
  },
  {
    // The split is anchored on the dash, so it does not depend on how many
    // apartments the building has — a three-digit lokal survives it intact.
    name: 'sklejony kod pocztowy nie zależy od wielkości budynku (lokal 702)',
    addresses: pulawska,
    description: 'CZYNSZ',
    counterparty: 'JAN WIELKI UL. PUŁAWSKA 116 M.70202-620 WARSZAWA',
    apartment: '702',
    account: '204-000702',
    heldBack: false,
  },
  {
    name: 'sklejony kod pocztowy po ukośniku: 116/1802-620 to lokal 18',
    addresses: pulawska,
    description: 'CZYNSZ',
    counterparty: 'Krzysztof DrzewiczPuławska 116/1802-620 Warszawa',
    apartment: '18',
    account: '204-000018',
    heldBack: false,
  },
  {
    // A non-Warsaw code (NN-NNN, not 0N-NNN) splits off the same way — see the
    // unit test of stripAddressCodes. But "M.83" here follows the payer's own
    // street in Krasnystaw (UL.PCK 25): their home, not an apartment of
    // Puławska 116, so it is not taken (FOREIGN_STREET_BEFORE_APARTMENT, 7.0.1).
    // This case expected 83 from before that guard existed.
    name: 'kod pocztowy spoza Warszawy po obcej ulicy: M.8322-300 to nie lokal wspólnoty',
    addresses: pulawska,
    description: 'CZYNSZ',
    counterparty: 'ALEKSANDRA JANECZEKUL.PCK 25 M.8322-300 KRASNYSTAW',
    apartment: null,
    account: null,
    heldBack: true,
  },
  {
    // A NIP's dashes contain a false postal code ("521-332-10-09" → "21-332"),
    // which shreds the text unless the NIP is taken out first.
    name: 'NIP w tekście nie rozwala odczytu lokalu',
    addresses: pulawska,
    description: 'CZYNSZ',
    counterparty:
      'Wspólnota Mieszkaniowa Puławska 116|ul. Puławska 116/10 02-620 Warszawa|NIP 521-332-10-09',
    apartment: '10',
    account: '204-000010',
    heldBack: false,
  },
  {
    // The mirror image of the glued case: a code sitting loose behind the
    // building number used to be read as apartment 02, i.e. lokal 2.
    name: 'sam kod pocztowy za numerem budynku to nie lokal',
    addresses: pulawska,
    description: 'CZYNSZ',
    counterparty: 'Wspólnota Mieszkaniowa||Puławska 116 02-620 Warszawa',
    apartment: null,
    account: null,
    heldBack: false,
  },
  {
    // Glue we cannot split: the number runs into a word. Held back rather than
    // booked — the account still resolves, but nobody books at 40% confidence.
    name: 'nierozłożona sklejka z literami wstrzymuje wpłatę',
    addresses: pulawska,
    description: 'CZYNSZ',
    counterparty: 'JAN NOWAK UL. PUŁAWSKA 116 M.26WARSZAWA',
    apartment: '26',
    account: '204-000026',
    heldBack: true,
  },
  {
    // A postal code written without its dash leaves no anchor to split on, so
    // the number swallows it. Width alone gives it away.
    name: 'numer lokalu za szeroki, by był prawdziwy, wstrzymuje wpłatę',
    addresses: pulawska,
    description: 'CZYNSZ',
    counterparty: 'JAN NOWAK UL. PUŁAWSKA 116 M.2602620 WARSZAWA',
    apartment: '2602620',
    account: '204-2602620',
    heldBack: true,
  },

  // ── A number cut in two by the payer's bank ──────────────────────────────
  //
  // The sender's bank writes the title into fixed-width lines and they come back
  // joined with a space, so "lok10" arrives as "lok1 0" and "114/12" as "114/1 2".
  // Read as written, that is apartment 1 at 95% confidence — the wrong owner's
  // account, with no warning. The guard does not repair the number (the cut
  // position is the sender's and cannot be told from a genuine space); it holds
  // the row so the user sees "lok1 0" and decides.
  {
    name: 'rozcięty numer za "lok": lok1 0 to nie na pewno lokal 1 → wstrzymane',
    addresses: kwiatowa,
    description: 'fundusz remontowy Kwiatowa 24A lok1 0 lipiec',
    counterparty: 'TOMASZ ORŁÓW KWIATOWA 24A/10 02-539 W',
    apartment: '1',
    account: '204-000001',
    heldBack: true,
  },
  {
    name: 'rozcięty numer po ukośniku: 114/1 2 → wstrzymane',
    addresses: kwiatowa,
    description: 'Fundusz remontowy, id. lokalu 114/1 2, sierpień 2026',
    counterparty: 'KUSTRA JÓZEF',
    apartment: '1',
    account: '204-000001',
    heldBack: true,
  },
  {
    // The digits that legitimately follow an apartment number in a title are a
    // date, an amount or a year — none of them may hold every such payment.
    name: 'data po numerze lokalu nie jest ogonem (m. 5 08.2026)',
    addresses: kwiatowa,
    description: 'czynsz m. 5 08.2026',
    counterparty: 'JAN K',
    apartment: '5',
    account: '204-000005',
    heldBack: false,
  },
  {
    name: 'rok po numerze lokalu nie jest ogonem (lokal 3 2026)',
    addresses: kwiatowa,
    description: 'czynsz lokal 3 2026',
    counterparty: 'JAN K',
    apartment: '3',
    account: '204-000003',
    heldBack: false,
  },
  {
    name: 'numer referencyjny po lokalu nie jest ogonem (za szeroki w całości)',
    addresses: kwiatowa,
    description: 'czynsz m. 12 260826109199',
    counterparty: 'JAN K',
    apartment: '12',
    account: '204-000012',
    heldBack: false,
  },
];

console.log('\n1. Matcher i wyznaczanie konta');
for (const c of CASES) {
  const matcher = new AddressMatcher(c.addresses);
  const combined = `${c.description} ${c.counterparty}`;
  const r = matcher.match(combined, c.counterparty);
  const account = resolveApartmentAccount(r.apartmentNumber, r.accountOverride, PREFIX);
  const heldBack = r.confidence.overall < 70 || r.matchedByManualMapping;

  console.log(`\n  ${c.name}`);
  check('numer lokalu', r.apartmentNumber, c.apartment);
  check('konto', account, c.account);
  check('wstrzymane do decyzji', heldBack, c.heldBack);
  check('lokale do wyboru', r.apartmentChoices.map(target => target.apartmentNumber), c.choices ?? []);
  // A rule with a choice must never be sent to the AI to have the missing number
  // invented — that gate is the overall confidence, so it stays high on purpose.
  if ((c.choices?.length ?? 0) > 1) {
    check('nie idzie do AI (pewność ≥ 90)', r.confidence.overall >= 90, true);
  }
}

// ── 1b. Picking one of a rule's apartments ─────────────────────────────────
//
// The acceptance screen offers exactly the rule's apartments and books the one
// the user clicks, with the account the rule gives for it.

console.log('\n1b. Wybór lokalu z reguły');
{
  const targets = mappingTargets(withMultiRules[0].apartmentMappings![0]);
  check('reguła oferuje trzy lokale', targets.map(t => t.apartmentNumber), ['25', '31', '17A']);
  check('reguła z kilkoma lokalami wymaga wyboru', hasApartmentChoice(withMultiRules[0].apartmentMappings![0]), true);
  check('reguła z jednym lokalem nie wymaga wyboru', hasApartmentChoice(withMultiRules[0].apartmentMappings![1]), false);
  check(
    'wybór lokalu 31 → konto domyślne',
    resolveApartmentAccount(targets[1].apartmentNumber, targets[1].kontoLokalu ?? null, PREFIX),
    '204-000031',
  );
  check(
    'wybór lokalu 17A → konto z reguły',
    resolveApartmentAccount(targets[2].apartmentNumber, targets[2].kontoLokalu ?? null, PREFIX),
    '204-00017A',
  );

  // Storage shape: one apartment stays exactly what it always was, so old readers
  // and old exports keep working.
  const single = buildApartmentMapping({ id: 'x', phrases: ['A B'] }, [{ apartmentNumber: '25' }]);
  check('jeden lokal → bez additionalApartments', single, {
    id: 'x',
    matchText: 'A B',
    apartmentNumber: '25',
  });
  const many = buildApartmentMapping({ id: 'y', phrases: ['A B'], note: 'dwa lokale' }, [
    { apartmentNumber: ' 25 ' },
    { apartmentNumber: '25' },
    { apartmentNumber: '31', kontoLokalu: '17A' },
    { apartmentNumber: '' },
  ]);
  check('lista lokali: trim, dedup, konto tylko jako symbol', many, {
    id: 'y',
    matchText: 'A B',
    apartmentNumber: '25',
    additionalApartments: [{ apartmentNumber: '31' }],
    note: 'dwa lokale',
  });
  check('reguła bez lokalu nie powstaje', buildApartmentMapping({ id: 'z', phrases: ['A B'] }, []), null);
}

// ── 1c. Eksport i import adresów do TXT ────────────────────────────────────
//
// The address book travels between installs as a TXT file, so a rule has to
// survive the round trip — including a rule written by a build that had never
// heard of a second apartment.

console.log('\n1c. Format MAP: w eksporcie adresów');
{
  const roundTrip = (mapping: any) => parseApartmentMappingLine(formatApartmentMappingLine(mapping));
  const single = { id: 'a', matchText: 'ANNA ZWYKLA', apartmentNumber: '25', note: 'wpłaca z konta w AT' };
  check('jeden lokal — postać linii', formatApartmentMappingLine(single as any),
    'MAP: ANNA ZWYKLA => 25 | wpłaca z konta w AT');
  check('jeden lokal — powrót z pliku', roundTrip(single), { ...single, id: '' });

  const withKonto = { id: 'b', matchText: 'ADAM NOWAK', apartmentNumber: '17A', kontoLokalu: '204-00017A' };
  check('lokal z kontem — postać linii', formatApartmentMappingLine(withKonto as any),
    'MAP: ADAM NOWAK => 17A | KONTO: 204-00017A');
  check('lokal z kontem — powrót z pliku', roundTrip(withKonto), { ...withKonto, id: '' });

  const multi = {
    id: 'c',
    matchText: 'MARIA WIELOLOKALOWA',
    apartmentNumber: '25',
    kontoLokalu: '204-000025',
    additionalApartments: [{ apartmentNumber: '31' }, { apartmentNumber: '17A', kontoLokalu: '204-00017A' }],
    note: 'trzy lokale',
  };
  check('kilka lokali — postać linii', formatApartmentMappingLine(multi as any),
    'MAP: MARIA WIELOLOKALOWA => 25=204-000025; 31; 17A=204-00017A | trzy lokale');
  check('kilka lokali — powrót z pliku', roundTrip(multi), { ...multi, id: '' });

  // Older files: the note used to sit in the slot the account now uses, and it
  // must still come back as a note rather than as an account.
  check('stary plik — notatka w miejscu konta', parseApartmentMappingLine('  MAP: JAN K => 12 | wpłaca z Austrii'),
    { id: '', matchText: 'JAN K', apartmentNumber: '12', note: 'wpłaca z Austrii' });
  // A rule that corrects one reading: FF read apartment 4 for this payer, the payment is for 43.
  const recognized = { id: 'd', matchText: 'JAN TESTOWY', recognizedApartment: '4', apartmentNumber: '43', note: 'bank ucina adres' };
  check('rozpoznany lokal — postać linii', formatApartmentMappingLine(recognized as any),
    'MAP: JAN TESTOWY => 43 | ROZPOZNANY: 4 | bank ucina adres');
  check('rozpoznany lokal — powrót z pliku', roundTrip(recognized), { ...recognized, id: '' });

  // A rule with several phrases: the same payer as the bank writes them in other transfers.
  const phrases = { id: 'e', matchText: 'JAN TESTOWY 00-001 WARSZAWA', additionalMatchTexts: ['TESTOWY JAN AL TESTOWA 103M4'], apartmentNumber: '43' };
  check('kilka fraz — postać linii', formatApartmentMappingLine(phrases as any),
    'MAP: JAN TESTOWY 00-001 WARSZAWA => 43 | FRAZA: TESTOWY JAN AL TESTOWA 103M4');
  check('kilka fraz — powrót z pliku', roundTrip(phrases), { ...phrases, id: '' });
  check('linia bez lokalu jest odrzucana', parseApartmentMappingLine('MAP: JAN K => '), null);
  check('linia, która nie jest regułą', parseApartmentMappingLine('  ACCT: 12345'), null);
}

// ── 2. Account helper edge cases ───────────────────────────────────────────

console.log('\n2. Symbole kont');
check('ZGN → konto zerowe', resolveApartmentAccount('ZGN', null, PREFIX), '204-000000');
check('konto wyjaśnień przechodzi bez zmian', resolveApartmentAccount('235-1', null, PREFIX), '235-1');
check('konto kontrahenta przechodzi bez zmian', resolveApartmentAccount('201-000091', null, PREFIX), '201-000091');
check('17A bez konta → brak księgowania', resolveApartmentAccount('17A', null, PREFIX), null);
check('17A z kontem → konto z reguły', resolveApartmentAccount('17A', '204-00017A', PREFIX), '204-00017A');
check('niepoprawne nadpisanie blokuje księgowanie', resolveApartmentAccount('17', 'bzdura', PREFIX), null);
check('śmieciowy numer nie trafia do k_ma', resolveApartmentAccount('17AB', null, PREFIX), null);
check('inny prefiks', resolveApartmentAccount('21', null, '205'), '205-000021');
check('17A to lokal z literą', isLetteredApartment('17A'), true);
check('235-1 to nie lokal z literą', isLetteredApartment('235-1'), false);
check('składanie z prefiksu', composeApartmentAccount('204', '00017A'), '204-00017A');
check('składanie toleruje wklejony prefiks', composeApartmentAccount('204', '204-00017A'), '204-00017A');
check('składanie odrzuca pustą resztę', composeApartmentAccount('204', '   '), null);
check('204-00017A to poprawny symbol', isAccountSymbol('204-00017A'), true);
check('17A to nie symbol konta', isAccountSymbol('17A'), false);

// ── 2b. Cross-check on the text, independent of any extractor ──────────────
//
// This is the layer that catches an AI (or cache) answer of "17" for text that
// says "17A" — the exact shape of the original bug, arriving from a source that
// carries no letter-awareness of its own.

console.log('\n2b. Kontrola po tekście (niezależna od ekstraktora)');
check('litera widoczna w opisie', letteredApartmentInText('UL.TESTOWA 5 M.17A'), '17A');
check('litera po ukośniku', letteredApartmentInText('TESTOWA 5/17a'), '17A');
check('data VII/2026r. to nie lokal', letteredApartmentInText('za m-c VII/2026r.'), null);
check('luźne "A" nie jest literą lokalu', letteredApartmentInText('TESTOWA 5/27 A, WARSZAWA'), null);
check(
  'AI zwraca 17 dla opisu z 17A → wstrzymane',
  needsExplicitAccount('17', null, 'TESTOWA 5M17A ADAM NOWAK UL.TESTOWA 5 M.17A'),
  true,
);
check(
  'AI zwraca 17A → wstrzymane',
  needsExplicitAccount('17A', null, 'TESTOWA 5M17A'),
  true,
);
check(
  'podane konto odpowiada na pytanie',
  needsExplicitAccount('17A', '204-00017A', 'TESTOWA 5M17A'),
  false,
);
check(
  'zwykła wpłata nie jest wstrzymywana',
  needsExplicitAccount('21', null, 'EWA ZIELINSKA TESTOWA 5/21, 02-692 WARSZAWA'),
  false,
);

// The split guard is the same kind of cross-check: whoever answered "1" for
// "lok1 0" — regex, AI or the cache — the text still shows the cut.
check('ogon po "lok1 0"', apartmentSplitInText('Kwiatowa 24A lok1 0 lipiec', '1'), '0');
check('ogon po "114/1 2"', apartmentSplitInText('id. lokalu 114/1 2, sierpień', '1'), '2');
check('kilka spacji między połówkami', apartmentSplitInText('lok1  0 lipiec', '1'), '0');
check('numer bez ogona jest czysty', apartmentSplitInText('Kwiatowa 24A lok10 lipiec', '10'), null);
check('data to nie ogon', apartmentSplitInText('m. 5 08.2026', '5'), null);
check('kwota to nie ogon', apartmentSplitInText('lokal 3 150,00 PLN', '3'), null);
check('rok to nie ogon', apartmentSplitInText('lok 5 2026', '5'), null);
check('kod pocztowy za budynkiem to nie ogon', apartmentSplitInText('Piaskowa lok 10 00-950', '10'), null);
check('za szeroki w całości to nie ogon', apartmentSplitInText('m. 12 260826109199', '12'), null);
check('litera kończy numer', apartmentSplitInText('lok 5A 3', '5A'), null);
check('szukany numer musi być całym ciągiem cyfr', apartmentSplitInText('lok. 25 3', '2'), null);

// ── 2c. Guards from the 2026-10 audit: values that only look bookable ─────
//
// A dashed answer passes for an account symbol by its shape, an MT940 storno or
// funds code used to leave an empty amount, and a contractor name matched as a
// bare substring booked unrelated titles. Each must reach the user, not k_ma.

console.log('\n2c. Strażniki: wartości, które tylko wyglądają na gotowe');
check('"12-14" od AI → wstrzymane do decyzji', needsExplicitAccount('12-14', null, 'CZYNSZ LOKALE 12-14'), true);
check('konto z wpisu (override) nie jest wstrzymywane', needsExplicitAccount('760-500', '760-500', ''), false);
check('ZGN nie jest wstrzymywany', needsExplicitAccount('ZGN', null, ''), false);
check('"12-" nie trafia do k_ma', resolveApartmentAccount('12-', null, PREFIX), null);
check('"-5" nie trafia do k_ma', resolveApartmentAccount('-5', null, PREFIX), null);
check('kod funduszu "CN653,00" → 653', parseLine61('2607010701CN653,00')?.amount, 653);
check('storno RC → obciążenie', parseLine61('2607010701RC100,00NTRFNONREF//1')?.debitCredit, 'D');
check('storno RD → uznanie', parseLine61('2607010701RD100,00NTRFNONREF//1')?.debitCredit, 'C');
check('kwota z kropką nie jest czytana jako 653', parseLine61('2607010701C653.00')?.amount, null);
check(
  'pusty :86: zostaje pustym opisem (bez przesunięcia)',
  walkMt940Entries(':61:2607010701C1,00\n:86:\n:61:2607020702C2,00\n:86:~20DRUGA').map(e => e.field86s),
  [[''], ['~20DRUGA']],
);
const auditMatcher = new ContractorMatcher([
  { id: 1, nazwa: 'Firma Testowa', kontoKontrahenta: '201-00001', alternativeNames: ['-', 'FV'], createdAt: '' },
  { id: 2, nazwa: 'Usługi Wodne', kontoKontrahenta: '201-00002', createdAt: '' },
] as any);
const auditMatch = (descBase: string) =>
  auditMatcher.match({ descBase, descOpt: '', exeDate: '', value: 0 }).contractor?.id ?? null;
check('nazwa "-" nie pasuje do wszystkiego', auditMatch('CZYNSZ LOKAL 12'), null);
check('"FV" nie pasuje w "FVSERWIS"', auditMatch('ZAPLATA FVSERWIS 12/2026'), null);
check('"Usługi Wodne" pasuje do "USLUGI WODNE"', auditMatch('PRZELEW USLUGI WODNE SP Z O O'), 2);

// ── 2d. The cut guard: an apartment read off a field the bank cut ─────────
//
// PKO BP keeps 2 × 27 characters of the payer's name and address, so
// "…ALEJA TESTOWA 103M43" arrives as "…103M4" and reads as apartment 4. Whoever
// answered "4" — regex, AI or the cache — the row is held, and the PDF, which
// prints the field whole, proposes the rest.

console.log('\n2d. Strażnik ucięcia: lokal z końca pola uciętego przez bank');
const CUT_FIELD = 'MOKOTOW ALEJA TESTOWA 103M4';
const CUT_TEXT = `OPLATA ZA MIESZKANIE PROBNY JAN 00-001 WARSZAWA ${CUT_FIELD}`;
check('lokal 4 z końca uciętego pola → wstrzymane', apartmentAtCut([CUT_FIELD], CUT_TEXT, '4'), CUT_FIELD);
check('lokal 4 podany w tytule → rozstrzygnięte', apartmentAtCut([CUT_FIELD], `LOK. 4 ${CUT_TEXT}`, '4'), null);
check('"103/4" w tytule → rozstrzygnięte', apartmentAtCut([CUT_FIELD], `TESTOWA 103/4 ${CUT_TEXT}`, '4'), null);
check('"lok 43" w tytule nie potwierdza 4', apartmentAtCut([CUT_FIELD], `LOK 43 ${CUT_TEXT}`, '4'), CUT_FIELD);
check('inny numer na końcu pola to nie dowód', apartmentAtCut([CUT_FIELD], CUT_TEXT, '7'), null);
check('pole bez ucięcia → nic', apartmentAtCut([], CUT_TEXT, '4'), null);
check(
  'PDF PKO BP: pełne pole → lokal 43',
  checkCutInPdf(
    ['09.11.2026 PRZELEW 765,88 1 765,88', 'PROBNY JAN', 'MOKOTOW ALEJA TESTOWA 103M43 00-001 WARSZAWA'],
    { amount: 765.88, cutField: CUT_FIELD, apartment: '4', counterparty: `PROBNY JAN 00-001 WARSZAWA ${CUT_FIELD}` },
  )?.kind === 'longer',
  true,
);
check(
  'PDF Pekao: zawinięcie wiersza zaraz po numerze → niejednoznaczne',
  checkCutInPdf(['09/11/2026765,881 765,88', 'PROBNY JAN UL. TESTOWA 38 M.1', '1 CZYNSZ'], {
    amount: 765.88,
    cutField: 'PROBNY JAN UL. TESTOWA 38 M.1',
    apartment: '1',
    counterparty: 'PROBNY JAN UL. TESTOWA 38 M.1',
  })?.kind,
  'unclear',
);

// The answer to the cut the user writes once: this payer read as 4 is apartment 43. It fires on
// the reading, never on the phrase alone, and never on another reading.
{
  const read4 = { id: 'r4', matchText: 'PROBNY JAN', recognizedApartment: '4', apartmentNumber: '43' };
  const matcher = new AddressMatcher([{ id: 1, nazwa: 'Al. Testowa 103', apartmentMappings: [read4] } as unknown as Adres]);
  check('reguła „odczytano 4” → lokal 43', matcher.matchRecognizedApartmentRule(CUT_TEXT, undefined, '4')?.apartmentNumber, '43');
  check('reguła „odczytano 4” nie rusza odczytu 7', matcher.matchRecognizedApartmentRule(CUT_TEXT, undefined, '7'), null);
  check('reguła „odczytano 4” nie działa na samą frazę', matcher.match(CUT_TEXT)?.apartmentNumber !== '43', true);
}

if (CASES_ONLY) {
  console.log(`\n${failures === 0 ? '✓ wszystkie sprawdzenia przeszły' : `✗ nieudanych sprawdzeń: ${failures}`}\n`);
  process.exit(failures === 0 ? 0 : 1);
}

// ── 3. Whole pipeline over the real statement files ────────────────────────

// The Bogunki 5 account at PKO BP: its payer "BOGUNKI 5M17A" is the 17A case.
// The community is configured as itself — under any other name the payer's
// "UL.BOGUNKI 5 M.17A" is a home address on a foreign street, and rightly read
// as no apartment at all.
const FILES = statementFiles('PKO BP ZWYKŁE', /^pko_MT940_34102010260000160202148963_.*\.TXT$/i);
const bogunki: Adres[] = [{ id: 2, nazwa: 'Bogunki 5', createdAt: '' }];

console.log('\n3. Cały przebieg na plikach MT940');
if (FILES.length === 0) {
  console.log('  (pominięto — brak plików Bogunki 5 w test-data/ERSTE/PKO BP ZWYKŁE)');
} else {
  for (const file of FILES) {
    const content = readFileWithEncoding(file);
    const stmt = new PKOBPMT940Parser().parse(content);
    const extractor = new RegexExtractor(bogunki);

    const processed = stmt.transactions.map(t => ({
      original: t,
      extracted: extractor.extract(t),
      transactionType: t.debitCredit === 'C' ? 'income' : 'expense',
      status: 'auto-approved',
    }));

    const exporter = new CsvExporter({ bankAccountSymbol: '131-1', apartmentPrefix: PREFIX });
    const output = exporter.export(processed as any);

    const income = processed.filter(p => p.transactionType === 'income');
    const lettered = income.filter(p => isLetteredApartment(p.extracted.apartmentNumber || ''));
    const bookedTo17 = output.split('\n').filter(l => l.includes('204-000017'));

    console.log(`\n  ${path.basename(file)} — ${stmt.transactions.length} transakcji, ${income.length} wpłat`);
    check('rozpoznane lokale z literą', [...new Set(lettered.map(p => p.extracted.apartmentNumber))], ['17A']);
    check('żadna wpłata nie trafiła na 204-000017', bookedTo17.length, 0);
    check(
      'lokal z literą wylądował w NIEROZPOZNANYCH',
      lettered.every(p => resolveApartmentAccount(p.extracted.apartmentNumber, p.extracted.accountOverride, PREFIX) === null),
      true,
    );

    if (VERBOSE) {
      for (const p of income) {
        const account = resolveApartmentAccount(p.extracted.apartmentNumber, p.extracted.accountOverride, PREFIX);
        console.log(
          `      ${String(p.extracted.apartmentNumber ?? '—').padEnd(6)} ${String(account ?? 'NIEROZPOZNANE').padEnd(12)} ${p.original.details.description.join('').slice(0, 50)}`,
        );
      }
    }
  }
}

// ── 4. Reguła z kilkoma lokalami na prawdziwym pliku ───────────────────────
//
// The matcher is only half the story — the exporter decides where the money
// goes. So: take a real payer out of a real statement, give them a rule with two
// apartments, and check both ends. Nothing may be booked before the user picks,
// and the picked apartment's account must be exactly what lands in the file.

console.log('\n4. Reguła wielolokalowa na prawdziwym pliku');
if (FILES.length === 0) {
  console.log('  (pominięto — brak plików Bogunki 5 w test-data/ERSTE/PKO BP ZWYKŁE)');
} else {
  const content = readFileWithEncoding(FILES[0]);
  const stmt = new PKOBPMT940Parser().parse(content);
  const incomeRaw = stmt.transactions.filter(t => t.debitCredit === 'C');
  // A payer whose name the plain matcher resolves on its own — so any change in
  // the outcome below can only come from the rule.
  const payer = incomeRaw.find(t => (t.details.counterpartyName || '').trim().length > 6)!;
  const phrase = payer.details.counterpartyName.trim().split(/\s+/).slice(0, 2).join(' ');

  const withPayerRule: Adres[] = [
    {
      id: 9,
      nazwa: 'Testowa 5',
      createdAt: '',
      apartmentMappings: [
        {
          id: 'p1',
          matchText: phrase,
          apartmentNumber: '31',
          additionalApartments: [{ apartmentNumber: '44' }],
        },
      ],
    },
  ];

  const extractor = new RegexExtractor(withPayerRule);
  const extracted = extractor.extract(payer);
  console.log(`\n  płatnik „${phrase}" z regułą na lokale 31 i 44`);
  check('reguła zadziałała', extracted.matchedByManualMapping, true);
  check('bez wybranego lokalu nie ma numeru', extracted.apartmentNumber, null);
  check('bez wybranego lokalu nie ma konta',
    resolveApartmentAccount(extracted.apartmentNumber, extracted.accountOverride, PREFIX), null);

  const exportWith = (extractedData: any) => {
    const processed = [{
      original: payer,
      extracted: extractedData,
      transactionType: 'income',
      status: 'auto-approved',
    }];
    const exporter = new CsvExporter({ bankAccountSymbol: '131-1', apartmentPrefix: PREFIX });
    return exporter.export(processed as any);
  };

  const untouched = exportWith(extracted);
  check('nietknięta wpłata nie trafia na żadne konto lokalu',
    /204-0000(31|44)/.test(untouched), false);

  // What ConverterRegistry does with the pick: apartment number for the record,
  // account symbol for the booking.
  const picked = { ...extracted, apartmentNumber: '44', accountOverride: '204-000044' };
  const afterPick = exportWith(picked);
  check('po wyborze lokal 44 ląduje na 204-000044', afterPick.includes('204-000044'), true);
  check('drugi lokal reguły nie pojawia się w pliku', afterPick.includes('204-000031'), false);
}

// ── 5. Titles cut in two, on the real Bank Pocztowy files ──────────────────
//
// The fundusz-remontowy statements are where the cut lands inside the lokal
// number. The extractor returns null for a held-back row — that is what sends it
// to the user instead of the books — so "null" here is the pass condition.

const POCZTOWY_FILES = statementFiles('POCZTOWY', /\.mt940$/i);

console.log('\n5. Rozcięte tytuły na plikach Bank Pocztowy');
if (POCZTOWY_FILES.length === 0) {
  console.log('  (pominięto — brak plików w test-data/ERSTE/POCZTOWY)');
} else {
  for (const file of POCZTOWY_FILES) {
    const stmt = new PocztowyMT940Parser().parse(fs.readFileSync(file));
    const extractor = new INGRegexExtractor(kwiatowa);
    const income = stmt.transactions
      .filter(t => t.debitCredit === 'C')
      .map(t => ({ original: t, extracted: extractor.extract(t) }));

    const cut = income.filter(p =>
      apartmentSplitInText(
        `${p.original.details.description.join('')} ${p.original.details.counterpartyName}`,
        p.extracted?.apartmentNumber ?? null,
      ) !== null,
    );

    console.log(`\n  ${path.basename(file)} — ${income.length} wpłat`);
    check(
      'żadna wpłata nie została zaksięgowana automatycznie na lokal 1',
      income.filter(p => p.extracted?.apartmentNumber === '1').length,
      0,
    );
    check('rozpoznany numer nigdy nie ma ogona (rozcięte wiersze są wstrzymane)', cut.length, 0);

    if (VERBOSE) {
      for (const p of income) {
        console.log(
          `      ${String(p.extracted?.apartmentNumber ?? 'WSTRZYMANE').padEnd(10)} ${p.original.details.description.join('').slice(0, 55).padEnd(55)} | ${p.original.details.counterpartyName.slice(0, 30)}`,
        );
      }
    }
  }
}

// ── 6. Home addresses and lettered apartments on the ING files ─────────────
//
// For a payer the matcher refuses, the AI decides — and an AI answer, or the
// cache replaying an old one, arrives at full confidence. So each row the
// matcher refuses is replayed here as the AI read it: the number after the
// payer's "M." (89 from "UL.<street> 109A M.89"), or with the letter dropped
// (7 from "M 7A"), and must come back held all the same. On the files in test-data:
//
//  - Puławska 117: a payer's home in Łódź, "UL.<street> 109A M.89" — held;
//    the community's own "UL.PUŁAWSKA117 M.12" still booked to 12.
//  - Naruszewicza 2: a payer's home in Wrocław, "UL.<street>112 M.2A", the
//    building glued to the street — held, even read as plain 2.
//  - Naruszewicza 5: 7A, 7B and 5A of the community, also paying beside the
//    plain 5 of the same owner — never booked as 7 or 5.

type ReplayedRow = { text: string; status: string; apartment: string | null; hold: string | null };

function replayIng(file: string, nazwa: string, dropLetter: boolean): ReplayedRow[] {
  const stmt = new INGMT940Parser().parse(fs.readFileSync(file));
  const converter = new INGConverter({ addresses: [{ id: 1, nazwa, createdAt: '' }], aiProvider: 'none', useCache: false }) as unknown as {
    normalize(t: unknown): { descBase: string; descOpt: string };
    extractWithRegex(t: unknown): { apartmentNumber: string | null } | null;
    createProcessedTransaction(t: unknown, e: unknown, kind: 'income'): {
      status: string;
      extracted: { apartmentNumber: string | null; holdReason?: string | null };
    };
  };
  return stmt.transactions
    .filter(t => t.debitCredit === 'C')
    .map(t => {
      const n = converter.normalize(t);
      const text = `${n.descBase} ${n.descOpt}`;
      const read = text.match(/\bM\.?\s*(\d+)([A-Z]?)\b/i);
      const answer = converter.extractWithRegex(t) ?? {
        streetName: null,
        buildingNumber: null,
        apartmentNumber: read ? read[1] + (dropLetter ? '' : read[2]) : null,
        fullAddress: null,
        tenantName: null,
        confidence: { address: 95, apartment: 95, tenantName: 95, overall: 95 },
        extractionMethod: 'ai',
        warnings: [],
      };
      const p = converter.createProcessedTransaction(t, answer, 'income');
      return { text, status: p.status, apartment: p.extracted.apartmentNumber, hold: p.extracted.holdReason ?? null };
    });
}

const ING_CASES: Array<{ file: RegExp; nazwa: string; payer: RegExp; expect: (r: ReplayedRow) => boolean; label: string }> = [
  { file: /^Statement_9258682567_/, nazwa: 'Puławska 117', payer: /LUTOMIER/, label: 'adres domowy w Łodzi wstrzymany (foreign-address)',
    expect: r => r.status !== 'auto-approved' && r.hold === 'foreign-address' },
  { file: /^Statement_9258682567_/, nazwa: 'Puławska 117', payer: /PU[ŁL]AWSKA\s*117\s*M\.?\s*12\b/i, label: 'UL.PUŁAWSKA117 M.12 dalej na lokal 12 automatycznie',
    expect: r => r.status === 'auto-approved' && r.apartment === '12' },
  { file: /^Statement_2301224255_/, nazwa: 'Naruszewicza 2', payer: /UL\.[A-ZĄĆĘŁŃÓŚŹŻ]{3,}\d+[A-Z]?\s+M\.?\s*2A\b/i, label: 'adres domowy we Wrocławiu wstrzymany (foreign-address)',
    expect: r => r.status !== 'auto-approved' && r.hold === 'foreign-address' },
  { file: /^Statement_9224770884_/, nazwa: 'Naruszewicza 5', payer: /M\.?\s*[57]\s?[AB]\b/i, label: 'lokal z literą nigdy nie idzie automatycznie',
    expect: r => r.status !== 'auto-approved' },
];

console.log('\n6. Adresy domowe i lokale z literą na plikach ING');
for (const c of ING_CASES) {
  const files = statementFiles('ING', /\.sta$/i).filter(f => c.file.test(path.basename(f)));
  for (const dropLetter of [false, true]) {
    const rows = files.flatMap(f => replayIng(f, c.nazwa, dropLetter)).filter(r => c.payer.test(r.text));
    if (rows.length === 0) {
      console.log(`  (pominięto — brak wpłat ${c.payer} w plikach ${c.nazwa})`);
      break;
    }
    const wrong = rows.filter(r => !c.expect(r));
    check(`${c.nazwa}: ${c.label}${dropLetter ? ' — AI zgubiło literę' : ''} (${rows.length} wpł.)`, wrong.map(r => `${r.apartment} ${r.status} | ${r.text.slice(0, 60)}`), []);
  }
}

console.log(`\n${failures === 0 ? '✓ wszystkie sprawdzenia przeszły' : `✗ nieudanych sprawdzeń: ${failures}`}\n`);
process.exit(failures === 0 ? 0 : 1);
