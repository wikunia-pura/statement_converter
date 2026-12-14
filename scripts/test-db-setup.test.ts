import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';
import {
  buildTestProjectSetup,
  DATA_ONLY_FILES,
  listMigrationFiles,
  OUTPUT_FILE,
  readMigration,
  SETUP_FILES,
  stripSqlComments,
  SUPABASE_DIR,
} from './test-db-setup';

const REGENERATE = 'Run `npm run db:test-setup` and commit supabase/test-project-setup.sql.';

const SRC_DIR = path.resolve(__dirname, '..', 'src');

/** Every .ts/.tsx source of the app, tests left out. */
function appSources(dir: string = SRC_DIR): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return appSources(full);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

function matchesIn(text: string, re: RegExp): string[] {
  return [...text.matchAll(re)].map((m) => m[1]);
}

const generated = buildTestProjectSetup();
const executable = stripSqlComments(generated);

/** Where each public table or view is created first, as an offset into the executable SQL. */
const createdAt = new Map<string, number>();
for (const m of executable.matchAll(
  /create\s+(?:table\s+if\s+not\s+exists|(?:or\s+replace\s+)?view)\s+public\.(\w+)/gi,
)) {
  if (!createdAt.has(m[1])) createdAt.set(m[1], m.index);
}
const createdFunctions = new Set(matchesIn(executable, /create\s+or\s+replace\s+function\s+public\.(\w+)/gi));

describe('supabase/test-project-setup.sql', () => {
  it('covers every migration in supabase/ — each in exactly one list', () => {
    const listed = [...SETUP_FILES, ...Object.keys(DATA_ONLY_FILES)];
    const onDisk = listMigrationFiles();
    const unlisted = onDisk.filter((f) => !listed.includes(f));
    expect(
      unlisted,
      `Add each of these to SETUP_FILES (a schema change, in dependency order) or DATA_ONLY_FILES (a one-off fix of production data) in scripts/test-db-setup.ts. ${REGENERATE}`,
    ).toEqual([]);
    expect(listed.filter((f) => !onDisk.includes(f)), 'Listed, but not in supabase/').toEqual([]);
    expect(listed.filter((f, i) => listed.indexOf(f) !== i), 'Listed twice').toEqual([]);
  });

  it('leaves out only files that change no schema', () => {
    const ddl = /\b(?:create|alter|drop)\s+(?:table|(?:unique\s+)?index|(?:or\s+replace\s+)?(?:view|function)|policy|trigger)\b|\badd\s+column\b|\bgrant\b|\brevoke\b/i;
    for (const file of Object.keys(DATA_ONLY_FILES)) {
      expect(ddl.test(stripSqlComments(readMigration(file))), `supabase/${file} changes the schema — move it to SETUP_FILES`).toBe(false);
    }
  });

  it('is up to date with the migrations', () => {
    // CRLF on a Windows checkout (the CI runs the tests there too); the sources are read the same way.
    const committed = fs.readFileSync(path.join(SUPABASE_DIR, OUTPUT_FILE), 'utf8').replace(/\r\n/g, '\n');
    expect(committed === generated, `supabase/${OUTPUT_FILE} is stale. ${REGENERATE}`).toBe(true);
  });

  it('creates every table before a statement alters it, points at it or reads it', () => {
    const tooEarly: string[] = [];
    for (const m of executable.matchAll(
      /\b(?:alter\s+table|references|update|insert\s+into|delete\s+from|from|join|on)\s+public\.(\w+)/gi,
    )) {
      const created = createdAt.get(m[1]);
      if (created === undefined || created > m.index) tooEarly.push(`${m[0].replace(/\s+/g, ' ')} (offset ${m.index})`);
    }
    expect(tooEarly, 'Reorder SETUP_FILES so that the file creating the table comes first').toEqual([]);
  });

  it('has every table, view, function and bucket the app uses', () => {
    const sources = appSources().map((f) => fs.readFileSync(f, 'utf8'));
    const tables = new Set(sources.flatMap((s) => matchesIn(s, /\.from\(['"]([a-z_]+)['"]\)/g)));
    const rpcs = new Set(sources.flatMap((s) => matchesIn(s, /\.rpc\(['"]([a-z_]+)['"]/g)));
    const buckets = new Set(sources.flatMap((s) => matchesIn(s, /\b[A-Z_]+_BUCKET\s*=\s*'([^']+)'/g)));
    // A table missing here is one a migration file never created: production got it some other way.
    expect([...tables].filter((t) => !createdAt.has(t)), 'Read by the app, created by no migration').toEqual([]);
    expect([...rpcs].filter((f) => !createdFunctions.has(f)), 'Called by the app, created by no migration').toEqual([]);
    expect(buckets.size).toBeGreaterThan(0);
    for (const bucket of buckets) {
      expect(executable, `Storage bucket "${bucket}" is created by no migration`).toMatch(
        new RegExp(`insert\\s+into\\s+storage\\.buckets[^;]*'${bucket}'`, 'i'),
      );
    }
  });

  it('has every table the restore function writes', () => {
    const restore = readMigration('restore-transakcja.sql');
    const order = matchesIn(restore, /\['([a-z_]+)',\s*'(?:scal|zastap|klucz|nazwy)'\]/g);
    expect(order.length).toBeGreaterThan(30);
    expect(order.filter((t) => !createdAt.has(t))).toEqual([]);
  });

  it('explains every app_config row the app reads', () => {
    const keys = appSources()
      .map((f) => fs.readFileSync(f, 'utf8'))
      .flatMap((s) => [
        ...matchesIn(s, /getAppConfigValue\('([a-z_]+)'\)/g),
        ...matchesIn(s, /ADMIN_PASSWORD_KEY\s*=\s*'([a-z_]+)'/g),
      ]);
    expect(new Set(keys)).toEqual(new Set(['admin_password', 'anthropic_api_key']));
    for (const key of keys) expect(generated).toContain(`values ('${key}', '<PASTE_`);
  });

  it('carries no secret', () => {
    expect(generated).not.toMatch(/sk-ant-[\w-]{8,}|scrypt\$[A-Za-z0-9+/]{8,}|gh[pousr]_\w{20,}|github_pat_\w+|sb_secret_\w+|eyJ[\w-]{20,}\./);
  });

  it('refuses a migration whose last statement has no semicolon', () => {
    const read = (file: string) => (file === 'zadania.sql' ? 'create table public.x (id int)\n-- done\n' : readMigration(file));
    expect(() => buildTestProjectSetup(read)).toThrow(/zadania\.sql/);
  });
});
