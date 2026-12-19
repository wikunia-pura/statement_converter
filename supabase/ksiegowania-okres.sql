-- Księgowania: the days a converted statement covers
-- Run once in Supabase: SQL Editor → New Query → paste → Run. Idempotent.
--
-- A statement posted for only part of a month ("niepełny miesiąc") leaves the
-- community looking done while days are still missing. The conversion now
-- records the first and last day of its statement (read from the transactions),
-- so the Pulpit can show the period of every booking and flag the months that
-- are not covered in full. Older rows are filled in by the app from the source
-- file where it is still readable; until then the Pulpit falls back to the
-- period of the pinned statement the conversion belongs to.

alter table public.ksiegowania_konwersje
  add column if not exists period_from date,
  add column if not exists period_to date;
