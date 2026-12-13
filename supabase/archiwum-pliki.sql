-- Pliki z historii w chmurze: the files behind the history entries, in a
-- private Supabase Storage bucket, so "Otwórz" works on every computer.
-- Run once in Supabase: SQL Editor → New Query → paste → Run. Idempotent.
--
-- Run it BEFORE tagging the release, and run supabase/restore-transakcja.sql
-- again afterwards: the restore function must know `archiwum_pliki`, or
-- "Przywróć z kopii" refuses a backup that carries it. Without this file the
-- app simply sends nothing (a missing bucket, table or function turns the
-- feature off quietly) — conversions, mails and the rest work as before.
--
-- What goes up: the files of what lands in a history — a conversion's
-- statement, accounting file and preview, the statements and PDFs the folder
-- scan pins, the meter-reading workbooks and outputs, mailing attachments, and
-- the files of the Podpis module. The cloud is an EXTRA copy: every file stays
-- where it was written, and the cloud copy is only what "Otwórz" falls back to
-- when the file is not on this computer.
--
-- Space: the Free plan gives 1 GB of Storage for the whole organisation, and
-- going over it ends with every request of the app refused (HTTP 402). So the
-- app measures the buckets (`archiwum_zajetosc` below) and, above 85 % of its
-- limit, deletes the files of the OLDEST entries until 70 % — files only: the
-- history rows, the Pulpit's records and the DOM ticks are never touched. The
-- Zadania attachments count towards the limit but are never deleted (there the
-- bucket holds the only copy). Defaults are in the code (src/shared/archiwum.ts);
-- to change them without a release, add rows to app_config:
--
--   insert into public.app_config (key, value) values
--     ('archiwum_limit_mb', '1000'),         -- the space the app may count on, MB
--     ('archiwum_prog_porzadkow', '85'),     -- % of the limit that starts a clean-up
--     ('archiwum_prog_docelowy', '70'),      -- % of the limit a clean-up goes down to
--     ('archiwum_wysylka', 'wlaczona')       -- 'wylaczona' stops every upload at once
--   on conflict (key) do update set value = excluded.value, updated_at = now();

-- ============================================================
-- 1. The bucket — private, 50 MB per file (the Free plan's maximum)
-- ============================================================
-- Private: files are read through the signed-in session, never a public URL.
-- Object names are the SHA-256 of the bytes (plus the extension, plus `.gz`
-- when the app compressed a text file), so the same file sent from two
-- computers, or converted twice, is stored once.
insert into storage.buckets (id, name, public, file_size_limit)
values ('archiwum', 'archiwum', false, 52428800)
on conflict (id) do update
  set public = false,
      file_size_limit = 52428800,
      allowed_mime_types = null;

-- Same model as every other table: any signed-in user reads and writes.
drop policy if exists "archiwum_authenticated_all" on storage.objects;
create policy "archiwum_authenticated_all" on storage.objects
  for all to authenticated
  using (bucket_id = 'archiwum')
  with check (bucket_id = 'archiwum');

-- ============================================================
-- 2. What each object is — one row per file of an entry
-- ============================================================
-- No id of another table on purpose: a restore of an older backup refills
-- `history` and resets its sequence, so a stored history id would soon point
-- at a different conversion. A row says instead where the file was and when
-- its entry happened — facts a restore keeps:
--   * `klucz`  — what "Otwórz" looks the file up by: the path the history row
--                records, normalised (forward slashes, lower case), or for a
--                file of the folder scan 'skan:' + its path inside the
--                statements folder (mounted differently on every computer);
--   * `wpis`   — the entry the file belongs to (a key the app makes when it
--                archives the entry), so a clean-up takes an entry's files
--                together;
--   * `wpis_at`— when the entry happened; a clean-up starts from the oldest.
-- The same file at the same place is one row: archived again (a statement
-- converted twice, a second computer catching up), the row moves to the newer
-- entry, so the file is kept as long as its newest use (`archiwum_zapisz`).
create table if not exists public.archiwum_pliki (
  id                 bigint      generated always as identity primary key,
  zrodlo             text        not null
                     check (zrodlo in ('konwersja', 'skan', 'odczyty', 'mailing', 'podpis')),
  wpis               text        not null,
  wpis_at            timestamptz not null,
  -- What the file is within its entry: 'wyciag', 'ksiegowy', 'podglad', 'pdf',
  -- 'zrodlo', 'wynik', 'zalacznik', 'podpisany'.
  rola               text        not null,
  -- The file's own name — what it is saved and opened under.
  nazwa              text        not null,
  -- The path as recorded on the computer that sent it (for the record only).
  sciezka            text        not null default '',
  klucz              text        not null,
  sha256             text        not null,
  obiekt             text        not null,
  -- Bytes in the bucket, and before compression.
  rozmiar            bigint      not null default 0,
  rozmiar_oryginalu  bigint      not null default 0,
  gzip               boolean     not null default false,
  adres_nazwa        text,
  dodany_by          text        not null default '',
  dodany_at          timestamptz not null default now(),
  unique (klucz, sha256)
);

create index if not exists archiwum_pliki_klucz_idx on public.archiwum_pliki (klucz);
create index if not exists archiwum_pliki_wpis_at_idx on public.archiwum_pliki (wpis_at);
create index if not exists archiwum_pliki_obiekt_idx on public.archiwum_pliki (obiekt);
create index if not exists archiwum_pliki_zrodlo_idx on public.archiwum_pliki (zrodlo);

alter table public.archiwum_pliki enable row level security;

drop policy if exists "authenticated_all" on public.archiwum_pliki;
create policy "authenticated_all" on public.archiwum_pliki
  for all to authenticated using (true) with check (true);

-- ============================================================
-- 3. Functions
-- ============================================================

-- Record a file: a new row, or the existing row of the same file at the same
-- place moved to whichever entry is newer. Runs as the caller (RLS applies).
create or replace function public.archiwum_zapisz(p_wiersz jsonb)
returns void
language sql
set search_path = public, pg_temp
as $$
  insert into public.archiwum_pliki as p (
    zrodlo, wpis, wpis_at, rola, nazwa, sciezka, klucz, sha256, obiekt,
    rozmiar, rozmiar_oryginalu, gzip, adres_nazwa, dodany_by
  )
  select
    r.zrodlo, r.wpis, r.wpis_at, r.rola, r.nazwa, coalesce(r.sciezka, ''), r.klucz, r.sha256, r.obiekt,
    coalesce(r.rozmiar, 0), coalesce(r.rozmiar_oryginalu, 0), coalesce(r.gzip, false), r.adres_nazwa,
    coalesce(r.dodany_by, '')
  from jsonb_populate_record(null::public.archiwum_pliki, p_wiersz) r
  on conflict (klucz, sha256) do update set
    zrodlo = case when excluded.wpis_at > p.wpis_at then excluded.zrodlo else p.zrodlo end,
    wpis = case when excluded.wpis_at > p.wpis_at then excluded.wpis else p.wpis end,
    rola = case when excluded.wpis_at > p.wpis_at then excluded.rola else p.rola end,
    adres_nazwa = coalesce(case when excluded.wpis_at > p.wpis_at then excluded.adres_nazwa end, p.adres_nazwa),
    wpis_at = greatest(p.wpis_at, excluded.wpis_at)
$$;

revoke all on function public.archiwum_zapisz(jsonb) from public, anon;
grant execute on function public.archiwum_zapisz(jsonb) to authenticated;

-- Bytes and objects per bucket, read from Storage itself — the number Supabase
-- bills, orphans included. Signed-in users cannot read `storage.objects` of
-- other buckets through the API, hence security definer; it returns sums only.
create or replace function public.archiwum_zajetosc()
returns table (bucket text, bajty bigint, obiekty bigint)
language sql
stable
security definer
set search_path = storage, public, pg_temp
as $$
  select o.bucket_id::text,
         coalesce(sum((o.metadata->>'size')::bigint), 0)::bigint,
         count(*)::bigint
  from storage.objects o
  group by o.bucket_id
$$;

revoke all on function public.archiwum_zajetosc() from public, anon;
grant execute on function public.archiwum_zajetosc() to authenticated;

-- Objects of `archiwum` no row describes any more — left by an upload whose
-- row never got written, a delete that failed half-way, or a restore that put
-- back an older list. Only those older than a day: a file being sent right now
-- has its object a moment before its row. The app deletes them through the
-- Storage API (deleting rows of storage.objects in SQL is refused, and would
-- leave the bytes behind anyway).
create or replace function public.archiwum_osierocone(p_limit int default 500)
returns setof text
language sql
stable
security definer
set search_path = storage, public, pg_temp
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'archiwum'
    and o.created_at < now() - interval '1 day'
    and not exists (select 1 from public.archiwum_pliki p where p.obiekt = o.name)
  order by o.created_at
  limit greatest(1, least(coalesce(p_limit, 500), 1000))
$$;

revoke all on function public.archiwum_osierocone(int) from public, anon;
grant execute on function public.archiwum_osierocone(int) to authenticated;
