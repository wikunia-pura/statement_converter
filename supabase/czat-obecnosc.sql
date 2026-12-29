-- Czat — who is at the computer (the coloured dot by a person in the chat).
--
-- Run this in Supabase (SQL Editor → New Query → paste → Run) BEFORE tagging
-- the release. Needs `czat.sql` (the function czat_ja). Without it the chat
-- works as before, only without the dots. Read receipts need nothing from here:
-- they are the reading places czat.sql already keeps.
--
-- The app runs in the tray all day, so "the app is running" does not mean that
-- anybody is there. Each running app therefore reports, once a minute, how long
-- its computer has had no keyboard or mouse input, and two times are kept:
--   widziany_at — the last report: the app is running and has a connection;
--   aktywny_at  — the last input on any of the person's computers.
-- Only the latest of each: no history of anybody's day is collected.
--
-- Live state of the running system, so it is not in a backup (see BackupData).
-- Safe to re-run.

create table if not exists public.czat_obecnosc (
  -- Always lower case, from the sign-in token.
  email        text        primary key,
  widziany_at  timestamptz not null default now(),
  aktywny_at   timestamptz not null
);

-- No policies on purpose: the table is reached only through the two functions.
alter table public.czat_obecnosc enable row level security;
revoke all on public.czat_obecnosc from anon, authenticated;

-- "My computer has been without input for this many seconds." The clock is the
-- database's, so a computer with a wrong time does not matter; with two
-- computers the one used last decides.
create or replace function public.czat_jestem(p_bezczynny_s integer)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.czat_obecnosc as o (email, widziany_at, aktywny_at)
  select public.czat_ja(), now(),
         now() - make_interval(secs => least(greatest(coalesce(p_bezczynny_s, 0), 0), 31536000))
  where public.czat_ja() <> ''
  on conflict (email) do update
    set widziany_at = excluded.widziany_at,
        aktywny_at  = greatest(o.aktywny_at, excluded.aktywny_at);
$$;

-- Everybody's state as ages in seconds, for the same reason. Any signed-in
-- person may read it, as they may read the list of people.
create or replace function public.czat_obecni()
returns table (email text, widziany_s integer, aktywny_s integer)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select o.email,
         greatest(extract(epoch from now() - o.widziany_at), 0)::integer,
         greatest(extract(epoch from now() - o.aktywny_at), 0)::integer
  from public.czat_obecnosc o
  where public.czat_ja() <> '';
$$;

revoke all on function public.czat_jestem(integer) from public, anon;
revoke all on function public.czat_obecni() from public, anon;
grant execute on function public.czat_jestem(integer) to authenticated;
grant execute on function public.czat_obecni() to authenticated;

notify pgrst, 'reload schema';
