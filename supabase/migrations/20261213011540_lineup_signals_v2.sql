-- Lineup signals v2 (lineup tool, after the independent quality bar ops/quality/lineup/BAR.md):
--   voters      : different people who voted for an act's picks (each fan has 3 votes), k >= 10,
--                 and new_voters: how many of them never joined the festival's other Drops.
--   top_reasons : the 3 most-voted published picks of each act (id, @handle, reason, votes).
--   top_entry   : the Drop's leading entry, so the Board can say when the top act and top entry differ.
--   Fans, overlap and the baselines leave out test accounts and Drops the app hides
--   (hidden_at, read through to_jsonb so this works before and after that column exists).
-- Replaces the compute body only; the cached wrapper lineup_signals (20261213005540) is unchanged.

create or replace function public.lineup_signals_compute(p_drop uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_k constant int := 10;
  v_drop public.drops;
  v_festival uuid;
  v_cities boolean;
  v_demo boolean;
  v_fest_fans int;
  v_acts jsonb;
  v_pool jsonb;
  v_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  select * into v_drop from public.drops where id = p_drop and status <> 'draft' and type = 'lineup';
  if v_drop.id is null then raise exception 'not_found'; end if;

  v_festival := case when coalesce(v_drop.config->>'festival_account', '') ~* v_uuid
                     then (v_drop.config->>'festival_account')::uuid else v_drop.owner_id end;
  v_demo := not v_drop.is_live_real and public.insights_is_demo_owner(v_drop.owner_id);
  v_cities := v_drop.owner_id is not distinct from auth.uid() or v_demo;

  -- The festival's existing fans: everyone who took part in its other public Drops.
  select count(distinct dp.user_id)::int into v_fest_fans
  from public.drop_participants dp
  join public.drops x on x.id = dp.drop_id
  join public.profiles pp on pp.id = dp.user_id and not pp.is_test
  where x.owner_id = v_festival and x.id <> p_drop and x.status <> 'draft' and (to_jsonb(x) ->> 'hidden_at') is null;

  -- Per picked act (any name a published entry picked).
  with e as (
    select id, author_id, votes_count, lower(btrim(payload->>'artist')) as k, btrim(payload->>'artist') as name
    from public.entries
    where drop_id = p_drop and status = 'published' and coalesce(btrim(payload->>'artist'), '') <> ''
  ),
  acts as (
    select k, min(name) as name, count(*)::int as picks, count(distinct author_id)::int as pickers,
           coalesce(sum(votes_count), 0)::int as votes
    from e group by k
  ),
  ff as (
    select distinct dp.user_id
    from public.drop_participants dp
    join public.drops x on x.id = dp.drop_id
    where x.owner_id = v_festival and x.id <> p_drop and x.status <> 'draft' and (to_jsonb(x) ->> 'hidden_at') is null
  ),
  voters as (
    select e.k, count(distinct v.voter_id)::int as n,
           count(distinct v.voter_id) filter (where not exists (select 1 from ff where ff.user_id = v.voter_id))::int as new_n
    from public.votes v
    join e on e.id = v.entry_id
    join public.profiles p on p.id = v.voter_id
    where v.drop_id = p_drop and not p.is_test
    group by e.k
  ),
  geo_voters as (
    select distinct e.k, v.voter_id, v.city, v.country_code
    from public.votes v
    join e on e.id = v.entry_id
    join public.profiles p on p.id = v.voter_id
    where v_cities and v.drop_id = p_drop and v.city is not null and p.consent_insights and not p.is_test
  ),
  geo_total as (select k, count(distinct voter_id)::int as n from geo_voters group by k),
  geo as (
    select k, city, country_code, count(*)::int as n,
           row_number() over (partition by k order by count(*) desc, city) as r
    from geo_voters group by k, city, country_code
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'key', a.k, 'name', a.name, 'picks', a.picks, 'pickers', a.pickers, 'votes', a.votes,
           -- Different people who voted for any pick of this act (3 votes each: votes are not fans). Under k: withheld.
           'voters', case when coalesce(vt.n, 0) >= v_k then vt.n end,
           -- Of those, people who never took part in the festival's other Drops: new audience.
           'new_voters', case when coalesce(vt.n, 0) >= v_k then vt.new_n end,
           -- The fans' best reasons for this act: its 3 most-voted published picks.
           'top_reasons', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'handle', t.handle, 'reason', t.reason, 'votes', t.votes_count)
                                                     order by t.votes_count desc, t.created_at), '[]'::jsonb)
                           from (select e2.id, pr.handle, btrim(e2.payload->>'reason') as reason, e2.votes_count, e2.created_at
                                 from public.entries e2 join public.profiles pr on pr.id = e2.author_id
                                 where e2.drop_id = p_drop and e2.status = 'published' and lower(btrim(e2.payload->>'artist')) = a.k
                                 order by e2.votes_count desc, e2.created_at limit 3) t),
           'geo_voters', case when v_cities then coalesce(gt.n, 0) end,
           'cities', case when v_cities then coalesce((
              select jsonb_agg(jsonb_build_object('city', g.city, 'country_code', g.country_code, 'n', g.n) order by g.r)
              from geo g where g.k = a.k and g.n >= v_k and g.r <= 5), '[]'::jsonb) end)
         order by a.votes desc, a.picks desc, a.name), '[]'::jsonb)
  into v_acts
  from acts a left join geo_total gt on gt.k = a.k left join voters vt on vt.k = a.k;

  -- Per act in the owner's pool: its account, and the audience overlap with the festival.
  with fest as (
    select distinct dp.user_id
    from public.drop_participants dp
    join public.drops x on x.id = dp.drop_id
    join public.profiles pp on pp.id = dp.user_id and not pp.is_test
    where x.owner_id = v_festival and x.id <> p_drop and x.status <> 'draft' and (to_jsonb(x) ->> 'hidden_at') is null
  ),
  cand as (
    select lower(btrim(c->>'name')) as k, btrim(c->>'name') as name,
           case when coalesce(c->>'account', '') ~* v_uuid then (c->>'account')::uuid end as account
    from jsonb_array_elements(case when jsonb_typeof(v_drop.config->'candidates') = 'array'
                                   then v_drop.config->'candidates' else '[]'::jsonb end) c
    where coalesce(btrim(c->>'name'), '') <> ''
  ),
  act_fans as (
    select distinct c.k, dp.user_id
    from cand c
    join public.drops x on x.owner_id = c.account and x.id <> p_drop and x.status <> 'draft' and (to_jsonb(x) ->> 'hidden_at') is null
    join public.drop_participants dp on dp.drop_id = x.id
    join public.profiles pp on pp.id = dp.user_id and not pp.is_test
  ),
  counts as (
    select af.k, count(*)::int as fans, count(f.user_id)::int as overlap
    from act_fans af left join fest f on f.user_id = af.user_id
    group by af.k
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'key', c.k, 'name', c.name,
           'account', case when p.id is null then null else jsonb_build_object(
             'handle', p.handle, 'display_name', p.display_name, 'kind', p.kind, 'avatar', p.avatar,
             'verified', p.verified, 'city', p.city) end,
           'fans', case when coalesce(n.fans, 0) >= v_k then n.fans end,
           'overlap', case when coalesce(n.fans, 0) >= v_k then n.overlap end)), '[]'::jsonb)
  into v_pool
  from cand c
  left join public.profiles p on p.id = c.account
  left join counts n on n.k = c.k;

  return jsonb_build_object(
    'k', v_k,
    'demo', v_demo,
    'cities_visible', v_cities,
    -- The baseline for overlap: the share of everyone active on Drops who is a festival fan.
    'platform_fans', (select count(distinct dp.user_id)::int from public.drop_participants dp
                      join public.drops x on x.id = dp.drop_id
                      join public.profiles pp on pp.id = dp.user_id and not pp.is_test
                      where x.status <> 'draft' and (to_jsonb(x) ->> 'hidden_at') is null),
    -- The leading entry (the Drop's own rule picks an entry, not an act): ties go to the earlier one.
    'top_entry', (select jsonb_build_object('id', t.id, 'artist', btrim(t.payload->>'artist'), 'handle', pr.handle, 'votes', t.votes_count)
                  from public.entries t join public.profiles pr on pr.id = t.author_id
                  where t.drop_id = p_drop and t.status = 'published'
                  order by t.votes_count desc, t.created_at limit 1),
    'festival', (select jsonb_build_object('handle', p.handle, 'display_name', p.display_name, 'fans', v_fest_fans)
                 from public.profiles p where p.id = v_festival),
    'total_votes', (select coalesce(sum(votes_count), 0)::int from public.entries where drop_id = p_drop and status = 'published'),
    'acts', v_acts,
    'pool', v_pool,
    'generated_at', now()
  );
end $$;

revoke all on function public.lineup_signals_compute(uuid) from public, anon, authenticated;
