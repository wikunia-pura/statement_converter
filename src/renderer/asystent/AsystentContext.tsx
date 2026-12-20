import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { AsystentEkran } from '../../shared/asystent/typy';

/**
 * The assistant's panel as the rest of the app reaches it: open or close it,
 * open it with a question typed in, and tell it what the screen in front of the
 * person shows (the review of a statement's transactions, for one).
 */
export interface AsystentApi {
  otwarty: boolean;
  ustawOtwarty: (otwarty: boolean) => void;
  przelacz: () => void;
  /** Open the panel with this question in the box — typed in, not sent. */
  zapytaj: (tresc: string) => void;
  /** The floating icon in the corner; hidden by the person, the sidebar entry stays. */
  ikonaWidoczna: boolean;
  ustawIkonaWidoczna: (widoczna: boolean) => void;
}

interface AsystentStan extends AsystentApi {
  /** The question a view asked to type in; the nonce makes the same text twice count twice. */
  wpis: { tresc: string; nonce: number } | null;
  /** What the screen shows now, read when a question is sent. */
  ekran: () => AsystentEkran | null;
  /** Register the screen's source; returns its removal (which leaves a newer source alone). */
  ustawEkran: (zrodlo: () => AsystentEkran | null) => () => void;
}

const AsystentContext = createContext<AsystentStan | null>(null);

const KLUCZ_IKONY = 'asystent.ikonaWidoczna';

/**
 * Something outside the provider's tree (the error dialog sits above it) asks
 * the panel to open with a question typed in: `detail` is the question.
 */
export const ASYSTENT_ZAPYTAJ_ZDARZENIE = 'asystent:zapytaj';

function wczytajIkone(): boolean {
  try {
    return window.localStorage.getItem(KLUCZ_IKONY) !== '0';
  } catch {
    return true;
  }
}

export const AsystentProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [otwarty, ustawOtwarty] = useState(false);
  const [ikonaWidoczna, ustawIkone] = useState(wczytajIkone);
  const ustawIkonaWidoczna = useCallback((widoczna: boolean) => {
    ustawIkone(widoczna);
    try {
      window.localStorage.setItem(KLUCZ_IKONY, widoczna ? '1' : '0');
    } catch {
      // the choice then lasts until the app closes
    }
  }, []);
  const [wpis, ustawWpis] = useState<{ tresc: string; nonce: number } | null>(null);
  // Screens stack: the one opened last (a review over the Pulpit) answers; closing it hands back to the one under it.
  const zrodlaEkranu = useRef<(() => AsystentEkran | null)[]>([]);

  const przelacz = useCallback(() => ustawOtwarty((o) => !o), []);
  const zapytaj = useCallback((tresc: string) => {
    ustawWpis((prev) => ({ tresc, nonce: (prev?.nonce ?? 0) + 1 }));
    ustawOtwarty(true);
  }, []);
  useEffect(() => {
    const naPytanie = (e: Event) => {
      const tresc = (e as CustomEvent<unknown>).detail;
      if (typeof tresc === 'string' && tresc.trim()) zapytaj(tresc);
    };
    window.addEventListener(ASYSTENT_ZAPYTAJ_ZDARZENIE, naPytanie);
    return () => window.removeEventListener(ASYSTENT_ZAPYTAJ_ZDARZENIE, naPytanie);
  }, [zapytaj]);
  const ekran = useCallback(() => {
    try {
      return zrodlaEkranu.current[zrodlaEkranu.current.length - 1]?.() ?? null;
    } catch {
      return null; // the screen is a courtesy: a question goes without it
    }
  }, []);
  const ustawEkran = useCallback((zrodlo: () => AsystentEkran | null) => {
    zrodlaEkranu.current.push(zrodlo);
    return () => {
      zrodlaEkranu.current = zrodlaEkranu.current.filter((z) => z !== zrodlo);
    };
  }, []);

  const value = useMemo<AsystentStan>(
    () => ({ otwarty, ustawOtwarty, przelacz, zapytaj, wpis, ekran, ustawEkran, ikonaWidoczna, ustawIkonaWidoczna }),
    [otwarty, przelacz, zapytaj, wpis, ekran, ustawEkran, ikonaWidoczna, ustawIkonaWidoczna],
  );
  return <AsystentContext.Provider value={value}>{children}</AsystentContext.Provider>;
};

/** The panel's controls, or null outside the provider (a view rendered on its own in a test). */
export function useAsystent(): AsystentApi | null {
  return useContext(AsystentContext);
}

/** The panel's own view of the state. */
export function useAsystentStan(): AsystentStan | null {
  return useContext(AsystentContext);
}

/**
 * While the calling view is on screen, a question sent to the assistant carries
 * what `zrodlo` returns — read only at that moment, so building the text costs
 * nothing until someone asks.
 */
export function useAsystentEkran(zrodlo: () => AsystentEkran | null): void {
  const stan = useContext(AsystentContext);
  const ostatnie = useRef(zrodlo);
  ostatnie.current = zrodlo;
  const ustawEkran = stan?.ustawEkran;
  useEffect(() => {
    if (!ustawEkran) return undefined;
    return ustawEkran(() => ostatnie.current());
  }, [ustawEkran]);
}
