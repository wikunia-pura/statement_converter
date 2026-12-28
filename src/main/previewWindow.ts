import { BrowserWindow, WebContentsView, app, shell } from 'electron';
import fs from 'fs';
import log from 'electron-log';
import path from 'path';
import { pathToFileURL } from 'url';
import { escapeHtml } from '../shared/mailing-template';
import { safeFileName } from './pathGuards';

/**
 * A preview inside the app window, over its page: a checked local file — a PDF
 * in Chromium's own viewer, a picture as it is — under a bar that closes it or
 * hands the same file to the system's program. Falls back to that program when
 * the viewer cannot show the file.
 */

interface Deps {
  parent: BrowserWindow | null;
  language: 'pl' | 'en';
  dark: boolean;
  /** Keep a page on its own content: no navigating elsewhere, no new windows. */
  lockNavigation: (contents: Electron.WebContents, allow: (url: string) => boolean) => void;
}

const TEXT = {
  pl: { openOutside: 'Otwórz w innym programie', close: 'Zamknij' },
  en: { openOutside: 'Open in another program', close: 'Close' },
} as const;

const BAR_HEIGHT = 44;
const CLOSE_URL = 'about:blank#close';

// The app's surface, border and text tokens (styles.css), for the bar.
const COLORS = {
  light: { bg: '#fbfbfd', border: '#e3e5ea', text: '#545862', button: '#ffffff', hover: '#f2f3f6' },
  dark: { bg: '#15171c', border: '#23262d', text: '#a7abb5', button: '#24272f', hover: '#1b1e24' },
} as const;

function barUrl(title: string, { language, dark }: Deps): string {
  const c = COLORS[dark ? 'dark' : 'light'];
  // Each link asks for a new window — the window-open handler is the click,
  // so the bar needs no preload and no IPC.
  const html = `<!doctype html><meta charset="utf-8"><style>
body{margin:0;height:${BAR_HEIGHT}px;box-sizing:border-box;display:flex;align-items:center;gap:12px;padding:0 12px;
background:${c.bg};border-bottom:1px solid ${c.border};color:${c.text};font:13px system-ui,sans-serif;user-select:none}
span{flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
a{flex:none;padding:5px 12px;border:1px solid ${c.border};border-radius:6px;background:${c.button};color:inherit;
text-decoration:none;cursor:default}
a:hover{background:${c.hover}}
</style><span>${escapeHtml(title)}</span><a href="about:blank" target="_blank">${TEXT[language].openOutside}</a>
<a href="${CLOSE_URL}" target="_blank">${TEXT[language].close}</a>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

/**
 * A document shown under another name than its file is the app's own cached copy
 * of a cloud object: the other program gets a copy of it under that name, so
 * what it saves never becomes what the preview shows next.
 */
async function handOver(filePath: string, title: string): Promise<string> {
  if (path.basename(filePath) === title) return filePath;
  const ext = path.extname(filePath);
  let name = safeFileName(title, path.basename(filePath));
  // The extension stays the checked file's: the title is shared data.
  if (path.extname(name).toLowerCase() !== ext.toLowerCase()) name += ext;
  const dir = await fs.promises.mkdtemp(path.join(app.getPath('temp'), 'filefunky-otwarte-'));
  const copy = path.join(dir, name);
  await fs.promises.copyFile(filePath, copy);
  return copy;
}

/** Hand the file to the system's program; without one, show it in its folder. */
async function openOutside(source: string, title: string): Promise<void> {
  const filePath = await handOver(source, title).catch((error: unknown) => {
    log.warn('[PREVIEW] could not copy the file under its name:', error instanceof Error ? error.message : String(error));
    return source;
  });
  const error = await shell.openPath(filePath);
  if (!error) return;
  log.warn(`[PREVIEW] no program could open ${path.extname(filePath) || 'the file'}:`, error);
  shell.showItemInFolder(filePath);
}

/** One preview at a time: opening another file replaces the one on screen. */
let closeCurrent: (() => void) | null = null;

/** For what the app window has to show next, which a preview would cover. */
export function closePreview(): void {
  closeCurrent?.();
}

/** `filePath` must already have passed the path guards: it is what gets opened. */
export async function showPreview(filePath: string, title: string, deps: Deps): Promise<boolean> {
  const { parent } = deps;
  if (!parent || parent.isDestroyed()) return (await shell.openPath(filePath)) === '';
  closeCurrent?.();

  const fileUrl = pathToFileURL(filePath).toString();
  const secure = { contextIsolation: true, nodeIntegration: false, sandbox: true };
  const bar = new WebContentsView({ webPreferences: secure });
  const viewer = new WebContentsView({ webPreferences: { ...secure, plugins: true } });
  const layout = () => {
    const [width, height] = parent.getContentSize();
    bar.setBounds({ x: 0, y: 0, width, height: BAR_HEIGHT });
    viewer.setBounds({ x: 0, y: BAR_HEIGHT, width, height: Math.max(0, height - BAR_HEIGHT) });
  };

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    if (closeCurrent === close) closeCurrent = null;
    if (!parent.isDestroyed()) {
      parent.off('resize', layout);
      parent.off('closed', close);
      parent.contentView.removeChildView(bar);
      parent.contentView.removeChildView(viewer);
      parent.webContents.focus();
    }
    // A view's page outlives its view unless it is closed with it.
    bar.webContents.close();
    viewer.webContents.close();
  };
  closeCurrent = close;

  parent.contentView.addChildView(bar);
  parent.contentView.addChildView(viewer);
  layout();
  parent.on('resize', layout);
  parent.on('closed', close);

  // Esc closes the preview, and so does Cmd/Ctrl+W — which would otherwise close
  // the app window under it.
  for (const { webContents } of [bar, viewer]) {
    webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      if (input.key !== 'Escape' && !(input.key.toLowerCase() === 'w' && (input.meta || input.control))) return;
      event.preventDefault();
      close();
    });
  }
  deps.lockNavigation(bar.webContents, () => false);
  bar.webContents.setWindowOpenHandler(({ url }) => {
    // Not from inside the handler: closing destroys the page that is asking.
    if (url === CLOSE_URL) setImmediate(close);
    else void openOutside(filePath, title);
    return { action: 'deny' };
  });
  // A PDF can carry links: the viewer stays on the file it was opened for.
  deps.lockNavigation(viewer.webContents, (url) => url.split('#')[0] === fileUrl);

  try {
    await bar.webContents.loadURL(barUrl(title, deps));
    await viewer.webContents.loadURL(fileUrl);
    // Keys (scrolling, find, print) go to the file, not the bar.
    if (!closed) viewer.webContents.focus();
    log.info(`[PREVIEW] shown in the app window: ${path.basename(filePath)}`);
    return true;
  } catch (error: unknown) {
    // Closed (or replaced) while still loading: nothing failed.
    if (closed) return true;
    log.warn('[PREVIEW] viewer failed, opening with the system viewer:', error instanceof Error ? error.message : String(error));
    close();
    return (await shell.openPath(filePath)) === '';
  }
}
