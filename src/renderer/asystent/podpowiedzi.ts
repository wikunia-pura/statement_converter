import type { Language } from '../translations';

/**
 * Questions the empty panel offers — a nudge for what the assistant can do.
 * Each must be answerable from the knowledge base or the read-only tools.
 *
 * The panel shows a few for the view it was opened on, topped up with random
 * ones from the shared pool (every module in the app), so a person sees a
 * different mix each time and can reshuffle with "More ideas".
 */

/** How many chips the empty panel shows. */
const ILE = 6;

/** Questions tied to one view, shown first. */
const PL_WIDOK: Record<string, string[]> = {
  pulpit: [
    'Które wspólnoty w tym miesiącu nie mają jeszcze zaksięgowanych wyciągów?',
    'Co oznaczają kolory na kafelkach Pulpitu?',
    'Mam wspólnotę bez pliku — co mogę zrobić?',
  ],
  converter: [
    'Dlaczego transakcja trafiła do przeglądu?',
    'Co zrobić z wyciągiem, którego bank nie jest rozpoznany?',
    'Jak aplikacja rozpoznaje, na który lokal jest wpłata?',
  ],
  adresy: [
    'Jak dodać regułę lokalu dla wpłat z nietypowym tytułem?',
    'Do czego służą typy kont?',
    'Jak dodać nowe konto bankowe wspólnoty?',
  ],
  kontrahenci: [
    'Jak dodać kontrahenta, żeby jego faktury rozpoznawały się same?',
    'Czym różnią się typy kontrahentów?',
    'Jak nauczyć aplikację nazwy alternatywnej kontrahenta?',
  ],
  mailing: [
    'Jak wysłać mailing do wszystkich właścicieli ze wspólnoty?',
    'Jak dodać pole dynamiczne do szablonu?',
    'Gdzie znajdę historię wysyłek i błędy?',
  ],
  zebrania: [
    'Jak przygotować materiały na zebranie?',
    'Skąd biorą się dane sprawozdania w zebraniu?',
    'Jak dodać uchwałę do zebrania?',
  ],
  podatki: [
    'Jak przygotować DN-1 dla wspólnoty?',
    'Skąd CIT-8 bierze kwoty?',
    'Jak wysłać PIT-11 do urzędu?',
  ],
  kalendarz: [
    'Jak dodać nowe spotkanie i wysłać zawiadomienie?',
    'Czym jest termin wstępny, a czym zmieniony?',
  ],
  zadania: [
    'Jak działają filtry na tablicy zadań?',
    'Jak dodać komentarz albo załącznik do zadania?',
  ],
  podsumowanie: [
    'Jak zrobić podsumowanie zaliczek?',
    'Do czego służy pamięć odczytów?',
  ],
  noty: ['Jak zrobić noty świadczenia?'],
  scalanie: [
    'Jak scalić wpłaty w SWRK?',
  ],
  homebanking: [
    'Jak scalić pliki Homebanking?',
  ],
  odczyty: [
    'Jak przekonwertować odczyty liczników?',
  ],
  podpis: [
    'Jak podpisać pliki podpisem kwalifikowanym?',
  ],
  pozwy: [
    'Jak przygotować pozew sądowy?',
  ],
  sprawozdania: [
    'Jak przygotować sprawozdanie wspólnoty?',
    'Jak sprawozdanie trafia do zebrania?',
  ],
  plany: [
    'Jak przygotować plan gospodarczy?',
    'Jak plan powiązać ze sprawozdaniem?',
  ],
  banki: [
    'Jak dodać nowy bank?',
    'Do czego służą prefiksy rachunku?',
  ],
  settings: [
    'Jak zrobić kopię zapasową?',
    'Jak ustawić kolejność menu?',
    'Gdzie zmienić folder wyjściowy?',
  ],
};

/** Questions from across the app, for the rest of the chips. */
const PL_WSPOLNE = [
  'Co potrafi FileFunky?',
  'Jak przekonwertować wyciąg z banku?',
  'Gdzie znajdę historię konwersji?',
  'Jak zaksięgować wyciąg wspólnoty w danym miesiącu?',
  'Jak oznaczyć wspólnotę jako nieksięgowalną w tym miesiącu?',
  'Jak zrobić podsumowanie zaliczek dla wspólnoty?',
  'Jak przygotować noty świadczenia?',
  'Jak scalić wpłaty w SWRK?',
  'Jak przekonwertować odczyty liczników?',
  'Jak wysłać mailing do właścicieli?',
  'Jak dodać nowe spotkanie w Kalendarzu?',
  'Jak przygotować zebranie wspólnoty?',
  'Jak dodać uchwałę do zebrania?',
  'Jak przygotować sprawozdanie wspólnoty?',
  'Jak przygotować plan gospodarczy?',
  'Jak przygotować DN-1 dla nieruchomości?',
  'Jak zrobić CIT-8 dla wspólnoty?',
  'Jak wysłać PIT-11 do urzędu?',
  'Jak zgłosić pracownika do ZUS?',
  'Jak przygotować pozew sądowy?',
  'Jak podpisać pliki podpisem kwalifikowanym?',
  'Jak dodać nowy adres wspólnoty?',
  'Jak dodać regułę numeru lokalu?',
  'Jak dodać kontrahenta?',
  'Jak dodać bank, którego aplikacja nie zna?',
  'Jak zrobić kopię zapasową danych?',
  'Co oznacza dzwonek z powiadomieniami?',
  'Co nowego w ostatniej wersji aplikacji?',
  'Ile kosztuje mnie Pan Funky w tym miesiącu?',
  'Kto z nas księguje które wspólnoty?',
];

const EN_WIDOK: Record<string, string[]> = {
  pulpit: [
    'Which communities have no posted statements this month?',
    'What do the colours on the dashboard tiles mean?',
    'A community has no file — what can I do?',
  ],
  converter: [
    'Why did a transaction go to review?',
    'What do I do with a statement whose bank is not recognised?',
    'How does the app tell which flat a payment is for?',
  ],
  adresy: [
    'How do I add a flat rule for payments with an unusual title?',
    'What are account types for?',
  ],
  kontrahenci: [
    'How do I add a contractor so its invoices are recognised automatically?',
    'How do I teach the app an alternative contractor name?',
  ],
  zebrania: [
    'How do I prepare the materials for a meeting?',
    'Where does the financial report in a meeting come from?',
  ],
  kalendarz: ['What is a tentative date and what is a changed date?'],
  settings: ['How do I make a backup?', 'Where do I change the output folder?'],
};

const EN_WSPOLNE = [
  'What can FileFunky do?',
  'How do I convert a bank statement?',
  'Where is the conversion history?',
  'How do I mark a community as not bookable this month?',
  'How do I send a mailing to the owners?',
  'How do I add a new meeting in the calendar?',
  'How do I prepare a community meeting?',
  'How do I make the advance payment summary?',
  'How do I sign files with a qualified signature?',
  'How do I add a new contractor?',
  'How do I make a backup?',
  'What is new in the latest version?',
  'How much has Pan Funky cost this month?',
  'Who is booking which communities?',
  'How do I prepare a financial report for a community?',
  'How do I prepare an economic plan?',
  'How do I convert meter readings?',
  'How do I merge payments for the virtual accounts (SWRK)?',
  'What does an error message mean — can you explain it?',
];

/** A small seeded generator, so one draw is stable across re-renders. */
function generator(ziarno: number): () => number {
  let a = ziarno >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wymieszaj<T>(lista: T[], los: () => number): T[] {
  const kopia = [...lista];
  for (let i = kopia.length - 1; i > 0; i--) {
    const j = Math.floor(los() * (i + 1));
    [kopia[i], kopia[j]] = [kopia[j], kopia[i]];
  }
  return kopia;
}

/**
 * The questions for the empty panel: up to three tied to the view, topped up
 * with random ones from the shared pool. The same `ziarno` gives the same draw.
 */
export function podpowiedziWidoku(widok: string, language: Language, ziarno = 1): string[] {
  const los = generator(ziarno);
  const widokowe = language === 'en' ? EN_WIDOK : PL_WIDOK;
  const wspolne = language === 'en' ? EN_WSPOLNE : PL_WSPOLNE;
  const swoje = wymieszaj(widokowe[widok] ?? [], los).slice(0, 3);
  const reszta = wymieszaj(
    wspolne.filter((p) => !swoje.includes(p)),
    los,
  );
  return [...swoje, ...reszta].slice(0, ILE);
}
