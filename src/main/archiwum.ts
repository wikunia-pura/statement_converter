/**
 * Pliki z historii w chmurze — the files behind the history entries, copied to
 * the private Supabase Storage bucket `archiwum` so that "Otwórz" works on a
 * computer that does not have the file.
 *
 *  - Whatever writes a history entry reports its files here (`zglos`). They
 *    wait in a queue on this computer (the `archiwum-kolejka` store) and go up
 *    one at a time in the background: never in the way of a conversion, a mail
 *    or a signature, and a failure is a line in the log, not a message.
 *  - The cloud is an EXTRA copy. The object is named after the SHA-256 of the
 *    bytes (text compressed), so the same file from two computers is one object.
 *  - Space: the Free plan's 1 GB is for the whole organisation, and over it every
 *    request of the app is refused. Before sending, the buckets are measured;
 *    above 85 % of the limit the files of the OLDEST entries are deleted down to
 *    70 % — files and their descriptions only, never a history row. Unknown
 *    usage means nothing is sent.
 *  - Without the SQL (supabase/archiwum-pliki.sql) nothing is sent and nothing
 *    fails: the feature switches itself off and looks again an hour later.
 *  - "Otwórz" on a path this computer does not have asks here (`otworzZChmury`):
 *    the newest copy recorded under that path is downloaded to Downloads (or to
 *    a temp folder, when only the app itself reads it).
 *    Rows and objects are shared data any account can write, so the name is
 *    sanitised, an executable is refused and the bytes must match the hash.
 *  - Once per computer, the files of older entries that are still on its disk
 *    are queued too (`nadrob`) — each only when it is provably the entry's
 *    file: the hash the history keeps, or not changed since the entry.
 */
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import log from 'electron-log';
import Store from 'electron-store';
import { app } from 'electron';
import { getSupabase, storedSessionUser, supabaseDostep } from './supabaseClient';
import { archiwumWatek } from './archiwumWatek';
import type { Polaczenie, ZadanieWysylki } from './archiwumPraca';
import type DatabaseService from './database';
import { checkLocalPathString, isExecutableName, safeFileName } from './pathGuards';
import { isServerUnreachable } from './adminPassword';
import { zapiszWPobranych, znajdzWPobranych } from './pobrane';
import {
  ARCHIWUM_BUCKET,
  ARCHIWUM_KOLEJKA_MAX,
  ARCHIWUM_OBIEKT,
  ArchiwumProgi,
  ArchiwumRola,
  ArchiwumZadanie,
  dodajDoKolejki,
  kandydaciNadrabiania,
  kluczSciezki,
  kluczSkanu,
  planujPorzadki,
  progiZ,
  wzglednaWFolderze,
} from '../shared/archiwum';
import { accountingOutputPath, podgladOutputPath } from '../shared/outputPaths';
import { joinScanPath } from '../shared/statement-scan';
import type { ArchiwumPlik, ArchiwumPobieranieZdarzenie, ArchiwumStan, ArchiwumZrodlo } from '../shared/types';

/** One history entry's files, as whatever wrote the entry reports them. */
export interface ArchiwumWpis {
  zrodlo: ArchiwumZrodlo;
  /** When the entry happened; now when left out. */
  at?: string;
  adresNazwa?: string | null;
  pliki: { rola: ArchiwumRola; sciezka: string | null | undefined; klucz?: string }[];
}

interface KolejkaSchema {
  zadania: ArchiwumZadanie[];
  /** The catch-up this computer has done (`NADROB_WERSJA`); 0 = not yet. */
  nadrobione: number;
  ostatniePorzadki: { at: string; plikow: number; zwolnione: number } | null;
  /** When this computer last swept objects no row describes. */
  ostatnieSieroty: string | null;
}

/** Bump to make every computer catch up again (e.g. after a new source is added). */
const NADROB_WERSJA = 1;
/** A file of an older entry counts as the entry's when not changed later than this after it. */
const MARGINES_MS = 15 * 60 * 1000;
/** How often the queue is looked at without a new file reported. */
const CO_ILE_MS = 10 * 60 * 1000;
/** After "the SQL is not there" or "the space is full", the next attempt. */
const PRZERWA_MS = 60 * 60 * 1000;
/** Orphans are swept at most this often per computer. */
const SIEROTY_CO_MS = 24 * 60 * 60 * 1000;
/** Give up on a file after this many failed attempts (the network excepted). */
const MAX_PROB = 8;
/** Cloud files the app itself read are kept this long in the temp folder. */
const TEMP_DNI = 7;
/** The queue reaches the disk at most this often (the store rewrites the whole file on every set). */
const ZAPIS_KOLEJKI_MS = 3000;
/** Progress to the download window at most this often. */
const POSTEP_CO_MS = 100;
const KONFIG_KLUCZE = ['archiwum_limit_mb', 'archiwum_prog_porzadkow', 'archiwum_prog_docelowy', 'archiwum_wysylka'];

interface Konfiguracja {
  progi: ArchiwumProgi;
  wlaczone: boolean;
}

export interface ArchiwumZaleznosci {
  database: DatabaseService;
  /** The signed-in mailbox, for `dodany_by`. */
  kto: () => Promise<string>;
  /** Folders set in Settings — the only network roots a stored path may sit on. */
  configuredFolders: () => string[];
  /** The statements folder of this computer (Settings), '' when not set. */
  statementsFolder: () => string;
}

/** The SQL has not been run: a missing bucket, table or function. */
function brakSql(message: string): boolean {
  return /Could not find the (function|table)|relation "?[\w.]+"? does not exist|function [\w.]+\(.*\) does not exist|Bucket not found|PGRST20[25]/i.test(
    message,
  );
}

function wiadomosc(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) return String((error as { message: unknown }).message);
  return String(error);
}

/** A file is there — asynchronously, so a slow network drive never holds the main process. */
async function istnieje(p: string): Promise<boolean> {
  try {
    return (await fs.promises.stat(p)).isFile();
  } catch {
    return false;
  }
}

/** What "Otwórz" gets back: the downloaded copy, or "the download window has said it all". */
export type WynikOtwarcia = { sciezka: string } | { zgloszone: 'anulowane' | 'blad' };

class Archiwum {
  private zaleznosci: ArchiwumZaleznosci | null = null;
  private storeInstance: Store<KolejkaSchema> | null = null;
  private dziala = false;
  private zaplanowane: NodeJS.Timeout | null = null;
  private wstrzymaneDo = 0;
  private wstrzymane: ArchiwumStan['wstrzymane'] = null;
  private konfig: { wartosc: Konfiguracja; at: number } | null = null;
  /** The queue as last read or written; the store reads its file on every get. */
  private kolejkaPamiec: ArchiwumZadanie[] | null = null;
  private zapisKolejki: NodeJS.Timeout | null = null;
  /** Downloads under way, by row id and destination: a second click on the same file waits for the first. */
  private readonly pobierania = new Map<string, Promise<WynikOtwarcia>>();
  private readonly anulowania = new Map<string, () => void>();

  /** Created on first use, so importing this module never touches the disk. */
  private get store(): Store<KolejkaSchema> {
    if (!this.storeInstance) {
      this.storeInstance = new Store<KolejkaSchema>({
        name: 'archiwum-kolejka',
        defaults: { zadania: [], nadrobione: 0, ostatniePorzadki: null, ostatnieSieroty: null },
      });
    }
    return this.storeInstance;
  }

  private get kolejka(): ArchiwumZadanie[] {
    if (!this.kolejkaPamiec) {
      const z = this.store.get('zadania');
      this.kolejkaPamiec = Array.isArray(z) ? z : [];
    }
    return this.kolejkaPamiec;
  }

  /** In memory at once; to the disk a moment later, one write for a burst of changes. */
  private set kolejka(zadania: ArchiwumZadanie[]) {
    this.kolejkaPamiec = zadania;
    if (!this.zapisKolejki) this.zapisKolejki = setTimeout(() => this.zapiszKolejke(), ZAPIS_KOLEJKI_MS);
  }

  private zapiszKolejke(): void {
    if (this.zapisKolejki) clearTimeout(this.zapisKolejki);
    this.zapisKolejki = null;
    if (!this.kolejkaPamiec) return;
    try {
      this.store.set('zadania', this.kolejkaPamiec);
    } catch (error: unknown) {
      log.warn(`[ARCHIWUM] queue not saved: ${wiadomosc(error)}`);
    }
  }

  /** Start the background work. Called once, after the main window exists. */
  init(zaleznosci: ArchiwumZaleznosci): void {
    this.zaleznosci = zaleznosci;
    // A queue change of the last seconds is not lost on quit.
    app.on('will-quit', () => this.zapiszKolejke());
    this.sprzatnijTemp();
    // After start-up settles (the session restores, the backup takes its turn).
    setTimeout(() => this.zaplanuj(0), 45_000);
    setInterval(() => this.zaplanuj(0), CO_ILE_MS);
  }

  /**
   * A history entry's files, to be sent in the background. Never throws: the
   * entry is written by now, and its files reaching the cloud is a bonus.
   */
  zglos(wpis: ArchiwumWpis): void {
    try {
      const at = wpis.at && !Number.isNaN(Date.parse(wpis.at)) ? wpis.at : new Date().toISOString();
      const klucz = randomUUID();
      const dodano = new Date().toISOString();
      const nowe: ArchiwumZadanie[] = wpis.pliki
        .filter((p) => typeof p.sciezka === 'string' && p.sciezka.trim() !== '')
        .map((p) => ({
          zrodlo: wpis.zrodlo,
          wpis: klucz,
          wpisAt: at,
          adresNazwa: wpis.adresNazwa ?? null,
          rola: p.rola,
          sciezka: p.sciezka as string,
          klucz: p.klucz ?? kluczSciezki(p.sciezka as string),
          proby: 0,
          dodano,
        }));
      if (nowe.length === 0) return;
      this.kolejka = dodajDoKolejki(this.kolejka, nowe);
      this.zaplanuj(3000);
    } catch (error: unknown) {
      log.warn(`[ARCHIWUM] files of a ${wpis.zrodlo} entry not queued: ${wiadomosc(error)}`);
    }
  }

  /** A conversion's statement, accounting file and preview (`outputPath` is the base name the history keeps). */
  zglosKonwersje(d: { inputPath: string; outputPath: string; adresNazwa?: string | null; at?: string }): void {
    if (!d.outputPath) return;
    this.zglos({
      zrodlo: 'konwersja',
      at: d.at,
      adresNazwa: d.adresNazwa,
      pliki: [
        { rola: 'wyciag', sciezka: d.inputPath },
        { rola: 'ksiegowy', sciezka: accountingOutputPath(d.outputPath) },
        { rola: 'podglad', sciezka: podgladOutputPath(d.outputPath) },
      ],
    });
  }

  /** A statement or PDF the folder scan pinned, keyed by its place inside the statements folder. */
  zglosSkan(root: string, plik: { relPath: string; kind: string; status?: string; adresNazwa?: string | null }): void {
    // Like the catch-up: only a file the scan read without trouble.
    if (!root || plik.status !== 'ok') return;
    const sciezka = joinScanPath(root, plik.relPath);
    if (!sciezka) return;
    this.zglos({
      zrodlo: 'skan',
      adresNazwa: plik.adresNazwa,
      pliki: [{ rola: plik.kind === 'pdf' ? 'pdf' : 'wyciag', sciezka, klucz: kluczSkanu(plik.relPath) }],
    });
  }

  private zaplanuj(za: number): void {
    if (!this.zaleznosci) return;
    if (this.zaplanowane) clearTimeout(this.zaplanowane);
    this.zaplanowane = setTimeout(() => {
      this.zaplanowane = null;
      void this.przetworz();
    }, za);
  }

  private async konfiguracja(): Promise<Konfiguracja> {
    if (this.konfig && Date.now() - this.konfig.at < CO_ILE_MS) return this.konfig.wartosc;
    let wartosci = new Map<string, string>();
    try {
      wartosci = await this.zaleznosci!.database.getAppConfigValues(KONFIG_KLUCZE);
    } catch (error: unknown) {
      // Unreadable app_config: the defaults. A dead connection fails the next step anyway.
      log.warn(`[ARCHIWUM] app_config not read, defaults used: ${wiadomosc(error)}`);
    }
    const wartosc: Konfiguracja = {
      progi: progiZ(
        wartosci.get('archiwum_limit_mb'),
        wartosci.get('archiwum_prog_porzadkow'),
        wartosci.get('archiwum_prog_docelowy'),
      ),
      wlaczone: (wartosci.get('archiwum_wysylka') ?? '').trim().toLowerCase() !== 'wylaczona',
    };
    this.konfig = { wartosc, at: Date.now() };
    return wartosc;
  }

  /** Every bucket together (the plan's limit counts them all) and `archiwum` alone. */
  private async zmierz(): Promise<{ zajete: number; archiwum: number }> {
    const buckets = await this.zaleznosci!.database.getArchiwumZajetosc();
    return {
      zajete: buckets.reduce((sum, b) => sum + b.bajty, 0),
      archiwum: buckets.find((b) => b.bucket === ARCHIWUM_BUCKET)?.bajty ?? 0,
    };
  }

  private wstrzymaj(powod: NonNullable<ArchiwumStan['wstrzymane']>, message?: string): void {
    if (this.wstrzymane !== powod) log.warn(`[ARCHIWUM] paused (${powod})${message ? `: ${message}` : ''}`);
    this.wstrzymane = powod;
    this.wstrzymaneDo = Date.now() + PRZERWA_MS;
  }

  private async przetworz(): Promise<void> {
    if (this.dziala || !this.zaleznosci) return;
    if (Date.now() < this.wstrzymaneDo) return;
    this.dziala = true;
    let dalej = false;
    try {
      if (!storedSessionUser()) {
        this.wstrzymane = 'brak-sesji';
        return;
      }
      const konfig = await this.konfiguracja();
      if (!konfig.wlaczone) {
        this.wstrzymaj('wylaczone');
        return;
      }
      let { zajete } = await this.zmierz();
      this.wstrzymane = null;

      await this.sieroty();
      if (zajete > konfig.progi.porzadki) zajete = await this.porzadki(konfig.progi, zajete);
      await this.nadrob();

      const kto = await this.zaleznosci.kto().catch(() => '');
      // Each file once per round: one refused now is tried again in the next
      // round (ten minutes on), not eight times in a row.
      const proba = new Set<string>();
      const nastepny = (): ArchiwumZadanie | undefined => {
        const czeka = this.kolejka.filter((z) => !proba.has(`${z.wpis}|${z.klucz}`));
        // Files of new entries before the catch-up's older ones.
        return czeka.find((z) => !z.sha1 && !z.najpozniej) ?? czeka[0];
      };
      for (let zadanie = nastepny(); zadanie; zadanie = nastepny()) {
        proba.add(`${zadanie.wpis}|${zadanie.klucz}`);
        const wynik = await this.wyslij(zadanie, konfig.progi, zajete, kto);
        if (wynik.stop) return;
        zajete = wynik.zajete;
        // Long catch-ups go in slices, so a session ending or a pause is noticed between them.
        if (proba.size >= 200) {
          dalej = nastepny() !== undefined;
          break;
        }
      }
    } catch (error: unknown) {
      const message = wiadomosc(error);
      if (brakSql(message)) this.wstrzymaj('brak-sql', message);
      else if (isServerUnreachable(message)) log.info(`[ARCHIWUM] no connection, later: ${message}`);
      else log.warn(`[ARCHIWUM] ${message}`);
    } finally {
      this.dziala = false;
      this.zapiszKolejke();
      if (dalej) this.zaplanuj(5000);
    }
  }

  /** Take a file off the queue (it went up, or it is not to go). */
  private zdejmij(zadanie: ArchiwumZadanie): void {
    this.kolejka = this.kolejka.filter((z) => !(z.wpis === zadanie.wpis && z.klucz === zadanie.klucz));
  }

  /** Where to send and as whom: the session's current token, or null when nobody is signed in. */
  private async polaczenie(): Promise<Polaczenie | null> {
    const dostep = await supabaseDostep().catch(() => null);
    return dostep ? { ...dostep, bucket: ARCHIWUM_BUCKET } : null;
  }

  /**
   * Send one file. The reading, hashing, packing and sending run in the utility
   * process (main/archiwumWatek.ts); this decides. `stop` ends the round — no
   * space or no session — and the file stays queued for the next one.
   */
  private async wyslij(
    zadanie: ArchiwumZadanie,
    progi: ArchiwumProgi,
    zajete: number,
    kto: string,
  ): Promise<{ zajete: number; stop: boolean }> {
    const z = this.zaleznosci!;
    const porzuc = (dlaczego: string) => {
      log.info(`[ARCHIWUM] not sent (${dlaczego}): ${zadanie.sciezka.slice(0, 300)}`);
      this.zdejmij(zadanie);
      return { zajete, stop: false };
    };
    const ponow = (message: string) => {
      zadanie.proby = (zadanie.proby ?? 0) + 1;
      if (zadanie.proby >= MAX_PROB) return porzuc(`failed ${zadanie.proby} times: ${message}`);
      this.kolejka = this.kolejka.map((q) => (q.wpis === zadanie.wpis && q.klucz === zadanie.klucz ? zadanie : q));
      log.warn(`[ARCHIWUM] not sent (${zadanie.proby}/${MAX_PROB}): ${message}`);
      return { zajete, stop: false };
    };

    // A stored path is shared data: a network host nobody configured is never touched.
    const sciezka = checkLocalPathString(zadanie.sciezka, { networkRoots: z.configuredFolders() });
    if (!sciezka) return porzuc('not a local path');
    const polaczenie = await this.polaczenie();
    if (!polaczenie) {
      this.wstrzymane = 'brak-sesji';
      return { zajete, stop: true };
    }
    const praca: ZadanieWysylki = {
      sciezka,
      sha1: zadanie.sha1 ?? undefined,
      najpozniej: zadanie.najpozniej,
      dodano: zadanie.dodano,
      wolne: progi.porzadki - zajete,
      polaczenie,
    };
    let wynik = await archiwumWatek.wyslij(praca);
    if (wynik.wynik === 'brak-miejsca') {
      // Room first: a clean-up, and nothing sent when even that leaves none
      // (the rest is the newest entries and the Zadania attachments).
      const rozmiar = wynik.rozmiar;
      zajete = await this.porzadki(progi, zajete + rozmiar);
      if (zajete + rozmiar > progi.porzadki) {
        this.wstrzymaj('pelne', `${zajete} of ${progi.limit} bytes in use`);
        return { zajete, stop: true };
      }
      wynik = await archiwumWatek.wyslij({ ...praca, wolne: progi.porzadki - zajete });
    }

    switch (wynik.wynik) {
      case 'porzuc':
        return porzuc(wynik.powod);
      case 'czeka':
        return { zajete, stop: false };
      case 'brak-miejsca':
        this.wstrzymaj('pelne', `${zajete} of ${progi.limit} bytes in use`);
        return { zajete, stop: true };
      case 'blad':
        // No connection, the server down, no SQL: the whole round stops, quietly
        // (the caller sorts it) — never a try counted against the file.
        if (wynik.siec || wynik.status >= 500 || brakSql(wynik.message)) throw new Error(wynik.message);
        if (wynik.status === 401) {
          log.info(`[ARCHIWUM] the token was refused, later: ${wynik.message}`);
          return { zajete, stop: true };
        }
        // Refused for everyone alike (the bucket's policy): pause, as without the
        // SQL — eight such answers must not drop the whole queue file by file.
        if (wynik.status === 403) {
          this.wstrzymaj('brak-sql', wynik.message);
          return { zajete, stop: true };
        }
        return ponow(`HTTP ${wynik.status}: ${wynik.message}`);
      default:
        break;
    }

    const nowy = wynik.wynik === 'wyslane';
    try {
      await z.database.zapiszArchiwumPlik({
        zrodlo: zadanie.zrodlo,
        wpis: zadanie.wpis,
        wpisAt: zadanie.wpisAt,
        rola: zadanie.rola,
        nazwa: wynik.nazwa,
        sciezka: zadanie.sciezka,
        klucz: zadanie.klucz,
        sha256: wynik.sha256,
        obiekt: wynik.obiekt,
        rozmiar: wynik.rozmiar,
        rozmiarOryginalu: wynik.rozmiarOryginalu,
        gzip: wynik.gzip,
        adresNazwa: zadanie.adresNazwa,
        dodanyBy: kto,
      });
    } catch (error: unknown) {
      const message = wiadomosc(error);
      // The object is up but undescribed: an orphan the daily sweep removes if this never succeeds.
      if (brakSql(message) || isServerUnreachable(message)) throw error;
      const dalej = ponow(`not recorded: ${message}`);
      return { ...dalej, zajete: nowy ? zajete + wynik.rozmiar : zajete };
    }
    this.zdejmij(zadanie);
    return { zajete: nowy ? zajete + wynik.rozmiar : zajete, stop: false };
  }

  /**
   * Delete the files of the oldest entries until the buckets are down to the
   * target. Returns the usage measured afterwards.
   */
  private async porzadki(progi: ArchiwumProgi, zajete: number): Promise<number> {
    if (zajete <= progi.porzadki) return zajete;
    const db = this.zaleznosci!.database;
    const plan = planujPorzadki(await db.getArchiwumWierszePorzadkow(), zajete - progi.docelowy);
    if (plan.wiersze.length === 0) return zajete;
    await db.deleteArchiwumWiersze(plan.wiersze);
    // Another computer may have recorded one of these objects again meanwhile.
    const wUzyciu = await db.archiwumObiektyWUzyciu(plan.obiekty);
    await this.usunObiekty(plan.obiekty.filter((o) => !wUzyciu.has(o)));
    const po = (await this.zmierz()).zajete;
    log.info(
      `[ARCHIWUM] clean-up: files of ${plan.wpisy} oldest entr${plan.wpisy === 1 ? 'y' : 'ies'} removed ` +
        `(${plan.wiersze.length} rows, ${plan.obiekty.length} objects) — ${zajete} → ${po} bytes`,
    );
    this.store.set('ostatniePorzadki', {
      at: new Date().toISOString(),
      plikow: plan.wiersze.length,
      zwolnione: Math.max(0, zajete - po),
    });
    return po;
  }

  /** Remove objects from the bucket. Never throws: a leftover is swept as an orphan later. */
  private async usunObiekty(obiekty: string[]): Promise<void> {
    const keys = [...new Set(obiekty)].filter((o) => ARCHIWUM_OBIEKT.test(o));
    for (let i = 0; i < keys.length; i += 500) {
      const { error } = await getSupabase().storage.from(ARCHIWUM_BUCKET).remove(keys.slice(i, i + 500));
      if (error) log.warn(`[ARCHIWUM] could not remove ${keys.slice(i, i + 500).length} object(s): ${error.message}`);
    }
  }

  /** Objects no row describes (older than a day), once a day per computer. */
  private async sieroty(): Promise<void> {
    const last = Date.parse(this.store.get('ostatnieSieroty') ?? '');
    if (!Number.isNaN(last) && Date.now() - last < SIEROTY_CO_MS) return;
    const sieroty = await this.zaleznosci!.database.getArchiwumOsierocone(500);
    if (sieroty.length > 0) {
      await this.usunObiekty(sieroty);
      log.info(`[ARCHIWUM] ${sieroty.length} orphaned object(s) removed`);
    }
    this.store.set('ostatnieSieroty', new Date().toISOString());
  }

  /**
   * Once per computer: queue the files of older entries that are still on its
   * disk and not in the cloud yet. Each carries its proof — the statement's
   * hash where the history keeps one, otherwise "not changed after the entry".
   */
  private async nadrob(): Promise<void> {
    if ((this.store.get('nadrobione') ?? 0) >= NADROB_WERSJA) return;
    // Room in the queue first: the catch-up comes in passes, never pushing out
    // the files of new entries.
    const miejsce = ARCHIWUM_KOLEJKA_MAX - this.kolejka.length;
    if (miejsce < ARCHIWUM_KOLEJKA_MAX / 2) return;
    const z = this.zaleznosci!;
    const db = z.database;
    const znane = await db.getArchiwumKlucze();
    for (const q of this.kolejka) znane.add(q.klucz);
    const roots = z.configuredFolders();
    const dodano = new Date().toISOString();
    const kandydaci: ArchiwumZadanie[] = [];
    const dodaj = (
      zrodlo: ArchiwumZrodlo,
      wpis: string,
      wpisAt: string,
      adresNazwa: string | null,
      rola: ArchiwumRola,
      sciezka: string | null | undefined,
      dowod: { sha1?: string | null; klucz?: string },
    ) => {
      if (!sciezka || Number.isNaN(Date.parse(wpisAt))) return;
      const klucz = dowod.klucz ?? kluczSciezki(sciezka);
      if (znane.has(klucz)) return;
      const lokalna = checkLocalPathString(sciezka, { networkRoots: roots });
      if (!lokalna) return;
      kandydaci.push({
        zrodlo,
        wpis,
        wpisAt,
        adresNazwa,
        rola,
        sciezka: lokalna,
        klucz,
        ...(dowod.sha1
          ? { sha1: dowod.sha1 }
          : { najpozniej: new Date(Date.parse(wpisAt) + MARGINES_MS).toISOString() }),
        proby: 0,
        dodano,
      });
    };

    // A source whose table is not there yet is skipped; any other failure (the
    // connection) ends the catch-up before anything is queued — the next round
    // starts it again, and nothing is queued twice.
    const czytaj = async <T>(co: string, read: () => Promise<T[]>): Promise<T[]> => {
      try {
        return await read();
      } catch (error: unknown) {
        if (!brakSql(wiadomosc(error)) && !/does not exist|Could not find/i.test(wiadomosc(error))) throw error;
        log.info(`[ARCHIWUM] catching up: ${co} skipped (${wiadomosc(error)})`);
        return [];
      }
    };

    // Conversions: the Pulpit's records — they outlive "Wyczyść historię".
    for (const k of await czytaj('conversions', () => db.getKsiegowaniaKonwersje())) {
      if (k.status !== 'success' || !k.outputPath || k.manual) continue;
      const wpis = randomUUID();
      dodaj('konwersja', wpis, k.convertedAt, k.adresNazwa ?? null, 'wyciag', k.inputPath, { sha1: k.inputHash });
      dodaj('konwersja', wpis, k.convertedAt, k.adresNazwa ?? null, 'ksiegowy', accountingOutputPath(k.outputPath), {});
      dodaj('konwersja', wpis, k.convertedAt, k.adresNazwa ?? null, 'podglad', podgladOutputPath(k.outputPath), {});
    }
    // The folder scan's files, by their place in the statements folder.
    const root = z.statementsFolder();
    if (root) {
      for (const p of await czytaj('scanned files', () => db.getKsiegowaniaPliki())) {
        if (p.status !== 'ok') continue;
        const sciezka = joinScanPath(root, p.relPath);
        dodaj('skan', randomUUID(), p.scannedAt, p.adresNazwa ?? null, p.kind === 'pdf' ? 'pdf' : 'wyciag', sciezka, {
          sha1: p.fileHash,
          klucz: kluczSkanu(p.relPath),
        });
      }
    }
    for (const h of await czytaj('meter readings', () => db.getOdczytyHistory())) {
      const wpis = randomUUID();
      for (const s of h.sources) dodaj('odczyty', wpis, h.convertedAt, null, 'zrodlo', s.filePath, {});
      for (const o of h.outputs) dodaj('odczyty', wpis, h.convertedAt, null, 'wynik', o.outputPath, {});
    }
    for (const m of await czytaj('mailing', () => db.getMailingHistory())) {
      const wpis = randomUUID();
      for (const a of m.attachments ?? []) dodaj('mailing', wpis, m.sentAt, m.adresNazwa || null, 'zalacznik', a.filePath, {});
    }
    for (const r of await czytaj('signatures', () => db.getPodpisHistoria())) {
      const wpis = randomUUID();
      for (const p of r.pliki) {
        dodaj('podpis', wpis, r.signedAt, null, 'zrodlo', p.zrodlo, {});
        if (p.wynik) dodaj('podpis', wpis, r.signedAt, null, 'podpisany', p.wynik, {});
      }
    }

    // Only what is still on this computer's disk, as much as the queue takes.
    const zadania: ArchiwumZadanie[] = [];
    let wszystkie = true;
    for (const k of kandydaciNadrabiania(kandydaci)) {
      if (!(await istnieje(k.sciezka))) continue;
      if (zadania.length >= miejsce) {
        wszystkie = false;
        break;
      }
      zadania.push(k);
    }
    this.kolejka = dodajDoKolejki(this.kolejka, zadania);
    // Done only when everything fitted; otherwise the next pass, once the queue has drained.
    if (wszystkie) this.store.set('nadrobione', NADROB_WERSJA);
    log.info(
      `[ARCHIWUM] catching up: ${zadania.length} file(s) of older entries queued${wszystkie ? '' : ' (more in the next pass)'}`,
    );
  }

  /**
   * "Wyczyść historię" of a module: its files leave the cloud too (and this
   * computer's queue). Conversions never come here — their files belong to the
   * Pulpit's records as well. Never throws.
   */
  async usunZrodlo(zrodlo: Exclude<ArchiwumZrodlo, 'konwersja' | 'skan'>): Promise<void> {
    try {
      this.kolejka = this.kolejka.filter((z) => z.zrodlo !== zrodlo);
      const db = this.zaleznosci?.database;
      if (!db) return;
      const wiersze = await db.getArchiwumWierszePorzadkow(zrodlo);
      if (wiersze.length === 0) return;
      await db.deleteArchiwumWiersze(wiersze.map((w) => w.id));
      const obiekty = [...new Set(wiersze.map((w) => w.obiekt))];
      const wUzyciu = await db.archiwumObiektyWUzyciu(obiekty);
      await this.usunObiekty(obiekty.filter((o) => !wUzyciu.has(o)));
      log.info(`[ARCHIWUM] history of ${zrodlo} cleared: ${wiersze.length} cloud file(s) removed`);
    } catch (error: unknown) {
      const message = wiadomosc(error);
      if (!brakSql(message)) log.warn(`[ARCHIWUM] cloud files of ${zrodlo} not removed: ${message}`);
    }
  }

  /**
   * The cloud copy of a file this computer does not have, downloaded by the
   * utility process — with its progress reported to `sink` (the window that
   * asked shows it). Null when there is no copy: then nothing was shown, and the
   * caller says "not found" as before. `requestedPath` is only a key here:
   * nothing on disk is touched by it.
   *
   * `doPobranych`: the person opens the file, so it is saved in Downloads — one
   * already there is given back without asking the server. Without it the copy is
   * the app's own reading (a conversion) and goes to a temp folder.
   */
  async otworzZChmury(
    requestedPath: string,
    sink: (zdarzenie: ArchiwumPobieranieZdarzenie) => void,
    { doPobranych = false }: { doPobranych?: boolean } = {},
  ): Promise<WynikOtwarcia | null> {
    const z = this.zaleznosci;
    if (!z || typeof requestedPath !== 'string' || !requestedPath.trim()) return null;
    let plik: Awaited<ReturnType<DatabaseService['findArchiwumPlik']>>;
    try {
      const klucze = [kluczSciezki(requestedPath)];
      const root = z.statementsFolder();
      const rel = root ? wzglednaWFolderze(root, requestedPath) : null;
      if (rel) klucze.push(kluczSkanu(rel));
      plik = await z.database.findArchiwumPlik(klucze);
    } catch (error: unknown) {
      const message = wiadomosc(error);
      if (!brakSql(message)) log.warn(`[ARCHIWUM] cloud copy not looked up: ${message}`);
      return null;
    }
    // Rows are shared data any account can write: a name that is a program, or
    // an object that is not ours, is not opened.
    if (!plik || !ARCHIWUM_OBIEKT.test(plik.obiekt) || !/^[0-9a-f]{64}$/.test(plik.sha256)) return null;
    const nazwa = safeFileName(plik.nazwa, 'plik');
    if (isExecutableName(nazwa)) {
      log.warn(`[ARCHIWUM] refused to open a cloud file named as a program: ${nazwa.slice(0, 120)}`);
      return null;
    }
    const klucz = `${plik.id}:${doPobranych}`;
    const wTrakcie = this.pobierania.get(klucz);
    if (wTrakcie) return wTrakcie;
    const pobranie = this.pobierz(plik, nazwa, sink, doPobranych).finally(() => this.pobierania.delete(klucz));
    this.pobierania.set(klucz, pobranie);
    return pobranie;
  }

  private async pobierz(
    plik: ArchiwumPlik,
    nazwa: string,
    sink: (zdarzenie: ArchiwumPobieranieZdarzenie) => void,
    doPobranych = false,
  ): Promise<WynikOtwarcia> {
    if (doPobranych) {
      const juz = await znajdzWPobranych(app.getPath('downloads'), nazwa, plik.sha256);
      if (juz) return { sciezka: juz };
    }
    const id = randomUUID();
    let pobrane = 0;
    let razem = plik.rozmiar;
    const wyslij = (etap: ArchiwumPobieranieZdarzenie['etap'], extra: Partial<ArchiwumPobieranieZdarzenie> = {}) => {
      try {
        sink({ id, etap, nazwa, doPobranych, pobrane, razem, ...extra });
      } catch {
        // The window is gone: the download goes on, the file still opens.
      }
    };
    wyslij('start');
    const polaczenie = await this.polaczenie();
    if (!polaczenie) {
      wyslij('blad', { przejsciowy: true, blad: 'no session' });
      return { zgloszone: 'blad' };
    }
    // A folder of its own per download: an earlier copy may be open in an editor (locked on Windows).
    const cel = path.join(this.tempRoot(), `${plik.id}-${Date.now().toString(36)}`, nazwa);
    let ostatni = 0;
    const zlecenie = archiwumWatek.pobierz(
      { polaczenie, obiekt: plik.obiekt, gzip: plik.gzip, sha256: plik.sha256, rozmiar: plik.rozmiar, cel },
      (p, r) => {
        pobrane = p;
        razem = r || razem;
        const teraz = Date.now();
        if (teraz - ostatni < POSTEP_CO_MS) return;
        ostatni = teraz;
        wyslij('postep');
      },
    );
    this.anulowania.set(id, zlecenie.anuluj);
    try {
      const wynik = await zlecenie.wynik;
      if (wynik.wynik === 'ok') {
        let sciezka = wynik.sciezka;
        let tymczasowa = false;
        if (doPobranych) {
          // Only whole, checked files reach Downloads: the download itself runs in the temp folder.
          try {
            sciezka = await zapiszWPobranych(wynik.sciezka, app.getPath('downloads'), nazwa);
          } catch (error: unknown) {
            // The file is here all the same: the temporary copy opens, and the person is told.
            log.warn(`[ARCHIWUM] cloud copy not saved in Downloads: ${wiadomosc(error)}`);
            tymczasowa = true;
          }
          if (!tymczasowa) await this.usunKopie(wynik.sciezka);
        }
        wyslij('gotowe', { pobrane: razem, nazwa: path.basename(sciezka), tymczasowa });
        log.info(`[ARCHIWUM] downloaded from the cloud: ${nazwa}`);
        return { sciezka };
      }
      if (wynik.wynik === 'anulowane') {
        wyslij('anulowane');
        return { zgloszone: 'anulowane' };
      }
      log.warn(`[ARCHIWUM] cloud copy not downloaded (HTTP ${wynik.status}): ${wynik.message}`);
      wyslij('blad', { przejsciowy: wynik.siec || isServerUnreachable(wynik.message), blad: wynik.message });
      return { zgloszone: 'blad' };
    } finally {
      this.anulowania.delete(id);
    }
  }

  /**
   * A file's cloud copy downloaded quietly, for the app's own reading — the
   * Pulpit fills in what a statement says about itself (period, balances) when
   * the computer has no such file. Nothing is shown; null when there is no copy
   * or it could not be downloaded. `klucze` as the rows are keyed
   * (`kluczSciezki` of a path, `kluczSkanu` of a scanned file). The caller reads
   * the copy, then removes it with `usunKopie`.
   */
  async kopiaDoOdczytu(klucze: string[]): Promise<{ sciezka: string; nazwa: string } | null> {
    const z = this.zaleznosci;
    if (!z) return null;
    let plik: Awaited<ReturnType<DatabaseService['findArchiwumPlik']>>;
    try {
      plik = await z.database.findArchiwumPlik(klucze);
    } catch (error: unknown) {
      const message = wiadomosc(error);
      if (!brakSql(message)) log.warn(`[ARCHIWUM] cloud copy not looked up: ${message}`);
      return null;
    }
    if (!plik || !ARCHIWUM_OBIEKT.test(plik.obiekt) || !/^[0-9a-f]{64}$/.test(plik.sha256)) return null;
    const nazwa = safeFileName(plik.nazwa, 'plik');
    if (isExecutableName(nazwa)) return null;
    const wynik = await this.pobierz(plik, nazwa, () => {});
    return 'sciezka' in wynik ? { sciezka: wynik.sciezka, nazwa: plik.nazwa } : null;
  }

  /** A copy from `kopiaDoOdczytu`, with the folder made for it. Never throws. */
  async usunKopie(sciezka: string): Promise<void> {
    const folder = path.dirname(sciezka);
    if (path.dirname(folder) !== this.tempRoot()) return;
    await fs.promises.rm(folder, { recursive: true, force: true }).catch(() => {});
  }

  /** The person closed the download window. */
  anulujPobieranie(id: string): void {
    this.anulowania.get(id)?.();
  }

  private tempRoot(): string {
    return path.join(app.getPath('temp'), 'FileFunky-chmura');
  }

  /** Cloud files read days ago are not needed any more. */
  private sprzatnijTemp(): void {
    void (async () => {
      try {
        const root = this.tempRoot();
        const entries = await fs.promises.readdir(root, { withFileTypes: true }).catch(() => []);
        const granica = Date.now() - TEMP_DNI * 24 * 60 * 60 * 1000;
        for (const e of entries) {
          if (!e.isDirectory()) continue;
          const dir = path.join(root, e.name);
          const stat = await fs.promises.stat(dir).catch(() => null);
          if (stat && stat.mtimeMs < granica) await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
        }
      } catch {
        // A temp folder left behind is no harm.
      }
    })();
  }

  /** What Settings shows. Never throws: what cannot be read is null. */
  async stan(): Promise<ArchiwumStan> {
    const z = this.zaleznosci;
    const konfig = z ? await this.konfiguracja().catch(() => null) : null;
    const progi = konfig?.progi ?? progiZ();
    const stan: ArchiwumStan = {
      wstrzymane: this.wstrzymane,
      zajete: null,
      archiwum: null,
      plikow: null,
      najstarszyWpis: null,
      limit: progi.limit,
      progPorzadkow: progi.porzadki,
      progDocelowy: progi.docelowy,
      kolejka: this.kolejka.length,
      ostatniePorzadki: this.store.get('ostatniePorzadki') ?? null,
    };
    if (!z) return stan;
    if (konfig && !konfig.wlaczone) stan.wstrzymane = 'wylaczone';
    try {
      const { zajete, archiwum } = await this.zmierz();
      const podsumowanie = await z.database.getArchiwumPodsumowanie();
      // The SQL has been run since the last round: no need to wait out the hour.
      if (this.wstrzymane === 'brak-sql') {
        this.wstrzymane = null;
        this.wstrzymaneDo = 0;
        this.zaplanuj(1000);
      }
      return {
        ...stan,
        wstrzymane: this.wstrzymane ?? (stan.wstrzymane === 'wylaczone' ? 'wylaczone' : null),
        zajete,
        archiwum,
        plikow: podsumowanie.plikow,
        najstarszyWpis: podsumowanie.najstarszyWpis,
      };
    } catch (error: unknown) {
      if (brakSql(wiadomosc(error))) stan.wstrzymane = 'brak-sql';
      return stan;
    }
  }
}

export const archiwum = new Archiwum();
