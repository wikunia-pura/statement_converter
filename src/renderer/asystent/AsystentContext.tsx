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

export const AsystentProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [otwarty, ustawOtwarty] = useState(false);
  const [wpis, ustawWpis] = useState<{ tresc: string; nonce: number } | null>(null);
  const zrodloEkranu = useRef<(() => AsystentEkran | null) | null>(null);

  const przelacz = useCallback(() => ustawOtwarty((o) => !o), []);
  const zapytaj = useCallback((tresc: string) => {
    ustawWpis((prev) => ({ tresc, nonce: (prev?.nonce ?? 0) + 1 }));
    ustawOtwarty(true);
  }, []);
  const ekran = useCallback(() => {
    try {
      return zrodloEkranu.current?.() ?? null;
    } catch {
      return null; // the screen is a courtesy: a question goes without it
    }
  }, []);
  const ustawEkran = useCallback((zrodlo: () => AsystentEkran | null) => {
    zrodloEkranu.current = zrodlo;
    return () => {
      if (zrodloEkranu.current === zrodlo) zrodloEkranu.current = null;
    };
  }, []);

  const value = useMemo<AsystentStan>(
    () => ({ otwarty, ustawOtwarty, przelacz, zapytaj, wpis, ekran, ustawEkran }),
    [otwarty, przelacz, zapytaj, wpis, ekran, ustawEkran],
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
