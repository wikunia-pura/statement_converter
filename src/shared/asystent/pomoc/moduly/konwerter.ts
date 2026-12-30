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
      pytania: ['Gdzie jest zakładka Konwersja?', 'Jakie są zakładki w Księgowaniach?'],
      tresc: `
Widok Księgowania (w menu dawniej „Konwerter”) ma dwie zakładki: **Księgowania** (lista wspólnot w miesiącu: pliki, konwersje, oznaczenia w DOM) i **Historia** (dziennik wszystkich konwersji). Osobnej zakładki „Konwersja” już nie ma — wyciąg wrzucony ręcznie konwertujesz z wiersza wspólnoty (patrz „Konwersja krok po kroku”).`,
    },
    {
      id: 'banki',
      tytul: 'Obsługiwane banki i formaty',
      pytania: ['Jakie banki obsługuje aplikacja?', 'W jakim formacie pobrać wyciąg z banku?', 'Czy da się wczytać wyciąg z mojego banku?', 'Czy wyciąg z BNP mogę pobrać za wybrane dni, czy musi być za cały miesiąc?', 'Po konwersji BNP jest tylko jeden dzień, brakuje wpłat'],
      tresc: `
Konwertery: Santander (XML), PKO BP (MT940, także paczki ZIP z dziennymi raportami), BNP Paribas (XML), Alior Bank, PKO Biznes, PKO SA, ING Bank, BOŚ Bank (XML), Bank Pocztowy (MT940). Bank w aplikacji to wpis w module Banki z przypisanym konwerterem. Pliki w kodowaniu CP852, ISO-8859-2 i Windows-1250 są rozpoznawane same.

**BNP Paribas** — działają oba pliki XML: wyciąg za cały miesiąc i eksport za wybrany zakres dat. W eksporcie z zakresu bank zapisuje każdy dzień osobno, a aplikacja czyta wszystkie dni i układa je od najstarszego. Wersje do 15.1.0 czytały z takiego pliku tylko jeden dzień (ostatni): jeśli w starej konwersji brakuje wpłat z pozostałych dni, a nie jest jeszcze w DOM, odrzuć ją w Księgowaniach (⋯ → „Odrzuć”) i skonwertuj ten sam plik ponownie. Gdy jest już w DOM, najpierw sprawdź tam ten dzień, żeby nie zaksięgować go drugi raz.`,
    },
    {
      id: 'krok-po-kroku',
      tytul: 'Konwersja krok po kroku',
      pytania: ['Jak skonwertować plik wyciągu krok po kroku?', 'Jak wrzucić wyciąg ręcznie?', 'Dlaczego nie mogę dodać wyciągu z innego miesiąca?'],
      tresc: `
**Najprościej — wyciągi z folderu**: Księgowania → miesiąc, za który jest wyciąg → „Znajdź pliki księgowe” → **K** przy wspólnocie (albo zaznacz kilka → „Konwertuj zaznaczone”) → „Konwertuj”. Wspólnota, bank, typ konta i PDF są wtedy już ustawione, a kroki 3–7 niżej wyglądają tak samo. Nic nie trzeba wrzucać ręcznie.

**Pojedynczy wyciąg wrzucony ręcznie** (np. przysłany mailem):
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
      pytania: ['Gdzie jest plik po konwersji?', 'Gdzie zapisał się zrobiony plik?', 'Który plik wgrać do DOM?', 'Co znaczy nazwa pliku wynikowego?'],
      tresc: `
Każda konwersja tworzy dwa pliki w „Folderze wyjściowym” (Ustawienia → Foldery): **podgląd** (podfolder „podglad”) i **plik księgowy** (podfolder „accounting”) do importu w DOM. Nazwa ma adres, typ konta, datę i godzinę, np. „Lipowa_1_Eksploatacja_20260924_143025.txt”. Plik księgowy każdego banku ma ten sam układ kolumn i pełny tytuł przelewu. Numer dokumentu (BNK/MM) bierze miesiąc z wyciągu. Wpłaty i wydatki nierozpoznane trafiają do sekcji „NIEROZPOZNANE” pliku księgowego.`,
    },
    {
      id: 'ostrzezenia',
      tytul: 'Ostrzeżenia przy wczytaniu pliku',
      pytania: ['Program pisze, że to najprawdopodobniej zły plik', 'Ten wyciąg jest już w DOM, co teraz?', 'Program nie odczytał niektórych linii wyciągu'],
      tresc: `
- **Wyciąg już przetworzony**: Konwerter rozpoznaje wyciąg po treści (nie po nazwie) i pisze pod nazwą pliku, gdzie już poszedł — na czerwono „Ten wyciąg jest już w DOM na …”, na żółto „…nie jest jeszcze w DOM”, a także gdy w Księgowaniach oznaczono go jako zaksięgowany ręcznie. Konwersji nie blokuje — ponowna konwersja może być celową poprawką na inne konto.
- **„To najprawdopodobniej zły plik”**: czerwona ramka pod nazwą pliku, gdy coś się nie zgadza z wspólnotą, dla której plik wczytano — numer rachunku z pliku należy do innej wspólnoty albo nie jest przypisany do tej, ten sam wyciąg był już konwertowany dla innej wspólnoty, albo bank wspólnoty z Adresów różni się od banku pliku. Ramka tylko ostrzega, konwersji nie blokuje; zwykle trzeba zamknąć okno i wrzucić właściwy plik.
- **Uwaga do księgowania**: gdy wspólnota ma otwartą uwagę w Księgowaniach, pojawia się komunikat z jej treścią (raz na sesję), a pod adresem w tabeli — wyróżniona uwaga.
- **Linie, których nie udało się odczytać**: ekran akceptacji otwiera się zawsze, z czerwoną ramką i listą linii (nieczytelna kwota, data, układ). Trzeba zaznaczyć „Rozumiem — tych pozycji nie będzie w pliku księgowym” i zaksięgować je ręcznie. Plik z kilkoma rachunkami (np. BNP) księguje tylko rachunek wspólnoty.
- **„To nie jest wyciąg, który czyta ten bank”, „W pliku nie ma żadnej operacji”**: zły plik (np. ELIXIR zamiast MT940), nic się nie zapisuje. Gdy w wyciągu nie ma operacji, oznacz wspólnotę w Księgowaniach jako **nieksięgowalną**.
- **„Nie udało się odczytać wszystkich operacji z tego pliku”**: plik XML (BNP, BOŚ) jest urwany albo uszkodzony. Nic się nie zapisuje — pobierz wyciąg z banku jeszcze raz i skonwertuj nowy plik.`,
    },
    {
      id: 'jak-rozpoznaje',
      tytul: 'Jak Konwerter rozpoznaje wpłaty i wydatki',
      pytania: ['Skąd program wie, na który lokal zaksięgować wpłatę?', 'Dlaczego wydatek nie został rozpoznany?', 'Jak księgować prowizje bankowe?'],
      tresc: `
**Wpłaty** (uznania) idą na konto lokalu. Numer lokalu bierze się po kolei z: **reguł lokali** wspólnoty (Adresy → Reguły numeru lokalu — fraza z opisu, np. nazwisko), pamięci wcześniejszych dopasowań, wzorców w tytule i adresie płatnika („M.12”, „lok 5”, „/12”), a dopiero na końcu z AI. Konto lokalu to prefiks + numer dopełniony zerami (np. 204-000031), chyba że reguła podaje własne konto. Wpłaty z rachunków wirtualnych SWRK są pomijane — rozlicza je moduł Scalanie wpłat.

**Wydatki** (obciążenia) idą na konto kontrahenta. Kontrahent dopasowuje się po **całych słowach** nazwy i nazw alternatywnych (Kontrahenci), z NIP-u lub numeru konta; krótkie nazwy (2 znaki) dają tylko podpowiedź. Najpierw liczy się odbiorca, potem tytuł — chyba że cały tytuł jest nazwą wpisu w Kontrahentach na koncie pieniężnym lub rozrachunkowym (np. „Założenie lokaty Overnight”, 135-1): wtedy wygrywa tytuł. Firmy (201) i konta kosztów tytułem nie wygrywają. O nierozpoznane aplikacja sama pyta **AI** (gdy jest włączone „Używaj AI przy konwersji”); kontrahent wskazany przez AI to tylko propozycja i **zawsze czeka na Twoją akceptację** w Przeglądzie transakcji. Gdy AI nie odpowie (brak środków, zły klucz, awaria), konwersja i tak się kończy: zobaczysz komunikat, a wydatki bez propozycji wybierzesz ręcznie albo później klikniesz „Dopasuj ponownie”. Prowizje i opłaty bankowe to zwykłe wydatki: dodaj kontrahenta typu „Pozostałe koszty” (np. „Prowizje bankowe”) z nazwami alternatywnymi z opisów banku, a będą się księgować same.

**Typ kontrahenta** decyduje o kierunku: „Kontrahent” (wydatki), „Pozostałe koszty” (wydatki na konto kosztów), „Pozostałe przychody” (wpłaty spoza lokali, np. odsetki, najem). Osobny typ „Przelewy między własnymi kontami” działa w obie strony: przelew między dwoma kontami tej samej wspólnoty (numery z Adresów, różne typy kont) idzie na konto wpisu z tym typem, zanim aplikacja spojrzy na odbiorcę i tytuł.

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
      pytania: ['Dlaczego otworzył się Przegląd transakcji?', 'Co to jest Przegląd transakcji?'],
      tresc: `
Po konwersji, gdy choć jedna pozycja wymaga decyzji: niepewny lub nierozpoznany lokal, nierozpoznany kontrahent, pozycja wstrzymana, możliwa druga zapłata tej samej faktury albo linie wyciągu, których nie odczytano. Pozycje rozpoznane pewnie księgują się same; wpłaty dopasowane regułą lokalu pokazują się z gotowym „Akceptuj”. Gdy jest dołączony PDF wyciągu, w nagłówku jest „Otwórz PDF”, a kliknięcie opisu albo kontrahenta szuka tego wpisu w PDF.

Nad listą: wyszukiwarka (opis, kontrahent, kwota, lokal), filtr „Pokaż”: Wszystkie / Wpłaty / Wydatki / Bez decyzji, licznik „Decyzje”. Plik powstaje po podjęciu decyzji przy wszystkich pozycjach.

**Zamknięcie krzyżykiem**: decyzje nie zapisują się po drodze, więc plik wraca na listę jako oczekujący i konwertujesz go później od nowa. Zostaje to, co zapisane na stałe: reguły lokali i nazwy alternatywne — drugi raz pytań jest mniej. Żeby tylko odejść na chwilę, zwiń przegląd do paska.`,
    },
    {
      id: 'zwijanie',
      tytul: 'Zwinięcie przeglądu do paska i powrót',
      pytania: [
        'Czy mogę przerwać przegląd i wrócić później?',
        'Jak sprawdzić coś w Kontrahentach w trakcie akceptacji i nie stracić decyzji?',
        'Jak zminimalizować Przegląd transakcji?',
        'Co to za pasek „Akceptacja” na dole ekranu?',
      ],
      tresc: `
W prawym górnym rogu Przeglądu transakcji, obok krzyżyka, kliknij **kreskę** („Zwiń do paska”). Przegląd schowa się do małego paska „Akceptacja” z nazwą wspólnoty, na dole po prawej, a Ty możesz pracować w każdym innym widoku. Klik w pasek („Wróć do przeglądu transakcji”) otwiera przegląd w tym samym miejscu, ze wszystkimi decyzjami i wpisanymi numerami.

- **Brakuje kontrahenta?** Zwiń przegląd, dodaj wpis w Kontrahentach i wróć: nowy kontrahent jest już na listach wyboru. Wydatki bez kontrahenta przeliczysz przyciskiem „Dopasuj ponownie”. Reguły dodane w Adresach też są widoczne po powrocie, ale nie zmieniają same pozycji, które już są na liście.
- **Złe konto kontrahenta?** Zwiń przegląd, popraw konto w Kontrahentach i wróć: wydatki i wpływy dopasowane do tego kontrahenta mają już nowe konto. Gdy usuniesz kontrahenta albo zmienisz lub usuniesz regułę lokalu, z której wpłata była rozpoznana, takie pozycje wracają do decyzji, a aplikacja powie, ile ich jest. Po zmianie reguły przy wpłacie widać już nowy lokal, a po usunięciu lokal jest pusty i trzeba go wpisać.
- **Przejście do innego widoku** (np. z powiadomienia) zwija przegląd samo. Tak samo zwija się trwająca konwersja — pasek pokazuje „Konwersja w toku”, a gdy coś wymaga decyzji, zmienia się na „Akceptacja”.
- **Jedna konwersja naraz**: gdy przegląd czeka na pasku, następnej nie zaczniesz — aplikacja otworzy ten, który czeka. Najpierw go dokończ. Tak samo, gdy na pasku została konwersja z plikami z błędem: dokończ ją albo zamknij krzyżykiem.
- **Pasek nie przetrwa zamknięcia aplikacji** ani wylogowania: niezakończony przegląd przepada i plik konwertujesz od nowa. Pasek widzisz tylko Ty, na tym komputerze.`,
    },
    {
      id: 'wplaty',
      tytul: 'Decyzje przy wpłacie',
      pytania: ['Jak zmienić lokal przy wpłacie?', 'Nie wiem, od kogo jest wpłata', 'Co zrobić z nierozpoznaną wpłatą?'],
      tresc: `
Wpłata trafia na konto lokalu albo do pozostałych przychodów. Możliwości:
- **Akceptuj** — przyjmij rozpoznany lokal.
- **Numer lokalu (wpisany ręcznie)** — wpisz numer, np. „42” albo „ZGN”.
- **Konto lokalu** — dla lokalu z literą (np. 17A): dopisujesz część po stałym prefiksie, np. 00017A; pod polem widać „W pliku księgowym: 204-00017A”. Numeru z literą nie wpiszesz w polu numeru. Gdy wpisane konto ma inną liczbę znaków po prefiksie niż konta lokali tej wspólnoty (np. 0090004 zamiast 009004 — zero za dużo), pod polem pojawia się ostrzeżenie i decyzja nie jest zapisana, dopóki nie klikniesz „Konto jest poprawne”.
- **Pozostałe przychody** — wybierz wpis typu „Pozostałe przychody” z Kontrahentów.
- **Do wyjaśnienia (235-1)** — specjalne konto wyjaśnień (nie fundusz remontowy): pozycja zostaje zaksięgowana na 235-1 zamiast trafić do NIEROZPOZNANE i czeka na wyjaśnienie — „nie wiadomo, za który lokal”.
- **Oznacz jako nierozpoznane** — pozycja trafi do „NIEROZPOZNANE” w pliku księgowym.
- **Powiąż lokal** — zapisuje regułę lokalu z tej wpłaty, żeby kolejne rozpoznały się same. Po zapisaniu reguły z jednym lokalem ta wpłata jest od razu zaakceptowana na ten lokal („Akceptuj” jest zaznaczone) i nie trzeba nic więcej klikać. Aplikacja podpowiada frazę: nazwę płatnika bez daty księgowania i bez nazwy banku pośredniczącego; przy Revolut i Wise — nazwisko z tytułu przelewu, jeśli tam jest. Gdy sama nie ma czego podpowiedzieć (np. Autopay, urząd dzielnicy, komornik albo przelew bez nadawcy), frazę proponuje **AI** na podstawie tytułu przelewu: wpisuje ją tylko w puste pole, z dopiskiem, żeby sprawdzić, czy to na pewno płatnik. AI niczego nie zapisuje i nie omija blokad ani ostrzeżeń; przy wyłączonym „Używaj AI przy konwersji” nie jest pytane, a gdy jest niedostępne albo nie znajdzie nazwiska, frazę wpisujesz ręcznie.`,
    },
    {
      id: 'nowa-czy-istniejaca-regula',
      tytul: '„Nowa reguła” czy „Dopisz do istniejącej” w „Powiąż lokal”',
      pytania: [
        'Zrobić nową regułę czy dopisać do istniejącej?',
        'Dlaczego program sam wybrał „Dopisz do istniejącej”?',
        'Skąd program wie, że ten płatnik ma już regułę?',
        'Mąż i żona płacą za ten sam lokal, jedna reguła czy dwie?',
      ],
      tresc: `
Ten sam płatnik, tylko inaczej zapisany przez bank → **„Dopisz do istniejącej”**. Inna osoba (np. małżonek albo najemca, który też płaci za ten lokal) → **„Nowa reguła”**. Po kliknięciu **Powiąż lokal** przy wpłacie w Przeglądzie transakcji aplikacja sama to sprawdza i podpowiada; zapisujesz zawsze Ty.
- **Płatnik ma już regułę** — zaznaczone jest „Dopisz do istniejącej”, wybrana jest jego reguła, a fraza z przelewu jest już w niej dopisana. Sprawdź lokal i kliknij **„Dopisz frazę”**. Jeśli to jednak ktoś inny, wybierz „Nowa reguła”. Dopisanie frazy zeruje potwierdzone miesiące reguły; ramka o tym uprzedza.
- **Jak to rozpoznaje** — najpierw porównuje imię i nazwisko z regułami tego lokalu (kolejność słów i adres nie mają znaczenia; samo wspólne nazwisko nie wystarcza). Gdy lokal nie jest jeszcze znany, porównuje z regułami całej wspólnoty. Jeśli tak nie znajdzie, pyta **AI** („AI sprawdza, czy ten płatnik ma już regułę…”), które radzi sobie też z uciętym albo zniekształconym nazwiskiem. Przy podpowiedzi AI sprawdź, czy to na pewno ta sama osoba.
- **Lokal ma regułę, ale innego płatnika** — zostaje „Nowa reguła”, a niebieska ramka mówi, jaką regułę ten lokal już ma. Gdy jest jedna, w ramce jest też przycisk „Dopisz do reguły …”.
- **Reguła pewna** — aplikacja ją pokaże, ale zostawi „Nowa reguła”, bo dopisanie frazy odebrałoby jej pewność. Tak samo zostawia wybór Tobie, gdy reguła obejmuje kilka lokali, a przy wpłacie lokal jest już podany, gdy wpisane konto lokalu różni się od konta w regule albo gdy reguła miałaby działać tylko przy innym odczytanym numerze.
- Gdy zaczniesz zmieniać formularz, zanim AI odpowie, aplikacja niczego już w nim nie przestawi — pokaże tylko podpowiedź z przyciskiem.
- Przy wyłączonym „Używaj AI przy konwersji” działa samo porównanie nazwisk. Przy dodawaniu reguły w **Adresach** tej podpowiedzi nie ma.`,
    },
    {
      id: 'reguly-pewne',
      tytul: 'Reguły pewne, „Akceptuj wszystkie z reguł” i pytanie „Na pewno inaczej?”',
      pytania: ['Co to jest reguła pewna?', 'Dlaczego reguła nie staje się pewna?', 'Co robi „Akceptuj wszystkie z reguł”?', 'Dlaczego wpłata zatwierdziła się sama?'],
      tresc: `
Wpłata dopasowana regułą lokalu z jednym lokalem normalnie czeka na Twoje „Akceptuj”. Ten ręczny klik ograniczają „Akceptuj wszystkie z reguł” i reguły pewne:
- **Akceptuj wszystkie z reguł** — przycisk przy wpłatach; po potwierdzeniu (z liczbą wpłat) akceptuje naraz wszystkie wpłaty, których **jedynym** powodem przeglądu jest trafienie reguły z jednym lokalem. Wpłaty z innym lokalem podanym w przelewie, z kilkoma lokalami do wyboru, z ucięciem pola, bez konta, bez lokalu albo wstrzymane zostają do Twojej decyzji. Każda taka akceptacja liczy się jako potwierdzenie reguły.
- **Reguła pewna** — aplikacja **sama** uznaje regułę za pewną, gdy została potwierdzona w co najmniej 3 różnych miesiącach wyciągów i ani razu nie wybrano czegoś innego niż reguła; pod wpłatą z takiej reguły widać wtedy informację, że stanie się pewna po tej konwersji. Od następnej konwersji wpłaty z tej reguły księgują się bez akceptacji. Aplikacja sprawdza to też na początku konwersji: reguła, która ma już dość potwierdzeń, działa jako pewna od razu, bez czekania na kolejne odpowiedzi. Wpłata, która została nierozpoznana, nie liczy się przeciwko regule. Ta sama aplikacja zdejmuje oznaczenie, gdy przy takiej regule ktoś odpowie inaczej niż reguła. Pewność można też nadać wcześniej ręcznie (przycisk „Oznacz regułę jako pewną” pod wpłatą albo w Adresach, Reguły lokali — z potwierdzeniem, które pokazuje frazę, lokal i historię). Oznaczenie ręczne aplikacja sama nie zdejmuje. Nigdy nie będzie pewna — ani sama, ani ręcznie — reguła z **dwoma lub więcej lokalami** (zawsze pyta, o który chodzi) i reguła na płatnika, który płaci za wiele osób (np. InPost). „Cofnij pewność” (Adresy, Reguły lokali) cofa każde oznaczenie, a aplikacja nie nadaje go wtedy ponownie sama — zrobić to może już tylko człowiek, ręcznie. Reguła pewna **nie** omija innych powodów wstrzymania (ucięte pole, brak konta lokalu, inny lokal podany w przelewie, wstrzymanie do przeglądu) — te nadal kierują wpłatę do akceptacji. Sam lokal z literą wspomniany w opisie (np. w adresie domowym płatnika) nie wstrzymuje wpłaty, o której lokalu zdecydowała reguła.
- **Zatwierdzone automatycznie z reguł pewnych** — zwinięta sekcja na ekranie przeglądu z listą takich wpłat (płatnik, kwota, fraza → lokal). Przy każdej jest „Wróć do akceptacji”, które cofa ją do ręcznej decyzji. Lista trafia też do pliku podglądu (-podglad), a po konwersji pojawia się krótka informacja z liczbą takich wpłat. Przy konwersji bez nadzoru (automatyczne zatwierdzanie) wpłaty nie są liczone jako potwierdzenie reguł.
- **„Na pewno inaczej niż reguła?”** — gdy przy wpłacie z reguły, która się dotąd sprawdzała (potwierdzona w co najmniej 3 miesiącach albo pewna), wybierzesz inny lokal lub konto, odrzucisz ją albo oznaczysz jako do wyjaśnienia, aplikacja przed zakończeniem przeglądu pyta jednorazowo o wszystkie takie wpłaty. „Wróć do poprawy” wraca do ekranu; jeśli płatnik naprawdę zmienił lokal, popraw regułę przyciskiem „Edytuj powiązanie”.
Liczniki potwierdzeń reguł wymagają jednorazowego zapisu w bazie przez administratora; bez niego wszystko działa, tylko podpowiedzi o pewności i pytania „Na pewno inaczej?” nie mają skąd brać historii.`,
    },
    {
      id: 'inny-lokal-niz-regula',
      tytul: '„W przelewie jest inny lokal niż w regule”',
      pytania: [
        'Ktoś płacił za lokal 150, a zaczął za 200 — czy reguła pewna to zauważy?',
        'Co znaczy „W przelewie jest inny lokal niż w regule”?',
        'Dlaczego wpłata z reguły pewnej czeka na akceptację?',
      ],
      tresc: `
Gdy płatnik zaczyna płacić za inny lokal i pisze to w przelewie (reguła mówi 150, w tytule jest „lokal 200”), wpłata **nie księguje się sama, nawet z reguły pewnej**. Czeka w Przeglądzie transakcji z żółtą ramką, która podaje oba numery. „Akceptuj wszystkie z reguł” też jej nie obejmuje.
- **Reguła ma rację** (np. ktoś zawsze wpisuje numer z domowego adresu) — kliknij „Akceptuj”. Aplikacja zapamięta tamten numer i przy tej regule więcej o niego nie zapyta.
- **Wpłata jest za drugi lokal** — wpisz go w polu „Numer mieszkania”. Reguła, którą za pewną uznała aplikacja, traci wtedy pewność i kolejne wpłaty znów czekają na akceptację.
- **Płatnik płaci teraz za oba lokale albo zmienił lokal na stałe** — popraw regułę przyciskiem „Edytuj powiązanie”: dodaj drugi lokal albo zmień numer.
**Gdy w przelewie nie ma żadnego numeru** (samo „czynsz”), aplikacja nie ma skąd wiedzieć o zmianie i księguje według reguły — popraw regułę, gdy tylko dowiesz się o zmianie.`,
    },
    {
      id: 'wybierz-lokal',
      tytul: 'Ramka „Wybierz lokal” (reguła z kilkoma lokalami)',
      pytania: ['Jedna osoba płaci za kilka lokali, który wybrać?', 'Co znaczy ramka „Wybierz lokal”?'],
      tresc: `
Gdy reguła płatnika ma kilka lokali, zamiast numeru jest niebieska ramka „WYBIERZ LOKAL” z kafelkiem na każdy lokal (numer i konto). Kliknij właściwy — ramka robi się fioletowa „Lokal wybrany z reguły”. Nic nie jest wybrane z góry. „Wyczyść wybór lokalu” cofa wybór; „Edytuj powiązanie” dopisuje lokal do reguły bez wychodzenia z przeglądu. Wpłata bez wyboru trafia do „NIEROZPOZNANE”. Kafelek lokalu z literą bez konta w regule jest nieaktywny.`,
    },
    {
      id: 'wydatki',
      tytul: 'Decyzje przy wydatku',
      pytania: ['Jak przypisać kontrahenta do wydatku?', 'Co zrobić z nierozpoznanym wydatkiem?', 'Jak dodać nowego kontrahenta w trakcie konwersji?'],
      tresc: `
Wydatek trafia na konto kontrahenta albo do pozostałych kosztów:
- **Akceptuj** rozpoznanego kontrahenta albo wybierz innego z listy („Szukaj kontrahenta po nazwie, NIP lub koncie…”).
- **Pozostałe koszty** — wpis typu „Pozostałe koszty”.
- **Oznacz jako nierozpoznane** — zostaje nierozpoznany (nie wpisze się żaden kontrahent).
- **Dodaj nazwę alternatywną** (niebieski przycisk z ołówkiem) — zapisuje pisownię z wyciągu przy kontrahencie, więc następny miesiąc dopasuje się sam. Nie poprawiaj tekstu (nawet dziwnych spacji) — dopasowanie porównuje to, co przysyła bank.
- **Dopasuj ponownie** (u góry listy) — po dodaniu brakującego kontrahenta AI przelicza jeszcze raz wydatki bez kontrahenta; Twoje ręczne decyzje zostają.`,
    },
    {
      id: 'druga-zaplata',
      tytul: '„Możliwa druga zapłata tej samej faktury”',
      pytania: [
        'Co znaczy „Możliwa druga zapłata tej samej faktury”?',
        'Czy program zauważy, że zapłaciliśmy fakturę dwa razy?',
        'Faktura zapłacona podwójnie, przelewem i poleceniem zapłaty, co zrobić?',
        'Dlaczego znany kontrahent czeka na akceptację?',
      ],
      tresc: `
Zaksięguj tę pozycję jak zwykle („Akceptuj”), bo pieniądze naprawdę wyszły z konta, a potem porównaj obie zapłaty z fakturami. Żółta ramka w Przeglądzie transakcji mówi, że wspólnota zapłaciła już temu odbiorcy **tę samą kwotę**; podaje datę i tytuł poprzedniej zapłaty.
- **To ta sama faktura** — poproś odbiorcę o zwrot albo o zaliczenie nadpłaty na następną fakturę. Częsty powód: faktura poszła przelewem, a dostawca (np. ciepło, prąd, woda) pobrał ją jeszcze raz poleceniem zapłaty.
- **To dwie różne faktury** (np. stała opłata za kolejny miesiąc ze starym numerem w tytule) — nic więcej nie trzeba robić. Warto poprawić tytuł w szablonie przelewu w banku.
**Kiedy się pojawia:** w obu tytułach jest ten sam numer faktury albo ten sam okres (np. 7/2026), a między zapłatami minęło najwyżej ok. 2 miesiące; albo numerów nie da się porównać, a zapłaty dzieli najwyżej 13 dni. Pozycja z ramką czeka na akceptację, nawet gdy kontrahent jest rozpoznany pewnie. Ramka nie zmienia konta i niczego nie blokuje.
**Czego aplikacja nie zauważy:** drugiej zapłaty na inną kwotę, zapłat sprzed więcej niż 2 miesięcy i takich, których wyciąg nie był konwertowany w FileFunky. Porównuje tylko wyciągi tej samej wspólnoty i nie sprawdza samych faktur. Lokat, przelewów własnych, rat kredytu i opłat bankowych nie sprawdza.`,
    },
    {
      id: 'zglos-problem',
      tytul: 'Zgłoś złe rozpoznanie',
      pytania: ['Jak zgłosić, że program źle rozpoznał wpłatę?', 'Lokal rozpoznał się błędnie, gdzie to zgłosić?'],
      tresc: `
Gdy aplikacja rozpoznała transakcję źle (inny lokal, inny kontrahent, niepotrzebnie wstrzymała), na karcie tej transakcji kliknij **Zgłoś złe rozpoznanie** (u góry karty, obok pewności), w polu „Co jest nie tak?” napisz, czego się spodziewałeś, i **Wyślij zgłoszenie**. Powstaje zadanie na tablicy **Zadania**, przypisane do osoby utrzymującej aplikację. Nie trzeba niczego przepisywać ani dołączać: dane transakcji, wynik rozpoznania, Twój wybór na karcie, pasujące reguły lokali, fragment PDF i plik wyciągu dołączają się same (plik większy niż 5 MB nie — zadanie to odnotuje). Zgłoszenie nie zmienia konwersji: decyzję przy pozycji i tak trzeba podjąć.`,
    },
    {
      id: 'wstrzymane',
      tytul: 'Wstrzymane do przeglądu — powody',
      pytania: ['Dlaczego wpłata jest wstrzymana?', 'Co znaczy, że pole jest ucięte przez bank?', 'Dlaczego program nie zaksięgował wpłaty sam?', 'Dlaczego wpłata za strych albo garaż czeka na akceptację?', 'Ktoś w tytule wpisał inny lokal, niż mieszka. Co z tym zrobić?'],
      tresc: `
Ramka „Wstrzymane do przeglądu” zbiera pozycje, których aplikacja celowo nie księguje sama:
- **Storno** — bank cofnął wcześniejsze księgowanie; sprawdź, czego dotyczy.
- **Księgowanie zbiorcze** — jedna kwota za kilku kontrahentów.
- **Inne konto w tytule** — tytuł przelewu zawiera konto księgowe (np. 20100026 = 201-00026) innego kontrahenta niż dopasowany; wybierz właściwego. „Konto z tytułu przelewu” pod wydatkiem podpowiada go jednym kliknięciem.
- **Obciążenie rachunku wirtualnego (SWRK)** — np. zwrot wpłaty mieszkańcowi (wpłaty SWRK rozlicza Scalanie wpłat, obciążeń nie).
- **Niepoprawne konto wpisu „Pozostałe przychody”** — popraw symbol konta w Kontrahentach.
- **AI nie zwróciło odpowiedzi** — wskaż lokal ręcznie.
- **Kontrahenta wskazało AI** — przy wydatku, którego nie rozpoznała nazwa. Sprawdź kontrahenta i kliknij „Akceptuj” albo wybierz innego.
- **Pole ucięte przez bank** — numer lokalu stoi na samym końcu pola o stałej długości (np. „103M43” → „103M4”). Brązowa ramka pokazuje pole; z dołączonego PDF aplikacja odczytuje pełne pole i, gdy numery się różnią, daje do wyboru kafelki „Z wyciągu” i „Z PDF”. Nic nie jest wybrane z góry. Dla stałego płatnika zapisz regułę („Nowa reguła” albo „Dopisz do istniejącej”) z opcjonalnym „Rozpoznany lokal” — np. odczytano 4, a lokal to 43.
- **Numer z domowego adresu płatnika** — „M.89” przy innej ulicy niż wspólnoty to zwykle adres wpłacającego; wskaż właściwy lokal.
- **W tytule jest inny lokal niż rozpoznany** — np. płatnik mieszka pod 49, a w tytule napisał „za lokal 110”. Ramka podaje oba numery. Ustal, za który lokal jest wpłata: jeśli za rozpoznany, kliknij „Akceptuj”; jeśli za inny, wpisz go w polu „Numer mieszkania”. Aplikacja nie wybiera sama, bo płatnik mógł się też pomylić. Gdy ta osoba płaci tak co miesiąc, zapisz regułę.
- **Rozcięty numer** — bank przełamał numer spacją, np. „lok1 0” zamiast „lok10” albo „m8 9” zamiast „m89”. Aplikacja nie skleja go sama; sprawdź numer w adresie płatnika albo w PDF i wpisz właściwy lokal.
- **Lokal z literą bez konta** („17A”), **kod pocztowy sklejony z numerem** — ostrzeżenie mówi, co aplikacja podejrzewa.

Wpłata z lokalem odczytanym przez AI czeka na akceptację także bez takiej ramki, gdy pewność jest niska:
- **Wpłata tylko za strych, piwnicę, garaż albo miejsce postojowe** — może mieć osobne konto, więc AI celowo daje niską pewność. Sprawdź konto i wpisz właściwy numer albo kliknij „Akceptuj”, jeśli podpowiedziany lokal się zgadza.
- **Numeru podanego przez AI nie ma w opisie przelewu** — np. AI wzięło cyfry z kodu pocztowego przyklejonego do lokalu. Przeczytaj opis i wpisz właściwy numer.
- **Numer podany przez AI to początek daty, miesiąca albo kwoty** — np. „12” z „12/2026” albo z „12,50 zł”. Wpisz lokal, którego dotyczy wpłata.
- **W opisie są dwa różne lokale** — jedna wpłata za dwa mieszkania. AI podpowiada jeden z nich; sprawdź, na który lokal ją zaksięgować.`,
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
      pytania: ['Gdzie zobaczę wcześniejsze konwersje?', 'Gdzie jest historia konwersji?', 'Jak znaleźć starą konwersję?', 'Kiedy konwertowałam ten plik?'],
      tresc: `
Księgowania → zakładka Historia: konwersje pogrupowane w dni, a w każdym dniu — w banki. Kliknięcie dnia go rozwija, przełącznik przy dniu rozwija wszystkie banki naraz. Wyszukiwarka po nazwie pliku. Ikona zegara „Pokaż w historii” przy konwersji w Księgowaniach otwiera historię z wpisaną nazwą pliku. Każda konwersja zapisuje wspólnotę, bank, typ konta, pliki i ewentualny błąd.`,
    },
    {
      id: 'wyczysc',
      tytul: 'Wyczyść historię',
      pytania: ['Jak wyczyścić historię konwersji?', 'Czy wyczyszczenie historii usunie oznaczenia w DOM?'],
      tresc: `
„Wyczyść historię” usuwa tylko dziennik konwersji — **stan Księgowań (pliki księgowe i oznaczenia DOM) zostaje**. Historia jest wspólna dla całego biura, więc czyszczenie kasuje ją wszystkim: aplikacja najpierw prosi o hasło do Administracji (raz na sesję), potem pyta „Wyczyścić historię całego zespołu?” i podaje, ile wpisów zniknie — „Wyczyść u wszystkich” tego nie cofnie. Tak samo działa to w historii Odczytów liczników, Podpisu kwalifikowanego i Mailingu. Historię można też wyeksportować i zaimportować z pliku. Odczyty liczników, Mailing i Podpis kwalifikowany mają własne historie w swoich modułach.`,
    },
  ],
};
