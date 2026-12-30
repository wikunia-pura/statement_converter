-- Księgowania — "Kontrola księgowań AI": who takes care of each PDF.
--
-- Run this in Supabase (SQL Editor → New Query → paste → Run) BEFORE tagging the
-- release. Requires ksiegowania-kontrole.sql. restore-transakcja.sql does not
-- have to be run again: the table is already on its list, and it reads the
-- columns from the database. Until this file is run the list works as before,
-- without the person picker and the "Niepodjęte" filter.
--
-- Safe to re-run.

-- The person's mailbox, as on tasks (`zadania.przypisany_email`); null = nobody
-- has taken it yet. `email` stays what it was: whose bookings the PDF is about.
alter table public.ksiegowania_kontrole
  add column if not exists przypisany_email text;

-- The app reads the new column at once, without waiting for the API to notice it.
notify pgrst, 'reload schema';
