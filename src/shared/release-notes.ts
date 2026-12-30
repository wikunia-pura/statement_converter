/**
 * In-app release notes — the content behind the "Co nowego" view and the
 * one-time modal that greets the user after an update.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * ADDING A RELEASE (do this for EVERY version bump, before packaging)
 * ────────────────────────────────────────────────────────────────────────────
 *  1. Bump `version` in package.json.
 *  2. Prepend a new entry at the TOP of RELEASES with the same version string.
 *     The app matches `getAppVersion()` against these entries, so a missing or
 *     mistyped version means the user simply never sees the notes.
 *  3. Write it for someone who has never opened the feature:
 *       • `where`  — the exact click path (menu item → section → button label),
 *                    using the labels visible in the UI, not internal names.
 *       • `steps`  — what to click, and what happens after each click (`then`).
 *       • `expect` — the result, the caveats, where the output lands.
 *     A highlight with no `where`/`steps` is only acceptable for changes the
 *     user cannot click (performance, cost, background jobs).
 *  4. Keep the newest release first; the rest stays as browsable history.
 *  5. An entry describes ONLY its own version. Never merge an earlier release's
 *     highlights into the new one, however fresh it is; that one keeps its entry.
 *
 * Content is authored in Polish (the app's users are Polish housing-community
 * accountants). LocalizedText accepts an { pl, en } object where a translation
 * is worth the effort; plain strings are shown as-is in both languages.
 */

export type ReleaseNotesLanguage = 'pl' | 'en';

/** Either one string used for every language, or a per-language pair. */
export type LocalizedText = string | { pl: string; en: string };

export function loc(text: LocalizedText, language: ReleaseNotesLanguage): string {
  return typeof text === 'string' ? text : (text[language] ?? text.pl);
}

/** Drives the badge colour and label on a highlight card. */
export type HighlightKind = 'new' | 'improved' | 'fixed';

/** One click of a walkthrough: what to do, and what the app does back. */
export interface ReleaseStep {
  /** The action, phrased imperatively: "Kliknij «Dodaj pliki»". */
  do: LocalizedText;
  /** What the user sees afterwards — omit only when nothing visible happens. */
  then?: LocalizedText;
}

export interface ReleaseHighlight {
  /** Stable id (kebab-case), used as the React key and the anchor. */
  id: string;
  kind: HighlightKind;
  /** Icon name from components/Icon.tsx. */
  icon: string;
  title: LocalizedText;
  /** One sentence: what this is. */
  summary: LocalizedText;
  /** Longer "why it matters" paragraphs. */
  details?: LocalizedText[];
  /** Click path, rendered as breadcrumb chips: ['Konwerter', 'Akceptacja']. */
  where?: LocalizedText[];
  /** Numbered walkthrough. */
  steps?: ReleaseStep[];
  /** What to expect afterwards — results, files produced, limits. */
  expect?: LocalizedText[];
  /** A single callout under the card. */
  note?: { type: 'tip' | 'warning'; text: LocalizedText };
}

/** Headline number on the release hero (e.g. "4" / "nowe funkcje"). */
export interface ReleaseStat {
  value: LocalizedText;
  label: LocalizedText;
}

export interface Release {
  /** Must match package.json exactly, e.g. '5.7.0'. */
  version: string;
  /** ISO date, YYYY-MM-DD. */
  date: string;
  title: LocalizedText;
  /** One-liner under the title. */
  tagline: LocalizedText;
  stats?: ReleaseStat[];
  highlights: ReleaseHighlight[];
}

export const RELEASES: Release[] = [
  {
    version: '16.3.1',
    date: '2026-12-30',
    title: 'Rozmowa z Claude o księgowaniach, akceptacja zwijana do paska i ostrzeżenie o podwójnej zapłacie',
    tagline:
      'Claude Desktop może zajrzeć do FileFunky i powiedzieć, co jest gotowe do zaksięgowania. Przegląd transakcji schowasz do paska, gdy musisz coś sprawdzić w innym widoku. Aplikacja ostrzega, gdy faktura wygląda na zapłaconą dwa razy, i gdy w tytule wpłaty jest inny lokal niż rozpoznany. Kontrahenta, z którym już nie pracujecie, wyłączysz bez usuwania.',
    stats: [
      { value: '6', label: 'nowych funkcji' },
      { value: '4', label: 'usprawnienia' },
    ],
    highlights: [
      {
        id: 'przeglad-pasek',
        kind: 'new',
        icon: 'minus',
        title: 'Przegląd transakcji zwiniesz do paska i wrócisz do niego później',
        summary:
          'Brakuje kontrahenta albo chcesz coś sprawdzić w Adresach? Zwiń przegląd, zrób to i wróć. Żadna decyzja nie przepada.',
        where: ['Księgowania', 'Przegląd transakcji', 'Zwiń do paska'],
        steps: [
          { do: 'W prawym górnym rogu Przeglądu transakcji kliknij kreskę obok krzyżyka.', then: 'Przegląd chowa się do paska „Akceptacja” z nazwą wspólnoty, na dole po prawej.' },
          { do: 'Przejdź do dowolnego widoku, np. dodaj brakującego kontrahenta.', then: 'Pasek zostaje na ekranie.' },
          { do: 'Kliknij pasek.', then: 'Przegląd otwiera się w tym samym miejscu, z Twoimi decyzjami. Nowy kontrahent jest już na listach wyboru.' },
          { do: 'Wydatki, które nadal nie mają kontrahenta, przelicz przyciskiem „Dopasuj ponownie”.' },
        ],
        expect: [
          'Poprawione w międzyczasie konto kontrahenta albo reguła lokalu są uwzględnione po powrocie. Gdy usuniesz kontrahenta lub regułę, takie pozycje wracają do decyzji, a aplikacja powie, ile ich jest.',
          'Naraz może trwać jedna konwersja. Następną zaczniesz po dokończeniu tej z paska.',
        ],
        note: { type: 'warning', text: 'Pasek nie przetrwa zamknięcia aplikacji ani wylogowania. Niedokończony wyciąg trzeba wtedy skonwertować od nowa. Krzyżyk nadal odrzuca decyzje.' },
      },
      {
        id: 'druga-zaplata',
        kind: 'new',
        icon: 'alert-triangle',
        title: 'Ostrzeżenie, gdy faktura wygląda na zapłaconą dwa razy',
        summary:
          'Wspólnota zapłaciła już temu odbiorcy tę samą kwotę? W Przeglądzie transakcji zobaczysz żółtą ramkę z datą i tytułem poprzedniej zapłaty.',
        where: ['Księgowania', 'Przegląd transakcji'],
        steps: [
          { do: 'Przeczytaj ramkę „Możliwa druga zapłata tej samej faktury”.', then: 'Widać datę i tytuł poprzedniej zapłaty.' },
          { do: 'Kliknij „Akceptuj”.', then: 'Pozycja księguje się jak zwykle, bo pieniądze naprawdę wyszły z konta.' },
          { do: 'Porównaj obie zapłaty z fakturami. Ta sama faktura? Poproś odbiorcę o zwrot albo zaliczenie na następną.' },
        ],
        expect: [
          'Ramka pojawia się, gdy oba tytuły mają ten sam numer faktury albo okres, a zapłaty dzielą najwyżej ok. 2 miesiące. Gdy numerów nie da się porównać, wystarczy ta sama kwota w ciągu 13 dni.',
          'Porównywane są tylko wyciągi tej samej wspólnoty skonwertowane w FileFunky. Drugiej zapłaty na inną kwotę aplikacja nie zauważy.',
        ],
      },
      {
        id: 'inny-lokal-w-tytule',
        kind: 'improved',
        icon: 'shield',
        title: 'Wpłata czeka, gdy w tytule jest inny lokal niż rozpoznany',
        summary:
          'Ktoś mieszka pod 49, a płaci „za lokal 110”? Aplikacja nie zgaduje, tylko pokazuje oba numery i czeka na Twoją decyzję.',
        where: ['Księgowania', 'Przegląd transakcji'],
        steps: [
          { do: 'Przeczytaj ramkę „W tytule jest inny lokal niż rozpoznany” i ustal, za który lokal jest wpłata.' },
          { do: 'Za rozpoznany? Kliknij „Akceptuj”. Za inny? Wpisz go w polu „Numer mieszkania”.', then: 'Wpłata idzie na wybrany lokal.' },
          { do: 'Ta osoba płaci tak co miesiąc? Zapisz regułę.', then: 'Następnym razem lokal z reguły podpowie się sam.' },
        ],
        expect: ['Czeka też numer rozcięty przez bank, np. „m8 9” zamiast „m89”. Sprawdź go w PDF albo w adresie płatnika.'],
      },
      {
        id: 'kontrahent-nieaktywny',
        kind: 'new',
        icon: 'ban',
        title: 'Kontrahent, z którym już nie pracujecie: „Nieaktywny” zamiast usuwania',
        summary:
          'Nieaktywny kontrahent zostaje w słowniku, ale aplikacja nie dopasowuje go do przelewów i nie ma go na listach wyboru.',
        where: ['Kontrahenci i konta', 'Oznacz jako nieaktywnego'],
        steps: [
          { do: 'Znajdź kontrahenta i kliknij w jego wierszu przekreślone kółko.', then: 'Wiersz szarzeje i dostaje plakietkę „Nieaktywny”.' },
          { do: 'Pomyłka? Kliknij w tym wierszu strzałkę cofania („Przywróć jako aktywnego”).', then: 'Kontrahent wraca do księgowania.' },
        ],
        expect: [
          'Import z DOM odświeży jego dane, ale go nie włączy.',
          'Zmiana dotyczy całego biura. Wcześniejsze konwersje się nie zmieniają.',
        ],
      },
      {
        id: 'przelewy-wlasne',
        kind: 'new',
        icon: 'wallet',
        title: 'Przelewy między kontami tej samej wspólnoty księgują się same',
        summary:
          'Np. z eksploatacji na fundusz remontowy. Aplikacja poznaje je po numerach kont, a nie po tytule, na obu wyciągach.',
        where: ['Kontrahenci i konta', 'Edytuj', 'Przelewy między własnymi kontami'],
        steps: [
          { do: 'Otwórz do edycji wpis z kontem, na które mają iść takie przelewy.' },
          { do: 'Zaznacz typ „Przelewy między własnymi kontami” i kliknij „Zapisz”.', then: 'Działa od następnej konwersji, dla wszystkich.' },
          { do: 'W Adresach sprawdź, czy wspólnota ma wpisane oba konta i czy każde ma inny typ, np. „Eksploatacja” i „Fundusz remontowy”.' },
        ],
        expect: [
          'Ten typ może mieć tylko jeden wpis. Dopóki nikt go nie zaznaczy, nic się nie zmienia.',
          'Nie działa na wyciągach z Santandera, bo ten bank nie podaje numeru drugiego konta.',
        ],
      },
      {
        id: 'claude',
        kind: 'new',
        icon: 'bot',
        title: 'Zapytaj Claude, co jest do zaksięgowania',
        summary:
          'Połącz FileFunky z aplikacją Claude Desktop i pytaj zwykłymi słowami, np. „co jest gotowe do zaksięgowania?”. Za Twoją zgodą Claude skonwertuje też wyciąg i przygotuje plik do DOM.',
        where: ['Ustawienia', 'Claude', 'Połącz z Claude'],
        steps: [
          { do: 'Zainstaluj Claude Desktop ze strony claude.ai/download i zaloguj się na swoje konto Claude.' },
          { do: 'W FileFunky otwórz Ustawienia → Claude i kliknij „Połącz z Claude”.', then: 'Na Macu Claude Desktop od razu pokazuje okno instalacji. Na Windowsie otwiera się folder Pobrane z plikiem FileFunky.mcpb.' },
          { do: 'Na Windowsie przeciągnij ten plik na otwarte okno Claude Desktop.', then: 'Claude pokazuje okno instalacji.' },
          { do: 'Potwierdź je przyciskiem „Install”.', then: 'Gotowe. Robisz to raz na każdym komputerze.' },
          { do: 'Zadaj w Claude Desktop pytanie, np. „Co jest w FileFunky gotowe do zaksięgowania?”.' },
          {
            do: 'Claude ma też coś zmieniać? Zaznacz w tej samej sekcji „Pozwól Claude zmieniać dane”.',
            then: 'Robi to tylko na Twoje wyraźne polecenie, a Claude Desktop pyta o zgodę przed zmianą. O niepewnych transakcjach decydujesz Ty.',
          },
        ],
        expect: [
          'Bez tej zgody Claude tylko odczytuje dane.',
          'FileFunky musi być uruchomione, z zalogowanym kontem. Nie działa z telefonu ani z Claude w przeglądarce.',
          'Pliku do DOM Claude nie wgra. To robisz jak dotąd.',
          'Co zostało zmienione, widać na liście „Ostatnie zmiany z Claude”.',
        ],
        note: { type: 'warning', text: 'To, o co pytasz, także nazwy płatników, kwoty i tytuły przelewów, trafia do Claude na Twoim koncie. Gdy Claude pyta o zgodę na zmianę, nie wybieraj „Zawsze zezwalaj”.' },
      },
      {
        id: 'kontrola-osoba',
        kind: 'new',
        icon: 'users',
        title: 'Kontrola księgowań AI: widać, kto zajmuje się którym PDF-em',
        summary: 'Przypisz PDF do siebie albo do kogoś innego. Od razu widać też te, których nikt jeszcze nie wziął.',
        where: ['Księgowania', 'Księgowania', 'Kontrola księgowań AI'],
        steps: [
          { do: 'Na początku wiersza kliknij puste kółko z napisem „Nieprzypisane” i wybierz „Przypisz do mnie” albo osobę z listy.', then: 'Imię widzi cały zespół.' },
          { do: 'Kliknij „Niepodjęte” albo „Moje” nad listą.', then: 'Zostają PDF-y bez osoby albo tylko przypisane do Ciebie.' },
        ],
        expect: ['Pomarańczowa liczba przy tytule to PDF-y całego zespołu, które czekają na zrobienie.', 'Lista otwiera się teraz na „Wszystkie”.'],
        note: { type: 'warning', text: 'Przypisana osoba nie dostaje powiadomienia. Daj jej znać, np. na Czacie.' },
      },
      {
        id: 'poczta-kosz-oszustwo',
        kind: 'improved',
        icon: 'mail',
        title: 'Poczta: spam osobno, Kosz na 30 dni i ostrzeżenie przed oszustwem',
        summary:
          'W Spamie są już tylko reklamy i oszustwa. Podziękowania i informacje mają własną kolejkę „Do wiadomości”, a usunięty spam da się odzyskać.',
        where: ['Poczta'],
        steps: [
          { do: 'Usunięty spam znajdziesz pod kafelkiem „Kosz”. Kliknij „Przywróć, to nie spam”.', then: 'Mail wraca do poczty, a następne od tego nadawcy nie trafią do Spamu.' },
          { do: 'Widzisz pomarańczowy znaczek „Możliwe oszustwo”? Otwórz mail i przeczytaj, co wygląda podejrzanie. Nie płać i nie klikaj w linki, dopóki nie zadzwonisz do nadawcy pod numer, który biuro zna.' },
          { do: 'AI wskazało złą osobę? Przypisz mail właściwej.', then: 'Przy następnym mailu od tego samego adresu w podobnej sprawie AI podpowie tę osobę.' },
          { do: 'Ocena AI się nie zgadza? Kliknij „Ponów analizę”.', then: 'Nowa ocena zastępuje poprzednią. Wybranej już osoby i wspólnoty nie zmienia.' },
        ],
        expect: [
          'Kosz trzyma maile 30 dni, potem usuwa je na stałe.',
          'AI rozpoznaje imiona w każdej formie („Pani Katarzyno” to Kasia) i czyta zeskanowane PDF-y, gdy sam mail nic nie mówi.',
          'Brak znaczka nie znaczy, że mail jest bezpieczny. Nowy numer konta kontrahenta zawsze potwierdź telefonicznie.',
        ],
      },
      {
        id: 'pulpit-powiadomienia-naraz',
        kind: 'improved',
        icon: 'bell',
        title: 'Pulpit: wszystkie powiadomienia oznaczysz albo usuniesz jednym kliknięciem',
        summary: 'W prawym górnym rogu kolumny „Powiadomienia” są dwie ikony, takie same jak pod dzwonkiem.',
        where: ['Pulpit', 'Powiadomienia'],
        steps: [
          { do: 'Kliknij ptaszek w kółku.', then: 'Wszystkie powiadomienia są oznaczone jako przeczytane.' },
          { do: 'Kliknij kosz.', then: 'Lista jest pusta. Zadania, maile i spotkania zostają.' },
        ],
        note: { type: 'warning', text: 'Kosz czyści listę od razu, bez pytania i bez cofania.' },
      },
      {
        id: 'brak-wyciagow',
        kind: 'improved',
        icon: 'eye',
        title: 'Drobne zmiany, które ułatwiają czytanie',
        summary: 'Kafelek „Brak plików” w Księgowaniach nazywa się teraz „Brak wyciągów”, bo właśnie wyciągu brakuje.',
        expect: [
          'Lista kontrahentów ma kolumnę „Alternatywne nazwy”, każda nazwa w osobnej linii.',
          'Okno zadania jest większe, tak duże jak okno Czatu.',
        ],
      },
    ],
  },
  {
    version: '16.2.0',
    date: '2026-12-29',
    title: 'Czerwona kropka na ikonie, gdy coś na Ciebie czeka, oraz numery i wyszukiwarka zadań',
    tagline:
      'Ikona FileFunky pokazuje, gdy masz nieprzeczytaną wiadomość albo powiadomienie, także przy zamkniętym oknie. Każde zadanie ma stały numer i znajdziesz je wyszukiwarką, a zaczęty komentarz już nie przepada. Wiadomości z Czatu oznaczysz jako przeczytane bez otwierania rozmowy, a zrobione PDF-y Kontroli księgowań znikają z listy.',
    stats: [
      { value: '3', label: 'nowe funkcje' },
      { value: '3', label: 'usprawnienia' },
    ],
    highlights: [
      {
        id: 'lampka-na-ikonie',
        kind: 'new',
        icon: 'bell',
        title: 'Czerwona kropka na ikonie programu, gdy coś na Ciebie czeka',
        summary:
          'Ikona FileFunky pokazuje, że masz nieprzeczytane powiadomienie albo wiadomość na Czacie. Widać to bez otwierania aplikacji.',
        where: ['pasek zadań Windows', 'ikona FileFunky'],
        steps: [
          {
            do: 'Spójrz na ikonę FileFunky na pasku zadań. Gdy okno aplikacji jest zamknięte, szukaj jej przy zegarze.',
            then: 'Czerwona kropka: jest coś nowego. Po najechaniu na ikonę przy zegarze widać, ile jest nieprzeczytanych.',
          },
          { do: 'Otwórz aplikację i zajrzyj pod dzwonek i pod ikonę czatu obok niego.', then: 'Kropka gaśnie, gdy przy obu nie ma już czerwonej liczby.' },
          { do: 'Chcesz zgasić ją od razu? Kliknij „Oznacz wszystkie jako przeczytane” pod dzwonkiem, a potem pod ikoną czatu.' },
        ],
        expect: [
          'Nowa wiadomość z Czatu zapala kropkę zwykle po 20–40 sekundach, także zwykła wiadomość w grupie i w kanale biura.',
          'Na Macu w Docku jest liczba zamiast kropki.',
          'Kropki nie da się wyłączyć.',
        ],
        note: { type: 'tip', text: 'Nie widzisz ikony przy zegarze? Kliknij tam strzałkę „^” — Windows chowa pod nią część ikon.' },
      },
      {
        id: 'zadania-numer-szukanie',
        kind: 'new',
        icon: 'search',
        title: 'Zadania mają numery i wyszukiwarkę',
        summary:
          'Każde zadanie ma stały numer, np. #12. Wystarczy powiedzieć „zadanie 12”, a każdy je znajdzie.',
        where: ['Zadania', 'Szukaj po numerze, tytule lub opisie…'],
        steps: [
          { do: 'Spójrz na lewy górny róg karty zadania.', then: 'Szary napis, np. #12, to numer zadania. Ten sam numer jest po otwarciu zadania i na Pulpicie.' },
          { do: 'Wpisz „#12” w pole „Szukaj po numerze, tytule lub opisie…” nad tablicą.', then: 'Zostaje tylko to zadanie.' },
          { do: 'Nie znasz numeru? Wpisz słowa z tytułu albo opisu.', then: 'Karty zawężają się podczas pisania. Pole czyści krzyżyk.' },
        ],
        expect: [
          'Numer nigdy się nie zmienia. Mają go też zadania dodane wcześniej.',
          'Szukanie działa razem z filtrami. Gdy zadania nie widać, kliknij „Wyczyść filtry”.',
          'Zadania z archiwum nie pokażą się na tablicy, ale liczba przy „Zarchiwizowane” mówi, ile pasujących tam jest.',
          'Komentarze i nazwy załączników nie są przeszukiwane.',
        ],
      },
      {
        id: 'zadania-klik-w-karte',
        kind: 'improved',
        icon: 'clipboard',
        title: 'Zadanie otwierasz kliknięciem w dowolne miejsce karty',
        summary: 'Także w tytuł. Lekkie drgnięcie myszy przy kliknięciu nie przestawia już karty.',
        where: ['Zadania', 'karta zadania'],
        steps: [
          { do: 'Kliknij kartę w dowolnym miejscu poza przyciskami.', then: 'Otwiera się zadanie: pełny opis, pliki i komentarze.' },
          { do: 'Żeby zmienić tytuł albo opis, najedź na kartę i kliknij ołówek („Edytuj”).', then: 'Otwiera się formularz zadania.' },
        ],
        note: { type: 'warning', text: 'Tytułu nie zmienisz już klikając go na karcie. Osobę, termin i priorytet dalej zmieniasz od razu na karcie.' },
      },
      {
        id: 'szkic-komentarza',
        kind: 'improved',
        icon: 'message-square',
        title: 'Zaczęty komentarz nie przepada',
        summary:
          'Zamkniesz zadanie w połowie pisania? Tekst czeka w polu komentarza, razem z oznaczonymi osobami. Tak samo pod mailem w Poczcie.',
        where: ['Zadania', 'karta zadania', 'Komentarze'],
        steps: [
          { do: 'Zacznij pisać komentarz i zamknij zadanie, widok albo całą aplikację.', then: 'Aplikacja o nic nie pyta, tekst jest zapamiętany.' },
          { do: 'Otwórz to samo zadanie ponownie.', then: 'Tekst jest w polu. Dokończ go i kliknij „Dodaj komentarz”.' },
        ],
        expect: ['Szkic jest tylko na tym komputerze i widzisz go tylko Ty. Nikt nie dostaje powiadomienia, dopóki nie dodasz komentarza.', 'Niepotrzebny szkic usuniesz, czyszcząc pole.'],
      },
      {
        id: 'czat-oznacz-przeczytane',
        kind: 'new',
        icon: 'check-double',
        title: 'Czat: oznacz wiadomości jako przeczytane bez otwierania rozmowy',
        summary: 'Jednym kliknięciem wyzerujesz licznik nieprzeczytanych, dla jednej rozmowy albo dla wszystkich.',
        where: ['góra menu bocznego', 'ikona z dymkami obok dzwonka'],
        steps: [
          { do: 'Kliknij ikonę z dymkami obok dzwonka.', then: 'Otwiera się lista rozmów z nowymi wiadomościami.' },
          { do: 'Kliknij ptaszek po prawej stronie rozmowy albo ptaszek w kółku na górze listy.', then: 'Pierwszy oznacza jedną rozmowę, drugi wszystkie.' },
        ],
        expect: [
          'Pod ostatnią wiadomością w grupie najedź na napis, np. „Odczytane: 3 z 7”, a zobaczysz nazwiska.',
          'Okno Czatu ma teraz ten sam rozmiar co okno Pana Funky.',
        ],
        note: { type: 'warning', text: 'Autor zobaczy wtedy, że wiadomość jest odczytana. Tego nie da się cofnąć.' },
      },
      {
        id: 'kontrola-zrobione',
        kind: 'improved',
        icon: 'file-check',
        title: 'Kontrola księgowań AI: zrobione PDF-y znikają z listy',
        summary: 'Na liście zostaje tylko to, co jeszcze czeka. Zrobione wrócą jednym kliknięciem.',
        where: ['Księgowania', 'Księgowania', 'Kontrola księgowań AI'],
        steps: [
          { do: 'Popraw w DOM to, co wypisano w PDF-ie, i kliknij „Oznacz jako zrobione”.', then: 'PDF znika z listy, u wszystkich.' },
          { do: 'Chcesz do niego wrócić? Kliknij „Pokaż zrobione” po prawej stronie paska.', then: 'Zrobione PDF-y są na dole listy. Pomyłkę cofniesz, klikając w wierszu zielone „Zrobione”.' },
        ],
        expect: ['Uśmiechnięta lama i „Nic do zrobienia” znaczą, że nie masz żadnego PDF-a do przejrzenia.'],
      },
    ],
  },
  {
    version: '16.1.0',
    date: '2026-12-29',
    title: 'Czat pokazuje, kto jest przy komputerze i kto odczytał, a zadanie masz pod ręką w osobnym oknie',
    tagline:
      'Na Czacie widać, kto jest przy komputerze i kto przeczytał Twoją wiadomość, a czat ma własną ikonę, liczbę nieprzeczytanych i powiadomienia. Zadanie otworzysz w oknie, które zostaje na ekranie, gdy pracujesz gdzie indziej. Pulpit pokazuje na start tylko Księgowania i Zadania, resztę włączasz sam.',
    stats: [
      { value: '3', label: 'nowe funkcje' },
      { value: '2', label: 'usprawnienia' },
    ],
    highlights: [
      {
        id: 'czat-powiadomienia',
        kind: 'new',
        icon: 'bell',
        title: 'Czat ma własną ikonę, liczbę nieprzeczytanych i powiadomienia',
        summary:
          'Gdy ktoś napisze tylko do Ciebie albo oznaczy Cię @, dostaniesz powiadomienie na ekranie, także przy zamkniętym oknie, gdy aplikacja działa w tle. Czat nie miesza się już z powiadomieniami pod dzwonkiem.',
        where: ['góra menu bocznego', 'ikona z dymkami obok dzwonka'],
        steps: [
          { do: 'Spójrz na ikonę z dymkami obok dzwonka.', then: 'Czerwona liczba to nieprzeczytane wiadomości.' },
          { do: 'Kliknij ją i wybierz rozmowę.', then: 'Rozmowa się otwiera, a po przeczytaniu znika z tej listy.' },
          {
            do: 'Ta sama liczba jest na kółku z dymkami w prawym dolnym rogu, obok Pana Funky. Gdy kółko przeszkadza, najedź na nie i kliknij krzyżyk.',
            then: 'Kółko znika na tym komputerze. Pomyłkę cofa „Cofnij” przez 10 sekund, a później przycisk z okiem u góry okna Czatu.',
          },
        ],
        expect: [
          'Powiadomienie przychodzi zwykle po 20–40 sekundach. Zwykła wiadomość w grupie i w kanale biura zwiększa samą liczbę.',
          'Powiadomienia o wiadomościach do Ciebie wyłączysz w Ustawienia → Powiadomienia. Oznaczenia @ powiadamiają zawsze.',
          'Kółko Pana Funky chowa się tak samo, krzyżykiem.',
        ],
        note: { type: 'tip', text: 'Gdy sprawa w grupie jest pilna, oznacz osobę przez @, inaczej nie dostanie powiadomienia.' },
      },
      {
        id: 'czat-obecnosc-odczyt',
        kind: 'new',
        icon: 'check-circle',
        title: 'Czat: kto jest przy komputerze i kto odczytał wiadomość',
        summary:
          'Kropka przy osobie mówi, czy jest teraz przy komputerze, a ptaszki przy Twojej wiadomości, czy została przeczytana.',
        where: ['menu boczne', 'Czat'],
        steps: [
          {
            do: 'Otwórz „Czat” i spójrz na kropkę przy osobie.',
            then: 'Zielona: jest przy komputerze. Pomarańczowa: od ponad 5 minut nikt nie dotyka komputera. Szara: aplikacja jest wyłączona albo komputer śpi.',
          },
          {
            do: 'Wyślij wiadomość i spójrz na ptaszki obok godziny.',
            then: 'Jeden szary: nikt jeszcze nie odczytał. Dwa szare: część osób. Dwa fioletowe: wszyscy.',
          },
          { do: 'W grupie najedź myszą na ptaszki.', then: 'Widać nazwiska: kto odczytał, a kto jeszcze nie.' },
        ],
        expect: [
          'Osoba, która nie ma jeszcze tej wersji, nie ma kropki.',
          'Kropka odświeża się z opóźnieniem do 2–3 minut. Zapamiętywana jest tylko ostatnia chwila przy komputerze, bez historii.',
          'Inni tak samo widzą Ciebie i to, że odczytałaś lub odczytałeś ich wiadomość. Nie da się tego wyłączyć.',
        ],
      },
      {
        id: 'zadanie-w-oknie',
        kind: 'new',
        icon: 'clipboard',
        title: 'Zadanie w osobnym oknie — masz je przed oczami w każdym widoku',
        summary:
          'Pracujesz według opisu z zadania? Otwórz je w małym oknie, które zostaje na ekranie, gdy przejdziesz np. do Księgowań.',
        where: ['Zadania', 'karta zadania', 'Otwórz w oknie'],
        steps: [
          { do: 'Kliknij kartę zadania, a potem „Otwórz w oknie” (ikona pinezki).', then: 'Zadanie otwiera się w oknie na dole po prawej: opis, pliki i komentarze.' },
          { do: 'Przejdź do innego widoku.', then: 'Okno zostaje. Komentarz napiszesz od razu w nim.' },
          { do: 'Gdy coś zasłania, kliknij pasek na górze okna.', then: 'Okno zwija się do samego tytułu, a drugi klik je rozwija.' },
        ],
        expect: ['Otwarte może być jedno zadanie naraz, a okno znika po zamknięciu aplikacji.'],
      },
      {
        id: 'pulpit-domyslne-widzety',
        kind: 'improved',
        icon: 'home',
        title: 'Pulpit na start: tylko Księgowania i Zadania',
        summary:
          'Kalendarz, Poczta, Przeglądy i tabela „Zespół — podział na osoby” są domyślnie wyłączone. Lista „Wymaga uwagi” pokazuje tylko rzeczy z włączonych widżetów.',
        where: ['Pulpit', 'Widżety'],
        steps: [
          { do: 'Kliknij „Widżety” u góry Pulpitu.', then: 'Otwiera się lista widżetów i tabela zespołu.' },
          { do: 'Zaznacz to, co chcesz widzieć.', then: 'Od razu pojawia się widżet, jego liczniki i jego pozycje w „Wymaga uwagi”.' },
        ],
        expect: ['Jeśli widżety były już ustawiane na tym komputerze, wybór zostaje. Tylko tabelę zespołu trzeba włączyć.'],
        note: {
          type: 'warning',
          text: 'Nie widzisz już na Pulpicie maili, spotkań albo przeglądów po terminie? Nic nie zginęło: włącz ich widżet albo wejdź do modułu.',
        },
      },
      {
        id: 'wplaty-ai-pewnosc',
        kind: 'improved',
        icon: 'bot',
        title: 'Wpłaty: AI rzadziej pyta o oczywiste lokale, a wątpliwe zatrzymuje',
        summary:
          'Gdy w tytule jest „lokal nr 57”, AI ufa temu także wtedy, gdy płatnik mieszka pod innym adresem. Numer, który wygląda na datę, kwotę albo kod pocztowy, czeka na Ciebie.',
        where: ['Konwersja', 'Przegląd transakcji'],
        expect: [
          'Wpłata tylko za strych, piwnicę, garaż albo miejsce postojowe czeka na akceptację, bo może mieć osobne konto.',
          'Gdy w opisie są dwa różne lokale, AI podpowiada jeden z nich, a Ty decydujesz.',
        ],
      },
    ],
  },
  {
    version: '16.0.0',
    date: '2026-12-28',
    title: 'Czat w aplikacji, reguły, które księgują same, i Kontrola księgowań AI ze Ściągawką',
    tagline:
      'Z biurem porozmawiasz na Czacie w aplikacji. Sprawdzone reguły lokali księgują wpłaty bez pytania, a gdy w przelewie jest inny lokal niż w regule, aplikacja Cię zatrzyma. „Kontrola księgowań AI” daje każdemu PDF z rzeczami do poprawy, a „Ściągawka” mówi, na kogo uważać. Nakładające się wyciągi i niewłaściwe pliki są wyłapywane przed księgowaniem, wydatkom AI podpowiada kontrahenta, a PDF-y otwierają się w aplikacji.',
    stats: [
      { value: '13', label: 'nowych funkcji' },
      { value: '6', label: 'usprawnień' },
      { value: '3', label: 'poprawki' },
    ],
    highlights: [
      {
        id: 'czat',
        kind: 'new',
        icon: 'messages',
        title: 'Czat ze współpracownikami w aplikacji',
        summary:
          'Napiszesz do jednej osoby, do grupy albo do całego biura (kanał „Biuro INTER-EJ”) bez wychodzenia z FileFunky. Wyślesz też zdjęcie, plik i emotkę.',
        where: ['menu boczne', 'Czat'],
        steps: [
          { do: 'Kliknij „Czat” w menu po lewej albo kółko z dymkami w prawym dolnym rogu.', then: 'W prawym dolnym rogu otwiera się okno z listą rozmów.' },
          {
            do: 'Kliknij osobę, „Biuro INTER-EJ” albo „Nowa grupa”.',
            then: 'Rozmowę z osobą widzicie tylko Wy dwoje, grupę — jej członkowie, a „Biuro INTER-EJ” czytają wszyscy.',
          },
          { do: 'Napisz wiadomość i naciśnij Enter. Żeby kogoś zawołać, wpisz @ i pierwsze litery imienia.', then: 'Oznaczona osoba dostaje powiadomienie na ekranie.' },
          { do: 'Plik dodasz spinaczem, przeciągnięciem na rozmowę albo wklejeniem zrzutu ekranu.', then: 'Zdjęcie widać od razu jako miniaturę.' },
        ],
        expect: [
          'Najwyżej 10 plików w wiadomości, każdy do 5 MB. Swoją wiadomość usuniesz koszem; wysłanej nie da się poprawić.',
          'Okno czatu jest szersze niż w wersji 16.0.0. Jeszcze większe zrobi je przycisk „Powiększ okno” u góry.',
        ],
      },
      {
        id: 'kontrola-ksiegowan',
        kind: 'new',
        icon: 'file-check',
        title: 'Kontrola księgowań AI — PDF z rzeczami do poprawy, osobno dla każdego',
        summary:
          'Zaksięgowane przelewy są sprawdzane, a wynik to krótki PDF dla konkretnej osoby: co poprawić w DOM, gdzie to znaleźć i na jakie konto przenieść.',
        where: ['Księgowania', 'Księgowania', 'Kontrola księgowań AI'],
        steps: [
          { do: 'Wejdź w „Księgowania”.', then: 'Pod banerem miesiąca jest pasek „Kontrola księgowań AI” z Twoimi PDF-ami.' },
          { do: 'Kliknij „Otwórz PDF”.', then: 'Plik otwiera się w podglądzie w aplikacji, stamtąd go wydrukujesz.' },
          { do: 'Popraw w DOM to, co wypisano, i kliknij „Oznacz jako zrobione”.', then: 'Wiersz robi się zielony i schodzi na dół listy. Widzą to wszyscy.' },
        ],
        expect: ['Aplikacja niczego nie poprawia sama. Gdy nie ma jeszcze żadnego PDF-a, paska nie widać.'],
      },
      {
        id: 'sciagawka',
        kind: 'new',
        icon: 'file-text',
        title: 'Ściągawka: na kogo uważać przy księgowaniu',
        summary:
          'Jedna wspólna lista osób i firm, przy których łatwo o pomyłkę: kto płaci za kilka lokali, kto wnosi opłatę na osobne konto i czyj numer w adresie myli.',
        where: ['Księgowania', 'Księgowania', 'Ściągawka'],
        steps: [{ do: 'Na banerze miesiąca kliknij „Ściągawka”.', then: 'Otwiera się PDF z listą. Jest taki sam w każdym miesiącu i dla każdego.' }],
        expect: ['Listy nie zmienia się w aplikacji, a aplikacja z niej nie korzysta: to ściąga dla Ciebie.'],
      },
      {
        id: 'reguly-pewne',
        kind: 'new',
        icon: 'shield',
        title: 'Reguły pewne: sprawdzone wpłaty księgują się same',
        summary:
          'Gdy reguła lokalu sprawdziła się w 3 różnych miesiącach bez ani jednego wyjątku, aplikacja uznaje ją za pewną i nie pyta już o te wpłaty.',
        where: ['Konwersja', 'Przegląd transakcji'],
        steps: [
          { do: 'Konwertuj wyciąg jak zwykle.', then: 'Wpłaty z reguł pewnych są w zwiniętej sekcji „Zatwierdzone automatycznie z reguł pewnych”. Każdą możesz cofnąć przyciskiem „Wróć do akceptacji”.' },
          { do: 'Przy pozostałych wpłatach z reguł kliknij „Akceptuj wszystkie z reguł”.', then: 'Po potwierdzeniu wszystkie zwykłe trafienia reguł są zaakceptowane naraz.' },
        ],
        expect: [
          'Pewność nadasz też ręcznie („Oznacz jako pewną”) i cofniesz („Cofnij pewność”) w Adresach, przy regułach lokali.',
          'Reguła na kilka lokali oraz na firmę płacącą za wiele osób (np. InPost) nigdy nie będzie pewna.',
          'Gdy przy sprawdzonej regule wybierzesz coś innego, aplikacja zapyta „Na pewno inaczej niż reguła?”.',
        ],
      },
      {
        id: 'inny-lokal-niz-regula',
        kind: 'new',
        icon: 'alert-triangle',
        title: 'Ostrzeżenie, gdy w przelewie jest inny lokal niż w regule',
        summary:
          'Reguła mówi 150, a w tytule jest „lokal 200”? Taka wpłata nie zaksięguje się sama, nawet z reguły pewnej — czeka z żółtą ramką, która podaje oba numery.',
        where: ['Konwersja', 'Przegląd transakcji'],
        steps: [
          { do: 'Jeśli rację ma reguła, kliknij „Akceptuj”.', then: 'Aplikacja zapamięta ten drugi numer i więcej o niego nie zapyta.' },
          { do: 'Jeśli wpłata jest za drugi lokal, wpisz go w polu „Numer mieszkania”.', then: 'Wpłata idzie na ten lokal, a kolejne wpłaty z tej reguły znów czekają na akceptację.' },
        ],
        expect: ['Gdy w przelewie nie ma żadnego numeru (samo „czynsz”), decyduje reguła — popraw ją, gdy płatnik zmieni lokal.'],
      },
      {
        id: 'nowa-czy-dopisac',
        kind: 'new',
        icon: 'user-plus',
        title: '„Powiąż lokal” podpowiada: nowa reguła czy dopisać do istniejącej',
        summary:
          'Gdy płatnik ma już regułę, tylko bank zapisał go inaczej, aplikacja sama to zauważy i zaproponuje dopisanie frazy zamiast drugiej reguły.',
        where: ['Konwersja', 'Przegląd transakcji', 'Powiąż lokal'],
        steps: [
          { do: 'Przy wpłacie kliknij „Powiąż lokal”.', then: 'Jeśli płatnik ma regułę, zaznaczone jest „Dopisz do istniejącej” z wpisaną już frazą.' },
          { do: 'Sprawdź lokal i kliknij „Dopisz frazę”. Jeśli to ktoś inny (np. małżonek), wybierz „Nowa reguła”.', then: 'Wpłata z regułą na jeden lokal jest od razu zaakceptowana.' },
        ],
        expect: ['Gdy aplikacja nie rozpozna nazwiska, pyta AI. AI tylko podpowiada, zapisujesz zawsze Ty.'],
      },
      {
        id: 'reguly-ostrzezenia',
        kind: 'new',
        icon: 'alert-circle',
        title: 'Reguły lokali: ostrzeżenia przed zapisem i podpowiedź frazy',
        summary:
          'Aplikacja zatrzyma regułę, która wygląda na pomyłkę: za krótka fraza, data we frazie, konto z zerem za dużo albo płatnik księgowany dotąd na inny lokal.',
        where: ['Adresy', 'Reguły numeru lokalu'],
        steps: [
          { do: 'Dodaj albo zmień regułę i kliknij „Zapisz”.', then: 'Gdy coś się nie zgadza, nad przyciskiem jest powód.' },
          { do: 'Popraw regułę albo, jeśli wszystko się zgadza, kliknij „Zapisz mimo to”.' },
        ],
        expect: [
          'Reguły na pośrednika płatności (Autopay, Revolut, Przelewy24), urząd dzielnicy i komornika nie da się zapisać, bo płacą za różne osoby. Użyj nazwiska z tytułu przelewu.',
          'Gdy w „Powiąż lokal” nie ma czego podpowiedzieć, frazę proponuje AI — sprawdź ją przed zapisem.',
        ],
      },
      {
        id: 'wydatki-ai',
        kind: 'new',
        icon: 'bot',
        title: 'Wydatki: AI proponuje kontrahenta, a Ty zatwierdzasz',
        summary:
          'Gdy aplikacja nie rozpozna odbiorcy po nazwie, pyta AI już w trakcie konwersji. Propozycja nigdy nie księguje się sama — czeka na Twoje „Akceptuj”.',
        where: ['Konwersja', 'Przegląd transakcji', 'Wydatki'],
        steps: [
          { do: 'Przy wydatku z dopiskiem, że kontrahenta wskazało AI, sprawdź nazwę i konto.' },
          { do: 'Kliknij „Akceptuj” albo wybierz innego kontrahenta z listy.', then: 'Wydatek trafia do pliku księgowego na wybrane konto.' },
          { do: 'Żeby aplikacja sama rozpoznawała go następnym razem, zapisz nazwę z przelewu jako nazwę alternatywną kontrahenta.' },
        ],
        expect: [
          'Gdy tytuł przelewu zawiera konto innego kontrahenta niż dopasowany, wydatek też czeka, a właściwego podpowiada jeden klik.',
          'Gdy AI nie odpowie, konwersja i tak się kończy, a aplikacja mówi, że części propozycji brakuje.',
        ],
      },
      {
        id: 'nakladajace-sie-wyciagi',
        kind: 'new',
        icon: 'copy',
        title: 'Nakładające się wyciągi — koniec z podwójnym księgowaniem tych samych dni',
        summary: 'Jeden wyciąg kończy się 18., a drugi zaczyna 15.? Aplikacja pokaże wspólne dni, zanim zaksięgujesz je dwa razy.',
        where: ['Księgowania', 'Księgowania'],
        steps: [
          { do: 'Szukaj pomarańczowego znaczka „Nakładające się wyciągi” przy wspólnocie.', then: 'Po najechaniu widać oba pliki, ich okresy i wspólne dni.' },
          { do: 'Zbędną konwersję odrzuć: „⋯” → „Odrzuć”. Potem pobierz z banku właściwy okres.' },
        ],
        expect: ['Przed konwersją i przed oznaczeniem w DOM takiego pliku pojawia się okno „Sprawdź, zanim zaksięgujesz”. To ostrzeżenie, nie blokada.'],
      },
      {
        id: 'pozwy-historia-z-banku',
        kind: 'new',
        icon: 'scale',
        title: 'Pozwy sądowe: historia z banku w PDF i wpłaty dopisane ręcznie',
        summary:
          'Gdy starych wyciągów nie ma w Księgowaniach, dołącz PDF historii rachunku — aplikacja odczyta z niego tytuły przelewów. Brakującą na wydruku wpłatę dopiszesz ręcznie.',
        where: ['Pozwy sądowe', 'pozew', 'Wpłaty miesiąc po miesiącu'],
        steps: [
          { do: 'Przeciągnij PDF historii na pole „Przeciągnij PDF historii z banku albo kliknij, żeby wybrać”.', then: 'AI odczytuje przelewy, a każdy jest jeszcze sprawdzany w tekście PDF-a.' },
          { do: 'Żeby dopisać wpłatę, najedź na miesiąc i kliknij „+” w kolumnie wpłat, wpisz kwotę i naciśnij Enter.', then: 'Miesiąc dostaje znaczek „wpłata dopisana”, a dokument wymienia takie wpłaty w uwagach.' },
          { do: 'Gdy przelew jest w Księgowaniach, a na wydruku go brak, kliknij przy nim „Zalicz”.' },
        ],
        expect: ['PDF do 50 stron, z tekstem (nie skan). Przelewy, których nie da się potwierdzić, są pomijane i policzone.'],
      },
      {
        id: 'zglos-zle-rozpoznanie',
        kind: 'new',
        icon: 'flag',
        title: 'Zgłoś złe rozpoznanie jednym kliknięciem',
        summary: 'Aplikacja źle rozpoznała wpłatę albo wydatek? Wyślij zgłoszenie z karty transakcji — wszystkie dane dołączą się same.',
        where: ['Konwersja', 'Przegląd transakcji'],
        steps: [
          { do: 'Na karcie transakcji kliknij „Zgłoś złe rozpoznanie”.' },
          { do: 'Napisz, czego się spodziewasz, i kliknij „Wyślij zgłoszenie”.', then: 'Na tablicy Zadania powstaje zadanie z danymi transakcji i plikiem wyciągu.' },
        ],
        expect: ['Zgłoszenie nie zmienia konwersji: decyzję przy tej pozycji i tak trzeba podjąć.'],
      },
      {
        id: 'podglad-pdf',
        kind: 'new',
        icon: 'eye',
        title: 'PDF-y otwierają się w aplikacji',
        summary: 'Każdy PDF (wyciąg, załącznik, wygenerowany dokument) otwiera się w podglądzie w tym samym oknie. Stamtąd go wydrukujesz i zapiszesz.',
        steps: [
          { do: 'Otwórz dowolny PDF.', then: 'Podgląd zasłania okno aplikacji; zamykasz go przyciskiem „Zamknij” albo klawiszem Esc.' },
          { do: 'Wolisz Adobe Readera? Kliknij „Otwórz w innym programie” na pasku nad plikiem.' },
        ],
        where: ['w całej aplikacji'],
      },
      {
        id: 'blokada-starej-wersji',
        kind: 'new',
        icon: 'download',
        title: 'Nowa wersja: najpierw aktualizacja, potem praca',
        summary: 'Od tej wersji aplikacja sprawdza aktualizacje przy starcie i co godzinę. Gdy jest nowsza, prosi o jej zainstalowanie i do tego czasu wstrzymuje pracę.',
        where: ['okno „Zaktualizuj aplikację, żeby pracować dalej”'],
        steps: [{ do: 'Kliknij „Aktualizuj teraz”.', then: 'Aplikacja pobiera wersję, instaluje ją i uruchamia się ponownie.' }],
        expect: ['Gdy aktualizacja się nie uda (np. brak internetu), kliknij „Pracuj dalej”. Aplikacja spróbuje znowu po godzinie.'],
        note: { type: 'warning', text: 'Okno może pojawić się w trakcie pracy, więc nie zostawiaj na później niezapisanych formularzy.' },
      },
      {
        id: 'pliki-w-pobranych',
        kind: 'improved',
        icon: 'folder',
        title: 'Pliki z chmury zapisują się w Pobranych',
        summary: 'Plik, którego nie ma na Twoim komputerze, zapisuje się w folderze „Pobrane” i od razu otwiera. Zostaje tam, dopóki go nie usuniesz.',
        where: ['Księgowania', 'Historia', 'Otwórz'],
        expect: ['Kolejne „Otwórz” otwiera tę samą kopię. Gdy w Pobranych jest już inny plik o tej nazwie, nowy dostaje numer.'],
      },
      {
        id: 'kontrahent-po-tytule',
        kind: 'improved',
        icon: 'coins',
        title: 'Konto po tytule przelewu: lokaty, przelewy własne, koszty zarządu',
        summary: 'Gdy cały tytuł przelewu jest nazwą wpisu w Kontrahentach (np. „Założenie lokaty Overnight”), wydatek idzie na konto tego wpisu, a nie na konto odbiorcy.',
        where: ['Kontrahenci'],
        steps: [
          { do: 'Dodaj wpis, którego nazwa albo nazwa alternatywna to dokładnie cały tytuł przelewu, i podaj konto.', then: 'Kolejne przelewy o tym tytule księgują się na to konto same.' },
        ],
        expect: ['Działa dla kont zaczynających się od 1 albo 2, oprócz firm (201). Faktura z tytułem „Winda” dalej idzie na konto firmy, której płacisz.'],
      },
      {
        id: 'wrzuc-wyciag',
        kind: 'improved',
        icon: 'upload',
        title: '„Wrzuć wyciąg” pilnuje właściwego pliku i miesiąca',
        summary: 'Zanim wrzucisz plik ręcznie, aplikacja sprawdza folder wyciągów, bo może już tam jest. Nie przyjmie też wyciągu z innego miesiąca ani pliku, który nie jest wyciągiem tego banku.',
        where: ['Księgowania', 'Księgowania', 'ikona wrzucania wyciągu przy wspólnocie'],
        steps: [
          { do: 'Kliknij ikonę wrzucania wyciągu przy wspólnocie.', then: 'Jeśli wyciąg jest już w folderze, wystarczy „Konwertuj znalezione”.' },
          { do: 'W przeciwnym razie potwierdź i przeciągnij plik.', then: 'Gdy plik jest nie ten, w polu od razu widać powód.' },
        ],
      },
      {
        id: 'pan-funky-potoczne',
        kind: 'improved',
        icon: 'sparkles',
        title: 'Pan Funky lepiej rozumie zwykłe pytania',
        summary: 'Możesz pytać potocznie („gdzie jest historia?”, „co znaczy szare kółko?”) z dowolnego miejsca w aplikacji. Pan Funky zna też wszystkie nowości z tej wersji.',
        where: ['menu boczne', 'Pan Funky'],
        expect: ['Zła odpowiedź? Kliknij 👎 — trafi na listę do poprawy.'],
      },
      {
        id: 'bledy-przy-przycisku',
        kind: 'improved',
        icon: 'info',
        title: 'Błędy widać tam, gdzie klikasz',
        summary: 'Komunikat o błędzie w formularzu jest teraz tuż nad przyciskami, a nie poza ekranem. Komunikaty konwersji mówią, co się stało i co kliknąć dalej.',
        where: ['w całej aplikacji'],
      },
      {
        id: 'ksiegowania-drobne',
        kind: 'improved',
        icon: 'file-pdf',
        title: 'Drobne usprawnienia Księgowań i Pulpitu',
        summary:
          'Pliki PDF mają ikonę PDF zamiast spinacza. „Odrzuć” służy do każdej konwersji, której nie należy księgować: duplikatu, testu albo pomyłki. Przełącznik „Używaj AI przy konwersji” jest teraz w Ustawieniach, w Administracji.',
        where: ['Księgowania / Pulpit / Ustawienia'],
      },
      {
        id: 'bnp-zakres-dat',
        kind: 'fixed',
        icon: 'landmark',
        title: 'BNP Paribas: plik za zakres dat czytany w całości',
        summary: 'Z pliku BNP pobranego za wybrany zakres dat aplikacja czytała tylko ostatni dzień. Teraz czyta wszystkie dni.',
        where: ['Księgowania', 'Księgowania'],
        steps: [
          { do: 'Sprawdź swoje wcześniejsze konwersje z plików BNP pobranych za zakres dat.', then: 'Wyciągi BNP za cały miesiąc były czytane poprawnie.' },
          { do: 'Gdy brakuje w nich wpłat, a konwersji nie ma jeszcze w DOM, kliknij „⋯” → „Odrzuć” i skonwertuj ten sam plik jeszcze raz.' },
        ],
        note: { type: 'warning', text: 'Gdy konwersja jest już w DOM, najpierw sprawdź tam ten ostatni dzień, żeby nie zaksięgować go drugi raz.' },
      },
      {
        id: 'uszkodzony-xml',
        kind: 'fixed',
        icon: 'x-circle',
        title: 'Uszkodzony albo niewłaściwy plik zatrzymuje konwersję',
        summary: 'Urwany plik XML (BNP, BOŚ), plik innego formatu albo wyciąg bez operacji nie kończy się już „udaną” konwersją z brakami — aplikacja mówi, co jest nie tak.',
        where: ['Konwersja'],
      },
      {
        id: 'reguly-swieze-dane',
        kind: 'fixed',
        icon: 'refresh',
        title: 'Reguły lokali: zmiana koleżanki już nie ginie',
        summary: 'Zapis adresu albo reguły nie kasuje oznaczenia „Pewna”, liczników ani zmian zrobionych w tym czasie na innym komputerze.',
        where: ['Adresy', 'Reguły numeru lokalu'],
      },
    ],
  },
  {
    version: '15.1.0',
    date: '2026-12-23',
    title: 'Pozwy sądowe: kilka PESEL-i i liczenie zadłużenia od wybranego miesiąca',
    tagline:
      'W Pozwach sądowych wpiszesz PESEL każdego właściciela lokalu i wskażesz, od którego miesiąca liczyć zadłużenie, a przelew za kilka miesięcy (np. „08-09.2026”) pokrywa właśnie te miesiące. Suma do zapłaty w ZUS pokazuje grosze, a okno Pana Funky da się powiększyć.',
    stats: [
      { value: '2', label: 'nowe funkcje' },
      { value: '2', label: 'usprawnienia' },
      { value: '1', label: 'poprawka' },
    ],
    highlights: [
      {
        id: 'pozwy-od-miesiaca',
        kind: 'new',
        icon: 'calendar',
        title: 'Pozwy sądowe: „Licz zadłużenie od” — wcześniejsze zaległości poza pozwem',
        summary:
          'W pozwie wskażesz miesiąc, od którego liczymy zadłużenie. Zaległości sprzed niego (np. przedawnione albo dochodzone w innej sprawie) zostają poza pozwem — bez należności głównej i bez odsetek.',
        where: ['Pozwy sądowe', 'pozew', 'Zasady wyliczenia', 'Licz zadłużenie od'],
        steps: [
          {
            do: 'Otwórz pozew i rozwiń sekcję „Zasady wyliczenia”.',
            then: 'Obok „Dzień płatności czynszu” i „Odsetki na dzień” jest pole „Licz zadłużenie od”, domyślnie „Od najstarszej zaległości”.',
          },
          {
            do: 'Wybierz z listy miesiąc, od którego ma liczyć się pozew.',
            then: 'Pod polem pojawia się notka „Poza tym pozwem: … zł zaległości sprzed …”, a rozliczenie pokazuje należność i odsetki tylko od wybranego miesiąca.',
          },
          { do: 'Kliknij „Zapisz”.', then: 'Wybór zostaje w pozwie; dokument DOCX i PDF podaje kwotę poza pozwem.' },
        ],
        expect: [
          'Wpłaty dalej rozliczamy na całym koncie lokalu, więc pokrywają też starsze zaległości — tak jak w księgach.',
          'Należność w pozwie plus kwota „poza pozwem” dalej zgadza się z saldem końcowym z wydruku konta.',
        ],
      },
      {
        id: 'pozwy-kilka-peseli',
        kind: 'new',
        icon: 'users',
        title: 'Pozwy sądowe: PESEL każdego właściciela lokalu',
        summary: 'Gdy lokal ma kilku właścicieli, w dłużniku wpiszesz PESEL każdego z nich — dokument pokazuje wszystkie numery.',
        where: ['Pozwy sądowe', 'pozew', 'Dłużnik', 'PESEL'],
        steps: [
          {
            do: 'W sekcji „Dłużnik” kliknij „Dodaj PESEL” obok pola PESEL.',
            then: 'Pojawia się kolejne pole; każdy numer sprawdzamy cyfrą kontrolną.',
          },
          { do: 'Zbędne pole usuniesz krzyżykiem obok niego.' },
        ],
        expect: ['Wcześniejsze pozwy z jednym PESEL-em otwierają się bez zmian. Wyszukiwarka na liście pozwów znajduje pozew po każdym z numerów.'],
      },
      {
        id: 'pozwy-tytul-kilka-miesiecy',
        kind: 'improved',
        icon: 'scale',
        title: 'Pozwy sądowe: przelew za kilka miesięcy pokrywa te miesiące',
        summary:
          'Tytuł przelewu, który wskazuje kilka miesięcy (np. „08-09.2026” albo „czynsz za lipiec i sierpień”), pokrywa po kolei właśnie te miesiące, a nie najstarszą zaległość.',
        where: ['Pozwy sądowe', 'pozew', 'Wpłaty miesiąc po miesiącu'],
        expect: [
          'Przy wpłacie widać np. „Auto: 08.2026, 09.2026 (z tytułu)”. Nadwyżka ponad te miesiące idzie na najstarszą zaległość.',
          'Wybór, który ktoś już wcześniej ustawił przy wpłacie ręcznie, zostaje bez zmian.',
        ],
        note: {
          type: 'tip',
          text: 'Zapisany pozew z takim przelewem może pokazać „Wyliczenie różni się od zapisanego” — sprawdź rozliczenie i kliknij „Zapisz”, żeby pobrać dokument.',
        },
      },
      {
        id: 'zus-grosze',
        kind: 'fixed',
        icon: 'shield',
        title: 'ZUS: suma do zapłaty z groszami',
        summary: 'Na liście rozliczeń ZUS kwota „Do zapłaty” pokazuje grosze, zamiast zaokrąglać do pełnych złotych — składki płaci się co do grosza.',
        where: ['Podatki', 'ZUS'],
      },
      {
        id: 'pan-funky-okno',
        kind: 'improved',
        icon: 'sparkles',
        title: 'Pan Funky: większe okno czatu i podgląd zdjęć',
        summary: 'Okno czatu powiększysz prawie na całą wysokość ekranu, a wysłane zdjęcie otworzysz w pełnym rozmiarze.',
        where: ['Pan Funky (prawy dolny róg)'],
        steps: [
          {
            do: 'W nagłówku czatu kliknij przycisk „Powiększ okno czatu”.',
            then: 'Okno rośnie prawie na całą wysokość ekranu; ten sam przycisk je pomniejsza. Wybór zostaje na tym komputerze.',
          },
          { do: 'Kliknij miniaturę zdjęcia wysłanego w rozmowie.', then: 'Zdjęcie otwiera się w pełnym rozmiarze.' },
        ],
        expect: ['„Nowa rozmowa” jest teraz przyciskiem z napisem w nagłówku czatu.'],
      },
    ],
  },
  {
    version: '15.0.0',
    date: '2026-12-22',
    title: '„Niepełny miesiąc” liczony z samego pliku wyciągu i ciągłości sald',
    tagline:
      'Widżet Księgowania pokazuje stan miesiąca na jednym pasku i listę tylko tych wspólnot, przy których jest coś do zrobienia. „Niepełny miesiąc” bierze dni z pliku wyciągu i sald, a wyciąg zeskanowany na innym komputerze przekonwertujesz z jego kopii w chmurze.',
    stats: [
      { value: '2', label: 'usprawnienia' },
      { value: '1', label: 'poprawka' },
    ],
    highlights: [
      {
        id: 'pulpit-ksiegowania-stan',
        kind: 'improved',
        icon: 'bar-chart',
        title: 'Widżet Księgowania: stan miesiąca na jednym pasku i lista tego, co faktycznie czeka',
        summary:
          'Widżet „Księgowania · miesiąc” pokazuje pasek podzielony na stany wszystkich wspólnot (W DOM, Do oznaczenia (Z), Do konwersji (K), Błędy, Brak wyciągu, Nieksięgowalne), a pod nim listę „Do konwersji i oznaczenia w DOM” — tylko wspólnoty, przy których możesz coś zrobić od razu.',
        details: [
          'Na liście najpierw są wspólnoty do oznaczenia w DOM (Z), potem do konwersji (K); w każdej grupie najpierw te z priorytetem, potem alfabetycznie. Wspólnot bez wyciągu na liście nie ma — widać je na pasku jako „Brak wyciągu”.',
          'W trybie „Moje” pasek i lista liczą tylko wspólnoty, które księgujesz.',
        ],
        where: ['Pulpit', 'widżet „Księgowania”'],
        steps: [
          {
            do: 'Najedź na kawałek paska albo pozycję legendy pod nim.',
            then: 'Podpowiedź mówi, ile wspólnot jest w tym stanie.',
          },
          {
            do: 'Kliknij kawałek paska albo pozycję legendy, np. „Do oznaczenia (Z)”.',
            then: 'Otwiera się okienko z wierszami tych wspólnot — tymi samymi co w Księgowaniach, z przyciskami K / Z / ✓.',
          },
          {
            do: 'Kliknij „Pokaż w Księgowaniach” na dole okienka.',
            then: 'Przechodzisz do Księgowania → zakładka „Księgowania” na ten miesiąc, z włączonym filtrem tego stanu.',
          },
          {
            do: 'Na liście „Do konwersji i oznaczenia w DOM” kliknij nazwę wspólnoty.',
            then: 'Otwiera się okienko z jej wierszem z Księgowań. „Pokaż w Księgowaniach” na dole przenosi do Księgowań z tą wspólnotą wpisaną w wyszukiwarkę.',
          },
        ],
        expect: ['Gdy nie ma nic do konwersji ani do oznaczenia, lista mówi to wprost, a pasek nadal pokazuje cały miesiąc.'],
      },
      {
        id: 'niepelny-miesiac-z-pliku',
        kind: 'improved',
        icon: 'calendar',
        title: '„Niepełny miesiąc” liczony z pliku wyciągu i sald, nie z dat operacji',
        summary:
          'Dni, za które jest wyciąg, aplikacja bierze z samego pliku (.sta, .xml, .exp), a gdy bank podaje tylko dzień końca (ING, Alior, PKO SA) — z ciągłości sald z poprzednim wyciągiem konta. Spokojny pierwszy tydzień bez wpłat nie robi już z miesiąca „niepełnego”.',
        details: [
          'Nie ma żadnej tolerancji poza sobotami, niedzielami i świętami: wyciąg wyeksportowany od 3. zamiast od 1. dnia (w dzień roboczy) zawsze da znaczek „Niepełny miesiąc”. W BOŚ, gdzie zakres wpisuje się ręcznie, nie pomija się nawet weekendu.',
          'Gdy saldo otwarcia nie zgadza się z saldem zamknięcia poprzedniego wyciągu, między wyciągami brakuje operacji — podpowiedź znaczka podaje oba salda.',
          'Paczka raportów PKO BP („Raporty_MT940_…zip”) bierze okres z nazwy nadanej przez bank — także stara konwersja, której paczki nie ma już ani na tym komputerze, ani w chmurze (wtedy z nazwy pliku zapisanej przy konwersji). Wyciągi jednego rachunku liczą się razem po numerze rachunku, nawet gdy pliki księgowe nazwano inaczej (np. „Eksploatacja_2” i „Eksploatacja”).',
        ],
        where: ['Księgowania', 'zakładka „Księgowania”'],
        steps: [
          {
            do: 'Najedź na znaczek „Niepełny miesiąc” przy wspólnocie.',
            then: 'Podpowiedź pokazuje okresy wyciągów i brakujące dni albo niezgodne salda.',
          },
          {
            do: 'Jeśli przy wspólnocie jest szary znaczek „Okres niepotwierdzony”, najedź na niego.',
            then: 'Widać okresy znane tylko z dat operacji — pliku wyciągu nie ma ani na tym komputerze, ani w chmurze. To nie jest „Niepełny miesiąc” i nie liczy się do jego filtra.',
          },
        ],
        expect: [
          'Starsze konwersje uzupełniają się same w tle przy otwarciu Księgowań — z pliku na tym komputerze albo z jego kopii w chmurze.',
        ],
        note: {
          type: 'tip',
          text: 'Przy „Okres niepotwierdzony” zajrzyj do wyciągu w banku — zwykle po prostu nie było operacji na początku albo końcu miesiąca.',
        },
      },
      {
        id: 'konwersja-z-chmury',
        kind: 'fixed',
        icon: 'download',
        title: 'Wyciąg zeskanowany na innym komputerze konwertuje się z kopii w chmurze',
        summary:
          'Przycisk K przy wyciągu, którego nie ma na tym komputerze, nie kończy się już błędem „nie znaleziono pliku” — aplikacja pobiera kopię wyciągu z chmury i konwertuje ją.',
        where: ['Księgowania', 'zakładka „Księgowania”', 'przycisk K'],
        steps: [
          {
            do: 'Kliknij K przy wspólnocie, której wyciąg zeskanował inny komputer.',
            then: 'Konwersja rusza jak zwykle; w historii zostaje oryginalna ścieżka pliku.',
          },
        ],
        note: {
          type: 'warning',
          text: 'Komunikat „Wyciągu … nie ma na tym komputerze ani w chmurze” znaczy, że tamten komputer nie zdążył wysłać pliku do chmury albo plik przeniesiono lub usunięto. Przekonwertuj go na komputerze, na którym jest, albo skopiuj go do folderu wyciągów.',
        },
      },
    ],
  },
  {
    version: '14.5.0',
    date: '2026-12-21',
    title: 'Nowy Pulpit — wszystko, co czeka na Ciebie albo na zespół, na jednym ekranie',
    tagline:
      'Pulpit to teraz pierwszy ekran z licznikami, listą „Wymaga uwagi”, powiadomieniami i widżetami modułów (Księgowania, Zadania, Kalendarz, Poczta, Przeglądy): zadanie, maila i wspólnotę załatwisz bez wychodzenia z niego, w trybie „Moje” albo „Zespół”. Lista wspólnot miesiąca przeniosła się do Księgowania → zakładka „Księgowania”.',
    stats: [
      { value: '4', label: 'nowe funkcje' },
      { value: '1', label: 'usprawnienie' },
    ],
    highlights: [
      {
        id: 'pulpit-dashboard',
        kind: 'new',
        icon: 'home',
        title: 'Nowy Pulpit — co czeka na Ciebie we wszystkich modułach, na jednym ekranie',
        summary:
          'Pulpit nie jest już listą wspólnot: pokazuje liczniki (nieoznaczone w DOM, zadania po terminie i długo wiszące, spotkania dziś, maile do obsłużenia, przeglądy po terminie), listę „Wymaga uwagi” ułożoną od najpilniejszego, powiadomienia i widżety modułów. Na start włączone są Księgowania i Zadania; Kalendarz, Pocztę i Przeglądy włączasz w „Widżety”.',
        details: [
          'Lista „Wymaga uwagi” zbiera w grupach: po terminie, zaległe w DOM (do 3 miesięcy wstecz), dziś, zadania, które długo wiszą w jednej kolumnie, i maile do obsłużenia. W każdej grupie na górze jest to, co czeka najdłużej.',
          'Pełna lista wspólnot miesiąca — kafelki, filtry, banki, notatki, K / Z / ✓ — jest teraz w menu Księgowania → zakładka „Księgowania”.',
        ],
        where: ['Pulpit (pierwszy ekran albo klik w logo FF)'],
        steps: [
          {
            do: 'Uruchom aplikację albo kliknij logo FF w lewym górnym rogu.',
            then: 'Otwiera się Pulpit: u góry rząd liczników, pod nim „Wymaga uwagi” i „Powiadomienia”, niżej widżety modułów.',
          },
          {
            do: 'Kliknij licznik, np. „Zadania po terminie”.',
            then: 'Lista „Wymaga uwagi” pokazuje tylko te pozycje. Ponowny klik w licznik (albo krzyżyk przy nazwie filtra) pokazuje wszystko.',
          },
          {
            do: 'Kliknij „Widżety” u góry, zaznacz, które pokazać, i strzałkami ustaw ich kolejność.',
            then: 'Pulpit od razu się przestawia; wybór jest zapamiętany na tym komputerze.',
          },
        ],
        expect: [
          'Dane odświeżają się same co 5 minut; kółeczko obok „Widżety” odświeża je od razu.',
          'Kliknięcie powiadomienia otwiera rzecz: zadanie i spotkanie w okienku na Pulpicie, maila w Poczcie, księgowanie w Księgowaniach.',
        ],
      },
      {
        id: 'pulpit-akcje',
        kind: 'new',
        icon: 'check-circle',
        title: 'Akcje prosto z Pulpitu: zadanie gotowe, mail załatwiony, wspólnota zaksięgowana',
        summary:
          'Najczęstsze rzeczy zrobisz bez przechodzenia do modułu. Pulpit oferuje te same akcje co moduł — ani jednej więcej.',
        where: ['Pulpit', 'widżety'],
        steps: [
          {
            do: 'W widżecie Zadania kliknij zielony ✓ na końcu wiersza.',
            then: 'Zadanie przechodzi do „Gotowe”. Status, termin i osobę zmienisz w tym samym wierszu, a klik w tytuł otwiera kartę zadania w okienku.',
          },
          {
            do: 'W widżecie Poczta (włączysz go w „Widżety”) kliknij wiersz maila.',
            then: 'Mail otwiera się w okienku — ten sam widok co w Poczcie, z kartą AI i przyciskami. Zielony ✓ w wierszu oznacza maila jako załatwiony od razu.',
          },
          {
            do: 'Na liście „Do konwersji i oznaczenia w DOM” w widżecie Księgowania kliknij przycisk na końcu wiersza wspólnoty: K (konwersja) albo Z („Zaksięgowane”).',
            then: 'Działa dokładnie jak w Księgowaniach. Klik w nazwę wspólnoty otwiera jej wiersz z Księgowań w okienku, a menu „⋯” ma priorytet, uwagę i „Pokaż w Księgowaniach”.',
          },
        ],
        expect: [
          'Osoba stoi tuż przed przyciskiem na końcu wiersza; za długie imię i nazwisko kończy się „…”.',
        ],
      },
      {
        id: 'pulpit-zespol',
        kind: 'new',
        icon: 'users',
        title: 'Zespół / Moje — całe biuro albo Twoje sprawy',
        summary:
          '„Moje” pokazuje tylko to, co jest Twoje: wspólnoty, które księgujesz, Twoje zadania, spotkania i maile. „Zespół” pokazuje wszystko, z osobą przy każdej pozycji, a po włączeniu także tabelę z licznikami na każdą osobę.',
        where: ['Pulpit', 'Moje / Zespół'],
        steps: [
          {
            do: 'Otwórz Pulpit — startuje w trybie „Zespół”.',
            then: 'Przy pozycjach widać, czyje są.',
          },
          {
            do: 'Kliknij „Widżety” i zaznacz „Zespół — podział na osoby”.',
            then: 'Pod licznikami pojawia się tabela z wierszem na osobę i „Bez osoby” dla nieprzypisanych.',
          },
          { do: 'Kliknij „Moje” u góry Pulpitu.', then: 'Zostaje tylko to, co jest Twoje.' },
        ],
        expect: [
          'Przeglądy są wspólne, więc widać je w obu trybach. Ostatni wybrany tryb jest zapamiętany na tym komputerze.',
        ],
      },
      {
        id: 'pulpit-progi',
        kind: 'new',
        icon: 'clock',
        title: 'Zadania, które utknęły — progi ustawia administrator',
        summary:
          'Zadanie „długo wisi”, gdy stoi w jednej kolumnie dłużej niż próg: domyślnie „Do zrobienia” 14 dni, „W toku” 7 dni. Liczy się czas od ostatniej zmiany kolumny, nie od utworzenia zadania.',
        where: ['Ustawienia', 'Administracja', 'Pulpit — zadania, które utknęły'],
        steps: [
          {
            do: 'Otwórz Administrację (hasło), w karcie „Pulpit — zadania, które utknęły” wpisz liczby dni i zapisz.',
            then: 'Nowe progi obowiązują od razu u wszystkich.',
          },
        ],
      },
      {
        id: 'okienka-bez-skoku',
        kind: 'improved',
        icon: 'maximize',
        title: 'Okienka nie skaczą podczas wczytywania',
        summary:
          'Okienko otwierane z listy (np. wspólnota z Księgowań) pokazuje podczas wczytywania mały wskaźnik zamiast wysokiej zaślepki, więc nie zmienia nagle rozmiaru, gdy dane się pojawią.',
      },
    ],
  },
  {
    version: '14.0.0',
    date: '2026-12-21',
    title: 'Poczta z AI, moduł Przeglądy i Pan Funky, który zna całą aplikację',
    tagline:
      'Dwa nowe moduły w menu po lewej. „Poczta” czyta wspólną skrzynkę biura (i Twoje osobiste, prywatne), a AI przy każdym mailu streszcza problem, rozpoznaje wspólnotę, proponuje osobę, termin i kolejne kroki — z maila zrobisz zadanie jednym kliknięciem. „Przeglądy” pilnują terminów przeglądów technicznych (kominiarski, gazowy…) we wszystkich wspólnotach naraz. Pan Funky — czat w rogu ekranu — zna instrukcję całej aplikacji, widzi ekran, na którym jesteś, i sam sprawdza Twoje dane.',
    stats: [
      { value: '9', label: 'nowych funkcji' },
      { value: '4', label: 'usprawnienia' },
    ],
    highlights: [
      {
        id: 'pan-funky',
        kind: 'new',
        icon: 'sparkles',
        title: 'Pan Funky — asystent AI, który zna całą aplikację',
        summary:
          'Zadaj pytanie po ludzku („jak skonfigurować mailing?”, „czemu ta transakcja trafiła do przeglądu?”, „co znaczy DBIT?”), a Pan Funky odpowie krok po kroku, tak jak jest w FileFunky, i poda link, który od razu otwiera właściwy widok. Zna instrukcję każdego modułu: Konwerter, Pulpit, Adresy, Kontrahenci, Zebrania, Sprawozdania, Plany gospodarcze, Podatki, Pozwy, Mailing, Kalendarz, Odczyty, Podpis i Ustawienia.',
        details: [
          'Rozmowy są prywatne — widzisz tylko swoje i możesz je usunąć. Pan Funky niczego nie zmienia w danych: tylko czyta i podpowiada, co kliknąć.',
          'Gdy nie zna odpowiedzi, mówi to wprost, a pytanie trafia do administratora, który uzupełnia jego wiedzę. Odpowiedzi możesz ocenić 👍 / 👎 — to najszybszy sposób, żeby były coraz lepsze.',
        ],
        where: ['Ikona 👾 w prawym dolnym rogu ekranu', 'albo „Pan Funky” w menu bocznym'],
        steps: [
          {
            do: 'Kliknij ikonę 👾 w rogu ekranu albo „Pan Funky” w menu bocznym.',
            then: 'Otwiera się panel czatu z podpowiedziami pytań dopasowanymi do widoku, na którym jesteś. Kliknięcie podpowiedzi wysyła pytanie od razu.',
          },
          {
            do: 'Wpisz pytanie i naciśnij Enter (Shift+Enter robi nową linię).',
            then: 'Pan Funky odpowiada na bieżąco. Pod odpowiedzią widać „Sprawdziłem:” i listę tego, co przejrzał (np. Pulpit, spotkania, instrukcję), a linki w odpowiedzi przenoszą do widoków aplikacji.',
          },
          {
            do: 'Do pytania możesz dodać zdjęcie: kliknij ikonę zdjęcia, wklej zrzut ekranu (Ctrl/Cmd+V) albo przeciągnij plik do okna (do 4 zdjęć na wiadomość).',
            then: 'Pan Funky patrzy na obraz i odpowiada na tej podstawie — np. wyjaśnia komunikat z zrzutu ekranu.',
          },
          {
            do: 'Kliknij „Twoje rozmowy”, żeby wrócić do wcześniejszej rozmowy, albo „Nowa rozmowa”, żeby zacząć od zera.',
            then: 'Lista pokazuje Twoje rozmowy; kosz przy rozmowie usuwa ją po potwierdzeniu.',
          },
        ],
        expect: [
          'Ikonę w rogu można ukryć (przycisk w panelu) — Pan Funky zostaje wtedy w menu bocznym.',
          'Gdy kończy się miesięczny limit AI biura, pole pytania mówi o tym wprost, a Pan Funky nadal przeszukuje instrukcję bez AI (odpowiedzi oznaczone „Z pomocy · bez AI”).',
        ],
        note: {
          type: 'tip',
          text: 'Im konkretniej zapytasz, tym lepiej: „Jak oznaczyć wyciąg jako zaksięgowany ręcznie?” działa lepiej niż „księgowanie”.',
        },
      },
      {
        id: 'pan-funky-dane',
        kind: 'new',
        icon: 'search',
        title: 'Pan Funky sam sprawdza dane: Pulpit, spotkania, zebrania, sprawozdania, pozwy, podatki, limity',
        summary:
          'Nie musisz niczego przeklikiwać, żeby się dowiedzieć, jak stoją sprawy. Zapytaj np. „co czeka na Pulpicie w tym miesiącu?”, „kto księguje Słoneczną 5?”, „kiedy najbliższe zebranie?”, „co jest w przeglądzie transakcji?”, „jak stoi sprawozdanie za 2025?”, „jakie pozwy są otwarte?”, „co nowego w tej wersji?” — Pan Funky odczyta dane i odpowie z liczbami.',
        details: [
          'Pan Funky czyta: Pulpit (wyciągi, braki, miesiące niepełne, „nieksięgowalne”, osoby księgujące, uwagi), historię konwersji i przegląd transakcji, adresy i kontrahentów, zadania i komentarze, spotkania z kalendarza, zebrania i ich dokumenty, sprawozdania i plany gospodarcze, pozwy, mailing, odczyty liczników i podpisy, słowniki oraz zużycie limitu AI.',
          'Dane podatkowe są pokazywane bez kwot — Pan Funky mówi, co jest zrobione i co czeka, ale nie przepisuje kwot z deklaracji.',
        ],
        where: ['Pan Funky'],
        steps: [
          {
            do: 'Otwórz Pana Funky i zapytaj np. „Co czeka na Pulpicie w tym miesiącu?”.',
            then: 'Pan Funky pokazuje „Sprawdzam: Pulpit”, a następnie odpowiada listą wspólnot z brakami, z informacją, kto je księguje i które wyciągi obejmują tylko część miesiąca.',
          },
          {
            do: 'Dopytaj: „A które z nich ma ucięte pola?” albo „Zostaw tylko te Anny”.',
            then: 'Pan Funky pamięta rozmowę i zawęża odpowiedź, bez ponownego tłumaczenia kontekstu.',
          },
        ],
        expect: [
          'Odpowiedź jest tylko do odczytu: Pan Funky niczego nie zapisuje, nie wysyła i nie księguje.',
          'Gdy pytasz o coś, czego nie ma w danych, mówi to wprost zamiast zgadywać.',
        ],
      },
      {
        id: 'pan-funky-ekran',
        kind: 'new',
        icon: 'eye',
        title: 'Pan Funky widzi ekran, na którym jesteś',
        summary:
          'Na Pulpicie, w otwartym zebraniu, na tablicy Zadań, w Kalendarzu, w otwartym pozwie, na liście Adresów i w Sprawozdaniach wystarczy zapytać „co z tą listą?”, „podsumuj to zebranie”, „które zadania są po terminie?”, „dlaczego nie mogę pobrać tego pozwu?” — Pan Funky wie, co masz przed oczami: miesiąc i filtry, wspólnotę i dokumenty zebrania, karty zadań, spotkania miesiąca, braki w pozwie.',
        where: ['Pulpit', 'Księgowania', 'Zebrania', 'Zadania', 'Kalendarz', 'Pozwy', 'Adresy', 'Sprawozdania', 'Przegląd transakcji'],
        steps: [
          {
            do: 'Wejdź w Księgowania → zakładkę „Księgowania”, ustaw filtr i miesiąc, a potem otwórz Pana Funky i zapytaj: „Co jest na tej liście?”.',
            then: 'Odpowiedź dotyczy dokładnie tych wspólnot, które widzisz po filtrach — z liczbą „N z M wspólnot”.',
          },
          {
            do: 'Otwórz zebranie (Zebrania → wybrane zebranie) i zapytaj: „Czy to zebranie ma komplet dokumentów?”.',
            then: 'Pan Funky wymienia dokumenty zebrania, które są gotowe, i te, których brakuje, oraz wersję, na której jesteś.',
          },
          {
            do: 'W widoku „Zadania” zapytaj: „Które zadania są po terminie?”.',
            then: 'Pan Funky przejdzie po kartach na tablicy i wskaże te po terminie, z osobą i priorytetem.',
          },
        ],
        expect: [
          'Pan Funky widzi tylko to, co jest otwarte w tej chwili — po przejściu do innego widoku „zapomina” poprzedni ekran.',
        ],
      },
      {
        id: 'pan-funky-bledy',
        kind: 'new',
        icon: 'alert-triangle',
        title: 'Komunikat o błędzie? Jedno kliknięcie i Pan Funky tłumaczy, co robić',
        summary:
          'W oknie błędu pojawił się przycisk „Zapytaj Pana Funky”. Wysyła on treść komunikatu do czatu z pytaniem „co to znaczy i co mam zrobić?”. Pan Funky zna katalog komunikatów aplikacji i odpowiada zrozumiale, z krokami naprawy.',
        where: ['Okno błędu', '„Zapytaj Pana Funky”'],
        steps: [
          {
            do: 'Gdy aplikacja pokaże okno z błędem, kliknij „Zapytaj Pana Funky”.',
            then: 'Otwiera się czat z pytaniem o ten komunikat; odpowiedź pojawia się po chwili i mówi, co się stało i jak to naprawić.',
          },
        ],
        expect: [
          'Podobny przycisk „Zapytaj Pana Funky” jest przy transakcjach w przeglądzie — pyta, dlaczego transakcja tam trafiła i co z nią zrobić.',
          'Szczegółów technicznych błędu nie musisz przepisywać — pytanie zawiera komunikat.',
        ],
      },
      {
        id: 'pan-funky-limit',
        kind: 'new',
        icon: 'shield',
        title: 'Limit kosztów i model Pana Funky w Administracji',
        summary:
          'Pan Funky ma miesięczny limit kosztów wspólny dla całego biura (domyślnie 20 USD), więc nie ma niespodzianek na fakturze. Administrator widzi zużycie, zmienia limit i model oraz przegląda odpowiedzi do poprawy.',
        where: ['Ustawienia', 'Administracja', 'Pan Funky'],
        steps: [
          {
            do: 'Wejdź w Ustawienia → Administracja i podaj hasło administratora.',
            then: 'Widać kartę „Pan Funky”: zużycie w bieżącym miesiącu („wydano X z Y”), zużycie według kont oraz listę „Do poprawy”.',
          },
          {
            do: 'W polu „Limit Pana Funky (USD na miesiąc)” wpisz nową kwotę albo w „Model Pana Funky” wybierz Haiku (tani i szybki) lub Sonnet (lepszy przy trudnych pytaniach, ok. 20× droższy) i kliknij „Zapisz”.',
            then: 'Ustawienie obowiązuje od razu dla wszystkich kont. Po wyczerpaniu limitu Pan Funky grzecznie odmawia do 1. dnia następnego miesiąca.',
          },
          {
            do: 'W sekcji „Do poprawy” przejrzyj odpowiedzi ocenione 👎 i pytania, na które Pan Funky nie znał odpowiedzi.',
            then: 'To lista braków w jego wiedzy — na tej podstawie uzupełnia się instrukcję.',
          },
        ],
        expect: [
          'Każdy użytkownik może zapytać Pana Funky „ile zostało limitu?” i dostanie wykorzystany procent.',
        ],
      },
      {
        id: 'poczta-ai',
        kind: 'new',
        icon: 'mail',
        title: 'Poczta — maile biura czytane przez AI, z podpowiedzią, kto i co ma zrobić',
        summary:
          'Nowy moduł „Poczta” w menu po lewej czyta wspólną skrzynkę biura (tylko do odczytu — niczego w niej nie usuwa ani nie oznacza). Przy każdym mailu AI zostawia kartę: streszczenie problemu, wspólnotę, proponowaną osobę z uzasadnieniem, priorytet, termin i konkretne kroki do wykonania.',
        details: [
          'AI tylko proponuje — decyzja zawsze należy do Ciebie. Maile automatyczne (autoresponder, „Out of office”, listy mailingowe) nie idą do AI i mają własną kolejkę, a maile, przy których nic nie trzeba robić, czekają osobno w „Spamie”.',
          'Skrzynkę skanuje jeden komputer naraz, mniej więcej co 2 minuty; pozostałe widzą wynik. Gdy komputery były na noc wyłączone, pierwszy włączony rano nadrabia zaległości.',
        ],
        where: ['Poczta'],
        steps: [
          {
            do: 'Najpierw zapisz konto pocztowe w Ustawieniach (to samo, z którego wysyła Mailing), a w sekcji „Poczta przychodząca” kliknij „Sprawdź połączenie”.',
            then: 'Aplikacja pokazuje liczbę wiadomości w skrzynce albo błąd. Bez zapisanego konta Poczta wyświetla komunikat o jego braku.',
          },
          {
            do: 'Otwórz „Poczta” i wybierz kafelek „Do przejrzenia”.',
            then: 'Widzisz nowe maile wymagające działania: wspólnotę, status, priorytet, streszczenie problemu od AI, pierwszy proponowany krok i osobę, która się tym zajmuje.',
          },
          {
            do: 'Kliknij mail, a potem „Przypisz do mnie” (albo przyjmij propozycję AI jednym kliknięciem).',
            then: 'Pod polem osoby widzisz jedno zdanie uzasadnienia — dlaczego akurat ta osoba. Przypisana osoba dostaje powiadomienie.',
          },
          {
            do: 'Kliknij „Utwórz zadanie”.',
            then: 'Formularz jest wypełniony z karty AI (tytuł, opis, priorytet, termin, osoba). Zaznacz załączniki, które mają pójść do zadania, i zapisz — mail dostaje status „Zadanie” i zostaje z nim powiązany.',
          },
          {
            do: 'Gdy sprawa jest załatwiona, kliknij „Załatwiona”, a gdy nic nie trzeba robić — „Bez akcji”.',
            then: 'Mail wchodzi do kolejki „Zamknięte”. „Przywróć do kolejki” cofa zamknięcie.',
          },
        ],
        expect: [
          'U góry są kolejki z licznikami: Do przejrzenia, Moje, Przypisane, Z zadaniem, Zamknięte, Automatyczne, Spam i Wszystkie. Nad listą masz wyszukiwarkę, filtr priorytetu, filtr „kto się zajmuje” i sortowanie (Najnowsze, Wymagające działania najpierw, Wspólnota A–Z).',
          'Pod każdym mailem są komentarze zespołu — wpisz @, żeby oznaczyć osobę (dostanie powiadomienie). Maile o tym samym wątku są grupowane. Treść maila jest przechowywana 90 dni od zamknięcia, potem zostaje temat, streszczenie i decyzja.',
          'AI, które nie ma wyciągnąć wniosków z krótkiego maila („W załączniku faktura”), czyta też tekst z załączonych PDF-ów (do 3 plików). Czytanie maili kosztuje niewiele — używa najtańszego modelu, niezależnie od ustawienia „Model AI” w Administracji.',
        ],
        note: {
          type: 'tip',
          text: 'Kto nie zajmuje się pocztą biura, nie musi dostawać propozycji: Ustawienia → Administracja → Użytkownicy, kolumna „Poczta” (wyłącz dla tej osoby).',
        },
      },
      {
        id: 'poczta-ksiegowanie',
        kind: 'new',
        icon: 'file-text',
        title: 'Księgowanie przy mailu — co Księgowania mają dla tej wspólnoty i miesiąca',
        summary:
          'Gdy mail dotyczy pieniędzy wspólnoty (nota obciążeniowa, faktura, wpłata, saldo za miesiąc…), AI czyta z niego miesiąc, a przy mailu pojawia się ramka „Księgowanie” z tym, co Księgowania już wiedzą o tej wspólnocie w tym miesiącu.',
        where: ['Poczta', 'otwarty mail'],
        steps: [
          {
            do: 'Otwórz mail, który mówi o pieniądzach wspólnoty rozpoznanej przez aplikację (np. „proszę o saldo za listopad”).',
            then: 'Wiersz maila ma znaczek „Księgowanie: <miesiąc> · wyciąg ✔”, „· brak wyciągu” albo „· nieksięgowalna”, a w szczegółach jest ramka „Księgowanie”: wyciągi i PDF-y wspólnoty (klik otwiera plik), czy wyciąg jest skonwertowany i zaksięgowany, kto księguje, otwarte uwagi.',
          },
          {
            do: 'Gdy mail nie wymienia miesiąca, strzałkami ‹ › obok nazwy miesiąca przejdź na właściwy.',
            then: 'Ramka pokazuje dane za wybrany miesiąc. Domyślnie jest to miesiąc przed datą maila; „Wróć do miesiąca z maila” cofa zmianę.',
          },
          {
            do: 'Przy mailu bez znaczka kliknij „Dopnij księgowanie”.',
            then: 'Ta sama ramka pojawia się ręcznie — dostępna przy każdym mailu z rozpoznaną wspólnotą.',
          },
        ],
        expect: [
          'Ramka tylko czyta dane Księgowań — niczego nie zapisuje i nie odczytuje transakcji z wyciągów, więc nie powie, którą pozycją jest dana nota.',
          'Starsze karty AI, sprzed czytania miesiąca, są rozpoznawane po streszczeniu problemu (np. „nota obciążeniowa z listopada”), więc znaczek pojawia się także przy nich.',
        ],
      },
      {
        id: 'poczta-prywatne',
        kind: 'new',
        icon: 'eye-off',
        title: 'Skrzynki osobiste — prywatne, z możliwością przeniesienia do wspólnej',
        summary:
          'Obok wspólnej skrzynki biura możesz dodać własne, prywatne skrzynki. Widzisz je tylko Ty, AI czyta je tak samo, a mail, który naprawdę jest sprawą biura, jednym kliknięciem trafia do wspólnej.',
        where: ['Ustawienia', 'Moje skrzynki', 'Dodaj skrzynkę'],
        steps: [
          {
            do: 'Wpisz nazwę (będzie na przełączniku), login — zwykle pełny adres, hasło, serwer IMAP i port, i kliknij „Sprawdź połączenie”.',
            then: 'Aplikacja pokazuje, czy się zalogowała. Hasło zostaje zaszyfrowane tylko na tym komputerze i nie trafia do chmury, więc na drugim komputerze skrzynkę dodajesz osobno.',
          },
          {
            do: 'W widoku Poczta przełącz „Skrzynka” na swoją.',
            then: 'Widzisz tylko swoje maile — bez kolejek „Moje” i „Przypisane” i bez komentarzy zespołu.',
          },
          {
            do: 'Przy mailu, który powinien zobaczyć zespół, kliknij „Przenieś do wspólnej”.',
            then: 'Mail (nadawca, temat, treść i analiza AI) trafia do wspólnej skrzynki i jest dostępny dla całego biura.',
          },
        ],
        note: {
          type: 'warning',
          text: '„Przenieś do wspólnej” jest ostateczne — mail nie wróci do prywatnej skrzynki. Usunięcie skrzynki kasuje z chmury jej maile, których nie przeniesiono do wspólnej.',
        },
      },
      {
        id: 'przeglady',
        kind: 'new',
        icon: 'clipboard',
        title: 'Przeglądy — terminy przeglądów technicznych wszystkich wspólnot w jednym miejscu',
        summary:
          'Nowy moduł „Przeglądy” w menu po lewej, pod Pozwami sądowymi. Każdy typ przeglądu (kominiarski, gazowy, elektryczny…) ma własną zakładkę z listą wszystkich wspólnot z Adresów, ich terminami i statusem — od razu widać, kto jest po terminie.',
        details: [
          'Nowa wspólnota dodana w Adresach pojawia się na liście sama. Pliki (protokoły, zdjęcia, faktury) leżą w prywatnej chmurze i widzi je całe biuro; kopia zapasowa obejmuje przeglądy i opisy plików, ale nie same pliki.',
        ],
        where: ['Przeglądy'],
        steps: [
          {
            do: 'Wejdź w ostatnią zakładkę „Typy przeglądów” i kliknij „Dodaj typ”. Wpisz nazwę, opcjonalnie cykl w miesiącach i „Ostrzegaj (dni przed terminem)”.',
            then: 'Powstaje nowa zakładka typu. Liczba w kółku na zakładce to wspólnoty po terminie i z terminem wkrótce (czerwona, gdy coś jest po terminie).',
          },
          {
            do: 'W zakładce typu kliknij wspólnotę, a potem „Dodaj przegląd”. Podaj datę, wykonawcę, opis i dołącz załączniki (PDF lub zdjęcia).',
            then: 'Kolejny termin podpowiada się z cyklu typu (data + cykl) — możesz go zmienić. Przegląd ląduje w historii wspólnoty, a status na liście się odświeża.',
          },
          {
            do: 'Nad listą kliknij „Pokaż po terminie”, a wyszukiwarką albo filtrami (Po terminie, Wkrótce, W terminie, Brak terminu, Nie dotyczy) zawęź widok.',
            then: 'Zostają same wspólnoty, którymi trzeba się zająć. Sortowanie „Termin” stawia najpilniejsze na górze.',
          },
        ],
        expect: [
          'Statusy: „Po terminie” (czerwony), „Wkrótce” (pomarańczowy, w oknie ostrzeżenia typu), „W terminie” (zielony), „Brak terminu” oraz „Nie dotyczy” — dla wspólnoty bez danej instalacji (menu „⋯” → „Nie dotyczy tej wspólnoty”).',
          'Termin ustawiony ręcznie (sekcja Termin → „Ustaw”) nadpisuje ten z przeglądu, np. gdy kominiarz umówił się na inny dzień; „Usuń ręczny termin” wraca do terminu z przeglądu.',
        ],
        note: {
          type: 'warning',
          text: 'Usunięcie typu przeglądu kasuje też jego zapisane przeglądy i załączniki — aplikacja pyta o potwierdzenie i podaje ich liczbę.',
        },
      },
      {
        id: 'stabilnosc-audyt',
        kind: 'improved',
        icon: 'shield',
        title: 'Spokojniejsza praca — mniej cichych błędów i przypadkowych duplikatów',
        summary:
          'Przegląd całej aplikacji wyłapał miejsca, w których coś mogło się po cichu nie udać. Naprawione: błąd wczytywania nie opróżnia już list Kalendarza, Zebrań i Planów (zostają poprzednie dane i pojawia się komunikat), zapis spotkania nie dubluje się po częściowej awarii, a podwójne kliknięcie w ekranach scalania i konwersji nie uruchamia akcji dwa razy.',
        details: [
          'Notatki ZUS nie nadpiszą już wersji zapisanej w międzyczasie przez kogoś innego — aplikacja pokaże, że rekord się zmienił. Usuwanie zebrania zamyka wpis dopiero po powodzeniu operacji. Data „dziś” jest liczona w czasie lokalnym, nie UTC.',
        ],
      },
      {
        id: 'pozwy-tabela-miesiecy',
        kind: 'improved',
        icon: 'scale',
        title: 'Pozwy sądowe: tabela miesięcy wypełnia okno, wpłaty z przelewami w wierszu miesiąca',
        summary:
          'Tabela „miesiąc po miesiącu” zajmuje całą szerokość okna, a pasek narzędzi i nagłówek tabeli zostają na górze przy przewijaniu. Każda wpłata ma swój wiersz: cel wpłaty, data i tytuł przelewu stoją obok siebie, a zielona plakietka „w Księgowaniach” mówi, że ten przelew znaleziono w zaksięgowanym wyciągu. Przelewy tylko informacyjne są pod miesiącem.',
        where: ['Pozwy sądowe', 'Wpłaty miesiąc po miesiącu'],
        steps: [
          {
            do: 'Otwórz pozew i przejdź do tabeli wpłat; zmień szerokość okna.',
            then: 'Tabela dopasowuje się do okna, a długie opisy kończą się wielokropkiem zamiast wypychać układ.',
          },
        ],
      },
      {
        id: 'pulpit-miesiac-niepelny',
        kind: 'improved',
        icon: 'calendar',
        title: 'Księgowania: wyciąg obejmujący tylko część miesiąca jest oznaczony',
        summary:
          'Gdy wyciąg pokrywa tylko część miesiąca, przy banku wspólnoty widać plakietkę „Niepełny miesiąc” (z okresami, które wyciągi obejmują), a filtr „Niepełny miesiąc” zbiera takie wspólnoty w jednym miejscu. Filtry mają własny rząd z przyciskiem czyszczenia, a plakietki księgowania stoją pod plikami wyciągu.',
        where: ['Księgowania', 'Księgowania'],
        steps: [
          {
            do: 'Otwórz Księgowania → zakładkę „Księgowania” i znajdź wspólnotę z plakietką „Niepełny miesiąc” obok banku (albo kliknij filtr „Niepełny miesiąc”).',
            then: 'Brakująca część miesiąca wymaga dołączenia kolejnego wyciągu; Pan Funky też o tym wie i wspomni o tym w odpowiedzi.',
          },
        ],
      },
      {
        id: 'zadania-karty',
        kind: 'improved',
        icon: 'clipboard',
        title: 'Zadania: karty tej samej wysokości, załączniki, zdjęcia i komentarze jako ikony',
        summary:
          'Karty na tablicy mają jednakową wysokość, a załączniki, zdjęcia i komentarze są pokazane jako małe ikony z liczbą. Nowy komentarz zapala kropkę na karcie, a okno komentarzy jest uporządkowane.',
        where: ['Zadania'],
        steps: [
          {
            do: 'Otwórz „Zadania” i spójrz na dolną część karty.',
            then: 'Ikony pokazują, ile zadanie ma załączników, zdjęć i komentarzy; kropka na ikonie komentarzy oznacza nowy komentarz, którego jeszcze nie czytałeś.',
          },
        ],
      },
    ],
  },
  {
    version: '13.3.3',
    date: '2026-12-18',
    title: 'Pozwy sądowe czytają przelewy także z chmury, a „Wyczyść historię” pyta o hasło administratora',
    tagline:
      'Karta zadłużenia w Pozwach sądowych znajduje przelewy lokalu w plikach księgowych także wtedy, gdy powstały na innym komputerze — bierze je z chmury. Konwerter ostrzega, gdy wyciąg jest już oznaczony na Pulpicie jako zaksięgowany ręcznie. „Wyczyść historię” usuwa wpisy u wszystkich, więc pyta o hasło administratora i mówi, ile wpisów zniknie. Szeroka tabela nie wypycha już strony poza okno.',
    stats: [
      { value: '2', label: 'usprawnienia' },
      { value: '2', label: 'poprawki' },
    ],
    highlights: [
      {
        id: 'pozwy-przelewy-z-chmury',
        kind: 'fixed',
        icon: 'scale',
        title: 'Pozwy sądowe: przelewy lokalu znajdują się także w plikach z innych komputerów',
        summary:
          'Przycisk „Sprawdź w Księgowaniach” szukał przelewów lokalu w niewłaściwym pliku, a pliku, którego nie było na tym komputerze, nie próbował pobrać. Teraz czyta plik księgowy konwersji i, gdy go tu nie ma, bierze jego kopię z chmury — więc wpłaty z wyciągów skonwertowanych przez kolegów są rozpoznawane.',
        where: ['Pozwy sądowe', 'Wpłaty miesiąc po miesiącu'],
        steps: [
          {
            do: 'Otwórz wpis pozwu i w sekcji „Wpłaty miesiąc po miesiącu” kliknij „Sprawdź w Księgowaniach” (albo „Sprawdź ponownie”, jeśli sprawdzałeś wcześniej).',
            then: 'Pod przyciskiem widać liczbę znalezionych przelewów lokalu. Miesiące, z których nie dało się odczytać pliku ani lokalnie, ani z chmury, są wymienione w żółtym komunikacie — tam wpłatę wybierasz ręcznie.',
          },
        ],
        note: {
          type: 'tip',
          text: 'Z chmury da się wczytać tylko pliki, które komputer, na którym konwertowano wyciąg, już tam wysłał. Jeśli miesiąc nadal jest nieczytelny, uruchom aplikację na tamtym komputerze i poczekaj kilka minut.',
        },
      },
      {
        id: 'czyszczenie-historii-zespolu',
        kind: 'improved',
        icon: 'shield',
        title: '„Wyczyść historię” działa na cały zespół, więc pyta o hasło administratora',
        summary:
          'Historia konwersji, odczytów liczników, podpisywania i mailingu jest jedna wspólna dla wszystkich w biurze. Wyczyszczenie jej kasuje wpisy u wszystkich, dlatego aplikacja najpierw prosi o hasło do Administracji, a potem pyta, czy na pewno — i podaje, ile wpisów zniknie.',
        where: ['Konwerter / Historia', 'Odczyty liczników / Historia', 'Podpis kwalifikowany / Historia', 'Mailing / Historia'],
        steps: [
          {
            do: 'W historii wybranego modułu kliknij „Wyczyść historię”.',
            then: 'Jeśli w tej sesji nie podawałeś jeszcze hasła do Administracji, pojawia się okno z prośbą o nie. Po podaniu hasła (albo od razu, gdy już je podałeś) aplikacja pyta „Wyczyścić historię całego zespołu?” i pokazuje liczbę wpisów.',
          },
          {
            do: 'Kliknij „Wyczyść u wszystkich”, żeby usunąć wpisy, albo anuluj.',
            then: 'Wpisy znikają u wszystkich użytkowników; tego nie da się cofnąć. Stan księgowań na Pulpicie i same pliki na dyskach zostają.',
          },
        ],
      },
      {
        id: 'konwerter-reczne-zaksiegowanie',
        kind: 'improved',
        icon: 'file-check',
        title: 'Konwerter ostrzega o wyciągu oznaczonym ręcznie jako zaksięgowany',
        summary:
          'Jeśli ten sam wyciąg został na Pulpicie oznaczony jako „zaksięgowane” bez konwersji, konwersja go ponownie pokazuje ostrzeżenie, że jest już w DOM — z informacją, kiedy i kto go oznaczył.',
        where: ['Konwerter'],
      },
      {
        id: 'tabele-w-oknie',
        kind: 'fixed',
        icon: 'table',
        title: 'Szerokie tabele zostają w oknie',
        summary:
          'Lista adresów (i każda inna tabela) nie wychodzi już poza okno i nie przesuwa całego widoku w bok. Gdy tabela jest szersza niż miejsce na ekranie, przewija się w bok we własnej ramce, a nagłówek karty i przyciski nad nią zostają na swoim miejscu.',
        where: ['Adresy', 'Adresy wspólnot'],
        steps: [
          {
            do: 'Otwórz „Adresy” w menu bocznym.',
            then: 'Tabela wspólnot mieści się w karcie „Adresy”, a przyciski „Edytuj” i kosz mają po prawej tyle samo miejsca co w innych widokach. Długa nazwa wspólnoty albo jednostki ZGN łamie się na dwie linie, a gdy brakuje miejsca, typ rachunku („Eksploatacja”) schodzi pod numer — zamiast rozpychać tabelę.',
          },
          {
            do: 'Pod wyszukiwarką kliknij jeden z filtrów „Braki informacji”, np. „Z brakami” albo „Jednostka ZGN”.',
            then: 'Lista pokazuje tylko adresy z tym brakiem. Filtry to jeden rząd przycisków z liczbami; widać tylko te rodzaje braków, które ma choć jeden adres. Ponowne kliknięcie wybranego filtra wraca do wszystkich adresów.',
          },
          {
            do: 'Jeśli okno jest wąskie, a tabela nadal się nie mieści, przewiń ją w bok paskiem pod tabelą (albo gestem na touchpadzie).',
            then: 'Przewija się tylko tabela — menu boczne, zakładki i nagłówek karty się nie ruszają, a kolumna z przyciskami „Edytuj” jest zawsze osiągalna.',
          },
        ],
        expect: [
          'Gdy tabela mieści się w oknie, jej nagłówek jak dotąd zostaje u góry przy przewijaniu długiej listy w dół. Gdy tabela przewija się w bok, nagłówek przewija się razem z wierszami.',
        ],
      },
    ],
  },
  {
    version: '13.3.0',
    date: '2026-12-17',
    title: 'Uchwały o wyborze zarządu w Adresach',
    tagline:
      'Do każdej wspólnoty dołączysz skany uchwał o wyborze zarządu — z podglądem, numerem i datą.',
    stats: [
      { value: '1', label: 'nowa funkcja' },
    ],
    highlights: [
      {
        id: 'uchwaly-zarzadu',
        kind: 'new',
        icon: 'file-text',
        title: 'Uchwały o wyborze zarządu przy wspólnocie',
        summary:
          'Do każdego adresu dołączysz skany uchwał, którymi wspólnota wybrała lub zmieniła zarząd — z numerem i datą, do podglądu i pobrania przez każdego w biurze.',
        details: [
          'Skany są w chmurze, więc widzi je każdy komputer. Pierwsza paczka uchwał jest już wgrana.',
        ],
        where: ['Adresy', 'Zarząd', 'Uchwały o wyborze zarządu'],
        steps: [
          {
            do: 'W „Adresach” kliknij przycisk „Zarząd” w wierszu wspólnoty.',
            then: 'W okienku zarządu, pod składem, jest lista „Uchwały o wyborze zarządu”. Liczba na przycisku „Zarząd” mówi, ile uchwał ma wspólnota.',
          },
          {
            do: 'Kliknij „Dodaj uchwałę”, wybierz plik (PDF, JPG albo PNG, do 10 MB) i opcjonalnie przepisz numer i datę uchwały.',
            then: 'Uchwała od razu pojawia się na liście — zapisuje się bez osobnego „Zapisz”.',
          },
          {
            do: 'Przy uchwale kliknij „Podgląd”, „Pobierz kopię” albo „Zmień numer i datę”.',
            then: 'Podgląd otwiera skan w osobnym okienku aplikacji, a kopia zapisuje się w wybranym folderze.',
          },
        ],
        expect: [
          'Tę samą listę znajdziesz w formularzu adresu, pod sekcją zarządu. Uchwałę dodasz dopiero do zapisanego adresu.',
          'Usunięcie uchwały usuwa plik z chmury dla wszystkich, a usunięcie adresu — także jego uchwały.',
        ],
      },
    ],
  },
  {
    version: '13.2.0',
    date: '2026-12-13',
    title: 'Pliki z historii w chmurze',
    tagline:
      'Pliki z historii trafiają w tle do chmury, więc „Otwórz” działa także wtedy, gdy plik powstał na innym komputerze.',
    stats: [
      { value: '1', label: 'nowa funkcja' },
    ],
    highlights: [
      {
        id: 'pliki-w-chmurze',
        kind: 'new',
        icon: 'archive',
        title: 'Pliki z historii w chmurze — „Otwórz” działa też na innym komputerze',
        summary:
          'Kopie plików z historii — konwersji, folderu wyciągów, odczytów liczników, załączników mailingu i podpisanych PDF-ów — trafiają w tle do chmury. Gdy pliku nie ma na Twoim komputerze, „Otwórz” pobiera jego kopię z chmury.',
        details: [
          'Wysyłanie działa w osobnym procesie w tle i nie spowalnia pracy. Po aktualizacji każdy komputer sam wyśle też pliki starszych wpisów, które ma na dysku.',
          'Chmura to tylko dodatek: pliki zostają na komputerach. Ten sam plik jest w chmurze tylko raz, nawet gdy ma go kilka osób.',
        ],
        where: ['Księgowania / Historia', 'Otwórz'],
        steps: [
          {
            do: 'Kliknij „Otwórz” przy pliku, którego nie ma na tym komputerze — np. przy wyciągu, który zeskanował ktoś inny.',
            then: 'Pojawia się okno „Pobieranie pliku z chmury” z paskiem postępu, a po pobraniu plik otwiera się sam. Mały plik otwiera się od razu, z krótką informacją, że to kopia z chmury.',
          },
          {
            do: 'Długie pobieranie możesz przerwać przyciskiem „Anuluj”.',
          },
          {
            do: 'Stan chmury sprawdzisz w Ustawieniach → Administracja → „Pliki w chmurze”.',
            then: 'Widać zajęte miejsce, liczbę plików, najstarszy wpis z plikami i to, co czeka na wysłanie z tego komputera.',
          },
        ],
        expect: [
          'Pobrana kopia jest tymczasowa — żeby ją zachować, zapisz ją w swoim folderze.',
          'Gdy chmura zbliży się do limitu (85%), aplikacja sama usuwa z niej pliki najstarszych wpisów, aż zejdzie do 70%. Usuwane są tylko kopie w chmurze — historia i pliki na komputerach zostają.',
          '„Wyczyść historię” w odczytach, mailingu i podpisach usuwa też pliki tej historii z chmury. Pliki konwersji zostają, bo należą też do Księgowań.',
        ],
        note: {
          type: 'warning',
          text: 'Plik kolegi otworzysz z chmury dopiero wtedy, gdy jego komputer ma tę wersję i zdążył wysłać swoje pliki — dlatego wszyscy powinni zaktualizować aplikację.',
        },
      },
    ],
  },
  {
    version: '13.1.0',
    date: '2026-12-13',
    title: 'Podgląd zdjęć w zadaniach',
    tagline:
      'Zdjęcia dołączone do zadań widać jako miniatury i otwierasz je w aplikacji, z powiększaniem.',
    stats: [
      { value: '1', label: 'nowa funkcja' },
    ],
    highlights: [
      {
        id: 'zadania-podglad-zdjec',
        kind: 'new',
        icon: 'image',
        title: 'Podgląd zdjęć dołączonych do zadań',
        summary:
          'Załączniki-zdjęcia (JPG, PNG, GIF, WebP, BMP) pokazują się jako miniatury, a kliknięcie otwiera zdjęcie w aplikacji, na cały ekran.',
        details: [
          'Inne pliki (PDF, Excel, Word) zostają na liście załączników jak dotąd — pobierasz je kliknięciem.',
          'Miniatura powstaje raz, przy pierwszym obejrzeniu zdjęcia, i jest zapisywana razem z załącznikiem. Każdy kolejny użytkownik dostaje od razu małą miniaturę zamiast całego pliku, więc tablica ładuje się szybko także przy wielu zdjęciach.',
        ],
        where: ['Zadania', 'karta zadania ze zdjęciem'],
        steps: [
          {
            do: 'Otwórz „Zadania” w menu po lewej i znajdź zadanie, do którego dołączono zdjęcie.',
            then: 'Na karcie widać miniatury zdjęć (do czterech; przy większej liczbie ostatni kafelek pokazuje „+N”). Większe miniatury są też w podglądzie zadania i w oknie edycji, nad listą plików.',
          },
          {
            do: 'Kliknij miniaturę.',
            then: 'Zdjęcie otwiera się na cały ekran, dopasowane do okna. Na dole widać nazwę pliku, rozmiar i wymiary.',
          },
          {
            do: 'Powiększ zdjęcie kółkiem myszy, gestem na gładziku albo przyciskami „−” / „+” na dole. Dwuklik przełącza między dopasowaniem a powiększeniem.',
            then: 'Powiększa się miejsce pod kursorem. Powiększone zdjęcie przesuwasz, przeciągając je myszą.',
          },
          {
            do: 'Strzałkami ← → (albo przyciskami po bokach) przejdź do innych zdjęć tego zadania.',
          },
          {
            do: 'Zamknij podgląd klawiszem Esc, krzyżykiem w rogu albo kliknięciem w ciemne tło obok zdjęcia.',
            then: 'Wracasz tam, skąd otworzyłeś zdjęcie — na tablicę, do podglądu albo do edycji zadania.',
          },
        ],
        expect: [
          'Przycisk ze strzałką w dół (prawy dolny róg) zapisuje oryginał zdjęcia na dysku.',
          'Skróty: „0” — dopasuj do okna, „1” — rozmiar rzeczywisty (100%), „+” / „−” — powiększ / pomniejsz.',
        ],
        note: {
          type: 'tip',
          text: 'Zdjęcia z iPhone’a w formacie HEIC nie mają podglądu — pobierz je jak zwykły plik albo wyślij jako JPG.',
        },
      },
    ],
  },
  {
    version: '13.0.0',
    date: '2026-12-12',
    title: 'Pozwy sądowe, banki i „nieksięgowalne” na Pulpicie, ucięte pola w przeglądzie',
    tagline:
      'Nowy moduł „Pozwy sądowe” liczy zaległość lokalu z odsetkami ustawowymi i drukuje dokument do sądu. Pulpit pokazuje bank każdej wspólnoty, pozwala oznaczyć wspólnotę jako nieksięgowalną w danym miesiącu i odfiltrować te z notatkami. Konwerter wstrzymuje wpłatę, gdy numer lokalu stoi na końcu pola uciętego przez bank, a reguła lokalu może mieć kilka fraz.',
    stats: [
      { value: '6', label: 'nowych funkcji' },
      { value: '3', label: 'usprawnienia' },
    ],
    highlights: [
      {
        id: 'pozwy-sadowe',
        kind: 'new',
        icon: 'scale',
        title: 'Pozwy sądowe — zaległość lokalu z odsetkami ustawowymi',
        summary:
          'Nowy moduł w menu po lewej, pod Podatkami. Dodajesz wydruki konta lokalu (XLS), a aplikacja wylicza zaległość, odsetki ustawowe za opóźnienie na wybrany dzień i drukuje dokument zadłużenia (DOCX lub PDF). Każdy wpis zostaje z kompletem danych, żeby wracać do niego w toku sprawy.',
        details: [
          'Stawki odsetek aplikacja pobiera sama z NBP (stopa referencyjna + 5,5 p.p.). Gdy NBP nie odpowiada, wyliczenie czeka, a Ty decydujesz, czy użyć stawek zapisanych w programie — dokument to odnotuje.',
          'Wpłaty idą na najstarszą zaległość, chyba że tytuł przelewu wskazuje miesiąc (np. „czynsz za luty”). Tytuły przelewów aplikacja bierze z plików księgowych zaksięgowanych w Księgowaniach.',
        ],
        where: ['Pozwy sądowe'],
        steps: [
          {
            do: 'Kliknij „Nowy pozew”, w sekcji „Wierzyciel — wspólnota” wybierz wspólnotę, a w sekcji „Dłużnik” wpisz imię i nazwisko oraz numer lokalu.',
            then: 'Nazwa, adres, NIP i REGON wspólnoty wypełniają się z Adresów. Brakujące dane wpiszesz ręcznie.',
          },
          {
            do: 'W sekcji „Wydruki konta lokalu (XLS)” przeciągnij pliki wydruku konta (jeden na rok) albo kliknij, żeby je wybrać.',
            then: 'Rok aplikacja bierze z nazwy pliku. Gdy nazwa go nie ma albo kilka plików ma ten sam rok, pod polem pojawia się prośba o wpisanie roku.',
          },
          {
            do: 'W sekcji „Wpłaty miesiąc po miesiącu” kliknij „Sprawdź w Księgowaniach”.',
            then: 'Aplikacja znajduje przelewy tego lokalu w zaksięgowanych wyciągach i po tytułach rozpoznaje, na który miesiąc była wpłata. Przy każdej wpłacie możesz zmienić „Zaliczyć na”. Filtr „Do sprawdzenia” pokazuje miesiące, które wymagają Twojej decyzji.',
          },
          {
            do: 'Jeśli jest sekcja „Różnice w saldzie”, przy każdej różnicy wybierz „Zaksięgowane odsetki (pomiń)” albo „Inna należność” z nazwą i datą.',
            then: 'Dopóki każda różnica nie jest rozstrzygnięta, dokumentu nie da się pobrać — sekcja „Rozliczenie” wymienia, co jeszcze blokuje.',
          },
          {
            do: 'Kliknij „Utwórz pozew” (przy kolejnych zmianach przycisk nazywa się „Zapisz”), a potem „Pobierz DOCX” albo „Pobierz PDF”.',
            then: 'Dokument zawiera należność główną, odsetki na wybrany dzień, okresy zaległości i użyte stawki. Lista „Pobrane dokumenty” zapamiętuje, kto i kiedy go pobrał.',
          },
        ],
        expect: [
          'Na liście pozwów przy każdym wpisie widać dłużnika, wspólnotę, kwotę razem i „Status” sprawy: „W przygotowaniu”, „Wysłane”, „Uzupełnienie”, „Nakaz” albo „Spłacone”. Status zmieniasz na liście albo we wpisie — zapisuje się od razu, z datą i osobą.',
          '„Duplikuj” tworzy kopię wpisu bez danych sprawy — wygodne, gdy liczysz kolejny okres tego samego dłużnika.',
          'Dokument drukuje zapisane wyliczenie: po zmianach najpierw kliknij „Zapisz”.',
        ],
        note: {
          type: 'tip',
          text: 'Tytuły przelewów są znane tylko dla miesięcy, których wyciąg wspólnoty zaksięgowano w aplikacji. W pozostałych miesiącach wpłata idzie na najstarszą zaległość — sprawdź tytuł w banku i wybierz miesiąc ręcznie.',
        },
      },
      {
        id: 'pulpit-banki',
        kind: 'new',
        icon: 'landmark',
        title: 'Bank przy każdej wspólnocie w Księgowaniach',
        summary:
          'Przy każdej wspólnocie na liście Księgowań widać jej bank. Listę możesz posortować i przefiltrować po banku, a także pogrupować w sekcje po bankach albo po statusie.',
        where: ['Księgowania', 'Księgowania'],
        steps: [
          {
            do: 'W menu „Bank wspólnoty” nad listą wybierz bank, „Kilka banków” albo „Bez banku”.',
            then: 'Lista pokazuje tylko te wspólnoty. „Wszystkie banki” wraca do pełnej listy.',
          },
          {
            do: 'W menu sortowania wybierz „Bank”, a w menu „Grupowanie listy” — „Grupuj po bankach” albo „Grupuj po statusie”.',
            then: 'Lista dzieli się na sekcje z nagłówkami. Sekcję zwiniesz i rozwiniesz kliknięciem w nagłówek.',
          },
        ],
        expect: [
          'Bank pochodzi z Adresów. Gdy wspólnota nie ma tam przypisanego banku, aplikacja bierze go z jej wyciągów — najedź na nazwę banku, żeby zobaczyć, skąd jest.',
        ],
      },
      {
        id: 'pulpit-nieksiegowalne',
        kind: 'new',
        icon: 'ban',
        title: 'Wspólnota „nieksięgowalna” w danym miesiącu',
        summary:
          'Gdy w danym miesiącu nie ma czego księgować (np. bank nie przysłał wyciągu), oznacz wspólnotę jako nieksięgowalną. Przestaje wtedy wisieć wśród pracy do zrobienia i nie blokuje 100% postępu.',
        where: ['Księgowania', 'Księgowania'],
        steps: [
          {
            do: 'W wierszu wspólnoty, która nie ma jeszcze pliku, kliknij znak przekreślonego koła — w miejscu, gdzie zwykle są przyciski K / Z / ✓.',
            then: 'Wspólnota dostaje oznaczenie „Nieksięgowalna” i trafia pod kafelek „Nieksięgowalne” nad listą.',
          },
          {
            do: 'Żeby cofnąć oznaczenie, najedź na znak „Nieksięgowalna” w wierszu i kliknij.',
            then: 'Wspólnota wraca do zwykłego stanu.',
          },
        ],
        expect: [
          'Oznaczenie dotyczy tylko wybranego miesiąca i widzą je wszyscy. Powód wpisz zwykłą uwagą księgowania.',
        ],
      },
      {
        id: 'pulpit-notatki',
        kind: 'new',
        icon: 'message-square',
        title: 'Filtr „Z notatkami” w Księgowaniach',
        summary:
          'Jednym kliknięciem zawęzisz listę do wspólnot, które mają notatkę — otwartą uwagę albo notatkę przy priorytecie.',
        where: ['Księgowania', 'Księgowania'],
        steps: [
          {
            do: 'Nad listą kliknij „Z notatkami”.',
            then: 'Zostają tylko wspólnoty z notatką. Kliknij jeszcze raz, żeby wrócić do całej listy.',
          },
        ],
      },
      {
        id: 'uciete-pola',
        kind: 'new',
        icon: 'alert-triangle',
        title: 'Numer lokalu z pola uciętego przez bank',
        summary:
          'Bank zapisuje nazwę, adres i tytuł w polach o stałej długości i ucina to, co się nie mieści — np. „103M43” staje się „103M4”. Jeśli numer lokalu stoi na samym końcu takiego pola, wpłata nie idzie już automatycznie na lokal 4, tylko czeka na przegląd.',
        where: ['Konwerter', 'Przegląd transakcji'],
        steps: [
          {
            do: 'Otwórz wstrzymaną wpłatę i spójrz na brązową ramkę „Pole ucięte przez bank”.',
            then: 'Jeśli do pliku dołączono PDF wyciągu, aplikacja odczytuje z niego pełne pole. Gdy wyciąg i PDF podają różne numery, w części „Który lokal?” widzisz dwa kafelki: „Z wyciągu” i „Z PDF”.',
          },
          {
            do: 'Kliknij właściwy lokal.',
            then: 'Wpłata trafi na wybrany lokal. Nic nie jest wybrane z góry — to zawsze Twoja decyzja.',
          },
          {
            do: 'Dla stałego płatnika zapisz regułę: „Nowa reguła” albo „Dopisz do istniejącej”, gdy płatnik ma już regułę.',
            then: 'Reguła może mieć kilka fraz i opcjonalny „Rozpoznany lokal”: np. odczytano 4, a lokal to 43. Taka reguła zadziała tylko wtedy, gdy z przelewu odczytano właśnie 4.',
          },
        ],
        note: {
          type: 'warning',
          text: 'Wszyscy powinni zaktualizować aplikację: starsza wersja przy zapisie adresu gubi dodatkowe frazy i rozpoznany lokal w regułach.',
        },
      },
      {
        id: 'administracja-haslo',
        kind: 'new',
        icon: 'shield',
        title: 'Administracja za hasłem',
        summary:
          'Sekcja Administracja w Ustawieniach otwiera się dopiero po podaniu hasła — żeby nikt przypadkiem nie zmienił ustawień, których nie należy ruszać.',
        where: ['Ustawienia', 'Administracja'],
        steps: [
          {
            do: 'Kliknij „Administracja”, wpisz hasło i kliknij „Otwórz”.',
            then: 'Sekcja się rozwija. Aplikacja nie zapyta ponownie, dopóki działa — zamknięcie okna jej nie kończy, dopiero „Zamknij FileFunky” w zasobniku.',
          },
        ],
        note: {
          type: 'tip',
          text: 'Hasło zna administrator biura. Bez internetu nie da się go sprawdzić — spróbuj ponownie, gdy połączenie wróci.',
        },
      },
      {
        id: 'wyszukiwanie-regul-i-zgn',
        kind: 'improved',
        icon: 'search',
        title: 'Wyszukiwanie w regułach lokali i jednostkach ZGN',
        summary:
          'Lista „Reguły numeru lokalu” i zakładka „Jednostki ZGN” mają pole wyszukiwania z licznikiem wyników.',
        where: ['Adresy'],
        steps: [
          {
            do: 'W regułach numeru lokalu wpisz frazę, numer lokalu albo rozpoznany lokal; w zakładce „Jednostki ZGN” — nazwę jednostki, e-mail, pełnomocnika albo wspólnotę.',
            then: 'Lista zawęża się od razu, a obok pola widać, ile pozycji pasuje.',
          },
        ],
      },
      {
        id: 'scalanie-czyszczenie',
        kind: 'improved',
        icon: 'file-check',
        title: 'Scalanie wpłat i Homebanking: lista czyści się po scaleniu',
        summary:
          'Po udanym scaleniu scalone pliki znikają z listy, więc nie scalisz ich drugi raz przez pomyłkę. Błąd scalania otwiera się w oknie z przyciskiem „Uruchom ponownie”.',
        where: ['Scalanie wpłat / Homebanking'],
      },
      {
        id: 'pulpit-drobne',
        kind: 'improved',
        icon: 'home',
        title: 'Drobne usprawnienia nawigacji',
        summary:
          'Kliknięcie logo FF w lewym górnym rogu otwiera Pulpit. „Podpis kwalifikowany” przeniesiono na koniec grupy Mailing w menu. W Księgowaniach osoba przypisana do wspólnoty stoi w stałej kolumnie, a długie imię i nazwisko jest skracane.',
      },
    ],
  },
  {
    version: '12.0.1',
    date: '2026-12-07',
    title: 'Spokojniejsze aktualizacje i błędy z przyciskiem „Uruchom ponownie”',
    tagline:
      'Gdy serwer aktualizacji chwilowo nie odpowiada, aplikacja nie pokazuje już długiego technicznego błędu — tylko małą informację w stopce. Każdy prawdziwy błąd otwiera się w oknie na środku ekranu, z przyciskiem, który od razu uruchamia aplikację ponownie.',
    stats: [
      { value: '2', label: 'usprawnienia' },
    ],
    highlights: [
      {
        id: 'aktualizacje-chwilowo-niedostepne',
        kind: 'improved',
        icon: 'refresh',
        title: 'Chwilowy brak aktualizacji to już nie błąd',
        summary:
          'Aplikacja co godzinę sprawdza, czy jest nowa wersja. Jeśli serwer aktualizacji akurat nie odpowiada albo na chwilę zniknął internet, nie zobaczysz już okienka z długim komunikatem — tylko krótką informację w stopce.',
        where: ['Stopka aplikacji (dół okna)'],
        steps: [
          {
            do: 'Spójrz na dół okna, obok przycisku „Sprawdź aktualizacje”.',
            then: 'Jeśli ostatnie sprawdzenie się nie udało, widać tam „Aktualizacje chwilowo niedostępne”. Po najechaniu myszką pojawia się wyjaśnienie.',
          },
          {
            do: 'Nic nie musisz robić — albo kliknij „Sprawdź aktualizacje”, żeby spróbować od razu.',
            then: 'Gdy serwer znów odpowie, informacja znika sama, a jeśli jest nowa wersja, pokaże się zwykła propozycja aktualizacji.',
          },
        ],
        expect: [
          'Jeśli to Ty kliknąłeś „Pobierz” i pobieranie się nie udało, dalej zobaczysz okno z błędem — z przyciskiem „Uruchom ponownie”, po którym aplikacja sama sprawdzi aktualizacje jeszcze raz.',
        ],
      },
      {
        id: 'bledy-uruchom-ponownie',
        kind: 'improved',
        icon: 'alert-triangle',
        title: 'Każdy błąd w oknie, z przyciskiem „Uruchom ponownie”',
        summary:
          'Komunikaty o błędach otwierają się w oknie na środku ekranu. Oprócz „OK” mają przycisk „Uruchom ponownie”, który zamyka aplikację i od razu uruchamia ją na nowo.',
        details: [
          'Szczegóły techniczne (przydatne, gdy zgłaszasz problem) są schowane pod „Szczegóły techniczne” — kliknij, żeby je rozwinąć i skopiować.',
          'Jeśli któryś ekran nie da się wyświetlić, też zobaczysz takie okno: „Przeładuj widok” próbuje pokazać ekran jeszcze raz, „Zamknij” zostawia komunikat w miejscu ekranu, a menu po lewej działa dalej.',
        ],
        steps: [
          {
            do: 'Gdy pojawi się okno z błędem, przeczytaj komunikat i kliknij „OK”, żeby pracować dalej.',
          },
          {
            do: 'Jeśli błąd się powtarza, kliknij „Uruchom ponownie”.',
            then: 'Przycisk pokazuje „Uruchamiam ponownie…”, aplikacja robi kopię zapasową danych (tak jak przy zwykłym zamykaniu), zamyka się i otwiera ponownie.',
          },
        ],
        note: {
          type: 'warning',
          text: 'Ponowne uruchomienie działa jak zamknięcie aplikacji: niezapisane zmiany w otwartym formularzu przepadną. Najpierw zapisz to, co możesz.',
        },
      },
    ],
  },
  {
    // Carries everything in 11.0.2 (released the same day) as well, so users who
    // update from 11.0.1 or earlier see all of it in one entry.
    version: '12.0.0',
    date: '2026-10-23',
    title: 'Rozliczenia ZUS, PIT-y prosto do e-Deklaracji i powierzchnie w Adresach',
    tagline:
      'Nowa zakładka „ZUS” w Podatkach prowadzi rejestr ubezpieczonych wspólnot i co miesiąc liczy DRA z RCA — do Płatnika jako plik KEDU albo prosto do ZUS z Twoim podpisem. PIT-11 i PIT-4R wysyłasz do e-Deklaracji tak jak CIT-8, powierzchnie wspólnoty wpisujesz raz, w Adresach, a Konwerter nie bierze już numeru lokalu z domowego adresu wpłacającego.',
    stats: [
      { value: '4', label: 'nowe funkcje' },
      { value: '7', label: 'usprawnień' },
      { value: '2', label: 'poprawki' },
    ],
    highlights: [
      {
        id: 'zus-rozliczenia',
        kind: 'new',
        icon: 'shield',
        title: 'Rozliczenia ZUS wspólnot',
        summary:
          'Nowa zakładka „ZUS” w module Podatki: rejestr płatników i ubezpieczonych (zgłoszenia ZUA, ZZA, ZWUA, ZCNA) oraz miesięczne rozliczenia DRA z raportami RCA i RSA. Wpisujesz podstawy, a składki aplikacja liczy sama.',
        details: [
          'Na start nie trzeba niczego przepisywać: rejestr odtwarza się z plików KEDU wyeksportowanych z Płatnika. Każdy kolejny miesiąc powstaje z poprzedniego — poprawiasz tylko to, co się zmieniło.',
        ],
        where: ['Podatki', 'ZUS'],
        steps: [
          {
            do: 'W Płatniku wyeksportuj dokumenty wszystkich wspólnot do plików KEDU (zgłoszenia ZUA / ZZA / ZWUA, ZCNA i ostatnie DRA z RCA). W aplikacji kliknij „Importuj KEDU z Płatnika” i wskaż te pliki.',
            then: 'Powstaje rejestr: płatnicy z NIP-em, REGON-em i nazwą skróconą, ubezpieczeni z tytułami ubezpieczenia i członkami rodziny, a do tego miesiące z DRA i RCA. Nic, co już jest w module, nie zostaje nadpisane; to, czego import nie rozstrzygnął, czeka u płatnika w sekcji „Do przeglądu po imporcie”.',
          },
          {
            do: 'Wybierz miesiąc strzałkami „Poprzedni miesiąc” / „Następny miesiąc” i kliknij „Przygotuj miesiąc”.',
            then: 'Każda wspólnota, która ma w tym miesiącu ubezpieczonych, dostaje rozliczenie DRA + RCA z podstawami przepisanymi z poprzedniego miesiąca.',
          },
          {
            do: 'Kliknij „Otwórz” przy wspólnocie i w sekcji „Rozliczenie za …” popraw podstawy oraz ewentualne wynagrodzenie chorobowe. Zwolnienia lekarskie i urlopy bezpłatne wpisz w „RSA — przerwy i świadczenia”, potem kliknij „Zapisz”.',
            then: 'Składki emerytalne, rentowe, chorobowe, wypadkowe, zdrowotna i Fundusz Pracy liczą się same; pod tabelą widać „Do zapłaty” i termin.',
          },
          {
            do: 'Nową osobę dodasz w sekcji „Ubezpieczeni” przyciskiem „Dodaj osobę” (albo „Dodaj z innej wspólnoty…”), a jej umowę — przyciskiem „Umowa zlecenia (0411)”, „Umowa o pracę (0110)” lub „Zlecenie — tylko zdrowotne (ZZA)”.',
            then: 'Data początku ubezpieczenia to zgłoszenie ZUA (albo ZZA), a wpisany ostatni dzień ubezpieczenia — wyrejestrowanie ZWUA. Członków rodziny zgłaszasz w „Członkowie rodziny (ZCNA)”.',
          },
          {
            do: 'Wróć do listy, zaznacz dokumenty i kliknij „Pobierz · <liczba>” (albo „Pobierz KEDU” dla całego miesiąca).',
            then: 'Wybierasz jeden plik KEDU dla wszystkich wspólnot albo osobny dla każdego dokumentu, a do tego wydruk rozliczenia (PDF). Plik KEDU importujesz w Płatniku albo w ePłatniku i stamtąd wysyłasz — potem kliknij „Oznacz jako wysłane”.',
          },
        ],
        expect: [
          'Przy każdej wspólnocie lista miesiąca pokazuje stan dokumentów: „Braki”, „Uwagi”, „Gotowe”, „Nieprzygotowane” albo „Wysłane”. Filtr „Stan” zawęża ją do dokumentów z błędami, gotowych, do wysłania albo wysłanych.',
          'Wysłane rozliczenie zmieniasz korektą: przycisk „Korekta” tworzy następną wersję (identyfikator 02, 03…), a jej RCA obejmuje tylko osoby, których kwoty się zmieniły.',
          'Pliki trafiają do folderu deklaracji podatkowych z Ustawień, do podfolderu „ZUS <rok>” i miesiąca (bez ustawionego folderu — do Pobranych). Wydruk rozliczenia to zestawienie składek wspólnoty: osoby, składki, kwota do zapłaty, termin i rachunek — nie formularz ZUS.',
          'Wspólnoty z Adresów, które nie są jeszcze płatnikami, są pod listą, w części „Poza listą” — „Dodaj” otwiera nowego płatnika z danymi tej wspólnoty.',
        ],
        note: {
          type: 'tip',
          text: 'Stopę składki wypadkowej każdego płatnika sprawdź co roku od kwietnia — jest w danych płatnika, w polu „Stopa składki wypadkowej”.',
        },
      },
      {
        id: 'zus-wysylka',
        kind: 'new',
        icon: 'upload',
        title: 'Wysyłka do ZUS prosto z aplikacji',
        summary:
          'Dokumenty ZUS podpiszesz kartą i wyślesz bez Płatnika i ePłatnika — tym samym kanałem, którego używa Płatnik. Potwierdzenia z ZUS aplikacja pobiera sama.',
        where: ['Podatki', 'ZUS'],
        steps: [
          {
            do: 'Na liście miesiąca zaznacz dokumenty i kliknij „Podpisz i wyślij do ZUS (<liczba>)” — albo „Podpisz i wyślij” przy jednym dokumencie.',
            then: 'Okno pokazuje, co pójdzie i na który serwer ZUS (testowy czy produkcyjny). Dokumenty z brakami są wymienione osobno i zostają pominięte.',
          },
          {
            do: 'Kliknij „Podpisz i wyślij (<liczba>)” i wpisz PIN karty.',
            then: 'Jednym PIN-em podpiszesz wszystkie dokumenty, a każdy idzie do ZUS osobną przesyłką. Podsumowanie dzieli je na przyjęte przez serwer ZUS, bez odpowiedzi, niewysłane i pominięte.',
          },
          {
            do: 'Wróć do listy i spójrz na stan przy dokumencie: „W ZUS — czeka na potwierdzenie”, „Przyjęty przez ZUS” albo „Odrzucony przez ZUS”. „Sprawdź potwierdzenia” pyta ZUS od razu.',
            then: 'Dokument przyjęty na serwerze produkcyjnym sam dostaje oznaczenie „Wysłane”. Przycisk „Potwierdzenie” zapisuje potwierdzenie z ZUS w folderze miesiąca.',
          },
        ],
        expect: [
          'Przesyłka, na którą ZUS nie odpowiedział, blokuje ponowne wysłanie tego dokumentu, dopóki nie sprawdzisz w eZUS i nie rozstrzygniesz przy dokumencie: „Dotarła”, „Nie dotarła” albo „Przestań czekać”. Dzięki temu nic nie zostanie złożone dwa razy — także z dwóch komputerów naraz.',
          'Na serwerze testowym aplikacja pobiera potwierdzenia i pokazuje wynik, ale nie oznacza dokumentów jako wysłane.',
        ],
        note: {
          type: 'warning',
          text: 'Na start wysyłka idzie na serwer TESTOWY ZUS — nic nie zostaje złożone. Produkcję włączysz w Ustawienia → Administracja → „Wysyłka do ZUS” → „Wysyłaj do serwera produkcyjnego ZUS” („Sprawdź połączenie” sprawdza łączność). Podpisujący musi być płatnikiem (np. członkiem zarządu wspólnoty) albo mieć pełnomocnictwo ZUS-PEL od każdej wspólnoty — inaczej ZUS odpowie odmową.',
        },
      },
      {
        id: 'pit-wysylka',
        kind: 'new',
        icon: 'mail',
        title: 'PIT-11 i PIT-4R wysyłane prosto do e-Deklaracji, z UPO',
        summary:
          'Tak jak CIT-8: podpisane PIT-y aplikacja sama wysyła do bramki e-Deklaracji i sama odbiera UPO — bez wczytywania XML-i w e-Formularzu.',
        where: ['Podatki', 'PIT'],
        steps: [
          {
            do: 'Zaznacz dokumenty na liście roku, kliknij „Podpisz (<liczba>)” i w oknie podpisu zaznacz „Wyślij do e-Deklaracji”.',
            then: 'Po podpisaniu wszystkich dokumentów podpisane XML-e idą do bramki, a podsumowanie pokazuje ich numery referencyjne.',
          },
          {
            do: 'Otwórz wspólnotę: przy osobie (PIT-11) i w PIT-4R jest lista „Wysyłki do e-Deklaracji” ze stanem każdej wysyłki.',
            then: 'UPO aplikacja sprawdza sama w tle, a „Sprawdź UPO” pyta bramkę od razu. Dokument z UPO z bramki produkcyjnej sam zostaje oznaczony jako złożony, z numerem referencyjnym.',
          },
        ],
        expect: [
          'Wysyłka, na którą bramka nie odpowiedziała, blokuje kolejną wysyłkę produkcyjną tego dokumentu, dopóki jej nie rozstrzygniesz („Dotarła”, „Nie dotarła — pozwól wysłać ponownie”, „Przestań czekać”). Sprawdź najpierw w e-Urzędzie Skarbowym.',
          'Bramkę (test albo produkcja) wybiera ten sam przełącznik co dla CIT: Ustawienia → Administracja → „Wysyłka e-Deklaracji”.',
        ],
        note: {
          type: 'warning',
          text: 'Na produkcji urząd przyjmie PIT tylko wtedy, gdy podpisujący ma złożone pełnomocnictwo UPL-1 od każdej wspólnoty, za którą wysyła.',
        },
      },
      {
        id: 'adresy-powierzchnie',
        kind: 'new',
        icon: 'home',
        title: 'Powierzchnie wspólnoty w Adresach',
        summary:
          'Powierzchnia użytkowa całkowita, powierzchnia M.St. Warszawa i pożytki są teraz częścią adresu wspólnoty. Plany gospodarcze biorą nagłówek stąd — w samym planie tych wartości się nie wpisuje.',
        where: ['Adresy', 'Powierzchnie'],
        steps: [
          {
            do: 'Otwórz wspólnotę w Adresach i rozwiń sekcję „Powierzchnie”.',
            then: 'Widzisz trzy pola; wartości, które plany pamiętały do tej pory, są już przeniesione.',
          },
          {
            do: 'Wpisz brakujące powierzchnie. Gdy miasto nie ma lokali albo wspólnota nie ma pożytków, zaznacz „Miasto nie ma tu lokali” / „Wspólnota nie ma pożytków”.',
            then: 'Plan pokaże taki udział jako brak (0 m²).',
          },
          {
            do: 'Na liście Adresów przełącz filtr na „Z brakami”.',
            then: 'Zostają wspólnoty, którym czegoś brakuje — powierzchni albo jednostki ZGN.',
          },
        ],
        expect: [
          'Wspólnotę bez jednostki miasta oznaczysz w sekcji ZGN polem „Wspólnota nie ma jednostki ZGN” — lista przestaje zgłaszać ten brak.',
        ],
      },
      {
        id: 'plany-powierzchnie-z-adresu',
        kind: 'improved',
        icon: 'file-text',
        title: 'Plan gospodarczy: powierzchnie z adresu, bez pozycji z samymi zerami',
        summary:
          'Nagłówek planu pokazuje powierzchnie z adresu wspólnoty w jednej tabelce — całkowitą, w tym M.St. Warszawa i własność osób fizycznych z udziałami, oraz pożytki. Kategorie i pozycje z samymi zerami (np. kredyt wspólnoty bez kredytu) są pomijane w podglądzie, w PDF i w Excelu.',
        where: ['Zebrania', 'Plan gospodarczy', 'Nagłówek planu'],
        steps: [
          {
            do: 'W nagłówku planu kliknij „Edytuj powierzchnie”.',
            then: 'Powierzchnie adresu otwierają się w okienku na miejscu — bez przechodzenia do Adresów. Po zapisaniu są i w adresie, i od razu w otwartym planie; zapisz plan.',
          },
          {
            do: 'Otwórz plan wspólnoty, której powierzchnie zmieniły się w Adresach.',
            then: 'Nagłówek mówi, że adres ma teraz inne powierzchnie niż plan.',
          },
          {
            do: 'Kliknij „Pobierz z adresu”, a potem zapisz plan.',
            then: 'Plan liczy stawki za m² od nowych powierzchni.',
          },
        ],
        expect: [
          'Spłatę kredytu i inne wpływy dodajesz przyciskami „Dodaj spłatę kredytu” / „Dodaj inne wpływy”, gdy wspólnota je ma.',
          'Wyjście z niezapisanego planu, deklaracji DN-1, PIT, zeznania CIT albo płatnika ZUS — także przez menu boczne albo Wstecz — najpierw pyta, czy zapisać zmiany.',
        ],
      },
      {
        id: 'pit-4r-miesiace',
        kind: 'improved',
        icon: 'table',
        title: 'PIT-4R: zaliczki w jednej tabeli, miesiąc po miesiącu',
        summary:
          'Miesięczne zaliczki PIT-4R wpisujesz w tabeli: miesiące w wierszach, a w kolumnach liczba podatników, stosunek pracy, art. 41, inne i suma.',
        where: ['Podatki', 'PIT', 'PIT-4R — zaliczki miesiąc po miesiącu'],
        steps: [
          {
            do: 'Otwórz wspólnotę i przejdź do sekcji „PIT-4R — zaliczki miesiąc po miesiącu”.',
            then: 'Tabela ma wiersz na każdy miesiąc i wiersz „Razem”. Po najechaniu na nagłówek kolumny widać, któremu wierszowi deklaracji odpowiada.',
          },
          {
            do: 'Przy „Wstaw sumy z PIT-11 do miesiąca” wybierz miesiąc i kliknij „Wstaw”.',
            then: 'Roczne sumy zaliczek z PIT-11 wspólnoty trafiają do wybranego miesiąca.',
          },
        ],
      },
      {
        id: 'pit-skladki-z-zus',
        kind: 'improved',
        icon: 'coins',
        title: 'PIT-11: składki z rozliczeń ZUS do poz. 95 i 122',
        summary:
          'Gdy osoba ma rozliczenia w zakładce ZUS, przy polach „Składki ZUS odliczone (poz. 95)” i „Składka zdrowotna (poz. 122)” widać sumy z ZUS za ten rok.',
        where: ['Podatki', 'PIT'],
        steps: [
          {
            do: 'Otwórz wspólnotę w zakładce PIT i przejdź do osoby, za którą wspólnota płaci składki.',
            then: 'Pod polami poz. 95 i 122 jest linia „Z rozliczeń ZUS (…): społeczne …, zdrowotna …” — albo „zgodne z ZUS”, gdy kwoty już się zgadzają.',
          },
          {
            do: 'Kliknij „Wstaw z ZUS”, a potem zapisz.',
            then: 'Kwoty z rozliczeń ZUS są w PIT-11.',
          },
        ],
        expect: [
          'Osobę w ZUS aplikacja rozpoznaje po PESEL-u i sumuje te miesiące roku, które mają rozliczenia w zakładce ZUS. Aplikacja tylko podpowiada — nic nie zmienia się samo.',
        ],
      },
      {
        id: 'podatki-poza-lista',
        kind: 'improved',
        icon: 'archive',
        title: 'PIT i ZUS: wspólnoty spoza listy w części „Poza listą”',
        summary:
          'Wspólnoty bez PIT w danym roku, bez płatnika ZUS albo bez dokumentów ZUS w miesiącu są pod listą, w zwiniętych sekcjach z liczbą — przy każdej wspólnocie jeden przycisk, który ją dodaje.',
        where: ['Podatki', 'PIT', 'Poza listą'],
        steps: [
          {
            do: 'Przewiń pod listę i rozwiń „Wspólnoty z Adresów bez PIT w <rok>” (w ZUS: „Wspólnoty z Adresów bez płatnika ZUS” albo „Płatnicy bez dokumentów za …”).',
            then: 'Widzisz te wspólnoty jako kafelki.',
          },
          {
            do: 'Kliknij „Dodaj” przy wspólnocie (przy płatnikach bez dokumentów — „Otwórz”).',
            then: 'Otwiera się nowy wpis tej wspólnoty z jej danymi z Adresów (przy płatniku bez dokumentów — jego ekran). Po zapisaniu wspólnota jest na liście.',
          },
        ],
      },
      {
        id: 'zadania-pobierz-wszystkie',
        kind: 'improved',
        icon: 'paperclip',
        title: 'Zadania: wszystkie załączniki jednym kliknięciem',
        summary:
          'Karta z co najmniej dwoma załącznikami ma przycisk „Pobierz wszystkie” — na tablicy, w podglądzie i w edycji zadania.',
        where: ['Zadania', 'Załączniki'],
        steps: [
          {
            do: 'Kliknij „Pobierz wszystkie” na karcie zadania albo w sekcji „Załączniki” w podglądzie lub edycji.',
            then: 'Wybierasz folder, a wszystkie pliki karty zapisują się do niego naraz. Komunikat mówi, ile się zapisało, i pozwala otworzyć folder.',
          },
        ],
        expect: [
          'Gdy któregoś pliku nie da się pobrać, komunikat wymienia go z nazwy, a reszta i tak się zapisuje.',
        ],
      },
      {
        id: 'konwerter-adres-domowy',
        kind: 'improved',
        icon: 'alert-triangle',
        title: 'Konwerter: numer lokalu z domowego adresu wpłacającego czeka na Ciebie',
        summary:
          'Gdy jedyny numer lokalu w opisie to „M.” z domowego adresu wpłacającego przy innej ulicy (np. „UL. SOSNOWA 109A M.89” we wpłacie na zupełnie inną wspólnotę), wpłata nie jest już księgowana automatycznie na ten lokal — trafia do przeglądu.',
        details: [
          'Do tej pory taki numer mogło podsunąć AI albo pamięć poprzednich konwersji i wpłata szła na obcy lokal. Teraz to sprawdzenie działa niezależnie od tego, kto podał numer — także wtedy, gdy bank skleił ulicę z numerem budynku („UL.KLONOWA112 M.2A”).',
        ],
        where: ['Konwerter', 'Przegląd transakcji'],
        steps: [
          {
            do: 'Po konwersji otwórz „Przegląd transakcji”.',
            then: 'Taka wpłata ma opis „Numer lokalu pochodzi z adresu przy innej ulicy (zwykle domowego adresu wpłacającego) — wskaż właściwy lokal.” Numer z adresu zostaje jako podpowiedź.',
          },
        ],
        expect: [
          'Adres przy ulicy samej wspólnoty — „UL. <ulica wspólnoty> <numer> M.12” — dalej księguje się automatycznie na lokal 12.',
        ],
      },
      {
        id: 'nowy-wskaznik-ladowania',
        kind: 'improved',
        icon: 'loader',
        title: 'Nowy wskaźnik ładowania',
        summary:
          'Gdy widok wczytuje dane, na środku kręci się kółko z podpisem, co się ładuje, a pod nim co kilka sekund zmienia się krótki tekst („Liczę grosze…”, „Uzgadniam salda…”). Menu boczne działa przez cały czas.',
      },
      {
        id: 'sesja-po-wybudzeniu',
        kind: 'fixed',
        icon: 'shield',
        title: 'Nie wylogowuje po wybudzeniu komputera',
        summary:
          'Gdy komputer wybudzi się ze snu albo aplikacja wystartuje, zanim jest sieć, sesja zostaje i odświeża się przy pierwszym połączeniu — zamiast odsyłać do ekranu logowania.',
      },
      {
        id: 'otwieranie-z-dysku-sieciowego',
        kind: 'fixed',
        icon: 'folder',
        title: 'Otwieranie wyciągów z dysku sieciowego',
        summary:
          'Kliknięcie pliku źródłowego na Pulpicie, w Historii czy w wynikach skanu otwiera go także wtedy, gdy folder z wyciągami jest na zmapowanym dysku sieciowym.',
        where: ['Pulpit', 'Księgowania'],
        steps: [
          {
            do: 'Kliknij nazwę pliku źródłowego w wierszu konwersji albo przypięty plik ze skanu.',
            then: 'Plik otwiera się w programie przypisanym do jego typu; archiwum ZIP pokazuje się w swoim folderze.',
          },
        ],
        expect: [
          'Plik, który tylko wygląda na dokument, a w rzeczywistości jest skrótem do programu, dalej nie zostanie otwarty.',
        ],
        note: {
          type: 'warning',
          text: 'Plik księgowy otwiera się z miejsca, w którym zapisał go komputer robiący konwersję. Jeśli tam w Ustawieniach → Foldery „Folder wyjściowy” jest na dysku C:, ten plik istnieje tylko na tamtym komputerze. Żeby pliki księgowe otwierały się u wszystkich, ustaw „Folder wyjściowy” na dysku wspólnym.',
        },
      },
    ],
  },
  {
    // Carries everything new in 11.0.0 (released the same day) plus the scan fix,
    // so users updating from 10.x see the whole of 11 in one entry.
    version: '11.0.1',
    date: '2026-10-17',
    title: 'Pewniejsze księgowanie wyciągów, bezpieczniejsze wysyłki CIT i nowy silnik aplikacji',
    tagline:
      'Konwerter nie gubi już po cichu linii wyciągu ani nie zgaduje kontrahenta po fragmencie słowa — wątpliwe pozycje czekają na Twoje potwierdzenie. Wysyłka CIT-8 nie złoży zeznania dwa razy, kopie zapasowe nie przenoszą ustawień tego komputera, a aplikacja działa na nowej, wspieranej wersji Electrona.',
    stats: [
      { value: '2', label: 'nowe funkcje' },
      { value: '5', label: 'usprawnienia' },
      { value: '4', label: 'poprawki' },
    ],
    highlights: [
      {
        id: 'konwerter-pominiete-linie',
        kind: 'new',
        icon: 'alert-triangle',
        title: 'Konwerter pokazuje linie wyciągu, których nie odczytał',
        summary:
          'Jeśli jakiejś linii pliku z banku nie da się odczytać (np. kwota w nieznanym formacie), Konwerter już jej nie pomija po cichu — ekran akceptacji wymienia ją i prosi o potwierdzenie, zanim powstanie plik księgowy.',
        where: ['Konwerter', 'Akceptacja'],
        steps: [
          {
            do: 'Przekonwertuj wyciąg jak zwykle.',
            then: 'Gdy coś nie zostało odczytane, ekran akceptacji otwiera się zawsze — także przy włączonym pomijaniu akceptacji — z czerwoną ramką „Linie wyciągu, których nie udało się odczytać”.',
          },
          {
            do: 'Zaksięguj te pozycje ręcznie albo sprawdź plik pobrany z banku, a potem zaznacz „Rozumiem — tych pozycji nie będzie w pliku księgowym”.',
            then: 'Dopiero wtedy da się zakończyć akceptację.',
          },
        ],
        expect: [
          'Pominięte linie są też wypisane w pliku podglądu.',
          'Plik z kilkoma rachunkami (np. BNP z dwoma wyciągami) księguje tylko rachunek wspólnoty, a wiersze z drugiego rachunku pokazuje jako pominięte.',
        ],
      },
      {
        id: 'konwerter-wstrzymane-pozycje',
        kind: 'improved',
        icon: 'shield',
        title: 'Konwerter nie zgaduje kontrahenta po fragmencie słowa',
        summary:
          'Kontrahent jest dopasowywany po całych słowach. Krótka nazwa nie przypisze już przelewu przez przypadek — np. „FR” znalezione w nazwie ulicy albo w nazwie innej firmy kierowało lokaty i faktury na fundusz remontowy.',
        details: [
          'Kontrahent o dwuznakowej nazwie (np. „FR”) dalej jest rozpoznawany, ale tylko jako podpowiedź: pozycja czeka na Twoje zatwierdzenie, a pewniejsze dopasowanie z tytułu przelewu ma pierwszeństwo.',
          'Nazwa kontrahenta, którą bank skleił z adresem albo z numerem faktury, dalej jest rozpoznawana automatycznie.',
          'Wpłata z niepewnym numerem lokalu trafia do akceptacji, także gdy AI było pewne adresu i nazwiska.',
          'Storna, księgowania zbiorcze i obciążenia z rachunków wirtualnych (SWRK) trafiają do ramki „Wstrzymane do przeglądu”.',
          '„Odrzuć” przy wydatku naprawdę zostawia go jako nierozpoznany — wcześniej plik księgowy mógł mimo to wpisać odrzuconego kontrahenta.',
        ],
        where: ['Konwerter', 'Akceptacja'],
        expect: [
          'Prowizje banku za przelew do ZUS (opis „PROW …ZUS”) nie są już księgowane na ZUS — wybierz dla nich kontrahenta banku.',
          'Przez pierwsze konwersje po aktualizacji AI może być pytane częściej: pamięć wcześniejszych odpowiedzi jest teraz osobna dla każdej wspólnoty, a reguły lokali mają pierwszeństwo przed nią.',
          'Numer dokumentu (BNK/MM) bierze miesiąc z wyciągu, a nie z dnia konwersji.',
          'Wspólnota, której numer budynku ma ukośnik (np. „Jadźwingów 5/7”), jest rozpoznawana tak jak inne: „Jadźwingów 5/7 m. 11” trafia na lokal 11. Wcześniej adres płatnika „UL. JADŹWINGÓW 5/7” bez numeru lokalu był księgowany automatycznie na lokal 7 — teraz taka wpłata czeka na Twój wybór.',
          'Plik księgowy każdego banku ma pełny tytuł przelewu (wcześniej PKO BP, PKO SA, ING, Alior i Pocztowy ucinały go do 50 znaków i usuwały znaki takie jak „#” czy „(”) i numery kont bez dopisanych spacji — tak jak dotąd pliki BNP, BOŚ i Santandera.',
        ],
      },
      {
        id: 'cit-niepewna-wysylka',
        kind: 'new',
        icon: 'file-check',
        title: 'CIT-8: wysyłka bez ryzyka podwójnego złożenia',
        summary:
          'Zanim zeznanie pójdzie do e-Deklaracji, aplikacja zapisuje wysyłkę. Gdy bramka nie odpowie (np. przeciążenie pod koniec marca), wysyłka dostaje stan „Bez odpowiedzi — niepewna” i blokuje kolejną wysyłkę produkcyjną tego zeznania, dopóki jej nie rozstrzygniesz.',
        where: ['Podatki', 'CIT', 'zeznanie', 'Wysyłki'],
        steps: [
          {
            do: 'Przy wysyłce „Bez odpowiedzi — niepewna” sprawdź w e-Deklaracjach, czy dokument dotarł.',
          },
          {
            do: 'Kliknij „Dotarła” albo „Nie dotarła — pozwól wysłać ponownie”.',
            then: 'Decyzja jest zapisana z Twoim nazwiskiem i godziną; „Dotarła” oznacza zeznanie jako złożone.',
          },
          {
            do: 'Przy wysyłce czekającej na UPO dłużej niż godzinę możesz kliknąć „Przestań czekać”.',
            then: 'Wysyłka przestaje blokować kolejne.',
          },
        ],
        expect: [
          'Korekta jest wstrzymywana, gdy poprzednia korekta czeka na UPO albo już je ma — aplikacja pyta przed użyciem PIN-u.',
          'Odpowiedź 200 bez treści UPO nie oznacza już zeznania jako złożonego.',
          'Zapisy z kilku komputerów naraz nie nadpisują sobie wysyłek ani pobrań.',
        ],
      },
      {
        id: 'kopie-ustawienia-tego-komputera',
        kind: 'fixed',
        icon: 'settings',
        title: 'Kopia zapasowa nie zmienia ustawień tego komputera',
        summary:
          'Przywrócenie kopii i import ustawień przenoszą tylko ustawienia, które mają sens na innym komputerze. Foldery, poczta (SMTP), biblioteka karty i środowisko e-Deklaracji zostają takie, jakie są tutaj — kopia z komputera ustawionego na produkcję nie przełączy już tego komputera na prawdziwą bramkę.',
        where: ['Ustawienia', 'Kopie zapasowe'],
        expect: [
          'Gdy zmienisz serwer albo użytkownika poczty, zapisane hasło jest czyszczone — wpisz je ponownie.',
          'Jeśli kopii brakuje jakiejś sekcji (np. tabela jeszcze nie istnieje w bazie), podsumowanie to mówi.',
          'Przywracanie działa jako jedna operacja w bazie: albo przywraca się cała kopia, albo — przy jakimkolwiek błędzie — nic się nie zmienia.',
          'Po przywróceniu dane są dokładnie takie jak w kopii: wspólnota, spotkanie czy zadanie dodane już po zrobieniu kopii znika (jak wszystko inne z tego okresu). Kopia bezpieczeństwa robiona tuż przed przywróceniem nadal pozwala to cofnąć.',
        ],
      },
      {
        id: 'zadania-zapis-dwoch-osob',
        kind: 'fixed',
        icon: 'clipboard',
        title: 'Zapis dwóch osób naraz nie nadpisuje cudzych zmian',
        summary:
          'Szybka zmiana na tablicy zadań (tytuł, osoba, termin, priorytet) zapisuje tylko to, co zmieniłeś. Gdy ktoś inny zapisał kartę zadania, spotkanie, dane zebrania albo plan gospodarczy, kiedy miałeś je otwarte, aplikacja o tym mówi i nic nie nadpisuje — formularz zostaje otwarty z Twoimi zmianami.',
        where: ['Zadania', 'Kalendarz', 'Zebrania', 'Plany gospodarcze'],
        steps: [
          {
            do: 'Zapisz formularz, który ktoś inny zapisał w tym czasie na swoim komputerze.',
            then: 'Pojawia się komunikat „Ktoś inny zapisał…”. Twoje zmiany zostają w formularzu.',
          },
          {
            do: 'Sprawdź je i kliknij „Zapisz” jeszcze raz.',
            then: 'Twoja wersja zastępuje tamtą. W planie gospodarczym możesz zamiast tego kliknąć „Odrzuć zmiany” i zobaczyć plan zapisany przez drugą osobę.',
          },
        ],
        expect: [
          'Plik jest usuwany z karty zadania tylko wtedy, gdy sam go usunąłeś w formularzu.',
          'Zawiadomienie, uchwały i szablon zebrania zapisują się na aktualną wersję zebrania, więc materiał dodany w tej samej chwili przez kogoś innego nie znika.',
        ],
      },
      {
        id: 'skan-dzienne-raporty-mt940',
        kind: 'fixed',
        icon: 'search',
        title: 'Znajdź pliki księgowe nie proponuje zamiany miesiąca na jeden dzień',
        summary:
          'Paczka dziennych raportów MT940 z PKO (plik ZIP za cały miesiąc) nie jest już porównywana z pojedynczym raportem dziennym, który sama zawiera — takiego pliku skan nie pokazuje jako „nowszego”.',
        where: ['Pulpit', 'Znajdź pliki księgowe'],
        steps: [
          {
            do: 'Kliknij «Szukaj plików» jak zwykle.',
            then: 'Raport dzienny, który jest już w przypisanym pliku ZIP (np. po rozpakowaniu paczki obok), jest liczony jako kopia przypisanego pliku, a nie jako plik do decyzji.',
          },
        ],
        expect: [
          'Folder z rozpakowaną paczką jest pomijany także wtedy, gdy sam ZIP dostał już nazwę wspólnoty.',
          'Gdy znaleziony plik obejmuje tylko część okresu obecnego, w oknie „Znaleziono nowsze pliki” nie ma opcji «Zamień na nowszy» — zamiana zgubiłaby pozostałe dni. Zostają «Zostaw obecny» i «Dodaj obok»; «Zamień wszystkie» takich plików nie rusza.',
        ],
      },
      {
        id: 'podatki-poprawki',
        kind: 'fixed',
        icon: 'landmark',
        title: 'Podatki i zebrania: poprawki wyliczeń',
        summary:
          'Korekta DN-1 nie wydrukuje już ujemnej raty, PIT-11 wymaga PESEL-u albo NIP-u przed podpisem, a zebranie bez godziny drukuje się w planie i sprawozdaniu z właściwą datą (wcześniej dzień wcześniej).',
        expect: [
          'Raty DN-1 dla zwykłych kwot są takie same jak dotąd.',
          'Znak, którego nie ma w czcionce formularza (np. imię cyrylicą), zatrzymuje PDF z nazwą pola zamiast pustej kratki.',
        ],
      },
      {
        id: 'mailing-wyslano-czesciowo',
        kind: 'improved',
        icon: 'mail',
        title: 'Mailing: „Wysłano częściowo”',
        summary:
          'Gdy serwer pocztowy odrzuci część adresów, historia pokazuje „Wysłano częściowo”, a odrzucone adresy mają znacznik „odrzucony”.',
        where: ['Mailing', 'Historia'],
      },
      {
        id: 'kalendarz-zebrania-zadania-szybciej',
        kind: 'improved',
        icon: 'calendar',
        title: 'Kalendarz, Zebrania i Zadania działają szybciej',
        summary:
          'Przechodzenie między Kalendarzem, Zebraniami, Sprawozdaniami i Zadaniami nie pobiera już za każdym razem wszystkich danych od nowa, a po zapisie odświeża się tylko to, co zmieniłeś — bez czekania na przeładowanie całej listy.',
        where: ['Kalendarz', 'Zebrania', 'Zadania'],
        steps: [
          {
            do: 'Zapisz spotkanie, kartę zadania albo zmianę w zebraniu.',
            then: 'Zmiana jest widoczna od razu, a reszta listy zostaje na miejscu.',
          },
          {
            do: 'Żeby zobaczyć, co przed chwilą zmienił ktoś inny, kliknij strzałkę odświeżania w nagłówku Kalendarza, Zebrań, Sprawozdań albo Planów gospodarczych.',
            then: 'Dane są pobierane od nowa.',
          },
        ],
        expect: [
          'Zmiany zapisane na innym komputerze pojawiają się u Ciebie najpóźniej po minucie, tak jak to już było z kontrahentami i adresami. Twoje własne zmiany widzisz od razu.',
          'Gdy widok wczytuje dane, okno zostaje widoczne pod lekkim rozmyciem, a pasek postępu biegnie przez jego środek. Menu boczne działa w tym czasie normalnie.',
        ],
      },
      {
        id: 'homebanking-linie-bez-banku',
        kind: 'improved',
        icon: 'building',
        title: 'Homebanking: linie bez banku nie znikają',
        summary:
          'Przelewy, których bank nie został rozpoznany, są wypisane w ramce „Linie bez banku”, a scalenie bez nich wymaga kliknięcia „Scal bez nich”.',
        where: ['Homebanking'],
      },
      {
        id: 'bezpieczenstwo-i-silnik',
        kind: 'improved',
        icon: 'shield',
        title: 'Nowy silnik aplikacji i bezpieczeństwo',
        summary:
          'Aplikacja działa na aktualnej, wspieranej wersji Electrona (44). Treść szablonów, uchwał i wysłanych maili jest oczyszczana z kodu, a pliki z historii czy załączników nie otworzą się, jeśli są programami albo leżą na cudzym serwerze.',
        details: [
          'Na Windows sesja logowania i hasło poczty są szyfrowane kontem Windows.',
          'Okno wyboru pliku otwiera się w folderze, z którego ostatnio coś wybrałeś.',
          'Noty świadczeń nie nadpisują plików o tej samej nazwie — dostają końcówkę -1, -2.',
          'Linki w podglądzie wysłanego maila nie otwierają się w oknie aplikacji.',
        ],
        note: {
          type: 'warning',
          text: 'Wymagania: macOS 13 lub nowszy, Windows 10/11 w wersji 64-bitowej.',
        },
      },
    ],
  },
  {
    version: '10.2.0',
    date: '2026-10-16',
    title: 'Pulpit pokazuje, na jakie konto poszedł wyciąg, a Konwerter ostrzega przed ponowną konwersją',
    tagline:
      'Na Pulpicie konwersje stoją pod wyciągiem, z którego powstały, i każda mówi, kiedy ją zrobiono i na jakie konto. Konwersję zrobioną drugi raz przez pomyłkę odrzucisz jednym kliknięciem, a Konwerter rozpoznaje wyciąg, który jest już w DOM.',
    stats: [
      { value: '1', label: 'nowa funkcja' },
      { value: '2', label: 'usprawnienia' },
    ],
    highlights: [
      {
        id: 'pulpit-konto-konwersji',
        kind: 'improved',
        icon: 'check-circle',
        title: 'Pulpit pokazuje, na jakie konto wyciąg został zaksięgowany',
        summary:
          'Każdy plik księgowy na Pulpicie mówi, kiedy go skonwertowano i na jakie konto — np. „Eksploatacja 2 (131-2)”. Widać od razu, czy ponowna konwersja tego samego wyciągu poszła na inne konto niż ta już zaksięgowana.',
        where: ['Pulpit'],
        steps: [
          {
            do: 'Rozwiń wspólnotę na Pulpicie.',
            then: 'Każdy wyciąg z „Pliki z folderu” jest osobną kartą, a pod nim stoją jego konwersje. Konwersje plików spoza folderu są w osobnej grupie „Inne konwersje”.',
          },
          {
            do: 'Spójrz na znaczniki przy pliku księgowym.',
            then: '„Skonwertowany {data}” i konto: zielone „W DOM na …”, gdy plik jest już w DOM, albo „Na konto …”, gdy czeka.',
          },
          {
            do: 'Spójrz na wyciąg z folderu.',
            then: 'Widać, ile razy go skonwertowano i kiedy (np. „Skonwertowany 3× · 02.10 – 16.10” — po najechaniu wszystkie godziny), i stan każdego konta: „W DOM na Eksploatacja (131-1)”, „Na konto Eksploatacja 2 (131-2)”.',
          },
        ],
        expect: [
          'Nazwy plików są teraz prostokątami, a stany — zaokrąglonymi znacznikami, więc jedno nie myli się z drugim.',
          'Pliki utworzone, zanim w aplikacji pojawiły się typy kont, nie mają znacznika konta.',
        ],
      },
      {
        id: 'pulpit-odrzuc-duplikat',
        kind: 'new',
        icon: 'x-circle',
        title: 'Odrzucanie konwersji zrobionej drugi raz przez pomyłkę',
        summary:
          'Ten sam wyciąg skonwertowany ponownie na to samo konto nie musi już blokować wspólnoty na „Częściowo”. Odrzucona konwersja zostaje na liście i da się ją otworzyć, ale nie liczy się do zaksięgowania.',
        where: ['Pulpit'],
        steps: [
          {
            do: 'W wierszu konwersji, która nie jest jeszcze w DOM, kliknij „⋯” → „Odrzuć — duplikat” i potwierdź.',
            then: 'Wiersz robi się szary, a w kolumnie W DOM pojawia się „Odrzucone”. Wspólnota przestaje na niego czekać.',
          },
          {
            do: 'Pomyliłeś się? Kliknij „Przywróć” w tym samym wierszu.',
            then: 'Konwersja znów czeka na zaksięgowanie.',
          },
        ],
        expect: ['Nie księguj odrzuconego pliku w DOM — to ten sam wyciąg, który już tam jest.'],
      },
      {
        id: 'konwerter-wyciag-juz-w-dom',
        kind: 'improved',
        icon: 'alert-triangle',
        title: 'Konwerter mówi, gdzie wyciąg już poszedł',
        summary:
          'Konwerter rozpoznaje wyciąg skonwertowany wcześniej po jego treści, nie po nazwie pliku, i pisze pod nazwą pliku, na jakie konto i kiedy już poszedł.',
        where: ['Konwerter'],
        steps: [
          {
            do: 'Wczytaj wyciąg, który był już konwertowany.',
            then: 'Na czerwono: „Ten wyciąg jest już w DOM na Eksploatacja (131-1) — oznaczony …”. Na żółto, gdy był tylko skonwertowany: „…nie jest jeszcze w DOM”.',
          },
        ],
        expect: [
          'Konwersji nie blokuje — ponowna konwersja może być celową poprawką na inne konto.',
          'Plik o tej samej nazwie, ale innej treści (np. „operacje (1).xml” z kolejnego miesiąca), nie wywołuje już ostrzeżenia, a ten sam wyciąg pod inną nazwą — tak.',
        ],
      },
    ],
  },
  {
    version: '10.1.0',
    date: '2026-10-15',
    title: 'Homebanking rozpoznaje bank po rachunku, a zarząd i reguły lokali są w formularzu adresu',
    tagline:
      'Homebanking nie przypisuje już plików do złego banku — bank wspólnoty bierze z Adresów. W formularzu adresu edytujesz zarząd i reguły lokali, w formularzu jednostki ZGN pełnomocników, a szablon maila zapiszesz jako kopię.',
    stats: [
      { value: '1', label: 'nowa funkcja' },
      { value: '3', label: 'usprawnienia' },
      { value: '2', label: 'poprawki' },
    ],
    highlights: [
      {
        id: 'homebanking-bank-po-rachunku',
        kind: 'fixed',
        icon: 'building',
        title: 'Homebanking: bank rozpoznany po rachunku wspólnoty',
        summary:
          'Homebanking rozpoznaje bank po rachunku nadawcy: najpierw szuka go w Adresach, a gdy go tam nie ma — po prefiksie z „Banków”. Wcześniej czterocyfrowy prefiks jednego banku potrafił trafić w środek numeru rachunku innego banku i linia lądowała w złym pliku, np. Bank Pocztowy jako PKO BP, a PKO SA jako BNP Paribas.',
        details: [
          'Prefiks porównujemy tylko z kodem banku w numerze rachunku — z drugą grupą cyfr (np. 1020 dla PKO BP) albo z trzecią (numer oddziału). Kwota, data i reszta numeru już się nie liczą.',
          'Gdy rachunek pasuje do więcej niż jednego banku, plik dostaje „Nierozpoznany” zamiast zgadywania — bank zaznaczasz sam.',
        ],
        where: ['Homebanking'],
        steps: [
          {
            do: 'Wrzuć pliki Homebanking jak dotąd.',
            then: 'Przy każdym pliku widać bank, w którym wspólnota ma rachunek zapisany w Adresach.',
          },
          {
            do: 'Jeśli przy pliku jest „Nierozpoznany”, otwórz „Banki”, kliknij „Edytuj” przy banku i wpisz w „Prefixy rachunku” drugą grupę cyfr jego numeru rachunku.',
            then: 'Po ponownym wrzuceniu pliku bank jest rozpoznany.',
          },
        ],
        expect: [
          'W „Bankach” bank bez prefiksów ma dopisek „tylko rachunki z Adresów” — rozpoznasz go wyłącznie po rachunkach zapisanych w Adresach.',
        ],
        note: {
          type: 'tip',
          text: 'Pliki scalone wcześniej warto przejrzeć: jeśli linia wspólnoty trafiła do pliku złego banku, scal te pliki jeszcze raz.',
        },
      },
      {
        id: 'adres-zarzad-reguly-w-formularzu',
        kind: 'improved',
        icon: 'users',
        title: 'Zarząd i reguły lokali w formularzu adresu',
        summary:
          'Formularz adresu ma sekcje „Zarząd” i „Reguły numeru lokalu” — dodasz, poprawisz i usuniesz je w tym samym miejscu co resztę danych wspólnoty, także przy zakładaniu nowego adresu.',
        details: [
          'Edytowany adres otwiera się ze zwiniętymi sekcjami, a nagłówek każdej mówi, co w niej jest, np. pierwsze osoby z zarządu. Rozwijasz tylko tę, którą zmieniasz. Nowy adres otwiera się rozwinięty — wszystko jest do wypełnienia.',
          'Zarząd i reguły zmienione w formularzu zapisują się razem z adresem, przyciskiem „Zapisz”. Okna „Zarząd” i „Reguły lokali” otwierane z listy adresów działają jak dotąd i zapisują od razu.',
        ],
        where: ['Adresy', 'Edytuj'],
        steps: [
          {
            do: 'W „Adresach” kliknij „Edytuj” przy wspólnocie.',
            then: 'Formularz otwiera się ze zwiniętymi sekcjami; w nagłówku „Zarząd” widać pierwsze osoby.',
          },
          {
            do: 'Rozwiń „Zarząd” i kliknij „Dodaj członka zarządu”.',
            then: 'Otwiera się formularz osoby; po zatwierdzeniu osoba jest na liście.',
          },
          {
            do: 'Kliknij „Zapisz”.',
            then: 'Adres zapisuje się razem z zarządem i regułami numeru lokalu.',
          },
        ],
      },
      {
        id: 'zgn-pelnomocnicy-w-formularzu',
        kind: 'improved',
        icon: 'building',
        title: 'Pełnomocnicy jednostki ZGN w jej formularzu',
        summary:
          'W formularzu jednostki ZGN każdy pełnomocnik ma przyciski edycji i usuwania — nie trzeba już wracać do listy jednostek.',
        details: [
          'Zmiany pełnomocników zapisują się od razu, niezależnie od „Zapisz” jednostki. Edytowana jednostka otwiera się ze zwiniętymi sekcjami, tak jak adres.',
        ],
        where: ['Adresy', 'Jednostki ZGN', 'Edytuj'],
        steps: [
          {
            do: 'W „Adresach” przejdź do „Jednostki ZGN” i kliknij „Edytuj” przy jednostce.',
            then: 'Rozwiń „Pełnomocnicy” — przy każdej osobie jest ikona edycji i kosza.',
          },
        ],
      },
      {
        id: 'mailing-szablon-jako-kopia',
        kind: 'new',
        icon: 'copy',
        title: 'Szablon maila zapiszesz jako kopię',
        summary:
          'W edytorze szablonu jest przycisk „Zapisz jako kopię”: to, co widzisz w edytorze, staje się nowym szablonem, a oryginał zostaje bez zmian.',
        where: ['Mailing', 'Szablony'],
        steps: [
          { do: 'Otwórz istniejący szablon i zmień, co trzeba.' },
          {
            do: 'Kliknij „Zapisz jako kopię”.',
            then: 'Powstaje szablon z dopiskiem „(kopia)” w nazwie, a edytor przełącza się na niego.',
          },
        ],
      },
      {
        id: 'zadania-archiwizacja-z-formularza',
        kind: 'improved',
        icon: 'archive',
        title: 'Archiwizacja zadania z jego formularza',
        summary:
          'W stopce formularza edycji zadania jest przycisk „Archiwizuj zadanie” (albo „Przywróć z archiwum”). Działa od razu, a formularz zostaje otwarty z Twoimi zmianami.',
        where: ['Zadania'],
        steps: [
          {
            do: 'Otwórz zadanie do edycji i kliknij „Archiwizuj zadanie”.',
            then: 'Zadanie trafia do archiwum, a przycisk zmienia się na „Przywróć z archiwum”.',
          },
        ],
      },
      {
        id: 'pit-oznaczenia-od-razu',
        kind: 'fixed',
        icon: 'check',
        title: 'PIT: złożenie i pobranie widać od razu',
        summary:
          'Na otwartym ekranie wspólnoty oznaczenie PIT-u jako złożonego i pobranie pliku pokazują się od razu — bez zamykania i ponownego otwierania ekranu. Niezapisane zmiany w danych zostają nietknięte.',
        where: ['Podatki', 'PIT'],
        steps: [
          {
            do: 'Otwórz wspólnotę, pobierz PIT-11 albo oznacz go jako złożony.',
            then: 'Stan dokumentu zmienia się od razu na tym samym ekranie.',
          },
        ],
      },
    ],
  },
  {
    version: '10.0.0',
    date: '2026-10-11',
    title: 'CIT-8 z wysyłką do e-Deklaracji, PIT-11 i PIT-4R oraz uchwały zebrań',
    tagline:
      'Moduł „Podatki” ma dwie nowe zakładki: „CIT” liczy zeznanie CIT-8 każdej wspólnoty ze sprawozdania finansowego i wysyła podpisany XML prosto do e-Deklaracji, a „PIT” przygotowuje PIT-11 i PIT-4R. W „Zebraniach” dochodzą uchwały z szablonów i osobne oznaczanie gotowości każdego dokumentu, a na Pulpicie oznaczysz inną osobę przez @.',
    stats: [
      { value: '9', label: 'nowych funkcji' },
      { value: '13', label: 'usprawnień' },
      { value: '1', label: 'poprawka' },
    ],
    highlights: [
      {
        id: 'podatki-cit',
        kind: 'new',
        icon: 'landmark',
        title: 'Podatki → CIT: zeznanie CIT-8 wspólnoty ze sprawozdania',
        summary:
          'Dla każdej wspólnoty z Adresów powstaje CIT-8 wyliczony ze sprawozdania finansowego z biblioteki Sprawozdań. Gdy wspólnota ma dochód zwolniony, XML i PDF dostają załącznik CIT-8/O.',
        details: [
          'Każda pozycja sprawozdania jest przypisana do przychodów lub kosztów — opodatkowanych albo zwolnionych — według słownika pozycji. Pozycje, których słownik nie zna, możesz dopasować przez AI. AI tylko proponuje: dopóki propozycji nie zatwierdzisz, PDF i XML są zablokowane.',
          'Koszty wspólne aplikacja dzieli proporcją przychodów, a dochód zwolniony odejmuje w zeznaniu. Wyliczenie widzisz krok po kroku w sekcji „Wyliczenie podatku”.',
          'Dane wspólnoty (NIP, nazwa, siedziba, urząd skarbowy) pochodzą z nowej sekcji „Dane identyfikacyjne (podatkowe)” w Adresach.',
        ],
        where: ['Podatki', 'CIT'],
        steps: [
          {
            do: 'Wybierz rok w nagłówku i kliknij „Podepnij sprawozdania z biblioteki”, a potem potwierdź.',
            then: 'Każda wspólnota dostaje sprawozdanie za ten rok (a gdy pełnego nie ma — najnowsze niepełne), brakujące zeznania się tworzą i od razu zapisują. Pojedynczo zrobisz to w wierszu przyciskiem „Utwórz z <rok>” albo w zeznaniu przez „Wybierz sprawozdanie” → „Dołącz”.',
          },
          {
            do: 'Kliknij wspólnotę na liście.',
            then: 'Widzisz sekcje „Zeznanie”, „Wspólnota”, „Zaliczki wpłacone w roku”, „Sprawozdanie finansowe”, „Pozycje sprawozdania”, „Wyliczenie podatku” i „Osoba podpisująca”. „Odśwież z Adresów” wpisuje aktualne dane wspólnoty.',
          },
          {
            do: 'Przy „Pozycjach sprawozdania” kliknij „Dopasuj AI”, przejrzyj propozycje i kliknij „Zatwierdź propozycje AI · <liczba>” (albo „Zatwierdź propozycję” przy jednej pozycji).',
            then: 'Pozycje dostają kategorię, a wyliczenie podatku się przelicza. Gdy AI nie jest pewne, pozycję przypisujesz ręcznie. „Zapisz regułę w słowniku” sprawia, że ta sama nazwa pozycji trafi do tej kategorii we wszystkich zeznaniach.',
          },
          {
            do: 'Kliknij „Zapisz”, a potem „Pobierz PDF”, „Pobierz XML” albo „Podpisz kartą”. Kilka zeznań naraz: zaznacz je na liście i użyj paska na dole („Pobierz XML · <liczba>”, „Podpisz · <liczba>”, „Oznacz jako złożone · <liczba>”).',
            then: 'Pliki trafiają do podfolderu „CIT-8 <rok>” w „Folderze deklaracji podatkowych” z Ustawień (bez ustawionego folderu — do Pobranych). Podpisany XML to „… (podpisana).xml”; PDF podpiszesz też, zaznaczając „Podpisz też PDF (PAdES)”.',
          },
        ],
        expect: [
          'Reguły słownika edytujesz przyciskiem „Słownik pozycji CIT”: zakładki „Reguły”, „Przychody bez reguły”, „Koszty bez reguły”, „Bez trafień” i „Sprawdzenie AI”. Zmiany obowiązują po „Zapisz”.',
          'Filtry „Złożone”, „Bez zeznania” i „Bez sprawozdania” pokazują, co jeszcze zostało do zrobienia.',
          'Rok w nagłówku to rok podatkowy — zakładka otwiera się na bieżącym roku, więc żeby złożyć zeznanie za 2025, przełącz rok na 2025.',
        ],
        note: {
          type: 'warning',
          text: 'Sprawozdanie musi obejmować cały rok (01.01–31.12). Niepełny okres blokuje PDF do kliknięcia „Akceptuj niepełny okres” i wtedy zeznanie jest tylko orientacyjne. Wzór CIT-8 (34) jest potwierdzony dla 2025; dla 2026 aplikacja pokazuje ostrzeżenie, a lat sprzed 2025 nie obsługuje.',
        },
      },
      {
        id: 'e-deklaracje-wysylka',
        kind: 'new',
        icon: 'upload',
        title: 'CIT-8 wysyłany prosto do e-Deklaracji, z UPO',
        summary:
          'Podpisane zeznanie CIT-8 nie musi już przechodzić przez e-Formularz — aplikacja wysyła je do bramki e-Deklaracji sama, a potem sama odbiera UPO.',
        details: [
          'Domyślnie aplikacja wysyła do bramki testowej Ministerstwa Finansów: nic nie trafia do urzędu, a Ty sprawdzasz, czy plik przechodzi. Na bramkę produkcyjną przełączasz się w Ustawieniach, osobno na każdym komputerze.',
          'Po wysyłce aplikacja co 30 sekund sama sprawdza UPO w tle, także przy zamkniętej zakładce, i daje znać, gdy przyjdzie. UPO z bramki produkcyjnej od razu oznacza zeznanie jako złożone.',
        ],
        where: ['Podatki', 'CIT', 'Podpisz kartą'],
        steps: [
          {
            do: 'Kliknij „Podpisz kartą” w zeznaniu albo „Podpisz · <liczba>” przy zaznaczonych, i zaznacz „Wyślij do e-Deklaracji”.',
            then: 'Okno pokazuje znaczek „TEST” albo „PRODUKCJA” — przy teście z dopiskiem, że nic nie trafi do urzędu.',
          },
          {
            do: 'Wpisz PIN i podpisz.',
            then: 'Po podpisaniu wszystkich zeznań XML-e idą do bramki. W sekcji „Wysyłka do e-Deklaracji” zeznania widać numer referencyjny i stan: „W trakcie przetwarzania”, „Przyjęte — UPO”, „Błąd transmisji” albo „Odrzucone” z opisem z bramki.',
          },
          {
            do: 'Gdy UPO przyjdzie, kliknij „Pobierz UPO”.',
            then: 'Zapisuje się plik „… UPO.xml” (z bramki testowej „… UPO (TEST).xml”). Działa na każdym komputerze, nie tylko na tym, z którego wysłano.',
          },
        ],
        expect: [
          'Nie chcesz czekać na automat? „Sprawdź UPO” w zeznaniu albo „Sprawdź UPO · <liczba>” na liście pyta bramkę od razu.',
          'Na produkcji zeznanie z UPO, czekające na UPO albo oznaczone jako złożone nie zostanie wysłane drugi raz — do zmian służy korekta.',
          'Po błędzie sieci zeznanie trzeba podpisać i wysłać jeszcze raz.',
          'PIT na razie wczytujesz do e-Deklaracji sam, jak dotąd.',
        ],
        note: {
          type: 'warning',
          text: 'Bramkę produkcyjną włączysz w Ustawienia → Administracja → „Wysyłka e-Deklaracji” → „Wysyłaj do bramki produkcyjnej”. Zanim to zrobisz, upewnij się, że dla każdej wspólnoty, za którą podpisujesz, jest złożone pełnomocnictwo UPL-1 — bez niego urząd odrzuci zeznanie.',
        },
      },
      {
        id: 'podatki-pit',
        kind: 'new',
        icon: 'briefcase',
        title: 'Podatki → PIT: PIT-11 i PIT-4R',
        summary:
          'Dla każdej wspólnoty i roku masz listę osób (zarząd, dozorcy, zarządca) z kwotami oraz PIT-4R z zaliczkami miesiąc po miesiącu. Z tego powstają gotowe pliki do e-Deklaracji.',
        details: [
          'Zeszłoroczne kwoty widać pod każdym polem, więc od razu wiesz, z czym porównać nowe. Koszty, dochód i zaliczka zarządcy (art. 13) liczą się same; koszty zlecenia domyślnie wg reguły 20% z limitem 3 000 zł (3 600 zł przy podwyższonych).',
          'Aplikacja pilnuje błędów, które dotąd kończyły się korektą: zły PESEL, brak adresu, PIT-4R niezgodny z sumą PIT-11 (ostrzeżenie), niewłaściwy urząd skarbowy. Dokument z błędem nie wyjdzie, dopóki go nie poprawisz.',
          'Podpisany XML (XAdES) to plik, który wczytujesz do e-Deklaracji. PDF to kopia dla podatnika — podpisuje się go tylko na życzenie.',
        ],
        where: ['Podatki', 'PIT'],
        steps: [
          {
            do: 'Kliknij „Importuj XML” i wskaż folder z plikami PIT-11 i PIT-4R z e-Deklaracji (np. za poprzedni rok).',
            then: 'Pojawiają się wspólnoty z osobami i PIT-4R. Osoby, przy których import znalazł coś podejrzanego (zły PESEL, rok, kwoty), są oznaczone „do przeglądu” i czekają na Twoje „Sprawdzone”.',
          },
          {
            do: 'Wybierz nowy rok w nagłówku i kliknij „Przenieś z <rok>”.',
            then: 'Powstaje nowy rok z danymi poprzedniego: te same osoby, tytuły i kwoty (oznaczenia „złożone” i pobrane pliki nie przechodzą). To ostatnie znane kwoty — popraw je ręcznie; poprzedni rok widać pod polami jako punkt odniesienia.',
          },
          {
            do: 'Kliknij „Szablon Excel”, uzupełnij kwoty w arkuszu i wczytaj go przyciskiem „Wczytaj Excel” — albo wpisz kwoty ręcznie na ekranie wspólnoty.',
            then: 'Kwoty z arkusza trafiają do osób i do PIT-4R. Arkusz wczytany bez zmian nic nie zmienia.',
          },
          {
            do: 'Otwórz wspólnotę i sprawdź PIT-4R: miesięczne zaliczki oraz ramkę „Zgodność z PIT-11”.',
            then: 'Jeśli sumy się nie zgadzają, widzisz o ile — popraw przed wysłaniem.',
          },
          {
            do: 'Zaznacz dokumenty na liście i kliknij „Podpisz”, wybierz certyfikat i wpisz PIN.',
            then: 'Jednym PIN-em podpisują się wszystkie zaznaczone. Pliki „… (podpisany).xml” i PDF-y lądują w „PIT <rok>” w folderze z Ustawień, osobny podfolder dla każdej wspólnoty.',
          },
          {
            do: 'Wczytaj podpisany XML do e-Deklaracji (bezpośrednia wysyłka z aplikacji jest na razie tylko w zakładce „CIT”), a potem kliknij „Oznacz jako złożone” i wpisz numer referencyjny z bramki.',
            then: 'Dokument dostaje zielone oznaczenie, a pasek postępu na górze liczy złożone.',
          },
        ],
        expect: [
          'Pliki bez podpisu (sam XML i PDF) pobierzesz przyciskiem „Pobierz wszystko” albo „Pobierz XML i PDF” przy zaznaczeniu.',
          'Korekta: przy osobie lub PIT-4R wybierz cel „Korekta” i wpisz uzasadnienie — trafia do załącznika ORD-ZU. W PDF jest to osobna strona (MF nie udostępnia płaskiego wzoru ORD-ZU).',
        ],
        note: {
          type: 'warning',
          text: 'Wzory PIT-11 (29) i PIT-4R (13) są potwierdzone dla 2024 i 2025. Dla 2026 aplikacja zakłada, że się nie zmieniły — przed styczniem 2027 sprawdź, czy MF nie wydał nowych (e-Deklaracje odrzucą plik niezgodny ze schematem).',
        },
      },
      {
        id: 'podpis-pdf-xml',
        kind: 'new',
        icon: 'signature',
        title: 'Podpis kwalifikowany: dowolny PDF lub XML jednym PIN-em',
        summary:
          'Nowy moduł „Podpis kwalifikowany” podpisuje kartą Szafir dowolne pliki — nie tylko deklaracje z aplikacji. PDF dostaje podpis PAdES, XML podpis XAdES (ten sam, co PIT i CIT wysyłane do e-Deklaracji). Wiele plików podpiszesz jednym PIN-em.',
        details: [
          'Podpisana kopia trafia obok oryginału jako „… (podpisany).pdf” albo „… (podpisany).xml”. Oryginał zostaje bez zmian, a istniejący plik nigdy nie jest nadpisywany.',
          'W XML-u podpis trafia do środka pliku, jako ostatni element — reszta treści zostaje co do znaku taka sama.',
          'Plików, których nie da się podpisać, aplikacja nie przepuszcza do karty i od razu podaje powód: plik już podpisany, PDF zabezpieczony hasłem, XML w innym kodowaniu niż UTF-8 albo uszkodzony.',
        ],
        where: ['Podpis kwalifikowany', 'Podpisywanie'],
        steps: [
          {
            do: 'Przeciągnij pliki PDF lub XML na pole „Podpisz pliki PDF i XML” albo kliknij je i wybierz pliki.',
            then: 'Pliki pojawiają się w tabeli „Dodane pliki” ze stanem „Gotowy do podpisu” albo „Nie do podpisania” — wtedy pod nazwą widać powód.',
          },
          {
            do: 'Zaznacz pliki ptaszkami (Shift+klik zaznacza zakres) i na pasku na dole kliknij „Podpisz zaznaczone · <liczba>”. Pojedynczy plik podpiszesz przyciskiem „Podpisz” w jego wierszu.',
            then: 'Okno pokazuje kartę, certyfikat i liczbę plików do podpisu.',
          },
          {
            do: 'Wpisz PIN raz i kliknij „Podpisz <liczba> plików”.',
            then: 'Pasek postępu pokazuje podpisywany plik; „Przerwij” zatrzymuje po bieżącym. Na końcu podsumowanie: co podpisano (kliknij nazwę, żeby otworzyć), co pominięto i dlaczego.',
          },
        ],
        expect: [
          'Każde podpisywanie zapisuje się w zakładce „Historia” modułu: kto, jakim certyfikatem i które pliki.',
          'Podpisu PDF nie widać na stronie — sprawdzisz go w panelu podpisów czytnika PDF (np. Adobe Acrobat).',
        ],
      },
      {
        id: 'adresy-dane-identyfikacyjne',
        kind: 'new',
        icon: 'building',
        title: 'Adresy: dane identyfikacyjne wspólnoty do podatków',
        summary:
          'Karta adresu ma nową sekcję „Dane identyfikacyjne (podatkowe)”: NIP, REGON, pełna nazwa, siedziba, urząd skarbowy i jego kod, telefon i e-mail. Z tych danych korzystają CIT, PIT i DN-1.',
        where: ['Adresy', 'Edytuj', 'Dane identyfikacyjne (podatkowe)'],
        steps: [
          {
            do: 'Kliknij „Edytuj” przy adresie i uzupełnij pola w sekcji „Dane identyfikacyjne (podatkowe)”. „Kod urzędu” wybierasz z wyszukiwarki urzędów skarbowych.',
            then: 'Aplikacja od razu sprawdza sumę kontrolną NIP-u. Po zapisaniu dane są gotowe dla zeznań CIT-8 i PIT-4R.',
          },
          {
            do: 'Raz, na start: kliknij „Zasil danymi z DN-1”, a potem „Zasil dane”.',
            then: 'Puste pola wypełniają się danymi z deklaracji DN-1 (nic nie jest nadpisywane). Raport pokazuje, które wspólnoty uzupełniono, które już były wypełnione, a których nie udało się dopasować.',
          },
        ],
        expect: [
          'Filtr „Braki informacji” pokazuje adresy z niepełnymi danymi; podpowiedź na znaczku mówi, czego brakuje.',
        ],
      },
      {
        id: 'zebrania-uchwaly',
        kind: 'new',
        icon: 'file-text',
        title: 'Zebrania → Uchwały: kilka uchwał z szablonów naraz',
        summary:
          'W zakładce „Uchwały” zebrania wybierasz wiele szablonów z Mailingu, a aplikacja robi z nich osobne uchwały — z datą, godziną i miejscem zebrania wstawionymi z kalendarza.',
        details: [
          'Data, godzina i miejsce nie są wpisywane na stałe: aplikacja czyta je z kalendarza za każdym razem, gdy pokazuje albo drukuje uchwałę. Przesuniesz zebranie w kalendarzu — termin zmieni się we wszystkich uchwałach sam. Zebranie bez powiązania z kalendarzem bierze te dane z własnych ustawień zebrania.',
          'Każda uchwała jest kopią szablonu: poprawki w treści robisz tylko w tej uchwale, a późniejsza zmiana szablonu jej nie rusza. Pola dynamiczne, których kalendarz nie zna (np. numer uchwały czy kwota), wpisujesz klikając je w tekście. Lista pokazuje, którym uchwałom jeszcze czegoś brakuje.',
          'Nowa wersja zebrania (1.1, 1.2 …) zaczyna z kopią uchwał poprzedniej, a uchwały trafiają też do „Pakietu PDF” w zakładce „Podsumowanie”.',
        ],
        where: ['Zebrania', '<wybrane zebranie>', 'Uchwały'],
        steps: [
          {
            do: 'Kliknij „Dodaj uchwały”. Wszystkie szablony typu „Uchwała” są od razu zaznaczone — odznacz te, których nie potrzebujesz, i kliknij „Dodaj wybrane (<liczba>)”.',
            then: 'Każdy zaznaczony szablon staje się osobną uchwałą na liście.',
          },
          {
            do: 'Kliknij „Podgląd” przy uchwale albo jej tytuł, by ją edytować.',
            then: 'Widzisz uchwałę tak, jak się wydrukuje. Puste pola są oznaczone — kliknij pole i wpisz wartość, potem „Zapisz”.',
          },
          {
            do: 'Kliknij „Pobierz PDF” przy uchwale albo „Pobierz wszystkie (PDF)” nad listą.',
            then: 'Plik trafia do folderu Pobrane. Uchwała z pustym polem nie wyjdzie — aplikacja mówi, czego brakuje.',
          },
          {
            do: 'Przeciągnij uchwałę za uchwyt po lewej, żeby zmienić kolejność. W menu „⋯” możesz też przesunąć ją o jedno miejsce, zduplikować albo usunąć.',
          },
        ],
        expect: [
          'Wszyscy użytkownicy muszą zaktualizować aplikację, zanim ktokolwiek doda pierwszą uchwałę: starsza wersja, zapisując zawiadomienie lub notatkę wersji zebrania, usunęłaby dodane uchwały.',
          'Szablony uchwał tworzysz w Mailing → Szablony, wybierając nowy, wbudowany typ „Uchwała”.',
          'W „Podsumowaniu” zebrania uchwały mają własny wiersz (gotowe / do uzupełnienia) i przełącznik w pakiecie PDF.',
        ],
        note: {
          type: 'tip',
          text: 'Żeby tytuł uchwały na liście był czytelny, wpisz w temacie szablonu np. „Uchwała nr {{Numer uchwały}} w sprawie …” — temat jest tytułem, a treść pełnym tekstem uchwały.',
        },
      },
      {
        id: 'zebrania-gotowosc-dokumentow',
        kind: 'improved',
        icon: 'file-check',
        title: 'Zebrania: każdy dokument oznaczasz jako gotowy osobno',
        summary:
          'Zawiadomienie, sprawozdanie finansowe, plan gospodarczy i uchwały mają własny status. Wersja zebrania jest przygotowana dopiero, gdy wszystkie cztery są gotowe.',
        where: [
          'Zebrania',
          '<wybrane zebranie>',
          'Zawiadomienie / Sprawozdania finansowe / Plan gospodarczy / Uchwały',
        ],
        steps: [
          {
            do: 'Na dole zakładki dokumentu, w ramce „Status”, kliknij „Przygotowane”.',
            then: 'Dokument jest oznaczony jako gotowy. Na liście zebrań podpowiedź przy statusie pokazuje „gotowe <n> z <liczba> dokumentów” i co jeszcze nie jest oznaczone.',
          },
          {
            do: 'Kliknij znaczek „z kalendarza” albo „Niegotowe” na liście zebrań.',
            then: 'Otwiera się karta spotkania z Kalendarza w osobnym oknie.',
          },
        ],
        expect: [
          'Zebranie, którego spotkanie w Kalendarzu nie doszło do kroku „Przygotuj”, ma znaczek „Niegotowe” i nie da się go jeszcze otworzyć.',
          'Nowe przyciski: „Dodaj poprawki” (nowa wersja jako kopia poprzedniej), „Usuń wersję”, „Zmień dane” (szczegóły zebrania edytowane na miejscu) i „Usuń zawiadomienie”.',
        ],
      },
      {
        id: 'kalendarz-termin-wysylki',
        kind: 'improved',
        icon: 'calendar',
        title: 'Kalendarz: termin wysyłki materiałów i blokada niegotowej wysyłki',
        summary:
          'Każde spotkanie ma „Termin wysyłki” materiałów, podpowiadany z typu spotkania. Zawiadomienia nie wyślesz, dopóki wszystkie dokumenty zebrania nie są gotowe.',
        where: ['Kalendarz', '<spotkanie>', 'Edytuj'],
        steps: [
          {
            do: 'W formularzu spotkania sprawdź pole „Termin wysyłki”.',
            then: 'Jest wyliczone z typu spotkania („Materiały wysłać X dni przed spotkaniem”). Możesz wpisać inny dzień; „Jak w typie” przywraca podpowiedź.',
          },
          {
            do: 'Użyj nowego filtra „Materiały” nad kalendarzem.',
            then: 'Widzisz spotkania wg stanu materiałów: „Niepotrzebne”, „Potrzebne”, „Do przygotowania”, „Przygotowane”, „Wysłane”, „Po terminie”.',
          },
        ],
        expect: [
          'Kafelek wysyłki zawiadomienia oraz kroki „Przygotowane” i „Wysłane” są nieaktywne, dopóki dokumenty nie są gotowe — podpowiedź wymienia, których brakuje.',
          'Na Pulpicie, w karcie „Spotkania — do zrobienia”, pojawia się „Materiały po terminie”; kliknięcie otwiera Kalendarz na właściwym miesiącu.',
          'Dodając spotkanie, które już jest w kalendarzu (ten sam typ), dostajesz ostrzeżenie o duplikacie.',
          'Nowe powiadomienia (domyślnie włączone): „Zbliża się termin materiałów”, „Materiały po terminie” i „Zmiana terminu spotkania” — wyłączysz je w Ustawieniach powiadomień.',
        ],
      },
      {
        id: 'plan-zaliczki-ai',
        kind: 'improved',
        icon: 'coins',
        title: 'Plan gospodarczy: zaliczki A i B, zmiana stawki w ciągu roku i stawka z AI',
        summary:
          'Plan pokazuje bilans zaliczki „A” i zaliczki „B” na fundusz remontowy, pozwala zmienić stawkę od wybranego miesiąca i podpowiada stawkę przez AI.',
        where: ['Zebrania', '<wybrane zebranie>', 'Plan gospodarczy'],
        steps: [
          {
            do: 'W sekcji zaliczki kliknij „Ustaw tę stawkę”.',
            then: 'Wpisuje się stawka, przy której część I planu się bilansuje.',
          },
          {
            do: 'Kliknij „Zmiana stawki w ciągu roku” i ustaw „Nowa stawka od:”.',
            then: 'Plan liczy zaliczki osobno dla każdego okresu.',
          },
          {
            do: 'Kliknij „Zaproponuj z AI”, opcjonalnie wpisz wskazówki i kliknij „Zaproponuj stawkę”.',
            then: 'Pojawia się „Propozycja AI” z bilansem i uzasadnieniem. „Zastosuj” wpisuje stawkę (plan zmienia się po zapisaniu), „Odrzuć” ją pomija.',
          },
        ],
        expect: [
          'Przy każdej pozycji kosztu znaczek „+<procent>” ustawia jej własny wzrost (0% = bez wzrostu); pozostałe pozycje dopasowują się tak, żeby wzrost łączny się zgadzał.',
          'Uzasadnienie AI zostaje w planie, ale nie trafia na wydruk.',
        ],
      },
      {
        id: 'pulpit-wzmianki',
        kind: 'new',
        icon: 'message-square',
        title: 'Pulpit: oznaczanie osób przez @',
        summary:
          'W notatce do priorytetu i w uwadze do księgowania wpisz „@” i wybierz osobę — dostanie powiadomienie.',
        where: ['Pulpit', 'Dodaj notatkę / Uwaga do księgowania'],
        steps: [
          {
            do: 'Wpisz „@” i pierwsze litery imienia lub nazwiska.',
            then: 'Pojawia się lista pasujących osób (wielkość liter i polskie znaki nie mają znaczenia). Wybrana osoba wyświetla się w tekście jako znaczek.',
          },
          {
            do: 'Zapisz notatkę.',
            then: 'Oznaczona osoba dostaje powiadomienie „Oznaczono Cię na Pulpicie” — systemowe i w dzwonku. Oznaczenie dodane przy edycji notatki też wysyła powiadomienie.',
          },
        ],
      },
      {
        id: 'ustawienia-administracja',
        kind: 'improved',
        icon: 'settings',
        title: 'Ustawienia: sekcja „Administracja” na końcu',
        summary:
          'Model AI, skrzynka pocztowa (SMTP), kopie zapasowe, konwertery i nowa „Wysyłka e-Deklaracji” są w zwiniętej sekcji „Administracja” na końcu Ustawień. Folder na deklaracje nazywa się teraz „Folder deklaracji podatkowych (DN-1, CIT-8, PIT)”.',
        where: ['Ustawienia', 'Administracja'],
      },
      {
        id: 'mailing-pola-z-zebrania',
        kind: 'new',
        icon: 'sparkles',
        title: 'Pola dynamiczne z zebrania: sprawozdanie, plan i uchwały w treści pisma',
        summary:
          'Pięć nowych pól wbudowanych wstawia do zawiadomienia i uchwał kwoty prosto z zebrania: wynik funduszu remontowego, wynik salda zaliczki A, pokrycie straty, tabelę zaliczek A i B oraz listę uchwał.',
        details: [
          '„Wynik funduszu remontowego” i „Wynik salda zaliczki A” biorą się ze sprawozdania powiązanego z wersją zebrania (stan funduszu na koniec okresu i narastający wynik kosztów eksploatacji — strata ze znakiem minus).',
          '„Pokrycie straty” bierze kwotę z planu gospodarczego zebrania. Gdy plan ma kilka pozycji pokrycia straty, w dokumencie klikasz pole i wybierasz pozycję z listy.',
          '„Zaliczki A i B z planu” wstawia tabelę stawek obu zaliczek z podziałem na miesiące roku (miesiące z tymi samymi stawkami w jednym wierszu, np. „I–III/2027”). „Lista uchwał” wstawia numerowaną listę tytułów uchwał tej wersji zebrania.',
          'Wartości nie są przepisywane do pisma: zmienisz plan albo podepniesz nowsze sprawozdanie — zawiadomienie i uchwały pokażą nowe kwoty same.',
        ],
        where: ['Mailing', 'Szablony'],
        steps: [
          {
            do: 'W szablonie zawiadomienia albo uchwały kliknij „Wstaw pole” i wpisz np. „pokrycie” albo „zaliczki”.',
            then: 'Nowe pola są na liście pól wbudowanych; w „Pola dynamiczne” → „Pola wbudowane” mają oznaczenie „Z zebrania”.',
          },
          {
            do: 'W zebraniu otwórz zawiadomienie albo uchwałę z tego szablonu.',
            then: 'W miejscu pól są już kwoty, tabela zaliczek i lista uchwał. Pole, dla którego zebranie nie ma danych, jest oznaczone jako puste — po najechaniu widać dlaczego (np. brak powiązanego sprawozdania).',
          },
        ],
        expect: [
          'Pola działają tylko w dokumentach przygotowywanych w module Zebrania. W zwykłej wysyłce z Mailingu zostają puste i blokują wysyłkę — ekran mówi o tym nad podglądem pisma.',
          'Pismo z pustym polem z zebrania nie da się pobrać ani wysłać, tak jak z każdym innym niewypełnionym polem.',
        ],
      },
      {
        id: 'mailing-pola-typ',
        kind: 'improved',
        icon: 'mail',
        title: 'Pole dynamiczne powiązane z typem szablonu',
        summary:
          'Pole dynamiczne możesz powiązać z jednym typem mailingu. Wtedy proponowane jest tylko w szablonach tego typu — lista „Wstaw pole” w uchwale nie pokazuje pól listu o zaliczkach.',
        where: ['Mailing', 'Pola dynamiczne'],
        steps: [
          {
            do: 'Kliknij „Edytuj” przy polu i w sekcji „Typ szablonu” wybierz typ (albo zostaw „Wszystkie typy”).',
            then: 'Na liście pól przy nazwie pojawia się etykieta z nazwą typu.',
          },
          {
            do: 'Otwórz szablon innego typu i kliknij „Wstaw pole”.',
            then: 'Pola powiązanego z innym typem nie ma na liście ani w wyborze pól do „Tabeli pól”.',
          },
        ],
        expect: [
          'Pole już wstawione do szablonu działa dalej, nawet jeśli później powiążesz je z innym typem — ograniczenie dotyczy tylko tego, co jest proponowane.',
          'Usunięcie typu mailingu zdejmuje powiązanie z jego pól — znów są dostępne we wszystkich szablonach.',
        ],
      },
      {
        id: 'zebrania-szablon',
        kind: 'new',
        icon: 'copy',
        title: 'Zebrania → Zebranie-szablon: nowe zebrania zaczynają od gotowych materiałów',
        summary:
          'Wybierasz wspólnotę, której zebranie jest wzorem. Każde nowe zebranie od razu ma jego zawiadomienie i uchwały, a nowy plan gospodarczy — jego wzrost kosztów. Te same materiały możesz też wgrać do zebrań, które już istnieją.',
        details: [
          'Każdą część bierze się z najnowszego zebrania wybranej wspólnoty, które ją ma — zawiadomienie może więc pochodzić z tegorocznego zebrania, a plan z zeszłorocznego. Poprawisz w nim zawiadomienie albo uchwałę — kolejne nowe zebrania dostaną już poprawioną wersję. Zebrania utworzone wcześniej zmieniają się tylko wtedy, gdy sam zastosujesz do nich szablon.',
          'Zawiadomienie i uchwały przechodzą z treścią i wpisanymi wartościami pól. Data, godzina i miejsce dalej czytają się z kalendarza danego zebrania. Nie przechodzą odznaczone skrzynki ani dodatkowi adresaci wpisani dla wspólnoty-wzoru.',
          'Z planu gospodarczego przechodzi wzrost kosztów (%) i własne wzrosty poszczególnych pozycji — dopasowane po nazwach wierszy sprawozdania. Stawki zaliczek, salda, remonty z funduszu i udziały zostają właściwe dla każdej wspólnoty.',
        ],
        where: ['Zebrania'],
        steps: [
          {
            do: 'Na liście zebrań, w wyróżnionej ramce „Zebranie-szablon”, wybierz wspólnotę.',
            then: 'Pod spodem widzisz, z którego zebrania i wersji biorą się materiały, oraz co zawiera: zawiadomienie, liczbę uchwał i wzrost kosztów planu.',
          },
          {
            do: 'Dodaj nowe zebranie (przyciskiem albo ze spotkania w Kalendarzu).',
            then: 'Wersja 1.0 ma już zawiadomienie i uchwały ze szablonu. Gdy tylko podepnie się sprawozdanie, plan gospodarczy tworzy się sam — ze wzrostem kosztów szablonu i udziałami tej wspólnoty.',
          },
          {
            do: 'Kliknij „Zastosuj do istniejących…”.',
            then: 'Okno pokazuje wszystkie pozostałe zebrania i przy każdym, czy zawiadomienie, uchwały i plan mają już dane, czy są puste. Filtr „Puste” / „Z danymi” zawęża listę, a na start zaznaczone są tylko puste.',
          },
          {
            do: 'Wybierz, co zastosować (zawiadomienie, uchwały, założenia planu), zaznacz zebrania i kliknij „Zastosuj”.',
            then: 'Materiały trafiają do bieżącej wersji każdego zaznaczonego zebrania. Jeśli coś zostanie nadpisane, aplikacja najpierw pyta.',
          },
        ],
        expect: [
          'Dokument oznaczony jako gotowy, który szablon nadpisze, wraca do przygotowania — trzeba go przejrzeć i oznaczyć ponownie.',
          'Zebranie, które ma już sprawozdanie, ale nie ma planu, nie dostaje go samo: w zakładce „Plan gospodarczy” wzrost kosztów jest wpisany ze szablonu — kliknij „Utwórz plan”.',
          'Krzyżyk obok wybranej wspólnoty wyłącza szablon — nowe zebrania znów zaczynają puste.',
        ],
      },
      {
        id: 'sprawozdania-zrodlo-prawdy',
        kind: 'improved',
        icon: 'bar-chart',
        title: 'Sprawozdania: jedno miejsce wgrywania, zebrania się z nimi wiążą',
        summary:
          'Plik „RozliczenieWsp” z vDom wgrywasz już tylko w module „Sprawozdania”. Zebranie nie trzyma własnej kopii sprawozdania — jest z nim powiązane, więc zawsze pokazuje to, co jest w module.',
        details: [
          'Nowszy wydruk tej samej wspólnoty za ten sam okres, wgrany w „Sprawozdaniach”, zastępuje poprzedni — i od razu pojawia się we wszystkich powiązanych zebraniach. Akapit wstępny przeredagowany w zebraniu zostaje przy tym zebraniu.',
          'Lista w „Sprawozdaniach” ma filtr „Powiązane z zebraniem” / „Niezależne”. Na ekranie sprawozdania widać, które zebrania (i które ich wersje) je pokazują — kliknięcie otwiera zebranie.',
          'Sprawozdania powiązanego z zebraniem nie da się usunąć. Najpierw odłącz je w zebraniu.',
        ],
        where: ['Sprawozdania'],
        steps: [
          {
            do: 'W „Sprawozdaniach” kliknij „Wgraj plik z vDom” i wskaż plik „RozliczenieWsp”.',
            then: 'Na liście pojawiają się sprawozdania wszystkich wspólnot z pliku.',
          },
          {
            do: 'Otwórz zebranie i zakładkę „Sprawozdania finansowe”.',
            then: 'Jeśli wspólnota ma zapamiętany numer z vDom i przed datą zebrania jest dokładnie jedno najnowsze sprawozdanie (najwyżej rok wcześniej), zebranie powiąże się z nim samo. W innym przypadku kliknij „Powiąż” przy jednym ze sprawozdań tej wspólnoty albo „Wybierz sprawozdanie”.',
          },
          {
            do: 'Przy powiązanym sprawozdaniu kliknij „Otwórz w Sprawozdaniach”, „Zmień” albo „Odłącz”.',
            then: 'Odłączone sprawozdanie zostaje w module, a zakładka nie powiąże już tej wersji zebrania sama.',
          },
        ],
        expect: [
          'Przycisku „Wgraj plik z vDom” nie ma już w zebraniu — zamiast niego jest „Przejdź do modułu Sprawozdania”.',
          'Dotychczasowe zebrania zostają powiązane ze sprawozdaniami, z których brały kopie.',
          'Wszyscy użytkownicy muszą zaktualizować aplikację razem z aktualizacją bazy: starsza wersja pokaże zakładkę „Sprawozdania finansowe” zebrania jako pustą, a sprawozdanie wgrane w niej nie powiąże się z zebraniem.',
        ],
        note: {
          type: 'warning',
          text: 'Ta wersja wymaga jednorazowej aktualizacji bazy (supabase/zebrania-sprawozdanie-relacja.sql). Bez niej nie wczytają się ani Zebrania, ani Sprawozdania.',
        },
      },
      {
        id: 'zebrania-laczenie-pozycji',
        kind: 'improved',
        icon: 'bar-chart',
        title: 'Zebrania: łączenie pozycji sprawozdania, podkategorie i akapit wstępny z AI',
        summary:
          'W zakładce „Sprawozdania finansowe” zebrania możesz połączyć kilka pozycji jednej sekcji w jedną i nadać jej nazwę — np. „Pomieszczenie zsypu” i „Czynsz części wspólnej” jako „Najem części wspólnych” — albo zebrać pozycje w podkategorię, np. wszystkie „Remonty bieżące …” pod nagłówkiem „Remonty bieżące”. AI może zaproponować jedno i drugie, a Ty każdą propozycję akceptujesz, zmieniasz albo odrzucasz. Akapit wstępny jest domyślnie pusty — pisze go AI z Twoimi wskazówkami albo Ty sam.',
        details: [
          'Połączona pozycja sumuje kwoty swoich pozycji w każdej kolumnie i stoi w miejscu pierwszej z nich. Tak pokazują ją podgląd, PDF, Excel, pakiet PDF i podsumowanie tej wersji zebrania. Plan gospodarczy też układa swoje pozycje według połączeń i podkategorii (zob. „Plan gospodarczy: pozycje ze sprawozdania”).',
          'Kwoty w module „Sprawozdania” się nie zmieniają — połączenia należą do wersji zebrania. Nowa wersja zebrania przejmuje je z poprzedniej, a wybranie innego sprawozdania zaczyna bez połączeń.',
          'Podkategoria nie zmienia pozycji: w dokumentach jest pogrubiony nagłówek z sumą, a pod nim, z wcięciem, jej pozycje. Podkategorie układa się na pozycjach po połączeniach, więc do podkategorii możesz dodać też połączoną pozycję. We wstępie podkategoria liczy się jako jedna pozycja kosztowa.',
          'Akapit wstępny sprawozdania nie jest już wyliczany z kwot — domyślnie jest pusty, a PDF zaczyna się od kafelków i ważnych uwag (te nadal są wyliczane). AI pisze akapit tylko z kwot i pozycji sprawozdania (po połączeniach i podkategoriach) oraz Twoich wskazówek; tekst trafia do edytora i zapisuje się dopiero po kliknięciu „Zapisz”. Akapity zapisane wcześniej w wersjach zebrań zostają.',
          'Jeśli nowszy wydruk sprawozdania nie ma którejś z pozycji, połączenie albo podkategoria jest oznaczona „Nieaktualne” i pomijana, dopóki jej nie zmienisz albo nie usuniesz.',
        ],
        where: ['Zebrania', 'Sprawozdania finansowe'],
        steps: [
          {
            do: 'Otwórz zebranie z powiązanym sprawozdaniem, zakładkę „Sprawozdania finansowe”, i w karcie „Połączone pozycje” kliknij „Połącz pozycje”.',
            then: 'Otwiera się okno z listą pozycji pierwszej sekcji.',
          },
          {
            do: 'Wybierz sekcję, zaznacz co najmniej dwie pozycje, wpisz nazwę i kliknij „Zapisz połączenie”.',
            then: 'Połączenie pojawia się na liście, a w tabeli „Pozycje sprawozdania” zamiast kilku pozycji jest jedna, z ikonką liczby połączonych pozycji.',
          },
          {
            do: 'Kliknij „Zaproponuj (AI)”.',
            then: 'Pod przyciskami pojawiają się propozycje AI z krótkim uzasadnieniem. Przy każdej kliknij „Akceptuj”, „Zmień” (otwiera okno połączenia z tą propozycją) albo „Odrzuć” — lub „Akceptuj wszystkie” / „Odrzuć wszystkie”.',
          },
          {
            do: 'Przy zapisanym połączeniu kliknij „Rozłącz”.',
            then: 'Pozycje wracają do postaci z wydruku vDom.',
          },
          {
            do: 'W karcie „Podkategorie” kliknij „Dodaj podkategorię”, wybierz sekcję (np. „Koszty eksploatacji”), zaznacz pozycje „Remonty bieżące …”, wpisz „Remonty bieżące” i zapisz — albo kliknij „Zaproponuj (AI)” i przejrzyj propozycje.',
            then: 'W tabeli „Pozycje sprawozdania” pojawia się nagłówek „Remonty bieżące” z sumą, a pod nim, wcięte, jego pozycje. Tak samo w PDF i Excelu.',
          },
          {
            do: 'W karcie „Akapit wstępny” wpisz opcjonalnie wskazówki (np. „podkreśl wymianę domofonów”) i kliknij „Wygeneruj akapit”.',
            then: 'Podczas pisania widać wskaźnik pracy AI. Potem tekst pojawia się w edytorze — popraw go, jeśli trzeba, i kliknij „Zapisz”. „Napisz z AI” przy zapisanym akapicie pozwala wygenerować go ponownie, „Wyczyść” go usuwa.',
          },
        ],
        expect: [
          'Nic nie jest zapisywane, dopóki nie zaakceptujesz propozycji AI ani nie zapiszesz akapitu napisanego przez AI.',
          'Pozycja należy najwyżej do jednego połączenia i jednej podkategorii — w oknie pozycje zajęte przez inne są wyszarzone.',
          'Wiersze podsumowań („Razem”, „Stan na dzień…”, „Wynik finansowy…”) nie dają się łączyć.',
        ],
      },
      {
        id: 'zebrania-plan-pozycje',
        kind: 'improved',
        icon: 'wallet',
        title: 'Plan gospodarczy: pozycje to kopia sprawozdania',
        summary:
          'Przychody i koszty w części I planu to teraz te same pozycje, które są w sprawozdaniu tej wersji zebrania (z jej połączeniami i podkategoriami), każda z własną kwotą planu. Nie ma już stałych linii wzoru, takich jak „Reklamy” czy „Ubezpieczenie budynku na wniosek Wspólnoty”, gdy w sprawozdaniu ich nie ma. Gdy sprawozdanie się zmieni, plan to pokazuje i pozwala ułożyć pozycje od nowa bez utraty kwot.',
        details: [
          'Kwota każdej pozycji jest liczona z zeszłorocznej (przeliczonej na pełny rok): koszt podniesiony o wskaźnik i zaokrąglony w górę do kroku z „Ustawień planu”, przychód zaokrąglony w dół do pełnych złotych. Ujemna kwota (zwrot) jest planowana jako 0.',
          'Połączona pozycja sprawozdania jest w planie jedną pozycją. Podkategoria jest nagłówkiem z sumą, a pod nim są jej pozycje — tak jak w sprawozdaniu.',
          '„Zaliczka A” nie jest pozycją przychodu — z niej liczona jest stawka zaliczki. „Wynik roku” i „Rozliczenie wyniku” są pomijane.',
          '„Słownika pozycji” już nie ma — pozycje planu wynikają wprost ze sprawozdania. W „Ustawieniach planu” zostały numer uchwały i zaokrąglenie kosztów.',
          '„Remonty bieżące” nie wyrównują już planu same. Jeśli wpływy i koszty się różnią, plan pokazuje różnicę — popraw kwoty albo dopisz pozycję.',
          'Pod przychodami i kosztami jest przycisk „Dodaj pozycję” — na wydatek, którego nie było w zeszłym roku.',
          '„Przegeneruj pozycje” zachowuje kwoty: pozycja z tymi samymi wierszami ma tę samą kwotę, połączone pozycje sumują swoje kwoty, a rozdzielona pozycja dzieli kwotę według zeszłorocznych kwot. Tylko pozycje nowe w sprawozdaniu dostają kwotę ze sprawozdania. Pozycje dopisane ręcznie zostają. Przed zmianą widać, które pozycje są nowe, a które znikną.',
          'Plany zapisane wcześniej zachowują swoje kwoty: kwota każdej dawnej linii rozkłada się na pozycje sprawozdania, z których była policzona. Kliknij „Przegeneruj pozycje”, żeby ułożyć je według aktualnego sprawozdania.',
        ],
        where: ['Zebrania', 'Plan gospodarczy'],
        steps: [
          {
            do: 'Otwórz zebranie z powiązanym sprawozdaniem i zakładkę „Plan gospodarczy”.',
            then: 'W części I widać pozycje sprawozdania: nazwę, kwotę z zeszłego roku i pole z kwotą planu.',
          },
          {
            do: 'Zmień kwotę jednej z pozycji.',
            then: 'Sumy i bilans planu przeliczają się od razu. Zapisz plan przyciskiem „Zapisz plan”.',
          },
          {
            do: 'W zakładce „Sprawozdania finansowe” połącz kilka pozycji albo zbierz je w podkategorię, a potem wróć do „Planu gospodarczego”.',
            then: 'Nad planem pojawia się informacja, że pozycje sprawozdania się zmieniły, z przyciskiem „Przegeneruj pozycje”.',
          },
          {
            do: 'Kliknij „Przegeneruj pozycje” i potwierdź.',
            then: 'Pozycje planu układają się według sprawozdania, a kwoty zostają. Zapisz plan.',
          },
        ],
        expect: [
          'PDF i Excel planu drukują te same pozycje: koszty z numerami, podkategorie jako pogrubione nagłówki z sumą.',
          '„Przelicz ze sprawozdania” działa jak dotąd — liczy wszystkie kwoty od nowa. Do samej zmiany układu pozycji służy „Przegeneruj pozycje”.',
          'Nie wymaga aktualizacji bazy.',
        ],
      },
      {
        id: 'plany-zakladka-sprawozdania',
        kind: 'improved',
        icon: 'bar-chart',
        title: 'Plany gospodarcze: zakładka „Sprawozdania finansowe” jak w zebraniu',
        summary:
          'Plan założony w module „Plany gospodarcze” (bez zebrania) ma teraz dwie zakładki: „Sprawozdania finansowe” i „Plan gospodarczy”. W sprawozdaniu połączysz pozycje, zbierzesz je w podkategorie i napiszesz wstęp — dokładnie tak jak w zebraniu — a plan ułoży pozycje według tego grupowania.',
        details: [
          'Grupowanie należy do tego planu: nie zmienia sprawozdania w module „Sprawozdania” ani w zebraniach.',
          'Sprawozdanie pobierzesz jako PDF albo Excel z połączeniami, podkategoriami i wstępem.',
          'Plan zastąpiony później przez plan z zebrania pokazuje sprawozdanie tylko do odczytu.',
        ],
        where: ['Plany gospodarcze', 'plan wspólnoty', 'Sprawozdania finansowe'],
        steps: [
          {
            do: 'Otwórz plan założony w „Planach gospodarczych” i kliknij zakładkę „Sprawozdania finansowe”.',
            then: 'Widać sprawozdanie, z którego powstał plan: dane wspólnoty, wstęp, pobieranie, „Połączone pozycje”, „Podkategorie” i podgląd.',
          },
          {
            do: 'Połącz kilka pozycji albo zbierz je w podkategorię (ręcznie lub z propozycji AI).',
            then: 'Podgląd sprawozdania od razu pokazuje nowe grupowanie.',
          },
          {
            do: 'Przejdź do zakładki „Plan gospodarczy” i kliknij „Przegeneruj pozycje”.',
            then: 'Pozycje planu układają się według grupowania, a kwoty zostają. Zapisz plan.',
          },
        ],
        expect: [
          'Gdy sprawozdania, z którego powstał plan, nie ma już w module „Sprawozdania”, zakładka mówi, za jaki okres trzeba je wgrać ponownie.',
        ],
        note: {
          type: 'warning',
          text: 'Wymaga jednorazowej aktualizacji bazy (supabase/plany-gospodarcze-sprawozdanie.sql). Bez niej moduł się wczyta, ale grupowania i wstępu planu nie da się zapisać, a przywracanie kopii zapasowej się nie powiedzie.',
        },
      },
      {
        id: 'podatki-nieruchomosci-lista',
        kind: 'improved',
        icon: 'landmark',
        title: 'Podatki → Nieruchomości: wszystkie wspólnoty z Adresów',
        summary:
          'Lista pokazuje każdą wspólnotę z „Adresów”, także tę, która nie ma jeszcze deklaracji na dany rok — z oznaczeniem „Brak informacji”. Gotowe deklaracje są na fioletowo, a „Zaksięguj w DOM” działa dopiero po pobraniu PDF.',
        details: [
          'Wspólnotę z deklaracją aplikacja łączy z „Adresami” po NIP-ie zapisanym w adresie, a gdy go brak — po nazwie. Deklaracja, której nie da się połączyć z żadnym adresem, zostaje na liście z dopiskiem „Brak w Adresach”.',
          'Przycisk „Zaksięguj w DOM” (przy wspólnocie, w jej deklaracji i na pasku zaznaczenia) pojawia się dopiero, gdy deklaracja ma status „PDF pobrany”. Cofnąć wcześniejsze zaksięgowanie można zawsze.',
        ],
        where: ['Podatki', 'Nieruchomości'],
        steps: [
          {
            do: 'Kliknij filtr „Brak informacji” nad listą.',
            then: 'Zostają same wspólnoty z „Adresów” bez deklaracji na wybrany rok.',
          },
          {
            do: 'Kliknij taką wspólnotę.',
            then: 'Otwiera się nowa deklaracja z nazwą, NIP-em i adresem siedziby z „Adresów” — uzupełniasz działki i zapisujesz.',
          },
        ],
      },
      {
        id: 'zawiadomienie-wyslij',
        kind: 'improved',
        icon: 'mail',
        title: 'Zawiadomienie o zebraniu: przycisk „Wyślij”',
        summary:
          'Zawiadomienie otwarte z Kalendarza wysyłasz prosto z jego okna — ze skrzynki ustawionej w Mailingu, do adresatów zaznaczonych w „Do kogo”. Pobieranie PDF i e-maila zostaje jak było.',
        details: [
          'Przed wysłaniem zawiadomienie zapisuje się samo, więc wychodzi dokładnie to, co widać w oknie.',
          '„Wyślij” jest nieaktywny, dopóki zawiadomienie ma puste pola, nie ma żadnego adresata albo w Mailingu nie ustawiono skrzynki — po najechaniu na przycisk widać, czego brakuje.',
          'Wysłane zawiadomienie trafia do historii Mailingu, przypisane do spotkania.',
        ],
        where: ['Kalendarz', 'Zawiadomienie o zebraniu'],
        steps: [
          {
            do: 'W Kalendarzu otwórz spotkanie i kliknij „Zawiadomienie o zebraniu”.',
            then: 'W prawym dolnym rogu okna jest przycisk „Wyślij”, obok „Zapisz”.',
          },
          {
            do: 'Uzupełnij pola oznaczone jako brakujące, sprawdź listę „Do kogo” i kliknij „Wyślij”.',
            then: 'Aplikacja pyta o potwierdzenie (z nazwą skrzynki i liczbą adresatów), a po wysłaniu pokazuje komunikat „Zawiadomienie wysłane”.',
          },
        ],
      },
      {
        id: 'pulpit-kompaktowe-wiersze-menu-ukryj',
        kind: 'improved',
        icon: 'eye',
        title: 'Pulpit zwięźlej, a menu bez pozycji, których nie używasz',
        summary:
          'Zamiast kilku liczb przy wspólnocie na Pulpicie jest jedno kolorowe kółko z tą najważniejszą — czerwone przy błędach, pomarańczowe przy plikach do konwersji lub czekających na DOM, zielone, gdy wszystko jest w DOM — a pełne zestawienie widać po najechaniu na nie kursorem. Wspólnota z wyciągiem w folderze, ale jeszcze bez pliku księgowego, ma etykietę „Do konwersji” zamiast „Brak pliku”. Duży przycisk akcji zastąpił mały kwadrat z literą. W Ustawieniach, przy kolejności menu, możesz ukryć pozycje, których nie używasz.',
        details: [
          'Kwadrat akcji: „K” — konwertuj wyciągi z folderu (ile — mówi kółko obok), „Z” — zaksięguj w DOM, zielony ✓ — wszystko zaksięgowane w DOM, kreska — brak pliku księgowego. Po najechaniu kursorem widać pełny opis.',
          'Kliknięcie zielonego ✓ zdejmuje oznaczenie „w DOM” — po najechaniu na niego ✓ zmienia się w strzałkę cofania.',
          '„Ustawień” nie da się ukryć — tylko przez nie wraca się do tej opcji.',
          'Kolejność priorytetów zmieniasz prosto na liście: chwyć wiersz z kolejki priorytetów i upuść go w miejscu innego. Nowa kolejność zapisuje się od razu — przycisk „Kolejność priorytetów” i jego okno zniknęły.',
          'Priorytet zdejmuje się sam, gdy wspólnota ma wszystko zaksięgowane w DOM i nic więcej do zrobienia w tym miesiącu — żadnego wyciągu czekającego na konwersję ani błędu. Pulpit pokazuje wtedy komunikat, z których wspólnot zdjął priorytet. Wspólnocie, która już ma wszystko w DOM, priorytet nadany ręcznie zostaje.',
        ],
        where: ['Pulpit', 'Ustawienia'],
        steps: [
          {
            do: 'Na Pulpicie spójrz na wiersz wspólnoty.',
            then: 'Przy wspólnocie jest kolorowe kółko z liczbą — najedź na nie, żeby zobaczyć pliki, w DOM, czeka i do konwersji — a po prawej stronie jest mały kwadrat z literą zamiast szerokiego przycisku.',
          },
          {
            do: 'W Ustawieniach kliknij „Zmień kolejność menu” i przy wybranej pozycji kliknij ikonę oka, a potem „Zapisz kolejność”.',
            then: 'Pozycja znika z menu po lewej. W oknie kolejności zostaje — przekreślona — i tym samym okiem pokażesz ją z powrotem.',
          },
        ],
      },
      {
        id: 'ksiegowania-nazwy-wyciagow',
        kind: 'improved',
        icon: 'edit',
        title: 'Znajdź pliki księgowe nadaje nazwy także wyciągom',
        summary:
          'Do tej pory „Znajdź pliki księgowe” zmieniało nazwy tylko PDF-om. Teraz tak samo nazywa każdy rozpoznany wyciąg (XML, MT940, CSV, ZIP…): adres, typ konta i miesiąc, np. „Puławska_116_Eksploatacja_2026-08.xml”. Wyciąg i jego PDF mają więc tę samą nazwę i różnią się tylko rozszerzeniem.',
        details: [
          'Wyciąg zachowuje swoje rozszerzenie i zostaje w tym samym folderze — zmienia się tylko nazwa.',
          'Wyciąg za część miesiąca dostaje zakres dat, np. „…_2026-08-01_2026-08-15.xml”. Gdy wspólnota ma dwa konta tego samego typu, w nazwie są też ostatnie cyfry konta.',
          'Gdy nazwa jest już zajęta przez inny plik, nowy dostaje dopisek „_2”, „_3”… — żaden plik nie jest nadpisywany.',
          'Nazwy nie zmieniają się wyciągom przypisanym wcześniej ani tym z błędem odczytu.',
          'Rozpakowany ZIP nie dubluje już wyciągu: folder o tej samej nazwie co leżący obok plik ZIP (np. dzienne raporty MT940 PKO BP) jest przy skanie pomijany — wyciągiem jest sam ZIP.',
          '„Otwórz plik” przy wyciągu w ZIP-ie pokazuje go w folderze zamiast otwierać — otwarcie rozpakowałoby archiwum obok.',
        ],
        where: ['Pulpit', 'Znajdź pliki księgowe'],
        steps: [
          {
            do: 'Na Pulpicie wybierz miesiąc i kliknij „Znajdź pliki księgowe”.',
            then: 'W „Wyniku skanowania”, przy przypisanym wyciągu, widać nową nazwę, a obok — jak plik nazywał się wcześniej.',
          },
        ],
        expect: [
          'Jeśli zmiana nazwy się nie uda (np. plik jest otwarty w innym programie), wyciąg i tak zostaje przypisany pod starą nazwą, a raport pokazuje go w sekcji „Nie udało się zmienić nazwy pliku”.',
        ],
      },
      {
        id: 'konwerter-prowizje-bankowe',
        kind: 'fixed',
        icon: 'check',
        title: 'Prowizje i opłaty bankowe trafiają do księgowania',
        summary:
          'Konwerter pomijał prowizje i opłaty pobierane przez bank — za prowadzenie rachunku, przelewy, wyciągi, karty czy bankowość elektroniczną. Nie było ich w pliku księgowym ani w „Przeglądzie transakcji”. Teraz są zwykłymi wydatkami: jeśli pasują do kontrahenta, księgują się na jego konto, a jeśli nie — czekają na Twoją decyzję w „Przeglądzie transakcji”.',
        details: [
          'Dotyczy wszystkich banków. Najwięcej takich pozycji mają wyciągi BOŚ, PKO BP, PKO SA i Erste — co miesiąc kilka do kilkunastu na rachunek.',
          'Żeby prowizje księgowały się same, dodaj w „Kontrahentach” wpis typu „Pozostałe koszty” (np. „Prowizje bankowe”) z kontem kosztów i nazwami alternatywnymi z opisów banku, np. „Opłaty i prowizje”, „Opłata za prowadzenie rachunku”, „Prowizja za wyciąg”.',
        ],
        where: ['Konwerter', 'Przegląd transakcji'],
        steps: [
          {
            do: 'Przekonwertuj wyciąg, na którym bank pobrał opłatę.',
            then: 'W „Przeglądzie transakcji” opłata jest wśród wydatków — chyba że pasuje do kontrahenta, wtedy jest już przypisana.',
          },
          {
            do: 'Wybierz kontrahenta albo wpis „Pozostałe koszty” i zatwierdź.',
            then: 'Opłata jest w pliku księgowym po stronie Wn na koncie, które wskazałeś.',
          },
        ],
        expect: [
          'Część opłat banki podają bez żadnego opisu (np. BNP 3,00 zł za przyjęcie wpłaty) — w „Przeglądzie transakcji” widać wtedy tylko kwotę i datę.',
        ],
      },
    ],
  },
  {
    // Carries everything new since 9.3.0: 9.5.0 reached Windows without a working
    // card lookup, so this is the first build most users get the features in.
    version: '9.5.1',
    date: '2026-10-08',
    title: 'Podatek od nieruchomości i podpis kartą Szafir',
    tagline:
      'Nowy moduł „Podatki” przygotowuje deklaracje DN-1 wszystkich wspólnot na oficjalnym wzorze. Deklaracje podpiszesz kwalifikowanie kartą Szafir prosto w aplikacji — jedną albo wiele naraz, jednym PIN-em.',
    stats: [
      { value: '4', label: 'nowe funkcje' },
      { value: '3', label: 'ulepszenia' },
    ],
    highlights: [
      {
        id: 'podatki-nieruchomosci',
        kind: 'new',
        icon: 'landmark',
        title: 'Podatki → Nieruchomości: deklaracje DN-1',
        summary:
          'Każda wspólnota ma swoją deklarację DN-1 na dany rok: dane, działki, stawki z uchwały i gotowy PDF na oficjalnym wzorze z załącznikami ZDN-1.',
        details: [
          'Kwoty liczą się same z powierzchni działek i stawek roku — w sekcji „Wyliczenie podatku” widać dokładnie to, co wydrukuje PDF.',
          'Stawki wpisujesz raz na rok w sekcji „Stawki na <rok>” nad listą; obowiązują wszystkie deklaracje tego roku.',
          'Nowy rok zaczynasz przyciskiem „Przenieś z <poprzedni rok>”: dane, działki i kontakty zostają, a deklaracja zaczyna się od nowa.',
        ],
        where: ['Podatki', 'Nieruchomości'],
        steps: [
          {
            do: 'Kliknij „Importuj z Excela” i wybierz tabelę biura (numery pól DN-1 w pierwszym wierszu).',
            then: 'Na liście pojawiają się wspólnoty z tabeli. Wspólnota, która w danym roku ma już deklarację, zostaje bez zmian.',
          },
          {
            do: 'Wpisz stawki z uchwały w sekcji „Stawki na <rok>” i kliknij „Zapisz stawki”.',
            then: 'Deklaracje z gruntami danego rodzaju przestają świecić na czerwono.',
          },
          {
            do: 'Kliknij wspólnotę na liście.',
            then: 'Otwiera się jej deklaracja: wspólnota, adresy, grunty, wyliczenie podatku, kontakt i podpis. Zmiany zapisujesz przyciskiem „Zapisz” na dole.',
          },
          {
            do: 'Kliknij „Pobierz PDF” na górze strony deklaracji.',
            then: 'Powstaje PDF na wzorze DN-1(1) z załącznikami ZDN-1.',
          },
        ],
        expect: [
          'Filtr „Status deklaracji” pokazuje deklaracje z błędami, gotowe, z pobranym PDF-em, czekające na DOM i zaksięgowane w DOM.',
          'Zaznacz wspólnoty ptaszkami po lewej (Shift+klik zaznacza zakres) — na pasku na dole pobierzesz ich PDF-y albo oznaczysz je jako zaksięgowane w DOM.',
          '„Pobierz wszystkie PDF” zapisuje każdą wspólnotę w osobnym pliku. Deklaracje z brakami są pomijane, a komunikat mówi, czego brakuje.',
        ],
        note: {
          type: 'tip',
          text: 'Na razie obsługiwane są grunty (część D.1 i załącznik ZDN-1). Budynki, budowle i załącznik ZDN-2 trzeba uzupełnić poza aplikacją.',
        },
      },
      {
        id: 'podpis-karta-szafir',
        kind: 'new',
        icon: 'signature',
        title: 'Podpis kwalifikowany kartą Szafir w aplikacji',
        summary:
          'Deklarację DN-1 podpiszesz kartą Szafir bez otwierania Szafira: wybierasz certyfikat, wpisujesz PIN i dostajesz podpisany PDF.',
        details: [
          'Aplikacja korzysta z tej samej karty i tego samego sterownika, który instaluje Szafir 2 — Szafir musi być zainstalowany na komputerze. Na Windows sama znajduje sterownik w folderze Szafira („C:\\Program Files\\Krajowa Izba Rozliczeniowa S.A\\Szafir 2.0\\bin”) albo w folderze sterownika CryptoCard.',
          'PIN trafia prosto do karty. Aplikacja go nie zapisuje i po błędnym PIN-ie nie próbuje ponownie, żeby nie zablokować karty.',
          'Przed podpisem okno sprawdza gotowość: czy z danych da się zrobić PDF, czy osoba w poz. 121–122 to właściciel certyfikatu i czy deklaracja nie była już podpisana. Pusta data wypełnienia (poz. 123) dostaje datę podpisu.',
        ],
        where: ['Podatki', 'Nieruchomości', 'wspólnota', 'Podpisz i pobierz'],
        steps: [
          {
            do: 'Włóż kartę do czytnika. W Ustawieniach, w sekcji „Podpis kwalifikowany”, kliknij „Sprawdź kartę”.',
            then: 'Widać czytnik, kartę i jej certyfikaty. Jeśli aplikacja nie znajdzie sterownika, kliknij „Wskaż plik biblioteki…”.',
          },
          {
            do: 'Otwórz deklarację wspólnoty i kliknij „Podpisz i pobierz” na górze strony.',
            then: 'Otwiera się okno z certyfikatem z karty i polem na PIN.',
          },
          {
            do: 'Wpisz PIN i kliknij „Podpisz”.',
            then: 'Powstaje plik „… (podpisana).pdf”, a w historii pobrań widać, kto go podpisał.',
          },
        ],
        note: {
          type: 'warning',
          text: 'Zanim wyślesz do urzędu pierwszą deklarację podpisaną w aplikacji, otwórz podpisany plik w Szafirze i sprawdź, że podpis jest ważny.',
        },
      },
      {
        id: 'podpis-wielu-deklaracji',
        kind: 'new',
        icon: 'check-circle',
        title: 'Wiele deklaracji jednym PIN-em, z podsumowaniem',
        summary:
          'Zaznacz wspólnoty na liście i podpisz wszystkie naraz — jedna po drugiej, z paskiem postępu, a na końcu z podsumowaniem.',
        where: ['Podatki', 'Nieruchomości', 'pasek zaznaczenia', 'Podpisz'],
        steps: [
          {
            do: 'Zaznacz wspólnoty ptaszkami po lewej i na pasku na dole kliknij „Podpisz · <liczba>”.',
            then: 'Okno pokazuje, ile deklaracji jest gotowych, które zostaną pominięte z powodu braków i na co zwrócić uwagę.',
          },
          {
            do: 'Wpisz PIN raz i kliknij „Podpisz <liczba> deklaracji”.',
            then: 'Pasek postępu pokazuje, która wspólnota jest podpisywana. „Przerwij” zatrzymuje podpisywanie po bieżącej deklaracji.',
          },
          {
            do: 'Przejrzyj podsumowanie.',
            then: 'Widzisz, co podpisano (kliknij nazwę pliku, żeby go otworzyć), co pominięto i dlaczego, oraz co zostało niepodpisane. „Zaznacz niepodpisane” zaznacza je na liście do kolejnej próby.',
          },
        ],
        expect: [
          'Deklaracje z brakami w danych nie są podpisywane — pomija je jeszcze przed użyciem karty.',
          'Gdy karta zostanie wyjęta w trakcie, podpisane pliki zostają, a podsumowanie mówi, które deklaracje zostały niepodpisane.',
        ],
      },
      {
        id: 'folder-deklaracji-dn1',
        kind: 'new',
        icon: 'folder',
        title: 'Folder na deklaracje DN-1',
        summary:
          'Wskaż w Ustawieniach folder, do którego mają trafiać PDF-y i podpisane PDF-y deklaracji.',
        where: ['Ustawienia', 'Foldery', 'Folder deklaracji podatku od nieruchomości (DN-1)'],
        steps: [
          {
            do: 'Kliknij „Zmień” przy polu „Folder deklaracji podatku od nieruchomości (DN-1)” i wybierz folder.',
            then: 'Od teraz każdy rok ma w nim swój podfolder, np. „DN-1 2027”, a PDF i podpisany PDF tej samej wspólnoty leżą obok siebie.',
          },
        ],
        expect: [
          'Bez ustawionego folderu pliki trafiają do Pobranych, jak dotąd.',
          'Jeśli folder jest na dysku sieciowym, który nie jest podłączony, aplikacja powie o tym przed podpisem i niczego nie zapisze gdzie indziej.',
        ],
      },
      {
        id: 'wstecz-do-listy',
        kind: 'improved',
        icon: 'chevron-left',
        title: '„Wstecz” wraca do listy',
        summary:
          'Otwarte zebranie albo deklaracja to teraz osobny krok w historii: „Wstecz” (przycisk, Alt+← albo przycisk myszy) wraca do listy, a nie wychodzi z modułu.',
        details: [
          'Na górze ekranu zebrania i deklaracji jest kwadratowy przycisk powrotu obok tytułu, a nad tytułem nazwa listy, którą też można kliknąć.',
        ],
        where: ['Zebrania', 'zebranie'],
      },
      {
        id: 'pobierz-instalator',
        kind: 'new',
        icon: 'download',
        title: 'Pobierz instalator najnowszej wersji',
        summary:
          'W Ustawieniach zapiszesz instalator najnowszej wersji (Windows: .exe, macOS: .dmg) w Pobranych — np. żeby zainstalować aplikację na innym komputerze.',
        where: ['Ustawienia', 'Aktualizacje', 'Pobierz instalator'],
        steps: [
          {
            do: 'Kliknij „Pobierz instalator”.',
            then: 'Przycisk pokazuje postęp pobierania, a po zakończeniu powiadomienie z nazwą pliku. Nic się nie instaluje samo.',
          },
        ],
      },
      {
        id: 'listy-bez-skoku',
        kind: 'fixed',
        icon: 'check',
        title: 'Listy nie przewijają się na górę po zapisie',
        summary:
          'Po zapisaniu zmian w Adresach, Kontrahentach, Historii, Mailingu czy Kalendarzu lista zostaje tam, gdzie była, zamiast wracać na początek.',
      },
    ],
  },
  {
    version: '9.3.0',
    date: '2026-10-05',
    title: 'Konwerter znowu z tabelą plików',
    tagline:
      'Lista plików w Konwerterze wraca do tabeli sprzed wersji 9.0: każdy plik to jeden wiersz z bankiem, adresem, typem konta, PDF-em, stanem i przyciskami. W oknie konwersji z Pulpitu bank i adres są zablokowane, bo ustalił je już skan folderu.',
    stats: [{ value: '3', label: 'ulepszenia' }],
    highlights: [
      {
        id: 'konwerter-tabela-plikow',
        kind: 'improved',
        icon: 'table',
        title: 'Tabela plików w Konwerterze',
        summary:
          'Pliki dodane do Konwertera widzisz w tabeli, jeden plik w jednym wierszu — tak jak przed wersją 9.0.',
        details: [
          'Kolumny: numer, nazwa pliku, bank, adres (pod nim typ konta), PDF, stan i akcje. „Otwórz folder”, „Konwertuj wszystkie” i „Wyczyść wszystkie” są nad tabelą.',
          'Gdy na liście są pliki, pole „Przeciągnij i upuść” zmienia się w wąski pasek, żeby tabela była od razu widoczna. Pliki możesz do niego dalej upuszczać.',
          '„Historia z ostatnich 30 dni” to osobna sekcja pod tabelą, z przyciskiem „Pełna historia”.',
        ],
        where: ['Konwerter', 'Pliki'],
        steps: [
          {
            do: 'Wybierz bank i upuść pliki wyciągów na pole „Dodaj pliki”.',
            then: 'Każdy plik dostaje wiersz w tabeli. Adres i typ konta uzupełniają się same, gdy numer konta z pliku jest przypisany do wspólnoty.',
          },
          {
            do: 'W kolumnie PDF kliknij „Dodaj PDF”, jeśli chcesz dołączyć PDF wyciągu.',
            then: 'Plik pojawia się jako etykieta z nazwą; „×” na niej odłącza go.',
          },
          {
            do: 'Kliknij „Konwertuj” w wierszu albo „Konwertuj wszystkie” nad tabelą.',
            then: 'Wiersz pokazuje postęp i przycisk „Anuluj”, który zatrzymuje konwersję bez zapisywania czegokolwiek.',
          },
          {
            do: 'Po konwersji kliknij „Podgląd” albo „Księgowość”.',
            then: 'Otwiera się odpowiedni plik wynikowy. „Konwertuj ponownie” i „Usuń z listy” są pod „⋯”.',
          },
        ],
        expect: [
          'Pod stanem „Sukces” widać, ile transakcji miał wyciąg.',
          'Gdy konwersja się nie uda, treść błędu pojawia się w czerwonej ramce pod wierszem pliku, z przyciskiem „Kopiuj”. Przycisk w wierszu zmienia się na „Spróbuj ponownie”.',
        ],
      },
      {
        id: 'pulpit-konwersja-blokada',
        kind: 'improved',
        icon: 'shield',
        title: 'Konwersja z Pulpitu: bank i adres zablokowane',
        summary:
          'W oknie konwersji otwieranym z Pulpitu pola „Bank” i „Adres” są wyszarzone — ustalił je skan folderu z numeru konta w pliku.',
        details: [
          'Zmiana adresu w tym miejscu oznaczałaby zaksięgowanie wyciągu jednej wspólnoty jako innej. Typ konta i PDF możesz dalej zmieniać.',
          'Okno jest szersze, a tabela mieści się w nim w całości — długa nazwa pliku łamie się w swojej kolumnie.',
        ],
        where: ['Pulpit', 'wspólnota', 'Konwertuj'],
        steps: [
          {
            do: 'Kliknij „Konwertuj” przy wspólnocie na Pulpicie.',
            then: 'Otwiera się okno z tabelą jej wyciągów. Najedź na zablokowany bank albo adres, żeby zobaczyć, skąd się wziął.',
          },
        ],
        note: {
          type: 'tip',
          text: 'Jeśli wyciąg trafił do złej wspólnoty, popraw numer konta w „Adresach” i zeskanuj folder ponownie.',
        },
      },
      {
        id: 'konwerter-wybor-banku',
        kind: 'improved',
        icon: 'building',
        title: 'Spokojniejszy ekran wyboru banku',
        summary:
          'Zanim wybierzesz bank, Konwerter pokazuje prosty ekran z listą banków, a pod nim historię z ostatnich 30 dni.',
        where: ['Konwerter'],
      },
    ],
  },
  {
    version: '9.2.0',
    date: '2026-10-04',
    title: 'Podsumowanie zebrania i pakiet PDF do wysyłki',
    tagline:
      'Zakładka „Podsumowanie” w Zebraniach pokazuje, co jest gotowe w materiałach, i najważniejsze liczby ze sprawozdania i planu. Jednym przyciskiem pobierasz pakiet PDF: stronę tytułową ze spisem zawartości, a za nią zawiadomienie, sprawozdanie i plan — tylko te części, których potrzebuje odbiorca. Menu ma też nowy, uporządkowany układ.',
    stats: [
      { value: '2', label: 'nowe funkcje' },
      { value: '1', label: 'ulepszenie' },
    ],
    highlights: [
      {
        id: 'zebranie-podsumowanie',
        kind: 'new',
        icon: 'clipboard',
        title: 'Podsumowanie zebrania',
        summary:
          'Pierwsza zakładka zebrania pokazuje w jednym miejscu, co jest gotowe w wybranej wersji materiałów, i najważniejsze liczby ze sprawozdania i planu.',
        details: [
          'Zawiadomienie, sprawozdanie i plan mają po jednym wierszu z oznaczeniem „Gotowe”, „Do uzupełnienia” albo „Brak”. Zawiadomienie jest „do uzupełnienia”, gdy ma niewypełnione pola — wiersz je wymienia. Plan jest „do uzupełnienia”, gdy liczono go ze sprawozdania za inny okres.',
          '„Sprawozdanie finansowe w skrócie” to te same kafelki i ważne uwagi, którymi otwiera się PDF sprawozdania.',
          '„Plan gospodarczy w skrócie” pokazuje stawki zaliczek „A” i „B” za 1 m² miesięcznie (także ich zmianę w ciągu roku), planowane koszty, remonty z funduszu, spłatę kredytu i stan funduszu remontowego na koniec roku.',
        ],
        where: ['Zebrania', 'wybrane zebranie', 'Podsumowanie'],
        steps: [
          {
            do: 'Kliknij zebranie na liście.',
            then: 'Otwiera się na zakładce „Podsumowanie” dla aktualnej wersji. Inną wersję wybierzesz na pasku „Wersje materiałów”.',
          },
          {
            do: 'Kliknij wiersz części, np. „Plan gospodarczy”.',
            then: 'Przechodzisz do zakładki tej części, żeby ją przygotować albo poprawić.',
          },
        ],
      },
      {
        id: 'zebranie-pakiet-pdf',
        kind: 'new',
        icon: 'download',
        title: 'Pakiet PDF do wysyłki',
        summary:
          'Jeden plik z materiałami na zebranie: strona tytułowa z terminem, spisem zawartości i najważniejszymi liczbami, a za nią wybrane części — dla zarządu, właścicieli albo kogoś z zewnątrz.',
        details: [
          'Strona tytułowa ma nazwę zebrania, termin, miejsce i wersję materiałów, spis części z numerami stron oraz sprawozdanie i plan w skrócie.',
          'Każda część wygląda dokładnie tak, jak pobierasz ją w jej zakładce. W planie data zebrania wpisuje się sama.',
          'Strony są numerowane w całym pliku.',
        ],
        where: ['Zebrania', 'wybrane zebranie', 'Podsumowanie', 'Pakiet PDF do wysyłki'],
        steps: [
          {
            do: 'Przełącznikami wybierz części: „Zawiadomienie o zebraniu”, „Sprawozdania finansowe” (z akapitem wstępnym albo bez) i „Plan gospodarczy”.',
            then: 'Części, których ta wersja jeszcze nie ma, są wyłączone i opisane.',
          },
          {
            do: 'Kliknij „Pobierz pakiet PDF”.',
            then: 'Plik „Materiały na zebranie - {wspólnota} - {data}.pdf” zapisuje się w folderze Pobrane, a komunikat ma przycisk „Otwórz”.',
          },
        ],
        expect: [
          'Różnym osobom wyślesz różne pakiety — np. zarządowi wszystko, a właścicielom samo zawiadomienie i plan.',
          'Zawiadomienia z niewypełnionymi polami nie da się włączyć do pakietu — najpierw uzupełnij je w zakładce „Zawiadomienie o zebraniu”.',
        ],
      },
      {
        id: 'menu-uklad',
        kind: 'improved',
        icon: 'menu',
        title: 'Nowy domyślny układ menu',
        summary:
          'Menu jest podzielone na grupy: Pulpit, Zadania i Kalendarz; potem Zebrania, Sprawozdania i Plany gospodarcze; dalej konwersje i Mailing, słowniki (Adresy, Kontrahenci, Banki), a na końcu Co nowego i Ustawienia.',
        where: ['Ustawienia', 'Zmień kolejność menu'],
        steps: [
          {
            do: 'Jeśli wcześniej ułożyłeś menu po swojemu, w Ustawieniach kliknij „Zmień kolejność menu”, a potem „Przywróć domyślną” i „Zapisz kolejność”.',
            then: 'Menu ma nowy układ z liniami między grupami.',
          },
        ],
        expect: ['Własny układ menu zostaje, dopóki sam go nie zmienisz.'],
      },
    ],
  },
  {
    version: '9.1.0',
    date: '2026-10-04',
    title: 'Sprawozdania finansowe i plany gospodarcze — w Zebraniach i w dwóch nowych modułach',
    tagline:
      'Zebranie ma teraz własny ekran z zakładkami. Wgrywasz plik „RozliczenieWsp” z vDom, a każda wspólnota dostaje swoje sprawozdanie z akapitem wstępnym. Z niego powstaje plan gospodarczy na następny rok, a oba dokumenty pobierzesz jako PDF i Excel. Nowe moduły „Sprawozdania” i „Plany gospodarcze” pokazują je dla wszystkich wspólnot naraz. Do tego kalendarz w PDF, „Kto księguje” na Pulpicie i przycisk „Otwórz” przy każdym zapisanym pliku.',
    stats: [
      { value: '9', label: 'nowych funkcji' },
      { value: '4', label: 'ulepszenia' },
    ],
    highlights: [
      {
        id: 'zebranie-ekran',
        kind: 'improved',
        icon: 'file-check',
        title: 'Zebranie na osobnym ekranie, z zakładkami i nazwami wersji',
        summary:
          'Kliknięte zebranie otwiera się teraz na całym ekranie. U góry są jego dane i pasek wersji, a pod nimi zakładki z kolejnymi częściami materiałów.',
        details: [
          'Pasek „Wersje materiałów” pokazuje wersje 1.0, 1.1… jako zakładki, z kropką stanu i oznaczeniem „aktualna”. Wszystko poniżej dotyczy wersji wybranej na pasku.',
          'Zakładki: „Podsumowanie”, „Zawiadomienie o zebraniu”, „Sprawozdania finansowe”, „Plan gospodarczy” i „Uchwały”. „Podsumowanie” i „Uchwały” zostaną uzupełnione w kolejnych wersjach.',
          'Dane zebrania, stan wersji („W przygotowaniu” / „Przygotowane”), opis zmian i samo zawiadomienie są teraz w zakładce „Zawiadomienie o zebraniu”.',
        ],
        where: ['Zebrania', 'wybrane zebranie', 'Zawiadomienie o zebraniu'],
        steps: [
          {
            do: 'Kliknij zebranie na liście.',
            then: 'Otwiera się jego ekran. „Wszystkie zebrania” w lewym górnym rogu wraca do listy.',
          },
          {
            do: 'Kliknij wersję na pasku „Wersje materiałów”.',
            then: 'Zakładki poniżej pokazują materiały tej wersji.',
          },
          {
            do: 'W zakładce „Zawiadomienie o zebraniu” wpisz „Nazwę wersji”, np. „Po uwagach zarządu”, i kliknij „Zapisz nazwę” (albo naciśnij Enter).',
            then: 'Nazwa pojawia się na zakładce wersji, obok jej numeru. Esc cofa niezapisaną zmianę.',
          },
        ],
        expect: [
          'Nazwa wersji jest nieobowiązkowa i ma do 80 znaków. Pusta oznacza zwykłe „Wersja 1.1”.',
        ],
      },
      {
        id: 'zebranie-sprawozdanie',
        kind: 'new',
        icon: 'bar-chart',
        title: 'Sprawozdanie finansowe z vDom przy zebraniu',
        summary:
          'Wgrywasz wydruk „RozliczenieWsp” z vDom (PDF). Aplikacja odczytuje z niego sprawozdania wszystkich wspólnot, a zebranie bierze sprawozdanie swojej.',
        details: [
          'Jeden plik z vDom zawiera sprawozdania wielu wspólnot. Wystarczy wgrać go raz — kolejne zebrania znajdą w nim swoją wspólnotę bez ponownego wgrywania.',
          'Na górze jest akapit wstępny wyliczony z kwot: kafelki (przychody i koszty eksploatacji, wynik okresu, fundusz remontowy, kredyt, środki pieniężne), krótkie podsumowanie okresu i „Ważne uwagi”, np. ujemne saldo funduszu remontowego. Tak samo zaczyna się PDF.',
          'Pod spodem są „Pozycje sprawozdania” w sekcjach, tak jak wydrukował je vDom. Sekcje można zwijać, pozycje wyszukiwać, a przycisk „Tylko ujemne” pokazuje same ujemne kwoty.',
        ],
        where: ['Zebrania', 'wybrane zebranie', 'Sprawozdania finansowe'],
        steps: [
          {
            do: 'Kliknij „Wgraj plik z vDom” i wskaż PDF „RozliczenieWsp”.',
            then: 'Gdy w pliku jest sprawozdanie tej wspólnoty, dołącza się od razu. Gdy aplikacja nie potrafi go dopasować, otwiera okno „Wybierz sprawozdanie” — sprawozdania z wgranego pliku są tam na górze.',
          },
          {
            do: 'W oknie „Wybierz sprawozdanie” wyszukaj wspólnotę po nazwie albo numerze i kliknij ją.',
            then: 'Sprawozdanie zostaje dołączone, a numer wspólnoty z vDom jest zapamiętany — przy następnych plikach dopasowanie zrobi się samo.',
          },
          {
            do: 'W sekcji „Akapit wstępny” kliknij „Edytuj”, żeby zmienić tekst albo dodać uwagę, i kliknij „Zapisz”.',
            then: 'Wstęp ma plakietkę „Edytowany”. „Przywróć wyliczony” wraca do tekstu wyliczonego z kwot. Kwoty w kafelkach zawsze pochodzą ze sprawozdania.',
          },
          {
            do: 'W sekcji „Pobierz dokument” kliknij „Pobierz PDF” albo „Pobierz Excel”.',
            then: 'Plik zapisuje się w folderze Pobrane, a komunikat ma przycisk „Otwórz”. Przełącznik „Akapit wstępny w PDF” decyduje, czy PDF zaczyna się od wstępu.',
          },
        ],
        expect: [
          'Pliki nazywają się „Sprawozdanie finansowe - {wspólnota} - {okres}”. PDF i Excel pomijają kategorie i pozycje, które mają same zera.',
          'Każda wersja zebrania trzyma własną kopię sprawozdania — późniejsze wgranie nowszego pliku nie zmienia tego, co zebranie już pokazało. Przy ponownym wgraniu aplikacja zapyta, czy zastąpić dołączone sprawozdanie.',
          '„Zmień” wybiera inne sprawozdanie, a „Odłącz” je usuwa — plan gospodarczy tej wersji zostaje bez zmian.',
        ],
        note: {
          type: 'warning',
          text: 'Plik musi być PDF-em z tekstem zapisanym z vDom, nie skanem. Ze skanu aplikacja nie odczyta kwot.',
        },
      },
      {
        id: 'zebranie-plan',
        kind: 'new',
        icon: 'wallet',
        title: 'Plan gospodarczy liczony ze sprawozdania',
        summary:
          'Ze sprawozdania wersji powstaje projekt planu na następny rok. Poprawiasz go w tabeli, zapisujesz i pobierasz jako PDF (załącznik do uchwały) albo Excel.',
        details: [
          'Koszty i przychody są rozkładane na linie planu według słownika pozycji. Przy każdej linii „skąd ta kwota” pokazuje pozycje sprawozdania, z których powstała, a „bez reguły” — te, których słownik nie rozpoznał.',
          '„Remonty bieżące” same domykają część I, czyli wyrównują koszty do wpływów. Gdy wpiszesz kwotę ręcznie, domykanie się wyłącza; „Domknij remontami bieżącymi” włącza je z powrotem.',
          'Udziały M.St. Warszawa i pożytków (m²) aplikacja zapamiętuje dla wspólnoty i podpowiada przy następnym planie.',
        ],
        where: ['Zebrania', 'wybrane zebranie', 'Plan gospodarczy'],
        steps: [
          {
            do: 'Dołącz najpierw sprawozdanie w zakładce „Sprawozdania finansowe”, a potem otwórz „Plan gospodarczy”.',
            then: 'Widzisz „Utwórz plan gospodarczy na {rok} rok” — na rok następny po okresie sprawozdania.',
          },
          {
            do: 'Wpisz „Wzrost kosztów (%)” i sprawdź udziały m², po czym kliknij „Utwórz plan”.',
            then: 'Pojawia się plan: nagłówek, część I (zaliczka „A”) i część II (zaliczka „B”, fundusz remontowy). Okres krótszy niż rok jest przeliczany na cały rok.',
          },
          {
            do: 'Popraw kwoty, stawki, okresy zaliczek i remonty z funduszu, po czym kliknij „Zapisz plan” na dole strony.',
            then: 'Plakietka „Niezapisane zmiany” znika. „Odrzuć zmiany” wraca do zapisanej wersji.',
          },
          {
            do: 'Kliknij „Pobierz PDF” albo „Pobierz Excel”.',
            then: 'Plik „Plan gospodarczy {rok} - {nieruchomość}” trafia do folderu Pobrane. W Excelu sumy są formułami, więc arkusz liczy dalej po zmianach.',
          },
        ],
        expect: [
          'PDF i Excel powstają z zapisanego planu — przy niezapisanych zmianach przyciski pobierania czekają na zapis.',
          '„Przelicz ze sprawozdania” liczy kwoty od nowa i zachowuje nieruchomość, numer uchwały oraz remonty z funduszu. „Usuń plan” jest w menu „⋯”.',
          '„Dodaj rewizję” kopiuje sprawozdanie i plan do nowej wersji.',
        ],
      },
      {
        id: 'zebrania-ustawienia',
        kind: 'new',
        icon: 'settings',
        title: 'Ustawienia zebrań: słownik pozycji i numer uchwały',
        summary:
          'Jedno miejsce, w którym ustalasz, do której linii planu trafia każda pozycja sprawozdania, jaki numer ma uchwała przyjmująca plan i do ilu złotych zaokrąglać koszty.',
        where: ['Zebrania', 'Ustawienia'],
        steps: [
          {
            do: 'Kliknij „Ustawienia” nad listą zebrań (albo „Słownik pozycji” przy planie).',
            then: 'Otwiera się okno „Ustawienia zebrań”.',
          },
          {
            do: 'W „Słowniku pozycji sprawozdania” dodaj regułę: wpisz fragment nazwy pozycji i wybierz linię planu (albo „Pomiń — nie trafia do planu”).',
            then: 'Reguły są sprawdzane od góry — wygrywa pierwsza pasująca. Strzałkami zmienisz kolejność.',
          },
          {
            do: 'Ustaw „Numer uchwały przyjmującej plan” i zaokrąglenie, po czym kliknij „Zapisz”.',
            then: 'Nowe plany użyją tych ustawień. Już zapisane plany się nie zmieniają — „Przelicz ze sprawozdania” zastosuje nowy słownik.',
          },
        ],
        expect: [
          'Ustawienia są wspólne dla wszystkich użytkowników. Wielkość liter i polskie znaki w regułach nie mają znaczenia.',
          '{rok} w numerze uchwały zamienia się na rok planu, np. „3/{rok}” → „3/2027”. „Przywróć domyślny słownik” wraca do reguł startowych.',
        ],
      },
      {
        id: 'modul-sprawozdania',
        kind: 'new',
        icon: 'book',
        title: 'Moduł „Sprawozdania” — sprawozdania wszystkich wspólnot',
        summary:
          'Nowa pozycja w menu, pod Zebraniami. Pokazuje każde wgrane sprawozdanie, także bez zebrania, z tym samym podglądem i pobieraniem PDF i Excel.',
        details: [
          'Źródłem prawdy są pliki wgrane w Zebraniach. Plik możesz wgrać także tutaj, ale dodane zostaną tylko wspólnoty i okresy, których w Zebraniach jeszcze nie ma.',
          'Gdy później ta sama wspólnota za ten sam okres zostanie wgrana w Zebraniach, jej sprawozdanie zastąpi to dodane tutaj.',
        ],
        where: ['Sprawozdania'],
        steps: [
          {
            do: 'Otwórz „Sprawozdania” w menu.',
            then: 'Widzisz listę sprawozdań z najnowszego okresu. Inny okres wybierzesz z listy obok wyszukiwarki, a „Źródło” pokaże tylko te z Zebrań albo tylko dodane tutaj.',
          },
          {
            do: 'Kliknij sprawozdanie.',
            then: 'Widzisz dane sprawozdania, akapit wstępny, pobieranie i wszystkie pozycje. Listami „Wspólnota” i „Okres” u góry przełączysz się na inną wspólnotę albo inny okres bez wracania do listy.',
          },
          {
            do: 'Kliknij „Wgraj plik z vDom”, żeby dodać sprawozdania, których nie ma w Zebraniach.',
            then: 'Komunikat mówi, ile dodano i ile pominięto, bo są już w Zebraniach.',
          },
        ],
        expect: [
          'Usunąć można tylko sprawozdanie „dodane tutaj”. Zebrania, które je dołączyły, mają własną kopię.',
          'Akapit wstępny jest tu tylko do odczytu — własny tekst ustawiasz w Zebraniach, przy wersji materiałów.',
        ],
        note: {
          type: 'tip',
          text: 'Jeśli ułożyłeś własną kolejność menu, „Sprawozdania” i „Plany gospodarcze” pojawią się zaraz pod „Zebraniami”.',
        },
      },
      {
        id: 'modul-plany',
        kind: 'new',
        icon: 'coins',
        title: 'Moduł „Plany gospodarcze” — plany wszystkich wspólnot',
        summary:
          'Nowa pozycja w menu. Zbiera plany ze wszystkich zebrań i pozwala utworzyć plan dla wspólnoty, która nie ma zebrania.',
        details: [
          'Źródłem prawdy są plany z Zebrań — tutaj można je oglądać i pobierać, a „Otwórz w Zebraniach” przenosi do zakładki „Plan gospodarczy” zebrania, w którym się je zmienia.',
          'Nowy plan powstaje ze sprawozdania z biblioteki, tylko dla wspólnoty i roku, dla których Zebrania nie mają planu. Edytujesz go tym samym edytorem co w Zebraniach.',
          'Gdy później w Zebraniach powstanie plan tej samej wspólnoty na ten sam rok, plan utworzony tutaj dostaje znaczek „zastąpiony” — zostaje do wglądu i można go usunąć.',
        ],
        where: ['Plany gospodarcze'],
        steps: [
          {
            do: 'Kliknij „Nowy plan”.',
            then: 'Otwiera się okno „Nowy plan gospodarczy”.',
          },
          {
            do: 'Wybierz wspólnotę i „Okres sprawozdania”, sprawdź „Założenia” (wzrost kosztów, udziały m²) i kliknij „Utwórz plan”.',
            then: 'Plan otwiera się w edytorze. Gdy Zebrania mają już plan tej wspólnoty na ten rok, okno to mówi i proponuje „Pokaż plan” zamiast tworzyć drugi.',
          },
          {
            do: 'Popraw plan, kliknij „Zapisz plan”, a potem „Pobierz PDF” albo „Pobierz Excel”.',
            then: 'Plik trafia do folderu Pobrane. W PDF planu spoza zebrania data zebrania zostaje do wpisania ręcznie.',
          },
        ],
        expect: [
          'Lista pokazuje plany na najnowszy rok; inny rok i źródło wybierzesz nad listą. Listami „Wspólnota” i „Rok planu” na ekranie planu przełączysz się bez wracania do listy.',
        ],
      },
      {
        id: 'kalendarz-pdf',
        kind: 'new',
        icon: 'calendar',
        title: 'Kalendarz spotkań w PDF',
        summary:
          'Pobierasz kalendarz na miesiąc albo dowolny okres: każdy miesiąc to strona z siatką dni, a po niej tabela ze szczegółami spotkań.',
        where: ['Kalendarz', 'PDF'],
        steps: [
          {
            do: 'W Kalendarzu kliknij „PDF” obok przycisku nowego spotkania.',
            then: 'Otwiera się okno „Kalendarz w PDF”.',
          },
          {
            do: 'Wybierz „Miesiąc” albo „Okres” (Od – Do) i kliknij „Pobierz PDF”.',
            then: 'Plik „Kalendarz spotkań - …” zapisuje się w folderze Pobrane, a komunikat ma przycisk „Otwórz”.',
          },
        ],
        expect: [
          'Okres może obejmować najwyżej 24 miesiące. Numery spotkań w siatce prowadzą w PDF do ich szczegółów w tabeli.',
          'Filtry włączone w Kalendarzu zawężają też spotkania w pliku — okno o tym przypomina.',
        ],
      },
      {
        id: 'kto-ksieguje',
        kind: 'new',
        icon: 'users',
        title: 'Pulpit: kto księguje którą wspólnotę',
        summary:
          'Każdą wspólnotę na Pulpicie możesz przypisać do osoby na dany miesiąc i filtrować listę po tym, kto księguje.',
        where: ['Pulpit'],
        steps: [
          {
            do: 'Kliknij awatar (albo puste kółko) przy wspólnocie.',
            then: 'Wybierasz „Przypisz do mnie”, „Nieprzypisane” albo osobę z listy. Przypisanie dotyczy wybranego miesiąca.',
          },
          {
            do: 'Zaznacz kilka wspólnot i na pasku zaznaczonych wybierz „Przypisz zaznaczone…”.',
            then: 'Wszystkie zaznaczone dostają tę samą osobę. Zaznaczyć można teraz każdą wspólnotę, nie tylko te z wyciągami do konwersji.',
          },
          {
            do: 'W filtrze „Kto księguje” wybierz „Moje”, „Nieprzypisane” albo osobę.',
            then: 'Lista pokazuje tylko te wspólnoty. Aplikacja pamięta wybór na tym komputerze.',
          },
        ],
        expect: [
          '„Konwertuj zaznaczone” pojawia się tylko wtedy, gdy wśród zaznaczonych jest coś do konwersji.',
        ],
      },
      {
        id: 'otworz-plik',
        kind: 'improved',
        icon: 'download',
        title: 'Przycisk „Otwórz” przy każdym zapisanym pliku',
        summary:
          'Komunikat po zapisaniu pliku ma teraz przycisk „Otwórz” i zostaje na ekranie 10 sekund, więc plik otworzysz bez szukania go w folderze.',
        expect: [
          'Działa przy eksportach (Banki, Kontrahenci, Adresy, Historia), kopii zapasowej i eksporcie ustawień, załącznikach zadań, zawiadomieniu o zebraniu, kalendarzu w PDF oraz sprawozdaniach i planach.',
          'Gdy pliku już nie ma (przeniesiony albo usunięty), aplikacja o tym powie.',
        ],
      },
      {
        id: 'drobne-9-1',
        kind: 'improved',
        icon: 'sparkles',
        title: 'Drobniejsze ulepszenia',
        summary: 'Kilka zmian, które oszczędzają kliknięcia.',
        details: [
          'Karta spotkania w Kalendarzu: przyciski materiałów są kafelkami z opisem — „Otwórz w Zebraniach”, „Przygotuj materiały”, „Zawiadomienie o zebraniu”. Krok „Do przygotowania” nazywa się teraz „Przygotuj”.',
          'Zadania: na liście „Przypisany” pierwsza pozycja to „Przypisz do mnie”.',
          'Kopia zapasowa obejmuje też sprawozdania, plany gospodarcze, ustawienia zebrań i przypisania na Pulpicie. Starsze kopie, które tych danych nie mają, przy przywracaniu ich nie kasują.',
        ],
      },
    ],
  },
  {
    version: '9.0.0',
    date: '2026-10-04',
    title:
      'Nowy wygląd całej aplikacji, Zebrania, materiały na spotkania i pliki księgowe znajdowane same',
    tagline:
      'Wszystkie okna, formularze i listy mają nowy, uporządkowany wygląd: sekcje z nagłówkami, podpowiedzi pod polami i jednakowe przyciski. Doszedł moduł „Zebrania” z zawiadomieniem o zebraniu prosto z Kalendarza, materiały na spotkania krok po kroku, zadania, zarząd i pełnomocnicy ZGN przy spotkaniach, typy mailingu z domyślnymi adresatami oraz „Znajdź pliki księgowe”, które samo przypisuje wyciągi i PDF-y do wspólnot. Konwersję da się teraz anulować, a wyciąg zaksięgowany inną drogą — oznaczyć bez konwersji.',
    stats: [
      { value: '16', label: 'nowych funkcji' },
      { value: '9', label: 'ulepszeń' },
      { value: '1', label: 'poprawka' },
    ],
    highlights: [
      {
        id: 'nowy-wyglad',
        kind: 'improved',
        icon: 'sparkles',
        title: 'Nowy, uporządkowany wygląd całej aplikacji',
        summary:
          'Każde okno, formularz i lista są zbudowane tak samo: dane podzielone na sekcje z nagłówkiem i krótkim opisem, podpowiedź zawsze pod polem, a przyciski zawsze w tym samym miejscu.',
        details: [
          'Okna dodawania i edycji (adres, kontrahent, bank, spotkanie, zadanie, pola i szablony mailingu…) mają nagłówek z ikoną i podtytułem, a na dole stały pasek: z lewej „* pole wymagane”, z prawej „Anuluj” i zielony przycisk zapisu. Zapis jest wyszarzony, dopóki niczego nie zmienisz.',
          'Listy (Adresy, Kontrahenci, Banki, słowniki Kalendarza, Mailing) mają wyszukiwarkę u góry, przy każdym wierszu „Edytuj” i kosz, a „Usuń wszystkie” jest wyciszone i odsunięte od codziennych przycisków.',
          'W oknach nie ma już ciasnych tabel — dłuższe listy (zarząd, reguły lokali, pliki) to czytelne wiersze. Długie sekcje można zwinąć; aplikacja pamięta, które zwinąłeś.',
          'Listy rozwijane są tak szerokie jak najdłuższa opcja, więc nazwy nie są ucinane. Bardzo długą nazwę zobaczysz w całości po najechaniu myszką.',
          'Okno „Czy na pewno usunąć…?” ma czerwony przycisk, a domyślnie zaznaczone jest „Anuluj” — Enter niczego nie usunie przez przypadek.',
          'Ustawienia są podzielone na sekcje: Wygląd i działanie, Powiadomienia, Foldery, Kopia zapasowa, Aktualizacje… Lista konwerterów i Administracja są domyślnie zwinięte.',
        ],
        expect: [
          'Wszystko działa jak dotąd — zmienił się wygląd i układ, nie sposób pracy.',
          'Przyciski przy etykietach pól (np. „Mnie” i „Dziś” w zadaniu) są mniejsze i nie zasłaniają pola pod spodem.',
        ],
      },
      {
        id: 'zebrania-modul',
        kind: 'new',
        icon: 'file-check',
        title: 'Zebrania — materiały na zebranie w jednym miejscu',
        summary:
          'Nowa pozycja „Zebrania” w menu, zaraz pod Kalendarzem. Każde zebranie ma swoje materiały (na razie zawiadomienie o zebraniu) i stan: „W przygotowaniu” albo „Przygotowane”.',
        details: [
          'Zebranie powiązane ze spotkaniem z Kalendarza bierze termin, wspólnotę i miejsce prosto ze spotkania — gdy przesuniesz spotkanie w Kalendarzu, Zebrania od razu pokazują nowy termin. Takie zebranie ma znaczek „z kalendarza”.',
          'Możesz też dodać zebranie niezależne, bez spotkania w Kalendarzu — wtedy termin, wspólnotę i miejsce wpisujesz sam. Ma ono znaczek „niezależne”.',
          'Stan materiałów jest wspólny ze spotkaniem: gdy oznaczysz aktualną wersję jako „Przygotowane”, karta spotkania w Kalendarzu też pokaże „Materiały przygotowane” — i odwrotnie.',
        ],
        where: ['Zebrania'],
        steps: [
          {
            do: 'W Kalendarzu dodaj lub edytuj spotkanie i przy „Potrzebne materiały” wybierz „Potrzebne”, po czym zapisz.',
            then: 'W module Zebrania automatycznie pojawia się wpis dla tego spotkania (wersja 1.0, „W przygotowaniu”) — aplikacja potwierdza to komunikatem.',
          },
          {
            do: 'Kliknij „Nowe zebranie”, żeby dodać zebranie bez spotkania w Kalendarzu.',
            then: 'Otwiera się formularz: Nazwa, Wspólnota, Data, Godzina i Miejsce (ze słownika lokalizacji albo „Inne miejsce — wpiszę ręcznie”).',
          },
          {
            do: 'Kliknij zebranie na liście.',
            then: 'Widzisz „Dane zebrania” oraz „Wersje materiałów” — przy każdej wersji jej stan, opis zmian i zawiadomienie.',
          },
          {
            do: 'Przy wersji kliknij „Przygotuj zawiadomienie” (albo „Otwórz zawiadomienie”, jeśli już jest).',
            then: 'Otwiera się edytor zawiadomienia — opis w „Zawiadomienie o zebraniu ze spotkania”.',
          },
          {
            do: 'Przełącz stan wersji na „Przygotowane”, gdy materiały są gotowe.',
            then: 'Stan zapisuje się od razu; przy zebraniu z kalendarza zmienia się też stan materiałów na karcie spotkania.',
          },
        ],
        expect: [
          'Gdy później odznaczysz potrzebne materiały na spotkaniu, wpis w Zebraniach zostaje — może mieć już przygotowane zawiadomienie.',
          'Listę możesz przeszukiwać (nazwa, wspólnota, miejsce), filtrować po stanie aktualnej wersji i sortować: „Najbliższe najpierw” albo „Od najpóźniejszej daty”.',
          'Dane zebrania z kalendarza zmieniasz w Kalendarzu — przycisk „Zmień w Kalendarzu” przenosi Cię do spotkania.',
          'Usunięcie zebrania nie zmienia spotkania w Kalendarzu. Usunięcie spotkania zostawia zebranie z ostatnim terminem i miejscem.',
        ],
        note: {
          type: 'tip',
          text: 'Jeśli kiedyś ułożyłeś własną kolejność menu, „Zebrania” pojawią się na jego końcu — przeniesiesz je tam, gdzie zwykle układasz pozycje menu.',
        },
      },
      {
        id: 'zebrania-wersje',
        kind: 'new',
        icon: 'copy',
        title: 'Wersje materiałów: 1.0, 1.1, 1.2…',
        summary:
          'Po zebraniu bywają korekty. Zamiast nadpisywać to, co już poszło do ludzi, dodajesz rewizję — kopię najnowszej wersji, którą poprawiasz osobno.',
        where: ['Zebrania', 'wybrane zebranie', 'Wersje materiałów'],
        steps: [
          {
            do: 'Kliknij „Dodaj rewizję”.',
            then: 'Powstaje nowa wersja (np. 1.1) z kopią zawiadomienia z wersji 1.0, w stanie „W przygotowaniu”. Staje się wersją „aktualną”.',
          },
          {
            do: 'Wpisz w „Opis zmian”, co poprawiasz, i kliknij „Zapisz opis”.',
            then: 'Opis zostaje przy tej wersji, żeby było wiadomo, czym różni się od poprzedniej.',
          },
          {
            do: 'Otwórz zawiadomienie nowej wersji i popraw je.',
            then: 'Wersja 1.0 zostaje taka, jaka była — możesz do niej wrócić i ją pobrać.',
          },
        ],
        expect: [
          'Każdą wersję, także starszą, można dalej edytować.',
          'Nowa rewizja zebrania z kalendarza cofa materiały spotkania do kroku „Do przygotowania” — poprawki to materiały, które jeszcze nie są gotowe.',
        ],
      },
      {
        id: 'zawiadomienie-z-kalendarza',
        kind: 'new',
        icon: 'calendar',
        title: 'Zawiadomienie o zebraniu ze spotkania',
        summary:
          'Na karcie spotkania w Kalendarzu są nowe przyciski: „Przygotuj materiały” i „Zawiadomienie o zebraniu”. Zawiadomienie przygotujesz w prostym edytorze i pobierzesz jako PDF albo e-mail.',
        details: [
          'Termin, godzina, wspólnota i miejsce zebrania wstawiają się do pisma same, ze spotkania.',
          'Gotowe zawiadomienie zapisuje się przy aktualnej wersji zebrania, więc możesz do niego wrócić, poprawić je i pobrać jeszcze raz.',
        ],
        where: ['Kalendarz', 'karta spotkania', 'Materiały'],
        steps: [
          {
            do: 'Spotkanie z potrzebnymi materiałami ma wpis w Zebraniach od razu po zapisaniu. Dla starszego spotkania, które go jeszcze nie ma, kliknij „Przygotuj materiały” w sekcji „Materiały” (gdy materiały są na kroku „Do przygotowania”).',
            then: 'Karta spotkania pokazuje „Zebrania: wersja 1.0 — W przygotowaniu” i przycisk „Otwórz w Zebraniach”.',
          },
          {
            do: 'Kliknij „Zawiadomienie o zebraniu” (przycisk jest przy spotkaniu, które ma wybraną wspólnotę).',
            then: 'Jeśli masz jeden szablon zawiadomienia, aplikacja wybiera go sama; jeśli kilka — wybierasz z listy. Gdy nie ma żadnego, zobaczysz przycisk „Przejdź do Mailing → Szablony”.',
          },
          {
            do: 'Popraw tekst w piśmie i uzupełnij pola oznaczone pomarańczową ramką — kliknij pole i wpisz wartość.',
            then: 'Wartość od razu pojawia się w piśmie. Z prawej widzisz listę „Do uzupełnienia” i adresatów („Do kogo”).',
          },
          {
            do: 'Kliknij „Zapisz”, a potem „Pobierz PDF” albo „Pobierz e-mail”.',
            then: 'Plik trafia do folderu Pobrane. Komunikat ma przyciski „Pokaż w folderze” i „Otwórz”.',
          },
        ],
        expect: [
          'Plik e-mail (.eml) otwiera się w Outlooku lub Poczcie jako gotowy szkic: adresaci, temat, treść z logo i dołączony PDF — wystarczy kliknąć „Wyślij”.',
          'Pobranie jest zablokowane, dopóki w piśmie są puste pola — aplikacja pokaże, co uzupełnić.',
          'Pobranie niczego nie wysyła i nie trafia do historii mailingu.',
        ],
        note: {
          type: 'warning',
          text: 'Najpierw dodaj w Mailing → Szablony szablon typu „Zawiadomienie o zebraniu” — bez niego nie ma z czego przygotować zawiadomienia.',
        },
      },
      {
        id: 'kalendarz-materialy',
        kind: 'new',
        icon: 'briefcase',
        title: 'Materiały na spotkanie — krok po kroku',
        summary:
          'Przy spotkaniu zaznaczasz, czy potrzebne są materiały, a potem prowadzisz je przez trzy kroki: „Do przygotowania” → „Przygotowane” → „Wysłane”. Każdy krok widzi całe biuro.',
        where: ['Kalendarz', 'karta spotkania', 'Materiały'],
        steps: [
          {
            do: 'W formularzu spotkania, w sekcji „Materiały i zadania”, przy „Potrzebne materiały” wybierz „Potrzebne” (to ustawienie domyślne) i zapisz.',
            then: 'Na karcie spotkania pojawia się sekcja „Materiały” z trzema krokami.',
          },
          {
            do: 'Kliknij krok, na którym są materiały, np. „Przygotowane”.',
            then: 'Krok i wszystkie przed nim dostają ptaszek, a obok tytułu sekcji widać stan, np. „Przygotowane”. Pod spodem: kto i kiedy to zmienił.',
          },
          {
            do: 'Pomyłka? Kliknij wcześniejszy krok albo „Cofnij” w nagłówku sekcji.',
            then: 'Materiały wracają o krok — bez wysyłania powiadomienia.',
          },
        ],
        expect: [
          'Każdy krok naprzód wysyła powiadomienie wszystkim osobom z biura (poza tym, kto kliknął). Kliknięcie powiadomienia otwiera to spotkanie. Te trzy powiadomienia możesz wyłączyć w Ustawieniach → Powiadomienia.',
          'W siatce miesiąca spotkanie z materiałami ma ikonę teczki w kolorze stanu.',
        ],
      },
      {
        id: 'kalendarz-karta',
        kind: 'improved',
        icon: 'calendar',
        title: 'Czytelniejsza karta spotkania',
        summary:
          'Karta spotkania w panelu dnia i w widoku listy jest podzielona na wyraźne części z szarym paskiem tytułu: Szczegóły, Uczestnicy, Materiały, Dokumenty i na końcu Zadania.',
        where: ['Kalendarz', 'wybrany dzień'],
        steps: [
          {
            do: 'Kliknij dzień w kalendarzu.',
            then: 'Z prawej widzisz karty spotkań tego dnia. W prawym górnym rogu karty są trzy ikony: ołówek (Edytuj), dwie kartki (Klonuj) i kosz (Usuń) — po najechaniu każda mówi, co robi.',
          },
          {
            do: 'Przeczytaj sekcję „Szczegóły”.',
            then: 'Każda informacja ma podpis: Wspólnota, Miejsce, Jednostka ZGN, Dodał(a) — bez zgadywania, co znaczy ikona.',
          },
        ],
        expect: [
          'Termin wstępny pokazuje się jako niebieski pasek z przyciskiem „Potwierdź termin”. Termin potwierdzony oznaczysz jako wstępny przyciskiem w nagłówku sekcji „Szczegóły”.',
          'Uczestnicy są podzieleni na „Z biura” i „Zarząd wspólnoty”.',
          'Dokumenty mają stan obok tytułu: „Wysłane”, „Niewysłane” albo „Po terminie”.',
          'Okno szczegółów spotkania otwierane z zadania ma ten sam podział na sekcje.',
        ],
      },
      {
        id: 'kalendarz-zadania',
        kind: 'new',
        icon: 'clipboard',
        title: 'Zadania przy spotkaniu',
        summary:
          'Do spotkania możesz dodać zadania — np. „Wydrukować sprawozdanie” — od razu z karty spotkania albo z jego formularza. Zadania trafiają na wspólną tablicę Zadań, z odnośnikiem do spotkania.',
        where: ['Kalendarz', 'karta spotkania', 'Zadania'],
        steps: [
          {
            do: 'Na karcie spotkania, w sekcji „Zadania” (na samym dole), kliknij „Dodaj zadanie”.',
            then: 'Otwiera się zwykły formularz zadania, już powiązany z tym spotkaniem.',
          },
          {
            do: 'Kliknij nazwę zadania na karcie.',
            then: 'Otwiera się podgląd zadania. Ikony obok pozwalają je edytować, usunąć albo otworzyć na tablicy Zadań.',
          },
          {
            do: 'Na tablicy Zadań kliknij odnośnik spotkania na karcie zadania.',
            then: 'Otwiera się okno ze szczegółami spotkania, z przyciskami „Edytuj” i „Pokaż spotkanie w Kalendarzu”.',
          },
        ],
        expect: ['Zadania dodane w formularzu nowego spotkania zapisują się razem z nim.'],
      },
      {
        id: 'kalendarz-zgn-zarzad',
        kind: 'new',
        icon: 'users',
        title: 'Zarząd wspólnoty i pełnomocnicy ZGN — w Adresach i przy spotkaniu',
        summary:
          'Przy wspólnocie zapisujesz członków zarządu, a przy jednostce ZGN jej pełnomocników. W spotkaniu wybierasz jednostkę ZGN albo pełnomocnika, a zarząd wspólnoty dodaje się sam.',
        where: ['Adresy'],
        steps: [
          {
            do: 'W Adresy → Adresy wspólnot kliknij liczbę w kolumnie „Zarząd” przy wspólnocie.',
            then: 'Otwiera się okno zarządu: dodajesz osoby z imieniem, nazwiskiem i (opcjonalnie) adresem e-mail do zawiadomień.',
          },
          {
            do: 'W Adresy → Jednostki ZGN, przy jednostce kliknij „Dodaj pełnomocnika”.',
            then: 'Pełnomocnik pojawia się pod jednostką; on też może mieć e-mail do zawiadomień.',
          },
          {
            do: 'W formularzu spotkania wybierz wspólnotę.',
            then: 'Jej zarząd dodaje się do spotkania. Pojedyncze osoby usuniesz krzyżykiem i dodasz z listy; „Dodaj cały zarząd” przywraca wszystkich.',
          },
          {
            do: 'W polu „Jednostka ZGN / pełnomocnik” wybierz jednostkę albo konkretnego pełnomocnika.',
            then: 'Wybór widać na karcie spotkania w „Szczegółach”.',
          },
        ],
        expect: [
          'Osoby z zarządu z adresem e-mail i pełnomocnicy mogą być adresatami mailingu (patrz „Typy mailingu i domyślni adresaci”).',
          'Usunięcie osoby z zarządu albo pełnomocnika nie zmienia spotkań, do których już ją dodano — zostaje tam jej nazwisko.',
        ],
      },
      {
        id: 'kalendarz-klon-lista',
        kind: 'new',
        icon: 'copy',
        title: 'Klonowanie spotkań, widok listy i liczniki',
        summary:
          'Spotkanie sklonujesz jednym kliknięciem, cały miesiąc obejrzysz jako listę, a przy filtrach typów zobaczysz, ile spotkań przypada na miesiąc i rok.',
        where: ['Kalendarz'],
        steps: [
          {
            do: 'Na karcie spotkania kliknij ikonę dwóch kartek („Klonuj”).',
            then: 'Otwiera się nowe spotkanie wypełnione danymi tamtego — zmieniasz datę i zapisujesz.',
          },
          {
            do: 'Nad kalendarzem przełącz „Miesiąc” na „Lista”.',
            then: 'Widzisz wszystkie spotkania miesiąca dzień po dniu, z pełnymi kartami. Nagłówek dnia zostaje u góry podczas przewijania. Aplikacja pamięta wybrany widok.',
          },
          {
            do: 'Najedź myszką na filtr typu spotkania.',
            then: 'Pojawia się okienko: ile spotkań tego typu jest w miesiącu i w całym roku.',
          },
        ],
      },
      {
        id: 'mailing-typy',
        kind: 'new',
        icon: 'mail',
        title: 'Typy mailingu i domyślni adresaci',
        summary:
          'Nowa zakładka „Typy mailingu” w module Mailing. Definiujesz własne rodzaje korespondencji, przypisujesz do nich szablony i ustawiasz, do kogo domyślnie idzie mail.',
        details: [
          'Adresatami mogą być: Jednostka ZGN, Pełnomocnik ZGN, Osoby z zarządu (członkowie zarządu wspólnoty z adresem e-mail) i Własne adresy — w dowolnym połączeniu.',
          'Typ „Zawiadomienie o zebraniu” jest wbudowany: nie da się go usunąć ani zmienić jego nazwy, ale możesz zmienić jego opis i adresatów. Dotychczasowe „Zmiany zaliczek ZGN” to teraz zwykły typ — wszystkie istniejące szablony i historia zostają pod nim.',
        ],
        where: ['Mailing', 'Typy mailingu'],
        steps: [
          {
            do: 'Kliknij „Dodaj typ”.',
            then: 'Otwiera się okno z polami: Nazwa, Opis i Domyślni adresaci.',
          },
          {
            do: 'Zaznacz grupy adresatów, ewentualnie dopisz własne adresy e-mail, i zapisz.',
            then: 'Typ pojawia się na liście razem z podsumowaniem adresatów i liczbą szablonów.',
          },
          {
            do: 'Przejdź do Mailing → Szablony i przy szablonie wybierz jego typ.',
            then: 'Listę szablonów możesz filtrować po typie („Pokaż”).',
          },
        ],
        expect: [
          'Typu, który ma szablony, nie można usunąć — najpierw przenieś szablony do innego typu albo je usuń.',
        ],
      },
      {
        id: 'mailing-adresaci-wysylka',
        kind: 'improved',
        icon: 'users',
        title: 'Adresaci przy wysyłce',
        summary:
          'Na ekranie wysyłki jest nowa sekcja „Adresaci”: widzisz, na jakie adresy poleci mail do każdej wspólnoty, i możesz to zmienić tylko dla tej wysyłki.',
        where: ['Mailing', 'Wysyłka', 'Adresaci'],
        steps: [
          {
            do: 'Wybierz typ, szablon i wspólnoty jak dotąd.',
            then: 'Sekcja „Adresaci” pokazuje grupy z typu i konkretne adresy dla wybranej wspólnoty, np. „Mail trafi do: 3 adresatów”.',
          },
          {
            do: 'Odznacz adres, który ma pominąć, albo zmień grupy.',
            then: 'Pojawia się „Zmieniono dla tej wysyłki” i przycisk „Przywróć domyślnych z typu”.',
          },
        ],
        expect: [
          'Każda wspólnota dostaje jeden mail na wszystkie swoje adresy.',
          'Wspólnota, dla której nie ma żadnego adresata, jest oznaczona i blokuje wysyłkę — aplikacja wyjaśnia dlaczego (np. „Wspólnota nie ma przypisanej jednostki ZGN”).',
          'Historia mailingu pokazuje teraz wszystkich adresatów każdego maila.',
        ],
      },
      {
        id: 'mailing-edycja-w-podgladzie',
        kind: 'new',
        icon: 'edit',
        title: 'Edycja pisma w podglądzie',
        summary:
          'Podgląd wiadomości na ekranie wysyłki jest teraz edytowalny: piszesz i formatujesz tekst bezpośrednio w piśmie, a pola dynamiczne uzupełniasz kliknięciem.',
        where: ['Mailing', 'Wysyłka', 'Podgląd wiadomości'],
        steps: [
          {
            do: 'Kliknij w tekst pisma i popraw go; użyj przycisków formatowania nad pismem (pogrubienie, listy, wyrównanie, tabela).',
            then: 'Zmiana dotyczy tylko tej wysyłki — szablon zostaje bez zmian.',
          },
          {
            do: 'Kliknij pole w piśmie, np. datę oznaczoną pomarańczową ramką.',
            then: 'Otwiera się małe okienko: pole tekstowe, wybór daty albo godziny. Enter lub „Wstaw” — wartość od razu pojawia się w piśmie. Esc anuluje. Kliknij pole jeszcze raz, żeby zmienić wartość.',
          },
          {
            do: 'Kliknij „Zapisz jako szablon”, jeśli poprawiony tekst ma zostać na kolejne wysyłki.',
            then: 'Wybierasz „Nadpisz szablon „…”” albo „Zapisz jako nowy szablon”.',
          },
        ],
        expect: [
          'Pola uzupełniane automatycznie (Adres Wspólnoty, Data, pola ze spotkania) pokazują swoją wartość i nie dają się zmienić — po kliknięciu zobaczysz dlaczego.',
          'Dopóki w piśmie są puste pola, przycisk „Wyślij” jest zablokowany, a pod nim widać, co uzupełnić.',
        ],
      },
      {
        id: 'mailing-pola-z-kalendarza',
        kind: 'new',
        icon: 'calendar',
        title: 'Pola z kalendarza w szablonach',
        summary:
          'Cztery nowe pola wbudowane: „Data z kalendarza”, „Godzina z kalendarza”, „Adres wspólnoty z kalendarza” i „Adres zebrania” (lokalizacja zebrania: nazwa i adres).',
        where: ['Mailing', 'Szablony', 'Wstaw pole…'],
        steps: [
          {
            do: 'W treści szablonu kliknij wstawianie pola i wybierz jedno z pól „z kalendarza” albo „Adres zebrania”.',
            then: 'Pole pojawia się w tekście jako pigułka.',
          },
        ],
        expect: [
          'Gdy pismo powstaje ze spotkania w Kalendarzu, pola wypełniają się same danymi spotkania (data w formacie dd.mm.rrrr, godzina gg:mm).',
          'Bez spotkania (zwykła wysyłka albo zebranie niezależne) wpisujesz je ręcznie w podglądzie — data i godzina z wyborem w kalendarzyku.',
        ],
      },
      {
        id: 'ksiegowania-miesiac-wyciagu',
        kind: 'improved',
        icon: 'calendar',
        title: 'Plik księgowy liczy się w miesiącu, za który jest wyciąg',
        summary:
          'Wyciąg za wrzesień skonwertowany w październiku pojawia się na Pulpicie we wrześniu — tam, gdzie się go księguje — a nie w miesiącu konwersji.',
        details: [
          'Przy każdej konwersji aplikacja odczytuje okres z transakcji wyciągu i zapisuje miesiąc, za który jest wyciąg. Pulpit grupuje pliki księgowe właśnie po nim.',
          'Starsze konwersje aplikacja uzupełnia sama, gdy plik wyciągu jest jeszcze dostępny na tym komputerze. Pozostałe zostają w miesiącu, w którym je skonwertowano.',
        ],
        where: ['Pulpit', 'Księgowania'],
        expect: [
          'W październiku przełącz Pulpit na wrzesień — tam są pliki księgowe wyciągów wrześniowych i tam oznaczasz je „Zaksięguj w DOM”.',
        ],
      },
      {
        id: 'ksiegowania-niezalezne-od-historii',
        kind: 'fixed',
        icon: 'shield',
        title: 'Wyczyszczenie historii nie kasuje już stanu księgowań',
        summary:
          'Stan Pulpitu — wygenerowane pliki księgowe i oznaczenia „Zaksięgowane w DOM” — jest teraz zapisywany osobno od historii konwersji. „Wyczyść historię” usuwa już tylko sam dziennik.',
        details: [
          'Wcześniej oznaczenia DOM były zapisane w wierszach historii, więc „Konwerter → Historia → Wyczyść historię” kasowało razem z dziennikiem cały stan księgowań na Pulpicie.',
          'Teraz każda konwersja trafia do historii (dziennik) i do zapisu Pulpitu. Pulpit, ostrzeżenie „Ten plik był już przetworzony” i wyszukiwanie plików korzystają tylko z zapisu Pulpitu.',
        ],
        where: ['Konwerter', 'Historia', 'Wyczyść historię'],
        expect: [
          'Okno potwierdzenia mówi wprost, że usuwany jest tylko dziennik, a stan księgowań na Pulpicie zostaje bez zmian.',
          'Kopia zapasowa zawiera stan księgowań osobno („stan księgowań (Pulpit)” w podsumowaniu kopii).',
        ],
      },
      {
        id: 'ksiegowania-znajdz-pliki',
        kind: 'new',
        icon: 'search',
        title: 'Znajdź pliki księgowe — wyciągi i PDF-y same trafiają do wspólnot',
        summary:
          'Na Pulpicie (i w zakładce Konwerter → Księgowania) jeden przycisk przeszukuje folder z wyciągami i przypisuje pliki wybranego miesiąca do wspólnot: wyciągi do konwersji i ich PDF-y. Nie trzeba już szukać plików po folderach i przeciągać ich do Konwertera.',
        details: [
          'Wspólnotę i konto (eksploatacja, fundusz remontowy…) aplikacja rozpoznaje po numerze rachunku w pliku — tak samo jak po przeciągnięciu pliku do Konwertera. Bank rozpoznaje sama po formacie pliku. Miesiąc bierze z okresu wyciągu, a nie z daty pobrania pliku.',
          'Przeszukiwany jest cały folder razem z podfolderami, więc układ folderów (bank → miesiąc albo inny) może się zmieniać.',
          'PDF-y rozpoznaje po tekście (numer rachunku i „za okres”), bez AI i bez dodatkowych kosztów, i od razu zmienia ich nazwę na adres, typ konta i miesiąc, np. „Puławska_116_Eksploatacja_2026-08.pdf”. PDF za część miesiąca dostaje zakres dat, np. „…_2026-08-01_2026-08-15.pdf”.',
          'Skan możesz uruchamiać wiele razy. Gdy znajdzie nowszą wersję pliku, który jest już przypisany, a nie został jeszcze zaksięgowany w DOM, zapyta, czy zamienić obecny na nowszy. Sam niczego nie podmienia.',
        ],
        where: ['Ustawienia', 'Foldery'],
        steps: [
          {
            do: 'W Ustawieniach, w sekcji „Foldery”, przy polu „Folder nadrzędny przeszukiwany przez „Znajdź pliki księgowe”” kliknij „Zmień” i wskaż folder, w którym leżą wyciągi wszystkich banków.',
            then: 'Ścieżka zapisuje się tylko na tym komputerze — na każdym komputerze wskazujesz ją raz.',
          },
          {
            do: 'Na Pulpicie wybierz miesiąc w bannerze i kliknij „Znajdź pliki księgowe”.',
            then: 'Otwiera się okno ze stanem przeszukiwania: najpierw liczba znalezionych plików, potem postęp odczytu.',
          },
          {
            do: 'Jeśli pojawi się „Znaleziono nowsze pliki”, przy każdym wybierz „Zamień na nowszy” albo „Zostaw obecny” i kliknij „Zastosuj”.',
            then: 'Przy pliku, który jest już skonwertowany, okno ostrzega, że po zamianie jego plik księgowy przestanie być aktualny. Przy „Zostaw obecny” ten sam plik nie wróci przy następnym skanie.',
          },
          {
            do: 'Przeczytaj „Wynik skanowania” i kliknij „Gotowe”.',
            then: 'Raport pokazuje przypisane pliki, błędy (plik wspólnoty, którego nie da się odczytać) oraz „Nierozpoznane” z powodem przy każdym pliku. Przy każdym pliku jest „Podgląd” (PDF) albo „Otwórz plik” (wyciąg) i ikona folderu „Pokaż w folderze”, a w stopce okna „Otwórz folder” otwiera cały folder z wyciągami.',
          },
          {
            do: 'Kliknij kafelek „Gotowe do zaksięgowania”, a przy wspólnocie przycisk „Konwertuj”.',
            then: 'Nad Pulpitem otwiera się okno konwersji z wyciągami tej wspólnoty — wspólnota, bank, typ konta i PDF są już ustawione. Konwertujesz jak w Konwerterze; po rozwiązaniu konfliktów wracasz do listy plików w tym samym oknie, a po jego zamknięciu — na Pulpit.',
          },
          {
            do: 'Żeby skonwertować kilka wspólnot naraz, zaznacz pole wyboru na początku ich wierszy, a potem kliknij „Konwertuj zaznaczone” na pasku u dołu okna.',
            then: 'W jednym oknie otwierają się wyciągi wszystkich zaznaczonych wspólnot. Szczegóły zaznaczania — w „Pulpit: zaznaczanie wielu wspólnot”.',
          },
          {
            do: 'Żeby skonwertować tylko jeden wyciąg, rozwiń wspólnotę i w sekcji „Pliki z folderu” kliknij „Konwertuj” przy tym wyciągu.',
            then: 'Okno konwersji otwiera się z tym jednym plikiem.',
          },
        ],
        expect: [
          'Nowe kafelki na Pulpicie: „Gotowe do zaksięgowania” (wyciąg czeka na konwersję), „Brak plików” (nie znaleziono jeszcze wyciągu) i „Bez PDF” (wyciąg nie ma PDF-a).',
          'Plik wspólnoty w złym formacie albo uszkodzony trafia do kafelka „Błędy”, z opisem, co jest nie tak.',
          'Po rozwinięciu wspólnoty sekcja „Pliki z folderu” pokazuje każdy wyciąg z okresem, PDF-em i stanem: „Czeka na konwersję”, „Skonwertowany” albo „W DOM”. Plik przypisany przez pomyłkę odepniesz w menu „⋯” przy wyciągu („Odepnij”), a PDF bez wyciągu — przyciskiem „Odepnij”. Plik zostaje w folderze.',
          'Wyciąg skonwertowany wcześniej przez zwykłe przeciągnięcie do Konwertera też liczy się jako skonwertowany.',
          'PDF dołącza się też do pliku księgowego, który już istnieje — także gdy wyciąg był skonwertowany z innego folderu. Widać go przy pliku księgowym po rozwinięciu wspólnoty.',
          'Gdy wspólnota ma dwa konta tego samego typu, nazwa PDF-a zawiera końcówkę numeru konta, np. „Modzelewskiego_52_Eksploatacja_4963_2026-09.pdf”.',
          'Paczki PKO BP z dziennymi raportami („Raporty_MT940_….zip”) są rozpoznawane jak wyciąg miesięczny i konwertowane jak w Konwerterze — bankiem PKO BP (MT940).',
        ],
        note: {
          type: 'tip',
          text: 'PDF bez warstwy tekstowej (skan) albo plik, w którym nie da się jednoznacznie ustalić konta lub okresu, trafia do „Nierozpoznanych” — aplikacja niczego nie zgaduje. Taki plik dołączysz ręcznie w Konwerterze, przyciskiem „Dodaj PDF” przy wyciągu.',
        },
      },
      {
        id: 'pulpit-zaznaczanie',
        kind: 'improved',
        icon: 'check-circle',
        title: 'Pulpit: zaznaczanie wielu wspólnot',
        summary:
          'Nad listą wspólnot jest „Zaznacz wszystkie do konwersji”, a Shift + klik zaznacza cały zakres. Pasek „Konwertuj zaznaczone” unosi się u dołu okna — tam, gdzie kończysz zaznaczanie.',
        where: ['Pulpit', 'Księgowania'],
        steps: [
          {
            do: 'Kliknij „Zaznacz wszystkie do konwersji” nad listą.',
            then: 'Zaznaczają się wszystkie wspólnoty widoczne na liście, które mają wyciąg do konwersji — z uwzględnieniem wybranego kafelka i wyszukiwania. Drugie kliknięcie („Odznacz wszystkie”) czyści zaznaczenie.',
          },
          {
            do: 'Zaznacz jedną wspólnotę, przytrzymaj Shift i zaznacz inną, niżej.',
            then: 'Zaznaczają się też wszystkie wspólnoty pomiędzy nimi.',
          },
          {
            do: 'Kliknij „Konwertuj zaznaczone” na pasku u dołu.',
            then: 'Otwiera się okno konwersji z wyciągami wszystkich zaznaczonych wspólnot.',
          },
        ],
        expect: [
          'Wiersz wspólnoty rozwijasz kliknięciem w dowolne miejsce — strzałka zniknęła, żeby zrobić miejsce.',
          'W sekcji „Pliki z folderu” stan pliku („Czeka na konwersję”, „PDF bez wyciągu”…) stoi przy samym pliku, a z prawej są tylko przyciski.',
        ],
      },
      {
        id: 'pulpit-oznacz-bez-konwersji',
        kind: 'new',
        icon: 'check-circle',
        title: 'Oznacz wyciąg jako zaksięgowany — bez konwersji',
        summary:
          'Gdy wyciąg trafił do DOM inną drogą (np. został wpisany ręcznie), oznaczysz go na Pulpicie jako zaksięgowany, bez konwertowania. To rozwiązanie awaryjne — aplikacja nie tworzy wtedy pliku księgowego.',
        where: ['Pulpit', 'wiersz wspólnoty', 'Pliki z folderu'],
        steps: [
          {
            do: 'Rozwiń wspólnotę i przy wyciągu w „Pliki z folderu” kliknij „⋯”.',
            then: 'Menu ma pozycje „Oznacz jako zaksięgowane” i „Odepnij”.',
          },
          {
            do: 'Wybierz „Oznacz jako zaksięgowane” i potwierdź.',
            then: 'Wyciąg ma stan „W DOM · bez konwersji”, a wspólnota liczy go jako zaksięgowany. Na liście plików widać „bez pliku księgowego”.',
          },
          {
            do: 'Żeby to cofnąć, kliknij „Cofnij” przy tym pliku (albo „⋯” → „Cofnij oznaczenie”).',
            then: 'Wyciąg znów czeka na konwersję.',
          },
        ],
        expect: [
          'Oznaczenie jest zapisane razem ze stanem księgowań (nie w historii), więc „Wyczyść historię” go nie usunie. Jest też w kopii zapasowej.',
          'Zbiorcze „Cofnij wszystko” przy wspólnocie nie rusza takich oznaczeń — cofasz je pojedynczo.',
        ],
      },
      {
        id: 'pulpit-kolejnosc-filtrow',
        kind: 'new',
        icon: 'grip',
        title: 'Własna kolejność kafelków na Pulpicie',
        summary:
          'Kafelki filtrów Księgowań ułożysz po swojemu. Domyślnie: Wszystkie, Niezaksięgowane, Gotowe do zaksięgowania, Oczekujące na DOM, Oznaczone w DOM, Brak plików, Bez PDF, Błędy.',
        where: ['Ustawienia', 'Wygląd i działanie', 'Kolejność filtrów'],
        steps: [
          {
            do: 'Kliknij „Zmień kolejność filtrów”.',
            then: 'Otwiera się okno z listą kafelków.',
          },
          {
            do: 'Przeciągnij kafelki albo przesuń je strzałkami i kliknij „Zapisz kolejność”.',
            then: 'Pulpit od razu pokazuje kafelki w nowej kolejności. „Przywróć domyślną” wraca do kolejności fabrycznej.',
          },
        ],
        expect: ['Kolejność zapisuje się na tym komputerze i jest w kopii zapasowej ustawień.'],
      },
      {
        id: 'ksiegowania-po-zawartosci',
        kind: 'improved',
        icon: 'file-check',
        title: 'Wyciąg rozpoznany jako skonwertowany także po zmianie nazwy',
        summary:
          'Aplikacja łączy wyciąg z folderu z jego konwersją po zawartości pliku, a nie tylko po nazwie. Wyciąg przeniesiony albo przemianowany po konwersji nie pokazuje się już jako „Czeka na konwersję”.',
        details: [
          'Przy każdej konwersji zapisuje się odcisk zawartości pliku. Starsze konwersje aplikacja uzupełnia sama, gdy plik jest jeszcze tam, gdzie go skonwertowano.',
        ],
        where: ['Pulpit', 'wiersz wspólnoty', 'Pliki z folderu'],
      },
      {
        id: 'konwerter-karty-plikow',
        kind: 'improved',
        icon: 'file-text',
        title: 'Konwerter: każdy plik na własnej karcie',
        summary:
          'Lista plików w Konwerterze (i w oknie konwersji z Pulpitu) to teraz karty: nazwa, stan i przycisk w jednej linii, a pod nimi Bank, Adres, Typ konta i PDF wyciągu — podpisane i obok siebie.',
        where: ['Konwerter'],
        steps: [
          {
            do: 'Wybierz bank i dodaj pliki.',
            then: 'Każdy plik ma kartę z polami do uzupełnienia. Pole na pliki zmienia się w wąski pasek, żeby lista była od razu widoczna.',
          },
          {
            do: 'Kliknij „Konwertuj” na karcie albo „Konwertuj wszystkie” na dole.',
            then: 'Po konwersji karta pokazuje, z czym plik został skonwertowany (bank, adres, typ konta, PDF, liczba transakcji), oraz przyciski „Podgląd” i „Księgowość”. „Konwertuj ponownie” i „Usuń z listy” są pod „⋯”.',
          },
        ],
        expect: [
          'Błąd konwersji widać na karcie w czerwonej ramce, z przyciskiem „Kopiuj”, i przyciskiem „Spróbuj ponownie” w nagłówku.',
          'Ekran wyboru banku nie ma już ilustracji świnki-skarbonki.',
        ],
      },
      {
        id: 'konwersja-anuluj',
        kind: 'new',
        icon: 'x',
        title: 'Anulowanie konwersji',
        summary:
          'Trwającą konwersję możesz przerwać przyciskiem „Anuluj” na karcie pliku, obok paska postępu.',
        where: ['Konwerter', 'karta pliku'],
        steps: [
          {
            do: 'Podczas konwersji kliknij „Anuluj” w nagłówku karty pliku.',
            then: 'Przycisk zmienia się na „Anulowanie…”, a po chwili plik wraca do stanu „Oczekuje” i pojawia się komunikat „Konwersja anulowana”.',
          },
        ],
        expect: [
          'Anulowana konwersja niczego nie zapisuje: nie powstaje plik księgowy, nic nie trafia do historii ani na Pulpit.',
          'Przy „Konwertuj wszystkie” anulowanie zatrzymuje całą kolejkę — pozostałe pliki czekają na ponowne uruchomienie.',
          'Aplikacja nie wysyła już kolejnych zapytań do AI, więc anulowanie oszczędza też koszt.',
        ],
      },
      {
        id: 'akceptacja-otworz-pdf',
        kind: 'improved',
        icon: 'file-text',
        title: 'Otwórz PDF wyciągu na ekranie akceptacji',
        summary:
          'Gdy do wyciągu jest podpięty PDF, w nagłówku ekranu akceptacji transakcji jest przycisk „Otwórz PDF” — otwiera cały plik w programie do PDF.',
        where: ['Konwerter', 'Akceptacja transakcji'],
        expect: [
          'Wyszukiwanie transakcji w PDF-ie przy każdej karcie działa jak dotąd.',
          'Ramka „Wybierz lokal” nie nachodzi już na dane transakcji nad nią.',
        ],
      },
      {
        id: 'zadania-karta',
        kind: 'improved',
        icon: 'edit',
        title: 'Zadania: szybsza zmiana tytułu i porządek na karcie',
        summary:
          'Tytuł zadania zmieniasz jednym kliknięciem bezpośrednio na karcie, a opis stoi zaraz pod tytułem.',
        where: ['Zadania'],
        steps: [
          {
            do: 'Kliknij tytuł zadania na tablicy.',
            then: 'Tytuł zamienia się w pole. Enter albo kliknięcie obok zapisuje, Esc anuluje. Kliknięcie w resztę karty dalej otwiera podgląd.',
          },
        ],
        expect: ['„Dodaj notatkę” to teraz mały plus obok nagłówka „Przypięte notatki”.'],
      },
      {
        id: 'powiadomienia-lista',
        kind: 'new',
        icon: 'bell',
        title: 'Lista powiadomień pod dzwonkiem',
        summary:
          'Obok powitania w menu bocznym jest dzwonek z liczbą nieprzeczytanych powiadomień. Powiadomienie, które przegapiłeś na pulpicie komputera, przeczytasz i otworzysz tutaj.',
        where: ['menu boczne', 'dzwonek obok powitania'],
        steps: [
          {
            do: 'Kliknij dzwonek.',
            then: 'Otwiera się lista ostatnich powiadomień, od najnowszego.',
          },
          {
            do: 'Kliknij powiadomienie.',
            then: 'Aplikacja przechodzi tam, dokąd prowadzi (zadanie, spotkanie, Pulpit), i oznacza je jako przeczytane.',
          },
        ],
        expect: [
          'U góry listy są „Oznacz wszystkie jako przeczytane” i „Usuń wszystkie”.',
          'Lista jest zapisana na tym komputerze i obejmuje do 100 ostatnich powiadomień.',
        ],
      },
      {
        id: 'menu-kolejnosc',
        kind: 'new',
        icon: 'menu',
        title: 'Własna kolejność menu',
        summary: 'Pozycje menu bocznego ułożysz po swojemu i podzielisz separatorami na sekcje.',
        where: ['Ustawienia', 'Wygląd i działanie', 'Kolejność menu'],
        steps: [
          {
            do: 'Kliknij „Zmień kolejność menu”.',
            then: 'Otwiera się okno z pozycjami menu.',
          },
          {
            do: 'Przeciągnij pozycje albo użyj strzałek; „Dodaj separator” dodaje linię między sekcjami. Kliknij „Zapisz kolejność”.',
            then: 'Menu od razu ma nowy układ. „Przywróć domyślną” wraca do kolejności fabrycznej. „Wyloguj” zawsze zostaje na dole.',
          },
        ],
      },
    ],
  },
  {
    version: '8.0.0',
    date: '2026-10-02',
    title:
      'Zadania z komentarzami, priorytetami, filtrami i notatkami; powiadomienia pod Twoją kontrolą',
    tagline:
      'Tablica zadań dostała komentarze z oznaczaniem osób (@), priorytety, filtry po terminie i priorytecie, zmianę kolejności kart przeciąganiem oraz przypięte notatki. W Ustawieniach jest teraz lista powiadomień — część możesz włączać i wyłączać — a powiadomienia nie znikają, dopóki ich nie zamkniesz. Razem z tym wydaniem dochodzi wszystko z poprzedniej wersji: wspólna tablica zadań, priorytety i uwagi w Księgowaniach, nowy Pulpit, praca w tle i kopia zapasowa co 4 godziny.',
    stats: [
      { value: '14', label: 'nowych funkcji' },
      { value: '3', label: 'ulepszenia' },
      { value: '1', label: 'poprawka' },
    ],
    highlights: [
      {
        id: 'zadania-tablica',
        kind: 'new',
        icon: 'clipboard',
        title: 'Zadania — wspólna tablica zespołu',
        summary:
          'Nowa pozycja „Zadania” w menu, zaraz pod Kalendarzem: prosta tablica z kolumnami „Do zrobienia”, „W toku” i „Gotowe”, wspólna dla wszystkich osób z dostępem do aplikacji.',
        details: [
          'Każde zadanie ma tytuł, opis, osobę, termin, priorytet i załączniki. Osoby pochodzą z tej samej listy kont co uczestnicy spotkań w Kalendarzu — nie trzeba ich nigdzie dopisywać.',
          'Pasek z lewej krawędzi karty pokazuje status: szary — do zrobienia, niebieski — w toku, zielony — gotowe.',
        ],
        where: ['Zadania'],
        steps: [
          {
            do: 'Kliknij „Dodaj zadanie” (albo „+” w nagłówku kolumny, do której ma trafić).',
            then: 'Otwiera się okno z polami: Tytuł, Opis, Przypisane do, Termin, Status i Załączniki.',
          },
          {
            do: 'Wpisz tytuł (jest wymagany), wybierz osobę z listy i ewentualnie termin, po czym kliknij „Dodaj”.',
            then: 'Karta pojawia się w wybranej kolumnie. Lista osób ma wyszukiwarkę: po wejściu na pole klawiszem Tab wystarczy zacząć pisać, żeby ją przefiltrować.',
          },
          {
            do: 'Przeciągnij kartę do innej kolumny albo użyj strzałek na karcie.',
            then: 'Status zmienia się od razu i jest widoczny dla całego zespołu.',
          },
          {
            do: 'Kliknij imię osoby na karcie, żeby przypisać zadanie komuś innemu.',
            then: 'Otwiera się lista z wyszukiwaniem. Wybór osoby zapisuje przypisanie od razu, bez otwierania okna edycji.',
          },
          {
            do: 'Kliknij datę w prawym górnym rogu karty, żeby zmienić termin (na karcie bez terminu najedź na nią myszą i kliknij „Dodaj termin”).',
            then: 'Otwiera się wybór daty; wybrana data zapisuje się od razu, a „Wyczyść” w wyborniku usuwa termin.',
          },
          {
            do: 'Użyj filtrów nad tablicą (opis w „Filtry zadań”).',
            then: 'Tablica pokazuje tylko pasujące karty.',
          },
        ],
        expect: [
          'Termin po dacie wyróżnia się na karcie na czerwono (najedź na niego, żeby zobaczyć „Po terminie”), a termin na dziś ma napis „Dziś”. Zadanie w kolumnie „Gotowe” nigdy nie liczy się jako przeterminowane.',
          'Osoba na karcie ma własny kolor — patrz „Kolory osób”.',
        ],
      },
      {
        id: 'zadania-komentarze',
        kind: 'new',
        icon: 'message-square',
        title: 'Komentarze do zadań z oznaczaniem osób',
        summary:
          'Pod każdym zadaniem można prowadzić rozmowę: pisać komentarze i oznaczać koleżanki i kolegów znakiem @. Ostatni komentarz widać od razu na karcie.',
        details: [
          'Oznaczona osoba, a także osoba przypisana do zadania, dostaje powiadomienie na komputerze — patrz „Powiadomienia w Ustawieniach”.',
          'Na karcie zadania, pod opisem, widać ostatni komentarz (do dwóch linii) i liczbę wszystkich komentarzy. Ikona dymka w dolnym rzędzie karty jest zawsze — także wtedy, gdy komentarzy jeszcze nie ma.',
        ],
        where: ['Zadania', 'karta zadania', 'ikona dymka „Dodaj komentarz”'],
        steps: [
          {
            do: 'Kliknij ikonę dymka na karcie.',
            then: 'Otwiera się okno „Komentarze” z listą rozmowy i polem do pisania, z kursorem od razu w polu.',
          },
          {
            do: 'Napisz komentarz. Żeby kogoś oznaczyć, wpisz @ i zacznij pisać imię lub nazwisko, a potem wybierz osobę z listy (strzałki i Enter albo klik).',
            then: 'Osoba pojawia się w tekście jako kolorowa „pigułka”, w tym samym stylu co pola dynamiczne w Mailingu. Backspace usuwa całą pigułkę naraz.',
          },
          {
            do: 'Kliknij „Dodaj komentarz” albo naciśnij Ctrl+Enter (na macOS Cmd+Enter).',
            then: 'Komentarz trafia na listę z Twoim kolorem, godziną i datą. Zwykły Enter robi nową linię.',
          },
          {
            do: 'Kliknij pasek z ostatnim komentarzem na karcie.',
            then: 'Otwiera się to samo okno z całą rozmową.',
          },
        ],
        expect: [
          'Komentarz usuniesz ikoną kosza przy nim (po potwierdzeniu), ale tylko własny. Komentarzy nie da się edytować. Komentarz może mieć do 2000 znaków.',
          'Otwarta rozmowa odświeża się sama co pół minuty, więc odpowiedź kolegi pojawia się bez zamykania okna.',
          'Rozmowę widać też w oknie edycji zadania, pod załącznikami. Przy nowym, jeszcze niezapisanym zadaniu komentarzy dodać się nie da.',
        ],
        note: {
          type: 'tip',
          text: 'Kopia zapasowa zawiera komentarze. Usunięcie zadania usuwa też jego komentarze.',
        },
      },
      {
        id: 'zadania-priorytet',
        kind: 'new',
        icon: 'flag',
        title: 'Priorytet zadania: wysoki, zwykły, niski',
        summary:
          'Każde zadanie ma priorytet. Domyślnie „Zwykły”; „Wysoki” i „Niski” widać na karcie jako plakietkę pod datą.',
        where: ['Zadania', 'karta zadania', 'plakietka priorytetu'],
        steps: [
          {
            do: 'Kliknij plakietkę priorytetu pod datą na karcie.',
            then: 'Otwiera się małe menu z trzema opcjami: Wysoki, Zwykły, Niski.',
          },
          {
            do: 'Wybierz priorytet.',
            then: 'Zmiana zapisuje się od razu, bez otwierania okna edycji — tak samo jak zmiana osoby albo terminu.',
          },
        ],
        expect: [
          'Priorytet ustawisz też w oknie zadania, w polu „Priorytet”. Nowe zadania i wszystkie dotychczasowe mają „Zwykły”.',
          'Zadanie o wysokim priorytecie ma delikatną czerwoną obwódkę, a plakietka daty i plakietka priorytetu mają zawsze ten sam rozmiar.',
          'Zmiana priorytetu przez kogoś innego jest zmianą zadania, więc osoba przypisana dostanie powiadomienie „Zadanie zostało zmienione”.',
        ],
      },
      {
        id: 'zadania-filtry',
        kind: 'new',
        icon: 'search',
        title: 'Filtry zadań: kto, termin, priorytet',
        summary:
          'Nad tablicą są trzy grupy filtrów — Kto, Termin i Priorytet — które łączą się ze sobą, np. „moje, na dziś, wysoki priorytet”.',
        where: ['Zadania', 'panel filtrów nad tablicą'],
        steps: [
          {
            do: 'W grupie „Kto” wybierz „Wszystkie”, „Przypisane do mnie”, „Nieprzypisane” albo konkretną osobę z listy.',
            then: 'Tablica pokazuje tylko karty tej osoby.',
          },
          {
            do: 'W grupie „Termin” kliknij „Przeterminowane”, „Na dziś”, „Przyszłe” albo „Bez terminu”.',
            then: 'Tablica zawęża się do kart z takim terminem. Ponowne kliknięcie aktywnego filtru wyłącza go.',
          },
          {
            do: 'W grupie „Priorytet” kliknij „Wysoki”, „Zwykły” albo „Niski”.',
            then: 'Tablica pokazuje tylko karty o tym priorytecie.',
          },
          {
            do: 'Kliknij „Wyczyść filtry”.',
            then: 'Wszystkie trzy grupy wracają do „Wszystkie”.',
          },
        ],
        expect: [
          'Przy filtrach terminu i priorytetu jest liczba kart: pokazuje, ile kart zobaczysz po kliknięciu, przy aktualnych wyborach w pozostałych grupach. Opcja z zerem jest przygaszona, ale nadal działa.',
          'Gdy jakikolwiek filtr jest włączony, panel pisze „Pokazano X z Y”.',
          'Zadania w kolumnie „Gotowe” nigdy nie są „przeterminowane”, „na dziś” ani „przyszłe” — tak samo jak na Pulpicie, dlatego liczby na kafelkach Pulpitu i na tablicy się zgadzają.',
        ],
      },
      {
        id: 'zadania-kolejnosc',
        kind: 'new',
        icon: 'grip',
        title: 'Zmiana kolejności kart przeciąganiem',
        summary:
          'Kartę można przeciągnąć w inne miejsce kolumny albo do innej kolumny — dokładnie tam, gdzie ma stać. Kolejność widzi cały zespół.',
        where: ['Zadania', 'karta zadania'],
        steps: [
          {
            do: 'Złap kartę i przeciągnij ją nad inną kartą.',
            then: 'Niebieska linia między kartami pokazuje, gdzie karta wyląduje: górna połowa karty oznacza „przed nią”, dolna — „po niej”.',
          },
          {
            do: 'Puść kartę.',
            then: 'Karta staje w wybranym miejscu, a kolejność zapisuje się dla wszystkich. Puszczenie na pustym miejscu kolumny stawia kartę na końcu.',
          },
        ],
        expect: [
          'Strzałki na karcie i zmiana statusu w oknie zadania wstawiają kartę na górę nowej kolumny.',
          'Nowe zadanie trafia na górę kolumny. Przy włączonym filtrze ukryte karty zachowują swoje miejsce między widocznymi.',
          'Samo przestawienie kart nie jest zmianą zadania, więc nie wysyła powiadomień. Zmiana kolumny — wysyła.',
        ],
      },
      {
        id: 'zadania-notatki',
        kind: 'new',
        icon: 'pin',
        title: 'Przypięte notatki w Zadaniach',
        summary:
          'Pod filtrami można przypiąć notatki widoczne dla całego zespołu — uwagi do całej tablicy, a nie do jednego zadania.',
        where: ['Zadania', 'Przypięte notatki'],
        steps: [
          {
            do: 'Kliknij „Dodaj notatkę”, wpisz treść i kliknij „Przypnij” (albo Ctrl+Enter).',
            then: 'Notatka pojawia się pod filtrami jako bursztynowa karteczka, z Twoim kolorem, nazwiskiem oraz datą i godziną pod tekstem.',
          },
          {
            do: 'Kliknij ołówek przy swojej notatce, żeby ją poprawić, albo kosz, żeby ją usunąć.',
            then: 'Edycja zamienia karteczkę w pole z tekstem (Zapisz / Anuluj); usunięcie pyta o potwierdzenie.',
          },
          {
            do: 'Kliknij nagłówek „Przypięte notatki”.',
            then: 'Lista notatek zwija się lub rozwija; aplikacja pamięta to na tym komputerze.',
          },
        ],
        expect: [
          'Notatek może być dowolnie wiele (każda do 1000 znaków). Przypiąć może każdy, ale edytować i usuwać można tylko swoje.',
          'Notatki dodane przez innych pojawiają się po wejściu w widok albo po najwyżej minucie. Nie ma powiadomień o nowej notatce.',
          'Notatki są w kopii zapasowej.',
        ],
      },
      {
        id: 'zadania-zalaczniki',
        kind: 'new',
        icon: 'paperclip',
        title: 'Załączniki do zadań',
        summary:
          'Do zadania można dołączyć plik w dowolnym formacie, do 5 MB. Plik jest wspólny dla zespołu — każdy może go pobrać z karty.',
        where: ['Zadania', 'Dodaj zadanie (albo edycja karty)', 'Załączniki'],
        steps: [
          {
            do: 'W oknie zadania kliknij „Dodaj załącznik” i wybierz plik z dysku.',
            then: 'Podczas wysyłania widać wskaźnik „Wysyłanie pliku…”, a przycisk zapisu czeka na jego koniec. Gotowy plik pojawia się na liście z nazwą i rozmiarem.',
          },
          {
            do: 'Kliknij „Dodaj” (lub „Zapisz”), żeby zapisać zadanie z załącznikiem.',
            then: 'Na karcie widać plik jako przycisk z nazwą i rozmiarem.',
          },
          {
            do: 'Kliknij nazwę pliku na karcie.',
            then: 'Otwiera się okno „Zapisz jako”; po wskazaniu miejsca plik zostaje pobrany i pojawia się komunikat „Zapisano plik.”.',
          },
        ],
        expect: [
          'Plik większy niż 5 MB zostanie odrzucony z komunikatem. Jeśli zamkniesz okno bez zapisu, wysłane w nim pliki są usuwane; plik usunięty z karty znika z serwera po zapisie.',
          'Karta pokazuje do trzech plików, dalsze są pod „+ N więcej” (kliknij, żeby otworzyć edycję).',
        ],
        note: {
          type: 'warning',
          text: 'Kopia zapasowa zawiera opisy załączników (nazwy i rozmiary), ale nie same pliki — leżą w chmurze i nie ma ich w pliku kopii.',
        },
      },
      {
        id: 'zadania-powiadomienia',
        kind: 'new',
        icon: 'alert-circle',
        title: 'Powiadomienia na komputerze o zadaniach',
        summary:
          'Dostajesz systemowe powiadomienie (Windows lub macOS), jeśli ktoś przypisze Ci zadanie, zmieni zadanie przypisane do Ciebie albo minie termin Twojego zadania. Działa także po zamknięciu okna — patrz „Aplikacja działa w tle”.',
        details: [
          'Aplikacja sprawdza zadania przypisane do Ciebie mniej więcej raz na minutę. Powiadamia tylko o tym, co dotyczy Ciebie, i nigdy o zmianach, które sam wprowadziłeś.',
          'Powiadomienie o przeterminowaniu przychodzi raz dla danego terminu. Jeśli przesuniesz termin na późniejszy i on też minie, dostaniesz kolejne.',
          'Dostajesz też powiadomienie, gdy ktoś oznaczy Cię (@) w komentarzu do dowolnego zadania albo skomentuje zadanie przypisane do Ciebie — nawet bez oznaczania. Gdy komentarz robi jedno i drugie, powiadomienie jest jedno.',
        ],
        where: ['powiadomienie systemowe → kliknięcie'],
        steps: [
          {
            do: 'Kliknij powiadomienie.',
            then: 'Okno aplikacji wysuwa się na wierzch i otwiera się widok „Zadania”, a przy powiadomieniu o konkretnym zadaniu — od razu to zadanie.',
          },
        ],
        expect: [
          'Gdy zdarzy się kilka rzeczy naraz (np. po dłuższej nieobecności), dostajesz jedno zbiorcze powiadomienie zamiast kilku.',
          'Pierwsze uruchomienie po tej aktualizacji tylko zapamiętuje Twoje obecne zadania — nie dostaniesz powiadomień o tym, co już było na tablicy.',
        ],
        note: {
          type: 'tip',
          text: 'Powiadomienia działają, dopóki aplikacja jest uruchomiona (także ukryta w zasobniku). Gdy wyłączysz ją całkiem, zmiany z tego czasu zgłosi pierwsze sprawdzenie po jej starcie. Jeśli powiadomienia się nie pokazują, sprawdź ustawienia powiadomień systemu dla FileFunky i tryb „Nie przeszkadzać”.',
        },
      },
      {
        id: 'ustawienia-powiadomienia',
        kind: 'new',
        icon: 'info',
        title: 'Powiadomienia w Ustawieniach i trzy nowe z Księgowań',
        summary:
          'W Ustawieniach jest lista wszystkich powiadomień. Te, które aplikacja pokazywała dotąd, są zawsze włączone. Trzy nowe, z Księgowań, są domyślnie wyłączone — włączasz te, które chcesz dostawać.',
        details: [
          'Ustawienia powiadomień są przypisane do Twojego konta, nie do komputera: po zalogowaniu na innym komputerze masz te same przełączniki.',
          'Powiadomienie, które jest wyłączone, nie „odtworzy się” po włączeniu — dostaniesz tylko to, co stanie się od tej chwili.',
        ],
        where: ['Ustawienia', 'Powiadomienia'],
        steps: [
          {
            do: 'Otwórz Ustawienia i przewiń do karty „Powiadomienia”.',
            then: 'Widać dwie grupy: „Zadania” (pięć powiadomień z etykietą „Zawsze włączone” i zablokowanym przełącznikiem) oraz „Księgowania” (trzy przełączniki do włączenia).',
          },
          {
            do: 'W grupie „Księgowania” włącz wybrane powiadomienia.',
            then: 'Dostajesz powiadomienie, gdy ktoś inny: oznaczy wspólnotę jako priorytet, doda lub zmieni notatkę w priorytecie albo doda zwykłą notatkę (uwagę) do wspólnoty.',
          },
          {
            do: 'Kliknij takie powiadomienie.',
            then: 'Okno aplikacji wraca na wierzch i otwiera się Pulpit z Księgowaniami.',
          },
        ],
        expect: [
          'Własne działania nigdy nie powiadamiają Ciebie. Wyczyszczenie notatki w priorytecie nie jest powiadomieniem.',
          'Powiadomienia z komputera nie znikają same: zostają na ekranie, dopóki ich nie zamkniesz lub nie klikniesz.',
        ],
        note: {
          type: 'warning',
          text: 'Na macOS to, czy powiadomienie zostaje na ekranie, zależy od ustawienia systemu: wybierz styl „Alerty” w Ustawienia systemowe → Powiadomienia → FileFunky. Domyślny styl „Banery” znika po kilku sekundach i aplikacja nie może tego zmienić. Na Windowsie powiadomienia zostają bez dodatkowych ustawień.',
        },
      },
      {
        id: 'praca-w-tle',
        kind: 'new',
        icon: 'zap',
        title: 'Aplikacja działa w tle i uruchamia się z komputerem',
        summary:
          'Zamknięcie okna (X) nie wyłącza już FileFunky — okno chowa się, a aplikacja działa dalej przy zegarze (Windows) lub na pasku menu (macOS). Dzięki temu powiadomienia o zadaniach przychodzą, nawet gdy okna nie widać.',
        details: [
          'Aplikacja uruchamia się też razem z komputerem — od razu w tle, bez otwierania okna — więc powiadomienia działają po każdym włączeniu komputera, bez ręcznego startu.',
          'Pierwszy raz, gdy zamkniesz okno, pojawi się jednorazowe powiadomienie, że aplikacja została w tle.',
        ],
        where: ['ikona FileFunky przy zegarze (Windows) / na pasku menu (macOS)'],
        steps: [
          {
            do: 'Kliknij ikonę FileFunky (na Windowsie wystarczy zwykłe kliknięcie; na macOS otwiera się menu), albo kliknij powiadomienie o zadaniu.',
            then: 'Okno aplikacji wraca na wierzch.',
          },
          {
            do: 'Żeby naprawdę zamknąć aplikację, kliknij ikonę prawym przyciskiem i wybierz „Zamknij FileFunky”.',
            then: 'Aplikacja robi kopię zapasową danych i kończy działanie.',
          },
        ],
        expect: [
          'Kopia zapasowa „przy wyjściu” jest teraz robiona przy prawdziwym zamknięciu (z menu ikony, przy wyłączaniu komputera i przy instalacji aktualizacji), a nie przy każdym zamknięciu okna. Poza tym aplikacja robi kopie sama co 4 godziny — patrz „Kopia zapasowa co 4 godziny”.',
          'Drugie uruchomienie aplikacji (np. kliknięcie jej skrótu, gdy działa w tle) nie otwiera drugiej kopii, tylko przywraca okno.',
          'Aplikacja w tle zajmuje niewielką ilość pamięci i sprawdza zadania mniej więcej raz na minutę.',
        ],
        note: {
          type: 'tip',
          text: 'Uruchamianie z komputerem jest zawsze włączone, a aplikacja ustawia je przy każdym starcie. Jeśli chcesz je wyłączyć, zrobisz to w systemowej liście programów startowych (na Windowsie: Menedżer zadań → Autostart; na macOS: Ustawienia systemowe → Ogólne → Elementy logowania) — przy następnym ręcznym uruchomieniu aplikacja włączy je ponownie.',
        },
      },
      {
        id: 'pulpit-moje-zadania',
        kind: 'new',
        icon: 'home',
        title: 'Moje zadania na Pulpicie',
        summary:
          'Pulpit ma nową sekcję „Moje zadania” z czterema kafelkami: Przeterminowane, Dzisiaj, Nadchodzące i Wszystkie.',
        where: ['Pulpit', 'Moje zadania'],
        steps: [
          {
            do: 'Spójrz na baner sekcji.',
            then: 'Widać w nim liczbę Twoich otwartych zadań i najbliższy termin.',
          },
          {
            do: 'Najedź myszą na kafelek, który ma liczbę większą od zera (bez klikania).',
            then: 'Pojawia się podgląd: do czterech zadań z tytułem, terminem, opisem, statusem i liczbą załączników, a pod nimi „+ N więcej”, jeśli jest ich więcej. Podgląd „Wszystkie” pokazuje dodatkowo, ile zadań jest w każdej kolumnie.',
          },
          {
            do: 'Kliknij kafelek, np. „Przeterminowane” albo „Wszystkie”.',
            then: 'Otwiera się tablica „Zadania” z już ustawionymi filtrami: „Przeterminowane”, „Dzisiaj” i „Nadchodzące” pokazują Twoje zadania z odpowiednim terminem, „Wszystkie” — wszystkie zadania przypisane do Ciebie (także gotowe i bez terminu).',
          },
        ],
        expect: [
          'Podgląd działa też z klawiatury (po wejściu na kafelek klawiszem Tab) i znika przy przewijaniu strony.',
          'Kafelek na zero jest przygaszony i nieaktywny. Zadanie bez terminu liczy się tylko w kafelku „Wszystkie”, a gotowe nigdy nie jest „do zrobienia”.',
        ],
      },
      {
        id: 'kolory-osob',
        kind: 'new',
        icon: 'users',
        title: 'Kolory osób',
        summary:
          'Każda osoba ma swój kolor: kropkę przy imieniu na karcie zadania i awatar w ustawieniach. Domyślnie kolor jest dobierany automatycznie, ale można go zmienić.',
        where: ['Ustawienia', 'Użytkownicy', 'kolumna „Kolor”'],
        steps: [
          {
            do: 'Kliknij kolorowe kółko przy osobie.',
            then: 'Otwiera się systemowy wybór koloru.',
          },
          {
            do: 'Wybierz kolor i zamknij okno wyboru.',
            then: 'Kolor zapisuje się od razu i zmienia się u wszystkich osób korzystających z aplikacji.',
          },
          {
            do: 'Żeby wrócić do koloru automatycznego, kliknij małe „×” obok kółka.',
            then: 'Osoba dostaje z powrotem kolor dobrany z jej adresu e-mail.',
          },
        ],
        expect: [
          'Kolor automatyczny jest stały — ten sam na każdym komputerze i po każdym uruchomieniu, więc osobę można rozpoznać po kolorze.',
          'Wybrane kolory są w kopii zapasowej razem z imionami.',
        ],
      },
      {
        id: 'ksiegowania-priorytety',
        kind: 'new',
        icon: 'flag',
        title: 'Priorytety w Księgowaniach',
        summary:
          'Wspólnoty, które trzeba zrobić najpierw, można oznaczyć flagą i ustawić im kolejność. Priorytet dotyczy jednego miesiąca.',
        where: ['Pulpit (albo Konwerter → Księgowania)', 'wiersz wspólnoty', 'ikona flagi'],
        steps: [
          {
            do: 'Kliknij flagę przy wspólnocie.',
            then: 'Wspólnota dostaje plakietkę „Priorytet N”, trafia na początek listy, na koniec kolejki priorytetów tego miesiąca.',
          },
          {
            do: 'Opcjonalnie dodaj notatkę do priorytetu („Dodaj notatkę”) — napisz, dlaczego ta wspólnota jest przed innymi.',
            then: 'Notatka jest widoczna pod wierszem wspólnoty dla całego zespołu.',
          },
          {
            do: 'Kliknij „Kolejność priorytetów”, żeby ją zmienić — przeciągnij wiersz albo użyj strzałek „Wyżej” i „Niżej” — i zapisz przyciskiem „Zapisz kolejność”.',
            then: 'Numer 1 jest do zrobienia najpierw. Zmiana dotyczy tylko tego miesiąca.',
          },
        ],
        expect: [
          'W banerze miesiąca ostatnia linia pokazuje teraz priorytety: kolejność i nazwy wspólnot (cztery pierwsze, reszta jako „+N więcej”). Gdy ich nie ma, widać „Brak priorytetów w tym miesiącu”.',
          'Zdjęcie flagi usuwa też notatkę do priorytetu (aplikacja pyta o potwierdzenie).',
        ],
      },
      {
        id: 'ksiegowania-uwagi',
        kind: 'new',
        icon: 'message-square',
        title: 'Uwagi do księgowania',
        summary:
          'Przy wspólnocie można zostawić uwagę dla zespołu („zaksięguj razem z fakturą X”). Aplikacja przypomni o niej w Konwerterze, gdy pojawi się wyciąg tej wspólnoty.',
        where: [
          'Pulpit (albo Konwerter → Księgowania)',
          'wiersz wspólnoty',
          'ikona „Uwaga do księgowania”',
        ],
        steps: [
          {
            do: 'Kliknij ikonę uwagi przy wspólnocie, wpisz treść i kliknij „Dodaj uwagę”.',
            then: 'Uwaga widnieje przy wspólnocie dla całego zespołu, aż ktoś oznaczy ją jako rozwiązaną.',
          },
          {
            do: 'Wrzuć do Konwertera wyciąg tej wspólnoty.',
            then: 'Pojawia się komunikat „Uwaga do księgowania” z treścią uwagi, a pod adresem w tabeli — wyróżniona uwaga. Komunikat pokazuje się raz na uwagę w danej sesji.',
          },
          {
            do: 'Po zaksięgowaniu kliknij „Sprawa rozwiązana”.',
            then: 'Konwerter przestaje przypominać o tej uwadze. „Otwórz ponownie” przywraca ją.',
          },
        ],
        expect: [
          'Uwaga nie jest przypisana do miesiąca ani do priorytetu: zostaje otwarta, dopóki ktoś jej nie rozwiąże. Rozwiązane uwagi są w osobnej sekcji przy wspólnocie.',
        ],
      },
      {
        id: 'kopia-co-4h',
        kind: 'improved',
        icon: 'shield',
        title: 'Kopia zapasowa co 4 godziny',
        summary:
          'Aplikacja robi automatyczną kopię zapasową danych co 4 godziny, gdy działa (także w tle), oraz przy zamknięciu. Dotąd robiła ją raz dziennie przy uruchomieniu.',
        details: [
          'Każda kopia to osobny plik z godziną w nazwie (np. „auto-backup-2026-10-01-1200.json”), więc zły stan zapisany w południe nie nadpisze dobrego z rana.',
          'Z ostatnich 2 dni zostają wszystkie kopie, ze starszych dni — ostatnia z każdego dnia, do 14 dni wstecz. Starsze kopie są usuwane same.',
        ],
        where: ['Ustawienia', 'Kopia zapasowa'],
        steps: [
          {
            do: 'Otwórz Ustawienia i przewiń do sekcji kopii zapasowej.',
            then: 'Widać opis zasad oraz „Ostatnia kopia automatyczna” z datą i godziną.',
          },
          {
            do: 'Kliknij „Otwórz folder kopii”.',
            then: 'Otwiera się folder z kopiami; najnowsza ma w nazwie najpóźniejszą godzinę.',
          },
        ],
        expect: [
          'Kopie co 4 godziny powstają po cichu, bez komunikatu. Komunikat pojawia się przy kopii zrobionej po uruchomieniu aplikacji oraz — jako ostrzeżenie — gdy wysłanie kopii do zdalnego repozytorium się nie udało (tam, gdzie jest skonfigurowane).',
          'Komputer uśpiony albo wyłączony nie robi kopii; po powrocie aplikacja nadrabia ją, gdy tylko minie 4 godziny od ostatniej.',
          'Kopia zdalna to nadal jeden plik na dzień, nadpisywany kolejnymi kopiami — poprzednie wersje zostają w historii repozytorium.',
        ],
      },
      {
        id: 'pulpit-uklad',
        kind: 'improved',
        icon: 'sparkles',
        title: 'Pulpit: trzy sekcje na własnych tłach, zwijane Księgowania',
        summary:
          'Kalendarz, zadania i księgowania stoją na osobnych tłach z przerwą między nimi, a Księgowania można zwinąć do samego banera miesiąca.',
        details: [
          'Tło sekcji Księgowania ma delikatny odcień koloru bieżącego miesiąca, a zawartość (kafelki, wyszukiwarka, lista wspólnot) leży w zaokrąglonym panelu tej samej szerokości co baner.',
          'Kalendarz nie pokazuje już zielonego paska „Nic nie czeka”, gdy nic się nie dzieje — zostaje sam baner.',
        ],
        where: ['Pulpit', 'Księgowania', 'strzałka na końcu paska miesiąca'],
        steps: [
          {
            do: 'Kliknij strzałkę po prawej stronie banera miesiąca.',
            then: 'Zawartość Księgowań zwija się, zostaje sam baner. Kliknięcie ponownie rozwija.',
          },
        ],
        expect: [
          'Aplikacja pamięta, czy Księgowania były zwinięte — także po ponownym uruchomieniu. Zwijanie działa tylko na Pulpicie; zakładka „Księgowania” w Konwerterze jest zawsze rozwinięta.',
        ],
      },
      {
        id: 'wyszukiwanie-tab',
        kind: 'improved',
        icon: 'search',
        title: 'Listy z wyszukiwarką: pisz od razu po wejściu klawiszem Tab',
        summary:
          'W listach wyboru z wyszukiwarką (adresy, osoby, szablony) wystarczy wejść na pole klawiszem Tab i zacząć pisać — lista otworzy się sama, z już wpisaną pierwszą literą.',
        expect: [
          'Pierwszy pasujący wynik jest od razu podświetlony, więc Enter wybiera go bez sięgania po mysz.',
        ],
      },
      {
        id: 'baner-bledy',
        kind: 'fixed',
        icon: 'alert-triangle',
        title: 'Baner Księgowań i kafelek „Błędy” liczą to samo',
        summary:
          'Baner miesiąca pisał „5 błędy”, a kafelek „Błędy” pokazywał 2, bo baner liczył nieudane pliki, a kafelek wspólnoty z błędem. Teraz oba liczą wspólnoty.',
        expect: [
          'Baner pokazuje „N z błędami”, tyle samo co kafelek. Liczba nieudanych plików jest nadal widoczna na kartach wspólnot.',
          'Jeśli wszystkie błędy dotyczą plików bez przypisanej wspólnoty, baner liczy te pliki i pisze o nich wprost („nieudane konwersje”).',
        ],
      },
    ],
  },
  {
    version: '7.2.4',
    date: '2026-09-24',
    title: 'Nazwa pliku wynikowego zawiera teraz typ konta',
    tagline:
      'Plik z konwersji nazywał się dotąd samym adresem i znacznikiem czasu, więc dwie konwersje z tego samego dnia, dla tego samego adresu, ale innego typu konta (np. „Eksploatacja” i „Fundusz remontowy”), różniły się w nazwie tylko sekundami. Teraz nazwa zawiera też typ konta, więc widać go bez otwierania pliku.',
    highlights: [
      {
        id: 'nazwa-pliku-typ-konta',
        kind: 'new',
        icon: 'file-text',
        title: 'Typ konta w nazwie pliku wynikowego',
        summary:
          'Plik zapisywany po konwersji ma w nazwie, obok adresu i znacznika czasu, także nazwę typu konta — np. „Aleja_Lotnikow_20_Eksploatacja_20260924_143025.txt”.',
        details: [
          'W nazwie ląduje ten sam typ konta, który zostaje użyty do księgowania: jeśli w tabeli plików wybrano konkretny typ w polu „Typ konta”, w nazwie pojawia się jego nazwa; jeśli nie wybrano, appka bierze typ domyślny (a w jego braku — pierwszy zdefiniowany), więc w praktyce ten człon nazwy pojawia się niemal zawsze.',
        ],
        where: ['Konwerter', 'tabela plików, kolumna „Adres”'],
        steps: [
          {
            do: 'Dodaj plik, wybierz bank i adres.',
            then: 'Gdy w systemie zdefiniowany jest choć jeden typ konta, pod adresem pojawia się pole „Typ konta” z listą w formacie „nazwa (symbol konta)”, np. „Eksploatacja (131-1)”.',
          },
          {
            do: 'Wybierz typ konta (albo zostaw domyślny) i kliknij „Konwertuj wszystko”, wskazując folder na wyniki.',
            then: 'Plik trafia do wskazanego folderu.',
          },
          {
            do: 'Otwórz folder z wynikami.',
            then: 'Nazwa pliku ma teraz cztery człony: adres, typ konta, datę i godzinę.',
          },
        ],
        expect: [
          'Gdy w systemie nie ma zdefiniowanego żadnego typu konta, nazwa pliku zostaje bez zmian — bez tego członu, tak jak dotychczas.',
          'Zmiana dotyczy wyłącznie nazwy pliku. Zawartość pliku i księgowanie konwersji są takie same jak wcześniej.',
        ],
      },
    ],
  },
  {
    version: '7.2.3',
    date: '2026-09-10',
    title:
      'Noty Świadczenia: dokument mówi „Nota”, bez dat „z dnia” i listy „Do:”, z nową linią ceny podgrzania',
    tagline:
      'Excel generowany z PDF-a korekty czyta się teraz jak nota: słowo „korekta” w każdej odmianie zamienia się na „Nota”, znikają zapisy „z dnia 2026.06.30” i „Do: 1/2026,2/2026,…”, a pod „Do zwrotu” pojawia się linia „Cena m³ podgrzania:”. Do tego drobiazg z wyglądu — przycisk „Otwórz plik” miał dwie ikony obok siebie, została jedna.',
    highlights: [
      {
        id: 'noty-slowo-nota',
        kind: 'improved',
        icon: 'file-text',
        title: 'W wygenerowanym Excelu zamiast „korekty” jest „Nota”',
        summary:
          'Każde wystąpienie słowa „korekta” — w dowolnej odmianie i niezależnie od tego, czy pochodzi z szablonu appki, czy z treści wczytanego PDF-a — zamienia się na odpowiednią formę słowa „Nota”.',
        details: [
          'Zamiana obejmuje nazwę arkusza (było „Korekta”, jest „Nota”), tytuł u góry („Nota nr ZR/1/1/2025”), nagłówki tabeli („Tytuł noty”, kolumna „Nota”) oraz każdy tekst przepisany z PDF-a: dane stron, nazwy pozycji rozliczenia i stopkę.',
          'Odmiana jest dopasowywana, żeby zdania zostały poprawne po polsku: „korekty” → „noty”, „korekcie” → „nocie”, „korektę” → „notę”. Zapis wielkimi literami zostaje wielkimi („KOREKTA” → „NOTA”).',
        ],
        where: ['Noty Świadczenia'],
        steps: [
          {
            do: 'Wejdź w menu bocznym w „Noty Świadczenia” i przeciągnij PDF-y na pole zrzutu (albo kliknij w nie i wybierz pliki).',
            then: 'Pliki pojawią się w tabeli ze statusem „oczekuje”.',
          },
          {
            do: 'Kliknij „Konwertuj wszystko” i wskaż folder na wyniki.',
            then: 'Dla każdego PDF-a powstanie plik .xlsx o tej samej nazwie co PDF.',
          },
          {
            do: 'Otwórz wynik przyciskiem „Otwórz plik” w wierszu pliku.',
            then: 'W arkuszu „Nota” nie ma już nigdzie słowa „korekta”.',
          },
        ],
        expect: [
          'Nazwa pliku wynikowego nadal bierze się z nazwy PDF-a — jeśli sam PDF nazywa się „Korekta_…”, plik też tak się będzie nazywał. Zmiana dotyczy treści arkusza.',
          'Formuły zostają bez zmian: kolumna „Nota” to „Powinno być − Było”, wiersz „Razem” sumuje kolumny, a kwota przy „Do zwrotu” to wartość bezwzględna z sumy.',
        ],
      },
      {
        id: 'noty-usuniete-daty-i-lista-do',
        kind: 'improved',
        icon: 'trash',
        title: 'Znikają zapisy „z dnia …” oraz „Do: 1/2026,2/2026,…”',
        summary:
          'Data w formie „z dnia 2026.06.30” jest usuwana z dokumentu wszędzie, gdzie się pojawi, a lista okresów „Do: 1/2026,2/2026,3/2026,…” nie jest już w ogóle przepisywana do Excela.',
        details: [
          'Data znika nie tylko z tytułu na górze, ale też z każdego innego wiersza wczytanego z PDF-a — łącznie ze stopką. Rozpoznawane są zapisy „2026.06.30”, „30-06-2026” i „2026/06/30”.',
          'Wiersz z listą okresów przestał być wypisywany, a sam wzorzec „Do: <miesiąc>/<rok>, …” jest dodatkowo wycinany z każdego innego tekstu, gdyby pojawił się w środku zdania.',
        ],
        where: ['Noty Świadczenia'],
        expect: [
          'Wiersz „Do zwrotu” i „Do zapłaty” zostaje nietknięty — usuwana jest tylko lista okresów po „Do:” z dwukropkiem.',
          'Data wystawienia po prawej stronie u góry (miasto + data, np. „Warszawa, 2026.04.20”) zostaje — usuwany jest zapis „z dnia”, nie cała informacja o dacie.',
        ],
      },
      {
        id: 'noty-cena-podgrzania',
        kind: 'new',
        icon: 'file-text',
        title: 'Nowa linia „Cena m³ podgrzania:” pod „Do zwrotu”',
        summary:
          'Bezpośrednio w wierszu poniżej kwoty „Do zwrotu” (lub „Do zapłaty”) dodawana jest linia „Cena m³ podgrzania:” — trójka jest zapisana jako indeks górny, tak jak w jednostce metra sześciennego.',
        where: ['Noty Świadczenia'],
        expect: [
          'Linia jest wypisywana zawsze, bez kwoty — miejsce na wartość zostaje do uzupełnienia ręcznie w Excelu.',
        ],
      },
      {
        id: 'przycisk-otworz-plik-jedna-ikona',
        kind: 'fixed',
        icon: 'folder',
        title: 'Przycisk „Otwórz plik” ma już tylko jedną ikonę',
        summary:
          'Przycisk pokazywał dwie ikonki teczki obok siebie — jedną z nowego zestawu ikon, drugą doklejoną jeszcze do samego napisu. Stara została usunięta.',
        details: [
          'Ten sam przycisk działa w kilku miejscach appki, więc podwójna ikona zniknęła również w „Odczyty liczników”, „Scalanie wpłat” i „Homebanking”.',
        ],
        where: ['Noty Świadczenia'],
        expect: ['Zmiana czysto wizualna — przycisk otwiera plik dokładnie tak jak wcześniej.'],
      },
    ],
  },
  {
    version: '7.2.2',
    date: '2026-09-08',
    title:
      'Powrót do księgowania z 7.2.0 dla rozciętego numeru lokalu, plus poprawka kodowania CP852',
    tagline:
      'Dodatkowe wstrzymywanie wpłat z wersji 7.2.1 zostało wycofane — wpłata z poprawnie rozpoznanym numerem lokalu znów księguje się automatycznie, tak jak w 7.2.0. Do tego poprawiona detekcja kodowania CP852 (DOS Latin-2), które wcześniej bywało mylone z Windows-1250 i psuło polskie znaki.',
    highlights: [
      {
        id: 'powrot-do-ksiegowania-z-720',
        kind: 'improved',
        icon: 'shield',
        title: 'Wpłata z poprawnie rozpoznanym numerem lokalu znów księguje się automatycznie',
        summary:
          'Wersja 7.2.1 wstrzymywała do akceptacji każdą wpłatę, w której tytuł przelewu pokazywał rozcięty numer lokalu — nawet gdy AI albo adres płacącego trafnie odgadły pełny numer. Po testach na produkcji wracamy do zachowania z 7.2.0: wpłata z poprawnie rozpoznanym numerem księguje się sama, a do akceptacji trafia tylko ta, w której rozpoznany numer sam w sobie wciąż wygląda na urwany (np. „lok1”, gdy dalej w tytule stoi jeszcze cyfra).',
        where: ['Konwerter', 'Akceptacja'],
        expect: [
          'Zachowanie identyczne jak w 7.2.0: mniej wpłat trafia do ręcznej weryfikacji niż w 7.2.1, kosztem tego, że poprawnie odgadnięty, ale technicznie niezweryfikowany numer może zaksięgować się bez potwierdzenia.',
        ],
      },
      {
        id: 'poprawka-kodowania-cp852',
        kind: 'fixed',
        icon: 'file-check',
        title: 'Poprawiona detekcja kodowania CP852 (DOS Latin-2)',
        summary:
          'Plik zapisany w kodowaniu CP852 bywał odczytywany jako Windows-1250, bo oba kodowania zapisują polskie litery w tym samym zakresie bajtów — efektem były zniekształcone znaki („ń” jako „ä”, „ł” jako znak zapytania) w opisach i nazwach kontrahentów.',
        details: [
          'CP852 jest teraz rozpoznawane osobno, przed dotychczasowym rozróżnieniem ISO-8859-2 / Windows-1250 — appka liczy, w którym z trzech kodowań plik daje więcej sensownych polskich liter, i wybiera to z najlepszym wynikiem.',
        ],
        where: ['Konwerter'],
        expect: [
          'Dotyczy tylko plików faktycznie zapisanych w CP852 — pozostałe wyciągi wczytują się bez zmian.',
        ],
      },
    ],
  },
  {
    version: '7.2.1',
    date: '2026-09-08',
    title: 'Rozcięty numer lokalu trafia do akceptacji, nawet gdy odgadnięty poprawnie',
    tagline:
      'Wersja 7.2.0 łapała rozcięty numer lokalu tylko wtedy, gdy rozpoznany numer wciąż wyglądał na urwany. Gdy AI (albo inne, poprawne źródło w tym samym tekście, np. adres płacącego) prawidłowo odgadło pełny numer, wpłata księgowała się sama — mimo że tytuł przelewu nadal pokazywał podejrzane rozcięcie. Teraz strażnik patrzy wprost na tytuł przelewu, niezależnie od tego, jaki numer ostatecznie wyszedł skądkolwiek.',
    highlights: [
      {
        id: 'strazak-rozcietego-numeru-niezaleznie-od-wyniku',
        kind: 'fixed',
        icon: 'shield',
        title: 'Wpłata z rozciętym numerem trafia do akceptacji, nawet z dobrym wynikiem',
        summary:
          'Gdy tytuł przelewu pokazuje rozcięty numer lokalu („lok1 0”), a AI mimo to poprawnie odczyta go jako 10 — albo poprawny numer wyjdzie z zupełnie innej części tekstu, np. adresu płacącego — wpłata do tej pory księgowała się sama, bo strażnik z 7.2.0 sprawdzał tylko to, co ostatecznie zostało rozpoznane. Teraz sprawdza tytuł przelewu wprost: jeśli tam nadal widać rozcięcie, wpłata trafia do akceptacji bez względu na to, jaki numer ktokolwiek wcześniej ustalił.',
        details: [
          'Poprawne odgadnięcie rozciętego numeru jest wciąż zgadywaniem, ile by nie było trafne — appka nie ma jak zweryfikować, gdzie naprawdę padło cięcie w banku nadawcy. Dlatego liczy się samo podejrzane miejsce w tytule przelewu, a nie to, czy akurat tym razem wynik się zgadzał.',
          'To ta sama zasada, na której już działa strażnik zgubionej litery: sprawdzany jest tekst transakcji, a nie to, co zwrócił regex, AI czy pamięć podręczna — i tak samo jak przy literze, sprawdzenie jest powtórzone w trzech miejscach: przy dopasowaniu regexem, po odpowiedzi AI i przy budowaniu listy do akceptacji (żeby złapać też wynik odczytany z pamięci podręcznej).',
        ],
        where: ['Konwerter', 'Akceptacja'],
        expect: [
          'Wpłaty bez śladu rozcięcia w tytule przelewu księgują się jak dotychczas — zmiana dotyczy wyłącznie tych, w których tytuł faktycznie pokazuje numer przecięty spacją.',
        ],
        note: {
          type: 'tip',
          text: 'Jeśli po aktualizacji zobaczysz do ponownej weryfikacji wpłatę, która wcześniej zaksięgowała się sama z poprawnym numerem — to celowe: tytuł przelewu nadal pokazuje rozcięcie, a poprzedni dobry wynik był szczęśliwym trafieniem, nie potwierdzeniem.',
        },
      },
    ],
  },
  {
    version: '7.2.0',
    date: '2026-09-08',
    title: 'Rozcięty numer lokalu już nie księguje się na złe mieszkanie',
    tagline:
      'Gdy bank nadawcy zawija długi tytuł przelewu, numer lokalu potrafi zostać rozcięty spacją w środku — taka wpłata trafia teraz do akceptacji zamiast automatycznie zaksięgować się na pierwszą cyfrę. PKO MT940 dostał też filtr pomijający wpłaty na indywidualne rachunki wirtualne (SWRK), które rozliczane są w module Scalanie wpłat.',
    highlights: [
      {
        id: 'strazak-rozcietego-numeru-lokalu',
        kind: 'fixed',
        icon: 'shield',
        title: 'Rozcięty numer lokalu w tytule przelewu trafia do akceptacji',
        summary:
          'Bank nadawcy potrafi zawinąć długi tytuł przelewu na kilka linii, a przy scalaniu wstawić spację dokładnie w środku numeru lokalu — „lok10” dochodzi jako „lok1 0”, „114/12” jako „114/1 2”. Do tej pory taka wpłata księgowała się automatycznie na lokal 1, z pewnością 95%.',
        details: [
          'Nie da się odróżnić prawdziwej spacji od tej wstawionej przez zawinięcie tytułu — bo obie wyglądają identycznie w tekście, a miejsce cięcia zależy od banku nadawcy, nie od naszego parsera. Dlatego appka niczego nie zgaduje: gdy tekst po numerze lokalu ciągnie się dalej cyframi (i nie jest to data, kwota ani rok), wpłata trafia do ręcznej weryfikacji zamiast zaksięgować się samodzielnie.',
          'Mechanizm siedzi we wspólnym AddressMatcherze — obok istniejącego już strażnika sklejonego kodu pocztowego („M.202-620” to lokal 2, nie 202) i strażnika zgubionej litery („17” zamiast „17A”). Działa więc dla każdego banku, w regexie i po odpowiedzi AI, nie tylko dla Banku Pocztowego, na którym problem został znaleziony.',
        ],
        where: ['Konwerter', 'Akceptacja'],
        steps: [
          {
            do: 'Skonwertuj wyciąg jak dotychczas.',
            then: 'Wpłata z podejrzanym, rozciętym numerem trafia na ekran akceptacji zamiast zaksięgować się sama.',
          },
          {
            do: 'Na ekranie akceptacji zobacz ostrzeżenie przy takiej wpłacie — pokazuje, jakie cyfry stoją po numerze lokalu, żeby było widać, co appka podejrzewa.',
            then: 'Wpisz właściwy numer lokalu ręcznie i zaakceptuj — księguje się tak jak każda inna poprawka z tego ekranu.',
          },
        ],
        expect: [
          'Poprawne, niepocięte numery lokali księgują się jak dotychczas — próg dotyczy wyłącznie wpłat, w których tekst po numerze faktycznie ciągnie się dalej cyframi.',
        ],
        note: {
          type: 'tip',
          text: 'Jeśli po aktualizacji wpłata, która wcześniej zaksięgowała się sama, nagle pojawi się do ponownej weryfikacji — to efekt tej poprawki: pamięć podręczna z poprzednim (błędnym) odczytem została odświeżona.',
        },
      },
      {
        id: 'pko-mt940-pomija-swrk',
        kind: 'improved',
        icon: 'wallet',
        title: 'PKO MT940 pomija wpłaty na indywidualne rachunki wirtualne (SWRK)',
        summary:
          'Przelewy na indywidualny rachunek wirtualny mieszkańca nie pojawiają się już na liście do akceptacji ani w pliku księgowym konwertera PKO MT940 — te wpłaty rozliczane są osobno, w module Scalanie wpłat.',
        details: [
          'Rozpoznawane po polu z identyfikatorem SWRK w danych przelewu. Filtr jest domyślnie włączony, więc nie trzeba nic zmieniać w ustawieniach — mniej wierszy do ręcznego oznaczania na ekranie akceptacji.',
        ],
        where: ['Konwerter', 'Bank: PKO BP (MT940)'],
        steps: [
          {
            do: 'Wgraj wyciąg PKO MT940 i skonwertuj jak dotychczas.',
            then: 'Wpłaty na rachunki wirtualne SWRK znikają z listy do akceptacji i z pliku księgowego.',
          },
        ],
        expect: [
          'Pozostałe wpłaty i wydatki konwertują się bez zmian; SWRK-owe wpłaty tej samej wspólnoty zostają wyłącznie w module Scalanie wpłat.',
        ],
      },
    ],
  },
  {
    version: '7.1.0',
    date: '2026-09-07',
    title: 'Bank Pocztowy — kolejny bank, którego wyciąg konwertujesz bez przepisywania',
    tagline:
      'Wyciągi z Banku Pocztowego (pliki .mt940) mają swój konwerter. Rozpoznaje lokale z tytułów wpłat, dopasowuje kontrahentów po stronie wydatków i pomija własne prowizje banku — tak samo jak konwertery pozostałych ośmiu banków. Zanim wrzucisz pierwszy plik, dodaj bank na liście Banki i wskaż mu konwerter „Bank Pocztowy (MT940)”.',
    highlights: [
      {
        id: 'konwerter-bank-pocztowy',
        kind: 'new',
        icon: 'building',
        title: 'Konwerter „Bank Pocztowy (MT940)”',
        summary:
          'Nowy konwerter czyta wyciągi Banku Pocztowego w formacie MT940 (pliki z rozszerzeniem .mt940) i robi z nich te same dwa pliki co pozostałe banki: podgląd do sprawdzenia i plik księgowy do importu.',
        details: [
          'Pocztowy zapisuje wyciąg inaczej niż PKO, ING czy Alior: tytuł przelewu, nazwa kontrahenta i jego adres są pocięte na kawałki po 27 znaków, a przy każdym kawałku bank obcina spacje z końca. Konwerter składa te kawałki z powrotem i przywraca brakujące odstępy, więc „Koszty Zarządu zg. z UCHW.” i „8/07 i 03/2026” nie sklejają się w jedno słowo.',
          'Numer lokalu rozpoznawany jest z tytułu wpłaty i z nazwy płacącego — dokładnie tym samym mechanizmem, co w pozostałych bankach, razem z regułami przypisania lokali z zakładki Adresy. Wpłaty z „ZAKŁ. GOSP. NIERUCHOM.” trafiają na konto ZGN.',
          'Po stronie wydatków transakcje są dopasowywane do listy Kontrahentów; nierozpoznane wychodzą w pliku księgowym jako „NIEROZPOZNANY KONTRAHENT #n” i czekają na przypisanie w akceptacji.',
          'Własne opłaty banku („opł. za rachunek”, „prowizja wplaty otwarte”) są pomijane — nie ma ich ani w podglądzie, ani w pliku księgowym.',
          'Numer rachunku wspólnoty jest odczytywany z nagłówka pliku, więc jeśli masz go dopisany w Adresach, aplikacja sama podpowie wspólnotę po wrzuceniu wyciągu.',
        ],
        where: ['Banki', '„Dodaj Bank”'],
        steps: [
          {
            do: 'Wejdź w Banki i kliknij „Dodaj Bank”.',
            then: 'Otwiera się formularz z polami „Nazwa Banku” i „Konwerter”.',
          },
          {
            do: 'Wpisz nazwę (np. „Bank Pocztowy”), a w polu „Konwerter” wybierz z listy „Bank Pocztowy (MT940)”. Zapisz.',
            then: 'Bank pojawia się na liście, a w kolumnie „Konwerter” widać przy nim „Bank Pocztowy (MT940)”.',
          },
          {
            do: 'Przejdź do Konwertera, w „Wybierz Bank” wskaż nowo dodany bank i wrzuć plik .mt940 przez „Dodaj Pliki”.',
            then: 'Plik dostaje status „oczekuje”, a jeśli rachunek z wyciągu jest dopisany w Adresach — wspólnota podpowiada się sama.',
          },
          {
            do: 'Kliknij konwersję.',
            then: 'Transakcje, których nie udało się rozpoznać, trafiają na ekran akceptacji; po jego zatwierdzeniu powstają pliki w podfolderach „podglad” i „accounting”.',
          },
        ],
        expect: [
          'Plik księgowy ma dokładnie ten sam układ kolumn co dla pozostałych banków, więc import do systemu księgowego niczym się nie różni.',
          'Wpłaty i wydatki z wyciągu zgadzają się co do grosza z saldem otwarcia i zamknięcia — sprawdzone na wyciągach lipcowych z dwóch rachunków tej samej wspólnoty.',
        ],
        note: {
          type: 'warning',
          text: 'Bank Pocztowy sam wstawia spacje w środku tytułu przelewu — „Kw iatowa 24a/3” albo „Kwiat owa24a/4” to zapis samego banku, nie błąd odczytu. Takich wpłat automat nie rozpozna i zobaczysz je na ekranie akceptacji (z podpowiedzią AI, jeśli jest włączona).',
        },
      },
    ],
  },
  {
    version: '7.0.1',
    date: '2026-09-03',
    title: 'Zaimportowany kontrahent przestał znikać, cudzy adres przestał być mieszkaniem',
    tagline:
      'Wydanie z trzema poprawkami: import planu kont z DOM przestał zamieniać dwóch różnych kontrahentów o tej samej nazwie w jednego, dopasowywanie mieszkania przestało brać numer domu z adresu klienta za numer lokalu, a pasek Kalendarza zniknął z zakładki Księgowania w Konwerterze — bo tam go nigdy nie było czym wypełnić.',
    highlights: [
      {
        id: 'kontrahenci-import-dom-kolizja-nazw',
        kind: 'fixed',
        icon: 'users',
        title: 'Import z DOM: ten sam numer konta, dwie różne nazwy, zero utraconych kontrahentów',
        summary:
          'Gdy plan kont miał dwóch różnych kontrahentów o identycznej nazwie różniącej się tylko wielkością liter (np. „Kredyt Bankowy” i „Kredyt bankowy”), import po cichu podmieniał numer konta jednego z nich na numer drugiego — pierwszy znikał z listy. Teraz taki kontrahent dostaje w nazwie dopisek „(1)”, „(2)” i zostaje osobnym wpisem.',
        details: [
          'Import „z DOM” dopasowuje istniejące wpisy po nazwie, nie po numerze konta — dzięki temu przetrwa zmianę numeru tego samego kontrahenta między eksportami z systemu księgowego. Problem pojawiał się, gdy plan kont zawierał dwa NAPRAWDĘ różne konta z tą samą nazwą pisaną inną wielkością liter: drugie z nich było traktowane jako „to samo”, więc podmieniało numer konta pierwszemu, zamiast dodać się jako osobna pozycja.',
          'Ponowny import tego samego pliku jest teraz bezpieczny — nie mnoży dopisków „(1)”, „(2)”, „(3)” przy każdym uruchomieniu, tylko rozpoznaje już zaimportowanego kontrahenta po numerze konta i po prostu go odświeża.',
        ],
        where: ['Kontrahenci', '„Import z DOM”'],
        expect: [
          'Kontrahent, który wcześniej zniknął po imporcie (bo jego numer konta został po cichu nadpisany), wraca jako osobna pozycja z dopiskiem „(1)” w nazwie.',
          'Import „z FileFunky” (dopasowanie po numerze konta) nie miał tego problemu i się nie zmienił.',
        ],
        note: {
          type: 'tip',
          text: 'Jeśli wcześniejsze, wadliwe uruchomienia importu zdążyły już utworzyć zbędne duplikaty z dopiskiem w nazwie, trzeba je usunąć ręcznie z listy Kontrahenci — poprawka nie cofa tego, co już się zapisało.',
        },
      },
      {
        id: 'dopasowanie-cudzy-adres-jako-lokal',
        kind: 'fixed',
        icon: 'home',
        title: 'Numer domu klienta na wyciągu przestał udawać numer lokalu',
        summary:
          'Gdy w polu kontrahenta na wyciągu bankowym był własny adres płatnika w formacie „ul. Lutomierska 109A M.89”, dopasowywanie transakcji brało „89” za numer lokalu wspólnoty. Teraz taki numer, gdy stoi bezpośrednio po adresie ulicy, nie jest już traktowany jako pewny identyfikator lokalu.',
        expect: [
          'Dotyczy tylko przypadków, w których numer lokalu/mieszkania jest zapisany bezpośrednio po nazwie ulicy z numerem domu — samodzielne „lokal 15” czy „m. 12” w opisie transakcji działa jak dotychczas.',
        ],
      },
      {
        id: 'ksiegowania-konwerter-bez-paska-kalendarza',
        kind: 'improved',
        icon: 'calendar',
        title: 'Zakładka Księgowania w Konwerterze bez pustego miejsca po pasku Kalendarza',
        summary:
          'Pasek ze zbliżającymi się terminami z Kalendarza pokazywał się też w zakładce Księgowania wewnątrz Konwertera, choć bez sensu — te same informacje są już na Pulpicie. Teraz w Konwerterze widać od razu miesiąc księgowań, bez paska nad nim.',
        where: ['Konwerter', 'Księgowania'],
      },
    ],
  },
  {
    version: '7.0.0',
    date: '2026-09-02',
    title: 'Kalendarz pilnuje terminów, ludzie mają imiona, aplikacja ma „wstecz”',
    tagline:
      'Jedno wydanie zbierające wszystko, co zmieniło się od 6.5.0. Największa część to Kalendarz: spotkanie ma teraz lokalizację wybieraną ze słownika, termin oznaczony jako potwierdzony albo wstępny, ślad po każdej zmianie daty i pilnowanie terminu na dokumenty, który definiujesz w typie spotkania. Przy spotkaniu odnotujesz wysłane dokumenty albo wyślesz je mailingiem, który sam się przy nim zapisze. Pulpit dostał osobną sekcję z czterema stanami spotkań, konta mają imiona i nazwiska zamiast adresów e-mail, aplikacja wita Cię imieniem pod logo, a po całości chodzi się teraz przyciskami wstecz/do przodu, skrótem Alt+strzałka i bocznymi guzikami myszy. Do tego wygasła sesja mówi wprost, że wygasła, aktualizacje sprawdzają się co godzinę, a pasek postępu na pulpicie liczy wreszcie wspólnoty, nie pliki.',
    stats: [
      { value: '14', label: 'zmian od wersji 6.5.0' },
      { value: 'Kalendarz', label: 'lokalizacje, terminy, dokumenty' },
      { value: 'wstecz', label: 'nawigacja w całej aplikacji' },
      { value: 'imiona', label: 'zamiast adresów e-mail' },
    ],
    highlights: [
      {
        id: 'kalendarz-lokalizacje',
        kind: 'new',
        icon: 'map-pin',
        title: 'Lokalizacje spotkań — słownik jak typy spotkań',
        summary:
          'Nowa zakładka „Lokalizacje” w module Kalendarz: nazwa, adres i notatka. Przy spotkaniu wybierasz lokalizację z listy, a karta pokazuje ją z pinezką.',
        details: [
          'Gdzie odbywają się spotkania, to krótka i stabilna lista: biuro ZGN, budynek wspólnoty, sala. Wpisywanie tego za każdym razem jest sposobem, w jaki jeden adres zyskuje trzy pisownie.',
          'Adres i notatka („wejście od podwórza, II piętro”) są pokazywane pod nazwą przy wyborze, więc nikt nie musi pamiętać, o którą salę chodzi.',
          'Zmiana nazwy w słowniku przechodzi na wszystkie spotkania, które z niej korzystają. Usunięcie lokalizacji nie usuwa spotkań — każde zapamiętało jej nazwę, więc dalej mówi, gdzie się odbyło.',
        ],
        where: ['Kalendarz', 'Lokalizacje'],
        steps: [
          {
            do: 'Wejdź w Kalendarz i wybierz zakładkę „Lokalizacje”, potem „Dodaj lokalizację”.',
            then: 'Podajesz nazwę (np. „Biuro ZGN Mokotów”), opcjonalnie adres i notatkę.',
          },
          {
            do: 'Wróć na zakładkę „Kalendarz” i dodaj albo edytuj spotkanie.',
            then: 'W formularzu jest pole „Lokalizacja” z wyszukiwaniem; pod każdą nazwą widać jej adres.',
          },
          {
            do: 'Zapisz spotkanie i spójrz na jego kartę w panelu dnia.',
            then: 'Obok wspólnoty pojawia się lokalizacja z ikoną pinezki. Widać ją też w dymku nad kafelkiem w siatce.',
          },
        ],
        expect: [
          'Kolumna „Spotkań” w słowniku mówi, ile spotkań korzysta z danej lokalizacji — zanim ją usuniesz.',
          'Lokalizacje wchodzą do kopii zapasowej i są w niej liczone osobno („lokalizacje spotkań”).',
          'Wyszukiwarka w Kalendarzu znajduje spotkania także po nazwie lokalizacji.',
        ],
      },
      {
        id: 'kalendarz-zmieniony-termin',
        kind: 'new',
        icon: 'alert-triangle',
        title: 'Zmieniony termin jest widoczny, dopóki ktoś go nie potwierdzi',
        summary:
          'Gdy ktoś edytuje datę lub godzinę spotkania, aplikacja to zapamiętuje: spotkanie dostaje ostrzeżenie z poprzednim terminem, u góry miesiąca pojawia się pasek, a przycisk „Zapoznałem się” przywraca zwykły wygląd.',
        details: [
          'Przesunięty termin to jedyna rzecz w tym module, o której ktoś musi zostać POINFORMOWANY — wszyscy zapisali sobie starą datę. Dlatego zmiana nie jest cicho stosowana, tylko odnotowana: kiedy nastąpiła, jaki był termin wcześniej i kto go zmienił.',
          'Znika dopiero po potwierdzeniu, nie po czasie: nieprzeczytana zmiana z zeszłego tygodnia jest nadal głośna, a przeczytana sprzed minuty — już cicha.',
          'Potwierdzenie jest wspólne dla wszystkich (jedna baza), więc pierwsza osoba, która kliknie „Zapoznałem się”, wycisza je też pozostałym. Zapis o zmianie zostaje — w szczegółach spotkania nadal widać, że termin był przesunięty.',
          'Aplikacja porównuje momenty w czasie, nie napisy: Supabase zapisuje strefę jako „+00:00”, a aplikacja jako „Z”, i te dwa zapisy zgadzają się tylko liczbowo.',
        ],
        where: ['Kalendarz'],
        steps: [
          {
            do: 'Otwórz Kalendarz, kliknij dwukrotnie istniejące spotkanie i zmień godzinę. Zapisz.',
            then: 'Karta spotkania dostaje pomarańczową ramkę i napis „Zmieniony termin spotkania — Poprzednio: …”, a u góry miesiąca pojawia się pasek „Zmieniony termin: 1”.',
          },
          {
            do: 'Kliknij ten pasek u góry.',
            then: 'Kwadracik po lewej zaznacza się, pasek dostaje obwódkę — a kalendarz pokazuje tylko spotkania ze zmienionym terminem.',
          },
          {
            do: 'Kliknij ten sam pasek jeszcze raz.',
            then: 'Filtr się wyłącza i wracają wszystkie spotkania.',
          },
          {
            do: 'Na karcie spotkania kliknij „Zapoznałem się”.',
            then: 'Ostrzeżenie znika, pasek u góry przestaje liczyć to spotkanie, a karta wygląda jak każda inna.',
          },
        ],
        expect: [
          'W siatce miesiąca takie spotkanie ma pomarańczowy kafelek z trójkątem — widać je bez wchodzenia w dzień.',
          'Zmiana samej nazwy, opisu, lokalizacji czy uczestników nie oznacza spotkania — liczy się wyłącznie data i godzina.',
          'Filtr jest tylko w tym pasku — jeden przełącznik na jeden stan, obok liczby, która o nim powiedziała.',
        ],
      },
      {
        id: 'kalendarz-termin-wstepny',
        kind: 'new',
        icon: 'clock',
        title: 'Termin potwierdzony albo wstępny',
        summary:
          'W formularzu spotkania wybierasz, czy data jest ustalona. Wstępny termin jest oznaczony przerywaną ramką, ma swój filtr i swój pasek u góry — a jedno kliknięcie na karcie zmienia go w potwierdzony.',
        details: [
          'Nowe spotkanie startuje jako potwierdzone — takich jest większość, a nazywanie każdego wpisu wstępnym odebrałoby oznaczeniu sens do końca pierwszego tygodnia.',
          'Rozwiązane tak samo jak zmieniony termin: oznaczenie na karcie i w siatce, filtr w pasku narzędzi, licznik u góry miesiąca. Różnica jest w tonie — wstępny termin to plan, nie problem, więc jest niebieski, a nie pomarańczowy.',
          'Spotkania zapisane przed tą wersją są potwierdzone: wtedy oznaczało to prawdziwą datę i tak zostaje.',
        ],
        where: ['Kalendarz', 'Nowe spotkanie', 'Termin'],
        steps: [
          {
            do: 'Dodaj spotkanie i w sekcji „Termin” wybierz „Wstępny”.',
            then: 'Po zapisaniu karta ma przerywaną niebieską ramkę i plakietkę „Wstępny”, a u góry miesiąca pojawia się „Termin wstępny: 1”.',
          },
          {
            do: 'Gdy data się potwierdzi, kliknij na karcie „Potwierdź termin”.',
            then: 'Oznaczenie znika bez wchodzenia w formularz.',
          },
          {
            do: 'Chcesz odwrotnie? Na potwierdzonym spotkaniu kliknij „Oznacz jako wstępny”.',
            then: 'Wraca przerywana ramka i licznik u góry.',
          },
        ],
        expect: [
          'Pasek „Termin wstępny” u góry miesiąca działa jak ten przy zmienionym terminie: kwadracik włącza i wyłącza filtr.',
          'Spotkanie może być jednocześnie wstępne i ze zmienionym terminem — wtedy pierwszeństwo w oznaczeniu ma zmieniony termin.',
        ],
      },
      {
        id: 'kalendarz-termin-wysylki',
        kind: 'new',
        icon: 'alert-circle',
        title: 'Termin na dokumenty — z typu spotkania',
        summary:
          'W typie spotkania podajesz, ile dni przed spotkaniem trzeba wysłać dokumenty. Gdy ten termin minie, a dokumenty nie wyszły, spotkanie dostaje czerwone ostrzeżenie, licznik u góry miesiąca i własny filtr. Typ bez podanej liczby dni nie uruchamia tego wcale.',
        details: [
          'Termin jest właściwością RODZAJU spotkania, nie jednego spotkania: zebranie roczne wspólnoty ma okres zawiadomienia, wewnętrzna narada nie ma żadnego. Puste pole w typie znaczy „ten rodzaj nie ma takiego wymogu” — i wtedy ani ostrzeżenie, ani licznik, ani filtr nie dotyczą jego spotkań.',
          '„Wysłane” liczy się dwiema drogami: ręczny wpis na karcie albo mailing, który rzeczywiście poszedł. Nieudana wysyłka nie jest wysyłką. Pytanie o sam mailing nazwałoby spotkanie niewysłanym tylko dlatego, że księgowa użyła własnej skrzynki.',
          'Ostrzeżenie zapala się, gdy termin minie — a nie gdy minie samo spotkanie. Sens okresu zawiadomienia jest w tym, że kończy się PRZED spotkaniem, więc alarm przychodzi, kiedy jest jeszcze co ratować.',
          'Doszedł też filtr „Dokumenty niewysłane”, niezależny od terminów: pokazuje wszystkie spotkania, dla których papiery nie wyszły żadną drogą.',
        ],
        where: ['Kalendarz', 'Typy spotkań'],
        steps: [
          {
            do: 'Wejdź w Kalendarz → „Typy spotkań”, edytuj typ i wypełnij pole „Dokumenty wysłać X dni przed spotkaniem” (np. 14).',
            then: 'W tabeli typów, w kolumnie „Wysyłka”, pojawia się „14 dni przed”. Typy z pustym polem mają „bez wymogu”.',
          },
          {
            do: 'Wróć na Kalendarz i znajdź spotkanie tego typu, dla którego dokumenty nie wyszły.',
            then: 'W sekcji dokumentów na dole karty widać, ile dni zostało („Dokumenty do wysłania w ciągu 6 dni”).',
          },
          {
            do: 'Gdy termin minie, spójrz na to spotkanie ponownie.',
            then: 'Stopka karty robi się czerwona z napisem „Termin wysyłki minął 4 dni temu”, a u góry miesiąca pojawia się pasek „Wysyłka po terminie”.',
          },
          {
            do: 'Kliknij ten pasek, żeby zostawić na widoku tylko te spotkania. Wyślij dokumenty (ręcznie albo mailingiem).',
            then: 'Ostrzeżenie i licznik znikają dla tego spotkania.',
          },
        ],
        expect: [
          'Dozwolone jest od 1 do 365 dni; puste pole to świadoma odpowiedź „bez wymogu”, nie brak danych.',
          'Termin liczy się od godziny rozpoczęcia spotkania, więc „14 dni przed” zebraniem o 18:00 kończy się o 18:00.',
          'Liczba dni wchodzi do kopii zapasowej razem z typami spotkań.',
        ],
      },
      {
        id: 'kalendarz-dokumenty',
        kind: 'new',
        icon: 'file-check',
        title: 'Dokumenty na spotkanie — ręcznie albo mailingiem',
        summary:
          'Na karcie spotkania jest sekcja dokumentów: możesz wpisać, co zostało wysłane, albo jednym kliknięciem przejść do mailingu — a wysyłka sama zapisze się przy tym spotkaniu, ze szczegółami.',
        details: [
          'Dwie drogi do tego samego pytania („czy papiery poszły?”), bo obie zdarzają się w praktyce: ktoś wysyła ręcznie ze swojej skrzynki i odnotowuje to tutaj, albo wysyłka idzie przez moduł Mailing.',
          'Ręczny wpis jest opisowy, nie „ptaszkiem”: liczy się to, CO zostało wysłane („sprawozdanie 2025, uchwała nr 3/2026”), razem z datą i osobą, która to odnotowała.',
          'Mailing wywołany ze spotkania startuje z wybraną wspólnotą tego spotkania i pokazuje u góry, przy którym spotkaniu zostanie zapisany. Każdy wysłany mail z tej wysyłki wskazuje na to spotkanie.',
          'Historia mailingu pozostaje źródłem prawdy o wysyłce — karta spotkania pokazuje jej skrót: szablon, do kogo poszło, kiedy i ile załączników.',
        ],
        where: ['Kalendarz', 'karta spotkania', 'Dokumenty'],
        steps: [
          {
            do: 'Zjedź na dół karty spotkania — sekcja dokumentów jest wydzielona pod przyciskami — i kliknij „Oznacz jako wysłane”.',
            then: 'Rozwija się pole na opis. Wpisz, co poszło, i kliknij „Zapisz”.',
          },
          {
            do: 'Spójrz na sekcję dokumentów.',
            then: 'Napis zmienia się na zielone „Dokumenty wysłane”, pod nim Twój opis oraz „Oznaczone <data> przez <osoba>”.',
          },
          {
            do: 'Chcesz wysłać mailingiem? Kliknij „Wyślij mailingiem” na karcie spotkania (dostępne, gdy spotkanie ma przypisaną wspólnotę).',
            then: 'Aplikacja przechodzi do Mailingu z wybraną wspólnotą i niebieskim paskiem „Ten mailing zostanie zapisany przy spotkaniu: …”.',
          },
          {
            do: 'Wyślij mailing normalnie, potem wróć do Kalendarza (np. strzałką wstecz).',
            then: 'W sekcji dokumentów pojawia się wiersz wysyłki: szablon, odbiorca, data i liczba załączników.',
          },
          {
            do: 'Kliknij ten wiersz.',
            then: 'Otwiera się to samo okno szczegółów co w historii mailingu: treść dokładnie taka, jaka poszła, wartości pól i załączniki do otwarcia.',
          },
        ],
        expect: [
          'Pomyłka? „Edytuj wpis” → „Wycofaj” zdejmuje oznaczenie razem z opisem, żeby spotkanie nie twierdziło, że coś się stało.',
          '„Wyślij mailingiem” nie pojawia się przy spotkaniu bez wspólnoty — mailing idzie do jednostki miasta przypisanej do wspólnoty, więc bez niej nie ma adresata.',
          'Pasek w Mailingu można odłączyć („Odłącz od spotkania”), jeśli akurat wysyłasz coś niezwiązanego.',
          'Uwaga do kopii zapasowej: po przywróceniu kopii wysyłki zachowują wszystkie swoje szczegóły w historii mailingu, ale tracą powiązanie ze spotkaniem — spotkania dostają przy przywracaniu nowe numery, a wiersz mailingu nie ma po czym ich odnaleźć.',
        ],
      },
      {
        id: 'pulpit-spotkania-do-zrobienia',
        kind: 'new',
        icon: 'calendar',
        title: 'Pulpit: „Spotkania — do zrobienia”',
        summary:
          'Pulpit dzieli się teraz na dwa obszary, każdy z własnym banerem: „Spotkania — do zrobienia” na górze i księgowania miesiąca pod nimi. W sekcji spotkań są cztery liczby — wysyłka po terminie, zmieniony termin, dokumenty niewysłane, termin wstępny — a kliknięcie otwiera Kalendarz z tym filtrem już włączonym.',
        details: [
          'Dzień zaczyna się na pulpicie, a trzy z tych czterech stanów to rzeczy, które ktoś musi zrobić PRZED spotkaniem — więc ich miejsce jest tutaj, nie o jeden moduł dalej.',
          'Sekcja jest osobnym panelem u góry strony: leży na własnym, delikatnie podbarwionym tle rozciągniętym do krawędzi okna i zaokrąglonym u dołu, a księgowania idą pod nim na zwykłym tle. Rozdziela je zmiana podłoża, nie kreska. Jej baner jest zbudowany jak pasek miesiąca — ilustracja, podbarwienie, dwa fakty (ile czeka, co najbliżej). Wstawiona między kafelki i listę wspólnot czytałaby się jak trzeci rząd tych samych liczb — i sugerowałaby, że dotyczy wyświetlanego miesiąca, a nie dotyczy: liczy od dziś w przód, niezależnie od miesiąca poniżej. Baner mówi to wprost.',
          'Każdy kafelek jest zarazem drogą wejścia: otwiera Kalendarz z odpowiednim filtrem i na bieżącym miesiącu. Kafelek, który tylko by nawigował, zostawiłby użytkownika z szukaniem tych kilkunastu spotkań, które właśnie policzył.',
          'Liczone od dziś w przód. Pulpit jest o tym, co jeszcze da się zrobić — okres zawiadomienia, który minął dla spotkania z marca, jest faktem, nie zadaniem, a zbieranie takich pozycji zamieniłoby kafelek w liczbę, której nikt nigdy nie sprowadzi do zera. Marcowe spotkania nadal widać w Kalendarzu po przejściu do tego miesiąca.',
          'Gdy wszystkie cztery liczby są zerem, kafelki ustępują miejsca jednemu zielonemu zdaniu: „Nic nie czeka…”. Cztery zera kazałyby je przeliczyć, żeby się tego domyślić.',
        ],
        where: ['Pulpit'],
        steps: [
          {
            do: 'Wejdź na „Pulpit”.',
            then: 'Górę strony zajmuje panel „Spotkania — do zrobienia” na własnym tle: ilustracja, ile rzeczy czeka, jakie jest najbliższe spotkanie, pod tym cztery kafelki. Panel kończy się miękkim zaokrągleniem, a pod nim — już na zwykłym tle — znajomy pasek miesiąca z księgowaniami.',
          },
          {
            do: 'Kliknij „Otwórz Kalendarz” w banerze sekcji.',
            then: 'Przechodzisz do Kalendarza bez żadnego filtra — po prostu do modułu.',
          },
          {
            do: 'Kliknij kafelek z niezerową liczbą, np. „Wysyłka po terminie”.',
            then: 'Otwiera się Kalendarz na bieżącym miesiącu, z włączonym tym filtrem — u góry widać zaznaczony przełącznik.',
          },
          {
            do: 'Wyłącz przełącznik u góry Kalendarza, żeby wrócić do wszystkich spotkań.',
            then: 'Filtr gaśnie; następne wejście z pulpitu włączy go od nowa.',
          },
        ],
        expect: [
          'Kafelek z zerem jest przygaszony i nieklikalny — rząd nie zmienia kształtu, kiedy liczby się zmieniają.',
          'Kolory są te same co w Kalendarzu i każdy stan ma swój: czerwony — wysyłka po terminie, pomarańczowy — zmieniony termin, indygo — dokumenty niewysłane, niebieski — termin wstępny.',
        ],
      },
      {
        id: 'uzytkownicy-imie-nazwisko',
        kind: 'new',
        icon: 'users',
        title: 'Ustawienia → Użytkownicy: imię i nazwisko dla każdego konta',
        summary:
          'Nowa sekcja w Ustawieniach z listą wszystkich kont mających dostęp do aplikacji. Przy każdym wpisujesz imię i nazwisko — i od tej chwili aplikacja posługuje się nimi zamiast adresem e-mail.',
        details: [
          'Konta zakłada się w panelu Supabase i aplikacja tylko je odczytuje — dlatego tej listy nie da się tu poszerzyć ani skrócić, a nowa osoba pojawia się na niej sama, gdy dostanie dostęp. Aplikacja dokłada jedyną rzecz, której konto o sobie nie wie: jak ta osoba się nazywa.',
          'Imię i nazwisko są osobnymi polami aplikacji, niezależnymi od nazwy zapisanej w samym koncie Supabase. Dzięki temu zmiana hasła ani żadna operacja na koncie nie wyczyści tego, co tu wpiszesz.',
          'Nadawać imiona może każda zalogowana osoba — to jedno biuro pracujące na jednej bazie, więc osobne role administratorów byłyby rusztowaniem wokół listy kilku osób.',
          'Lista siedzi na samym dole Ustawień, w zwiniętej sekcji „ADMIN”, razem z przełącznikiem „NIE UŻYWAĆ — POMIŃ AKCEPTACJĘ”. Imiona nadaje się raz na osobę, a tego przełącznika nie należy ruszać wcale — żadne z dwojga nie ma czego szukać w toku codziennych ustawień.',
        ],
        where: ['Ustawienia', 'ADMIN', 'Użytkownicy'],
        steps: [
          {
            do: 'Wejdź w „Ustawienia” w menu po lewej i przewiń na sam dół, do zwiniętej sekcji „ADMIN”.',
            then: 'Sekcja jest domyślnie zamknięta — obok napisu „ADMIN” widnieje podpowiedź, co jest w środku.',
          },
          {
            do: 'Kliknij „ADMIN”, żeby ją rozwinąć.',
            then: 'Pierwszą kartą w środku są „Użytkownicy”: lista kont — kółko z inicjałami, nazwa osoby, pod nią adres e-mail, a Twoje własne konto jest podpisane „to Ty”.',
          },
          {
            do: 'W kolumnie „Imię” wpisz imię, w „Nazwisko” — nazwisko.',
            then: 'Przycisk „Zapisz” w tym wierszu przestaje być wyszarzony. Dopóki nic nie zmieniłaś, jest nieaktywny.',
          },
          {
            do: 'Kliknij „Zapisz” w tym wierszu (albo po prostu naciśnij Enter w jednym z dwóch pól).',
            then: 'Na górze pojawi się zielony komunikat „Zapisano: Imię Nazwisko”, a wiersz od razu pokazuje nową nazwę. Pod listą widać licznik „Nazwanych osób: 3 z 5”.',
          },
          {
            do: 'Chcesz usunąć nazwę? Wyczyść oba pola i zapisz.',
            then: 'Osoba wraca do wyświetlania jako adres e-mail.',
          },
        ],
        expect: [
          'Sekcja „ADMIN” wraca do stanu zamkniętego przy każdym wejściu w Ustawienia.',
          'Lista jest wspólna dla wszystkich instalacji — nazwa wpisana u Ciebie jest widoczna dla wszystkich, tak samo jak banki czy adresy.',
          'Kolejność listy idzie po nazwie, nie po adresie e-mail, i uwzględnia polskie znaki.',
          'Imiona i nazwiska wchodzą do kopii zapasowej — po przywróceniu kopii wracają, dopasowane po adresie e-mail. W podsumowaniu kopii pojawia się nowa pozycja „nazwy użytkowników”.',
        ],
        note: {
          type: 'warning',
          text: 'Ta wersja wymaga jednorazowej aktualizacji bazy (supabase/app-users-imie-nazwisko.sql). Bez niej sekcja „Użytkownicy” zgłosi błąd zapisu.',
        },
      },
      {
        id: 'powitanie-siemanko',
        kind: 'new',
        icon: 'sparkles',
        title: 'Powitanie pod logo FileFunky',
        summary:
          'Tuż pod logo, nad wszystkimi modułami, aplikacja wita Cię imieniem: „SIEMANKO” drobnym rozstrzelonym drukiem, pod tym Twoje imię dużą czcionką, a pod nim — od prawej — krótka kreska. Podpis i kreska mają kolor bieżącego miesiąca, ten sam, którym podbarwiony jest pasek miesiąca na pulpicie.',
        details: [
          'To pierwsza rzecz w menu — aplikacja otwiera się i zwraca do człowieka, zamiast od razu do danych. Imię bierze z Ustawień → Użytkownicy; dopóki nikt Cię nie nazwał, używa początku Twojego adresu e-mail.',
          'Powitanie nie ma ramki ani tła: w kolumnie pozycji menu każde pudełko czytałoby się jako kolejny przycisk do klikania. Trzymają je trzy elementy i dużo powietrza — podpis, imię, kreska.',
          'Kolor idzie za porą roku: wrzesień i październik są ciepłe, rdzawe, zima chłodna i błękitna, listopad szary, grudzień świerkowy. To te same dwanaście kolorów, które podbarwiają pasek miesiąca na pulpicie, więc menu i pulpit mówią o tej samej porze roku.',
          'Na dole menu został sam „Wyloguj”. Wcześniej był tam jeden wiersz „Wyloguj (adres@e-mail)” — odczytanie, kim jesteś, i zakończenie sesji dzieliły jeden przycisk.',
        ],
        where: ['Menu boczne'],
        steps: [
          {
            do: 'Spójrz pod logo FileFunky w menu po lewej.',
            then: 'Zobaczysz „SIEMANKO” w kolorze bieżącego miesiąca, pod tym swoje imię, a pod nim — dosuniętą do prawej — krótką kreskę, która przy uruchomieniu rozciąga się do swojej długości.',
          },
          {
            do: 'Nie widzisz swojego imienia, tylko fragment adresu e-mail? Nikt Cię jeszcze nie nazwał.',
            then: 'Wejdź w Ustawienia → Użytkownicy, wpisz swoje imię i nazwisko, zapisz — powitanie zmieni się od razu, bez restartu aplikacji.',
          },
          {
            do: 'Zwiń menu przyciskiem z trzema kreskami u góry.',
            then: 'Powitanie znika: wąski pasek jest z założenia tylko na ikony. Adres e-mail, na który jesteś zalogowana, pokazuje dymek nad „Wyloguj”.',
          },
        ],
        expect: [
          'Logo FileFunky nad powitaniem jest teraz mniejsze, a odstępy w nagłówku ciaśniejsze — menu zaczyna się o ~50 px wyżej, więc mniej pozycji ucieka pod przewijanie.',
          'Powitanie pojawia się dopiero, gdy aplikacja odczyta Twoje imię — dzięki temu nie mruga najpierw adresem e-mail, a potem imieniem.',
          'Bardzo długie imię zostanie przycięte wielokropkiem, żeby nie rozpychało menu.',
          'Kolor zmienia się sam pierwszego dnia nowego miesiąca — także wtedy, gdy aplikacja została włączona przez noc.',
        ],
      },
      {
        id: 'nawigacja-wstecz',
        kind: 'new',
        icon: 'arrow-right',
        title: 'Wstecz i do przodu, jak w przeglądarce',
        summary:
          'Nad menu, obok przycisku zwijania, są dwie strzałki: wracają do poprzedniego ekranu i idą z powrotem. Działa też Alt+← / Alt+→ oraz boczne przyciski myszy.',
        details: [
          'Aplikacja nie ma paska adresu, więc do tej pory „wróć tam, gdzie byłam” trzeba było odtworzyć z pamięci — zwłaszcza po wejściu w historię z pulpitu albo w szablony z mailingu.',
          'Historia pamięta nie tylko ekran, ale i zakładkę: cofnięcie z „Konwerter → Historia” wraca na „Konwerter → Konwersja”, a nie tylko do modułu. Zapamiętuje 50 ostatnich miejsc.',
          'Dymek nad strzałką mówi, gdzie ona prowadzi („Wstecz: Kalendarz → Lokalizacje”), bo w aplikacji bez paska adresu to jedyny sposób, żeby wiedzieć to przed kliknięciem.',
          'Skróty klawiszowe są wyłączone w trakcie pisania — Alt+← w polu tekstowym zostaje zwykłym skrótem pola.',
        ],
        where: ['Menu boczne', 'u góry'],
        steps: [
          {
            do: 'Poklikaj po kilku ekranach, np. Pulpit → Kalendarz → Ustawienia.',
            then: 'Strzałka „w lewo” nad menu przestaje być wyszarzona.',
          },
          {
            do: 'Kliknij strzałkę w lewo (albo naciśnij Alt+←).',
            then: 'Wracasz na Kalendarz — dokładnie na tę zakładkę, na której byłaś.',
          },
          {
            do: 'Kliknij strzałkę w prawo (albo Alt+→).',
            then: 'Idziesz z powrotem do Ustawień.',
          },
          {
            do: 'Zwiń menu przyciskiem z trzema kreskami.',
            then: 'Strzałki układają się w słupek pod przyciskiem i działają dalej.',
          },
        ],
        expect: [
          'Kliknięcie pozycji menu, na której już jesteś, nie tworzy nowego wpisu w historii.',
          'Historia żyje tak długo jak uruchomiona aplikacja — po restarcie startuje od pulpitu.',
        ],
      },
      {
        id: 'kalendarz-po-nazwisku',
        kind: 'improved',
        icon: 'calendar',
        title: 'W Kalendarzu wybierasz osobę, nie skrzynkę',
        summary:
          'Lista uczestników spotkania pokazuje imiona i nazwiska. Adres e-mail zsuwa się do drugiego planu — zostaje jako podpowiedź pod nazwą i nadal działa w wyszukiwaniu.',
        details: [
          'Nazwisko jest tym, czym ludzie posługują się mówiąc o spotkaniu, a adres e-mail bywa nieoczywisty — dwa konta z podobnym adresem to dokładnie ta sytuacja, w której łatwo dodać nie tę osobę.',
          'E-mail nie znika: pokazuje się pod nazwą i pozostaje w wyszukiwaniu, więc gdy dwie osoby mają to samo imię, nadal masz czym je rozróżnić.',
          'Osoby zapisane na spotkaniu przechowują nazwę z chwili zapisu. Późniejsza zmiana imienia nie przepisuje tego, kto — jak mówi zapis — był na spotkaniu w zeszłym miesiącu.',
        ],
        where: ['Kalendarz', 'Nowe spotkanie', 'Uczestnicy'],
        steps: [
          {
            do: 'Otwórz „Kalendarz” i kliknij dwukrotnie dowolny dzień.',
            then: 'Otworzy się formularz nowego spotkania.',
          },
          {
            do: 'Rozwiń „Dodaj uczestnika…” w sekcji „Uczestnicy”.',
            then: 'Na liście widać imiona i nazwiska, a pod każdym — drobnym drukiem — adres e-mail.',
          },
          {
            do: 'Nie widzisz czyjegoś nazwiska, tylko adres e-mail? Ta osoba nie została jeszcze nazwana.',
            then: 'Wejdź w Ustawienia → Użytkownicy, wpisz jej imię i nazwisko, wróć do Kalendarza — będzie już na liście pod nazwą.',
          },
        ],
        expect: [
          'Wyszukiwanie w rozwijanej liście działa i po nazwisku, i po adresie e-mail.',
          'Spotkania zapisane przed tą wersją pokazują to, co miały zapisane wcześniej — nic nie zostało nadpisane.',
        ],
      },
      {
        id: 'aktualizacje-co-godzine',
        kind: 'improved',
        icon: 'refresh',
        title: 'Sprawdzanie aktualizacji co godzinę, także w trakcie pracy',
        summary:
          'Nowa wersja jest wyszukiwana nie tylko przy uruchomieniu, ale też raz na godzinę, dopóki aplikacja jest włączona. A „Później” mówi wprost, czym grozi praca na starszej wersji.',
        details: [
          'Aplikację często zostawia się otwartą przez wiele dni. Do tej pory jedno sprawdzenie przy starcie oznaczało, że o poprawce wydanej w środę dowiadywałaś się w poniedziałek — albo dopiero przy zgłaszaniu błędu, który był już naprawiony.',
          'Aktualizacja nie jest tu opcją estetyczną: pliki księgowe muszą pasować do bieżących zasad w DOM, a poprawki dotyczą też rozpoznawania wpłat i przypisywania mieszkań. Dlatego „Później” nie zamyka już okienka po cichu.',
        ],
        where: ['Okienko w prawym górnym rogu'],
        steps: [
          {
            do: 'Pracuj normalnie. Gdy ukaże się nowa wersja, w prawym górnym rogu pojawi się okienko „Dostępna nowa wersja”.',
            then: 'Zobaczysz numer nowej wersji oraz przyciski „Pobierz” i „Później”.',
          },
          {
            do: 'Kliknij „Pobierz”, żeby zaktualizować od razu.',
            then: 'Windows: aplikacja pobierze aktualizację, zainstaluje ją i uruchomi się ponownie. macOS: otworzy się strona z plikiem DMG i instrukcją.',
          },
          {
            do: 'Kliknij „Później”, jeśli nie możesz teraz przerwać pracy.',
            then: 'Okienko zmieni się w ostrzeżenie „Aktualizacja jest konieczna” z opisem, czym grozi zostanie na starszej wersji.',
          },
          {
            do: 'W ostrzeżeniu wybierz „Aktualizuj teraz” albo „Rozumiem, pracuję dalej”.',
            then: '„Rozumiem, pracuję dalej” zamyka okienko, ale przypomnienie wróci przy następnym sprawdzeniu — najpóźniej po godzinie.',
          },
        ],
        expect: [
          'Sprawdzanie działa w wersji zainstalowanej (nie w trybie deweloperskim) i nie wchodzi w drogę trwającemu pobieraniu — w jego czasie godzinowe przypomnienie milczy.',
          'Nie musisz nic włączać: działa od tej wersji samo.',
          'Przycisk „Sprawdź aktualizacje” w Ustawieniach nadal działa jak dotąd, gdy chcesz sprawdzić natychmiast.',
        ],
        note: {
          type: 'warning',
          text: 'Praca na starszej wersji może powodować niewłaściwe działanie aplikacji — błędy konwersji, brak nowych banków i poprawek. Widzisz ostrzeżenie? Zaktualizuj przy pierwszej okazji.',
        },
      },
      {
        id: 'wygasla-sesja-komunikat',
        kind: 'fixed',
        icon: 'shield',
        title: 'Wygasła sesja zamiast błędu „Bank not found”',
        summary:
          'Kiedy logowanie do chmury przestaje być ważne, aplikacja przerywa pracę, wraca na ekran logowania i wyjaśnia dlaczego — zamiast pokazywać błędy, które sugerują zepsute dane.',
        details: [
          'Wspólne dane — banki, adresy, kontrahenci, historia, kalendarz — leżą w chmurze i są widoczne tylko dla zalogowanego użytkownika. Po wygaśnięciu sesji baza nie zwracała błędu, tylko pustą odpowiedź, więc aplikacja czytała to jako „takiego banku nie ma” i pisała „Bank not found”. Nic nie było zepsute: brakowało wyłącznie ważnego logowania, dlatego przelogowanie natychmiast pomagało.',
          'Teraz każde zapytanie bez ważnej sesji jest zatrzymywane z polskim komunikatem, a aplikacja przestaje udawać zalogowaną: znika menu boczne z „Wyloguj”, a na jego miejsce wraca ekran logowania z żółtą ramką i wyjaśnieniem.',
          'Konwersja pliku sprawdza sesję jeszcze przed odczytem banku, więc o wygaśnięciu dowiadujesz się od razu po wrzuceniu pliku, a nie w połowie przetwarzania.',
        ],
        where: ['Ekran logowania'],
        steps: [
          {
            do: 'Pracuj normalnie. Jeśli sesja wygaśnie, aplikacja sama wróci na ekran logowania.',
            then: 'Nad polami e-mail i hasło pojawi się żółta ramka: „Sesja wygasła i aplikacja wylogowała Cię automatycznie…”.',
          },
          {
            do: 'Wpisz e-mail i hasło, kliknij „Zaloguj”.',
            then: 'Wracasz do aplikacji, dane z chmury znów się wczytują, a ramka znika.',
          },
          {
            do: 'Jeśli komunikat zastał Cię w trakcie konwersji, wrzuć plik ponownie po zalogowaniu.',
            then: 'Konwersja przechodzi normalnie — przerwana próba nie zapisała pliku księgowego ani wpisu w historii.',
          },
        ],
        expect: [
          'Ten sam komunikat zobaczysz przy uruchomieniu aplikacji, jeśli sesja wygasła między jednym a drugim otwarciem.',
          'Kliknięcie „Wyloguj” samodzielnie nie pokazuje żadnego ostrzeżenia — to Twoja decyzja, nie awaria.',
          'Automatyczna kopia zapasowa nie zapisze się już jako pusta, gdy zabraknie sesji: zamiast pliku bez danych zostaje ostrzeżenie w logu (Ustawienia → „Otwórz folder logów”).',
        ],
        note: {
          type: 'tip',
          text: 'Jeśli komunikat wraca zaraz po każdym zalogowaniu, sprawdź datę i godzinę na komputerze — przesunięty zegar potrafi unieważnić logowanie.',
        },
      },
      {
        id: 'pulpit-postep-i-krok',
        kind: 'fixed',
        icon: 'bar-chart',
        title: 'Pulpit liczy wspólnoty, a nie pliki',
        summary:
          'Pasek „Zaksięgowane w DOM”, podsumowanie nad nim i zdanie z następnym krokiem mierzą teraz jedną rzecz: wspólnoty. Wcześniej każde z nich liczyło co innego, a jedna z tych liczb brała się z niczego, co dałoby się sprawdzić.',
        details: [
          'Pasek pokazywał pliki: „12 z 37 plików”. To 37 była liczbą plików księgowych, jakie akurat udało się wygenerować w tym miesiącu — mianownik rósł więc w trakcie pracy, a pasek mógł stać na 100% w miesiącu, w którym połowa wspólnot nie miała ani jednego pliku. Teraz mianownikiem są wszystkie wspólnoty, tak samo jak w kafelkach i na liście, a 100% pojawia się dopiero, gdy każda jest odklikana w DOM.',
          'Podsumowanie otwierało się liczbą „63 wspólnoty”, którą była cała książka adresowa — plus wiersz „Bez przypisanej wspólnoty”, który wspólnotą nie jest. W nagłówku „Wrzesień 2026” mówiło to 63 niezależnie od tego, czy wrzesień miał robotę dla sześćdziesięciu, czy dla czterech. Teraz pisze, ile wspólnot ma w tym miesiącu księgowanie i ile zostaje bez oznaczenia w DOM.',
          'Zdanie z następnym krokiem liczyło pliki tych konwersji, które się wykonały. W miesiącu, gdzie połowa wspólnot nie ma jeszcze żadnego pliku, „zostało plików: 37” pokazywało ułamek tego, co faktycznie zostało. Liczy teraz to samo co pasek: wszystkie wspólnoty minus zaksięgowane.',
          'Dzięki temu zdanie i pasek nie mogą się rozejść: „miesiąc domknięty” pada dokładnie wtedy, gdy pasek pokazuje 100%, bo obie liczby są tą samą różnicą.',
          'Wspólnota usunięta z książki adresowej, która ma robotę w tym miesiącu, wchodzi do mianownika — jej praca jest prawdziwa i widnieje na liście. Wiersz „Bez przypisanej wspólnoty” nie wchodzi, bo nie jest wspólnotą.',
        ],
        where: ['Pulpit'],
        steps: [
          {
            do: 'Wejdź na „Pulpit” i przeczytaj pasek miesiąca od góry.',
            then: 'Pod nazwą miesiąca: ile wspólnot ma księgowanie i ile zostaje bez oznaczenia w DOM. Pod tym jedno zdanie z następnym krokiem, a najniżej pasek „Zaksięgowane w DOM” z „31 z 63 wspólnot” i procentem.',
          },
          {
            do: 'Zaznacz w DOM wszystko, co zostało w tym miesiącu.',
            then: 'Licznik w zdaniu i wypełnienie paska schodzą razem do zera i do 100%, a zdanie zmienia kolor na zielony.',
          },
          {
            do: 'Przełącz się na miesiąc z nieudaną konwersją.',
            then: 'Zdanie ustępuje miejsca błędom: „Najpierw błędy — konwersji do poprawienia: 2”, bo miesiąc z błędem nie jest skończony, nawet jeśli nie ma już czego odklikać.',
          },
        ],
        expect: [
          'Liczba wspólnot bez oznaczenia pojawia się w dwóch miejscach — w podsumowaniu i w zdaniu pod nim. To ta sama liczba: podsumowanie ją pokazuje, zdanie mówi, co z nią zrobić.',
          'To samo jest na zakładce „Księgowania” w Konwerterze, bo to ten sam ekran. Liczby idą za wybranym miesiącem, nie za bieżącym.',
        ],
      },
      {
        id: 'kalendarz-scroll-dnia',
        kind: 'fixed',
        icon: 'calendar',
        title: 'Panel dnia przewija się osobno od strony',
        summary:
          'Dzień z wieloma spotkaniami przewija się teraz we własnym panelu, zamiast przewijać cały ekran razem z siatką miesiąca.',
        details: [
          'Panel dnia miał własny suwak, ale nie miał wysokości, o którą mógłby się oprzeć: strona rosła razem z listą spotkań, więc przewijało się wszystko naraz i siatka miesiąca uciekała w górę.',
          'Teraz widok Kalendarza wypełnia okno dokładnie, a przewijają się dwa panele w środku: siatka miesiąca i lista wybranego dnia. Nagłówek z miesiącem i pasek narzędzi zostają na miejscu.',
          'Na bardzo niskim oknie panele nie ściskają się w nieskończoność — poniżej pewnej wysokości przewija się cała strona, tak jak dawniej.',
        ],
        where: ['Kalendarz'],
        steps: [
          {
            do: 'Wybierz dzień z kilkoma spotkaniami.',
            then: 'Lista po prawej przewija się sama, a nazwa miesiąca i przyciski nawigacji zostają widoczne.',
          },
        ],
        expect: [
          'Siatka miesiąca ma własny suwak, z przyklejonym paskiem dni tygodnia — bez zmian.',
        ],
      },
    ],
  },
  {
    version: '6.5.0',
    date: '2026-09-02',
    title: 'Dwa nowe ekrany: pulpit „Księgowania” i „Kalendarz”',
    tagline:
      'Aplikacja otwiera się teraz na pulpicie: u góry pasek z nazwą miesiąca i jego własną grafiką, pod nim cztery kategorie do klikania (niezaksięgowane, oczekujące na DOM, oznaczone w DOM, błędy), a niżej wspólnoty — każda jako pełnej szerokości wiersz z liczbami po prawej i dużym zielonym przyciskiem „Zaksięguj w DOM”. Drugą nowością jest „Kalendarz” tuż pod pulpitem: cały miesiąc jak na ściennym kalendarzu, a obok panel wybranego dnia. Spotkanie zaczynasz od typu i wspólnoty — tytuł składa się z nich sam — a uczestników dobierasz z kont, które mają dostęp do aplikacji.',
    stats: [
      { value: '2', label: 'nowe ekrany w menu' },
      { value: 'pulpit', label: 'nowy start aplikacji' },
      { value: '1 klik', label: 'zaksięgowanie wspólnoty w DOM' },
      { value: '12', label: 'grafik — po jednej na miesiąc' },
    ],
    highlights: [
      {
        id: 'pulpit-ksiegowania',
        kind: 'new',
        icon: 'home',
        title: 'Pulpit: pierwszy ekran po uruchomieniu',
        summary:
          'Aplikacja startuje na „Pulpicie” — widoku księgowań wybranego miesiąca od strony wspólnot. W menu po lewej jest on na samej górze, nad „Kalendarzem” i „Konwerterem”.',
        details: [
          'Pytanie, z którym siada się do pracy, brzmi „co jeszcze zostało w tym miesiącu”, a nie „jaki plik wrzucić”. Pulpit odpowiada na nie od razu po włączeniu: bez klikania, bez szukania w historii.',
          'Ten sam widok jest dodatkowo zakładką w „Konwerterze” (obok „Konwersja” i „Historia”), żeby po skonwertowaniu plików nie trzeba było wracać do menu. To jeden i ten sam ekran — wybrany miesiąc i kategoria są wspólne, więc przechodząc między nimi wracasz do tego samego miejsca.',
          'Księgowaniem jest wygenerowany plik księgowy — to jedyna miara, jaką aplikacja przyjmuje. Konwersja zakończona błędem nic nie wygenerowała, więc nie liczy się jako zrobiona i jest pokazywana osobno.',
        ],
        where: ['Menu boczne', 'Pulpit'],
        steps: [
          {
            do: 'Uruchom aplikację.',
            then: 'Otworzy się „Pulpit” z bieżącym miesiącem: pasek miesiąca, kafelki kategorii, pasek postępu i lista wspólnot.',
          },
          {
            do: 'Chcesz wrócić tu z innego widoku? Kliknij „Pulpit” na samej górze menu po lewej.',
            then: 'Wracasz do tego samego miesiąca i tej samej kategorii, na której skończyłaś.',
          },
        ],
        expect: [
          'Lista pokazuje wszystkie wspólnoty z widoku „Adresy” — także te, dla których w tym miesiącu nie było jeszcze żadnej konwersji, bo to one są „do zrobienia”.',
          'Konwersje sprzed tej wersji też trafiają do właściwej wspólnoty: nazwa wygenerowanego pliku zaczyna się od nazwy wspólnoty i po niej są rozpoznawane. Czego nie da się przypisać, ląduje w wierszu „Bez przypisanej wspólnoty” i nie znika.',
        ],
      },
      {
        id: 'pasek-miesiaca',
        kind: 'new',
        icon: 'calendar',
        title: 'Pasek miesiąca — z nazwą miesiąca i jego własną grafiką',
        summary:
          'U góry pulpitu jest nazwa miesiąca dużą czcionką, obok niej rysunek pory roku (inny dla każdego z dwunastu miesięcy), a w jednej linii obok: strzałki, wybór miesiąca z listy, „Dziś” i odświeżanie.',
        details: [
          'Cały widok dotyczy jednego miesiąca, więc miesiąc jest tytułem tego ekranu — nie napisem „Księgowania” w kącie. Grafika i delikatny kolor tła zmieniają się razem z nim, więc od razu wiadomo, że przełączenie się udało: styczeń to bałwan, marzec krokusy w śniegu, lipiec parasol na plaży, październik dynia, grudzień choinka.',
          'Pod paskiem miesiąca jest pasek postępu „Zaksięgowane w DOM” — procent plików tego miesiąca, które są już oznaczone.',
        ],
        where: ['Pulpit', 'pasek miesiąca'],
        steps: [
          {
            do: 'Kliknij strzałkę ‹ po lewej stronie nazwy miesiąca.',
            then: 'Cały pulpit — grafika, kafelki, pasek postępu i lista — przeskakuje na poprzedni miesiąc.',
          },
          {
            do: 'Chcesz skoczyć dalej? Rozwiń nazwę miesiąca i wybierz go z listy.',
            then: 'Lista podpowiada miesiące, w których cokolwiek się działo, oraz bieżący.',
          },
          {
            do: 'Kliknij „Dziś”, żeby wrócić do bieżącego miesiąca. Przycisk z kółeczkiem obok odświeża dane.',
            then: 'Odświeżenie nie czyści ekranu — dane po prostu się aktualizują, np. gdy ktoś z zespołu oznaczał pliki w tym samym czasie.',
          },
        ],
        expect: [
          'Wiersz z nazwą miesiąca zawiera też podsumowanie: ile wspólnot, ile plików księgowych i ile czeka na DOM.',
        ],
      },
      {
        id: 'kategorie-ksiegowan',
        kind: 'new',
        icon: 'bar-chart',
        title: 'Cztery kategorie, w których liczą się wspólnoty',
        summary:
          'Kafelki pod paskiem miesiąca to filtry: „Wszystkie”, „Niezaksięgowane”, „Oczekujące na DOM”, „Oznaczone w DOM”, „Błędy”. Każdy liczy wspólnoty — nie pliki — więc liczba na kafelku to dokładnie tyle wierszy, ile zobaczysz po kliknięciu.',
        details: [
          '„Niezaksięgowane” to wspólnoty, dla których w tym miesiącu nie powstał żaden plik księgowy. „Oczekujące na DOM” to te, które plik mają, ale nie jest jeszcze (w całości) oznaczony. „Oznaczone w DOM” to zamknięte tematy. „Błędy” to wspólnoty, przy których konwersja się nie udała, więc pliku nie ma wcale.',
          'Liczby dotyczące plików — ile ich powstało i ile jest oznaczonych — są w pasku miesiąca i na pasku postępu. Jedna jednostka na kafelkach, druga w pasku: dzięki temu żadna liczba nie znaczy dwóch rzeczy naraz.',
        ],
        where: ['Pulpit', 'kafelki kategorii'],
        steps: [
          {
            do: 'Kliknij kafelek „Oczekujące na DOM”.',
            then: 'Na liście zostają tylko wspólnoty z plikiem bez oznaczenia; kafelek zostaje podświetlony, żeby było jasne, że widzisz wycinek.',
          },
          {
            do: 'Zawężaj dalej polem wyszukiwania pod kafelkami — po nazwie wspólnoty, nazwie pliku, banku.',
            then: 'Wyszukiwanie działa razem z kategorią, a wiersze pasujące do frazy rozwijają się same.',
          },
          {
            do: 'Kolejność zmienisz listą po prawej: „Do zrobienia najpierw”, „Alfabetycznie”, „Ostatnia aktywność”.',
            then: 'Domyślnie na górze są błędy, potem wspólnoty czekające na DOM, dalej te bez pliku, a na końcu zamknięte.',
          },
          {
            do: 'Oznaczaj spokojnie kolejne wspólnoty — lista nie przestawia się pod kursorem.',
            then: 'Wiersz, który oznaczyłaś, zostaje dokładnie tam, gdzie był: robi się zielony i zmienia status na „W DOM”, ale nie ucieka na koniec listy ani nie znika, nawet gdy przestał pasować do wybranego kafelka. Gdy kolejność przestanie się zgadzać z wybranym sortowaniem, obok listy sortowania pojawia się przycisk „Przesortuj”.',
          },
          {
            do: 'Skończyłaś partię i chcesz poukładać listę na nowo? Kliknij „Przesortuj” (albo kółeczko odświeżania w pasku miesiąca).',
            then: 'Lista układa się od nowa według wybranego sortowania i kafelka — oznaczone wspólnoty schodzą na dół albo wypadają z filtra.',
          },
          {
            do: 'Wróć do pełnej listy kafelkiem „Wszystkie”.',
            then: 'Znów widzisz wszystkie wspólnoty tego miesiąca.',
          },
        ],
        expect: [
          'Kafelki liczą wybrany miesiąc, nie całą historię — po przełączeniu miesiąca liczby zmieniają się razem z listą.',
          'Kolejność układa się na nowo także wtedy, gdy zmienisz kafelek, sortowanie, frazę w wyszukiwaniu albo miesiąc — czyli zawsze, gdy sama o to poprosisz.',
        ],
      },
      {
        id: 'wiersz-wspolnoty',
        kind: 'new',
        icon: 'map-pin',
        title: 'Wspólnota to jeden wiersz na całą szerokość',
        summary:
          'Nazwa i status po lewej, liczby (pliki / w DOM / czeka / błędy) po prawej, obok nich mały pasek postępu, a na końcu duży zielony przycisk „Zaksięguj w DOM”. Kolorowa krawędź z lewej mówi, w jakim stanie jest wspólnota.',
        details: [
          'Wiersz jest szeroki i jednoznaczny: te same informacje w tych samych miejscach w każdej wspólnocie, więc listę da się przelecieć wzrokiem, a nie czytać po kolei.',
          'Pod nazwą jest linia z bankiem i datą ostatniej konwersji. Jeśli w tym miesiącu nie było żadnej, pisze, kiedy było ostatnie księgowanie tej wspólnoty — albo że nie było go nigdy.',
        ],
        where: ['Pulpit', 'lista wspólnot'],
        steps: [
          {
            do: 'Kliknij duży zielony przycisk „Zaksięguj w DOM” po prawej stronie wiersza.',
            then: 'Wszystkie nieoznaczone pliki tej wspólnoty z tego miesiąca dostają znacznik naraz — liczba na przycisku mówi z góry, ilu plików to dotyczy. Wiersz robi się zielony i zmienia status na „W DOM”.',
          },
          {
            do: 'Gdy wszystko jest już oznaczone, na miejscu przycisku jest napis „Zaksięgowane w DOM” i mały link „Zdejmij”.',
            then: 'Link zdejmuje oznaczenia z całej wspólnoty, razem z datą i podpisem osoby, która je postawiła.',
          },
          {
            do: 'Kliknij w wiersz (albo w strzałkę po lewej), żeby zobaczyć pliki.',
            then: 'Wiersz rozwija się w listę: kolumny „Data”, „Plik wejściowy → plik księgowy”, „Akcje” i — po prawej stronie każdej linii — „W DOM” z własnym przyciskiem „Zaksięguj w DOM” dla tego jednego pliku.',
          },
        ],
        expect: [
          'Wspólnota bez pliku księgowego nie ma przycisku — nie ma czego księgować, dopóki plik nie powstanie.',
          'Znaczniki zapisują się we wspólnej bazie, razem z datą i adresem e-mail osoby, która je postawiła, więc cały zespół widzi to samo.',
        ],
      },
      {
        id: 'pliki-w-wierszu',
        kind: 'new',
        icon: 'file-check',
        title: 'W rozwiniętym wierszu: z jakiego wyciągu powstał który plik',
        summary:
          'Każdy plik to jedna linia: data, para „plik wejściowy → plik księgowy” do otwarcia jednym kliknięciem, „Podgląd” i skrót do historii, a na samym końcu linii własny przycisk „Zaksięguj w DOM” — dla tego jednego pliku.',
        details: [
          'To ta sama konwersja, którą widzisz w zakładce „Historia” — tylko pokazana od strony wyniku. Strzałka między kafelkami mówi wprost, który wyciąg dał który plik księgowy.',
        ],
        where: ['Pulpit', 'wspólnota', 'lista plików'],
        steps: [
          {
            do: 'Kliknij lewy kafelek z nazwą wyciągu.',
            then: 'Otworzy się plik wejściowy, z którego powstało księgowanie.',
          },
          {
            do: 'Kliknij prawy kafelek z nazwą pliku księgowego.',
            then: 'Otworzy się wygenerowany plik księgowy — ten sam, który wgrywasz do DOM.',
          },
          {
            do: 'Oznaczasz pojedynczy plik? Kliknij zielony przycisk „Zaksięguj w DOM” na końcu tej linii.',
            then: 'Ten sam przycisk co dla całej wspólnoty, tylko dla jednego pliku: linia od razu robi się zielona, w miejscu przycisku pojawia się napis „W DOM” z linkiem „Zdejmij”, a w linii — data oznaczenia i kto je postawił. Reszta plików wspólnoty zostaje nietknięta.',
          },
          {
            do: 'Pomyłka? Kliknij „Zdejmij” pod napisem „W DOM” w tej samej linii.',
            then: 'Oznaczenie schodzi tylko z tego pliku, razem z datą i podpisem; wraca przycisk „Zaksięguj w DOM”.',
          },
          {
            do: 'Chcesz zobaczyć tę konwersję w kontekście dnia i banku? Kliknij ikonę zegara („Pokaż w historii”).',
            then: 'Aplikacja przechodzi do „Konwerter → Historia” i wpisuje nazwę tego pliku w wyszukiwanie, więc wpis jest od razu rozwinięty.',
          },
        ],
        expect: [
          'Pliki otwierają się z dysku komputera, na którym powstały. Jeśli konwersję zrobił ktoś inny na swoim komputerze, zobaczysz „Plik nie istnieje lub został usunięty” — sam wpis i znacznik DOM pozostają widoczne dla wszystkich.',
          'Nieudana konwersja nie ma przycisku — na jego miejscu jest czerwona plakietka „Błąd”, a w linii treść błędu zamiast pliku księgowego.',
        ],
        note: {
          type: 'tip',
          text: 'Znaczniki DOM wchodzą do kopii zapasowej i do eksportu historii do pliku, więc przenoszą się na inny komputer razem z resztą danych.',
        },
      },
      {
        id: 'historia-zapamietuje-wspolnote',
        kind: 'improved',
        icon: 'clipboard',
        title: 'Historia konwersji zapamiętuje wspólnotę',
        summary:
          'Każda konwersja zapisuje teraz w historii, dla której wspólnoty była zrobiona — także ta zatwierdzona na ekranie akceptacji i ta, która skończyła się błędem.',
        details: [
          'Dotąd historia pamiętała plik, bank i konwerter, ale nie adres — wspólnotę dało się odczytać tylko z nazwy wygenerowanego pliku. Teraz adres jest zapisany wprost, razem z nazwą wspólnoty, więc pulpit grupuje wpisy pewnie, a nie po nazwie pliku.',
          'Nazwa jest zapisywana obok numeru celowo: po odtworzeniu kopii zapasowej wspólnoty dostają nowe numery, a nazwa zostaje ta sama — i po niej wpisy wracają na swoje miejsce.',
        ],
        where: ['Pulpit'],
        expect: [
          'Konwersje z błędem także dostają adres, więc widać, przy której wspólnocie trzeba wrócić do pliku.',
          'Starsze wpisy nie znikają: gdy adresu nie ma, jest odczytywany z nazwy wygenerowanego pliku, a gdy i to nie wychodzi — wpis trafia do wiersza „Bez przypisanej wspólnoty”.',
        ],
      },
      {
        id: 'kalendarz-modul',
        kind: 'new',
        icon: 'calendar',
        title: 'Kalendarz: miesiąc po lewej, wybrany dzień po prawej',
        summary:
          'W menu po lewej, zaraz pod „Pulpitem”, jest nowa pozycja „Kalendarz”. Otwiera siatkę miesiąca — tydzień od poniedziałku — a obok niej panel, który pokazuje wszystkie szczegóły dnia, na który klikniesz.',
        details: [
          'Kalendarz zajmuje całą wysokość okna — tygodnie dzielą ją między siebie, więc pod miesiącem nie ma pustego miejsca. Gdy tygodnie są naprawdę zajęte, siatka przewija się zamiast ściskać kratki.',
          'W kratce dnia mieszczą się najwyżej trzy spotkania, bo więcej przestaje być czytelne — resztę zwija w „+2 więcej”, a kliknięcie tego napisu pokazuje cały dzień w panelu obok.',
          'W kratce każde spotkanie zostaje jedną linią, więc dłuższa nazwa jest przycięta wielokropkiem — całą przeczytasz najechaniem na nią myszką, bez klikania i bez rozpychania kalendarza.',
          'Do wyboru są dwie podpowiedzi. Domyślnie działa zwykła systemowa: pokazuje godzinę i pełną nazwę, ale trzeba na nią chwilę poczekać. W „Ustawieniach” (sekcja „Wygląd”) możesz włączyć „Podpowiedź spotkania w kalendarzu” — wtedy pojawia się natychmiast i jest w niej więcej: godzina, cała nazwa, typ, wspólnota, lista uczestników i początek notatki.',
          'Miesiąc przełączasz strzałkami przy jego nazwie, tak samo jak na „Pulpicie”. Wybrany miesiąc zostaje zapamiętany — jeśli przejdziesz do innego modułu i wrócisz, wracasz do tego samego miesiąca.',
          'Na dole panelu jest lista „Najbliższe spotkania”, licząc od teraz — także z innych miesięcy. Kliknięcie pozycji z tej listy przenosi kalendarz na jej miesiąc i dzień.',
        ],
        where: ['Menu boczne', 'Kalendarz', 'Kalendarz'],
        steps: [
          {
            do: 'Kliknij „Kalendarz” w menu po lewej.',
            then: 'Otworzy się bieżący miesiąc. Dzisiejszy dzień ma numer w kolorowym kółku, a wybrany dzień jest obramowany.',
          },
          {
            do: 'Kliknij dowolny dzień w siatce.',
            then: 'Panel po prawej zmienia nagłówek na ten dzień i pokazuje jego spotkania — albo informację, że tego dnia nic nie ma.',
          },
          {
            do: 'Kliknij konkretne spotkanie w kratce dnia.',
            then: 'Panel po prawej podświetla to spotkanie ramką, więc od razu widać, o które z kilku chodzi.',
          },
          {
            do: 'Kliknij to samo spotkanie dwukrotnie.',
            then: 'Otwiera się formularz edycji tego spotkania — bez szukania przycisku „Edytuj” w panelu obok.',
          },
          {
            do: 'Kliknij dwukrotnie puste miejsce w dowolnym dniu.',
            then: 'Otwiera się formularz nowego spotkania z datą już ustawioną na ten dzień.',
          },
          {
            do: 'Chcesz zawęzić widok? Wpisz frazę w pole wyszukiwania nad kalendarzem.',
            then: 'Zostają tylko spotkania pasujące nazwą, wspólnotą, notatką, typem lub adresem e-mail uczestnika — w siatce i w panelu jednocześnie.',
          },
        ],
        expect: [
          'Kalendarz jest wspólny dla całego zespołu: spotkanie dodane na jednym komputerze widzą wszyscy zalogowani. Przy każdym spotkaniu widać, kto je dodał.',
          'Natychmiastowa podpowiedź po najechaniu na spotkanie jest domyślnie wyłączona — włącza się ją w „Ustawieniach” → „Wygląd” → „Podpowiedź spotkania w kalendarzu”. Ustawienie jest lokalne, każdy na swoim komputerze decyduje sam.',
          'Przycisk z kółeczkiem przy nazwie miesiąca odświeża dane bez czyszczenia ekranu — przydaje się, gdy ktoś dopisywał spotkania w tym samym czasie.',
        ],
      },
      {
        id: 'kalendarz-nowe-spotkanie',
        kind: 'new',
        icon: 'clock',
        title: 'Nowe spotkanie: najpierw typ i adres, tytuł pisze się sam',
        summary:
          'Najszybciej: kliknij dwukrotnie dzień w kalendarzu. Można też przyciskiem „Nowe spotkanie” nad kalendarzem albo znakiem „+”, który pojawia się w kratce dnia po najechaniu na nią myszką. Formularz zaczyna od dwóch pól: typu spotkania i adresu wspólnoty. Z nich sam składa tytuł — „Zebranie wspólnoty — ul. Puławska 116” — który możesz nadpisać.',
        details: [
          'Typ i adres to jedyne dwie rzeczy, o których naprawdę decydujesz, a nazwa spotkania to prawie zawsze ich powtórzenie. Dlatego są pierwsze, a tytuł powstaje z nich: zmieniasz typ albo adres i tytuł zmienia się razem z nimi. W momencie, w którym zaczniesz pisać w polu tytułu, przestaje się aktualizować — pod polem widać, że jest już wpisany ręcznie, a obok napisu „Nazwa spotkania” pojawia się „Odtwórz z typu i adresu”, gdy chcesz wrócić do podpowiedzi.',
          'Gdy wypełnisz tylko jedno z dwóch pól, tytułem zostaje to jedno — sam myślnik bez drugiej połowy byłby gorszy niż krótka nazwa. Oba pola są opcjonalne: spotkanie wewnętrzne nie musi mieć wspólnoty.',
          'Godzina „do” jest opcjonalna — spotkanie bez podanego końca to po prostu punkt w dniu. Przy nowym spotkaniu podpowiada się godzina o jedną godzinę późniejsza niż początek, a gdy przesuniesz początek za koniec, koniec przesuwa się sam.',
          'Wspólnotę wybierasz z tej samej listy adresów, z której korzysta konwerter — pole ma wyszukiwanie, więc wystarczy wpisać dwie litery nazwy. Nazwa wspólnoty zapisuje się razem ze spotkaniem, nie tylko odnośnik do niej, więc spotkanie pozostaje czytelne nawet po odtworzeniu kopii zapasowej albo po usunięciu adresu z listy.',
        ],
        where: ['Kalendarz', 'Nowe spotkanie'],
        steps: [
          {
            do: 'Kliknij dwukrotnie dzień, w którym ma być spotkanie. (Można też najechać na kratkę i kliknąć „+” w jej prawym górnym rogu.)',
            then: 'Otworzy się formularz z datą już ustawioną na ten dzień.',
          },
          {
            do: 'Wybierz „Typ spotkania” z pierwszej listy.',
            then: 'W polu „Nazwa spotkania” od razu pojawia się nazwa typu. Jeśli nie masz jeszcze żadnego typu, formularz podpowie zakładkę „Typy spotkań”.',
          },
          {
            do: 'Obok wybierz wspólnotę w polu „Adres / wspólnota” — wpisz dwie litery nazwy, żeby ją znaleźć.',
            then: 'Tytuł uzupełnia się do pełnej postaci: „typ — adres”.',
          },
          {
            do: 'Tytuł Ci nie pasuje? Kliknij w pole i popraw je.',
            then: 'Od tej chwili tytuł jest Twój — zmiana typu albo adresu go nie nadpisze. Wrócisz do podpowiedzi linkiem „Odtwórz z typu i adresu”.',
          },
          {
            do: 'Ustaw godzinę „od”, a jeśli chcesz — także „do”. Godzinę „do” możesz zostawić puste.',
          },
          {
            do: 'Na koniec kliknij „Dodaj”.',
            then: 'Kalendarz przeskakuje na dzień tego spotkania i podświetla je w panelu — od razu widać, że się zapisało.',
          },
        ],
        expect: [
          'Spotkanie zmienisz dwuklikiem na nim w kalendarzu albo przyciskiem „Edytuj” pod nim w panelu po prawej. Usuwa się je przyciskiem „Usuń” obok — z potwierdzeniem, bo nie da się tego cofnąć.',
          'Przy edycji tytuł zachowuje się rozsądnie: jeśli był złożony z typu i adresu, dalej za nimi chodzi; jeśli ktoś wpisał go ręcznie, zostaje nietknięty.',
          'Jeśli przy edycji przeniesiesz spotkanie na inny miesiąc, kalendarz sam przełączy się na ten miesiąc po zapisaniu.',
        ],
        note: {
          type: 'tip',
          text: 'Pole „Opis / notatki” to dobre miejsce na miejsce spotkania, agendę albo listę rzeczy do przygotowania — jest pokazywane w całości w panelu dnia.',
        },
      },
      {
        id: 'kalendarz-typy',
        kind: 'new',
        icon: 'clipboard',
        title: 'Typy spotkań definiujesz sam — razem z kolorem',
        summary:
          'Druga zakładka modułu, „Typy spotkań”, to Twój własny słownik: sam decydujesz, jakie rodzaje spotkań prowadzi biuro. Każdy typ ma nazwę, kolor i opcjonalny opis.',
        details: [
          'Kolor jest częścią typu, nie pojedynczego spotkania — dzięki temu w siatce miesiąca od razu widać, czego dotyczy dany dzień, bez czytania nazw. Do wyboru jest dziesięć kolorów, które są czytelne w jasnym i ciemnym motywie, a obok nich pole na własny kolor.',
          'Kolorowe przyciski nad kalendarzem to filtry typów: kliknięcie zostawia tylko spotkania tego typu, kolejne kliknięcie zdejmuje filtr.',
          'Kolumna „Spotkania” w tabeli typów pokazuje, ile spotkań korzysta z danego typu — zanim go usuniesz, wiesz, ilu spotkań to dotknie.',
        ],
        where: ['Kalendarz', 'Typy spotkań'],
        steps: [
          {
            do: 'W module „Kalendarz” kliknij zakładkę „Typy spotkań” u góry.',
            then: 'Zobaczysz tabelę typów — na początku pustą.',
          },
          {
            do: 'Kliknij „Dodaj typ” i wpisz nazwę, np. „Zebranie wspólnoty”.',
          },
          {
            do: 'Wybierz kolor, klikając jeden z kwadracików.',
            then: 'Pod spodem widzisz podgląd: dokładnie tak ten typ będzie wyglądał w kalendarzu.',
          },
          {
            do: 'Kliknij „Dodaj”, a potem wróć na zakładkę „Kalendarz”.',
            then: 'Nowy typ jest już na liście w formularzu spotkania i jako kolorowy filtr nad kalendarzem.',
          },
        ],
        expect: [
          'Usunięcie typu nie usuwa spotkań — zostają, tylko bez typu (w kalendarzu jako „Bez typu”). Aplikacja ostrzega o tym i podaje liczbę takich spotkań.',
          'Dwa typy o tej samej nazwie nie przejdą — byłyby nie do rozróżnienia na listach.',
        ],
      },
      {
        id: 'kalendarz-uczestnicy',
        kind: 'new',
        icon: 'users',
        title: 'Uczestnicy z kont, które mają dostęp do aplikacji',
        summary:
          'W formularzu spotkania jest pole „Uczestnicy”. Lista do wyboru to konta założone dla Waszego zespołu — te same, którymi logujecie się do aplikacji. Nie trzeba przepisywać adresów e-mail, a całe biuro dodasz jednym kliknięciem.',
        details: [
          'Przy napisie „Uczestnicy” są dwa skróty: „Dodaj wszystkich” wstawia wszystkie konta naraz (w nawiasie widać ile), a „Wyczyść” zdejmuje całą listę. Zebranie zarządu jest zwykle dla całego biura, więc nie ma sensu wybierać piętnastu osób po jednej.',
          'Pole ma wyszukiwanie, więc wystarczy wpisać kilka liter imienia albo adresu. Każde kliknięcie dopisuje kolejną osobę pod polem, a krzyżyk przy nazwisku ją zdejmuje. Twoje własne konto jest oznaczone dopiskiem „(Ty)”.',
          'Uczestnicy zapisują się razem ze spotkaniem — także ich adres e-mail i nazwa. Dzięki temu lista obecności starego spotkania pozostaje czytelna, nawet jeśli ktoś w międzyczasie przestanie mieć konto.',
          'Uczestnika znajdziesz też wyszukiwaniem nad kalendarzem: wpisany adres e-mail zostawia w widoku tylko spotkania, w których ta osoba bierze udział.',
        ],
        where: ['Kalendarz', 'Nowe spotkanie', 'Uczestnicy'],
        steps: [
          {
            do: 'W formularzu spotkania kliknij pole „Dodaj uczestnika…”.',
            then: 'Rozwinie się lista kont z polem wyszukiwania na górze.',
          },
          {
            do: 'Wpisz kilka liter, żeby zawęzić listę, i kliknij osobę.',
            then: 'Osoba pojawia się jako plakietka pod polem; lista do wyboru przestaje ją proponować.',
          },
          {
            do: 'Pomyłkę zdejmiesz krzyżykiem na plakietce.',
          },
          {
            do: 'Spotkanie jest dla wszystkich? Kliknij „Dodaj wszystkich” przy napisie „Uczestnicy”.',
            then: 'Wszystkie konta pojawiają się jako plakietki; „Wyczyść” obok zdejmuje je z powrotem.',
          },
        ],
        expect: [
          'Lista uczestników pokazuje się przy spotkaniu w panelu dnia — po nazwie, a gdy konto jej nie ma, po adresie e-mail.',
          'Jeśli lista kont jest pusta, formularz to napisze. Nowe konta zakłada administrator w panelu Supabase — aplikacja ich nie tworzy.',
        ],
        note: {
          type: 'warning',
          text: 'Dodanie uczestnika nie wysyła powiadomienia ani zaproszenia — to zapis w kalendarzu, nie e-mail. Do wysyłki wiadomości służy moduł „Mailing”.',
        },
      },
      {
        id: 'kalendarz-w-kopii',
        kind: 'improved',
        icon: 'shield',
        title: 'Spotkania i typy spotkań wchodzą do kopii zapasowej',
        summary:
          'Kalendarz jest objęty tym samym backupem co reszta danych: codzienna kopia i ręczny eksport zapisują spotkania i typy spotkań, a odtworzenie kopii je przywraca.',
        details: [
          'W podsumowaniu kopii — tym, które pokazuje się po utworzeniu backupu i przed odtworzeniem — są teraz dwie nowe pozycje: „typy spotkań” i „spotkania”.',
          'Oznaczenia „w DOM” z pulpitu też jadą w kopii: razem z każdym wpisem historii zapisuje się, czy jest zaksięgowany, kiedy został oznaczony i przez kogo.',
          'Po odtworzeniu kopii spotkania trafiają z powrotem do właściwych wspólnot: powiązanie odtwarza się po nazwie wspólnoty, bo numery adresów po odtworzeniu są inne. Tak samo działa to już w „Księgowaniach”.',
        ],
        where: ['Ustawienia', 'Kopia zapasowa'],
        expect: [
          'Kopie zapasowe zrobione starszymi wersjami dalej działają — po prostu nie zawierają spotkań, a ich odtworzenie nie rusza tych, które są w bazie.',
        ],
      },
    ],
  },
  {
    version: '6.3.0',
    date: '2026-09-01',
    title: 'Jeden płatnik, kilka lokali — reguła pyta, na który zaksięgować',
    tagline:
      'Właściciel dwóch lokali płaci za oba z jednego konta, tym samym opisem. Reguła lokalu mogła dotąd wskazać tylko jeden lokal, więc drugą wpłatę trzeba było poprawiać ręcznie przy każdym wyciągu. Teraz w regule wpisujesz wszystkie lokale takiego płatnika, a na ekranie akceptacji wybierasz jednym kliknięciem, o który lokal chodzi w danej wpłacie. Drugi duży wątek tego wydania to Mailing: pola dynamiczne są w treści pigułkami nie do rozjechania, opis i wartość można rozdzielić na dwie kolumny tabeli, a samo pole ma teraz jednostkę („zł/m²”) i typ — tekst, data albo godzina.',
    stats: [
      { value: 'kilka', label: 'lokali w jednej regule' },
      { value: '1 klik', label: 'wybór lokalu w akceptacji' },
      { value: '0', label: 'wpłat na zgadnięty lokal' },
      { value: '3 typy', label: 'wartości pola w mailingu' },
    ],
    highlights: [
      {
        id: 'kilka-lokali-w-regule',
        kind: 'new',
        icon: 'building',
        title: 'Reguła lokalu może wskazywać więcej niż jeden lokal',
        summary:
          'W formularzu reguły zamiast jednego pola „Numer lokalu” jest lista lokali: przyciskiem „Dodaj kolejny lokal” dopisujesz drugi, trzeci i każdy następny, a przy każdym z nich możesz podać własne konto lokalu.',
        details: [
          'Reguła lokalu rozpoznaje płatnika po frazie z opisu przelewu — najczęściej po nazwisku. Jeśli ten sam właściciel ma w tej wspólnocie dwa lokale i płaci za oba tak samo, fraza mówi kto zapłacił, ale nie za co. Dotąd reguła musiała wybrać jeden lokal, więc wpłaty za drugi lądowały na koncie pierwszego albo trzeba je było co miesiąc przypisywać ręcznie.',
          'Kolejność lokali w regule jest tą samą kolejnością, w jakiej zobaczysz je do wyboru na ekranie akceptacji — warto ustawić najczęstszy lokal jako pierwszy.',
          'Lokal z literą (np. 17A) nadal wymaga podania konta — aplikacja nie zgaduje, jak Twoja wspólnota numeruje takie lokale. Reguła bez konta dla takiego lokalu nie zapisze się i powie dlaczego.',
        ],
        where: ['Menu boczne', 'Adresy', 'Reguły lokali'],
        steps: [
          {
            do: 'Wejdź w „Adresy” i przy wybranej wspólnocie kliknij „Reguły lokali”.',
            then: 'Otworzy się lista reguł. Kolumna „Lokale” pokazuje teraz wszystkie lokale danej reguły — jeden pod drugim, a obok, w tej samej linii, konto każdego z nich.',
          },
          {
            do: 'Kliknij „Dodaj regułę” (albo „Edytuj” przy istniejącej) i wpisz frazę, np. nazwisko płatnika.',
            then: 'Pod frazą jest sekcja „Lokale” z jednym wierszem: numer lokalu i konto lokalu.',
          },
          {
            do: 'Kliknij „Dodaj kolejny lokal” i wpisz drugi numer. Powtórz dla każdego lokalu tego płatnika.',
            then: 'Każdy wiersz ma własne pole konta i własny kosz do usunięcia. Konto zostaw puste, jeśli ma być domyślne (prefiks + numer dopełniony zerami, np. 204-000031).',
          },
          {
            do: 'Zapisz regułę przyciskiem „Zapisz”.',
            then: 'Aplikacja sprawdzi, czy ten sam lokal nie został wpisany dwa razy i czy każdy lokal z literą ma podane konto.',
          },
        ],
        expect: [
          'Reguła z jednym lokalem działa dokładnie jak dotąd — wpłata dostaje numer lokalu i pojawia się do akceptacji z gotowym „Akceptuj”.',
          'Reguła z kilkoma lokalami niczego nie księguje sama: wpłata czeka na Twój wybór na ekranie akceptacji.',
          'Wszystkie lokale reguły wchodzą do kopii zapasowej i do eksportu adresów do pliku TXT, więc przenoszą się razem z resztą konfiguracji. Plik z regułą jednolokalową otwiera się bez zmian także w starszej wersji aplikacji.',
        ],
      },
      {
        id: 'wybor-lokalu-w-akceptacji',
        kind: 'new',
        icon: 'map-pin',
        title: 'Na ekranie akceptacji wybierasz lokal z listy z reguły',
        summary:
          'Wpłata dopasowana regułą z kilkoma lokalami pokazuje niebieską ramkę „WYBIERZ LOKAL” z kafelkiem na każdy lokal z reguły. Na kafelku widzisz numer lokalu i konto, na które pójdzie kwota — jedno kliknięcie i wpłata jest przypisana.',
        details: [
          'Aplikacja nie proponuje tu żadnego lokalu „na start” i nie podpowiada domyślnego. Gdyby zgadywała, najczęściej trafiałaby dobrze — a kilka razy w roku zaksięgowałaby czynsz na konto drugiego lokalu tego samego właściciela, w sposób niewidoczny w pliku księgowym. Dlatego wybór należy do Ciebie.',
          'Do wyboru dostajesz dokładnie te lokale, które ma reguła — nic więcej. Jeśli wpłata jest jednak za coś innego, pola „Numer mieszkania”, „Konto lokalu” i „Pozostałe przychody” pod ramką działają jak zwykle; użycie któregokolwiek z nich anuluje wybór z reguły.',
          'Kafelek lokalu z literą, dla którego reguła nie podaje konta, jest nieaktywny — nie ma na co księgować. Ramka mówi wtedy, żeby dopisać konto w regule („Edytuj powiązanie”) albo wpisać je ręcznie w polu „Konto lokalu”.',
        ],
        where: ['Menu boczne', 'Konwerter', 'Akceptacja'],
        steps: [
          {
            do: 'Przekonwertuj wyciąg jak zawsze i wejdź na ekran akceptacji.',
            then: 'Wpłata od płatnika z regułą wielolokalową ma w miejscu ramki z numerem lokalu niebieską ramkę „WYBIERZ LOKAL”, a pod nią kafelki: duży numer lokalu i pod nim konto, np. „31” i „204-000031”.',
          },
          {
            do: 'Kliknij kafelek właściwego lokalu.',
            then: 'Ramka zmienia się na fioletową „Lokal wybrany z reguły”, wybrany kafelek jest obramowany, a na dole widzisz „W pliku księgowym: 204-000031”. Karta transakcji robi się fioletowa jak przy każdym ręcznym przypisaniu.',
          },
          {
            do: 'Pomyliłeś się? Kliknij inny kafelek albo „Wyczyść wybór lokalu”.',
            then: 'Wpłata wraca do stanu „czeka na wybór”. Przyciski „Oznacz jako nierozpoznane” i „Do wyjaśnienia” są nieaktywne, dopóki wybór jest aktywny — najpierw go wyczyść.',
          },
          {
            do: 'Chcesz dopisać do reguły kolejny lokal bez wychodzenia z akceptacji? Kliknij „Edytuj powiązanie”.',
            then: 'Formularz reguły ma tę samą listę lokali z przyciskiem „Dodaj kolejny lokal”. Po zapisaniu ramka od razu pokazuje nowy zestaw lokali do wyboru.',
          },
          {
            do: 'Dokończ akceptację i wygeneruj plik księgowy jak zwykle.',
          },
        ],
        expect: [
          'Wpłata, przy której nikt nie wybrał lokalu, trafia do sekcji „NIEROZPOZNANE” pliku księgowego — nigdy na jeden z lokali reguły „w ciemno”.',
          'W pliku księgowym wybrany lokal ląduje na koncie widocznym na kafelku: z reguły, jeśli reguła je podaje, albo domyślnym (prefiks + numer dopełniony zerami).',
          'Wybór dotyczy tylko tej jednej wpłaty. Kolejny przelew od tego samego płatnika znów zapyta, bo znów może być za którykolwiek z jego lokali.',
        ],
      },
      {
        id: 'reguly-dzialaja-od-razu',
        kind: 'improved',
        icon: 'refresh',
        title: 'Zmiana w regule działa od najbliższej konwersji',
        summary:
          'Wpłaty rozpoznane przez regułę nie są już zapamiętywane w pamięci podręcznej. Poprawiony numer lokalu, dopisane konto albo dodany drugi lokal działają od razu na następnym wyciągu — nie trzeba czekać, aż wpis się przedawni.',
        details: [
          'Pamięć podręczna jest sprawdzana przed regułami, więc raz zapamiętana odpowiedź przesłaniała późniejszą zmianę reguły dla tego samego płatnika. Przy jednym lokalu dawało to zaskakujące „poprawiłem regułę, a nic się nie zmieniło”; przy kilku lokalach wpłata w ogóle nie zapytałaby o wybór.',
          'Nic nie trzeba czyścić ani ustawiać — dopasowanie reguły to zwykłe szukanie frazy w tekście, więc liczenie go za każdym razem nic nie kosztuje. Pamięć podręczna dalej oszczędza wywołania AI dla pozostałych wpłat.',
        ],
        expect: [
          'Po zmianie reguły wystarczy przekonwertować wyciąg ponownie — nowa wersja reguły zadziała natychmiast.',
        ],
      },
      {
        id: 'pola-dynamiczne-jako-pigulki',
        kind: 'improved',
        icon: 'mail',
        title: 'Pola dynamiczne w mailingu są pigułkami, nie tekstem w nawiasach',
        summary:
          'W tytule i treści wiadomości pole dynamiczne wygląda jak kolorowa pigułka z nazwą pola, a nie jak {{Nazwa pola}}. Pigułki nie da się przypadkiem rozjechać — Backspace usuwa całe pole, nigdy pół nawiasu.',
        details: [
          'Nawiasy klamrowe łatwo było uszkodzić: skasowana jedna klamra albo literówka w nazwie i pole cicho przestawało się podstawiać — w wysłanym mailu zostawało „{{Zaliczka}}” zamiast kwoty. Pigułka jest jednym elementem: albo jest cała, albo jej nie ma.',
          'Pole, którego nie ma w słowniku „Pola dynamiczne”, jest czerwoną pigułką od razu w treści — nie trzeba wypatrywać ostrzeżenia pod formularzem.',
          'Zapis się nie zmienił: w bazie, w historii wysyłek i w PDF-ie dalej siedzi ten sam tekst z nawiasami, więc stare szablony otwierają się bez żadnej przeróbki i od razu z pigułkami.',
        ],
        where: ['Menu boczne', 'Mailing', 'Szablony'],
        steps: [
          {
            do: 'Wejdź w „Mailing” → „Szablony” i kliknij „Edytuj” przy dowolnym szablonie.',
            then: 'Pola dynamiczne w tytule i w treści są teraz pigułkami z nazwą pola. Najedź na pigułkę — podpowiedź mówi, co robi kliknięcie.',
          },
          {
            do: 'Ustaw kursor w treści i wybierz pole z listy „Wstaw pole…” w pasku narzędzi.',
            then: 'Pigułka wskakuje dokładnie tam, gdzie stał kursor, a nie na początek pisma.',
          },
          {
            do: 'Chcesz usunąć pole? Postaw kursor za pigułką i naciśnij Backspace.',
            then: 'Znika całe pole, jednym naciśnięciem.',
          },
        ],
        expect: [
          'Wysyłany mail i PDF wyglądają dokładnie tak samo jak wcześniej — zmienił się tylko wygląd edytora.',
          'Wklejenie tekstu z nawiasami (np. z maila od kogoś) też zamienia je w pigułki.',
        ],
      },
      {
        id: 'opis-i-wartosc-pola-osobno',
        kind: 'new',
        icon: 'table',
        title: 'Opis pola w jednej kolumnie, wartość w drugiej',
        summary:
          'Jedno pole dynamiczne można teraz wstawić w trzech wariantach: całe (stałe zdanie i kwota razem), sam opis albo samą wartość. Dzięki temu w tabeli narysowanej w treści wstawiasz opis „Zimna woda” do kolumny A, a kwotę do kolumny B — z tego samego pola.',
        details: [
          'Do tej pory pole podstawiało się zawsze jako „stałe zdanie + wartość”, jednym ciągiem. W tabeli to nie działało: nic w mailu nie przeniesie połowy takiego tekstu za krawędź komórki, więc tabelę z opisami w jednej kolumnie i kwotami w drugiej dawała tylko wbudowana „Tabela pól” — z jej stałym układem dwóch kolumn.',
          'Teraz układ tabeli rysujesz sam: dowolna liczba kolumn, nagłówki, tekst między komórkami — a pola dynamiczne wstawiasz do tych komórek, do których chcesz.',
          'Wartość wpisujesz przy wysyłce tak samo jak dotąd, raz na pole. Jeśli w piśmie użyłeś wyłącznie opisu pola, aplikacja nie pyta o jego wartość — nie byłoby jej gdzie pokazać.',
        ],
        where: ['Menu boczne', 'Mailing', 'Szablony'],
        steps: [
          {
            do: 'W edytorze treści szablonu kliknij ikonę tabeli, ustaw np. 2 kolumny i 4 wiersze, i kliknij „Wstaw tabelę”.',
            then: 'W treści pojawia się pusta tabela z widocznymi obramowaniami.',
          },
          {
            do: 'Ustaw kursor w pierwszej komórce lewej kolumny. W pasku narzędzi, przy „Wstaw:”, kliknij „opis” i wybierz pole, np. „Zimna woda”.',
            then: 'W komórce pojawia się pigułka „Zimna woda” z dopiskiem „opis” — w wysłanym mailu będzie tu samo stałe zdanie tego pola.',
          },
          {
            do: 'Przejdź do komórki obok, przy „Wstaw:” kliknij „wartość” i wybierz to samo pole.',
            then: 'Pigułka ma dopisek „wartość” — tu wejdzie sama kwota wpisana przy wysyłce.',
          },
          {
            do: 'Powtórz dla kolejnych wierszy. Pomyliłeś wariant? Kliknij pigułkę.',
            then: 'Pigułka przełącza się po kolei: całość → opis → wartość.',
          },
          {
            do: 'Zapisz szablon, wejdź w „Mailing”, wybierz go i wpisz wartości pól.',
            then: 'Podgląd pod formularzem pokazuje gotową tabelę: opisy w jednej kolumnie, kwoty w drugiej.',
          },
        ],
        expect: [
          'Jedno pole to nadal jedna wartość do wpisania przy wysyłce, nawet jeśli w piśmie stoi w dwóch komórkach.',
          'Wbudowana „Tabela pól” działa bez zmian — jeśli jej układ Ci wystarcza, nic nie musisz przestawiać.',
          'Pole bez stałego zdania wstawione jako „opis” pokazuje swoją nazwę, żeby komórka nie została pusta.',
        ],
      },
      {
        id: 'jednostka-pola-dynamicznego',
        kind: 'new',
        icon: 'mail',
        title: 'Pole dynamiczne ma własną jednostkę — przy wysyłce wpisujesz samą liczbę',
        summary:
          'W formularzu pola dynamicznego doszło pole „Jednostka”, np. „zł/m²”. Jednostka dopisuje się w treści zaraz po wartości: wpisujesz przy wysyłce „20”, a w liście jest „20 zł/m²”.',
        details: [
          'Jednostka jest tą częścią kwoty, która nie zmienia się między wysyłkami — a mimo to trzeba ją było co miesiąc wklepywać razem z liczbą, przy każdej pozycji z osobna. Wystarczyło raz napisać „20 zł/m2” zamiast „20 zł/m²” i jedno pismo miało dwa różne zapisy tej samej stawki.',
          'Jednostka jest opcjonalna. Pole bez jednostki działa dokładnie jak dotąd, więc żadnego istniejącego pola ani szablonu nie trzeba poprawiać.',
          'Wpisana wartość i jednostka są sklejane spacją, więc jednostkę wpisujesz bez wiodącej spacji — samo „zł/m²”.',
          'Jednostka dopisuje się tylko wtedy, gdy wartość jest wypełniona. Pominięta pozycja zostaje pusta, zamiast pokazać w piśmie samo „zł/m²”.',
        ],
        where: ['Menu boczne', 'Mailing', 'Pola dynamiczne'],
        steps: [
          {
            do: 'Wejdź w „Mailing” → „Pola dynamiczne” i kliknij „Dodaj pole” (albo „Edytuj” przy istniejącym).',
            then: 'Pod „Stałym zdaniem” jest nowe pole „Jednostka”.',
          },
          {
            do: 'Wpisz jednostkę, np. „zł/m²”.',
            then: 'Podgląd pod formularzem od razu pokazuje, co pojawi się w treści: „350,00 zł/m²” dla przykładowej wartości — czyli jednostka stoi po wartości.',
          },
          {
            do: 'Zapisz pole przyciskiem „Zapisz”.',
            then: 'Na liście pól doszła kolumna „Jednostka”, więc od razu widzisz, które pola ją mają.',
          },
          {
            do: 'Wejdź w „Mailing”, wybierz szablon używający tego pola i wpisz wartość — samą liczbę, np. „20”.',
            then: 'Obok pola do wpisania widnieje jednostka („zł/m²”), a podgląd pisma pokazuje „20 zł/m²”.',
          },
        ],
        expect: [
          'Jednostka wchodzi wszędzie tam, gdzie wchodzi wartość: w zdanie pola, we wstawkę „wartość”, w kolumnę kwot „Tabeli pól” i w PDF.',
          'W „Historii wysyłek” kwoty są pokazane z jednostką z chwili wysyłki — późniejsza zmiana jednostki w słowniku nie przepisuje tego, co już poszło.',
          'Jednostki wchodzą do kopii zapasowej razem z polami. Kopia zrobiona starszą wersją wczytuje się bez zmian — pola po prostu nie mają jednostki.',
        ],
      },
      {
        id: 'typ-pola-data-godzina',
        kind: 'new',
        icon: 'calendar',
        title: 'Pole dynamiczne może być datą albo godziną',
        summary:
          'W formularzu pola doszedł przełącznik „Typ wartości”: tekst, data albo godzina. Przy wysyłce pole typu „data” wybierasz z kalendarza, a „godzina” z zegara — w liście wychodzi zawsze „14.09.2026” i „18:00”, w jednym zapisie.',
        details: [
          'Termin zebrania czy dzień wejścia nowej stawki był dotąd zwykłym tekstem, więc w jednym piśmie potrafiło stanąć „14.09.2026”, w drugim „14 września”, a w trzecim „14/09/26” — literówka w dacie w piśmie do jednostki jest kosztowna, bo nikt jej nie zweryfikuje. Kalendarz nie pozwala wpisać dnia, którego nie ma.',
          'To wybór dla całej wysyłki, tak samo jak każda inna wartość pola: jedna data trafia do wszystkich zaznaczonych wspólnot. Pole zakłada się raz („Termin zebrania”) i używa co miesiąc z nową datą.',
          'Nie mylić z wbudowanym polem „Data”, które podstawia dzisiejszą datę i o nic nie pyta. Tutaj datę wybierasz Ty — i może być dowolna, także przyszła.',
          'Data i godzina nie mają jednostki, więc przy tych dwóch typach pole „Jednostka” znika z formularza. Wszystkie dotychczasowe pola są typu „tekst” i działają bez żadnej zmiany.',
        ],
        where: ['Menu boczne', 'Mailing', 'Pola dynamiczne'],
        steps: [
          {
            do: 'Wejdź w „Mailing” → „Pola dynamiczne” i kliknij „Dodaj pole”.',
            then: 'Pod „Stałym zdaniem” jest przełącznik „Typ wartości” z trzema pozycjami: tekst, data, godzina. Nowe pole startuje jako „tekst”.',
          },
          {
            do: 'Wpisz nazwę, np. „Termin zebrania”, stałe zdanie „Zebranie odbędzie się dnia:” i kliknij „data”.',
            then: 'Podgląd pod formularzem pokazuje „Zebranie odbędzie się dnia: 14.09.2026”, a pole „Jednostka” znika — data jej nie potrzebuje.',
          },
          {
            do: 'Zapisz pole. Tak samo załóż drugie, np. „Godzina zebrania” z typem „godzina”.',
            then: 'Na liście pól pod nazwą widnieje typ („data”, „godzina”), więc od razu wiadomo, które pole o co poprosi.',
          },
          {
            do: 'Wstaw oba pola do szablonu i wejdź w „Mailing” → wybierz ten szablon.',
            then: 'W sekcji „Wartości pól dynamicznych” pole daty ma kalendarz, a pole godziny — zegar. Nie ma czego wpisać z ręki.',
          },
          {
            do: 'Wybierz datę i godzinę, po czym zerknij na podgląd pisma.',
            then: 'W treści widnieje „Zebranie odbędzie się dnia: 14.09.2026” i „18:00”.',
          },
        ],
        expect: [
          'Typ zmienisz w każdej chwili — pole zapisane wcześniej jako tekst wystarczy wyedytować i przełączyć na „data”.',
          'Data i godzina działają wszędzie tam, gdzie zwykła wartość: we wstawce „wartość”, w „Tabeli pól”, w PDF i w historii wysyłek.',
          'Typ pola wchodzi do kopii zapasowej. Kopia zrobiona starszą wersją wczytuje się bez zmian — jej pola są po prostu tekstowe.',
        ],
      },
      {
        id: 'sklejony-kod-pocztowy-w-adresie',
        kind: 'fixed',
        icon: 'alert-triangle',
        title: 'Kod pocztowy sklejony z numerem lokalu nie wysyła już wpłaty na cudze konto',
        summary:
          'W wyciągach, w których bank zapisuje adres płatnika jednym ciągiem — „UL. PUŁAWSKA 116 M.202-620 WARSZAWA” — aplikacja czytała numer lokalu razem z kodem pocztowym i księgowała taką wpłatę na lokal 202 zamiast na lokal 2. Teraz kod pocztowy jest odcinany, a numer lokalu odczytywany poprawnie.',
        details: [
          'Bank wpisuje nazwę, ulicę, kod pocztowy i miasto do jednego pola o stałej szerokości, bez odstępu między nimi. „M.2” i „02-620” sklejają się wtedy w „M.202-620”, a aplikacja brała stąd lokal 202 — z pełną pewnością, bez ostrzeżenia i bez pytania, więc wpłata cicho szła na konto innego właściciela. W jednym wyciągu potrafiło tak przejść 8 z 10 wpłat od mieszkańców.',
          'Rozdzielenie jest pewne, a nie zgadywane: myślnik w kodzie pocztowym stoi zawsze w tym samym miejscu, więc dwie cyfry przed nim należą do kodu, a wszystko wcześniej to numer lokalu. Dlatego działa niezależnie od wielkości budynku — „M.70202-620” to lokal 702 — i dla kodów spoza Warszawy, np. „M.8322-300” to lokal 83 w Krasnymstawie.',
          'Przy okazji zniknęła odwrotna pomyłka: sam kod pocztowy stojący za numerem budynku („Puławska 116 02-620”) był czytany jako lokal 02, czyli lokal 2 — też bez żadnego sygnału, że coś jest nie tak.',
          'Jeśli bank sklei numer lokalu z czymś, czego aplikacja nie umie rozdzielić, wpłata nie księguje się „na oko”. Trafia do sprawdzenia na ekranie akceptacji, a w ostrzeżeniu jest napisane, co dokleiło się do numeru.',
        ],
        where: ['Menu boczne', 'Konwerter', 'Akceptacja'],
        steps: [
          {
            do: 'Przekonwertuj wyciąg jak zawsze i wejdź na ekran akceptacji.',
            then: 'Numery lokali przy wpłatach od mieszkańców zgadzają się z tym, co widać w PDF-ie wyciągu — np. „2”, a nie „202”.',
          },
          {
            do: 'Przejrzyj wpłaty oznaczone do sprawdzenia.',
            then: 'Wpłata, przy której numeru lokalu nie dało się odczytać pewnie, czeka na Twoją decyzję zamiast zaksięgować się sama, i pokazuje, co przykleiło się do numeru.',
          },
        ],
        expect: [
          'Nie trzeba nic czyścić ani przestawiać — poprawka działa od najbliższej konwersji, także dla płatników, których aplikacja zapamiętała wcześniej z błędnym numerem lokalu.',
          'Poprawka dotyczy wszystkich banków, nie tylko BOŚ — sklejone adresy z pozostałych formatów wyciągów są czytane tak samo.',
        ],
        note: {
          type: 'warning',
          text: 'Wyciągi przekonwertowane wcześniejszymi wersjami mogły trafić na zły lokal. Jeśli księgowałeś wyciągi, w których adres płatnika jest sklejony w jeden ciąg, warto sprawdzić numery lokali przy wpłatach mieszkańców.',
        },
      },
      {
        id: 'mailing-czysci-adresatow-po-wyslaniu',
        kind: 'improved',
        icon: 'mail',
        title: 'Po wysłaniu mailingu lista adresatów czyści się sama',
        summary:
          'Wspólnoty, do których mail poszedł, znikają z listy adresatów zaraz po wysyłce. Nie trzeba ich odklikiwać jedna po drugiej, żeby wysłać kolejny mailing, i nie ma jak wysłać drugi raz tego samego maila do tej samej wspólnoty.',
        details: [
          'Dotąd po wysyłce zaznaczenie zostawało takie samo, a mailing wysyła się jednym przyciskiem — wystarczyło poprawić treść i kliknąć „Wyślij”, żeby te same wspólnoty dostały maila po raz drugi.',
          'Wspólnota, do której mail nie doszedł, zostaje na liście zaznaczona. Poprawiasz to, co nie zadziałało (najczęściej adres jednostki miasta), i wysyłasz ponownie — bez szukania jej od nowa w wyszukiwarce adresatów.',
          'Reszta formularza zostaje bez zmian: szablon, wpisane wartości pól, zaznaczone pola do tabeli i załączniki. Kolejny mailing tego samego typu robisz więc tylko przez dobranie nowych wspólnot.',
        ],
        where: ['Menu boczne', 'Mailing', 'Wyślij'],
        steps: [
          {
            do: 'Przygotuj mailing jak zwykle — wybierz szablon, dobierz wspólnoty, wpisz wartości pól i kliknij „Wyślij”.',
            then: 'Po wysyłce pod przyciskiem pojawia się tabela wyników z nazwą każdej wspólnoty i statusem, a sekcja „Adresaci” wyżej jest już pusta — licznik pokazuje „wybrano 0”.',
          },
          {
            do: 'Jeśli przy którejś wspólnocie w wynikach jest czerwony status, przewiń do „Adresaci”.',
            then: 'Właśnie te wspólnoty zostały na liście — gotowe do ponowienia po naprawieniu przyczyny.',
          },
        ],
        expect: [
          'Tabela wyników zostaje na ekranie po wyczyszczeniu adresatów — widzisz, do kogo mail poszedł, także po opróżnieniu listy.',
          'Przycisk „Wyślij” jest nieaktywny, dopóki nie dobierzesz kolejnych adresatów.',
          'Historia mailingów zapisuje się tak jak dotąd — przycisk „Przejdź do historii” nad tabelą wyników.',
        ],
      },
      {
        id: 'mailing-podglad-kazdej-wspolnoty',
        kind: 'new',
        icon: 'eye',
        title: 'Podgląd maila dla każdej wspólnoty osobno',
        summary:
          'W sekcji „Podgląd wiadomości” doszła lista adresatów: wybierasz wspólnotę z rozwijanej listy albo przechodzisz strzałkami „‹ ›” po kolejnych, i widzisz dokładnie ten mail, który do niej poleci — z jej nazwą w tytule i treści oraz adresem skrzynki, na którą trafi.',
        details: [
          'Dotąd podgląd pokazywał zawsze pierwszą zaznaczoną wspólnotę. Mail każdej kolejnej różni się jej nazwą w tytule i w treści oraz skrzynką jednostki ZGN, na którą idzie — przy wysyłce do dwudziestu wspólnot dziewiętnaście listów widziałeś dopiero po wysłaniu, w historii.',
          'Na liście adresatów każdy wiersz ma teraz przycisk z ikoną oka: kliknięcie przenosi podgląd na tę wspólnotę i przewija ekran do podglądu. Wiersz, którego mail jest właśnie na ekranie, zostaje podświetlony.',
          'Wybór wspólnoty w podglądzie nie zmienia niczego w wysyłce — decyduje tylko o tym, który list czytasz. Lista adresatów, treść, wartości pól i załączniki zostają bez zmian.',
        ],
        where: ['Menu boczne', 'Mailing', 'Podgląd wiadomości'],
        steps: [
          {
            do: 'Przygotuj mailing jak zwykle — wybierz szablon i dobierz wspólnoty w sekcji „Wspólnoty i adresaci”.',
            then: 'Sekcja „Podgląd wiadomości” niżej pokazuje mail pierwszej wspólnoty z listy.',
          },
          {
            do: 'W podglądzie rozwiń listę „Podgląd dla wspólnoty” i wybierz wspólnotę — możesz wpisać kilka liter jej nazwy, żeby ją znaleźć.',
            then: 'Tytuł i treść przeliczają się na tę wspólnotę, a nad tytułem widać „Mail poleci na: …” z adresem jej jednostki ZGN.',
          },
          {
            do: 'Klikaj strzałki „‹” i „›” obok listy, żeby przejrzeć wszystkie listy po kolei.',
            then: 'Licznik między strzałkami mówi, na której wspólnocie jesteś, np. „3 z 12”. Po ostatniej wracasz do pierwszej.',
          },
          {
            do: 'Chcesz sprawdzić konkretną wspólnotę z listy adresatów? Kliknij przy niej ikonę oka.',
            then: 'Podgląd przeskakuje na tę wspólnotę, ekran przewija się do podglądu, a jej wiersz na liście adresatów jest podświetlony.',
          },
        ],
        expect: [
          'Podgląd pokazuje to samo, co zostanie wysłane (i zapisane do PDF, jeśli PDF jest włączony) — razem z logo INTER-EJ na górze.',
          'Jeśli usuniesz z listy adresatów wspólnotę, która była w podglądzie, podgląd wróci do pierwszej z listy — nie zostaje pusty.',
          'Przy pustej liście adresatów podgląd działa jak dotąd: w miejscu nazwy wspólnoty widać „[nazwa wspólnoty]”.',
        ],
      },
    ],
  },
  {
    version: '6.2.0',
    date: '2026-08-11',
    title: 'Lokale z literą (17A) już nie trafiają na cudze konto',
    tagline:
      'Wpłata za lokal 17A była rozpoznawana jako lokal 17 i księgowana na konto innego właściciela — bez żadnego ostrzeżenia. Teraz aplikacja widzi literę, sama takiej wpłaty nie księguje i pyta Cię o konto. Do reguł lokali doszło pole „Konto lokalu”, a w akceptacji obok „Numeru mieszkania” jest nowe pole „Konto lokalu”.',
    stats: [
      { value: '17A ≠ 17', label: 'rozróżniane numery lokali' },
      { value: '8', label: 'banków objętych poprawką' },
      { value: '1', label: 'nowe pole w regułach lokali' },
    ],
    highlights: [
      {
        id: 'lokale-z-litera-nie-ksieguja-sie-same',
        kind: 'fixed',
        icon: 'alert-triangle',
        title: 'Lokal z literą nie zaksięguje się sam na numer bez litery',
        summary:
          'Do tej pory z opisu „UL.BOGUNKI 5 M.17A” aplikacja czytała lokal „17”, dawała temu 95% pewności i księgowała wpłatę na 204-000017 — czyli na konto właściciela lokalu 17. Teraz czyta „17A”, wie że nie zna konta takiego lokalu, i zostawia wpłatę w nierozpoznanych do Twojej decyzji.',
        details: [
          'To był najgroźniejszy rodzaj błędu: cichy. Wpłata dostawała najwyższą pewność, więc nie pokazywała się na ekranie akceptacji, w pliku księgowym wyglądała normalnie, a pieniądze były już na koncie innej osoby. Nic w aplikacji nie sygnalizowało, że coś jest nie tak.',
          'Aplikacja nie próbuje sama wymyślić konta dla lokalu z literą, bo wspólnoty numerują je różnie — u jednej będzie to 204-00017A, u innej coś zupełnie innego. Zamiast zgadywać, pyta Ciebie. Konto podane raz w regule lokalu wystarczy: kolejne wpłaty od tego płatnika zaksięgują się już bez pytania.',
          'Poprawka obejmuje wszystkie osiem banków, ponieważ każdy z nich korzystał z tej samej, wspólnej logiki rozpoznawania adresu. Zabezpieczenie działa też wtedy, gdy litera pojawi się w formacie, którego nie przewidzieliśmy: jeśli w opisie widać lokal z literą, a rozpoznany numer jej nie ma, wpłata i tak trafia do akceptacji.',
          'Litera musi być przyklejona do cyfr — z opisu „BOGUNKI 5/27 A”, gdzie adres płatnika mówi „M.27”, dalej wychodzi lokal 27. Luźna litera obok numeru nie tworzy nowego lokalu.',
        ],
        where: ['Menu boczne', 'Konwerter', 'Akceptacja'],
        steps: [
          {
            do: 'Przekonwertuj wyciąg jak zawsze i wejdź na ekran akceptacji.',
            then: 'Wpłata za lokal z literą ma teraz pomarańczową ramkę z napisem „Numer lokalu rozpoznany — brak konta” i widocznym numerem, np. 17A.',
          },
          {
            do: 'Wpisz konto w nowym polu „Konto lokalu” — po lewej stronie pola stoi na szaro stały prefiks (np. „204-”), Ty dopisujesz tylko dalszą część, np. 00017A.',
            then: 'Pod polem od razu widzisz pełny symbol, który wejdzie do pliku księgowego: „W pliku księgowym: 204-00017A”. Pola „Numer mieszkania” i „Pozostałe przychody” zostają w tym momencie zablokowane, żeby dwa wpisy nie walczyły o jedną wpłatę.',
          },
          {
            do: 'Jeśli ten płatnik wpłaca co miesiąc, kliknij „Powiąż lokal” i zapisz regułę — numer lokalu i konto są już w formularzu wypełnione.',
            then: 'Od następnego wyciągu ta wpłata rozpozna się sama, z właściwym kontem. Nadal pokaże się do akceptacji, tak jak każda wpłata dopasowana regułą.',
          },
          {
            do: 'Dokończ akceptację i wygeneruj plik księgowy jak zwykle.',
          },
        ],
        expect: [
          'Jeśli nie podasz konta, wpłata wyląduje w sekcji „NIEROZPOZNANE” pliku księgowego — nigdy na koncie lokalu bez litery.',
          'W polu „Numer mieszkania” nie da się wpisać „17A”: aplikacja wyjaśni, że taki lokal wpisuje się w polu „Konto lokalu”, bo z samego numeru nie potrafi wyliczyć konta.',
          'Zwykłe numery lokali działają dokładnie jak dotąd — sprawdzone na 93 transakcjach z dwóch wyciągów: zmieniły się tylko te dwie, które dotyczyły lokalu 17A.',
        ],
        note: {
          type: 'warning',
          text: 'Ta poprawka działa od teraz w przód. Wyciągi zaksięgowane wcześniej mogą zawierać wpłaty, które trafiły na numer bez litery — jeśli masz w którejś wspólnocie lokale z literą, warto sprawdzić ich salda.',
        },
      },
      {
        id: 'konto-lokalu-w-regulach',
        kind: 'new',
        icon: 'wallet',
        title: 'Własne konto lokalu w regułach lokali',
        summary:
          'Reguła lokalu ma nowe, opcjonalne pole „Konto lokalu”. Jeśli je wypełnisz, wpłata pójdzie dokładnie na to konto — zamiast na domyślne, składane z prefiksu i numeru dopełnionego zerami (np. 204-000025).',
        details: [
          'Domyślna zasada wystarcza dla zwykłych numerów, ale nie dla każdego przypadku: lokale z literą, lokale zapisane w planie kont po swojemu, wyjątki po podziale mieszkania. Dotąd takie wpłaty trzeba było co miesiąc przypisywać ręcznie.',
          'Dla lokalu z literą to pole jest wymagane — bez niego reguła powiedziałaby, o który lokal chodzi, ale nie gdzie zaksięgować, i wpłata wracałaby do akceptacji przy każdym wyciągu. Aplikacja o tym przypomni przy zapisie.',
        ],
        where: ['Menu boczne', 'Adresy', 'Reguły lokali'],
        steps: [
          {
            do: 'Wejdź w „Adresy” i przy wybranej wspólnocie kliknij „Reguły lokali”.',
            then: 'Otworzy się lista reguł — ma teraz dodatkową kolumnę „Konto lokalu (opcjonalnie)”.',
          },
          {
            do: 'Kliknij „Dodaj regułę” albo „Edytuj” przy istniejącej.',
            then: 'W formularzu, pod „Numerem lokalu”, jest pole „Konto lokalu (opcjonalnie)” z wyjaśnieniem, kiedy je wypełnić.',
          },
          {
            do: 'Wpisz pełny symbol konta, np. 204-00017A, i zapisz.',
            then: 'Gwiazdka przy nazwie pola pojawia się automatycznie, gdy numer lokalu ma literę — wtedy konto jest wymagane.',
          },
        ],
        expect: [
          'Puste pole = zachowanie jak dotąd, czyli konto składane z prefiksu i numeru lokalu.',
          'Konto z reguły wygrywa z domyślną zasadą, a Twój ręczny wpis na ekranie akceptacji wygrywa z regułą.',
          'Reguły z kontem wchodzą do kopii zapasowej i do eksportu adresów do pliku TXT (segment „KONTO:”), więc przenoszą się razem z resztą konfiguracji.',
        ],
      },
      {
        id: 'numery-budynkow-z-litera',
        kind: 'fixed',
        icon: 'building',
        title: 'Adresy z literą w numerze budynku są w końcu rozpoznawane',
        summary:
          'Wspólnota zapisana jako np. „Bachmacka 6A” była pomijana przy dopasowywaniu adresu — aplikacja nie potrafiła odczytać „6A” jako numeru budynku i schodziła na ogólne, mniej pewne wzorce. Z opisu „UL. BACHMACKA 6A M.12” wychodziły wtedy bzdury w rodzaju budynku 12 i lokalu 12.',
        details: [
          'Ten sam brak litery, który psuł numery lokali, psuł też numery budynków. Efekt był inny i trudniejszy do zauważenia: adres formalnie się „zgadzał”, pewność wynosiła 95%, a numer budynku i lokalu bywał wzięty z zupełnie innego miejsca opisu.',
          'Nic tu nie trzeba klikać ani ustawiać — poprawka działa od razu dla wszystkich wspólnot, które mają literę w numerze budynku.',
        ],
        expect: [
          'Z „UL. BACHMACKA 6A/12” wychodzi budynek 6A i lokal 12.',
          'Adresy bez litery w numerze budynku działają bez zmian.',
        ],
      },
    ],
  },
  {
    version: '6.1.0',
    date: '2026-08-10',
    title: 'Tabela stawek w mailu, tańszy i pewniejszy OCR zaliczek, dwa nowe pliki TECHEM',
    tagline:
      'Trzy rzeczy. W mailingu wstawisz do treści tabelę, której wiersze wybierasz osobno przy każdej wysyłce. Podsumowanie zaliczek czyta PDF-y strona po stronie, pamięta raz odczytane strony (powtórny OCR jest darmowy) i samo sprawdza, czy kwoty się sumują. Odczyty liczników rozpoznają wszystkie trzy układy plików od TECHEM, a nie tylko jeden.',
    stats: [
      { value: '2', label: 'kolumny w tabeli pól' },
      { value: '0 zł', label: 'za powtórny OCR strony' },
      { value: '3', label: 'układy plików TECHEM' },
    ],
    highlights: [
      {
        id: 'mailing-tabela-pol',
        kind: 'new',
        icon: 'table',
        title: 'Tabela pól dynamicznych w treści maila',
        summary:
          'Nowe pole wbudowane „Tabela pól” wstawia do treści tabelę o dwóch kolumnach: po lewej stałe zdanie pola dynamicznego, po prawej wartość. W szablonie wybierasz raz, z których pól ta tabela może korzystać, a przy każdej wysyłce zaznaczasz, które z nich mają w niej faktycznie wystąpić.',
        details: [
          'Do tej pory każda pozycja musiała być wpisana w treść szablonu na sztywno. Jeśli w jednym miesiącu zmieniały się dwie stawki, a w następnym pięć, trzeba było trzymać kilka szablonów albo ręcznie kasować zdania przed wysyłką.',
          'Teraz szablon zostaje jeden i pracuje na dwóch poziomach. W szablonie ustalasz krótką listę pól dla tabeli — np. pięć z pięćdziesięciu, jakie masz w słowniku — i ich kolejność. Przy wysyłce widzisz tylko te pięć: odhaczasz trzy, które w tym miesiącu się zmieniły, i wpisujesz dla nich kwoty.',
          'Niezaznaczone pola nie pojawiają się nigdzie — nie zostaje po nich ani puste zdanie, ani pusty wiersz. Tabela wygląda tak samo w mailu i w załączonym PDF-ie, a w podglądzie widzisz ją dokładnie w takiej formie, w jakiej pójdzie do jednostki.',
        ],
        where: ['Menu boczne', 'Mailing'],
        steps: [
          {
            do: 'Wejdź w „Mailing” → zakładka „Szablony” i otwórz szablon przyciskiem „Edytuj” (albo dodaj nowy).',
            then: 'Otworzy się edytor z tytułem i treścią wiadomości.',
          },
          {
            do: 'Ustaw kursor w treści tam, gdzie ma stanąć tabela, i z listy „Wstaw pole…” (prawy górny róg paska narzędzi) wybierz „Tabela pól”.',
            then: 'W treści pojawi się wstawka „{{Tabela pól}}”, a pod edytorem informacja, że pola dla tabeli wybiera się poniżej.',
          },
          {
            do: 'Zjedź do sekcji „Pola dostępne w tabeli” i listą „Dodaj pole do tabeli…” dodaj te pola dynamiczne, które ta tabela ma móc pokazywać. Strzałkami ↑ ↓ ustaw ich kolejność, krzyżykiem usuń pomyłkę. Zapisz szablon przyciskiem „Zapisz”.',
            then: 'Pola pojawią się na numerowanej liście — ta kolejność to kolejność wierszy w mailu.',
          },
          {
            do: 'Przejdź do zakładki „Wysyłka” i wybierz ten szablon.',
            then: 'Nad listą wspólnot pojawi się karta „Tabela pól dynamicznych”, a w niej dokładnie te pola, które udostępnia szablon — nie cały słownik.',
          },
          {
            do: 'W kolumnie „Wartość” wpisz kwoty dla pól, które mają wejść do maila (np. 350,00 zł).',
            then: 'Wpisanie wartości samo zaznacza kwadracik w kolumnie „W tabeli”; możesz też zaznaczać i odznaczać ręcznie. Pod tabelą widzisz, ile wierszy pójdzie z ilu dostępnych, a podgląd na dole ekranu aktualizuje się od razu.',
          },
        ],
        expect: [
          'Wiersze idą w kolejności ustawionej w szablonie, niezależnie od tego, w jakiej kolejności je zaznaczasz przy wysyłce.',
          'Jeśli nie zaznaczysz nic, tabela w ogóle nie pojawi się w mailu — reszta treści zostaje bez zmian.',
          'Pole zaznaczone bez wartości wychodzi z pustą drugą kolumną — aplikacja wypisuje takie pola pod tabelą na pomarańczowo, żeby dało się to złapać przed wysłaniem.',
          'W historii wysyłek zapisują się wszystkie wartości z tabeli, więc po miesiącach widać, co dokładnie wysłano.',
        ],
        note: {
          type: 'tip',
          text: 'Zmiana szablonu na inny czyści zaznaczenia — nowy szablon udostępnia własną listę pól. Wstawki „Tabela pól” nie da się wstawić do tytułu wiadomości: tytuł jest zwykłym tekstem, tabela nie ma się gdzie w nim zmieścić.',
        },
      },
      {
        id: 'zaliczki-strony-pamiec-kontrola',
        kind: 'improved',
        icon: 'file-text',
        title: 'Zaliczki: strona po stronie, z pamięcią odczytów i kontrolą kwot',
        summary:
          'Podsumowanie zaliczek dzieli teraz PDF na pojedyncze strony i czyta każdą osobno. Raz odczytana strona zapisuje się na dysku, więc powtórny OCR tego samego pliku jest natychmiastowy i nic nie kosztuje. Po odczycie aplikacja sama sprawdza, czy kwoty się sumują, i pokazuje, które wspólnoty obejrzeć.',
        details: [
          'Wcześniej cały plik szedł do modelu w jednym zapytaniu. Jeden problem na jednej stronie przewracał odczyt całego pliku — a przy powtórce płaciło się za wszystko od nowa. Zdarzało się też, że model dopisywał do odpowiedzi swoje rozważania i wtedy odczyt kończył się błędem, mimo że same liczby były w środku poprawne. Teraz każda strona to osobne zapytanie i osobny wynik: kłopotliwa strona nie psuje pozostałych, a dopisana proza nie przeszkadza.',
          'W trakcie pracy widzisz, na której stronie jest aplikacja („strona 7/15”) i ile stron wzięła z pamięci. Po odczycie pod plikiem stoi podsumowanie: ile stron, ile z pamięci, ile ponowionych, ile nieudanych.',
          'Kontrola kwot korzysta z tego, że te dokumenty same podają sumy: składniki świadczeń muszą dać „Razem świadczenia”, a części — sumę całkowitą. Jeśli coś się nie zgadza, aplikacja ponawia tę jedną stronę mocniejszym modelem, a gdy nadal nie gra — wypisuje wspólnotę w sekcji „Kontrola kwot” i podświetla jej wiersz w tabeli. Nie musisz sprawdzać po kolei 28 wierszy, tylko te wskazane.',
        ],
        where: ['Menu boczne', 'Podsumowanie zaliczek'],
        steps: [
          {
            do: 'Kliknij „Podsumowanie zaliczek” w menu po lewej i wrzuć PDF-y jak dotąd.',
            then: 'W kolumnie statusu zamiast samego „OCR…” lecą teraz konkretne strony: „dzielenie na strony…”, potem „strona 3/15 · 2 z pamięci”.',
          },
          {
            do: 'Poczekaj na koniec odczytu i zjedź do tabeli z wynikami pliku.',
            then: 'Nad tabelą stoi linijka „15 stron · 4 z pamięci (bez ponownych kosztów)”, a pod nią sekcja „Kontrola kwot”: albo zielona informacja, że wszystkie kwoty się zgadzają, albo lista wspólnot do obejrzenia. Wskazane wiersze są w tabeli podświetlone.',
          },
          {
            do: 'Popraw ręcznie to, co trzeba, i wygeneruj Excel tak samo jak wcześniej.',
            then: 'Plik wychodzi bez zmian w formacie — poprawki wpisane w tabeli są w nim uwzględnione.',
          },
          {
            do: 'Jeśli chcesz odczytać plik od zera, użyj „OCR ponownie” przy tym pliku.',
            then: 'Tylko ten przycisk pomija pamięć i pyta model jeszcze raz. Zwykłe dodanie tego samego pliku korzysta z pamięci, czyli jest darmowe.',
          },
        ],
        expect: [
          'Pod listą plików pojawia się karta „Pamięć odczytów” z liczbą zapamiętanych stron i ich rozmiarem, a obok przycisk „Wyczyść pamięć odczytów”. Czyszczenie nic nie psuje — kosztuje tylko tyle, że następny odczyt tych stron znów pójdzie do modelu.',
          'Pamięć siedzi lokalnie na tym komputerze i nie wchodzi do kopii zapasowej: to dane odtwarzalne z Twoich PDF-ów, nie dane księgowe.',
          'Nazwy plików z rzymską dziesiątką („X 2026”) są teraz poprawnie rozpoznawane jako październik — wcześniej samotne „X” umykało i miesiąc trzeba było ustawiać ręcznie.',
        ],
        note: {
          type: 'tip',
          text: 'Nieudana strona nie blokuje pliku: pozostałe wchodzą do tabeli normalnie, a przy ponownym uruchomieniu OCR-u aplikacja dopyta tylko o te strony, których jeszcze nie ma.',
        },
      },
      {
        id: 'techem-dwa-nowe-uklady',
        kind: 'improved',
        icon: 'zap',
        title: 'TECHEM z drugiego portalu i TECHEM wypełniany ręcznie',
        summary:
          'Do tej pory moduł „Odczyty liczników” przyjmował tylko jeden układ pliku od TECHEM. Dwa pozostałe kończyły się komunikatem „Nie rozpoznano formatu pliku”. Teraz działają wszystkie trzy.',
        details: [
          'Pierwszy nowy układ to eksport z drugiego portalu TECHEM: wspólnota stoi w kolumnie „Ulica” (a nie „Adres”), numer mieszkania ma własną kolumnę, a odczyty są pod nagłówkiem z datą zapisaną krótko, np. „30.06.26”.',
          'Drugi to zestawienie wypełniane ręcznie: nagłówki są WIELKIMI LITERAMI i bez polskich znaków („NUMER URZADZENIA”, „ULICA”, „WARTOSC ODCZYTU”), a data odczytu stoi przy każdym wierszu w kolumnie „DATA STANU KONCOWEGO” zamiast w nagłówku.',
          'Aplikacja sama rozpoznaje, który to układ — nie wybierasz tego nigdzie z listy. Pliki od PIASKAN, METRONA i ISTA oraz dotychczasowy plik TECHEM czytają się dokładnie tak samo jak wcześniej.',
        ],
        where: ['Menu boczne', 'Odczyty liczników'],
        steps: [
          {
            do: 'Kliknij „Odczyty liczników” w menu po lewej (ikona błyskawicy).',
            then: 'Otworzy się ekran z polem na pliki i tabelą rozpoznanych plików.',
          },
          {
            do: 'Przeciągnij na pole plik .xls od TECHEM — obojętnie z którego portalu, albo ten wypełniany ręcznie.',
            then: 'W kolumnie „Dostawca” pojawi się „TECHEM”, a obok nazwa wspólnoty, data odczytu i liczba odczytów. Wcześniej w tym miejscu wyskakiwał czerwony komunikat „Nie rozpoznano formatu pliku”.',
          },
          {
            do: 'Kliknij „Konwertuj”.',
            then: 'Pliki TXT trafiają do folderu IMPEX — po jednym na wspólnotę, dokładnie jak przy pozostałych dostawcach.',
          },
        ],
        expect: [
          'Wynik jest identyczny niezależnie od układu pliku wejściowego: numer urządzenia, data w formacie 2026.06.30 i wartość odczytu z przecinkiem.',
          'Wiersze bez odczytu (pusta komórka albo myślnik „-”) nadal nie blokują konwersji — trafiają do „Pominiętych wierszy bez odczytu” z numerem wiersza takim, jak widzisz go w Excelu.',
        ],
        note: {
          type: 'tip',
          text: 'Jeżeli plik od TECHEM nadal się nie rozpoznaje, sprawdź, czy nie usunięto z niego wiersza nagłówków — to po nazwach kolumn aplikacja poznaje dostawcę i układ.',
        },
      },
    ],
  },
  {
    version: '6.0.1',
    date: '2026-08-07',
    title: 'Mailing do jednostek miasta, odczyty liczników i tańsze dopasowania',
    tagline:
      'Duże wydanie zbierające trzy wątki: nowy moduł Mailing (pisma o zmianie stawek prosto do jednostek ZGN), nowy moduł Odczyty liczników (excele od dostawców zamieniane na pliki do IMPEX) oraz akceptacja transakcji, która uczy się pisowni z wyciągów i przestała pytać AI o to, co już zna.',
    stats: [
      { value: '2', label: 'nowe moduły' },
      { value: '−89%', label: 'kosztu zapytania AI' },
      { value: '4', label: 'dostawców odczytów' },
      { value: '180 dni', label: 'pamięci dopasowań' },
    ],
    highlights: [
      {
        id: 'mailing-modul',
        kind: 'new',
        icon: 'mail',
        title: 'Mailing — nowa pozycja w menu',
        summary:
          'Kiedy wspólnota zmienia stawki (np. fundusz remontowy), zaznaczasz wspólnoty, wybierasz szablon, wpisujesz nowe kwoty i wysyłasz. Każda wspólnota dostaje osobny mail do swojej jednostki ZGN.',
        details: [
          'Adresata nie wpisujesz ręcznie: bierze się z jednostki ZGN przypisanej do adresu, a na liście wspólnot widzisz przy każdej nazwę jednostki i jej e-mail — jeszcze przed wysłaniem.',
          'Treść składa się z szablonu i „pól dynamicznych”. Pole to nazwa plus stałe zdanie (np. „Zmianie uległa zaliczka na fundusz remontowy w kwocie:”); kwotę wpisujesz raz przy wysyłce i trafia do wszystkich maili tej wysyłki.',
        ],
        where: ['Menu boczne', 'Mailing', 'Wysyłka'],
        steps: [
          {
            do: 'Kliknij „Mailing” w menu po lewej (ikona koperty).',
            then: 'Otworzy się zakładka „Wysyłka” z czterema zakładkami u góry: Wysyłka, Szablony, Pola dynamiczne, Historia.',
          },
          {
            do: 'W „Typ mailingu” zostaw „Zmiany zaliczek ZGN” i wybierz szablon z listy.',
            then: 'Pod spodem pojawią się pola do wypełnienia — dokładnie te, których używa wybrany szablon.',
          },
          {
            do: 'Wpisz nowe kwoty w pola dynamiczne.',
            then: 'Na dole, w „Podgląd wiadomości”, treść od razu układa się z podstawionymi wartościami.',
          },
          {
            do: 'W „Wspólnoty i adresaci” kliknij „Dodaj wspólnotę…”, wpisz kilka liter nazwy i wybierz wspólnotę z listy. Powtórz dla każdej kolejnej — albo kliknij „Zaznacz wszystkie”.',
            then: 'Wybrane wspólnoty układają się w listę pod spodem, każda z nazwą jednostki ZGN i jej e-mailem, plus „×” do usunięcia. Na liście do wyboru są tylko wspólnoty, które mają już przypisany mail jednostki — pozostałe są ukryte i aplikacja pisze, ile ich jest.',
          },
          {
            do: 'Zdecyduj o załącznikach: przełącznik „Dołącz treść jako PDF” i przycisk „Dodaj załącznik” dla własnych plików.',
            then: 'PDF powstaje osobno dla każdej wspólnoty (z jej adresem w treści); własne pliki są takie same dla wszystkich.',
          },
          {
            do: 'Kliknij „Wyślij” i potwierdź liczbę wiadomości oraz skrzynkę nadawcy.',
            then: 'Widzisz postęp („Wysłano X z Y”), a po zakończeniu tabelę wyników: wspólnota, adresat, status i klikalne załączniki.',
          },
        ],
        expect: [
          'Jeden mail na wspólnotę — pole „Adres Wspólnoty” podstawia jej nazwę, więc każde pismo jest o właściwej wspólnocie.',
          'Błąd przy jednej wspólnocie nie przerywa wysyłki: pozostałe idą dalej, a w tabeli wyników widać dokładnie, co się nie udało.',
          'Wspólnoty bez jednostki ZGN nie da się nawet wybrać — poprawia się je w „Adresy”, a nie tuż przed wysyłką.',
        ],
        note: {
          type: 'warning',
          text: 'Przed pierwszą wysyłką ustaw skrzynkę: Ustawienia → Skrzynka do wysyłki (dla home.pl serwer poczta.home.pl, port 465). Bez tego moduł pokaże czerwony pasek i nie wyśle.',
        },
      },
      {
        id: 'mailing-edycja-instancji',
        kind: 'new',
        icon: 'edit',
        title: 'Poprawki treści na jedną wysyłkę',
        summary:
          'Treść wczytuje się z szablonu, ale przed wysłaniem możesz ją dowolnie zmienić — tymi samymi narzędziami co w edytorze szablonu, razem z tytułem. Zmiany dotyczą tylko tej wysyłki; szablon zostaje nietknięty.',
        details: [
          'Prawie każde pismo o zmianie stawek ma coś swojego: numer uchwały, datę zebrania, jedno dodatkowe zdanie. Wcześniej trzeba było albo wpisać to na stałe do szablonu (i pamiętać, żeby usunąć przed kolejnym miesiącem), albo zrobić osobny szablon na jedną okazję.',
          'Pod treścią masz ten sam pasek narzędzi co przy szablonie: pogrubienie, listy, wyrównanie, tabela, wstawianie pól dynamicznych. Tytuł też jest edytowalny i też przyjmuje pola.',
        ],
        where: ['Mailing', 'Wysyłka', 'Treść wiadomości'],
        steps: [
          {
            do: 'Wybierz szablon w polu „Szablon wiadomości”.',
            then: 'W sekcji „Treść wiadomości” pojawi się tytuł i treść wczytane z szablonu.',
          },
          {
            do: 'Popraw tytuł albo treść — dopisz zdanie, pogrub fragment, wstaw pole dynamiczne.',
            then: 'Nad treścią zapali się informacja „Treść zmieniona na potrzeby tej wysyłki”, a podgląd pod spodem od razu pokazuje nową wersję.',
          },
          {
            do: 'Jeśli chcesz wrócić do wersji z szablonu, kliknij „Przywróć z szablonu”.',
            then: 'Tytuł i treść wracają do stanu zapisanego w szablonie, a informacja o zmianie znika.',
          },
        ],
        expect: [
          'Poprawki NIE zapisują się w szablonie — przy następnej wysyłce znów dostaniesz jego oryginalną treść.',
          'Jeśli dopiszesz w treści nowe pole dynamiczne, jego okienko na wartość pojawi się od razu wyżej, w „Wartościach pól dynamicznych”.',
          'W historii zapisuje się treść faktycznie wysłana, razem z nazwą szablonu, z którego wyszła.',
          'Jeśli nic nie zmieniałeś, a w zakładce „Szablony” poprawisz szablon i wrócisz — wysyłka podchwyci poprawioną wersję.',
        ],
      },
      {
        id: 'mailing-logo',
        kind: 'new',
        icon: 'sparkles',
        title: 'Firmowa oprawa maila: logo i papier INTER-EJ',
        summary:
          'Mail wychodzi w firmowej oprawie: wyśrodkowane logo INTER-EJ na ciemnym pasku, pomarańczowa linia z logo pod nim i treść na białej karcie o czytelnej szerokości. Nie trzeba nic wstawiać do szablonu.',
        details: [
          'Logo ma biały napis (na stronie firmy leży na ciemnym nagłówku), dlatego siedzi na ciemnym pasku w kolorze strony — inaczej biały tekst zniknąłby na białym tle.',
          'Treść maila jest ograniczona do szerokości kartki, a nie rozciąga się na całe okno programu pocztowego. Krótsze wiersze po prostu czyta się lepiej i wygląda to jak pismo, a nie jak wklejony tekst.',
          'Szare tło dochodzi w PDF-ie do samej krawędzi strony. Jeśli będziesz taki PDF drukować, pamiętaj, że drukarki nie drukują do krawędzi papieru — przy wydruku na brzegach może zostać biały pasek.',
          'W PDF-ie logo jest zapisane jako grafika wektorowa, więc jest ostre także po wydrukowaniu i przy powiększeniu — nie rozmywa się tak, jak zwykły obrazek ze strony internetowej.',
          'W mailu logo jest wstawiane jako obrazek osadzony w treści, nie jako załącznik, więc adresat nie widzi go na liście plików do pobrania.',
        ],
        where: ['Mailing', 'Wysyłka', 'Podgląd wiadomości'],
        expect: [
          'Podgląd na ekranie wysyłki pokazuje całą oprawę — dokładnie to, co zobaczy adresat.',
          'W szczegółach wpisu w historii wiadomość też wygląda tak, jak poszła.',
          'PDF wygląda tak samo jak mail: to samo szare tło i ta sama biała karta z logo, więc załącznik jest wierną kopią wiadomości.',
          'Nie trzeba (i nie warto) wklejać logo do treści szablonu — pojawiłoby się dwa razy.',
        ],
        note: {
          type: 'tip',
          text: 'Jeśli firma ma logo w oryginale od grafika (plik SVG, AI, EPS albo duży PNG), warto je podrzucić — wstawimy je w miejsce obecnego i jakość będzie idealna z pierwszej ręki.',
        },
      },
      {
        id: 'mailing-jednostki-zgn',
        kind: 'new',
        icon: 'building',
        title: 'Jednostki ZGN w Adresach',
        summary:
          'Nowy słownik: nazwa jednostki i jej e-mail. Na każdym adresie wybierasz jedną jednostkę — i to ona dostaje maile o zmianach stawek tej wspólnoty.',
        details: [
          'Jedna jednostka obsługuje zwykle wiele wspólnot, dlatego jest w słowniku, a nie wpisywana przy każdym adresie: zmiana adresu e-mail w jednym miejscu działa od razu dla wszystkich powiązanych wspólnot.',
        ],
        where: ['Adresy', 'Jednostki ZGN'],
        steps: [
          {
            do: 'Wejdź w „Adresy” i kliknij zakładkę „Jednostki ZGN” u góry.',
            then: 'Zobaczysz formularz i listę jednostek — widok „Adresy” ma teraz trzy zakładki: „Adresy wspólnot”, „Typy kont wspólnoty” i „Jednostki ZGN”.',
          },
          {
            do: 'Kliknij „Dodaj jednostkę”, w okienku wpisz nazwę i e-mail, kliknij „Dodaj”.',
            then: 'Jednostka pojawi się na liście razem z licznikiem „Wspólnot”, czyli ile adresów już ją wskazuje. Edycja działa tak samo — „Edytuj” otwiera to samo okienko z wypełnionymi polami.',
          },
          {
            do: 'Wróć na zakładkę „Adresy wspólnot”, kliknij „Edytuj” przy adresie i w polu „Jednostka ZGN” wybierz jednostkę z listy.',
            then: 'Po zapisaniu jednostka i jej e-mail są widoczne w nowej kolumnie „Jednostka ZGN” w tabeli adresów.',
          },
        ],
        expect: [
          'Do jednostek dojdziesz też wprost z formularza adresu — przycisk „Zarządzaj jednostkami” obok listy otwiera je w okienku, więc nie tracisz wpisanego adresu.',
          'Usunięcie jednostki nie usuwa adresów: tracą tylko adresata, a aplikacja ostrzega, ilu adresów to dotyczy.',
          'Jednostki, pola dynamiczne, szablony i historia wysyłek wchodzą do kopii zapasowych razem z resztą danych — codzienna kopia wypisuje ich liczby w podsumowaniu.',
        ],
      },
      {
        id: 'mailing-szablony-pola',
        kind: 'new',
        icon: 'file-text',
        title: 'Szablony i pola dynamiczne',
        summary:
          'Dowolnie wiele szablonów z formatowaniem (pogrubienie, listy, nagłówki) i własne pola dynamiczne, które wstawiasz jednym kliknięciem — do treści i do tytułu.',
        details: [
          'Tytuł też korzysta z pól dynamicznych, więc temat maila może zawierać nazwę wspólnoty i datę.',
          'Dwa pola są wbudowane i nie wymagają wypełniania: „Adres Wspólnoty” (nazwa wybranej wspólnoty) i „Data” (dzisiejsza data w formacie dd.mm.rrrr).',
        ],
        where: ['Mailing', 'Szablony'],
        steps: [
          {
            do: 'Wejdź w zakładkę „Pola dynamiczne”, kliknij „Dodaj pole” i w okienku wpisz nazwę (np. „Zaliczka fundusz remontowy”) oraz stałe zdanie (np. „Zmianie uległa zaliczka na fundusz remontowy w kwocie:”).',
            then: 'Jeszcze w okienku widzisz podgląd: jaką wstawkę dostaniesz do szablonu i jak zdanie zabrzmi w treści. Klikasz „Dodaj” i pole ląduje na liście.',
          },
          {
            do: 'Przejdź na „Szablony”, kliknij „+ Nowy szablon” i nadaj mu nazwę.',
            then: 'Pojawi się formularz z tytułem, edytorem treści i przełącznikiem PDF.',
          },
          {
            do: 'Ustaw kursor w miejscu, gdzie ma trafić pole. W treści rozwiń „Wstaw pole…” na pasku edytora (po prawej, obok przycisków formatowania), w tytule — listę pod polem tytułu. Wpisz kilka liter i kliknij pole.',
            then: 'Wstawka pojawi się dokładnie tam, gdzie stał kursor — nie na końcu tekstu — w podwójnych nawiasach, np. {{Adres Wspólnoty}}; przy wysyłce zamieni się na właściwy tekst. Lista pokazuje pod nazwą pola jego stałe zdanie, więc widzisz, co dokładnie wstawiasz.',
          },
          {
            do: 'Ustaw „Domyślnie dołącz PDF” i kliknij „Zapisz”.',
            then: 'Szablon pojawi się na liście; przy wysyłce przełącznik PDF startuje z tej wartości, ale można go zmienić.',
          },
        ],
        expect: [
          'Szablon możesz zduplikować („Duplikuj”) i zmienić w kopii tylko to, co się różni.',
          'Jeśli w szablonie zostanie wstawka do pola, którego nie ma w słowniku, aplikacja wypisze ją na czerwono — i wyśle dosłownie, żeby błąd nie przeszedł niezauważony.',
          'Formatowanie z edytora wygląda tak samo w mailu i w PDF — to ta sama treść, składana raz.',
        ],
        note: {
          type: 'tip',
          text: 'Wklejając tekst z Worda edytor zachowa same słowa, bez wordowego formatowania. To celowe: dzięki temu mail i PDF nie rozjeżdżają się wizualnie.',
        },
      },
      {
        id: 'mailing-edytor',
        kind: 'new',
        icon: 'table',
        title: 'Edytor treści: wyrównanie, tabele i czyszczenie formatowania',
        summary:
          'W edytorze szablonu doszły cztery przyciski wyrównania i wstawianie tabel o wybranym rozmiarze. Przycisk „Usuń formatowanie” działa teraz też bez zaznaczenia — czyści całą treść.',
        details: [
          'Tabela wygląda tak samo w edytorze, w podglądzie, w mailu i w PDF — obramowanie i marginesy komórek są wpisane w samą tabelę, więc nie gubią się w Outlooku.',
          'Wcześniej „Usuń formatowanie” przy zwykłym kursorze nie robiło nic (przeglądarka wymaga zaznaczonego tekstu) i nie ruszało nagłówków ani list. Teraz bez zaznaczenia czyści całą treść, a z zaznaczeniem tylko zaznaczony fragment — razem z nagłówkami, listami i wyrównaniem.',
        ],
        where: ['Mailing', 'Szablony', 'Treść wiadomości'],
        steps: [
          {
            do: 'Otwórz szablon („Edytuj”) i ustaw kursor w akapicie, który ma być inaczej wyrównany. Kliknij jeden z czterech przycisków wyrównania na pasku edytora.',
            then: 'Akapit przeskakuje do lewej, na środek, do prawej albo justuje się na całą szerokość.',
          },
          {
            do: 'Kliknij ikonę tabeli, ustaw liczbę wierszy i kolumn, opcjonalnie zaznacz „Pierwszy wiersz jako nagłówek” i kliknij „Wstaw tabelę”.',
            then: 'Tabela pojawi się w miejscu kursora, a pod nią zostanie puste miejsce do dalszego pisania.',
          },
          {
            do: 'Kliknij w komórkę tabeli.',
            then: 'Pod paskiem narzędzi pokaże się drugi rząd przycisków: „+ wiersz”, „− wiersz”, „+ kolumna”, „− kolumna”, „Usuń tabelę”. Działają na wierszu i kolumnie, w której stoi kursor.',
          },
          {
            do: 'Zaznacz fragment i kliknij „×” („Usuń formatowanie”), żeby wyczyścić tylko go — albo nic nie zaznaczaj i kliknij, żeby wyczyścić całą treść.',
            then: 'Znika pogrubienie, kursywa, nagłówki, listy i wyrównanie; tabele zostają (tracą tylko formatowanie tekstu w komórkach).',
          },
        ],
        expect: [
          'Usunięcie ostatniego wiersza albo ostatniej kolumny usuwa całą tabelę — nie zostaje po niej pusta ramka.',
          'Podgląd na ekranie wysyłki pokazuje tabelę dokładnie tak, jak trafi do maila i do PDF-a.',
        ],
        note: {
          type: 'tip',
          text: 'Tabelę wstawiaj tam, gdzie mail wymienia kilka pozycji z kwotami — czyta się ją lepiej niż listę punktowaną, a w PDF-ie wygląda jak w piśmie.',
        },
      },
      {
        id: 'adresy-zakladki',
        kind: 'improved',
        icon: 'map-pin',
        title: 'Adresy w trzech zakładkach',
        summary:
          'Konfiguracja typów kont i jednostek ZGN nie chowa się już pod ikonkami w prawym górnym rogu — to zwykłe zakładki u góry widoku, jak w Mailingu.',
        details: [
          'Obie konfiguracje były dotąd okienkami otwieranymi z ikon (koło zębate i budynek). Ikona nie mówi, co jest w środku, a okienko zasłaniało listę adresów, do której trzeba było wracać.',
        ],
        where: ['Adresy'],
        steps: [
          {
            do: 'Wejdź w „Adresy”.',
            then: 'U góry są trzy zakładki: „Adresy wspólnot” (lista, jak dotąd), „Typy kont wspólnoty” i „Jednostki ZGN”.',
          },
          {
            do: 'Kliknij „Typy kont wspólnoty”.',
            then: 'Ta sama lista typów co wcześniej w okienku, z importem, eksportem i dodawaniem — tylko na całej szerokości ekranu.',
          },
        ],
        expect: [
          'Nic nie trzeba przenosić ani ustawiać od nowa — to te same dane, tylko w innym miejscu.',
          'Dodawanie i edycja jednostek ZGN oraz pól dynamicznych odbywa się teraz w okienku — tak samo jak przy typach kont, więc formularz nie miesza się z listą pod nim.',
          'Formularz adresu nadal ma przycisk „Zarządzaj jednostkami”, który otwiera jednostki w okienku — dzięki temu nie tracisz w połowie wypełnionego adresu.',
        ],
      },
      {
        id: 'mailing-historia',
        kind: 'new',
        icon: 'history',
        title: 'Historia wysyłek z pełnymi szczegółami',
        summary:
          'Osobny wpis dla każdej wspólnoty: data, adresat, tytuł, cała treść, wpisane kwoty i klikalne załączniki. Plus przycisk do czyszczenia plików, gdy zajmą za dużo.',
        where: ['Mailing', 'Historia'],
        steps: [
          {
            do: 'Wejdź w zakładkę „Historia” i wyszukaj wpis (szukanie obejmuje wspólnoty, adresatów, tytuły i treść).',
          },
          {
            do: 'Kliknij „Szczegóły” przy wpisie.',
            then: 'Zobaczysz treść dokładnie w tej formie, w jakiej poszła, tabelę wpisanych kwot i listę załączników — kliknięcie w nazwę otwiera plik.',
          },
          {
            do: 'Jeśli chcesz odzyskać miejsce, kliknij „Wyczyść pliki” (przycisk pokazuje liczbę plików i ich rozmiar).',
            then: 'Znikają PDF-y i kopie załączników; wpisy historii z treścią i kwotami zostają.',
          },
        ],
        expect: [
          'Pliki modułu leżą w podfolderze „mailing” Twojego folderu wyjściowego, w katalogach po dacie wysyłki.',
          'Historia jest wspólna dla wszystkich komputerów (tak jak adresy i kontrahenci) i wchodzi do kopii zapasowych.',
          'Po wyczyszczeniu plików kliknięcie w załącznik powie, że pliku już nie ma — treść pisma nadal przeczytasz w szczegółach.',
        ],
      },
      {
        id: 'mailing-skrzynka',
        kind: 'new',
        icon: 'settings',
        title: 'Skrzynka do wysyłki w Ustawieniach',
        summary:
          'Konfiguracja SMTP z gotowymi ustawieniami home.pl, przycisk „Testuj połączenie” i opcja kopii do siebie (BCC).',
        details: [
          'Dane skrzynki zostają wyłącznie na tym komputerze. Nie trafiają do wspólnej bazy ani do kopii zapasowych, więc hasło nie wyjeżdża nigdzie razem z backupem — każdy komputer konfiguruje skrzynkę osobno.',
        ],
        where: ['Ustawienia', 'Skrzynka do wysyłki'],
        steps: [
          {
            do: 'Wejdź w „Ustawienia” i znajdź kartę „Skrzynka do wysyłki” (ikona koperty).',
            then: 'Serwer i port są już wypełnione dla home.pl: poczta.home.pl, port 465, połączenie szyfrowane.',
          },
          {
            do: 'Wpisz swój adres e-mail i hasło do skrzynki, opcjonalnie nazwę nadawcy.',
          },
          {
            do: 'Kliknij „Testuj połączenie”.',
            then: 'Aplikacja zapisuje dane i próbuje zalogować się do skrzynki — dostaniesz zielone potwierdzenie albo dokładny komunikat błędu z serwera.',
          },
        ],
        expect: [
          'Hasło raz zapisane nie jest już nigdzie pokazywane; pole pozostaje puste, a pod nim widnieje „Hasło jest zapisane”. Wpisujesz je ponownie tylko wtedy, gdy chcesz je zmienić.',
          'Wysyłka przez SMTP nie zostawia kopii w folderze „Wysłane” Twojej skrzynki — włącz „Wysyłaj kopię do siebie (BCC)”, jeśli chcesz mieć ślad w skrzynce.',
        ],
        note: {
          type: 'warning',
          text: 'W home.pl hasłem do SMTP jest hasło konta pocztowego (to samo, którym logujesz się do poczty), a nie hasło do panelu klienta.',
        },
      },
      {
        id: 'odczyty-licznikow',
        kind: 'new',
        icon: 'zap',
        title: 'Odczyty liczników — nowa pozycja w menu',
        summary:
          'Wrzucasz pliki Excel od dostawcy (PIASKAN, TECHEM, METRONA, ISTA), a aplikacja robi z nich pliki TXT do IMPEX — osobny plik na każdą wspólnotę.',
        details: [
          'Do tej pory odczyty przepisywało się ręcznie. Teraz aplikacja sama rozpoznaje, od którego dostawcy jest plik, wyciąga z niego numery urządzeń, wspólnoty i daty odczytów, i układa je w formacie, który przyjmuje IMPEX.',
          'Każdy plik od dostawcy potrafi zawierać kilka wspólnot naraz — konwersja rozbija je na osobne pliki wyjściowe, więc nic nie trzeba dzielić ręcznie.',
        ],
        where: ['Menu boczne', 'Odczyty liczników'],
        steps: [
          {
            do: 'Kliknij „Odczyty liczników” w menu po lewej (ikona błyskawicy).',
            then: 'Otworzy się ekran z polem na pliki i tabelą rozpoznanych plików.',
          },
          {
            do: 'Przeciągnij pliki .xlsx / .xls od dostawcy na pole albo kliknij je, żeby wybrać z dysku.',
            then: 'Przy każdym pliku pojawi się napis „rozpoznawanie…”, a po chwili: nazwa dostawcy, lista wspólnot, data odczytu i liczba odczytów.',
          },
          {
            do: 'Sprawdź kolumnę „Pominięte wiersze bez odczytu” i — jeśli coś tam jest — kliknij „Zobacz szczegóły”.',
            then: 'Zobaczysz tabelę z numerem wiersza i nazwą arkusza dokładnie takimi, jak w Excelu, oraz powodem pominięcia (pusta komórka, brak numeru urządzenia, brak wspólnoty, brak daty).',
          },
          {
            do: 'Kliknij „Konwertuj”, żeby przetworzyć wszystkie pliki naraz (albo ikonę przy jednym wierszu, żeby zrobić tylko ten plik).',
            then: 'Pliki TXT trafiają do folderu IMPEX, a na dole pojawia się lista wygenerowanych plików z podziałem na wspólnoty.',
          },
        ],
        expect: [
          'Nazwa pliku wyjściowego zawiera wspólnotę i datę odczytu — po jednym pliku na wspólnotę.',
          'Wiersz bez odczytu nie blokuje konwersji: trafia na listę pominiętych, resztę i tak przetworzymy.',
          'Jeżeli urządzenie ma pustą komórkę w danym miesiącu, pokażemy ostatni niepusty odczyt tego urządzenia — łatwiej ocenić, czy to błąd, czy licznik faktycznie nie był odczytany.',
          'Każda konwersja zapisuje się w zakładce „Historia” tego modułu (z wyszukiwarką) i wchodzi do kopii zapasowych razem z resztą danych.',
        ],
        note: {
          type: 'warning',
          text: 'Konwersja zapisuje do folderu IMPEX. Jeśli nie jest ustawiony, aplikacja o tym powie — ustawisz go w Ustawieniach albo wskażesz folder docelowy przy samej konwersji.',
        },
      },
      {
        id: 'nazwy-alternatywne',
        kind: 'new',
        icon: 'edit',
        title: 'Naucz kontrahenta pisowni z wyciągu',
        summary:
          'W ekranie akceptacji, przy każdym wydatku jest przycisk „Dodaj nazwę alternatywną” — zapisuje pisownię z wyciągu przy kontrahencie, więc kolejny miesiąc dopasuje się sam, bez pytania AI.',
        details: [
          'Banki potrafią rozjechać nazwę firmy: dodatkowe spacje w środku wyrazu, ucięty człon, inna kolejność. Dla dopasowania po nazwie to za każdym razem „nowy” kontrahent — i za każdym razem trafiał do AI albo do ręcznej decyzji.',
          'Zapisana nazwa alternatywna trafia na stałe do kartoteki kontrahenta, więc działa we wszystkich przyszłych konwersjach, nie tylko w tym pliku.',
        ],
        where: ['Konwerter', 'Akceptacja transakcji', 'karta wydatku', 'Dodaj nazwę alternatywną'],
        steps: [
          {
            do: 'Na ekranie akceptacji znajdź wydatek, którego nie rozpoznano, i przypisz mu kontrahenta ręcznie.',
            then: 'Transakcja dostaje kontrahenta na potrzeby tej konwersji.',
          },
          {
            do: 'Kliknij „Dodaj nazwę alternatywną” (niebieski przycisk z ikoną ołówka).',
            then: 'Rozwinie się formularz z już wybranym kontrahentem i wklejoną nazwą dokładnie w takiej postaci, jak widnieje na wyciągu.',
          },
          {
            do: 'Zostaw tekst bez poprawiania (łącznie z dziwnymi spacjami) i kliknij „Zapisz nazwę”.',
            then: 'Pojawi się potwierdzenie „Nazwa alternatywna zapisana — kolejne wyciągi dopasują się automatycznie”.',
          },
        ],
        expect: [
          'Przy następnej konwersji ta sama transakcja dopasuje się od razu, bez kosztu AI i bez ręcznej decyzji.',
          'Nazwy alternatywne widać i można je edytować w kartotece: menu „Kontrahenci” → wybrany kontrahent.',
          'Jeżeli kontrahent ma już taką nazwę, aplikacja powie „Ten kontrahent ma już taką nazwę” i nie zrobi duplikatu.',
        ],
        note: {
          type: 'tip',
          text: 'Nie „ładź” tekstu przed zapisem. Dopasowanie porównuje to, co przysyła bank — im wierniej przepisana pisownia, tym pewniejsze trafienie.',
        },
      },
      {
        id: 'dopasuj-ponownie',
        kind: 'new',
        icon: 'refresh',
        title: 'Przycisk „Dopasuj ponownie” w akceptacji',
        summary:
          'Dodałeś w trakcie przeglądania nowego kontrahenta? Jeden klik i AI przelicza wydatki bez kontrahenta jeszcze raz — już z jego uwzględnieniem.',
        details: [
          'Wcześniej, żeby uwzględnić kontrahenta dodanego w trakcie akceptacji, trzeba było przerwać przegląd i przekonwertować plik od nowa.',
        ],
        where: ['Konwerter', 'Akceptacja transakcji', 'Dopasuj ponownie'],
        steps: [
          {
            do: 'Dodaj brakującego kontrahenta (menu „Kontrahenci”) i wróć do ekranu akceptacji.',
          },
          {
            do: 'Kliknij „Dopasuj ponownie” u góry listy transakcji.',
            then: 'Pojawi się pasek postępu „AI dopasowuje kontrahentów — transakcji…”.',
          },
        ],
        expect: [
          'Przeliczane są tylko wydatki bez kontrahenta, których jeszcze nie ruszałeś — Twoje ręczne decyzje zostają nietknięte.',
          'Po zakończeniu zobaczysz, ile transakcji AI dopasowało; jeśli nie ma czego liczyć, aplikacja powie o tym zamiast wysyłać zapytanie.',
        ],
      },
      {
        id: 'zakladki-modulow',
        kind: 'improved',
        icon: 'history',
        title: 'Historia przeniesiona do zakładek modułu',
        summary:
          'Historia nie jest już osobną pozycją w menu — siedzi jako zakładka wewnątrz modułu, którego dotyczy: „Konwersja | Historia”.',
        details: [
          'Odczyty liczników mają własną historię operacji, więc jedna wspólna pozycja w menu przestała się bronić. Każdy moduł pokazuje teraz tylko swoje wpisy.',
        ],
        where: ['Konwerter', 'zakładka Historia'],
        steps: [
          {
            do: 'Wejdź w „Konwerter” i przełącz się na zakładkę „Historia” u góry ekranu.',
            then: 'Zobaczysz historię konwersji wyciągów — tę samą oś czasu co wcześniej, pogrupowaną po dniach i bankach.',
          },
          {
            do: 'W „Odczytach liczników” zrób to samo — tam zakładka „Historia” pokazuje historię konwersji odczytów.',
            then: 'Widać dostawcę, wspólnoty, pliki źródłowe i folder, do którego trafiły pliki wyjściowe; jest też wyszukiwarka.',
          },
        ],
        expect: [
          'Każdy moduł pamięta, na której zakładce byłeś — przełączenie się na inny moduł i powrót wraca w to samo miejsce.',
          'Nic z historii nie zniknęło; zmieniło się tylko miejsce, z którego się ją otwiera.',
        ],
      },
      {
        id: 'ai-przelacznik',
        kind: 'improved',
        icon: 'bot',
        title: 'Przełącznik „Używaj AI przy konwersji”',
        summary:
          'W Ustawieniach można wyłączyć AI i konwertować całkowicie bez łączenia się z API — przydatne offline albo gdy chcesz zrobić przebieg za zero.',
        where: ['Ustawienia', 'Używaj AI przy konwersji'],
        expect: [
          'Domyślnie włączone. AI i tak dostaje wyłącznie te transakcje, których nie rozpoznały reguły, cache ani regex — czyli dokładnie te, które i tak trafiłyby do ręcznej akceptacji.',
          'Po wyłączeniu konwersja działa dalej, tylko nierozpoznane pozycje trafiają w całości do ekranu akceptacji.',
        ],
      },
      {
        id: 'co-nowego',
        kind: 'new',
        icon: 'sparkles',
        title: 'Ten ekran: „Co nowego”',
        summary:
          'Po każdej aktualizacji zobaczysz okno z opisem zmian — co doszło, gdzie to kliknąć i czego się spodziewać.',
        where: ['Menu boczne', 'Co nowego'],
        expect: [
          'Okno pokazuje się raz, po pierwszym uruchomieniu nowej wersji.',
          'W menu bocznym przy pozycji „Co nowego” świeci kropka, dopóki nie przeczytasz opisu bieżącej wersji.',
          'Wcześniejsze wersje są dostępne z listy po lewej stronie ekranu — nic nie znika.',
        ],
      },
      {
        id: 'pamiec-dopasowan',
        kind: 'improved',
        icon: 'coins',
        title: 'Aplikacja pamięta dopasowania AI',
        summary:
          'Raz dopasowany dostawca (np. comiesięczna faktura za wodę) przy kolejnym wyciągu rozpoznaje się z pamięci — bez wysyłania czegokolwiek do AI.',
        details: [
          'Pamięć trzyma tylko identyfikator kontrahenta i odświeża się przy każdym odczycie, więc zmiana nazwy albo usunięcie kontrahenta nie podstawi starych danych.',
          'Wpisy kasują się automatycznie po zmianie listy kontrahentów — nowo dodany kontrahent mógł być lepszym dopasowaniem.',
        ],
        expect: [
          'Efekt widać przy drugim i kolejnym wyciągu od tego samego banku: mniej pozycji do akceptacji i krótsza konwersja.',
          'Niedopasowania nie są zapamiętywane — pozycja bez kontrahenta zawsze dostaje kolejną szansę.',
        ],
      },
      {
        id: 'koszt-zapytania',
        kind: 'improved',
        icon: 'zap',
        title: 'Lista kontrahentów wysyłana raz na zapytanie',
        summary:
          'Wcześniej pełna lista kontrahentów powtarzała się w zapytaniu przy każdej nierozpoznanej transakcji. Teraz idzie raz i jest cache’owana po stronie API.',
        expect: [
          'Na zmierzonej, prawdziwej konwersji koszt jednego zapytania spadł z $0,093 do $0,010.',
          'Jakość dopasowań została bez zmian — typowa ścieżka z 10 kandydatami wygląda dokładnie tak jak wcześniej.',
        ],
      },
    ],
  },
  {
    version: '5.5.0',
    date: '2026-07-29',
    title: 'Kopie poza komputerem i klucz AI poza instalatorem',
    tagline:
      'Kopie zapasowe lądują dodatkowo w prywatnym repozytorium, a klucz do AI nie jest już zaszyty w pliku instalacyjnym.',
    highlights: [
      {
        id: 'kopie-offsite',
        kind: 'new',
        icon: 'shield',
        title: 'Kopie zapasowe wysyłane poza komputer',
        summary:
          'Automatyczna kopia, oprócz zapisu lokalnego, trafia do prywatnego repozytorium — w osobnym folderze dla każdego komputera.',
        expect: [
          'Po zamknięciu aplikacji komunikat o kopii mówi też, czy wysyłka poza komputer się powiodła.',
          'Awaria dysku nie oznacza utraty danych — kopię można odtworzyć z repozytorium.',
        ],
      },
      {
        id: 'klucz-z-chmury',
        kind: 'improved',
        icon: 'shield',
        title: 'Klucz do AI pobierany w trakcie działania',
        summary:
          'Aplikacja czyta klucz z bazy w chmurze przy starcie, zamiast mieć go wbudowanego w instalator.',
        expect: [
          'Dla użytkownika bez zmian — poza tym, że publicznie dostępny plik instalacyjny nie zawiera już żadnego klucza.',
        ],
      },
    ],
  },
  {
    version: '5.4.0',
    date: '2026-07-29',
    title: 'Pełna kopia danych i automatyczne migawki',
    tagline:
      'Wszystkie dane w jednym pliku JSON, kopia robiona sama przy zamykaniu aplikacji, a eksporty kartotek wreszcie kompletne.',
    stats: [
      { value: '14', label: 'dziennych kopii w zapasie' },
      { value: '6', label: 'zestawów danych w kopii' },
    ],
    highlights: [
      {
        id: 'kopia-pelna',
        kind: 'new',
        icon: 'save',
        title: 'Kopia i odtworzenie całej bazy',
        summary:
          'Jeden plik JSON z bankami, kontrahentami, adresami, typami kont, historią i ustawieniami — z odtworzeniem z powrotem do aplikacji.',
        where: ['Ustawienia', 'Kopia zapasowa'],
        steps: [
          { do: 'Wejdź w Ustawienia i znajdź sekcję kopii zapasowej.' },
          {
            do: 'Kliknij eksport, żeby zapisać plik, albo odtworzenie, żeby wgrać wcześniejszy.',
            then: 'Przed odtworzeniem aplikacja robi kopię bezpieczeństwa obecnego stanu i prosi o dodatkowe potwierdzenie.',
          },
        ],
        note: {
          type: 'warning',
          text: 'Wszyscy użytkownicy pracują na jednej wspólnej bazie w chmurze — odtworzenie kopii zmienia dane także innym osobom. Dlatego aplikacja pyta o potwierdzenie dwa razy.',
        },
      },
      {
        id: 'kopia-automatyczna',
        kind: 'new',
        icon: 'refresh',
        title: 'Kopia robi się sama',
        summary:
          'Świeża kopia powstaje przy każdym zamknięciu aplikacji, a start uzupełnia ją, gdyby poprzednim razem coś przerwało pracę.',
        expect: [
          'Trzymane jest 14 dziennych plików — starsze kasują się same.',
          'Przy zamykaniu okno chwilę czeka, aż kopia się zapisze; komunikat mówi, czy się udało.',
        ],
      },
      {
        id: 'eksporty-kartotek',
        kind: 'improved',
        icon: 'clipboard',
        title: 'Kompletne eksporty kartotek',
        summary:
          'Eksport adresów zawiera przypisania mieszkań i typy kont, eksport kontrahentów — wszystkie nazwy alternatywne i typ.',
        expect: [
          'Import banków nie tworzy już duplikatów: dopasowuje po nazwie i aktualizuje istniejący wpis.',
          'Import adresów nie przerywa się na jednym błędnym wierszu — zbiera błędy i pokazuje je na koniec.',
        ],
      },
    ],
  },
  {
    version: '5.2.0',
    date: '2026-07-03',
    title: 'Historia pogrupowana po dniach i bankach',
    tagline:
      'Zamiast płaskiej tabeli — oś czasu zwijana po dniach, a w Konwerterze podgląd ostatnich 30 dni.',
    highlights: [
      {
        id: 'os-czasu-historii',
        kind: 'improved',
        icon: 'history',
        title: 'Oś czasu zamiast tabeli',
        summary:
          'Historia konwersji grupuje się w sekcje dzienne, a w środku każdej — podsekcje po bankach.',
        where: ['Menu boczne', 'Historia'],
        steps: [
          { do: 'Kliknij dzień, żeby go rozwinąć.', then: 'Pokażą się banki z tego dnia.' },
          {
            do: 'Użyj przełącznika przy dniu, żeby rozwinąć albo zwinąć wszystkie banki naraz.',
          },
        ],
        expect: ['Domyślnie wszystko jest zwinięte, żeby długa historia nie zalewała ekranu.'],
      },
      {
        id: 'ostatnia-aktywnosc',
        kind: 'new',
        icon: 'folder',
        title: 'Ostatnia aktywność w Konwerterze',
        summary:
          'Pod listą plików widać konwersje z ostatnich 30 dni — z odnośnikiem do pełnej historii.',
        where: ['Konwerter', 'panel na dole ekranu'],
        expect: ['Panel odświeża się na bieżąco, w miarę jak pliki kończą konwersję.'],
      },
    ],
  },
];

export const LATEST_RELEASE: Release | undefined = RELEASES[0];

/** Numeric comparison of dotted versions: -1 / 0 / 1. Missing parts read as 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

export function findRelease(version: string): Release | undefined {
  return RELEASES.find((r) => r.version === version);
}

/**
 * The release to greet the user with for a given running app version: its own
 * entry, or — if this build has no entry yet — the newest one that isn't from
 * the future. Returns undefined when the running build predates every entry.
 */
export function releaseForVersion(appVersion: string): Release | undefined {
  return (
    findRelease(appVersion) ?? RELEASES.find((r) => compareVersions(r.version, appVersion) <= 0)
  );
}

/**
 * Should the "what's new" modal open? Yes when the release notes we would show
 * are newer than what this machine has already acknowledged. A machine that has
 * never acknowledged anything (empty string) counts as "show it" — a first-time
 * user benefits the most from the walkthrough.
 */
export function shouldShowWhatsNew(appVersion: string, lastSeenVersion: string): boolean {
  const release = releaseForVersion(appVersion);
  if (!release) return false;
  if (!lastSeenVersion) return true;
  return compareVersions(release.version, lastSeenVersion) > 0;
}
