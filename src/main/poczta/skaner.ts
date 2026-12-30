/**
 * The mailbox scanner: what this computer does about the team's one mailbox.
 *
 * Every install may scan, but only one at a time does: a lease in the cloud
 * (`poczta_skan`, taken by an RPC that uses the server's clock) says whose turn
 * it is, and the unique `message_id` of a stored mail is the safety net behind
 * it. The lease is short and renewed while a long catch-up runs, so a computer
 * that is switched off mid-scan frees the mailbox within minutes.
 *
 * Nights are not a special case: nobody scans while every computer is off, and
 * the first computer to start in the morning (the first scan comes seconds after
 * the app starts, and again after the machine wakes) reads everything since the
 * watermark — the UID of the last mail stored — in batches, showing progress.
 *
 * A person's own mailboxes (home.pl accounts of their own, any number of them)
 * are scanned the same way, by their owner's computers only — and since a person
 * may have the same mailbox on more than one computer, each mailbox has a lease of
 * its own (`poczta_skrzynki`, visible to the owner only) so those computers take
 * turns exactly like the team's do; the unique (mailbox, `message_id`) is still the
 * safety net. The watermark lives in that row too, so the owner's second computer
 * carries on where the first stopped. Their mails are private to the owner until
 * the owner moves one to the shared view.
 *
 * A mail is stored BEFORE the AI sees it, so a failed or missing analysis never
 * loses a mail; the analysis is retried on later scans. The mailbox itself is
 * only ever read.
 */
import { randomUUID } from 'crypto';
import logger from '../../shared/logger';
import { AppError } from '../../shared/app-errors';
import { personName } from '../../shared/app-users';
import type { AppUser, Adres } from '../../shared/types';
import {
  POCZTA_DZIERZAWA_S,
  POCZTA_PARTIA,
  POCZTA_SKANY_NA_PRZEBIEG,
  POCZTA_WSPOLNA,
  pdfDoOdczytu,
  czyOsobista,
  odKiedyPierwszySkan,
  powodBrakuSkanu,
  stanDzierzawy,
  type PocztaAiKarta,
  type PocztaHistoriaNadawcy,
  type PocztaNowaWiadomosc,
  type PocztaPolaczenie,
  type PocztaSkanStan,
  type PocztaSkrzynkaStan,
  type PocztaSkanWynik,
  type PocztaWiadomosc,
  type PocztaWiadomoscSzczegoly,
  type PocztaZalacznik,
} from '../../shared/poczta';
import type { ImapBlad, ImapKonfig, WynikSkanu, ZadanieSkanu } from './imapPraca';
import type { KontekstAi, OpcjeAnalizy } from './pocztaAi';

/** How many mails one scan hands to the AI at most (the rest wait for the next scan). */
const ANALIZ_NA_SKAN = 25;
/** After this many failures in a row the analysis stops for this scan (key, network, quota). */
const ANALIZ_MAX_BLEDOW_Z_RZEDU = 3;
/** The retention clean-up runs about once a day. */
const PORZADKI_CO_MS = 20 * 3600 * 1000;
/** Time in ms between the start of the app and the first scan. */
const PIERWSZY_SKAN_MS = 10_000;
const PO_WZNOWIENIU_MS = 15_000;
/** Cap on batches in one scan: a safety against a loop that never ends. */
const MAX_PARTII = 500;

/** The part of the data layer the scanner needs — a seam for tests. */
export interface SkanerBaza {
  getPocztaSkan(): Promise<PocztaSkanStan>;
  przejmijSkanPoczty(klucz: string, osoba: string, komputer: string, sekundy: number): Promise<boolean>;
  zwolnijSkanPoczty(klucz: string): Promise<void>;
  zapiszSkanPoczty(patch: Partial<Record<keyof PocztaSkanStan, unknown>>): Promise<void>;
  addPocztaWiadomosc(m: PocztaNowaWiadomosc): Promise<PocztaWiadomosc | null>;
  getPocztaDoAnalizy(limit: number, skrzynkaKlucz?: string): Promise<PocztaWiadomoscSzczegoly[]>;
  /** The shared mailbox's finished card of the same mail, if any (see `kartaZWspolnej`). */
  getPocztaKartaWspolna?(messageId: string): Promise<{ ai: PocztaAiKarta; aiModel: string | null } | null>;
  getPocztaWatek(watekId: string, przedId?: number, skrzynkaKlucz?: string): Promise<PocztaWiadomoscSzczegoly[]>;
  przejmijSkrzynkeOsobista(skrzynka: string, klucz: string, komputer: string, sekundy: number): Promise<boolean>;
  zwolnijSkrzynkeOsobista(skrzynka: string, klucz: string): Promise<void>;
  zapewnijPocztaSkrzynkeOsobista(klucz: string, wlasciciel: string, adres: string, nazwa: string): Promise<void>;
  getPocztaSkrzynkaOsobista(klucz: string): Promise<PocztaSkrzynkaStan | null>;
  zapiszPocztaSkrzynkeOsobista(klucz: string, patch: Partial<Record<keyof PocztaSkanStan, unknown>>): Promise<void>;
  setPocztaAnaliza(
    id: number,
    karta: PocztaAiKarta,
    model: string,
    adresNazwa: string | null,
    adresPoprzedniejAi?: number | null,
  ): Promise<void>;
  /** What the office did with this sender's earlier mails (any = a known sender, never spam). */
  getPocztaHistoriaNadawcy?(odEmail: string, pozaId: number): Promise<PocztaHistoriaNadawcy[]>;
  setPocztaAnalizaBlad(id: number, message: string): Promise<void>;
  usunTrescStarejPoczty(): Promise<number>;
  /** Deletes for good what has waited out its days in the bin. */
  oproznijStaryKosz?(): Promise<number>;
  getAppUsers(): Promise<AppUser[]>;
  getAllAdresy(): Promise<Adres[]>;
  /** Open mails of the shared mailbox per person (assigned + proposed by the AI, still new). */
  getPocztaObciazenie?(): Promise<Record<string, number>>;
}

/** A personal mailbox of the signed-in person as THIS computer has it (the password never leaves the machine). */
export interface SkrzynkaOsobistaLokalna {
  klucz: string;
  nazwa: string;
  adres: string;
  wlaczona: boolean;
  konfig: ImapKonfig;
}

export interface SkanerZaleznosci {
  baza: SkanerBaza;
  skanujSkrzynke(zadanie: ZadanieSkanu): Promise<WynikSkanu | ImapBlad>;
  analizuj(
    w: PocztaWiadomoscSzczegoly,
    watek: PocztaWiadomoscSzczegoly[],
    kontekst: KontekstAi,
    apiKey: string,
    model: string,
    opcje?: OpcjeAnalizy,
  ): Promise<PocztaAiKarta>;
  /** The first pages of a mail's scanned PDF, fetched from its mailbox; null when it cannot be had. */
  skanPdf?(w: PocztaWiadomoscSzczegoly, zalacznik: PocztaZalacznik): Promise<Buffer | null>;
  /** Host, port and account of THIS computer, plus whether the scanner is switched on. */
  polaczenie(): { wlaczone: boolean; konfig: ImapKonfig | null; wlasneAdresy: string[] };
  /** The personal mailboxes this computer has for the given person. */
  skrzynkiOsobiste(email: string): SkrzynkaOsobistaLokalna[];
  /** The signed-in person's mailbox, or null when nobody is signed in. */
  email(): Promise<string | null>;
  komputer: string;
  apiKey(): string | null;
  model(): string;
  teraz(): Date;
  /** Told about mails stored by this scan (a badge, a refresh of the view). */
  naZmiane(nowe: PocztaWiadomosc[]): void;
  /** Whether an error is only the network being away (a quiet note, not an error). */
  czyBrakSieci(message: string): boolean;
}

/**
 * The card of a mail in a person's own mailbox that the shared mailbox has too
 * (the person was in CC): the shared card, with the verdict for the shared view
 * set to "no" — the mail is there already, moving it would show it twice. The
 * person proposed there is dropped: it may be the shared queue's even-load pick,
 * and a person's own mailbox has its owner.
 */
export function kartaZWspolnej(ai: PocztaAiKarta): PocztaAiKarta {
  return { ...ai, proponowanyEmail: null, dlaZespolu: false, dlaZespoluPowod: 'Ten mail jest już we wspólnej skrzynce.' };
}

/** `user@host`: the identity the cloud watermark belongs to. A login that is an address already is one. */
export function nazwaSkrzynki(user: string, host: string): string {
  const u = user.trim().toLowerCase();
  return u.includes('@') ? u : `${u}@${host.trim().toLowerCase()}`;
}

/**
 * Persons and communities as the AI gets them. A person marked "takes no mail"
 * (Ustawienia → Użytkownicy) is never proposed, nor the fallback of the load
 * balancing — someone who only builds the app, say.
 */
export function kontekstAiZDanych(users: AppUser[], adresy: Adres[]): KontekstAi {
  return {
    osoby: users
      .filter((u) => u.email && u.pocztaWylaczona !== true)
      .map((u) => ({ email: u.email, imie: personName(u) ?? '', zakres: (u.zakres ?? '').trim() })),
    adresy: adresy
      .filter((a) => typeof a.id === 'number')
      .map((a) => ({
        id: a.id as number,
        nazwa: (a.nazwa ?? '').trim() || `#${a.id}`,
        zarzadEmaile: (a.zarzad ?? []).map((z) => (z.email ?? '').trim()).filter(Boolean),
        alternatywneNazwy: (a.alternativeNames ?? []).map((n) => n.trim()).filter(Boolean),
        konta: a.accountNumbers ?? [],
      })),
  };
}

export class PocztaSkaner {
  private readonly klucz = randomUUID();
  private trwa = false;
  private timer: NodeJS.Timeout | null = null;
  private pierwszy: NodeJS.Timeout | null = null;

  constructor(private readonly d: SkanerZaleznosci) {}

  /** Starts the periodic scan: once soon after start, then every `intervalMs`. */
  start(intervalMs: number): void {
    this.stop();
    this.pierwszy = setTimeout(() => void this.wTle(), PIERWSZY_SKAN_MS);
    this.timer = setInterval(() => void this.wTle(), intervalMs);
  }

  stop(): void {
    if (this.pierwszy) clearTimeout(this.pierwszy);
    if (this.timer) clearInterval(this.timer);
    this.pierwszy = null;
    this.timer = null;
  }

  /** The machine woke up: the night's backlog is read now, not at the next tick. */
  poWznowieniu(): void {
    setTimeout(() => void this.wTle(), PO_WZNOWIENIU_MS);
  }

  /** The id of this app instance's lease (for the "this computer scans" check). */
  get kluczDzierzawy(): string {
    return this.klucz;
  }

  private async wTle(): Promise<void> {
    try {
      await this.skanujTeraz();
    } catch (error) {
      logger.warn(`[POCZTA] background scan failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** When the clean-up of the person's own mails last ran in this process (ms). */
  private osobistePorzadkiAt = 0;

  /** Whether a scan runs in this process right now. */
  get skanuje(): boolean {
    return this.trwa;
  }

  /**
   * One scan: the shared mailbox first, then the signed-in person's own mailboxes.
   * With `klucz` only that personal mailbox is read ("check now" on its tab).
   */
  async skanujTeraz(klucz?: string): Promise<PocztaSkanWynik> {
    if (this.trwa) return { wynik: 'zajety', nowe: 0 };
    this.trwa = true;
    try {
      const osoba = await this.d.email();
      if (!osoba) return { wynik: 'wylaczony', nowe: 0 };
      if (klucz) {
        const konto = this.d.skrzynkiOsobiste(osoba).find((k) => k.klucz === klucz);
        return konto ? await this.skanujOsobista(osoba, konto) : { wynik: 'nieskonfigurowany', nowe: 0 };
      }
      const wspolna = await this.przebieg(osoba);
      let nowe = wspolna.nowe;
      let skanowane = 0;
      let blad: string | undefined;
      for (const konto of this.d.skrzynkiOsobiste(osoba)) {
        if (!konto.wlaczona) continue;
        const wynik = await this.skanujOsobista(osoba, konto);
        if (wynik.wynik === 'zeskanowano') skanowane++;
        else if (wynik.wynik === 'blad') blad ??= wynik.komunikat;
        nowe += wynik.nowe;
      }
      if (skanowane === 0 && !blad) return wspolna;
      // The shared mailbox being off, taken or somebody else's does not make a scan of the person's own mailboxes "nothing".
      const wynik = wspolna.wynik === 'blad' || wspolna.wynik === 'zeskanowano' ? wspolna.wynik : skanowane > 0 ? 'zeskanowano' : 'blad';
      return { wynik, nowe, komunikat: wspolna.komunikat ?? blad };
    } finally {
      this.trwa = false;
    }
  }

  /**
   * Reads one mailbox from its watermark in batches and stores what it finds.
   * `zapisz` moves the watermark of THAT mailbox; `odnow` (the shared one only)
   * keeps the lease alive and says false when it was lost.
   */
  private async czytajPartie(o: {
    konfig: ImapKonfig;
    uidvalidity: number | null;
    ostatniUid: number | null;
    wlasneAdresy: string[];
    zapisz: (patch: Partial<Record<keyof PocztaSkanStan, unknown>>) => Promise<void>;
    oznacz: (m: PocztaNowaWiadomosc) => PocztaNowaWiadomosc;
    odnow?: () => Promise<boolean>;
    zapisane: PocztaWiadomosc[];
  }): Promise<{ ok: true } | { ok: false; imap: ImapBlad } | { ok: false; utracona: true }> {
    const d = this.d;
    let { uidvalidity, ostatniUid } = o;
    let zrobione = 0;
    let razem = 0;
    for (let partia = 0; partia < MAX_PARTII; partia++) {
      const wynik = await d.skanujSkrzynke({
        konfig: o.konfig,
        uidvalidityZnane: uidvalidity,
        ostatniUid,
        odDaty: odKiedyPierwszySkan(d.teraz()).toISOString(),
        limit: POCZTA_PARTIA,
        wlasneAdresy: o.wlasneAdresy,
      });
      if (!wynik.ok) return { ok: false, imap: wynik };

      for (const m of wynik.wiadomosci) {
        // A mail stored by another computer (or an earlier, interrupted scan) comes back as null: not stored twice.
        const dodana = await d.baza.addPocztaWiadomosc(o.oznacz(m));
        if (dodana) o.zapisane.push(dodana);
      }
      zrobione += wynik.wiadomosci.length;
      razem = Math.max(razem, zrobione + wynik.pozostalo);
      uidvalidity = wynik.uidvalidity;
      if (wynik.ostatniUid != null) ostatniUid = wynik.ostatniUid;
      // The watermark moves only after the batch is stored, so an interruption re-reads at most one batch.
      await o.zapisz({
        uidvalidity,
        ostatniUid,
        postepZrobione: wynik.pozostalo > 0 ? zrobione : 0,
        postepRazem: wynik.pozostalo > 0 ? razem : 0,
      });
      if (wynik.pozostalo <= 0) break;
      // A long catch-up keeps the lease for as long as it works.
      if (o.odnow && !(await o.odnow())) return { ok: false, utracona: true };
    }
    return { ok: true };
  }

  private async przebieg(osoba: string): Promise<PocztaSkanWynik> {
    const d = this.d;
    const pol = d.polaczenie();
    let skan: PocztaSkanStan;
    try {
      skan = await d.baza.getPocztaSkan();
    } catch (error) {
      return this.blad(error, false);
    }
    const skrzynka = pol.konfig ? nazwaSkrzynki(pol.konfig.user, pol.konfig.host) : '';
    const powod = powodBrakuSkanu({
      wlaczone: pol.wlaczone,
      skonfigurowane: pol.konfig !== null,
      skrzynkaLokalna: skrzynka,
      skrzynkaZespolu: skan.skrzynka,
    });
    if (powod === 'wylaczone') return { wynik: 'wylaczony', nowe: 0 };
    if (powod === 'nieskonfigurowane') return { wynik: 'nieskonfigurowany', nowe: 0 };
    if (powod === 'inna-skrzynka') return { wynik: 'inna-skrzynka', nowe: 0 };
    const konfig = pol.konfig as ImapKonfig;

    if (stanDzierzawy(skan, this.klucz, d.teraz().getTime()) === 'cudza') return { wynik: 'zajety', nowe: 0 };
    let przejeta: boolean;
    try {
      przejeta = await d.baza.przejmijSkanPoczty(this.klucz, osoba, d.komputer, POCZTA_DZIERZAWA_S);
    } catch (error) {
      return this.blad(error, false);
    }
    if (!przejeta) return { wynik: 'zajety', nowe: 0 };

    const zapisane: PocztaWiadomosc[] = [];
    try {
      if (!skan.skrzynka) await d.baza.zapiszSkanPoczty({ skrzynka });

      const wynik = await this.czytajPartie({
        konfig,
        uidvalidity: skan.uidvalidity,
        ostatniUid: skan.ostatniUid,
        wlasneAdresy: pol.wlasneAdresy,
        zapisz: (patch) => d.baza.zapiszSkanPoczty(patch),
        oznacz: (m) => m,
        odnow: () => d.baza.przejmijSkanPoczty(this.klucz, osoba, d.komputer, POCZTA_DZIERZAWA_S),
        zapisane,
      });
      if (!wynik.ok && 'imap' in wynik) return await this.bladImap(wynik.imap);
      if (!wynik.ok) return { wynik: 'zajety', nowe: zapisane.length };

      if (zapisane.length > 0) d.naZmiane(zapisane);
      await this.analizujOczekujace(osoba);
      await this.porzadki(skan);
      await d.baza.zapiszSkanPoczty({
        ostatniSkanAt: d.teraz().toISOString(),
        ostatniSkanOsoba: osoba,
        ostatniSkanKomputer: d.komputer,
        ostatniBlad: null,
        ostatniBladAt: null,
      });
      return { wynik: 'zeskanowano', nowe: zapisane.length };
    } catch (error) {
      if (zapisane.length > 0) d.naZmiane(zapisane);
      return this.blad(error, true, zapisane.length);
    } finally {
      await d.baza.zwolnijSkanPoczty(this.klucz).catch((error) => {
        logger.warn(`[POCZTA] releasing the lease failed: ${error instanceof Error ? error.message : String(error)}`);
      });
    }
  }

  /**
   * One personal mailbox: the owner's computers only, one at a time (a lease of the
   * mailbox's own); its watermark and status are kept on its own cloud row.
   */
  private async skanujOsobista(osoba: string, konto: SkrzynkaOsobistaLokalna): Promise<PocztaSkanWynik> {
    const d = this.d;
    const zapisane: PocztaWiadomosc[] = [];
    let przejeta = false;
    const zapiszBlad = async (message: string): Promise<void> => {
      try {
        await d.baza.zapiszPocztaSkrzynkeOsobista(konto.klucz, {
          ostatniBlad: message.slice(0, 500),
          ostatniBladAt: d.teraz().toISOString(),
        });
      } catch (error) {
        logger.warn(`[POCZTA] could not record the error of a personal mailbox: ${error instanceof Error ? error.message : String(error)}`);
      }
    };
    try {
      await d.baza.zapewnijPocztaSkrzynkeOsobista(konto.klucz, osoba, konto.adres, konto.nazwa);
      const stan = await d.baza.getPocztaSkrzynkaOsobista(konto.klucz);
      if (stan && stanDzierzawy(stan, this.klucz, d.teraz().getTime()) === 'cudza') return { wynik: 'zajety', nowe: 0 };
      przejeta = await d.baza.przejmijSkrzynkeOsobista(konto.klucz, this.klucz, d.komputer, POCZTA_DZIERZAWA_S);
      if (!przejeta) return { wynik: 'zajety', nowe: 0 };
      const wynik = await this.czytajPartie({
        konfig: konto.konfig,
        uidvalidity: stan?.uidvalidity ?? null,
        ostatniUid: stan?.ostatniUid ?? null,
        wlasneAdresy: [konto.adres, konto.konfig.user].filter((a) => a.includes('@')),
        zapisz: (patch) => d.baza.zapiszPocztaSkrzynkeOsobista(konto.klucz, patch),
        oznacz: (m) => ({ ...m, skrzynkaKlucz: konto.klucz, skrzynkaNazwa: konto.nazwa, wlascicielEmail: osoba }),
        odnow: () => d.baza.przejmijSkrzynkeOsobista(konto.klucz, this.klucz, d.komputer, POCZTA_DZIERZAWA_S),
        zapisane,
      });
      if (!wynik.ok && 'imap' in wynik) {
        if (wynik.imap.kod === 'siec') {
          logger.info(`[POCZTA] personal mailbox unreachable (quiet): ${wynik.imap.blad}`);
        } else {
          await zapiszBlad(wynik.imap.blad);
        }
        return { wynik: 'blad', nowe: 0, komunikat: wynik.imap.blad };
      }
      // The lease was taken over by another computer of the owner (a very long catch-up): leave the rest to it.
      if (!wynik.ok) {
        if (zapisane.length > 0) d.naZmiane(zapisane);
        przejeta = false;
        return { wynik: 'zajety', nowe: zapisane.length };
      }
      if (zapisane.length > 0) d.naZmiane(zapisane);
      await this.analizujOczekujace(osoba, konto.klucz);
      await this.porzadkiOsobiste();
      await d.baza.zapiszPocztaSkrzynkeOsobista(konto.klucz, {
        ostatniSkanAt: d.teraz().toISOString(),
        ostatniSkanKomputer: d.komputer,
        ostatniBlad: null,
        ostatniBladAt: null,
      });
      return { wynik: 'zeskanowano', nowe: zapisane.length };
    } catch (error) {
      if (zapisane.length > 0) d.naZmiane(zapisane);
      const message = error instanceof Error ? error.message : String(error);
      if (d.czyBrakSieci(message)) {
        logger.info(`[POCZTA] cloud unreachable (quiet): ${message}`);
      } else {
        logger.warn(`[POCZTA] personal mailbox scan failed: ${message}`);
        await zapiszBlad(message);
      }
      return { wynik: 'blad', nowe: zapisane.length, komunikat: message };
    } finally {
      if (przejeta) {
        await d.baza.zwolnijSkrzynkeOsobista(konto.klucz, this.klucz).catch((error) => {
          logger.warn(`[POCZTA] releasing a personal mailbox lease failed: ${error instanceof Error ? error.message : String(error)}`);
        });
      }
    }
  }

  /** The IMAP side failed: a network blip is a quiet note, a login problem or anything else is recorded for the team. */
  private async bladImap(b: ImapBlad): Promise<PocztaSkanWynik> {
    if (b.kod === 'siec') {
      logger.info(`[POCZTA] mailbox unreachable (quiet): ${b.blad}`);
      return { wynik: 'blad', nowe: 0, komunikat: b.blad };
    }
    await this.zapiszBlad(b.blad);
    return { wynik: 'blad', nowe: 0, komunikat: b.blad };
  }

  private async blad(error: unknown, zapisz: boolean, nowe = 0): Promise<PocztaSkanWynik> {
    const message = error instanceof Error ? error.message : String(error);
    if (this.d.czyBrakSieci(message)) {
      logger.info(`[POCZTA] cloud unreachable (quiet): ${message}`);
      return { wynik: 'blad', nowe, komunikat: message };
    }
    logger.warn(`[POCZTA] scan failed: ${message}`);
    if (zapisz) await this.zapiszBlad(message);
    return { wynik: 'blad', nowe, komunikat: message };
  }

  private async zapiszBlad(message: string): Promise<void> {
    try {
      await this.d.baza.zapiszSkanPoczty({ ostatniBlad: message.slice(0, 500), ostatniBladAt: this.d.teraz().toISOString() });
    } catch (error) {
      logger.warn(`[POCZTA] could not record the error: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** The mails that wait for the AI (new ones, and the ones an earlier try missed). */
  async analizujOczekujace(osoba: string, skrzynkaKlucz: string = POCZTA_WSPOLNA): Promise<number> {
    const d = this.d;
    const apiKey = d.apiKey();
    if (!apiKey) return 0;
    const doAnalizy = await d.baza.getPocztaDoAnalizy(ANALIZ_NA_SKAN, skrzynkaKlucz);
    if (doAnalizy.length === 0) return 0;
    const kontekst = kontekstAiZDanych(await d.baza.getAppUsers(), await d.baza.getAllAdresy());
    // A mail its owner moved to the shared mailbox keeps the key of the own one, and its work is shared out too.
    if (doAnalizy.some((w) => !czyOsobista(w))) {
      const zBazy: Record<string, number> = (await d.baza.getPocztaObciazenie?.().catch(() => ({}))) ?? {};
      kontekst.obciazenie = Object.fromEntries(kontekst.osoby.map((o) => [o.email.trim().toLowerCase(), zBazy[o.email.trim().toLowerCase()] ?? 0]));
    }
    const nazwyAdresow = new Map(kontekst.adresy.map((a) => [a.id, a.nazwa]));
    const model = d.model();
    let gotowe = 0;
    let bledyZRzedu = 0;
    let skany = 0;
    for (const w of doAnalizy) {
      try {
        const prywatna = czyOsobista(w);
        // Asked again: the mail's own old proposal does not weigh on the person it named.
        const dotad = !prywatna && w.status === 'nowa' && w.ai?.wymagaDzialania ? w.ai.proponowanyEmail : null;
        if (dotad && kontekst.obciazenie?.[dotad]) kontekst.obciazenie[dotad] -= 1;
        // The same mail already read in the shared mailbox: its card is taken, not paid for again —
        // unless the mail has a card, so a person asks for a new one.
        const wspolna =
          prywatna && w.ai == null && d.baza.getPocztaKartaWspolna
            ? await d.baza.getPocztaKartaWspolna(w.messageId).catch(() => null)
            : null;
        let karta: PocztaAiKarta;
        let zModelu = model;
        if (wspolna) {
          karta = kartaZWspolnej(wspolna.ai);
          zModelu = wspolna.aiModel ?? model;
          logger.info(`[POCZTA-AI] mail ${w.id}: card taken from the shared mailbox`);
        } else {
          const watek = await d.baza.getPocztaWatek(w.watekId, w.id, skrzynkaKlucz);
          const historia = (await d.baza.getPocztaHistoriaNadawcy?.(w.odEmail, w.id).catch(() => [])) ?? [];
          // The mail says next to nothing and its PDF is only a picture: the AI looks at the first pages.
          const pdf = d.skanPdf && skany < POCZTA_SKANY_NA_PRZEBIEG ? pdfDoOdczytu(w) : null;
          if (pdf) skany++;
          const dane = pdf ? await d.skanPdf!(w, pdf).catch(() => null) : null;
          karta = await d.analizuj(w, watek, kontekst, apiKey, model, {
            prywatna,
            historia,
            skanPdf: pdf && dane ? { nazwa: pdf.nazwa, dane } : null,
          });
        }
        // The community the AI itself had filled in may be replaced; one a person chose may not.
        const adresAi = w.ai?.adresId != null && w.ai.adresId === w.adresId ? w.adresId : null;
        const adresNazwa = karta.adresId != null ? (nazwyAdresow.get(karta.adresId) ?? null) : null;
        await d.baza.setPocztaAnaliza(w.id, karta, zModelu, adresNazwa, adresAi);
        // A mail given to somebody weighs on them for the next one of this run.
        if (!prywatna && kontekst.obciazenie && karta.wymagaDzialania && karta.proponowanyEmail) {
          kontekst.obciazenie[karta.proponowanyEmail] = (kontekst.obciazenie[karta.proponowanyEmail] ?? 0) + 1;
        }
        gotowe++;
        bledyZRzedu = 0;
        // Each analysis takes seconds: the lease is renewed so a long queue is not taken over.
        if (gotowe % 5 === 0) {
          const nadalMoja =
            skrzynkaKlucz === POCZTA_WSPOLNA
              ? await d.baza.przejmijSkanPoczty(this.klucz, osoba, d.komputer, POCZTA_DZIERZAWA_S)
              : await d.baza.przejmijSkrzynkeOsobista(skrzynkaKlucz, this.klucz, d.komputer, POCZTA_DZIERZAWA_S);
          // Another computer took the lease over: leave the rest to it, or both pay for the same calls.
          if (!nadalMoja) break;
        }
      } catch (error) {
        const message = error instanceof AppError ? error.code : error instanceof Error ? error.message : String(error);
        logger.warn(`[POCZTA-AI] mail ${w.id} not analysed: ${message}`);
        await d.baza.setPocztaAnalizaBlad(w.id, message).catch(() => undefined);
        if (++bledyZRzedu >= ANALIZ_MAX_BLEDOW_Z_RZEDU) break;
      }
    }
    return gotowe;
  }

  /** Once a day: the bodies of mails closed long ago are dropped, and the old mails in the bin deleted. */
  private async porzadki(skan: PocztaSkanStan): Promise<void> {
    const ostatnie = skan.porzadkiAt ? Date.parse(skan.porzadkiAt) : 0;
    if (this.d.teraz().getTime() - ostatnie < PORZADKI_CO_MS) return;
    const usuniete = await this.d.baza.usunTrescStarejPoczty();
    const zKosza = (await this.d.baza.oproznijStaryKosz?.()) ?? 0;
    if (zKosza > 0) logger.info(`[POCZTA] emptied the bin of ${zKosza} old mails`);
    await this.d.baza.zapiszSkanPoczty({ porzadkiAt: this.d.teraz().toISOString() });
    if (usuniete > 0) logger.info(`[POCZTA] dropped the text of ${usuniete} old closed mails`);
  }

  /**
   * The person's own closed mails are only visible to that person (row-level
   * security), so the shared scan's clean-up cannot reach them: it runs here too,
   * as the signed-in person, at most once per `PORZADKI_CO_MS` in this process.
   */
  private async porzadkiOsobiste(): Promise<void> {
    const teraz = this.d.teraz().getTime();
    if (teraz - this.osobistePorzadkiAt < PORZADKI_CO_MS) return;
    this.osobistePorzadkiAt = teraz;
    try {
      await this.d.baza.usunTrescStarejPoczty();
      await this.d.baza.oproznijStaryKosz?.();
    } catch (error) {
      logger.warn(`[POCZTA] clean-up of the own mails failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** What the view needs to know about THIS computer's side. */
  stanPolaczenia(skan: PocztaSkanStan | null): PocztaPolaczenie {
    const pol = this.d.polaczenie();
    const skrzynka = pol.konfig ? nazwaSkrzynki(pol.konfig.user, pol.konfig.host) : '';
    const powod = powodBrakuSkanu({
      wlaczone: true,
      skonfigurowane: pol.konfig !== null,
      skrzynkaLokalna: skrzynka,
      skrzynkaZespolu: skan?.skrzynka ?? null,
    });
    return {
      skonfigurowane: pol.konfig !== null,
      wlaczone: pol.wlaczone,
      host: pol.konfig?.host ?? '',
      port: pol.konfig?.port ?? 993,
      skrzynka,
      innaSkrzynka: powod === 'inna-skrzynka',
      skanuje: this.trwa || (skan ? stanDzierzawy(skan, this.klucz, this.d.teraz().getTime()) === 'moja' : false),
    };
  }
}
