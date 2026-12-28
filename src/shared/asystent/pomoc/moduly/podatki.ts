import type { PomocModul } from '../index';

export const PODATKI: PomocModul = {
  id: 'podatki',
  tytul: 'Podatki (DN-1, CIT-8, PIT, ZUS)',
  opis: 'Deklaracje wspólnot: podatek od nieruchomości DN-1, CIT-8 ze sprawozdania, PIT-11/PIT-4R, rozliczenia ZUS; podpis kartą i wysyłka.',
  widoki: ['podatki'],
  sekcje: [
    {
      id: 'wspolne',
      tytul: 'Wspólne zasady modułu Podatki',
      pytania: ['Jak wysłać deklarację do urzędu?', 'Jak zrobić korektę deklaracji?', 'Skąd wziąć UPO?'],
      tresc: `
Zakładki: **Nieruchomości** (DN-1), **CIT**, **PIT**, **ZUS**. Dane wspólnoty (NIP, nazwa, siedziba, urząd skarbowy) pochodzą z Adresy → „Dane identyfikacyjne (podatkowe)”. Pliki trafiają do „Folderu deklaracji podatkowych” (Ustawienia → Foldery), do podfolderu roku („DN-1 2027”, „CIT-8 2026”, „PIT 2026”, „ZUS 2026”); bez folderu — do Pobranych. Lista ma zaznaczanie (Shift+klik zakres) i pasek akcji na dole. Wspólnoty z Adresów bez dokumentu są w części „Poza listą” (przycisk „Dodaj”). Rok w nagłówku to rok podatkowy. Wyjście z niezapisanej deklaracji pyta o zapis.

**Podpis kartą Szafir**: Szafir 2 musi być zainstalowany; kartę sprawdzisz w Ustawienia → „Podpis kwalifikowany” → „Sprawdź kartę” („Wskaż plik biblioteki…”, gdy sterownika nie znaleziono). Jednym PIN-em podpisujesz wiele dokumentów; PIN nie jest zapisywany, a po błędnym aplikacja nie próbuje ponownie (żeby nie zablokować karty). Dokumenty z brakami są pomijane przed użyciem karty.`,
    },
    {
      id: 'dn1',
      tytul: 'Nieruchomości — DN-1',
      pytania: ['Jak zrobić DN-1?', 'Jak złożyć deklarację na podatek od nieruchomości?'],
      tresc: `
Każda wspólnota z Adresów ma deklarację DN-1 na rok (bez niej — „Brak informacji”; klik otwiera nową). Start: „Importuj z Excela” (tabela biura z numerami pól DN-1 w pierwszym wierszu) albo „Przenieś z <poprzedni rok>”. Stawki z uchwały wpisujesz raz na rok w „Stawki na <rok>” → „Zapisz stawki”. Kwoty liczą się z powierzchni działek („Wyliczenie podatku”). „Pobierz PDF” daje PDF na wzorze DN-1 z załącznikami ZDN-1; „Pobierz i podpisz” — podpisany PDF. „Zaksięguj w DOM” pojawia się po pobraniu PDF. Filtr „Status deklaracji”. Obsługiwane są grunty (D.1, ZDN-1); budynki, budowle i ZDN-2 uzupełnia się poza aplikacją.`,
    },
    {
      id: 'cit',
      tytul: 'CIT — CIT-8 i CIT-8/O',
      pytania: ['CIT do urzędu', 'Jak zrobić CIT-8 dla wspólnoty?'],
      tresc: `
CIT-8 liczy się ze **sprawozdania finansowego** z modułu Sprawozdania. „Podepnij sprawozdania z biblioteki” dla roku tworzy zeznania wszystkim wspólnotom (pojedynczo: „Utwórz z <rok>”). Każda pozycja sprawozdania jest przychodem/kosztem opodatkowanym albo zwolnionym według **słownika pozycji CIT** („Słownik pozycji CIT”: Reguły, Przychody bez reguły, Koszty bez reguły, Bez trafień, Sprawdzenie AI). Nieznane pozycje: „Dopasuj AI” → „Zatwierdź propozycje AI” (AI tylko proponuje — do zatwierdzenia PDF i XML są zablokowane). „Zapisz regułę w słowniku” zapamiętuje przypisanie dla wszystkich zeznań. Koszty wspólne dzielą się proporcją przychodów; dochód zwolniony daje załącznik CIT-8/O. Sprawozdanie musi obejmować cały rok — niepełny okres wymaga „Akceptuj niepełny okres” (zeznanie orientacyjne). Wzór CIT-8 (34) potwierdzony dla 2025.

Wysyłka: „Podpisz kartą” z zaznaczonym „Wyślij do e-Deklaracji” — XML idzie do bramki, UPO aplikacja sprawdza sama co 30 s („Sprawdź UPO” od razu, „Pobierz UPO”). Domyślnie bramka **testowa**; produkcję włącza się w Ustawienia → Administracja → „Wysyłka e-Deklaracji” (wymaga pełnomocnictwa UPL-1 od każdej wspólnoty). Wysyłka bez odpowiedzi („Bez odpowiedzi — niepewna”) blokuje kolejną, dopóki nie wybierzesz „Dotarła” / „Nie dotarła — pozwól wysłać ponownie” / „Przestań czekać”. Zmiany po złożeniu — korekta.`,
    },
    {
      id: 'pit',
      tytul: 'PIT — PIT-11 i PIT-4R',
      pytania: ['Jak zrobić PIT-11?', 'Jak wysłać PIT-4R?'],
      tresc: `
Dla wspólnoty i roku: lista osób (zarząd, dozorcy, zarządca) z kwotami oraz PIT-4R. Start: „Importuj XML” (folder z PIT-11 i PIT-4R z e-Deklaracji) albo „Przenieś z <rok>” (osoby i kwoty z poprzedniego roku, bez oznaczeń „złożone”). Kwoty wpisujesz na ekranie albo przez „Szablon Excel” → „Wczytaj Excel”. Pod polami widać zeszłoroczne kwoty. Koszty zlecenia liczą się wg 20% z limitem; zaliczka zarządcy (art. 13) sama. **PIT-4R**: tabela miesięcy, „Wstaw sumy z PIT-11 do miesiąca”, ramka „Zgodność z PIT-11”. Składki z zakładki ZUS podpowiadają się przy poz. 95 i 122 („Wstaw z ZUS”).

Aplikacja blokuje dokument z błędem (zły PESEL, brak adresu, zły urząd; PIT-11 wymaga PESEL-u albo NIP-u). „Podpisz” podpisuje XML (XAdES) i opcjonalnie PDF; z „Wyślij do e-Deklaracji” idzie do bramki z UPO jak CIT (pełnomocnictwo UPL-1). Bez wysyłki: wczytaj podpisany XML w e-Deklaracjach i „Oznacz jako złożone” z numerem referencyjnym. Korekta: cel „Korekta” + uzasadnienie (ORD-ZU). Wzory PIT-11 (29) i PIT-4R (13) potwierdzone dla 2024–2025.`,
    },
    {
      id: 'zus',
      tytul: 'ZUS — rozliczenia DRA/RCA/RSA i zgłoszenia',
      pytania: ['Jak rozliczyć ZUS?', 'Jak zgłosić pracownika do ZUS?', 'Jak wysłać DRA?'],
      tresc: `
Rejestr płatników (wspólnoty) i ubezpieczonych. Start: „Importuj KEDU z Płatnika” (eksport zgłoszeń ZUA/ZZA/ZWUA, ZCNA i ostatnich DRA z RCA) — nic nie jest nadpisywane, wątpliwości czekają w „Do przeglądu po imporcie”.

Miesiąc: strzałki „Poprzedni / Następny miesiąc” → „Przygotuj miesiąc” (DRA + RCA z podstawami z poprzedniego miesiąca). „Otwórz” przy wspólnocie → popraw podstawy, chorobowe; zwolnienia i urlopy bezpłatne w „RSA — przerwy i świadczenia” → „Zapisz”. Składki liczą się same, widać „Do zapłaty” (co do grosza, bez zaokrąglania do złotych) i termin. Nowa osoba: „Dodaj osobę” / „Dodaj z innej wspólnoty…”, umowa: „Umowa zlecenia (0411)”, „Umowa o pracę (0110)”, „Zlecenie — tylko zdrowotne (ZZA)”; początek = ZUA/ZZA, ostatni dzień = ZWUA; rodzina w „Członkowie rodziny (ZCNA)”. Stan dokumentów: Braki, Uwagi, Gotowe, Nieprzygotowane, Wysłane. Wysłane zmieniasz „Korektą”.

Wysyłka: „Pobierz KEDU” (do Płatnika/ePłatnika, potem „Oznacz jako wysłane”) albo **„Podpisz i wyślij do ZUS”** prosto z aplikacji (jeden PIN, osobna przesyłka na dokument, potwierdzenia pobierane same, „Sprawdź potwierdzenia”). Domyślnie serwer **testowy** — produkcja w Ustawienia → Administracja → „Wysyłka do ZUS”. Podpisujący musi być płatnikiem albo mieć ZUS-PEL od każdej wspólnoty. Przesyłka bez odpowiedzi blokuje ponowne wysłanie do rozstrzygnięcia („Dotarła”, „Nie dotarła”, „Przestań czekać”). Dokumentu, który ZUS już przyjął, nie da się wysłać drugi raz (zmianę wysyła się korektą), a płatnika z przyjętymi wysyłkami (UPO) nie da się usunąć. Fundusz Pracy i FGŚP nie są naliczane za osoby po 55 (kobiety) / 60 (mężczyźni) i z zaznaczonym „Zwolniony z FP”; próg płacy minimalnej dla FP przy zatrudnieniu od połowy miesiąca liczony jest proporcjonalnie do dni ubezpieczenia. Stopę składki wypadkowej sprawdź co roku od kwietnia.`,
    },
  ],
};
