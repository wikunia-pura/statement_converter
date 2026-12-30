import type { PomocModul } from '../index';

export const PULPIT: PomocModul = {
  id: 'pulpit',
  tytul: 'Księgowania (lista wspólnot w miesiącu)',
  opis: 'Co jest do zaksięgowania w miesiącu: wspólnoty, pliki z folderu, konwersje, oznaczenia „w DOM”, priorytety, uwagi, przypisania osób.',
  // The Księgowania view's Księgowania tab (prompt.ts picks it by the tab); the Pulpit view is the dashboard module.
  widoki: [],
  sekcje: [
    {
      id: 'uklad',
      tytul: 'Układ ekranu Księgowań',
      pytania: ['Gdzie jest lista wspólnot do zaksięgowania?', 'Jak zmienić miesiąc w Księgowaniach?', 'Gdzie podział się Konwerter?'],
      tresc: `
Pełna lista wspólnot do zaksięgowania w wybranym miesiącu jest w menu **Księgowania** → zakładka „Księgowania” (w menu dawniej „Konwerter”). Dawniej ten ekran był Pulpitem; teraz Pulpit to dashboard z tym, co wymaga uwagi (moduł „Pulpit — dashboard”), a na nim widżet Księgowania z Twoimi wspólnotami bieżącego miesiąca i najczęstszymi akcjami.

Baner miesiąca: nazwa miesiąca z grafiką pory roku, przycisk „Ściągawka” (na kogo uważać przy księgowaniu), strzałki ‹ ›, lista miesięcy, „Dziś”, kółeczko odświeżania (pobiera zmiany innych osób bez czyszczenia ekranu). Pod nazwą: ile wspólnot ma księgowanie i ile zostaje bez oznaczenia w DOM, zdanie z następnym krokiem i pasek „Zaksięgowane w DOM” (X z Y wspólnot, procent). Miesiąc z błędem konwersji nie jest skończony („Najpierw błędy…”).`,
    },
    {
      id: 'miesiac-wyciagu',
      tytul: 'Do którego miesiąca trafia plik',
      pytania: ['W którym miesiącu szukać skonwertowanego pliku?', 'Skonwertowałam wyciąg i nie widzę go w tym miesiącu', 'Dlaczego plik jest w innym miesiącu?'],
      tresc: `
Plik księgowy liczy się w miesiącu, **za który jest wyciąg** (okres z transakcji), a nie w miesiącu konwersji. Wyciąg za wrzesień skonwertowany w październiku jest w Księgowaniach we wrześniu — przełącz Księgowania na wrzesień, żeby go oznaczyć w DOM.`,
    },
    {
      id: 'niepelny-miesiac',
      tytul: 'Niepełny miesiąc (wyciąg za część miesiąca)',
      pytania: ['Co znaczy „Niepełny miesiąc”?', 'Brakuje kilku dni w wyciągu, co zrobić?', 'Co znaczy niebieski znaczek przy wspólnocie?'],
      tresc: `
Wspólnota może wyglądać na zaksięgowaną, choć wyciąg obejmuje tylko część miesiąca (np. 1–15 grudnia) — reszta dni nie jest wtedy zaksięgowana. **Co zrobić**: pobierz z banku wyciąg za brakujące dni, wrzuć go („Znajdź pliki księgowe” albo ikona wrzucania wyciągu przy wspólnocie), skonwertuj i oznacz w DOM. Znaczek to ostrzeżenie, nie blokada — nie zmienia statusu „zaksięgowane w DOM”.

- W rozwiniętym wierszu, pod datą konwersji, widać zakres dni tego księgowania (np. „01.12 – 15.12”); gdy to część miesiąca, jest niebieski.
- Wspólnota dostaje niebieski znaczek **„Niepełny miesiąc”** z zakresem dni, obok znaczka banku — po najechaniu widać, jakie okresy są zaksięgowane i że brakujące dni trzeba zaksięgować **osobnym wyciągiem**.
- W drugim rzędzie paska (FILTRY) jest przełącznik **„Niepełny miesiąc”** z licznikiem — pokazuje tylko takie wspólnoty; „Wyczyść filtry” wyłącza wszystkie filtry naraz.
- Co liczy się jako niepełny: wyciąg zaczyna się później albo kończy wcześniej niż brzeg miesiąca, albo między wyciągami jest dziura — **bez żadnej tolerancji**, wyjątkiem są tylko soboty, niedziele i święta (bank wtedy nie pracuje, np. wyciąg PKO BP zaczyna się w pierwszy dzień roboczy). Wybranie w eksporcie banku 3. zamiast 1. dnia w środę zawsze da znaczek. W BOŚ zakres wpisuje się ręcznie przy eksporcie, więc tam nie wolno pominąć nawet weekendu. Kilka wyciągów jedno po drugim (1–15, potem 16–31) pokrywa miesiąc razem. Sprawdzane jest **każde konto osobno** (Eksploatacja, Remontowe…) — po numerze rachunku zapisanym w wyciągu, więc wyciągi jednego rachunku pokrywają miesiąc razem, nawet gdy pliki księgowe z różnych konwersji nazwano inaczej (np. „Eksploatacja_2” i „Eksploatacja”). Gdy aplikacja nie zna dni wyciągu, wspólnoty nie oznacza jako niepełnej — nigdy na domysł.
- **Saldo nie zgadza się z poprzednim wyciągiem**: gdy saldo otwarcia jest inne niż saldo zamknięcia poprzedniego wyciągu konta, między wyciągami brakuje operacji — miesiąc jest niepełny bez względu na daty, a podpowiedź znaczka podaje oba salda i dzień końca poprzedniego wyciągu. Trzeba znaleźć i zaksięgować brakujący wyciąg (albo sprawdzić, czy poprzedni miesiąc zaksięgowano z właściwego pliku).`,
    },
    {
      id: 'okres-niepotwierdzony',
      tytul: 'Okres niepotwierdzony (szary znaczek)',
      pytania: ['Co znaczy „Okres niepotwierdzony”?', 'Co to za szary znaczek z przerywaną ramką?'],
      tresc: `
**„Okres niepotwierdzony”** (szary znaczek z przerywaną ramką): część dni wyciągu aplikacja zna tylko z dat operacji, bo pliku wyciągu nie ma ani na tym komputerze, ani w chmurze, a konto nie ma poprzedniego salda — i z samych operacji wychodzi luka. To **nie** jest „Niepełny miesiąc”: nie liczy się do filtra „Niepełny miesiąc” ani jego licznika. Po najechaniu widać okresy policzone z operacji. Tak samo przy wyciągu BNP pobranym za zakres dat i gdy paczka raportów dziennych PKO BP ma nazwę inną niż nadana przez bank: koniec okresu to wtedy ostatni dzień z operacjami. Stara konwersja, której operacje mieszczą się w potwierdzonym wyciągu (zwykle ten sam wyciąg skonwertowany wcześniej), nie zmienia udowodnionej luki w „Okres niepotwierdzony” — to nadal „Niepełny miesiąc”. Warto zajrzeć do wyciągu w banku; zwykle wystarczy, że w miesiącu nie było operacji na początku lub końcu.`,
    },
    {
      id: 'skad-dni-wyciagu',
      tytul: 'Skąd aplikacja zna dni wyciągu',
      pytania: ['Skąd program wie, za jakie dni jest wyciąg?', 'Dlaczego program źle rozpoznał okres wyciągu?'],
      tresc: `
- Dni wyciągu aplikacja bierze z **samego pliku wyciągu** (.sta, .xml, .exp), a nie z dat pierwszej i ostatniej operacji — spokojny pierwszy tydzień bez wpłat nie jest brakującym tygodniem. Miesięczny wyciąg BNP, BOŚ, Erste, Pocztowy i miesięczny wyciąg PKO BP zapisują w pliku okres wyciągu. BNP pobrany za **zakres dat** ma w pliku tylko dni z operacjami, więc początek wynika z ciągłości sald (jak w ING), a koniec to ostatni dzień z operacjami. PKO BP w paczce ZIP („Raporty_MT940_RRRRMMDD_RRRRMMDD.zip”) ma osobny raport tylko za dni z operacjami, więc okres eksportu bierze się z **nazwy paczki nadanej przez bank** (np. 20261102_20261130 = 2–30 listopada) — także wtedy, gdy samej paczki nie ma już ani na tym komputerze, ani w chmurze: wystarczy nazwa pliku zapisana przy konwersji. ING, Alior i PKO SA zapisują tylko dzień końca, więc początek wynika z **ciągłości sald**: saldo otwarcia wyciągu musi być równe saldu zamknięcia któregoś z wcześniejszych wyciągów tego konta (zwykle poprzedniego; wcześniej skonwertowana osobno część miesiąca nie przeszkadza) — wtedy wyciąg zaczyna się dzień po nim (tak samo dla każdego wyciągu, który nie podaje początku). PKO Biznes (paczka Elixir) nie ma w pliku ani okresu, ani sald.
- Gdy konto nie ma w programie poprzedniego wyciągu (nowa wspólnota, nowe konto): w ING i Alior wyciąg numer N za miesiąc N zaczyna się 1. dnia; w pozostałych przypadkach aplikacja zna tylko dni operacji — i **nie** zgłasza z tego „Niepełnego miesiąca” (dostaje oznaczenie „Okres niepotwierdzony”).
- Starsze konwersje (sprzed tej funkcji) nie mają zapisanego okresu ani sald — aplikacja uzupełnia je sama przy otwarciu Księgowań z pliku źródłowego, o ile plik się od konwersji nie zmienił; gdy pliku nie ma na tym komputerze, pobiera w tle jego kopię z chmury (archiwum plików z Historii) i sprawdza, że to ten sam plik. Do tego czasu bierze okres przypiętego wyciągu, a w ostateczności daty operacji („Okres niepotwierdzony”).`,
    },
    {
      id: 'nakladajace-sie-wyciagi',
      tytul: 'Nakładające się wyciągi (te same dni w dwóch plikach)',
      pytania: ['Co znaczy „Nakładające się wyciągi”?', 'Te same dni są w dwóch wyciągach, co zrobić?', 'Pobrałam wyciąg dwa razy za te same dni'],
      tresc: `
Dwa wyciągi mogą objąć te same dni — np. jeden kończy się 18., a drugi zaczyna 15. Operacje z 15–18 są wtedy w obu plikach i mogą zostać zaksięgowane **podwójnie**:
- Wspólnota dostaje pomarańczowy znaczek **„Nakładające się wyciągi”** ze wspólnymi dniami; po najechaniu widać oba pliki, ich okresy, konto i wspólne dni.
- W rozwiniętym wierszu oba pliki (wyciąg z folderu albo konwersja) mają znaczek **„Nakłada się …”** z nazwą drugiego pliku w podpowiedzi. Wyciąg z folderu jest sprawdzany **już przed konwersją**.
- W pasku FILTRY pojawia się przełącznik **„Nakładające się wyciągi”**.
- **Każde konto osobno**: porównywane są tylko wyciągi tego samego rachunku (po numerze rachunku z wyciągu, a gdy go brak — po typie konta). Eksploatacja i Remontowe, oba za 1–30, się **nie** nakładają.
- Sprawdzane są też sąsiednie miesiące: wyciąg 23.10–03.11 nakłada się na wyciąg od 02.11 i znaczek jest w obu miesiącach.
- **Nie** jest nakładaniem ten sam wyciąg skonwertowany lub pobrany ponownie ani wyciąg, który zaczyna się tego dnia, w którym poprzedni się skończył, jeśli saldo się zgadza. Bez ustalonego okresu albo konta znaczka nie ma.
- Co zrobić: zbędną konwersję, której nie ma jeszcze w DOM, odrzuć („⋯” → „Odrzuć”), a zbędny wyciąg odepnij i pobierz z banku właściwy okres. Gdy oba są już w DOM, sprawdź tam, czy operacje z tych dni nie są podwójne.
- Przed konwersją i oznaczeniem w DOM takiego pliku program pokazuje okno **„Sprawdź, zanim zaksięgujesz”** (oba pliki, wspólne dni, co już jest w DOM). To nie blokada: „… mimo to” kontynuuje, a przy konwersji kilku plików „Bez nakładających się” pomija te podejrzane. Plik wrzucony ręcznie ostrzega dopiero przy DOM.`,
    },
    {
      id: 'kafelki',
      tytul: 'Kafelki (filtry) i lista wspólnot',
      pytania: ['Co znaczą kafelki nad listą wspólnot?', 'Jak pokazać tylko niezaksięgowane wspólnoty?', 'Czym się różni „Niezaksięgowane” od „Brak wyciągów”?', 'Jak posortować listę wspólnot?'],
      tresc: `
Kafelki liczą **wspólnoty**, nie pliki, i są filtrami listy:
- **Wszystkie** — wszystkie wspólnoty z Adresów (także bez konwersji w tym miesiącu).
- **Niezaksięgowane** — w tym miesiącu nie powstał żaden plik księgowy: albo nie ma jeszcze wyciągu (te same wspólnoty są w „Brak wyciągów”), albo wyciąg jest, ale nie został skonwertowany („Gotowe do zaksięgowania”, a po nieudanej konwersji „Błędy”). Gdy plik księgowy powstanie, wspólnota przechodzi do „Oczekujące na DOM”.
- **Gotowe do zaksięgowania** — wyciąg z folderu czeka na konwersję.
- **Oczekujące na DOM** — plik księgowy jest, ale nie jest (w całości) oznaczony w DOM.
- **Oznaczone w DOM** — zamknięte.
- **Brak wyciągów** — nie znaleziono jeszcze wyciągu w folderze i nic nie skonwertowano. To część „Niezaksięgowanych”: tu najpierw trzeba zdobyć wyciąg.
- **Bez PDF** — wyciąg nie ma PDF-a.
- **Błędy** — konwersja się nie udała albo plik wspólnoty jest uszkodzony.
- **Nieksięgowalne** — wspólnoty oznaczone jako nieksięgowalne w tym miesiącu.

Kolejność kafelków zmienisz w Ustawienia → Wygląd i działanie → „Zmień kolejność filtrów”. Nad listą: wyszukiwarka (nazwa wspólnoty, plik, bank), filtr „Z notatkami”, „Bank wspólnoty”, „Kto księguje”, sortowanie („Do zrobienia najpierw”, „Alfabetycznie”, „Ostatnia aktywność”, „Bank”) i „Grupowanie listy” (po bankach albo po statusie). Lista nie przestawia się pod kursorem po oznaczeniu — gdy kolejność się rozjedzie, pojawia się „Przesortuj”.

Przy wspólnocie: kolorowe kółko z najważniejszą liczbą (czerwone — błędy, pomarańczowe — do konwersji lub czeka na DOM, zielone — wszystko w DOM; **szare z zerem — wspólnota nie ma w tym miesiącu żadnego pliku księgowego**: nic nie skonwertowano, nic nie czeka i nic nie jest w DOM, a pasek postępu pokazuje „—”, więc zwykle brakuje wyciągu albo jeszcze go nie skonwertowano; najedź, żeby zobaczyć zestawienie), bank (z Adresów, a gdy go brak — z wyciągów), osoba księgująca i kwadrat akcji.`,
    },
    {
      id: 'kwadrat-akcji',
      tytul: 'Kwadrat akcji K / Z / ✓ i oznaczanie „w DOM”',
      pytania: ['Jak oznaczyć wspólnotę jako zaksięgowaną w DOM?', 'Co robi przycisk Z?', 'Jak zdjąć oznaczenie „w DOM”?'],
      tresc: `
Kwadrat po prawej stronie wiersza wspólnoty:
- **K** — konwertuj wyciągi z folderu (otwiera okno konwersji nad listą).
- **Z** — zaksięguj w DOM: oznacza wszystkie nieoznaczone pliki księgowe wspólnoty z tego miesiąca naraz.
- **zielony ✓** — wszystko w DOM; kliknięcie zdejmuje oznaczenie (po najechaniu ✓ zmienia się w strzałkę cofania).
- **kreska** — brak pliku księgowego, nie ma czego księgować.
- **przekreślone kółko** (gdy wspólnota nie ma pliku) — oznacz jako nieksięgowalną.

Pojedynczy plik oznaczysz w rozwiniętym wierszu przyciskiem „Zaksięguj w DOM” na końcu jego linii, a zdejmiesz linkiem „Zdejmij”. Oznaczenie zapisuje się we wspólnej bazie z datą i osobą. Oznaczenie „w DOM” to deklaracja, że plik wgrano do systemu DOM — aplikacja sama niczego do DOM nie wysyła.`,
    },
    {
      id: 'wiersz-rozwiniety',
      tytul: 'Rozwinięty wiersz: pliki z folderu i konwersje',
      pytania: ['Gdzie są pliki danej wspólnoty?', 'Jak odrzucić podwójną konwersję?', 'Plik przypisał się do złej wspólnoty'],
      tresc: `
Kliknięcie w wiersz rozwija wspólnotę. Sekcja **„Pliki z folderu”** pokazuje każdy wyciąg znaleziony skanem jako kartę z okresem, PDF-em i stanem („Czeka na konwersję”, „Skonwertowany 3× · daty”, „W DOM na Eksploatacja (131-1)”, „Na konto …”), a pod nim jego konwersje. Konwersje plików spoza folderu są w grupie „Inne konwersje”. Przy każdej konwersji: plik wejściowy → plik księgowy (klik otwiera), „Podgląd”, zegar „Pokaż w historii”, konto, na które poszedł plik.

Menu „⋯” przy wyciągu: „Konwertuj” (ten jeden plik), „Oznacz jako zaksięgowane” (bez konwersji), „Odepnij” (plik przypisany przez pomyłkę — zostaje w folderze). Przy konwersji: „Odrzuć” (konwersja, której nie należy księgować — duplikat tego samego wyciągu, konwersja testowa albo pomyłka; przestaje się liczyć u wszystkich, plik zostaje na dysku; „Przywróć” cofa).

Wyciąg jest rozpoznawany jako skonwertowany po **zawartości**, nie po nazwie — przemianowany po konwersji nie wraca do „Czeka na konwersję”.`,
    },
    {
      id: 'znajdz-pliki',
      tytul: 'Znajdź pliki księgowe (skan folderu)',
      pytania: ['Jak wczytać wyciągi z folderu?', 'Program nie znalazł mojego wyciągu', 'Dlaczego plik jest w „Nierozpoznanych”?'],
      tresc: `
Przycisk **„Znajdź pliki księgowe”** przeszukuje folder z wyciągami (razem z podfolderami) i przypisuje pliki wybranego miesiąca do wspólnot: wyciągi i ich PDF-y. Folder ustawiasz raz na każdym komputerze: Ustawienia → Foldery → „Folder nadrzędny przeszukiwany przez „Znajdź pliki księgowe””.

- Wspólnotę i konto rozpoznaje po **numerze rachunku** w pliku (rachunki są w Adresach), bank po formacie pliku, miesiąc po okresie wyciągu.
- PDF-y rozpoznaje po tekście (numer rachunku i „za okres”), bez AI. Skan PDF bez warstwy tekstowej trafia do „Nierozpoznanych” — dołączysz go ręcznie w Konwerterze („Dodaj PDF”).
- Zmienia nazwy plików na adres, typ konta i miesiąc, np. „Lipowa_1_Eksploatacja_2026-08.xml” (wyciąg za część miesiąca dostaje zakres dat; przy dwóch kontach tego samego typu — końcówkę numeru konta; zajęta nazwa — „_2”). Nic nie jest nadpisywane.
- Gdy znajdzie nowszą wersję już przypisanego, niezaksięgowanego pliku, pyta w oknie „Znaleziono nowsze pliki”: „Zamień na nowszy”, „Zostaw obecny” albo „Dodaj obok”. Sam niczego nie podmienia.
- „Wynik skanowania” pokazuje przypisane pliki, błędy, „Nierozpoznane” z powodem i pliki, którym nie udało się zmienić nazwy (np. otwarte w innym programie).
- Paczki PKO BP z dziennymi raportami MT940 (ZIP) są traktowane jak wyciąg miesięczny.

Wyciąg trafił do złej wspólnoty? Popraw numer rachunku w Adresach i zeskanuj ponownie.`,
    },
    {
      id: 'konwersja-z-pulpitu',
      tytul: 'Konwersja z Księgowań',
      pytania: ['Jak skonwertować kilka wspólnot naraz?', 'Co robi przycisk K?', 'Dlaczego nie mogę zmienić banku w oknie konwersji?'],
      tresc: `
„K” przy wspólnocie albo „Konwertuj” przy wyciągu otwiera okno konwersji z gotowymi wyciągami: wspólnota, bank, typ konta i PDF są już ustawione. Pola „Bank” i „Adres” są zablokowane (ustalił je skan z numeru konta) — typ konta i PDF możesz zmienić. Kilka wspólnot naraz: zaznacz pola wyboru (Shift+klik zaznacza zakres, „Zaznacz wszystkie”), potem „Konwertuj zaznaczone” na pasku u dołu. Konwersja działa jak w Konwerterze (Przegląd transakcji itd.).`,
    },
    {
      id: 'nieksiegowalne',
      tytul: 'Wspólnota nieksięgowalna (jak oznaczyć)',
      pytania: ['Jak oznaczyć wspólnotę jako nieksięgowalną?', 'W tym miesiącu nie ma czego księgować', 'Nie było żadnych operacji na koncie'],
      tresc: `
Gdy w danym miesiącu nie ma czego księgować (np. bank nie przysłał wyciągu), kliknij przekreślone kółko w miejscu kwadratu akcji (dostępne, gdy wspólnota nie ma pliku). Wspólnota dostaje „Nieksięgowalna”, trafia pod kafelek „Nieksięgowalne” i nie blokuje 100%. Dotyczy tylko wybranego miesiąca i widzą to wszyscy. Cofasz kliknięciem znaku „Nieksięgowalna”. Powód wpisz zwykłą uwagą księgowania.`,
    },
    {
      id: 'reczne-zaksiegowanie',
      tytul: 'Oznacz wyciąg jako zaksięgowany bez konwersji',
      pytania: ['Wpisałam wyciąg do DOM ręcznie, jak to oznaczyć?', 'Jak oznaczyć zaksięgowane bez konwersji?'],
      tresc: `
Gdy wyciąg trafił do DOM inną drogą (np. wpisany ręcznie), w „Pliki z folderu” przy wyciągu kliknij „⋯” → „Oznacz jako zaksięgowane” i potwierdź. Stan: „W DOM · bez konwersji”, aplikacja nie tworzy pliku księgowego. Cofasz przyciskiem „Cofnij” przy pliku. Zbiorcze „Zdejmij” przy wspólnocie takich oznaczeń nie rusza. Jeśli potem ktoś wrzuci ten wyciąg do Konwertera, Konwerter ostrzeże, że jest już oznaczony jako zaksięgowany.`,
    },
    {
      id: 'wspolnota-bez-pliku',
      tytul: 'Wspólnota bez wyciągu — co zrobić',
      pytania: ['Wspólnota nie ma pliku, co zrobić?', 'Co znaczy „Brak wyciągów”?', 'Bank nie przysłał wyciągu'],
      tresc: `
Wspólnota bez wyciągu (kafelek „Brak wyciągów”, w wierszu „Brak wyciągu”) znaczy, że skan folderu nie znalazł dla niej wyciągu w tym miesiącu. Co zrobić — wybierz drogę pasującą do sytuacji:
1. **Wyciąg jest, ale skan go nie widzi** (leży poza folderem nadrzędnym, bank przysłał go inną drogą, ma inny numer rachunku niż w Adresach): wrzuć go do folderu i kliknij „Znajdź pliki księgowe” albo popraw numer rachunku w Adresach i zeskanuj ponownie.
2. **Wyciąg masz, a nie chcesz go wkładać do folderu**: przekonwertuj go ręcznie: w widoku Księgowania przy wspólnocie kliknij ikonę wrzucania wyciągu (po prawej od przycisku uwagi) i wrzuć plik do okna konwersji. Taka konwersja pojawi się przy wspólnocie w Księgowaniach w grupie „Inne konwersje” i można ją oznaczyć „w DOM”.
3. **Wyciąg już trafił do DOM inną drogą** (np. wpisany ręcznie): przy wyciągu w „Pliki z folderu” użyj „⋯” → „Oznacz jako zaksięgowane” — to wymaga, żeby wyciąg był przypisany do wspólnoty (droga 1), bo oznaczenie dotyczy konkretnego wyciągu.
4. **W tym miesiącu naprawdę nie ma czego księgować** (np. bank nie przysłał wyciągu, brak ruchu): oznacz wspólnotę jako nieksięgowalną (przekreślone kółko) i wpisz powód uwagą księgowania — wspólnota przestaje blokować 100% miesiąca.
Dobrze jest też zostawić uwagę do księgowania albo @oznaczyć osobę, która ma dosłać wyciąg.`,
    },
    {
      id: 'priorytety-uwagi',
      tytul: 'Priorytety, notatki, uwagi do księgowania, @',
      pytania: ['Jak dodać uwagę do wspólnoty?', 'Jak oznaczyć, że wspólnota jest pilna?', 'Jak oznaczyć kogoś w notatce?'],
      tresc: `
- **Priorytet**: flaga przy wspólnocie — „Priorytet N”, wspólnota idzie na górę. Dotyczy jednego miesiąca. Kolejność zmieniasz przeciągając wiersz w kolejce priorytetów. Po oznaczeniu flagą od razu otwiera się pole „Notatka do priorytetu” — wpisz, dlaczego ta wspólnota jest przed innymi (albo Anuluj). Priorytet bez notatki nie pokazuje pustego pola pod wierszem (także po rozwinięciu wiersza); notatkę dopiszesz później na Pulpicie: menu „⋯” przy wspólnocie → „Notatka do priorytetu…”. Priorytet zdejmuje się sam, gdy wspólnota ma wszystko w DOM i nic więcej do zrobienia. Zdjęcie flagi usuwa notatkę.
- **Uwaga do księgowania**: ikona uwagi przy wspólnocie → treść → „Dodaj uwagę”. Uwaga nie jest związana z miesiącem — wisi, aż ktoś kliknie „Sprawa rozwiązana” („Otwórz ponownie” przywraca). Konwerter przypomina o niej, gdy wrzucisz wyciąg tej wspólnoty.
- **@**: w notatce i uwadze wpisz „@” i wybierz osobę — dostanie powiadomienie „Oznaczono Cię w Księgowaniach”.`,
    },
    {
      id: 'kto-ksieguje',
      tytul: 'Kto księguje którą wspólnotę',
      pytania: ['Jak przypisać wspólnotę do osoby?', 'Kto księguje tę wspólnotę?', 'Jak zobaczyć tylko swoje wspólnoty?'],
      tresc: `
Kliknij awatar (albo puste kółko) przy wspólnocie: „Przypisz do mnie”, „Nieprzypisane” albo osoba z listy. Przypisanie dotyczy wybranego miesiąca. Kilka naraz: zaznacz wspólnoty → „Przypisz zaznaczone…”. Filtr „Kto księguje” („Moje”, „Nieprzypisane”, osoba) jest zapamiętany na tym komputerze.`,
    },
    {
      id: 'kontrola-ksiegowan',
      tytul: 'Kontrola księgowań AI (PDF-y z błędami do poprawy)',
      pytania: [
        'Gdzie jest PDF z moimi błędami w księgowaniach?',
        'Co mam poprawić po sprawdzeniu księgowań?',
        'Jak oznaczyć, że poprawiłam wszystko z PDF-a?',
        'Zniknął mi PDF z kontroli księgowań',
        'Jak przypisać komuś PDF z kontroli księgowań?',
        'Których PDF-ów z kontroli nikt jeszcze nie wziął?',
        'Co znaczy pomarańczowa liczba przy kontroli księgowań?',
      ],
      tresc: `
PDF-y z kontroli są w menu **Księgowania** → zakładka „Księgowania”, na liście **„Kontrola księgowań AI”** zaraz pod banerem, nad kafelkami i filtrami — jeden wiersz to jeden PDF. W PDF-ie wypisane są wpłaty i wydatki jednej osoby z podanego okresu (np. „17–28 grudnia 2026”): co poprawić w DOM, co sprawdzić i na jakie konto.

1. Kliknij w wierszu przycisk **„Otwórz PDF”** (kliknięcie w sam wiersz robi to samo) — plik otwiera się w podglądzie aplikacji, stamtąd go wydrukujesz.
2. Popraw w DOM to, co wypisano. Aplikacja niczego nie poprawia sama i nie sprawdza, czy poprawka jest zrobiona.
3. Kliknij na końcu wiersza zielony przycisk **„Oznacz jako zrobione”**. PDF zniknie z listy, u wszystkich. Pomyłkę cofniesz tak: włącz **„Pokaż zrobione”** na pasku listy i kliknij w wierszu zielony napis **„Zrobione”** (dymek nad nim mówi, kto i kiedy to oznaczył).

- Pomarańczowa liczba przy tytule „Kontrola księgowań AI” to PDF-y całego zespołu, których nikt jeszcze nie oznaczył jako zrobione. Widać ją też na zwiniętej liście; znika, gdy wszystko jest zrobione.
- Lista zawsze otwiera się na **„Wszystkie”**: PDF-y całego zespołu. Na początku wiersza widać osobę, która się tym PDF-em zajmuje, a obok okres; czyich księgowań dotyczy, sprawdzisz po otwarciu PDF-a. **„Niepodjęte”** pokazuje te, do których nikt nie jest przypisany. **„Moje”** pokazuje tylko przypisane do Ciebie. PDF o Twoich księgowaniach, którego nikt Ci nie przypisał, znajdziesz więc na „Wszystkie” albo „Niepodjęte”. Liczba przy każdym przycisku mówi, ile PDF-ów jest tam jeszcze niezrobionych.
- **Przypisanie osoby:** kliknij na początku wiersza puste kółko z napisem „Nieprzypisane” (albo imię osoby już przypisanej) i wybierz „Przypisz do mnie”, osobę z listy albo „Nieprzypisane”, żeby zdjąć przypisanie. Widzi to cały zespół. Aplikacja nie wysyła przypisanej osobie powiadomienia: daj jej znać, np. na czacie.
- Nie widzisz PDF-a, który tu był? Pewnie jest oznaczony jako zrobiony. Kliknij **„Pokaż zrobione”** po prawej stronie paska, obok „Wszystkie”, „Niepodjęte” i „Moje”: zrobione PDF-y pojawią się na dole listy i dalej je otworzysz. Drugie kliknięcie je chowa. Liczba na przycisku mówi, ile ich jest.
- Gdy widać sam pasek „Kontrola księgowań AI”, lista jest zwinięta: kliknij w dowolne miejsce tego paska, żeby ją rozwinąć (i tak samo zwinąć). Aplikacja zapamiętuje to na Twoim komputerze.
- Uśmiechnięta lama i napis „Nic do zrobienia” na środku znaczą, że w wybranym widoku nie został żaden PDF do przejrzenia (na „Wszystkie”: nikt nie ma nic do zrobienia). Gdy nie ma jeszcze żadnego PDF-a dla nikogo, listy nie widać.
- PDF-ów nie dodaje się ani nie usuwa w aplikacji: trafiają tu same po sprawdzeniu księgowań. Nowe zobaczysz po odświeżeniu (kółeczko na banerze miesiąca).
- PDF jest za okres pracy, nie za miesiąc wyciągu — lista jest taka sama w każdym miesiącu.`,
    },
    {
      id: 'sciagawka',
      tytul: 'Ściągawka: na kogo uważać przy księgowaniu',
      pytania: [
        'Gdzie jest ściągawka?',
        'Na kogo uważać przy księgowaniu wpłat?',
        'Gdzie jest lista osób, na które trzeba uważać przy wpłatach?',
        'Jak dopisać kogoś do ściągawki?',
      ],
      tresc: `
Menu **Księgowania** → zakładka „Księgowania” → przycisk **„Ściągawka”** na banerze miesiąca, po lewej od przełącznika miesięcy. Otworzy się PDF w podglądzie aplikacji; stamtąd go wydrukujesz.

W ściągawce są osoby i firmy, przy których łatwo o pomyłkę: wspólnota, kto płaci i jak to księgować. Trzy listy:
1. **płacą za więcej niż jeden lokal** — po czym poznać, za który lokal jest dana wpłata (zwykle po tytule, czasem po kwocie),
2. **opłata dodatkowa na osobne konto** — np. korytarz, strych, pomieszczenie,
3. **numer w adresie albo w tytule myli** — np. w przelewie jest adres domowy, a nie lokal.

- Ściągawka jest jedna, wspólna dla wszystkich i taka sama w każdym miesiącu. Jest stała: nowe przypadki są do niej dopisywane po sprawdzaniu księgowań, a przycisk zawsze otwiera najnowszą wersję (potrzebny jest internet).
- W aplikacji nie da się jej zmienić ani nic do niej dopisać. Aplikacja też z niej nie korzysta: to lista do czytania. Żeby aplikacja sama podpowiadała lokal, dodaj **regułę lokalu**: Adresy → wspólnota → reguły lokali. Gdy ktoś płaci za kilka lokali, wpisz w regule wszystkie, a przy wpłacie wybierzesz właściwy.
- Nie myl jej z listą „Kontrola księgowań AI” pod banerem: tam są PDF-y jednej osoby z rzeczami do poprawy.
- „Ściągawki jeszcze nie ma w chmurze” — nikt jej jeszcze nie wgrał, spróbuj później. „Nie udało się pobrać ściągawki” — sprawdź internet i kliknij jeszcze raz.`,
    },
    {
      id: 'otwieranie-plikow',
      tytul: 'Otwieranie plików z Księgowań',
      pytania: ['Nie mogę otworzyć pliku księgowego', 'Komunikat, że wyciągu nie ma na tym komputerze', 'Gdzie zapisuje się plik księgowy?'],
      tresc: `
Pliki otwierają się z dysku komputera, na którym powstały; jeśli ich tam nie ma, aplikacja pobiera kopię z chmury do folderu Pobrane i ją otwiera. Podobnie konwersja wyciągu z Księgowań: gdy wyciąg zeskanowano na innym komputerze, aplikacja pobiera jego kopię z chmury i konwertuje ją (historia zapisuje oryginalną ścieżkę). Komunikat „Wyciągu … nie ma na tym komputerze ani w chmurze” znaczy, że tamten komputer nie zdążył wysłać pliku do chmury albo plik przeniesiono lub usunięto — trzeba przekonwertować go na komputerze, na którym jest, albo skopiować do folderu wyciągów. Plik księgowy zapisuje się w „Folderze wyjściowym” komputera, który robił konwersję (Ustawienia → Foldery) — żeby otwierał się wszystkim, ustaw ten folder na dysku wspólnym. Stan Księgowań (pliki księgowe, oznaczenia DOM) jest zapisany osobno od historii konwersji — „Wyczyść historię” go nie kasuje.`,
    },
  ],
};
