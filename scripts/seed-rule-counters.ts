/**
 * One-time starting counters for the apartment rules ("Reguły pewne"), rebuilt from
 * the conversions the office has already done: for every conversion whose bank
 * statement AND accounting file are in the cloud archive, the real converter is run
 * on the statement with today's rules, and each payment a single-apartment rule
 * decided is compared with where the accounting file booked it — to the rule's
 * apartment (a confirmation) or elsewhere (a deviation). So the app's own marking
 * of rules as certain does not start from zero on release day.
 *
 *   npm run rules:seed                         # DRY RUN: reads, prints a table, writes nothing
 *   npm run rules:seed -- --address 12         # one address only (id)
 *   npm run rules:seed -- --months 18          # how far back to read (default: everything the archive has)
 *   npm run rules:seed -- --zapisz             # WRITES the counters (see below)
 *
 * Read-only unless `--zapisz` is given, and `--zapisz` is for after the table was
 * read and the SQL (supabase/reguly-lokali-licznik.sql) was run. It sends the same
 * events the app sends (the database function `reguly_lokali_zdarzenia`), skips a
 * rule that already has a record for its current phrases and apartment (so a second
 * run changes nothing). It never marks a rule certain itself: the app does that
 * (`applyAutoCertainty`) at the next conversion the rule decides a payment of, for
 * every rule whose record shows enough months without an exception.
 *
 * The data comes through the access token the desktop app keeps for the signed-in
 * person (never printed, never refreshed — refreshing would sign the app out); when
 * it has expired, open the app once and run this again. A statement is found in the
 * conversion's own archive entry, or — when the folder scan pinned it — through the
 * hash the conversion recorded. Statements are written to a temporary folder
 * (SEED_TMP, default the system's) only to be read by the converter, and removed.
 * The output holds real office data — read it, do not paste it into commits or tickets.
 */
import { mappingPhrases, mappingTargets, ruleFingerprint, sanitizeApartmentMappings } from '../src/shared/apartment-mapping';
import { indexRules, plainRuleHit } from '../src/shared/rule-trust';
import {
  bookedToRuleApartment,
  parseAccountingIncomes,
  seedEvents,
  seedFromHits,
  whyNotSeeded,
  type RuleSeed,
  type StatementHit,
} from '../src/shared/rule-seed';
import type { ApartmentMapping } from '../src/shared/types';
import { SUPABASE_URL, Zaksiegowane, argument, flaga, naglowki, pobierzAdresy, przeczytajKonwersje, token, wypiszLicznik } from './archiwum-konwersji';

const cel = (rule: ApartmentMapping): string => {
  const t = mappingTargets(rule)[0];
  return t ? `${t.apartmentNumber}${t.kontoLokalu ? ` (${t.kontoLokalu})` : ''}` : '?';
};

async function zapisz(adresId: number, seeds: RuleSeed[], jwt: string): Promise<void> {
  const zdarzenia = seeds.flatMap(seedEvents);
  if (zdarzenia.length === 0) return;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/reguly_lokali_zdarzenia`, {
    method: 'POST',
    headers: { ...naglowki(jwt), 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_adres_id: adresId, p_zdarzenia: zdarzenia }),
  });
  if (!res.ok) {
    const tekst = (await res.text()).slice(0, 300);
    if (res.status === 404) throw new Error('Funkcja reguly_lokali_zdarzenia nie istnieje — najpierw puść supabase/reguly-lokali-licznik.sql.');
    throw new Error(`reguly_lokali_zdarzenia (adres ${adresId}): HTTP ${res.status} ${tekst}`);
  }
}

async function main(): Promise<void> {
  const jwt = token();
  const tylkoAdres = argument('address') ? Number(argument('address')) : null;
  const miesiace = argument('months') ? Number(argument('months')) : null;
  const zapis = flaga('zapisz');

  const adresyApp = await pobierzAdresy(jwt);
  const reguly = indexRules(adresyApp);

  console.log(zapis ? 'TRYB ZAPISU — liczniki zostaną zapisane w bazie.\n' : 'Próba na sucho — nic nie jest zapisywane (dodaj --zapisz, gdy tabela będzie sprawdzona).\n');

  /** Per address, the hits of each statement — newest conversion first. */
  const trafienia = new Map<number, StatementHit[][]>();
  let platnosci = 0;
  let niezestawione = 0;

  const licznik = await przeczytajKonwersje(
    { jwt, adresy: adresyApp, contractors: [], miesiace, tylkoAdres },
    ({ konwerter, wiersze, miesiac, plikKsiegowy }) => {
      const zaksiegowane = new Zaksiegowane(parseAccountingIncomes(plikKsiegowy));
      const hity = new Map<number, StatementHit[]>();
      for (const trn of wiersze) {
        const regula = plainRuleHit(trn, reguly);
        if (!regula) continue;
        platnosci += 1;
        const [wlasny] = parseAccountingIncomes(konwerter.exportToCsv([trn]));
        // Two bookings that look the same (equal amounts, one title): the one on the rule's own account is this payment's.
        const para = wlasny ? zaksiegowane.dla(wlasny, (b) => bookedToRuleApartment(b.account, regula)) : null;
        if (!para) { niezestawione += 1; continue; }
        const adresId = (trn.extracted.matchedRule as { adresId: number }).adresId;
        hity.set(adresId, [...(hity.get(adresId) ?? []), { rule: regula, month: miesiac, key: para.klucz, account: para.wpis.account }]);
      }
      for (const [adresId, lista] of hity) trafienia.set(adresId, [...(trafienia.get(adresId) ?? []), lista]);
    },
  );

  wypiszLicznik(licznik);
  console.log(`  płatności rozstrzygnięte regułą: ${platnosci}, z tego bez wiersza w pliku księgowym: ${niezestawione}\n`);

  let doZapisu = 0;
  let zapisane = 0;
  let doPropozycji = 0;

  for (const adres of adresyApp) {
    if (tylkoAdres && adres.id !== tylkoAdres) continue;
    const reguly_adresu = sanitizeApartmentMappings(adres.apartmentMappings ?? undefined);
    if (reguly_adresu.length === 0) continue;
    const seeds = seedFromHits(reguly_adresu, trafienia.get(adres.id) ?? []);
    console.log(`── ${adres.nazwa} (id ${adres.id})`);
    const doWpisania: RuleSeed[] = [];
    for (const rule of reguly_adresu) {
      const frazy = mappingPhrases(rule).join(' | ');
      const powod = whyNotSeeded(rule);
      if (powod) {
        console.log(`   · „${frazy}” → ${cel(rule)}: pominięta — ${powod}`);
        continue;
      }
      const wynik = seeds.find((w) => w.rule.id === rule.id);
      const miesiaceReguly = wynik ? [...wynik.months.entries()].sort(([a], [b]) => a.localeCompare(b)) : [];
      if (!wynik || miesiaceReguly.length === 0) {
        console.log(`   · „${frazy}” → ${cel(rule)}: żadna płatność w archiwalnych wyciągach nie została rozstrzygnięta tą regułą`);
        continue;
      }
      const potwierdzone = miesiaceReguly.filter(([, n]) => n.confirmed > 0).map(([m]) => m);
      const odchylenia = miesiaceReguly.reduce((s, [, n]) => s + n.deviated, 0);
      const maLicznik = rule.stats?.fingerprint === ruleFingerprint(rule);
      const uwagi = [odchylenia ? `wpłat gdzie indziej: ${odchylenia}` : null, maLicznik ? 'ma już licznik — nie ruszam' : null].filter(Boolean);
      if (potwierdzone.length >= 3 && odchylenia === 0) doPropozycji += 1;
      console.log(
        `   · „${frazy}” → ${cel(rule)}: potwierdzona w ${potwierdzone.length} mies.` +
          (potwierdzone.length ? ` (${potwierdzone.slice(-6).join(', ')}${potwierdzone.length > 6 ? ', …' : ''})` : '') +
          (uwagi.length ? ` — ${uwagi.join('; ')}` : ''),
      );
      if (!maLicznik) doWpisania.push(wynik);
    }
    doZapisu += doWpisania.length;
    if (zapis && doWpisania.length > 0) {
      await zapisz(adres.id, doWpisania, jwt);
      zapisane += doWpisania.length;
    }
    console.log('');
  }

  console.log(
    zapis
      ? `Zapisano liczniki dla reguł: ${zapisane}.`
      : `Do zapisania po ${'`--zapisz`'}: ${doZapisu} reguł, z czego ${doPropozycji} spełnia już próg „pewna” (≥3 miesiące bez odstępstw) — aplikacja sama oznaczy je jako pewne przy najbliższej konwersji z wpłatą z tej reguły; skrypt niczego nie oznacza.`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
