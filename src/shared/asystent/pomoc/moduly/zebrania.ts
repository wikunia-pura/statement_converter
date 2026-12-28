import type { PomocModul } from '../index';

export const ZEBRANIA: PomocModul = {
  id: 'zebrania',
  tytul: 'Zebrania',
  opis: 'Materiały na zebranie wspólnoty: wersje, zawiadomienie, sprawozdanie finansowe, plan gospodarczy, uchwały, pakiet PDF, zebranie-szablon.',
  widoki: ['zebrania'],
  sekcje: [
    {
      id: 'lista',
      tytul: 'Lista zebrań i skąd się biorą',
      pytania: ['Jak dodać zebranie?', 'Dlaczego nie mogę otworzyć zebrania?', 'Skąd wzięło się to zebranie?'],
      tresc: `
Zebranie powstaje samo, gdy spotkanie w Kalendarzu ma „Potrzebne materiały” (znaczek „z kalendarza” — termin, wspólnota i miejsce idą ze spotkania; zmieniasz je przyciskiem „Zmień dane”, a „Pokaż w Kalendarzu” otwiera to spotkanie). „Nowe zebranie” dodaje zebranie niezależne (znaczek „niezależne”, dane wpisujesz sam). Lista: wyszukiwarka, filtr stanu, sortowanie „Najbliższe najpierw” / „Od najpóźniejszej daty”, odświeżanie. Zebranie, którego spotkanie nie doszło do kroku „Przygotuj”, ma znaczek „Niegotowe” i nie da się go otworzyć. Usunięcie zebrania nie zmienia spotkania i odwrotnie.`,
    },
    {
      id: 'ekran-zebrania',
      tytul: 'Ekran zebrania, wersje i statusy dokumentów',
      pytania: ['Jak zrobić nową wersję zebrania?', 'Co znaczą statusy dokumentów zebrania?'],
      tresc: `
Kliknięte zebranie otwiera się na całym ekranie (Wstecz wraca do listy). U góry pasek **„Wersje materiałów”** (1.0, 1.1…, „aktualna”), pod nim zakładki: **Podsumowanie**, **Zawiadomienie o zebraniu**, **Sprawozdania finansowe**, **Plan gospodarczy**, **Uchwały**.

Każdy z czterech dokumentów (zawiadomienie, sprawozdanie, plan, uchwały) oznaczasz jako gotowy osobno — w ramce „Status” na dole zakładki kliknij „Przygotowane”. Wersja jest przygotowana, gdy wszystkie cztery są gotowe; stan jest wspólny z kartą spotkania w Kalendarzu. „Dodaj poprawki” tworzy nową wersję jako kopię poprzedniej (z jej połączeniami pozycji i uchwałami; materiały spotkania wracają do „Przygotuj”), „Usuń wersję” usuwa niepotrzebną (jedynej wersji nie da się usunąć — wtedy usuwa się całe zebranie). „Zmień dane” zmienia termin, miejsce i wspólnotę zebrania.`,
    },
    {
      id: 'podsumowanie-pakiet',
      tytul: 'Podsumowanie i pakiet PDF',
      pytania: ['Jak pobrać wszystkie dokumenty zebrania w jednym PDF?', 'Jak zrobić pakiet na zebranie?'],
      tresc: `
Zakładka **Podsumowanie**: wiersz każdej części („Gotowe”, „Do uzupełnienia”, „Brak” — klik przenosi do zakładki), „Sprawozdanie finansowe w skrócie” (kafelki i ważne uwagi) i „Plan gospodarczy na <rok> rok w skrócie” (stawki zaliczek A i B za m², koszty, remonty z funduszu, kredyt, stan funduszu na koniec roku).

**Pakiet PDF do wysyłki**: przełącznikami wybierasz części (zawiadomienie, sprawozdanie z akapitem wstępnym albo bez, plan, uchwały) i „Pobierz pakiet PDF” — strona tytułowa ze spisem i liczbami, numeracja stron w całym pliku, zapis do Pobranych („Materiały na zebranie - {wspólnota} - {data}.pdf”). Zawiadomienia z pustymi polami nie da się włączyć.`,
    },
    {
      id: 'sprawozdanie',
      tytul: 'Sprawozdanie finansowe w zebraniu',
      pytania: ['Jak dodać sprawozdanie finansowe do zebrania?', 'Jak podpiąć sprawozdanie do zebrania?'],
      tresc: `
Sprawozdania wgrywa się **tylko w module Sprawozdania** (plik „RozliczenieWsp” z vDom). Zebranie się z nim **wiąże** (nie trzyma kopii): samo, gdy wspólnota ma zapamiętany numer z vDom i przed datą zebrania jest dokładnie jedno najnowsze sprawozdanie (najwyżej rok wcześniej); inaczej „Powiąż” albo „Wybierz sprawozdanie”. Przy powiązanym: „Otwórz w Sprawozdaniach”, „Zmień”, „Odłącz”.

W zebraniu (dla tej wersji) możesz:
- **Połączone pozycje** — „Połącz pozycje”: kilka pozycji jednej sekcji w jedną z nową nazwą (suma kwot). „Rozłącz” cofa.
- **Podkategorie** — „Dodaj podkategorię”: pogrubiony nagłówek z sumą, pod nim wcięte pozycje.
- **Zaproponuj (AI)** przy obu — każdą propozycję „Akceptuj”, „Zmień” albo „Odrzuć”; nic nie zapisuje się bez akceptacji.
- **Akapit wstępny** — domyślnie pusty; „Wygeneruj akapit” (AI, z opcjonalnymi wskazówkami) albo wpisz sam, potem „Zapisz”. Kafelki i ważne uwagi są zawsze wyliczane z kwot.
- **Pobierz PDF / Excel** (pomijane są pozycje z samymi zerami; przełącznik „Akapit wstępny w PDF”).

Gdy nowszy wydruk nie ma którejś pozycji, połączenie/podkategoria jest „Nieaktualne” i pomijane.`,
    },
    {
      id: 'plan',
      tytul: 'Plan gospodarczy w zebraniu',
      pytania: ['Jak przygotować plan gospodarczy na zebranie?', 'Jak wyliczyć nową stawkę zaliczki?'],
      tresc: `
Najpierw powiąż sprawozdanie, potem zakładka **Plan gospodarczy** → „Wzrost kosztów łącznie (%)” → „Utwórz plan” (na rok po okresie sprawozdania; okres krótszy niż rok jest przeliczany na cały rok).

- Część I (zaliczka „A”): pozycje to **kopia pozycji sprawozdania** (z połączeniami i podkategoriami), każda z kwotą planu: koszt = zeszłoroczny × wzrost, zaokrąglony w górę do kroku z „Ustawień planu”; przychód zaokrąglony w dół; zwrot → 0. Znaczek „+<procent>” przy pozycji ustawia jej własny wzrost. „Dodaj pozycję” — na nowy wydatek. „Remonty bieżące” nie wyrównują już planu same — plan pokazuje różnicę.
- Część II (zaliczka „B”): fundusz remontowy, remonty z funduszu, „Dodaj spłatę kredytu” / „Dodaj inne wpływy”.
- Stawki: „Ustaw tę stawkę” (stawka bilansująca część I), „Zmiana stawki w ciągu roku” („Nowa stawka od:”), „Zaproponuj z AI” (propozycja z uzasadnieniem — „Zastosuj” / „Odrzuć”; uzasadnienie nie idzie na wydruk).
- Nagłówek: powierzchnie **z adresu** wspólnoty („Edytuj powierzchnie” w okienku, „Pobierz z adresu”, gdy w Adresach się zmieniły).
- Gdy sprawozdanie się zmieni: „Przegeneruj pozycje” (układ wg sprawozdania, kwoty zachowane). „Przelicz ze sprawozdania” liczy wszystkie kwoty od nowa.
- „Zapisz plan” (plakietka „Niezapisane zmiany”; „Odrzuć zmiany”), potem „Pobierz PDF” / „Pobierz Excel” (sumy jako formuły). PDF i Excel powstają z zapisanego planu. „Usuń plan” jest pod „⋯”.

Ustawienia planu (wspólne): numer uchwały przyjmującej plan ({rok} zamienia się na rok planu) i zaokrąglenie kosztów.`,
    },
    {
      id: 'uchwaly',
      tytul: 'Uchwały',
      pytania: ['Jak dodać uchwałę do zebrania?', 'Jak przygotować projekt uchwały?'],
      tresc: `
Zakładka **Uchwały** → „Dodaj uchwały”: zaznaczone są wszystkie szablony typu „Uchwała” (Mailing → Szablony) — odznacz zbędne i „Dodaj wybrane (N)”. Każda uchwała to kopia szablonu (zmiany w szablonie jej nie ruszają). Data, godzina i miejsce czytają się z kalendarza na bieżąco. Pozostałe pola uzupełniasz klikając je w tekście („Podgląd” albo tytuł). „Pobierz PDF” / „Pobierz wszystkie (PDF)” — uchwała z pustym polem nie wyjdzie. Kolejność zmieniasz przeciąganiem za uchwyt; „⋯”: przesuń, duplikuj, usuń. Wskazówka: temat szablonu „Uchwała nr {{Numer uchwały}} w sprawie …” daje czytelny tytuł na liście.`,
    },
    {
      id: 'zawiadomienie',
      tytul: 'Zawiadomienie o zebraniu (zakładka)',
      pytania: ['Gdzie jest zawiadomienie w zebraniu?', 'Jak zmienić treść zawiadomienia o zebraniu?'],
      tresc: `
Zakładka **Zawiadomienie o zebraniu**: dane zebrania, stan wersji, opis zmian i edytor zawiadomienia (ten sam co w Kalendarzu — szablon typu „Zawiadomienie o zebraniu”, pola z kalendarza i z zebrania, „Pobierz PDF”, „Pobierz e-mail”, „Wyślij”). „Usuń zawiadomienie” usuwa je z tej wersji.`,
    },
    {
      id: 'szablon',
      tytul: 'Zebranie-szablon',
      pytania: ['Jak zrobić zebranie-szablon?', 'Jak użyć tych samych dokumentów w wielu zebraniach?'],
      tresc: `
Ramka „Zebranie-szablon” na liście: wybierz wspólnotę, której zebranie jest wzorem. Nowe zebrania dostają od razu jego **zawiadomienie i uchwały** (z treścią i wartościami pól), a nowy plan — jego **wzrost kosztów** i własne wzrosty pozycji. Każda część pochodzi z najnowszego zebrania wspólnoty-wzoru, które ją ma. „Zastosuj do istniejących…” wgrywa wybrane części do bieżącej wersji zaznaczonych zebrań (filtr „Puste” / „Z danymi”; przed nadpisaniem pyta; nadpisany gotowy dokument wraca do przygotowania). Krzyżyk wyłącza szablon.`,
    },
  ],
};

export const SPRAWOZDANIA: PomocModul = {
  id: 'sprawozdania',
  tytul: 'Sprawozdania',
  opis: 'Biblioteka sprawozdań finansowych wszystkich wspólnot z vDom (RozliczenieWsp): wgrywanie, podgląd, PDF/Excel, powiązania z zebraniami.',
  widoki: ['sprawozdania'],
  sekcje: [
    {
      id: 'wgrywanie',
      tytul: 'Wgrywanie sprawozdań z vDom',
      pytania: ['Jak wgrać sprawozdanie z vDom?', 'Jak zaimportować sprawozdanie finansowe?'],
      tresc: `
„Wgraj plik z vDom” → wskaż PDF „RozliczenieWsp” (PDF z tekstem zapisany z vDom, nie skan). Jeden plik ma sprawozdania wielu wspólnot — wszystkie trafiają na listę. Nowszy wydruk tej samej wspólnoty za ten sam okres **zastępuje** poprzedni i od razu pojawia się w powiązanych zebraniach. Gdy aplikacja nie dopasuje wspólnoty, wybierasz ją ręcznie, a numer z vDom zostaje zapamiętany.`,
    },
    {
      id: 'lista',
      tytul: 'Lista i ekran sprawozdania',
      pytania: ['Gdzie są sprawozdania wspólnoty?', 'Jak edytować sprawozdanie?'],
      tresc: `
Lista pokazuje najnowszy okres (inny wybierzesz obok wyszukiwarki) i filtr „Powiązane z zebraniem” / „Niezależne”. Ekran sprawozdania: dane, akapit wstępny (tu tylko do odczytu — własny tekst ustawia się w zebraniu), „Pozycje sprawozdania” w sekcjach („Tylko ujemne”, wyszukiwanie), pobieranie PDF i Excel, lista zebrań, które je pokazują. Listami „Wspólnota” i „Okres” u góry przełączasz się bez wracania. Sprawozdania powiązanego z zebraniem nie usuniesz — najpierw odłącz je w zebraniu. Sprawozdania są też źródłem CIT-8.`,
    },
    {
      id: 'usuwanie-i-bledy',
      tytul: 'Usuwanie sprawozdania i typowe problemy',
      pytania: ['Jak usunąć sprawozdanie?', 'Sprawozdanie się nie wczytuje', 'Sprawozdanie ma błędne kwoty'],
      tresc: `
- **Usunięcie**: otwórz sprawozdanie i kliknij „Usuń” (z potwierdzeniem „Usunąć sprawozdanie wspólnoty … za okres …?”). Przy sprawozdaniu powiązanym z zebraniem przycisk „Usuń” jest nieaktywny, a po najechaniu pokazuje „Powiązane z zebraniem — odłącz je najpierw w Zebraniach”. Pomyłkowo wgrany plik nie wymaga usuwania, jeśli chodzi o ten sam okres — nowszy wydruk po prostu zastąpi poprzedni.
- **Skąd jest sprawozdanie**: filtr „Źródło” rozróżnia „Z Zebrań” (wgrane w zebraniu) i „Dodane tutaj” (wgrane w tym module); na ekranie sprawozdania widać też, z jakiego pliku, kiedy i przez kogo zostało wgrane oraz numer wspólnoty w vDom.
- **„Plik … nie zawiera żadnego sprawozdania z numerem wspólnoty i okresem”**: to nie jest wydruk „RozliczenieWsp” (albo to skan bez warstwy tekstu). Zapisz go z vDom ponownie jako PDF z tekstem.
- **Lista pusta**: wgraj plik „Wgraj plik z vDom” — do tego czasu zebrania nie mają z czym się powiązać.`,
    },
  ],
};

export const PLANY: PomocModul = {
  id: 'plany',
  tytul: 'Plany gospodarcze',
  opis: 'Plany gospodarcze wszystkich wspólnot: z zebrań i samodzielne (dla wspólnot bez zebrania).',
  widoki: ['plany'],
  sekcje: [
    {
      id: 'modul',
      tytul: 'Moduł Plany gospodarcze',
      pytania: ['Co to jest plan gospodarczy?', 'Gdzie są plany gospodarcze?'],
      tresc: `
Zbiera plany ze wszystkich zebrań (źródło prawdy — „Otwórz w Zebraniach” przenosi do edycji) i pozwala utworzyć plan dla wspólnoty bez zebrania: „Nowy plan” → wspólnota, „Okres sprawozdania”, „Założenia” (wzrost kosztów) → „Utwórz plan”. Gdy Zebrania mają już plan tej wspólnoty na ten rok, okno proponuje „Pokaż plan”. Plan samodzielny ma zakładki **Sprawozdania finansowe** (połączenia, podkategorie, wstęp — jak w zebraniu, tylko dla tego planu) i **Plan gospodarczy** (ten sam edytor co w zebraniu). W PDF planu spoza zebrania datę zebrania wpisujesz ręcznie. Gdy później w Zebraniach powstanie plan tej wspólnoty na ten rok, plan samodzielny dostaje znaczek „zastąpiony” (do wglądu, można usunąć).`,
    },
    {
      id: 'lista',
      tytul: 'Lista planów i co można edytować',
      pytania: ['Jak zmienić plan gospodarczy?', 'Dlaczego nie mogę edytować planu?'],
      tresc: `
Lista pokazuje plany wszystkich wspólnot, z filtrem po roku („Wszystkie lata”) i wyszukiwarką. Przy każdym planie widać jego **źródło**: plan z Zebrań (źródło prawdy — tutaj tylko go **podglądasz i pobierasz**, zmienisz go w Zebraniach, w wersji materiałów, którą wskazuje komunikat nad planem) albo plan utworzony tutaj (ten edytujesz i usuwasz — usunięcie jest z potwierdzeniem). Plan samodzielny z znaczkiem „zastąpiony” przestaje obowiązywać, bo Zebrania mają już plan tej wspólnoty na ten rok.`,
    },
    {
      id: 'nowy',
      tytul: 'Jak powstaje nowy plan i na jaki rok',
      pytania: ['Jak zrobić nowy plan gospodarczy?', 'Na jaki rok powstaje plan?'],
      tresc: `
„Nowy plan” bierze **sprawozdanie z biblioteki** (moduł Sprawozdania): wybierasz wspólnotę, potem „Okres sprawozdania”, a aplikacja sama liczy rok planu — to **rok następny po okresie sprawozdania** (okno pokazuje „Plan na … rok”). „Założenia” to wzrost kosztów, który nakładasz na pozycje. Gdy w bibliotece nie ma jeszcze żadnego sprawozdania, okno podpowiada, żeby najpierw wgrać plik z vDom w Sprawozdaniach. Jeśli Zebrania mają już plan tej wspólnoty na ten rok, okno nie tworzy drugiego — proponuje „Pokaż plan”.`,
    },
    {
      id: 'brak-sprawozdania',
      tytul: 'Plan bez sprawozdania w bibliotece',
      pytania: ['Plan nie ma sprawozdania, co zrobić?', 'Co znaczy „Brak sprawozdania w module Sprawozdania”?'],
      tresc: `
Gdy sprawozdanie, z którego powstał plan, zostało potem usunięte z modułu Sprawozdania, plan nadal się otwiera, ale nad nim pojawia się komunikat „Brak sprawozdania w module Sprawozdania”. Wgraj to sprawozdanie ponownie — dopiero wtedy możesz łączyć pozycje, tworzyć podkategorie i pisać wstęp.`,
    },
  ],
};
