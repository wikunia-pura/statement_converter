import type { PomocModul } from '../index';

export const CZAT: PomocModul = {
  id: 'czat',
  tytul: 'Czat ze współpracownikami (osoba, grupa, całe biuro)',
  opis: 'Czat w aplikacji: rozmowa z jedną osobą, grupa, kanał Biuro INTER-EJ dla wszystkich, kto co widzi, oznaczanie @, emotki, wysyłanie plików i zdjęć (załączniki), powiększanie okna, kropka przy nowych wiadomościach, usuwanie swoich wiadomości.',
  widoki: [],
  sekcje: [
    {
      id: 'rozmowa',
      tytul: 'Jak napisać na Czacie: do osoby, do grupy, do wszystkich',
      pytania: ['Jak napisać do koleżanki z biura?', 'Jak wysłać wiadomość do wszystkich?', 'Jak założyć grupę na czacie?', 'Kto widzi moje wiadomości?'],
      tresc: `
**Czat** otwierasz pozycją „Czat” w menu bocznym, zaraz pod Panem Funky. W prawym dolnym rogu pojawia się małe okno z listą rozmów; zamyka je krzyżyk, Esc albo ponowne kliknięcie „Czat”. Przycisk „Powiększ okno” obok krzyżyka robi okno dużym; aplikacja to pamięta, a „Pomniejsz okno” wraca do małego. Na Czacie odpowiadają ludzie, a Pan Funky tych rozmów nie czyta. Oba okna dzielą to samo miejsce, więc otwarcie jednego chowa drugie.

- **Do jednej osoby**: kliknij ją na liście. Taką rozmowę widzicie w aplikacji tylko Wy dwoje.
- **Do grupy**: „Nowa grupa” → zaznacz osoby, ewentualnie wpisz nazwę → „Utwórz grupę”. Rozmowę widzą tylko osoby z grupy. Każda z nich może w „Zmień nazwę i osoby” dodać lub usunąć kogoś i zmienić nazwę. **Dodana osoba widzi całą wcześniejszą rozmowę.** „Opuść grupę” wypisuje Cię z niej; gdy wyjdzie ostatnia osoba, grupa znika razem z wiadomościami.
- **Do wszystkich**: „Biuro INTER-EJ” na górze listy to kanał całego biura — czyta go każdy zalogowany.`,
    },
    {
      id: 'pisanie',
      tytul: 'Pisanie, oznaczanie @, emotki i usuwanie wiadomości na Czacie',
      pytania: ['Jak wysłać koledze zdjęcie albo plik?', 'Jak kogoś oznaczyć w wiadomości?', 'Jak usunąć wysłaną wiadomość?', 'Jak wstawić emotkę?', 'Wiadomość na czacie się nie wysłała — czy przepadła?'],
      tresc: `
- **Pisanie**: Enter wysyła, Shift+Enter robi nową linię. Jedna wiadomość ma najwyżej 2000 znaków. Niewysłany tekst i wybrane pliki czekają w swojej rozmowie do zamknięcia aplikacji.
- **Oznaczanie osoby**: wpisz @ i pierwsze litery imienia, wybierz z listy (strzałki i Enter albo kliknięcie). Lista podpowiada tylko osoby, które widzą tę rozmowę. Oznaczona osoba dostaje powiadomienie „Oznaczono Cię na Czacie”; kliknięcie otwiera tę rozmowę. Kto zdążył już przeczytać wiadomość, powiadomienia nie dostaje. Nie ma oznaczenia wszystkich naraz.
- **Pliki i zdjęcia**: spinacz obok pola, przeciągnięcie pliku na rozmowę albo wklejenie zrzutu ekranu (Ctrl+V / Cmd+V). Wybrane pliki czekają nad polem (krzyżyk usuwa) i idą razem z tekstem po „Wyślij”; można wysłać same pliki. Najwyżej 10 plików po 5 MB, folderu nie da się dołączyć.
- **Oglądanie i pobieranie**: zdjęcie widać jako miniaturę, kliknięcie otwiera je na całe okno (powiększanie, strzałki do kolejnych, pobieranie). Inny plik: kliknięcie jego nazwy pozwala zapisać go na komputerze. Pliki widzą tylko osoby, które widzą rozmowę.
- **Emotki**: przycisk 🙂 obok pola otwiera listę; kliknięcie wstawia emotkę w miejscu kursora. Wpisane osobno :) ;) :D :( :P <3 zamieniają się w emotki przy wysłaniu.
- **Gdy wiadomość nie wyjdzie** (np. brak internetu): pojawia się okno z błędem, a tekst i pliki czekają w tej samej rozmowie — nie trzeba pisać od nowa. Zamknij okno, sprawdź internet i kliknij „Wyślij” jeszcze raz.
- **Usuwanie**: najedź na swoją wiadomość → kosz → „Usuń”. Znika u wszystkich (u innych najpóźniej po minucie). Razem z wiadomością znikają jej pliki. Cudzych wiadomości nie usuniesz, a wysłanej nie da się poprawić.
- **Starsze wiadomości**: okno pokazuje 100 ostatnich; „Pokaż starsze” na górze rozmowy dociąga kolejne.`,
    },
    {
      id: 'nowe-wiadomosci',
      tytul: 'Nieprzeczytane wiadomości na Czacie, powiadomienia i kopia zapasowa',
      pytania: ['Co znaczy kropka przy Czacie?', 'Dlaczego nie dostałam powiadomienia o wiadomości?', 'Skąd wiem, że ktoś do mnie napisał?'],
      tresc: `
- **Nowe wiadomości**: gdy masz nieprzeczytane, przy „Czat” w menu świeci kropka (odświeża się co ok. 20 sekund), a na liście rozmów nieprzeczytana rozmowa ma czerwoną kropkę obok godziny. W otwartej rozmowie nowe wiadomości pojawiają się po kilku sekundach. Gdy przewiniesz ją w górę do starszych, nowe zostają nieprzeczytane, dopóki nie wrócisz na sam dół.
- **Powiadomienie systemowe** wysyła tylko oznaczenie @. Zwykła wiadomość, także prywatna, zapala samą kropkę — gdy coś jest pilne, oznacz osobę.
- **Kopia zapasowa** obejmuje tylko kanał Biuro INTER-EJ. Rozmów prywatnych i grup w niej nie ma, żeby nikt nie przeczytał ich z pliku kopii; przywrócenie kopii zostawia je bez zmian. Kopia nie zawiera samych plików z czatu, tylko ich nazwy — pliki zostają na serwerze.`,
    },
  ],
};
