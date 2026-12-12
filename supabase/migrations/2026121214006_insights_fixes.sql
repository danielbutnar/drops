-- Slice 6: insights fixes after an independent review.
--   * entry labels: personalised merch prints read as their example ("MADRID → COSTINEȘTI"), not
--     the raw "{CITY}" template;
--   * overview `joins` counts only people who joined through a fan's share (the same definition
--     the fan-clip card uses, so the two numbers agree);
--   * insight cards use only the Drops in scope: the remix card appears only when remixes take a
--     bigger share of votes than of entries, and the timing card no longer borrows other owners'
--     Drops for a brand view.
-- Same signatures; the cached wrappers from 2026121213506 keep working (cache rows expire in 60 s).

create or replace function public.insights_label(p_payload jsonb, p_caption text)
returns text language sql immutable parallel safe as $$
  select left(coalesce(
    nullif(p_payload->>'title', ''),
    nullif(p_payload->>'artist', ''),
    nullif(p_payload->>'line', ''),
    nullif(p_payload->>'option_label', ''),
    nullif(p_payload->>'option', ''),
    nullif(p_payload->>'name', ''),
    nullif(p_payload->>'scene', ''),
    (select string_agg(x, ' · ')
       from jsonb_array_elements_text(
         case when jsonb_typeof(p_payload->'print'->'example') = 'array' then p_payload->'print'->'example' else '[]'::jsonb end) x),
    (select string_agg(x, ' · ')
       from jsonb_array_elements_text(
         case when jsonb_typeof(p_payload->'print'->'lines') = 'array' then p_payload->'print'->'lines' else '[]'::jsonb end) x),
    nullif(p_payload->'print'->>'pattern', ''),
    nullif(p_caption, ''),
    'Untitled entry'), 120)
$$;

create or replace function public.insights_overview_compute(
  p_owner text default null, p_drop uuid default null, p_type text default null, p_since timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  k constant integer := 10;
  v_owner uuid := public.insights_owner(p_owner);
  v_out jsonb;
begin
  with
  sd as (select * from public.insights_drops(v_owner, p_drop, p_type)),
  vv as materialized (select * from public.insights_votes(v_owner, p_drop, p_type, p_since)),
  se as (select e.* from public.entries e join sd on sd.id = e.drop_id
         where e.status = 'published' and (p_since is null or e.created_at >= p_since)),
  ss_all as (select s.* from public.shares s left join public.entries e on e.id = s.entry_id
             where coalesce(s.drop_id, e.drop_id) in (select id from sd)),
  ss as (select * from ss_all where p_since is null or created_at >= p_since),
  codes as (select 'share:' || id::text as code from ss_all),
  joins as (select p.id from public.profiles p join codes c on c.code = p.joined_via
            where not p.is_test and (p_since is null or p.created_at >= p_since)),
  parts as (select dp.user_id, count(*) as n from public.drop_participants dp
            join sd on sd.id = dp.drop_id join public.profiles p on p.id = dp.user_id
            where not p.is_test and (p_since is null or dp.created_at >= p_since)
            group by dp.user_id),
  gc as (select city, country_code, count(*)::int as votes, count(distinct voter_id)::int as voters
         from vv where geo group by city, country_code),
  coords as (select city, country_code, avg(lat) as lat, avg(lng) as lng from public.profiles
             where lat is not null and lng is not null and city is not null group by city, country_code),
  seg as (select public.insights_segment(country_code) as segment, count(*)::int as votes,
                 count(distinct voter_id)::int as voters
          from vv where geo group by 1),
  base as (select public.insights_segment(v.country_code) as segment, count(*)::numeric as votes
           from public.votes v join public.profiles p on p.id = v.voter_id
           where p.consent_insights and not p.is_test and v.city is not null and v.country_code is not null
           group by 1),
  span as (select min(created_at) as lo, max(created_at) as hi from vv),
  bucket as (select lo, hi, case when hi - lo <= interval '4 days' then interval '1 hour'
                                 when hi - lo <= interval '20 days' then interval '6 hours'
                                 else interval '1 day' end as b
             from span where lo is not null),
  pts as (select date_bin(b.b, v.created_at, timestamptz '2026-01-01 00:00+00') as t, count(*)::int as n
          from vv v cross join bucket b group by 1),
  series as (select g.t, coalesce(pts.n, 0) as n
             from bucket b
             cross join lateral generate_series(date_bin(b.b, b.lo, timestamptz '2026-01-01 00:00+00'), b.hi, b.b) as g(t)
             left join pts on pts.t = g.t),
  ve as (select v.*, e.generation, e.payload from vv v join public.entries e on e.id = v.entry_id),
  lang as (select coalesce(nullif(payload->>'lang', ''), 'ro') as lang, count(*)::int as votes,
                  count(*) filter (where geo and public.insights_segment(country_code) = 'diaspora')::int as diaspora,
                  count(*) filter (where geo and country_code = 'RO')::int as ro
           from ve where payload ? 'lang' group by 1),
  topent as (select entry_id, count(*)::int as n from vv group by entry_id order by n desc limit 5)
  select jsonb_build_object(
    'scope', (select jsonb_build_object(
                'kind', case when v_owner is null then 'platform' else 'owner' end,
                'handle', o.handle, 'display_name', o.display_name, 'owner_kind', o.kind,
                'avatar', o.avatar, 'demo_note', o.demo_note, 'is_self', o.id = auth.uid())
              from public.profiles o where o.id = v_owner),
    'source', case when not exists (select 1 from sd) then 'none'
                   when not exists (select 1 from sd where not is_live_real) then 'live'
                   else 'demo' end,
    'drops', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'type', d.type, 'status', d.status,
               'votes', d.votes_count + d.final_votes_count, 'is_live_real', d.is_live_real,
               'owner_handle', o.handle, 'owner_name', o.display_name)
             order by d.votes_count + d.final_votes_count desc, d.created_at desc)
      from public.insights_drops(v_owner, null, null) d join public.profiles o on o.id = d.owner_id
      where v_owner is not null or d.votes_count + d.final_votes_count >= 50), '[]'::jsonb),
    'kpis', jsonb_build_object(
      'drops', (select count(*) from sd),
      'made_real', (select count(*) from sd where status = 'made_real'),
      'participants', (select count(*) from parts),
      'returning', (select count(*) from parts where n >= 2),
      'entries', (select count(*) from se),
      'remixes', (select count(*) from se where parent_id is not null),
      'votes', (select count(*) from vv),
      'remix_votes', (select count(*) from ve where generation >= 1),
      'shares', (select count(*) from ss),
      'clipped_entries', (select count(distinct entry_id) from ss where entry_id is not null),
      'ref_votes', (select count(*) from vv where ref_entry_id is not null),
      'joins', (select count(*) from joins),
      'cities', (select count(*) from gc where voters >= k),
      'countries', (select count(distinct country_code) from gc where voters >= k)),
    'cities', coalesce((
      select jsonb_agg(jsonb_build_object('city', gc.city, 'country_code', gc.country_code,
               'segment', public.insights_segment(gc.country_code), 'votes', gc.votes, 'voters', gc.voters,
               'lat', round(c.lat::numeric, 3), 'lng', round(c.lng::numeric, 3))
             order by gc.votes desc)
      from gc left join coords c using (city, country_code) where gc.voters >= k), '[]'::jsonb),
    'other', (select jsonb_build_object('votes', coalesce(sum(votes), 0), 'cities', count(*))
              from gc where voters < k),
    'segments', coalesce((
      select jsonb_agg(jsonb_build_object('segment', s.segment, 'votes', s.votes,
               'baseline', round(b.votes / nullif((select sum(votes) from base), 0), 4))
             order by s.votes desc)
      from seg s left join base b using (segment) where s.voters >= k), '[]'::jsonb),
    'languages', coalesce((select jsonb_agg(to_jsonb(lang) order by votes desc) from lang), '[]'::jsonb),
    'curve', jsonb_build_object(
      'bucket', (select extract(epoch from b)::int from bucket),
      'points', coalesce((select jsonb_agg(jsonb_build_array(t, n) order by t) from series), '[]'::jsonb)),
    'top_entries', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'drop_id', e.drop_id, 'drop_title', d.title, 'type', d.type,
               'label', public.insights_label(e.payload, e.caption), 'payload', e.payload, 'generation', e.generation,
               'votes', t.n, 'author_handle', a.handle, 'author_name', a.display_name)
             order by t.n desc)
      from topent t join public.entries e on e.id = t.entry_id join public.drops d on d.id = e.drop_id
      join public.profiles a on a.id = e.author_id), '[]'::jsonb),
    'k', k,
    'generated_at', now())
  into v_out;
  return v_out;
end $$;

create or replace function public.insights_cards_compute(
  p_owner text default null, p_drop uuid default null, p_type text default null, p_since timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  k constant integer := 10;
  v_owner uuid := public.insights_owner(p_owner);
  v_out jsonb;
begin
  with
  dd as (select d.id, d.title, d.type, d.status, d.opens_at, d.winner_entry_id, d.is_live_real,
                o.handle as owner_handle, o.display_name as owner_name, o.kind as owner_kind
         from public.insights_drops(v_owner, p_drop, p_type) d join public.profiles o on o.id = d.owner_id),
  dj as (select id, jsonb_build_object('id', id, 'title', title, 'type', type, 'status', status,
                  'owner_handle', owner_handle, 'owner_name', owner_name, 'is_live_real', is_live_real) as j from dd),
  vx as materialized (
    select v.*, e.generation, e.root_id, e.payload, e.caption, public.insights_segment(v.country_code) as seg
    from public.insights_votes(v_owner, p_drop, p_type, p_since) v join public.entries e on e.id = v.entry_id),
  -- I1: the fan clip that brought the most votes to its own entry, and the people it brought in.
  i1 as (select entry_id, drop_id, count(*) as total, count(*) filter (where ref_entry_id = entry_id) as via
         from vx group by entry_id, drop_id having count(*) >= 50 order by via desc, total desc limit 1),
  i1j as (select count(*) as joins from public.profiles p join public.shares s on p.joined_via = 'share:' || s.id::text
          where s.entry_id = (select entry_id from i1) and not p.is_test),
  scope_joins as (select count(*) as joins from public.profiles p join public.shares s on p.joined_via = 'share:' || s.id::text
                  left join public.entries e on e.id = s.entry_id
                  where coalesce(s.drop_id, e.drop_id) in (select id from dd) and not p.is_test),
  c1 as (select jsonb_build_object('key', 'fan_clips', 'drop', dj.j,
            'entry', jsonb_build_object('id', e.id, 'label', public.insights_label(e.payload, e.caption), 'author_handle', a.handle),
            'via', i1.via, 'total', i1.total, 'joins', (select joins from i1j),
            'scope_ref_votes', (select count(*) from vx where ref_entry_id is not null), 'scope_votes', (select count(*) from vx),
            'scope_joins', (select joins from scope_joins)) as card
         from i1 join dj on dj.id = i1.drop_id join public.entries e on e.id = i1.entry_id join public.profiles a on a.id = e.author_id
         where i1.via >= 20 and i1.via::numeric / i1.total >= 0.1),
  -- I2: remixes' share of entries vs votes, and decided Drops won by a remix.
  i2e as (select count(*) filter (where e.parent_id is not null) as remixes, count(*) as entries
          from public.entries e join dd on dd.id = e.drop_id where e.status = 'published'),
  i2w as (select count(*) as decided, count(*) filter (where w.generation >= 1) as by_remix
          from public.insights_drops(v_owner, p_drop, p_type) d join public.entries w on w.id = d.winner_entry_id
          where d.votes_count >= 50),
  i2v as (select count(*) filter (where generation >= 1) as remix_votes, count(*) as votes from vx),
  c2 as (select jsonb_build_object('key', 'remixes_win',
            'remixes', i2e.remixes, 'entries', i2e.entries,
            'remix_votes', i2v.remix_votes, 'votes', i2v.votes,
            'decided', i2w.decided, 'by_remix', i2w.by_remix) as card
         from i2e, i2w, i2v
         where i2e.entries >= 5 and i2e.remixes >= 1 and i2v.votes >= 50
           and i2v.remix_votes::numeric / i2v.votes > i2e.remixes::numeric / i2e.entries + 0.03),
  -- I3 / I5: an audience segment that over-indexes on a Drop, its top city and its favourite.
  base as (select public.insights_segment(v.country_code) as seg, count(*)::numeric as n
           from public.votes v join public.profiles p on p.id = v.voter_id
           where p.consent_insights and not p.is_test and v.city is not null and v.country_code is not null group by 1),
  base_tot as (select sum(n) as tot from base),
  dseg as (select drop_id, seg, count(*)::numeric as n, count(distinct voter_id) as voters from vx where geo group by 1, 2),
  dtot as (select drop_id, sum(n) as tot from dseg group by 1),
  lift as (select s.drop_id, s.seg, s.n, s.n / t.tot as share, b.n / bt.tot as baseline, (s.n / t.tot) / (b.n / bt.tot) as lift
           from dseg s join dtot t using (drop_id) join base b on b.seg = s.seg cross join base_tot bt
           where s.seg <> 'RO' and t.tot >= 300 and s.voters >= k and s.n / t.tot >= 0.15),
  dcity as (select drop_id, city, seg, count(*) as n,
                   rank() over (partition by drop_id order by count(*) desc) as rk
            from vx where geo group by drop_id, city, country_code, seg having count(distinct voter_id) >= k),
  fav as (select l.drop_id, l.seg, v.entry_id,
                 count(*) filter (where v.seg = l.seg)::numeric as sn,
                 count(*) filter (where v.seg = 'RO')::numeric as rn
          from lift l join vx v on v.drop_id = l.drop_id and v.geo group by 1, 2, 3),
  favs as (select f.*, f.sn / nullif(sum(f.sn) over (partition by f.drop_id, f.seg), 0) as s_share,
                  f.rn / nullif(sum(f.rn) over (partition by f.drop_id, f.seg), 0) as r_share from fav f),
  favbest as (select distinct on (drop_id, seg) * from favs where sn >= 10
              order by drop_id, seg, s_share - coalesce(r_share, 0) desc),
  -- one card per segment: the Drop where that audience both over-indexes and backs a different
  -- favourite than home does (lift × gap), in a city big enough to show (a place to act on).
  lbest as (select distinct on (l.seg) l.*, fb.entry_id as fav_entry, fb.s_share, fb.r_share
            from lift l join favbest fb using (drop_id, seg)
            where l.lift >= 1.8 and fb.s_share - coalesce(fb.r_share, 0) >= 0.03
              and exists (select 1 from dcity c where c.drop_id = l.drop_id and c.seg = l.seg)
            order by l.seg, l.lift * (fb.s_share - coalesce(fb.r_share, 0)) desc),
  c35 as (select jsonb_build_object('key', 'audience_over_index', 'drop', dj.j, 'segment', l.seg,
            'share', round(l.share, 4), 'baseline', round(l.baseline, 4), 'lift', round(l.lift, 2),
            'top_city', (select jsonb_build_object('city', c.city, 'rank', c.rk) from dcity c
                         where c.drop_id = l.drop_id and c.seg = l.seg order by c.n desc limit 1),
            'favourite', jsonb_build_object('id', e.id, 'label', public.insights_label(e.payload, e.caption),
                           'segment_share', round(l.s_share, 4), 'ro_share', round(l.r_share, 4))) as card,
                 l.lift
          from lbest l join dj on dj.id = l.drop_id join public.entries e on e.id = l.fav_entry),
  -- I4: languages abroad vs at home (types whose entries carry a language).
  i4 as (select drop_id,
                count(*) filter (where seg = 'diaspora') as dia,
                count(*) filter (where seg = 'diaspora' and coalesce(nullif(payload->>'lang', ''), 'ro') <> 'ro') as dia_x,
                count(*) filter (where seg = 'RO') as ro,
                count(*) filter (where seg = 'RO' and coalesce(nullif(payload->>'lang', ''), 'ro') <> 'ro') as ro_x,
                count(distinct voter_id) filter (where seg = 'diaspora') as dia_voters
         from vx where geo and payload ? 'lang' group by drop_id),
  i4b as (select * from i4 where dia >= 50 and dia_voters >= k and ro >= 50
          and dia_x::numeric / dia - ro_x::numeric / ro >= 0.08
          order by dia_x::numeric / dia - ro_x::numeric / ro desc limit 1),
  i4l as (select coalesce(nullif(v.payload->>'lang', ''), 'ro') as lang, count(*) as n
          from vx v join i4b on i4b.drop_id = v.drop_id
          where v.geo and v.seg = 'diaspora' and coalesce(nullif(v.payload->>'lang', ''), 'ro') <> 'ro' group by 1),
  c4 as (select jsonb_build_object('key', 'languages', 'drop', dj.j,
            'diaspora_share', round(i4b.dia_x::numeric / i4b.dia, 4), 'ro_share', round(i4b.ro_x::numeric / i4b.ro, 4),
            'langs', (select jsonb_agg(lang order by n desc) from i4l)) as card
         from i4b join dj on dj.id = i4b.drop_id),
  -- I6: the leading pick differs city by city.
  i6v as (select drop_id, city, country_code, count(*) as tot,
                 row_number() over (partition by drop_id order by count(*) desc) as rk
          from vx where geo group by 1, 2, 3 having count(distinct voter_id) >= k),
  i6e as (select drop_id, city, country_code, entry_id, count(*) as n from vx where geo group by 1, 2, 3, 4),
  i6c as (select x.drop_id, x.city, x.country_code, public.insights_label(e.payload, e.caption) as pick, sum(x.n) as n
          from i6e x join public.entries e on e.id = x.entry_id group by 1, 2, 3, 4),
  i6lead as (select distinct on (c.drop_id, c.city, c.country_code) c.drop_id, c.city, c.pick, c.n::numeric / t.tot as share, t.rk
             from i6c c join i6v t using (drop_id, city, country_code) where t.rk <= 5
             order by c.drop_id, c.city, c.country_code, c.n desc),
  i6d as (select l.drop_id, count(distinct l.pick) as leaders, (select sum(tot) from i6v v where v.drop_id = l.drop_id) as tot
          from i6lead l group by l.drop_id having count(*) >= 3 and count(distinct l.pick) >= 2),
  i6b as (select * from i6d where tot >= 300 order by leaders desc, tot desc limit 1),
  i6o as (select pick, sum(n) as n from i6c where drop_id = (select drop_id from i6b) group by pick order by 2 desc limit 1),
  c6 as (select jsonb_build_object('key', 'city_split', 'drop', dj.j, 'leaders', i6b.leaders,
            'overall', (select jsonb_build_object('pick', pick, 'share',
                          round(n::numeric / nullif((select count(*) from vx where drop_id = i6b.drop_id), 0), 4)) from i6o),
            'cities', (select jsonb_agg(jsonb_build_object('city', l.city, 'pick', l.pick, 'share', round(l.share, 4)) order by l.rk)
                       from i6lead l where l.drop_id = i6b.drop_id)) as card
         from i6b join dj on dj.id = i6b.drop_id),
  -- I7: share of a Drop's votes in its first 2 h and first 24 h (whole Drop, ignores the time filter).
  i7d as (select d.id, d.opens_at, count(*) as n,
                 count(*) filter (where v.created_at < d.opens_at + interval '2 hours') as h2,
                 count(*) filter (where v.created_at < d.opens_at + interval '24 hours') as h24
          from public.insights_drops(v_owner, p_drop, p_type) d
          join public.votes v on v.drop_id = d.id join public.profiles p on p.id = v.voter_id
          where not p.is_test and d.opens_at < now() - interval '3 days'
          group by d.id, d.opens_at having count(*) >= 300),
  i7f as (select * from i7d order by h2::numeric / n desc limit 1),
  i7s as (select * from i7d order by h24::numeric / n asc limit 1),
  c7 as (select jsonb_build_object('key', 'timing', 'platform', false,
            'fast', jsonb_build_object('drop', (select jsonb_build_object('id', d.id, 'title', d.title, 'type', d.type,
                                                  'owner_name', o.display_name, 'owner_handle', o.handle)
                                                from public.drops d join public.profiles o on o.id = d.owner_id where d.id = f.id),
                                       'opens_at', f.opens_at, 'share_2h', round(f.h2::numeric / f.n, 4), 'votes', f.n),
            'slow', jsonb_build_object('drop', (select jsonb_build_object('id', d.id, 'title', d.title, 'type', d.type,
                                                  'owner_name', o.display_name, 'owner_handle', o.handle)
                                                from public.drops d join public.profiles o on o.id = d.owner_id where d.id = s.id),
                                       'opens_at', s.opens_at, 'share_24h', round(s.h24::numeric / s.n, 4), 'votes', s.n)) as card
         from i7f f, i7s s
         where f.id <> s.id and f.h2::numeric / f.n >= 0.2 and s.h24::numeric / s.n <= 0.2),
  -- I8: a remix chain that one audience backs far more than home does.
  i8t as (select drop_id, count(*) filter (where seg = 'diaspora') as dia, count(*) filter (where seg = 'RO') as ro,
                 count(distinct voter_id) filter (where seg = 'diaspora') as dia_voters
          from vx where geo group by 1),
  chains as (select root_id, count(*) as links from public.entries
             where status = 'published' and root_id is not null and drop_id in (select id from dd)
             group by root_id having count(*) >= 2),
  i8c as (select v.drop_id, v.root_id, count(*) filter (where v.seg = 'diaspora') as dia_c,
                 count(*) filter (where v.seg = 'RO') as ro_c
          from vx v join chains c on c.root_id = v.root_id where v.geo group by 1, 2),
  i8b as (select c.*, t.dia, t.ro, c.dia_c::numeric / t.dia as dia_share, c.ro_c::numeric / t.ro as ro_share
          from i8c c join i8t t using (drop_id)
          where t.dia >= 50 and t.ro >= 50 and t.dia_voters >= k
            and c.dia_c::numeric / t.dia - c.ro_c::numeric / t.ro >= 0.1
          order by c.dia_c::numeric / t.dia - c.ro_c::numeric / t.ro desc limit 1),
  i8lead as (select e.* from public.entries e join i8b on e.root_id = i8b.root_id and e.status = 'published'
             order by e.votes_count desc limit 1),
  c8 as (select jsonb_build_object('key', 'chain_abroad', 'drop', dj.j,
            'links', (select links from chains where root_id = i8b.root_id),
            'leader', (select jsonb_build_object('id', id, 'label', public.insights_label(payload, caption), 'generation', generation) from i8lead),
            'diaspora_share', round(i8b.dia_share, 4), 'ro_share', round(i8b.ro_share, 4)) as card
         from i8b join dj on dj.id = i8b.drop_id),
  allc as (
    select 1 as ord, card from c1
    union all select 2, card from c2
    union all select 3, card from (select card from c35 order by lift desc) x
    union all select 4, card from c4
    union all select 5, card from c6
    union all select 6, card from c7
    union all select 7, card from c8)
  select coalesce(jsonb_agg(card order by ord), '[]'::jsonb) into v_out from allc;
  return jsonb_build_object('cards', v_out, 'k', k, 'generated_at', now());
end $$;

delete from public.insights_cache;
