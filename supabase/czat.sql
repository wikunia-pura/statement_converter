-- Czat — the office chat (the "Czat" window under Pan Funky): the channel
-- "Biuro INTER-EJ" for everybody, conversations of two people, and groups.
-- Files attached to a message live in the private bucket `czat-zalaczniki`.
--
-- Run this in Supabase (SQL Editor → New Query → paste → Run) BEFORE tagging
-- the release, then run `restore-transakcja.sql` again (the backup restore now
-- knows this table). Without it the chat window says it could not be loaded;
-- the rest of the app works as before.
--
-- PRIVACY. Row-level security lets a signed-in person read only "Biuro INTER-EJ" and
-- the conversations they are in — by the mailbox in the sign-in token, so it
-- holds for every client, not only for this app's screens. Consequently only
-- "Biuro INTER-EJ" is in a backup (whoever makes one cannot read the others), and a
-- restore leaves private conversations and groups as they are. The files of a
-- conversation are under a folder named after its id and follow the same rule;
-- their bytes are not in a backup, only the descriptions in the messages.
--
-- Safe to re-run, also over the first version of this file (one shared room):
-- its messages become the channel "Biuro INTER-EJ".

-- ============================================================
-- 1. Tables
-- ============================================================
create table if not exists public.czat_rozmowy (
  id              bigserial   primary key,
  rodzaj          text        not null check (rodzaj in ('ogolny', 'osoba', 'grupa')),
  -- A group's name; empty = the app shows its people instead.
  nazwa           text        not null default '',
  -- For two people: both mailboxes, sorted — one conversation per pair.
  para            text        unique,
  utworzyl_email  text        not null default '',
  created_at      timestamptz not null default now()
);
-- Set when the last person leaves a group: the empty row stays so that they, and
-- nobody else, can still remove its files (see czat_opusc and the policies).
alter table public.czat_rozmowy add column if not exists porzucil_email text not null default '';

-- The channel everybody is in. The app knows it by this id (CZAT_OGOLNY_ID).
insert into public.czat_rozmowy (id, rodzaj, nazwa) values (1, 'ogolny', 'Biuro INTER-EJ')
  on conflict (id) do nothing;
select setval(
  pg_get_serial_sequence('public.czat_rozmowy', 'id'),
  (select max(id) from public.czat_rozmowy)
);

-- Who is in a conversation, and how far they have read it. For "Biuro INTER-EJ" a row
-- is only the reading place: everybody is in it without one.
create table if not exists public.czat_uczestnicy (
  rozmowa_id        bigint      not null references public.czat_rozmowy(id) on delete cascade,
  -- Always lower case.
  email             text        not null,
  przeczytane_id    bigint      not null default 0,
  dolaczyl_at       timestamptz not null default now(),
  primary key (rozmowa_id, email)
);
create index if not exists czat_uczestnicy_email_idx on public.czat_uczestnicy (email);

create table if not exists public.czat_wiadomosci (
  -- Ids only grow (a restore never lowers the sequence either), so "greater
  -- than the last one read" is what an open window asks for and what the
  -- unread counter counts.
  id           bigserial   primary key,
  -- The author's MAILBOX: what the session carries, and what survives the
  -- account being removed.
  autor_email  text        not null,
  tresc        text        not null,
  created_at   timestamptz not null default now()
);
alter table public.czat_wiadomosci add column if not exists rozmowa_id bigint not null default 1 references public.czat_rozmowy(id) on delete cascade;
-- Mailboxes tagged with @ in `tresc`, lower case — what the notifier reads. The
-- text keeps the readable "@Anna Nowak".
alter table public.czat_wiadomosci add column if not exists mentions text[] not null default '{}';
-- The message's files: id, name, size, storage key. The bytes are in the bucket.
alter table public.czat_wiadomosci add column if not exists zalaczniki jsonb not null default '[]'::jsonb;
alter table public.czat_wiadomosci drop constraint if exists czat_wiadomosci_zalaczniki_tablica;
alter table public.czat_wiadomosci add constraint czat_wiadomosci_zalaczniki_tablica
  check (jsonb_typeof(zalaczniki) = 'array');
create index if not exists czat_wiadomosci_rozmowa_idx on public.czat_wiadomosci (rozmowa_id, id);

-- ============================================================
-- 2. Who sees what
-- ============================================================
create or replace function public.czat_ja()
returns text
language sql
stable
set search_path = public, pg_temp
as $$
  select lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
$$;

-- The conversations of the person signed in. Security definer, because a policy
-- on czat_uczestnicy that read czat_uczestnicy would call itself.
create or replace function public.czat_moje_rozmowy()
returns setof bigint
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select id from public.czat_rozmowy where rodzaj = 'ogolny' and public.czat_ja() <> ''
  union
  select rozmowa_id from public.czat_uczestnicy where email = public.czat_ja() and email <> '';
$$;

-- Groups the person signed in was the last to leave. Their files are still to be
-- removed, and by then the person is in the group no more.
create or replace function public.czat_porzucone_rozmowy()
returns setof bigint
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select r.id from public.czat_rozmowy r
  where r.porzucil_email = public.czat_ja() and r.porzucil_email <> ''
    and not exists (select 1 from public.czat_uczestnicy u where u.rozmowa_id = r.id);
$$;

alter table public.czat_rozmowy enable row level security;
alter table public.czat_uczestnicy enable row level security;
alter table public.czat_wiadomosci enable row level security;

-- Conversations and their people are only read here; they change through the
-- functions below.
drop policy if exists "czat_moje" on public.czat_rozmowy;
create policy "czat_moje" on public.czat_rozmowy
  for select to authenticated
  using (id in (select public.czat_moje_rozmowy()));

drop policy if exists "czat_moje" on public.czat_uczestnicy;
create policy "czat_moje" on public.czat_uczestnicy
  for select to authenticated
  using (rozmowa_id in (select public.czat_moje_rozmowy()));

-- Messages: read where one belongs, written and deleted only as oneself.
drop policy if exists "authenticated_all" on public.czat_wiadomosci;
drop policy if exists "czat_czytanie" on public.czat_wiadomosci;
create policy "czat_czytanie" on public.czat_wiadomosci
  for select to authenticated
  using (rozmowa_id in (select public.czat_moje_rozmowy()));
drop policy if exists "czat_pisanie" on public.czat_wiadomosci;
create policy "czat_pisanie" on public.czat_wiadomosci
  for insert to authenticated
  with check (rozmowa_id in (select public.czat_moje_rozmowy()) and lower(autor_email) = public.czat_ja());
drop policy if exists "czat_usuwanie" on public.czat_wiadomosci;
create policy "czat_usuwanie" on public.czat_wiadomosci
  for delete to authenticated
  using (rozmowa_id in (select public.czat_moje_rozmowy()) and lower(autor_email) = public.czat_ja());

-- A message's id and time are the database's to give: the unread counter and the
-- list go by them.
revoke insert on public.czat_wiadomosci from anon, authenticated;
grant insert (rozmowa_id, autor_email, tresc, mentions, zalaczniki) on public.czat_wiadomosci to authenticated;

-- ============================================================
-- 3. The list of conversations, with what is unread
-- ============================================================
-- One call answers the menu's counter and the window's list. The first call of
-- a person sets their reading place in "Biuro INTER-EJ" at its end: what was said
-- before they had the chat is not "unread".
create or replace function public.czat_lista()
returns table (
  id bigint,
  rodzaj text,
  nazwa text,
  uczestnicy text[],
  created_at timestamptz,
  ostatnia_id bigint,
  ostatnia_autor text,
  ostatnia_tresc text,
  ostatnia_at timestamptz,
  nieprzeczytane integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  ja text := public.czat_ja();
begin
  if ja = '' then
    raise exception 'czat: brak zalogowanego użytkownika';
  end if;
  if not exists (select 1 from public.czat_uczestnicy u where u.rozmowa_id = 1 and u.email = ja) then
    insert into public.czat_uczestnicy (rozmowa_id, email, przeczytane_id)
    values (1, ja, coalesce((select max(w.id) from public.czat_wiadomosci w where w.rozmowa_id = 1), 0))
    on conflict do nothing;
  end if;
  return query
    select
      r.id,
      r.rodzaj,
      r.nazwa,
      -- "Biuro INTER-EJ" has everybody; its rows are reading places, not a guest list.
      case when r.rodzaj = 'ogolny' then '{}'::text[]
        else array(select u.email from public.czat_uczestnicy u where u.rozmowa_id = r.id order by u.email) end,
      r.created_at,
      o.id,
      o.autor_email,
      -- A message of files alone is listed by the first file's name.
      case when btrim(o.tresc) = '' and jsonb_array_length(o.zalaczniki) > 0
        then '📎 ' || left(coalesce(o.zalaczniki -> 0 ->> 'nazwa', ''), 150)
          || case when jsonb_array_length(o.zalaczniki) > 1
               then ' (+' || (jsonb_array_length(o.zalaczniki) - 1) || ')' else '' end
        else left(o.tresc, 160) end,
      o.created_at,
      (select count(*)::integer from public.czat_wiadomosci w
        where w.rozmowa_id = r.id and w.id > ja_w.przeczytane_id and lower(w.autor_email) <> ja)
    from public.czat_uczestnicy ja_w
    join public.czat_rozmowy r on r.id = ja_w.rozmowa_id
    left join lateral (
      select w.id, w.autor_email, w.tresc, w.zalaczniki, w.created_at from public.czat_wiadomosci w
      where w.rozmowa_id = r.id order by w.id desc limit 1
    ) o on true
    where ja_w.email = ja;
end;
$$;

-- The person has seen the conversation up to this message. Never moves back.
create or replace function public.czat_przeczytano(p_rozmowa bigint, p_id bigint)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.czat_uczestnicy
  set przeczytane_id = p_id
  where rozmowa_id = p_rozmowa and email = public.czat_ja() and przeczytane_id < p_id;
$$;

-- ============================================================
-- 4. Starting and changing conversations
-- ============================================================
-- The conversation with one person: the one there is, or a new one.
create or replace function public.czat_z_osoba(p_email text)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  ja text := public.czat_ja();
  ona text := lower(btrim(coalesce(p_email, '')));
  klucz text := least(ja, ona) || '|' || greatest(ja, ona);
  wynik bigint;
begin
  if ja = '' or ja = ona or not exists (select 1 from public.app_users u where lower(btrim(u.email)) = ona) then
    raise exception 'czat: nie ma takiej osoby';
  end if;
  insert into public.czat_rozmowy (rodzaj, para, utworzyl_email) values ('osoba', klucz, ja)
    on conflict (para) do nothing;
  select r.id into wynik from public.czat_rozmowy r where r.para = klucz;
  insert into public.czat_uczestnicy (rozmowa_id, email) values (wynik, ja), (wynik, ona)
    on conflict do nothing;
  return wynik;
end;
$$;

-- A new group (p_id null) or a change to one the person is in: its name, who
-- joins, who goes. Differences rather than the whole list, so two people
-- changing a group at once do not undo each other. p_nazwa null = the name stays.
create or replace function public.czat_grupa(p_id bigint, p_nazwa text, p_dodaj text[], p_usun text[])
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  ja text := public.czat_ja();
  wynik bigint := p_id;
  koniec bigint;
begin
  if ja = '' then
    raise exception 'czat: brak zalogowanego użytkownika';
  end if;
  if wynik is null then
    insert into public.czat_rozmowy (rodzaj, nazwa, utworzyl_email)
    values ('grupa', left(btrim(coalesce(p_nazwa, '')), 80), ja) returning id into wynik;
    insert into public.czat_uczestnicy (rozmowa_id, email) values (wynik, ja);
  else
    update public.czat_rozmowy r set nazwa = left(btrim(coalesce(p_nazwa, r.nazwa)), 80)
    where r.id = wynik and r.rodzaj = 'grupa'
      and exists (select 1 from public.czat_uczestnicy u where u.rozmowa_id = r.id and u.email = ja);
    if not found then
      raise exception 'czat: nie ma takiej grupy';
    end if;
  end if;
  -- Who joins sees the whole conversation, but nothing said before is "unread".
  koniec := coalesce((select max(w.id) from public.czat_wiadomosci w where w.rozmowa_id = wynik), 0);
  insert into public.czat_uczestnicy (rozmowa_id, email, przeczytane_id)
  select distinct wynik, lower(btrim(u.email)), koniec
  from public.app_users u
  where lower(btrim(u.email)) in (select lower(btrim(e)) from unnest(coalesce(p_dodaj, '{}')) e)
    and btrim(u.email) <> ''
  on conflict do nothing;
  -- Oneself never this way: leaving is czat_opusc.
  delete from public.czat_uczestnicy u
  where u.rozmowa_id = wynik and u.email <> ja
    and u.email in (select lower(btrim(e)) from unnest(coalesce(p_usun, '{}')) e);
  return wynik;
end;
$$;

-- Leaving a group. The last person out takes the conversation with them, and gets
-- back the storage keys of its files, to remove now that the group is gone.
drop function if exists public.czat_opusc(bigint);
create function public.czat_opusc(p_id bigint)
returns text[]
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  klucze text[];
begin
  -- Locked, so two people leaving at once cannot each see the other still in.
  perform 1 from public.czat_rozmowy r where r.id = p_id and r.rodzaj = 'grupa' for update;
  if not found then
    raise exception 'czat: nie ma takiej grupy';
  end if;
  delete from public.czat_uczestnicy u where u.rozmowa_id = p_id and u.email = public.czat_ja();
  if not found then
    raise exception 'czat: nie ma takiej grupy';
  end if;
  if exists (select 1 from public.czat_uczestnicy u where u.rozmowa_id = p_id) then
    return '{}';
  end if;
  klucze := array(
    select z ->> 'sciezka'
    from public.czat_wiadomosci w, jsonb_array_elements(w.zalaczniki) z
    where w.rozmowa_id = p_id and z ->> 'sciezka' is not null
  );
  delete from public.czat_wiadomosci w where w.rozmowa_id = p_id;
  update public.czat_rozmowy r set nazwa = '', porzucil_email = public.czat_ja() where r.id = p_id;
  return klucze;
end;
$$;

-- ============================================================
-- 5. Attached files
-- ============================================================
-- Private bucket. Object keys are `<conversation id>/<uuid>.<ext>`, a picture's
-- thumbnail `<conversation id>/miniatury/<uuid>.webp`; the first folder is what
-- the policies go by. No update policy: an object is never overwritten.
insert into storage.buckets (id, name, public, file_size_limit)
values ('czat-zalaczniki', 'czat-zalaczniki', false, 5242880)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists "czat_pliki_czytanie" on storage.objects;
create policy "czat_pliki_czytanie" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'czat-zalaczniki'
    and (
      (storage.foldername(name))[1] in (select m::text from public.czat_moje_rozmowy() as m)
      or (storage.foldername(name))[1] in (select p::text from public.czat_porzucone_rozmowy() as p)
    )
  );

drop policy if exists "czat_pliki_wgrywanie" on storage.objects;
create policy "czat_pliki_wgrywanie" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'czat-zalaczniki'
    and (storage.foldername(name))[1] in (select m::text from public.czat_moje_rozmowy() as m)
  );

-- One's own file (with the message it came in), a thumbnail, or — for the last
-- person who left a group — everything the group held.
drop policy if exists "czat_pliki_usuwanie" on storage.objects;
create policy "czat_pliki_usuwanie" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'czat-zalaczniki'
    and (
      (
        (storage.foldername(name))[1] in (select m::text from public.czat_moje_rozmowy() as m)
        and (owner_id = auth.uid()::text or (storage.foldername(name))[2] = 'miniatury')
      )
      or (storage.foldername(name))[1] in (select p::text from public.czat_porzucone_rozmowy() as p)
    )
  );

revoke all on function public.czat_ja() from public, anon;
revoke all on function public.czat_moje_rozmowy() from public, anon;
revoke all on function public.czat_porzucone_rozmowy() from public, anon;
revoke all on function public.czat_lista() from public, anon;
revoke all on function public.czat_przeczytano(bigint, bigint) from public, anon;
revoke all on function public.czat_z_osoba(text) from public, anon;
revoke all on function public.czat_grupa(bigint, text, text[], text[]) from public, anon;
revoke all on function public.czat_opusc(bigint) from public, anon;
grant execute on function public.czat_ja() to authenticated;
grant execute on function public.czat_moje_rozmowy() to authenticated;
grant execute on function public.czat_porzucone_rozmowy() to authenticated;
grant execute on function public.czat_lista() to authenticated;
grant execute on function public.czat_przeczytano(bigint, bigint) to authenticated;
grant execute on function public.czat_z_osoba(text) to authenticated;
grant execute on function public.czat_grupa(bigint, text, text[], text[]) to authenticated;
grant execute on function public.czat_opusc(bigint) to authenticated;

notify pgrst, 'reload schema';
