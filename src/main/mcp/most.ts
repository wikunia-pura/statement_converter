/**
 * The bridge: the small program Claude runs, passing its messages (stdio) to the
 * running FileFunky (HTTP on this computer) and the answers back.
 *
 * It holds no logic and no secret. The port and token are read from FileFunky's
 * own folder on every message, so a restarted app is found again, and the tools
 * come from the app — a new release brings new ones without reinstalling the
 * extension. What it was packed with is used only while FileFunky is off, so that
 * Claude still sees the tools and can say what to do instead of failing to start.
 */
import { WERSJE_STARE, obsluzWiadomosc, WERSJA_NOWA, type SerwerMcp } from './protokol';

export const NIE_DZIALA =
  'FileFunky nie odpowiada na tym komputerze. Poproś użytkownika, żeby uruchomił FileFunky, zalogował się i sprawdził w Ustawieniach w sekcji „Claude”, czy połączenie jest włączone — potem spróbuj ponownie.';

/** The connection broke after the message was sent: a write may have been made, so it must not be blindly repeated. */
export const PRZERWANE =
  'FileFunky przerwał połączenie w trakcie tego wywołania, więc nie wiadomo, czy zostało wykonane. Nie powtarzaj go od razu: powiedz o tym użytkownikowi i najpierw sprawdź narzędziem odczytu, czy zmiana już jest.';

/** Runs in Node, on its own: nothing outside this function's text may be used in it. */
const PROGRAM = String.raw`
const fs = require('fs');
const http = require('http');
const readline = require('readline');

const META = 'io.modelcontextprotocol/protocolVersion';
const napisz = (o) => process.stdout.write(JSON.stringify(o) + '\n');

function wyslij(tekst) {
  return new Promise((resolve, reject) => {
    const { port, token } = JSON.parse(fs.readFileSync(PLIK_POLACZENIA, 'utf8'));
    const body = Buffer.from(tekst, 'utf8');
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        // A connection of its own: a kept one may be closed by the app just as it is used again.
        agent: false,
        path: '/mcp',
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': body.length, Authorization: 'Bearer ' + token },
      },
      (res) => {
        const czesci = [];
        res.on('data', (c) => czesci.push(c));
        res.on('error', reject);
        res.on('end', () => {
          if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode));
          try {
            resolve(JSON.parse(Buffer.concat(czesci).toString('utf8')));
          } catch (error) {
            reject(error);
          }
        });
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}

function bezAplikacji(m, tekst) {
  const params = m.params || {};
  const nowa = !!(params._meta && params._meta[META] !== undefined);
  const zestaw = nowa || m.method === 'server/discover' ? ZAPAS.nowe : ZAPAS.stare;
  if (m.method === 'tools/call') {
    return { jsonrpc: '2.0', id: m.id, result: { ...zestaw.ping, content: [{ type: 'text', text: tekst }], isError: true } };
  }
  const klucz = { initialize: 'initialize', 'server/discover': 'discover', ping: 'ping', 'tools/list': 'lista' }[m.method];
  const wynik = klucz && zestaw[klucz];
  if (!wynik) return { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found: ' + m.method } };
  const wersja = klucz === 'initialize' && WERSJE.includes(params.protocolVersion) ? { protocolVersion: params.protocolVersion } : {};
  return { jsonrpc: '2.0', id: m.id, result: { ...wynik, ...wersja } };
}

readline.createInterface({ input: process.stdin, crlfDelay: Infinity }).on('line', async (linia) => {
  if (!linia.trim()) return;
  let m;
  try {
    m = JSON.parse(linia);
  } catch {
    napisz({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    return;
  }
  if (!m || typeof m !== 'object' || m.id === undefined || typeof m.method !== 'string') return;
  try {
    napisz(await wyslij(linia));
  } catch (error) {
    process.stderr.write('FileFunky: ' + (error && error.message) + '\n');
    // Refused before it was sent, or refused by the app: nothing happened there.
    const niewykonane = error && (['ECONNREFUSED', 'ENOENT'].includes(error.code) || /^HTTP 4/.test(error.message));
    napisz(bezAplikacji(m, niewykonane ? NIE_DZIALA : PRZERWANE));
  }
});
`;

/** The bridge's source, with the place to look for the app and the answers for when it is off. */
export async function zrodloMostu(mcp: SerwerMcp, plikPolaczenia: string): Promise<string> {
  const wynik = async (method: string, nowa: boolean) => {
    const params = nowa ? { _meta: { 'io.modelcontextprotocol/protocolVersion': WERSJA_NOWA } } : {};
    const odp = await obsluzWiadomosc({ jsonrpc: '2.0', id: 1, method, params }, mcp);
    return odp && 'result' in odp ? odp.result : null;
  };
  const zapas = {
    nowe: {
      discover: await wynik('server/discover', true),
      ping: await wynik('ping', true),
      lista: await wynik('tools/list', true),
    },
    stare: {
      initialize: await wynik('initialize', false),
      ping: await wynik('ping', false),
      lista: await wynik('tools/list', false),
    },
  };
  return [
    "'use strict';",
    '// Generated by FileFunky. Passes messages between Claude and the FileFunky running on this computer.',
    `const PLIK_POLACZENIA = ${JSON.stringify(plikPolaczenia)};`,
    `const NIE_DZIALA = ${JSON.stringify(NIE_DZIALA)};`,
    `const PRZERWANE = ${JSON.stringify(PRZERWANE)};`,
    `const WERSJE = ${JSON.stringify(WERSJE_STARE)};`,
    `const ZAPAS = ${JSON.stringify(zapas)};`,
    PROGRAM,
  ].join('\n');
}
