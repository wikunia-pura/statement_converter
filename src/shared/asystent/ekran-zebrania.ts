/**
 * An open meeting (Zebrania, the detail screen) as the assistant reads it (the
 * `biezacy_ekran` tool): what the meeting is, which version and tab are open, and
 * for each document whether it is marked ready and what it holds — so "why can't
 * I mark this ready", "what is still missing" and "which version is this" are
 * answered about this meeting.
 */

export interface ZebranieDoOpisu {
  nazwa: string;
  wspolnota: string;
  /** Formatted date and time, or null when there is none yet. */
  termin: string | null;
  miejsce: string;
  /** True when the date and place come from a Kalendarz meeting. */
  zKalendarza: boolean;
  /** "1.2". */
  wersja: string;
  /** The revision's own name, if it has one. */
  nazwaWersji: string;
  czyBiezaca: boolean;
  liczbaWersji: number;
  /** "W przygotowaniu" / "Przygotowane". */
  status: string;
  /** The tab on screen, as it is named. */
  zakladka: string;
  dokumenty: { nazwa: string; gotowe: boolean; zawartosc: string }[];
}

export function opisZebrania(d: ZebranieDoOpisu): string {
  const naglowek = [
    `Zebranie: ${d.nazwa}${d.wspolnota ? ` — ${d.wspolnota}` : ''}.`,
    d.termin ? `Termin: ${d.termin}.` : 'Termin: jeszcze nie ustalony.',
    d.miejsce ? `Miejsce: ${d.miejsce}.` : null,
    d.zKalendarza ? 'Termin i miejsce pochodzą ze spotkania w Kalendarzu (zmienisz je tam).' : null,
    `Otwarta wersja: ${d.wersja}${d.nazwaWersji ? ` („${d.nazwaWersji}”)` : ''}${d.czyBiezaca ? ' — bieżąca' : ' — starsza (nie bieżąca)'}, wersji w sumie: ${d.liczbaWersji}. Status wersji: ${d.status}.`,
    `Otwarta zakładka: ${d.zakladka}.`,
  ].filter(Boolean);
  const dokumenty = d.dokumenty.map((x) => `- ${x.nazwa}: ${x.gotowe ? 'oznaczone jako gotowe' : 'jeszcze nie gotowe'}${x.zawartosc ? `; ${x.zawartosc}` : ''}`);
  return `${naglowek.join(' ')}\nDokumenty wersji (wersja jest „Przygotowana” dopiero, gdy wszystkie są gotowe):\n${dokumenty.join('\n')}`;
}
