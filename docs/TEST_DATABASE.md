# Test database

Every build of the app talks to the **production** Supabase project unless told otherwise, so a test
in the app writes the company's data. The test database is a second, separate Supabase project with
the same schema and no data. A run started on it is a *test run*.

## What a test run is

The app is a test run when `SUPABASE_URL` names a project other than production
(`src/main/supabaseTarget.ts`). Nobody sets it in normal use: the installed app opens on production.
A test run:

- keeps its own data folder (`statement-converter-test` next to the real `statement-converter` in
  `~/Library/Application Support`): session, settings, notification inbox, caches and local backups;
- logs to `main-test.log` instead of `main.log`;
- shows an amber frame round the window, a **BAZA TESTOWA** label on the login screen and in the footer,
  `[TEST]` in the window title and `TEST` next to the menu-bar icon; `<html data-supabase="test">` lets
  a script driving the app check where it is before it writes;
- never pushes a backup to the private backups repo, and never registers itself to start at login;
- can run next to the real app (the single-instance lock lives in the data folder).

## Setting up the test project (once)

1. Create a new project in Supabase (free tier is enough).
2. SQL Editor → New query → paste the whole of `supabase/test-project-setup.sql` → Run.
3. Authentication → Sign In / Providers → Email: turn sign-ups off. Authentication → Users → Add user →
   Create new user, with *Auto Confirm User* on.
4. Optional: the `app_config` rows (Administracja password, AI key) — see the end of the setup file.
5. Project Settings → API: copy the project URL and the publishable key into
   `~/.config/filefunky/test-db.env`:

   ```
   SUPABASE_URL=https://<test project ref>.supabase.co
   SUPABASE_ANON_KEY=sb_publishable_...
   ```

   Keep it out of `config/`: everything there is packed into the app.

## Running on it

- Packaged app (macOS): `npm run app:test-db` starts `release/mac-arm64/FileFunky.app` (or
  `/Applications/FileFunky.app`, or a path given as the argument) on the test project. It refuses a
  build without the test mode (one from before it, e.g. an older installed release). Arguments that
  start with `--` go to the app, e.g. `npm run app:test-db -- --remote-debugging-port=9333`; `-g` starts
  it in the background without taking the focus.
- Development: `SUPABASE_URL=… SUPABASE_ANON_KEY=… npm run dev`.

## Keeping it in step with production

`supabase/test-project-setup.sql` is generated from the migrations by `npm run db:test-setup`
(`scripts/test-db-setup.ts`). A new migration goes into `SETUP_FILES` there, in dependency order — or
into `DATA_ONLY_FILES` when it only fixes production data — and the setup file is generated again.
`scripts/test-db-setup.test.ts` fails while a migration is in neither list, while the setup file is
stale, or when a table is used before the file that creates it.

To bring an existing test project up to date, run the whole setup file again: it is idempotent, and
unlike a lone migration it also repeats the epilogue's grants.

If every table answers 404 or "relation does not exist" through the API although the setup ran, check
Project Settings → Data API: the `public` schema must be exposed.
