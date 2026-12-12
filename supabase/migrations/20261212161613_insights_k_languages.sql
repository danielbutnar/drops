-- Slice 13 (label tools), C3-21: every location breakdown an owner sees counts a group only with
-- at least 10 consenting voters (the k the other insights already use). The one place without it
-- was the overview's "votes by title language" split (diaspora / Romania per language): a group
-- smaller than k now reads 0, like a city that folds into "Other".
-- insights_overview_compute (2026121214006) is patched in place, so the rest of its body stays
-- exactly as reviewed; the block fails loudly if that body ever changes.

do $$
declare
  v_def text;
  v_dia_old constant text := 'count(*) filter (where geo and public.insights_segment(country_code) = ''diaspora'')::int as diaspora';
  v_ro_old constant text := 'count(*) filter (where geo and country_code = ''RO'')::int as ro';
begin
  select pg_get_functiondef('public.insights_overview_compute(text, uuid, text, timestamptz)'::regprocedure) into v_def;
  if position(v_dia_old in v_def) = 0 or position(v_ro_old in v_def) = 0 then
    raise exception 'insights_overview_compute changed: the k patch for languages was not applied';
  end if;
  v_def := replace(v_def, v_dia_old,
    'case when count(distinct voter_id) filter (where geo and public.insights_segment(country_code) = ''diaspora'') >= k'
    || ' then count(*) filter (where geo and public.insights_segment(country_code) = ''diaspora'') else 0 end::int as diaspora');
  v_def := replace(v_def, v_ro_old,
    'case when count(distinct voter_id) filter (where geo and country_code = ''RO'') >= k'
    || ' then count(*) filter (where geo and country_code = ''RO'') else 0 end::int as ro');
  execute v_def;
end $$;

revoke all on function public.insights_overview_compute(text, uuid, text, timestamptz) from public, anon, authenticated;

delete from public.insights_cache;
