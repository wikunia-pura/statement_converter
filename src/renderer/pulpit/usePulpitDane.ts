import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AddressBookingGroup } from '../../shared/bookings';
import { attributeToStatementMonths, groupByAddress, toBookingRows } from '../../shared/bookings';
import type { PocztaWiadomosc } from '../../shared/poczta';
import type { PrzegladTyp, PrzegladWiersz, PrzegladyStan } from '../../shared/przeglady';
import { sortTypy, wierszeTypu } from '../../shared/przeglady';
import {
  ksiegowaniaDoOznaczenia,
  miesiacePulpitu,
  normalizujUstawieniaPulpitu,
  type PulpitUstawienia,
  type PulpitWejscie,
} from '../../shared/pulpit';
import type {
  Adres,
  AppUser,
  Bank,
  ConversionHistory,
  KsiegowanieNieksiegowalne,
  KsiegowaniePlik,
  KsiegowaniePriorytet,
  KsiegowaniePrzypisanie,
  KsiegowanieUwaga,
  Spotkanie,
  SpotkanieTyp,
  Zadanie,
} from '../../shared/types';
import { dayKey } from '../../shared/zadania';
import { useRequestSeq } from '../hooks/useRequestSeq';

/** Everything the Pulpit reads, as it came from the database. */
interface Surowe {
  teraz: Date;
  konwersje: ConversionHistory[];
  adresy: Adres[];
  pliki: KsiegowaniePlik[];
  priorytety: KsiegowaniePriorytet[];
  uwagi: KsiegowanieUwaga[];
  banki: Bank[];
  nieksiegowalne: KsiegowanieNieksiegowalne[];
  przypisania: KsiegowaniePrzypisanie[];
  zadania: Zadanie[];
  spotkania: Spotkanie[];
  spotkaniaTypy: SpotkanieTyp[];
  users: AppUser[];
  poczta: PocztaWiadomosc[];
  /** The inspections module answered (its tables exist). */
  przegladyDostepne: boolean;
  przegladyStan: Pick<PrzegladyStan, 'typy' | 'przeglady' | 'wspolnoty'>;
  ustawienia: PulpitUstawienia;
}

export interface PulpitDane extends PulpitWejscie {
  users: AppUser[];
  /** Each month the Pulpit looks at (`miesiacePulpitu`), with its communities. */
  miesiace: { monthKey: string; groups: AddressBookingGroup[] }[];
  przypisania: KsiegowaniePrzypisanie[];
  przegladyDostepne: boolean;
}

/**
 * Reads what the Pulpit shows, all at once, and keeps it fresh: again on every
 * mail change, every five minutes, and whenever an action on the Pulpit asks
 * (`reload`). Only the bookkeeping core (conversions, communities) and the
 * tasks are required; every other source is an extra that fails to an empty
 * list, so one module's missing table never costs the person the whole screen.
 */
export function usePulpitDane(onError: (err: unknown) => void): {
  dane: PulpitDane | null;
  odswiezanie: boolean;
  reload: () => Promise<void>;
  /** Swap one task in place after a quick edit, before the reload confirms it. */
  podmienZadanie: (z: Zadanie) => void;
  /** Swap one mail in place after an action. */
  podmienMail: (w: PocztaWiadomosc) => void;
} {
  const [surowe, setSurowe] = useState<Surowe | null>(null);
  const [odswiezanie, setOdswiezanie] = useState(false);
  const seq = useRequestSeq();

  const reload = useCallback(async () => {
    const ticket = seq.next();
    setOdswiezanie(true);
    const api = window.electronAPI;
    try {
      const [
        konwersje,
        adresy,
        zadania,
        pliki,
        priorytety,
        uwagi,
        banki,
        nieksiegowalne,
        przypisania,
        spotkania,
        spotkaniaTypy,
        users,
        poczta,
        przeglady,
        ustawienia,
      ] = await Promise.all([
        api.getKsiegowaniaKonwersje(),
        api.getAdresy(),
        api.getZadania(),
        api.getKsiegowaniaPliki().catch(() => [] as KsiegowaniePlik[]),
        api.getKsiegowaniaPriorytety().catch(() => [] as KsiegowaniePriorytet[]),
        api.getKsiegowaniaUwagi().catch(() => [] as KsiegowanieUwaga[]),
        api.getBanks().catch(() => [] as Bank[]),
        api.getKsiegowaniaNieksiegowalne().catch(() => [] as KsiegowanieNieksiegowalne[]),
        api.getKsiegowaniaPrzypisania().catch(() => [] as KsiegowaniePrzypisanie[]),
        api.getSpotkania().catch(() => [] as Spotkanie[]),
        api.getSpotkaniaTypy().catch(() => [] as SpotkanieTyp[]),
        api.getAppUsers().catch(() => [] as AppUser[]),
        api.pocztaGet().then((l) => l.wiadomosci).catch(() => [] as PocztaWiadomosc[]),
        api.przegladyStan().catch(() => null),
        api.getPulpitUstawienia().catch(() => normalizujUstawieniaPulpitu(null)),
      ]);
      if (!seq.isLatest(ticket)) return;
      setSurowe({
        teraz: new Date(),
        konwersje,
        adresy,
        pliki,
        priorytety,
        uwagi,
        banki,
        nieksiegowalne,
        przypisania,
        zadania,
        spotkania,
        spotkaniaTypy,
        users,
        poczta,
        przegladyDostepne: !!przeglady?.dostepne,
        przegladyStan: przeglady?.dostepne
          ? { typy: przeglady.typy, przeglady: przeglady.przeglady, wspolnoty: przeglady.wspolnoty }
          : { typy: [], przeglady: [], wspolnoty: [] },
        ustawienia,
      });
    } catch (err) {
      if (seq.isLatest(ticket)) onError(err);
    } finally {
      if (seq.isLatest(ticket)) setOdswiezanie(false);
    }
    // `onError` is the caller's notifier, stable for the view's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);

  useEffect(() => {
    void reload();
    const timer = window.setInterval(() => void reload(), 5 * 60_000);
    const off = window.electronAPI.onPocztaChanged(() => void reload());
    return () => {
      window.clearInterval(timer);
      off();
    };
  }, [reload]);

  const podmienZadanie = useCallback((z: Zadanie) => {
    setSurowe((prev) => (prev ? { ...prev, zadania: prev.zadania.map((x) => (x.id === z.id ? z : x)) } : prev));
  }, []);
  const podmienMail = useCallback((w: PocztaWiadomosc) => {
    setSurowe((prev) => (prev ? { ...prev, poczta: prev.poczta.map((x) => (x.id === w.id ? w : x)) } : prev));
  }, []);

  // The bookkeeping rows are the heavy part: computed once per load, not per render.
  const miesiace = useMemo(() => {
    if (!surowe) return [];
    const rows = attributeToStatementMonths(toBookingRows(surowe.konwersje, surowe.adresy), surowe.pliki);
    return miesiacePulpitu(surowe.teraz).map((monthKey) => ({
      monthKey,
      groups: groupByAddress(
        rows,
        surowe.adresy,
        monthKey,
        surowe.priorytety,
        surowe.uwagi,
        surowe.pliki,
        surowe.banki,
        surowe.nieksiegowalne,
      ).groups,
    }));
  }, [surowe]);

  const dane = useMemo<PulpitDane | null>(() => {
    if (!surowe) return null;
    const dzis = dayKey(surowe.teraz);
    const przeglady: { typ: PrzegladTyp; wiersze: PrzegladWiersz[] }[] = sortTypy(surowe.przegladyStan.typy).map((typ) => ({
      typ,
      wiersze: wierszeTypu(typ, surowe.adresy, surowe.przegladyStan, dzis),
    }));
    return {
      teraz: surowe.teraz,
      ustawienia: surowe.ustawienia,
      zadania: surowe.zadania,
      spotkania: surowe.spotkania,
      spotkaniaTypy: surowe.spotkaniaTypy,
      ksiegowania: ksiegowaniaDoOznaczenia(miesiace, surowe.przypisania),
      poczta: surowe.poczta,
      przeglady,
      users: surowe.users,
      miesiace,
      przypisania: surowe.przypisania,
      przegladyDostepne: surowe.przegladyDostepne,
    };
  }, [surowe, miesiace]);

  return { dane, odswiezanie, reload, podmienZadanie, podmienMail };
}
