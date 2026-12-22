-- Księgowania: what each statement file says about itself — its period and balances
-- Run once in Supabase: SQL Editor → New Query → paste → Run. Idempotent.
--
-- The "Niepełny miesiąc" badge on the Pulpit used to guess a statement's days
-- from its first and last transaction, so a full-month statement whose first
-- payment came on the 5th looked partial. The app now reads the period from the
-- accounting file itself (camt FrToDt, MT940 :60F:/:62F:, Erste <begin>/<end>),
-- and for banks whose file does not state the start (ING, Alior, PKO SA) it
-- links consecutive statements of an account by balance: this opening balance
-- must equal the previous statement's closing balance.
--
-- statement_facts holds {converter, account, from, to, opening, closing, number}
-- with balances in grosze. It is stored on both the conversion record and the
-- statement pinned by the folder scan. Until this runs the app keeps working and
-- falls back to transaction dates.

alter table public.ksiegowania_konwersje
  add column if not exists statement_facts jsonb;

alter table public.ksiegowania_pliki
  add column if not exists statement_facts jsonb;

notify pgrst, 'reload schema';
