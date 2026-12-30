import type { PomocModul } from '../index';

export const ADRESY: PomocModul = {
  id: 'adresy',
  tytul: 'Adresy (wspólnoty)',
  opis: 'Kartoteka wspólnot: rachunki, typy kont, reguły lokali, zarząd, jednostki ZGN, dane podatkowe, powierzchnie, uchwały o wyborze zarządu.',
  widoki: ['adresy'],
  sekcje: [
    {
      id: 'zakladki',
      tytul: 'Zakładki Adresów',
      pytania: ['Gdzie są dane wspólnot?', 'Jak znaleźć wspólnotę na liście?', 'Które wspólnoty mają braki w danych?'],
      tresc: `
Adresy mają trzy zakładki: **Adresy wspólnot** (lista wspólnot), **Typy kont wspólnoty** i **Jednostki ZGN** (adresaci maili o zmianach stawek i ich pełnomocnicy). Lista ma wyszukiwarkę (nazwa, nazwa alternatywna, SWRK) i filtry „Braki informacji” (np. „Z brakami”, „Jednostka ZGN”) — rząd przycisków z liczbami. Import/eksport adresów do pliku TXT przenosi przypisania lokali i typy kont.`,
    },
    {
      id: 'dodawanie-usuwanie',
      tytul: 'Dodawanie, usuwanie i import wspólnot',
      pytania: ['Jak dodać nową wspólnotę?', 'Jak dodać adres?', 'Jak usunąć wspólnotę?', 'Czy mogę wczytać wspólnoty z Excela?'],
      tresc: `
- **Dodanie wspólnoty**: na liście Adresów „Dodaj adres” otwiera formularz z sekcjami (dane podstawowe, rachunki, reguły lokali, zarząd i in.).
- **Usunięcie jednej wspólnoty**: ikona kosza przy wierszu, po potwierdzeniu „Czy na pewno chcesz usunąć ten adres?”. **„Usuń wszystkie”** kasuje całą listę i też prosi o potwierdzenie — używaj z rozwagą, to dane wspólne dla całego biura (przed takim krokiem zrób kopię w Ustawieniach).
- **Import z pliku** i **eksport do pliku**: format tekstowy (TXT), który przenosi też przypisania lokali i typy kont — służy do przenoszenia listy między instalacjami lub do masowych zmian. Nie jest to import z Excela. Błędy pojedynczych adresów są wypisane po imporcie. Import **zastępuje** reguły lokali adresu tymi z pliku, dlatego je sprawdza: gdy któregoś wiersza „MAP:” nie da się odczytać, konto lokalu nie jest kontem albo lokal z literą (17A) nie ma konta, albo reguła jest na urząd dzielnicy, komornika lub pośrednika płatności, reguły tego adresu w ogóle się nie wczytują i zostają dotychczasowe — komunikat podaje numery wierszy do poprawienia w pliku, potem importujesz ponownie. Konto o nietypowej liczbie znaków po prefiksie wczytuje się, ale aplikacja prosi o sprawdzenie (może być o jedno zero za dużo albo za mało).
- „Zasil danymi z DN-1” to jednorazowe uzupełnienie pustych danych identyfikacyjnych (NIP, REGON, siedziba) z deklaracji DN-1.`,
    },
    {
      id: 'typy-kont',
      tytul: 'Typy kont wspólnoty',
      pytania: ['Co to jest typ konta?', 'Jak dodać fundusz remontowy jako konto?', 'Jak zmienić domyślny typ konta?'],
      tresc: `
Typ konta (np. „Eksploatacja”, „Fundusz remontowy”) to para symboli do pliku księgowego: **symbol konta bankowego** (np. 131-1) i **prefiks kont lokali** (np. 204). Konto lokalu powstaje z prefiksu i numeru lokalu dopełnionego zerami, np. 204-000031. Dokładnie jeden typ jest domyślny — używany, gdy rachunek nie ma przypisanego typu. W Konwerterze lista „Typ konta” pokazuje „nazwa (symbol)”, np. „Eksploatacja (131-1)”, a nazwa typu trafia do nazwy pliku wynikowego. Typy kont można importować i eksportować.`,
    },
    {
      id: 'formularz',
      tytul: 'Formularz adresu',
      pytania: ['Gdzie wpisać numer rachunku wspólnoty?', 'Jak zmienić dane wspólnoty?', 'Gdzie wpisać NIP wspólnoty?'],
      tresc: `
„Edytuj” przy wspólnocie otwiera formularz ze zwiniętymi sekcjami (nagłówek mówi, co w środku); nowy adres otwiera się rozwinięty. Najważniejsze pola:
- **Numery rachunków** wspólnoty, każdy z **typem konta** — po nich Konwerter i „Znajdź pliki księgowe” rozpoznają wspólnotę i konto. Zły rachunek = wyciąg w złej wspólnocie. Numer rachunku może należeć tylko do jednej wspólnoty.
- **Bank** (opcjonalnie) — wtedy w Konwerterze wspólnota pokazuje się tylko przy plikach tego banku.
- **Nazwy alternatywne** i identyfikatory **SWRK** (rachunków wirtualnych wspólnoty).
- **Jednostka ZGN** (albo „Wspólnota nie ma jednostki ZGN”) — „Zarządzaj jednostkami” otwiera słownik w okienku.
- **Zarząd** i **Reguły numeru lokalu** — zapisują się razem z adresem przyciskiem „Zapisz”.
- **Dane identyfikacyjne (podatkowe)**: NIP (sprawdzana suma kontrolna), REGON, pełna nazwa, siedziba, urząd skarbowy z kodem, telefon, e-mail — korzystają z nich CIT, PIT, DN-1, ZUS i Pozwy. „Zasil danymi z DN-1” jednorazowo wypełnia puste pola z deklaracji.
- **Powierzchnie**: całkowita, M.St. Warszawa, pożytki (z przełącznikami „Miasto nie ma tu lokali” / „Wspólnota nie ma pożytków”) — plany gospodarcze biorą nagłówek stąd.`,
    },
    {
      id: 'reguly-lokali',
      tytul: 'Reguły numeru lokalu',
      pytania: ['Jak nauczyć program, że ta osoba płaci za ten lokal?', 'Wpłata na lokal 17A', 'Jak dodać regułę lokalu?'],
      tresc: `
Reguła rozpoznaje płatnika po **frazie** z opisu przelewu (najczęściej nazwisku) i mówi, na który lokal księgować. Otwierasz je przyciskiem „Reguły lokali” w wierszu wspólnoty albo w formularzu adresu.
- Reguła może mieć **kilka fraz** i **kilka lokali** („Dodaj kolejny lokal”) — wtedy wpłata czeka w Przeglądzie transakcji na wybór lokalu z kafelków. Pierwszy lokal na liście to pierwszy kafelek.
- **Konto lokalu (opcjonalnie)** — własne konto zamiast prefiks + numer. Dla lokalu z literą (17A) jest wymagane. Przy zwykłym numerze zostaw puste: aplikacja sama ułoży konto, 204-… na wyciągu czynszowym i 205-… na wyciągu funduszu remontowego. Wpisane całe konto obowiązuje zawsze, więc z kontem 205-… także czynsz tej osoby trafi na fundusz remontowy.
- **Rozpoznany lokal (opcjonalnie)** — reguła zadziała tylko wtedy, gdy z przelewu odczytano właśnie ten numer (przydatne przy polu uciętym przez bank: odczytano 4, a lokal to 43).
- Kolejność ważności: Twój ręczny wpis w przeglądzie > konto z reguły > konto domyślne. Zmiana reguły działa od najbliższej konwersji.
- Lista reguł ma wyszukiwarkę (fraza, numer lokalu, rozpoznany lokal).
- **Reguła pewna** — aplikacja sama oznacza regułę jako pewną po potwierdzeniach w co najmniej 3 miesiącach bez wyjątku (znaczek „Pewna” z datą i informacją, że to oznaczenie automatyczne); można też oznaczyć ją wcześniej ręcznie przyciskiem „Oznacz jako pewną”. „Cofnij pewność” cofa każde oznaczenie i zapobiega ponownemu automatycznemu — wtedy tylko ręcznie. Wpłaty z takiej reguły nie idą do Przeglądu transakcji, tylko księgują się same; trafiają na listę „Zatwierdzone automatycznie z reguł pewnych”. Wyjątek: gdy w przelewie podany jest inny lokal niż w regule, wpłata czeka w Przeglądzie na Twoją decyzję. Pewną może być tylko reguła z jednym lokalem (lokal z literą wymaga konta lokalu); reguła z dwoma lub więcej lokalami i reguła na płatnika, który płaci za wiele osób (np. InPost), nigdy nie będzie pewna — nie ma przy niej przycisku „Oznacz jako pewną”; zmiana frazy, lokalu albo konta odbiera pewność i zeruje potwierdzone miesiące — przed takim zapisem aplikacja pyta **„Zmienić sprawdzoną regułę?”** i pokazuje, co jest i co będzie („Zmień regułę” zapisuje, „Anuluj” wraca do formularza; tak samo przy „Edytuj powiązanie” w Przeglądzie). Dla nowego płatnika lepiej dodać osobną regułę. Zmiana samej notatki o nic nie pyta. Przy regule widać też, w ilu miesiącach wyciągów została potwierdzona, a ile razy wybrano coś innego. Szczegóły działania w Przeglądzie: moduł „Przegląd transakcji”, sekcja o regułach pewnych.`,
    },
    {
      id: 'reguly-ostrzezenia',
      tytul: 'Ostrzeżenia i blokady przy zapisie reguły lokalu',
      pytania: ['Dlaczego program ostrzega przy zapisie reguły?', 'Nie mogę zapisać reguły na Autopay', 'Nie mogę zapisać reguły na urząd dzielnicy albo komornika', 'Co znaczy „Zapisz mimo to” przy regule?', 'Czynsz z reguły trafia na fundusz remontowy'],
      tresc: `
- **Ostrzeżenia przed zapisem** — przy „Zapisz” aplikacja raz zatrzymuje regułę, która wygląda na pomyłkę, i mówi dlaczego: fraza bardzo krótka (może złapać cudze przelewy); fraza zawiera się we frazie innej reguły kierującej na inny lokal (która zadziała, zależy od kolejności reguł); fraza różni się jednym znakiem od frazy innej reguły (pewnie ten sam płatnik — lepiej dopisać frazę do tamtej reguły); konto lokalu ma inną liczbę znaków po prefiksie niż konta tej wspólnoty (np. 204-0090004 zamiast 204-009004); wpisane jest całe konto, choć aplikacja ułoży je sama z numeru lokalu (np. 205-000040 dla lokalu 40), albo konto funduszu remontowego 205-… — wtedy czynsz i fundusz remontowy tej osoby poszłyby na jedno konto, więc zostaw pole konta puste. Jeśli wszystko się zgadza, drugi klik „Zapisz mimo to” zapisuje. Ostrzega też, gdy fraza zawiera datę (przycisk „Usuń datę z frazy”) albo nazwę miesiąca — taka reguła nie zadziała przy następnym przelewie; gdy fraza mówi o lokalu, a nie o płatniku („lokal nr 1” pasuje też do „lokal nr 11”); a w Przeglądzie transakcji także wtedy, gdy fraza złapie inne wpłaty z tego samego wyciągu odczytane na inne lokale (np. jedna osoba płaci za dwa lokale). Ostrzega również, gdy **wcześniejsze wpłaty z tą frazą były już księgowane na inny lokal** (pokazuje lokal, konto, ile razy i kiedy ostatnio) — jeśli ta osoba płaci za kilka lokali, dodaj je wszystkie do reguły, a jeśli tamte księgowania były pomyłką, zapisz mimo to; aplikacja sprawdza to w plikach z ostatnich konwersji wspólnoty, więc zapis może chwilę potrwać, a gdy plików nie da się odczytać, zapisuje bez tego sprawdzenia. Ostrzega też przy **InPost**, bo zwykle płaci za wiele lokali — zapisz tylko, jeśli w tej wspólnocie płaci za jeden; taka reguła nigdy nie będzie pewna, każdą wpłatę zatwierdzasz sam. To ostrzeżenia, nie blokady.
- **Pośrednik płatności jako fraza jest zablokowany** — Autopay, Revolut, Wise, Przelewy24, HSBC itp. przekazują wpłaty różnych osób, więc reguła na taką nazwę księgowałaby cudze wpłaty na jeden lokal i nie da się jej zapisać. Zamiast tego użyj nazwiska płatnika z tytułu przelewu; gdy w tytule jest numer lokalu (tak jest w Autopay), reguła nie jest potrzebna. Ta sama kontrola działa w „Powiąż lokal” w Przeglądzie transakcji i przy imporcie adresów z pliku TXT.
- **Urząd dzielnicy i komornik sądowy też są zablokowani** — płacą za różne osoby, więc reguła na ich nazwę księgowałaby wpłaty za inne lokale na jeden. Jeśli w tytule przelewu jest nazwisko lokatora albo numer sprawy, użyj go jako frazy; jeśli nie ma, wybieraj lokal ręcznie w Przeglądzie transakcji przy każdej wpłacie. AI też nie zaproponuje takiej frazy.
- W „Powiąż lokal” przy prawie identycznej frazie na te same lokale jest przycisk „Dopisz do reguły …”.`,
    },
    {
      id: 'zarzad',
      tytul: 'Zarząd i uchwały o wyborze zarządu',
      pytania: ['Jak dodać członka zarządu?', 'Gdzie wgrać uchwałę o wyborze zarządu?', 'Jak zmienić skład zarządu?'],
      tresc: `
Przycisk „Zarząd” w wierszu wspólnoty (liczba = liczba uchwał) otwiera skład zarządu: imię, nazwisko i opcjonalny e-mail do zawiadomień (członkowie z e-mailem mogą być adresatami mailingu i dodają się sami do spotkań wspólnoty). Pod składem jest lista **„Uchwały o wyborze zarządu”**: „Dodaj uchwałę” (PDF, JPG lub PNG do 10 MB, opcjonalnie numer i data) zapisuje od razu, do chmury, widoczne dla całego biura. Przy uchwale: „Podgląd”, „Pobierz kopię”, „Zmień numer i datę”. Uchwałę dodasz tylko do zapisanego adresu; usunięcie adresu usuwa też jego uchwały.`,
    },
    {
      id: 'zgn',
      tytul: 'Jednostki ZGN i pełnomocnicy',
      pytania: ['Jak dodać jednostkę ZGN?', 'Gdzie zmienić e-mail ZGN?', 'Jak dodać pełnomocnika?'],
      tresc: `
Zakładka „Jednostki ZGN”: nazwa i e-mail jednostki, licznik wspólnot, pełnomocnicy (z e-mailem do zawiadomień). Jedna jednostka obsługuje wiele wspólnot — zmiana e-maila działa od razu dla wszystkich. Wspólnota bez jednostki ZGN nie może być adresatem mailingu o zaliczkach. Usunięcie jednostki nie usuwa adresów (tracą adresata — aplikacja ostrzega). Wyszukiwarka: nazwa, e-mail, pełnomocnik, wspólnota.`,
    },
  ],
};

export const KONTRAHENCI: PomocModul = {
  id: 'kontrahenci',
  tytul: 'Kontrahenci',
  opis: 'Słownik kontrahentów do dopasowania wydatków i pozostałych przychodów/kosztów: typ, konto, nazwy alternatywne, NIP, import z DOM.',
  widoki: ['kontrahenci'],
  sekcje: [
    {
      id: 'wpis',
      tytul: 'Wpis kontrahenta i jego typ',
      pytania: ['Jak dodać kontrahenta?', 'Jak dodać nową firmę, która wystawia nam faktury?', 'Jaki typ kontrahenta wybrać?', 'Gdzie wpisać konto kontrahenta?'],
      tresc: `
Każdy kontrahent ma nazwę, **konto** (symbol z planu kont, np. 201-00001 albo 760-500), opcjonalnie NIP, **nazwy alternatywne** oraz jeden lub kilka **typów**:
- **Kontrahent** — dostawcy i firmy; dopasowuje się do **wydatków**.
- **Pozostałe koszty** — wydatki na konto kosztów (np. „Prowizje bankowe”).
- **Pozostałe przychody** — wpłaty spoza lokali (np. odsetki, najem części wspólnych).
- **Przelewy między własnymi kontami** — przelewy wspólnoty z jednego jej konta na drugie, w obie strony. Ten typ może mieć tylko **jeden** wpis (zobacz sekcję o przelewach między kontami wspólnoty).

Typ decyduje, w którą stronę wpis może się dopasować — wpis „Pozostałe przychody” nigdy nie przypisze się do wydatku i odwrotnie. Firma może mieć kilka typów naraz (np. dostawca prądu, który czasem zwraca nadpłatę).`,
    },
    {
      id: 'nazwy-alternatywne',
      tytul: 'Nazwy alternatywne — jak nauczyć dopasowania',
      pytania: ['Jak nauczyć program rozpoznawać dostawcę?', 'Program nie rozpoznaje firmy z wyciągu', 'Co to są nazwy alternatywne?', 'Gdzie zobaczę, jakie inne nazwy ma kontrahent?'],
      tresc: `
Nazwy alternatywne kontrahenta widać od razu na liście: menu **Kontrahenci i konta**, kolumna „Alternatywne nazwy”, każda w osobnej linii („—” gdy nie ma żadnej).

Banki zapisują nazwy różnie (dodatkowe spacje, ucięty człon, inna kolejność). Dopasowanie działa po **całych słowach** nazwy i nazw alternatywnych. Najprościej dodać pisownię z wyciągu w Przeglądzie transakcji przyciskiem „Dodaj nazwę alternatywną” — trafia na stałe do kartoteki. Można też edytować nazwy alternatywne tutaj, w formularzu kontrahenta. Nie poprawiaj pisowni z banku — im wierniej, tym pewniej. Po zmianie listy kontrahentów pamięć dopasowań AI się czyści, bo nowy wpis może być lepszym dopasowaniem.`,
    },
    {
      id: 'po-tytule',
      tytul: 'Konto po tytule przelewu zamiast po odbiorcy',
      pytania: [
        'Jak zrobić, żeby lokata księgowała się po tytule przelewu, a nie na odbiorcę?',
        'Do przelewu pasują dwa wpisy z Kontrahentów, który wygra?',
        'Dlaczego wydatek poszedł na konto odbiorcy, a nie po tytule?',
      ],
      tresc: `
Kontrahenci i konta → dodaj wpis, którego nazwa (albo nazwa alternatywna) to **dokładnie cały tytuł przelewu**, np. „Założenie lokaty Overnight”, i podaj konto. Taki wpis wygrywa z odbiorcą, także gdy odbiorca też jest w Kontrahentach — jeśli jego konto zaczyna się od **1** albo **2** (lokaty, przelewy własne, wynagrodzenia, koszty zarządu), ale nie od 201.

- Gdy tytuł ma coś więcej (numer, datę: „Założenie lokaty nr 5”), a odbiorca jest w Kontrahentach, wygrywa **odbiorca** — w zwykłym przelewie to on mówi, na jakie konto idzie wydatek. Tytuł decyduje wtedy tylko, gdy odbiorcy nie ma w Kontrahentach.
- Firmy (**201-…**) i konta kosztów (np. „Winda”, „Energia elektryczna”) nigdy nie wygrywają tytułem: faktura z tytułem „Winda” zapłacona znanej firmie idzie na konto tej **firmy**.
- Gdy ten sam tytuł mają dwa wpisy z **różnymi kontami**, program nie zgaduje i bierze odbiorcę. Zostaw ten tytuł tylko przy jednym wpisie.
- Wielkość liter, polskie znaki i spacje nie mają znaczenia.
- Typ wpisu nadal decyduje o kierunku: „Kontrahent” i „Pozostałe koszty” dla wydatków, „Pozostałe przychody” dla wpłat (np. zwrot lokaty). Na otwarcie i zwrot lokaty potrzebne są więc zwykle dwa wpisy z tym samym kontem.`,
    },
    {
      id: 'przelewy-wlasne',
      tytul: 'Przelewy między kontami tej samej wspólnoty',
      pytania: [
        'Jak księgować przelew z eksploatacji na fundusz remontowy tej samej wspólnoty?',
        'Wspólnota zasiliła swoje drugie konto, na jakie konto to pójdzie?',
        'Dlaczego przelew między kontami wspólnoty nie zaksięgował się sam?',
      ],
      tresc: `
Kontrahenci i konta → otwórz wpis z kontem, na które mają iść takie przelewy → zaznacz typ **„Przelewy między własnymi kontami”** → „Zapisz”. Od następnej konwersji przelew wspólnoty z jednego jej konta na drugie księguje się sam na konto tego wpisu, na obu wyciągach: jako wydatek na jednym i jako wpływ na drugim. Tytuł przelewu nie ma znaczenia.

Aplikacja poznaje taki przelew po **numerach kont**, nie po nazwie. Wszystko naraz musi się zgadzać:
- oba numery kont są wpisane w Adresach **przy tej samej wspólnocie**,
- oba mają ustawiony typ konta i są to **różne** typy (np. „Eksploatacja” i „Fundusz remontowy”),
- bank podał w wyciągu numer konta drugiej strony. **Santander go nie podaje**, więc tam ta zasada nie działa.

Gdy czegoś brakuje, przelew idzie zwykłą drogą: dopasowanie po odbiorcy i tytule albo Przegląd transakcji. Najczęstszy powód to brak drugiego konta wspólnoty w Adresach — dopisz je razem z typem konta.

- Typ może mieć tylko **jeden wpis**. Przy próbie zaznaczenia go w drugim aplikacja odmawia zapisu i mówi, który wpis już go ma — odznacz go najpierw tam. Tak samo „Import z FileFunky”: gdy po imporcie miałyby go dwa wpisy, nie wczytuje się nic.
- Gdy żaden wpis nie ma tego typu, zasada jest wyłączona.
- Lokaty overnight księgują się dalej po tytule, bo bank podaje przy nich to samo konto, z którego jest wyciąg.`,
    },
    {
      id: 'nieaktywni',
      tytul: 'Nieaktywny kontrahent — wyłączenie z księgowania',
      pytania: [
        'Jak wyłączyć kontrahenta, z którym już nie współpracujemy?',
        'Firma już u nas nie działa, nie chcę jej w księgowaniu, ale nie chcę jej usuwać',
        'Kontrahent jest na liście, a program go nie dopasowuje i nie ma go do wyboru',
        'Jak przywrócić nieaktywnego kontrahenta?',
      ],
      tresc: `
Kontrahenci i konta → w wierszu kontrahenta kliknij ikonę **przekreślonego kółka** („Oznacz jako nieaktywnego”). To samo robi przełącznik **„Nieaktywny”** na dole formularza po „Edytuj” (potem „Zapisz”).

Nieaktywny wpis ma w liście wyszarzony wiersz i plakietkę „Nieaktywny”, a nad listą widać, ilu takich jest. Nadal jest w słowniku i w wyszukiwarce, ale:
- nie jest dopasowywany przy konwersji — ani po nazwie, ani po tytule, ani przez AI,
- nie ma go na listach wyboru w Przeglądzie transakcji,
- jeśli miał typ „Przelewy między własnymi kontami”, ta zasada go nie używa i można dać ten typ innemu wpisowi.

„Import z DOM” rozpoznaje go jak każdy inny (nie tworzy duplikatu, odświeża konto i NIP), a **nieaktywnym zostaje**. Włącza go z powrotem tylko człowiek: ikona strzałki cofania w wierszu („Przywróć jako aktywnego”) albo przełącznik w formularzu. Konwersje zrobione wcześniej się nie zmieniają. Gdy chcesz wpis usunąć na dobre, jest ikona kosza — ale wtedy import z DOM doda go znowu jako aktywnego.`,
    },
    {
      id: 'import',
      tytul: 'Import i eksport',
      pytania: ['Jak wczytać kontrahentów z pliku?', 'Jak wyeksportować listę kontrahentów?'],
      tresc: `
„Import z DOM” wczytuje plan kont z systemu DOM i dopasowuje istniejące wpisy **po nazwie** (dwa różne konta o tej samej nazwie dostają dopisek „(1)”, „(2)”; ponowny import tego samego pliku tylko odświeża). „Import z FileFunky” dopasowuje **po numerze konta**. Eksport zapisuje wszystkie nazwy alternatywne, typ i to, że wpis jest nieaktywny. Żaden import nie włącza z powrotem nieaktywnego kontrahenta.`,
    },
  ],
};

export const BANKI: PomocModul = {
  id: 'banki',
  tytul: 'Banki',
  opis: 'Banki i przypisane im konwertery oraz prefiksy rachunków (dla Homebankingu).',
  widoki: ['banki'],
  sekcje: [
    {
      id: 'bank',
      tytul: 'Dodawanie i edycja banku',
      pytania: ['Jak dodać nowy bank?', 'Jak zmienić konwerter banku?', 'Wspólnota zmieniła bank, co zrobić?'],
      tresc: `
„Dodaj Bank” → wpisz **nazwę banku** (wymagana; dwa banki o tej samej nazwie, bez względu na wielkość liter, nie mogą istnieć — aplikacja odmówi) i wybierz **konwerter** z listy (Santander XML, PKO BP MT940, BNP XML, Alior, PKO Biznes, PKO SA, ING, BOŚ XML, Bank Pocztowy MT940). Ten bank wybierasz potem w Konwerterze. Konwerter jest opcjonalny: bez niego bank służy tylko do plików **Homebanking**. Bank edytujesz przyciskiem „Edytuj” w wierszu, a usuwasz ikoną kosza (z potwierdzeniem). Gdy konwerter przypisany do banku nie istnieje (np. po imporcie z innej wersji), w wierszu pojawia się ostrzeżenie „Ten konwerter nie istnieje” — wybierz inny w edycji banku.`,
    },
    {
      id: 'prefiksy',
      tytul: 'Prefiksy rachunku',
      pytania: ['Co to są prefiksy rachunku?', 'Po czym program rozpoznaje bank po numerze konta?'],
      tresc: `
Pole „Prefixy rachunku” to kod banku z numeru rachunku (druga grupa cyfr, np. 1020 dla PKO BP, 1320 dla Banku Pocztowego, albo trzecia — numer oddziału). Wpisujesz kilka, każdy zatwierdzasz „Dodaj”. **Homebanking** porównuje prefiks z rachunkiem nadawcy dokładnie na tej pozycji, gdy rachunku nadawcy nie ma w Adresach; rachunki zapisane w Adresach rozpoznaje po adresie, więc prefiks jest potrzebny tylko dla pozostałych. Bank bez prefiksów ma dopisek „tylko rachunki z Adresów”.`,
    },
    {
      id: 'lista',
      tytul: 'Lista, import i eksport',
      pytania: ['Jak znaleźć bank na liście?', 'Jak wyeksportować banki?'],
      tresc: `
Lista ma wyszukiwarkę (po nazwie, konwerterze lub prefiksie). „Eksportuj do pliku” zapisuje wszystkie banki do pliku, „Import z pliku” wczytuje taki plik: banki dopasowuje **po nazwie** i aktualizuje istniejący wpis zamiast dublować. „Usuń wszystkie” kasuje całą listę po potwierdzeniu (tak samo jak ikona kosza w wierszu — bez cofania) — używaj ostrożnie (najpierw zrób eksport, to jest kopia do wczytania z powrotem).`,
    },
  ],
};
