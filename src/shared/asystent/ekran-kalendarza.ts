/**
 * The Kalendarz view as the assistant reads it (the `biezacy_ekran` tool): the
 * month on screen, the filters on and the meetings that pass them — so "this
 * month", "that meeting", "why is nothing here" are answered about what the
 * person sees (the `spotkania` tool reads the whole calendar, filters or not).
 */

export interface KalendarzDoOpisu {
  /** "grudzień 2026". */
  miesiac: string;
  /** "kalendarz miesięczny" or "lista". */
  widok: string;
  filtry: string[];
  /** Meetings of the month before any filter. */
  wMiesiacuBezFiltrow: number;
  alerty: { poTerminieMaterialy: number; zmienionyTermin: number; terminWstepny: number };
  /** The meetings that pass the filters, earliest first. */
  spotkania: {
    dzien: string;
    godziny: string;
    nazwa: string;
    typ: string;
    wspolnota: string;
    miejsce: string;
    /** Already worded: "termin wstępny", "termin przesunięty…" and the like — empty when ordinary. */
    uwagi: string[];
    materialy: string;
    uczestnikow: number;
  }[];
  /** The day picked in the month grid, with its label, or null. */
  wybranyDzien: { etykieta: string; ile: number } | null;
}

const MAX_SPOTKAN = 80;

export function opisKalendarza(d: KalendarzDoOpisu): string {
  const a = d.alerty;
  const naglowek = [
    `Kalendarz: ${d.miesiac}, widok: ${d.widok}.`,
    d.filtry.length ? `Włączone filtry: ${d.filtry.join('; ')}.` : 'Żadnych filtrów.',
    `Spotkań w tym miesiącu: ${d.spotkania.length} na ekranie z ${d.wMiesiacuBezFiltrow}.`,
    `W miesiącu: po terminie materiały ${a.poTerminieMaterialy}, zmieniony termin (nieodczytany) ${a.zmienionyTermin}, termin wstępny ${a.terminWstepny}.`,
    d.wybranyDzien ? `Zaznaczony dzień: ${d.wybranyDzien.etykieta} (spotkań: ${d.wybranyDzien.ile}).` : null,
  ]
    .filter(Boolean)
    .join(' ');
  if (d.spotkania.length === 0) return `${naglowek}\nBrak spotkań do pokazania.`;
  const wiersze = d.spotkania.slice(0, MAX_SPOTKAN).map((m) =>
    [
      `- ${m.dzien} ${m.godziny}`,
      m.nazwa,
      m.typ,
      m.wspolnota || null,
      m.miejsce ? `miejsce: ${m.miejsce}` : null,
      ...m.uwagi,
      m.materialy,
      m.uczestnikow ? `uczestników: ${m.uczestnikow}` : null,
    ]
      .filter(Boolean)
      .join(' | '),
  );
  const wiecej = d.spotkania.length > MAX_SPOTKAN ? [`…i ${d.spotkania.length - MAX_SPOTKAN} więcej (użyj narzędzia spotkania)`] : [];
  return [naglowek, ...wiersze, ...wiecej].join('\n');
}
