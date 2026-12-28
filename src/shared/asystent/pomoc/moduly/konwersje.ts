import type { PomocModul } from '../index';

export const ZALICZKI: PomocModul = {
  id: 'zaliczki',
  tytul: 'Podsumowanie zaliczek',
  opis: 'PDF-y z zaliczkami → odczyt AI strona po stronie → poprawki w tabeli → Excel; kontrola kwot i pamięć odczytów.',
  widoki: ['podsumowanie'],
  sekcje: [
    {
      id: 'jak',
      tytul: 'Jak zrobić podsumowanie zaliczek',
      pytania: ['Jak zrobić podsumowanie zaliczek?', 'Jak zestawić zaliczki z PDF-ów?'],
      tresc: `
1. Wrzuć PDF-y z zaliczkami na pole w „Podsumowaniu zaliczek” (duplikaty są pomijane).
2. Uruchom OCR („Uruchom OCR”, „OCR dla wszystkich”). AI (Claude) czyta każdą stronę osobno — w statusie widać „strona 7/15 · 2 z pamięci”.
3. Sprawdź **miesiąc i rok** każdego pliku (rozpoznawane z nazwy, także rzymskie „X 2026”) — bez nich Excel nie wygeneruje się poprawnie.
4. Przejrzyj sekcję **„Kontrola kwot”**: aplikacja sprawdza, czy składniki dają „Razem świadczenia”, a części — sumę. Strona, która się nie zgadza, jest ponawiana mocniejszym modelem; gdy dalej nie gra, wspólnota jest wypisana, a jej wiersz podświetlony. Poprawiasz tylko wskazane wiersze.
5. Popraw nazwy lub kwoty w tabeli („Dodaj wiersz” w razie potrzeby) i kliknij „Generuj Excel”.`,
    },
    {
      id: 'pamiec',
      tytul: 'Pamięć odczytów',
      pytania: ['Dlaczego podsumowanie pamięta stary odczyt PDF?', 'Jak odczytać PDF zaliczek jeszcze raz?'],
      tresc: `
Raz odczytana strona zapisuje się lokalnie, więc ponowne dodanie tego samego pliku jest natychmiastowe i darmowe. Tylko „OCR ponownie” przy pliku pomija pamięć i pyta model jeszcze raz. Karta „Pamięć odczytów” pokazuje liczbę i rozmiar zapamiętanych stron; „Wyczyść pamięć odczytów” niczego nie psuje (następny odczyt znów pójdzie do modelu). Pamięć nie jest w kopii zapasowej. Nieudana strona nie blokuje pliku — kolejny OCR dopyta tylko o brakujące strony.`,
    },
  ],
};

export const NOTY: PomocModul = {
  id: 'noty',
  tytul: 'Noty Świadczenia',
  opis: 'PDF-y z korektami rozliczeń → Excel z formułami (Nota = Powinno być − Było).',
  widoki: ['noty'],
  sekcje: [
    {
      id: 'jak',
      tytul: 'Jak zrobić noty',
      pytania: ['Jak zrobić noty za świadczenia?', 'Jak przygotować notę świadczenia?'],
      tresc: `
1. Przeciągnij PDF-y (korekty rozliczeń świadczeń) na pole w „Noty Świadczenia”.
2. „Konwertuj wszystkie” (albo „Konwertuj” w wierszu) i wskaż folder. Dla każdego PDF-a powstaje plik .xlsx o tej samej nazwie (istniejący plik nie jest nadpisywany — dostaje końcówkę -1, -2).
3. „Otwórz plik” w wierszu otwiera wynik.

W arkuszu „Nota” słowo „korekta” w każdej odmianie zamienia się na „nota”; kolumna „Nota” to formuła „Powinno być − Było”, wiersz „Razem” sumuje, „Do zwrotu” to wartość bezwzględna sumy. Usuwane są zapisy „z dnia …” i lista okresów „Do: 1/2026,…”. Pod „Do zwrotu”/„Do zapłaty” jest pusta linia „Cena m³ podgrzania:” do uzupełnienia w Excelu.`,
    },
  ],
};

export const SCALANIE: PomocModul = {
  id: 'scalanie',
  tytul: 'Scalanie wpłat (SWRK)',
  opis: 'Pliki dziennych wpłat z rachunków wirtualnych (SWRK) → jeden scalony plik, w kolejności dat.',
  widoki: ['scalanie'],
  sekcje: [
    {
      id: 'jak',
      tytul: 'Jak scalić wpłaty',
      pytania: ['Jak scalić wpłaty SWRK?', 'Jak połączyć pliki wpłat w jeden?', 'Co zrobić z wpłatami z rachunków wirtualnych?'],
      tresc: `
Wpłaty mieszkańców na indywidualne rachunki wirtualne (SWRK) nie idą przez Konwerter — rozlicza je ten moduł. Wrzuć pliki dziennych wpłat: aplikacja odczyta datę każdego pliku (z nazwy albo z treści) i liczbę linii. „Scal wszystkie” skleja je w **jeden plik**, w kolejności dat, z zakresem dat w nazwie. Folder zapisu: Ustawienia → Foldery → „Domyślny folder zapisu dla scalonych plików (Scalanie wpłat)” (bez niego aplikacja pyta przy każdym scalaniu). Po udanym scaleniu scalone pliki znikają z listy, żeby nie scalić ich drugi raz. Obciążenia SWRK (np. zwroty) nie są tu obejmowane — Konwerter wstrzymuje je do przeglądu.`,
    },
  ],
};

export const HOMEBANKING: PomocModul = {
  id: 'homebanking',
  tytul: 'Homebanking',
  opis: 'Pliki poleceń przelewu z wielu dni i banków → scalenie per bank (opcjonalnie per adres).',
  widoki: ['homebanking'],
  sekcje: [
    {
      id: 'jak',
      tytul: 'Jak scalić pliki Homebanking',
      pytania: ['Jak połączyć pliki z Homebanking?', 'Do czego służy Homebanking?'],
      tresc: `
Wrzuć pliki Homebanking z różnych dni i banków. Bank każdej linii aplikacja rozpoznaje po **rachunku nadawcy**: najpierw szuka go w Adresach, a gdy go tam nie ma — po prefiksie z Banków („Prefixy rachunku”). Potem „Scal wszystkie” zapisuje jeden plik na bank, w kolejności dat. Przełącznik „Podziel adresami” zapisuje osobny plik dla każdego adresu.

- „Nierozpoznany” przy pliku: dopisz prefiks w Banki → Edytuj → „Prefixy rachunku” (druga grupa cyfr numeru rachunku) albo rachunek w Adresach i wrzuć plik ponownie. Gdy rachunek pasuje do kilku banków, aplikacja nie zgaduje.
- Ramka „Linie bez banku”: tych linii nie ma w żadnym scalonym pliku — uzupełnij dane albo potwierdź „Scal bez nich”.
- Po udanym scaleniu pliki znikają z listy.`,
    },
  ],
};

export const ODCZYTY: PomocModul = {
  id: 'odczyty',
  tytul: 'Odczyty liczników',
  opis: 'Excele od dostawców (PIASKAN, TECHEM, METRONA, ISTA) → pliki TXT do IMPEX, po jednym na wspólnotę; własna historia.',
  widoki: ['odczyty'],
  sekcje: [
    {
      id: 'jak',
      tytul: 'Jak przekonwertować odczyty',
      pytania: ['Jak wczytać odczyty liczników?', 'Jak przerobić plik z odczytami wodomierzy?'],
      tresc: `
1. Odczyty liczników → zakładka Konwersja. Przeciągnij pliki .xlsx / .xls od dostawcy. Aplikacja sama rozpoznaje dostawcę (PIASKAN, TECHEM — trzy układy, w tym ręcznie wypełniany — METRONA, ISTA) po nagłówkach kolumn, a potem pokazuje wspólnoty, datę odczytu i liczbę odczytów.
2. Sprawdź „Pominięte wiersze bez odczytu” → „Zobacz szczegóły” (wiersz i arkusz jak w Excelu, powód; przy pustej komórce — ostatni niepusty odczyt urządzenia).
3. „Konwertuj wszystkie” (albo ikona przy wierszu). Pliki TXT trafiają do folderu **IMPEX** (Ustawienia → Foldery), po jednym na wspólnotę, z wspólnotą i datą w nazwie.

„Nie rozpoznano formatu pliku” — sprawdź, czy nie usunięto wiersza nagłówków. Zakładka **Historia** pokazuje wszystkie konwersje odczytów (dostawca, wspólnoty, pliki, folder) z wyszukiwarką.`,
    },
  ],
};
