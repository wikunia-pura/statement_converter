import { describe, it, expect } from 'vitest';
import { checkAdminPassword, hashAdminPassword, isServerUnreachable } from './adminPassword';
import { AppError } from '../shared/app-errors';

// A made-up password: the real one lives only as a hash in Supabase.
const PASSWORD = 'przykladowe-haslo-42';

describe('admin password hash', () => {
  const stored = hashAdminPassword(PASSWORD);

  it('the right password matches, any other does not', () => {
    expect(checkAdminPassword(PASSWORD, stored)).toBe(true);
    expect(checkAdminPassword('przykladowe-haslo-43', stored)).toBe(false);
    expect(checkAdminPassword('', stored)).toBe(false);
    expect(checkAdminPassword(` ${PASSWORD}`, stored)).toBe(false);
  });

  it('a fresh salt every time: the same password stores differently', () => {
    const again = hashAdminPassword(PASSWORD);
    expect(again).not.toBe(stored);
    expect(checkAdminPassword(PASSWORD, again)).toBe(true);
  });

  it('a fixed salt gives a fixed value', () => {
    const salt = Buffer.alloc(16, 7);
    expect(hashAdminPassword(PASSWORD, salt)).toBe(hashAdminPassword(PASSWORD, salt));
  });

  it('paste damage around the value (spaces, newline, quotes) is ignored', () => {
    expect(checkAdminPassword(PASSWORD, `  ${stored}\n`)).toBe(true);
    expect(checkAdminPassword(PASSWORD, `'${stored}'`)).toBe(true);
    expect(checkAdminPassword(PASSWORD, `"${stored}"`)).toBe(true);
  });

  it('a value this code did not write is refused as malformed, never let in', () => {
    expect(checkAdminPassword(PASSWORD, PASSWORD)).toBeNull();
    expect(checkAdminPassword(PASSWORD, '')).toBeNull();
    expect(checkAdminPassword(PASSWORD, stored.replace(/^scrypt/, 'sha256'))).toBeNull();
    expect(checkAdminPassword(PASSWORD, stored.split('$').slice(0, 2).join('$'))).toBeNull();
    expect(checkAdminPassword(PASSWORD, `${stored}$extra`)).toBeNull();
    // Hash cut short (a partial paste).
    expect(checkAdminPassword(PASSWORD, stored.slice(0, -8))).toBeNull();
    // Salt too short to be one this code wrote.
    expect(checkAdminPassword(PASSWORD, `scrypt$AAAA$${stored.split('$')[2]}`)).toBeNull();
  });
});

describe('isServerUnreachable', () => {
  it('a fetch that never reached the server', () => {
    expect(isServerUnreachable('getAppConfigValue(admin_password): TypeError: fetch failed')).toBe(true);
    expect(isServerUnreachable('getaddrinfo ENOTFOUND xyz.supabase.co')).toBe(true);
    expect(isServerUnreachable('connect ETIMEDOUT 1.2.3.4:443')).toBe(true);
    expect(isServerUnreachable(`getAppConfigValue(admin_password): ${new AppError('cloudUnreachable').message}`)).toBe(true);
  });

  it('a real failure is not passed off as a network blip', () => {
    expect(isServerUnreachable(`getAppConfigValue(admin_password): ${new AppError('sessionExpired').message}`)).toBe(false);
    expect(isServerUnreachable('getAppConfigValue(admin_password): permission denied for table app_config')).toBe(false);
  });
});
