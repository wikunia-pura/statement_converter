/**
 * Every module of the assistant's knowledge base, in the order the table of
 * contents lists them. A new module of the app gets its entry here (and the
 * view id in `widoki`, so the assistant opens it in the prompt when the person
 * is on that view).
 */

import type { PomocModul } from '../index';
import { PORADNIK } from './poradnik';
import { OGOLNE } from './ogolne';
import { PULPIT } from './pulpit';
import { DASHBOARD } from './dashboard';
import { HISTORIA, KONWERTER, PRZEGLAD } from './konwerter';
import { ADRESY, BANKI, KONTRAHENCI } from './kartoteki';
import { HOMEBANKING, NOTY, ODCZYTY, SCALANIE, ZALICZKI } from './konwersje';
import { MAILING } from './mailing';
import { KALENDARZ, ZADANIA } from './kalendarz';
import { PLANY, SPRAWOZDANIA, ZEBRANIA } from './zebrania';
import { PODATKI } from './podatki';
import { ASYSTENT, CONOWEGO, PODPIS, POCZTA, POZWY, USTAWIENIA } from './inne';
import { SLOWNIK } from './slownik';
import { BLEDY } from './bledy';
import { PRZEGLADY } from './przeglady';
import { CZAT } from './czat';

export const MODULY: PomocModul[] = [
  PORADNIK,
  OGOLNE,
  DASHBOARD,
  PULPIT,
  KONWERTER,
  PRZEGLAD,
  HISTORIA,
  ADRESY,
  KONTRAHENCI,
  BANKI,
  ZALICZKI,
  NOTY,
  SCALANIE,
  HOMEBANKING,
  ODCZYTY,
  MAILING,
  KALENDARZ,
  ZADANIA,
  POCZTA,
  CZAT,
  ZEBRANIA,
  SPRAWOZDANIA,
  PLANY,
  PODATKI,
  POZWY,
  PRZEGLADY,
  PODPIS,
  USTAWIENIA,
  CONOWEGO,
  ASYSTENT,
  SLOWNIK,
  BLEDY,
];
