-- Slice 13 (label tools), N-17: one Drop's insights only for that Drop's owner.
--
-- Before: with no owner in the call (the platform view), ?drop=<id> returned one Drop's aggregates
-- for any public Drop, so anyone could read a stranger's per-Drop numbers. Now:
--   * every insights call that names a Drop passes an owner check for that Drop: the caller owns
--     it, or it is a demo Drop (not live real) of a demo account (seeded or app_metadata.demo);
--   * the public brand view of a demo account shows only its demo Drops. Its live real Drops (real
--     people's activity, e.g. a Drop opened in the app during the event) are counted only for the
--     owner. Before, one live real Drop closed the whole brand view to everyone (403);
--   * cached rows are kept apart for the owner and for everyone else;
--   * the platform view without a Drop stays open to everyone, and its Drop picker lists only the
--     Drops a visitor may open.

-- Demo account: seeded or app_metadata.demo, never a test account.
create or replace function public.insights_is_demo_owner(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = p_id and not p.is_test)
     and (p_id::text like '5eed5eed-%'
          or exists (select 1 from auth.users u where u.id = p_id
                     and coalesce(u.raw_app_meta_data->>'demo', '') = 'true'))
$$;

create or replace function public.insights_owner(p_handle text)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if p_handle is null or btrim(p_handle) = '' then return null; end if;
  select id into v_id from public.profiles where handle = lower(btrim(p_handle));
  if v_id is null then raise exception 'not_found'; end if;
  if v_id is not distinct from auth.uid() or public.insights_is_demo_owner(v_id) then return v_id; end if;
  raise exception 'not_owner';
end $$;

-- The scope check every client-callable insights function runs first: the owner (if any), and the
-- named Drop (if any). Returns the scope owner's id (null = platform view).
create or replace function public.insights_guard(p_owner text, p_drop uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare
  v_owner uuid := public.insights_owner(p_owner);
  v_drop_owner uuid;
  v_live boolean;
begin
  if p_drop is not null then
    select owner_id, is_live_real into v_drop_owner, v_live from public.drops where id = p_drop and status <> 'draft';
    if v_drop_owner is null then raise exception 'not_found'; end if;
    if not (v_drop_owner is not distinct from auth.uid()
            or (not v_live and public.insights_is_demo_owner(v_drop_owner))) then
      raise exception 'not_owner';
    end if;
  end if;
  return v_owner;
end $$;

-- The Drops in scope: public (not draft), not owned by a test account; in an owner's view, live
-- real Drops only for the owner.
create or replace function public.insights_drops(p_owner uuid, p_drop uuid, p_type text)
returns setof public.drops language sql stable as $$
  select d.* from public.drops d join public.profiles o on o.id = d.owner_id
  where d.status <> 'draft' and not o.is_test
    and (p_owner is null or d.owner_id = p_owner)
    and (p_owner is null or not d.is_live_real or d.owner_id is not distinct from auth.uid())
    and (p_drop is null or d.id = p_drop)
    and (p_type is null or d.type = p_type)
$$;

-- Cache key suffix: the owner's own view differs from everyone else's (live real Drops, is_self).
create or replace function public.insights_viewer(p_owner text)
returns text language sql stable security definer set search_path = public as $$
  select case when p_owner is not null and exists (
    select 1 from public.profiles where handle = lower(btrim(p_owner)) and id is not distinct from auth.uid())
    then '|self' else '' end
$$;

revoke all on function public.insights_is_demo_owner(uuid) from public, anon, authenticated;
revoke all on function public.insights_owner(text) from public, anon, authenticated;
revoke all on function public.insights_guard(text, uuid) from public, anon, authenticated;
revoke all on function public.insights_drops(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.insights_viewer(text) from public, anon, authenticated;

-- Cached wrappers (2026121213506): the Drop check runs before any cached row is read.
create or replace function public.insights_overview(
  p_owner text default null, p_drop uuid default null, p_type text default null, p_since timestamptz default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_key text := public.insights_cache_key('overview', p_owner, p_drop, p_type, p_since, null) || public.insights_viewer(p_owner);
  v_out jsonb;
begin
  perform public.insights_guard(p_owner, p_drop);
  select payload into v_out from public.insights_cache where key = v_key and computed_at > now() - interval '60 seconds';
  if v_out is not null then return v_out; end if;
  delete from public.insights_cache where computed_at < now() - interval '10 minutes';
  v_out := public.insights_overview_compute(p_owner, p_drop, p_type, date_trunc('minute', p_since));
  if p_owner is null then
    -- Platform view: the Drop picker offers only Drops anyone may open.
    v_out := jsonb_set(v_out, '{drops}', coalesce((
      select jsonb_agg(t.x order by t.o)
      from jsonb_array_elements(v_out->'drops') with ordinality as t(x, o)
      join public.drops d on d.id = (t.x->>'id')::uuid
      where not d.is_live_real and public.insights_is_demo_owner(d.owner_id)), '[]'::jsonb));
  end if;
  insert into public.insights_cache (key, payload, computed_at) values (v_key, v_out, now())
  on conflict (key) do update set payload = excluded.payload, computed_at = excluded.computed_at;
  return v_out;
end $$;

create or replace function public.insights_taste_map(
  p_owner text default null, p_drop uuid default null, p_type text default null,
  p_since timestamptz default null, p_country text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_key text := public.insights_cache_key('map', p_owner, p_drop, p_type, p_since, p_country) || public.insights_viewer(p_owner);
  v_out jsonb;
begin
  perform public.insights_guard(p_owner, p_drop);
  select payload into v_out from public.insights_cache where key = v_key and computed_at > now() - interval '60 seconds';
  if v_out is not null then return v_out; end if;
  v_out := public.insights_taste_map_compute(p_owner, p_drop, p_type, date_trunc('minute', p_since), p_country);
  insert into public.insights_cache (key, payload, computed_at) values (v_key, v_out, now())
  on conflict (key) do update set payload = excluded.payload, computed_at = excluded.computed_at;
  return v_out;
end $$;

create or replace function public.insights_cards(
  p_owner text default null, p_drop uuid default null, p_type text default null, p_since timestamptz default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_key text := public.insights_cache_key('cards', p_owner, p_drop, p_type, p_since, null) || public.insights_viewer(p_owner);
  v_out jsonb;
begin
  perform public.insights_guard(p_owner, p_drop);
  select payload into v_out from public.insights_cache where key = v_key and computed_at > now() - interval '60 seconds';
  if v_out is not null then return v_out; end if;
  v_out := public.insights_cards_compute(p_owner, p_drop, p_type, date_trunc('minute', p_since));
  insert into public.insights_cache (key, payload, computed_at) values (v_key, v_out, now())
  on conflict (key) do update set payload = excluded.payload, computed_at = excluded.computed_at;
  return v_out;
end $$;

-- insights_city (2026121213306), same body, guarded.
create or replace function public.insights_city(
  p_city text, p_country text, p_owner text default null, p_drop uuid default null,
  p_type text default null, p_since timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  k constant integer := 10;
  v_owner uuid := public.insights_guard(p_owner, p_drop);
  v_votes integer;
  v_voters integer;
  v_out jsonb;
begin
  select count(*), count(distinct voter_id) into v_votes, v_voters
  from public.insights_votes(v_owner, p_drop, p_type, p_since) v
  where v.geo and v.city = p_city and v.country_code = p_country;
  if v_voters < k then
    return jsonb_build_object('city', p_city, 'country_code', p_country, 'hidden', true, 'k', k);
  end if;
  with t as (
    select v.entry_id, count(*)::int as n from public.insights_votes(v_owner, p_drop, p_type, p_since) v
    where v.geo and v.city = p_city and v.country_code = p_country
    group by v.entry_id order by n desc limit 5)
  select jsonb_build_object(
    'city', p_city, 'country_code', p_country, 'segment', public.insights_segment(p_country),
    'votes', v_votes, 'voters', v_voters, 'hidden', false, 'k', k,
    'top', coalesce(jsonb_agg(jsonb_build_object(
             'id', e.id, 'drop_id', d.id, 'drop_title', d.title, 'type', d.type, 'owner_name', o.display_name,
             'label', public.insights_label(e.payload, e.caption), 'votes', t.n,
             'share', round(t.n::numeric / v_votes, 4), 'author_handle', a.handle) order by t.n desc), '[]'::jsonb))
  into v_out
  from t join public.entries e on e.id = t.entry_id join public.drops d on d.id = e.drop_id
  join public.profiles o on o.id = d.owner_id join public.profiles a on a.id = e.author_id;
  return v_out;
end $$;

grant execute on function public.insights_overview(text, uuid, text, timestamptz) to anon, authenticated;
grant execute on function public.insights_taste_map(text, uuid, text, timestamptz, text) to anon, authenticated;
grant execute on function public.insights_city(text, text, text, uuid, text, timestamptz) to anon, authenticated;
grant execute on function public.insights_cards(text, uuid, text, timestamptz) to anon, authenticated;

-- Cached rows were computed before the check existed.
delete from public.insights_cache;
