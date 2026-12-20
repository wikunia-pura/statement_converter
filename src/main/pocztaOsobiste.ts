/**
 * A person's own mailboxes, as THIS computer has them.
 *
 * The list is a machine-local setting (like the SMTP account): host, port, login
 * and the password sealed with the operating system's secret storage. Nothing of
 * it goes to the cloud — only the mailbox's watermark and status do (`poczta_skrzynki`,
 * visible to the owner alone) — so each of a person's computers has the mailboxes
 * added once, and a computer used by two people keeps each one's list apart.
 *
 * A mailbox's identity (`os:<owner>:<login@host>`) is fixed when it is added: the
 * login and host cannot be edited afterwards, because the mails and the watermark
 * hang on that key. Another account means removing this one and adding the other.
 */
import { randomUUID } from 'crypto';
import type DatabaseService from './database';
import { nazwaSkrzynki, type SkrzynkaOsobistaLokalna } from './poczta/skaner';
import { openSecret, sealSecret } from './secretStorage';
import { kluczSkrzynkiOsobistej, type PocztaSkrzynkaOsobistaInput } from '../shared/poczta';
import type { ImapKonfig } from './poczta/imapPraca';

const USTAWIENIE = 'pocztaOsobiste';
const HOST_DOMYSLNY = 'poczta.home.pl';
const PORT_DOMYSLNY = 993;
const NAZWA_MAX = 40;

interface Zapisane {
  id: string;
  wlasciciel: string;
  nazwa: string;
  host: string;
  port: number;
  user: string;
  /** Sealed password. */
  pass: string;
  wlaczona: boolean;
}

function czytaj(database: DatabaseService): Zapisane[] {
  const raw = database.getSetting(USTAWIENIE) as unknown;
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const lista = JSON.parse(raw) as unknown;
    if (!Array.isArray(lista)) return [];
    return lista.filter(
      (z): z is Zapisane =>
        !!z && typeof z === 'object' && typeof z.id === 'string' && typeof z.wlasciciel === 'string' && typeof z.user === 'string',
    );
  } catch {
    return [];
  }
}

function zapisz(database: DatabaseService, lista: Zapisane[]): void {
  database.setSetting(USTAWIENIE, JSON.stringify(lista));
}

function porzadnyPort(port: unknown): number {
  const n = Number(port);
  return Number.isInteger(n) && n > 0 && n < 65536 ? n : PORT_DOMYSLNY;
}

function naLokalna(database: DatabaseService, z: Zapisane): SkrzynkaOsobistaLokalna & { host: string; port: number; kluczHasla: boolean } {
  const adres = nazwaSkrzynki(z.user, z.host);
  const haslo = openSecret(z.pass, (sealed) => {
    const lista = czytaj(database).map((x) => (x.id === z.id ? { ...x, pass: sealed } : x));
    zapisz(database, lista);
  });
  const konfig: ImapKonfig = { host: z.host, port: z.port, secure: z.port !== 143, user: z.user, pass: haslo ?? '' };
  return {
    klucz: kluczSkrzynkiOsobistej(z.wlasciciel, adres),
    nazwa: z.nazwa,
    adres,
    wlaczona: z.wlaczona && konfig.pass !== '',
    konfig,
    host: z.host,
    port: z.port,
    kluczHasla: konfig.pass !== '',
  };
}

/** The signed-in person's mailboxes saved on this computer. */
export function skrzynkiOsobisteLokalnie(
  database: DatabaseService,
  wlasciciel: string,
): Array<SkrzynkaOsobistaLokalna & { id: string; host: string; port: number; kluczHasla: boolean; wlaczonaWUstawieniach: boolean }> {
  const kto = wlasciciel.trim().toLowerCase();
  return czytaj(database)
    .filter((z) => z.wlasciciel.trim().toLowerCase() === kto)
    .map((z) => ({ ...naLokalna(database, z), id: z.id, wlaczonaWUstawieniach: z.wlaczona }));
}

export type WynikZapisuSkrzynki = { ok: true; klucz: string } | { ok: false; blad: 'dane' | 'duplikat' | 'brak' };

/** Adds an account or edits one (the login and host of a saved one stay). */
export function zapiszSkrzynkeOsobista(
  database: DatabaseService,
  wlasciciel: string,
  input: PocztaSkrzynkaOsobistaInput,
): WynikZapisuSkrzynki {
  const kto = wlasciciel.trim().toLowerCase();
  if (!kto) return { ok: false, blad: 'dane' };
  const nazwa = String(input.nazwa ?? '').trim().slice(0, NAZWA_MAX);
  const lista = czytaj(database);
  const istniejaca = input.id ? lista.find((z) => z.id === input.id && z.wlasciciel.trim().toLowerCase() === kto) : undefined;
  if (input.id && !istniejaca) return { ok: false, blad: 'brak' };

  const user = istniejaca ? istniejaca.user : String(input.user ?? '').trim();
  const host = istniejaca ? istniejaca.host : String(input.host ?? '').trim() || HOST_DOMYSLNY;
  const haslo = String(input.pass ?? '');
  if (!nazwa || !user || (!istniejaca && !haslo)) return { ok: false, blad: 'dane' };

  const adres = nazwaSkrzynki(user, host);
  const klucz = kluczSkrzynkiOsobistej(kto, adres);
  if (!istniejaca && lista.some((z) => z.wlasciciel.trim().toLowerCase() === kto && kluczSkrzynkiOsobistej(kto, nazwaSkrzynki(z.user, z.host)) === klucz)) {
    return { ok: false, blad: 'duplikat' };
  }

  const rekord: Zapisane = {
    id: istniejaca?.id ?? randomUUID(),
    wlasciciel: kto,
    nazwa,
    host,
    port: porzadnyPort(input.port),
    user,
    pass: haslo ? sealSecret(haslo) : (istniejaca?.pass ?? ''),
    wlaczona: input.wlaczona === true,
  };
  zapisz(database, istniejaca ? lista.map((z) => (z.id === rekord.id ? rekord : z)) : [...lista, rekord]);
  return { ok: true, klucz };
}

/** Takes an account off this computer; returns its key (or null when there was none). */
export function usunSkrzynkeOsobistaLokalnie(database: DatabaseService, wlasciciel: string, id: string): string | null {
  const kto = wlasciciel.trim().toLowerCase();
  const lista = czytaj(database);
  const cel = lista.find((z) => z.id === id && z.wlasciciel.trim().toLowerCase() === kto);
  if (!cel) return null;
  zapisz(database, lista.filter((z) => z !== cel));
  return kluczSkrzynkiOsobistej(kto, nazwaSkrzynki(cel.user, cel.host));
}

/** The connection of a saved account (for the "test" and the mail originals), or null. */
export function konfigSkrzynkiOsobistej(database: DatabaseService, wlasciciel: string, klucz: string): ImapKonfig | null {
  const konto = skrzynkiOsobisteLokalnie(database, wlasciciel).find((k) => k.klucz === klucz);
  return konto && konto.kluczHasla ? konto.konfig : null;
}
