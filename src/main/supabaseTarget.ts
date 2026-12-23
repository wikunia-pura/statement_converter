/**
 * Which Supabase project this run of the app talks to.
 *
 * Production unless `SUPABASE_URL` names another project — the test database
 * (a local copy of production, docs/TEST_DATABASE.md). People never set it: the
 * installed app always opens on production. A run on another project is a TEST
 * run: it keeps its own data folder (testDatabaseMode.ts), says so on screen, and
 * never pushes a backup to the private backups repo.
 *
 * No Electron in here, so the rule is unit-tested as it is.
 */

export const PRODUCTION_SUPABASE_URL = 'https://xyvltgegptamtlzsdjwo.supabase.co';

// Publishable (anon) key — safe to ship in client code. RLS protects rows;
// only authenticated users can read/write.
export const PRODUCTION_SUPABASE_ANON_KEY = 'sb_publishable_7iJwmFOM5lUI4tOTzbYLcg_VVOS5CXF';

export interface SupabaseTarget {
  url: string;
  anonKey: string;
  /** Any project other than production. */
  test: boolean;
  /** The project's ref — the first label of its host (`xyvltgegptamtlzsdjwo`), or the host for a custom one. */
  projectRef: string;
}

/** A variable that is unset, empty or only spaces counts as unset. */
function envValue(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value = env[name]?.trim();
  return value ? value : undefined;
}

function originOf(url: string): string | null {
  try {
    return new URL(url).origin.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * The project `env` points at. A `SUPABASE_URL` that is not a URL at all still
 * means "not production": it is kept as given and fails at the first request,
 * rather than quietly falling back to the real data.
 */
export function resolveSupabaseTarget(env: NodeJS.ProcessEnv): SupabaseTarget {
  const url = envValue(env, 'SUPABASE_URL') ?? PRODUCTION_SUPABASE_URL;
  const origin = originOf(url);
  const test = origin !== originOf(PRODUCTION_SUPABASE_URL);
  const host = origin ? new URL(origin).hostname : url;
  return {
    url,
    // Without a key of its own, a test project answers "Invalid API key" to the
    // production one — a refusal, never a read of production.
    anonKey: envValue(env, 'SUPABASE_ANON_KEY') ?? PRODUCTION_SUPABASE_ANON_KEY,
    test,
    projectRef: host.endsWith('.supabase.co') ? host.split('.')[0] : host,
  };
}

/** This run's project, fixed at start: the environment does not change under a running app. */
export const SUPABASE_TARGET = resolveSupabaseTarget(process.env);
