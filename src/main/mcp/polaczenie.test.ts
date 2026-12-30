import { spawn } from 'child_process';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import JSZip from 'jszip';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DziennikZapisow } from './dziennik';
import { NIE_DZIALA, PRZERWANE, zrodloMostu } from './most';
import { manifest, zbudujPaczke } from './paczka';
import { WERSJA_NOWA, WERSJE_STARE, bladArgumentow, obsluzWiadomosc, type SerwerMcp } from './protokol';
import { uruchomSerwer, zapiszPolaczenie, type UruchomionySerwer } from './serwer';

const META = 'io.modelcontextprotocol/protocolVersion';
const nowa = { _meta: { [META]: WERSJA_NOWA } };

const mcp = (wykonaj: SerwerMcp['wykonaj'] = async (nazwa, a) => ({ tekst: `${nazwa} ${JSON.stringify(a)}` }), narzedzie = 'echo'): SerwerMcp => ({
  nazwa: 'filefunky',
  wersja: '1.2.3',
  instrukcje: 'Odpowiadaj po polsku.',
  narzedzia: () => [
    {
      name: narzedzie,
      title: 'Echo',
      description: 'Oddaje to, co dostało.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { title: 'Echo', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
  ],
  wykonaj,
});

const pytanie = (method: string, params: Record<string, unknown> = {}, id: unknown = 1) => ({ jsonrpc: '2.0', id, method, params });
const wynikOd = async (m: unknown, s = mcp()) => (await obsluzWiadomosc(m, s)) as any;

let folder: string;
beforeAll(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-mcp-'));
});
afterAll(() => fs.rmSync(folder, { recursive: true, force: true }));

describe('protocol', () => {
  it('agrees on an old version, and offers its newest for an unknown one', async () => {
    const stara = WERSJE_STARE[WERSJE_STARE.length - 1];
    expect((await wynikOd(pytanie('initialize', { protocolVersion: stara }))).result).toMatchObject({
      protocolVersion: stara,
      serverInfo: { name: 'filefunky', version: '1.2.3' },
      instructions: 'Odpowiadaj po polsku.',
    });
    expect((await wynikOd(pytanie('initialize', { protocolVersion: '1999-01-01' }))).result.protocolVersion).toBe(WERSJE_STARE[0]);
  });

  it('answers the stateless version with its own fields, and the old one without them', async () => {
    const odkrycie = (await wynikOd(pytanie('server/discover', nowa))).result;
    expect(odkrycie).toMatchObject({ resultType: 'complete', supportedVersions: [WERSJA_NOWA] });
    expect((await wynikOd(pytanie('tools/list', nowa))).result).toMatchObject({ resultType: 'complete', ttlMs: 0 });
    expect(Object.keys((await wynikOd(pytanie('tools/list'))).result)).toEqual(['tools']);
  });

  it('refuses a version it does not know', async () => {
    const odp = await wynikOd(pytanie('tools/list', { _meta: { [META]: '2099-01-01' } }));
    expect(odp.error).toMatchObject({ code: -32022, data: { supported: [WERSJA_NOWA] } });
  });

  it('runs a tool, and tells its failure as a result the model reads', async () => {
    const ok = await wynikOd(pytanie('tools/call', { name: 'echo', arguments: { a: 1 } }));
    expect(ok.result).toMatchObject({ content: [{ type: 'text', text: 'echo {"a":1}' }], isError: false });
    const zle = await wynikOd(pytanie('tools/call', { name: 'echo' }), mcp(async () => ({ tekst: 'nie', blad: true })));
    expect(zle.result.isError).toBe(true);
  });

  it('refuses an unknown tool, method and shape', async () => {
    expect((await wynikOd(pytanie('tools/call', { name: 'inne' }))).error.code).toBe(-32602);
    expect((await wynikOd(pytanie('tools/call', { name: 'echo', arguments: [] }))).error.code).toBe(-32602);
    expect((await wynikOd(pytanie('resources/list'))).error.code).toBe(-32601);
    for (const m of [null, [], 'x', { id: 1, method: 'ping' }, { jsonrpc: '2.0', id: {}, method: 'ping' }]) {
      expect((await wynikOd(m)).error.code).toBe(-32600);
    }
  });

  it('does not answer a notification', async () => {
    expect(await obsluzWiadomosc({ jsonrpc: '2.0', method: 'notifications/initialized' }, mcp())).toBeNull();
  });
});

describe('arguments', () => {
  const schema = {
    type: 'object',
    required: ['nr'],
    properties: {
      nr: { type: 'integer' },
      co: { type: 'string', enum: ['a', 'b'] },
      tekst: { type: 'string', minLength: 3 },
      miesiac: { type: 'string', pattern: '^\\d{4}-\\d{2}$' },
      lista: { type: 'array', minItems: 1, items: { type: 'object', required: ['x'], properties: { x: { type: 'boolean' } } } },
    },
  };
  it('passes what fits, a null standing for a field not given', () => {
    expect(bladArgumentow(schema, { nr: 1, co: 'a', tekst: 'abc', miesiac: '2026-01', lista: [{ x: true }] })).toBeNull();
    expect(bladArgumentow(schema, { nr: 1, co: null })).toBeNull();
  });
  it.each([
    [{}, 'Brakuje pola „nr”'],
    [{ nr: null }, 'Brakuje pola „nr”'],
    [{ nr: 1.5 }, 'całkowitej'],
    [{ nr: '1' }, 'całkowitej'],
    [{ nr: 1, co: 'c' }, 'dozwolone wartości: a, b'],
    [{ nr: 1, tekst: '  a ' }, 'za krótki'],
    [{ nr: 1, miesiac: 'styczeń' }, 'zły format'],
    [{ nr: 1, lista: [] }, 'pusta'],
    [{ nr: 1, lista: [{ x: 1 }] }, 'lista[0].x'],
    [{ nr: 1, constructor: 1 }, 'Nieznane pole „constructor”'],
  ])('refuses %j', (wartosc, komunikat) => {
    expect(bladArgumentow(schema, wartosc)).toContain(komunikat);
  });
});

describe('server', () => {
  let s: UruchomionySerwer;
  beforeAll(async () => {
    s = await uruchomSerwer(mcp());
  });
  afterAll(() => s.zatrzymaj());

  const wyslij = (o: { method?: string; sciezka?: string; naglowki?: Record<string, string>; tresc?: string }) =>
    new Promise<{ status: number; tresc: string }>((resolve, reject) => {
      const req = http.request(
        {
          host: '127.0.0.1',
          port: s.port,
          agent: false,
          path: o.sciezka ?? '/mcp',
          method: o.method ?? 'POST',
          headers: { Authorization: `Bearer ${s.token}`, ...o.naglowki },
        },
        (res) => {
          let t = '';
          res.setEncoding('utf8').on('data', (c) => (t += c)).on('end', () => resolve({ status: res.statusCode ?? 0, tresc: t }));
        },
      );
      req.on('error', reject);
      req.end(o.tresc ?? JSON.stringify(pytanie('ping')));
    });

  it('answers a request with the token', async () => {
    const { status, tresc } = await wyslij({});
    expect(status).toBe(200);
    expect(JSON.parse(tresc)).toEqual({ jsonrpc: '2.0', id: 1, result: {} });
  });

  it.each([
    ['no token', { naglowki: { Authorization: '' } }, 401],
    ['another token', { naglowki: { Authorization: `Bearer ${'0'.repeat(64)}` } }, 401],
    ['a web page, even with the token', { naglowki: { Origin: 'https://example.com' } }, 403],
    ['another host name (DNS rebinding)', { naglowki: { Host: 'example.com' } }, 403],
    ['another path', { sciezka: '/' }, 404],
    ['GET', { method: 'GET' }, 405],
    ['too much', { tresc: 'x'.repeat(2 * 1024 * 1024 + 1) }, 413],
    ['not JSON', { tresc: '{' }, 400],
    ['a notification', { tresc: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) }, 202],
  ])('%s', async (_, o, status) => {
    expect((await wyslij(o)).status).toBe(status);
  });

  it('keeps the connection file to this user', () => {
    const plik = path.join(folder, 'prawa.json');
    fs.writeFileSync(plik, 'stare', { mode: 0o644 });
    zapiszPolaczenie(plik, { port: 1, token: 't' });
    expect(JSON.parse(fs.readFileSync(plik, 'utf8'))).toEqual({ port: 1, token: 't' });
    if (process.platform !== 'win32') expect(fs.statSync(plik).mode & 0o777).toBe(0o600);
  });
});

describe('bridge', () => {
  const doZamkniecia: (() => unknown)[] = [];
  afterEach(async () => {
    for (const f of doZamkniecia.splice(0)) await f();
  });

  /** The generated program, run as Claude runs it. */
  async function most(plikPolaczenia: string) {
    const plik = path.join(folder, `most-${Math.random().toString(36).slice(2)}.js`);
    fs.writeFileSync(plik, await zrodloMostu(mcp(), plikPolaczenia));
    const p = spawn(process.execPath, [plik], { stdio: ['pipe', 'pipe', 'ignore'] });
    doZamkniecia.push(() => p.kill());
    const czeka: ((m: any) => void)[] = [];
    let bufor = '';
    p.stdout.setEncoding('utf8').on('data', (c: string) => {
      bufor += c;
      for (let i = bufor.indexOf('\n'); i >= 0; i = bufor.indexOf('\n')) {
        czeka.shift()?.(JSON.parse(bufor.slice(0, i)));
        bufor = bufor.slice(i + 1);
      }
    });
    return (m: unknown) =>
      new Promise<any>((resolve) => {
        czeka.push(resolve);
        p.stdin.write((typeof m === 'string' ? m : JSON.stringify(m)) + '\n');
      });
  }
  const serwer = async (s: SerwerMcp, plik: string) => {
    const u = await uruchomSerwer(s);
    zapiszPolaczenie(plik, u);
    doZamkniecia.push(() => u.zatrzymaj());
    return u;
  };

  it('passes messages with Polish letters both ways', async () => {
    const plik = path.join(folder, 'a.json');
    await serwer(mcp(async (_n, a) => ({ tekst: `zażółć ${String(a.t)}` })), plik);
    const wyslij = await most(plik);
    expect((await wyslij(pytanie('tools/call', { name: 'echo', arguments: { t: 'gęślą' } }))).result.content[0].text).toBe('zażółć gęślą');
    expect((await wyslij('{')).error.code).toBe(-32700);
  });

  it('still lists the tools when the app is off, and says what to do', async () => {
    const wyslij = await most(path.join(folder, 'nie-ma.json'));
    const stara = WERSJE_STARE[WERSJE_STARE.length - 1];
    expect((await wyslij(pytanie('initialize', { protocolVersion: stara }))).result.protocolVersion).toBe(stara);
    expect((await wyslij(pytanie('tools/list'))).result.tools).toHaveLength(1);
    expect((await wyslij(pytanie('server/discover', nowa))).result.supportedVersions).toEqual([WERSJA_NOWA]);
    const wywolanie = (await wyslij(pytanie('tools/call', { name: 'echo' }, 'x'))) as any;
    expect(wywolanie).toMatchObject({ id: 'x', result: { isError: true, content: [{ text: NIE_DZIALA }] } });
    expect((await wyslij(pytanie('resources/list'))).error.code).toBe(-32601);
  });

  it('finds an app restarted on another port, with the tools it has now', async () => {
    const plik = path.join(folder, 'b.json');
    const pierwszy = await serwer(mcp(), plik);
    const wyslij = await most(plik);
    expect((await wyslij(pytanie('tools/list'))).result.tools[0].name).toBe('echo');
    await pierwszy.zatrzymaj();
    expect((await wyslij(pytanie('tools/call', { name: 'echo' }))).result.content[0].text).toBe(NIE_DZIALA);
    await serwer(mcp(undefined, 'nowe'), plik);
    expect((await wyslij(pytanie('tools/list'))).result.tools[0].name).toBe('nowe');
  });

  it('does not call a write undone when the app went away in the middle of it', async () => {
    const plik = path.join(folder, 'c.json');
    let zacznij: () => void = () => {};
    const zaczete = new Promise<void>((r) => (zacznij = r));
    const u = await serwer(
      mcp(() => {
        zacznij();
        return new Promise(() => {});
      }),
      plik,
    );
    const wyslij = await most(plik);
    const odp = wyslij(pytanie('tools/call', { name: 'echo' }));
    await zaczete;
    await u.zatrzymaj();
    expect((await odp).result).toMatchObject({ isError: true, content: [{ text: PRZERWANE }] });
  });
});

describe('extension', () => {
  it('holds a manifest that points at the bridge, and no token', async () => {
    const zip = await JSZip.loadAsync(await zbudujPaczke(mcp(), '/tmp/polaczenie.json'));
    expect(Object.keys(zip.files).filter((f) => !f.endsWith('/')).sort()).toEqual(['manifest.json', 'server/index.js']);
    const m = JSON.parse(await zip.file('manifest.json')!.async('string'));
    expect(zip.file(m.server.entry_point)).toBeTruthy();
    expect(m).toMatchObject({ name: 'filefunky', version: '1.2.3', tools: [{ name: 'echo', description: 'Echo' }] });
    expect(m.icon).toBeUndefined();
    expect(await zip.file('server/index.js')!.async('string')).toContain('"/tmp/polaczenie.json"');
  });
  it('names the icon only when it is packed', async () => {
    expect(manifest(mcp(), true).icon).toBe('icon.png');
    const zip = await JSZip.loadAsync(await zbudujPaczke(mcp(), '/tmp/p.json', Buffer.from('png')));
    expect(zip.file('icon.png')).toBeTruthy();
  });
  it('has its icon in the installer, not only beside the sources', () => {
    const pakiet = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../package.json'), 'utf8'));
    expect(pakiet.build.files).toContain('src/renderer/assets/icon-rounded.png');
  });
});

describe('log of writes', () => {
  const wpis = (n: number) => ({ kiedy: `${n}`, kto: 'a@example.com', narzedzie: 'x', polecenie: 'zrób', argumenty: {}, wynik: 'ok', blad: false });
  it('gives the newest first and skips a broken line', () => {
    const plik = path.join(folder, 'dziennik.jsonl');
    const d = new DziennikZapisow(plik, () => {});
    expect(d.ostatnie(5)).toEqual([]);
    d.dopisz(wpis(1));
    fs.appendFileSync(plik, '{urwane\n');
    d.dopisz(wpis(2));
    expect(d.ostatnie(5).map((w) => w.kiedy)).toEqual(['2', '1']);
  });
  it('keeps the last 2000, and a failed entry does not fail the write', () => {
    const plik = path.join(folder, 'dlugi.jsonl');
    fs.writeFileSync(plik, Array.from({ length: 2100 }, (_, i) => JSON.stringify(wpis(i))).join('\n') + '\n');
    expect(new DziennikZapisow(plik, () => {}).ostatnie(5000)).toHaveLength(2000);
    const bledy: unknown[] = [];
    new DziennikZapisow(path.join(folder, 'nie', 'ma.jsonl'), (e) => bledy.push(e)).dopisz(wpis(1));
    expect(bledy).toHaveLength(1);
  });
});
