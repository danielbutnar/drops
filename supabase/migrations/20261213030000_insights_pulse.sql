-- Insights "pulse": the decision layer of the insights screen (ops/design/insights/INSIGHTS_SPEC.md).
-- This migration only creates two functions: no backfill, no aggregation at apply time.
-- One read, computed at read time and cached like the others (insights_cache, 60 s), with the same
-- access rules (insights_guard, insights_drops: no test accounts, no hidden or draft Drops, a live
-- real Drop only for its owner). Every number is a count of real rows by created_at; no series is
-- invented. Each table is read once and grouped (no per-Drop or per-window rescans).
--   * period: the chosen window [p_since, now) and the equal window before it (null = all time);
--   * momentum: the last 24 h against the 24 h before, always;
--   * series: votes, entries and first-time fans per hour (span <= 4 days), day (<= 120) or week;
--   * funnel: of the fans who joined a Drop in the period, how many voted, created, came back on
--     another day, and follow the owner;
--   * trending: entries and cities by votes in the last 24 h (cities: >= k distinct consenting voters);
--   * drops: one row per Drop with its top 3 and a two-proportion z of leader vs runner-up;
--   * attributes: vote share per colour and garment (merch);
--   * overlap: other owners whose Drops the same fans joined (owner view, >= k shared fans);
--   * seeded: the share of activity from seeded demo profiles, so demo numbers say so.
set statement_timeout = '20s';
set lock_timeout = '5s';

create or replace function public.insights_pulse_compute(
  p_owner text default null, p_drop uuid default null, p_type text default null, p_since timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  k constant integer := 10;
  v_owner uuid := public.insights_owner(p_owner);
  v_now timestamptz := now();
  v_d1 timestamptz := now() - interval '24 hours';
  v_d0 timestamptz := now() - interval '48 hours';
  v_lo timestamptz := p_since;
  v_plo timestamptz := case when p_since is null then null else p_since - (now() - p_since) end;
  v_out jsonb;
begin
  with
  sd as materialized (select id, title, type, status, is_live_real, opens_at, closes_at, created_at, made_real
                      from public.insights_drops(v_owner, p_drop, p_type)),
  vv as materialized (select drop_id, entry_id, voter_id, created_at, city, country_code, geo
                      from public.insights_votes(v_owner, p_drop, p_type, null)),
  se as materialized (
    select e.id, e.drop_id, e.author_id, e.parent_id, e.created_at, e.payload, e.caption
    from public.entries e join sd on sd.id = e.drop_id join public.profiles p on p.id = e.author_id
    where e.status = 'published' and not p.is_test),
  act as materialized (
    select voter_id as uid, drop_id, created_at from vv
    union all select author_id, drop_id, created_at from se),
  firsts as materialized (select uid, min(created_at) as first_at from act group by uid),
  ss_all as materialized (
    select s.id, s.user_id, s.drop_id, s.created_at from public.shares s
    where s.drop_id in (select id from sd)
    union all
    select s.id, s.user_id, e.drop_id, s.created_at from public.shares s join se e on e.id = s.entry_id where s.drop_id is null),
  joins as (select p.created_at from ss_all s join public.profiles p on p.joined_via = 'share:' || s.id::text
            where not p.is_test),
  fo as materialized (select f.follower_id, f.created_at from public.follows f
                      where v_owner is not null and f.followee_id = v_owner),
  -- KPIs in four windows: cur / prev (the chosen period, prev only with a window) and d1 / d0 (24 h).
  ka as (select
           count(distinct uid) filter (where v_lo is null or created_at >= v_lo) as cur,
           count(distinct uid) filter (where v_plo is not null and created_at >= v_plo and created_at < v_lo) as prev,
           count(distinct uid) filter (where created_at >= v_d1) as d1,
           count(distinct uid) filter (where created_at >= v_d0 and created_at < v_d1) as d0 from act),
  kf as (select
           count(*) filter (where v_lo is null or first_at >= v_lo) as cur,
           count(*) filter (where v_plo is not null and first_at >= v_plo and first_at < v_lo) as prev,
           count(*) filter (where first_at >= v_d1) as d1,
           count(*) filter (where first_at >= v_d0 and first_at < v_d1) as d0 from firsts),
  kv as (select
           count(*) filter (where v_lo is null or created_at >= v_lo) as cur,
           count(*) filter (where v_plo is not null and created_at >= v_plo and created_at < v_lo) as prev,
           count(*) filter (where created_at >= v_d1) as d1,
           count(*) filter (where created_at >= v_d0 and created_at < v_d1) as d0 from vv),
  ke as (select
           count(*) filter (where v_lo is null or created_at >= v_lo) as cur,
           count(*) filter (where v_plo is not null and created_at >= v_plo and created_at < v_lo) as prev,
           count(*) filter (where created_at >= v_d1) as d1,
           count(*) filter (where created_at >= v_d0 and created_at < v_d1) as d0,
           count(*) filter (where parent_id is not null and (v_lo is null or created_at >= v_lo)) as rcur,
           count(*) filter (where parent_id is not null and v_plo is not null and created_at >= v_plo and created_at < v_lo) as rprev,
           count(*) filter (where parent_id is not null and created_at >= v_d1) as rd1,
           count(*) filter (where parent_id is not null and created_at >= v_d0 and created_at < v_d1) as rd0 from se),
  ks as (select
           count(*) filter (where v_lo is null or created_at >= v_lo) as cur,
           count(*) filter (where v_plo is not null and created_at >= v_plo and created_at < v_lo) as prev,
           count(*) filter (where created_at >= v_d1) as d1,
           count(*) filter (where created_at >= v_d0 and created_at < v_d1) as d0 from ss_all),
  kj as (select
           count(*) filter (where v_lo is null or created_at >= v_lo) as cur,
           count(*) filter (where v_plo is not null and created_at >= v_plo and created_at < v_lo) as prev,
           count(*) filter (where created_at >= v_d1) as d1,
           count(*) filter (where created_at >= v_d0 and created_at < v_d1) as d0 from joins),
  kfo as (select
           count(*) filter (where v_lo is null or created_at >= v_lo) as cur,
           count(*) filter (where v_plo is not null and created_at >= v_plo and created_at < v_lo) as prev,
           count(*) filter (where created_at >= v_d1) as d1,
           count(*) filter (where created_at >= v_d0 and created_at < v_d1) as d0 from fo),
  -- Series: from the first activity (or the window start) to now.
  span as (select coalesce(v_lo, (select min(created_at) from act)) as lo),
  bucket as (select lo, case when v_now - lo <= interval '4 days' then interval '1 hour'
                             when v_now - lo <= interval '120 days' then interval '1 day'
                             else interval '7 days' end as b
             from span where lo is not null),
  grid as (select g.t from bucket b
           cross join lateral generate_series(date_bin(b.b, b.lo, timestamptz '2026-01-05 00:00+00'), v_now, b.b) as g(t)),
  sv as (select date_bin(b.b, vv.created_at, timestamptz '2026-01-05 00:00+00') as t, count(*)::int as n
         from vv cross join bucket b where vv.created_at >= b.lo group by 1),
  sen as (select date_bin(b.b, se.created_at, timestamptz '2026-01-05 00:00+00') as t, count(*)::int as n
          from se cross join bucket b where se.created_at >= b.lo group by 1),
  sf as (select date_bin(b.b, f.first_at, timestamptz '2026-01-05 00:00+00') as t, count(*)::int as n
         from firsts f cross join bucket b where f.first_at >= b.lo group by 1),
  -- Funnel: accounts that joined a Drop in the period, then voted, created, shared, came back, follow (room phones without an account are not in it).
  dp as (select dp.user_id, bool_or(dp.voted) as voted, bool_or(dp.entered or dp.remixed) as created
         from public.drop_participants dp join sd on sd.id = dp.drop_id join public.profiles p on p.id = dp.user_id
         where not p.is_test and (v_lo is null or dp.created_at >= v_lo)
         group by dp.user_id),
  days as (select a.uid, count(distinct (a.created_at at time zone 'Europe/Bucharest')::date) as n
           from act a where v_lo is null or a.created_at >= v_lo group by a.uid),
  funnel as (select count(*)::int as joined,
                    count(*) filter (where dp.voted)::int as voted,
                    count(*) filter (where dp.created)::int as created,
                    count(*) filter (where d.n >= 2)::int as returned,
                    count(sh.user_id)::int as shared,
                    case when v_owner is null then null else count(fo.follower_id)::int end as followed
             from dp left join days d on d.uid = dp.user_id
             left join (select distinct user_id from ss_all where v_lo is null or created_at >= v_lo) sh on sh.user_id = dp.user_id
             left join (select distinct follower_id from fo) fo on fo.follower_id = dp.user_id),
  -- Trending now: entries and cities by votes in the last 24 h against the 24 h before.
  ent24 as (select vv.entry_id,
                   count(*) filter (where vv.created_at >= v_d1)::int as d1,
                   count(*) filter (where vv.created_at < v_d1)::int as d0
            from vv where vv.created_at >= v_d0 and vv.entry_id is not null group by 1),
  rising as (select e.id, e.drop_id, sd.title as drop_title, sd.type, public.insights_label(e.payload, e.caption) as label,
                    x.d1, x.d0, a.handle as author_handle
             from ent24 x join se e on e.id = x.entry_id join sd on sd.id = e.drop_id
             join public.profiles a on a.id = e.author_id
             where x.d1 > 0 order by x.d1 desc, x.d1 - x.d0 desc limit 5),
  city24 as (select vv.city, vv.country_code,
                    count(*) filter (where vv.created_at >= v_d1)::int as d1,
                    count(*) filter (where vv.created_at < v_d1)::int as d0,
                    count(distinct vv.voter_id) filter (where vv.created_at >= v_d1)::int as voters
             from vv where vv.geo and vv.created_at >= v_d0 group by 1, 2),
  -- Per Drop, each source grouped once.
  dv as (select drop_id, count(*)::int as votes,
                count(*) filter (where created_at >= v_d1)::int as votes_d1,
                count(*) filter (where created_at >= v_d0 and created_at < v_d1)::int as votes_d0
         from vv group by 1),
  dfan as (select drop_id, count(distinct uid)::int as fans from act group by 1),
  den as (select drop_id, count(*)::int as entries, count(*) filter (where parent_id is not null)::int as remixes
          from se group by 1),
  dsh as (select drop_id, count(*)::int as shares from ss_all group by 1),
  ev as (select vv.drop_id, vv.entry_id, count(*)::int as n from vv where vv.entry_id is not null group by 1, 2),
  evr as materialized (select ev.*, row_number() over (partition by ev.drop_id order by ev.n desc, ev.entry_id) as r,
                              sum(ev.n) over (partition by ev.drop_id)::int as tot from ev),
  dtop as (select r.drop_id, jsonb_agg(jsonb_build_object('id', r.entry_id, 'label', public.insights_label(e.payload, e.caption),
                                  'votes', r.n, 'share', round(r.n::numeric / nullif(r.tot, 0), 4)) order by r.r) as top
           from evr r join se e on e.id = r.entry_id where r.r <= 3 group by r.drop_id),
  dz as (select r1.drop_id,
                (r1.n - r2.n)::numeric / nullif(sqrt((r1.n + r2.n)::numeric - power(r1.n - r2.n, 2)::numeric / nullif(r1.tot, 0)), 0) as z
         from evr r1 join evr r2 on r2.drop_id = r1.drop_id and r2.r = 2 where r1.r = 1),
  -- Attribute demand: share of votes per colour / garment (merch) across the scope's entries.
  attr as (
    select kv.key as attr, kv.val, kv.hex, count(*)::int as votes
    from vv join se e on e.id = vv.entry_id join sd d on d.id = e.drop_id
    cross join lateral (values
      ('color', nullif(btrim(case when jsonb_typeof(e.payload->'color') = 'object' then e.payload->'color'->>'name'
                                  else e.payload->>'color' end), ''),
                case when jsonb_typeof(e.payload->'color') = 'object' then e.payload->'color'->>'hex' end),
      ('garment', nullif(btrim(e.payload->>'garment'), ''), null::text)) as kv(key, val, hex)
    where d.type = 'merch' and kv.val is not null and (v_lo is null or vv.created_at >= v_lo)
    group by 1, 2, 3),
  -- Fans in common with other owners: owner view only, from drop_participants (indexed by user),
  -- public demo Drops of brand accounts only, >= k shared fans.
  mine as materialized (select distinct uid from act where v_owner is not null),
  others as (
    select o.handle, o.display_name, o.kind, count(distinct dp.user_id)::int as shared
    from mine m join public.drop_participants dp on dp.user_id = m.uid
    join public.drops d on d.id = dp.drop_id join public.profiles o on o.id = d.owner_id
    where d.owner_id <> v_owner and d.status <> 'draft' and d.hidden_at is null
      and not o.is_test and not d.is_live_real and o.kind <> 'fan'
    group by 1, 2, 3 having count(distinct dp.user_id) >= k
    order by 4 desc limit 5)
  select jsonb_build_object(
    'period', jsonb_build_object('since', v_lo, 'prev_since', v_plo, 'now', v_now),
    'kpis', (select jsonb_build_object(
       'fans', jsonb_build_object('cur', ka.cur, 'prev', ka.prev, 'd1', ka.d1, 'd0', ka.d0),
       'new_fans', jsonb_build_object('cur', kf.cur, 'prev', kf.prev, 'd1', kf.d1, 'd0', kf.d0),
       'votes', jsonb_build_object('cur', kv.cur, 'prev', kv.prev, 'd1', kv.d1, 'd0', kv.d0),
       'entries', jsonb_build_object('cur', ke.cur, 'prev', ke.prev, 'd1', ke.d1, 'd0', ke.d0),
       'remixes', jsonb_build_object('cur', ke.rcur, 'prev', ke.rprev, 'd1', ke.rd1, 'd0', ke.rd0),
       'shares', jsonb_build_object('cur', ks.cur, 'prev', ks.prev, 'd1', ks.d1, 'd0', ks.d0),
       'joins', jsonb_build_object('cur', kj.cur, 'prev', kj.prev, 'd1', kj.d1, 'd0', kj.d0),
       'follows', case when v_owner is null then null else
                    jsonb_build_object('cur', kfo.cur, 'prev', kfo.prev, 'd1', kfo.d1, 'd0', kfo.d0) end)
       from ka, kf, kv, ke, ks, kj, kfo),
    'series', jsonb_build_object(
      'bucket', (select extract(epoch from b) from bucket),
      'points', coalesce((select jsonb_agg(jsonb_build_array(g.t, coalesce(sv.n, 0), coalesce(sen.n, 0), coalesce(sf.n, 0)) order by g.t)
                          from grid g left join sv on sv.t = g.t left join sen on sen.t = g.t left join sf on sf.t = g.t), '[]'::jsonb)),
    'funnel', (select to_jsonb(funnel) from funnel),
    'rising', coalesce((select jsonb_agg(to_jsonb(r) order by r.d1 desc) from rising r), '[]'::jsonb),
    'cities_rising', coalesce((select jsonb_agg(jsonb_build_object('city', c.city, 'country_code', c.country_code,
                                       'd1', c.d1, 'd0', c.d0, 'voters', c.voters) order by c.d1 desc)
                               from (select * from city24 where voters >= k order by d1 desc limit 5) c), '[]'::jsonb),
    'drops', coalesce((select jsonb_agg(jsonb_build_object(
                'id', s.id, 'title', s.title, 'type', s.type, 'status', s.status, 'is_live_real', s.is_live_real,
                'opens_at', s.opens_at, 'closes_at', s.closes_at, 'created_at', s.created_at,
                'fans', coalesce(df.fans, 0), 'votes', coalesce(dv.votes, 0),
                'votes_d1', coalesce(dv.votes_d1, 0), 'votes_d0', coalesce(dv.votes_d0, 0),
                'entries', coalesce(de.entries, 0), 'remixes', coalesce(de.remixes, 0), 'shares', coalesce(dh.shares, 0),
                'top', coalesce(dt.top, '[]'::jsonb), 'lead_z', round(dz.z, 2), 'made_real', s.made_real)
              order by coalesce(dv.votes, 0) desc, s.created_at desc)
              from sd s left join dv on dv.drop_id = s.id left join dfan df on df.drop_id = s.id
              left join den de on de.drop_id = s.id left join dsh dh on dh.drop_id = s.id
              left join dtop dt on dt.drop_id = s.id left join dz on dz.drop_id = s.id), '[]'::jsonb),
    'attributes', coalesce((select jsonb_agg(jsonb_build_object('attr', a.attr, 'value', a.val, 'hex', a.hex, 'votes', a.votes,
                     'share', round(a.votes::numeric / nullif(a.tot, 0), 4))
                   order by a.attr, a.votes desc)
                 from (select attr.*, sum(attr.votes) over (partition by attr.attr) as tot from attr) a), '[]'::jsonb),
    'overlap', case when v_owner is null then null else jsonb_build_object(
                 'fans', (select count(*) from mine),
                 'owners', coalesce((select jsonb_agg(to_jsonb(o) order by o.shared desc) from others o), '[]'::jsonb)) end,
    'seeded', (select jsonb_build_object('rows', count(*), 'seeded_rows', count(*) filter (where uid::text like '5eed5eed-%')) from act),
    'source', case when not exists (select 1 from sd) then 'none'
                   when not exists (select 1 from sd where not is_live_real) then 'live' else 'demo' end,
    'k', k,
    'generated_at', v_now
  ) into v_out;
  return v_out;
end $$;

revoke all on function public.insights_pulse_compute(text, uuid, text, timestamptz) from public, anon, authenticated;

create or replace function public.insights_pulse(
  p_owner text default null, p_drop uuid default null, p_type text default null, p_since timestamptz default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_key text := public.insights_cache_key('pulse', p_owner, p_drop, p_type, p_since, null) || public.insights_viewer(p_owner);
  v_out jsonb;
begin
  perform public.insights_guard(p_owner, p_drop);
  -- 60 s for an owner's view; 5 min for the platform view, whose compute is the heaviest (~1 s cold).
  select payload into v_out from public.insights_cache where key = v_key
    and computed_at > now() - case when p_owner is null then interval '5 minutes' else interval '60 seconds' end;
  if v_out is not null then return v_out; end if;
  delete from public.insights_cache where computed_at < now() - interval '10 minutes';
  v_out := public.insights_pulse_compute(p_owner, p_drop, p_type, date_trunc('minute', p_since));
  if p_owner is null then
    -- Platform view: per-Drop rows only for Drops anyone may open (the N-17 rule).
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

revoke all on function public.insights_pulse(text, uuid, text, timestamptz) from public;
grant execute on function public.insights_pulse(text, uuid, text, timestamptz) to anon, authenticated;
