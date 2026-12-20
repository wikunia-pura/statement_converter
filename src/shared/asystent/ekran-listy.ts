/**
 * A filtered list screen (Adresy, Sprawozdania) as the assistant reads it (the
 * `biezacy_ekran` tool): what narrows the list and the rows that pass — so "this
 * list", "which of these miss X" is about what the person sees.
 */

export interface ListaDoOpisu {
  /** "Adresy", "Sprawozdania". */
  nazwa: string;
  filtry: string[];
  /** Rows before the filters. */
  wszystkich: number;
  /** One compact line per row that passes, as the view words it. */
  wiersze: string[];
  /** A pointer to the tool that reads the whole set, said when the list is cut. */
  narzedzie?: string;
}

const MAX_WIERSZY = 60;

export function opisListy(d: ListaDoOpisu): string {
  const naglowek = `${d.nazwa}: ${d.wiersze.length} na ekranie z ${d.wszystkich}. ${d.filtry.length ? `Włączone filtry: ${d.filtry.join('; ')}.` : 'Żadnych filtrów.'}`;
  if (d.wiersze.length === 0) return `${naglowek}\nLista jest pusta.`;
  const wiecej =
    d.wiersze.length > MAX_WIERSZY
      ? [`…i ${d.wiersze.length - MAX_WIERSZY} więcej${d.narzedzie ? ` (użyj narzędzia ${d.narzedzie})` : ''}`]
      : [];
  return [naglowek, ...d.wiersze.slice(0, MAX_WIERSZY).map((w) => `- ${w}`), ...wiecej].join('\n');
}
