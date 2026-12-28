-- Reguły lokali: the record of how often each rule was confirmed — "reguła pewna"
-- Run in Supabase: SQL Editor → New Query → paste → Run. Idempotent.
-- RUN AGAIN after 2026-12-28 (the "numbers" of a record): until then the app keeps
-- asking every month about a payer who always writes the same other number.
--
-- A rule of an address (adresy.apartment_mappings, one jsonb array) may carry
--   "stats": { "fingerprint": "…", "months": ["2026-09", …], "deviated": 0 }
-- = in how many different statement months the user accepted a hit of the rule
-- unchanged, and how many times they answered against it. It may also hold
--   "numbers": ["200", …]
-- = other apartment numbers stated by payments the user confirmed all the same; a
-- payment that states a number not listed here is shown even when the rule is certain. Three months without
-- an overruling is when the app marks the rule certain by itself (in the client,
-- after it records the answers of a conversion); a certain rule's hits are booked
-- without a visit to the acceptance screen.
--
-- Two people may convert at the same time, so the counters cannot be written the
-- way the rest of an address is (read the array, change it, write it back — the
-- slower of the two would lose the other's count). This function does the whole
-- merge under the lock of the address row: every call sees the array as the
-- previous call left it.
--
-- The app only ever sends events (one rule, one statement month, how many hits
-- were confirmed / overruled). The fingerprint travels with them: a stored record
-- made for another fingerprint (the rule was edited since) is replaced, not added to.
--
-- Not run yet = everything but the counters works (marking a rule certain by hand,
-- "Akceptuj wszystkie z reguł", the "are you sure?" question for a certain rule);
-- the app notes the failed call in its log and goes on — a conversion never fails
-- because of it. The count-based "Zaufana reguła" proposal and the "are you sure?"
-- question for a rule that is not certain wait for the counters.
--
-- security invoker: the address row is changed under the caller's own rights, so
-- the existing row-level policy of `adresy` decides who may do it.

create or replace function public.reguly_lokali_zdarzenia(
  p_adres_id integer,
  p_zdarzenia jsonb
)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  c_max_months constant integer := 24;
  c_max_numbers constant integer := 12;
  v_rules  jsonb;
  v_out    jsonb := '[]'::jsonb;
  v_rule   jsonb;
  v_ev     jsonb;
  v_stats  jsonb;
  v_months jsonb;
  v_month  text;
  v_numbers jsonb;
begin
  if p_zdarzenia is null or jsonb_typeof(p_zdarzenia) <> 'array' then
    return;
  end if;

  -- The lock that makes the merge atomic: a second call waits here until this one commits.
  select apartment_mappings into v_rules
  from public.adresy
  where id = p_adres_id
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

      -- Numbers join in the order they were first seen; the newest c_max_numbers are kept.
      v_numbers := coalesce(v_stats->'numbers', '[]'::jsonb);
      if jsonb_typeof(v_numbers) <> 'array' then
        v_numbers := '[]'::jsonb;
      end if;
      if jsonb_typeof(v_ev->'numbers') = 'array' then
        select coalesce(jsonb_agg(n order by first_at), '[]'::jsonb)
        into v_numbers
        from (
          select n, min(at) as first_at
          from jsonb_array_elements_text(v_numbers || (v_ev->'numbers')) with ordinality as t(n, at)
          group by n
          order by first_at desc
          limit c_max_numbers
        ) kept;
      end if;

      v_stats := jsonb_build_object(
        'fingerprint', v_ev->>'fp',
        'months', v_months,
        'deviated', coalesce((v_stats->>'deviated')::integer, 0) + greatest(coalesce((v_ev->>'deviated')::integer, 0), 0)
      );
      if jsonb_array_length(v_numbers) > 0 then
        v_stats := v_stats || jsonb_build_object('numbers', v_numbers);
      end if;
      v_rule := jsonb_set(v_rule, '{stats}', v_stats, true);
    end loop;

    v_out := v_out || jsonb_build_array(v_rule);
  end loop;

  update public.adresy set apartment_mappings = v_out where id = p_adres_id;
end;
$$;
