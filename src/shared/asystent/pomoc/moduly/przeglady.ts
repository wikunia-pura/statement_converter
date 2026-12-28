import type { PomocModul } from '../index';

export const PRZEGLADY: PomocModul = {
  id: 'przeglady',
  tytul: 'Przeglądy',
  opis: 'Przeglądy techniczne wspólnot (np. kominiarski, gazowy): słownik typów, zakładka na typ z listą wszystkich wspólnot, terminy, ostrzeżenia, historia z opisem i załącznikami.',
  widoki: ['przeglady'],
  sekcje: [
    {
      id: 'typy',
      tytul: 'Typy przeglądów i zakładki',
      pytania: ['Jak dodać typ przeglądu?', 'Gdzie są przeglądy budynków?', 'Jak ustawić, co ile miesięcy jest przegląd?'],
      tresc: `
Moduł Przeglądy w menu bocznym (pod Pozwami sądowymi). Każdy **typ przeglądu** (np. kominiarski, gazowy, elektryczny) to osobna zakładka; ostatnia zakładka, **„Typy przeglądów”**, to słownik typów.

- **Dodaj typ**: nazwa (unikalna), opis (widoczny nad listą w zakładce typu), **Cykl (miesiące)** — co ile miesięcy przegląd się powtarza (1–120; puste = bez stałego cyklu), **Ostrzegaj (dni przed terminem)** — od ilu dni przed terminem wspólnota ma status „Wkrótce” (0–365, domyślnie 30).
- W tabeli typów: strzałki zmieniają kolejność (= kolejność zakładek), ołówek edytuje, kosz usuwa. **Usunięcie typu kasuje też jego zapisane przeglądy i załączniki** (aplikacja pyta, podając ich liczbę).
- Na zakładce typu liczba w kółku to wspólnoty po terminie + z terminem wkrótce (czerwona, gdy jest coś po terminie).
- „Edytuj typ” jest też w nagłówku zakładki typu.`,
    },
    {
      id: 'lista',
      tytul: 'Lista wspólnot, statusy, wyszukiwarka i filtry',
      pytania: ['Które wspólnoty mają przegląd po terminie?', 'Wspólnota nie ma gazu, jak wyłączyć przegląd?'],
      tresc: `
Zakładka typu pokazuje **wszystkie wspólnoty z Adresów** (nowa wspólnota w Adresach pojawia się sama). Każdy wiersz ma kafelek z terminem, ostatni przegląd z wykonawcą, liczbę plików i status:

- **Po terminie** (czerwony) — termin minął; **Wkrótce** (pomarańczowy) — termin w oknie ostrzeżenia typu; **W terminie** (zielony); **Brak terminu** — nie było przeglądu albo ostatni nie ma kolejnego terminu; **Nie dotyczy** — wspólnota wyłączona z tego typu (np. bez instalacji gazowej), bez terminów i ostrzeżeń.
- Nad listą czerwona/żółta ramka podsumowuje, ile wspólnot jest po terminie i wkrótce, z przyciskiem „Pokaż po terminie” / „Pokaż wkrótce”.
- **Wyszukiwarka** szuka po nazwie wspólnoty, wykonawcy i opisie przeglądu. **Filtry statusu** (Wszystkie, Po terminie, Wkrótce, W terminie, Brak terminu, Nie dotyczy) mają liczniki. **Sortuj**: Termin (najpilniejsze na górze) albo Nazwa.
- Menu „⋯” w wierszu: Dodaj przegląd, Otwórz, „Nie dotyczy tej wspólnoty” / „Przywróć do terminów”.`,
    },
    {
      id: 'przeglad',
      tytul: 'Ekran wspólnoty: termin, nowy przegląd, załączniki',
      pytania: ['Jak dodać przegląd kominiarski?', 'Jak wgrać protokół z przeglądu?', 'Jak zmienić termin następnego przeglądu?'],
      tresc: `
Kliknięcie wspólnoty otwiera jej ekran dla danego typu.

- **Dodaj przegląd**: Data przeglądu (domyślnie dziś), **Kolejny termin** — podpowiadany z cyklu typu (data + cykl), można go zmienić („Wróć do podpowiedzi” przywraca), Wykonawca (podpowiada wcześniejszych), Opis (uwagi, zalecenia, usterki), **Załączniki** — protokół, zdjęcia, faktura: PDF, JPG lub PNG, do 20 MB każdy. Kolejny termin musi być po dacie przeglądu.
- **Termin**, który liczy się do statusu: termin ustawiony ręcznie, a gdy go nie ma — „Kolejny termin” z najnowszego przeglądu. **Termin ręczny** (sekcja Termin → data → „Ustaw”) nadpisuje ten z przeglądu, np. gdy kominiarz umówił się na inny dzień; „Usuń ręczny termin” wraca do terminu z przeglądu. **Dodanie nowego przeglądu kasuje termin ręczny.**
- Przełącznik **„nie dotyczy tej wspólnoty”** jest w sekcji Termin.
- **Historia przeglądów**: od najnowszego (oznaczony „Ostatni”), z wykonawcą, opisem, kto dodał/zmienił. Każdy przegląd: „Dodaj pliki”, edycja, usunięcie (razem z jego plikami). Plik: podgląd, pobranie, usunięcie.
- Pliki leżą w chmurze (prywatny magazyn), widzi je całe biuro. Kopia zapasowa zawiera przeglądy i opisy plików, ale nie same pliki.`,
    },
  ],
};
