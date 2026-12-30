import type { PomocModul } from '../index';

/**
 * The everyday tasks, by the question a person asks — the other modules go by
 * screen. It rides whole in EVERY prompt (MODULY_STALE, prompt.ts), whatever
 * view the question comes from, so it stays short (the limit is in
 * pomoc.test.ts): the usual way in a few steps and where to go; the details,
 * the exceptions and the reasons belong to the feature's own module. A task any
 * new employee will ask about gets its line here in the change that adds it.
 */
export const PORADNIK: PomocModul = {
  id: 'poradnik',
  tytul: 'Najczęstsze zadania — jak to zrobić',
  opis: 'Codzienna praca po kolei: od wyciągu do DOM, co znaczą kolory i litery, urlop w kalendarzu, gdzie co zrobić, jak cofnąć pomyłkę, czego aplikacja nie robi.',
  widoki: [],
  sekcje: [
    {
      id: 'wyciag-do-dom',
      tytul: 'Od wyciągu z banku do DOM (konwersja i księgowanie)',
      pytania: [
        'Jak przekonwertować wyciąg z banku?',
        'Jak zaksięgować wyciąg?',
        'Jak zrobić plik do DOM?',
        'Od czego zacząć księgowanie miesiąca?',
      ],
      tresc: `
**Zwykła droga** (wyciągi leżą w folderze wyciągów):
1. Pobierz wyciągi z bankowości i zapisz je w folderze wyciągów (folder ustawiasz raz: Ustawienia → Foldery).
2. Menu **Księgowania** → wybierz **miesiąc, za który jest wyciąg** → **„Znajdź pliki księgowe”**. Aplikacja sama przypisze pliki do wspólnot po numerze rachunku.
3. Przy wspólnocie kliknij **K** (konwertuj) → w oknie „Konwertuj”. Kilka wspólnot naraz: zaznacz je → „Konwertuj zaznaczone”.
4. Gdy coś wymaga decyzji, otworzy się **Przegląd transakcji** — potwierdź albo popraw pozycje i zakończ. Musisz coś sprawdzić w innym widoku? Kreska obok krzyżyka zwija przegląd do paska na dole, decyzje zostają.
5. Plik „Księgowość” z Folderu wyjściowego wgraj do systemu DOM (robisz to w DOM, nie w FileFunky).
6. Wróć do Księgowań i kliknij **Z** — wspólnota jest oznaczona jako zaksięgowana (zielony ✓).

**Pojedynczy plik spoza folderu** (np. z maila): Księgowania → miesiąc wyciągu → przy wspólnocie ikona wrzucania wyciągu (po prawej od przycisku uwagi) → upuść plik → „Konwertuj”. Dalej tak samo, od kroku 4.

Wyciąg musi być plikiem do importu z banku (np. XML, MT940), nie samym PDF-em. PDF tylko się do niego dołącza.`,
    },
    {
      id: 'kolory-i-znaki',
      tytul: 'Co znaczą kolory, kółka i litery przy wspólnocie',
      pytania: [
        'Co oznacza szara kropka przy wspólnocie?',
        'Co znaczy szare kółko?',
        'Co znaczą kolory w Księgowaniach?',
        'Co to jest K i Z przy wspólnocie?',
      ],
      tresc: `
W Księgowaniach i w okienkach Pulpitu, przy nazwie wspólnoty:
- **szare kółko (kropka) z zerem** — w tym miesiącu nie ma jeszcze żadnego pliku księgowego: nic nie skonwertowano i nic nie czeka. Zwykle brakuje wyciągu → pobierz go i „Znajdź pliki księgowe”, a gdy nie ma czego księgować — oznacz wspólnotę jako nieksięgowalną;
- **pomarańczowe** — wyciąg czeka na konwersję (**K**) albo gotowy plik czeka na oznaczenie w DOM (**Z**);
- **czerwone** — błąd konwersji albo uszkodzony plik; rozwiń wiersz, żeby zobaczyć powód;
- **zielone** — wszystko w DOM.

Przycisk po prawej: **K** konwertuje, **Z** oznacza jako zaksięgowane w DOM, **zielony ✓** = zrobione (klik cofa), **kreska** = nie ma pliku, **przekreślone kółko** = oznacz jako nieksięgowalną. Na Pulpicie te same stany pokazuje kolorowy pasek w widżecie Księgowania (szary = brak wyciągu).`,
    },
    {
      id: 'nieobecnosc',
      tytul: 'Urlop, nieobecność, przypomnienie — gdzie wpisać',
      pytania: [
        'Jak wpisać nieobecność w kalendarzu?',
        'Gdzie dodać urlop?',
        'Jak zaznaczyć, że kogoś nie będzie w pracy?',
        'Jak ustawić przypomnienie?',
      ],
      tresc: `
**Nieobecność albo urlop**: aplikacja nie ma osobnej funkcji urlopów, ale da się to wpisać do wspólnego Kalendarza jako zwykły wpis:
1. Raz, na początek: Kalendarz → zakładka **Typy spotkań** → „Dodaj typ”, np. „Nieobecność”, z własnym kolorem (bez liczby dni na materiały).
2. Kalendarz → dwuklik w dzień (albo „Nowe spotkanie”) → Typ „Nieobecność”, nazwa np. „Urlop — Anna”, data i **Godzina od** (wymagana, np. 8:00). Wspólnotę zostaw pustą.
Wpis widzi **całe biuro**, więc nie podawaj powodu nieobecności. Jeden wpis to jeden dzień — na kolejne dni sklonuj go (ikona dwóch kartek) i zmień datę. Filtr typu nad kalendarzem pokaże same nieobecności.

**Przypomnienie dla siebie albo kogoś**: Zadania → „Dodaj zadanie” z osobą i terminem. Osoba dostaje powiadomienie o przypisaniu i gdy termin minie.`,
    },
    {
      id: 'gdzie-co-zrobic',
      tytul: 'Gdzie co zrobić — najkrótsza droga',
      pytania: [
        'Gdzie to znajdę w aplikacji?',
        'Od czego zacząć w FileFunky?',
        'Gdzie się wysyła pisma do ZGN?',
        'Jak przygotować zebranie wspólnoty?',
      ],
      tresc: `
- **Co mam dziś do zrobienia** → Pulpit, lista „Wymaga uwagi”; przełącznik „Moje” zostawia tylko Twoje sprawy.
- **Nowa wspólnota** → Adresy → „Dodaj adres”; wpisz numery rachunków z typem konta, bo po nich aplikacja rozpoznaje wyciągi.
- **Nauczyć aplikację, kto płaci za który lokal** → Adresy → „Reguły lokali” przy wspólnocie (fraza, np. nazwisko → lokal) albo od razu przy wpłacie w Przeglądzie transakcji.
- **Nauczyć aplikację dostawcy** → Kontrahenci → dodaj wpis albo dopisz „Nazwy alternatywne” z opisów banku.
- **Zebranie**: Kalendarz → „Nowe spotkanie” z typem, wspólnotą i „Potrzebne materiały” → dokumenty (sprawozdanie, plan, uchwały, zawiadomienie) przygotujesz w Zebraniach.
- **Pismo mailem** (np. do ZGN o zaliczkach) → Mailing → Wysyłka: typ, szablon, wspólnoty, podgląd, „Wyślij”.
- **Zadanie dla kogoś** → Zadania → „Dodaj zadanie”. Treść zadania pod ręką w innych widokach → karta zadania → „Otwórz w oknie”. **Mail do załatwienia** → Poczta.
- **Napisać do kogoś z biura** → menu **Czat**. Zielona kropka przy osobie = jest teraz przy komputerze. Ptaszki przy Twojej wiadomości: jeden = nikt nie odczytał, dwa fioletowe = odczytali wszyscy.
- **Podpis kartą** → Podpis kwalifikowany. **DN-1, CIT-8, PIT, ZUS** → Podatki. **Zaległości lokatora w sądzie** → Pozwy sądowe. **Kominiarz, gaz, prąd** → Przeglądy.
- **Coś nie działa** → przeczytaj okno błędu; „Zapytaj Pana Funky” w tym oknie wpisze jego treść do czatu.`,
    },
    {
      id: 'cofanie',
      tytul: 'Jak cofnąć pomyłkę',
      pytania: [
        'Jak cofnąć zaksięgowanie?',
        'Kliknąłem przez pomyłkę, jak to cofnąć?',
        'Jak usunąć złą konwersję?',
        'Skonwertowałam na złe konto, co teraz?',
      ],
      tresc: `
W Księgowaniach (wszystko poniżej da się cofnąć):
- **Z kliknięte za wcześnie** → kliknij zielony ✓ przy wspólnocie (zdejmuje oznaczenia) albo „Zdejmij” przy jednym pliku.
- **Zła albo podwójna konwersja** → rozwiń wspólnotę → „⋯” przy konwersji → „Odrzuć” (plik zostaje na dysku, „Przywróć” cofa). Nie ma „Odrzuć”? Plik jest oznaczony w DOM — najpierw kliknij przy nim „Zdejmij”. Potem skonwertuj wyciąg jeszcze raz, z właściwym typem konta.
- **Wyciąg przypięty do złej wspólnoty** → „⋯” przy wyciągu → „Odepnij”; popraw numer rachunku w Adresach i zeskanuj ponownie.
- **Nieksięgowalna przez pomyłkę** → kliknij znak „Nieksięgowalna”.

Zdjęcie oznaczenia w FileFunky nie usuwa niczego z systemu DOM — jeśli plik już tam wgrano, popraw to w DOM. Zadanie odłożysz do archiwum („Przywróć z archiwum” cofa), ale usunięcia spotkania w Kalendarzu cofnąć się nie da.`,
    },
    {
      id: 'czego-nie-robi',
      tytul: 'Czego aplikacja nie robi (i co zamiast tego)',
      pytania: [
        'Czy aplikacja sama pobiera wyciągi z banku?',
        'Czy FileFunky wysyła pliki do DOM?',
        'Jak zmienić swoje hasło?',
        'Czy jest wersja na telefon?',
      ],
      tresc: `
- **Nie łączy się z bankiem** — wyciągi pobierasz z bankowości i zapisujesz w folderze wyciągów.
- **Nie wysyła niczego do systemu DOM** — plik księgowy wgrywasz tam ręcznie; „Z” to tylko oznaczenie, że to zrobiono.
- **Nie konwertuje wyciągu, który jest tylko w PDF** — potrzebny jest plik z banku (XML, MT940 i in.).
- **Nie ma ewidencji urlopów ani czasu pracy** — nieobecność wpisz do Kalendarza jako zwykły wpis.
- **Kalendarz nie wysyła zaproszeń i nie ma wydarzeń cyklicznych** — wpis klonujesz na inny dzień.
- **Nie zmienisz w niej hasła ani nie założysz konta** — robi to administrator biura.
- **Nie importuje wspólnot z Excela** — Adresy mają własny format tekstowy (TXT).
- **Działa na komputerze** (Windows, macOS), nie na telefonie.
- **Nie ma „cofnij” dla wszystkiego** — kasowanie zwykle pyta o potwierdzenie, a wspólne dane kasuje się wszystkim.`,
    },
  ],
};
