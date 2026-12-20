/**
 * The main process's side of the mailbox utility process (main/pocztaWorker.ts):
 * started on first use, one process for the app's lifetime, jobs matched to
 * answers by id. If the process cannot start or keeps dying, the same functions
 * run inline (main/poczta/imapPraca.ts); a job whose process died under it is
 * run inline once, so nothing waits forever. A job that does not answer in time
 * ends the process: a reader stuck on a file would otherwise block every later
 * job. Inline, a scan leaves the PDF attachments unread (`bezPdf`), so the file
 * that broke the process cannot freeze the app.
 */
import path from 'path';
import { utilityProcess, type UtilityProcess } from 'electron';
import log from 'electron-log';
import {
  pobierzOryginal,
  pobierzZalacznik,
  skanuj,
  testuj,
  type ImapBlad,
  type ImapKonfig,
  type WynikOryginalu,
  type WynikSkanu,
  type WynikTestu,
  type WynikZalacznika,
  type ZadanieOryginalu,
  type ZadanieSkanu,
  type ZadanieZalacznika,
} from './poczta/imapPraca';

const MAX_AWARII = 3;
/** One job (a mailbox read, an attachment) never takes longer than this. */
const LIMIT_CZASU_MS = 5 * 60 * 1000;

interface Oczekujace {
  resolve: (wynik: unknown) => void;
  naAwarie: () => void;
  timer: NodeJS.Timeout;
}

class PocztaWatek {
  private proces: UtilityProcess | null = null;
  private awarie = 0;
  private wylaczony = false;
  private nastepneId = 1;
  private readonly oczekujace = new Map<number, Oczekujace>();

  private uruchom(): UtilityProcess | null {
    if (this.wylaczony) return null;
    if (this.proces) return this.proces;
    try {
      const proces = utilityProcess.fork(path.join(__dirname, 'pocztaWorker.js'), [], {
        serviceName: 'FileFunky - poczta',
        stdio: 'ignore',
      });
      proces.on('message', (m: { id?: number; wynik?: unknown }) => {
        const czeka = typeof m?.id === 'number' ? this.oczekujace.get(m.id) : undefined;
        if (!czeka) return;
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
            log.warn(`[POCZTA] the background process died ${this.awarie} times — working inline until restart`);
          } else {
            log.warn(`[POCZTA] the background process ended (code ${code})`);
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
      log.warn(`[POCZTA] the background process did not start — working inline: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }

  private zlec<T>(typ: string, zadanie: unknown, inline: () => Promise<T>): Promise<T> {
    const proces = this.uruchom();
    if (!proces) return inline();
    const id = this.nastepneId++;
    return new Promise<T>((resolve) => {
      const timer = setTimeout(() => {
        if (!this.oczekujace.delete(id)) return;
        log.warn(`[POCZTA] background job ${id} (${typ}) did not answer in time — ending the background process`);
        resolve({ ok: false, kod: 'siec', blad: 'Timeout' } as unknown as T);
        // A hung process would leave every later job waiting the same time; the
        // exit handler counts it and hands the other jobs to the inline path.
        if (this.proces === proces) proces.kill();
      }, LIMIT_CZASU_MS);
      this.oczekujace.set(id, { resolve: resolve as (w: unknown) => void, naAwarie: () => resolve(inline()), timer });
      proces.postMessage({ id, typ, zadanie });
    });
  }

  skanuj(zadanie: ZadanieSkanu): Promise<WynikSkanu | ImapBlad> {
    return this.zlec('skanuj', zadanie, () => skanuj({ ...zadanie, bezPdf: true }));
  }

  oryginal(zadanie: ZadanieOryginalu): Promise<WynikOryginalu | ImapBlad> {
    return this.zlec('oryginal', zadanie, () => pobierzOryginal(zadanie));
  }

  zalacznik(zadanie: ZadanieZalacznika): Promise<WynikZalacznika | ImapBlad> {
    return this.zlec('zalacznik', zadanie, () => pobierzZalacznik(zadanie));
  }

  testuj(konfig: ImapKonfig): Promise<WynikTestu | ImapBlad> {
    return this.zlec('testuj', konfig, () => testuj(konfig));
  }
}

export const pocztaWatek = new PocztaWatek();
