import type { PomocModul } from '../index';

export const KONWERTER: PomocModul = {
  id: 'konwerter',
  tytul: 'Konwerter wyciągów',
  opis: 'Zamiana wyciągu bankowego na plik księgowy do DOM: wybór banku, pliki, typ konta, PDF, konwersja, wyniki.',
  widoki: ['converter'],
  sekcje: [
    {
      id: 'zakladki',
      tytul: 'Zakładki Konwertera',
      tresc: `
Widok Księgowania (w menu dawniej „Konwerter”) ma dwie zakładki: **Księgowania** (lista wspólnot w miesiącu: pliki, konwersje, oznaczenia w DOM) i **Historia** (dziennik wszystkich konwersji). Osobnej zakładki „Konwersja” już nie ma — wyciąg wrzucony ręcznie konwertujesz z wiersza wspólnoty (patrz „Konwersja krok po kroku”).`,
    },
    {
      id: 'banki',
      tytul: 'Obsługiwane banki i formaty',
      tresc: `
Konwertery: Santander (XML), PKO BP (MT940, także paczki ZIP z dziennymi raportami), BNP Paribas (XML), Alior Bank, PKO Biznes, PKO SA, ING Bank, BOŚ Bank (XML), Bank Pocztowy (MT940). Bank w aplikacji to wpis w module Banki z przypisanym konwerterem. Pliki w kodowaniu CP852, ISO-8859-2 i Windows-1250 są rozpoznawane same.`,
    },
    {
      id: 'krok-po-kroku',
      tytul: 'Konwersja krok po kroku',
      tresc: `
1. Wejdź w Księgowania → Księgowania i przy wspólnocie, po prawej od przycisku uwagi, kliknij ikonę wrzucania wyciągu („Wrzuć wyciąg i skonwertuj go dla tej wspólnoty”).
   Najpierw rusza skan folderu wyciągów. Niezaksięgowane pliki wspólnoty okno wymienia („Konwertuj znalezione”); bez nich ostrzega dwa razy (drugi na czerwono) — sprawdź folder skanowania. Potem okno konwersji z pustym polem.
   Okno przyjmuje **tylko wyciąg za miesiąc otwarty w Księgowaniach** (mówi to podpowiedź pod polem). Miesiąc wyciągu to miesiąc większości jego transakcji (przy remisie późniejszy) — ten sam, który zapisze konwersja. Wyciąg z innego miesiąca (np. październik na grudniu) nie jest dodawany: w polu pojawia się powód z jego miesiącem, odpada też jego PDF. Przełącz Księgowania na miesiąc wyciągu i wrzuć go tam. Plik, z którego nie da się odczytać miesiąca, przechodzi bez sprawdzania.
2. Upuść plik wyciągu (opcjonalnie z jego PDF-em o tej samej nazwie) na pole albo kliknij i wybierz. Jeśli wspólnota nie ma przypisanego banku, najpierw wybierz bank w oknie. Plik dostaje wiersz w tabeli — **wspólnota jest już ustawiona** (zablokowana), a typ konta uzupełnia się z numeru rachunku z pliku. Plik, którego numer rachunku należy do innej wspólnoty, aplikacja pomija z komunikatem.
3. Sprawdź **Typ konta** (np. „Eksploatacja (131-1)”) — od niego zależy, na które konto pójdzie plik. Bez wyboru aplikacja bierze typ domyślny.
4. W kolumnie PDF kliknij „Dodaj PDF”, żeby dołączyć PDF wyciągu (pomaga w Przeglądzie transakcji — wyszukiwanie wpisu w PDF, pełne pole ucięte przez bank).
5. „Konwertuj” w wierszu albo „Konwertuj wszystkie”. Trwającą konwersję przerwiesz przyciskiem „Anuluj” — nic się wtedy nie zapisuje (ani plik, ani historia, ani Księgowania).
6. Gdy coś wymaga decyzji, otwiera się **Przegląd transakcji**. Po jego zakończeniu powstają pliki.
7. Po konwersji: „Podgląd” (plik do sprawdzenia) i „Księgowość” (plik do importu w DOM). „Konwertuj ponownie” i „Usuń z listy” są pod „⋯”. Błąd konwersji jest w czerwonej ramce z przyciskiem „Kopiuj”, a przycisk wiersza zmienia się na „Spróbuj ponownie”.`,
    },
    {
      id: 'pliki-wynikowe',
      tytul: 'Pliki wynikowe i ich nazwy',
      tresc: `
Każda konwersja tworzy dwa pliki w „Folderze wyjściowym” (Ustawienia → Foldery): **podgląd** (podfolder „podglad”) i **plik księgowy** (podfolder „accounting”) do importu w DOM. Nazwa ma adres, typ konta, datę i godzinę, np. „Aleja_Lotnikow_20_Eksploatacja_20260924_143025.txt”. Plik księgowy każdego banku ma ten sam układ kolumn i pełny tytuł przelewu. Numer dokumentu (BNK/MM) bierze miesiąc z wyciągu. Wpłaty i wydatki nierozpoznane trafiają do sekcji „NIEROZPOZNANE” pliku księgowego.`,
    },
    {
      id: 'ostrzezenia',
      tytul: 'Ostrzeżenia przy wczytaniu pliku',
      tresc: `
- **Wyciąg już przetworzony**: Konwerter rozpoznaje wyciąg po treści (nie po nazwie) i pisze pod nazwą pliku, gdzie już poszedł — na czerwono „Ten wyciąg jest już w DOM na …”, na żółto „…nie jest jeszcze w DOM”, a także gdy w Księgowaniach oznaczono go jako zaksięgowany ręcznie. Konwersji nie blokuje — ponowna konwersja może być celową poprawką na inne konto.
- **„To najprawdopodobniej zły plik”**: czerwona ramka pod nazwą pliku, gdy coś się nie zgadza z wspólnotą, dla której plik wczytano — numer rachunku z pliku należy do innej wspólnoty albo nie jest przypisany do tej, ten sam wyciąg był już konwertowany dla innej wspólnoty, albo bank wspólnoty z Adresów różni się od banku pliku. Ramka tylko ostrzega, konwersji nie blokuje; zwykle trzeba zamknąć okno i wrzucić właściwy plik.
- **Uwaga do księgowania**: gdy wspólnota ma otwartą uwagę w Księgowaniach, pojawia się komunikat z jej treścią (raz na sesję), a pod adresem w tabeli — wyróżniona uwaga.
- **Linie, których nie udało się odczytać**: ekran akceptacji otwiera się zawsze, z czerwoną ramką i listą linii (nieczytelna kwota, data, układ). Trzeba zaznaczyć „Rozumiem — tych pozycji nie będzie w pliku księgowym” i zaksięgować je ręcznie. Plik z kilkoma rachunkami (np. BNP) księguje tylko rachunek wspólnoty.
- **„To nie jest wyciąg, który czyta ten bank”, „W pliku nie ma żadnej operacji”**: zły plik (np. ELIXIR zamiast MT940), nic się nie zapisuje. Bez operacji: **nieksięgowalna** na Pulpicie.`,
    },
    {
      id: 'jak-rozpoznaje',
      tytul: 'Jak Konwerter rozpoznaje wpłaty i wydatki',
      tresc: `
**Wpłaty** (uznania) idą na konto lokalu. Numer lokalu bierze się po kolei z: **reguł lokali** wspólnoty (Adresy → Reguły numeru lokalu — fraza z opisu, np. nazwisko), pamięci wcześniejszych dopasowań, wzorców w tytule i adresie płatnika („M.12”, „lok 5”, „/12”), a dopiero na końcu z AI. Konto lokalu to prefiks + numer dopełniony zerami (np. 204-000031), chyba że reguła podaje własne konto. Wpłaty z rachunków wirtualnych SWRK są pomijane — rozlicza je moduł Scalanie wpłat.

**Wydatki** (obciążenia) idą na konto kontrahenta. Najpierw decydują **reguły wydatków** (rachunek odbiorcy albo fraza → kontrahent; działają we wszystkich wspólnotach). Potem kontrahent dopasowuje się po **całych słowach** nazwy i nazw alternatywnych (Kontrahenci), z NIP-u lub numeru konta; krótkie nazwy (2 znaki) dają tylko podpowiedź. Nierozpoznane trafiają do AI, a potem do Przeglądu transakcji. Prowizje i opłaty bankowe to zwykłe wydatki: dodaj kontrahenta typu „Pozostałe koszty” (np. „Prowizje bankowe”) z nazwami alternatywnymi z opisów banku, a będą się księgować same.

**Rata kredytu** — gdy opis podaje kapitał i odsetki, a tylko jedna z tych kwot jest niezerowa i równa kwocie przelewu, aplikacja wie, co to za część: odsetki dopasowuje do kontrahenta „Odsetki od kredytu…” (gdy są osobne wpisy dla kolejnych kredytów, np. I i II, wybiera pierwszy i czeka na akceptację), a przy kapitale pokazuje tylko podpowiedź „Rata kredytu — kapitał” i czeka na wybór konta.

**Typ kontrahenta** decyduje o kierunku: „Kontrahent” (wydatki), „Pozostałe koszty” (wydatki na konto kosztów), „Pozostałe przychody” (wpłaty spoza lokali, np. odsetki, najem).

Gdy coś jest niepewne (rozcięty numer, lokal z literą bez konta, kod pocztowy sklejony z numerem, numer z domowego adresu płatnika, pole ucięte przez bank), wpłata **nie księguje się sama** — czeka w Przeglądzie transakcji. Aplikacja niczego nie zgaduje w ciemno.`,
    },
  ],
};

export const PRZEGLAD: PomocModul = {
  id: 'przeglad',
  tytul: 'Przegląd transakcji (akceptacja)',
  opis: 'Ekran decyzji po konwersji: wpłaty i wydatki do potwierdzenia, wstrzymane pozycje, wybór lokalu, kontrahenta, reguły.',
  widoki: [],
  sekcje: [
    {
      id: 'kiedy',
      tytul: 'Kiedy otwiera się Przegląd transakcji',
      tresc: `
Po konwersji, gdy choć jedna pozycja wymaga decyzji: niepewny lub nierozpoznany lokal, nierozpoznany kontrahent, pozycja wstrzymana albo linie wyciągu, których nie odczytano. Pozycje rozpoznane pewnie księgują się same; wpłaty dopasowane regułą lokalu pokazują się z gotowym „Akceptuj”. Gdy jest dołączony PDF wyciągu, w nagłówku jest „Otwórz PDF”, a kliknięcie opisu albo kontrahenta szuka tego wpisu w PDF.

Nad listą: wyszukiwarka (opis, kontrahent, kwota, lokal), filtr „Pokaż”: Wszystkie / Wpłaty / Wydatki / Bez decyzji, licznik „Decyzje”. Plik powstaje po podjęciu decyzji przy wszystkich pozycjach.`,
    },
    {
      id: 'wplaty',
      tytul: 'Decyzje przy wpłacie',
      tresc: `
Wpłata trafia na konto lokalu albo do pozostałych przychodów. Możliwości:
- **Akceptuj** — przyjmij rozpoznany lokal.
- **Numer lokalu (wpisany ręcznie)** — wpisz numer, np. „42” albo „ZGN”.
- **Konto lokalu** — dla lokalu z literą (np. 17A): dopisujesz część po stałym prefiksie, np. 00017A; pod polem widać „W pliku księgowym: 204-00017A”. Numeru z literą nie wpiszesz w polu numeru. Gdy wpisane konto ma inną liczbę znaków po prefiksie niż konta lokali tej wspólnoty (np. 0090004 zamiast 009004 — zero za dużo), pod polem pojawia się ostrzeżenie i decyzja nie jest zapisana, dopóki nie klikniesz „Konto jest poprawne”.
- **Pozostałe przychody** — wybierz wpis typu „Pozostałe przychody” z Kontrahentów.
- **Do wyjaśnienia (235-1)** — specjalne konto wyjaśnień (nie fundusz remontowy): pozycja zostaje zaksięgowana na 235-1 zamiast trafić do NIEROZPOZNANE i czeka na wyjaśnienie — „nie wiadomo, za który lokal”.
- **Oznacz jako nierozpoznane** — pozycja trafi do „NIEROZPOZNANE” w pliku księgowym.
- **Powiąż lokal** — zapisuje regułę lokalu z tej wpłaty, żeby kolejne rozpoznały się same. Aplikacja podpowiada frazę: nazwę płatnika bez daty księgowania i bez nazwy banku pośredniczącego; przy Revolut i Wise — nazwisko z tytułu przelewu, jeśli tam jest. Gdy sama nie ma czego podpowiedzieć (np. Autopay albo przelew bez nadawcy), frazę proponuje **AI** na podstawie tytułu przelewu: wpisuje ją tylko w puste pole, z dopiskiem, żeby sprawdzić, czy to na pewno płatnik. AI niczego nie zapisuje i nie omija blokad ani ostrzeżeń; przy wyłączonym „Używaj AI przy konwersji” nie jest pytane, a gdy jest niedostępne albo nie znajdzie nazwiska, frazę wpisujesz ręcznie.`,
    },
    {
      id: 'reguly-wydatkow',
      tytul: 'Reguły wydatków, „Poprzednio wybrano” i propozycja reguły',
      tresc: `
**Reguła wydatku** mówi: przelew na ten **rachunek odbiorcy** albo z tą **frazą** księguj na tego kontrahenta. Działa we wszystkich wspólnotach (w odróżnieniu od reguły lokalu, która należy do jednej).
- **Zapis**: przycisk „Zapisz regułę” pod wydatkiem w Przeglądzie transakcji albo sekcja „Reguły wydatków” w karcie kontrahenta. Przy wydatku aplikacja sama wpisuje rachunek odbiorcy; frazę podpowiada tylko wtedy, gdy wyciąg nie podaje rachunku. Gdy podasz i rachunek, i frazę, muszą zgadzać się oba.
- **Podpowiedź „Poprzednio wybrano: … ”** — przy nierozpoznanym wydatku albo wpłacie pokazuje, co wybrano ostatnio dla tego samego odbiorcy lub płatnika w tej wspólnocie, z miesiącem. Jedno kliknięcie „Wybierz” ustawia ten wybór; aplikacja nigdy nie ustawia go sama. Nie ma jej przy zwrotach.
- **Propozycja reguły** — gdy drugi raz wybierzesz to samo, aplikacja pyta, czy zapisać to jako regułę, i ma gotową treść: „Zapisz regułę”, „Zmień” (poprawisz przed zapisem) albo „Nie proponuj więcej” (na tym komputerze nie zapyta już o tego odbiorcę). Nie pyta, gdy wcześniejsze wybory były różne.
- **Kiedy księguje się sama**: nowa reguła tylko dopasowuje kontrahenta, a wydatek czeka na akceptację („Akceptuj wszystkie z reguł” akceptuje je naraz). Po potwierdzeniach w 3 różnych miesiącach bez wyjątku staje się **pewna** i jej wydatki księgują się bez akceptacji. Pewność można też nadać ręcznie i cofnąć („Cofnij pewność” w karcie kontrahenta).
- **Ostrzeżenia przed zapisem**: fraza bardzo krótka, z datą albo z nazwą miesiąca; ten odbiorca był już w tej wspólnocie księgowany na innym koncie; reguła złapie też inne przelewy z wyciągu; rata kredytu. „Zapisz mimo to” zapisuje. Nie da się zapisać reguły na samą nazwę pośrednika płatności ani drugiej takiej samej reguły prowadzącej na inne konto.
- **Zmiana rachunku, frazy albo konta kontrahenta** zeruje potwierdzone miesiące i pewność reguły.
Reguły wydatków wymagają jednorazowej zmiany w bazie przez administratora; bez niej przyciski reguł przy wydatkach i sekcja w karcie kontrahenta się nie pokazują, a „Poprzednio wybrano” działa.`,
    },
    {
      id: 'reguly-pewne',
      tytul: 'Reguły pewne, „Akceptuj wszystkie z reguł” i pytanie „Na pewno inaczej?”',
      tresc: `
To samo dotyczy reguł wydatków (rachunek odbiorcy lub fraza → kontrahent). Wpłata dopasowana regułą lokalu z jednym lokalem normalnie czeka na Twoje „Akceptuj”. Cztery rzeczy ograniczają ten ręczny klik:
- **Akceptuj wszystkie z reguł** — przycisk przy wpłatach; po potwierdzeniu (z liczbą wpłat) akceptuje naraz wszystkie wpłaty, których **jedynym** powodem przeglądu jest trafienie reguły z jednym lokalem. Wpłaty z kilkoma lokalami do wyboru, z ucięciem pola, bez konta, bez lokalu albo wstrzymane zostają do Twojej decyzji. Każda taka akceptacja liczy się jako potwierdzenie reguły.
- **Reguła pewna** — aplikacja **sama** uznaje regułę za pewną, gdy została potwierdzona w co najmniej 3 różnych miesiącach wyciągów i ani razu nie wybrano czegoś innego niż reguła; pod wpłatą z takiej reguły widać wtedy informację, że stanie się pewna po tej konwersji. Od następnej konwersji wpłaty z tej reguły księgują się bez akceptacji. Aplikacja sprawdza to też na początku konwersji: reguła, która ma już dość potwierdzeń, działa jako pewna od razu, bez czekania na kolejne odpowiedzi. Wpłata, która została nierozpoznana, nie liczy się przeciwko regule. Ta sama aplikacja zdejmuje oznaczenie, gdy przy takiej regule ktoś odpowie inaczej niż reguła. Pewność można też nadać wcześniej ręcznie (przycisk „Oznacz regułę jako pewną” pod wpłatą albo w Adresach, Reguły lokali — z potwierdzeniem, które pokazuje frazę, lokal i historię). Oznaczenie ręczne aplikacja sama nie zdejmuje. „Cofnij pewność” (Adresy, Reguły lokali) cofa każde oznaczenie, a aplikacja nie nadaje go wtedy ponownie sama — zrobić to może już tylko człowiek, ręcznie. Reguła pewna **nie** omija innych powodów wstrzymania (ucięte pole, brak konta lokalu, wstrzymanie do przeglądu) — te nadal kierują wpłatę do akceptacji. Sam lokal z literą wspomniany w opisie (np. w adresie domowym płatnika) nie wstrzymuje wpłaty, o której lokalu zdecydowała reguła.
- **Zatwierdzone automatycznie z reguł pewnych** — zwinięta sekcja na ekranie przeglądu z listą takich wpłat (płatnik, kwota, fraza → lokal). Przy każdej jest „Wróć do akceptacji”, które cofa ją do ręcznej decyzji. Lista trafia też do pliku podglądu (-podglad), a po konwersji pojawia się krótka informacja z liczbą takich wpłat. Przy konwersji bez nadzoru (automatyczne zatwierdzanie) wpłaty nie są liczone jako potwierdzenie reguł.
- **„Na pewno inaczej niż reguła?”** — gdy przy wpłacie z reguły, która się dotąd sprawdzała (potwierdzona w co najmniej 3 miesiącach albo pewna), wybierzesz inny lokal lub konto, odrzucisz ją albo oznaczysz jako do wyjaśnienia, aplikacja przed zakończeniem przeglądu pyta jednorazowo o wszystkie takie wpłaty. „Wróć do poprawy” wraca do ekranu; jeśli płatnik naprawdę zmienił lokal, popraw regułę przyciskiem „Edytuj powiązanie”.
Liczniki potwierdzeń reguł wymagają jednorazowego zapisu w bazie przez administratora; bez niego wszystko działa, tylko podpowiedzi o pewności i pytania „Na pewno inaczej?” nie mają skąd brać historii.`,
    },
    {
      id: 'wybierz-lokal',
      tytul: 'Ramka „Wybierz lokal” (reguła z kilkoma lokalami)',
      tresc: `
Gdy reguła płatnika ma kilka lokali, zamiast numeru jest niebieska ramka „WYBIERZ LOKAL” z kafelkiem na każdy lokal (numer i konto). Kliknij właściwy — ramka robi się fioletowa „Lokal wybrany z reguły”. Nic nie jest wybrane z góry. „Wyczyść wybór lokalu” cofa wybór; „Edytuj powiązanie” dopisuje lokal do reguły bez wychodzenia z przeglądu. Wpłata bez wyboru trafia do „NIEROZPOZNANE”. Kafelek lokalu z literą bez konta w regule jest nieaktywny.`,
    },
    {
      id: 'wydatki',
      tytul: 'Decyzje przy wydatku',
      tresc: `
Wydatek trafia na konto kontrahenta albo do pozostałych kosztów:
- **Akceptuj** rozpoznanego kontrahenta albo wybierz innego z listy („Szukaj kontrahenta po nazwie, NIP lub koncie…”).
- **Pozostałe koszty** — wpis typu „Pozostałe koszty”.
- **Oznacz jako nierozpoznane** — zostaje nierozpoznany (nie wpisze się żaden kontrahent).
- **Dodaj nazwę alternatywną** (niebieski przycisk z ołówkiem) — zapisuje pisownię z wyciągu przy kontrahencie, więc następny miesiąc dopasuje się sam. Nie poprawiaj tekstu (nawet dziwnych spacji) — dopasowanie porównuje to, co przysyła bank.
- **Dopasuj ponownie** (u góry listy) — po dodaniu brakującego kontrahenta AI przelicza jeszcze raz wydatki bez kontrahenta; Twoje ręczne decyzje zostają.`,
    },
    {
      id: 'zglos-problem',
      tytul: 'Zgłoś problem z rozpoznaniem',
      tresc: `
Gdy aplikacja rozpoznała transakcję źle (inny lokal, inny kontrahent, niepotrzebnie wstrzymała), na karcie tej transakcji kliknij **Zgłoś problem**, w polu „Co jest nie tak?” napisz, czego się spodziewałeś, i **Wyślij zgłoszenie**. Powstaje zadanie na tablicy **Zadania**, przypisane do osoby utrzymującej aplikację. Nie trzeba niczego przepisywać ani dołączać: dane transakcji, wynik rozpoznania, Twój wybór na karcie, pasujące reguły lokali, fragment PDF i plik wyciągu dołączają się same (plik większy niż 5 MB nie — zadanie to odnotuje). Zgłoszenie nie zmienia konwersji: decyzję przy pozycji i tak trzeba podjąć.`,
    },
    {
      id: 'wstrzymane',
      tytul: 'Wstrzymane do przeglądu — powody',
      tresc: `
Ramka „Wstrzymane do przeglądu” zbiera pozycje, których aplikacja celowo nie księguje sama:
- **Storno** — bank cofnął wcześniejsze księgowanie; sprawdź, czego dotyczy.
- **Księgowanie zbiorcze** — jedna kwota za kilku kontrahentów.
- **Inne konto w tytule** — tytuł przelewu zawiera konto księgowe (np. 20100026 = 201-00026) innego kontrahenta niż dopasowany; wybierz właściwego. „Konto z tytułu przelewu” pod wydatkiem podpowiada go jednym kliknięciem.
- **Obciążenie rachunku wirtualnego (SWRK)** — np. zwrot wpłaty mieszkańcowi (wpłaty SWRK rozlicza Scalanie wpłat, obciążeń nie).
- **Niepoprawne konto wpisu „Pozostałe przychody”** — popraw symbol konta w Kontrahentach.
- **AI nie zwróciło odpowiedzi** — wskaż lokal ręcznie.
- **Pole ucięte przez bank** — numer lokalu stoi na samym końcu pola o stałej długości (np. „103M43” → „103M4”). Brązowa ramka pokazuje pole; z dołączonego PDF aplikacja odczytuje pełne pole i, gdy numery się różnią, daje do wyboru kafelki „Z wyciągu” i „Z PDF”. Nic nie jest wybrane z góry. Dla stałego płatnika zapisz regułę („Nowa reguła” albo „Dopisz do istniejącej”) z opcjonalnym „Rozpoznany lokal” — np. odczytano 4, a lokal to 43.
- **Numer z domowego adresu płatnika** — „M.89” przy innej ulicy niż wspólnoty to zwykle adres wpłacającego; wskaż właściwy lokal.
- **Rozcięty numer** („lok1 0”), **lokal z literą bez konta** („17A”), **kod pocztowy sklejony z numerem** — ostrzeżenie mówi, co aplikacja podejrzewa.`,
    },
  ],
};

export const HISTORIA: PomocModul = {
  id: 'historia',
  tytul: 'Historia konwersji',
  opis: 'Dziennik konwersji wyciągów (Księgowania → Historia): oś czasu po dniach i bankach, wyszukiwanie, eksport, czyszczenie.',
  widoki: [],
  sekcje: [
    {
      id: 'os-czasu',
      tytul: 'Oś czasu historii',
      tresc: `
Księgowania → zakładka Historia: konwersje pogrupowane w dni, a w każdym dniu — w banki. Kliknięcie dnia go rozwija, przełącznik przy dniu rozwija wszystkie banki naraz. Wyszukiwarka po nazwie pliku. Z Pulpitu ikona zegara „Pokaż w historii” otwiera historię z wpisaną nazwą pliku. Każda konwersja zapisuje wspólnotę, bank, typ konta, pliki i ewentualny błąd.`,
    },
    {
      id: 'wyczysc',
      tytul: 'Wyczyść historię',
      tresc: `
„Wyczyść historię” usuwa tylko dziennik konwersji — **stan Księgowań (pliki księgowe i oznaczenia DOM) zostaje**. Historia jest wspólna dla całego biura, więc czyszczenie kasuje ją wszystkim: aplikacja najpierw prosi o hasło do Administracji (raz na sesję), potem pyta „Wyczyścić historię całego zespołu?” i podaje, ile wpisów zniknie — „Wyczyść u wszystkich” tego nie cofnie. Tak samo działa to w historii Odczytów liczników, Podpisu kwalifikowanego i Mailingu. Historię można też wyeksportować i zaimportować z pliku. Odczyty liczników, Mailing i Podpis kwalifikowany mają własne historie w swoich modułach.`,
    },
  ],
};
