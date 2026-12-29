/**
 * Tells the chat that the person is at the computer.
 *
 * The app lives in the tray, so a running app says nothing about its person.
 * What does is the time since the last keyboard or mouse input anywhere on the
 * computer, which the system gives whether or not our window is on screen.
 */
import { powerMonitor } from 'electron';
import log from 'electron-log';

/** One report a minute; CZAT_WIDZIANY_S in shared/czat.ts allows two to be missed. */
const CO_ILE_MS = 60_000;
/** A request caught by sleep or a changed network may never answer; the next report must not wait for it. */
export const LIMIT_ZGLOSZENIA_MS = 20_000;

interface Zaleznosci {
  /** The mailbox signed in, or null: then there is nobody to report. */
  getEmail: () => Promise<string | null>;
  /** Seconds since the last input on this computer. */
  bezczynnosc: () => number;
  zglos: (bezczynnyS: number) => Promise<void>;
}

function zLimitem(praca: Promise<void>): Promise<void> {
  return new Promise((ok, blad) => {
    const zegar = setTimeout(() => blad(new Error('no answer in time')), LIMIT_ZGLOSZENIA_MS);
    praca.then(ok, blad).finally(() => clearTimeout(zegar));
  });
}

/** One report. Never throws: without it colleagues see an older state, nothing else. */
export function utworzZglaszanie({ getEmail, bezczynnosc, zglos }: Zaleznosci): () => Promise<void> {
  let wToku = false;
  let zepsute = false;
  return async () => {
    if (wToku) return;
    wToku = true;
    try {
      await zLimitem(
        (async () => {
          if (!(await getEmail())) return;
          await zglos(bezczynnosc());
          zepsute = false;
        })(),
      );
    } catch (error) {
      // Once per outage, not every minute of it.
      if (!zepsute) log.warn('[CZAT] Presence not reported:', error instanceof Error ? error.message : error);
      zepsute = true;
    } finally {
      wToku = false;
    }
  };
}

export function uruchomObecnosc(zaleznosci: Omit<Zaleznosci, 'bezczynnosc'>): void {
  const zglos = utworzZglaszanie({ ...zaleznosci, bezczynnosc: () => powerMonitor.getSystemIdleTime() });
  void zglos();
  setInterval(() => void zglos(), CO_ILE_MS);
  // Back at the computer: colleagues need not wait for the next round.
  powerMonitor.on('resume', () => void zglos());
  powerMonitor.on('unlock-screen', () => void zglos());
}
