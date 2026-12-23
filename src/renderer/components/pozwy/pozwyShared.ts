/**
 * What the screens of Pozwy sądowe share: money and month labels, the wording
 * of every problem the computation reports, and the state of the rate table.
 */
import {
  MiesiacKey,
  PozewProblem,
  PozewStatus,
  PozewStawkiZrodlo,
  PozewTryb,
  PozwyStawkiStan,
  dataLabel,
  formatGr,
  celLabel,
  miesiacLabel,
} from '../../../shared/pozwy';
import { translations } from '../../translations';
import type { IconName } from '../Icon';

export type T = (typeof translations)['pl'];

/** Grosze as the screens show them: "1 234,56 zł". */
export const kwota = (grosze: number) => `${formatGr(grosze)} zł`;

/** "02.2026", or a dash. */
export const miesiac = (k: MiesiacKey | null | undefined) => (k ? miesiacLabel(k) : '—');

/**
 * The rate table for this session of the module:
 * - `laduje` — asking NBP;
 * - `nbp` — NBP answered, the table is stored and current;
 * - `brakNbp` — NBP did not answer (or answered something else): the user decides
 *   whether to use the stored table (`zapisane` then), never the app;
 * - `zapisane` — the user chose the stored table;
 * - `blad` — the table cannot be had at all (no stored rates, a database error).
 */
export type StawkiStan =
  | { stan: 'laduje' }
  | { stan: 'nbp'; tabela: PozwyStawkiStan }
  | { stan: 'brakNbp'; powod: string; zapisane: PozwyStawkiStan | null }
  | { stan: 'zapisane'; tabela: PozwyStawkiStan; powod: string }
  | { stan: 'blad'; powod: string };

/** The table a computation may use now, or null while none is confirmed. */
export const tabelaStawek = (s: StawkiStan): PozwyStawkiStan | null =>
  s.stan === 'nbp' || s.stan === 'zapisane' ? s.tabela : null;

/** Where the rates of a computation made now come from — saved with its result. */
export function zrodloStawek(s: StawkiStan, at: string): PozewStawkiZrodlo | null {
  if (s.stan === 'nbp') return { rodzaj: 'nbp', sprawdzono: s.tabela.sprawdzono, at };
  if (s.stan === 'zapisane') return { rodzaj: 'zapisane', sprawdzono: s.tabela.sprawdzono, at };
  return null;
}

export function trybLabel(t: T, tryb: PozewTryb): string {
  switch (tryb) {
    case 'epu':
      return t.pozTrybEpu;
    case 'nakazowe':
      return t.pozTrybNakazowe;
    case 'upominawcze':
      return t.pozTrybUpominawcze;
    default:
      return t.pozTrybNone;
  }
}

/** A case status in words, as a badge and an icon: the colour says how far along it is. */
export const STATUS_WIDOK: Record<PozewStatus, { label: (t: T) => string; opis: (t: T) => string; badge: string; icon: IconName }> = {
  przygotowanie: { label: (t) => t.pozStatus_przygotowanie, opis: (t) => t.pozStatusOpis_przygotowanie, badge: 'status-neutral', icon: 'clock' },
  wyslane: { label: (t) => t.pozStatus_wyslane, opis: (t) => t.pozStatusOpis_wyslane, badge: 'status-info', icon: 'mail' },
  uzupelnienie: { label: (t) => t.pozStatus_uzupelnienie, opis: (t) => t.pozStatusOpis_uzupelnienie, badge: 'status-pending', icon: 'alert-circle' },
  nakaz: { label: (t) => t.pozStatus_nakaz, opis: (t) => t.pozStatusOpis_nakaz, badge: 'status-accent', icon: 'file-check' },
  splacone: { label: (t) => t.pozStatus_splacone, opis: (t) => t.pozStatusOpis_splacone, badge: 'status-success', icon: 'check-circle' },
};

const KOLUMNA: Record<Extract<PozewProblem, { kod: 'podsumowanie' }>['kolumna'], string> = {
  wn: 'wn',
  wn_r: 'wn_r',
  ma: 'ma',
  saldo_nar: 'saldo_nar',
};

/** One problem of the computation in words. `nazwaPozycji` names an item by its id. */
export function problemText(t: T, p: PozewProblem, nazwaPozycji: (id: string) => string): string {
  switch (p.kod) {
    case 'brakPlikow':
      return t.pozProbBrakPlikow;
    case 'lukaLat':
      return t.pozProbLukaLat.replace('{rok}', String(p.rok));
    case 'saldoOtwarcia':
      return t.pozProbSaldoOtwarcia
        .replace('{rok}', String(p.rok))
        .replace('{jest}', kwota(p.jest))
        .replace('{oczekiwane}', kwota(p.oczekiwane));
    case 'roznicaBezDecyzji':
      return t.pozProbRoznica.replace('{miesiac}', miesiacLabel(p.miesiac)).replace('{kwota}', kwota(p.kwota));
    case 'saldoNarastajace':
      return t.pozProbSaldoNar
        .replace('{miesiac}', miesiacLabel(p.miesiac))
        .replace('{jest}', kwota(p.jest))
        .replace('{oczekiwane}', kwota(p.oczekiwane));
    case 'podsumowanie':
      return t.pozProbPodsumowanie
        .replace('{rok}', String(p.rok))
        .replace('{kolumna}', KOLUMNA[p.kolumna])
        .replace('{jest}', kwota(p.jest))
        .replace('{oczekiwane}', kwota(p.oczekiwane));
    case 'brakStawki':
      return t.pozProbBrakStawki.replace('{data}', dataLabel(p.data));
    case 'zlyTermin':
      return t.pozProbZlyTermin.replace('{pozycja}', nazwaPozycji(p.pozycjaId));
    case 'kontrola':
      return t.pozProbKontrola.replace('{jest}', kwota(p.jest)).replace('{oczekiwane}', kwota(p.oczekiwane));
    case 'celNiedostepny':
      return t.pozProbCelNiedostepny.replace('{cel}', celLabel(p.cel));
    case 'przelewyNiezgodne':
      return t.pozProbPrzelewyNiezgodne
        .replace('{miesiac}', miesiacLabel(p.miesiac))
        .replace('{suma}', kwota(p.suma))
        .replace('{ma}', kwota(p.ma));
    default: {
      const nieznany: never = p;
      return String(nieznany);
    }
  }
}
