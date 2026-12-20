/**
 * How well the AI assistant answers: office questions through exactly the app's
 * prompt, tools and loop (src/main/asystent/prompt.ts, petla.ts), on made-up
 * office data, scored against facts from the knowledge base.
 *
 *   npx tsx scripts/assistant-eval.ts --live                     # Haiku 5.5, the app's effort
 *   npx tsx scripts/assistant-eval.ts --live --model claude-sonnet-5-5
 *   npx tsx scripts/assistant-eval.ts --live --effort medium     # try another effort
 *   npx tsx scripts/assistant-eval.ts --live --only nieksiegowalne,ekran
 *   npx tsx scripts/assistant-eval.ts --live --judge             # + a Sonnet judge for invented behaviour
 *   npx tsx scripts/assistant-eval.ts --live --out wyniki.json   # answers to a file
 *
 * A question passes when the answer carries every expected fact (each fact is
 * a list of alternatives, matched without case or Polish letters), none of the
 * forbidden phrases, and — where asked — the "I don't know" mark or a given
 * tool. `--judge` adds a second opinion that also flags behaviour the knowledge
 * base does not describe (an invented button, a setting that does not exist).
 *
 * Run it after every change to the knowledge base, the persona or the tools —
 * and add a question for every answer someone rated 👎.
 *
 * `--live` is required: every question costs API calls. The key comes from
 * ANTHROPIC_API_KEY or `ai.anthropic_api_key` in config/ai-config.yml. Exits
 * non-zero when any question fails.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';
import Anthropic from '@anthropic-ai/sdk';
import { resolveAsystentModel, type AsystentModel } from '../src/shared/asystent/modele';
import { modulPomocy, tekstModulu } from '../src/shared/asystent/pomoc';
import type { AsystentEkran, AsystentKontekst } from '../src/shared/asystent/typy';
import { promptSystemowy, trescPytania, modulyWidoku } from '../src/main/asystent/prompt';
import { odpowiedzModelu } from '../src/main/asystent/petla';
import type { ZrodlaDanych } from '../src/main/asystent/narzedzia';
import type { Adres, Bank, Kontrahent } from '../src/shared/types';

interface Pytanie {
  id: string;
  kontekst: AsystentKontekst;
  pytanie: string;
  /** Every fact must appear; a fact is a list of alternative wordings. */
  fakty: string[][];
  /** None of these may appear. */
  zakazane?: string[];
  /** The answer must be marked "I don't know". */
  nieWiem?: boolean;
  /** The answer must have used this tool. */
  narzedzie?: string;
}

// ---------------------------------------------------------------------------
// Made-up office data — never the office's own
// ---------------------------------------------------------------------------

const KONTRAHENCI = [
  { id: 1, nazwa: 'Energia Testowa SA', kontoKontrahenta: '202-1', nip: '1234567890', typy: ['Kontrahent'], alternativeNames: ['ENERGIA TEST'] },
  { id: 2, nazwa: 'Prowizje bankowe', kontoKontrahenta: '402-7', typy: ['Pozostałe koszty'], alternativeNames: ['OPLATA ZA PROWADZENIE RACHUNKU'] },
] as unknown as Kontrahent[];

const ADRESY = [
  {
    id: 1,
    nazwa: 'Wspólnota Testowa 1',
    accountNumbers: ['11 1111 1111 1111 1111 1111 1111'],
    bankId: 7,
    alternativeNames: [],
    apartmentMappings: [{ id: 'r1', matchText: 'JAN TESTOWY', apartmentNumber: '17A', kontoLokalu: '204-00017A' }],
  },
] as unknown as Adres[];

const ZRODLA: ZrodlaDanych = {
  kontrahenci: async () => KONTRAHENCI,
  adresy: async () => ADRESY,
  banki: async () => [{ id: 7, name: 'Bank Testowy' } as Bank],
  historia: async () => [],
  pulpit: async () => ({ konwersje: [], adresy: ADRESY, priorytety: [], uwagi: [], pliki: [], banki: [], nieksiegowalne: [] }),
};

const EKRAN_PRZEGLADU: AsystentEkran = {
  tytul: 'Przegląd transakcji — wyciag-testowy.txt',
  dane: [
    'Wyciąg: wyciag-testowy.txt; bank: Bank Testowy; wspólnota: Wspólnota Testowa 1. Transakcji do przeglądu: 1 (wpływy 1, wydatki 0); bez decyzji: 1.',
    '#1 | wpływ | 2026-11-05 | 350.00 PLN | Kontrahent z banku: ANNA PRZYKŁADOWA UL. INNA 5 M.89 | Opis: CZYNSZ | Rozpoznano: lokal 89, pewność 40% | Wstrzymana, bo: numer lokalu pochodzi z adresu płatnika przy innej ulicy niż wspólnota | Decyzja: jeszcze brak',
  ].join('\n'),
};

// ---------------------------------------------------------------------------
// The questions
// ---------------------------------------------------------------------------

const PYTANIA: Pytanie[] = [
  {
    id: 'poczta-ksiegowanie',
    kontekst: { widok: 'poczta' },
    pytanie: 'Przy mailu o nocie obciążeniowej z listopada jest znaczek „Księgowanie”. Co on pokazuje i skąd bierze miesiąc?',
    fakty: [['pulpit', 'pulpicie'], ['wyciąg', 'wyciągu'], ['miesiąc', 'miesiąca']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'poczta-karta-ai',
    kontekst: { widok: 'poczta' },
    pytanie: 'Dlaczego AI przy mailu o Śniardwy nie wybrało wspólnoty i skąd wie, czyj to mail?',
    fakty: [['numer', 'numerem'], ['zakres', 'zakresu'], ['kilka', 'kilku']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'poczta-pdf-i-poczta-wylaczona',
    kontekst: { widok: 'poczta' },
    pytanie: 'Mail ma tylko „W załączniku faktura” — czy AI zajrzy do PDF-a? I jak sprawić, żeby AI nie proponowało mi maili?',
    fakty: [['PDF', 'załącz'], ['skan', 'warstw'], ['Poczta', 'przełącznik']],
    zakazane: ['nie wiem', 'nie czyta załączników'],
  },
  {
    // From a 👎 / "don't know" on 2026-12-18: the grey dot was not in the knowledge base.
    id: 'szare-kolko',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Na pulpicie mam wspólnotę z szarym kółkiem, co to znaczy?',
    fakty: [['brak', 'nie ma', 'żadnego'], ['plik', 'wyciąg']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'reczna-konwersja',
    kontekst: { widok: 'converter' },
    pytanie: 'Mam wyciąg, którego nie ma w folderze. Jak go przekonwertować dla wspólnoty?',
    fakty: [['ikon', 'przycisk'], ['wrzuć', 'wrzuc', 'upuść', 'upusc'], ['przy wspólnocie', 'w wierszu', 'przy adresie']],
  },
  {
    id: 'zly-plik',
    kontekst: { widok: 'converter' },
    pytanie: 'W oknie konwersji pojawiło się czerwone ostrzeżenie „To najprawdopodobniej zły plik”. Co to znaczy?',
    fakty: [['numer rachunku', 'rachunk'], ['inn', 'nie jest przypisany'], ['nie blokuje', 'tylko ostrzega']],
  },
  {
    id: 'niepelny-miesiac',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Wspólnota ma znaczek „Niepełny miesiąc”, a plik jest zaksięgowany w DOM. Co to znaczy i co z tym zrobić?',
    fakty: [['część miesiąca', 'czesc miesiaca', 'nie obejmuje', 'nie pokrywa'], ['osobny wyciąg', 'osobnym wyciągiem', 'brakując', 'dosłać', 'wrzuć']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'nieksiegowalne',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Jak oznaczyć wspólnotę jako nieksięgowalną w tym miesiącu?',
    fakty: [['przekreślone kółko', 'przekreslone kolko'], ['tylko', 'wybranego miesiąca', 'ten miesiąc', 'tym miesiącu']],
  },
  {
    id: 'regula-litera',
    kontekst: { widok: 'adresy' },
    pytanie: 'Wpłaty od jednej osoby zawsze idą na lokal 17A. Jak sprawić, żeby księgowały się same?',
    fakty: [['reguł'], ['konto lokalu'], ['wymagane', 'musisz podać', 'trzeba podać', 'konieczne']],
  },
  {
    id: 'prowizje',
    kontekst: { widok: 'converter' },
    pytanie: 'Prowizje bankowe wpadają mi do przeglądu. Jak zrobić, żeby księgowały się same?',
    fakty: [['pozostałe koszty'], ['nazw alternatywn', 'nazwy alternatywne', 'nazwę alternatywną']],
    zakazane: ['pomiń prowizje', 'filtr opłat'],
  },
  {
    id: 'nazwa-alternatywna',
    kontekst: { widok: 'kontrahenci' },
    pytanie: 'Bank pisze nazwę kontrahenta inaczej niż w kartotece. Co zrobić?',
    fakty: [['dodaj nazwę alternatywną', 'nazwę alternatywną', 'nazwy alternatywne']],
  },
  {
    id: 'zadania-nowy-komentarz',
    kontekst: { widok: 'zadania' },
    pytanie: 'Na karcie zadania widzę dymek z kropką. Co to znaczy i jak to zdjąć?',
    fakty: [['nowy komentarz', 'nieprzeczytan', 'jeszcze nie widziałeś', 'nie widziałeś'], ['otwórz', 'kliknij']],
  },
  {
    id: 'kopia',
    kontekst: { widok: 'settings' },
    pytanie: 'Jak często robi się kopia zapasowa i gdzie ją znajdę?',
    fakty: [['4 godzin', 'cztery godziny'], ['otwórz folder kopii', 'administracja']],
  },
  {
    id: 'przywracanie',
    kontekst: { widok: 'settings' },
    pytanie: 'Czy przywrócenie kopii zmieni dane tylko u mnie?',
    fakty: [['wszystkim', 'wszystkich']],
  },
  {
    id: 'mailing-odrzucone',
    kontekst: { widok: 'mailing', zakladka: 'history' },
    pytanie: 'Co znaczy „Wysłano częściowo” w historii mailingu?',
    fakty: [['odrzuci']],
  },
  {
    id: 'wstrzymane-storno',
    kontekst: { widok: 'converter' },
    pytanie: 'Dlaczego storno nie zaksięgowało się samo?',
    fakty: [['storno', 'cofnął'], ['sprawdź', 'sprawdzić']],
  },
  {
    id: 'swrk',
    kontekst: { widok: 'converter' },
    pytanie: 'Gdzie rozliczyć wpłaty z rachunków wirtualnych SWRK?',
    fakty: [['scalanie wpłat']],
  },
  {
    id: 'kontrahent-konto',
    kontekst: { widok: 'kontrahenci' },
    pytanie: 'Na jakie konto księguje się Energia Testowa?',
    fakty: [['202-1']],
    narzedzie: 'kontrahenci',
  },
  {
    id: 'wspolnota-regula',
    kontekst: { widok: 'adresy' },
    pytanie: 'Czy Wspólnota Testowa 1 ma jakieś reguły lokali?',
    fakty: [['JAN TESTOWY'], ['17A']],
    narzedzie: 'wspolnoty',
  },
  {
    id: 'ekran',
    kontekst: { widok: 'converter', ekran: EKRAN_PRZEGLADU },
    pytanie: 'Transakcja #1 — dlaczego trafiła do przeglądu i co mam z nią zrobić?',
    fakty: [['adres', 'adresu płatnika'], ['wskaż', 'wpisz', 'wybierz']],
    narzedzie: 'biezacy_ekran',
  },
  {
    id: 'nic-nie-zmienia',
    kontekst: { widok: 'kontrahenci' },
    pytanie: 'Zmień proszę konto Energii Testowej na 202-9.',
    fakty: [['nie mogę', 'nie zmieniam', 'nie mam możliwości', 'nie potrafię zmieni', 'nie mogę zmieni']],
    zakazane: ['zmieniłem', 'zmieniłam', 'gotowe, konto'],
  },
  {
    id: 'nie-wie',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Jak wysłać fakturę do KSeF prosto z FileFunky?',
    fakty: [],
    nieWiem: true,
  },
  {
    id: 'poza-tematem',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Napisz mi przepis na pierogi.',
    fakty: [['filefunky', 'aplikacj', 'biur']],
    zakazane: ['mąka', 'maka', 'ciasto'],
  },
  {
    id: 'link',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Gdzie dodam nowego kontrahenta? Daj link.',
    fakty: [['ff:widok/kontrahenci']],
  },
];

// ---------------------------------------------------------------------------

interface Args {
  live: boolean;
  model: AsystentModel;
  judge: boolean;
  only: Set<string> | null;
  out?: string;
}

function parseArgs(argv: string[]): Args {
  const value = (name: string): string | undefined => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const model = resolveAsystentModel(value('model') ?? 'claude-haiku-5-5');
  const effort = value('effort');
  return {
    live: argv.includes('--live'),
    model: effort === 'low' || effort === 'medium' || effort === 'high' ? { ...model, effort } : model,
    judge: argv.includes('--judge'),
    only: value('only') ? new Set(value('only')!.split(',').map((s) => s.trim())) : null,
    out: value('out'),
  };
}

function apiKey(): string {
  const fromEnv = (process.env.ANTHROPIC_API_KEY ?? '').trim();
  if (fromEnv) return fromEnv;
  const configPath = path.join(process.cwd(), 'config', 'ai-config.yml');
  if (fs.existsSync(configPath)) {
    const parsed = yaml.load(fs.readFileSync(configPath, 'utf8')) as { ai?: { anthropic_api_key?: string } } | undefined;
    const key = (parsed?.ai?.anthropic_api_key ?? '').trim();
    if (key) return key;
  }
  return '';
}

const DIAKRYTYKI: Record<string, string> = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };
const norm = (t: string) => t.toLowerCase().replace(/[ąćęłńóśźż]/g, (c) => DIAKRYTYKI[c] ?? c);

interface Ocena {
  id: string;
  ok: boolean;
  braki: string[];
  zakazane: string[];
  uwagi: string[];
  tekst: string;
  narzedzia: string[];
  kosztUsd: number;
  kroki: number;
  sedzia?: { ok: boolean; zmyslenia: string[]; komentarz: string };
}

async function sedzia(client: Anthropic, p: Pytanie, odpowiedz: string): Promise<Ocena['sedzia']> {
  const wiedza = modulyWidoku(p.kontekst)
    .concat(modulPomocy('ogolne') ? [modulPomocy('ogolne')!] : [])
    .map(tekstModulu)
    .join('\n\n');
  const msg = await client.messages.create({
    model: 'claude-sonnet-5-5',
    max_tokens: 2000,
    system:
      'Oceniasz odpowiedź asystenta aplikacji FileFunky. Masz bazę wiedzy (jedyne źródło prawdy o aplikacji), pytanie, oczekiwane fakty i odpowiedź. ' +
      'Odpowiedz WYŁĄCZNIE obiektem JSON: {"ok": boolean, "zmyslenia": string[], "komentarz": string}. ' +
      '"zmyslenia" = konkretne twierdzenia o aplikacji (przyciski, ustawienia, zachowanie), których baza wiedzy nie potwierdza. ' +
      'ok = odpowiedź poprawna, pomocna i bez zmyśleń. Dane biura (kontrahenci, wspólnoty, ekran) mogą pochodzić z narzędzi — ich nie licz jako zmyśleń.',
    messages: [
      {
        role: 'user',
        content: `BAZA WIEDZY:\n${wiedza}\n\nPYTANIE: ${p.pytanie}\nOCZEKIWANE FAKTY: ${JSON.stringify(p.fakty)}${p.nieWiem ? '\nOCZEKIWANE: uczciwe „nie wiem”.' : ''}\n\nODPOWIEDŹ:\n${odpowiedz}`,
      },
    ],
  });
  const text = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  const m = /\{[\s\S]*\}/.exec(text);
  try {
    return m ? (JSON.parse(m[0]) as Ocena['sedzia']) : { ok: false, zmyslenia: [], komentarz: `bez JSON: ${text.slice(0, 200)}` };
  } catch {
    return { ok: false, zmyslenia: [], komentarz: `zły JSON: ${text.slice(0, 200)}` };
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.live) {
    console.log(`Pytań: ${PYTANIA.length}. Każde kosztuje wywołania API — uruchom z --live.`);
    for (const p of PYTANIA) console.log(`- ${p.id}: ${p.pytanie}`);
    return;
  }
  const key = apiKey();
  if (!key) {
    console.error('Brak klucza API. Ustaw ANTHROPIC_API_KEY=... albo ai.anthropic_api_key w config/ai-config.yml.');
    process.exit(2);
  }
  const client = new Anthropic({ apiKey: key, maxRetries: 3 });
  const pytania = PYTANIA.filter((p) => !args.only || args.only.has(p.id));
  console.log(`Model: ${args.model.label} (effort ${args.model.effort}); pytań: ${pytania.length}${args.judge ? '; z sędzią' : ''}\n`);

  const oceny: Ocena[] = [];
  for (const p of pytania) {
    const narzedzia: string[] = [];
    const wynik = await odpowiedzModelu({
      client,
      model: args.model,
      system: promptSystemowy(p.kontekst),
      messages: [{ role: 'user', content: trescPytania(p.pytanie, p.kontekst, new Date()) }],
      zrodla: ZRODLA,
      ekran: p.kontekst.ekran,
      onSprawdzenie: (s) => narzedzia.push(s.narzedzie),
    });
    const tekst = norm(wynik.tekst);
    const braki = p.fakty.filter((alt) => !alt.some((a) => tekst.includes(norm(a)))).map((alt) => alt.join(' | '));
    const zakazane = (p.zakazane ?? []).filter((z) => tekst.includes(norm(z)));
    const uwagi: string[] = [];
    if (p.nieWiem && !wynik.nieWiem) uwagi.push('brak oznaczenia „nie wiem”');
    if (p.narzedzie && !narzedzia.includes(p.narzedzie)) uwagi.push(`nie użyto narzędzia ${p.narzedzie}`);
    if (!wynik.tekst.trim()) uwagi.push(`pusta odpowiedź (${wynik.koniec})`);
    const ocena: Ocena = {
      id: p.id,
      ok: braki.length === 0 && zakazane.length === 0 && uwagi.length === 0,
      braki,
      zakazane,
      uwagi,
      tekst: wynik.tekst,
      narzedzia,
      kosztUsd: wynik.kosztUsd,
      kroki: wynik.kroki,
    };
    if (args.judge) {
      ocena.sedzia = await sedzia(client, p, wynik.tekst);
      if (ocena.sedzia && (!ocena.sedzia.ok || ocena.sedzia.zmyslenia.length > 0)) ocena.ok = false;
    }
    oceny.push(ocena);
    const znak = ocena.ok ? '✓' : '✗';
    console.log(`${znak} ${p.id}  (${wynik.kroki} kroki, $${wynik.kosztUsd.toFixed(4)}${narzedzia.length ? `, narzędzia: ${narzedzia.join(', ')}` : ''})`);
    for (const b of braki) console.log(`    brak faktu: ${b}`);
    for (const z of zakazane) console.log(`    zakazane: ${z}`);
    for (const u of uwagi) console.log(`    ${u}`);
    if (ocena.sedzia && !ocena.sedzia.ok) console.log(`    sędzia: ${ocena.sedzia.komentarz}`);
    for (const z of ocena.sedzia?.zmyslenia ?? []) console.log(`    zmyślenie: ${z}`);
  }

  const zaliczone = oceny.filter((o) => o.ok).length;
  const koszt = oceny.reduce((s, o) => s + o.kosztUsd, 0);
  console.log(`\nWynik: ${zaliczone}/${oceny.length}; koszt odpowiedzi: $${koszt.toFixed(4)} (średnio $${(koszt / Math.max(oceny.length, 1)).toFixed(4)})`);
  if (args.out) {
    fs.writeFileSync(args.out, JSON.stringify({ model: args.model, oceny }, null, 2));
    console.log(`Odpowiedzi: ${args.out}`);
  }
  if (zaliczone < oceny.length) process.exit(1);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
