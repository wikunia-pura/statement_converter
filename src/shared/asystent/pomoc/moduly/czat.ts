import type { PomocModul } from '../index';

export const CZAT: PomocModul = {
  id: 'czat',
  tytul: 'Czat ze współpracownikami (osoba, grupa, całe biuro)',
  opis: 'Czat w aplikacji: rozmowa z jedną osobą, grupa, kanał Biuro INTER-EJ dla wszystkich, kto co widzi, oznaczanie @, emotki, wysyłanie plików i zdjęć (załączniki), powiększanie okna, ikona czatu z liczbą nowych wiadomości, ukrywanie ikony czatu w rogu ekranu, powiadomienia, kto jest przy komputerze (online), czy ktoś odczytał wiadomość, usuwanie swoich wiadomości.',
  widoki: [],
  sekcje: [
    {
      id: 'rozmowa',
      tytul: 'Jak napisać na Czacie: do osoby, do grupy, do wszystkich',
      pytania: ['Jak napisać do koleżanki z biura?', 'Jak wysłać wiadomość do wszystkich?', 'Jak założyć grupę na czacie?', 'Kto widzi moje wiadomości?'],
      tresc: `
**Czat** otwierasz pozycją „Czat” w menu bocznym, zaraz pod Panem Funky, albo okrągłą ikoną z dymkami w prawym dolnym rogu ekranu, obok ikony 👾. W tym rogu pojawia się okno z listą rozmów; zamyka je krzyżyk, Esc albo ponowne kliknięcie „Czat”. Okno ma ten sam rozmiar co okno Pana Funky. Przycisk „Powiększ okno” obok krzyżyka robi okno dużym; aplikacja to pamięta, a „Pomniejsz okno” wraca do małego. Na Czacie odpowiadają ludzie, a Pan Funky tych rozmów nie czyta. Oba okna dzielą to samo miejsce, więc otwarcie jednego chowa drugie.

- **Do jednej osoby**: kliknij ją na liście. Taką rozmowę widzicie w aplikacji tylko Wy dwoje.
- **Do grupy**: „Nowa grupa” → zaznacz osoby, ewentualnie wpisz nazwę → „Utwórz grupę”. Rozmowę widzą tylko osoby z grupy. Każda z nich może w „Zmień nazwę i osoby” dodać lub usunąć kogoś i zmienić nazwę. **Dodana osoba widzi całą wcześniejszą rozmowę.** „Opuść grupę” wypisuje Cię z niej; gdy wyjdzie ostatnia osoba, grupa znika razem z wiadomościami.
- **Do wszystkich**: „Biuro INTER-EJ” na górze listy to kanał całego biura — czyta go każdy zalogowany.`,
    },
    {
      id: 'ikona-w-rogu',
      tytul: 'Ikona Czatu w prawym dolnym rogu: jak ją ukryć i przywrócić',
      pytania: ['Jak schować ikonę czatu z rogu ekranu?', 'Zniknęła mi ikona czatu w rogu, jak ją przywrócić?', 'Kółko czatu zasłania mi przyciski', 'Co znaczy czerwona liczba na kółku czatu?'],
      tresc: `
Żeby ukryć ikonę Czatu, najedź na nią w prawym dolnym rogu ekranu i kliknij mały krzyżyk, który się na niej pojawi. Pomyłkę cofa „Cofnij” w komunikacie, który widać przez 10 sekund. To samo robi przycisk z przekreślonym okiem u góry okna Czatu.

**Przywrócenie**: otwórz „Czat” w menu bocznym i kliknij u góry okna przycisk z okiem.

Wybór jest zapamiętany na tym komputerze. Ukrycie ikony niczego nie wyłącza: Czat zostaje w menu bocznym, a nowe wiadomości dalej liczy ikona obok dzwonka i przychodzą powiadomienia. Czerwona liczba na ikonie w rogu to nieprzeczytane wiadomości, ta sama co przy ikonie obok dzwonka.

Ikona Pana Funky (👾) obok działa tak samo i ukrywa się ją osobno. Gdy otwarte jest okno Czatu albo Pana Funky, obie ikony znikają na ten czas z rogu i wracają po zamknięciu okna.`,
    },
    {
      id: 'pisanie',
      tytul: 'Pisanie, oznaczanie @, emotki i usuwanie wiadomości na Czacie',
      pytania: ['Jak wysłać koledze zdjęcie albo plik?', 'Jak kogoś oznaczyć w wiadomości?', 'Jak usunąć wysłaną wiadomość?', 'Jak wstawić emotkę?', 'Wiadomość na czacie się nie wysłała — czy przepadła?'],
      tresc: `
- **Pisanie**: Enter wysyła, Shift+Enter robi nową linię. Jedna wiadomość ma najwyżej 2000 znaków. Niewysłany tekst i wybrane pliki czekają w swojej rozmowie do zamknięcia aplikacji.
- **Oznaczanie osoby**: wpisz @ i pierwsze litery imienia, wybierz z listy (strzałki i Enter albo kliknięcie). Lista podpowiada tylko osoby, które widzą tę rozmowę. Oznaczona osoba dostaje powiadomienie systemowe „Oznaczono Cię na Czacie”, także z grupy i z kanału biura; kliknięcie otwiera tę rozmowę. Kto zdążył już przeczytać wiadomość, powiadomienia nie dostaje. Nie ma oznaczenia wszystkich naraz.
- **Pliki i zdjęcia**: spinacz obok pola, przeciągnięcie pliku na rozmowę albo wklejenie zrzutu ekranu (Ctrl+V / Cmd+V). Wybrane pliki czekają nad polem (krzyżyk usuwa) i idą razem z tekstem po „Wyślij”; można wysłać same pliki. Najwyżej 10 plików po 5 MB, folderu nie da się dołączyć.
- **Oglądanie i pobieranie**: zdjęcie widać jako miniaturę, kliknięcie otwiera je na całe okno (powiększanie, strzałki do kolejnych, pobieranie). Inny plik: kliknięcie jego nazwy pozwala zapisać go na komputerze. Pliki widzą tylko osoby, które widzą rozmowę.
- **Emotki**: przycisk 🙂 obok pola otwiera listę; kliknięcie wstawia emotkę w miejscu kursora. Wpisane osobno :) ;) :D :( :P <3 zamieniają się w emotki przy wysłaniu.
- **Gdy wiadomość nie wyjdzie** (np. brak internetu): pojawia się okno z błędem, a tekst i pliki czekają w tej samej rozmowie — nie trzeba pisać od nowa. Zamknij okno, sprawdź internet i kliknij „Wyślij” jeszcze raz.
- **Usuwanie**: najedź na swoją wiadomość → kosz → „Usuń”. Znika u wszystkich (u innych najpóźniej po minucie). Razem z wiadomością znikają jej pliki. Cudzych wiadomości nie usuniesz, a wysłanej nie da się poprawić.
- **Starsze wiadomości**: okno pokazuje 100 ostatnich; „Pokaż starsze” na górze rozmowy dociąga kolejne.`,
    },
    {
      id: 'obecnosc',
      tytul: 'Kto jest online na Czacie: zielona, pomarańczowa i szara kropka przy osobie',
      pytania: ['Skąd wiem, czy ktoś jest teraz przy komputerze?', 'Czy koleżanka jest online?', 'Co znaczy zielona albo szara kropka przy osobie na czacie?', 'Czy inni widzą, że odeszłam od komputera?'],
      tresc: `
Otwórz „Czat” w menu bocznym: mała kropka na kółku osoby mówi, czy jest przy komputerze. Po najechaniu na kółko widać opis.

- **Zielona** — „Przy komputerze”: w ostatnich 5 minutach ktoś ruszał tam myszą lub pisał na klawiaturze, w dowolnym programie.
- **Pomarańczowa** — aplikacja działa, ale nikt nie dotyka komputera od ponad 5 minut. Opis podaje, od której godziny.
- **Szara** — aplikacja jest wyłączona, komputer uśpiony albo bez internetu. Opis podaje, kiedy osoba była ostatnio przy komputerze.
- **Bez kropki** — nie wiadomo: ta osoba nie używała jeszcze wersji, która to pokazuje, albo nie udało się tego sprawdzić.

W rozmowie z jedną osobą ten sam opis jest pod jej nazwiskiem. W grupie i w kanale Biuro INTER-EJ jest tam liczba osób przy komputerze, a po najechaniu ich nazwiska.

Samo działanie aplikacji w tle nie daje zielonej kropki. Kropka odświeża się z opóźnieniem do ok. 2–3 minut i nie mówi, czy ktoś ma czas: może być na spotkaniu przy swoim biurku. Tak samo inni widzą Ciebie; nie da się tego wyłączyć ani ukryć. Aplikacja zapamiętuje tylko ostatnią chwilę, bez historii.`,
    },
    {
      id: 'odczytanie',
      tytul: 'Czy ktoś odczytał moją wiadomość na Czacie: ptaszki przy wiadomości',
      pytania: ['Czy ktoś przeczytał moją wiadomość?', 'Co znaczą ptaszki przy wiadomości?', 'Kto z grupy jeszcze nie odczytał?', 'Pisze „Odczytane: 3 z 7” — kto to jest?', 'Czy ktoś zobaczy, że przeczytałam jego wiadomość?'],
      tresc: `
Widać to po ptaszku obok godziny Twojej wiadomości; po najechaniu w grupie i w kanale biura pokazuje nazwiska tych, którzy odczytali, i tych, którzy jeszcze nie.

- **Jeden szary ptaszek** — wysłana, nikt jeszcze nie odczytał.
- **Dwa szare** — część osób odczytała.
- **Dwa fioletowe** — odczytali wszyscy; w rozmowie z jedną osobą: ta osoba odczytała.

Pod Twoją ostatnią wiadomością jest to też napisane: „Odczytana”, a w grupie i w kanale biura np. „Odczytane: 3 z 7” — najedź na ten napis, a zobaczysz, kto odczytał, a kto jeszcze nie. Ptaszki odświeżają się po kilku sekundach.

Wiadomość liczy się jako odczytana, gdy osoba ma otwartą tę rozmowę przewiniętą na sam dół i używa wtedy FileFunky. Rozmowa otwarta na ekranie, gdy ktoś pracuje w innym programie albo odszedł od komputera, się nie liczy. Powiadomienie o oznaczeniu @ też nie: trzeba wejść w rozmowę. Liczy się za to „Oznacz jako przeczytane” pod ikoną czatu obok dzwonka: autor zobaczy wtedy, że wiadomość jest odczytana. Osoby dodane do grupy później nie są liczone przy starszych wiadomościach.

Autor tak samo widzi, że Ty odczytałaś lub odczytałeś jego wiadomość. Tego nie da się wyłączyć.`,
    },
    {
      id: 'nowe-wiadomosci',
      tytul: 'Nieprzeczytane wiadomości na Czacie, powiadomienia i kopia zapasowa',
      pytania: ['Co znaczy kropka przy Czacie?', 'Dlaczego nie dostałam powiadomienia o wiadomości?', 'Skąd wiem, że ktoś do mnie napisał?', 'Co to za ikona czatu obok dzwonka?', 'Jak wyłączyć powiadomienia z czatu?', 'Jak oznaczyć wiadomości z czatu jako przeczytane bez otwierania?'],
      tresc: `
- **Ikona czatu obok dzwonka** (przy powitaniu na górze menu) pokazuje czerwoną liczbę nieprzeczytanych wiadomości. Kliknięcie otwiera listę rozmów z nowymi wiadomościami; klik w rozmowę otwiera ją, a „Otwórz Czat” otwiera całe okno. Wiadomość znika z tej listy, gdy ją przeczytasz. Bez wchodzenia w rozmowę: ptaszek po prawej stronie rozmowy („Oznacz jako przeczytane”) albo ptaszek w kółku na górze listy („Oznacz wszystkie jako przeczytane”). Autor widzi wtedy wiadomość jako odczytaną, a cofnąć się tego nie da. Pod dzwonkiem i w kolumnie „Powiadomienia” na Pulpicie wiadomości z Czatu nie ma.
- **Powiadomienie systemowe** (także przy zamkniętym oknie, gdy aplikacja działa w tle) dostajesz, gdy ktoś napisze do Ciebie w rozmowie we dwoje albo oznaczy Cię @ w grupie lub w kanale biura. Kliknięcie otwiera tę rozmowę. Przychodzi zwykle w ciągu 20–40 sekund; wiadomość przeczytana wcześniej nie powiadamia. Zwykła wiadomość w grupie i w kanale biura zwiększa samą liczbę przy ikonie — gdy coś jest pilne, oznacz osobę. Powiadomienia o wiadomościach do Ciebie wyłączysz w Ustawienia → Powiadomienia („Wiadomość do Ciebie na Czacie”); oznaczenia @ powiadamiają zawsze.
- **Kropka na ikonie programu** (pasek zadań, przy zegarze, Dock) świeci, gdy masz nieprzeczytaną wiadomość albo powiadomienie pod dzwonkiem.
- **Kropka w menu**: gdy masz nieprzeczytane, przy „Czat” w menu świeci kropka (tak jak liczba przy ikonie odświeża się co ok. 20 sekund), a na liście rozmów nieprzeczytana rozmowa ma czerwoną kropkę obok godziny. W otwartej rozmowie nowe wiadomości pojawiają się po kilku sekundach. Gdy przewiniesz ją w górę do starszych, nowe zostają nieprzeczytane, dopóki nie wrócisz na sam dół. Tak samo czekają te, które przyszły, gdy byłaś lub byłeś w innym programie: oznaczą się po powrocie do FileFunky.
- **Kopia zapasowa** obejmuje tylko kanał Biuro INTER-EJ. Rozmów prywatnych i grup w niej nie ma, żeby nikt nie przeczytał ich z pliku kopii; przywrócenie kopii zostawia je bez zmian. Kopia nie zawiera samych plików z czatu, tylko ich nazwy — pliki zostają na serwerze.`,
    },
  ],
};
