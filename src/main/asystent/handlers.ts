/**
 * IPC of the AI assistant: asking (the answer streams back as
 * `asystent:zdarzenie` events), stopping, the person's own conversations, rating
 * an answer, the month's limit, and Administracja's card.
 *
 * Who asks comes from the session, never from the renderer: it is the
 * conversation's owner and the name on the cost ledger.
 */
import { ipcMain } from 'electron';
import log from 'electron-log';
import type DatabaseService from '../database';
import { IPC_CHANNELS } from '../../shared/types';
import { AppError } from '../../shared/app-errors';
import {
  MAX_PYTANIE,
  zdjeciaZ,
  type AsystentKontekst,
  type AsystentPytanie,
  type AsystentZdarzenie,
} from '../../shared/asystent/typy';
import { downloadAttachment } from '../zadaniaStorage';
import * as baza from './baza';
import { zadajPytanie, zatrzymaj } from './silnik';
import type { PulpitDane, ZrodlaDanych } from './narzedzia';

export interface AsystentDeps {
  database: DatabaseService;
  who: () => Promise<string>;
  /** The office's Anthropic key ('' when there is none). */
  apiKey: () => string;
}

/** The answer's events, as the panel listens to them. */
export const ASYSTENT_ZDARZENIE = 'asystent:zdarzenie';

/** A Pulpit read that fails soft, as the view's own: a missing table shows as nothing. */
async function miekko<T>(nazwa: string, odczyt: () => Promise<T[]>): Promise<T[]> {
  try {
    return await odczyt();
  } catch (error: unknown) {
    log.warn(`[ASYSTENT] ${nazwa} read failed:`, error instanceof Error ? error.message : String(error));
    return [];
  }
}

export function zrodlaZBazy(database: DatabaseService): ZrodlaDanych {
  return {
    kontrahenci: () => database.getAllKontrahenci(),
    adresy: () => database.getAllAdresy(),
    banki: () => database.getAllBanks(),
    historia: () => database.getAllHistory(),
    zadania: () => database.getZadania(),
    komentarzeZadania: (id) => database.getZadanieKomentarze(id),
    uzytkownicy: () => database.getAppUsers(),
    zalacznikZadania: (sciezka) => downloadAttachment(sciezka),
    pulpit: async (): Promise<PulpitDane> => {
      const [konwersje, adresy, priorytety, uwagi, pliki, banki, nieksiegowalne] = await Promise.all([
        database.getKsiegowaniaKonwersje(),
        database.getAllAdresy(),
        miekko('priorities', () => database.getKsiegowaniaPriorytety()),
        miekko('notes', () => database.getKsiegowaniaUwagi()),
        miekko('files', () => database.getKsiegowaniaPliki()),
        database.getAllBanks(),
        miekko('non-bookable', () => database.getKsiegowaniaNieksiegowalne()),
      ]);
      return { konwersje, adresy, priorytety, uwagi, pliki, banki, nieksiegowalne };
    },
  };
}

/** The renderer's question as main trusts it: strings where strings belong, the screen bounded. */
function pytanieZ(raw: unknown): AsystentPytanie {
  const p = (raw ?? {}) as Partial<AsystentPytanie>;
  const k = (p.kontekst ?? {}) as Partial<AsystentKontekst>;
  const ekran =
    k.ekran && typeof k.ekran.tytul === 'string' && typeof k.ekran.dane === 'string'
      ? { tytul: k.ekran.tytul.slice(0, 200), dane: k.ekran.dane.slice(0, 60_000) }
      : null;
  return {
    requestId: typeof p.requestId === 'string' ? p.requestId.slice(0, 100) : '',
    rozmowaId: typeof p.rozmowaId === 'number' && Number.isInteger(p.rozmowaId) ? p.rozmowaId : null,
    tresc: typeof p.tresc === 'string' ? p.tresc.slice(0, MAX_PYTANIE) : '',
    kontekst: {
      widok: typeof k.widok === 'string' ? k.widok.slice(0, 40) : '',
      zakladka: typeof k.zakladka === 'string' ? k.zakladka.slice(0, 40) : undefined,
      ekran,
    },
    zdjecia: zdjeciaZ(p.zdjecia),
  };
}

function idZ(raw: unknown): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new AppError('asystentRozmowaNieznana');
  return id;
}

async function zalogowany(who: () => Promise<string>): Promise<string> {
  const email = (await who()).trim();
  if (!email) throw new Error('Not signed in');
  return email;
}

export function registerAsystentHandlers(d: AsystentDeps): void {
  const zrodla = zrodlaZBazy(d.database);

  // Answers right away; the answer itself arrives as events to the window that asked.
  ipcMain.handle(IPC_CHANNELS.ASYSTENT_ZAPYTAJ, async (event, raw: unknown) => {
    const pytanie = pytanieZ(raw);
    if (!pytanie.requestId) return false;
    const emit = (z: AsystentZdarzenie) => {
      if (!event.sender.isDestroyed()) event.sender.send(ASYSTENT_ZDARZENIE, z);
    };
    const email = (await d.who()).trim();
    if (!email) {
      emit({ requestId: pytanie.requestId, typ: 'blad', kod: 'inny', komunikat: 'Zaloguj się ponownie, a chętnie odpowiem 👾' });
      return true;
    }
    void zadajPytanie(pytanie, { email, apiKey: d.apiKey(), zrodla, emit }).catch((error: unknown) => {
      // zadajPytanie reports its own failures; this only guards against a bug in it.
      log.error('[ASYSTENT] answer failed:', error);
      emit({ requestId: pytanie.requestId, typ: 'blad', kod: 'inny', komunikat: 'Coś poszło nie tak przy odpowiedzi.' });
    });
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.ASYSTENT_ZATRZYMAJ, async (_, requestId: unknown) => {
    if (typeof requestId === 'string') zatrzymaj(requestId);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.ASYSTENT_ROZMOWY, async () => baza.rozmowyAutora(await zalogowany(d.who)));

  ipcMain.handle(IPC_CHANNELS.ASYSTENT_WIADOMOSCI, async (_, rozmowaId: unknown) =>
    baza.wiadomosciRozmowy(idZ(rozmowaId), await zalogowany(d.who)),
  );

  ipcMain.handle(IPC_CHANNELS.ASYSTENT_USUN_ROZMOWE, async (_, rozmowaId: unknown) => {
    await baza.usunRozmowe(idZ(rozmowaId), await zalogowany(d.who));
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.ASYSTENT_OCEN, async (_, wiadomoscId: unknown, ocena: unknown, komentarz: unknown) => {
    const wartosc = ocena === 1 || ocena === -1 ? ocena : null;
    return baza.ocenOdpowiedz(
      idZ(wiadomoscId),
      wartosc,
      typeof komentarz === 'string' ? komentarz : '',
      await zalogowany(d.who),
    );
  });

  ipcMain.handle(IPC_CHANNELS.ASYSTENT_LIMIT, async () => baza.stanLimitu());

  ipcMain.handle(IPC_CHANNELS.ASYSTENT_ADMIN_STAN, async () => baza.stanAdmina());

  ipcMain.handle(IPC_CHANNELS.ASYSTENT_USTAW, async (_, zmiana: unknown) => {
    const z = (zmiana ?? {}) as { limitUsd?: unknown; model?: unknown };
    return baza.ustawUstawienia(
      {
        limitUsd: typeof z.limitUsd === 'number' ? z.limitUsd : undefined,
        model: typeof z.model === 'string' ? z.model : undefined,
      },
      await zalogowany(d.who),
    );
  });
}
