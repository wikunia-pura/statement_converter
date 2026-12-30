-- Poczta — the shared mailbox (and the people's own mailboxes) read into the app,
-- analysed by AI, worked through by people ("Poczta" view).
--
-- Run this in Supabase (SQL Editor → New Query → paste → Run) BEFORE tagging the
-- release, and run supabase/restore-transakcja.sql again afterwards: a backup
-- carries the new table, and the restore function refuses a table it does not
-- know. Without this file the "Poczta" view reports that its tables are missing.
-- Requires `schema.sql` (adresy, app_users) and `zadania.sql` first.
--
-- Safe to re-run.

-- ============================================================
-- 1. The messages — one row per mail
-- ============================================================
-- The mailbox itself is only ever READ (IMAP): nothing here is written back to
-- it, no mail is moved, flagged or deleted. All state — who took a mail, what
-- came of it — lives in this table.
create table if not exists public.poczta_wiadomosci (
  id               bigint      generated always as identity primary key,
  -- The Message-ID header (or, for a mail without one, a synthetic id built from
  -- UIDVALIDITY and UID). UNIQUE is the safety net of the whole scan: two
  -- computers that ever scanned at once cannot store (and pay AI for) one mail twice.
  message_id       text        not null,
  -- Which mailbox the mail sits in: 'wspolna' (the team's one) or
  -- 'os:<owner mailbox>:<mailbox address>' for somebody's own. UID, the original
  -- and the attachments are read from THAT mailbox. A mail moved to the shared
  -- view keeps it. The same Message-ID may exist once per mailbox (a mail sent
  -- to the office and copied to a person is in both), hence the pair is unique.
  skrzynka_klucz   text        not null default 'wspolna',
  -- The label the owner gave their mailbox when the mail was read ("Ania"), so a
  -- mail moved to the shared view can say where it came from.
  skrzynka_nazwa   text,
  -- NULL = the shared view, everybody sees it. Otherwise the mailbox of the one
  -- person who sees it (a private mail; row-level security below). Moving a mail
  -- to the shared view sets it to NULL.
  wlasciciel_email text,
  przeniesiona_przez text,
  przeniesiona_at  timestamptz,
  -- Where the mail sits in the mailbox, for fetching its original / attachments
  -- on demand. A changed UIDVALIDITY makes these useless, the app then says so.
  uid              bigint      not null,
  uidvalidity      bigint      not null,
  -- The thread: the Message-ID of its first mail (References / In-Reply-To).
  watek_id         text        not null,
  od_email         text        not null default '',
  od_nazwa         text        not null default '',
  do_adresy        text        not null default '',
  temat            text        not null default '',
  data_wiadomosci  timestamptz not null default now(),
  -- The plain text of the mail. Set to NULL when the retention ends (90 days
  -- after the mail was closed); the row, the AI card and the decisions stay.
  -- The original HTML is not stored at all: it is read from the mailbox on demand.
  tresc_tekst      text,
  -- Whether the text is still there — the list asks for this instead of the text.
  ma_tresc         boolean     generated always as (tresc_tekst is not null) stored,
  -- Attachments: [{ nazwa, rozmiar, typ }] — names and sizes only, the bytes are
  -- read from the mailbox on demand.
  zalaczniki       jsonb       not null default '[]'::jsonb,
  -- 'automatyczna': a bounce, an out-of-office reply, a newsletter, a copy of a
  -- mail the app itself sent — kept, but never sent to the AI and not in the queue.
  rodzaj           text        not null default 'zwykla'
                   check (rodzaj in ('zwykla', 'automatyczna')),
  status           text        not null default 'nowa'
                   check (status in ('nowa', 'przypisana', 'zadanie', 'zalatwiona', 'bez_akcji', 'automatyczna', 'kosz')),
  -- The assignee's MAILBOX (like `zadania.przypisany_email`): not a foreign key,
  -- the mail must outlive the account.
  przypisany_email text,
  -- Who handed it over and when — the assignee is notified of a mail somebody
  -- ELSE gave them.
  przypisana_przez text,
  przypisana_at    timestamptz,
  zadanie_id       bigint      references public.zadania(id) on delete set null,
  -- The community the mail is about (AI's guess, or the person's choice). The
  -- name is kept next to the id, as on the dashboard's tables.
  adres_id         bigint      references public.adresy(id) on delete set null,
  adres_nazwa      text,
  -- Who closed it (załatwiona / bez_akcji / zadanie) and when; the retention
  -- counts from `zamknieta_at`.
  zamknieta_przez  text,
  zamknieta_at     timestamptz,
  -- AI analysis. 'oczekuje' = saved, not analysed yet (the AI was unreachable, the
  -- night came): the scan retries those, `ai_proby` counts the tries.
  ai_status        text        not null default 'oczekuje'
                   check (ai_status in ('oczekuje', 'gotowe', 'blad', 'pominieta')),
  ai_proby         integer     not null default 0,
  ai_blad          text,
  ai_model         text,
  ai_at            timestamptz,
  -- The card: wymagaDzialania, pewnosc, kategoria, streszczenie, adresId,
  -- proponowanyEmail, uzasadnienie, priorytet, termin, tytulZadania, opisZadania.
  ai               jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists poczta_wiadomosci_status_idx    on public.poczta_wiadomosci (status);
create index if not exists poczta_wiadomosci_watek_idx     on public.poczta_wiadomosci (watek_id);
create index if not exists poczta_wiadomosci_przypisany_idx on public.poczta_wiadomosci (przypisany_email);
create index if not exists poczta_wiadomosci_data_idx      on public.poczta_wiadomosci (data_wiadomosci desc);
create index if not exists poczta_wiadomosci_ai_idx        on public.poczta_wiadomosci (ai_status) where ai_status in ('oczekuje', 'blad');

-- Tables created by an earlier version of this file get the new columns, and the
-- unique key moves from the Message-ID alone to (mailbox, Message-ID).
alter table public.poczta_wiadomosci add column if not exists skrzynka_klucz text not null default 'wspolna';
alter table public.poczta_wiadomosci add column if not exists skrzynka_nazwa text;
alter table public.poczta_wiadomosci add column if not exists wlasciciel_email text;
alter table public.poczta_wiadomosci add column if not exists przeniesiona_przez text;
alter table public.poczta_wiadomosci add column if not exists przeniesiona_at timestamptz;
alter table public.poczta_wiadomosci drop constraint if exists poczta_wiadomosci_message_id_key;
create unique index if not exists poczta_wiadomosci_skrzynka_msg_uidx
  on public.poczta_wiadomosci (skrzynka_klucz, message_id);
create index if not exists poczta_wiadomosci_wlasciciel_idx
  on public.poczta_wiadomosci (wlasciciel_email) where wlasciciel_email is not null;

alter table public.poczta_wiadomosci enable row level security;

-- A private mail (`wlasciciel_email` set) is visible and writable only to its
-- owner — by the mailbox in the sign-in token, so it holds for every client, not
-- only for this app's screens. Everything else is the team's.
drop policy if exists "authenticated_all" on public.poczta_wiadomosci;
drop policy if exists "poczta_widoczne" on public.poczta_wiadomosci;
create policy "poczta_widoczne" on public.poczta_wiadomosci
  for all to authenticated
  using (
    wlasciciel_email is null
    or lower(wlasciciel_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
  with check (
    wlasciciel_email is null
    or lower(wlasciciel_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

-- ============================================================
-- 2. The scan — a single row: who scans now, and how far it got
-- ============================================================
-- Every computer with the app has the mailbox configured, so every one of them
-- COULD scan. The lease makes it one at a time: whoever takes it scans, the
-- others see it is held and wait. A lease that is not renewed (the computer was
-- switched off, the app closed) simply expires and the next computer takes over —
-- that is also how the night is handled: the first computer on in the morning
-- takes the lease and catches up from the watermark below.
create table if not exists public.poczta_skan (
  id                int         primary key check (id = 1),
  -- Which mailbox the watermark belongs to ("user@host"). A computer set up with
  -- another mailbox does not scan.
  skrzynka          text,
  -- The lease: a random key of one running app, who and where it is, and until when.
  dzierzawa_klucz   text,
  dzierzawa_osoba   text,
  dzierzawa_komputer text,
  dzierzawa_do      timestamptz,
  -- The watermark: everything in the mailbox up to `ostatni_uid` is stored. Moved
  -- after each mail, so a scan cut off in the middle goes on from there.
  uidvalidity       bigint,
  ostatni_uid       bigint,
  -- Catch-up progress, for the line in the view ("Nadrabiam: 37 z 120").
  postep_zrobione   integer     not null default 0,
  postep_razem      integer     not null default 0,
  ostatni_skan_at   timestamptz,
  ostatni_skan_osoba text,
  ostatni_skan_komputer text,
  ostatni_blad      text,
  ostatni_blad_at   timestamptz,
  -- When the retention (bodies of mails closed 90+ days ago) last ran.
  porzadki_at       timestamptz
);

insert into public.poczta_skan (id) values (1) on conflict (id) do nothing;

alter table public.poczta_skan enable row level security;

drop policy if exists "authenticated_all" on public.poczta_skan;
create policy "authenticated_all" on public.poczta_skan
  for all to authenticated using (true) with check (true);

-- Takes (or renews) the lease — atomically, by the SERVER's clock, so computers
-- with different clocks cannot both think they hold it. True = it is yours now.
create or replace function public.poczta_przejmij_skan(
  p_klucz text,
  p_osoba text,
  p_komputer text,
  p_sekundy integer default 600
)
returns boolean
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  n integer;
begin
  update public.poczta_skan
  set dzierzawa_klucz = p_klucz,
      dzierzawa_osoba = p_osoba,
      dzierzawa_komputer = p_komputer,
      dzierzawa_do = now() + make_interval(secs => greatest(30, least(p_sekundy, 3600)))
  where id = 1
    and (dzierzawa_klucz is null
         or dzierzawa_klucz = p_klucz
         or dzierzawa_do is null
         or dzierzawa_do < now());
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- Gives the lease back (a failed login, a closed app) so the next computer does
-- not have to wait for it to expire. Only the holder can release it.
create or replace function public.poczta_zwolnij_skan(p_klucz text)
returns void
language sql
security invoker
set search_path = public, pg_temp
as $$
  update public.poczta_skan
  set dzierzawa_klucz = null, dzierzawa_do = null
  where id = 1 and dzierzawa_klucz = p_klucz
$$;

-- ============================================================
-- 2b. People's own mailboxes — the watermark of each, visible to its owner only
-- ============================================================
-- A person may attach one or more mailboxes of their own (also home.pl). The
-- login and password stay on THEIR computer (never here); this table only keeps
-- how far each mailbox was read, so a second computer of the same person goes on
-- from the same place instead of starting over. Each mailbox has a lease of its
-- own (the same idea as the shared one above): a person may have the mailbox on
-- several computers, and only one of them reads it at a time. The unique
-- (mailbox, Message-ID) of the mails stays as the safety net.
create table if not exists public.poczta_skrzynki (
  -- 'os:<owner mailbox>:<mailbox address>', the same key the mails carry.
  klucz             text        primary key,
  wlasciciel_email  text        not null,
  adres             text        not null,
  nazwa             text        not null default '',
  uidvalidity       bigint,
  ostatni_uid       bigint,
  postep_zrobione   integer     not null default 0,
  postep_razem      integer     not null default 0,
  ostatni_skan_at   timestamptz,
  ostatni_skan_komputer text,
  ostatni_blad      text,
  ostatni_blad_at   timestamptz,
  -- The lease: a random key of one running app, where it is, and until when.
  dzierzawa_klucz   text,
  dzierzawa_komputer text,
  dzierzawa_do      timestamptz,
  created_at        timestamptz not null default now()
);

-- Re-run safe for a table created before the lease existed.
alter table public.poczta_skrzynki add column if not exists dzierzawa_klucz text;
alter table public.poczta_skrzynki add column if not exists dzierzawa_komputer text;
alter table public.poczta_skrzynki add column if not exists dzierzawa_do timestamptz;

create index if not exists poczta_skrzynki_wlasciciel_idx on public.poczta_skrzynki (lower(wlasciciel_email));

alter table public.poczta_skrzynki enable row level security;

drop policy if exists "poczta_skrzynki_wlasciciel" on public.poczta_skrzynki;
create policy "poczta_skrzynki_wlasciciel" on public.poczta_skrzynki
  for all to authenticated
  using (lower(wlasciciel_email) = lower(coalesce(auth.jwt() ->> 'email', '')))
  with check (lower(wlasciciel_email) = lower(coalesce(auth.jwt() ->> 'email', '')));

-- Takes (or renews) the lease of one personal mailbox, atomically, by the SERVER's
-- clock. security invoker: the owner-only policy above means a person can only
-- ever take the lease of their own mailbox. True = it is yours now.
create or replace function public.poczta_przejmij_skrzynke(
  p_skrzynka text,
  p_klucz text,
  p_komputer text,
  p_sekundy integer default 600
)
returns boolean
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  n integer;
begin
  update public.poczta_skrzynki
  set dzierzawa_klucz = p_klucz,
      dzierzawa_komputer = p_komputer,
      dzierzawa_do = now() + make_interval(secs => greatest(30, least(p_sekundy, 3600)))
  where klucz = p_skrzynka
    and (dzierzawa_klucz is null
         or dzierzawa_klucz = p_klucz
         or dzierzawa_do is null
         or dzierzawa_do < now());
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- Gives the lease of a personal mailbox back so the next computer does not have to
-- wait for it to expire. Only the holder can release it.
create or replace function public.poczta_zwolnij_skrzynke(p_skrzynka text, p_klucz text)
returns void
language sql
security invoker
set search_path = public, pg_temp
as $$
  update public.poczta_skrzynki
  set dzierzawa_klucz = null, dzierzawa_do = null
  where klucz = p_skrzynka and dzierzawa_klucz = p_klucz
$$;

-- ============================================================
-- 3. What a person is responsible for — `zakres`
-- ============================================================
-- A free sentence per person ("rozliczenia, wspólnoty z Pragi"), handed to the AI
-- so it can suggest who should take a mail.
alter table public.app_users add column if not exists zakres text not null default '';

-- A grant REPLACES the earlier one, so it lists every column a person may edit
-- (see app-users-kolor.sql): the names, the colour, and now the scope.
revoke update on public.app_users from authenticated;
grant update (first_name, last_name, color, zakres) on public.app_users to authenticated;
