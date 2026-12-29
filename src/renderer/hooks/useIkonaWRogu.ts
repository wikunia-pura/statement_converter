import { useCallback, useState } from 'react';

/** Whether a floating icon in the corner is shown — the person's choice, remembered on this computer. */
export function useIkonaWRogu(klucz: string): [widoczna: boolean, ustaw: (widoczna: boolean) => void] {
  const [widoczna, setWidoczna] = useState(() => {
    try {
      return window.localStorage.getItem(klucz) !== '0';
    } catch {
      return true;
    }
  });
  const ustaw = useCallback(
    (nowa: boolean) => {
      setWidoczna(nowa);
      try {
        window.localStorage.setItem(klucz, nowa ? '1' : '0');
      } catch {
        // the choice then lasts until the app closes
      }
    },
    [klucz],
  );
  return [widoczna, ustaw];
}
