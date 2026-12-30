import type { PomocModul } from '../index';

/** The Pulpit view: the personal / team dashboard (the month's bookings list moved to Księgowania). */
export const DASHBOARD: PomocModul = {
  id: 'dashboard',
  tytul: 'Pulpit — dashboard',
  opis: 'Pierwszy ekran: liczniki, lista „Wymaga uwagi”, powiadomienia i widżety (Księgowania, Zadania, Kalendarz, Poczta, Przeglądy) z akcjami na miejscu; tryb Zespół (domyślny) i Moje.',
  widoki: ['pulpit'],
  sekcje: [
    {
      id: 'uklad',
      tytul: 'Układ Pulpitu',
      pytania: ['Co widać na Pulpicie?', 'Jak działa Pulpit?', 'Co jest na pierwszym ekranie po uruchomieniu?'],
      tresc: `
Pulpit to pierwszy ekran po uruchomieniu (także klik w logo FF). Pokazuje, co wymaga Twojej uwagi we wszystkich modułach naraz — nie jest jedynym miejscem pracy, ale najczęstsze akcje zrobisz bez wychodzenia z niego. Od góry:
- powitanie, dzisiejsza data, przełącznik **Zespół / Moje**, przycisk **„Widżety”** i kółeczko odświeżania (dane odświeżają się też same co 5 minut);
- rząd **liczników**;
- w trybie Zespół, po włączeniu w „Widżety” — tabela **„Zespół — podział na osoby”** (domyślnie wyłączona);
- dwie kolumny: **„Wymaga uwagi”** (lewa) i **„Powiadomienia”** (prawa);
- **widżety** modułów w wierszach: szerokie listy z przyciskami (Księgowania, Zadania) po lewej, węższe (Kalendarz, Poczta, Przeglądy) po prawej; karty w jednym wierszu zaczynają się i kończą na tej samej wysokości (Kalendarz „dziś i jutro” stoi nad Pocztą). W wąskim oknie widżety idą jeden pod drugim. **Domyślnie włączone są tylko Księgowania i Zadania**; Kalendarz, Pocztę, Przeglądy i tabelę zespołu włączasz sam: „Widżety” u góry → zaznacz.

W wierszach przycisk na końcu robi główną akcję: zielony ✓ przy zadaniu i mailu oznacza „załatwione”, a przy wspólnocie są przyciski jak w Księgowaniach. Osoba stoi tuż przed nim; za długie imię i nazwisko kończy się „…”.

Pełna lista wspólnot miesiąca (kafelki, filtry, K / Z / ✓) jest w menu Księgowania → zakładka „Księgowania” (moduł „Księgowania (lista wspólnot w miesiącu)”).`,
    },
    {
      id: 'liczniki',
      tytul: 'Liczniki',
      pytania: ['Co znaczą liczby u góry Pulpitu?', 'Co to jest „Zaległe w DOM”?', 'Skąd się bierze liczba nieoznaczonych w DOM?'],
      tresc: `
- **Nieoznaczone w DOM** — wspólnoty bieżącego miesiąca z plikiem księgowym, który nie jest jeszcze oznaczony w DOM (w trybie Moje — tylko te, które księgujesz Ty). Klik w ten kafel przewija do widżetu Księgowania (pasek stanu miesiąca). Osobny czerwony kafel **„Zaległe w DOM”** (widoczny, gdy są takie wspólnoty) liczy je z **3 poprzednich miesięcy**; klik w niego filtruje „Wymaga uwagi”, ponowny klik pokazuje wszystko.
- **Zadania po terminie**, **Zadania długo wiszą**, **Spotkania dziś**, **Materiały po terminie** (pokazywany tylko, gdy jest coś po terminie), **Maile do obsłużenia**, **Przeglądy po terminie** — klik filtruje listę „Wymaga uwagi” do tej rzeczy, ponowny klik (albo krzyżyk przy nazwie filtra) pokazuje wszystko.
- **Gotowe zadania (7 dni)** — zadania przeniesione do „Gotowe” w ostatnich 7 dniach; klik otwiera tablicę Zadania.`,
    },
    {
      id: 'wymaga-uwagi',
      tytul: 'Lista „Wymaga uwagi” i kolejność',
      pytania: ['Co to jest lista „Wymaga uwagi”?', 'Dlaczego to zadanie jest w „Długo wiszą”?', 'Co mam dziś do zrobienia?', 'Dlaczego w „Wymaga uwagi” nie ma moich maili ani zadań?'],
      tresc: `
Lista zbiera rzeczy z modułów w grupach, w tej kolejności:
1. **Po terminie** — zadania z terminem w przeszłości, spotkania z materiałami po terminie, przeglądy po terminie.
2. **Zaległe w DOM** — poprzednie miesiące (do 3 wstecz) z nieoznaczonymi wspólnotami; „Pokaż wspólnoty” rozwija listę z akcjami.
3. **Dziś** — zadania z terminem na dziś, dzisiejsze spotkania, przeglądy z terminem dziś.
4. **Długo wiszą** — zadania, które za długo stoją w jednej kolumnie: domyślnie **„Do zrobienia” dłużej niż 14 dni** albo **„W toku” dłużej niż 7 dni**. Liczy się czas od ostatniej zmiany kolumny (statusu), nie od utworzenia. Progi ustawia administrator: Ustawienia → Administracja → „Pulpit — zadania, które utknęły” (jedno ustawienie dla całego zespołu, za hasłem do Administracji).
5. **Poczta** — maile przypisane do Ciebie (w trybie Zespół: wszystkie otwarte), jeszcze nie załatwione.

W każdej grupie na górze jest to, co czeka najdłużej. W trybie Zespół przy każdej pozycji widać osobę (albo „Wspólne” — np. spotkanie bez uczestników).

Brakuje maili, zadań albo spotkań, które powinny tu być? Lista pokazuje tylko rzeczy z włączonych widżetów: „Widżety” u góry Pulpitu → zaznacz brakujący (np. Poczta).`,
    },
    {
      id: 'akcje',
      tytul: 'Akcje na Pulpicie',
      pytania: ['Co mogę zrobić bezpośrednio na Pulpicie?', 'Co znaczą kolory paska na Pulpicie?', 'Dlaczego nie ma mojej wspólnoty na liście na Pulpicie?'],
      tresc: `
- **Księgowania** („Księgowania · miesiąc”) nie powtarza listy z Księgowań. Ma dwie części:
  - **pasek stanu miesiąca** — każda wspólnota w jednym kolorze: **W DOM** (zielony), **Do oznaczenia (Z)** (przekonwertowane, czekają na DOM), **Do konwersji (K)** (wyciąg czeka na konwersję), **Błędy** (konwersja się nie udała), **Brak wyciągu** (szary — dla wspólnoty nie ma w tym miesiącu ani wyciągu, ani pliku księgowego; to samo co szare kółko z zerem w Księgowaniach) i **Nieksięgowalne**. Pod paskiem legenda z liczbami. Klik w kawałek paska albo w pozycję legendy otwiera na Pulpicie to samo okienko co klik w nazwę wspólnoty, tylko z wierszami wszystkich wspólnot w tym stanie (jak w Księgowaniach: rozwijane, z notatkami, plikami, konwersją i „Kto księguje”). Przycisk „Pokaż w Księgowaniach” na dole okienka przechodzi do Księgowań na tym miesiącu z włączonym filtrem tego stanu (np. „Oczekujące na DOM”). Nad paskiem: „X z Y oznaczonych w DOM”.
  - **„Do konwersji i oznaczenia w DOM”** — tylko wspólnoty, przy których da się teraz coś zrobić: wyciąg czeka na konwersję (**K**) albo przekonwertowany plik czeka na oznaczenie w DOM (**Z**). Kolejność: najpierw Z (zostało tylko oznaczenie w DOM), potem K; w każdej części kolejka priorytetów miesiąca, potem alfabetycznie. Nie ma tu wspólnot skończonych, bez wyciągu, z samym błędem konwersji ani nieksięgowalnych — te widać w pasku (klik w jego kawałek pokazuje je w okienku). Pusta lista = „Nic do konwersji ani do oznaczenia w DOM”.
  Zaległe miesiące są w „Wymaga uwagi”. Przy wspólnocie z tej listy (i z zaległych w „Wymaga uwagi”), jak w Księgowaniach, przycisk w wierszu zależy od stanu wspólnoty: **K** (są pliki do konwersji — otwiera okienko wspólnoty), **Z** („Zaksięgowane” — oznacza w DOM wszystkie nieoznaczone pliki księgowe wspólnoty z tego miesiąca; przekonwertowane, czekają na DOM), ✓ (wszystko już w DOM) albo **„nieksięgowalna”** (nie ma jeszcze żadnego pliku). Pulpit nie oferuje akcji, której nie ma w Księgowaniach. Klik w nazwę wspólnoty otwiera jej wiersz z Księgowań (notatki, pliki, konwersja, „Kto księguje”) w okienku na Pulpicie, bez przechodzenia do Księgowań; „Pokaż w Księgowaniach” na dole okienka otwiera tę wspólnotę w pełnym widoku. Menu „⋯”: oznaczenie wyciągu bez konwersji jako zaksięgowanego (z potwierdzeniem), dodanie / zdjęcie priorytetu, notatka priorytetu, uwaga do wspólnoty (z tagowaniem @) i „Pokaż w Księgowaniach”.
- **Zadania**: status (klik w plakietkę statusu), termin (klik w datę otwiera kalendarzyk) i osoba (lista osób) zmieniasz w wierszu, a zielony przycisk ✓ na końcu przenosi zadanie do „Gotowe”; klik w tytuł otwiera kartę zadania w okienku (z „Edytuj”).
- **Kalendarz**: „Otwórz” albo klik w nazwę otwiera kartę spotkania w okienku.
- **Poczta**: klik w wiersz otwiera mail w okienku — ten sam widok co w module Poczta (karta AI, treść, załączniki i jego przyciski); jeśli mail zostanie w tym czasie przeniesiony albo zniknie, okienko samo się zamyka. W wierszu osobę zmienisz z listy (mail prywatny nie ma osoby), a zielony ✓ oznacza mail jako załatwiony od razu.
- **Przeglądy**: „Przejdź” otwiera zakładkę typu przeglądu w module Przeglądy.`,
    },
    {
      id: 'powiadomienia',
      tytul: 'Powiadomienia na Pulpicie',
      pytania: ['Jak usunąć powiadomienie z Pulpitu?', 'Jak skasować wszystkie powiadomienia naraz?', 'Czym różnią się powiadomienia na Pulpicie od dzwonka?'],
      tresc: `
Kolumna „Powiadomienia” to ta sama lista co pod dzwonkiem, tylko większa: nieprzeczytane na górze (pogrubione), podział na „Dziś” i „Wcześniej”. Klik otwiera rzecz (zadanie i spotkanie w okienku na Pulpicie — zawsze w aktualnej wersji, z ostatnimi zmianami; mail w module Poczta, księgowanie w Księgowania → „Księgowania”); po najechaniu na wiersz widać przy nim „Oznacz jako przeczytane” (ptaszek) i „Usuń” (kosz). **Wszystkie naraz**: dwie ikony w prawym górnym rogu tej kolumny, takie same jak pod dzwonkiem — ptaszek w kółku „Oznacz wszystkie jako przeczytane” i kosz „Usuń wszystkie”. Kosz czyści listę od razu, bez pytania i bez cofania, także pod dzwonkiem; znikają tylko powiadomienia, a zadania, maile i spotkania zostają. Wyszarzona ikona = nie ma czego oznaczyć albo usunąć. Powiadomienia są osobiste — zapisane na tym komputerze, jak w dzwonku.`,
    },
    {
      id: 'tryby-widzety',
      tytul: 'Moje / Zespół i widżety',
      pytania: ['Jak zobaczyć tylko swoje rzeczy na Pulpicie?', 'Jak ukryć widżet?', 'Nie chcę widzieć maili w „Wymaga uwagi” — jak je wyłączyć?', 'Czym się różni Moje od Zespół?', 'Kto w zespole ma ile do zrobienia?', 'Dlaczego na Pulpicie nie ma poczty ani kalendarza?'],
      tresc: `
- **Zespół** (pierwszy i domyślny) — wszystko, z osobą przy pozycji. Kto ma ile do zrobienia, pokazuje tabela **„Zespół — podział na osoby”** pod licznikami: domyślnie wyłączona, włączasz ją w „Widżety” → „Zespół — podział na osoby”. Ma wiersz na osobę (i „Bez osoby” dla nieprzypisanych), a kolumny tylko z włączonych widżetów; kto nie ma w nich nic do zrobienia, tego w tabeli nie ma. W trybie Moje tabeli nie ma.
- **Moje** — tylko Twoje rzeczy: wspólnoty, które księgujesz w danym miesiącu (przypisanie „Kto księguje”), Twoje zadania, spotkania, w których jesteś uczestnikiem (i te bez uczestników), maile przypisane do Ciebie; przeglądy są wspólne, więc widać je w obu trybach. Widżet Księgowania liczy pasek i listę do konwersji / oznaczenia tylko z Twoich wspólnot („Moje wspólnoty: X z Y oznaczonych w DOM”); w trybie Zespół — ze wszystkich.
- Wybór trybu i widżetów jest zapamiętany na tym komputerze: po powrocie na Pulpit (i po ponownym uruchomieniu aplikacji) widzisz ten tryb, który ostatnio wybrałeś. „Widżety” → zaznacz, które pokazać, strzałkami ustaw kolejność (tabela zespołu ma stałe miejsce pod licznikami). Dopóki nic nie zmienisz, włączone są tylko Księgowania i Zadania; kto wcześniej sam ustawił widżety, zostaje przy swoim wyborze. Wyłączony widżet zabiera ze sobą swoje kafelki-liczniki (filtry): bez Księgowań znikają „Nieoznaczone w DOM” i „Zaległe w DOM”, bez Zadań — „Zadania po terminie”, „Zadania długo wiszą” i „Gotowe zadania (7 dni)”, bez Kalendarza — „Spotkania dziś” i „Materiały po terminie”, bez Poczty — „Maile do obsłużenia”, bez Przeglądów — „Przeglądy po terminie”. W trybie Zespół tak samo znikają odpowiadające im kolumny tabeli zespołu. Z listy „Wymaga uwagi” też znikają pozycje wyłączonego widżetu: bez Poczty nie ma w niej maili, bez Zadań — zadań, bez Kalendarza — spotkań, bez Przeglądów — przeglądów, bez Księgowań — zaległych w DOM. Nic się przy tym nie kasuje: wszystko nadal jest w swoim module, a włączenie widżetu z powrotem przywraca kafelki, kolumny i pozycje na liście.
- Widżety: **Księgowania** (bieżący miesiąc: pasek stanu i lista do konwersji / oznaczenia w DOM), **Zadania** (liczby w kolumnach, ile długo wisi, Gotowe z 7 dni, otwarte zadania według terminu), **Kalendarz** (dziś i jutro), **Poczta**, **Przeglądy** (typy z czymś po terminie albo wkrótce). Każdy ma link do pełnego modułu; długie listy rozwija „Pokaż wszystkie”.`,
    },
  ],
};
