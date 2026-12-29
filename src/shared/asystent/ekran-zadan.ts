/**
 * The Zadania board as the assistant reads it (the `biezacy_ekran` tool): which
 * filters are on and the cards that pass them, column by column — so "these
 * tasks", "what is overdue here" and "why is X not on my board" are answered
 * about what the person sees (the `zadania` tool reads every task, filters or not).
 */

import { numerZadania } from '../zadania';

export interface ZadaniaDoOpisu {
  /** What narrows the board, worded as the screen words it. */
  filtry: string[];
  archiwum: boolean;
  /** Cards of the view before the filters (live cards, or the archive). */
  wszystkich: number;
  kolumny: {
    nazwa: string;
    karty: { numer: number; tytul: string; priorytet: string; kto: string; termin: string | null; zalegle: boolean }[];
  }[];
  /** The card open on screen, when one is. */
  otwarta: { numer: number; tytul: string } | null;
}

const MAX_KART_W_KOLUMNIE = 40;

export function opisZadan(d: ZadaniaDoOpisu): string {
  const pokazane = d.kolumny.reduce((s, k) => s + k.karty.length, 0);
  const czesci = [
    d.archiwum ? 'Widok: ARCHIWUM (odłożone karty), nie tablica robocza.' : 'Widok: tablica robocza.',
    `Kart na ekranie: ${pokazane} z ${d.wszystkich}.`,
    d.filtry.length ? `Włączone filtry: ${d.filtry.join('; ')}.` : 'Żadnych filtrów.',
    d.otwarta ? `Otwarta karta: „${d.otwarta.tytul}” (zadanie ${numerZadania(d.otwarta.numer)}).` : null,
  ].filter(Boolean);
  const kolumny = d.kolumny.map((k) => {
    const karty = k.karty.slice(0, MAX_KART_W_KOLUMNIE).map(
      (c) =>
        `  - ${numerZadania(c.numer)} ${c.tytul} | priorytet: ${c.priorytet} | ${c.kto ? `przypisane: ${c.kto}` : 'nieprzypisane'} | ${c.termin ? `termin ${c.termin}${c.zalegle ? ' (PO TERMINIE)' : ''}` : 'bez terminu'}`,
    );
    const wiecej = k.karty.length > MAX_KART_W_KOLUMNIE ? [`  …i ${k.karty.length - MAX_KART_W_KOLUMNIE} więcej`] : [];
    return [`${k.nazwa} (${k.karty.length}):`, ...karty, ...wiecej].join('\n');
  });
  return `${czesci.join(' ')}\n${kolumny.join('\n')}`;
}
