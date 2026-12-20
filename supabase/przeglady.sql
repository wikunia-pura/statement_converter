-- Przeglądy — the inspections every community must have done (chimney sweep,
-- gas, electrical, building…): a dictionary of inspection kinds the office
-- defines itself, the inspections done (date, next deadline, contractor, notes,
-- attachments) and per-community settings of each kind ("does not apply", a
-- deadline set by hand).
--
-- Run this in Supabase (SQL Editor → New Query → paste → Run) BEFORE tagging the
-- release, and run supabase/restore-transakcja.sql again afterwards: a backup
-- carries the new tables, and the restore function refuses a table it does not
-- know. Without this file the Przeglądy view only says the module is not set up
-- yet (a missing table turns the feature off quietly).
-- Requires `schema.sql` (adresy) first.
--
-- Safe to re-run.

-- ============================================================
-- 1. The attachments — a private bucket, 20 MB per file
-- ============================================================
-- Private: files are read through the signed-in session, never a public URL.
-- The app takes PDF, JPG and PNG and checks the bytes; the size cap is enforced
-- here as well. Object names are a uuid plus the extension, never the file's
-- own name.
--
-- The bucket holds the ONLY copy of a protocol (like `adresy-dokumenty`): the
-- automatic clean-up of `archiwum` never touches it, and a backup carries the
-- rows below but not the bytes.
insert into storage.buckets (id, name, public, file_size_limit)
values ('przeglady-zalaczniki', 'przeglady-zalaczniki', false, 20971520)
on conflict (id) do update
  set public = false,
      file_size_limit = 20971520,
      allowed_mime_types = null;

drop policy if exists "przeglady_zalaczniki_authenticated_all" on storage.objects;
create policy "przeglady_zalaczniki_authenticated_all" on storage.objects
  for all to authenticated
  using (bucket_id = 'przeglady-zalaczniki')
  with check (bucket_id = 'przeglady-zalaczniki');

-- ============================================================
-- 2. The kinds of inspection — the office's own dictionary
-- ============================================================
-- `okres_miesiace`: how often the inspection is due (12 = every year); null
-- when it has no fixed cycle — the next deadline is then typed by hand.
-- `dni_ostrzezenia`: how many days before the deadline a community shows as
-- "due soon".
create table if not exists public.przeglady_typy (
  id               bigint      generated always as identity primary key,
  nazwa            text        not null,
  okres_miesiace   integer     check (okres_miesiace is null or okres_miesiace between 1 and 120),
  dni_ostrzezenia  integer     not null default 30 check (dni_ostrzezenia between 0 and 365),
  opis             text        not null default '',
  kolejnosc        integer     not null default 0,
  created_by       text        not null default '',
  created_at       timestamptz not null default now()
);

-- One kind per name, whatever the letter case.
create unique index if not exists przeglady_typy_nazwa_key on public.przeglady_typy (lower(btrim(nazwa)));

alter table public.przeglady_typy enable row level security;

drop policy if exists "authenticated_all" on public.przeglady_typy;
create policy "authenticated_all" on public.przeglady_typy
  for all to authenticated using (true) with check (true);

-- ============================================================
-- 3. The inspections done — one row per inspection
-- ============================================================
-- Deleting a kind deletes its inspections, deleting a community its own (the
-- app removes their attachment files just before). The community's NAME is
-- kept next to the id, so a restore that cannot find the id still finds it.
create table if not exists public.przeglady (
  id                 bigint      generated always as identity primary key,
  typ_id             bigint      not null references public.przeglady_typy(id) on delete cascade,
  adres_id           bigint      not null references public.adresy(id) on delete cascade,
  adres_nazwa        text        not null,
  data_przegladu     date        not null,
  -- When the next one is due: the date plus the kind's cycle, or typed by hand.
  termin_nastepnego  date,
  wykonawca          text        not null default '',
  opis               text        not null default '',
  dodany_by          text        not null default '',
  dodany_at          timestamptz not null default now(),
  zmieniony_by       text        not null default '',
  zmieniony_at       timestamptz not null default now()
);

create index if not exists przeglady_typ_adres_idx on public.przeglady (typ_id, adres_id);
create index if not exists przeglady_adres_idx on public.przeglady (adres_id);

alter table public.przeglady enable row level security;

drop policy if exists "authenticated_all" on public.przeglady;
create policy "authenticated_all" on public.przeglady
  for all to authenticated using (true) with check (true);

-- ============================================================
-- 4. The attachments of an inspection (protocols, photos)
-- ============================================================
create table if not exists public.przeglady_zalaczniki (
  id           bigint      generated always as identity primary key,
  przeglad_id  bigint      not null references public.przeglady(id) on delete cascade,
  -- The file's own name — what it is shown and saved under.
  nazwa        text        not null,
  -- The object in the bucket above, and its size in bytes.
  obiekt       text        not null unique,
  rozmiar      bigint      not null default 0,
  dodany_by    text        not null default '',
  dodany_at    timestamptz not null default now()
);

create index if not exists przeglady_zalaczniki_przeglad_idx on public.przeglady_zalaczniki (przeglad_id);

alter table public.przeglady_zalaczniki enable row level security;

drop policy if exists "authenticated_all" on public.przeglady_zalaczniki;
create policy "authenticated_all" on public.przeglady_zalaczniki
  for all to authenticated using (true) with check (true);

-- ============================================================
-- 5. A community's settings for one kind
-- ============================================================
-- `nie_dotyczy`: the kind does not apply to this community (no gas, no lift) —
-- it leaves the deadlines. `termin_reczny`: a deadline set by hand (the next
-- inspection is booked, or the last one was done before the app knew it); it
-- wins over the one counted from the inspections until the next inspection is
-- recorded, which clears it.
create table if not exists public.przeglady_wspolnoty (
  id             bigint      generated always as identity primary key,
  typ_id         bigint      not null references public.przeglady_typy(id) on delete cascade,
  adres_id       bigint      not null references public.adresy(id) on delete cascade,
  adres_nazwa    text        not null,
  nie_dotyczy    boolean     not null default false,
  termin_reczny  date,
  zmieniony_by   text        not null default '',
  zmieniony_at   timestamptz not null default now(),
  unique (typ_id, adres_id)
);

create index if not exists przeglady_wspolnoty_adres_idx on public.przeglady_wspolnoty (adres_id);

alter table public.przeglady_wspolnoty enable row level security;

drop policy if exists "authenticated_all" on public.przeglady_wspolnoty;
create policy "authenticated_all" on public.przeglady_wspolnoty
  for all to authenticated using (true) with check (true);
