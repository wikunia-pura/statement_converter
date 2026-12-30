import type { PomocModul } from '../index';

export const POZWY: PomocModul = {
  id: 'pozwy',
  tytul: 'Pozwy sądowe',
  opis: 'Zaległość lokalu z odsetkami ustawowymi na dzień: wydruki konta (XLS), wpłaty z Księgowań, dokument zadłużenia DOCX/PDF, status sprawy.',
  widoki: ['pozwy'],
  sekcje: [
    {
      id: 'jak',
      tytul: 'Jak przygotować pozew',
      pytania: ['Jak przygotować pozew?', 'Lokator nie płaci czynszu, jak policzyć odsetki?', 'Jak wyliczyć zadłużenie lokalu?'],
      tresc: `
1. „Nowy pozew” → „Wierzyciel — wspólnota” (dane z Adresów: nazwa, adres, NIP, REGON) i „Dłużnik” (imię i nazwisko, numer lokalu, PESEL — przy kilku właścicielach „Dodaj PESEL” dla każdego; na dokumencie numery stoją po przecinku).
2. „Wydruki konta lokalu (XLS)” — przeciągnij wydruki konta (jeden na rok; rok z nazwy pliku, inaczej aplikacja poprosi o wpisanie).
3. „Wpłaty miesiąc po miesiącu” → „Sprawdź w Księgowaniach”: aplikacja znajduje przelewy lokalu w zaksięgowanych wyciągach i po tytułach zalicza je na właściwe miesiące (szczegóły i ręczne poprawki opisuje temat o wpłatach w pozwie). Gdy wyciągów z tamtych lat nie ma w Księgowaniach, dołącz PDF historii z banku.
4. „Różnice w saldzie” — każdą rozstrzygnij: „Zaksięgowane odsetki (pomiń)” albo „Inna należność” z nazwą i datą. Do tego czasu dokumentu nie pobierzesz (sekcja „Rozliczenie” mówi, co blokuje).
5. „Zasady wyliczenia” → „Licz zadłużenie od” (opcjonalnie): wybierz miesiąc, od którego idzie roszczenie, gdy wcześniejsza zaległość ma zostać poza tym pozwem (np. przedawniona albo dochodzona w innej sprawie). Te wcześniejsze kwoty nie wchodzą do należności głównej ani odsetek; podgląd i dokument pokazują je osobno jako „Zaległość sprzed … (poza tym pozwem)”. Wpłaty dalej rozlicza się na całym koncie (najpierw najstarsze), więc kwoty się zgadzają z saldem. Domyślnie „Od najstarszej zaległości”.
6. „Utwórz pozew” (potem „Zapisz”), „Pobierz DOCX” albo „Pobierz PDF”: należność główna, odsetki ustawowe za opóźnienie na wybrany dzień, okresy zaległości, użyte stawki.

Stawki odsetek pobierają się same z NBP (stopa referencyjna + 5,5 p.p.); gdy NBP nie odpowiada, decydujesz, czy użyć stawek zapisanych w programie (dokument to odnotuje). Status sprawy: W przygotowaniu, Wysłane, Uzupełnienie, Nakaz, Spłacone (zapis od razu, z datą i osobą). „Duplikuj” kopiuje wpis bez danych sprawy. Dokument drukuje zapisane wyliczenie — po zmianach najpierw „Zapisz”.`,
    },
    {
      id: 'wplaty',
      tytul: 'Wpłaty w pozwie: zaliczanie, poprawki, dopisywanie',
      pytania: ['Wpłaty nie ma na wydruku konta, jak ją dopisać do pozwu?', 'Na który miesiąc zaliczyć wpłatę w pozwie?', 'Co znaczy „przelewy bez wpłat”?'],
      tresc: `
„Wpłaty miesiąc po miesiącu” → „Sprawdź w Księgowaniach”: aplikacja znajduje przelewy lokalu w zaksięgowanych wyciągach i po tytułach rozpoznaje miesiąc (np. „czynsz za luty”). Tytuł z kilkoma miesiącami („za styczeń i luty”, „08-09.2026”) zalicza wpłatę po kolei na te miesiące, od najstarszego (miesiąc, który jeszcze nie nadszedł, czeka na swój czynsz), a co zostanie — na najstarszą zaległość; „Zaliczyć na” pokazuje wtedy „Auto: sierpień 2026, wrzesień 2026 (z tytułu)”. „Zaliczyć na” zmienisz ręcznie (np. na jeden z tych miesięcy); filtr „Do sprawdzenia”. Bez tytułu wpłata idzie na najstarszą zaległość. Tytuły znane są tylko dla miesięcy, których wyciąg zaksięgowano w aplikacji. Plik księgowy konwersji aplikacja czyta z dysku, a gdy go na tym komputerze nie ma, bierze jego kopię z chmury (więc widzi też wyciągi skonwertowane przez kolegów — o ile tamten komputer zdążył plik wysłać); miesiące, których nie dało się odczytać, są wymienione w żółtym komunikacie i wpłatę wybierasz w nich ręcznie.

Tabela miesięcy zajmuje całe okno, a pasek narzędzi i nagłówek tabeli zostają na wierzchu przy przewijaniu. Każda wpłata jest w wierszu swojego miesiąca: z lewej na co ją zaliczono, a po kropce data i tytuł przelewu (przy kilku wpłatach w miesiącu — też jej kwota). Zielony znaczek „w Księgowaniach” przy miesiącu znaczy, że przelew tej wpłaty znaleziono w zaksięgowanym wyciągu (najedź, żeby przeczytać podpowiedź); pod miesiącem są tylko przelewy, które nie zgadzają się z wpłatami miesiąca (do wglądu).

**Przelew jest w Księgowaniach, a wydruku konta nie ma wpłaty** (znaczek „przelewy bez wpłat”): przelew stoi w wierszu miesiąca z dopiskiem „nie zaliczony — brak na wydruku” i **nie** zmniejsza długu, dopóki go nie potwierdzisz. Najlepiej wyeksportuj wydruk konta na nowo; jeśli wpłata na pewno wpłynęła, kliknij w tym wierszu „Zalicz <kwota>” — przelew liczy się wtedy jak wpłata miesiąca (zaliczona według tytułu, np. „czynsz za maj” → maj), miesiąc dostaje znaczek „wpłata dopisana”, a dokument zadłużenia ma w uwagach „Uwzględniono wpłaty, których nie ma na wydruku konta lokalu: …”, bo pozew będzie niższy od salda z wydruku o tę kwotę. Do potwierdzenia miesiąc zostaje w filtrze „Do sprawdzenia”.

**Dopisanie wpłaty ręcznie**: w kolumnie wpłat (Ma) każdego miesiąca, po najechaniu na wiersz, jest „+” („Dopisz wpłatę, której nie ma na wydruku konta”) — wpisz kwotę i Enter (albo ✓; Escape anuluje). Kwota dolicza się do wpłat z wydruku tego miesiąca. Kliknięcie dopisanej kwoty („+ X zł”) pozwala ją zmienić, a puste pole albo 0 ją usuwa. Zmiana dopisanej kwoty cofa ręczne „Zaliczyć na” w tym miesiącu. Dopisana wpłata znika sama (z informacją w ramce zmian), gdy nowy wydruk konta ma w tym miesiącu inne wpłaty niż wcześniej albo nie ma już tego miesiąca — wtedy sprawdź, czy wydruk już ją obejmuje, i w razie potrzeby dopisz ponownie.`,
    },
    {
      id: 'historia-z-banku',
      tytul: 'PDF historii z banku w pozwie (brak wyciągów w Księgowaniach)',
      pytania: ['Nie mam wyciągów za stare lata do pozwu', 'Jak dołączyć historię z banku do pozwu?', 'Co znaczy „nie pasuje” przy historii z banku?'],
      tresc: `
**Brak wyciągów w Księgowaniach** (np. za stare lata): w tej samej sekcji jest pole „Przeciągnij PDF historii z banku albo kliknij, żeby wybrać” (dołączenie historii z banku) — przeciągnij tam albo wybierz PDF historii rachunku z bankowości (można kilka naraz), najlepiej przefiltrowany do wpłat tego lokalu (jego rachunek wirtualny albo płatnik); do 50 stron, PDF musi mieć tekst (skan bez tekstu jest odrzucany). PDF odczytuje AI (model z Ustawień, potrzebny klucz AI), a każdy przelew sprawdzamy jeszcze w tekście PDF-a: data, kwota i słowa tytułu muszą tam być — przelewy niepotwierdzone są pominięte i policzone („N pominiętych” w tabeli historii). Przelewy z historii biorą udział tylko w miesiącach, których Księgowania nie wyjaśniają: przelewy z Księgowań, które sumują się do wpłat miesiąca, zawsze wygrywają; z historii bierzemy przelewy, gdy same (albo razem z tymi z Księgowań, bez liczenia jednego przelewu dwa razy) sumują się do wpłat miesiąca z wydruku konta — inaczej historii w tym miesiącu nie używamy wcale i miesiąc zostaje taki, jak bez niej (tak jest z wyciągiem całego rachunku wspólnoty, np. PDF z Księgowań: jego przelewy to wpłaty wszystkich lokali i nigdy nie zsumują się do wpłat jednego). Kolumna „Użyto” w tabeli historii mówi, co się z plikiem stało: „w N mies.” — dał tytuły w tylu miesiącach; „nie pasuje: N mies.” — w tych miesiącach przelewy nie zgadzają się z wpłatami lokalu (najczęściej wyciąg całego rachunku — pobierz historię przefiltrowaną do tego lokalu); „z Księgowań: N mies.” — te miesiące wyjaśniły już Księgowania; „poza wpłatami” — żaden przelew nie trafia w miesiąc z wpłatą lokalu. Kolumna „Przelewy w PDF-ie” to liczba wszystkich wpływów odczytanych z pliku, nie przelewów użytych w pozwie. Podczas czytania PDF-a okno postępu pokazuje etapy: odczyt tekstu, AI wypisuje przelewy, sprawdzanie przelewów w tekście (zwykle do minuty na plik). Taki miesiąc ma znaczek „z PDF” (podpowiedź mówi, z którego pliku), a każdy przelew wzięty z historii ma przy dacie znaczek „PDF” i nie wymaga już potwierdzania jak miesiąc „brak księgowania”. Historia nakładająca się na inną nie dubluje przelewów. Dołączenie albo usunięcie historii (kosz w tabeli historii) cofa ręczne wybory „Zaliczyć na” w miesiącach, których przelewy się zmieniły. Historie zostają przy zapisie i w duplikacie wpisu.`,
    },
  ],
};

export const POCZTA: PomocModul = {
  id: 'poczta',
  tytul: 'Poczta',
  opis: 'Wspólna i osobiste skrzynki pocztowe czytane przez AI: kolejki i filtry, obsługa maila (przypisanie, zadanie, zamknięcie, komentarze), skanowanie i skrzynki osobiste, spam, kosz i automaty, ostrzeżenie o możliwym oszustwie, karta AI i karta „Księgowanie” maila.',
  widoki: ['poczta'],
  sekcje: [
    {
      id: 'ksiegowanie',
      tytul: 'Karta „Księgowanie” przy mailu',
      pytania: ['Co to jest karta „Księgowanie” przy mailu?', 'Skąd wiadomo, której wspólnoty dotyczy wpłata z maila?'],
      tresc: `
Gdy mail dotyczy pieniędzy wspólnoty (zapytanie o notę obciążeniową, fakturę, wpłatę, wyciąg…) i aplikacja rozpoznała wspólnotę, AI czyta z maila **miesiąc** (starsze karty, sprzed czytania miesiąca, zostają rozpoznane po streszczeniu — np. „nota obciążeniowa z listopada”) („z listopada 2026” → listopad 2026), a wiersz maila dostaje znaczek „Księgowanie: <miesiąc> · wyciąg ✔” (Księgowania mają wyciąg tej wspólnoty za ten miesiąc), „· brak wyciągu” albo „· nieksięgowalna”. W szczegółach maila jest ramka **Księgowanie** z tym, co **Księgowania** już mają dla tej wspólnoty i miesiąca: wyciągi bankowe i PDF-y (klik otwiera plik; PDF w podglądzie), czy wyciąg jest skonwertowany i zaksięgowany w DOM, kto księguje, otwarte uwagi i oznaczenie „nieksięgowalna”. Przycisk „Otwórz w Księgowaniach” przechodzi do Księgowań na ten miesiąc z wyszukaną wspólnotą. Zwykłe **zapytanie** (np. o termin zebrania) samo ramki nie dostaje — tylko gdy AI wyczytało z niego miesiąc rozliczenia; faktura, wpłata, rozliczenie czy windykacja dostają ją zawsze.

Gdy mail nie wymienia miesiąca, ramka bierze **miesiąc przed datą maila** i pisze, że to domyślny wybór; strzałki ‹ › obok nazwy miesiąca zmieniają go jednym kliknięciem (zmiana dotyczy tylko Ciebie i tylko do zamknięcia widoku Poczty), „Wróć do miesiąca z maila” cofa. Przy każdym mailu z rozpoznaną wspólnotą, także bez znaczka, jest przycisk „Dopnij księgowanie”, który pokazuje tę samą ramkę. Karta tylko **czyta** dane Księgowań — nie odczytuje transakcji z wyciągów ani PDF-ów, więc nie powie, którą pozycją jest dana nota; niczego też nie zapisuje. Bez wspólnoty przy mailu przycisk jest wyłączony — najpierw wskaż wspólnotę.`,
    },
    {
      id: 'analiza-ai',
      tytul: 'Karta AI maila: kategoria, osoba, wspólnota, termin',
      pytania: [
        'Skąd AI wie, do kogo przypisać mail?',
        'Mail jest do Pani Katarzyny, czyli do Kasi — czy AI to rozpozna?',
        'AI źle rozpoznało wspólnotę w mailu',
        'Co oznacza termin przy mailu?',
      ],
      tresc: `
Każdy nowy mail (poza automatycznymi) czyta AI i zostawia przy nim **kartę**: czy trzeba coś zrobić, streszczenie, proponowaną osobę, wspólnotę, priorytet, termin, gotowy tytuł i opis zadania oraz kroki. To tylko propozycja — decyduje człowiek.

Pod polem **Osoba** w szczegółach maila stoi jedno zdanie **uzasadnienia** AI — dlaczego akurat ta osoba.

**Kategoria** jest zawsze jedną z listy: zapytanie, awaria, reklamacja, faktura, wpłata, rozliczenie, windykacja, zmiana danych, zaświadczenie, przegląd, remont, media, zebranie, umowa, oferta, pismo urzędowe, informacja, powiadomienie systemowe, inne. Coś spoza listy trafia do „inne”.

**Treść dla AI** jest oczyszczona: bez cytowanej historii (polskie i angielskie nagłówki odpowiedzi Gmaila, Outlooka, WP/Onetu, Apple Mail), bez stopek prawnych i „Wysłane z iPhone'a”, bez śmieci po konwersji z HTML. Przy krótkiej odpowiedzi („Tak”, „Dziękuję”) AI dostaje też początek cytowanego maila, żeby wiedzieć, na co to odpowiedź; przekazany dalej mail bez słowa od nadawcy jest czytany jako sprawa przekazana biuru. Gdy mail sam mówi niewiele („W załączniku faktura.”), aplikacja czyta **tekst z załączonych PDF-ów** (do 3 plików, do 1 MB każdy, pierwsze 5 stron; większy PDF jest pomijany) i daje go AI — to wtedy właściwa treść sprawy; numer konta wspólnoty z PDF-a też wskazuje wspólnotę. Gdy PDF jest **skanem** (samo zdjęcie, bez tekstu), a mail nic nie mówi, AI ogląda pierwsze 3 strony jednego skanu (do 5 MB). Zdjęć (JPG) nie czyta.

**Osoba**: najpierw liczy się to, kto już tę sprawę prowadzi — do kogo mail zwraca się po imieniu, kto z biura pisał wcześniejszą wiadomość w tej korespondencji, komu przypisano poprzedni mail z wątku i na czyj adres przyszedł. Potem — komu biuro dawało wcześniejsze maile tego nadawcy w takiej samej sprawie. Imię działa w każdej formie i odmianie („Pani Katarzyno” to Kasia); gdy noszą je dwie osoby, rozstrzyga nazwisko albo zakres. Dopiero bez takich znaków AI wybiera według zakresu z Administracja → Użytkownicy, a przy kilku osobach z tym samym zakresem — tę z najmniejszą liczbą otwartych maili. W skrzynce osobistej mail zostaje przy jej właścicielu, chyba że wskazuje kogoś innego. Osoba z wyłączonym przełącznikiem **Poczta** w Administracja → Użytkownicy nigdy nie dostaje propozycji (np. ktoś, kto nie zajmuje się pocztą biura) — sam tekst zakresu tego nie wyłącza.

**Wspólnota**: po nazwie albo nazwie alternatywnej z Adresów, po ulicy z numerem (sama ulica, przy której jest kilka wspólnot, nie wystarczy) — w temacie, nazwie załącznika i treści, także w odmianie — po wcześniejszych mailach z tego wątku, po skrzynce członka zarządu nadawcy i po numerze konta wspólnoty w treści. Sprawdza to też kod, nie tylko AI. Mail o kilku wspólnotach zostaje bez wspólnoty, a streszczenie je wymienia.

**Termin** to tylko dzień, do którego trzeba coś zrobić albo odpowiedzieć, lub dzień zebrania, przeglądu czy wizyty — nie data wejścia w życie zmiany („od 1 stycznia nowa stawka”).

Maile, które same mówią, że są automatyczne (nagłówki, zwroty, listy mailingowe, temat „Autoresponder:”, „Automatyczna odpowiedź”, „Out of office”, „Undeliverable”), w ogóle nie idą do AI.

**Model i koszt**: Poczta zawsze czyta maile modelem **Haiku 5.5**, niezależnie od „Model AI” w Administracji (ten wybór dotyczy innych funkcji). Mail, który jest jednocześnie we wspólnej skrzynce i w Twojej osobistej, AI czyta raz — skrzynka osobista bierze kartę ze wspólnej (bez propozycji „dla zespołu”, bo zespół i tak go widzi, i bez proponowanej osoby, bo mail w Twojej skrzynce jest Twój).`,
    },
    {
      id: 'uczenie',
      tytul: 'AI przypisuje mail nie tej osobie — uczenie się z poprawek',
      pytania: [
        'AI ciągle przypisuje maile nie tej osobie, jak to poprawić?',
        'Czy AI uczy się, gdy zmienię osobę przy mailu?',
        'Czy AI zapamięta, że maile od tej firmy są dla mnie?',
      ],
      tresc: `
Po prostu **przypisz mail właściwej osobie** (albo popraw wspólnotę) — nic więcej nie trzeba ustawiać. Przy następnym mailu od **tego samego adresu** AI dostaje podpowiedź, komu biuro dawało jego wcześniejsze maile w takiej samej sprawie (np. faktury — księgowość, awarie — administrator), i proponuje tę osobę. Liczy się ostatnia decyzja w każdym rodzaju sprawy.

**Wspólnotę** AI podpowiada sobie z poprawek tylko wtedy, gdy wszystkie wcześniejsze maile nadawcy dotyczą jednej — firma, która obsługuje kilka budynków, nie zostanie na stałe przypięta do jednego.

Czego to **nie** robi: nie zmienia maili już ocenionych (dla pojedynczego kliknij „Ponów analizę”), nie działa na innego nadawcę z tej samej firmy i nie wygrywa z tym, co stoi w mailu: zwrot po imieniu do konkretnej osoby jest ważniejszy. Maile ze skrzynek osobistych się nie liczą. Gdy AI myli się przy wielu nadawcach, popraw **zakres** osoby w Administracja → Użytkownicy.`,
    },
    {
      id: 'oszustwo',
      tytul: 'Ostrzeżenie „Możliwe oszustwo” przy mailu',
      pytania: [
        'Co znaczy „Możliwe oszustwo” przy mailu?',
        'Dostaliśmy podejrzany mail z żądaniem zapłaty, co zrobić?',
        'Czy ten mail to oszustwo?',
        'Kontrahent podał w mailu nowy numer konta, czy płacić?',
      ],
      tresc: `
Pomarańczowy znaczek **„Możliwe oszustwo”** znaczy: **nie płać, nie klikaj w linki i nie podawaj haseł**, dopóki nie sprawdzisz nadawcy inną drogą — zadzwoń pod numer, który biuro ma od dawna (z umowy, z wcześniejszej faktury), nie pod ten z maila. W szczegółach maila stoi, **co** wygląda podejrzanie.

Znaczek pojawia się u nieznanego nadawcy, gdy np. przedstawia się innym adresem niż ten, z którego pisze, podaje się za bank, urząd albo dostawcę z darmowej skrzynki, żąda zapłaty bez słowa, za co, każe płacić na nowy numer konta albo prosi o hasło czy kod. Taki mail nie dostaje wysokiego priorytetu, choćby straszył terminem.

To tylko ostrzeżenie, może być pomyłką: mail **zostaje w swojej kolejce**, niczego nie blokujemy ani nie usuwamy. Jeśli nadawca okaże się prawdziwy, obsłuż mail normalnie; jeśli to oszustwo, kliknij „Bez akcji”.

Brak znaczka **nie** znaczy, że mail jest bezpieczny. Przy nadawcach, z którymi biuro już pracowało, ostrzeżenia nie ma, a ktoś mógł włamać się na ich skrzynkę — dlatego **nowy numer konta** kontrahenta zawsze potwierdź telefonicznie, zanim ktokolwiek zapłaci.`,
    },
    {
      id: 'kolejki',
      tytul: 'Widok Poczta: kolejki, filtry i szczegóły maila',
      pytania: ['Gdzie są maile do obsłużenia?', 'Jak znaleźć mail w Poczcie?', 'Co znaczą kolejki w Poczcie?', 'Co to są maile „Do wiadomości”?'],
      tresc: `
U góry są kafelki-kolejki z licznikami: **Do przejrzenia** (nowe maile, które AI uznało za wymagające działania albo jeszcze ich nie przeczytało), **Moje** (przypisane do Ciebie), **Przypisane** (ktoś się tym zajmuje), **Z zadaniem**, **Zamknięte** (załatwione albo „bez akcji”), **Automatyczne**, **Do wiadomości** (nowe maile, z którymi według AI nic nie trzeba zrobić: podziękowania, życzenia, potwierdzenia, informacje), **Spam** (tylko reklamy i oszustwa), **Kosz** (usunięty spam z ostatnich 30 dni) i **Wszystkie** (cała skrzynka bez spamu i kosza). Domyślnie widok otwiera się na „Do przejrzenia”. Wiersz maila pokazuje wspólnotę, status, znaczek „Wymaga działania”, priorytet, liczbę załączników, streszczenie problemu od AI, pierwszy proponowany krok i osobę, która się tym zajmuje.

Nad listą: wyszukiwarka (nadawca, temat, streszczenie), filtr priorytetu z karty AI, filtr „kto się zajmuje”, sortowanie (**Najnowsze**, **Wymagające działania najpierw**, **Wspólnota A–Z**) i przełącznik skrzynki (wspólna albo Twoja osobista). Można zaznaczyć kilka maili i naraz „Zamknij jako bez akcji”.

Klik w wiersz otwiera **szczegóły**: w panelu bocznym albo w oknie (wybór jest Twój, pamiętany na tym komputerze). W szczegółach: wspólnota (do zmiany), przypisana osoba, karta AI z rekomendowanymi działaniami, ramka „Księgowanie”, komentarze zespołu i zwinięty **Pełny mail** (nagłówki, załączniki, treść, wcześniejsze wiadomości z wątku; „Pokaż oryginał” pobiera oryginał ze skrzynki, bez obrazków z internetu i bez skryptów; „Otwórz w oknie”).`,
    },
    {
      id: 'obsluga',
      tytul: 'Jak obsłużyć mail: przypisanie, zadanie, zamknięcie, komentarze',
      pytania: ['Jak przypisać mail do osoby?', 'Jak zrobić zadanie z maila?', 'Jak oznaczyć mail jako załatwiony?'],
      tresc: `
Każdy mail ma jeden z statusów: **Nowa**, **Przypisana**, **Zadanie**, **Załatwiona**, **Bez akcji**, **Automatyczna**. Co możesz z nim zrobić:
- **Przypisać** — „Przypisz do mnie” albo wybór osoby; AI często sama podpowiada („AI proponuje: …”, jeden klik). „Zdejmij przypisanie” wraca do „Nowa”. Osoba, której ktoś przypisał mail, dostaje powiadomienie (nie da się go wyłączyć).
- **Utworzyć zadanie** — „Utwórz zadanie” otwiera formularz wypełniony z karty AI (tytuł, opis, priorytet, termin, osoba); popraw, co trzeba, i zaznacz załączniki, które mają pójść do zadania (pobierane ze skrzynki). Mail dostaje status „Zadanie” i zostaje z nim powiązany („Zobacz zadanie”).
- **Dołączyć do istniejącego zadania** — temat, nadawca i streszczenie trafiają do zadania jako komentarz, a mail się zamyka.
- **Zamknąć** — „Załatwiona” (zrobione) albo „Bez akcji” (nic nie trzeba). „Przywróć do kolejki” cofa zamknięcie: mail wraca do „Nowa”, bez przypisania i bez powiązania z zadaniem.
- **Zmienić wspólnotę** — jeśli AI jej nie rozpoznała albo się pomyliła („Wskaż wspólnotę”).
- **Ponowić analizę** — „Ponów analizę” przy karcie AI: AI czyta maila jeszcze raz i zastępuje poprzednią ocenę (proponowaną osobę, wspólnotę, kolejkę). Przydaje się, gdy AI się pomyliła albo maila oceniła starsza wersja aplikacji; już zapisanego przypisania ani wspólnoty wybranej przez człowieka nie zmienia. Tak samo, gdy analiza się nie udała (po 5 nieudanych próbach mail zostaje z błędem, dopóki ktoś nie ponowi ręcznie).

Pod szczegółami są **komentarze zespołu** do maila (można oznaczyć osobę przez @). Oznaczona osoba oraz osoba, której przypisano mail, dostają powiadomienie. Komentarzy nie ma pod mailami prywatnymi — nikt inny nie mógłby ich otworzyć. Zaczęty, a niedodany komentarz czeka w polu pod tym mailem, gdy otworzysz go ponownie (na tym komputerze, widzisz go tylko Ty).

Treść maila jest przechowywana 90 dni od zamknięcia; potem zostają temat, streszczenie i decyzja (a przy „Pokaż oryginał” pojawia się informacja, że treść usunięto).`,
    },
    {
      id: 'skanowanie',
      tytul: 'Skanowanie wspólnej skrzynki i jej ustawienia',
      pytania: ['Dlaczego nie ma nowych maili?', 'Jak ustawić wspólną skrzynkę?', 'Jak często sprawdzana jest poczta?'],
      tresc: `
Wspólna skrzynka jest czytana przez IMAP **tylko do odczytu** — aplikacja nic w niej nie usuwa ani nie oznacza. Korzysta z tego samego konta pocztowego co wysyłka maili (Mailing), więc najpierw zapisz konto w ustawieniach wysyłki; bez niego Poczta pokazuje komunikat o braku konta. Ustawienia **Poczta przychodząca** (Ustawienia, obok skrzynki do wysyłki): „Skanuj skrzynkę na tym komputerze”, serwer IMAP (puste = serwer z ustawień wysyłki) i port, „Sprawdź połączenie” (pokazuje liczbę wiadomości w INBOX albo błąd — także brak konta).

Skanuje **jeden komputer naraz** (dzierżawa w bazie, odnawiana co kilka minut), nowe maile pobierane są mniej więcej co 2 minuty; reszta komputerów po prostu widzi wynik. Pierwszy skan czyta 7 dni wstecz. Gdy komputery były wyłączone (noc), pierwszy włączony rano nadrabia zaległości — pasek „Nadrabiam skrzynkę: X z Y”. Na komputerze z wyłączonym skanowaniem lista i tak pokazuje to, co zeskanowały inne. „Skanuj teraz” wymusza skan; gdy właśnie skanuje inny komputer, zmiany pojawią się same. Jeśli zespół skanuje inną skrzynkę niż ustawiona na tym komputerze, ten komputer nie skanuje, żeby nie pomieszać wiadomości. Przy liście jest „Ostatni skan” (kiedy, kto, który komputer) i ewentualny ostatni błąd.

Załączniki i oryginały pobierane są ze skrzynki na żądanie („Pobierz”, „Pokaż oryginał”) — same nie trafiają do chmury; do chmury idą tylko pliki, które zaznaczysz przy tworzeniu zadania z maila. Kto nie dostaje propozycji maili od AI: Ustawienia → Administracja → Użytkownicy, kolumna **Poczta** (wyłącz dla osoby, która nie zajmuje się pocztą biura).`,
    },
    {
      id: 'osobiste',
      tytul: 'Skrzynki osobiste (prywatne) i przenoszenie do wspólnej',
      pytania: ['Jak podłączyć swoją skrzynkę?', 'Czy inni widzą moje prywatne maile?', 'Jak przenieść mail do wspólnej skrzynki?'],
      tresc: `
Każdy może dodać własne, **prywatne** skrzynki: Ustawienia → sekcja „Moje skrzynki” → „Dodaj skrzynkę” (nazwa na przełączniku, login — zwykle pełny adres, hasło, serwer IMAP i port, „Sprawdź połączenie”). Hasło zostaje **tylko na tym komputerze** (zaszyfrowane) i nie trafia do chmury, więc na każdym swoim komputerze dodajesz skrzynkę osobno. Login po dodaniu nie podlega zmianie (usuń skrzynkę i dodaj inną). Skrzynkę można wyłączyć na tym komputerze (nie jest wtedy czytana, a jej maile zostają).

Maile osobiste widzisz **tylko Ty** i przełączasz się na nie przełącznikiem „Skrzynka” w Poczcie; w kolejce nie ma „Moje” ani „Przypisane”, a pod mailem nie ma komentarzy zespołu. AI czyta je tak samo (i mówi, czy mail „nadaje się do wspólnej”). Oryginały i załączniki pobierzesz tylko na komputerze, na którym dodano skrzynkę. Mail, który jest i we wspólnej, i w osobistej, AI czyta raz.

„**Przenieś do wspólnej**” udostępnia mail całemu zespołowi (nadawca, temat, treść, analiza AI) i jest **ostateczne** — mail nie wróci do prywatnej skrzynki. Usunięcie skrzynki kasuje z chmury jej maile, których nie przeniesiono do wspólnej (te przeniesione zostają).`,
    },
    {
      id: 'spam-automaty',
      tytul: 'Spam, Kosz i maile automatyczne',
      pytania: [
        'Mail trafił do spamu, jak go przywrócić?',
        'Usunąłem spam, a był tam ważny mail — jak go odzyskać?',
        'Co jest w Koszu w Poczcie i jak długo?',
        'Ważny mail jest w spamie, co zrobić?',
        'Czy „Usuń wszystkie” w spamie kasuje też ważne maile?',
        'Jak ukryć automatyczne maile?',
      ],
      tresc: `
Mail wyciągniesz ze Spamu, gdy go otworzysz i **przypiszesz** osobie albo zrobisz z niego **zadanie** — od razu przechodzi do „Przypisane” albo „Z zadaniem”. Możesz też kliknąć „Ponów analizę”: AI oceni go od nowa i jeśli uzna, że to nie spam, mail sam zmieni kolejkę. Osobnego przycisku do cofania spamu nie ma.

**Usunięty spam** odzyskasz z kafelka **Kosz**: znajdź mail i kliknij „Przywróć, to nie spam” (w wierszu albo w szczegółach). Wraca do „Nowa”, a następne maile od tego nadawcy nie trafią już do Spamu. Kosz trzyma maile **30 dni**, potem kasują się same, na stałe; opróżnić go ręcznie się nie da.

**Spam** to tylko **reklamy, niechciane oferty i oszustwa**. Nigdy nie trafia tam mail od członka zarządu wspólnoty ani od nadawcy, którego sprawę biuro już prowadziło, odpowiedź w korespondencji, mail z adresem albo numerem konta naszej wspólnoty, plik przysłany z prywatnej skrzynki (np. Gmail, WP) ani życzenia. Dlatego pojedyncza reklama może się znaleźć w „Do wiadomości” — to celowe.

Mail, który po prostu niczego nie wymaga (dziękuje, potwierdza, informuje), jest w osobnej kolejce **Do wiadomości**, a nie w Spamie. Mail, którego AI jeszcze nie przeczytało, zostaje w „Do przejrzenia”.

„Usuń wszystkie” w Spamie pyta o potwierdzenie i przenosi do Kosza **tylko spam**, u wszystkich. W samej skrzynce pocztowej aplikacja niczego nie usuwa. Kolejki „Do wiadomości” nie da się opróżnić jednym usunięciem; zaznacz maile i wybierz „Zamknij jako bez akcji”.

**Automatyczne** to maile, które same mówią, że są automatyczne (nagłówki, zwroty, listy mailingowe, „Autoresponder”, „Out of office”, „Undeliverable”) — nie idą do AI i mają osobną kolejkę „Automatyczne”.`,
    },
  ],
};

export const PODPIS: PomocModul = {
  id: 'podpis',
  tytul: 'Podpis kwalifikowany',
  opis: 'Podpisywanie kartą Szafir dowolnych plików PDF (PAdES) i XML (XAdES) jednym PIN-em, z historią.',
  widoki: ['podpis'],
  sekcje: [
    {
      id: 'jak',
      tytul: 'Jak podpisać pliki',
      pytania: ['Jak podpisać PDF kartą?', 'Jak podpisać plik podpisem kwalifikowanym?'],
      tresc: `
Zakładka Podpisywanie: przeciągnij pliki PDF lub XML na pole „Podpisz pliki PDF i XML”. Tabela „Dodane pliki” pokazuje „Gotowy do podpisu” albo „Nie do podpisania” z powodem (już podpisany, PDF z hasłem, XML nie w UTF-8, uszkodzony). Zaznacz pliki → „Podpisz zaznaczone · N” (albo „Podpisz” w wierszu) → PIN raz → „Podpisz N plików” („Przerwij” zatrzymuje po bieżącym). Podpisana kopia leży obok oryginału jako „… (podpisany).pdf/.xml” — oryginał zostaje, nic nie jest nadpisywane. Podpisu PDF nie widać na stronie — sprawdzisz go w panelu podpisów czytnika (np. Adobe Acrobat). Zakładka **Historia**: kto, jakim certyfikatem, które pliki. Wymaga zainstalowanego Szafira 2 i karty w czytniku.`,
    },
    {
      id: 'problemy',
      tytul: 'Podpis nie działa — czytnik, karta, PIN, certyfikat',
      pytania: ['Podpis nie działa', 'Program nie widzi czytnika karty', 'Zły PIN do karty'],
      tresc: `
Stan karty sprawdzisz w Ustawieniach → Podpis kwalifikowany („Sprawdź kartę” / „Sprawdź ponownie”) — widać tam czytniki, kartę, certyfikaty i bibliotekę karty. Ustawienie dotyczy tylko tego komputera.
- **„Nie widzę żadnego czytnika”**: podłącz czytnik z kartą i kliknij „Sprawdź ponownie”.
- **„Czytnik jest, ale nie ma w nim karty”**: włóż kartę i sprawdź ponownie.
- **„Na karcie nie ma certyfikatu, którym można podpisać”** albo certyfikat jest oznaczony „nieważny od …” / „niekwalifikowany”: kartą nie podpiszesz — trzeba odnowić certyfikat u wystawcy.
- **Aplikacja nie widzi karty mimo czytnika**: sprawdź w tej samej sekcji Ustawień pole „Biblioteka karty (PKCS#11)” — zwykle jest „znaleziona obok Szafira”; jeśli nie, wskaż plik biblioteki ręcznie („Wskaż plik biblioteki…”), a „Szukaj obok Szafira” wraca do automatu.
- **PIN**: trafia prosto do karty i nie jest zapisywany ani ponawiany po błędzie. Gdy karta zgłasza wcześniejsze błędne próby, aplikacja ostrzega; przy „Została ostatnia próba” kolejny błąd zablokuje kartę. Zablokowany PIN odblokujesz kodem PUK w programie do zarządzania kartą (Szafir) — aplikacja tego nie zrobi. Przy czytniku z klawiaturą PIN wpisujesz na czytniku po kliknięciu „Podpisz”.`,
    },
  ],
};

export const USTAWIENIA: PomocModul = {
  id: 'ustawienia',
  tytul: 'Ustawienia',
  opis: 'Wygląd i działanie, powiadomienia, foldery, przenoszenie ustawień, aktualizacje, podpis kwalifikowany, połączenie z Claude Desktop, Administracja (hasło).',
  widoki: ['settings'],
  sekcje: [
    {
      id: 'sekcje',
      tytul: 'Sekcje Ustawień',
      pytania: ['Gdzie ustawić folder z wyciągami?', 'Gdzie są ustawienia?', 'Jak zmienić motyw na ciemny?', 'Jak zmienić folder, w którym zapisują się pliki?', 'Jak zmienić język aplikacji?'],
      tresc: `
- **Wygląd i działanie**: tryb ciemny, język, „Zmień kolejność menu”, „Zmień kolejność filtrów” (kafelki Księgowań), „Podpowiedź spotkania w kalendarzu”.
- **Powiadomienia**: przełączniki powiadomień (przypisane do konta).
- **Foldery** (tylko ten komputer): Folder wyjściowy (pliki z konwersji — najlepiej dysk wspólny), folder przeszukiwany przez „Znajdź pliki księgowe”, folder IMPEX (odczyty liczników), folder scalonych wpłat, Folder deklaracji podatkowych.
- **Przenoszenie ustawień**: eksport/import ustawień, które mają sens na innym komputerze.
- **Aktualizacje**: „Sprawdź aktualizacje”, „Pobierz instalator”.
- **Podpis kwalifikowany**: „Sprawdź kartę”, biblioteka karty.
- **Claude** (tylko ten komputer): „Połącz z Claude” — rozmowa z Claude Desktop o danych z FileFunky.
- **Administracja** (na końcu, za hasłem — patrz niżej).`,
    },
    {
      id: 'claude',
      tytul: 'Połączenie z Claude Desktop',
      pytania: [
        'Jak połączyć Claude z FileFunky?',
        'Czy mogę zapytać Claude, co jest do zaksięgowania?',
        'Czy Claude może sam zaksięgować wyciąg albo coś zmienić?',
        'Claude nie widzi FileFunky, co zrobić?',
        'Na Windowsie każe mi wybrać aplikację i nie widzę Claude',
      ],
      tresc: `
Ustawienia → **Claude** → **„Połącz z Claude”**. Na Macu otworzy się Claude Desktop z oknem instalacji rozszerzenia FileFunky — potwierdź je przyciskiem Install. Na Windowsie otworzy się folder Pobrane z plikiem FileFunky.mcpb — przeciągnij go na okno Claude Desktop i kliknij Install. Jeśli przeciąganie nie działa: w Claude Settings → Desktop app → Extensions (w starszej wersji Settings → Extensions) → Advanced settings → Install Extension… i wskaż ten plik. Gdy Windows pyta, jaką aplikacją otworzyć plik .mcpb, zamknij to okno (Claude nie będzie na liście) i przeciągnij plik. Robisz to raz na każdym komputerze. Potem w Claude Desktop pytasz zwyczajnie, np. „co jest gotowe do zaksięgowania?”.

**Czego potrzeba:** aplikacji Claude Desktop (ze strony claude.ai/download) z własnym kontem Claude oraz uruchomionego FileFunky, w którym jesteś zalogowany. Nie działa z telefonu ani z Claude w przeglądarce.

**Claude domyślnie tylko odczytuje.** Żeby mógł konwertować wyciągi, zapisywać decyzje z akceptacji, tworzyć pliki księgowe, oznaczać w DOM, zmieniać kontrahentów i reguły, zaznacz **„Pozwól Claude zmieniać dane”**. Robi to tylko na wyraźne polecenie w rozmowie, a Claude Desktop pyta o zgodę przed zmianą — nie wyłączaj tego pytania. Niepewne transakcje pokazuje i czeka na Twoją decyzję. Pliku do DOM nie wgra: to robisz sam. Lista „Ostatnie zmiany z Claude” jest w tej samej sekcji.

**Akceptacja zaczęta w Claude** jest tylko w tej rozmowie: nie widać jej w Przeglądzie transakcji, a po zamknięciu FileFunky trzeba skonwertować wyciąg od nowa. Zmiany zrobione przez Claude zobaczysz w Księgowaniach po odświeżeniu widoku.

**Claude nie widzi FileFunky?** Sprawdź po kolei: czy FileFunky jest włączone i zalogowane, czy w tej sekcji jest zaznaczone „Połączenie włączone”, czy rozszerzenie FileFunky jest w Claude włączone. Gdy rozszerzenia jeszcze nie ma w Claude, kliknij „Pokaż plik rozszerzenia” i dodaj plik w ustawieniach rozszerzeń Claude.

**Co trafia do Claude:** to, o co pytasz — także nazwy płatników, kwoty i tytuły przelewów — idzie do Claude na Twoim koncie. To osobna rzecz niż Pan Funky i nie zużywa jego limitu.`,
    },
    {
      id: 'administracja',
      tytul: 'Administracja (za hasłem)',
      pytania: ['Jak wejść do Administracji?', 'Nie znam hasła do Administracji', 'Skąd wziąć hasło do ustawień?'],
      tresc: `
Sekcja Administracja otwiera się po wpisaniu hasła („Otwórz”) — hasło zna administrator biura; bez internetu nie da się go sprawdzić. Raz otwarta nie pyta ponownie, dopóki aplikacja działa. W środku: **Model AI** (model używany przez wszystkie funkcje AI), **Model Pana Funky** i **Limit Pana Funky**, **Skrzynka do wysyłki** (SMTP), **Kopia zapasowa** (eksport, przywracanie, folder kopii), **Użytkownicy** (imię i nazwisko dla każdego konta, kolory osób), **Wysyłka e-Deklaracji** (bramka test/produkcja), **Wysyłka do ZUS** (serwer test/produkcja), **Pliki w chmurze**, **Dostępne konwertery** oraz przełącznik „NIE UŻYWAĆ - POMIŃ AKCEPTACJĘ”, którego nie należy ruszać.`,
    },
    {
      id: 'uzytkownicy',
      tytul: 'Użytkownicy, imiona i kolory',
      pytania: ['Jak zmienić swoje imię w aplikacji?', 'Jak zmienić kolor osoby?', 'Jak dodać nowego użytkownika?'],
      tresc: `
Konta zakłada administrator w Supabase — aplikacja ich nie tworzy. W Administracja → Użytkownicy wpisujesz imię i nazwisko każdego konta („Zapisz” w wierszu albo Enter) — wtedy aplikacja używa ich zamiast e-maila (powitanie, kalendarz, zadania). Kolorowe kółko zmienia kolor osoby (widoczny u wszystkich), „×” wraca do koloru automatycznego. Przełącznik **Poczta** mówi, czy AI może proponować tę osobę do maili — wyłącz go dla kogoś, kto nie zajmuje się pocztą biura. Lista jest wspólna i jest w kopii zapasowej.`,
    },
  ],
};

export const CONOWEGO: PomocModul = {
  id: 'conowego',
  tytul: 'Co nowego',
  opis: 'Opis zmian każdej wersji: co doszło, gdzie to kliknąć, czego się spodziewać.',
  widoki: ['conowego'],
  sekcje: [
    {
      id: 'co-nowego',
      tytul: 'Ekran Co nowego',
      pytania: ['Co się zmieniło w nowej wersji?', 'Gdzie jest opis zmian?'],
      tresc: `
Po każdej aktualizacji raz pokazuje się okno z opisem zmian. W menu przy „Co nowego” świeci kropka, dopóki nie przeczytasz opisu bieżącej wersji. Na ekranie „Co nowego” wybierasz wersję z listy po lewej — wcześniejsze wersje nie znikają. Każda zmiana ma ścieżkę kliknięć, kroki i to, czego się spodziewać. Pan Funky zna treść tych opisów i wersję zainstalowanej aplikacji — zapytaj go „co nowego” albo „w której wersji dodano …”.`,
    },
  ],
};

export const ASYSTENT: PomocModul = {
  id: 'asystent',
  tytul: 'Pan Funky (asystent AI w tym czacie)',
  opis: 'Jak działa Pan Funky, asystent AI w aplikacji: co widzi, czego nie robi, prywatność rozmów, limit miesięczny, oceny odpowiedzi.',
  widoki: [],
  sekcje: [
    {
      id: 'co-umie',
      tytul: 'Co umie Pan Funky',
      pytania: ['Co potrafisz?', 'Czy Pan Funky może coś zmienić za mnie?', 'Jakie dane widzi Pan Funky?'],
      tresc: `
Pan Funky, asystent AI w aplikacji (ikona 👾), odpowiada na pytania o FileFunky na podstawie tej bazy wiedzy i — gdy pytanie tego wymaga — sam zagląda do danych aplikacji: kontrahentów, wspólnot (rachunki, reguły lokali), zadań z tablicy Zadania (z komentarzami i załącznikami: zdjęcia i PDF-y ogląda, pliki tekstowe czyta; do 4 załączników naraz, do ok. 3,5 MB każdy), stanu Księgowań (łącznie z tym, kto księguje którą wspólnotę, „niepełnym miesiącem” i treścią otwartych uwag), historii konwersji, bieżącego ekranu (wstrzymane transakcje w Przeglądzie; w Księgowaniach miesiąc, włączone filtry i wspólnoty z listy; na Pulpicie liczniki i lista „Wymaga uwagi” w trybie Moje albo Zespół; otwarte zebranie z wersją i gotowością dokumentów; tablica Zadania z filtrami i kartami; Kalendarz z miesiącem, filtrami i spotkaniami; otwarty pozew z wyliczeniem i tym, co blokuje dokument; lista Adresów z brakami informacji; lista i otwarte Sprawozdanie — zapytaj o „tę listę”, „to zebranie”, „te zadania”, „ten miesiąc”, „ten pozew”), Kalendarza (spotkania, terminy, uczestnicy, status materiałów), Zebrań (wersje i ich status), biblioteki Sprawozdań i Planów gospodarczych, Pozwów sądowych (status sprawy, zadłużenie), listy deklaracji w Podatkach (które są i kto je ostatnio zmieniał — bez kwot i danych pracowników), historii Mailingu, Odczytów i Podpisu, słowników z Ustawień (typy kont, ZGN, typy i miejsca spotkań), opisu zmian w wydaniach („Co nowego”, wraz z numerem zainstalowanej wersji) i własnego zużycia limitu w tym miesiącu. Pod odpowiedzią pisze, co sprawdził. **Nigdy niczego nie zmienia** — nie zapisuje, nie usuwa, nie wysyła; daje linki „Przejdź do …”, a decyzję i kliknięcie zostawia Tobie. Gdy czegoś nie wie, mówi to wprost zamiast zgadywać.`,
    },
    {
      id: 'okno-czatu',
      tytul: 'Okno czatu: otwieranie, zdjęcia, rozmowy',
      pytania: ['Jak dołączyć zdjęcie do pytania?', 'Jak ukryć ikonę Pana Funky?', 'Zniknęła ikona Pana Funky, jak ją przywrócić?', 'Gdzie są moje wcześniejsze rozmowy?'],
      tresc: `
Otwierasz go pozycją „Pan Funky” na samej górze menu bocznego (wyróżnioną kolorowym tłem) albo ikoną 👾 w prawym dolnym rogu; to pływające okno czatu, które nie przerywa pracy (Esc albo krzyżyk je chowa, rozmowa zostaje). Ikonę w rogu ukryjesz małym krzyżykiem, który pojawia się na niej po najechaniu, albo przyciskiem z przekreślonym okiem u góry okna — Pan Funky zostaje wtedy w menu bocznym; ten sam przycisk (teraz z okiem) przywraca ikonę. Obok jest ikona Czatu ze współpracownikami, którą ukrywa się osobno. Wybór jest zapamiętany na tym komputerze. Przycisk z czterema narożnikami obok („Powiększ okno czatu”) robi z okna duży panel na prawie całą wysokość ekranu — wygodny przy długich odpowiedziach i zrzutach ekranu; ten sam przycisk („Pomniejsz okno czatu”) przywraca zwykły rozmiar, wybór też jest zapamiętany na tym komputerze. Pusty czat podpowiada przykładowe pytania z różnych modułów aplikacji; „Inne pomysły” losuje nowe. W oknie błędu też jest przycisk „Zapytaj Pana Funky” — wpisuje do panelu pytanie z treścią komunikatu (Pan Funky ma katalog komunikatów aplikacji). Na karcie transakcji w Przeglądzie jest przycisk „Zapytaj Pana Funky” — wpisuje do panelu pytanie o tę transakcję, które możesz uzupełnić i wysłać; Pan Funky widzi wtedy cały ekran Przeglądu (transakcje, powody wstrzymania, Twoje decyzje).

**Zdjęcia**: do pytania możesz dołączyć do 4 zdjęć — np. zrzut ekranu z miejsca, w którym coś się nie zgadza. Kliknij ikonę obrazka obok pola pytania, wklej zrzut ekranu (Ctrl+V / Cmd+V) albo przeciągnij plik do okna. Miniatury zdjęć zostają w wysłanym pytaniu: klik w miniaturę otwiera zdjęcie na cały ekran (kółko myszy powiększa, ← → przełącza między zdjęciami z tego pytania, Esc albo klik obok zamyka). Miniatury widać do zamknięcia aplikacji — po ponownym otwarciu rozmowy z listy zostaje tylko adnotacja, bo zdjęcia nie są zapisywane. Pan Funky widzi zdjęcie tylko w tej jednej wiadomości (zdjęć nie zapisuje w rozmowie, zostaje tylko adnotacja), więc w kolejnych pytaniach odwołuje się do swojej odpowiedzi — dołącz zdjęcie ponownie, gdy trzeba. Zdjęcia idą do AI tak samo jak tekst pytania, więc nie dołączaj niczego, czego nie powinno się wysyłać poza biuro. Pan Funky wpisy z tablicy Zadania też czyta (tytuł, opis, termin, osoba, komentarze) — zapytaj np. o zadanie po jego tytule.

W panelu: Enter wysyła, Shift+Enter robi nową linię, kwadrat „Zatrzymaj odpowiedź” przerywa pisanie. Ikona zegara u góry to „Twoje rozmowy” (wcześniejsze rozmowy, kosz do usuwania), a wyróżniony biały przycisk „Nowa rozmowa” obok zaczyna rozmowę od nowa (poprzednia zostaje w „Twoich rozmowach”). Gdy wpisujesz pytanie, nad polem pojawia się „Z pomocy — bez AI”: pasujące fragmenty tej bazy wiedzy, które rozwijasz kliknięciem. To wyszukiwanie nie kosztuje nic i działa też po wyczerpaniu limitu.`,
    },
    {
      id: 'prywatnosc',
      tytul: 'Historia rozmów i prywatność',
      pytania: ['Kto widzi moje rozmowy z Panem Funky?', 'Jak usunąć rozmowę?', 'Czy szef widzi, o co pytam?', 'Jak zdjąć odpowiedź z listy „Do poprawy”?'],
      tresc: `
Rozmowy zapisują się na Twoim koncie — widzisz je tylko Ty i tylko Ty możesz je usunąć (kosz przy rozmowie). Są w kopii zapasowej i nie kasują się same. Administrator widzi wyłącznie odpowiedzi ocenione 👎 i te, na które Pan Funky nie znał odpowiedzi (z nazwą konta) — żeby poprawiać bazę wiedzy. Są na liście „Do poprawy” w Ustawienia → Administracja → karta „Pan Funky”; klik w pozycję otwiera okno z całym pytaniem, komentarzem i odpowiedzią. Załatwioną pozycję administrator zdejmuje z listy przyciskiem „Poprawione” (w wierszu albo w oknie); „Pokaż poprawione” pod listą pokazuje ostatnie 50 zdjętych — z datą i osobą w oknie — a „Przywróć” wkłada odpowiedź z powrotem. Ponowna ocena 👎 też przywraca ją na listę. Oceniaj odpowiedzi 👍/👎; przy 👎 możesz dopisać, co było źle.`,
    },
    {
      id: 'limit',
      tytul: 'Limit miesięczny',
      pytania: ['Ile kosztuje Pan Funky?', 'Skończył się limit Pana Funky', 'Jak zwiększyć limit?'],
      tresc: `
Pan Funky ma wspólny dla całego biura miesięczny limit kosztów (domyślnie 20 USD), ustawiany w Ustawienia → Administracja → karta „Pan Funky” → „Limit Pana Funky”. Tam też „Model Pana Funky” (Haiku 5.5 — domyślny, tani; Sonnet 5.5 — lepszy przy trudnych pytaniach, ok. 20× droższy), wspólny dla wszystkich komputerów i niezależny od „Model AI” używanego przy konwersji. Limit liczy się od pierwszego dnia miesiąca. Gdy się skończy, Pan Funky mówi o tym i do końca miesiąca działa tylko wyszukiwanie w pomocy. Jedno pytanie może kosztować najwyżej 1 USD (albo tyle, ile zostało z limitu) — dłuższe sprawdzanie Pan Funky przerywa z prośbą o węższe pytanie. Usunięcie rozmów ani przywrócenie kopii zapasowej nie przywraca limitu. Administrator widzi zużycie w bieżącym miesiącu, także z podziałem na osoby.`,
    },
  ],
};
