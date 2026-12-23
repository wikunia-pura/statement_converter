/**
 * The Pulpit (the Księgowania tab) as the assistant reads it (the `biezacy_ekran`
 * tool): which month is on screen, which filters are on, and one line per
 * community that is actually listed — so "this list", "the grey ones here" or
 * "why is X missing" can be answered about what the person sees, not the whole month.
 */
import type { AddressBookingGroup, OverlapSide, StatementOverlap } from '../bookings';

export interface PulpitDoOpisu {
  /** "grudzień 2026". */
  miesiac: string;
  /** What narrows the list, worded as the screen words it ("Kafelek: …", "Szukaj: …"). */
  filtry: string[];
  /** The communities listed now, in screen order. */
  widoczne: AddressBookingGroup[];
  /** Every community of the month, before the filters. */
  wszystkich: number;
  /** Who books a community this month (an e-mail), by the row. */
  ktoKsieguje: (g: AddressBookingGroup) => string | null;
  /** How many rows the person has ticked. */
  zaznaczone: number;
}

/** Well under what main accepts (60 000). */
const MAX_ZNAKOW = 40_000;

const STAN: Record<string, string> = {
  missing: 'brak plików księgowych',
  todo: 'pliki czekają na zaksięgowanie w DOM',
  partial: 'część plików zaksięgowana w DOM',
  done: 'wszystko zaksięgowane w DOM',
};

/** "Eksploatacja: „a.zip” 2026-11-02–2026-11-12 i „b.zip” 2026-11-02–2026-11-30, wspólne dni 2026-11-02–2026-11-12". */
export function opisNakladania(overlaps: StatementOverlap[]): string {
  const strona = (x: OverlapSide) => `„${x.fileName}” ${x.from}–${x.to}`;
  const opisy = overlaps
    .slice(0, 3)
    .map((o) => `${o.accountType ?? 'konto'}: ${strona(o.first)} i ${strona(o.second)}, wspólne dni ${o.from}–${o.to}`);
  if (overlaps.length > 3) opisy.push(`i jeszcze ${overlaps.length - 3}`);
  return opisy.join(' | ');
}

function linia(g: AddressBookingGroup, kto: string | null): string {
  const czesci = [
    g.nieksiegowalne ? 'nieksięgowalna w tym miesiącu' : (STAN[g.state] ?? g.state),
    g.partial ? 'NIEPEŁNY MIESIĄC' : null,
    g.overlaps.length
      ? `NAKŁADAJĄCE SIĘ WYCIĄGI jednego konta (możliwe podwójne księgowanie): ${opisNakladania(g.overlaps)}`
      : null,
    g.unconfirmed ? 'okres niepotwierdzony (brak pliku wyciągu, okres tylko z dat operacji)' : null,
    g.generated ? `plików księgowych: ${g.generated}, w DOM: ${g.booked}` : null,
    g.errors ? `błędów: ${g.errors}` : null,
    g.ready ? `wyciągów gotowych do konwersji: ${g.ready}` : null,
    g.noPdf ? `bez PDF: ${g.noPdf}` : null,
    g.priorityRank ? `priorytet nr ${g.priorityRank}` : null,
    g.openUwagi ? `otwartych uwag: ${g.openUwagi}` : null,
    g.banks.length ? `bank: ${g.banks.join(', ')}` : null,
    kto ? `księguje: ${kto}` : null,
  ];
  return `- ${g.unassigned ? 'Nieprzypisane (konwersje bez wspólnoty)' : g.nazwa}: ${czesci.filter(Boolean).join('; ')}`;
}

export function opisPulpitu(d: PulpitDoOpisu): string {
  const naglowek = [
    `Miesiąc na ekranie: ${d.miesiac}. Na liście: ${d.widoczne.length} z ${d.wszystkich} wspólnot.`,
    d.filtry.length ? `Włączone filtry: ${d.filtry.join('; ')}.` : 'Żadnych filtrów (cała lista miesiąca).',
    d.zaznaczone ? `Zaznaczone wiersze: ${d.zaznaczone}.` : null,
  ]
    .filter(Boolean)
    .join(' ');
  let tekst = naglowek;
  let ucieto = 0;
  for (const [i, g] of d.widoczne.entries()) {
    const l = linia(g, d.ktoKsieguje(g));
    if (tekst.length + l.length + 1 > MAX_ZNAKOW) {
      ucieto = d.widoczne.length - i;
      break;
    }
    tekst += `\n${l}`;
  }
  if (ucieto > 0) tekst += `\n…i ${ucieto} więcej — resztę da się sprawdzić narzędziem „pulpit”.`;
  return tekst;
}
