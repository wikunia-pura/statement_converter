# Test database

Every build of the app talks to the **production** Supabase project unless told otherwise, so a test
in the app writes the company's data. The test database is a Supabase stack running **locally in
Docker** on the developer's Mac, filled with a **copy of production**: the same schema, the same rows,
the same accounts (same e-mails and passwords) and the same files in Storage. A run started on it is a
*test run*. Refreshing the copy is one command.

## What a test run is

The app is a test run when `SUPABASE_URL` names a project other than production
(`src/main/supabaseTarget.ts`). Nobody sets it in normal use: the installed app opens on production.
A test run:

- keeps its own data folder (`statement-converter-test` next to the real `statement-converter` in
  `~/Library/Application Support`): session, settings, notification inbox, caches and local backups —
  so it starts **without the machine-local settings**, among them the SMTP mailbox: the Mailing module
  cannot send real mail until someone types a mailbox in;
- logs to `main-test.log` instead of `main.log`;
- shows an amber frame round the window, a **BAZA TESTOWA** label on the login screen and in the footer,
  `[TEST]` in the window title and `TEST` next to the menu-bar icon; `<html data-supabase="test">` lets
  a script driving the app check where it is before it writes;
- never pushes a backup to the private backups repo, and never registers itself to start at login;
- can run next to the real app (the single-instance lock lives in the data folder).

The copy holds real data (people, accounts, `app_config` with the AI key). It stays on this Mac: the
local stack listens on `127.0.0.1` only, and the dumps live in
`~/Library/Application Support/filefunky-test-db/` (readable by this user only, the newest two kept).
Anything that leaves the machine from a test run — an e-mail, a ZUS or e-Deklaracje submission, a
message to the shared mailbox — reaches real people, exactly as from production.

## Setting it up (once per Mac)

1. Tools: `brew install colima docker supabase/tap/supabase`. Docker runs in a Colima VM; do not
   `brew services start colima` (that writes a login item) — the scripts start it when needed.
   If image pulls fail with `docker-credential-desktop: executable file not found`, remove the
   `"credsStore": "desktop"` line from `~/.docker/config.json` (left over from Docker Desktop).
2. `npm run test-db:start` — starts Colima and the local Supabase (the first start downloads the
   images, a few minutes) and writes its address and publishable key to
   `~/.config/filefunky/test-db.env`, where `npm run app:test-db` reads them.
3. `npm run test-db:set-prod-url` — paste the production connection string: Supabase dashboard →
   the project → **Connect** → *Session pooler* URI, with `[YOUR-PASSWORD]` replaced by the database
   password. It is kept in the macOS Keychain (item `filefunky-prod-db`), never in a file.
4. `npm run test-db:sync` — the first copy of production (below).

The local project's configuration is `testdb/supabase/config.jsonc` (sign-ups off like production; no
edge functions, analytics or vector buckets). Never `supabase link` that folder: the scripts refuse to
reset a linked one.

## Copying production — `npm run test-db:sync`

1. **Dump** production with `supabase db dump` (roles, schema, data — `pg_dump` underneath, a read-only
   transaction). That dump leaves out the schemas Supabase manages (`auth`, `storage`), and with them
   what our migrations put there: the `sync_app_user_*` triggers on `auth.users` and the RLS policies of
   the Storage buckets. A catalogue query writes those out as DDL (`managed-extras.sql`) beside the dump.
2. **Wipe** the local database (`supabase db reset`, local only).
3. **Restore** the dump (and `managed-extras.sql`) into the local database container, in one transaction.
4. **Files**: every object in production Storage that is not here yet is downloaded (GET, with the
   access token of the signed-in production app on this Mac — read from its session file, never
   refreshed) and written into the local Storage volume where the restored row expects it. Files stay
   across syncs, so after the first copy only new files are downloaded. Without a signed-in FileFunky
   the step is skipped with a note; `npm run test-db:files` runs it on its own later.

Production is only ever read. Variants:

- `npm run test-db:sync -- --no-files` — the database only;
- `npm run test-db:sync -- --keep-dump` — restore the last dump again (back to the copy's state after a
  test messed it up) without reading production;
- `npm run test-db:status` — what runs and when the copy was taken;
- `npm run test-db:stop` (`-- --all` also stops Colima) — the copy stays in the Docker volume.

Studio for the local database: http://127.0.0.1:54323.

## Running the app on it

- Packaged app (macOS): `npm run app:test-db` starts `release/mac-arm64/FileFunky.app` (or
  `/Applications/FileFunky.app`, or a path given as the argument) on the test database. It refuses a
  build without the test mode (one from before it, e.g. an older installed release). Arguments that
  start with `--` go to the app, e.g. `npm run app:test-db -- --remote-debugging-port=9333`; `-g` starts
  it in the background without taking the focus.
- Development: `SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY=<key from test-db.env> npm run dev`.

Sign in with your production e-mail and password: the accounts came with the copy.

## Trying a migration before production

A new `supabase/*.sql` migration is run on the test database first:

```
npm run test-db:sync -- --keep-dump     # (or a fresh sync) — the production state
npm run test-db:sql -- supabase/<new-migration>.sql
```

then the app on it. If it goes wrong, `--keep-dump` puts the production state back in a minute.
