-- Taste map v2 (ops/design/tastemap): every city the map shows now carries what it decides on,
-- so the map can colour each city by the act that leads it and a tap needs no second request.
--   lead       {label, type, drop_id, drop_title, votes, share}: the act (an entry label within one
--              Drop, so an original and its remixes count together) with the most votes in the city.
--   runner_up  {label, type, votes} or null: the next act, so the client can say "too close to call".
--   top5       the city's 5 most-voted entries {id, label, type, drop_id, drop_title, votes, share,
--              author_handle}: what insights_city returned per tap (PERF RC1b/RC5).
--   fans_share the city's share of all consenting fans with a city (profiles), the platform base rate
--              for "over-index" (lift = city voters share / fans_share, computed in the browser).
-- Unchanged: every field the map returned before (top, category, votes, voters, other, countries…),
-- the k = 10 rule per city, the 60 s cache wrapper and its grants. Aggregates only: no voter ids.
create or replace function public.insights_taste_map_compute(
  p_owner text default null, p_drop uuid default null, p_type text default null,
  p_since timestamptz default null, p_country text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  k constant integer := 10;
  v_owner uuid := public.insights_owner(p_owner);
  v_out jsonb;
begin
  with
  vv as materialized (
    select v.drop_id, v.entry_id, v.voter_id, v.city, v.country_code, public.insights_category(d.type, o.kind) as category
    from public.insights_votes(v_owner, p_drop, p_type, p_since) v
    join public.drops d on d.id = v.drop_id join public.profiles o on o.id = d.owner_id
    where v.geo),
  gc as (select city, country_code, count(*)::int as votes, count(distinct voter_id)::int as voters
         from vv where p_country is null or country_code = p_country or public.insights_segment(country_code) = p_country
         group by city, country_code),
  shown as (select * from gc where voters >= k),
  cat as (select distinct on (city, country_code) city, country_code, category
          from (select city, country_code, category, count(*) as n from vv group by 1, 2, 3) x
          order by city, country_code, n desc),
  ent as (select x.city, x.country_code, x.entry_id, count(*)::int as n
          from vv x join shown s using (city, country_code) group by 1, 2, 3),
  entd as (select ent.city, ent.country_code, ent.entry_id, ent.n, e.drop_id, d.type, d.title as drop_title,
                  public.insights_label(e.payload, e.caption) as label, a.handle as author_handle,
                  row_number() over (partition by ent.city, ent.country_code order by ent.n desc, ent.entry_id) as rk
           from ent join public.entries e on e.id = ent.entry_id join public.drops d on d.id = e.drop_id
           join public.profiles a on a.id = e.author_id),
  acts as (select city, country_code, drop_id, label, min(type) as type, min(drop_title) as drop_title, sum(n)::int as n,
                  row_number() over (partition by city, country_code order by sum(n) desc, label) as rk
           from entd group by city, country_code, drop_id, label),
  coords as (select city, country_code, avg(lat) as lat, avg(lng) as lng from public.profiles
             where lat is not null and lng is not null and city is not null group by city, country_code),
  base as (select city, country_code, count(*)::int as fans from public.profiles
           where consent_insights and not is_test and city is not null and country_code is not null group by 1, 2),
  base_total as (select greatest(1, sum(fans))::numeric as fans from base),
  ctry as (select country_code, sum(votes)::int as votes from gc where voters >= k group by 1)
  select jsonb_build_object(
    'cities', coalesce((
      select jsonb_agg(jsonb_build_object(
               'city', s.city, 'country_code', s.country_code, 'segment', public.insights_segment(s.country_code),
               'votes', s.votes, 'voters', s.voters, 'lat', round(c.lat::numeric, 3), 'lng', round(c.lng::numeric, 3),
               'category', cat.category,
               'top', (select jsonb_build_object('id', t.entry_id, 'label', t.label, 'type', t.type, 'drop_title', t.drop_title, 'votes', t.n)
                       from entd t where t.city = s.city and t.country_code = s.country_code and t.rk = 1),
               'lead', (select jsonb_build_object('label', l.label, 'type', l.type, 'drop_id', l.drop_id, 'drop_title', l.drop_title,
                                 'votes', l.n, 'share', round(l.n::numeric / greatest(1, s.votes), 3))
                        from acts l where l.city = s.city and l.country_code = s.country_code and l.rk = 1),
               'runner_up', (select jsonb_build_object('label', r.label, 'type', r.type, 'votes', r.n)
                             from acts r where r.city = s.city and r.country_code = s.country_code and r.rk = 2),
               'top5', coalesce((select jsonb_agg(jsonb_build_object('id', t.entry_id, 'label', t.label, 'type', t.type,
                                   'drop_id', t.drop_id, 'drop_title', t.drop_title, 'votes', t.n,
                                   'share', round(t.n::numeric / greatest(1, s.votes), 3), 'author_handle', t.author_handle) order by t.rk)
                                 from entd t where t.city = s.city and t.country_code = s.country_code and t.rk <= 5), '[]'::jsonb),
               'fans_share', (select round(b.fans / bt.fans, 5) from base b, base_total bt
                              where b.city = s.city and b.country_code = s.country_code))
             order by s.votes desc)
      from shown s
      left join coords c using (city, country_code)
      left join cat using (city, country_code)
      where c.lat is not null), '[]'::jsonb),
    'other', (select jsonb_build_object('votes', coalesce(sum(votes), 0), 'cities', count(*)) from gc where voters < k),
    'countries', coalesce((select jsonb_agg(jsonb_build_object('country_code', country_code, 'votes', votes,
                              'segment', public.insights_segment(country_code)) order by votes desc) from ctry), '[]'::jsonb),
    'total', (select count(*) from vv),
    'k', k,
    'generated_at', now())
  into v_out;
  return v_out;
end $$;

-- The platform view sorts ~40k votes: keep that sort in memory (PERF RC7: it spilled to disk).
alter function public.insights_taste_map_compute(text, uuid, text, timestamptz, text) set work_mem = '32MB';
revoke all on function public.insights_taste_map_compute(text, uuid, text, timestamptz, text) from public, anon, authenticated;

-- Maps cached in the old shape would be served for up to 60 s: drop them.
delete from public.insights_cache where key like 'map|%';
