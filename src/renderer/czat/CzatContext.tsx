import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { CzatRozmowa } from '../../shared/types';
import { useAsystent } from '../asystent/AsystentContext';
import { pollWhileVisible } from '../hooks/pollWhileVisible';
import { useIkonaWRogu } from '../hooks/useIkonaWRogu';

/** The chat as the menu and the window share it: open or not, where, and how much is unread. */
interface CzatStan {
  otwarty: boolean;
  przelacz: () => void;
  zamknij: () => void;
  /** The conversation on screen; null = the list of conversations. */
  rozmowaId: number | null;
  otworzRozmowe: (id: number | null) => void;
  /** Null until the first successful read. */
  rozmowy: CzatRozmowa[] | null;
  /** The last read of the list failed. */
  blad: boolean;
  /** Reads the list again; null when it could not be read. */
  odswiez: () => Promise<CzatRozmowa[] | null>;
  /** Unread everywhere except in the conversation being looked at. */
  nieprzeczytane: number;
  /** The conversations those are in, the freshest first. */
  noweRozmowy: CzatRozmowa[];
  /** Opens the window on one conversation, or (null) on the list. */
  pokaz: (id: number | null) => void;
  /** The conversation on screen has shown messages up to this id. */
  przeczytano: (rozmowaId: number, id: number) => void;
  /** The conversation on screen says whether the person is reading its end: if not, what comes stays unread. */
  ustawCzyta: (czyta: boolean) => void;
  /** The floating icon in the corner; put away by the person, the sidebar entry stays. */
  ikonaWidoczna: boolean;
  ustawIkonaWidoczna: (widoczna: boolean) => void;
}

/** From outside the provider (the bell, the dashboard, App itself): open the chat on one conversation. */
const POKAZ_ZDARZENIE = 'czat:pokaz';
export const pokazRozmoweCzatu = (rozmowaId: number | null): void => {
  window.dispatchEvent(new CustomEvent(POKAZ_ZDARZENIE, { detail: rozmowaId }));
};

const CzatContext = createContext<CzatStan | null>(null);

const KLUCZ_IKONY = 'czat.ikonaWidoczna';

/** How often the list is read: while it is on screen, and otherwise — for the counter alone. */
const LISTA_MS = 5_000;
const LICZNIK_MS = 20_000;

export const CzatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [otwarty, setOtwarty] = useState(false);
  const [ikonaWidoczna, ustawIkonaWidoczna] = useIkonaWRogu(KLUCZ_IKONY);
  const [rozmowaId, setRozmowaId] = useState<number | null>(null);
  const [rozmowy, setRozmowy] = useState<CzatRozmowa[] | null>(null);
  const [blad, setBlad] = useState(false);
  /** Last message seen per conversation, ahead of what the list read a moment ago still says. */
  const widziane = useRef(new Map<number, number>());
  const numerOdczytu = useRef(0);
  const asystent = useAsystent();
  const asystentOtwarty = asystent?.otwarty ?? false;
  const ustawAsystenta = asystent?.ustawOtwarty;

  const odswiez = useCallback(async () => {
    const numer = ++numerOdczytu.current;
    try {
      const odczyt = await window.electronAPI.czatRozmowy();
      if (numer !== numerOdczytu.current) return odczyt; // a later read is on its way
      setRozmowy(
        odczyt.map((r) =>
          r.ostatnia && r.ostatnia.id <= (widziane.current.get(r.id) ?? 0) ? { ...r, nieprzeczytane: 0 } : r,
        ),
      );
      setBlad(false);
      return odczyt;
    } catch {
      if (numer === numerOdczytu.current) setBlad(true); // the next round asks again
      return null;
    }
  }, []);

  const przeczytano = useCallback((id: number, wiadomoscId: number) => {
    if (wiadomoscId <= (widziane.current.get(id) ?? 0)) return;
    widziane.current.set(id, wiadomoscId);
    setRozmowy((prev) => prev && prev.map((r) => (r.id === id && r.nieprzeczytane > 0 ? { ...r, nieprzeczytane: 0 } : r)));
    window.electronAPI.czatPrzeczytano(id, wiadomoscId).catch(() => {
      // Not saved: forgotten here too, so the counter tells the truth and the next opening tries again.
      if (widziane.current.get(id) === wiadomoscId) widziane.current.delete(id);
    });
  }, []);

  // The two windows share the corner: opening one puts the other away.
  useEffect(() => {
    if (asystentOtwarty) setOtwarty(false);
  }, [asystentOtwarty]);

  // The open conversation is left out only while it is being read: what comes when the
  // person is away, in another program or scrolled up waits unread, and counts.
  const [czyta, ustawCzyta] = useState(true);
  const noweRozmowy = useMemo(
    () =>
      (rozmowy ?? [])
        .filter((r) => r.nieprzeczytane > 0 && !(otwarty && czyta && r.id === rozmowaId))
        .sort((a, b) => (b.ostatnia?.id ?? 0) - (a.ostatnia?.id ?? 0)),
    [rozmowy, otwarty, czyta, rozmowaId],
  );
  const nieprzeczytane = noweRozmowy.reduce((n, r) => n + r.nieprzeczytane, 0);

  const przelacz = useCallback(() => {
    if (!otwarty) {
      ustawAsystenta?.(false);
      // Back where one was — unless what is new is somewhere else: then the list, which shows where.
      const tutaj = rozmowy?.find((r) => r.id === rozmowaId)?.nieprzeczytane ?? 0;
      if (tutaj === 0 && nieprzeczytane > 0) setRozmowaId(null);
    }
    setOtwarty(!otwarty);
  }, [otwarty, ustawAsystenta, rozmowy, rozmowaId, nieprzeczytane]);
  const zamknij = useCallback(() => setOtwarty(false), []);

  const pokaz = useCallback((id: number | null) => {
    ustawAsystenta?.(false);
    setRozmowaId(id);
    setOtwarty(true);
    void odswiez().then((lista) => {
      // Not in it any more (left the group since): the list, not an endless spinner.
      if (lista && !lista.some((r) => r.id === id)) setRozmowaId((teraz) => (teraz === id ? null : teraz));
    });
  }, [odswiez, ustawAsystenta]);

  // A notification was clicked: on the desktop (from the main process) or in the app.
  useEffect(() => {
    const zApki = (e: Event) => pokaz((e as CustomEvent<number | null>).detail);
    window.addEventListener(POKAZ_ZDARZENIE, zApki);
    const zPulpitu = window.electronAPI.onOpenCzat(pokaz);
    return () => {
      window.removeEventListener(POKAZ_ZDARZENIE, zApki);
      zPulpitu();
    };
  }, [pokaz]);

  const listaNaEkranie = otwarty && rozmowaId === null;
  useEffect(() => {
    void odswiez();
    return pollWhileVisible(() => void odswiez(), listaNaEkranie ? LISTA_MS : LICZNIK_MS);
  }, [listaNaEkranie, odswiez]);

  // Out of a group (somebody took the person off it): back to the list. Only once
  // the conversation has been on the list — a new one may not be on it yet.
  const naLiscie = useRef<number | null>(null);
  useEffect(() => {
    if (rozmowaId === null || !rozmowy) return;
    if (rozmowy.some((r) => r.id === rozmowaId)) naLiscie.current = rozmowaId;
    else if (naLiscie.current === rozmowaId) setRozmowaId(null);
  }, [rozmowaId, rozmowy]);

  const value = useMemo<CzatStan>(
    () => ({
      otwarty, przelacz, zamknij, pokaz, rozmowaId, otworzRozmowe: setRozmowaId, rozmowy, blad, odswiez, nieprzeczytane,
      noweRozmowy, przeczytano, ustawCzyta, ikonaWidoczna, ustawIkonaWidoczna,
    }),
    [otwarty, przelacz, zamknij, pokaz, rozmowaId, rozmowy, blad, odswiez, nieprzeczytane, noweRozmowy, przeczytano,
      ikonaWidoczna, ustawIkonaWidoczna],
  );
  return <CzatContext.Provider value={value}>{children}</CzatContext.Provider>;
};

export function useCzat(): CzatStan | null {
  return useContext(CzatContext);
}
