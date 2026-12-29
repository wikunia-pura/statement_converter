import type { Zadanie, ZadanieKomentarz } from '../../shared/types';

/**
 * How the views and the floating task window (`ZadanieOkno.tsx`) talk. The
 * window lives over every view, the board and the dialogs come and go, so they
 * exchange window events, as the chat does.
 */
const POKAZ = 'zadanie-okno:pokaz';
const TABLICA = 'zadanie-okno:tablica';
const ODSWIEZ = 'zadanie-okno:odswiez';
const ROZMOWA = 'zadanie-okno:rozmowa';
const PRZECZYTANE = 'zadanie-okno:przeczytane';

export interface RozmowaZOkna {
  zadanieId: number;
  komentarze: ZadanieKomentarz[];
}

export interface PrzeczytaneWOknie {
  zadanieId: number;
  komentarzId: number;
}

const nadaj = (nazwa: string, detail?: unknown): void => {
  window.dispatchEvent(new CustomEvent(nazwa, { detail }));
};

function sluchaj<T>(nazwa: string, odbierz: (detail: T) => void): () => void {
  const handler = (e: Event) => odbierz((e as CustomEvent<T>).detail);
  window.addEventListener(nazwa, handler);
  return () => window.removeEventListener(nazwa, handler);
}

/** Show the task in the window that stays while the user goes to other views. */
export const pokazZadanieWOknie = (zadanie: Zadanie): void => nadaj(POKAZ, zadanie);
export const naPokazZadanie = (odbierz: (zadanie: Zadanie) => void) => sluchaj(POKAZ, odbierz);

/** The board's cards changed: the window shows the same as the card. */
export const zglosTablice = (zadania: Zadanie[]): void => nadaj(TABLICA, zadania);
export const naTablice = (odbierz: (zadania: Zadanie[]) => void) => sluchaj(TABLICA, odbierz);

/** A task may have been saved somewhere: the window reads its own again. */
export const odswiezZadanieWOknie = (): void => nadaj(ODSWIEZ);
export const naOdswiezZadanie = (odbierz: () => void) => sluchaj<void>(ODSWIEZ, odbierz);

/** The window's conversation was read again or changed: the board's card shows the same. */
export const zglosRozmowe = (rozmowa: RozmowaZOkna): void => nadaj(ROZMOWA, rozmowa);
export const naRozmowe = (odbierz: (rozmowa: RozmowaZOkna) => void) => sluchaj(ROZMOWA, odbierz);

/** The person has seen the window's conversation up to this comment. */
export const zglosPrzeczytane = (przeczytane: PrzeczytaneWOknie): void => nadaj(PRZECZYTANE, przeczytane);
export const naPrzeczytane = (odbierz: (przeczytane: PrzeczytaneWOknie) => void) => sluchaj(PRZECZYTANE, odbierz);
