-- Reguły wydatków: the rules that recognise an expense by its recipient
-- Run once in Supabase: SQL Editor → New Query → paste → Run. Idempotent.
--
-- kontrahenci.reguly holds a contractor's rules, one jsonb array:
--   {"id": "…", "account": "<26 digits>", "phrases": ["…"], "note": "…",
--    "certain": {"fingerprint": "…", "at": "…", "by": "…" | "auto": true},
--    "stats": {"fingerprint": "…", "months": ["2026-09", …], "deviated": 0}}
-- A transfer to that account (or with that phrase) is booked to the contractor:
-- through acceptance at first, on its own once the rule is certain. Same trust,
-- same shape and same three months as the apartment rules (reguly-lokali-licznik.sql).
--
-- The function below merges the answers of one conversion into the records under
-- the lock of the contractor's row, so two people converting at once cannot
-- overwrite each other's counts.
--
-- Not run yet = the app works as before, without expense rules: contractors load
-- without them and saving one says that this file has to be run.
--
-- security invoker: the row is changed under the caller's own rights, so the
-- existing row-level policy of `kontrahenci` decides who may do it.

alter table public.kontrahenci
  add column if not exists reguly jsonb not null default '[]'::jsonb;

create or replace function public.reguly_wydatkow_zdarzenia(
  p_kontrahent_id bigint,
  p_zdarzenia jsonb
)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  c_max_months constant integer := 24;
  v_rules  jsonb;
  v_out    jsonb := '[]'::jsonb;
  v_rule   jsonb;
  v_ev     jsonb;
  v_stats  jsonb;
  v_months jsonb;
  v_month  text;
begin
  if p_zdarzenia is null or jsonb_typeof(p_zdarzenia) <> 'array' then
    return;
  end if;

  -- The lock that makes the merge atomic: a second call waits here until this one commits.
  select reguly into v_rules
  from public.kontrahenci
  where id = p_kontrahent_id
  for update;

  if v_rules is null or jsonb_typeof(v_rules) <> 'array' then
    return;
  end if;

  -- jsonb_array_elements hands the elements out in array order, so the rules keep theirs.
  for v_rule in select value from jsonb_array_elements(v_rules) loop
    for v_ev in
      select value from jsonb_array_elements(p_zdarzenia)
      where value->>'rule_id' = v_rule->>'id'
    loop
      v_stats := v_rule->'stats';
      if v_stats is null
         or jsonb_typeof(v_stats) <> 'object'
         or (v_stats->>'fingerprint') is distinct from (v_ev->>'fp') then
        -- No record yet, or one made for the rule as it was before an edit.
        v_stats := jsonb_build_object('fingerprint', v_ev->>'fp', 'months', '[]'::jsonb, 'deviated', 0);
      end if;

      v_months := coalesce(v_stats->'months', '[]'::jsonb);
      if jsonb_typeof(v_months) <> 'array' then
        v_months := '[]'::jsonb;
      end if;

      v_month := v_ev->>'month';
      if coalesce((v_ev->>'confirmed')::integer, 0) > 0
         and v_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
         and not (v_months @> jsonb_build_array(v_month)) then
        -- The month joins the record (sorted, the newest c_max_months kept).
        select coalesce(jsonb_agg(m order by m), '[]'::jsonb)
        into v_months
        from (
          select m
          from jsonb_array_elements_text(v_months || jsonb_build_array(v_month)) as t(m)
          order by m desc
          limit c_max_months
        ) kept;
      end if;

      v_stats := jsonb_build_object(
        'fingerprint', v_ev->>'fp',
        'months', v_months,
        'deviated', coalesce((v_stats->>'deviated')::integer, 0) + greatest(coalesce((v_ev->>'deviated')::integer, 0), 0)
      );
      v_rule := jsonb_set(v_rule, '{stats}', v_stats, true);
    end loop;

    v_out := v_out || jsonb_build_array(v_rule);
  end loop;

  update public.kontrahenci set reguly = v_out where id = p_kontrahent_id;
end;
$$;

-- PostgREST reads the new column and function only after this.
notify pgrst, 'reload schema';
