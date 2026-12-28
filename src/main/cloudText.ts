import fs from 'fs';
import { archiwum } from './archiwum';
import { czytajTekst, CzytajZChmury } from './pozwy/ksiegowania';

/**
 * The cloud copy of a converter's text file this computer does not have —
 * downloaded quietly (no progress window: the callers run in the background),
 * read and removed. Null when there is no copy.
 */
export const tekstZChmury: CzytajZChmury = async (plik) => {
  const wynik = await archiwum.otworzZChmury(plik, () => undefined);
  if (!wynik || !('sciezka' in wynik)) return null;
  try {
    return czytajTekst(wynik.sciezka);
  } finally {
    fs.rm(wynik.sciezka, { force: true }, () => undefined);
  }
};
