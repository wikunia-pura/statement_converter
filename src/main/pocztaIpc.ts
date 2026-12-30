/**
 * Poczta in the main process: wiring of the scanner to this computer's
 * settings, and the IPC handlers of the view.
 *
 * Who did a thing (who closed a mail, who filed the task) always comes from the
 * session, never from the renderer. The mailbox account is the SMTP one of the
 * mailing settings (same home.pl account, IMAP on port 993 unless changed) so
 * nobody types the password twice; the on/off switch and an optional host
 * override are machine-local settings like the SMTP ones.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { app, dialog, ipcMain, powerMonitor, type BrowserWindow } from 'electron';
import log from 'electron-log';
import type DatabaseService from './database';
import { pocztaWatek } from './pocztaWatek';
import { analizujWiadomosc, POCZTA_AI_MODEL } from './poczta/pocztaAi';
import { pierwszeStrony } from './poczta/skanPdf';
import { PocztaSkaner, type SkanerZaleznosci } from './poczta/skaner';
import type { ImapKonfig } from './poczta/imapPraca';
import { uploadAttachmentBytes } from './zadaniaStorage';
import {
  konfigSkrzynkiOsobistej,
  skrzynkiOsobisteLokalnie,
  usunSkrzynkeOsobistaLokalnie,
  zapiszSkrzynkeOsobista,
} from './pocztaOsobiste';
import { isServerUnreachable } from './adminPassword';
import { AppError } from '../shared/app-errors';
import {
  IPC_CHANNELS,
  ZADANIE_KOMENTARZ_MAX_LENGTH,
  type PocztaKomentarzInput,
  type ZadanieInput,
  type ZadanieZalacznik,
} from '../shared/types';
import {
  POCZTA_INTERWAL_MS,
  POCZTA_SKAN_MAX_STRON,
  POCZTA_WSPOLNA,
  czyOsobista,
  type PocztaLicznik,
  type PocztaLista,
  type PocztaOryginalWynik,
  type PocztaOtwarta,
  type PocztaPolaczenie,
  type PocztaSkanWynik,
  type PocztaSkrzynkaOsobista,
  type PocztaSkrzynkaOsobistaInput,
  type PocztaSkrzynkaZapis,
  type PocztaTestWynik,
  type PocztaUstawienia,
  type PocztaWiadomosc,
} from '../shared/poczta';

const HOST_DOMYSLNY = 'poczta.home.pl';
const PORT_DOMYSLNY = 993;

export interface PocztaIpcDeps {
  database: DatabaseService;
  getEmail: () => Promise<string | null>;
  getWindow: () => BrowserWindow | null;
  /** The Anthropic key as the app holds it (null until the cloud key is loaded). */
  getApiKey: () => string | null;
  /** Called when the list changed under the open view (a scan stored mails). */
  naZmiane: (nowe: PocztaWiadomosc[]) => void;
}

/** This computer's settings; the account is the SMTP one. */
export function odczytajUstawienia(database: DatabaseService): PocztaUstawienia & { konfig: ImapKonfig | null } {
  const raw = (key: string): unknown => database.getSetting(key) as unknown;
  const smtp = database.getMailingSmtp();
  const host = String(raw('pocztaHost') || '').trim();
  const port = Number(raw('pocztaPort'));
  const wlaczone = raw('pocztaWlaczone');
  const hostEfektywny = host || smtp.host || HOST_DOMYSLNY;
  const kontoZapisane = Boolean(smtp.user && smtp.pass);
  return {
    wlaczone: wlaczone === true || wlaczone === 'true',
    host,
    port: Number.isFinite(port) && port > 0 ? port : PORT_DOMYSLNY,
    hostDomyslny: smtp.host || HOST_DOMYSLNY,
    kontoZapisane,
    konfig: kontoZapisane
      ? {
          host: hostEfektywny,
          port: Number.isFinite(port) && port > 0 ? port : PORT_DOMYSLNY,
          secure: (Number.isFinite(port) && port > 0 ? port : PORT_DOMYSLNY) !== 143,
          user: smtp.user,
          pass: smtp.pass,
        }
      : null,
  };
}

export function utworzSkaner(deps: PocztaIpcDeps): PocztaSkaner {
  const { database } = deps;
  const zaleznosci: SkanerZaleznosci = {
    baza: database,
    skanujSkrzynke: (zadanie) => pocztaWatek.skanuj(zadanie),
    analizuj: (w, watek, kontekst, apiKey, model, opcje) => analizujWiadomosc(w, watek, kontekst, apiKey, model, undefined, opcje),
    skanPdf: async (w, zalacznik) => {
      const konfig =
        w.skrzynkaKlucz === POCZTA_WSPOLNA
          ? odczytajUstawienia(database).konfig
          : konfigSkrzynkiOsobistej(database, (await deps.getEmail()) ?? '', w.skrzynkaKlucz);
      if (!konfig) return null;
      const wynik = await pocztaWatek.zalacznik({
        konfig,
        uid: w.uid,
        uidvalidity: w.uidvalidity,
        nazwa: zalacznik.nazwa,
        rozmiar: zalacznik.rozmiar,
      });
      return wynik.ok ? pierwszeStrony(wynik.dane, POCZTA_SKAN_MAX_STRON) : null;
    },
    polaczenie: () => {
      const u = odczytajUstawienia(database);
      const smtp = database.getMailingSmtp();
      return {
        wlaczone: u.wlaczone,
        konfig: u.konfig,
        wlasneAdresy: [smtp.user, u.konfig?.user ?? ''].filter((a) => a.includes('@')),
      };
    },
    skrzynkiOsobiste: (email) => skrzynkiOsobisteLokalnie(database, email),
    email: deps.getEmail,
    komputer: os.hostname(),
    apiKey: deps.getApiKey,
    // Pinned, not the Settings choice — see POCZTA_AI_MODEL.
    model: () => POCZTA_AI_MODEL,
    teraz: () => new Date(),
    naZmiane: deps.naZmiane,
    czyBrakSieci: (m) => isServerUnreachable(m),
  };
  return new PocztaSkaner(zaleznosci);
}

/** Starts the scanner and reacts to the machine waking from sleep (the night's backlog). */
export function uruchomSkaner(skaner: PocztaSkaner): void {
  skaner.start(POCZTA_INTERWAL_MS);
  powerMonitor.on('resume', () => skaner.poWznowieniu());
}

export function registerPocztaIpc(deps: PocztaIpcDeps, skaner: PocztaSkaner): void {
  const { database } = deps;
  const kto = async (): Promise<string> => (await deps.getEmail()) ?? '';

  const polaczenie = async (): Promise<{ lista: PocztaPolaczenie; skan: PocztaLista['skan'] }> => {
    const skan = await database.getPocztaSkan().catch(() => null);
    return { lista: skaner.stanPolaczenia(skan), skan };
  };

  /**
   * Somebody else's private mail never reaches the screen. The cloud's row-level
   * security already hides it; this is the second lock, should a policy ever slip.
   */
  const widoczna = (w: { wlascicielEmail: string | null }, email: string): boolean =>
    !czyOsobista(w) || (w.wlascicielEmail ?? '').trim().toLowerCase() === email.trim().toLowerCase();

  /** The mail is still open and still at the version the screen showed (Supabase writes `+00:00` where the app writes `Z`). */
  const otwartaWWersji = (mail: { status: string; updatedAt: string }, expectedUpdatedAt: string): boolean =>
    (mail.status === 'nowa' || mail.status === 'przypisana') &&
    (!expectedUpdatedAt || mail.updatedAt === expectedUpdatedAt || Date.parse(mail.updatedAt) === Date.parse(expectedUpdatedAt));

  /** The connection to the mailbox a mail sits in: the team's, or the person's own one saved on THIS computer. */
  const konfigDlaMaila = (mail: { skrzynkaKlucz: string }, email: string): ImapKonfig | null =>
    mail.skrzynkaKlucz === POCZTA_WSPOLNA
      ? odczytajUstawienia(database).konfig
      : konfigSkrzynkiOsobistej(database, email, mail.skrzynkaKlucz);

  const skrzynkiOsobiste = async (email: string): Promise<PocztaSkrzynkaOsobista[]> => {
    if (!email) return [];
    const stany = await database.getPocztaSkrzynkiOsobiste(email).catch(() => []);
    return skrzynkiOsobisteLokalnie(database, email).map((k) => {
      const stan = stany.find((x) => x.klucz === k.klucz);
      return {
        klucz: k.klucz,
        id: k.id,
        nazwa: k.nazwa,
        adres: k.adres,
        host: k.host,
        port: k.port,
        wlaczona: k.wlaczonaWUstawieniach,
        stan: stan
          ? {
              ostatniSkanAt: stan.ostatniSkanAt,
              ostatniBlad: stan.ostatniBlad,
              ostatniBladAt: stan.ostatniBladAt,
              postepZrobione: stan.postepZrobione,
              postepRazem: stan.postepRazem,
            }
          : null,
      };
    });
  };

  ipcMain.handle(IPC_CHANNELS.POCZTA_GET, async (): Promise<PocztaLista> => {
    const email = await kto();
    // Mails of tasks deleted meanwhile (by anyone, by any build) return to the queue before the list is read.
    await database.otworzOsieroconePoczte().catch((e) => log.warn(`[POCZTA] orphaned task links not repaired: ${String(e)}`));
    const [wszystkie, p, osobiste] = await Promise.all([database.getPoczta(), polaczenie(), skrzynkiOsobiste(email)]);
    return { wiadomosci: wszystkie.filter((w) => widoczna(w, email)), skan: p.skan, polaczenie: p.lista, skrzynkiOsobiste: osobiste };
  });

  ipcMain.handle(IPC_CHANNELS.POCZTA_GET_ONE, async (_, id: number): Promise<PocztaOtwarta> => {
    const email = await kto();
    const znaleziona = await database.getPocztaWiadomosc(Number(id));
    const wiadomosc = znaleziona && widoczna(znaleziona, email) ? znaleziona : null;
    const watek = wiadomosc ? await database.getPocztaWatek(wiadomosc.watekId, wiadomosc.id, wiadomosc.skrzynkaKlucz) : [];
    return { wiadomosc, watek, zrodloDostepne: wiadomosc ? konfigDlaMaila(wiadomosc, email) !== null : false };
  });

  // Comments under a mail of the shared mailbox. The author comes from the session
  // (the notifier skips a person's own comments by it, and delete is scoped to it).
  // A private mail has no conversation: nobody else may be tagged into something
  // they cannot open.
  const wspolnaWidoczna = async (id: number): Promise<boolean> => {
    const mail = await database.getPocztaWiadomosc(Number(id));
    return !!mail && !czyOsobista(mail) && widoczna(mail, await kto());
  };

  ipcMain.handle(IPC_CHANNELS.POCZTA_GET_KOMENTARZE, async (_, wiadomoscId: number) => {
    if (!(await wspolnaWidoczna(wiadomoscId))) return [];
    return database.getPocztaKomentarze(Number(wiadomoscId));
  });

  ipcMain.handle(IPC_CHANNELS.POCZTA_ADD_KOMENTARZ, async (_, input: PocztaKomentarzInput) => {
    if (!(await wspolnaWidoczna(input.wiadomoscId))) throw new AppError('pocztaGone');
    return database.addPocztaKomentarz(input, await kto());
  });

  ipcMain.handle(IPC_CHANNELS.POCZTA_DELETE_KOMENTARZ, async (_, id: number) => {
    const email = await kto();
    if (!email) return false;
    await database.deletePocztaKomentarz(Number(id), email);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.POCZTA_LICZNIK, async (): Promise<PocztaLicznik> => {
    const email = await deps.getEmail();
    if (!email) return { nowe: 0, moje: 0, osobiste: 0 };
    try {
      return await database.getPocztaLicznik(email);
    } catch {
      return { nowe: 0, moje: 0, osobiste: 0 };
    }
  });

  // A private mail goes to the shared view: from then on the whole office sees it.
  ipcMain.handle(IPC_CHANNELS.POCZTA_MOVE_TO_SHARED, async (_, id: number, expectedUpdatedAt: string) =>
    database.przeniesPoczteDoWspolnej(Number(id), String(expectedUpdatedAt), await kto()),
  );

  ipcMain.handle(
    IPC_CHANNELS.POCZTA_ASSIGN,
    async (_, id: number, email: string | null, expectedUpdatedAt: string) =>
      database.przypiszPoczte(Number(id), email, String(expectedUpdatedAt), await kto()),
  );

  ipcMain.handle(
    IPC_CHANNELS.POCZTA_CLOSE,
    async (_, id: number, status: 'zalatwiona' | 'bez_akcji', expectedUpdatedAt: string) =>
      database.zamknijPoczte(Number(id), status, String(expectedUpdatedAt), await kto()),
  );

  ipcMain.handle(IPC_CHANNELS.POCZTA_REOPEN, async (_, id: number, expectedUpdatedAt: string) =>
    database.otworzPoczte(Number(id), String(expectedUpdatedAt)),
  );

  ipcMain.handle(IPC_CHANNELS.POCZTA_CLOSE_BULK, async (_, ids: number[]) =>
    database.zamknijPoczteHurtem(Array.isArray(ids) ? ids.map(Number) : [], await kto()),
  );

  ipcMain.handle(IPC_CHANNELS.POCZTA_DELETE_SPAM, async (_, ids: number[]) =>
    database.usunSpamPoczty(Array.isArray(ids) ? ids.map(Number) : [], await kto()),
  );

  ipcMain.handle(
    IPC_CHANNELS.POCZTA_SET_ADRES,
    async (_, id: number, adresId: number | null) => {
      let nazwa: string | null = null;
      if (adresId != null) {
        const adresy = await database.getAllAdresy();
        const adres = adresy.find((a) => a.id === adresId);
        if (!adres) throw new AppError('pocztaConflict');
        nazwa = adres.nazwa;
      }
      await database.setPocztaAdres(Number(id), adresId, nazwa);
      return true;
    },
  );

  // A task made from a mail. The mail must still be open at the version the
  // screen showed: checked BEFORE the task is created (so a mail somebody
  // closed meanwhile does not leave a stray task), and the link itself is
  // guarded again — a lost race removes the task it just made.
  ipcMain.handle(
    IPC_CHANNELS.POCZTA_CREATE_TASK,
    async (_, id: number, input: ZadanieInput, expectedUpdatedAt: string, nazwyZalacznikow: string[]) => {
      const email = await kto();
      const mail = await database.getPocztaWiadomosc(Number(id));
      if (!mail) throw new AppError('pocztaGone');
      if (!otwartaWWersji(mail, expectedUpdatedAt)) throw new AppError('pocztaConflict');
      const dolaczone: ZadanieZalacznik[] = [];
      const config = konfigDlaMaila(mail, email);
      for (const nazwa of Array.isArray(nazwyZalacznikow) ? nazwyZalacznikow : []) {
        const opis = mail.zalaczniki.find((z) => z.nazwa === nazwa);
        if (!opis || !config) continue;
        const wynik = await pocztaWatek.zalacznik({
          konfig: config,
          uid: mail.uid,
          uidvalidity: mail.uidvalidity,
          nazwa: opis.nazwa,
          rozmiar: opis.rozmiar,
        });
        if (!wynik.ok) throw new Error(wynik.blad);
        dolaczone.push(await uploadAttachmentBytes(wynik.nazwa || opis.nazwa, wynik.dane, email));
      }
      const zadanie = await database.addZadanie({ ...input, zalaczniki: [...(input.zalaczniki ?? []), ...dolaczone] }, email);
      try {
        const wiadomosc = await database.powiazPoczteZZadaniem(
          mail.id,
          zadanie.id,
          expectedUpdatedAt,
          email,
          mail.wlascicielEmail ? null : zadanie.przypisanyEmail,
        );
        return { zadanie, wiadomosc };
      } catch (error) {
        await database.deleteZadanie(zadanie.id).catch((e) => log.warn(`[POCZTA] stray task not removed: ${String(e)}`));
        throw error;
      }
    },
  );

  // A mail that belongs to a task which already exists: its gist goes in as a comment.
  ipcMain.handle(
    IPC_CHANNELS.POCZTA_ATTACH_TO_TASK,
    async (_, id: number, zadanieId: number, expectedUpdatedAt: string) => {
      const email = await kto();
      const mail = await database.getPocztaWiadomosc(Number(id));
      if (!mail) throw new AppError('pocztaGone');
      // Checked before the comment goes in: a stale version must not leave a comment
      // on the task with no mail linked to it.
      if (!otwartaWWersji(mail, expectedUpdatedAt)) throw new AppError('pocztaConflict');
      const od = mail.odNazwa ? `${mail.odNazwa} <${mail.odEmail}>` : mail.odEmail;
      const streszczenie = mail.ai?.streszczenie ? `\n${mail.ai.streszczenie}` : '';
      const tresc = `Mail: ${mail.temat || '(bez tematu)'}\nOd: ${od}${streszczenie}`.slice(0, ZADANIE_KOMENTARZ_MAX_LENGTH);
      await database.addZadanieKomentarz({ zadanieId: Number(zadanieId), tresc, mentions: [] }, email);
      const zadanie = await database.getZadanie(Number(zadanieId));
      return database.powiazPoczteZZadaniem(
        mail.id,
        Number(zadanieId),
        String(expectedUpdatedAt),
        email,
        mail.wlascicielEmail ? null : (zadanie?.przypisanyEmail ?? null),
      );
    },
  );

  ipcMain.handle(IPC_CHANNELS.POCZTA_ORIGINAL, async (_, id: number): Promise<PocztaOryginalWynik> => {
    const email = await kto();
    const mail = await database.getPocztaWiadomosc(Number(id));
    const config = mail && widoczna(mail, email) ? konfigDlaMaila(mail, email) : null;
    if (!mail || !config) return { ok: false, kod: 'brak', blad: 'No mailbox' };
    const wynik = await pocztaWatek.oryginal({ konfig: config, uid: mail.uid, uidvalidity: mail.uidvalidity });
    return wynik.ok ? { ok: true, html: wynik.html, tekst: wynik.tekst } : wynik;
  });

  ipcMain.handle(IPC_CHANNELS.POCZTA_DOWNLOAD_ATTACHMENT, async (_, id: number, nazwa: string) => {
    const email = await kto();
    const mail = await database.getPocztaWiadomosc(Number(id));
    const config = mail && widoczna(mail, email) ? konfigDlaMaila(mail, email) : null;
    const opis = mail?.zalaczniki.find((z) => z.nazwa === nazwa);
    if (!mail || !config || !opis) throw new AppError('pocztaGone');
    const okno = deps.getWindow();
    const result = await dialog.showSaveDialog(okno!, {
      defaultPath: path.join(app.getPath('downloads'), path.basename(opis.nazwa || 'zalacznik')),
    });
    if (result.canceled || !result.filePath) return null;
    const wynik = await pocztaWatek.zalacznik({
      konfig: config,
      uid: mail.uid,
      uidvalidity: mail.uidvalidity,
      nazwa: opis.nazwa,
      rozmiar: opis.rozmiar,
    });
    if (!wynik.ok) throw new Error(wynik.blad);
    await fs.promises.writeFile(result.filePath, wynik.dane);
    return result.filePath;
  });

  ipcMain.handle(
    IPC_CHANNELS.POCZTA_SCAN_NOW,
    async (_, klucz?: string): Promise<PocztaSkanWynik> => skaner.skanujTeraz(typeof klucz === 'string' && klucz ? klucz : undefined),
  );

  ipcMain.handle(IPC_CHANNELS.POCZTA_RETRY_AI, async (_, id: number) => {
    const email = await kto();
    const mail = await database.getPocztaWiadomosc(Number(id));
    if (!mail || !widoczna(mail, email)) throw new AppError('pocztaGone');
    await database.resetPocztaAnalizy(mail.id);
    void skaner.analizujOczekujace(email, mail.skrzynkaKlucz).catch((e) => log.warn(`[POCZTA-AI] retry failed: ${String(e)}`));
    return true;
  });

  // The person's own mailboxes (several allowed): added, edited, tried and removed on this computer.
  ipcMain.handle(IPC_CHANNELS.POCZTA_SKRZYNKA_SAVE, async (_, input: PocztaSkrzynkaOsobistaInput): Promise<PocztaSkrzynkaZapis> => {
    const email = await kto();
    const wynik = zapiszSkrzynkeOsobista(database, email, input);
    if (wynik.ok && input.wlaczona === true) void skaner.skanujTeraz(wynik.klucz).catch(() => undefined);
    return wynik;
  });

  ipcMain.handle(IPC_CHANNELS.POCZTA_SKRZYNKA_REMOVE, async (_, id: string): Promise<number> => {
    const email = await kto();
    const konto = skrzynkiOsobisteLokalnie(database, email).find((k) => k.id === String(id));
    if (!konto) return 0;
    // The cloud first: when it fails the account stays here and can be removed again.
    const usuniete = await database.usunPocztaSkrzynkeOsobista(konto.klucz, email);
    usunSkrzynkeOsobistaLokalnie(database, email, konto.id);
    return usuniete;
  });

  ipcMain.handle(IPC_CHANNELS.POCZTA_SKRZYNKA_TEST, async (_, input: PocztaSkrzynkaOsobistaInput): Promise<PocztaTestWynik> => {
    const email = await kto();
    const zapisana = input.id ? skrzynkiOsobisteLokalnie(database, email).find((k) => k.id === input.id) : undefined;
    const port = Number(input.port) > 0 ? Number(input.port) : 993;
    const config: ImapKonfig | null = zapisana
      ? { ...zapisana.konfig, ...(input.pass ? { pass: String(input.pass) } : {}) }
      : input.user && input.pass
        ? {
            host: String(input.host || '').trim() || HOST_DOMYSLNY,
            port,
            secure: port !== 143,
            user: String(input.user).trim(),
            pass: String(input.pass),
          }
        : null;
    if (!config || !config.pass) return { ok: false, blad: 'smtp-missing' };
    const wynik = await pocztaWatek.testuj(config);
    return wynik.ok ? { ok: true, liczba: wynik.liczba } : { ok: false, blad: wynik.blad };
  });

  ipcMain.handle(IPC_CHANNELS.POCZTA_GET_SETTINGS, async (): Promise<PocztaUstawienia> => {
    const { konfig: _konfig, ...ustawienia } = odczytajUstawienia(database);
    return ustawienia;
  });

  ipcMain.handle(
    IPC_CHANNELS.POCZTA_SET_SETTINGS,
    async (_, patch: { wlaczone: boolean; host: string; port: number }) => {
      database.setSetting('pocztaWlaczone', patch.wlaczone === true ? 'true' : 'false');
      database.setSetting('pocztaHost', String(patch.host ?? '').trim());
      const port = Number(patch.port);
      database.setSetting('pocztaPort', Number.isInteger(port) && port > 0 && port < 65536 ? String(port) : String(PORT_DOMYSLNY));
      if (patch.wlaczone === true) void skaner.skanujTeraz().catch(() => undefined);
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.POCZTA_TEST, async (): Promise<PocztaTestWynik> => {
    const config = odczytajUstawienia(database).konfig;
    if (!config) return { ok: false, blad: 'smtp-missing' };
    const wynik = await pocztaWatek.testuj(config);
    return wynik.ok ? { ok: true, liczba: wynik.liczba } : { ok: false, blad: wynik.blad };
  });

  ipcMain.handle(IPC_CHANNELS.SET_APP_USER_ZAKRES, async (_, id: string, zakres: string) => {
    await database.setAppUserZakres(String(id), String(zakres ?? ''));
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.SET_APP_USER_POCZTA_WYLACZONA, async (_, id: string, wylaczona: boolean) => {
    await database.setAppUserPocztaWylaczona(String(id), wylaczona === true);
    return true;
  });
}
