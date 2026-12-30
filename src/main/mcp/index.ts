/**
 * The "Claude" connection as the app holds it: on or off, writes allowed or not,
 * the extension Claude Desktop installs, and the record of what Claude changed.
 *
 * Both switches are off until a person turns them on, and belong to this computer.
 */
import fs from 'fs';
import path from 'path';
import { app, shell } from 'electron';
import log from 'electron-log';
import iconv from 'iconv-lite';
import { AppError } from '../../shared/app-errors';
import { IPC_CHANNELS, type McpStan, type McpZapis } from '../../shared/types';
import type { ZrodlaDanych } from '../asystent/narzedzia';
import { kanaly, wywolajKanal } from './kanaly';
import { CZEKAJ_MS, nowyStan, wykonajWywolanie, type Kontekst } from './narzedzia';
import { zbudujPaczke } from './paczka';
import type { SerwerMcp } from './protokol';
import { uruchomSerwer, zapiszPolaczenie, type UruchomionySerwer } from './serwer';
import { INSTRUKCJE, wszystkieNarzedzia } from './zestaw';
import { DziennikZapisow } from './dziennik';

export interface McpDeps {
  getSetting: (key: string) => string | undefined;
  setSetting: (key: string, value: string) => void;
  zrodla: ZrodlaDanych;
  /** Throws `sessionExpired` when nobody is signed in. */
  sesja: () => Promise<{ email: string }>;
  sprawdzSciezke: (sciezka: string) => string | null;
  /** A newer version waits to be installed. */
  aktualizacja: () => boolean;
}

const WLACZONY = 'mcpWlaczony';
const ZAPISY = 'mcpZapisy';
/** Shown in Settings; the file keeps more. */
const OSTATNIE = 10;

function claudeDesktop(): boolean {
  if (app.getApplicationNameForProtocol('claude://')) return true;
  return (
    process.platform === 'darwin' &&
    [path.join('/Applications', 'Claude.app'), path.join(app.getPath('home'), 'Applications', 'Claude.app')].some((p) => fs.existsSync(p))
  );
}

/** Registers the Settings channels and, when it was left on, starts the server. Returns what stops it. */
export function uruchomMcp(d: McpDeps): () => void {
  const folder = app.getPath('userData');
  const plikPolaczenia = path.join(folder, 'mcp-polaczenie.json');
  const plikRozszerzenia = path.join(folder, 'claude', 'FileFunky.mcpb');
  const dziennik = new DziennikZapisow(path.join(folder, 'mcp-zapisy.jsonl'), (error) => log.error('MCP: write log', error));
  const narzedzia = wszystkieNarzedzia();
  /** The extension is added in Claude by hand instead of by opening the file. */
  const recznie = process.platform === 'win32';

  let stan = nowyStan();
  let kto: string | null = null;
  let kontakt: string | null = null;
  let blad: string | null = null;
  let serwer: UruchomionySerwer | null = null;
  /** Starting and stopping one after another, however fast the switch is clicked. */
  let kolejka: Promise<void> = Promise.resolve();

  const wlaczony = () => d.getSetting(WLACZONY) === '1';
  const zapisy = () => d.getSetting(ZAPISY) === '1';

  const kontekst = async (): Promise<Kontekst> => {
    const { email } = await d.sesja();
    // Another person signed in: conversions and reviews begun by the previous one are not theirs.
    if (kto !== null && kto !== email) stan = nowyStan();
    kto = email;
    return {
      wywolaj: <T>(channel: string, args: unknown[] = [], naZdarzenie?: Parameters<typeof wywolajKanal>[2]) =>
        wywolajKanal(channel, args, naZdarzenie) as Promise<T>,
      zrodla: d.zrodla,
      sprawdzSciezke: d.sprawdzSciezke,
      istnieje: (p) => fs.existsSync(p),
      czytajPlik: (p, kodowanie) => iconv.decode(fs.readFileSync(p), kodowanie),
      ja: async () => email || null,
      stan,
      czekajMs: CZEKAJ_MS,
    };
  };

  const mcp: SerwerMcp = {
    nazwa: 'filefunky',
    wersja: app.getVersion(),
    instrukcje: INSTRUKCJE,
    narzedzia: () => narzedzia.map((n) => n.opis),
    wykonaj: (nazwa, argumenty) =>
      wykonajWywolanie(narzedzia, nazwa, argumenty, kontekst, {
        zapisyWlaczone: zapisy,
        aktualizacja: d.aktualizacja,
        zapisano: (wpis) => dziennik.dopisz({ kiedy: new Date().toISOString(), kto: kto ?? '', ...wpis }),
      }),
  };

  const usunPolaczenie = () => {
    try {
      fs.rmSync(plikPolaczenia, { force: true });
    } catch (error: unknown) {
      log.warn('MCP: connection file', error);
    }
  };

  /** Brings the server to what the switch says. */
  const dopasuj = (): Promise<void> => {
    kolejka = kolejka.then(async () => {
      try {
        if (wlaczony() && !serwer) {
          const s = await uruchomSerwer(mcp, {
            naKontakt: () => (kontakt = new Date().toISOString()),
            naBlad: (error) => log.error('MCP server', error),
          });
          try {
            zapiszPolaczenie(plikPolaczenia, s);
          } catch (error: unknown) {
            await s.zatrzymaj();
            throw error;
          }
          serwer = s;
        } else if (!wlaczony() && serwer) {
          usunPolaczenie();
          await serwer.zatrzymaj();
          serwer = null;
          kontakt = null;
        }
        blad = null;
      } catch (error: unknown) {
        log.error('MCP: start', error);
        blad = error instanceof Error ? error.message : String(error);
      }
    });
    return kolejka;
  };

  const odczyt = (): McpStan => ({
    wlaczony: wlaczony(),
    zapisy: zapisy(),
    dziala: serwer !== null,
    blad,
    kontakt,
    claudeDesktop: claudeDesktop(),
    recznie,
    ostatnieZapisy: dziennik.ostatnie(OSTATNIE).map(({ kiedy, narzedzie, polecenie, blad: b }): McpZapis => ({
      kiedy,
      nazwa: narzedzia.find((n) => n.opis.name === narzedzie)?.opis.title ?? narzedzie,
      polecenie,
      blad: b,
    })),
  });

  const przygotujRozszerzenie = async (): Promise<void> => {
    d.setSetting(WLACZONY, '1');
    await dopasuj();
    if (!serwer) throw new AppError('claudeSerwer', { powod: blad ?? '' });
    // The installer carries this one file of src/ (build.files in package.json).
    const plikIkony = path.join(app.getAppPath(), 'src/renderer/assets/icon-rounded.png');
    const ikona = fs.existsSync(plikIkony) ? fs.readFileSync(plikIkony) : null;
    fs.mkdirSync(path.dirname(plikRozszerzenia), { recursive: true });
    fs.writeFileSync(plikRozszerzenia, await zbudujPaczke(mcp, plikPolaczenia, ikona));
  };

  kanaly.handle(IPC_CHANNELS.MCP_STAN, () => odczyt());

  kanaly.handle(IPC_CHANNELS.MCP_WLACZ, async (_, wlacz: unknown) => {
    d.setSetting(WLACZONY, wlacz === true ? '1' : '0');
    await dopasuj();
    return odczyt();
  });

  kanaly.handle(IPC_CHANNELS.MCP_ZAPISY, (_, wlacz: unknown) => {
    d.setSetting(ZAPISY, wlacz === true ? '1' : '0');
    return odczyt();
  });

  /**
   * The file in plain sight. On Windows the app data folder is hidden, so a copy
   * goes to Downloads, from where it can be dragged onto Claude.
   */
  const pokazPlik = (): void => {
    let plik = plikRozszerzenia;
    if (recznie) {
      plik = path.join(app.getPath('downloads'), 'FileFunky.mcpb');
      fs.copyFileSync(plikRozszerzenia, plik);
    }
    shell.showItemInFolder(plik);
  };

  kanaly.handle(IPC_CHANNELS.MCP_POLACZ, async () => {
    if (!claudeDesktop()) throw new AppError('claudeBrakAplikacji');
    await przygotujRozszerzenie();
    // Windows does not know that Claude opens .mcpb and asks for an application instead.
    if (recznie) {
      pokazPlik();
      return odczyt();
    }
    const powod = await shell.openPath(plikRozszerzenia);
    if (powod) {
      log.error('MCP: opening the extension', powod);
      throw new AppError('claudeRozszerzenie');
    }
    return odczyt();
  });

  // The way round when the click does not open Claude: the file, to be added by hand.
  kanaly.handle(IPC_CHANNELS.MCP_POKAZ_PLIK, async () => {
    await przygotujRozszerzenie();
    pokazPlik();
    return odczyt();
  });

  // A file left by a run that crashed points at a port somebody else may hold now.
  usunPolaczenie();
  void dopasuj();

  return () => {
    usunPolaczenie();
    void serwer?.zatrzymaj();
  };
}
