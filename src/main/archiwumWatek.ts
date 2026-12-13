/**
 * The main process's side of the cloud copies' utility process
 * (main/archiwumWorker.ts): started on first use, one process for the app's
 * lifetime, jobs matched to answers by id.
 *
 * If the process cannot start, or keeps dying, the same functions run inline
 * (main/archiwumPraca.ts) — slower for the window, but the copies still go. A
 * job whose process died under it is run inline once, so nothing waits forever.
 */
import path from 'path';
import { utilityProcess, type UtilityProcess } from 'electron';
import log from 'electron-log';
import {
  pobierzPlik,
  WynikPobrania,
  WynikWysylki,
  wyslijPlik,
  ZadaniePobrania,
  ZadanieWysylki,
} from './archiwumPraca';

/** After this many deaths the process is not started again until the app restarts. */
const MAX_AWARII = 3;
/** A job that has not answered by then is given up (and run inline). */
const LIMIT_CZASU_MS = 15 * 60 * 1000;

interface Oczekujace {
  resolve: (wynik: unknown) => void;
  naAwarie: () => void;
  onPostep?: (pobrane: number, razem: number) => void;
  timer: NodeJS.Timeout;
}

export interface Zlecenie<T> {
  wynik: Promise<T>;
  anuluj: () => void;
}

class ArchiwumWatek {
  private proces: UtilityProcess | null = null;
  private awarie = 0;
  private wylaczony = false;
  private nastepneId = 1;
  private readonly oczekujace = new Map<number, Oczekujace>();

  private uruchom(): UtilityProcess | null {
    if (this.wylaczony) return null;
    if (this.proces) return this.proces;
    try {
      const proces = utilityProcess.fork(path.join(__dirname, 'archiwumWorker.js'), [], {
        serviceName: 'FileFunky - pliki w chmurze',
        stdio: 'ignore',
      });
      proces.on('message', (m: { id?: number; wynik?: unknown; postep?: { pobrane: number; razem: number } }) => {
        const czeka = typeof m?.id === 'number' ? this.oczekujace.get(m.id) : undefined;
        if (!czeka) return;
        if (m.postep) {
          czeka.onPostep?.(m.postep.pobrane, m.postep.razem);
          return;
        }
        clearTimeout(czeka.timer);
        this.oczekujace.delete(m.id as number);
        czeka.resolve(m.wynik);
      });
      proces.on('exit', (code) => {
        if (this.proces === proces) this.proces = null;
        const przerwane = [...this.oczekujace.values()];
        this.oczekujace.clear();
        if (code !== 0 || przerwane.length > 0) {
          this.awarie++;
          if (this.awarie >= MAX_AWARII && !this.wylaczony) {
            this.wylaczony = true;
            log.warn(`[ARCHIWUM] the background process died ${this.awarie} times — working inline until restart`);
          } else {
            log.warn(`[ARCHIWUM] the background process ended (code ${code})`);
          }
        }
        for (const czeka of przerwane) {
          clearTimeout(czeka.timer);
          czeka.naAwarie();
        }
      });
      this.proces = proces;
      return proces;
    } catch (error: unknown) {
      this.wylaczony = true;
      log.warn(`[ARCHIWUM] the background process did not start — working inline: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }

  private zlec<T>(
    typ: 'wyslij' | 'pobierz',
    zadanie: ZadanieWysylki | ZadaniePobrania,
    inline: (signal: AbortSignal) => Promise<T>,
    onPostep?: (pobrane: number, razem: number) => void,
  ): Zlecenie<T> {
    const kontroler = new AbortController();
    const proces = this.uruchom();
    if (!proces) return { wynik: inline(kontroler.signal), anuluj: () => kontroler.abort() };

    const id = this.nastepneId++;
    const wynik = new Promise<T>((resolve) => {
      // A cancelled download run inline with its aborted signal ends as cancelled at once.
      const naAwarie = () => resolve(inline(kontroler.signal));
      const timer = setTimeout(() => {
        if (!this.oczekujace.delete(id)) return;
        log.warn(`[ARCHIWUM] background job ${id} did not answer in time — run inline`);
        proces.postMessage({ id, typ: 'anuluj' });
        resolve(inline(kontroler.signal));
      }, LIMIT_CZASU_MS);
      this.oczekujace.set(id, { resolve: resolve as (w: unknown) => void, naAwarie, onPostep, timer });
      proces.postMessage({ id, typ, zadanie });
    });
    return {
      wynik,
      anuluj: () => {
        kontroler.abort();
        if (this.oczekujace.has(id)) proces.postMessage({ id, typ: 'anuluj' });
      },
    };
  }

  wyslij(zadanie: ZadanieWysylki): Promise<WynikWysylki> {
    return this.zlec('wyslij', zadanie, (signal) => wyslijPlik(zadanie, signal)).wynik;
  }

  pobierz(zadanie: ZadaniePobrania, onPostep: (pobrane: number, razem: number) => void): Zlecenie<WynikPobrania> {
    return this.zlec('pobierz', zadanie, (signal) => pobierzPlik(zadanie, onPostep, signal), onPostep);
  }
}

export const archiwumWatek = new ArchiwumWatek();
