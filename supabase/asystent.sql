-- Asystent AI: conversations, answers, what each answer cost, and the office's
-- monthly limit.
-- Run in Supabase: SQL Editor → New Query → paste → Run. Idempotent — safe to
-- run again. Run supabase/restore-transakcja.sql again too: a restore names
-- every table it writes, and the restore function refuses a table it does not know.
--
-- Privacy is the app's: the panel lists and opens only the signed-in person's
-- own conversations (`autor_email`), and only the author deletes one. The rows
-- stay readable to every signed-in account like the rest of the office's data,
-- so a backup taken by anyone carries everybody's conversations.
--
-- Usage is its own table, never deleted with a conversation: the monthly limit
-- counts every answer the office paid for, including those in conversations
-- deleted since.

create table if not exists public.asystent_rozmowy (
  id           bigint      generated always as identity primary key,
  autor_email  text        not null,
  tytul        text        not null default '',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists asystent_rozmowy_autor_idx
  on public.asystent_rozmowy (autor_email, updated_at desc);

create table if not exists public.asystent_wiadomosci (
  id               bigint      generated always as identity primary key,
  rozmowa_id       bigint      not null references public.asystent_rozmowy(id) on delete cascade,
  rola             text        not null check (rola in ('user', 'assistant')),
  tresc            text        not null default '',
  -- What the assistant looked at in the app: [{ "narzedzie", "opis" }].
  sprawdzenia      jsonb       not null default '[]'::jsonb,
  -- The assistant said the knowledge base does not cover the question.
  nie_wiem         boolean     not null default false,
  -- 1 = thumbs up, -1 = thumbs down, null = not rated.
  ocena            smallint    check (ocena in (-1, 1)),
  ocena_komentarz  text        not null default '',
  model            text,
  koszt_usd        numeric(12, 6) not null default 0,
  created_at       timestamptz not null default now()
);

create index if not exists asystent_wiadomosci_rozmowa_idx
  on public.asystent_wiadomosci (rozmowa_id, id);
-- Administracja's list of answers to fix.
create index if not exists asystent_wiadomosci_do_poprawy_idx
  on public.asystent_wiadomosci (created_at desc)
  where ocena = -1 or nie_wiem;

create table if not exists public.asystent_zuzycie (
  id                  bigint      generated always as identity primary key,
  autor_email         text        not null,
  model               text        not null,
  input_tokens        integer     not null default 0,
  output_tokens       integer     not null default 0,
  cache_read_tokens   integer     not null default 0,
  cache_write_tokens  integer     not null default 0,
  koszt_usd           numeric(12, 6) not null default 0,
  created_at          timestamptz not null default now()
);

create index if not exists asystent_zuzycie_created_idx
  on public.asystent_zuzycie (created_at);

-- One row (id = 1): the office's monthly limit for every account together,
-- and the model every desk's assistant uses (the limit is shared, so is the model).
create table if not exists public.asystent_ustawienia (
  id          smallint    primary key default 1 check (id = 1),
  limit_usd   numeric(10, 2) not null default 20 check (limit_usd >= 0),
  model       text        not null default 'claude-haiku-5-5',
  updated_at  timestamptz not null default now(),
  updated_by  text        not null default ''
);
alter table public.asystent_ustawienia add column if not exists model text not null default 'claude-haiku-5-5';

insert into public.asystent_ustawienia (id) values (1) on conflict (id) do nothing;

alter table public.asystent_rozmowy    enable row level security;
alter table public.asystent_wiadomosci enable row level security;
alter table public.asystent_zuzycie    enable row level security;
alter table public.asystent_ustawienia enable row level security;

drop policy if exists "authenticated_all" on public.asystent_rozmowy;
create policy "authenticated_all" on public.asystent_rozmowy
  for all to authenticated using (true) with check (true);

drop policy if exists "authenticated_all" on public.asystent_wiadomosci;
create policy "authenticated_all" on public.asystent_wiadomosci
  for all to authenticated using (true) with check (true);

drop policy if exists "authenticated_all" on public.asystent_zuzycie;
create policy "authenticated_all" on public.asystent_zuzycie
  for all to authenticated using (true) with check (true);

drop policy if exists "authenticated_all" on public.asystent_ustawienia;
create policy "authenticated_all" on public.asystent_ustawienia
  for all to authenticated using (true) with check (true);
