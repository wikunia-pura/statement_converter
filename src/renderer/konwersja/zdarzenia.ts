import type { FileEntry } from '../../shared/types';

/**
 * How the views and the conversion dialog (`KonwersjaWarstwa.tsx`) talk. The
 * dialog lives over every view, so a minimized review outlasts the view it was
 * opened from; they exchange window events, as the task window does.
 */
const OTWORZ = 'konwersja:otworz';
const SKONWERTOWANO = 'konwersja:skonwertowano';
const ZWINIETO = 'konwersja:zwinieto';

export interface KonwersjaDoOtwarcia {
  title: string;
  entries: FileEntry[];
  /**
   * The list starts empty, with a drop zone: whatever is dropped is converted
   * for this community (and its bank, when it has one) — only a statement of
   * `monthKey`; one of another month is refused.
   */
  dropFor?: { adresId: number; bankId: number | null; monthKey: string };
}

const nadaj = (nazwa: string, detail?: unknown): void => {
  window.dispatchEvent(new CustomEvent(nazwa, { detail }));
};

function sluchaj<T>(nazwa: string, odbierz: (detail: T) => void): () => void {
  const handler = (e: Event) => odbierz((e as CustomEvent<T>).detail);
  window.addEventListener(nazwa, handler);
  return () => window.removeEventListener(nazwa, handler);
}

/** Open the conversion dialog with these statements. */
export const otworzKonwersje = (konwersja: KonwersjaDoOtwarcia): void => nadaj(OTWORZ, konwersja);
export const naOtworzKonwersje = (odbierz: (konwersja: KonwersjaDoOtwarcia) => void) => sluchaj(OTWORZ, odbierz);

export interface Skonwertowano {
  /** The dialog was minimized before: whatever is ticked in a view now was ticked for something else. */
  wTle: boolean;
}

/** At least one file finished: what the views show of the bookings is out of date. */
export const zglosSkonwertowano = (detail: Skonwertowano): void => nadaj(SKONWERTOWANO, detail);
export const naSkonwertowano = (odbierz: (detail: Skonwertowano) => void) => sluchaj(SKONWERTOWANO, odbierz);

/** The dialog went down to its bar. */
export const zglosZwinieto = (): void => nadaj(ZWINIETO);
export const naZwinieto = (odbierz: () => void) => sluchaj<void>(ZWINIETO, odbierz);
