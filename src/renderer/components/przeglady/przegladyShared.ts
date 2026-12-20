import type { IconName } from '../Icon';
import type { PrzegladStatus, PrzegladTyp, PrzegladWiersz } from '../../../shared/przeglady';
import { localeOf } from '../../../shared/format';
import { translations, Language } from '../../translations';
import { plural } from '../../plural';

export type T = (typeof translations)['pl'];

/** The tab of the dictionary; a kind's tab is `typ:<id>`. */
export const TAB_TYPY = 'typy';
export const tabTypu = (id: number) => `typ:${id}`;
export const typZTabu = (tab: string): number | null => {
  const m = /^typ:(\d+)$/.exec(tab);
  return m ? Number(m[1]) : null;
};

/** How each status looks: its badge, its colour (the row's left rule, the filter's dot) and its icon. */
export const STATUS_WIDOK: Record<PrzegladStatus, { badge: string; icon: IconName; label: (t: T) => string }> = {
  po_terminie: { badge: 'status-error', icon: 'alert-circle', label: (t) => t.przStatusOverdue },
  wkrotce: { badge: 'status-pending', icon: 'clock', label: (t) => t.przStatusSoon },
  ok: { badge: 'status-success', icon: 'check-circle', label: (t) => t.przStatusOk },
  brak: { badge: 'status-neutral', icon: 'calendar', label: (t) => t.przStatusNone },
  nie_dotyczy: { badge: 'status-neutral', icon: 'ban', label: (t) => t.przStatusNa },
};

/** A day key as the reader writes it — "19.12.2026". Read as a day, never as a UTC instant. */
export function dzienLabel(dzien: string, language: Language, options?: Intl.DateTimeFormatOptions): string {
  const [y, m, d] = dzien.split('-').map(Number);
  if (!y || !m || !d) return dzien;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(localeOf(language), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...options,
    timeZone: 'UTC',
  });
}

/** The tile's two lines: the day, and the month with the year — "19" / "gru 2026". */
export function kafelekDnia(dzien: string, language: Language): { day: string; month: string } {
  const [y, m, d] = dzien.split('-').map(Number);
  const month = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(localeOf(language), {
    month: 'short',
    timeZone: 'UTC',
  });
  return { day: String(d), month: `${month.replace(/\.$/, '')} ${y}` };
}

export const dni = (n: number, language: Language) => plural(n, language, ['dzień', 'dni', 'dni'], ['day', 'days']);

/** The badge's words for a line: how far the deadline is, or why there is none. */
export function statusTekst(w: Pick<PrzegladWiersz, 'status' | 'dni'>, t: T, language: Language): string {
  if (w.status === 'po_terminie' && w.dni !== null) return t.przBadgeOverdue.replace('{dni}', dni(-w.dni, language));
  if (w.status === 'wkrotce' && w.dni !== null) {
    return w.dni === 0 ? t.przBadgeToday : t.przBadgeIn.replace('{dni}', dni(w.dni, language));
  }
  return STATUS_WIDOK[w.status].label(t);
}

/** "co 12 mies." or "bez stałego cyklu". */
export function cyklTekst(typ: Pick<PrzegladTyp, 'okresMiesiace'>, t: T): string {
  return typ.okresMiesiace ? t.przCycleEvery.replace('{n}', String(typ.okresMiesiace)) : t.przCycleNone;
}

/** A refused file, in words. */
export function odmowaTekst(error: string, t: T): string {
  switch (error) {
    case 'too_large':
      return t.przFileTooLarge;
    case 'wrong_type':
      return t.przFileWrongType;
    case 'failed':
      return t.przFileFailed;
    default:
      return t.przFileUnreadable;
  }
}
