/**
 * The Pulpit (the dashboard) as the assistant reads it (the `biezacy_ekran`
 * tool): whose view it is, the counter strip, and one line per item of
 * "Wymaga uwagi" — so "what should I do first", "why is this one red" or
 * "whose is this" can be answered about what the person sees.
 */
import type { PulpitGrupa, PulpitItem, PulpitKsiegowanie, PulpitLiczniki, StanKsiegowania } from '../pulpit';

export interface DashboardDoOpisu {
  /** "Moje" (the signed-in person's) or "Zespół" (everybody's). */
  tryb: 'moje' | 'zespol';
  /** The signed-in mailbox. */
  email: string;
  /** "grudzień 2026". */
  miesiac: string;
  liczniki: PulpitLiczniki;
  /** "Wymaga uwagi" as listed now (after the mode and a counter filter). */
  items: PulpitItem[];
  /** A counter clicked to narrow the list, worded as on screen; null for none. */
  filtr: string | null;
  /** Widgets turned off, worded as on screen: their counters and items are not shown. */
  ukryteWidzety?: string[];
  /** Thresholds for "stuck" tasks. */
  progi: { todoDni: number; inProgressDni: number };
  /** The Księgowania widget: the month bar's counts and the list to convert (K) / mark in DOM (Z); null while loading. */
  ksiegowania: { stany: Record<StanKsiegowania, number>; lista: PulpitKsiegowanie[] } | null;
  /** A person's name for a mailbox. */
  osoba: (email: string) => string;
}

const MAX_ZNAKOW = 40_000;

const GRUPA: Record<PulpitGrupa, string> = {
  po_terminie: 'po terminie',
  dom_zalegle: 'zaległe w DOM (poprzednie miesiące)',
  dzis: 'dziś',
  utkniete: 'długo wisi',
  poczta: 'poczta do obsłużenia',
};

const STAN: Record<StanKsiegowania, string> = {
  dom: 'w DOM',
  waiting: 'do oznaczenia (Z)',
  ready: 'do konwersji (K)',
  errors: 'błędy',
  nofiles: 'brak wyciągu',
  excluded: 'nieksięgowalne',
};

const STATUS: Record<string, string> = { todo: 'Do zrobienia', in_progress: 'W toku', done: 'Gotowe' };

function linia(i: PulpitItem, d: DashboardDoOpisu): string {
  const kto = i.wspolne ? 'wspólne (bez właściciela)' : i.osoby.length ? i.osoby.map(d.osoba).join(', ') : 'nikt nieprzypisany';
  let opis: string;
  switch (i.rodzaj) {
    case 'zadanie':
      opis = `Zadanie „${i.zadanie.tytul}” (${STATUS[i.zadanie.status] ?? i.zadanie.status}${
        i.zadanie.termin ? `, termin ${i.zadanie.termin}` : ''
      }${i.grupa === 'utkniete' ? `, w tej kolumnie od ${i.dni} dni` : ''})`;
      break;
    case 'spotkanie':
      opis = `Spotkanie „${i.spotkanie.nazwa}”${i.spotkanie.adresNazwa ? ` — ${i.spotkanie.adresNazwa}` : ''}, ${i.spotkanie.startsAt.slice(0, 16).replace('T', ' ')}${
        i.powod === 'materialy' ? ', materiały po terminie wysyłki' : ''
      }`;
      break;
    case 'przeglad':
      opis = `Przegląd „${i.typ.nazwa}” — ${i.wiersz.adresNazwa}, termin ${i.wiersz.termin}`;
      break;
    case 'dom':
      opis = `Nieoznaczone w DOM za ${i.monthKey}: ${i.wpisy.map((w) => w.group.nazwa).join(', ')}`;
      break;
    case 'poczta':
      opis = `Mail „${i.wiadomosc.temat}” od ${i.wiadomosc.odNazwa || i.wiadomosc.odEmail}${
        i.wiadomosc.ai?.streszczenie ? ` — AI: ${i.wiadomosc.ai.streszczenie}` : ''
      }`;
      break;
  }
  return `- [${GRUPA[i.grupa]}] ${opis}; czyje: ${kto}`;
}

export function opisDashboardu(d: DashboardDoOpisu): string {
  const l = d.liczniki;
  const naglowek = [
    `Widok: ${d.tryb === 'moje' ? `Moje (${d.osoba(d.email)})` : 'Zespół (wszyscy)'}. Miesiąc księgowań: ${d.miesiac}.`,
    `Liczniki: nieoznaczone w DOM ${l.domBiezacy} (+${l.domZalegle} zaległe z poprzednich miesięcy); zadania po terminie ${l.zadaniaPoTerminie}; długo wiszą ${l.zadaniaUtkniete} (progi: Do zrobienia > ${d.progi.todoDni} dni, W toku > ${d.progi.inProgressDni} dni); spotkania dziś ${l.spotkaniaDzis}; materiały po terminie ${l.materialyPoTerminie}; maile do obsłużenia ${l.poczta}; przeglądy po terminie ${l.przegladyPoTerminie}; gotowe w 7 dni ${l.doneTydzien}.`,
    d.ksiegowania
      ? `Widżet Księgowania — stan miesiąca: ${
          (Object.keys(STAN) as StanKsiegowania[])
            .filter((s) => d.ksiegowania!.stany[s] > 0)
            .map((s) => `${STAN[s]} ${d.ksiegowania!.stany[s]}`)
            .join(', ') || 'brak wspólnot'
        }. Do zrobienia (${d.ksiegowania.lista.length}): ${
          d.ksiegowania.lista
            .map((k) => `${k.group.nazwa} (${k.group.ready > 0 ? `K — ${k.group.ready} do konwersji` : `Z — ${k.group.todo} do oznaczenia w DOM`}${
              k.group.priorityRank ? `, priorytet ${k.group.priorityRank}` : ''
            })`)
            .join('; ') || 'nic'
        }.`
      : null,
    d.filtr ? `Lista „Wymaga uwagi” zawężona kafelkiem: ${d.filtr}.` : null,
    d.ukryteWidzety?.length
      ? `Wyłączone widżety: ${d.ukryteWidzety.join(', ')} — ich liczników i pozycji w „Wymaga uwagi” nie widać na ekranie (włącza się je przyciskiem „Widżety”).`
      : null,
    `Wymaga uwagi (${d.items.length}), od najpilniejszych:`,
  ]
    .filter(Boolean)
    .join('\n');
  let tekst = naglowek;
  let ucieto = 0;
  for (const [n, i] of d.items.entries()) {
    const l1 = linia(i, d);
    if (tekst.length + l1.length + 1 > MAX_ZNAKOW) {
      ucieto = d.items.length - n;
      break;
    }
    tekst += `\n${l1}`;
  }
  if (d.items.length === 0) tekst += '\n(nic)';
  if (ucieto > 0) tekst += `\n…i ${ucieto} więcej.`;
  return tekst;
}
