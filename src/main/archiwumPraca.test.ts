/**
 * The cloud copies' heavy half (main/archiwumPraca.ts): what is sent, what is
 * dropped or kept waiting, and a download checked against its hash. The
 * network is a stubbed fetch; the files are real, in a temp folder.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { createHash } from 'crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pobierzPlik, wyslijPlik, ZadanieWysylki } from './archiwumPraca';

const polaczenie = { url: 'https://example.supabase.co', apikey: 'anon', token: 'jwt', bucket: 'archiwum' };
const sha = (b: Buffer, a: 'sha1' | 'sha256') => createHash(a).update(b).digest('hex');

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archiwum-praca-'));
});
afterEach(() => {
  vi.unstubAllGlobals();
  fs.rmSync(dir, { recursive: true, force: true });
});

const zadanie = (sciezka: string, extra: Partial<ZadanieWysylki> = {}): ZadanieWysylki => ({
  sciezka,
  dodano: new Date().toISOString(),
  wolne: 10 * 1024 * 1024,
  polaczenie,
  ...extra,
});

function plik(nazwa: string, tresc: string): { sciezka: string; bytes: Buffer } {
  const sciezka = path.join(dir, nazwa);
  fs.writeFileSync(sciezka, tresc);
  return { sciezka, bytes: Buffer.from(tresc) };
}

describe('wyslijPlik', () => {
  it('sends a text file packed, named by its hash', async () => {
    const { sciezka, bytes } = plik('wyciag.txt', 'linia\n'.repeat(500));
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const wynik = await wyslijPlik(zadanie(sciezka, { sha1: sha(bytes, 'sha1') }));
    expect(wynik).toMatchObject({ wynik: 'wyslane', gzip: true, sha256: sha(bytes, 'sha256'), rozmiarOryginalu: bytes.length });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://example.supabase.co/storage/v1/object/archiwum/${sha(bytes, 'sha256')}.txt.gz`);
    expect((init.headers as Record<string, string>)['x-upsert']).toBe('false');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jwt');
  });

  it('counts "already there" — a 409, or the 400 that says Duplicate — as sent before', async () => {
    const { sciezka } = plik('a.pdf', '%PDF-1.4 x');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ statusCode: '409', error: 'Duplicate', message: 'The resource already exists' }), { status: 400 })));
    expect((await wyslijPlik(zadanie(sciezka))).wynik).toBe('juz-jest');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('conflict', { status: 409 })));
    expect((await wyslijPlik(zadanie(sciezka))).wynik).toBe('juz-jest');
  });

  it('drops a file that is no longer the entry\'s, or changed after it', async () => {
    const { sciezka } = plik('b.txt', 'nowa treść');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await wyslijPlik(zadanie(sciezka, { sha1: 'f'.repeat(40) }))).toMatchObject({ wynik: 'porzuc' });
    expect(await wyslijPlik(zadanie(sciezka, { najpozniej: '2020-01-01T00:00:00Z' }))).toMatchObject({ wynik: 'porzuc' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps waiting while the folder is away, and drops a file deleted from a folder that is there', async () => {
    expect(await wyslijPlik(zadanie(path.join(dir, 'brak-folderu', 'c.txt')))).toEqual({ wynik: 'czeka' });
    expect(await wyslijPlik(zadanie(path.join(dir, 'c.txt')))).toMatchObject({ wynik: 'porzuc', powod: 'missing' });
    const dawno = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString();
    expect(await wyslijPlik(zadanie(path.join(dir, 'brak-folderu', 'c.txt'), { dodano: dawno }))).toMatchObject({ wynik: 'porzuc' });
  });

  it('asks for room instead of sending past the clean-up line', async () => {
    const { sciezka } = plik('d.pdf', 'x'.repeat(2000));
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await wyslijPlik(zadanie(sciezka, { wolne: 100 }))).toEqual({ wynik: 'brak-miejsca', rozmiar: 2000 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('tells a connection failure from the server\'s refusal', async () => {
    const { sciezka } = plik('e.pdf', 'pdf');
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed'); }));
    expect(await wyslijPlik(zadanie(sciezka))).toMatchObject({ wynik: 'blad', siec: true });
    // Storage answers a policy refusal as HTTP 400 with the real status in the body.
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' }), { status: 400 })));
    expect(await wyslijPlik(zadanie(sciezka))).toMatchObject({ wynik: 'blad', siec: false, status: 403 });
  });
});

describe('pobierzPlik', () => {
  const strumien = (bytes: Buffer, kawalek = 64) =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < bytes.length; i += kawalek) controller.enqueue(new Uint8Array(bytes.subarray(i, i + kawalek)));
        controller.close();
      },
    });

  it('streams a packed copy with its progress, unpacks it and checks it against the hash', async () => {
    // Hex of hashes: text that packs only about in half, so it comes in several pieces.
    const tresc = Buffer.from(Array.from({ length: 200 }, (_, i) => `${sha(Buffer.from(String(i)), 'sha256')};${i},00`).join('\n'));
    const spakowane = zlib.gzipSync(tresc);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(strumien(spakowane), { status: 200, headers: { 'content-length': String(spakowane.length) } })));
    const postep: number[] = [];
    const cel = path.join(dir, 'pobrane', 'wyciag.txt');
    const wynik = await pobierzPlik(
      { polaczenie, obiekt: 'x.txt.gz', gzip: true, sha256: sha(tresc, 'sha256'), rozmiar: spakowane.length, cel },
      (p) => postep.push(p),
    );
    expect(wynik).toEqual({ wynik: 'ok', sciezka: cel });
    expect(fs.readFileSync(cel)).toEqual(tresc);
    expect(postep.at(-1)).toBe(spakowane.length);
    expect(postep.length).toBeGreaterThan(2);
  });

  it('keeps nothing that does not match its hash', async () => {
    const tresc = Buffer.from('%PDF podmieniony');
    const cel = path.join(dir, 'x', 'a.pdf');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(strumien(tresc), { status: 200 })));
    expect(await pobierzPlik({ polaczenie, obiekt: 'a.pdf', gzip: false, sha256: 'a'.repeat(64), rozmiar: tresc.length, cel }, () => {})).toMatchObject({ wynik: 'blad' });
    expect(fs.existsSync(cel)).toBe(false);
  });

  it('takes a valid copy whose size differs from its row (packed on another computer)', async () => {
    const tresc = Buffer.from('%PDF prawdziwy');
    const cel = path.join(dir, 'y', 'a.pdf');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(strumien(tresc), { status: 200 })));
    expect(await pobierzPlik({ polaczenie, obiekt: 'a.pdf', gzip: false, sha256: sha(tresc, 'sha256'), rozmiar: 4, cel }, () => {})).toEqual({ wynik: 'ok', sciezka: cel });
  });

  it('ends as cancelled when stopped', async () => {
    const kontroler = new AbortController();
    kontroler.abort();
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      if (init.signal?.aborted) throw Object.assign(new Error('This operation was aborted'), { name: 'AbortError' });
      return new Response('x');
    }));
    const wynik = await pobierzPlik(
      { polaczenie, obiekt: 'a.pdf', gzip: false, sha256: 'a'.repeat(64), rozmiar: 1, cel: path.join(dir, 'z', 'a.pdf') },
      () => {},
      kontroler.signal,
    );
    expect(wynik).toEqual({ wynik: 'anulowane' });
  });
});
