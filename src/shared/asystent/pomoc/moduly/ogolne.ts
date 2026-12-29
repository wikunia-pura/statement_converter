import type { PomocModul } from '../index';

export const OGOLNE: PomocModul = {
  id: 'ogolne',
  tytul: 'FileFunky — jak działa aplikacja',
  opis: 'Menu, nawigacja, wspólna baza, logowanie, powiadomienia, praca w tle, błędy, aktualizacje, kopie zapasowe.',
  widoki: [],
  sekcje: [
    {
      id: 'czym-jest',
      tytul: 'Czym jest FileFunky',
      pytania: ['Co to jest FileFunky?', 'Do czego służy ta aplikacja?', 'Czy inni widzą to, co wpisuję?'],
      tresc: `
FileFunky to aplikacja biura zarządzającego wspólnotami mieszkaniowymi. Zamienia wyciągi bankowe (8 banków) na pliki księgowe do systemu DOM, pilnuje w Księgowaniach, co w danym miesiącu jest już zaksięgowane, a do tego prowadzi kalendarz spotkań, zebrania (zawiadomienia, sprawozdania, plany gospodarcze, uchwały), mailing do jednostek ZGN, podatki (DN-1, CIT-8, PIT, ZUS), pozwy sądowe, przeglądy techniczne wspólnot (np. kominiarskie) i inne konwersje (zaliczki, noty, odczyty liczników, scalanie wpłat, homebanking).

Wszyscy w biurze pracują na **jednej wspólnej bazie w chmurze** (Supabase): adresy, kontrahenci, banki, historia konwersji, stan Księgowań, kalendarz, zadania, zebrania, podatki i przeglądy są widoczne dla każdego zalogowanego. Zmiany innych osób pojawiają się najpóźniej po minucie albo po kliknięciu odświeżania. Ustawienia folderów, skrzynki pocztowej i karty do podpisu są natomiast **lokalne** — każdy komputer ustawia je sam.`,
    },
    {
      id: 'menu',
      tytul: 'Menu boczne i nawigacja',
      pytania: ['Jak ustawić kolejność menu?', 'Zniknęła mi pozycja z menu, jak ją przywrócić?', 'Jak wrócić do poprzedniego ekranu?'],
      tresc: `
Domyślny układ menu (grupy rozdzielone liniami): Pan Funky (asystent, wyróżniony kolorowym tłem), Czat (rozmowy ze współpracownikami); Pulpit, Zadania, Kalendarz; Zebrania, Sprawozdania, Plany gospodarcze, Podatki, Pozwy sądowe, Przeglądy; Księgowania, Podsumowanie zaliczek, Noty Świadczenia, Scalanie wpłat, Homebanking, Odczyty liczników, Mailing, Podpis kwalifikowany; Adresy, Kontrahenci, Banki; Co nowego, Ustawienia.

- **Kolejność menu** zmienisz w Ustawienia → Wygląd i działanie → „Zmień kolejność menu”: przeciągasz pozycje, „Dodaj separator” dodaje linię, ikona oka ukrywa pozycję (Ustawień nie da się ukryć), „Przywróć domyślną” wraca do układu fabrycznego.
- **Wstecz / do przodu**: dwie strzałki nad menu, Alt+← / Alt+→ albo boczne przyciski myszy. Historia pamięta też zakładkę i otwarty rekord (np. zebranie), do 50 miejsc, do zamknięcia aplikacji.
- Przycisk z trzema kreskami zwija menu do samych ikon.
- Kliknięcie logo FF w lewym górnym rogu otwiera Pulpit.
- Pod logo jest powitanie z imieniem (z Ustawienia → Administracja → Użytkownicy), obok ikona czatu (nowe wiadomości z Czatu) i dzwonek z pozostałymi powiadomieniami.`,
    },
    {
      id: 'logowanie',
      tytul: 'Logowanie i wygasła sesja',
      pytania: ['Nie mogę się zalogować', 'Wyrzuciło mnie i każe się logować od nowa', 'Zapomniałam hasła', 'Jak się wylogować?'],
      tresc: `
Logujesz się e-mailem i hasłem konta założonego przez administratora w Supabase (aplikacja sama kont nie tworzy). Gdy sesja wygaśnie, aplikacja wraca na ekran logowania z żółtą ramką „Sesja wygasła…” — wystarczy zalogować się ponownie; przerwana konwersja niczego nie zapisała, wrzuć plik jeszcze raz. Jeśli komunikat wraca zaraz po zalogowaniu, sprawdź datę i godzinę na komputerze. Po wybudzeniu komputera sesja odświeża się sama, gdy wróci sieć.

**Wylogowanie:** przycisk „Wyloguj” jest na samym dole menu bocznego (po najechaniu widać, kto jest zalogowany). **Zapomniane lub zmieniane hasło:** aplikacja nie ma własnej zmiany ani przypominania hasła — konta prowadzi administrator biura w Supabase, więc to jego trzeba poprosić o nowe hasło.`,
    },
    {
      id: 'w-tle',
      tytul: 'Praca w tle, autostart i zamykanie',
      pytania: ['Jak całkiem zamknąć aplikację?', 'Zamknęłam okno, a program dalej działa', 'Dlaczego aplikacja włącza się sama z komputerem?'],
      tresc: `
Zamknięcie okna (X) nie wyłącza aplikacji — chowa się przy zegarze (Windows) albo na pasku menu (macOS) i dalej wysyła powiadomienia. Aplikacja uruchamia się razem z komputerem. Żeby naprawdę ją zamknąć: prawy przycisk na ikonie FileFunky → „Zamknij FileFunky” (robi wtedy kopię zapasową). Autostart wyłączysz w systemowej liście programów startowych, ale przy następnym ręcznym uruchomieniu aplikacja włączy go z powrotem.`,
    },
    {
      id: 'powiadomienia',
      tytul: 'Powiadomienia i dzwonek',
      pytania: ['Jak wyłączyć powiadomienia?', 'Nie dostaję powiadomień', 'Gdzie są stare powiadomienia?'],
      tresc: `
Powiadomienia systemowe dostajesz m.in. gdy ktoś przypisze Ci zadanie, zmieni Twoje zadanie, minie jego termin, napisze do Ciebie na Czacie albo oznaczy Cię tam @, oznaczy Cię w komentarzu, w notatce w Księgowaniach, gdy zmieni się stan materiałów spotkania albo termin spotkania. Kliknięcie powiadomienia otwiera właściwe miejsce. Własne działania nigdy Cię nie powiadamiają.

- Lista ostatnich 100 powiadomień jest pod **dzwonkiem** obok powitania w menu („Oznacz wszystkie jako przeczytane”, „Usuń wszystkie”). Nowe wiadomości z Czatu są osobno, pod ikoną czatu zaraz obok dzwonka.
- Które powiadomienia chcesz dostawać, ustawisz w Ustawienia → Powiadomienia (ustawienie jest przypisane do konta, nie komputera). Powiadomienia z Księgowań (priorytet, notatka w priorytecie, uwaga) są domyślnie wyłączone.
- Na macOS powiadomienie zostaje na ekranie tylko przy stylu „Alerty” (Ustawienia systemowe → Powiadomienia → FileFunky).`,
    },
    {
      id: 'lampka-na-ikonie',
      tytul: 'Czerwona kropka albo liczba na ikonie FileFunky (pasek zadań, przy zegarze, Dock)',
      pytania: ['Co znaczy czerwona kropka na ikonie programu?', 'Czerwona liczba na ikonie FileFunky na dole ekranu', 'Jak zgasić czerwoną kropkę na pasku zadań?', 'Skąd wiem, że mam coś nowego, gdy okno jest zamknięte?'],
      tresc: `
Czerwona kropka na ikonie FileFunky znaczy, że masz coś nieprzeczytanego: powiadomienie pod dzwonkiem albo wiadomość na Czacie. Żeby zgasła, otwórz aplikację i zajrzyj pod dzwonek oraz pod ikonę czatu obok niego (na górze menu bocznego) — znika, gdy przy obu nie ma już czerwonej liczby. Najszybciej: pod dzwonkiem „Oznacz wszystkie jako przeczytane”, a potem to samo pod ikoną czatu.

- **Windows**: kropka jest na przycisku programu na pasku zadań (gdy okno jest otwarte albo zminimalizowane) i na ikonie przy zegarze. Po zamknięciu okna krzyżykiem przycisk znika z paska zadań, więc zostaje tylko ta przy zegarze — jeśli jej nie widać, kliknij tam strzałkę „^”. Po najechaniu na ikonę przy zegarze widać, ile jest nieprzeczytanych.
- **macOS**: na ikonie w Docku jest liczba nieprzeczytanych (powiadomienia i wiadomości razem), a na pasku menu u góry kropka. Gdy w Docku nic się nie pokazuje, włącz powiadomienia z plakietkami: Ustawienia systemowe → Powiadomienia → FileFunky.

Nowa wiadomość z Czatu zapala kropkę zwykle w ciągu 20–40 sekund, także zwykła wiadomość w grupie i w kanale biura, o której nie przychodzi powiadomienie. Samej kropki nie da się wyłączyć.`,
    },
    {
      id: 'bledy',
      tytul: 'Komunikaty o błędach',
      pytania: ['Wyskoczył mi błąd, co mam zrobić?', 'Co znaczy ten komunikat?', 'Ktoś inny zapisał zmiany w tym samym czasie'],
      tresc: `
Błąd otwiera się w oknie na środku ekranu z przyciskami „OK” i „Uruchom ponownie” (restart robi kopię zapasową, zamyka i otwiera aplikację — niezapisane zmiany w formularzu przepadną). Szczegóły techniczne do zgłoszenia problemu są pod „Szczegóły techniczne”. Przycisk „Zapytaj Pana Funky” w oknie błędu otwiera czat z pytaniem „co ten komunikat znaczy i co mam zrobić” już wpisanym (wysyłasz je sam). Gdy ekran nie da się wyświetlić, „Przeładuj widok” próbuje jeszcze raz, a menu działa dalej. Chwilowy brak internetu czy serwera aktualizacji to tylko krótka informacja w stopce, nie błąd.

Gdy ktoś inny zapisał to samo zadanie, spotkanie, zebranie albo plan w czasie Twojej edycji, aplikacja niczego nie nadpisuje: mówi „Ktoś inny zapisał…”, a formularz zostaje z Twoimi zmianami — kliknij „Zapisz” jeszcze raz, żeby je zapisać zamiast tamtych.`,
    },
    {
      id: 'aktualizacje',
      tytul: 'Aktualizacje',
      pytania: ['Jak zaktualizować aplikację?', 'Muszę zaktualizować aplikację i nie mogę zamknąć tego okna', 'Jaką mam wersję programu?'],
      tresc: `
Aplikacja sprawdza nową wersję przy starcie i co godzinę. Gdy jest nowsza, **praca na starej jest zablokowana**: okno „Zaktualizuj aplikację, żeby pracować dalej” zasłania wszystko (też logowanie), bez zamykania. „Aktualizuj teraz” pobiera, instaluje i uruchamia aplikację ponownie w nowej wersji. Wyjątek: błąd aktualizacji (np. brak internetu) zdejmuje blokadę — „Pracuj dalej”, ponowna próba co godzinę. Ręcznie: Ustawienia → Aktualizacje → „Sprawdź aktualizacje”; „Pobierz instalator” zapisuje instalator w Pobranych (np. na inny komputer). Wymagania: macOS 13+, Windows 10/11 64-bit. Numer Twojej wersji jest w stopce na dole okna, a opis zmian każdej wersji w „Co nowego”.`,
    },
    {
      id: 'kopie',
      tytul: 'Kopie zapasowe',
      pytania: ['Jak zrobić kopię zapasową?', 'Jak przywrócić dane z kopii?', 'Usunęłam coś ważnego, czy da się to odzyskać?'],
      tresc: `
Automatyczna kopia całej bazy powstaje co 4 godziny, gdy aplikacja działa (także w tle), i przy prawdziwym zamknięciu. Z ostatnich 2 dni zostają wszystkie kopie, ze starszych — ostatnia z każdego dnia, do 14 dni wstecz. Kopia trafia też poza komputer, do prywatnego repozytorium. Folder kopii otworzysz w Ustawienia → Administracja → Kopia zapasowa → „Otwórz folder kopii”.

Ręczny eksport i **przywrócenie** kopii są w tej samej sekcji. Przywrócenie zmienia dane **wszystkim** (wspólna baza), więc aplikacja pyta dwa razy i najpierw robi kopię bezpieczeństwa. Przywraca się całość albo nic. Po przywróceniu dane są dokładnie takie jak w kopii — to, co dodano później, znika. Foldery, poczta, karta i środowisko e-Deklaracji/ZUS zostają takie, jak na tym komputerze. Pliki w chmurze (załączniki zadań, skany uchwał) nie są w pliku kopii — kopia ma tylko ich opisy.`,
    },
    {
      id: 'otwieranie-plikow',
      tytul: 'Otwieranie plików PDF',
      pytania: ['Jak otworzyć PDF w Adobe zamiast w aplikacji?', 'Dlaczego PDF nie otwiera się w Adobe?', 'Jak zamknąć otwarty PDF?', 'Jak wydrukować otwarty PDF?', 'Jak zapisać kopię PDF-a z podglądu?'],
      tresc: `
Każdy PDF otwierany z aplikacji (wyciąg, załącznik, wygenerowany dokument, plik z historii) pokazuje się w **podglądzie w aplikacji** — w tym samym oknie co aplikacja, nie w Adobe Readerze ani w przeglądarce. Zamyka go „Zamknij” w prawym górnym rogu albo klawisz Esc. Żeby otworzyć go w Adobe Readerze czy innym programie ustawionym w systemie, kliknij **„Otwórz w innym programie”** na pasku nad plikiem. W pasku samego PDF-a można go wydrukować i zapisać kopię. Pozostałe pliki (tekstowe, Excel, Word, pliki banku) otwierają się w programie ustawionym w systemie.`,
    },
    {
      id: 'chmura-plikow',
      tytul: 'Pliki z historii w chmurze',
      pytania: ['Dlaczego plik pobiera się z chmury?', 'Nie mogę otworzyć pliku kolegi', 'Gdzie jest plik, którego nie mam na komputerze?', 'Gdzie zapisał się plik pobrany z chmury?'],
      tresc: `
Kopie plików z historii (konwersji, folderu wyciągów, odczytów, załączników mailingu, podpisanych PDF-ów) trafiają w tle do chmury. Gdy pliku nie ma na Twoim komputerze (np. wyciąg zeskanował ktoś inny), „Otwórz” pobiera kopię z chmury („Pobieranie pliku z chmury”, „Anuluj” przerywa), zapisuje ją w folderze **Pobrane** na Twoim komputerze i od razu otwiera. Zostaje tam, dopóki jej nie usuniesz; kolejne „Otwórz” otwiera tę samą kopię, a gdy w Pobranych jest już inny plik o tej nazwie, nowy dostaje numer (np. „-1”). Gdy zapis w Pobranych się nie uda (np. pełny dysk), aplikacja otwiera tymczasową kopię i o tym mówi — żeby ją zachować, zapisz ją w innym folderze. Wyjątek: wyciąg pobrany tylko do konwersji nie trafia do Pobranych. Stan chmury: Ustawienia → Administracja → „Pliki w chmurze”. Przy 85% zajętości aplikacja sama usuwa z chmury pliki najstarszych wpisów (do 70%); pliki na komputerach zostają. Plik kolegi otworzysz z chmury dopiero, gdy jego komputer ma aktualną wersję i zdążył go wysłać.`,
    },
    {
      id: 'ai-w-aplikacji',
      tytul: 'AI w aplikacji',
      pytania: ['Do czego aplikacja używa AI?', 'Czy AI samo księguje wpłaty?', 'Jak zmienić model AI?'],
      tresc: `
AI (Claude) pomaga w: dopasowaniu kontrahentów i lokali przy konwersji (tylko pozycje, których nie rozpoznały reguły, pamięć i wzorce), odczycie PDF-ów w Podsumowaniu zaliczek, propozycjach połączeń i podkategorii w sprawozdaniu, akapicie wstępnym, stawce zaliczki w planie, słowniku CIT. AI zawsze tylko proponuje — wynik zatwierdzasz Ty. Model AI wybiera administrator w Ustawienia → Administracja → „Model AI”; tam też jest przełącznik „Używaj AI przy konwersji” — wyłączony, konwersja działa bez łączenia się z API. Raz dopasowany kontrahent jest zapamiętywany, więc przy kolejnym wyciągu aplikacja podpowiada go bez pytania AI (nadal do Twojej akceptacji); dopasowania reguł lokali nie są zapamiętywane, więc poprawiona reguła działa od najbliższej konwersji. Pan Funky (asystent AI w tym czacie) ma własny model i miesięczny limit — „Model Pana Funky” i „Limit Pana Funky” w tej samej sekcji Administracji.`,
    },
  ],
};
