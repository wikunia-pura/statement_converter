-- Pozwy sądowe: what a flat owes the community, with statutory interest
-- Run once in Supabase: SQL Editor → New Query → paste → Run. Idempotent.
-- Run BEFORE the release that reads it: without these tables the module does
-- not load. Run supabase/restore-transakcja.sql again afterwards too — the
-- restore function must know both tables, or "Przywróć z kopii" refuses a
-- backup that carries them.

-- ============================================================
-- 1. Entries — one debtor's case each
-- ============================================================
-- The community is one of the Adresy list, kept by NAME (like CIT and the
-- dashboard tables), so an entry survives a backup restore that renumbers
-- `adresy`. A community has any number of entries (debtors, or the same debtor
-- worked out again), so there is no unique key beyond the id.
-- `dane` holds the whole entry: the debtor, the creditor as the card names it,
-- the imported XLS rows of every year, the user's decisions (what each gap is,
-- where each payment goes, due dates, resolutions), what Księgowania showed of
-- the flat's transfers, the case's dates and notes, and a SNAPSHOT of the last
-- computed result with the rate periods it used — so a printed card can always
-- be explained later, whatever the rate table says by then.

create table if not exists public.pozwy_sadowe (
  id          bigserial primary key,
  adres_nazwa text        not null,
  dane        jsonb       not null,
  created_at  timestamptz not null default now(),
  created_by  text        not null default '',
  updated_at  timestamptz not null default now(),
  updated_by  text        not null default ''
);

create index if not exists pozwy_sadowe_adres_nazwa_idx on public.pozwy_sadowe (adres_nazwa);

-- ============================================================
-- 2. The statutory rate for delay (art. 481 § 2 KC), period by period
-- ============================================================
-- Taken from NBP's published archive of the reference rate
-- (static.nbp.pl/dane/stopy/stopy_procentowe_archiwum.xml): stawka = reference
-- rate + 5.5 p.p., from 1 January 2016. The app refreshes it before every
-- computation; when NBP does not answer, the user may choose to go on with
-- these stored periods. `sprawdzono_at` is when NBP last confirmed the row.

create table if not exists public.pozwy_stawki (
  id                 bigserial primary key,
  obowiazuje_od      date          not null unique,
  stopa_referencyjna numeric(6, 2) not null,
  stawka             numeric(6, 2) not null,
  zrodlo             text          not null default 'nbp',
  pobrano_at         timestamptz,
  sprawdzono_at      timestamptz
);

-- ============================================================
-- 3. Row-Level Security — same model as every other table: any signed-in user
-- reads and writes everything (the data is shared). Anonymous users get nothing.
-- ============================================================

alter table public.pozwy_sadowe enable row level security;
alter table public.pozwy_stawki enable row level security;

drop policy if exists "authenticated_all" on public.pozwy_sadowe;
create policy "authenticated_all" on public.pozwy_sadowe
  for all to authenticated using (true) with check (true);

drop policy if exists "authenticated_all" on public.pozwy_stawki;
create policy "authenticated_all" on public.pozwy_stawki
  for all to authenticated using (true) with check (true);
