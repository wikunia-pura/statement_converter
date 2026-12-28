/**
 * Turns the judged findings of a booking audit into one printable PDF per employee.
 *
 *   npx tsx scripts/booking-audit-pdf.ts <findings.json>            # only the files on this Mac
 *   npx tsx scripts/booking-audit-pdf.ts <findings.json> --upload   # and into the app: Księgowania → "Kontrola księgowań"
 *
 * The findings are written by hand (or by the daily audit) after reading the raw report of
 * scripts/booking-audit.ts. They hold real payments, so both the JSON and the PDFs stay
 * outside this public repository, in the audit's own folder.
 *
 * `--upload` writes to production, and only there: one object in the bucket
 * `kontrole-ksiegowan` and one row in `ksiegowania_kontrole` per PDF
 * (supabase/ksiegowania-kontrole.sql). The same person and file name sent again replaces
 * the earlier PDF, unless it is already marked done — that one is left alone.
 */
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { KONTROLE_BUCKET } from '../src/shared/ksiegowania-kontrole';
import { SUPABASE_URL, headers, signIn, signOut, type Session } from './booking-audit-session';

interface Payment {
  /** Operation date as on the statement; a range is fine ("2–30.11.2026"). */
  date: string;
  amount: string;
  /** Payer or recipient, and the title when it helps to find the payment. */
  who: string;
  title?: string;
  /** Account it was booked to; null = no account at all. */
  now: string | null;
  /** Account it should go to; left out when that is what has to be checked. */
  target?: string;
}

interface Item {
  title: string;
  /** Community, bank and month: where to look. */
  statement: string;
  payments: Payment[];
  /** Left out when one explanation at the top of the page covers every item. */
  why?: string;
  todo?: string;
}

interface Person {
  name: string;
  /** File name part, e.g. "a-przykladowa". */
  slug: string;
  /** The e-mail they sign in to the app with; needed by `--upload`. */
  email?: string;
  fix: Item[];
  check: Item[];
  tips: string[];
  accounts: Array<{ symbol: string; name: string }>;
}

interface Findings {
  /** Day of the audit (ISO) or a range, used in the file names. */
  day: string;
  period: string;
  /** Replaces the standard "how to use this page" steps when the page is about one single thing. */
  how?: { steps: string[]; note: string };
  /** Replaces the sentence under "Do sprawdzenia". */
  checkLead?: string;
  people: Person[];
}

const HOW: NonNullable<Findings['how']> = {
  steps: [
    'Otwórz w DOM wskazaną wspólnotę i miesiąc.',
    'Znajdź przelew po **dacie i kwocie**.',
    'Zmień konto z kolumny **„Jest”** na konto z ostatniej kolumny.',
    'Odhacz kratkę i przejdź do następnego.',
  ],
  note: 'Coś jest już poprawione? Odhacz i idź dalej. Nie masz pewności? Zapytaj, zanim zmienisz.',
};

const OUT_DIR = path.join(os.homedir(), 'Library', 'Application Support', 'filefunky-audyt', 'pdf');

const esc = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** `**bold**` is the only markup the findings may use; account numbers never break across lines. */
const rich = (text: string): string =>
  esc(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\b\d{3}-\d+\b/g, '<span class="acc">$&</span>');

/** Polish plural: 1 rzecz, 2 rzeczy, 5 rzeczy. */
const plural = (n: number, one: string, few: string, many: string): string =>
  n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;

function itemHtml(item: Item, number: number, kind: 'fix' | 'check'): string {
  const rows = item.payments.map((p) => `
    <tr>
      <td class="tick"><i></i></td>
      <td class="date">${esc(p.date)}</td>
      <td class="amount">${esc(p.amount)} zł</td>
      <td class="who">${esc(p.who)}${p.title ? `<small>${esc(p.title)}</small>` : ''}</td>
      <td class="now">${p.now ? esc(p.now) : 'brak konta'}</td>
      <td class="arrow">→</td>
      <td class="target">${p.target ? esc(p.target) : '<span>sprawdź</span>'}</td>
    </tr>`).join('');
  return `
  <article class="${kind}${item.payments.length > 12 ? ' long' : ''}">
    <h3><span class="no">${number}</span>${esc(item.title)}</h3>
    <p class="where">Wyciąg: <b>${esc(item.statement)}</b></p>
    <table>
      <colgroup><col class="c-tick"><col class="c-date"><col class="c-amount"><col><col class="c-now"><col class="c-arrow"><col class="c-target"></colgroup>
      <thead><tr><th></th><th>Data</th><th class="amount">Kwota</th><th>Kto</th><th>Jest</th><th></th><th>${kind === 'fix' ? 'Ma być' : 'Raczej ma być'}</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    ${item.why ? `<p><span class="label">Dlaczego</span>${rich(item.why)}</p>` : ''}
    ${item.todo ? `<p class="todo"><span class="label">Co zrobić</span>${rich(item.todo)}</p>` : ''}
  </article>`;
}

function pageHtml(person: Person, findings: Findings): string {
  let number = 0;
  const how = findings.how ?? HOW;
  const section = (title: string, lead: string, items: Item[], kind: 'fix' | 'check') =>
    items.length ? `<section><h2 class="${kind}">${title}</h2><p class="lead">${lead}</p>${items.map((i) => itemHtml(i, ++number, kind)).join('')}</section>` : '';
  const tile = (n: number, text: string, kind: string) => `<div class="tile ${kind}"><b>${n}</b><span>${text}</span></div>`;
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>Kontrola księgowań – ${esc(person.name)} – ${esc(findings.period)}</title><style>
  @page { size: A4; margin: 15mm 14mm 16mm; @bottom-left { content: "Kontrola księgowań · ${esc(person.name)}"; font: 8.5pt Inter, "Helvetica Neue", sans-serif; color: #8a90a0; } @bottom-right { content: "strona " counter(page) " z " counter(pages); font: 8.5pt Inter, "Helvetica Neue", sans-serif; color: #8a90a0; } }
  * { box-sizing: border-box; margin: 0; }
  body { font: 10.5pt/1.4 Inter, "Helvetica Neue", Arial, sans-serif; color: #232735; -webkit-print-color-adjust: exact; }
  header { border-bottom: 1.5pt solid #e3e6ee; padding-bottom: 4mm; margin-bottom: 5mm; }
  header p { color: #687086; }
  h1 { font-size: 22pt; line-height: 1.2; margin-bottom: 1mm; }
  .tiles { display: flex; gap: 4mm; margin-bottom: 5mm; }
  .tile { flex: 1; display: flex; align-items: center; gap: 4mm; border: 1pt solid #e3e6ee; border-radius: 3mm; padding: 2mm 4mm; }
  .tile b { font-size: 24pt; line-height: 1; }
  .tile.fix b { color: #a4553f; } .tile.check b { color: #8a6a1f; }
  .how { background: #f5f6fa; border-radius: 3mm; padding: 3mm 5mm; margin-bottom: 4mm; break-inside: avoid; }
  .how h2 { font-size: 12pt; margin: 0 0 1.5mm; }
  .how ol, .tips ol { padding-left: 5mm; } .how li { margin: .6mm 0; } .how p { margin-top: 2mm; color: #535a6e; }
  h2 { font-size: 15pt; margin-top: 4mm; break-after: avoid; }
  .lead { color: #687086; margin-bottom: 3mm; break-after: avoid; }
  article { border: 1pt solid #e3e6ee; border-left: 3pt solid #c98672; border-radius: 2.5mm; padding: 3.2mm 5mm; margin-bottom: 3mm; break-inside: avoid; }
  article.long { break-inside: auto; } tr { break-inside: avoid; }
  article.check { border-left-color: #cdae62; }
  h3 { font-size: 12.5pt; line-height: 1.3; display: flex; align-items: center; gap: 2.5mm; }
  .no { flex: none; width: 6.5mm; height: 6.5mm; border-radius: 50%; background: #eceef4; font-size: 10pt; display: grid; place-items: center; }
  .where { color: #535a6e; margin: 1mm 0 2mm; }
  table { width: 100%; table-layout: fixed; border-collapse: collapse; margin-bottom: 2mm; }
  col.c-tick { width: 7mm; } col.c-date { width: 25mm; } col.c-amount { width: 25mm; } col.c-now { width: 27mm; } col.c-arrow { width: 8mm; } col.c-target { width: 32mm; }
  th { text-align: left; font-size: 8.5pt; font-weight: 500; color: #7a8194; padding: 1mm 1.5mm; }
  td { border-top: .75pt solid #e9ebf2; padding: 1.4mm 1.5mm; vertical-align: top; }
  .tick i { display: block; width: 4mm; height: 4mm; margin-top: .3mm; border: 1pt solid #8d94a6; border-radius: 1mm; }
  .date, .amount, .now, .target { white-space: nowrap; } .amount { text-align: right; font-weight: 600; }
  .who { overflow-wrap: anywhere; } .who small { display: block; font-size: 8.8pt; color: #687086; }
  .now { color: #a4553f; } .arrow { color: #8d94a6; } .target { font-weight: 700; color: #2f7355; } .target span { font-weight: 500; color: #8a6a1f; }
  .acc { white-space: nowrap; }
  article p + p { margin-top: 1.5mm; }
  .label { display: inline-block; min-width: 21mm; font-weight: 600; color: #535a6e; }
  article > p:not(.where) { padding-left: 21mm; text-indent: -21mm; } article > p .label { text-indent: 0; }
  .tips { background: #f2f7f4; border-radius: 3mm; padding: 4mm 5mm; margin-top: 6mm; break-inside: avoid; }
  .tips h2, .accounts h2 { margin: 0 0 1.5mm; font-size: 12.5pt; } .tips li { margin: 1.2mm 0; }
  .accounts { margin-top: 5mm; break-inside: avoid; } .accounts div { columns: 2; column-gap: 8mm; } .accounts p { break-inside: avoid; padding: .6mm 0 .6mm 23mm; text-indent: -23mm; } .accounts b { display: inline-block; min-width: 23mm; text-indent: 0; }
  </style></head><body>
  <header><h1>Kontrola księgowań: ${esc(person.name)}</h1><p>Wyciągi przerobione w okresie: ${esc(findings.period)}</p></header>
  <div class="tiles">
    ${person.fix.length ? tile(person.fix.length, `${plural(person.fix.length, 'rzecz', 'rzeczy', 'rzeczy')} do poprawy`, 'fix') : ''}
    ${person.check.length ? tile(person.check.length, `${plural(person.check.length, 'rzecz', 'rzeczy', 'rzeczy')} do sprawdzenia`, 'check') : ''}
  </div>
  <div class="how"><h2>Jak z tego korzystać</h2><ol>
    ${how.steps.map((step) => `<li>${rich(step)}</li>`).join('')}
  </ol><p>${rich(how.note)}</p></div>
  ${section('Do poprawy', 'Tu wiadomo, jakie konto ma być.', person.fix, 'fix')}
  ${section('Do sprawdzenia', findings.checkLead ?? 'Tu konto może być dobre albo złe. Najpierw sprawdź, potem ewentualnie zmień.', person.check, 'check')}
  ${person.tips.length ? `<div class="tips"><h2>Na przyszłość</h2><ol>${person.tips.map((t) => `<li>${rich(t)}</li>`).join('')}</ol></div>` : ''}
  ${person.accounts.length ? `<div class="accounts"><h2>Konta z tej kartki</h2><div>${person.accounts.map((a) => `<p><b>${esc(a.symbol)}</b> ${esc(a.name)}</p>`).join('')}</div></div>` : ''}
  </body></html>`;
}

/** Chrome for Testing when installed, the everyday Chrome otherwise; always headless, on a throwaway profile. */
function chromeBinary(): string {
  const cache = path.join(os.homedir(), '.cache', 'puppeteer', 'chrome');
  const major = (name: string) => Number(/-(\d+)\./.exec(name)?.[1] ?? 0);
  const versions = fs.existsSync(cache) ? fs.readdirSync(cache).sort((a, b) => major(b) - major(a)) : [];
  const candidates = [
    ...versions.map((v) => path.join(cache, v, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing')),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  const found = candidates.find((file) => fs.existsSync(file));
  if (!found) throw new Error('Nie znaleziono Chrome, nie ma czym zrobić PDF.');
  return found;
}

/** One request to production; throws with what the server said. */
async function send(session: Session, method: string, url: string, body?: BodyInit, extra: Record<string, string> = {}): Promise<Response> {
  const res = await fetch(`${SUPABASE_URL}${url}`, { method, headers: { ...headers(session.jwt), ...extra }, body });
  if (!res.ok) throw new Error(`${method} ${url.split('?')[0]}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res;
}

/** Puts one PDF in the app; says what it did. */
async function upload(session: Session, file: string, person: Person, okres: string): Promise<string> {
  const email = person.email!.trim().toLowerCase();
  const nazwa = path.basename(file);
  const table = '/rest/v1/ksiegowania_kontrole';
  const same = `email=eq.${encodeURIComponent(email)}&nazwa=eq.${encodeURIComponent(nazwa)}`;
  const find = async () =>
    ((await (await send(session, 'GET', `${table}?${same}&select=id,obiekt,zrobione_at`)).json()) as Array<{ id: number; obiekt: string; zrobione_at: string | null }>)[0];
  const old = await find();
  if (old?.zrobione_at) return 'już oznaczony jako zrobiony, zostaje bez zmian';

  const bytes = fs.readFileSync(file);
  const obiekt = `${randomUUID()}.pdf`;
  await send(session, 'POST', `/storage/v1/object/${KONTROLE_BUCKET}/${obiekt}`, new Uint8Array(bytes), { 'Content-Type': 'application/pdf' });
  const drop = (key: string) => send(session, 'DELETE', `/storage/v1/object/${KONTROLE_BUCKET}/${key}`);
  try {
    const row = { email, okres, nazwa, obiekt, rozmiar: bytes.length, dodany_at: new Date().toISOString() };
    const json = { 'Content-Type': 'application/json', Prefer: 'return=representation' };
    const res = old
      ? // `is.null`: marked done in the meantime, it stays as it is.
        await send(session, 'PATCH', `${table}?id=eq.${old.id}&zrobione_at=is.null`, JSON.stringify(row), json)
      : await send(session, 'POST', table, JSON.stringify(row), json);
    if (((await res.json()) as unknown[]).length !== 1) throw new Error('wiersz nie został zapisany (oznaczony lub usunięty w tej chwili)');
  } catch (error) {
    // The file went up but its row did not: it would be a file nobody lists.
    await drop(obiekt).catch(() => undefined);
    throw error;
  }
  if (old) await drop(old.obiekt).catch(() => console.warn(`Stary plik został w chmurze: ${old.obiekt}`));
  return old ? 'podmieniony w aplikacji' : 'dodany do aplikacji';
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const toApp = args.includes('--upload');
  const source = args.find((a) => !a.startsWith('--'));
  if (!source) throw new Error('Podaj plik z ustaleniami: npx tsx scripts/booking-audit-pdf.ts <findings.json> [--upload]');
  const findings = JSON.parse(fs.readFileSync(source, 'utf8')) as Findings;
  const people = findings.people.filter((p) => p.fix.length + p.check.length > 0);
  // Before any work: a PDF without its owner would be on nobody's list.
  const nobody = toApp ? people.filter((p) => !p.email?.includes('@')) : [];
  if (nobody.length) throw new Error(`Brak pola "email" w ustaleniach: ${nobody.map((p) => p.slug).join(', ')}`);

  fs.mkdirSync(OUT_DIR, { recursive: true, mode: 0o700 });
  const chrome = chromeBinary();
  const made: Array<{ person: Person; pdf: string }> = [];
  for (const person of people) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'audyt-pdf-'));
    try {
      const html = path.join(tmp, 'page.html');
      fs.writeFileSync(html, pageHtml(person, findings), { mode: 0o600 });
      const pdf = path.join(OUT_DIR, `kontrola-ksiegowan-${findings.day}-${person.slug}.pdf`);
      execFileSync(chrome, ['--headless', '--disable-gpu', '--no-first-run', `--user-data-dir=${path.join(tmp, 'profile')}`, '--no-pdf-header-footer', `--print-to-pdf=${pdf}`, `file://${html}`], { stdio: 'ignore', timeout: 60_000 });
      fs.chmodSync(pdf, 0o600);
      console.log(pdf);
      made.push({ person, pdf });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  }
  if (!toApp || made.length === 0) return;
  const session = await signIn();
  try {
    for (const { person, pdf } of made) console.log(`${path.basename(pdf)}: ${await upload(session, pdf, person, findings.period)}`);
  } finally {
    await signOut(session);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
