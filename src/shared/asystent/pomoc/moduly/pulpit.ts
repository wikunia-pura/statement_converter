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
      tresc: `
Pełna lista wspólnot do zaksięgowania w wybranym miesiącu jest w menu **Księgowania** → zakładka „Księgowania” (w menu dawniej „Konwerter”). Dawniej ten ekran był Pulpitem; teraz Pulpit to dashboard z tym, co wymaga uwagi (moduł „Pulpit — dashboard”), a na nim widżet Księgowania z Twoimi wspólnotami bieżącego miesiąca i najczęstszymi akcjami.

Baner miesiąca: nazwa miesiąca z grafiką pory roku, strzałki ‹ ›, lista miesięcy, „Dziś”, kółeczko odświeżania (pobiera zmiany innych osób bez czyszczenia ekranu). Pod nazwą: ile wspólnot ma księgowanie i ile zostaje bez oznaczenia w DOM, zdanie z następnym krokiem i pasek „Zaksięgowane w DOM” (X z Y wspólnot, procent). Miesiąc z błędem konwersji nie jest skończony („Najpierw błędy…”).`,
    },
    {
      id: 'miesiac-wyciagu',
      tytul: 'Do którego miesiąca trafia plik',
      tresc: `
Plik księgowy liczy się w miesiącu, **za który jest wyciąg** (okres z transakcji), a nie w miesiącu konwersji. Wyciąg za wrzesień skonwertowany w październiku jest w Księgowaniach we wrześniu — przełącz Księgowania na wrzesień, żeby go oznaczyć w DOM.`,
    },
    {
      id: 'niepelny-miesiac',
      tytul: 'Niepełny miesiąc (wyciąg za część miesiąca)',
      tresc: `
Wspólnota może wyglądać na zaksięgowaną, choć wyciąg obejmuje tylko część miesiąca (np. 1–15 grudnia) — reszta dni nie jest wtedy zaksięgowana. Księgowania to wykrywają:
- Konwersja zapisuje **pierwszy i ostatni dzień wyciągu** (z transakcji). W rozwiniętym wierszu, pod datą konwersji, widać zakres dni tego księgowania (np. „01.12 – 15.12”); gdy to część miesiąca, jest niebieski.
- Wspólnota dostaje niebieski znaczek **„Niepełny miesiąc”** z zakresem dni, obok znaczka banku — po najechaniu widać, jakie okresy są zaksięgowane i że brakujące dni trzeba zaksięgować **osobnym wyciągiem**.
- W drugim rzędzie paska (FILTRY) jest przełącznik **„Niepełny miesiąc”** z licznikiem — pokazuje tylko takie wspólnoty; „Wyczyść filtry” wyłącza wszystkie filtry naraz.
- Co liczy się jako niepełny: wyciąg zaczyna się później albo kończy wcześniej niż 3 dni od brzegu miesiąca (weekend i święto na początku/końcu nie liczą się jako dziura), albo jest dziura większa niż 3 dni między wyciągami. Kilka wyciągów jedno po drugim (1–15, potem 16–31) pokrywa miesiąc razem. Sprawdzane jest **każde konto osobno** (Eksploatacja, Remontowe…). Gdy aplikacja nie zna dni wyciągu, wspólnoty nie oznacza — nigdy na domysł.
- Znaczek jest ostrzeżeniem, nie blokadą: nie zmienia statusu „zaksięgowane w DOM”. Naprawa: wrzuć brakujący wyciąg (ikona wrzucania wyciągu przy wspólnocie albo „Znajdź pliki księgowe”), skonwertuj i oznacz w DOM.
- Starsze konwersje (sprzed tej funkcji) nie mają zapisanego okresu — aplikacja uzupełnia go z pliku źródłowego, o ile da się go jeszcze odczytać; do tego czasu bierze okres przypiętego wyciągu.`,
    },
    {
      id: 'kafelki',
      tytul: 'Kafelki (filtry) i lista wspólnot',
      tresc: `
Kafelki liczą **wspólnoty**, nie pliki, i są filtrami listy:
- **Wszystkie** — wszystkie wspólnoty z Adresów (także bez konwersji w tym miesiącu).
- **Niezaksięgowane** — w tym miesiącu nie powstał żaden plik księgowy.
- **Gotowe do zaksięgowania** — wyciąg z folderu czeka na konwersję.
- **Oczekujące na DOM** — plik księgowy jest, ale nie jest (w całości) oznaczony w DOM.
- **Oznaczone w DOM** — zamknięte.
- **Brak plików** — nie znaleziono jeszcze wyciągu w folderze.
- **Bez PDF** — wyciąg nie ma PDF-a.
- **Błędy** — konwersja się nie udała albo plik wspólnoty jest uszkodzony.
- **Nieksięgowalne** — wspólnoty oznaczone jako nieksięgowalne w tym miesiącu.

Kolejność kafelków zmienisz w Ustawienia → Wygląd i działanie → „Zmień kolejność filtrów”. Nad listą: wyszukiwarka (nazwa wspólnoty, plik, bank), filtr „Z notatkami”, „Bank wspólnoty”, „Kto księguje”, sortowanie („Do zrobienia najpierw”, „Alfabetycznie”, „Ostatnia aktywność”, „Bank”) i „Grupowanie listy” (po bankach albo po statusie). Lista nie przestawia się pod kursorem po oznaczeniu — gdy kolejność się rozjedzie, pojawia się „Przesortuj”.

Przy wspólnocie: kolorowe kółko z najważniejszą liczbą (czerwone — błędy, pomarańczowe — do konwersji lub czeka na DOM, zielone — wszystko w DOM; **szare z zerem — wspólnota nie ma w tym miesiącu żadnego pliku księgowego**: nic nie skonwertowano, nic nie czeka i nic nie jest w DOM, a pasek postępu pokazuje „—”, więc zwykle brakuje wyciągu albo jeszcze go nie skonwertowano; najedź, żeby zobaczyć zestawienie), bank (z Adresów, a gdy go brak — z wyciągów), osoba księgująca i kwadrat akcji.`,
    },
    {
      id: 'kwadrat-akcji',
      tytul: 'Kwadrat akcji K / Z / ✓ i oznaczanie „w DOM”',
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
      tresc: `
Kliknięcie w wiersz rozwija wspólnotę. Sekcja **„Pliki z folderu”** pokazuje każdy wyciąg znaleziony skanem jako kartę z okresem, PDF-em i stanem („Czeka na konwersję”, „Skonwertowany 3× · daty”, „W DOM na Eksploatacja (131-1)”, „Na konto …”), a pod nim jego konwersje. Konwersje plików spoza folderu są w grupie „Inne konwersje”. Przy każdej konwersji: plik wejściowy → plik księgowy (klik otwiera), „Podgląd”, zegar „Pokaż w historii”, konto, na które poszedł plik.

Menu „⋯” przy wyciągu: „Konwertuj” (ten jeden plik), „Oznacz jako zaksięgowane” (bez konwersji), „Odepnij” (plik przypisany przez pomyłkę — zostaje w folderze). Przy konwersji: „Odrzuć — duplikat” (ten sam wyciąg skonwertowany drugi raz na to samo konto; „Przywróć” cofa).

Wyciąg jest rozpoznawany jako skonwertowany po **zawartości**, nie po nazwie — przemianowany po konwersji nie wraca do „Czeka na konwersję”.`,
    },
    {
      id: 'znajdz-pliki',
      tytul: 'Znajdź pliki księgowe (skan folderu)',
      tresc: `
Przycisk **„Znajdź pliki księgowe”** przeszukuje folder z wyciągami (razem z podfolderami) i przypisuje pliki wybranego miesiąca do wspólnot: wyciągi i ich PDF-y. Folder ustawiasz raz na każdym komputerze: Ustawienia → Foldery → „Folder nadrzędny przeszukiwany przez „Znajdź pliki księgowe””.

- Wspólnotę i konto rozpoznaje po **numerze rachunku** w pliku (rachunki są w Adresach), bank po formacie pliku, miesiąc po okresie wyciągu.
- PDF-y rozpoznaje po tekście (numer rachunku i „za okres”), bez AI. Skan PDF bez warstwy tekstowej trafia do „Nierozpoznanych” — dołączysz go ręcznie w Konwerterze („Dodaj PDF”).
- Zmienia nazwy plików na adres, typ konta i miesiąc, np. „Puławska_116_Eksploatacja_2026-08.xml” (wyciąg za część miesiąca dostaje zakres dat; przy dwóch kontach tego samego typu — końcówkę numeru konta; zajęta nazwa — „_2”). Nic nie jest nadpisywane.
- Gdy znajdzie nowszą wersję już przypisanego, niezaksięgowanego pliku, pyta w oknie „Znaleziono nowsze pliki”: „Zamień na nowszy”, „Zostaw obecny” albo „Dodaj obok”. Sam niczego nie podmienia.
- „Wynik skanowania” pokazuje przypisane pliki, błędy, „Nierozpoznane” z powodem i pliki, którym nie udało się zmienić nazwy (np. otwarte w innym programie).
- Paczki PKO BP z dziennymi raportami MT940 (ZIP) są traktowane jak wyciąg miesięczny.

Wyciąg trafił do złej wspólnoty? Popraw numer rachunku w Adresach i zeskanuj ponownie.`,
    },
    {
      id: 'konwersja-z-pulpitu',
      tytul: 'Konwersja z Księgowań',
      tresc: `
„K” przy wspólnocie albo „Konwertuj” przy wyciągu otwiera okno konwersji z gotowymi wyciągami: wspólnota, bank, typ konta i PDF są już ustawione. Pola „Bank” i „Adres” są zablokowane (ustalił je skan z numeru konta) — typ konta i PDF możesz zmienić. Kilka wspólnot naraz: zaznacz pola wyboru (Shift+klik zaznacza zakres, „Zaznacz wszystkie do konwersji”), potem „Konwertuj zaznaczone” na pasku u dołu. Konwersja działa jak w Konwerterze (Przegląd transakcji itd.).`,
    },
    {
      id: 'nieksiegowalne',
      tytul: 'Wspólnota nieksięgowalna (jak oznaczyć)',
      tresc: `
Gdy w danym miesiącu nie ma czego księgować (np. bank nie przysłał wyciągu), kliknij przekreślone kółko w miejscu kwadratu akcji (dostępne, gdy wspólnota nie ma pliku). Wspólnota dostaje „Nieksięgowalna”, trafia pod kafelek „Nieksięgowalne” i nie blokuje 100%. Dotyczy tylko wybranego miesiąca i widzą to wszyscy. Cofasz kliknięciem znaku „Nieksięgowalna”. Powód wpisz zwykłą uwagą księgowania.`,
    },
    {
      id: 'reczne-zaksiegowanie',
      tytul: 'Oznacz wyciąg jako zaksięgowany bez konwersji',
      tresc: `
Gdy wyciąg trafił do DOM inną drogą (np. wpisany ręcznie), w „Pliki z folderu” przy wyciągu kliknij „⋯” → „Oznacz jako zaksięgowane” i potwierdź. Stan: „W DOM · bez konwersji”, aplikacja nie tworzy pliku księgowego. Cofasz przyciskiem „Cofnij” przy pliku. Zbiorcze „Cofnij wszystko” takich oznaczeń nie rusza. Jeśli potem ktoś wrzuci ten wyciąg do Konwertera, Konwerter ostrzeże, że jest już oznaczony jako zaksięgowany.`,
    },
    {
      id: 'wspolnota-bez-pliku',
      tytul: 'Wspólnota „bez pliku” — co zrobić',
      tresc: `
Wspólnota bez pliku (kafelek „Brak plików”, w wierszu „bez pliku”) znaczy, że skan folderu nie znalazł dla niej wyciągu w tym miesiącu. Co zrobić — wybierz drogę pasującą do sytuacji:
1. **Wyciąg jest, ale skan go nie widzi** (leży poza folderem nadrzędnym, bank przysłał go inną drogą, ma inny numer rachunku niż w Adresach): wrzuć go do folderu i kliknij „Znajdź pliki księgowe” albo popraw numer rachunku w Adresach i zeskanuj ponownie.
2. **Wyciąg masz, a nie chcesz go wkładać do folderu**: przekonwertuj go ręcznie: w widoku Księgowania przy wspólnocie kliknij ikonę wrzucania wyciągu (po prawej od przycisku uwagi) i wrzuć plik do okna konwersji. Taka konwersja pojawi się przy wspólnocie w Księgowaniach w grupie „Inne konwersje” i można ją oznaczyć „w DOM”.
3. **Wyciąg już trafił do DOM inną drogą** (np. wpisany ręcznie): przy wyciągu w „Pliki z folderu” użyj „⋯” → „Oznacz jako zaksięgowane” — to wymaga, żeby wyciąg był przypisany do wspólnoty (droga 1), bo oznaczenie dotyczy konkretnego wyciągu.
4. **W tym miesiącu naprawdę nie ma czego księgować** (np. bank nie przysłał wyciągu, brak ruchu): oznacz wspólnotę jako nieksięgowalną (przekreślone kółko) i wpisz powód uwagą księgowania — wspólnota przestaje blokować 100% miesiąca.
Dobrze jest też zostawić uwagę do księgowania albo @oznaczyć osobę, która ma dosłać wyciąg.`,
    },
    {
      id: 'priorytety-uwagi',
      tytul: 'Priorytety, notatki, uwagi do księgowania, @',
      tresc: `
- **Priorytet**: flaga przy wspólnocie — „Priorytet N”, wspólnota idzie na górę. Dotyczy jednego miesiąca. Kolejność zmieniasz przeciągając wiersz w kolejce priorytetów. Do priorytetu można dodać notatkę („Dodaj notatkę”). Priorytet zdejmuje się sam, gdy wspólnota ma wszystko w DOM i nic więcej do zrobienia. Zdjęcie flagi usuwa notatkę.
- **Uwaga do księgowania**: ikona uwagi przy wspólnocie → treść → „Dodaj uwagę”. Uwaga nie jest związana z miesiącem — wisi, aż ktoś kliknie „Sprawa rozwiązana” („Otwórz ponownie” przywraca). Konwerter przypomina o niej, gdy wrzucisz wyciąg tej wspólnoty.
- **@**: w notatce i uwadze wpisz „@” i wybierz osobę — dostanie powiadomienie „Oznaczono Cię w Księgowaniach”.`,
    },
    {
      id: 'kto-ksieguje',
      tytul: 'Kto księguje którą wspólnotę',
      tresc: `
Kliknij awatar (albo puste kółko) przy wspólnocie: „Przypisz do mnie”, „Nieprzypisane” albo osoba z listy. Przypisanie dotyczy wybranego miesiąca. Kilka naraz: zaznacz wspólnoty → „Przypisz zaznaczone…”. Filtr „Kto księguje” („Moje”, „Nieprzypisane”, osoba) jest zapamiętany na tym komputerze.`,
    },
    {
      id: 'otwieranie-plikow',
      tytul: 'Otwieranie plików z Księgowań',
      tresc: `
Pliki otwierają się z dysku komputera, na którym powstały; jeśli ich tam nie ma, aplikacja pobiera kopię z chmury. Tak samo konwersja wyciągu z Księgowań: gdy wyciąg zeskanowano na innym komputerze, aplikacja pobiera jego kopię z chmury i konwertuje ją (historia zapisuje oryginalną ścieżkę). Komunikat „Wyciągu … nie ma na tym komputerze ani w chmurze” znaczy, że tamten komputer nie zdążył wysłać pliku do chmury albo plik przeniesiono lub usunięto — trzeba przekonwertować go na komputerze, na którym jest, albo skopiować do folderu wyciągów. Plik księgowy zapisuje się w „Folderze wyjściowym” komputera, który robił konwersję (Ustawienia → Foldery) — żeby otwierał się wszystkim, ustaw ten folder na dysku wspólnym. Stan Pulpitu (pliki księgowe, oznaczenia DOM) jest zapisany osobno od historii konwersji — „Wyczyść historię” go nie kasuje.`,
    },
  ],
};
