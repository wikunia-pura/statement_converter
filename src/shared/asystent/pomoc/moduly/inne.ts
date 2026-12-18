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
3. „Wpłaty miesiąc po miesiącu” → „Sprawdź w Księgowaniach”: aplikacja znajduje przelewy lokalu w zaksięgowanych wyciągach i po tytułach rozpoznaje miesiąc (np. „czynsz za luty”). „Zaliczyć na” zmienisz ręcznie; filtr „Do sprawdzenia”. Bez tytułu wpłata idzie na najstarszą zaległość. Tytuły znane są tylko dla miesięcy, których wyciąg zaksięgowano w aplikacji.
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
Sekcja Administracja otwiera się po wpisaniu hasła („Otwórz”) — hasło zna administrator biura; bez internetu nie da się go sprawdzić. Raz otwarta nie pyta ponownie, dopóki aplikacja działa. W środku: **Model AI** (model używany przez wszystkie funkcje AI), **Model Asystenta AI** i **Limit Asystenta AI**, **Skrzynka do wysyłki** (SMTP), **Kopia zapasowa** (eksport, przywracanie, folder kopii), **Użytkownicy** (imię i nazwisko dla każdego konta, kolory osób), **Wysyłka e-Deklaracji** (bramka test/produkcja), **Wysyłka do ZUS** (serwer test/produkcja), **Pliki w chmurze**, **Dostępne konwertery** oraz przełącznik „NIE UŻYWAĆ — POMIŃ AKCEPTACJĘ”, którego nie należy ruszać.`,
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
Po każdej aktualizacji raz pokazuje się okno z opisem zmian. W menu przy „Co nowego” świeci kropka, dopóki nie przeczytasz opisu bieżącej wersji. Na ekranie „Co nowego” wybierasz wersję z listy po lewej — wcześniejsze wersje nie znikają. Każda zmiana ma ścieżkę kliknięć, kroki i to, czego się spodziewać.`,
    },
  ],
};

export const ASYSTENT: PomocModul = {
  id: 'asystent',
  tytul: 'Asystent AI (ten czat)',
  opis: 'Jak działa asystent: co widzi, czego nie robi, prywatność rozmów, limit miesięczny, oceny odpowiedzi.',
  widoki: [],
  sekcje: [
    {
      id: 'co-umie',
      tytul: 'Co umie asystent',
      tresc: `
Asystent odpowiada na pytania o FileFunky na podstawie tej bazy wiedzy i — gdy pytanie tego wymaga — sam zagląda do danych aplikacji: kontrahentów, wspólnot (rachunki, reguły lokali), stanu Pulpitu, historii konwersji i bieżącego ekranu (np. wstrzymanej transakcji w Przeglądzie). Pod odpowiedzią pisze, co sprawdził. **Nigdy niczego nie zmienia** — nie zapisuje, nie usuwa, nie wysyła; daje linki „Przejdź do …”, a decyzję i kliknięcie zostawia Tobie. Gdy czegoś nie wie, mówi to wprost zamiast zgadywać.

Otwierasz go pozycją „Asystent AI” w menu albo ikoną kotka i lamy w prawym dolnym rogu; panel wysuwa się z prawej i nie przerywa pracy (Esc albo krzyżyk go chowa, rozmowa zostaje). Na karcie transakcji w Przeglądzie jest przycisk „Zapytaj asystenta” — wpisuje do panelu pytanie o tę transakcję, które możesz uzupełnić i wysłać; asystent widzi wtedy cały ekran Przeglądu (transakcje, powody wstrzymania, Twoje decyzje).

W panelu: Enter wysyła, Shift+Enter robi nową linię, kwadrat „Zatrzymaj odpowiedź” przerywa pisanie. Ikona zegara u góry to „Twoje rozmowy” (wcześniejsze rozmowy, kosz do usuwania), plus to „Nowa rozmowa”. Gdy wpisujesz pytanie, nad polem pojawia się „Z pomocy — bez AI”: pasujące fragmenty tej bazy wiedzy, które rozwijasz kliknięciem. To wyszukiwanie nie kosztuje nic i działa też po wyczerpaniu limitu.`,
    },
    {
      id: 'prywatnosc',
      tytul: 'Historia rozmów i prywatność',
      tresc: `
Rozmowy zapisują się na Twoim koncie — widzisz je tylko Ty i tylko Ty możesz je usunąć (kosz przy rozmowie). Są w kopii zapasowej i nie kasują się same. Administrator widzi wyłącznie odpowiedzi ocenione 👎 i te, na które asystent nie znał odpowiedzi (z nazwą konta) — żeby poprawiać bazę wiedzy. Oceniaj odpowiedzi 👍/👎; przy 👎 możesz dopisać, co było źle.`,
    },
    {
      id: 'limit',
      tytul: 'Limit miesięczny',
      tresc: `
Asystent ma wspólny dla całego biura miesięczny limit kosztów (domyślnie 20 USD), ustawiany w Ustawienia → Administracja → karta „Asystent AI” → „Limit Asystenta AI”. Tam też „Model Asystenta AI” (Haiku 5.5 — domyślny, tani; Sonnet 5.5 — lepszy przy trudnych pytaniach, ok. 20× droższy), wspólny dla wszystkich komputerów i niezależny od „Model AI” używanego przy konwersji. Limit liczy się od pierwszego dnia miesiąca. Gdy się skończy, asystent mówi o tym i do końca miesiąca działa tylko wyszukiwanie w pomocy. Usunięcie rozmów nie przywraca limitu. Administrator widzi zużycie w bieżącym miesiącu, także z podziałem na osoby.`,
    },
  ],
};
