/**
 * IPC of Przeglądy: the dictionary of kinds, the inspections, a community's
 * settings for a kind, and the attachments (pick → token → upload, preview,
 * download, delete). Who did something comes from the session, never from the
 * renderer.
 */
import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import log from 'electron-log';
import type DatabaseService from '../database';
import { IPC_CHANNELS } from '../../shared/types';
import { AppError } from '../../shared/app-errors';
import type { PrzegladZalacznik, PrzegladZalacznikOdmowa } from '../../shared/przeglady';
import { safeFileName } from '../pathGuards';
import { showOpenDialog } from '../dialogs';
import { checkZalacznik, downloadZalacznik, localZalacznikCopy, removeZalaczniki, uploadZalacznik } from './storage';

export interface PrzegladyDeps {
  getMainWindow: () => BrowserWindow | null;
  database: DatabaseService;
  who: () => Promise<string>;
  /** A local copy as safe to open, or null. */
  sprawdzSciezke: (sciezka: string) => string | null;
  /** The app's own viewer (PDF and images). */
  pokaz: (sciezka: string, tytul: string) => Promise<boolean>;
}

const ODMOWY: readonly PrzegladZalacznikOdmowa[] = ['too_large', 'not_a_file', 'unreadable', 'wrong_type'];

export function registerPrzegladyHandlers(deps: PrzegladyDeps): void {
  const { database, who } = deps;

  ipcMain.handle(IPC_CHANNELS.PRZEGLADY_STAN, async () => database.getPrzegladyStan());

  ipcMain.handle(IPC_CHANNELS.PRZEGLADY_TYP_DODAJ, async (_, dane: unknown) => database.addPrzegladTyp(dane, await who()));

  ipcMain.handle(IPC_CHANNELS.PRZEGLADY_TYP_ZAPISZ, async (_, id: number, dane: unknown) =>
    database.updatePrzegladTyp(Number(id), dane),
  );

  ipcMain.handle(IPC_CHANNELS.PRZEGLADY_TYP_USUN, async (_, id: number) => {
    const obiekty = await database.deletePrzegladTyp(Number(id));
    void removeZalaczniki(obiekty);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.PRZEGLADY_TYP_KOLEJNOSC, async (_, ids: unknown) => {
    await database.reorderPrzegladyTypy(Array.isArray(ids) ? ids.map(Number) : []);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.PRZEGLADY_DODAJ, async (_, typId: number, adresId: number, dane: unknown) =>
    database.addPrzeglad(Number(typId), Number(adresId), dane, await who()),
  );

  ipcMain.handle(IPC_CHANNELS.PRZEGLADY_ZAPISZ, async (_, id: number, dane: unknown) =>
    database.updatePrzeglad(Number(id), dane, await who()),
  );

  ipcMain.handle(IPC_CHANNELS.PRZEGLADY_USUN, async (_, id: number) => {
    const obiekty = await database.deletePrzeglad(Number(id));
    void removeZalaczniki(obiekty);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.PRZEGLADY_WSPOLNOTA, async (_, typId: number, adresId: number, dane: unknown) =>
    database.setPrzegladWspolnota(Number(typId), Number(adresId), dane, await who()),
  );

  // Picking and uploading are two calls, as for the community documents: the
  // dialog can stay open for minutes, and a path never comes back from the
  // renderer — a token does.
  const wybrane = new Map<string, string>();

  ipcMain.handle(IPC_CHANNELS.PRZEGLADY_ZALACZNIK_WYBIERZ, async () => {
    const window = deps.getMainWindow();
    if (!window) return null;
    const result = await showOpenDialog(window, {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'PDF, JPG, PNG', extensions: ['pdf', 'jpg', 'jpeg', 'png'] }],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const pliki: { token: string; nazwa: string; rozmiar: number }[] = [];
    const odrzucone: { nazwa: string; error: PrzegladZalacznikOdmowa }[] = [];
    for (const filePath of result.filePaths) {
      const checked = await checkZalacznik(filePath);
      if (!checked.ok) {
        odrzucone.push({ nazwa: path.basename(filePath), error: checked.error });
        continue;
      }
      const token = randomUUID();
      wybrane.set(token, filePath);
      pliki.push({ token, nazwa: path.basename(filePath), rozmiar: checked.size });
    }
    return { pliki, odrzucone };
  });

  ipcMain.handle(
    IPC_CHANNELS.PRZEGLADY_ZALACZNIK_DODAJ,
    async (
      _,
      token: string,
      przegladId: number,
    ): Promise<{ ok: true; zalacznik: PrzegladZalacznik } | { ok: false; error: PrzegladZalacznikOdmowa | 'failed' }> => {
      const filePath = wybrane.get(String(token));
      wybrane.delete(String(token));
      if (!filePath || !Number.isInteger(Number(przegladId))) return { ok: false, error: 'failed' };
      let obiekt: string | null = null;
      try {
        const kto = await who();
        const sent = await uploadZalacznik(filePath);
        obiekt = sent.obiekt;
        const zalacznik = await database.addPrzegladZalacznik({
          przegladId: Number(przegladId),
          nazwa: sent.nazwa,
          obiekt: sent.obiekt,
          rozmiar: sent.rozmiar,
          dodanyBy: kto,
        });
        return { ok: true, zalacznik };
      } catch (error: unknown) {
        // The file went up but its row did not: it would be a file nobody lists.
        if (obiekt) void removeZalaczniki([obiekt]);
        const message = error instanceof Error ? error.message : String(error);
        if ((ODMOWY as readonly string[]).includes(message)) return { ok: false, error: message as PrzegladZalacznikOdmowa };
        // A refusal worth its own words (the inspection is gone) reaches the renderer as one.
        if (error instanceof AppError) throw error;
        log.error('[PRZEGLADY] attachment upload failed:', message);
        return { ok: false, error: 'failed' };
      }
    },
  );

  ipcMain.handle(IPC_CHANNELS.PRZEGLADY_ZALACZNIK_USUN, async (_, id: number) => {
    const obiekt = await database.deletePrzegladZalacznik(Number(id));
    if (obiekt) void removeZalaczniki([obiekt]);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.PRZEGLADY_ZALACZNIK_PODGLAD, async (_, id: number) => {
    const zalacznik = await database.getPrzegladZalacznik(Number(id));
    if (!zalacznik) throw new AppError('przegladZalacznikNieMa');
    const copy = deps.sprawdzSciezke(await localZalacznikCopy(zalacznik.obiekt));
    if (!copy) return false;
    return deps.pokaz(copy, zalacznik.nazwa);
  });

  ipcMain.handle(IPC_CHANNELS.PRZEGLADY_ZALACZNIK_POBIERZ, async (_, id: number) => {
    const zalacznik = await database.getPrzegladZalacznik(Number(id));
    if (!zalacznik) throw new AppError('przegladZalacznikNieMa');
    const window = deps.getMainWindow();
    if (!window) return null;
    // Where to, before fetching: the dialog comes at once, and a cancel costs no download.
    const result = await dialog.showSaveDialog(window, {
      defaultPath: path.join(app.getPath('downloads'), safeFileName(zalacznik.nazwa, 'protokol.pdf')),
    });
    if (result.canceled || !result.filePath) return null;
    await fs.promises.writeFile(result.filePath, await downloadZalacznik(zalacznik.obiekt));
    return result.filePath;
  });
}
