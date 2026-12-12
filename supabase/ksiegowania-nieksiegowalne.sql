-- Księgowania: a community marked "nieksięgowalna" for a month
-- Run in Supabase: SQL Editor → New Query → paste → Run. Idempotent — safe to
-- run again, and running it again is how a database that has the first version
-- of the table (with a note on each mark) loses the columns nothing reads now.
-- Run supabase/restore-transakcja.sql again too: a restore names every table it
-- writes, and the restore function refuses a table it does not know.
--
-- One row = one community that has nothing to post in ONE month — the bank sent
-- no statement, the account was closed, the community is between managers. Why
-- goes in an ordinary posting note (ksiegowania_uwagi), not on the mark. Like
-- the assignments, it is about the dashboard's month: in the next month the
-- community is back on the list as usual.
--
-- The dashboard counts a marked community only under its own tile
-- ("Nieksięgowalne"): it no longer stands among the communities still to post,
-- and it leaves the month's progress bar.
--
-- Like the other dashboard tables it keeps the community's NAME next to its id:
-- the id is the convenience link, the name is what survives a backup restore,
-- which renumbers `adresy`.

create table if not exists public.ksiegowania_nieksiegowalne (
  id          bigint      generated always as identity primary key,
  month_key   text        not null,
  adres_id    bigint      references public.adresy(id) on delete set null,
  adres_nazwa text        not null,
  -- Who marked it, and when.
  created_by  text,
  created_at  timestamptz not null default now(),
  -- A community is marked once per month.
  unique (month_key, adres_nazwa)
);

-- The first version kept a note on the mark; a posting note does that now.
alter table public.ksiegowania_nieksiegowalne drop column if exists notatka;
alter table public.ksiegowania_nieksiegowalne drop column if exists updated_by;
alter table public.ksiegowania_nieksiegowalne drop column if exists updated_at;

create index if not exists ksiegowania_nieksiegowalne_month_idx
  on public.ksiegowania_nieksiegowalne (month_key);

alter table public.ksiegowania_nieksiegowalne enable row level security;

drop policy if exists "authenticated_all" on public.ksiegowania_nieksiegowalne;
create policy "authenticated_all" on public.ksiegowania_nieksiegowalne
  for all to authenticated using (true) with check (true);
