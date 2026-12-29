import { useEffect, useState } from 'react';
import { kluczOsoby, stanOsoby, type CzatStanOsoby } from '../../shared/czat';
import { pollWhileVisible } from '../hooks/pollWhileVisible';
import type { Language, translations } from '../translations';

export interface Obecnosc {
  stan: CzatStanOsoby;
  /** Last keyboard or mouse input on their computer. */
  ostatnio: Date;
}

/** By mailbox. A person who is not in it has never reported: nothing is claimed about them. */
export type Obecni = ReadonlyMap<string, Obecnosc>;

const OBECNI_MS = 20_000;
const NIKT: Obecni = new Map();

/** Who is at the computer, read while the chat window is open. */
export function useObecnosc(otwarty: boolean): Obecni {
  const [obecni, setObecni] = useState<Obecni>(NIKT);
  useEffect(() => {
    if (!otwarty) return undefined;
    let aktualne = true;
    const wczytaj = async () => {
      // No dots rather than old ones when the read fails.
      const odczyt = await window.electronAPI.czatObecni().catch(() => []);
      if (!aktualne) return;
      const teraz = Date.now();
      setObecni(
        new Map(odczyt.map((o) => [o.email, { stan: stanOsoby(o), ostatnio: new Date(teraz - o.aktywnyS * 1000) }])),
      );
    };
    void wczytaj();
    const stop = pollWhileVisible(() => void wczytaj(), OBECNI_MS);
    return () => {
      aktualne = false;
      stop();
      // Reopened hours later, the window must not show the dots of the last time.
      setObecni(NIKT);
    };
  }, [otwarty]);
  return obecni;
}

export const obecnoscOsoby = (obecni: Obecni, email: string | undefined): Obecnosc | undefined =>
  email === undefined ? undefined : obecni.get(kluczOsoby(email));

/** "At the computer", or since when not. */
export function opisObecnosci(
  { stan, ostatnio }: Obecnosc,
  t: (typeof translations)[Language],
  language: Language,
): string {
  if (stan === 'jest') return t.czatPrzyKomputerze;
  const locale = language === 'en' ? 'en-GB' : 'pl-PL';
  const godzina = ostatnio.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const kiedy =
    ostatnio.toDateString() === new Date().toDateString()
      ? godzina
      : `${ostatnio.toLocaleDateString(locale, { day: 'numeric', month: 'short' })}, ${godzina}`;
  return (stan === 'odszedl' ? t.czatOdszedl : t.czatOffline).replace('{kiedy}', kiedy);
}
