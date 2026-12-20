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
      tresc: `
1. „Nowy pozew” → „Wierzyciel — wspólnota” (dane z Adresów: nazwa, adres, NIP, REGON) i „Dłużnik” (imię i nazwisko, numer lokalu).
2. „Wydruki konta lokalu (XLS)” — przeciągnij wydruki konta (jeden na rok; rok z nazwy pliku, inaczej aplikacja poprosi o wpisanie).
3. „Wpłaty miesiąc po miesiącu” → „Sprawdź w Księgowaniach”: aplikacja znajduje przelewy lokalu w zaksięgowanych wyciągach i po tytułach rozpoznaje miesiąc (np. „czynsz za luty”). „Zaliczyć na” zmienisz ręcznie; filtr „Do sprawdzenia”. Bez tytułu wpłata idzie na najstarszą zaległość. Tytuły znane są tylko dla miesięcy, których wyciąg zaksięgowano w aplikacji. Plik księgowy konwersji aplikacja czyta z dysku, a gdy go na tym komputerze nie ma, bierze jego kopię z chmury (więc widzi też wyciągi skonwertowane przez kolegów — o ile tamten komputer zdążył plik wysłać); miesiące, których nie dało się odczytać, są wymienione w żółtym komunikacie i wpłatę wybierasz w nich ręcznie.
   Tabela miesięcy zajmuje całe okno, a pasek narzędzi i nagłówek tabeli zostają na wierzchu przy przewijaniu. Każda wpłata jest w wierszu swojego miesiąca: z lewej na co ją zaliczono, a po kropce data i tytuł przelewu (przy kilku wpłatach w miesiącu — też jej kwota). Zielony znaczek „w Księgowaniach” przy miesiącu znaczy, że przelew tej wpłaty znaleziono w zaksięgowanym wyciągu (najedź, żeby przeczytać podpowiedź); przelewy tylko do wglądu są pod miesiącem.
4. „Różnice w saldzie” — każdą rozstrzygnij: „Zaksięgowane odsetki (pomiń)” albo „Inna należność” z nazwą i datą. Do tego czasu dokumentu nie pobierzesz (sekcja „Rozliczenie” mówi, co blokuje).
5. „Utwórz pozew” (potem „Zapisz”), „Pobierz DOCX” albo „Pobierz PDF”: należność główna, odsetki ustawowe za opóźnienie na wybrany dzień, okresy zaległości, użyte stawki.

Stawki odsetek pobierają się same z NBP (stopa referencyjna + 5,5 p.p.); gdy NBP nie odpowiada, decydujesz, czy użyć stawek zapisanych w programie (dokument to odnotuje). Status sprawy: W przygotowaniu, Wysłane, Uzupełnienie, Nakaz, Spłacone (zapis od razu, z datą i osobą). „Duplikuj” kopiuje wpis bez danych sprawy. Dokument drukuje zapisane wyliczenie — po zmianach najpierw „Zapisz”.`,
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
      tresc: `
Zakładka Podpisywanie: przeciągnij pliki PDF lub XML na pole „Podpisz pliki PDF i XML”. Tabela „Dodane pliki” pokazuje „Gotowy do podpisu” albo „Nie do podpisania” z powodem (już podpisany, PDF z hasłem, XML nie w UTF-8, uszkodzony). Zaznacz pliki → „Podpisz zaznaczone · N” (albo „Podpisz” w wierszu) → PIN raz → „Podpisz N plików” („Przerwij” zatrzymuje po bieżącym). Podpisana kopia leży obok oryginału jako „… (podpisany).pdf/.xml” — oryginał zostaje, nic nie jest nadpisywane. Podpisu PDF nie widać na stronie — sprawdzisz go w panelu podpisów czytnika (np. Adobe Acrobat). Zakładka **Historia**: kto, jakim certyfikatem, które pliki. Wymaga zainstalowanego Szafira 2 i karty w czytniku.`,
    },
    {
      id: 'problemy',
      tytul: 'Podpis nie działa — czytnik, karta, PIN, certyfikat',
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
  opis: 'Wygląd i działanie, powiadomienia, foldery, przenoszenie ustawień, aktualizacje, podpis kwalifikowany, Administracja (hasło).',
  widoki: ['settings'],
  sekcje: [
    {
      id: 'sekcje',
      tytul: 'Sekcje Ustawień',
      tresc: `
- **Wygląd i działanie**: tryb ciemny, język, „Zmień kolejność menu”, „Zmień kolejność filtrów” (kafelki Pulpitu), „Podpowiedź spotkania w kalendarzu”.
- **Powiadomienia**: przełączniki powiadomień (przypisane do konta).
- **Foldery** (tylko ten komputer): Folder wyjściowy (pliki z konwersji — najlepiej dysk wspólny), folder przeszukiwany przez „Znajdź pliki księgowe”, folder IMPEX (odczyty liczników), folder scalonych wpłat, Folder deklaracji podatkowych.
- **Przenoszenie ustawień**: eksport/import ustawień, które mają sens na innym komputerze.
- **Aktualizacje**: „Sprawdź aktualizacje”, „Pobierz instalator”.
- **Podpis kwalifikowany**: „Sprawdź kartę”, biblioteka karty.
- **Administracja** (na końcu, za hasłem — patrz niżej).`,
    },
    {
      id: 'administracja',
      tytul: 'Administracja (za hasłem)',
      tresc: `
Sekcja Administracja otwiera się po wpisaniu hasła („Otwórz”) — hasło zna administrator biura; bez internetu nie da się go sprawdzić. Raz otwarta nie pyta ponownie, dopóki aplikacja działa. W środku: **Model AI** (model używany przez wszystkie funkcje AI), **Model Pana Funky** i **Limit Pana Funky**, **Skrzynka do wysyłki** (SMTP), **Kopia zapasowa** (eksport, przywracanie, folder kopii), **Użytkownicy** (imię i nazwisko dla każdego konta, kolory osób), **Wysyłka e-Deklaracji** (bramka test/produkcja), **Wysyłka do ZUS** (serwer test/produkcja), **Pliki w chmurze**, **Dostępne konwertery** oraz przełącznik „NIE UŻYWAĆ — POMIŃ AKCEPTACJĘ”, którego nie należy ruszać.`,
    },
    {
      id: 'uzytkownicy',
      tytul: 'Użytkownicy, imiona i kolory',
      tresc: `
Konta zakłada administrator w Supabase — aplikacja ich nie tworzy. W Administracja → Użytkownicy wpisujesz imię i nazwisko każdego konta („Zapisz” w wierszu albo Enter) — wtedy aplikacja używa ich zamiast e-maila (powitanie, kalendarz, zadania). Kolorowe kółko zmienia kolor osoby (widoczny u wszystkich), „×” wraca do koloru automatycznego. Lista jest wspólna i jest w kopii zapasowej.`,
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
      tresc: `
Pan Funky, asystent AI w aplikacji (ikona 👾), odpowiada na pytania o FileFunky na podstawie tej bazy wiedzy i — gdy pytanie tego wymaga — sam zagląda do danych aplikacji: kontrahentów, wspólnot (rachunki, reguły lokali), zadań z tablicy Zadania (z komentarzami i załącznikami: zdjęcia i PDF-y ogląda, pliki tekstowe czyta; do 4 załączników naraz, do ok. 3,5 MB każdy), stanu Pulpitu (łącznie z tym, kto księguje którą wspólnotę, „niepełnym miesiącem” i treścią otwartych uwag), historii konwersji, bieżącego ekranu (wstrzymane transakcje w Przeglądzie; na Pulpicie miesiąc, włączone filtry i wspólnoty z listy; otwarte zebranie z wersją i gotowością dokumentów; tablica Zadania z filtrami i kartami; Kalendarz z miesiącem, filtrami i spotkaniami; otwarty pozew z wyliczeniem i tym, co blokuje dokument; lista Adresów z brakami informacji; lista i otwarte Sprawozdanie — zapytaj o „tę listę”, „to zebranie”, „te zadania”, „ten miesiąc”, „ten pozew”), Kalendarza (spotkania, terminy, uczestnicy, status materiałów), Zebrań (wersje i ich status), biblioteki Sprawozdań i Planów gospodarczych, Pozwów sądowych (status sprawy, zadłużenie), listy deklaracji w Podatkach (które są i kto je ostatnio zmieniał — bez kwot i danych pracowników), historii Mailingu, Odczytów i Podpisu, słowników z Ustawień (typy kont, ZGN, typy i miejsca spotkań), opisu zmian w wydaniach („Co nowego”, wraz z numerem zainstalowanej wersji) i własnego zużycia limitu w tym miesiącu. Pod odpowiedzią pisze, co sprawdził. **Nigdy niczego nie zmienia** — nie zapisuje, nie usuwa, nie wysyła; daje linki „Przejdź do …”, a decyzję i kliknięcie zostawia Tobie. Gdy czegoś nie wie, mówi to wprost zamiast zgadywać.

Otwierasz go pozycją „Pan Funky” na samej górze menu bocznego (wyróżnioną kolorowym tłem) albo ikoną 👾 w prawym dolnym rogu; to pływające okno czatu, które nie przerywa pracy (Esc albo krzyżyk je chowa, rozmowa zostaje). Ikonę w rogu możesz ukryć przyciskiem z przekreślonym okiem u góry okna — Pan Funky zostaje wtedy w menu bocznym; ten sam przycisk (teraz z okiem) przywraca ikonę. Wybór jest zapamiętany na tym komputerze. Pusty czat podpowiada przykładowe pytania z różnych modułów aplikacji; „Inne pomysły” losuje nowe. W oknie błędu też jest przycisk „Zapytaj Pana Funky” — wpisuje do panelu pytanie z treścią komunikatu (Pan Funky ma katalog komunikatów aplikacji). Na karcie transakcji w Przeglądzie jest przycisk „Zapytaj Pana Funky” — wpisuje do panelu pytanie o tę transakcję, które możesz uzupełnić i wysłać; Pan Funky widzi wtedy cały ekran Przeglądu (transakcje, powody wstrzymania, Twoje decyzje).

**Zdjęcia**: do pytania możesz dołączyć do 4 zdjęć — np. zrzut ekranu z miejsca, w którym coś się nie zgadza. Kliknij ikonę obrazka obok pola pytania, wklej zrzut ekranu (Ctrl+V / Cmd+V) albo przeciągnij plik do okna. Pan Funky widzi zdjęcie tylko w tej jednej wiadomości (zdjęć nie zapisuje w rozmowie, zostaje tylko adnotacja), więc w kolejnych pytaniach odwołuje się do swojej odpowiedzi — dołącz zdjęcie ponownie, gdy trzeba. Zdjęcia idą do AI tak samo jak tekst pytania, więc nie dołączaj niczego, czego nie powinno się wysyłać poza biuro. Pan Funky wpisy z tablicy Zadania też czyta (tytuł, opis, termin, osoba, komentarze) — zapytaj np. o zadanie po jego tytule.

W panelu: Enter wysyła, Shift+Enter robi nową linię, kwadrat „Zatrzymaj odpowiedź” przerywa pisanie. Ikona zegara u góry to „Twoje rozmowy” (wcześniejsze rozmowy, kosz do usuwania), plus to „Nowa rozmowa”. Gdy wpisujesz pytanie, nad polem pojawia się „Z pomocy — bez AI”: pasujące fragmenty tej bazy wiedzy, które rozwijasz kliknięciem. To wyszukiwanie nie kosztuje nic i działa też po wyczerpaniu limitu.`,
    },
    {
      id: 'prywatnosc',
      tytul: 'Historia rozmów i prywatność',
      tresc: `
Rozmowy zapisują się na Twoim koncie — widzisz je tylko Ty i tylko Ty możesz je usunąć (kosz przy rozmowie). Są w kopii zapasowej i nie kasują się same. Administrator widzi wyłącznie odpowiedzi ocenione 👎 i te, na które Pan Funky nie znał odpowiedzi (z nazwą konta) — żeby poprawiać bazę wiedzy. Oceniaj odpowiedzi 👍/👎; przy 👎 możesz dopisać, co było źle.`,
    },
    {
      id: 'limit',
      tytul: 'Limit miesięczny',
      tresc: `
Pan Funky ma wspólny dla całego biura miesięczny limit kosztów (domyślnie 20 USD), ustawiany w Ustawienia → Administracja → karta „Pan Funky” → „Limit Pana Funky”. Tam też „Model Pana Funky” (Haiku 5.5 — domyślny, tani; Sonnet 5.5 — lepszy przy trudnych pytaniach, ok. 20× droższy), wspólny dla wszystkich komputerów i niezależny od „Model AI” używanego przy konwersji. Limit liczy się od pierwszego dnia miesiąca. Gdy się skończy, Pan Funky mówi o tym i do końca miesiąca działa tylko wyszukiwanie w pomocy. Jedno pytanie może kosztować najwyżej 1 USD (albo tyle, ile zostało z limitu) — dłuższe sprawdzanie Pan Funky przerywa z prośbą o węższe pytanie. Usunięcie rozmów ani przywrócenie kopii zapasowej nie przywraca limitu. Administrator widzi zużycie w bieżącym miesiącu, także z podziałem na osoby.`,
    },
  ],
};
