import { app, nativeImage, type BrowserWindow, type NativeImage } from 'electron';
import type { Nieprzeczytane } from './lampka';
import { obrazKropki } from './lampkaObraz';
import { setTrayNieprzeczytane } from './tray';

/**
 * Puts the red light where each system has room for it: the tray icon
 * everywhere, the number on the Dock icon on macOS, the dot on the taskbar
 * button on Windows — which exists only while the window is open or minimized.
 */

const BOK_NAKLADKI = 32;
/** The taskbar makes the button a moment after the window is shown; a dot set before that is lost. */
const PO_POKAZANIU_MS = 800;

let razem = 0;
let kropka: NativeImage | null = null;

function ustawNakladke(okno: BrowserWindow | null, language: 'pl' | 'en'): void {
  if (process.platform !== 'win32' || !okno || okno.isDestroyed()) return;
  if (razem === 0) {
    okno.setOverlayIcon(null, '');
    return;
  }
  kropka ??= nativeImage.createFromBitmap(obrazKropki(BOK_NAKLADKI), { width: BOK_NAKLADKI, height: BOK_NAKLADKI });
  okno.setOverlayIcon(kropka, `${language === 'en' ? 'Unread' : 'Nieprzeczytane'}: ${razem}`);
}

export function pokazLampke(ile: Nieprzeczytane, okno: BrowserWindow | null, language: 'pl' | 'en'): void {
  razem = ile.dzwonek + ile.czat;
  setTrayNieprzeczytane(razem);
  if (process.platform === 'darwin') app.dock?.setBadge(razem === 0 ? '' : razem > 99 ? '99+' : String(razem));
  ustawNakladke(okno, language);
}

/** A window shown again gets a new taskbar button, without the dot: put it back. */
export function pilnujNakladki(okno: BrowserWindow, getLanguage: () => 'pl' | 'en'): void {
  if (process.platform !== 'win32') return;
  const ustaw = () => ustawNakladke(okno, getLanguage());
  okno.on('show', () => {
    ustaw();
    setTimeout(ustaw, PO_POKAZANIU_MS);
  });
  okno.on('restore', ustaw);
}
