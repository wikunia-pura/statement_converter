import type { PomocModul } from '../index';

export const SLOWNIK: PomocModul = {
  id: 'slownik',
  tytul: 'Słowniczek pojęć',
  opis: 'Skróty i pojęcia używane w aplikacji i w biurze: DOM, vDom, IMPEX, SWRK, ZGN, KEDU, Płatnik, PAdES/XAdES, UPO, konta księgowe, typy kontrahentów.',
  widoki: [],
  sekcje: [
    {
      id: 'ksiegowosc',
      tytul: 'Księgowość i systemy biura',
      pytania: ['Co to jest DOM?', 'Co znaczy SWRK?', 'Co to jest vDom?'],
      tresc: `
- **DOM** — program księgowy biura, do którego trafiają pliki z Konwertera. „Zaksięgowane w DOM” w Księgowaniach = ktoś wczytał plik do DOM-u i zaznaczył to w aplikacji.
- **vDom** — program, z którego pochodzą sprawozdania finansowe wspólnot (Excel); numer wspólnoty z vDom (nr wsp.) łączy sprawozdanie z planem gospodarczym.
- **IMPEX** — folder (Ustawienia → Foldery), do którego trafiają pliki TXT z odczytów liczników, gotowe do wczytania do systemu.
- **SWRK** — indywidualne rachunki wirtualne mieszkańców; wpłaty na nie rozlicza moduł „Scalanie wpłat”, nie Konwerter.
- **Homebanking** — pliki poleceń przelewu eksportowane z banku; moduł Homebanking scala je per bank.
- **Konta** — numer konta księgowego zależy od typu konta wspólnoty (Adresy → „Typy kont”): symbol konta bankowego i prefiks lokali (np. 131-1 dla rachunku, 204 dla rozrachunków z lokalami). Dokładne symbole bierz z Adresy → Typy kont albo narzędzia „slowniki”, nie zgaduj.
- **235-1 (konto wyjaśnień)** — specjalne konto „Do wyjaśnienia”, nie fundusz remontowy. Akcja „Do wyjaśnienia (235-1)” na ekranie przeglądu księguje pozycję na to konto zamiast zostawić ją jako NIEROZPOZNANE: przy przychodzie znaczy „nie wiadomo, za który lokal”, przy wydatku „nie wiadomo, który kontrahent”. Pozycja jest zaksięgowana i czeka na wyjaśnienie.
- **Wspólnota** — nazwa wspólnoty mieszkaniowej; to rekord w „Adresach”. **Lokal** — mieszkanie/lokal użytkowy z numerem; wpłaty przypisuje się do lokali przez reguły lokali (frazy płatników).
- **Kontrahent** — wpis w słowniku Kontrahenci (dostawca, wykonawca, bank…). **Typ kontrahenta** (np. „Pozostałe przychody”, „Pozostałe koszty”, „Kontrahent”) decyduje, czy przelew przychodzący albo wychodzący może być dopasowany automatycznie. Typ „Przelewy między własnymi kontami” to przelewy wspólnoty z jednego jej konta na drugie.
- **CRDT / DBIT** — oznaczenia kierunku operacji w wyciągach bankowych w formacie XML: CRDT (credit) = uznanie, czyli wpływ na rachunek wspólnoty (wpłata); DBIT (debit) = obciążenie, czyli wydatek (przelew wychodzący). Aplikacja pokazuje to jako „wpływ” i „wydatek”; kierunek decyduje, czy transakcję można dopasować do kontrahenta, czy do lokalu.
- **Zaliczki** — miesięczne zaliczki mieszkańców na koszty; „Podsumowanie zaliczek” czyta ich PDF-y.
- **Noty (świadczenia)** — korekty rozliczeń zamieniane na noty obciążeniowe/uznaniowe w Excelu.`,
    },
    {
      id: 'urzedy',
      tytul: 'Urzędy, podatki, podpis',
      pytania: ['Co to jest UPO?', 'Co to jest XAdES?', 'Co znaczy korekta deklaracji?'],
      tresc: `
- **ZGN** — Zarząd Gospodarowania Nieruchomościami, jednostka miejska będąca członkiem wspólnoty; w aplikacji: Adresy → „ZGN” (jednostki z e-mailem i pełnomocnicy), adresaci Mailingu i uczestnicy spotkań.
- **DN-1 / ZDN-1** — deklaracja i załącznik do deklaracji na podatek od nieruchomości.
- **CIT-8, CIT-8/O** — roczne zeznanie podatku dochodowego od osób prawnych wspólnoty i załącznik o darowiznach.
- **PIT-11, PIT-4R** — informacja o dochodach osoby (np. członka zarządu, dozorcy) i roczna deklaracja płatnika zaliczek.
- **ZUS: ZUA, ZZA, ZWUA, ZCNA, DRA, RCA, RSA** — zgłoszenie do ubezpieczeń (ZUA — pełne, ZZA — tylko zdrowotne), wyrejestrowanie (ZWUA), zgłoszenie członka rodziny (ZCNA), deklaracja rozliczeniowa (DRA) z raportami imiennymi (RCA — składki, RSA — przerwy i świadczenia).
- **KEDU / Płatnik** — format plików wymiany z programem Płatnik (ePłatnik) ZUS; aplikacja je importuje i generuje.
- **e-Deklaracje / UPO** — bramka ministerstwa finansów do składania deklaracji; UPO = urzędowe poświadczenie odbioru, które aplikacja sprawdza sama po wysyłce. **UPL-1** — pełnomocnictwo wspólnoty dla biura do składania deklaracji. **ZUS-PEL** — pełnomocnictwo do ZUS.
- **EWD** — ścieżka wysyłki dokumentów do ZUS prosto z aplikacji (jeden PIN, potwierdzenia pobierane same).
- **Szafir / karta kwalifikowana** — karta z podpisem kwalifikowanym; wymaga zainstalowanego Szafira 2. **PIN** nie jest zapisywany.
- **PAdES / XAdES** — rodzaje podpisu: PAdES dla PDF-ów, XAdES dla XML-i (deklaracje).
- **Korekta** — ponowne złożenie deklaracji ze zmianami (cel „Korekta” + uzasadnienie).
- **Odsetki ustawowe za opóźnienie** — liczone w Pozwach sądowych ze stawek NBP (stopa referencyjna + 5,5 p.p.). **EPU** — elektroniczne postępowanie upominawcze (tryb pozwu).`,
    },
    {
      id: 'aplikacja',
      tytul: 'Pojęcia z samej aplikacji',
      pytania: ['Co to jest nieksięgowalna i niepełny miesiąc?', 'Czym różni się uwaga od priorytetu?'],
      tresc: `
- **Pulpit** — pierwszy ekran: liczniki, „Wymaga uwagi”, powiadomienia i widżety (moduł „Pulpit — dashboard”).
- **Księgowania** — zakładka „Księgowania” w menu Księgowania (dawniej Konwerter): lista wspólnot na wybrany miesiąc ze stanem pracy (szare kółko, zielone, błąd…). Dawniej nazywana Pulpitem. **Szare kółko (szara kropka)** przy wspólnocie = brak pliku księgowego w tym miesiącu. Pełne znaczenie oznaczeń: moduł „Księgowania (lista wspólnot w miesiącu)”.
- **Przegląd transakcji** — ekran, na którym akceptujesz lub poprawiasz wstrzymane wpłaty przed wygenerowaniem pliku. Strażniki (np. ucięte pole, sklejona nazwa) wstrzymują transakcję do przeglądu.
- **Nieksięgowalna** — wspólnota oznaczona na jeden miesiąc jako „nic do księgowania” (np. bank nie przysłał wyciągu).
- **Niepełny miesiąc** — pliki wspólnoty nie pokrywają wszystkich dni miesiąca.
- **Nakładające się wyciągi** — dwa wyciągi tego samego konta obejmują te same dni (np. jeden do 18., drugi od 15.); operacje z tych dni mogą zostać zaksięgowane podwójnie.
- **Priorytet** — kolejka wspólnot do zrobienia najpierw (z notatką). **Uwaga** — notatka przy wspólnocie w Księgowaniach, otwarta do rozwiązania; w uwagach i priorytetach można oznaczać osoby znakiem @.
- **Kto księguje** — przypisanie osoby do wspólnoty na dany miesiąc.
- **Reguła lokalu** — fraza z opisu przelewu przypisana do lokalu wspólnoty (Adresy).
- **Pan Funky** — ten asystent. **Baza wiedzy** — opisy modułów, z których korzysta.
- **Nazwy alternatywne** — inne zapisy nazwy wspólnoty albo kontrahenta, którymi bank opisuje przelewy.`,
    },
  ],
};
