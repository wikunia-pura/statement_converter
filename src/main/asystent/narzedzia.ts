/**
 * What the assistant may look at in the app, as tools the model calls.
 *
 * READ ONLY, every one of them: the assistant explains and points the way, it
 * never changes data (Wiktor's decision). A tool returns compact plain text —
 * just enough to answer, capped in rows — and the model gets it only when it
 * asks, so a question about how a button works sends none of the office's data.
 *
 * Each call also yields a line for the person ("Sprawdziłem: kontrahenci —
 * „ENERGA”"), shown under the answer, so it is always visible what the answer
 * is based on.
 */

import type Anthropic from '@anthropic-ai/sdk';
import log from 'electron-log';
import { POMOC, modulPomocy, szukajWPomocy, tekstModulu } from '../../shared/asystent/pomoc';
import type { AsystentEkran, AsystentSprawdzenie } from '../../shared/asystent/typy';
import type {
  Adres,
  AppUser,
  Bank,
  ConversionHistory,
  Kontrahent,
  KsiegowaniePrzypisanie,
  Zadanie,
  ZadanieKomentarz,
} from '../../shared/types';
import { personLabel } from '../../shared/app-users';
import { imageMimeType, isImageAttachment, numerZadania, numerZFrazy, pasujeDoSzukania } from '../../shared/zadania';
import {
  attributeToStatementMonths,
  currentMonthKey,
  groupByAddress,
  toBookingRows,
  type AddressBookingGroup,
} from '../../shared/bookings';
import { opisNakladania } from '../../shared/asystent/ekran-pulpitu';
import { mappingPhrases, mappingTargets } from '../../shared/apartment-mapping';
import { dzienIGodzinaLokalna, dzienLokalny, pasuje, s } from './narzedziaWspolne';
import { NARZEDZIA_MODULOW, wykonajNarzedzieModulu, type ZrodlaModulow } from './narzedziaModuly';

/** The reads the tools need — the DatabaseService's, injected so a test can fake them. */
export interface ZrodlaDanych extends ZrodlaModulow {
  kontrahenci(): Promise<Kontrahent[]>;
  adresy(): Promise<Adres[]>;
  banki(): Promise<Bank[]>;
  historia(): Promise<ConversionHistory[]>;
  pulpit(): Promise<PulpitDane>;
  zadania(): Promise<Zadanie[]>;
  komentarzeZadania(zadanieId: number): Promise<ZadanieKomentarz[]>;
  uzytkownicy(): Promise<AppUser[]>;
  /** The bytes of a task attachment, by its storage key. */
  zalacznikZadania(sciezka: string): Promise<Buffer>;
}

/** What the Pulpit is built from — the same reads as the view. */
export interface PulpitDane {
  konwersje: ConversionHistory[];
  adresy: Adres[];
  priorytety: Parameters<typeof groupByAddress>[3];
  uwagi: Parameters<typeof groupByAddress>[4];
  pliki: Parameters<typeof groupByAddress>[5];
  banki: Bank[];
  nieksiegowalne: Parameters<typeof groupByAddress>[7];
  /** Who books which community in which month (the Pulpit's „przypisanie”). */
  przypisania: KsiegowaniePrzypisanie[];
}

export interface WynikNarzedzia {
  tresc: string;
  sprawdzenie: AsystentSprawdzenie | null;
  /** `oznacz_brak_wiedzy`: the answer is an "I don't know". */
  nieWiem?: boolean;
  /** Files the model should look at next to the text (task attachments): pictures and PDFs. */
  pliki?: PlikDlaModelu[];
}

/** A file handed to the model inside a tool result. */
export interface PlikDlaModelu {
  /** Says what it is — put in front of the file, so the model knows which task it came from. */
  opis: string;
  rodzaj: 'obraz' | 'pdf';
  mime: string;
  /** base64 */
  dane: string;
}

const MAX_WIERSZY = 15;

export { dzienIGodzinaLokalna, dzienLokalny };

// ---------------------------------------------------------------------------
// Definitions, as the API takes them
// ---------------------------------------------------------------------------

export const NARZEDZIA: Anthropic.Tool[] = [
  {
    name: 'czytaj_pomoc',
    description:
      'Czyta moduł bazy wiedzy FileFunky (jak działa dana część aplikacji) — cały albo jedną jego sekcję. Użyj, gdy pytanie dotyczy modułu innego niż ten już podany w instrukcji i fragmenty dobrane do pytania nie wystarczają. Id modułów i sekcji są w spisie treści.',
    input_schema: {
      type: 'object',
      properties: {
        modul: { type: 'string', enum: POMOC.map((m) => m.id), description: 'Id modułu ze spisu treści.' },
        sekcja: { type: 'string', description: 'Opcjonalnie tytuł (ze spisu treści) albo id jednej sekcji tego modułu; bez niej dostajesz cały moduł.' },
      },
      required: ['modul'],
      additionalProperties: false,
    },
  },
  {
    name: 'szukaj_w_pomocy',
    description:
      'Szuka fragmentów bazy wiedzy po słowach (bez AI). Zwraca najlepiej pasujące sekcje z różnych modułów. Użyj, gdy nie wiesz, w którym module jest odpowiedź.',
    input_schema: {
      type: 'object',
      properties: { fraza: { type: 'string', description: 'Kilka słów kluczowych po polsku.' } },
      required: ['fraza'],
      additionalProperties: false,
    },
  },
  {
    name: 'kontrahenci',
    description:
      'Szuka kontrahentów w słowniku Kontrahenci (nazwa, nazwy alternatywne, numer konta, NIP) i zwraca ich typy i dane. Tylko odczyt. Użyj, gdy pytanie dotyczy konkretnego kontrahenta.',
    input_schema: {
      type: 'object',
      properties: { fraza: { type: 'string', description: 'Fragment nazwy, numeru konta albo NIP.' } },
      required: ['fraza'],
      additionalProperties: false,
    },
  },
  {
    name: 'wspolnoty',
    description:
      'Szuka wspólnot w Adresach (nazwa, nazwy alternatywne, numer konta) i zwraca ich konta, bank i reguły lokali (frazy płatników przypisane do lokali). Tylko odczyt. Użyj, gdy pytanie dotyczy konkretnej wspólnoty albo reguły lokalu.',
    input_schema: {
      type: 'object',
      properties: { fraza: { type: 'string', description: 'Fragment nazwy wspólnoty albo numeru konta.' } },
      required: ['fraza'],
      additionalProperties: false,
    },
  },
  {
    name: 'pulpit',
    description:
      'Stan księgowań z Pulpitu dla miesiąca: które wspólnoty są zaksięgowane, które czekają, które mają błędy, „niepełny miesiąc”, priorytety, oznaczenia „nieksięgowalna”, kto księguje którą wspólnotę. Tylko odczyt. Użyj przy pytaniach o stan pracy w danym miesiącu albo o konkretną wspólnotę na Pulpicie.',
    input_schema: {
      type: 'object',
      properties: {
        miesiac: { type: 'string', description: 'Miesiąc w formacie RRRR-MM; domyślnie bieżący.' },
        wspolnota: { type: 'string', description: 'Opcjonalnie fragment nazwy wspólnoty, żeby zawęzić listę. Przy 1–3 wspólnotach zwraca też treść otwartych uwag i notatkę priorytetu.' },
        ksiegujacy: { type: 'string', description: 'Opcjonalnie fragment adresu e-mail albo imienia osoby, której przypisano wspólnoty w tym miesiącu („kto księguje”, „co ma Anna”).' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'historia_konwersji',
    description:
      'Ostatnie konwersje z widoku Historia (data, plik, bank, wspólnota, status, komunikat błędu). Tylko odczyt. Użyj, gdy pytanie dotyczy konkretnej konwersji albo błędu, który się pojawił.',
    input_schema: {
      type: 'object',
      properties: {
        fraza: { type: 'string', description: 'Opcjonalnie fragment nazwy pliku, banku albo wspólnoty.' },
        dni: { type: 'number', description: 'Z ilu ostatnich dni; domyślnie 30.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'zadania',
    description:
      'Zadania z tablicy Zadania (numer, tytuł, opis, status, priorytet, termin, osoba przypisana, załączniki, komentarze). Tylko odczyt. Użyj, gdy pytanie dotyczy konkretnego zadania, wpisu na tablicy, czyichś zadań albo terminów. Przy kilku pasujących zadaniach zwraca opisy i komentarze (zawęź frazę); gdy zadań jest 1–3, czyta też załączniki: zdjęcia i PDF-y widzi, pliki tekstowe czyta.',
    input_schema: {
      type: 'object',
      properties: {
        fraza: { type: 'string', description: 'Opcjonalnie numer zadania („#12”) albo fragment tytułu lub opisu.' },
        status: { type: 'string', enum: ['todo', 'in_progress', 'done'], description: 'Opcjonalnie kolumna tablicy.' },
        przypisany: { type: 'string', description: 'Opcjonalnie fragment imienia, nazwiska albo adresu osoby przypisanej.' },
      },
      additionalProperties: false,
    },
  },
  ...NARZEDZIA_MODULOW,
  {
    name: 'biezacy_ekran',
    description:
      'Dane z ekranu, który użytkownik ma teraz otwarty: przegląd transakcji z wyciągu (wstrzymane wpłaty i powody), Pulpit (miesiąc, włączone filtry i wspólnoty na liście), otwarte zebranie (wersja, zakładka, gotowość dokumentów), tablica Zadań (filtry i karty), Kalendarz (miesiąc, filtry i spotkania), otwarty pozew sądowy (status, wyliczenie i co blokuje dokument), lista Adresów (braki informacji) albo lista/otwarte Sprawozdanie. Użyj, gdy pytanie dotyczy „tej” transakcji, „tego” wyciągu, „tej listy”, „tego zebrania”, „tych zadań”, „tego miesiąca”, „tego pozwu” albo tego, co użytkownik widzi.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'oznacz_brak_wiedzy',
    description:
      'Wywołaj, gdy baza wiedzy ani dane z narzędzi nie odpowiadają na pytanie i musisz powiedzieć, że nie wiesz. Oznacza odpowiedź do uzupełnienia bazy wiedzy. Potem napisz użytkownikowi, że nie wiesz i do kogo się zwrócić.',
    input_schema: {
      type: 'object',
      properties: { powod: { type: 'string', description: 'Czego brakuje w bazie wiedzy, jednym zdaniem.' } },
      required: ['powod'],
      additionalProperties: false,
    },
  },
];

// ---------------------------------------------------------------------------
// The tools
// ---------------------------------------------------------------------------

function czytajPomoc(input: Record<string, unknown>): WynikNarzedzia {
  const modul = modulPomocy(s(input.modul));
  if (!modul) return { tresc: `Nie ma modułu „${s(input.modul)}”. Dostępne: ${POMOC.map((m) => m.id).join(', ')}.`, sprawdzenie: null };
  const idSekcji = s(input.sekcja);
  if (idSekcji) {
    const sekcja = modul.sekcje.find((x) => x.id === idSekcji || x.tytul.toLowerCase() === idSekcji.toLowerCase());
    if (!sekcja) {
      // A catalogue's sections are not in the contents: search it rather than read it whole.
      const wskazowka = modul.katalog
        ? 'To katalog — wyszukaj w nim narzędziem szukaj_w_pomocy zamiast czytać go w całości.'
        : `Są: ${modul.sekcje.map((x) => x.tytul).join('; ')}.`;
      return { tresc: `Moduł „${modul.id}” nie ma sekcji „${idSekcji}”. ${wskazowka}`, sprawdzenie: null };
    }
    return { tresc: `## ${sekcja.tytul} [${modul.id}#${sekcja.id}]\n${sekcja.tresc}`, sprawdzenie: null };
  }
  return { tresc: tekstModulu(modul), sprawdzenie: null };
}

function szukajPomocy(input: Record<string, unknown>): WynikNarzedzia {
  const wyniki = szukajWPomocy(s(input.fraza), 6);
  if (wyniki.length === 0) return { tresc: 'Brak pasujących sekcji.', sprawdzenie: null };
  return {
    tresc: wyniki.map((w) => `- [${w.modulId}#${w.sekcjaId}] ${w.modulTytul} → ${w.sekcjaTytul}: ${w.fragment}`).join('\n'),
    sprawdzenie: null,
  };
}

async function kontrahenci(input: Record<string, unknown>, z: ZrodlaDanych): Promise<WynikNarzedzia> {
  const fraza = s(input.fraza);
  const sprawdzenie = { narzedzie: 'kontrahenci', opis: `Kontrahenci: „${fraza}”` };
  if (!fraza) return { tresc: 'Podaj frazę.', sprawdzenie: null };
  const lista = (await z.kontrahenci()).filter((k) =>
    pasuje(fraza, k.nazwa, (k.alternativeNames ?? []).join(' '), k.kontoKontrahenta, k.nip),
  );
  if (lista.length === 0) return { tresc: `Brak kontrahenta pasującego do „${fraza}” w słowniku Kontrahenci.`, sprawdzenie };
  const wiersze = lista.slice(0, MAX_WIERSZY).map((k) =>
    [
      `- ${k.nazwa}`,
      k.nieaktywny ? 'NIEAKTYWNY — nie bierze udziału w dopasowaniach i nie ma go na listach wyboru' : null,
      `typy: ${(k.typy ?? []).join(', ') || 'Kontrahent'}`,
      k.kontoKontrahenta ? `konto: ${k.kontoKontrahenta}` : 'konto: brak',
      k.nip ? `NIP: ${k.nip}` : null,
      k.alternativeNames?.length ? `nazwy alternatywne: ${k.alternativeNames.join('; ')}` : null,
    ]
      .filter(Boolean)
      .join(' | '),
  );
  const reszta = lista.length > MAX_WIERSZY ? `\n…i ${lista.length - MAX_WIERSZY} więcej — zawęź frazę.` : '';
  return { tresc: wiersze.join('\n') + reszta, sprawdzenie };
}

async function wspolnoty(input: Record<string, unknown>, z: ZrodlaDanych): Promise<WynikNarzedzia> {
  const fraza = s(input.fraza);
  const sprawdzenie = { narzedzie: 'wspolnoty', opis: `Adresy: „${fraza}”` };
  if (!fraza) return { tresc: 'Podaj frazę.', sprawdzenie: null };
  const [adresy, banki] = await Promise.all([z.adresy(), z.banki()]);
  const lista = adresy.filter((a) =>
    pasuje(fraza, a.nazwa, (a.alternativeNames ?? []).join(' '), (a.accountNumbers ?? []).join(' ')),
  );
  if (lista.length === 0) return { tresc: `Brak wspólnoty pasującej do „${fraza}” w Adresach.`, sprawdzenie };
  const bankName = (id: number | null | undefined) => (id != null ? banki.find((b) => b.id === id)?.name ?? null : null);
  const opis = lista.slice(0, 5).map((a) => {
    const reguly = (a.apartmentMappings ?? []).map((m) => {
      const cele = mappingTargets(m)
        .map((t) => `lokal ${t.apartmentNumber}${t.kontoLokalu ? ` (konto ${t.kontoLokalu})` : ''}`)
        .join(' albo ');
      const rozpoznany = m.recognizedApartment ? `, tylko gdy odczytano lokal ${m.recognizedApartment}` : '';
      return `  - frazy: ${mappingPhrases(m)
        .map((p) => `„${p}”`)
        .join(', ')} → ${cele}${rozpoznany}${m.note ? ` (notatka: ${m.note})` : ''}`;
    });
    return [
      `- ${a.nazwa}${a.alternativeNames?.length ? ` (inne nazwy: ${a.alternativeNames.join('; ')})` : ''}`,
      `  bank: ${bankName(a.bankId) ?? 'nie przypisano (wspólnota dostępna dla każdego banku)'}`,
      `  konta: ${(a.accountNumbers ?? []).join(', ') || 'brak'}`,
      reguly.length ? `  reguły lokali (${reguly.length}):\n${reguly.join('\n')}` : '  reguły lokali: brak',
    ].join('\n');
  });
  const reszta = lista.length > 5 ? `\n…i ${lista.length - 5} więcej — zawęź frazę.` : '';
  return { tresc: opis.join('\n') + reszta, sprawdzenie };
}

const STAN: Record<string, string> = {
  missing: 'brak konwersji w tym miesiącu',
  todo: 'pliki wygenerowane, czekają na zaksięgowanie w DOM',
  partial: 'część plików zaksięgowana w DOM',
  done: 'zaksięgowane',
};

function opisGrupy(g: AddressBookingGroup, przypisani: string[], szczegoly: boolean): string {
  const czesci = [
    g.nieksiegowalne ? 'oznaczona jako nieksięgowalna w tym miesiącu' : STAN[g.state] ?? g.state,
    g.partial ? 'NIEPEŁNY MIESIĄC (pliki nie pokrywają całego miesiąca)' : null,
    g.overlaps.length
      ? `NAKŁADAJĄCE SIĘ WYCIĄGI jednego konta (możliwe podwójne księgowanie): ${opisNakladania(g.overlaps)}`
      : null,
    g.generated ? `plików księgowych: ${g.generated}, zaksięgowanych w DOM: ${g.booked}` : null,
    g.errors ? `błędów: ${g.errors}` : null,
    g.ready ? `wyciągów gotowych do konwersji: ${g.ready}` : null,
    g.noPdf ? `bez PDF: ${g.noPdf}` : null,
    g.priorityRank ? `priorytet nr ${g.priorityRank}` : null,
    przypisani.length ? `księguje: ${przypisani.join(', ')}` : null,
    g.openUwagi ? `otwartych uwag: ${g.openUwagi}` : null,
    g.lastBookingEverAt ? `ostatnio księgowana: ${dzienLokalny(g.lastBookingEverAt)}` : null,
  ];
  const glowna = `- ${g.unassigned ? 'Nieprzypisane (konwersje bez wspólnoty)' : g.nazwa}: ${czesci.filter(Boolean).join('; ')}`;
  if (!szczegoly) return glowna;
  const notki = [
    g.priority?.notatka ? `  notatka priorytetu: ${g.priority.notatka}` : null,
    ...g.uwagi
      .filter((u) => !u.resolvedAt)
      .slice(0, 5)
      .map((u) => `  otwarta uwaga (${u.createdBy}, ${dzienLokalny(u.createdAt)}): ${u.tresc}`),
    g.nieksiegowalne ? `  oznaczył jako nieksięgowalną: ${g.nieksiegowalne.createdBy}` : null,
  ].filter(Boolean);
  return notki.length ? `${glowna}\n${notki.join('\n')}` : glowna;
}

async function pulpit(input: Record<string, unknown>, z: ZrodlaDanych): Promise<WynikNarzedzia> {
  const miesiac = /^\d{4}-\d{2}$/.test(s(input.miesiac)) ? s(input.miesiac) : currentMonthKey();
  const fraza = s(input.wspolnota);
  const ksiegujacy = s(input.ksiegujacy);
  const sprawdzenie = {
    narzedzie: 'pulpit',
    opis: `Pulpit: ${miesiac}${fraza ? `, „${fraza}”` : ''}${ksiegujacy ? `, księguje „${ksiegujacy}”` : ''}`,
  };
  const d = await z.pulpit();
  const rows = attributeToStatementMonths(toBookingRows(d.konwersje, d.adresy), d.pliki ?? []);
  const { groups, totals } = groupByAddress(rows, d.adresy, miesiac, d.priorytety, d.uwagi, d.pliki, d.banki, d.nieksiegowalne);
  const przypisaniaMiesiaca = (d.przypisania ?? []).filter((p) => p.monthKey === miesiac);
  const kto = (g: AddressBookingGroup) =>
    przypisaniaMiesiaca.filter((p) => (g.adresId != null && p.adresId === g.adresId) || p.adresNazwa === g.nazwa).map((p) => p.email);
  let wybrane = fraza ? groups.filter((g) => pasuje(fraza, g.nazwa)) : groups;
  if (ksiegujacy) wybrane = wybrane.filter((g) => kto(g).some((e) => pasuje(ksiegujacy, e)));
  const niepelne = groups.filter((g) => g.partial).length;
  const nakladajace = groups.filter((g) => g.overlaps.length > 0).length;
  const naglowek = [
    `Miesiąc ${miesiac}. Wspólnot na liście: ${totals.addresses} (zaksięgowane w DOM: ${totals.dom}, ${totals.domPercent}%)`,
    `czekają na zaksięgowanie w DOM: ${totals.waiting}; bez żadnego pliku księgowego: ${totals.unbooked}`,
    `z błędem konwersji: ${totals.withErrors}; z wyciągiem gotowym do konwersji: ${totals.ready}; bez plików: ${totals.noFiles}`,
    `bez PDF: ${totals.noPdf}; nieksięgowalne w tym miesiącu: ${totals.excluded}; niepełny miesiąc: ${niepelne}; nakładające się wyciągi: ${nakladajace}`,
    `Plików księgowych: ${totals.generated} (zaksięgowanych: ${totals.booked}, czeka: ${totals.todo}); nieudanych konwersji: ${totals.errors}`,
    `Przypisań „kto księguje” w tym miesiącu: ${przypisaniaMiesiaca.length}`,
  ].join('\n');
  if (wybrane.length === 0) {
    const czego = [fraza ? `wspólnoty „${fraza}”` : null, ksiegujacy ? `osoby „${ksiegujacy}”` : null].filter(Boolean).join(' i ');
    return { tresc: `${naglowek}\nBrak wyników dla ${czego || 'tego filtra'}.`, sprawdzenie };
  }
  const limit = fraza || ksiegujacy ? 10 : 40;
  const szczegoly = Boolean(fraza) && wybrane.length <= 3;
  const lista = wybrane.slice(0, limit).map((g) => opisGrupy(g, kto(g), szczegoly));
  const reszta = wybrane.length > limit ? `\n…i ${wybrane.length - limit} więcej.` : '';
  return { tresc: `${naglowek}\n${lista.join('\n')}${reszta}`, sprawdzenie };
}

async function historiaKonwersji(input: Record<string, unknown>, z: ZrodlaDanych): Promise<WynikNarzedzia> {
  const fraza = s(input.fraza);
  const dni = Math.min(Math.max(Number(input.dni) || 30, 1), 365);
  const sprawdzenie = { narzedzie: 'historia_konwersji', opis: `Historia: ${dni} dni${fraza ? `, „${fraza}”` : ''}` };
  const od = Date.now() - dni * 86_400_000;
  const lista = (await z.historia())
    .filter((h) => Date.parse(h.convertedAt) >= od)
    .filter((h) => !fraza || pasuje(fraza, h.fileName, h.bankName, h.adresNazwa, h.converterName))
    .sort((a, b) => b.convertedAt.localeCompare(a.convertedAt));
  if (lista.length === 0) return { tresc: 'Brak konwersji w tym okresie.', sprawdzenie };
  const wiersze = lista.slice(0, 20).map((h) =>
    [
      `- ${dzienIGodzinaLokalna(h.convertedAt)}`,
      h.fileName,
      h.bankName,
      h.adresNazwa ?? 'bez wspólnoty',
      h.status === 'success' ? 'OK' : `BŁĄD: ${h.errorMessage ?? 'bez opisu'}`,
    ].join(' | '),
  );
  const reszta = lista.length > 20 ? `\n…i ${lista.length - 20} więcej — zawęź frazę.` : '';
  return { tresc: wiersze.join('\n') + reszta, sprawdzenie };
}

const STATUS_ZADANIA: Record<string, string> = { todo: 'Do zrobienia', in_progress: 'W toku', done: 'Gotowe' };
const PRIORYTET_ZADANIA: Record<string, string> = { high: 'wysoki', normal: 'zwykły', low: 'niski' };
/** How many tasks get their description and comments spelled out. */
const MAX_ZADAN_ZE_SZCZEGOLAMI = 3;
/** How many attachments one answer may open (every picture costs the model's attention and money). */
const MAX_ZALACZNIKOW_NA_ODPOWIEDZ = 4;
/** The API takes a picture or PDF of at most 5 MB once encoded; base64 adds a third. */
const MAX_BAJTOW_PLIKU = 3_500_000;
const MAX_ZNAKOW_TEKSTU = 4000;
const MIME_OBRAZOW_DLA_MODELU = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ROZSZERZENIA_TEKSTOWE = new Set(['txt', 'csv', 'md', 'log', 'json', 'xml']);

function rozszerzenie(nazwa: string): string {
  const kropka = nazwa.lastIndexOf('.');
  return kropka < 0 ? '' : nazwa.slice(kropka + 1).toLowerCase();
}

/**
 * Opens the attachments of one task for the model: pictures and PDFs go in as files,
 * small text files are quoted, anything else is only named. Never throws — a file that
 * cannot be fetched is reported in the text and the rest of the answer stands.
 */
async function otworzZalaczniki(
  t: Zadanie,
  z: ZrodlaDanych,
  zostalo: { n: number },
): Promise<{ tekst: string[]; pliki: PlikDlaModelu[] }> {
  const tekst: string[] = [];
  const pliki: PlikDlaModelu[] = [];
  for (const za of t.zalaczniki) {
    const nazwa = za.nazwa;
    const ext = rozszerzenie(nazwa);
    const mime = isImageAttachment(za) ? imageMimeType(nazwa) : null;
    const jestObraz = mime !== null;
    const jestPdf = ext === 'pdf';
    const jestTekst = ROZSZERZENIA_TEKSTOWE.has(ext);
    if (!jestObraz && !jestPdf && !jestTekst) {
      tekst.push(`  załącznik „${nazwa}”: nie umiem go otworzyć (format .${ext || '?'}) — wspomnij użytkownikowi, że istnieje.`);
      continue;
    }
    if (jestObraz && !MIME_OBRAZOW_DLA_MODELU.has(mime)) {
      tekst.push(`  załącznik „${nazwa}”: ten format obrazu nie jest obsługiwany.`);
      continue;
    }
    if (za.rozmiar > MAX_BAJTOW_PLIKU) {
      tekst.push(`  załącznik „${nazwa}”: za duży, żeby go otworzyć (${Math.round(za.rozmiar / 1_000_000)} MB).`);
      continue;
    }
    if (zostalo.n <= 0) {
      tekst.push(`  załącznik „${nazwa}”: pominięty (otwieram najwyżej ${MAX_ZALACZNIKOW_NA_ODPOWIEDZ} załączniki naraz) — zawęź pytanie.`);
      continue;
    }
    let bajty: Buffer;
    try {
      bajty = await z.zalacznikZadania(za.sciezka);
    } catch (error) {
      log.warn('[ASYSTENT] task attachment not read:', error instanceof Error ? error.message : String(error));
      tekst.push(`  załącznik „${nazwa}”: nie udało się go pobrać.`);
      continue;
    }
    if (bajty.length > MAX_BAJTOW_PLIKU) {
      tekst.push(`  załącznik „${nazwa}”: za duży, żeby go otworzyć.`);
      continue;
    }
    zostalo.n -= 1;
    if (jestTekst) {
      const zawartosc = bajty.toString('utf8').trim();
      tekst.push(
        `  załącznik „${nazwa}” (tekst):\n${zawartosc.slice(0, MAX_ZNAKOW_TEKSTU)}${zawartosc.length > MAX_ZNAKOW_TEKSTU ? '\n…(ucięte)' : ''}`,
      );
      continue;
    }
    tekst.push(`  załącznik „${nazwa}”: otwarty poniżej.`);
    pliki.push({
      opis: `Załącznik „${nazwa}” do zadania „${t.tytul}” (#${t.id}):`,
      rodzaj: jestPdf ? 'pdf' : 'obraz',
      mime: jestPdf ? 'application/pdf' : (mime as string),
      dane: bajty.toString('base64'),
    });
  }
  return { tekst, pliki };
}

async function zadania(input: Record<string, unknown>, z: ZrodlaDanych): Promise<WynikNarzedzia> {
  const fraza = s(input.fraza);
  const status = s(input.status);
  const przypisany = s(input.przypisany);
  const sprawdzenie = {
    narzedzie: 'zadania',
    opis: `Zadania${fraza ? `: „${fraza}”` : ''}${status ? `, ${STATUS_ZADANIA[status] ?? status}` : ''}${przypisany ? `, ${przypisany}` : ''}`,
  };
  const [wszystkie, ludzie] = await Promise.all([z.zadania(), z.uzytkownicy()]);
  const kto = (email: string | null) => {
    if (!email) return 'nikt';
    const osoba = ludzie.find((u) => u.email.toLowerCase() === email.toLowerCase());
    return osoba ? personLabel(osoba) : email;
  };
  const numer = numerZFrazy(fraza);
  const trafia = (t: Zadanie) => pasujeDoSzukania(t, fraza) || (!numer?.pewny && pasuje(fraza, t.tytul, t.opis));
  const lista = wszystkie
    .filter((t) => !t.zarchiwizowane)
    .filter((t) => !status || t.status === status)
    .filter((t) => !fraza || trafia(t))
    .filter((t) => !przypisany || pasuje(przypisany, t.przypisanyEmail, t.przypisanyEmail ? kto(t.przypisanyEmail) : ''))
    .sort((a, b) => (a.termin ?? '9999').localeCompare(b.termin ?? '9999') || b.updatedAt.localeCompare(a.updatedAt));
  if (lista.length === 0) return { tresc: 'Brak zadań pasujących do tych kryteriów (zarchiwizowane pomijam).', sprawdzenie };
  const szczegoly = lista.length <= MAX_ZADAN_ZE_SZCZEGOLAMI;
  const bloki: string[] = [];
  const pliki: PlikDlaModelu[] = [];
  const zostalo = { n: MAX_ZALACZNIKOW_NA_ODPOWIEDZ };
  for (const t of lista.slice(0, szczegoly ? MAX_ZADAN_ZE_SZCZEGOLAMI : 25)) {
    const linia = [
      `- „${t.tytul}” (zadanie ${numerZadania(t.id)})`,
      STATUS_ZADANIA[t.status] ?? t.status,
      `priorytet: ${PRIORYTET_ZADANIA[t.priorytet] ?? t.priorytet}`,
      t.termin ? `termin: ${t.termin}` : 'bez terminu',
      `przypisane: ${kto(t.przypisanyEmail)}`,
      t.zalaczniki.length ? `załączniki: ${t.zalaczniki.map((za) => za.nazwa).join('; ')}` : null,
    ]
      .filter(Boolean)
      .join(' | ');
    if (!szczegoly) {
      bloki.push(linia);
      continue;
    }
    const komentarze = await z.komentarzeZadania(t.id);
    const otwarte = await otworzZalaczniki(t, z, zostalo);
    pliki.push(...otwarte.pliki);
    bloki.push(
      [
        linia,
        t.opis.trim() ? `  opis: ${t.opis.trim().slice(0, 1500)}` : '  opis: brak',
        ...(komentarze.length
          ? [
              '  komentarze:',
              ...komentarze
                .slice(-10)
                .map((k) => `   - ${dzienLokalny(k.createdAt)} ${kto(k.autorEmail)}: ${k.tresc.trim().slice(0, 600)}`),
            ]
          : ['  komentarze: brak']),
        ...otwarte.tekst,
      ].join('\n'),
    );
  }
  const reszta = !szczegoly && lista.length > 25 ? `\n…i ${lista.length - 25} więcej — zawęź kryteria.` : '';
  const podpowiedz = szczegoly ? '' : '\n(Zawęź frazę do 1–3 zadań, żeby zobaczyć opisy i komentarze.)';
  return { tresc: bloki.join('\n') + reszta + podpowiedz, sprawdzenie, ...(pliki.length ? { pliki } : {}) };
}

function biezacyEkran(ekran: AsystentEkran | null | undefined): WynikNarzedzia {
  if (!ekran || !ekran.dane.trim()) {
    return {
      tresc: 'Ten ekran nie przekazuje asystentowi żadnych danych. Poproś użytkownika, żeby opisał, co widzi.',
      sprawdzenie: { narzedzie: 'biezacy_ekran', opis: 'Bieżący ekran (bez danych)' },
    };
  }
  return { tresc: `${ekran.tytul}\n${ekran.dane}`, sprawdzenie: { narzedzie: 'biezacy_ekran', opis: `Ekran: ${ekran.tytul}` } };
}

/** Runs one tool call. A failure is the tool's answer, not the conversation's end. */
export async function wykonajNarzedzie(
  nazwa: string,
  input: Record<string, unknown>,
  z: ZrodlaDanych,
  ekran: AsystentEkran | null | undefined,
): Promise<WynikNarzedzia> {
  switch (nazwa) {
    case 'czytaj_pomoc':
      return czytajPomoc(input);
    case 'szukaj_w_pomocy':
      return szukajPomocy(input);
    case 'kontrahenci':
      return kontrahenci(input, z);
    case 'wspolnoty':
      return wspolnoty(input, z);
    case 'pulpit':
      return pulpit(input, z);
    case 'historia_konwersji':
      return historiaKonwersji(input, z);
    case 'zadania':
      return zadania(input, z);
    case 'biezacy_ekran':
      return biezacyEkran(ekran);
    case 'oznacz_brak_wiedzy':
      return { tresc: 'Zapisane. Teraz napisz użytkownikowi, że tego nie wiesz.', sprawdzenie: null, nieWiem: true };
    default:
      return (await wykonajNarzedzieModulu(nazwa, input, z)) ?? { tresc: `Nie ma narzędzia „${nazwa}”.`, sprawdzenie: null };
  }
}
