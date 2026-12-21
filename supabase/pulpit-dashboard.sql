-- Pulpit (dashboard) — when a task entered its column, and the team's
-- "stuck for too long" thresholds.
--
-- Run this in Supabase (SQL Editor → New Query → paste → Run) BEFORE tagging the
-- release, then run `restore-transakcja.sql` again (it lists `pulpit_ustawienia`
-- in its restore order). The app reads `zadania.status_od` with every task, so
-- without it the board and the Pulpit fail to load for everyone.
-- Requires `zadania.sql` to have been run first.
--
-- Safe to re-run.

-- 1. zadania.status_od — the moment the card entered its current column.
--    `updated_at` cannot answer "in progress for how long": any edit (a typo in
--    the description, a new comment's mention) moves it. Existing cards start
--    from their last change, the best that is known about them.
alter table public.zadania
  add column if not exists status_od timestamptz;

update public.zadania set status_od = coalesce(updated_at, created_at, now())
  where status_od is null;

alter table public.zadania alter column status_od set default now();
alter table public.zadania alter column status_od set not null;

-- Kept by the database, not the app: every path that moves a card (the form,
-- a drag on the board, a quick change on the Pulpit, a mail turned into a task)
-- goes through here, and a restore that inserts rows keeps the stored value.
create or replace function public.zadania_status_od()
returns trigger
language plpgsql
as $$
begin
  if new.status is distinct from old.status then
    new.status_od := now();
  end if;
  return new;
end;
$$;

drop trigger if exists zadania_status_od on public.zadania;
create trigger zadania_status_od
  before update of status on public.zadania
  for each row execute function public.zadania_status_od();

create index if not exists zadania_status_od_idx on public.zadania (status_od);

-- 2. pulpit_ustawienia — one row (id = 1): how many days a card may sit in
--    "To do" / "In progress" before the Pulpit lists it as stuck. Shared by the
--    team, changed in Settings → Administracja.
create table if not exists public.pulpit_ustawienia (
  id               smallint    primary key default 1 check (id = 1),
  todo_dni         integer     not null default 14 check (todo_dni between 1 and 365),
  in_progress_dni  integer     not null default 7  check (in_progress_dni between 1 and 365),
  updated_at       timestamptz not null default now(),
  updated_by       text        not null default ''
);

insert into public.pulpit_ustawienia (id) values (1) on conflict (id) do nothing;

alter table public.pulpit_ustawienia enable row level security;

drop policy if exists "authenticated_all" on public.pulpit_ustawienia;
create policy "authenticated_all" on public.pulpit_ustawienia
  for all to authenticated using (true) with check (true);
