-- Adresy — documents of a community: for now the resolutions electing its board
-- ("uchwała o wyborze zarządu"), kept as scans next to the board in Adresy.
--
-- Run this in Supabase (SQL Editor → New Query → paste → Run) BEFORE tagging the
-- release, and run supabase/restore-transakcja.sql again afterwards: a backup
-- carries the new table, and the restore function refuses a table it does not
-- know. Without this file Adresy works as before — the list of resolutions is
-- simply not shown (a missing table turns the feature off quietly).
-- Requires `schema.sql` (adresy) first.
--
-- Safe to re-run.

-- ============================================================
-- 1. The files — a private bucket, 10 MB per file
-- ============================================================
-- Private: files are read through the signed-in session, never a public URL.
-- The app takes PDF, JPG and PNG and checks the bytes; the size cap is enforced
-- here as well, so a modified client cannot exceed it. Object names are a uuid
-- plus the extension, never the file's own name.
--
-- The bucket holds the ONLY copy of a scan (like `zadania-zalaczniki`): the
-- automatic clean-up of `archiwum` never touches it, and a backup carries the
-- rows below but not the bytes. It counts towards the plan's 1 GB of Storage —
-- a scan is 0.2–0.5 MB, so a few hundred of them are a few hundred MB at most.
insert into storage.buckets (id, name, public, file_size_limit)
values ('adresy-dokumenty', 'adresy-dokumenty', false, 10485760)
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760,
      allowed_mime_types = null;

-- Same model as every other table: any signed-in user reads and writes.
drop policy if exists "adresy_dokumenty_authenticated_all" on storage.objects;
create policy "adresy_dokumenty_authenticated_all" on storage.objects
  for all to authenticated
  using (bucket_id = 'adresy-dokumenty')
  with check (bucket_id = 'adresy-dokumenty');

-- ============================================================
-- 2. What each file is — one row per document
-- ============================================================
-- A document belongs to its community: deleting the community deletes its rows
-- (the app removes their files from the bucket just before). The community's
-- NAME is kept next to the id, as on the dashboard's tables, so a restore that
-- cannot find the id still finds the community.
create table if not exists public.adresy_dokumenty (
  id              bigint      generated always as identity primary key,
  adres_id        bigint      not null references public.adresy(id) on delete cascade,
  adres_nazwa     text        not null,
  -- What the document is. One kind so far; another is one line here.
  rodzaj          text        not null default 'uchwala_zarzad'
                  check (rodzaj in ('uchwala_zarzad')),
  -- The file's own name — what it is shown and saved under.
  nazwa           text        not null,
  -- The resolution's number as written on it ("9/2023"), and the day it is dated.
  numer           text        not null default '',
  data_dokumentu  date,
  -- The object in the bucket above, and its size in bytes.
  obiekt          text        not null unique,
  rozmiar         bigint      not null default 0,
  dodany_by       text        not null default '',
  dodany_at       timestamptz not null default now()
);

create index if not exists adresy_dokumenty_adres_idx on public.adresy_dokumenty (adres_id);

alter table public.adresy_dokumenty enable row level security;

drop policy if exists "authenticated_all" on public.adresy_dokumenty;
create policy "authenticated_all" on public.adresy_dokumenty
  for all to authenticated using (true) with check (true);
