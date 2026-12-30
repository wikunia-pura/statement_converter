-- "Kontrahenci": an entry no longer in use. It stays in the book (the DOM import
-- still recognises it, so no duplicate appears) and is never matched or offered
-- when booking. Run once in the SQL Editor BEFORE the release; safe to run again.
alter table public.kontrahenci
  add column if not exists nieaktywny boolean not null default false;

notify pgrst, 'reload schema';
