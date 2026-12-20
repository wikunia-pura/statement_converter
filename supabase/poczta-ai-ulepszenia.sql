-- ============================================================
-- Poczta: two additions for the AI's card (run after poczta.sql, BEFORE
-- restore-transakcja.sql — its restore of names sets the new flag).
-- Idempotent: safe to run again.
-- ============================================================

-- ------------------------------------------------------------
-- 1. A person who takes no mail — `app_users.poczta_wylaczona`
-- ------------------------------------------------------------
-- Ticked in Ustawienia → Użytkownicy: the AI never proposes the person for a
-- mail, nor falls back on them when it spreads the work (someone who only
-- builds the app, an account of a machine). Until this runs, the app reads the
-- list without the column and proposes everybody.
alter table public.app_users add column if not exists poczta_wylaczona boolean not null default false;

-- A grant REPLACES the earlier one, so it lists every column a person may edit
-- (see poczta.sql): the names, the colour, the scope, and now the flag.
revoke update on public.app_users from authenticated;
grant update (first_name, last_name, color, zakres, poczta_wylaczona) on public.app_users to authenticated;

-- ------------------------------------------------------------
-- 2. The text of a mail's PDF attachments — `poczta_wiadomosci.zalaczniki_tekst`
-- ------------------------------------------------------------
-- Read at the scan only when the mail itself says next to nothing ("W załączniku
-- faktura."), from the PDFs' text layer (no OCR), at most 6 000 characters. For
-- the AI only; dropped together with the mail's text after the retention, and
-- never in a backup (neither is the text). Until this runs, the app stores mails
-- without it.
alter table public.poczta_wiadomosci add column if not exists zalaczniki_tekst text;

notify pgrst, 'reload schema';
