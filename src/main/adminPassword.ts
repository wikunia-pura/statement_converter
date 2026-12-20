/**
 * The password in front of Settings → Administracja.
 *
 * A lock against a stray click, not data protection: what the section changes is
 * guarded by Supabase's own rights, unchanged. The password itself never ships —
 * the repo and its releases are public — only its scrypt hash sits in Supabase
 * `app_config` under `admin_password`, as one value:
 *
 *   scrypt$<salt, base64>$<hash, base64>
 *
 * Main reads the row and compares; the renderer only ever learns yes or no.
 * To set or change the password, compute the value on any machine:
 *
 *   node -e "const c=require('crypto'),s=c.randomBytes(16);process.stdout.write('scrypt$'+s.toString('base64')+'$'+c.scryptSync(process.argv[1],s,32).toString('base64')+'\n')" '<password>'
 *
 * and paste it in the Supabase SQL editor (signed-in users can only read app_config):
 *
 *   insert into public.app_config (key, value) values ('admin_password', '<value>')
 *     on conflict (key) do update set value = excluded.value, updated_at = now();
 */
import { randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import { hasAppErrorCode } from '../shared/app-errors';

/** The app_config key holding the hash. */
export const ADMIN_PASSWORD_KEY = 'admin_password';

const KEY_LENGTH = 32;

/** The stored value for `password` (a fresh salt unless one is given). */
export function hashAdminPassword(password: string, salt: Buffer = randomBytes(16)): string {
  return `scrypt$${salt.toString('base64')}$${scryptSync(password, salt, KEY_LENGTH).toString('base64')}`;
}

/**
 * Whether `password` matches the stored value; `null` when the value is not one this
 * code wrote (the row was pasted wrong) — the caller refuses then, it never lets in.
 * Surrounding whitespace and quotes, the usual paste damage on app_config rows, are ignored.
 */
export function checkAdminPassword(password: string, stored: string): boolean | null {
  const parts = stored.trim().replace(/^['"]|['"]$/g, '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return null;
  const salt = Buffer.from(parts[1], 'base64');
  const expected = Buffer.from(parts[2], 'base64');
  if (salt.length < 8 || expected.length !== KEY_LENGTH) return null;
  return timingSafeEqual(scryptSync(password, salt, KEY_LENGTH), expected);
}

// postgrest-js turns a fetch that threw into `TypeError: fetch failed` (the cause's
// code, when there is one, rides along); the client's own guard answers a refresh
// it could not make with the `cloudUnreachable` refusal.
const UNREACHABLE =
  /fetch failed|Failed to fetch|\b(ETIMEDOUT|ECONNRESET|ECONNREFUSED|ECONNABORTED|ENOTFOUND|EAI_AGAIN|ENETUNREACH|ENETDOWN|EHOSTUNREACH)\b/;

/** Whether reading the hash failed only because the server could not be reached — worth a quiet "try again". */
export function isServerUnreachable(message: string): boolean {
  return hasAppErrorCode(message, 'cloudUnreachable') || UNREACHABLE.test(message);
}

/**
 * Who opened Administracja while the app runs — held here too, so main can refuse an admin-only
 * write that did not come through the password (the renderer's lock is only a UI one). Memory only,
 * tied to the mailbox like the renderer's `unlockedFor`.
 */
let adminUnlockedFor: string | null = null;

export function markAdminUnlocked(email: string): void {
  adminUnlockedFor = email.trim() || null;
}

export function isAdminUnlockedFor(email: string): boolean {
  return adminUnlockedFor !== null && adminUnlockedFor === email.trim();
}
