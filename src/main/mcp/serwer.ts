/**
 * The local door Claude's connector knocks on: HTTP on 127.0.0.1 only.
 *
 * The server lives inside FileFunky because the signed-in session does: a second
 * process reading the database would have to refresh the same login and throw the
 * app out of it. What keeps others out: the port is not reachable from the
 * network, every request carries a random token made at each start, and a request
 * from a web page (it has an `Origin`) or addressed to another host name is
 * refused whatever it carries.
 */
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import type { AddressInfo } from 'net';
import { obsluzWiadomosc, type SerwerMcp } from './protokol';

const MAX_BAJTOW = 2 * 1024 * 1024;

export interface UruchomionySerwer {
  port: number;
  token: string;
  zatrzymaj: () => Promise<void>;
}

function zgodnyToken(naglowek: string | undefined, token: string): boolean {
  const podany = Buffer.from(naglowek ?? '');
  const wlasciwy = Buffer.from(`Bearer ${token}`);
  return podany.length === wlasciwy.length && crypto.timingSafeEqual(podany, wlasciwy);
}

function tresc(req: http.IncomingMessage): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const czesci: Buffer[] = [];
    let razem = 0;
    let zaDuzo = false;
    req.on('data', (c: Buffer) => {
      razem += c.length;
      if (razem > MAX_BAJTOW) zaDuzo = true;
      else czesci.push(c);
    });
    req.on('end', () => resolve(zaDuzo ? null : Buffer.concat(czesci).toString('utf8')));
    req.on('error', reject);
  });
}

export async function uruchomSerwer(
  mcp: SerwerMcp,
  opcje: { naKontakt?: () => void; naBlad?: (error: unknown) => void } = {},
): Promise<UruchomionySerwer> {
  const token = crypto.randomBytes(32).toString('hex');
  let port = 0;

  const serwer = http.createServer((req, res) => {
    const koniec = (status: number, body?: unknown) => {
      if (body === undefined) res.writeHead(status).end();
      else res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(body));
    };
    void (async () => {
      if (req.headers.origin !== undefined || req.headers.host !== `127.0.0.1:${port}`) return koniec(403);
      if (!zgodnyToken(req.headers.authorization, token)) return koniec(401);
      if (req.url !== '/mcp') return koniec(404);
      if (req.method !== 'POST') return koniec(405);
      const tekst = await tresc(req);
      if (tekst === null) return koniec(413);
      let wiadomosc: unknown;
      try {
        wiadomosc = JSON.parse(tekst);
      } catch {
        return koniec(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      }
      opcje.naKontakt?.();
      const odpowiedz = await obsluzWiadomosc(wiadomosc, mcp);
      return odpowiedz ? koniec(200, odpowiedz) : koniec(202);
    })().catch((error: unknown) => {
      opcje.naBlad?.(error);
      if (!res.headersSent) koniec(500);
    });
  });

  await new Promise<void>((resolve, reject) => {
    serwer.once('error', reject);
    serwer.listen(0, '127.0.0.1', () => {
      serwer.off('error', reject);
      resolve();
    });
  });
  serwer.on('error', (error) => opcje.naBlad?.(error));
  port = (serwer.address() as AddressInfo).port;

  return {
    port,
    token,
    zatrzymaj: () =>
      new Promise((resolve) => {
        serwer.close(() => resolve());
        serwer.closeAllConnections();
      }),
  };
}

/** Where the connector finds the running app. Readable by this system user only. */
export function zapiszPolaczenie(plik: string, dane: { port: number; token: string }): void {
  fs.rmSync(plik, { force: true });
  fs.writeFileSync(plik, JSON.stringify(dane), { mode: 0o600 });
}
