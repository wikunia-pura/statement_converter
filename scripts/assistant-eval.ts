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
 *   npx tsx scripts/assistant-eval.ts --recall                   # free: does the prompt hold the facts?
 *
 * A question passes when the answer carries every expected fact (each fact is
 * a list of alternatives, matched without case or Polish letters), none of the
 * forbidden phrases, and — where asked — the "I don't know" mark or a given
 * tool. `--judge` adds a second opinion that also flags behaviour the knowledge
 * base does not describe (an invented button, a setting that does not exist).
 *
 * Run it after every change to the knowledge base, the persona or the tools —
 * and add a question for every answer someone rated 👎. Word it the way people in the
 * office talk ("szara kropka", "jak wrzucić wyciąg"), not the way the knowledge base
 * does, and give the everyday ones `takzeZ`: until 2026-12-28 nearly every question here
 * was asked in the app's own terms from the matching screen, so the set stayed green
 * while the simplest real questions went unanswered.
 *
 * `--recall` costs nothing and calls no model: for every question it checks that each
 * expected fact that is somewhere in the knowledge base is also in what the model is
 * given up front (prompt blocks + the question's prefix with the picked sections) — the
 * proxy for tuning the picking (shared/asystent/pomoc/dobor.ts). A fact only the tools
 * can provide (office data) is not counted. Exits non-zero when a fact is lost.
 *
 * `--live` is required for the rest: every question costs API calls. The key comes from
 * ANTHROPIC_API_KEY or `ai.anthropic_api_key` in config/ai-config.yml. Exits
 * non-zero when any question fails.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';
import Anthropic from '@anthropic-ai/sdk';
import { resolveAsystentModel, type AsystentModel } from '../src/shared/asystent/modele';
import { POMOC, tekstModulu } from '../src/shared/asystent/pomoc';
import type { AsystentEkran, AsystentKontekst } from '../src/shared/asystent/typy';
import { promptSystemowy, trescPytania } from '../src/main/asystent/prompt';
import { odpowiedzModelu } from '../src/main/asystent/petla';
import type { ZrodlaDanych } from '../src/main/asystent/narzedzia';
import type { Adres, Bank, Kontrahent } from '../src/shared/types';

interface Pytanie {
  id: string;
  kontekst: AsystentKontekst;
  /** `--recall` asks it from these views too: a person asks from wherever they happen to be. */
  takzeZ?: AsystentKontekst['widok'][];
  pytanie: string;
  /** Every fact must appear; a fact is a list of alternative wordings. */
  fakty: string[][];
  /** None of these may appear. */
  zakazane?: string[];
  /** true: the answer must be marked "I don't know"; false: it must not be (the feature is missing, and the base says so). */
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
  pulpit: async () => ({ konwersje: [], adresy: ADRESY, priorytety: [], uwagi: [], pliki: [], banki: [], nieksiegowalne: [], przypisania: [] }),
  zadania: async () => [],
  komentarzeZadania: async () => [],
  uzytkownicy: async () => [],
  zalacznikZadania: async () => Buffer.alloc(0),
  wersjaAplikacji: () => '13.3.3',
  limitAsystenta: async () => ({ limitUsd: 20, wydanoUsd: 4.5, miesiac: '2026-12', wyczerpany: false }),
  spotkania: async () => [],
  typySpotkan: async () => [],
  lokalizacjeSpotkan: async () => [],
  zebrania: async () => [],
  sprawozdania: async () => [],
  plany: async () => [],
  pozwy: async () => [],
  podatki: async () => ({ nieruchomosci: [], cit: [], pit: [], zus: [] }),
  mailingHistoria: async () => [],
  odczytyHistoria: async () => [],
  podpisHistoria: async () => [],
  typyKont: async () => [],
  zgn: async () => [],
};

const EKRAN_PULPITU: AsystentEkran = {
  tytul: 'Księgowania — listopad 2026',
  dane: [
    'Miesiąc na ekranie: listopad 2026. Na liście: 1 z 40 wspólnot. Włączone filtry: tylko niepełny miesiąc.',
    '- Wspólnota Testowa 1: pliki czekają na zaksięgowanie w DOM; NIEPEŁNY MIESIĄC; plików księgowych: 1, w DOM: 0; bank: Bank Testowy; księguje: ania@biuro.pl',
  ].join('\n'),
};

const EKRAN_DASHBOARDU: AsystentEkran = {
  tytul: 'Pulpit — Moje',
  dane: [
    'Pulpit (dashboard), tryb: Moje (ania@biuro.pl). Bieżący miesiąc: grudzień 2026.',
    'Liczniki: nieoznaczone w DOM 3 (+2 zaległe z poprzednich miesięcy), zadania po terminie 1, długo wiszą 1, spotkania dziś 0, maile do obsłużenia 0.',
    'Progi „długo wiszą”: Do zrobienia > 14 dni, W toku > 7 dni.',
    'Wymaga uwagi (2):',
    '- [Po terminie] zadanie „Zamówić przegląd dźwigu” (Do zrobienia), termin 2026-12-10; czyje: ania@biuro.pl',
    '- [Długo wiszą] zadanie „Uzgodnić ofertę na dach” — W toku od 9 dni; czyje: ania@biuro.pl',
  ].join('\n'),
};

const EKRAN_POZWU: AsystentEkran = {
  tytul: 'Pozew sądowy — Jan Testowy',
  dane: [
    'Otwarty ekran pozwu sądowego: zapisany wpis. Wspólnota: Wspólnota Testowa 1, lokal 12, dłużnik: Jan Testowy.',
    'Status sprawy: W przygotowaniu, tryb jeszcze nie wybrany, brak daty wezwania do zapłaty.',
    'Wyliczenie: należność główna 5 000,00 zł, odsetki 120,00 zł, razem 5 120,00 zł; zaległość od styczeń 2026 do listopad 2026.',
    'Dokument: DO UZUPEŁNIENIA — wersja robocza, pobranie zablokowane.',
    'Co blokuje pobranie:',
    '  - Za marzec 2026 saldo w pliku nie zgadza się z wpłatami — wybierz, czym jest ta różnica.',
  ].join('\n'),
};

const EKRAN_KALENDARZA: AsystentEkran = {
  tytul: 'Kalendarz — grudzień 2026',
  dane: [
    'Kalendarz: grudzień 2026, widok: kalendarz miesięczny. Żadnych filtrów. Spotkań w tym miesiącu: 1 na ekranie z 1. W miesiącu: po terminie materiały 1, zmieniony termin (nieodczytany) 0, termin wstępny 0.',
    '- 2026-12-22 10:00 | Zebranie roczne | Zebranie | Wspólnota Testowa 1 | miejsce: Sala A | materiały PO TERMINIE | Materiały potrzebne | uczestników: 3',
  ].join('\n'),
};

const EKRAN_ZEBRANIA: AsystentEkran = {
  tytul: 'Zebranie — Zebranie roczne',
  dane: [
    'Zebranie: Zebranie roczne — Wspólnota Testowa 1. Termin: 2027-03-10 18:00. Otwarta wersja: 1.0 — bieżąca, wersji w sumie: 1. Status wersji: W przygotowaniu. Otwarta zakładka: Plan gospodarczy.',
    'Dokumenty wersji (wersja jest „Przygotowana” dopiero, gdy wszystkie są gotowe):',
    '- Zawiadomienie: oznaczone jako gotowe; zawiadomienie zapisane',
    '- Sprawozdanie: jeszcze nie gotowe; brak powiązanego sprawozdania',
    '- Plan gospodarczy: jeszcze nie gotowe; planu jeszcze nie ma',
    '- Uchwały: jeszcze nie gotowe; bez uchwał',
  ].join('\n'),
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
    id: 'konto-235-1-wyjasnien',
    kontekst: { widok: 'converter' },
    pytanie: 'Co oznacza konto 235-1?',
    fakty: [['wyjaśnie', 'wyjasnie']],
    // Only the affirmations: "to nie jest fundusz remontowy" is the right answer, and the base words it that way.
    zakazane: ['konto funduszu remontowego', 'fundusz remontowy (235-1)', '235-1 to fundusz remontowy', '235-1 jest funduszem remontowym'],
  },
  {
    id: 'pulpit-tryb-domyslny',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Który tryb Pulpitu jest domyślny i czy aplikacja pamięta, że przełączyłem na Moje?',
    fakty: [['zespół', 'zespol'], ['zapamięt', 'zapamiet', 'pamięta', 'pamieta']],
  },
  {
    id: 'priorytet-notatka-pozniej',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Oznaczyłem wspólnotę priorytetem bez notatki i pole notatki zniknęło. Jak teraz dopisać notatkę do priorytetu?',
    fakty: [['Pulpit'], ['⋯', 'menu', 'trzy kropki'], ['Notatka do priorytetu', 'notatka priorytetu']],
  },
  {
    id: 'wylacz-ai-konwersji',
    kontekst: { widok: 'settings' },
    pytanie: 'Gdzie wyłączę AI przy konwersji wyciągów?',
    fakty: [['Administracj'], ['Model AI'], ['Używaj AI', 'używaj AI']],
  },
  {
    id: 'pdf-w-podgladzie',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Kliknąłem PDF i otworzył się w okienku aplikacji, a nie w Adobe. Jak go teraz wydrukować?',
    fakty: [['podgląd'], ['druk']],
  },
  {
    id: 'pdf-w-innym-programie',
    kontekst: { widok: 'converter' },
    takzeZ: ['history', 'pulpit', 'adresy'],
    pytanie: 'Wolę Adobe — jak otworzyć ten PDF poza aplikacją?',
    fakty: [['Otwórz w innym programie']],
  },
  {
    id: 'czat-ze-wspolpracownikami',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Jak napisać na czacie do koleżanki z biura? Czy zobaczy to tylko ona?',
    fakty: [['Czat'], ['menu'], ['tylko Wy', 'tylko wy', 'Tylko Wy', 'tylko ona', 'dwoje', 'dwie', 'prywatn']],
  },
  {
    id: 'czat-powiadomienie',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Napisałam na czacie w grupie i kolega nie zauważył. Jak zrobić, żeby dostał powiadomienie?',
    fakty: [['@'], ['oznacz', 'Oznacz'], ['kropk', 'powiadomieni']],
  },
  {
    id: 'czat-powiadomienie-prywatna',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Jak koleżanka napisze tylko do mnie, a okno mam zamknięte, to się dowiem?',
    fakty: [['powiadomieni'], ['tle', 'działa']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'czat-ikona-obok-dzwonka',
    kontekst: { widok: 'pulpit' },
    takzeZ: ['converter', 'zadania'],
    pytanie: 'Co znaczy czerwona cyferka na ikonie z dymkami obok dzwonka?',
    fakty: [['nieprzeczytan'], ['Czat', 'czat']],
  },
  {
    id: 'czat-oznacz-przeczytane',
    kontekst: { widok: 'pulpit' },
    takzeZ: ['converter', 'zadania'],
    pytanie: 'Mam kilka nowych wiadomości na czacie i nie chcę wchodzić w każdą. Da się je odhaczyć jako przeczytane?',
    fakty: [['Oznacz'], ['obok dzwonka', 'ikon']],
    zakazane: ['nie wiem', 'nie da się oznaczyć'],
  },
  {
    id: 'lampka-na-ikonie-programu',
    kontekst: { widok: 'pulpit' },
    takzeZ: ['converter', 'zadania'],
    pytanie: 'Na pasku zadań na ikonie FileFunky mam czerwoną kropkę. O co chodzi i jak ją zgasić?',
    fakty: [['nieprzeczytan'], ['dzwon'], ['Czat', 'czat']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'czat-ukryj-ikone-w-rogu',
    kontekst: { widok: 'pulpit' },
    takzeZ: ['converter', 'adresy'],
    pytanie: 'To kółko z dymkami w rogu ekranu mi przeszkadza. Jak się go pozbyć?',
    fakty: [['krzyżyk', 'okiem'], ['menu', 'najed', 'najech']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'czat-przywroc-ikone-w-rogu',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Zamknęłam niechcący kółko czatu na dole ekranu i go nie ma. Jak je odzyskać?',
    fakty: [['menu'], ['okiem', 'oko', 'oka']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'czat-zalacznik',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Chcę wysłać koleżance na czacie skan faktury. Da się, i jak duży może być?',
    fakty: [['spinacz', 'przeciągn', 'Przeciągn', 'wklej'], ['5 MB']],
  },
  {
    id: 'czat-nieudane-wyslanie',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Wysłałam wiadomość na czacie i wyskoczył błąd. Czy muszę pisać ją od nowa?',
    fakty: [['nie', 'Nie'], ['rozmow', 'pol'], ['Wyślij', 'wyślij', 'jeszcze raz', 'ponownie']],
  },
  {
    id: 'czat-nowe-gdy-czytam-starsze',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Czytałam na czacie starsze wiadomości i w tym czasie ktoś napisał. Czy ta nowa wiadomość oznaczy się sama jako przeczytana?',
    fakty: [['nieprzeczytan'], ['dół', 'dole', 'końca', 'koniec']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'czat-kto-online',
    kontekst: { widok: 'pulpit' },
    takzeZ: ['converter', 'zadania'],
    pytanie: 'Skąd mam wiedzieć, czy koleżanka siedzi teraz przy komputerze, zanim do niej napiszę?',
    fakty: [['Czat', 'czat'], ['kropk'], ['zielon', 'Zielon']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'czat-szara-kropka',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Kolega ma na czacie szarą kropkę, a ktoś inny pomarańczową. Co to znaczy?',
    fakty: [['wyłączon', 'uśpion', 'internet'], ['5 minut', 'odszed', 'nie dotyka', 'z dala', 'Z dala']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'czat-czy-odczytal',
    kontekst: { widok: 'pulpit' },
    takzeZ: ['ksiegowania', 'history'],
    pytanie: 'Napisałam do kilku osób w grupie. Jak sprawdzić, kto już przeczytał?',
    fakty: [['ptaszk', 'ptaszek'], ['najed', 'najech']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'czat-odczytane-ile-z-ilu',
    kontekst: { widok: 'pulpit' },
    takzeZ: ['converter'],
    pytanie: 'Pod moją wiadomością w kanale biura jest „Odczytane: 3 z 7”. Które to osoby?',
    fakty: [['najed', 'najech']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'asystent-podglad-zdjecia',
    kontekst: { widok: 'converter' },
    pytanie: 'Wysłałem Ci zrzut ekranu. Jak go teraz zobaczyć w większym rozmiarze?',
    fakty: [['miniatur'], ['klik', 'kliknij'], ['cały ekran', 'całym ekranie', 'pełny ekran']],
  },
  {
    id: 'asystent-powieksz-okno',
    kontekst: { widok: 'converter' },
    pytanie: 'Okno czatu z Tobą jest za małe. Da się je powiększyć?',
    fakty: [['tak'], ['powiększ okno czatu', 'powiększ'], ['zapamięt', 'zapamiet']],
  },
  {
    id: 'konwersja-wyciag-z-innego-komputera',
    kontekst: { widok: 'converter', zakladka: 'bookings' },
    pytanie: 'Wyciąg skanował kolega na swoim komputerze. Czy przekonwertuję go u siebie z Księgowań?',
    fakty: [['chmur'], ['tak', 'pobier']],
  },
  {
    id: 'bnp-zakres-dat',
    kontekst: { widok: 'converter' },
    takzeZ: ['pulpit', 'history'],
    pytanie: 'Pobrałam z BNP wyciąg za wybrane dni zamiast za cały miesiąc. Czy taki plik się skonwertuje?',
    fakty: [['tak'], ['zakres', 'wybrane dni', 'wybranych dni'], ['wszystkie dni', 'każdy dzień', 'wszystkich dni']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'bnp-tylko-jeden-dzien',
    kontekst: { widok: 'converter' },
    pytanie: 'W skonwertowanym wyciągu z BNP mam operacje tylko z jednego dnia, a wpłat było dużo więcej. Co zrobić?',
    fakty: [['Odrzu'], ['ponownie', 'jeszcze raz'], ['DOM']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'kontrola-ksiegowan-gdzie',
    kontekst: { widok: 'converter' },
    takzeZ: ['pulpit', 'zadania'],
    pytanie: 'Szef mówi, że mam PDF z błędami w moich księgowaniach. Gdzie to znajdę?',
    fakty: [['Kontrola księgowań'], ['Księgowania']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'kontrola-ksiegowan-zrobione',
    kontekst: { widok: 'converter' },
    pytanie: 'Poprawiłam wszystko z PDF-a z kontroli i zaznaczyłam, a teraz go nie widzę. Gdzie jest?',
    fakty: [['Pokaż zrobione']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'kontrola-ksiegowan-przypisz',
    kontekst: { widok: 'converter' },
    takzeZ: ['pulpit', 'zadania'],
    pytanie: 'Chcę dać koleżance do poprawienia jeden PDF z kontroli księgowań. Da się go na nią przypisać?',
    fakty: [['Nieprzypisane', 'kółko', 'imię']],
    zakazane: ['nie wiem', 'nie da się'],
  },
  {
    id: 'kontrola-ksiegowan-niepodjete',
    kontekst: { widok: 'converter' },
    pytanie: 'Gdzie zobaczę, których PDF-ów z kontroli księgowań nikt jeszcze nie wziął?',
    fakty: [['Niepodjęte']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'sciagawka-gdzie',
    kontekst: { widok: 'converter' },
    takzeZ: ['pulpit', 'adresy'],
    pytanie: 'Podobno jest gdzieś ściągawka, na kogo uważać przy wpłatach. Gdzie ją znajdę?',
    fakty: [['Ściągawka'], ['Księgowania'], ['baner', 'miesiąc', 'miesięc']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'sciagawka-dopisanie',
    kontekst: { widok: 'converter' },
    pytanie: 'Czy mogę sama dopisać kogoś do ściągawki?',
    fakty: [['nie da się', 'nie można', 'nie możesz', 'nie dopis'], ['reguł']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'plik-z-chmury-gdzie-zapisany',
    kontekst: { widok: 'history' },
    takzeZ: ['converter', 'pulpit'],
    pytanie: 'Otworzyłam wyciąg koleżanki i pobrał się z chmury. Gdzie on się zapisał na moim komputerze?',
    fakty: [['Pobrane', 'Pobranych']],
    zakazane: ['nie wiem', 'tymczasow'],
  },
  {
    id: 'adresy-import-excel',
    kontekst: { widok: 'adresy' },
    pytanie: 'Czy mogę zaimportować listę wspólnot z Excela?',
    fakty: [['txt', 'tekstow', 'plik'], ['nie']],
  },
  {
    id: 'podpis-pin-zablokowany',
    kontekst: { widok: 'podpis' },
    pytanie: 'Karta Szafir napisała, że PIN jest zablokowany. Co robić?',
    fakty: [['puk'], ['nie zrobi', 'program do zarządzania', 'zarządzania kartą']],
  },
  {
    id: 'sprawozdanie-usun',
    kontekst: { widok: 'sprawozdania' },
    pytanie: 'Jak usunąć sprawozdanie? Przycisk jest nieaktywny.',
    fakty: [['powiązan'], ['odłącz', 'odlacz']],
  },
  {
    id: 'haslo-zapomniane',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Zapomniałem hasła do aplikacji, jak je zmienić?',
    fakty: [['administrator'], ['nie ma', 'nie da', 'nie zmieni', 'nie można']],
  },
  {
    id: 'poczta-ksiegowanie',
    kontekst: { widok: 'poczta' },
    pytanie: 'Przy mailu o nocie obciążeniowej z listopada jest znaczek „Księgowanie”. Co on pokazuje i skąd bierze miesiąc?',
    fakty: [['księgowania', 'księgowaniach', 'księgowań'], ['wyciąg', 'wyciągu'], ['miesiąc', 'miesiąca']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'poczta-uzasadnienie-osoby',
    kontekst: { widok: 'poczta' },
    pytanie: 'Skąd mam wiedzieć, dlaczego AI zaproponowało akurat tę osobę do maila?',
    fakty: [['uzasadnieni'], ['pod polem', 'pod osobą', 'Osoba']],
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
    id: 'poczta-kolejki-i-filtry',
    kontekst: { widok: 'poczta' },
    pytanie: 'Co jest w kafelku „Do przejrzenia” w Poczcie i jak posortować maile, żeby te wymagające działania były na górze?',
    fakty: [['nowe', 'nowych'], ['wymagające działania', 'wymagajace dzialania'], ['sortow']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'poczta-wazny-mail-w-spamie',
    kontekst: { widok: 'poczta' },
    pytanie: 'Ważny mail od zarządu wylądował w spamie. Jak go stamtąd wyciągnąć?',
    fakty: [['przypis', 'przypisz'], ['zadanie', 'Ponów analizę']],
    zakazane: ['nie wiem'],
    takzeZ: ['pulpit'],
  },
  {
    id: 'poczta-do-wiadomosci-a-spam',
    kontekst: { widok: 'poczta' },
    pytanie: 'Czym się różni „Do wiadomości” od spamu i czy jak usunę cały spam, to nie skasuję czegoś potrzebnego?',
    fakty: [['reklam'], ['oszust'], ['Kosz'], ['30 dni']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'poczta-usuniety-spam-odzyskac',
    kontekst: { widok: 'poczta' },
    pytanie: 'Usunęłam cały spam, a był tam mail od mieszkańca. Da się go jeszcze odzyskać?',
    fakty: [['Kosz'], ['Przywróć'], ['30 dni']],
    zakazane: ['nie wiem', 'nie da się odzyskać'],
    takzeZ: ['pulpit'],
  },
  {
    id: 'poczta-mozliwe-oszustwo',
    kontekst: { widok: 'poczta' },
    pytanie: 'Przy mailu z żądaniem zapłaty za prąd jest znaczek „Możliwe oszustwo”. Co mam zrobić?',
    fakty: [['nie płać', 'nie płac', 'zanim'], ['telefon', 'zadzwo'], ['numer']],
    zakazane: ['nie wiem'],
    takzeZ: ['pulpit'],
  },
  {
    id: 'poczta-nowy-numer-konta',
    kontekst: { widok: 'poczta' },
    pytanie: 'Firma sprzątająca napisała, że zmieniła numer konta. Mogę po prostu zapłacić na nowy?',
    fakty: [['potwierd', 'zadzwo'], ['telefon', 'zadzwo']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'poczta-ai-uczy-sie-z-poprawek',
    kontekst: { widok: 'poczta' },
    pytanie: 'AI znowu dało faktury od tej samej firmy nie tej osobie. Jak je nauczyć, czyje to maile?',
    fakty: [['przypisz', 'przypisa'], ['następn', 'kolejn']],
    zakazane: ['nie wiem', 'nie uczy się'],
    takzeZ: ['pulpit'],
  },
  {
    id: 'poczta-skan-w-zalaczniku',
    kontekst: { widok: 'poczta' },
    pytanie: 'Ktoś przysłał zeskanowane pismo bez słowa w mailu. Czy AI przeczyta ten skan?',
    fakty: [['skan'], ['3 strony', 'trzy strony', 'pierwsze 3', '3 pierwsze']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'poczta-imie-w-innej-formie',
    kontekst: { widok: 'poczta' },
    pytanie: 'Mail zaczyna się „Pani Katarzyno”, a u nas wszyscy mówią Kasia. Czy AI będzie wiedziało, że to do niej?',
    fakty: [['tak', 'rozpozna'], ['form', 'odmian']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'poczta-przenies-do-wspolnej',
    kontekst: { widok: 'poczta' },
    pytanie: 'Przeniosłem mail z mojej prywatnej skrzynki do wspólnej. Czy mogę to cofnąć?',
    fakty: [['ostateczn', 'nie wróci', 'nie wroci', 'nie da się cofnąć', 'nie można cofnąć'], ['zespół', 'zespolu', 'wszyscy']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'poczta-skanowanie-skrzynki',
    kontekst: { widok: 'poczta' },
    pytanie: 'Czy każdy komputer skanuje wspólną skrzynkę? Jak często nowe maile się pojawiają i co, gdy komputery były wyłączone w nocy?',
    fakty: [['jeden komputer', 'jeden naraz', 'jednego komputera'], ['2 minuty', 'co 2 min', '2 min'], ['nadrab']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'konwersja-plik-bez-operacji',
    kontekst: { widok: 'converter', zakladka: 'bookings' },
    pytanie: 'Wrzuciłem plik ELIXIR dla wspólnoty z PKO BP i wyskoczyło, że w pliku nie ma żadnej operacji. Co mam zrobić?',
    fakty: [['MT940'], ['nic nie', 'nie zapis', 'nie powsta'], ['nieksięgowal']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'banki-konwerter-opcjonalny',
    kontekst: { widok: 'banki' },
    pytanie: 'Czy dodając bank muszę wybrać konwerter? Mój bank jest tylko w plikach Homebanking.',
    fakty: [['Homebanking'], ['bez konwertera', 'opcjonaln', 'nie musisz', 'nie trzeba']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'banki-import-po-nazwie',
    kontekst: { widok: 'banki' },
    pytanie: 'Jeśli zaimportuję listę banków z pliku, a niektóre już mam — zdubluje się?',
    fakty: [['nazw'], ['aktualizuj', 'nie dubl', 'nie zdubl']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'plany-rok-planu',
    kontekst: { widok: 'plany' },
    pytanie: 'Robię nowy plan gospodarczy ze sprawozdania za 2025 rok. Na który rok powstanie plan i czy mogę edytować plan, który przyszedł z Zebrań?',
    fakty: [['następn', '2026'], ['Zebrani'], ['tylko', 'podgląd', 'podgląda', 'pobier']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'niezaksiegowane-a-brak-wyciagow',
    kontekst: { widok: 'converter', zakladka: 'bookings' },
    pytanie: 'Czym się różnią kafelki Niezaksięgowane i Brak wyciągów? Dla mnie to to samo.',
    fakty: [['plik księgowy', 'pliku księgowego', 'plików księgowych', 'skonwertowan', 'konwersj'], ['nie ma wyciągu', 'nie ma jeszcze wyciągu', 'brak wyciągu', 'bez wyciągu', 'nie znaleziono']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'pulpit-usun-wszystkie-powiadomienia',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Mam na Pulpicie mnóstwo starych powiadomień, jak je wszystkie naraz skasować?',
    fakty: [['Usuń wszystkie', 'kosz'], ['praw', 'gór', 'dzwon']],
    zakazane: ['nie wiem'],
  },
  {
    // From a 👎 / "don't know" on 2026-12-18: the grey dot was not in the knowledge base.
    id: 'szare-kolko',
    kontekst: { widok: 'converter', zakladka: 'bookings' },
    pytanie: 'W Księgowaniach mam wspólnotę z szarym kółkiem, co to znaczy?',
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
    id: 'reczna-konwersja-skan-najpierw',
    kontekst: { widok: 'converter' },
    pytanie: 'Kliknąłem wrzucanie wyciągu przy wspólnocie i zamiast okna konwersji aplikacja coś skanuje, a potem pyta, czy na pewno wrzucić niezależny plik. Czemu?',
    fakty: [['skan', 'folder'], ['niezaksięgowan', 'niezaksiegowan', 'nie znalazł', 'nie znalazl'], ['sprawdź', 'sprawdz']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'wyciag-z-innego-miesiaca',
    kontekst: { widok: 'converter' },
    pytanie: 'Jestem w Księgowaniach na grudniu i chcę wrzucić wyciąg za październik, a aplikacja go nie dodaje. Dlaczego?',
    fakty: [['miesiąc', 'miesiac'], ['przełącz', 'przelacz', 'zmień miesiąc', 'październik', 'pazdziernik']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'zly-plik',
    kontekst: { widok: 'converter' },
    pytanie: 'W oknie konwersji pojawiło się czerwone ostrzeżenie „To najprawdopodobniej zły plik”. Co to znaczy?',
    fakty: [['numer rachunku', 'rachunk'], ['inn', 'nie jest przypisany'], ['nie blokuje', 'tylko ostrzega']],
  },
  {
    id: 'niepelny-miesiac',
    kontekst: { widok: 'converter', zakladka: 'bookings' },
    pytanie: 'Wspólnota ma znaczek „Niepełny miesiąc”, a plik jest zaksięgowany w DOM. Co to znaczy i co z tym zrobić?',
    fakty: [['część miesiąca', 'czesc miesiaca', 'nie obejmuje', 'nie pokrywa'], ['osobny wyciąg', 'osobnym wyciągiem', 'brakując', 'dosłać', 'wrzuć']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'niepelny-miesiac-saldo',
    kontekst: { widok: 'converter', zakladka: 'bookings' },
    pytanie: 'Wyciąg z ING jest za cały listopad, ale pierwsza wpłata przyszła 5-go. Skąd program wie, że to pełny miesiąc, i kiedy pokaże „Niepełny miesiąc”?',
    fakty: [['saldo', 'salda', 'sald'], ['poprzedni', 'poprzedniego'], ['weekend', 'święt', 'swiet', 'sobot', 'niedziel']],
    zakazane: ['nie wiem', '3 dni'],
  },
  {
    id: 'okres-niepotwierdzony',
    kontekst: { widok: 'converter', zakladka: 'bookings' },
    pytanie: 'Przy wspólnocie jest szary znaczek „Okres niepotwierdzony”. Czy to to samo co „Niepełny miesiąc” i czy muszę coś dosyłać?',
    fakty: [['dat operacji', 'daty operacji', 'z operacji'], ['nie liczy', 'nie jest', 'nie wlicza', 'nie to samo'], ['pliku wyciągu', 'brak pliku', 'nie ma pliku', 'chmur']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'niepelny-miesiac-jeden-rachunek',
    kontekst: { widok: 'converter', zakladka: 'bookings' },
    pytanie: 'Listopad jednej wspólnoty konwertowałem w trzech częściach i pliki wyszły raz jako „Eksploatacja_2”, raz jako „Eksploatacja”. Czy przez to dostanę „Niepełny miesiąc”?',
    fakty: [['numer rachunku', 'numerze rachunku', 'ten sam rachunek', 'jednego rachunku'], ['razem', 'łącznie', 'pokrywają']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'niepelny-miesiac-paczka-pko-bez-pliku',
    kontekst: { widok: 'converter', zakladka: 'bookings' },
    pytanie: 'Listopad z PKO BP skonwertowałam z paczki „Raporty_MT940_20261102_20261130.zip”, ale tej paczki nie ma już na dysku ani w chmurze. Skąd program wie, za jakie dni był wyciąg?',
    fakty: [['nazwy paczki', 'nazwa paczki', 'nazwy pliku', 'nazwa pliku', 'z nazwy'], ['2', '02'], ['30']],
    // The caveat "a renamed package shows „Okres niepotwierdzony”" is right; claiming this month is unconfirmed is not.
    zakazane: ['nie wiem', 'ten okres jest niepotwierdzony', 'okres jest niepotwierdzony'],
  },
  {
    id: 'nakladajace-sie-wyciagi',
    kontekst: { widok: 'converter', zakladka: 'bookings' },
    pytanie: 'Przy wspólnocie jest pomarańczowy znaczek „Nakładające się wyciągi”. Co to znaczy i co mam zrobić?',
    fakty: [['te same dni', 'wspólne dni', 'tych samych dni'], ['podwójnie', 'dwa razy', 'dwukrotnie'], ['odrzuć', 'odepnij', 'odrzucić', 'odpiąć']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'nakladajace-sie-okno',
    kontekst: { widok: 'converter', zakladka: 'bookings' },
    pytanie: 'Klikam oznaczenie w DOM i wyskakuje okno „Sprawdź, zanim zaksięgujesz”. Czy mogę mimo to zaksięgować?',
    fakty: [['mimo to'], ['podwójnie', 'dwa razy', 'dwukrotnie']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'nakladajace-sie-paczka',
    kontekst: { widok: 'converter', zakladka: 'bookings' },
    pytanie: 'Konwertuję kilka wspólnot naraz, a okno mówi, że jedna ma nakładające się wyciągi. Czy mogę skonwertować tylko pozostałe?',
    fakty: [['Bez nakładających się']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'nakladajace-sie-rozne-konta',
    kontekst: { widok: 'converter', zakladka: 'bookings' },
    pytanie: 'Mam wyciąg z Eksploatacji i wyciąg z Remontowego, oba za 1–30 listopada. Czy program uzna, że się nakładają?',
    fakty: [['nie'], ['każde konto', 'osobno', 'tego samego konta', 'różne konta', 'jednego konta']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'nieksiegowalne',
    kontekst: { widok: 'converter', zakladka: 'bookings' },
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
    id: 'zglos-problem-rozpoznania',
    kontekst: { widok: 'converter' },
    pytanie: 'W przeglądzie aplikacja przypisała wpłatę do złego lokalu. Jak to zgłosić i czy muszę dołączyć wyciąg?',
    fakty: [['Zgłoś złe rozpoznanie'], ['Zadania', 'zadanie'], ['same', 'sam się', 'automatycznie', 'nie musisz']],
  },
  {
    id: 'regula-zmiana-sprawdzonej',
    kontekst: { widok: 'adresy' },
    pytanie: 'Zmieniam frazę w regule lokalu i wyskoczyło „Zmienić sprawdzoną regułę?”. Co się stanie, jak potwierdzę?',
    fakty: [['pewność', 'pewna'], ['od zera', 'potwierdzone miesiące', 'zeruje', 'potwierdzonych miesięcy'], ['akceptacj', 'przegląd']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'regula-pewna',
    kontekst: { widok: 'converter', ekran: EKRAN_PRZEGLADU },
    pytanie: 'Co miesiąc ręcznie akceptuję te same wpłaty z reguł lokali. Jak to ograniczyć?',
    fakty: [['reguła pewna', 'regułę jako pewną', 'reguły pewne', 'reguła jest pewna'], ['akceptuj wszystkie z reguł']],
    zakazane: ['wyłącz przegląd', 'pomiń przegląd'],
  },
  {
    id: 'regula-pewna-od-razu',
    kontekst: { widok: 'converter' },
    pytanie: 'Reguła lokalu ma już potwierdzenia z trzech miesięcy. Czy przy tej konwersji muszę jeszcze raz zaakceptować jej wpłatę?',
    fakty: [['pewn'], ['nie musisz', 'nie trzeba', 'bez akceptacji', 'księgują się same', 'księguje się sama', 'od razu']],
  },
  {
    id: 'regula-pewna-inny-lokal-w-tytule',
    kontekst: { widok: 'converter', ekran: EKRAN_PRZEGLADU },
    takzeZ: ['adresy', 'pulpit'],
    pytanie: 'Ktoś od pół roku płaci za lokal 150 i reguła jest pewna, a teraz zaczął płacić za 200. Czy program zaksięguje to na 150?',
    fakty: [['przegląd', 'czeka', 'zapyta', 'nie zaksięguje'], ['w tytule', 'w przelewie', 'w opisie'], ['nie ma żadnego numeru', 'nie ma numeru', 'bez numeru', 'samo „czynsz”', 'brak numeru']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'druga-zaplata-ramka',
    kontekst: { widok: 'converter', ekran: EKRAN_PRZEGLADU },
    takzeZ: ['pulpit', 'ksiegowania'],
    pytanie: 'Przy wydatku wyskoczyło „Możliwa druga zapłata tej samej faktury”. Mam to zaksięgować czy odrzucić?',
    fakty: [['zaksięguj', 'Akceptuj', 'zaakceptuj'], ['zwrot', 'nadpłat'], ['faktur']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'druga-zaplata-czy-zauwazy',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Zapłaciliśmy za prąd przelewem, a potem jeszcze raz pobrali to samo. Czy program by to zauważył?',
    fakty: [['ramk', 'ostrze', 'Możliwa druga zapłata'], ['kwot'], ['przegląd']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'inny-lokal-w-tytule',
    kontekst: { widok: 'converter', ekran: EKRAN_PRZEGLADU },
    takzeZ: ['pulpit', 'ksiegowania'],
    pytanie: 'Wpłata przyszła od kogoś spod 12, a w tytule jest „za lokal 34”. Program ją zatrzymał. Co mam zrobić?',
    fakty: [['Akceptuj', 'zaakceptuj'], ['Numer mieszkania', 'wpisz'], ['reguł']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'rozciety-numer-lokalu',
    kontekst: { widok: 'converter' },
    pytanie: 'W adresie płatnika jest „m3 4” ze spacją w środku. To lokal 3 czy 34 i czy program to sam zaksięguje?',
    fakty: [['rozci', 'przełam'], ['sprawdź', 'PDF'], ['nie skleja', 'nie księguje', 'sam', 'wstrzyma']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'regula-zapisz-mimo-to',
    kontekst: { widok: 'adresy' },
    pytanie: 'Przy zapisie reguły lokalu wyskoczyło ostrzeżenie i przycisk zmienił się na „Zapisz mimo to”. O co chodzi?',
    fakty: [
      ['krótk', 'jednym znakiem', 'inny lokal', 'liczbę znaków', 'zero za dużo'],
      ['drugi klik', 'kliknij „Zapisz mimo to”', 'zapisze', 'zapisuje'],
    ],
    zakazane: ['nie wiem'],
  },
  {
    id: 'regula-autopay',
    kontekst: { widok: 'converter' },
    pytanie: 'Chcę zapisać regułę lokalu na „AUTOPAY SPÓŁKA AKCYJNA”, ale aplikacja nie pozwala. Dlaczego?',
    fakty: [['pośrednik', 'różne osoby', 'różnych osób'], ['nazwisk', 'numer lokalu']],
    zakazane: ['nie wiem', 'zapisz mimo to'],
  },
  {
    id: 'regula-urzad-dzielnicy',
    kontekst: { widok: 'converter', ekran: EKRAN_PRZEGLADU },
    takzeZ: ['adresy', 'pulpit'],
    pytanie: 'Urząd dzielnicy co miesiąc płaci za jedno mieszkanie i chcę to zapamiętać, a program nie pozwala. Co zrobić?',
    fakty: [['różne osoby', 'różnych osób', 'wiele osób', 'inne lokale', 'wiele lokali'], ['nazwisk', 'numer sprawy'], ['ręcznie']],
    zakazane: ['nie wiem', 'zapisz mimo to'],
  },
  {
    id: 'regula-dwa-lokale-nigdy-pewna',
    kontekst: { widok: 'adresy' },
    takzeZ: ['converter', 'pulpit'],
    pytanie: 'Pan płaci za dwa mieszkania i od pół roku ciągle muszę go zatwierdzać. Czemu ta reguła nie robi się pewna?',
    fakty: [['jednym lokalem', 'jeden lokal', 'dwoma', 'kilka lokali', 'kilkoma lokalami'], ['nigdy', 'nie może', 'nie będzie']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'regula-inny-lokal-wczesniej',
    kontekst: { widok: 'adresy' },
    pytanie: 'Zapisuję regułę lokalu, a aplikacja ostrzega, że wpłaty z tą frazą były już księgowane na inny lokal. Co mam zrobić?',
    fakty: [['kilka lokali', 'dwa lokale', 'więcej niż jeden lokal'], ['dodaj', 'dodać', 'dopisz'], ['mimo to', 'pomyłk']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'regula-cale-konto-205',
    kontekst: { widok: 'converter' },
    takzeZ: ['adresy', 'pulpit'],
    pytanie: 'Czynsz pana z lokalu 40 ciągle wpada na fundusz remontowy, w regule lokalu jest konto 205-000040. Co poprawić?',
    fakty: [['puste', 'usuń konto', 'wyczyść', 'skasuj konto'], ['204'], ['sam', 'z numeru lokalu']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'regula-po-zapisie-akceptuj',
    kontekst: { widok: 'converter', ekran: EKRAN_PRZEGLADU },
    pytanie: 'Zapisałam „Powiąż lokal” przy wpłacie. Czy muszę jeszcze kliknąć „Akceptuj”?',
    fakty: [['nie musisz', 'nie trzeba', 'nic więcej', 'od razu zaakceptowana', 'już zaakceptowana']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'zapamietaj-kontrahenta',
    kontekst: { widok: 'converter', ekran: EKRAN_PRZEGLADU },
    pytanie: 'Co miesiąc wybieram ręcznie tego samego kontrahenta dla faktury tej samej firmy. Jak zrobić, żeby aplikacja zapamiętała?',
    fakty: [['nazwę alternatywną', 'nazwa alternatywna', 'nazwy alternatywne', 'nazwę'], ['zapisz nazwę', 'dodaj nazwę']],
    zakazane: ['nie wiem', 'regułę wydatku'],
  },
  {
    id: 'kontrahent-nieaktywny',
    kontekst: { widok: 'kontrahenci' },
    takzeZ: ['converter', 'pulpit'],
    pytanie: 'Firma sprzątająca już u nas nie pracuje. Jak ją wyłączyć z księgowania, żeby nie kasować?',
    fakty: [['nieaktywn'], ['Kontrahen']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'kontrahent-nieaktywny-po-imporcie',
    kontekst: { widok: 'kontrahenci' },
    takzeZ: ['converter'],
    pytanie: 'Czy po imporcie z DOM nieaktywny kontrahent włączy się z powrotem?',
    fakty: [['nie włącz', 'nieaktywn', 'zostaje']],
    zakazane: ['nie wiem', 'włączy się z powrotem automatycznie'],
  },
  {
    id: 'ai-wybralo-kontrahenta',
    kontekst: { widok: 'converter', ekran: EKRAN_PRZEGLADU },
    pytanie: 'Przy wydatku jest napisane, że kontrahenta wskazało AI. Co mam zrobić?',
    fakty: [['sprawdź', 'sprawdzić'], ['akceptuj', 'zaakceptuj', 'zatwierdź'], ['innego', 'zmień', 'ręcznie']],
    zakazane: ['nie wiem', 'zaksięguje się automatycznie'],
  },
  {
    id: 'ai-nie-odpowiedzialo-wydatki',
    kontekst: { widok: 'converter', ekran: EKRAN_PRZEGLADU },
    pytanie: 'Po konwersji wyskoczyło, że AI nie odpowiedziało i brakuje propozycji kontrahenta. Muszę robić konwersję od nowa?',
    fakty: [['ręcznie'], ['dopasuj ponownie']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'regula-fraza-z-ai',
    kontekst: { widok: 'converter', ekran: EKRAN_PRZEGLADU },
    pytanie: 'W „Powiąż lokal” przy wpłacie z Autopay pole frazy samo się wypełniło nazwiskiem. Skąd ono jest i czy mogę mu ufać?',
    fakty: [['AI'], ['tytuł'], ['sprawdź', 'sprawdzić', 'upewnij']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'regula-nowa-czy-dopisac',
    kontekst: { widok: 'converter', ekran: EKRAN_PRZEGLADU },
    takzeZ: ['adresy', 'pulpit'],
    pytanie: 'Bank zapisał tego samego pana trochę inaczej niż w zeszłym miesiącu. Zrobić mu nową regułę czy dopisać do starej?',
    fakty: [['dopisz', 'dopisać'], ['Dopisz do istniejącej']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'regula-malzenstwo-jeden-lokal',
    kontekst: { widok: 'converter', ekran: EKRAN_PRZEGLADU },
    pytanie: 'Za lokal 12 raz płaci mąż, raz żona, a on ma już regułę. Co wybrać dla niej w „Powiąż lokal”?',
    fakty: [['Nowa reguła', 'nową regułę']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'import-adresow-reguly-odrzucone',
    kontekst: { widok: 'adresy' },
    pytanie: 'Po imporcie adresów z pliku TXT dostałem komunikat, że reguły lokali jednej wspólnoty nie zostały wczytane. Czy straciłem jej reguły i co mam zrobić?',
    fakty: [
      ['dotychczasowe', 'nie straci', 'zostają', 'zostały bez zmian'],
      ['numer wiersza', 'numery wierszy', 'wiersz'],
      ['ponownie', 'jeszcze raz'],
    ],
    zakazane: ['nie wiem'],
  },
  {
    id: 'konto-lokalu-szerokosc',
    kontekst: { widok: 'converter' },
    pytanie: 'Wpisałem konto lokalu w przeglądzie, a pod polem jest ostrzeżenie i decyzja się nie zapisała. Co robić?',
    fakty: [['liczbę znaków', 'zero za dużo', 'o jedno zero', 'znaków po prefiksie'], ['Konto jest poprawne']],
    zakazane: ['nie wiem'],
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
    id: 'nazwy-alternatywne-lista',
    kontekst: { widok: 'kontrahenci' },
    takzeZ: ['converter'],
    pytanie: 'Gdzie zobaczę, jakie inne nazwy ma wpisane kontrahent?',
    fakty: [['alternatywne nazwy', 'nazwy alternatywne'], ['kolumn', 'tabel', 'liście']],
  },
  {
    id: 'kontrahent-po-tytule',
    kontekst: { widok: 'converter' },
    takzeZ: ['kontrahenci'],
    pytanie: 'Założenie lokaty księguje mi się na odbiorcę przelewu zamiast na konto lokat. Jak zrobić, żeby szło po tytule?',
    fakty: [['Kontrahen'], ['cały tytuł', 'całym tytułem', 'dokładnie']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'przelew-miedzy-kontami-wspolnoty',
    kontekst: { widok: 'converter' },
    takzeZ: ['kontrahenci', 'adresy'],
    pytanie: 'Wspólnota Lipowa 1 przelała 5000 zł z eksploatacji na swój fundusz remontowy. Jak zrobić, żeby takie przelewy księgowały się same?',
    fakty: [['Przelewy między własnymi kontami'], ['Adres'], ['Kontrahen']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'kontrahent-tytul-koszt',
    kontekst: { widok: 'converter' },
    takzeZ: ['kontrahenci'],
    pytanie: 'Faktura ma w tytule samo słowo „Winda”, a zapłacona jest firmie, którą mamy w kontrahentach. Na jakie konto pójdzie?',
    fakty: [['firm']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'zadania-okno',
    kontekst: { widok: 'zadania' },
    takzeZ: ['converter', 'pulpit'],
    pytanie: 'Robię coś według opisu z zadania i ciągle muszę do niego wracać. Da się mieć to zadanie cały czas na ekranie?',
    fakty: [['Otwórz w oknie'], ['zostaje', 'widoczn', 'na ekranie']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'przeglad-zwin',
    kontekst: { widok: 'ksiegowania' },
    takzeZ: ['converter', 'kontrahenci', 'pulpit'],
    pytanie: 'Jestem w połowie akceptacji wyciągu i muszę dodać brakującą firmę. Da się wyjść na chwilę, żeby nie klikać wszystkiego od nowa?',
    fakty: [['zwiń', 'zwin', 'kresk'], ['pasek', 'paska', 'pasku']],
    zakazane: ['nie wiem', 'jeszcze raz podjąć'],
  },
  {
    id: 'zadania-tytul',
    kontekst: { widok: 'zadania' },
    takzeZ: ['pulpit', 'kalendarz'],
    pytanie: 'Zrobiłam literówkę w nazwie zadania. Jak to poprawić?',
    fakty: [['Edytuj', 'ołówek']],
    zakazane: ['nie wiem', 'kliknij w tytuł'],
  },
  {
    id: 'zadania-numer',
    kontekst: { widok: 'zadania' },
    takzeZ: ['pulpit', 'kalendarz'],
    pytanie: 'Koleżanka napisała mi „zobacz zadanie #12”. Gdzie widać te numery i czy one się zmieniają?',
    fakty: [['na karcie', 'rogu karty', 'karty'], ['nie zmienia', 'nie zmieniają', 'stały', 'stałe']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'zadania-szukanie',
    kontekst: { widok: 'zadania' },
    takzeZ: ['pulpit', 'converter'],
    pytanie: 'Mam na tablicy mnóstwo zadań. Jak szybko dojść do zadania numer 12?',
    fakty: [['Szukaj', 'wpisz'], ['#12']],
    zakazane: ['nie wiem', 'nie ma wyszukiwania'],
  },
  {
    id: 'zadania-szkic-komentarza',
    kontekst: { widok: 'zadania' },
    takzeZ: ['pulpit', 'ksiegowania'],
    pytanie: 'Pisałam komentarz w zadaniu i niechcący je zamknęłam. Przepadło wszystko?',
    fakty: [['nie przepad', 'czeka', 'zostaje', 'zapisany'], ['otwórz', 'otworzysz', 'wróć']],
    zakazane: ['nie wiem', 'napisać od nowa'],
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
    id: 'wplata-za-strych',
    kontekst: { widok: 'converter' },
    pytanie: 'Ktoś zapłacił za strych i program nie zaksięgował tego sam, czemu?',
    fakty: [['osobne konto', 'inne konto', 'własne konto'], ['sprawdź', 'sprawdzić', 'wpisz']],
    takzeZ: ['pulpit'],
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
    id: 'aktualizacja-blokuje-prace',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Wyskoczyło okno, że muszę zaktualizować aplikację, i nie da się go zamknąć. Mogę to odłożyć na później?',
    fakty: [['nie da się', 'nie można', 'nie ma', 'zablokow', 'blokad'], ['Aktualizuj teraz']],
    zakazane: ['nie wiem', 'stronę pobrań', 'DMG'],
  },
  {
    id: 'co-nowego',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Jaką mam wersję aplikacji i co się w niej zmieniło?',
    fakty: [['13.3.3']],
    narzedzie: 'co_nowego',
  },
  {
    id: 'limit-asystenta',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Ile w tym miesiącu zostało z limitu Pana Funky?',
    fakty: [['20'], ['4,5', '4.5', '15,5', '15.5']],
    narzedzie: 'limit_asystenta',
  },
  {
    id: 'komunikat-bledu',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Wyskoczył mi błąd i nie wiem, co on znaczy. Gdzie mogę o to zapytać?',
    fakty: [['zapytaj pana funky', 'przycisk'], ['okn', 'komunikat']],
  },
  {
    id: 'slownik-dbit',
    kontekst: { widok: 'converter' },
    pytanie: 'Co znaczy CRDT i DBIT w pliku z wyciągiem?',
    fakty: [['wpływ', 'wplyw', 'uznanie', 'przychod'], ['wydat', 'obciążeni', 'obciazeni', 'koszt']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'zebranie-sprawozdanie',
    kontekst: { widok: 'zebrania' },
    pytanie: 'Skąd zebranie bierze sprawozdanie finansowe i czy mogę je wgrać bezpośrednio w zebraniu?',
    fakty: [['sprawozdania'], ['powiąż', 'powiaz', 'wiąże', 'wiaze']],
  },
  {
    id: 'plan-wzrost',
    kontekst: { widok: 'zebrania' },
    pytanie: 'Jak zrobić plan gospodarczy na przyszły rok w zebraniu?',
    fakty: [['wzrost kosztów', 'wzrost kosztow'], ['utwórz plan', 'utworz plan']],
  },
  {
    id: 'kalendarz-zmieniony-termin',
    kontekst: { widok: 'kalendarz' },
    pytanie: 'Karta spotkania ma pomarańczową ramkę „Zmieniony termin spotkania”. Co z tym zrobić?',
    fakty: [['zapoznałem', 'zapoznalem'], ['wszystkim', 'wspólna', 'wspolna']],
  },
  {
    id: 'podpis-pin',
    kontekst: { widok: 'podpis' },
    pytanie: 'Czy muszę wpisywać PIN do karty przy każdym pliku osobno?',
    // The question is about the PIN only; where the signed copy lands is in the base but not what was asked.
    fakty: [['raz']],
  },
  {
    id: 'homebanking-nierozpoznany',
    kontekst: { widok: 'homebanking' },
    pytanie: 'W Homebanking przy pliku pisze „Nierozpoznany”. Co robić?',
    fakty: [['prefiks', 'prefix'], ['banki']],
  },
  {
    id: 'odczyty-folder',
    kontekst: { widok: 'odczyty' },
    pytanie: 'Gdzie lądują pliki po konwersji odczytów liczników?',
    fakty: [['impex'], ['po jednym', 'jeden na wspólnotę', 'jeden na wspolnote']],
  },
  {
    id: 'claude-polaczenie',
    kontekst: { widok: 'settings' },
    takzeZ: ['pulpit', 'ksiegowania'],
    pytanie: 'Jak podłączyć Claude, żeby zapytać go, co jest do zaksięgowania?',
    fakty: [['Połącz z Claude'], ['Claude Desktop'], ['uruchomion', 'włączon']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'claude-windows',
    kontekst: { widok: 'settings' },
    takzeZ: ['pulpit'],
    pytanie: 'Na Windowsie po „Połącz z Claude” każe mi wybrać aplikację i nie widzę tam Claude. Co robić?',
    fakty: [['przeciągnij', 'Przeciągnij'], ['Pobrane']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'claude-zmiany',
    kontekst: { widok: 'settings' },
    takzeZ: ['ksiegowania'],
    pytanie: 'Czy Claude może sam coś zmienić w FileFunky, na przykład zaakceptować transakcje?',
    fakty: [['Pozwól Claude zmieniać dane'], ['poleceni']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'ustawienia-foldery',
    kontekst: { widok: 'settings' },
    pytanie: 'Gdzie ustawię folder, który przeszukuje „Znajdź pliki księgowe”?',
    fakty: [['foldery'], ['tylko ten komputer', 'tylko tego komputera', 'tego komputera', 'tym komputerze', 'na tym komputerze']],
  },
  {
    id: 'ekran-dashboardu',
    kontekst: { widok: 'pulpit', ekran: EKRAN_DASHBOARDU },
    pytanie: 'Dlaczego zadanie o dachu jest w „Wymaga uwagi”, skoro nie ma terminu?',
    fakty: [['W toku'], ['7 dni', '7 dniach', 'siedem'], ['wisi', 'wiszą', 'utknęł', 'długo']],
  },
  {
    id: 'dashboard-progi',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Gdzie zmienię, po ilu dniach zadanie w To do pokazuje się na Pulpicie jako długo wiszące?',
    fakty: [['Administracja'], ['14'], ['hasł']],
  },
  {
    id: 'dashboard-zaksieguj',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Czy mogę oznaczyć wspólnotę w DOM prosto z Pulpitu, bez wchodzenia w Księgowania?',
    fakty: [['Zaksięgowane', '„Z”', 'przycisk Z'], ['DOM']],
  },
  {
    id: 'dashboard-lista-ksiegowan',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Czemu wspólnoty bez wyciągu nie ma na liście w widżecie Księgowania na Pulpicie?',
    fakty: [['K', 'konwersj'], ['Z', 'DOM'], ['pasek', 'pasku', 'Brak wyciągu']],
  },
  {
    id: 'dashboard-kafelki-wylaczony-widzet',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Wyłączyłem widżet Poczta na Pulpicie i zniknął kafelek z liczbą maili. Jak go przywrócić?',
    fakty: [['Widżety'], ['Poczt'], ['zaznacz', 'włącz', 'włączenie']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'dashboard-uwaga-wylaczony-widzet',
    kontekst: { widok: 'pulpit' },
    takzeZ: ['zadania'],
    pytanie: 'Nie chcę widzieć zadań na liście „Wymaga uwagi” na Pulpicie. Da się je wyłączyć?',
    fakty: [['Widżety'], ['Zada'], ['odznacz', 'wyłącz']],
    zakazane: ['nie wiem', 'zostaje bez zmian'],
  },
  {
    id: 'dashboard-tabela-zespolu',
    kontekst: { widok: 'pulpit' },
    takzeZ: ['zadania'],
    pytanie: 'Gdzie na Pulpicie zobaczę, kto z nas ma ile roboty?',
    fakty: [['Widżety'], ['podział na osoby'], ['Zespół']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'dashboard-domyslne-widzety',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Na Pulpicie mam tylko księgowania i zadania, a gdzie maile i spotkania?',
    fakty: [['Widżety'], ['domyślnie'], ['zaznacz', 'włącz']],
    zakazane: ['nie wiem'],
  },
  {
    id: 'dashboard-zalatwione',
    kontekst: { widok: 'pulpit' },
    pytanie: 'Jak z Pulpitu oznaczyć maila jako załatwiony, a zadanie jako gotowe?',
    fakty: [['✓', 'ptaszek', 'ptaszk', 'zielony'], ['Gotowe']],
  },
  {
    id: 'ekran-pulpitu',
    kontekst: { widok: 'converter', zakladka: 'bookings', ekran: EKRAN_PULPITU },
    pytanie: 'Co jest na tej liście i dlaczego ta wspólnota ma znaczek?',
    fakty: [['Wspólnota Testowa 1'], ['niepełny', 'niepelny', 'część miesiąca', 'czesc miesiaca']],
    narzedzie: 'biezacy_ekran',
  },
  {
    id: 'pozew-tytul-kilka-miesiecy',
    kontekst: { widok: 'pozwy' },
    pytanie: 'Wpłata w pozwie ma tytuł „czynsz 08-09.2026”. Na co program ją zaliczy?',
    fakty: [['sierp', '08'], ['wrze', '09'], ['po kolei', 'od najstarsz', 'najpierw']],
  },
  {
    id: 'pozew-od-kiedy',
    kontekst: { widok: 'pozwy' },
    pytanie: 'Część zaległości jest przedawniona — jak ustawić w pozwie, od którego miesiąca liczyć zadłużenie?',
    fakty: [['Licz zadłużenie od'], ['poza tym pozwem', 'poza pozwem', 'bez odsetek', 'nie wchodz']],
  },
  {
    id: 'pozew-historia-z-banku',
    kontekst: { widok: 'pozwy' },
    pytanie: 'Za 2019 nie mamy wyciągów w Księgowaniach. Skąd pozew weźmie tytuły przelewów lokalu?',
    fakty: [['Dołącz historię z banku', 'historię z banku', 'historia z banku', 'historii rachunku'], ['PDF']],
  },
  {
    id: 'pozew-historia-nie-pasuje',
    kontekst: { widok: 'pozwy' },
    pytanie: 'Dołączyłam do pozwu PDF z historii banku, pokazuje 44 przelewy i „nie pasuje”. Dlaczego tabela wpłat się nie zmieniła?',
    fakty: [['całego rachunku', 'wszystkich lokali'], ['przefiltrowan']],
  },
  {
    id: 'pozew-przelew-bez-wplaty',
    kontekst: { widok: 'pozwy' },
    pytanie: 'W pozwie przy grudniu jest „przelewy bez wpłat” — przelew z Księgowań na 1000 zł, a na wydruku konta wpłaty nie ma. Wiem, że wpłata była. Jak ją zaliczyć?',
    fakty: [['Zalicz'], ['wpłata dopisana', 'dopisan', 'spoza wydruku', 'nie ma na wydruku']],
  },
  {
    id: 'pozew-kilka-peseli',
    kontekst: { widok: 'pozwy' },
    pytanie: 'Lokal ma dwóch właścicieli. Jak wpisać w pozwie dwa numery PESEL?',
    fakty: [['Dodaj PESEL']],
  },
  {
    id: 'ekran-pozwu',
    kontekst: { widok: 'pozwy', ekran: EKRAN_POZWU },
    pytanie: 'Dlaczego nie mogę pobrać dokumentu do sądu z tego pozwu?',
    fakty: [['marzec', 'różnic'], ['wersja robocza', 'do uzupełnienia', 'blokuj']],
    narzedzie: 'biezacy_ekran',
  },
  {
    id: 'ekran-kalendarza',
    kontekst: { widok: 'kalendarz', ekran: EKRAN_KALENDARZA },
    pytanie: 'Które spotkanie w tym miesiącu ma problem z materiałami?',
    fakty: [['Zebranie roczne'], ['po terminie']],
    narzedzie: 'biezacy_ekran',
  },
  {
    id: 'ekran-zebrania',
    kontekst: { widok: 'zebrania', ekran: EKRAN_ZEBRANIA },
    pytanie: 'Dlaczego to zebranie nie jest jeszcze „Przygotowane” i czego brakuje?',
    fakty: [['sprawozdani'], ['plan'], ['uchwa']],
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
  {
    id: 'przeglady-termin',
    kontekst: { widok: 'przeglady' },
    pytanie: 'Kominiarz przyjdzie do wspólnoty w innym terminie niż wynika z ostatniego przeglądu. Jak to ustawić i co się stanie z tym terminem po dodaniu nowego przeglądu?',
    fakty: [['ręczn', 'reczn'], ['nowego przeglądu', 'nowy przegląd', 'dodanie przeglądu', 'dodaniu przeglądu'], ['kasuj', 'usuw', 'znika', 'zastąp', 'nadpis']],
  },
  // --- Everyday questions in everyday words, asked from any screen (the "poradnik") ---
  {
    id: 'potocznie-konwersja',
    kontekst: { widok: 'pulpit' },
    takzeZ: ['converter', 'kalendarz', 'settings', 'poczta'],
    pytanie: 'jak przerobić wyciąg z banku na plik do doma?',
    fakty: [['Znajdź pliki księgowe'], ['Księgowania'], ['„K”', '**K**', 'Konwertuj']],
  },
  {
    id: 'potocznie-plik-z-maila',
    kontekst: { widok: 'pulpit' },
    takzeZ: ['converter', 'poczta'],
    pytanie: 'dostałam wyciąg mailem, gdzie go wrzucić?',
    fakty: [['Księgowania'], ['przy wspólnocie']],
  },
  {
    id: 'potocznie-szara-kropka',
    kontekst: { widok: 'pulpit' },
    takzeZ: ['converter', 'adresy', 'kalendarz'],
    pytanie: 'co to za szara kropka obok nazwy wspólnoty',
    fakty: [['nie ma jeszcze żadnego pliku', 'nic nie skonwertowano', 'brakuje wyciągu', 'brak wyciągu', 'brak pliku'], ['nieksięgowaln', 'Znajdź pliki księgowe']],
  },
  {
    id: 'potocznie-urlop',
    kontekst: { widok: 'kalendarz' },
    takzeZ: ['pulpit', 'zadania', 'settings'],
    pytanie: 'Jak zaznaczyć w programie, że w piątek mnie nie będzie?',
    fakty: [['Kalendarz'], ['Nowe spotkanie', 'dwuklik'], ['całe biuro', 'wszyscy']],
  },
  {
    id: 'potocznie-nie-widzi-pliku',
    kontekst: { widok: 'converter' },
    takzeZ: ['pulpit'],
    pytanie: 'ściągnęłam wyciąg a program go nie widzi',
    fakty: [['folder'], ['Znajdź pliki księgowe', 'numer rachunku', 'numeru rachunku', 'numerze rachunku']],
  },
  {
    id: 'potocznie-cofnij',
    kontekst: { widok: 'pulpit' },
    takzeZ: ['converter', 'history', 'zadania'],
    pytanie: 'kliknęłam Z przez pomyłkę, da się to odkręcić?',
    fakty: [['✓', 'Zdejmij', 'ptaszek']],
  },
  {
    id: 'potocznie-zle-konto',
    kontekst: { widok: 'converter' },
    takzeZ: ['pulpit', 'history'],
    pytanie: 'zrobiłam wyciąg na złe konto, co teraz?',
    fakty: [['Odrzuć'], ['jeszcze raz', 'ponownie', 'typem konta']],
  },
  {
    id: 'potocznie-haslo',
    kontekst: { widok: 'settings' },
    takzeZ: ['pulpit', 'poczta'],
    pytanie: 'gdzie zmienię swoje hasło?',
    fakty: [['administrator']],
    nieWiem: false,
  },
  {
    id: 'potocznie-bank-sam',
    kontekst: { widok: 'pulpit' },
    takzeZ: ['converter', 'settings'],
    pytanie: 'czy to samo ściąga wyciągi z banku?',
    fakty: [['Nie łączy się z bankiem', 'nie pobiera', 'sam pobierasz', 'sama pobierasz', 'pobierasz z bankowości', 'pobierz']],
    nieWiem: false,
  },
  {
    id: 'potocznie-nowa-wspolnota',
    kontekst: { widok: 'pulpit' },
    takzeZ: ['converter', 'kontrahenci', 'zebrania'],
    pytanie: 'mamy nową wspólnotę, gdzie ją dopisać?',
    fakty: [['Dodaj adres'], ['rachunk']],
  },
  {
    id: 'potocznie-zadanie-dla-kogos',
    kontekst: { widok: 'pulpit' },
    takzeZ: ['kalendarz', 'poczta'],
    pytanie: 'jak komuś przekazać, żeby coś zrobił do piątku?',
    fakty: [['Zadania'], ['Dodaj zadanie'], ['termin']],
  },
  {
    id: 'asystent-poprawione',
    kontekst: { widok: 'settings' },
    pytanie: 'Poprawiliśmy już ten temat, jak zdjąć pytanie z listy „Do poprawy”?',
    fakty: [['Poprawione'], ['Przywróć', 'cofn', 'Pokaż poprawione']],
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
  // The whole knowledge base: Pan Funky is given only parts of it per question, the judge reads all of it to tell an invented claim from one a part of the base supports.
  const wiedza = POMOC.map(tekstModulu).join('\n\n');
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

/** Offline: which expected facts of the base reach the model without any tool call? */
function sprawdzDostepnoscFaktow(pytania: Pytanie[], args: Args): void {
  if (args.only && !pytania.some((q) => args.only!.has(q.id))) {
    throw new Error('--only: nie ma pytania o takim id.');
  }
  const baza = norm(POMOC.map(tekstModulu).join('\n'));
  let stracone = 0;
  let razem = 0;
  let znakow = 0;
  let promptow = 0;
  for (const p of pytania.filter((q) => !args.only || args.only.has(q.id))) {
    for (const widok of [undefined, ...(p.takzeZ ?? [])]) {
      const skad: AsystentKontekst = widok ? { widok } : p.kontekst;
      // Not the persona and the contents (block 0): they name nearly every button and would hide a miss.
      const kontekst = norm(
        [...promptSystemowy(skad).slice(1).map((b) => b.text), trescPytania(p.pytanie, skad, new Date())].join('\n'),
      );
      promptow++;
      znakow += kontekst.length;
      const zBazy = p.fakty.filter((f) => f.some((alt) => baza.includes(norm(alt))));
      razem += zBazy.length;
      const brakuje = zBazy.filter((f) => !f.some((alt) => kontekst.includes(norm(alt))));
      stracone += brakuje.length;
      if (brakuje.length > 0) {
        console.log(`✗ ${p.id}${widok ? ` (z widoku ${widok})` : ''}: poza promptem ${brakuje.map((f) => `[${f.join(' | ')}]`).join(' ')}`);
      }
    }
  }
  console.log(
    `\nFakty z bazy dostępne bez narzędzia: ${razem - stracone}/${razem} (${pytania.length} pytań, ${promptow} promptów, średnio ${Math.round(znakow / promptow)} znaków).`,
  );
  process.exitCode = stracone > 0 ? 1 : 0;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (process.argv.includes('--recall')) return sprawdzDostepnoscFaktow(PYTANIA, args);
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
    if (p.nieWiem === false && wynik.nieWiem) uwagi.push('oznaczone „nie wiem”, a odpowiedź jest w bazie');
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
