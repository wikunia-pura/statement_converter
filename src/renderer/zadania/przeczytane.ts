import type { Zadanie } from '../../shared/types';

/** After this long without the mouse or the keyboard in the app, a comment on screen is not taken as read — as in the chat. */
export const BEZ_RUCHU_MS = 2 * 60_000;

/** Whether the person is in the app: not in another program, and not away from the computer. */
export const jestPrzyAplikacji = (fokus: boolean, ostatniRuch: number, teraz: number): boolean =>
  fokus && teraz - ostatniRuch <= BEZ_RUCHU_MS;

/** Two readings of one task: the later one, and `nowe` when they are equally old. */
export const nowszaWersja = (teraz: Zadanie, nowe: Zadanie): Zadanie =>
  Date.parse(nowe.updatedAt) >= Date.parse(teraz.updatedAt) ? nowe : teraz;
