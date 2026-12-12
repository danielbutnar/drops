-- Lineup signals (lineup tool): what Drops' OWN data says about each act in a lineup Drop's pool.
-- Nothing external: no streams, listeners or charts. Every number is in-app activity.
--   picks / pickers / votes : published entries that picked the act, and the votes on them
--                             (entries.votes_count is already public on every entry).
--   cities                  : where the voters on those picks are, from consenting voters only
--                             (votes.city is copied only with consent_insights), k >= 10 distinct
--                             voters per city, and only where insights may show this Drop
--                             (its owner, or a demo Drop of a demo owner: insights_guard's rule).
--   fans / overlap          : people who took part in the act's own Drops, and how many of them
--                             also took part in the festival's other Drops (drop_participants is
--                             public). Under k fans the numbers are withheld.
-- One read, no writes; callable by anyone who can open the Drop.

create or replace function public.lineup_signals(p_drop uuid)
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
  where x.owner_id = v_festival and x.id <> p_drop and x.status <> 'draft';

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
           'geo_voters', case when v_cities then coalesce(gt.n, 0) end,
           'cities', case when v_cities then coalesce((
              select jsonb_agg(jsonb_build_object('city', g.city, 'country_code', g.country_code, 'n', g.n) order by g.r)
              from geo g where g.k = a.k and g.n >= v_k and g.r <= 5), '[]'::jsonb) end)
         order by a.votes desc, a.picks desc, a.name), '[]'::jsonb)
  into v_acts
  from acts a left join geo_total gt on gt.k = a.k;

  -- Per act in the owner's pool: its account, and the audience overlap with the festival.
  with fest as (
    select distinct dp.user_id
    from public.drop_participants dp
    join public.drops x on x.id = dp.drop_id
    where x.owner_id = v_festival and x.id <> p_drop and x.status <> 'draft'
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
    join public.drops x on x.owner_id = c.account and x.id <> p_drop and x.status <> 'draft'
    join public.drop_participants dp on dp.drop_id = x.id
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
                      join public.drops x on x.id = dp.drop_id where x.status <> 'draft'),
    'festival', (select jsonb_build_object('handle', p.handle, 'display_name', p.display_name, 'fans', v_fest_fans)
                 from public.profiles p where p.id = v_festival),
    'total_votes', (select coalesce(sum(votes_count), 0)::int from public.entries where drop_id = p_drop and status = 'published'),
    'acts', v_acts,
    'pool', v_pool,
    'generated_at', now()
  );
end $$;

revoke all on function public.lineup_signals(uuid) from public, anon, authenticated;
grant execute on function public.lineup_signals(uuid) to anon, authenticated;
