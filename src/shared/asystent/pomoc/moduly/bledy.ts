import type { PomocModul } from '../index';
import { APP_ERRORS } from '../../../app-errors';

/**
 * Every message the app raises on purpose, as the person reads it — built from
 * the catalogue itself, so a new error is in the knowledge base the moment it
 * exists (nothing to keep in step by hand). The texts carry `{name}`
 * placeholders where the app fills in a file, a community or a number.
 */
const MA_NAZWE_PLIKU_KODU = /\.sql\b|\bsrc\/|\.tsx?\b|GTSP-\d/;
const KOMUNIKATY = [
  ...Object.values(APP_ERRORS)
    .map((e) => e.pl.trim())
    .filter((tekst) => !MA_NAZWE_PLIKU_KODU.test(tekst)),
  // The messages that name a database script are for the administrator; the knowledge base stays free of file names.
  'Baza nie ma jeszcze (nazwa tabeli, kolumny albo funkcji) — administrator musi uruchomić w bazie brakujący skrypt przed wydaniem tej wersji. Nic nie zostało zmienione; użytkownik niczego nie naprawi sam — powiadom administratora.',
];
const NA_SEKCJE = 40;

const sekcje = Array.from({ length: Math.ceil(KOMUNIKATY.length / NA_SEKCJE) }, (_, i) => {
  const od = i * NA_SEKCJE;
  const czesc = KOMUNIKATY.slice(od, od + NA_SEKCJE);
  return {
    id: `komunikaty-${i + 1}`,
    tytul: `Katalog komunikatów ${od + 1}–${od + czesc.length}`,
    pytania: [],
    tresc: czesc.map((t) => `- ${t}`).join('\n'),
  };
});

export const BLEDY: PomocModul = {
  id: 'bledy',
  tytul: 'Katalog komunikatów o błędach',
  opis: 'Pełne teksty komunikatów, które aplikacja pokazuje w oknie błędu (konflikt zapisu, sesja, konwerter, podatki, ZUS, podpis…) — po tekście znajdziesz, co znaczą.',
  widoki: [],
  katalog: true,
  sekcje: [
    {
      id: 'jak-czytac',
      tytul: 'Jak czytać komunikat o błędzie',
      pytania: [],
      tresc: `
Gdy użytkownik wklei albo przepisze komunikat z okna błędu, znajdź go w katalogu poniżej (komunikaty różnią się tylko wstawionymi nazwami plików, wspólnot i liczb — w katalogu są to {nazwy w klamrach}) i wyjaśnij, co oznacza i co zrobić. Wiele komunikatów samo mówi, co zrobić — powtórz to prostszymi słowami i dodaj, GDZIE w aplikacji to zrobić (z linkiem „Przejdź do …”). Komunikaty techniczne spoza katalogu (np. z bazy albo systemu plików) zaczynają się od zdania aplikacji, np. „Nie udało się zapisać: …”; ich ogólny sens: problem z połączeniem albo z plikiem — poproś o ponowienie, a przy powtórzeniu o „Szczegóły techniczne” z okna błędu i zgłoszenie administratorowi. Okno błędu ma przyciski „OK” i „Uruchom ponownie”.`,
    },
    ...sekcje,
  ],
};
