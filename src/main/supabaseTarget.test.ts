import { describe, expect, it } from 'vitest';
import { PRODUCTION_SUPABASE_ANON_KEY, PRODUCTION_SUPABASE_URL, resolveSupabaseTarget } from './supabaseTarget';

describe('resolveSupabaseTarget', () => {
  it('is production when nothing is set', () => {
    expect(resolveSupabaseTarget({})).toEqual({
      url: PRODUCTION_SUPABASE_URL,
      anonKey: PRODUCTION_SUPABASE_ANON_KEY,
      test: false,
      projectRef: 'xyvltgegptamtlzsdjwo',
    });
  });

  it('treats an empty or blank variable as unset', () => {
    const target = resolveSupabaseTarget({ SUPABASE_URL: '', SUPABASE_ANON_KEY: '   ' });
    expect(target.url).toBe(PRODUCTION_SUPABASE_URL);
    expect(target.anonKey).toBe(PRODUCTION_SUPABASE_ANON_KEY);
    expect(target.test).toBe(false);
  });

  it('is still production for the production URL written another way', () => {
    for (const url of [`${PRODUCTION_SUPABASE_URL}/`, ' HTTPS://XYVLTGEGPTAMTLZSDJWO.supabase.co ']) {
      expect(resolveSupabaseTarget({ SUPABASE_URL: url }).test).toBe(false);
    }
  });

  it('is a test run on any other project, with that project’s key', () => {
    const target = resolveSupabaseTarget({
      SUPABASE_URL: 'https://abcdefghijklmnop.supabase.co',
      SUPABASE_ANON_KEY: 'sb_publishable_test',
    });
    expect(target).toEqual({
      url: 'https://abcdefghijklmnop.supabase.co',
      anonKey: 'sb_publishable_test',
      test: true,
      projectRef: 'abcdefghijklmnop',
    });
  });

  it('names a local or custom host by the host itself', () => {
    expect(resolveSupabaseTarget({ SUPABASE_URL: 'http://127.0.0.1:54321' })).toMatchObject({
      test: true,
      projectRef: '127.0.0.1',
    });
  });

  it('never falls back to production for a URL it cannot read', () => {
    const target = resolveSupabaseTarget({ SUPABASE_URL: 'not a url' });
    expect(target.test).toBe(true);
    expect(target.url).toBe('not a url');
  });
});
