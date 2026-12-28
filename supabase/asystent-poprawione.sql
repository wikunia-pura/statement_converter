-- Asystent AI: an answer from Administracja's "Do poprawy" list marked as dealt
-- with ("Poprawione") — when, and by whom. Null = still to fix.
-- Run in Supabase: SQL Editor → New Query → paste → Run. Idempotent — safe to
-- run again. Needs supabase/asystent.sql first. restore-transakcja.sql does not
-- change: the restore reads the table's columns by itself.
--
-- Until this is run the list works as before; only the "Poprawione" button
-- answers with the name of this file.

alter table public.asystent_wiadomosci
  add column if not exists poprawione_at timestamptz,
  add column if not exists poprawione_by text not null default '';
