/**
 * The heavy half of the cloud copies (main/archiwum.ts decides, this does):
 * reading a file, proving it is the entry's, hashing, compressing and sending
 * it — and downloading a copy back with its progress.
 *
 * Runs in the utility process (main/archiwumWorker.ts), so none of it holds the
 * main process — the window, IPC, conversions — for a moment. Only Node built-ins
 * and shared/ here: no electron, no store, no Supabase client. The main process
 * owns the session and hands a current access token with each job; nothing here
 * ever refreshes one. If the utility process cannot run, main/archiwum.ts calls
 * the same functions inline.
 */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { promisify } from 'util';
import { createHash } from 'crypto';
import { ARCHIWUM_MAX_BYTES, ARCHIWUM_MAX_UNPACKED_BYTES, kompresowac, nazwaObiektu } from '../shared/archiwum';

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);

/** A queued file whose folder is not there (a network drive away) waits this long at most. */
export const CZEKA_NA_FOLDER_MS = 30 * 24 * 60 * 60 * 1000;

/** Where and as whom — from the main process, per job. */
export interface Polaczenie {
  url: string;
  apikey: string;
  token: string;
  bucket: string;
}

export interface ZadanieWysylki {
  /** Already checked by the main process (no unconfigured network host). */
  sciezka: string;
  /** The hash the history keeps: the file must still be that one. */
  sha1?: string;
  /** Or: not changed later than this. */
  najpozniej?: string;
  /** When the file was queued (how long a missing folder is waited for). */
  dodano: string;
  /** Bytes that may still be taken before the clean-up line. */
  wolne: number;
  polaczenie: Polaczenie;
}

export interface OpisPliku {
  sha256: string;
  nazwa: string;
  obiekt: string;
  rozmiar: number;
  rozmiarOryginalu: number;
  gzip: boolean;
}

export type WynikWysylki =
  | ({ wynik: 'wyslane' | 'juz-jest' } & OpisPliku)
  /** Not to be sent at all (gone, changed, too big) — off the queue. */
  | { wynik: 'porzuc'; powod: string }
  /** Its folder is not there right now — stays queued. */
  | { wynik: 'czeka' }
  /** It would cross the clean-up line: the main process makes room and asks again. */
  | { wynik: 'brak-miejsca'; rozmiar: number }
  | { wynik: 'blad'; status: number; message: string; siec: boolean };

export interface ZadaniePobrania {
  polaczenie: Polaczenie;
  obiekt: string;
  gzip: boolean;
  sha256: string;
  /** Bytes of the object as recorded — the progress total when the server sends none. */
  rozmiar: number;
  /** Where the file goes (a fresh temp folder). */
  cel: string;
}

export type WynikPobrania =
  | { wynik: 'ok'; sciezka: string }
  | { wynik: 'anulowane' }
  | { wynik: 'blad'; status: number; message: string; siec: boolean };

const sha = (buffer: Buffer, algorithm: 'sha1' | 'sha256') => createHash(algorithm).update(buffer).digest('hex');

const naglowki = (p: Polaczenie): Record<string, string> => ({ Authorization: `Bearer ${p.token}`, apikey: p.apikey });

const adresObiektu = (p: Polaczenie, obiekt: string) =>
  `${p.url.replace(/\/+$/, '')}/storage/v1/object/${encodeURIComponent(p.bucket)}/${encodeURIComponent(obiekt)}`;

function przerwane(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || /aborted/i.test(error.message));
}

/** fetch() itself failed: no connection, DNS, a reset — not an answer from the server. */
function bladSieci(error: unknown): { wynik: 'blad'; status: number; message: string; siec: boolean } {
  const cause = (error as { cause?: { code?: string; message?: string } })?.cause;
  const message = [error instanceof Error ? error.message : String(error), cause?.code ?? cause?.message]
    .filter(Boolean)
    .join(': ');
  return { wynik: 'blad', status: 0, message, siec: true };
}

/**
 * The Storage API's error, read the way storage-js reads it: the message, the
 * status the body names (Storage answers some refusals as HTTP 400 with
 * `statusCode: "403"` or `"409"` inside), and whether it means "that object is
 * there already".
 */
async function bladSerwera(response: Response): Promise<{ message: string; status: number; duplikat: boolean }> {
  const text = await response.text().catch(() => '');
  let message = text || response.statusText || `HTTP ${response.status}`;
  let statusCode = '';
  try {
    const body = JSON.parse(text) as {
      msg?: string;
      message?: string;
      error_description?: string;
      error?: string;
      statusCode?: string | number;
      code?: string | number;
    };
    message = body.msg || body.message || body.error_description || body.error || message;
    statusCode = String(body.statusCode ?? body.code ?? '');
  } catch {
    // Not JSON: the text as it is.
  }
  const status = /^\d{3}$/.test(statusCode) ? Number(statusCode) : response.status;
  const duplikat = response.status === 409 || status === 409 || /already exists|Duplicate/i.test(message);
  return { message, status, duplikat };
}

/** One file to the bucket, or the reason it does not go. Never throws. */
export async function wyslijPlik(z: ZadanieWysylki, signal?: AbortSignal): Promise<WynikWysylki> {
  let stat: fs.Stats;
  try {
    stat = await fs.promises.stat(z.sciezka);
  } catch {
    // Its folder gone too: most likely a network drive not connected right
    // now (a laptop away from the office) — the file waits, for a while.
    const folder = await fs.promises.stat(path.dirname(z.sciezka)).catch(() => null);
    const dodano = Date.parse(z.dodano);
    if (!folder && !Number.isNaN(dodano) && Date.now() - dodano < CZEKA_NA_FOLDER_MS) return { wynik: 'czeka' };
    return { wynik: 'porzuc', powod: 'missing' };
  }
  if (!stat.isFile() || stat.size === 0) return { wynik: 'porzuc', powod: 'not a file or empty' };
  if (stat.size > ARCHIWUM_MAX_BYTES) return { wynik: 'porzuc', powod: 'larger than the bucket takes' };
  if (z.najpozniej && stat.mtimeMs > Date.parse(z.najpozniej)) return { wynik: 'porzuc', powod: 'changed after its entry' };

  let bytes: Buffer;
  try {
    bytes = await fs.promises.readFile(z.sciezka);
  } catch (error: unknown) {
    return { wynik: 'porzuc', powod: `unreadable: ${error instanceof Error ? error.message : String(error)}` };
  }
  if (z.sha1 && sha(bytes, 'sha1') !== z.sha1.toLowerCase()) return { wynik: 'porzuc', powod: "not the entry's file any more" };
  const sha256 = sha(bytes, 'sha256');
  const nazwa = path.basename(z.sciezka);
  const spakowany = kompresowac(nazwa);
  const body = spakowany ? await gzip(bytes, { level: 9 }) : bytes;
  if (body.length > ARCHIWUM_MAX_BYTES) return { wynik: 'porzuc', powod: 'larger than the bucket takes' };
  if (body.length > z.wolne) return { wynik: 'brak-miejsca', rozmiar: body.length };

  const opis: OpisPliku = {
    sha256,
    nazwa,
    obiekt: nazwaObiektu(sha256, nazwa, spakowany),
    rozmiar: body.length,
    rozmiarOryginalu: bytes.length,
    gzip: spakowany,
  };
  let response: Response;
  try {
    response = await fetch(adresObiektu(z.polaczenie, opis.obiekt), {
      method: 'POST',
      headers: {
        ...naglowki(z.polaczenie),
        'Content-Type': spakowany ? 'application/gzip' : 'application/octet-stream',
        'cache-control': 'max-age=3600',
        'x-upsert': 'false',
      },
      body: new Uint8Array(body.buffer, body.byteOffset, body.byteLength),
      signal,
    });
  } catch (error: unknown) {
    return bladSieci(error);
  }
  if (response.ok) return { wynik: 'wyslane', ...opis };
  const { message, status, duplikat } = await bladSerwera(response);
  // The same bytes are there already — from another computer or an earlier entry.
  if (duplikat) return { wynik: 'juz-jest', ...opis };
  return { wynik: 'blad', status, message, siec: false };
}

/**
 * A cloud copy into `cel`: streamed with its progress, unpacked, and kept only
 * when the bytes match the hash its row records (rows and objects are shared
 * data any account can write). Never throws.
 */
export async function pobierzPlik(
  z: ZadaniePobrania,
  onPostep: (pobrane: number, razem: number) => void,
  signal?: AbortSignal,
): Promise<WynikPobrania> {
  // Capped at what the bucket takes, not at the row's size: after a 409 the row
  // holds this computer's packed size of an object another computer packed.
  // The hash is the guard; the size is only the progress total.
  const limit = ARCHIWUM_MAX_BYTES + 1024 * 1024;
  let response: Response;
  try {
    response = await fetch(adresObiektu(z.polaczenie, z.obiekt), { headers: naglowki(z.polaczenie), signal });
  } catch (error: unknown) {
    return przerwane(error) ? { wynik: 'anulowane' } : bladSieci(error);
  }
  if (!response.ok || !response.body) {
    const { message, status } = await bladSerwera(response);
    return { wynik: 'blad', status, message, siec: false };
  }
  const razem = Number(response.headers.get('content-length')) || z.rozmiar;
  const kawalki: Buffer[] = [];
  let pobrane = 0;
  try {
    const reader = response.body.getReader();
    onPostep(0, razem);
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      pobrane += value.byteLength;
      if (pobrane > limit) {
        await reader.cancel().catch(() => {});
        return { wynik: 'blad', status: 0, message: `larger than its record (${pobrane} > ${limit} bytes)`, siec: false };
      }
      kawalki.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
      onPostep(pobrane, razem);
    }
  } catch (error: unknown) {
    return przerwane(error) ? { wynik: 'anulowane' } : bladSieci(error);
  }
  try {
    let bytes = Buffer.concat(kawalki);
    if (z.gzip) bytes = await gunzip(bytes, { maxOutputLength: ARCHIWUM_MAX_UNPACKED_BYTES });
    if (sha(bytes, 'sha256') !== z.sha256) {
      return { wynik: 'blad', status: 0, message: 'the copy does not match its hash', siec: false };
    }
    if (signal?.aborted) return { wynik: 'anulowane' };
    await fs.promises.mkdir(path.dirname(z.cel), { recursive: true });
    await fs.promises.writeFile(z.cel, bytes);
    return { wynik: 'ok', sciezka: z.cel };
  } catch (error: unknown) {
    return { wynik: 'blad', status: 0, message: error instanceof Error ? error.message : String(error), siec: false };
  }
}
