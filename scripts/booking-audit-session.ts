/**
 * Signing in to production for the booking-audit scripts: a session of their own (password
 * in the macOS Keychain, item `filefunky-audyt`), closed alone, so the desktop app stays
 * signed in.
 */
import { execFileSync } from 'child_process';

export const SUPABASE_URL = 'https://xyvltgegptamtlzsdjwo.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_7iJwmFOM5lUI4tOTzbYLcg_VVOS5CXF';
const KEYCHAIN_ITEM = 'filefunky-audyt';

export interface Session {
  jwt: string;
}

export const headers = (jwt: string): Record<string, string> => ({ apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${jwt}` });

export async function signIn(): Promise<Session> {
  const read = (...args: string[]) => execFileSync('security', ['find-generic-password', '-s', KEYCHAIN_ITEM, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  let email: string | undefined;
  let password: string;
  try {
    email = /"acct"<blob>="([^"]+)"/.exec(read())?.[1];
    password = read('-w').replace(/\n$/, '');
  } catch {
    throw new Error(`Brak hasła w Pęku kluczy (pozycja „${KEYCHAIN_ITEM}”) albo pęk jest zablokowany.`);
  }
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = (await res.json()) as { access_token?: string; error_code?: string };
  if (!res.ok || !body.access_token) throw new Error(`Logowanie nieudane: HTTP ${res.status} ${body.error_code ?? ''}`);
  return { jwt: body.access_token };
}

/** Closes this session only; without `scope=local` it would sign the user out everywhere. */
export async function signOut({ jwt }: Session): Promise<void> {
  await fetch(`${SUPABASE_URL}/auth/v1/logout?scope=local`, { method: 'POST', headers: headers(jwt) }).catch(() => undefined);
}
