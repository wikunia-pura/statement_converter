-- "Poczta": the bin. Deleting from "Spam" no longer removes a mail for good — it
-- waits in the bin (status 'kosz', who and when in zamknieta_przez / zamknieta_at)
-- and the app deletes it after 30 days. Run once in the SQL Editor BEFORE the
-- release; safe to run again.
begin;

alter table public.poczta_wiadomosci drop constraint if exists poczta_wiadomosci_status_check;
alter table public.poczta_wiadomosci add constraint poczta_wiadomosci_status_check
  check (status in ('nowa', 'przypisana', 'zadanie', 'zalatwiona', 'bez_akcji', 'automatyczna', 'kosz'));

commit;

notify pgrst, 'reload schema';
