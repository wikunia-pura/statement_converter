import type { Language } from '../translations';

/**
 * Questions the empty panel offers, by the view it was opened on — a nudge for
 * what the assistant can do there. Each must be answerable from the knowledge
 * base or the read-only tools.
 */
const PL: Record<string, string[]> = {
  pulpit: [
    'Które wspólnoty w tym miesiącu nie mają jeszcze zaksięgowanych wyciągów?',
    'Jak oznaczyć wspólnotę jako nieksięgowalną w tym miesiącu?',
    'Co oznaczają kolory na kafelkach Pulpitu?',
  ],
  converter: [
    'Dlaczego transakcja trafiła do przeglądu?',
    'Jak aplikacja rozpoznaje, na który lokal jest wpłata?',
    'Co zrobić z wyciągiem, którego bank nie jest rozpoznany?',
  ],
  adresy: [
    'Jak dodać regułę lokalu dla wpłat z nietypowym tytułem?',
    'Do czego służą typy kont?',
    'Jak dodać nowe konto bankowe wspólnoty?',
  ],
  kontrahenci: [
    'Jak dodać kontrahenta, żeby jego faktury rozpoznawały się same?',
    'Czym różnią się typy kontrahentów?',
    'Czy mamy kontrahenta „Tauron”?',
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
  settings: [
    'Jak zrobić kopię zapasową?',
    'Jak ustawić kolejność menu?',
    'Gdzie zmienić model AI?',
  ],
};

const OGOLNE_PL = [
  'Co potrafi FileFunky?',
  'Jak przekonwertować wyciąg z banku?',
  'Gdzie znajdę historię konwersji?',
];

const EN: Record<string, string[]> = {
  pulpit: [
    'Which communities have no posted statements this month?',
    'How do I mark a community as not bookable this month?',
    'What do the colours on the dashboard tiles mean?',
  ],
  converter: [
    'Why did a transaction go to review?',
    'How does the app tell which flat a payment is for?',
    'What do I do with a statement whose bank is not recognised?',
  ],
};

const OGOLNE_EN = ['What can FileFunky do?', 'How do I convert a bank statement?', 'Where is the conversion history?'];

export function podpowiedziWidoku(widok: string, language: Language): string[] {
  if (language === 'en') return EN[widok] ?? OGOLNE_EN;
  return PL[widok] ?? OGOLNE_PL;
}
