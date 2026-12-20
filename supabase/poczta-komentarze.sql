-- Poczta — comments on a mail, with @mentions (like the comments on a task).
--
-- Run this in Supabase (SQL Editor → New Query → paste → Run) BEFORE tagging
-- the release, then run `restore-transakcja.sql` again (the backup restore now
-- knows this table). One shared project: without it the comments panel of a
-- mail asks for a table that does not exist yet, and the notifier's comment
-- check fails. Requires `poczta.sql` to have been run first.
--
-- Safe to re-run.

create table if not exists public.poczta_komentarze (
  id           bigserial   primary key,
  -- Comments belong to the mail: deleting the mail (retention, a deleted spam
  -- run) deletes its conversation.
  wiadomosc_id bigint      not null references public.poczta_wiadomosci (id) on delete cascade,
  -- The author's MAILBOX: what the session carries, and what survives the
  -- account being removed.
  autor_email  text        not null,
  tresc        text        not null,
  -- Mailboxes tagged with @ in `tresc`; the notifier reads this, so a rename
  -- never un-tags anyone.
  mentions     text[]      not null default '{}',
  created_at   timestamptz not null default now()
);

create index if not exists poczta_komentarze_wiadomosc_idx on public.poczta_komentarze (wiadomosc_id, id);

-- A comment is visible exactly where its mail is: the subquery runs under the
-- row-level security of `poczta_wiadomosci`, so the comments of somebody's
-- private mail stay as private as the mail itself.
alter table public.poczta_komentarze enable row level security;

drop policy if exists "poczta_komentarze_widoczne" on public.poczta_komentarze;
create policy "poczta_komentarze_widoczne" on public.poczta_komentarze
  for all to authenticated
  using (exists (select 1 from public.poczta_wiadomosci w where w.id = wiadomosc_id))
  with check (exists (select 1 from public.poczta_wiadomosci w where w.id = wiadomosc_id));
