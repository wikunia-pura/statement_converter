/**
 * The Model Context Protocol, the part a tools-only server needs: JSON-RPC in,
 * JSON-RPC out, no transport and no Electron, so it is tested as plain functions.
 *
 * Two eras of the protocol are spoken at once: 2026-07-28 (stateless, each
 * request names its version in `_meta`, `server/discover` instead of a
 * handshake) and the ones before it (`initialize`). Claude Desktop, Claude Code
 * and other clients move from one to the other at their own pace.
 */

export const WERSJA_NOWA = '2026-07-28';
/** Handshake versions, newest first. The first is offered to a client asking for one we do not know. */
export const WERSJE_STARE = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const META_WERSJA = 'io.modelcontextprotocol/protocolVersion';
const META_SERWER = 'io.modelcontextprotocol/serverInfo';

export interface OpisNarzedzia {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: {
    title: string;
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
}

export interface WynikWywolania {
  tekst: string;
  blad?: boolean;
}

export interface SerwerMcp {
  nazwa: string;
  wersja: string;
  instrukcje: string;
  narzedzia: () => OpisNarzedzia[];
  wykonaj: (nazwa: string, argumenty: Record<string, unknown>) => Promise<WynikWywolania>;
}

type Id = string | number;
export type Odpowiedz =
  | { jsonrpc: '2.0'; id: Id; result: Record<string, unknown> }
  | { jsonrpc: '2.0'; id: Id | null; error: { code: number; message: string; data?: unknown } };

const blad = (id: Id | null, code: number, message: string, data?: unknown): Odpowiedz => ({
  jsonrpc: '2.0',
  id,
  error: { code, message, ...(data === undefined ? {} : { data }) },
});

const jestObiektem = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

/** Answers one message; null for a notification, which gets no answer. */
export async function obsluzWiadomosc(raw: unknown, serwer: SerwerMcp): Promise<Odpowiedz | null> {
  if (!jestObiektem(raw) || raw.jsonrpc !== '2.0' || typeof raw.method !== 'string') {
    return blad(null, -32600, 'Invalid Request');
  }
  if (raw.id === undefined) return null;
  if (typeof raw.id !== 'string' && typeof raw.id !== 'number') return blad(null, -32600, 'Invalid Request');
  const id = raw.id;
  const params = jestObiektem(raw.params) ? raw.params : {};
  const meta = jestObiektem(params._meta) ? params._meta : {};
  const wersja = meta[META_WERSJA];
  const nowa = wersja !== undefined;
  if (nowa && wersja !== WERSJA_NOWA) {
    return blad(id, -32022, 'Unsupported protocol version', { supported: [WERSJA_NOWA], requested: wersja });
  }
  // The fields only the stateless version has; the tool list changes with a release, so it is never cached.
  const bezstanowo = nowa || raw.method === 'server/discover';
  const serverInfo = { name: serwer.nazwa, version: serwer.wersja };
  const pelny = bezstanowo ? { resultType: 'complete', _meta: { [META_SERWER]: serverInfo } } : {};
  const swiezy = bezstanowo ? { ttlMs: 0, cacheScope: 'private' } : {};
  const ok = (result: Record<string, unknown>): Odpowiedz => ({ jsonrpc: '2.0', id, result });

  switch (raw.method) {
    case 'server/discover':
      return ok({
        ...pelny,
        ...swiezy,
        supportedVersions: [WERSJA_NOWA],
        capabilities: { tools: {} },
        instructions: serwer.instrukcje,
      });
    case 'initialize': {
      const zadana = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
      return ok({
        protocolVersion: WERSJE_STARE.includes(zadana) ? zadana : WERSJE_STARE[0],
        capabilities: { tools: {} },
        serverInfo,
        instructions: serwer.instrukcje,
      });
    }
    case 'ping':
      return ok({ ...pelny });
    case 'tools/list':
      return ok({ ...pelny, ...swiezy, tools: serwer.narzedzia() });
    case 'tools/call': {
      const nazwa = params.name;
      const argumenty = params.arguments ?? {};
      if (typeof nazwa !== 'string' || !serwer.narzedzia().some((n) => n.name === nazwa)) {
        return blad(id, -32602, `Unknown tool: ${String(nazwa)}`);
      }
      if (!jestObiektem(argumenty)) return blad(id, -32602, 'Tool arguments must be an object');
      const wynik = await serwer.wykonaj(nazwa, argumenty);
      return ok({ ...pelny, content: [{ type: 'text', text: wynik.tekst }], isError: wynik.blad === true });
    }
    default:
      return blad(id, -32601, `Method not found: ${raw.method}`);
  }
}

/**
 * Checks a call's arguments against the tool's own schema: the types, the
 * required fields and the lists of allowed values. Returns what is wrong, in
 * Polish (the model reads it and corrects itself), or null.
 */
export function bladArgumentow(schema: Record<string, unknown>, wartosc: unknown, sciezka = ''): string | null {
  const gdzie = sciezka || 'argumenty';
  const typ = schema.type;
  if (typ === 'object') {
    if (!jestObiektem(wartosc)) return `${gdzie}: oczekiwano obiektu.`;
    const pola = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
    for (const nazwa of (schema.required ?? []) as string[]) {
      if (wartosc[nazwa] === undefined || wartosc[nazwa] === null) return `Brakuje pola „${sciezka ? `${sciezka}.` : ''}${nazwa}”.`;
    }
    for (const [nazwa, v] of Object.entries(wartosc)) {
      if (!Object.prototype.hasOwnProperty.call(pola, nazwa)) return `Nieznane pole „${sciezka ? `${sciezka}.` : ''}${nazwa}”.`;
      if (v === undefined || v === null) continue;
      const b = bladArgumentow(pola[nazwa], v, sciezka ? `${sciezka}.${nazwa}` : nazwa);
      if (b) return b;
    }
    return null;
  }
  if (typ === 'array') {
    if (!Array.isArray(wartosc)) return `${gdzie}: oczekiwano listy.`;
    if (typeof schema.minItems === 'number' && wartosc.length < schema.minItems) return `${gdzie}: lista jest pusta.`;
    for (let i = 0; i < wartosc.length; i++) {
      const b = bladArgumentow((schema.items ?? {}) as Record<string, unknown>, wartosc[i], `${gdzie}[${i}]`);
      if (b) return b;
    }
    return null;
  }
  if (typ === 'string') {
    if (typeof wartosc !== 'string') return `${gdzie}: oczekiwano tekstu.`;
    if (typeof schema.minLength === 'number' && wartosc.trim().length < schema.minLength) return `${gdzie}: tekst jest za krótki.`;
    if (typeof schema.pattern === 'string' && !new RegExp(schema.pattern).test(wartosc)) return `${gdzie}: zły format.`;
  }
  if (typ === 'integer' && !Number.isInteger(wartosc)) return `${gdzie}: oczekiwano liczby całkowitej.`;
  if (typ === 'number' && !(typeof wartosc === 'number' && Number.isFinite(wartosc))) return `${gdzie}: oczekiwano liczby.`;
  if (typ === 'boolean' && typeof wartosc !== 'boolean') return `${gdzie}: oczekiwano true albo false.`;
  if (Array.isArray(schema.enum) && !schema.enum.includes(wartosc)) {
    return `${gdzie}: dozwolone wartości: ${schema.enum.join(', ')}.`;
  }
  return null;
}
