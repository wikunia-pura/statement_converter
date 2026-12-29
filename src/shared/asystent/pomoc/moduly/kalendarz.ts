import type { PomocModul } from '../index';

export const KALENDARZ: PomocModul = {
  id: 'kalendarz',
  tytul: 'Kalendarz spotkań',
  opis: 'Wspólny kalendarz spotkań: typy, lokalizacje, uczestnicy, terminy wstępne i zmienione, materiały, dokumenty, zawiadomienia, PDF.',
  widoki: ['kalendarz'],
  sekcje: [
    {
      id: 'widok',
      tytul: 'Widok kalendarza',
      pytania: ['Jak znaleźć spotkanie?', 'Gdzie jest kalendarz?', 'Jak pokazać spotkania jako listę?', 'Czy inni widzą mój kalendarz?'],
      tresc: `
Zakładki: **Kalendarz**, **Typy spotkań**, **Lokalizacje**. Siatka miesiąca (tydzień od poniedziałku) i panel wybranego dnia; przełącznik „Miesiąc” / „Lista”. W kratce dnia najwyżej trzy spotkania, reszta „+N więcej”. Na dole panelu „Najbliższe”. Nad kalendarzem: wyszukiwarka (nazwa, wspólnota, notatka, typ, lokalizacja, e-mail uczestnika), kolorowe filtry typów (najedź — liczba spotkań w miesiącu i roku), filtr „Materiały”, „PDF”, odświeżanie. Kalendarz jest wspólny dla całego biura.`,
    },
    {
      id: 'nowe-spotkanie',
      tytul: 'Nowe spotkanie',
      pytania: ['Jak dodać spotkanie?', 'Jak usunąć spotkanie?', 'Jak skopiować spotkanie na inny dzień?'],
      tresc: `
Dwuklik w dzień (albo „+” w kratce, albo „Nowe spotkanie”). Wymagane są tylko nazwa, data i „Godzina od”; typ i wspólnota mogą zostać puste (tak wpisuje się np. nieobecność — patrz Najczęstsze zadania). Najpierw **Typ spotkania** i **Adres / wspólnota** — z nich tytuł składa się sam („Zebranie wspólnoty — ul. Lipowa 1”); wpisany ręcznie przestaje się aktualizować („Odtwórz z typu i adresu” wraca). Godzina „do” jest opcjonalna. **Termin**: potwierdzony (domyślnie) albo wstępny. **Lokalizacja** ze słownika. **Uczestnicy** z kont aplikacji („Dodaj wszystkich”, „Wyczyść”) — dodanie nie wysyła zaproszenia. Wybór wspólnoty dodaje jej zarząd; „Jednostka ZGN / pełnomocnik” wybierasz osobno. „Potrzebne materiały” i zadania dodasz w sekcji „Materiały i zadania”. Dodanie spotkania tego samego typu, które już jest, daje ostrzeżenie o duplikacie.

Edycja: dwuklik na spotkaniu albo ołówek na karcie; ikona dwóch kartek klonuje; kosz usuwa (bez cofania).`,
    },
    {
      id: 'terminy',
      tytul: 'Termin wstępny i zmieniony termin',
      pytania: ['Jak zmienić termin spotkania?', 'Co znaczy pomarańczowa ramka na spotkaniu?', 'Jak potwierdzić wstępny termin?'],
      tresc: `
- **Wstępny** termin: przerywana niebieska ramka, licznik „Termin wstępny” u góry miesiąca (kwadracik włącza filtr), „Potwierdź termin” na karcie.
- **Zmieniony termin**: gdy ktoś zmieni datę lub godzinę, karta dostaje pomarańczową ramkę „Zmieniony termin spotkania — Poprzednio: …”, licznik u góry i powiadomienie. „Zapoznałem się” wycisza to wszystkim (wspólna baza). Zmiana nazwy czy uczestników się nie liczy.`,
    },
    {
      id: 'materialy',
      tytul: 'Materiały, termin wysyłki i dokumenty',
      pytania: ['Jak oznaczyć, że materiały na zebranie są wysłane?', 'Do kiedy trzeba wysłać materiały?', 'Dlaczego nie mogę kliknąć „Przygotowane”?'],
      tresc: `
Spotkanie z „Potrzebne materiały” ma sekcję **Materiały** z krokami „Przygotuj” → „Przygotowane” → „Wysłane” (każdy krok naprzód powiadamia biuro; „Cofnij” cofa bez powiadomienia). Zapis takiego spotkania tworzy od razu wpis w **Zebraniach** (wersja 1.0); stan materiałów jest wspólny z zebraniem. Kroki „Przygotowane” i „Wysłane” oraz wysyłka zawiadomienia są nieaktywne, dopóki dokumenty zebrania nie są gotowe — podpowiedź mówi, których brakuje.

**Termin wysyłki** materiałów wylicza się z typu („Materiały wysłać X dni przed spotkaniem”, liczone od godziny spotkania); możesz wpisać inny dzień („Jak w typie” przywraca). Filtr „Materiały”: Niepotrzebne, Potrzebne, Do przygotowania, Przygotowane, Wysłane, Po terminie.

**Po wysyłce** kliknij „Oznacz jako wysłane” w sekcji „Materiały” na karcie spotkania. Mailing do wspólnoty wysyłasz osobno, w module Mailing — karta spotkania nie ma do niego przycisku. Spotkania, których termin wysyłki minął, a materiały nie wyszły, pokazuje filtr „Materiały” → „Po terminie” (z liczbą) i powiadomienie „Materiały po terminie”. Typ bez liczby dni nie ma wymogu.`,
    },
    {
      id: 'zawiadomienie',
      tytul: 'Zawiadomienie o zebraniu',
      pytania: ['Jak wysłać zawiadomienie o zebraniu?', 'Jak zrobić zawiadomienie dla właścicieli?'],
      tresc: `
Na karcie spotkania z wybraną wspólnotą: „Zawiadomienie o zebraniu”. Potrzebny jest szablon typu „Zawiadomienie o zebraniu” (Mailing → Szablony). Termin, godzina, wspólnota i miejsce wstawiają się same. Uzupełnij pola z pomarańczową ramką (lista „Do uzupełnienia” po prawej), sprawdź „Do kogo”, kliknij „Zapisz”, a potem „Pobierz PDF”, „Pobierz e-mail” (.eml — gotowy szkic w Outlooku) albo **„Wyślij”** (ze skrzynki z Ustawień, trafia do historii Mailingu przy spotkaniu). „Wyślij” jest nieaktywny, gdy brakuje pól, adresatów albo skrzynki — najedź, żeby zobaczyć, czego. Zawiadomienie zapisuje się przy aktualnej wersji zebrania.`,
    },
    {
      id: 'typy-lokalizacje-pdf',
      tytul: 'Typy spotkań, lokalizacje, kalendarz w PDF',
      pytania: ['Jak dodać typ spotkania?', 'Jak wydrukować kalendarz?', 'Jak dodać miejsce spotkania?'],
      tresc: `
**Typy spotkań**: nazwa, kolor, opis i „Materiały wysłać X dni przed spotkaniem” (1–365 albo puste = bez wymogu wysyłki). Usunięcie typu nie usuwa spotkań („Bez typu”). **Lokalizacje**: nazwa, adres, notatka; zmiana nazwy przechodzi na spotkania. **PDF**: przycisk „PDF” → „Miesiąc” albo „Okres” (do 24 miesięcy) → „Pobierz PDF”; włączone filtry zawężają też PDF. Natychmiastową, bogatszą podpowiedź po najechaniu na spotkanie włączysz w Ustawienia → Wygląd i działanie → „Podpowiedź spotkania w kalendarzu”.`,
    },
  ],
};

export const ZADANIA: PomocModul = {
  id: 'zadania',
  tytul: 'Zadania',
  opis: 'Wspólna tablica zadań biura: kolumny, osoby, terminy, priorytety, komentarze z @, załączniki, notatki przypięte, archiwum.',
  widoki: ['zadania'],
  sekcje: [
    {
      id: 'tablica',
      tytul: 'Tablica zadań',
      pytania: ['Jak dodać zadanie?', 'Jak otworzyć zadanie?', 'Jak zmienić tytuł zadania?', 'Jak zmienić osobę w zadaniu?', 'Jak oznaczyć zadanie jako zrobione?', 'Gdzie są zarchiwizowane zadania?'],
      tresc: `
Kolumny „Do zrobienia”, „W toku”, „Gotowe”, wspólne dla całego biura. „Dodaj zadanie” (albo „+” w kolumnie): tytuł (wymagany), opis, „Przypisane do” (pierwsza pozycja „Przypisz do mnie”), termin, status, priorytet, załączniki. **Kliknięcie w dowolne miejsce karty** — także w tytuł — otwiera zadanie (podgląd z pełnym opisem, plikami i komentarzami). Wyjątkiem są przyciski na karcie; od razu na niej zmieniasz: osobę (klik w imię), termin (klik w datę), priorytet (plakietka: Wysoki / Zwykły / Niski). **Tytuł i opis** zmieniasz w formularzu: „Edytuj” (ołówek po najechaniu na kartę albo przycisk w podglądzie); na samej karcie tytułu nie zmienisz. Wszystkie karty mają tę samą wysokość: widać na nich numer, priorytet, termin, tytuł, początek opisu i osobę — reszta jest w podglądzie. Zdjęcia, pliki, spotkanie i komentarze pokazują się na karcie tylko jako małe ikony z liczbą (obrazek, spinacz, kalendarz, dymek) — bez treści. Dymek z niebieską kropką i podświetleniem znaczy **nowy komentarz**, którego jeszcze nie widziałeś (od kogoś innego); znika, gdy otworzysz kartę albo rozmowę; stan „widziane” jest zapamiętywany na tym komputerze. Szybkie akcje (termin na dziś, przypisz do mnie, dodaj komentarz, otwórz w oknie, edytuj, archiwizuj, usuń) pojawiają się nad ikonami, gdy najedziesz na kartę. Kartę przeciągasz między kolumnami i w kolumnie (niebieska linia pokazuje miejsce). Termin po dacie jest czerwony; zadanie w „Gotowe” nigdy nie jest przeterminowane. Zadanie przy spotkaniu ma odnośnik do spotkania. „Archiwizuj zadanie” jest w stopce formularza edycji („Przywróć z archiwum” cofa).`,
    },
    {
      id: 'numer-zadania',
      tytul: 'Numer zadania',
      pytania: [
        'Gdzie jest numer zadania?',
        'Co znaczy #12 na karcie zadania?',
        'Jak powiedzieć komuś, o które zadanie chodzi?',
        'Czy numer zadania się zmienia?',
      ],
      tresc: `
Numer zadania to szary napis **#12** w lewym górnym rogu karty na tablicy (menu **Zadania**), przed priorytetem. Ten sam numer jest w podglądzie zadania, w formularzu edycji, w komentarzach i w oknie z zadaniem, a także przed tytułem na Pulpicie, na liście zadań spotkania i przy dołączaniu maila do istniejącego zadania. Wystarczy powiedzieć albo napisać „zadanie #12”, żeby było wiadomo, o które chodzi. Pan Funky też znajdzie zadanie po numerze.

Numer nadaje się sam przy dodaniu zadania i **nigdy się nie zmienia** — ani po zmianie tytułu, kolumny czy osoby, ani po archiwizacji. Numery rosną, ale mogą mieć przerwy: numer usuniętego zadania nie wraca (wyjątek: administrator przywrócił starszą kopię zapasową). Mają go też zadania dodane wcześniej. Numeru nie da się wpisać ani zmienić ręcznie. Zadanie o danym numerze znajdziesz, wpisując „#12” w pole „Szukaj po numerze, tytule lub opisie…” nad tablicą.`,
    },
    {
      id: 'okno-zadania',
      tytul: 'Zadanie w osobnym oknie (pod ręką w innych widokach)',
      pytania: [
        'Jak mieć treść zadania przed oczami, gdy pracuję w innym widoku?',
        'Jak otworzyć zadanie w osobnym oknie?',
        'Czy mogę przejść do Księgowań i dalej widzieć opis zadania?',
        'Jak schować okno z zadaniem?',
      ],
      tresc: `
Menu **Zadania** → kliknij kartę → **„Otwórz w oknie”** (ikona pinezki; jest też wśród ikon po najechaniu na kartę i w stopce formularza edycji). Zadanie otworzy się w małym oknie na dole po prawej, podobnym do czatu, i **zostaje na ekranie, gdy przejdziesz do innego widoku**, np. do Księgowań.

W oknie są: tytuł, priorytet, kolumna, osoba, termin, spotkanie, opis, załączniki i komentarze (możesz od razu pisać). Klik w pasek na górze zwija okno do samego paska z tytułem, drugi klik rozwija; obok są powiększanie i zamykanie (też Esc). „Edytuj” przenosi na tablicę i otwiera formularz zadania.

Otwarte może być **jedno zadanie naraz** — kolejne zastępuje poprzednie. Okno znika po zamknięciu aplikacji. Gdy w formularzu edycji są niezapisane zmiany, przycisk jest nieaktywny: najpierw zapisz. Z zadania otwartego w formularzu spotkania okna nie otworzysz — zrób to z tablicy zadań. Nie da się go przesunąć ani wynieść poza okno aplikacji: gdy zasłania dane, zwiń je do paska.`,
    },
    {
      id: 'szukanie-zadan',
      tytul: 'Szukanie zadania',
      pytania: [
        'Jak znaleźć zadanie po numerze?',
        'Jak wyszukać zadanie po nazwie?',
        'Nie mogę znaleźć zadania na tablicy, gdzie ono jest?',
      ],
      tresc: `
Menu **Zadania** → pole **„Szukaj po numerze, tytule lub opisie…”** nad filtrami. Wpisz numer (**#12**) albo słowa z tytułu lub opisu — karty zawężają się od razu podczas pisania. Wielkość liter, polskie znaki i kolejność słów nie mają znaczenia. „#12” pokazuje tylko to jedno zadanie; samo „12” albo „nr 12” także zadania z tym w tekście, np. z numerem lokalu.

Szukanie łączy się z filtrami: gdy zadania nie widać, kliknij „Wyczyść filtry” i wpisz je jeszcze raz. **Zadanie z archiwum** nie pokaże się na tablicy — ale liczba przy „Zarchiwizowane” mówi, ile pasujących tam jest; kliknij „Zarchiwizowane”, żeby je zobaczyć. Pole czyści krzyżyk albo Esc. Komentarze i nazwy załączników nie są przeszukiwane.`,
    },
    {
      id: 'filtry',
      tytul: 'Filtry zadań',
      pytania: ['Jak zobaczyć tylko swoje zadania?', 'Jak znaleźć zadania po terminie?', 'Dlaczego nie widzę wszystkich zadań?'],
      tresc: `
Nad tablicą trzy grupy łączące się ze sobą: **Kto** (Wszystkie, Przypisane do mnie, Nieprzypisane, osoba), **Termin** (Przeterminowane, Na dziś, Przyszłe, Bez terminu), **Priorytet**. Liczby przy opcjach mówią, ile kart zobaczysz. „Wyczyść filtry” wraca do wszystkiego, „Pokazano X z Y” mówi, że filtr działa. Na Pulpicie Twoje otwarte zadania są w widżecie „Moje zadania”; z niego przejdziesz na całą tablicę.`,
    },
    {
      id: 'komentarze-zalaczniki',
      tytul: 'Komentarze, załączniki, przypięte notatki',
      pytania: [
        'Jak dodać komentarz do zadania?',
        'Jak dołączyć plik do zadania?',
        'Co znaczy dymek z niebieską kropką?',
        'Zamknąłem zadanie w trakcie pisania komentarza, czy tekst przepadł?',
        'Dlaczego w polu komentarza jest już jakiś tekst?',
      ],
      tresc: `
- **Komentarze**: ikona dymka z liczbą na karcie (klik otwiera rozmowę; karta bez komentarzy ma „Dodaj komentarz” wśród akcji po najechaniu). „@” + imię oznacza osobę (dostaje powiadomienie; osoba przypisana też). Ctrl/Cmd+Enter wysyła. Do 2000 znaków, usuwasz tylko własne (ikona kosza pojawia się po najechaniu na komentarz), edycji nie ma. W rozmowie Twoje komentarze są po prawej, cudze po lewej, a data jest raz na dzień na poziomej linii.
- **Niedodany komentarz nie przepada**: gdy zamkniesz zadanie w trakcie pisania (albo przejdziesz do innego widoku, albo zamkniesz aplikację), tekst razem z oznaczonymi osobami czeka w polu komentarza tego zadania — otwórz je ponownie i dokończ. Nikt inny go nie widzi i nikt nie dostaje powiadomienia, dopóki nie klikniesz „Dodaj komentarz”. Szkic jest zapisany tylko na tym komputerze; żeby się go pozbyć, wyczyść pole.
- **Załączniki**: dowolny plik do 5 MB, wspólny dla biura (w chmurze). Zdjęcia (JPG, PNG, GIF, WebP, BMP) mają miniatury i podgląd na cały ekran (kółko myszy powiększa, ← → przełącza, Esc zamyka); HEIC nie ma podglądu. „Pobierz wszystkie” przy co najmniej dwóch plikach. Kopia zapasowa ma tylko opisy załączników, nie pliki.
- **Przypięte notatki** pod filtrami: uwagi do całej tablicy (do 1000 znaków), edytujesz i usuwasz tylko swoje.

Powiadomienia: przypisanie, zmiana Twojego zadania, minięty termin, komentarz/@ — nigdy o własnych zmianach. Samo przestawienie kolejności kart nie powiadamia.`,
    },
  ],
};
