-- Księgowania — "Kontrola księgowań": the PDFs of the booking audit, one per
-- employee and period, listed above the filters of the Księgowania screen.
--
-- Run this in Supabase (SQL Editor → New Query → paste → Run) BEFORE tagging the
-- release, and run supabase/restore-transakcja.sql again afterwards: a backup
-- carries the new table, and the restore function refuses a table it does not
-- know. Without this file Księgowania works as before — the bar is not shown.
--
-- Safe to re-run.

-- ============================================================
-- 1. The files — a private bucket, PDF only, 10 MB per file
-- ============================================================
-- Private: files are read through the signed-in session, never a public URL.
-- Object names are a uuid plus ".pdf". A backup carries the rows below but not
-- the bytes; a PDF weighs 0.1–0.5 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kontrole-ksiegowan', 'kontrole-ksiegowan', false, 10485760, array['application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760,
      allowed_mime_types = array['application/pdf'];

-- Same model as every other table: any signed-in user reads and writes.
drop policy if exists "kontrole_ksiegowan_authenticated_all" on storage.objects;
create policy "kontrole_ksiegowan_authenticated_all" on storage.objects
  for all to authenticated
  using (bucket_id = 'kontrole-ksiegowan')
  with check (bucket_id = 'kontrole-ksiegowan');

-- ============================================================
-- 2. What each file is — one row per PDF
-- ============================================================
-- The rows come from scripts/booking-audit-pdf.ts --upload; the app only opens
-- the PDF and sets or clears the "zrobione" mark.
create table if not exists public.ksiegowania_kontrole (
  id           bigint      generated always as identity primary key,
  -- Whose bookings the PDF is about: the e-mail they sign in with.
  email        text        not null,
  -- The period as people read it ("17–28 grudnia 2026").
  okres        text        not null,
  -- The file's own name — what it is shown under.
  nazwa        text        not null,
  -- The object in the bucket above, and its size in bytes.
  obiekt       text        not null unique,
  rozmiar      bigint      not null default 0,
  dodany_at    timestamptz not null default now(),
  -- When and by whom it was marked done; null = still to go through.
  zrobione_at  timestamptz,
  zrobione_by  text        not null default '',
  -- The same PDF sent again replaces the previous one.
  unique (email, nazwa)
);

alter table public.ksiegowania_kontrole enable row level security;

drop policy if exists "authenticated_all" on public.ksiegowania_kontrole;
create policy "authenticated_all" on public.ksiegowania_kontrole
  for all to authenticated using (true) with check (true);
