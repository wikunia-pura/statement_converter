/**
 * Starting set of expense rules ("Reguły wydatków"), worked out from the conversions
 * the office has already done (see archiwum-konwersji.ts for how they are read and
 * src/shared/expense-rule-seed.ts for the judgement):
 *   - a rule "transfers to this account → this contractor" for every recipient that was
 *     always booked to one contractor, in at least three months, and that the app does
 *     not book by itself today,
 *   - the record (months confirmed, deviations) of the rules that exist and have none.
 *
 *   npm run rules:seed-expenses                          # DRY RUN: reads, prints a table, writes nothing
 *   npm run rules:seed-expenses -- --months 12           # how far back to read (default: everything the archive has)
 *   npm run rules:seed-expenses -- --address 12          # one community only (id); proposals then know only its bookings
 *   npm run rules:seed-expenses -- --wiersze rows.json   # also saves every expense read, for a closer look
 *   npm run rules:seed-expenses -- --zapisz              # WRITES (see below)
 *   npm run rules:seed-expenses -- --zapisz --pomin 61109010140000071219812874,…   # without these recipients
 *
 * Read-only unless `--zapisz` is given, and `--zapisz` is for after the table was read
 * and the SQL (supabase/reguly-wydatkow.sql) was run. It reads each contractor again
 * right before changing it, adds rules and touches none that is there, so a second run
 * changes nothing. It never marks a rule certain itself: the app does that at the next
 * conversion the rule decides a payment of.
 *
 * The output (and the `--wiersze` file) holds real office data — read it, do not paste
 * it into commits or tickets, and keep the file out of the repository.
 */
import * as crypto from 'crypto';
import * as fs from 'fs';
import { EXPENSE_BOOKING_CONFIDENCE } from '../src/shared/contractor-matcher';
import { expenseRuleFingerprint, expenseRuleLabel, indexExpenseRules, plainExpenseRuleHit, sanitizeExpenseRules } from '../src/shared/expense-rules';
import {
  ArchivedExpense,
  ExpenseRuleProposal,
  ExpenseRuleSeed,
  NoProposalReason,
  proposeExpenseRules,
  ruleFromProposal,
  seedExpenseRules,
} from '../src/shared/expense-rule-seed';
import { loanPartOf } from '../src/shared/loan-instalment';
import { formatRecipientAccount, normalizeRecipientAccount } from '../src/shared/recipient-account';
import { parseAccountingExpenses } from '../src/shared/rule-seed';
import type { ExpenseRule, Kontrahent } from '../src/shared/types';
import { SUPABASE_URL, Zaksiegowane, argument, flaga, naglowki, pobierz, pobierzAdresy, przeczytajKonwersje, token, wypiszLicznik } from './archiwum-konwersji';

const KOLUMNY = 'id,nazwa,kontoKontrahenta:konto_kontrahenta,nip,typ,typy,alternativeNames:alternative_names,createdAt:created_at';
const BRAK_SQL = 'W bazie nie ma jeszcze reguł wydatków — najpierw puść supabase/reguly-wydatkow.sql.';

const POWODY: Record<NoProposalReason, string> = {
  'has-rule': 'ma już regułę',
  loan: 'rata kredytu (kapitał i odsetki idą na dwa konta)',
  'many-accounts': 'księgowany na różne konta',
  'automatic-already': 'aplikacja już księguje go sama',
  'few-months': 'za mało miesięcy',
  'no-contractor': 'konto nie należy do żadnego kontrahenta przyjmującego wydatki',
  'many-contractors': 'to samo konto ma kilku kontrahentów',
  suspense: 'księgowany na kwoty do wyjaśnienia',
};

function kontrahent(row: any): Kontrahent {
  return {
    ...row,
    typy: row.typy?.length ? row.typy : [row.typ ?? 'Kontrahent'],
    alternativeNames: row.alternativeNames ?? [],
    nip: row.nip ?? undefined,
    reguly: sanitizeExpenseRules(row.reguly),
  };
}

/** The contractors, with their rules when the database has the column. */
async function pobierzKontrahentow(jwt: string): Promise<{ kontrahenci: Kontrahent[]; maKolumne: boolean }> {
  try {
    return { kontrahenci: (await pobierz<any>('kontrahenci', `select=${KOLUMNY},reguly&order=nazwa.asc,id.asc`, jwt)).map(kontrahent), maKolumne: true };
  } catch (error) {
    if (!String(error).includes('reguly')) throw error;
    return { kontrahenci: (await pobierz<any>('kontrahenci', `select=${KOLUMNY}&order=nazwa.asc,id.asc`, jwt)).map(kontrahent), maKolumne: false };
  }
}

async function wyslij(sciezka: string, metoda: 'PATCH' | 'POST', tresc: unknown, jwt: string): Promise<Response> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${sciezka}`, {
    method: metoda,
    headers: { ...naglowki(jwt), 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify(tresc),
  });
  if (!res.ok) throw new Error(`${sciezka}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res;
}

/** Adds the proposed rules to one contractor as it is stored now; returns how many were added. */
async function dopiszReguly(propozycje: ExpenseRuleProposal[], jwt: string): Promise<number> {
  const { id, nazwa, kontoKontrahenta } = propozycje[0].contractor;
  const [zapisany] = (await pobierz<any>('kontrahenci', `select=${KOLUMNY},reguly&id=eq.${id}`, jwt)).map((row) => ({ surowe: row.reguly as unknown[], ...kontrahent(row) }));
  if (!zapisany || zapisany.kontoKontrahenta.trim() !== kontoKontrahenta.trim()) {
    console.log(`  „${nazwa}”: zmieniony w międzyczasie — pomijam`);
    return 0;
  }
  const maja = new Set((zapisany.reguly ?? []).map((r: ExpenseRule) => r.account));
  const nowe = propozycje.filter((p) => !maja.has(p.recipient)).map((p) => ruleFromProposal(p, crypto.randomUUID()));
  if (nowe.length === 0) return 0;
  const zwrot = (await (await wyslij(`kontrahenci?id=eq.${id}`, 'PATCH', { reguly: [...(zapisany.surowe ?? []), ...nowe] }, jwt)).json()) as unknown[];
  if (zwrot.length !== 1) throw new Error(`Kontrahent „${nazwa}” (id ${id}): baza nie przyjęła zapisu.`);
  return nowe.length;
}

async function dopiszLiczniki({ contractor, rule, months }: ExpenseRuleSeed, jwt: string): Promise<void> {
  const fp = expenseRuleFingerprint(rule, contractor);
  const zdarzenia = [...months]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, n]) => ({ rule_id: rule.id, fp, month, confirmed: n.confirmed, deviated: n.deviated }));
  await wyslij('rpc/reguly_wydatkow_zdarzenia', 'POST', { p_kontrahent_id: contractor.id, p_zdarzenia: zdarzenia }, jwt);
}

async function main(): Promise<void> {
  const jwt = token();
  const zapis = flaga('zapisz');
  const tylkoAdres = argument('address') ? Number(argument('address')) : null;
  const miesiace = argument('months') ? Number(argument('months')) : null;
  const plikWierszy = argument('wiersze');
  const pomin = new Set((argument('pomin') ?? '').split(',').flatMap((konto) => normalizeRecipientAccount(konto) ?? []));
  // One community's bookings cannot show that another one books the recipient elsewhere.
  if (zapis && tylkoAdres) throw new Error('Zapis tylko dla całego biura — reguła wydatku działa we wszystkich wspólnotach (usuń --address).');

  const { kontrahenci, maKolumne } = await pobierzKontrahentow(jwt);
  if (zapis && !maKolumne) throw new Error(BRAK_SQL);
  const reguly = indexExpenseRules(kontrahenci);
  console.log(zapis ? 'TRYB ZAPISU — reguły i liczniki zostaną zapisane w bazie.\n' : 'Próba na sucho — nic nie jest zapisywane.\n');
  if (!maKolumne) console.log(`${BRAK_SQL} Próba na sucho działa bez tego.\n`);

  const wydatki: ArchivedExpense[] = [];
  const doPliku: unknown[] = [];
  let niezestawione = 0;
  const licznik = await przeczytajKonwersje(
    { jwt, adresy: await pobierzAdresy(jwt), contractors: kontrahenci, miesiace, tylkoAdres },
    ({ konwersja, konwerter, wiersze, miesiac, plikKsiegowy }) => {
      const zaksiegowane = new Zaksiegowane(parseAccountingExpenses(plikKsiegowy));
      const wspolnota = String(konwersja.adres_id ?? konwersja.adres_nazwa ?? '?');
      for (const trn of wiersze) {
        if (trn.transactionType !== 'expense') continue;
        const [wlasny] = parseAccountingExpenses(konwerter.exportToCsv([trn]));
        const konto = trn.matchedContractor?.contractor?.kontoKontrahenta.trim();
        const para = wlasny ? zaksiegowane.dla(wlasny, (b) => !!konto && b.account === konto) : null;
        if (!para) { niezestawione += 1; continue; }
        const tekst = `${trn.normalized?.descBase ?? ''} ${trn.normalized?.descOpt ?? ''}`.trim();
        const wydatek: ArchivedExpense = {
          key: `${wspolnota}|${para.klucz}`,
          month: miesiac,
          community: wspolnota,
          recipient: normalizeRecipientAccount(trn.normalized?.counterpartyAccount),
          account: para.wpis.account,
          automatic: !trn.extracted.holdReason && (trn.matchedContractor?.confidence ?? 0) >= EXPENSE_BOOKING_CONFIDENCE,
          loan: loanPartOf(tekst, Number(para.wpis.amount.replace(/\s/g, '').replace(',', '.'))) !== null,
          hit: plainExpenseRuleHit(trn, reguly),
        };
        wydatki.push(wydatek);
        if (plikWierszy) {
          doPliku.push({ ...wydatek, hit: undefined, bank: konwersja.converter_name, title: trn.normalized?.descBase, name: trn.normalized?.descOpt, amount: para.wpis.amount, matched: konto ?? null, status: trn.status, hold: trn.extracted.holdReason ?? null });
        }
      }
    },
  );
  wypiszLicznik(licznik);
  console.log(`  wydatki zestawione z plikiem księgowym: ${wydatki.length}, bez wiersza w nim: ${niezestawione}\n`);
  if (plikWierszy) fs.writeFileSync(plikWierszy, JSON.stringify(doPliku), { mode: 0o600 });

  const { proposals, without } = proposeExpenseRules(wydatki, kontrahenci);
  const doDodania = proposals.filter((p) => !pomin.has(p.recipient));
  console.log(`── Nowe reguły: ${doDodania.length}`);
  for (const p of doDodania) {
    console.log(
      `   · ${formatRecipientAccount(p.recipient)} → ${p.contractor.nazwa} (${p.contractor.kontoKontrahenta}): ` +
        `${p.count} wydatków w ${p.months.length} mies., wspólnot ${p.communities}, dziś ręcznie ${p.manual}`,
    );
  }

  console.log('\n── Odbiorcy bez propozycji, których aplikacja dziś nie księguje sama');
  for (const reason of Object.keys(POWODY) as NoProposalReason[]) {
    const lista = without.filter((w) => w.reason === reason && w.manual > 0);
    if (lista.length === 0) continue;
    console.log(`   ${POWODY[reason]}: ${lista.length} odbiorców, ${lista.reduce((s, w) => s + w.manual, 0)} wydatków`);
    for (const w of lista.slice(0, 15)) console.log(`     · ${formatRecipientAccount(w.recipient)}: ${w.accounts.join(', ')} — ${w.count} wydatków, dziś ręcznie ${w.manual}`);
    if (lista.length > 15) console.log(`     … i ${lista.length - 15} kolejnych`);
  }

  const seeds = seedExpenseRules(wydatki);
  if (seeds.length > 0) console.log('\n── Liczniki istniejących reguł');
  const liczniki: ExpenseRuleSeed[] = [];
  for (const seed of seeds) {
    const maLicznik = seed.rule.stats?.fingerprint === expenseRuleFingerprint(seed.rule, seed.contractor);
    const potwierdzone = [...seed.months.values()].filter((n) => n.confirmed > 0).length;
    const odchylenia = [...seed.months.values()].reduce((s, n) => s + n.deviated, 0);
    console.log(
      `   · ${expenseRuleLabel(seed.rule)} → ${seed.contractor.nazwa}: potwierdzona w ${potwierdzone} mies.` +
        `${odchylenia ? `, gdzie indziej: ${odchylenia}` : ''}${maLicznik ? ' — ma już licznik, nie ruszam' : ''}`,
    );
    if (!maLicznik) liczniki.push(seed);
  }

  if (!zapis) {
    console.log(`\nDo zapisania po \`--zapisz\`: nowych reguł ${doDodania.length}, liczników ${liczniki.length}.`);
    return;
  }
  const poKontrahencie = new Map<number, ExpenseRuleProposal[]>();
  for (const p of doDodania) poKontrahencie.set(p.contractor.id, [...(poKontrahencie.get(p.contractor.id) ?? []), p]);
  let dodane = 0;
  for (const propozycje of poKontrahencie.values()) dodane += await dopiszReguly(propozycje, jwt);
  for (const seed of liczniki) await dopiszLiczniki(seed, jwt);
  console.log(`\nDodano reguł: ${dodane}; zapisano liczników: ${liczniki.length}.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
