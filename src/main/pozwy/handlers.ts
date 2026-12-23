/**
 * IPC of Pozwy sądowe: the entries (list, one, add, save, delete), reading the
 * flat's XLS, the NBP rates, the flat's transfers from Księgowania, and the DOCX.
 * Who did something comes from the session, never from the renderer.
 */
import { BrowserWindow, dialog, ipcMain } from 'electron';
import fs from 'fs';
import path from 'path';
import log from 'electron-log';
import type DatabaseService from '../database';
import { IPC_CHANNELS } from '../../shared/types';
import { AppError } from '../../shared/app-errors';
import {
  POZEW_STATUSY,
  PozewDane,
  PozewKsiegowania,
  PozewStatus,
  PozewHistoria,
  PozwyHistoriaPostep,
  PozwyHistoriaWynik,
  PozwyStawkiStan,
  PozwyXlsPlik,
  PozwyXlsWynik,
  dataLabel,
  normalizePozewDane,
} from '../../shared/pozwy';
import { kartaPozwu } from '../../shared/pozwy-karta';
import { errorTextIn } from '../errorText';
import { safeFileName } from '../pathGuards';
import { showOpenDialog } from '../dialogs';
import { pobierzStawkiNbp } from './nbp';
import { czytajPlikPozwu } from './xls';
import { archiwum } from '../archiwum';
import { czytajTekst, CzytajZChmury, DOMYSLNE_KONTA_LOKALI, przelewyLokalu } from './ksiegowania';
import { kartaDocx } from './docx';
import { kartaPdf } from './pdf';
import { czytajHistorie } from './historia';

export interface PozwyDeps {
  getMainWindow: () => BrowserWindow | null;
  database: DatabaseService;
  who: () => Promise<string>;
  /** A path from the database or the renderer as safe to read, or null. */
  sprawdzSciezke: (sciezka: string) => string | null;
  downloads: string;
  /** The Anthropic key, '' when AI is not set up. */
  apiKey: () => string;
}

const XLS = /\.(xls|xlsx)$/i;
const PDF = /\.pdf$/i;

/**
 * The cloud copy of an accounting file this computer does not have — downloaded
 * quietly (no progress window: the check runs in the background), read and removed.
 */
const zChmury: CzytajZChmury = async (plikKsiegowy) => {
  const wynik = await archiwum.otworzZChmury(plikKsiegowy, () => undefined);
  if (!wynik || !('sciezka' in wynik)) return null;
  try {
    return czytajTekst(wynik.sciezka);
  } finally {
    fs.rm(wynik.sciezka, { force: true }, () => undefined);
  }
};

/**
 * Who read a file in, who changed the case's status and who chose the stored
 * rates when NBP did not answer — the session's user, written where the renderer
 * left the name blank (it never names anybody itself).
 */
function zKim(dane: PozewDane, kto: string): PozewDane {
  const pliki = dane.pliki.map((p) => (p.wczytal ? p : { ...p, wczytal: kto }));
  const historie = dane.historie.map((h) => (h.wczytal ? h : { ...h, wczytal: kto }));
  const statusy = dane.statusy.map((z) => (z.by ? z : { ...z, by: kto }));
  const zr = dane.wynik?.stawkiZrodlo;
  const wynik =
    dane.wynik && zr && zr.rodzaj === 'zapisane' && !zr.zatwierdzil
      ? { ...dane.wynik, stawkiZrodlo: { ...zr, zatwierdzil: kto } }
      : dane.wynik;
  return { ...dane, pliki, historie, statusy, wynik };
}

export function registerPozwyHandlers(deps: PozwyDeps): void {
  const { database } = deps;

  ipcMain.handle(IPC_CHANNELS.POZWY_LISTA, async () => database.getPozwySkrot());

  ipcMain.handle(IPC_CHANNELS.POZWY_GET, async (_, id: number) => {
    const pozew = await database.getPozew(id);
    if (!pozew) throw new AppError('pozewGone');
    return pozew;
  });

  ipcMain.handle(IPC_CHANNELS.POZWY_DODAJ, async (_, adresNazwa: string, dane: PozewDane) => {
    const kto = await deps.who();
    return database.addPozew(adresNazwa, zKim(normalizePozewDane(dane), kto), kto);
  });

  ipcMain.handle(IPC_CHANNELS.POZWY_ZAPISZ, async (_, id: number, adresNazwa: string, dane: PozewDane, wczytano: string) => {
    const kto = await deps.who();
    return database.setPozew(id, adresNazwa, zKim(normalizePozewDane(dane), kto), wczytano, kto);
  });

  ipcMain.handle(IPC_CHANNELS.POZWY_STATUS, async (_, id: number, status: PozewStatus) => {
    if (!POZEW_STATUSY.includes(status)) throw new Error(`pozwy:status — unknown status ${String(status)}`);
    return database.setPozewStatus(id, status, await deps.who());
  });

  ipcMain.handle(IPC_CHANNELS.POZWY_USUN, async (_, id: number) => {
    await database.deletePozew(id);
    return true;
  });

  /**
   * The flat's account exports: the given paths (dropped on the form) or, with
   * none, the ones picked in a dialog. A file that cannot be read is named with
   * the reason; the others still come back.
   */
  ipcMain.handle(IPC_CHANNELS.POZWY_XLS, async (_, sciezki?: string[]): Promise<PozwyXlsWynik | null> => {
    let lista: string[];
    if (Array.isArray(sciezki) && sciezki.length > 0) {
      lista = sciezki.map((s) => deps.sprawdzSciezke(s)).filter((s): s is string => !!s && XLS.test(s));
    } else {
      const win = deps.getMainWindow();
      if (!win) return null;
      const res = await showOpenDialog(win, {
        title: 'Wydruk konta lokalu (XLS)',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Excel', extensions: ['xls', 'xlsx'] }],
      });
      if (res.canceled) return null;
      lista = res.filePaths;
    }
    const pliki: PozwyXlsPlik[] = [];
    const bledy: string[] = [];
    for (const s of lista) {
      try {
        pliki.push(czytajPlikPozwu(s));
      } catch (error: unknown) {
        log.warn(`[POZWY] XLS ${path.basename(s)}: ${error instanceof Error ? error.message : String(error)}`);
        bledy.push(errorTextIn(database, error));
      }
    }
    return { pliki, bledy, kto: await deps.who() };
  });

  /**
   * Bank account histories (PDF) for the transfers' titles: the given paths (dropped
   * on the form) or, with none, the ones picked in a dialog. Each is read by the AI
   * and checked against its own text; a file that fails is named with the reason.
   */
  ipcMain.handle(IPC_CHANNELS.POZWY_HISTORIA, async (_, sciezki?: string[]): Promise<PozwyHistoriaWynik | null> => {
    const apiKey = deps.apiKey();
    if (!apiKey) throw new AppError('aiNotConfigured');
    let lista: string[];
    if (Array.isArray(sciezki) && sciezki.length > 0) {
      lista = sciezki.map((s) => deps.sprawdzSciezke(s)).filter((s): s is string => !!s && PDF.test(s));
    } else {
      const win = deps.getMainWindow();
      if (!win) return null;
      const res = await showOpenDialog(win, {
        title: 'Historia rachunku z banku (PDF)',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      });
      if (res.canceled) return null;
      lista = res.filePaths;
    }
    const kto = await deps.who();
    const historie: PozewHistoria[] = [];
    const bledy: string[] = [];
    for (const [i, s] of lista.entries()) {
      // The renderer shows a progress window while the model reads; it closes when this call returns.
      const postep = (etap: PozwyHistoriaPostep['etap']) =>
        deps.getMainWindow()?.webContents.send(IPC_CHANNELS.POZWY_HISTORIA_POSTEP, { plik: path.basename(s), nr: i + 1, z: lista.length, etap });
      try {
        historie.push(await czytajHistorie(s, apiKey, database.getAiModel(), kto, postep));
      } catch (error: unknown) {
        log.warn(`[POZWY] History ${path.basename(s)}: ${error instanceof Error ? error.message : String(error)}`);
        bledy.push(`${path.basename(s)}: ${errorTextIn(database, error)}`);
      }
    }
    return { historie, bledy };
  });

  /** NBP's rates now, stored as the table; throws when NBP does not answer (the renderer then asks). */
  ipcMain.handle(IPC_CHANNELS.POZWY_STAWKI_NBP, async (): Promise<PozwyStawkiStan> => {
    const stawki = await pobierzStawkiNbp();
    return database.zapiszStawkiNbp(stawki, new Date().toISOString());
  });

  ipcMain.handle(IPC_CHANNELS.POZWY_STAWKI_ZAPISANE, async (): Promise<PozwyStawkiStan> => database.getPozwyStawkiStan());

  ipcMain.handle(
    IPC_CHANNELS.POZWY_KSIEGOWANIA,
    async (_, adresNazwa: string, lokal: string, lata: number[]): Promise<PozewKsiegowania> => {
      const [konwersje, historia, adresy, typy] = await Promise.all([
        database.getKsiegowaniaKonwersje(),
        database.getAllHistory(),
        database.getAllAdresy(),
        database.getKontoTypy(),
      ]);
      // Only accounts under an apartment prefix are flats' accounts — never the bank symbol every expense credits.
      const konta = typy.length
        ? { prefiksy: typy.map((t) => t.apartmentPrefix), bankowe: typy.map((t) => t.bankAccountSymbol) }
        : DOMYSLNE_KONTA_LOKALI;
      const wynik = await przelewyLokalu(
        [...konwersje, ...historia],
        adresy,
        adresNazwa,
        lokal,
        lata,
        await deps.who(),
        deps.sprawdzSciezke,
        konta,
        zChmury,
      );
      log.info(
        `[POZWY] Księgowania of ${adresNazwa}, flat ${lokal}: ${wynik.przelewy.length} transfers, ` +
          `${wynik.miesiace.length} months booked, ${wynik.nieczytelne.length} unreadable here`,
      );
      return wynik;
    },
  );

  /**
   * The card of an entry as saved — its last computed result — into a file the
   * user picks. Refused while the result has problems that block it.
   */
  /**
   * The card of a saved entry, as DOCX or PDF, where the user says — drawn from
   * the saved result only, and only when that result is ready for court.
   */
  const zapiszKarte = async (id: number, format: 'docx' | 'pdf'): Promise<string | null> => {
    const pozew = await database.getPozew(id);
    if (!pozew) throw new AppError('pozewGone');
    const zapis = pozew.dane.wynik;
    if (!zapis || !zapis.wynik.gotowy) throw new AppError('pozewNotReady');
    const teraz = new Date().toISOString();
    const model = kartaPozwu({ adresNazwa: pozew.adresNazwa, dane: pozew.dane, wynik: zapis.wynik, stawkiZrodlo: zapis.stawkiZrodlo, teraz });
    const win = deps.getMainWindow();
    if (!win) return null;
    const kto = pozew.dane.dluznik.imieNazwisko.trim() || pozew.adresNazwa;
    const nazwa = safeFileName(`Karta zadłużenia - ${kto} - ${dataLabel(zapis.wynik.odsetkiNaDzien)}.${format}`, `Karta zadłużenia.${format}`);
    const res = await dialog.showSaveDialog(win, {
      title: 'Zapisz dokument',
      defaultPath: path.join(deps.downloads, nazwa),
      filters: [format === 'pdf' ? { name: 'PDF', extensions: ['pdf'] } : { name: 'Word', extensions: ['docx'] }],
    });
    if (res.canceled || !res.filePath) return null;
    if (format === 'pdf') await kartaPdf(model, res.filePath);
    else fs.writeFileSync(res.filePath, kartaDocx(model, teraz));
    await database.recordPozewPobranie(id, path.basename(res.filePath), await deps.who());
    log.info(`[POZWY] Card of entry ${id} saved to ${res.filePath}`);
    return res.filePath;
  };

  ipcMain.handle(IPC_CHANNELS.POZWY_DOCX, async (_, id: number) => zapiszKarte(id, 'docx'));
  ipcMain.handle(IPC_CHANNELS.POZWY_PDF, async (_, id: number) => zapiszKarte(id, 'pdf'));
}
