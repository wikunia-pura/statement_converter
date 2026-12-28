import type { PomocModul } from '../index';

export const MAILING: PomocModul = {
  id: 'mailing',
  tytul: 'Mailing',
  opis: 'Wysyłka pism do jednostek ZGN, zarządów i innych: typy mailingu, szablony, pola dynamiczne, adresaci, PDF, historia.',
  widoki: ['mailing'],
  sekcje: [
    {
      id: 'zakladki',
      tytul: 'Zakładki Mailingu i skrzynka',
      pytania: ['Jak ustawić skrzynkę do wysyłki maili?', 'Gdzie jest mailing?', 'Dlaczego nie mogę wysłać mailingu?', 'Gdzie jest kopia wysłanego maila?'],
      tresc: `
Zakładki: **Wysyłka**, **Szablony**, **Typy mailingu**, **Pola dynamiczne**, **Historia**. Przed pierwszą wysyłką ustaw skrzynkę: Ustawienia → Administracja → „Skrzynka do wysyłki” (dla home.pl: serwer poczta.home.pl, port 465, hasło to hasło konta pocztowego, nie panelu klienta). „Testuj połączenie” sprawdza logowanie. Dane skrzynki zostają na tym komputerze (nie ma ich w kopii). Wysyłka SMTP nie zostawia kopii w „Wysłanych” — włącz „Wysyłaj kopię do siebie (BCC)”, jeśli chcesz ślad w skrzynce. Bez skrzynki moduł pokazuje czerwony pasek i nie wysyła.`,
    },
    {
      id: 'wysylka',
      tytul: 'Wysyłka krok po kroku',
      pytania: ['Jak wysłać maila do kilku wspólnot naraz?', 'Jak wysłać pismo do ZGN?', 'Jak dodać załącznik do maila?', 'Przycisk „Wyślij” jest nieaktywny'],
      tresc: `
1. Wysyłka → wybierz **Typ mailingu** i **szablon**.
2. Wpisz wartości pól dynamicznych (raz na wysyłkę — trafiają do wszystkich maili). Pola typu data/godzina wybierasz z kalendarzyka/zegara; jednostka (np. „zł/m²”) dopisuje się sama.
3. „Dodaj wspólnotę…” (wpisz kilka liter) albo „Zaznacz wszystkie”. Do wyboru są tylko wspólnoty, które mają adresata.
4. Sekcja **Adresaci** pokazuje, na jakie adresy pójdzie mail do każdej wspólnoty; możesz to zmienić tylko dla tej wysyłki („Przywróć domyślnych z typu”). Każda wspólnota dostaje **jeden mail** na wszystkie swoje adresy.
5. Załączniki: „Dołącz treść jako PDF” (osobny PDF dla każdej wspólnoty) i „Dodaj załącznik” (te same pliki dla wszystkich).
6. **Podgląd wiadomości** jest edytowalny — poprawki dotyczą tylko tej wysyłki („Zapisz jako szablon” zapisuje je na stałe). „Podgląd dla wspólnoty” i strzałki ‹ › pokazują mail każdej wspólnoty, z „Mail poleci na: …”.
7. „Wyślij” → potwierdź. Widać postęp „Wysłano X z Y” i tabelę wyników. Błąd jednej wspólnoty nie przerywa reszty. Wspólnoty, do których mail poszedł, znikają z listy adresatów; te z błędem zostają do ponowienia.

„Wyślij” jest zablokowany, dopóki w piśmie są puste pola — pod przyciskiem widać, co uzupełnić. Mail wychodzi w firmowej oprawie INTER-EJ (logo dodaje się samo — nie wklejaj go do szablonu).`,
    },
    {
      id: 'typy',
      tytul: 'Typy mailingu i domyślni adresaci',
      pytania: ['Do kogo domyślnie idzie mail?', 'Jak dodać typ mailingu?'],
      tresc: `
Typ mailingu to rodzaj korespondencji z domyślnymi adresatami: **Jednostka ZGN**, **Pełnomocnik ZGN**, **Osoby z zarządu** (z e-mailem) i **Własne adresy** — w dowolnym połączeniu. Wbudowane są „Zawiadomienie o zebraniu” i „Uchwała” (nie da się ich usunąć ani przemianować). Typu, który ma szablony, nie usuniesz. Wspólnota bez żadnego adresata blokuje wysyłkę z wyjaśnieniem (np. „Wspólnota nie ma przypisanej jednostki ZGN” — popraw w Adresach).`,
    },
    {
      id: 'szablony',
      tytul: 'Szablony',
      pytania: ['Jak zmienić treść maila na stałe?', 'Jak zrobić nowy szablon pisma?'],
      tresc: `
Szablony → „+ Nowy szablon” albo „Edytuj”. Tytuł i treść z formatowaniem (pogrubienie, listy, nagłówki, cztery wyrównania, tabele z „+ wiersz / − kolumna…”, „Usuń formatowanie”). Pola dynamiczne wstawiasz z „Wstaw pole…” — w treści są kolorowymi **pigułkami** (Backspace usuwa całe pole; czerwona pigułka = pola nie ma w słowniku). Kliknięcie pigułki przełącza wariant: całość → opis → wartość (opis i wartość pozwalają rozłożyć pole na dwie kolumny tabeli). „Domyślnie dołącz PDF”, „Duplikuj”, „Zapisz jako kopię”. Szablon ma typ — szablony uchwał i zawiadomień tworzysz tu, wybierając typ „Uchwała” albo „Zawiadomienie o zebraniu”. Wklejony tekst z Worda traci wordowe formatowanie (celowo).`,
    },
    {
      id: 'pola',
      tytul: 'Pola dynamiczne',
      pytania: ['Jak wstawić datę do szablonu?', 'Co to są pola dynamiczne?', 'Jak dodać własne pole do pisma?'],
      tresc: `
Pole = nazwa + **stałe zdanie** (np. „Zmianie uległa zaliczka na fundusz remontowy w kwocie:”) + opcjonalnie **jednostka** i **typ wartości** (tekst, data, godzina) i powiązanie z jednym **typem szablonu** (wtedy proponowane tylko tam).

Pola wbudowane (bez wpisywania): „Adres Wspólnoty”, „Data” (dzisiejsza), „Tabela pól” (tabela opis/wartość z pól wybranych w szablonie i zaznaczonych przy wysyłce), pola z kalendarza („Data z kalendarza”, „Godzina z kalendarza”, „Adres wspólnoty z kalendarza”, „Adres zebrania”) oraz pola **z zebrania** („Wynik funduszu remontowego”, „Wynik salda zaliczki A”, „Pokrycie straty”, „Zaliczki A i B z planu”, „Lista uchwał”). Pola z zebrania działają tylko w dokumentach przygotowywanych w Zebraniach — w zwykłej wysyłce zostają puste i blokują wysyłkę.`,
    },
    {
      id: 'historia',
      tytul: 'Historia wysyłek',
      pytania: ['Czy mail został wysłany?', 'Gdzie zobaczę wysłane pisma?'],
      tresc: `
Historia ma osobny wpis dla każdej wspólnoty: data, adresaci, tytuł, cała treść, wpisane kwoty i klikalne załączniki („Szczegóły”). Wyszukiwanie po wspólnotach, adresatach, tytułach i treści. „Wysłano częściowo” — serwer odrzucił część adresów (znacznik „odrzucony”). „Wyczyść pliki” usuwa PDF-y i kopie załączników, zostawiając wpisy. Pliki leżą w podfolderze „mailing” folderu wyjściowego (i w chmurze). Historia jest wspólna i jest w kopii zapasowej.`,
    },
  ],
};
