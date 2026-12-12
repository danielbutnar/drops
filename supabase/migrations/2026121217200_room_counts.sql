-- Stage-live-clip: device votes count everywhere a vote count is shown, and a phone can keep its
-- room vote on a profile (ops/PRODUCT_MODEL.md §4.5). Still no per-vote writes: everything here is
-- read-time, except the claim (one row update + one participant row, once per person).
--
-- 1. room_votes.claimed_by (nullable, no foreign key): the account that kept this device's vote.
-- 2. room_tally: `devices` counts only unclaimed devices (a claimed one is a participant already).
-- 3. get_room_state: `room` also carries open_by_entry (public, like entries.votes_count) and
--    final_by_entry (only once the Drop is closed), so the Drop page can add them per entry.
-- 4. insights_votes: room votes are votes (voter = the claiming account, else the device; no city,
--    so they never reach the map or a city). insights_overview_compute: unclaimed devices count
--    as participants. The base definitions are the live ones (md5 on staging before this file:
--    insights_votes daa1cf7d572bb3f661bd5efd4822f2ab, insights_overview_compute
--    da8e9e41a333666c1ac6caf9ec00fd68, room_tally 89d91396960e8a2d1d0bd67eb1b7e43c,
--    get_room_state 59fb9a39bb59cbc2c65a07b85ee44bdd).
-- 5. claim_room_votes(drop, device, user), service_role only: the vote route calls it for a
--    signed-in caller; the account becomes a voter of the Drop (touch_participant), which gives it
--    the Voted moment and every later notification.

alter table public.room_votes add column if not exists claimed_by uuid;
create index if not exists room_votes_claimed_idx on public.room_votes (claimed_by) where claimed_by is not null;

create or replace function public.room_tally(p_drop_id uuid)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  with g as (
    select phase, entry_id, count(*)::integer as n
    from public.room_votes where drop_id = p_drop_id group by phase, entry_id
  )
  select jsonb_build_object(
    'open_total', coalesce((select sum(n) from g where phase = 'open'), 0)::integer,
    'final_total', coalesce((select sum(n) from g where phase = 'final'), 0)::integer,
    'devices', (select count(distinct device_id) from public.room_votes where drop_id = p_drop_id and claimed_by is null)::integer,
    'open_by_entry', coalesce((select jsonb_object_agg(entry_id::text, n) from g where phase = 'open'), '{}'::jsonb),
    'final_by_entry', coalesce((select jsonb_object_agg(entry_id::text, n) from g where phase = 'final'), '{}'::jsonb));
$$;
revoke all on function public.room_tally(uuid) from public, anon, authenticated;
grant execute on function public.room_tally(uuid) to service_role;

create or replace function public.get_room_state(p_drop_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_state jsonb := public.get_drop_state(p_drop_id);
  v_room jsonb;
  v_drop drops%rowtype;
  v_open jsonb;
  v_audio jsonb;
  v_demo text;
  v_vpu integer;
begin
  if v_state is null then return null; end if;
  v_room := public.room_tally(p_drop_id);
  select * into v_drop from drops where id = p_drop_id;
  v_open := v_room -> 'open_by_entry';
  select demo_note into v_demo from profiles where id = v_drop.owner_id;
  v_audio := v_drop.config -> 'audio';
  v_vpu := app_private.rule_int(v_drop.rules, 'votes_per_user', 3);
  return v_state || jsonb_build_object(
    'votes_count', (v_state ->> 'votes_count')::integer + (v_room ->> 'open_total')::integer,
    'final_votes_count', (v_state ->> 'final_votes_count')::integer + (v_room ->> 'final_total')::integer,
    'participants_count', (v_state ->> 'participants_count')::integer + (v_room ->> 'devices')::integer,
    -- Open-round counts are public (like entries.votes_count); the final split only after close.
    'room', jsonb_build_object('open_total', v_room -> 'open_total', 'final_total', v_room -> 'final_total', 'devices', v_room -> 'devices',
                               'open_by_entry', v_room -> 'open_by_entry',
                               'final_by_entry', case when v_drop.status in ('closed', 'made_real') then v_room -> 'final_by_entry' end),
    'room_final_split', case when v_drop.status in ('closed', 'made_real') then v_room -> 'final_by_entry' end,
    'shortlist_entries', coalesce((
      select jsonb_agg(x || jsonb_build_object('votes_count', (x ->> 'votes_count')::integer + coalesce((v_open ->> (x ->> 'id'))::integer, 0)))
      from jsonb_array_elements(v_state -> 'shortlist_entries') x), '[]'::jsonb),
    'entries', case when v_drop.status = 'live' then coalesce((
      select jsonb_agg(q.j order by q.n desc, q.created_at asc)
      from (
        select jsonb_build_object('id', e.id, 'payload', e.payload, 'caption', e.caption,
                                  'votes_count', e.votes_count + coalesce((v_open ->> e.id::text)::integer, 0),
                                  'generation', e.generation, 'author_handle', p.handle, 'author_name', p.display_name) as j,
               e.votes_count + coalesce((v_open ->> e.id::text)::integer, 0) as n, e.created_at
        from entries e join profiles p on p.id = e.author_id
        where e.drop_id = p_drop_id and e.status = 'published'
        order by 2 desc, e.created_at asc
        limit 12) q), '[]'::jsonb) else '[]'::jsonb end,
    'track', case when coalesce(v_audio ->> 'path', '') <> '' then jsonb_build_object(
      'title', coalesce(nullif(btrim(v_audio ->> 'title'), ''), 'Official audio'),
      'artist', coalesce(btrim(v_audio ->> 'artist'), '')) end,
    'demo_concept', coalesce(btrim(v_demo), '') <> '',
    'votes_per_user', v_vpu);
end;
$$;
revoke all on function public.get_room_state(uuid) from public, anon, authenticated;
grant execute on function public.get_room_state(uuid) to service_role;

create or replace function public.insights_votes(p_owner uuid, p_drop uuid, p_type text, p_since timestamptz)
returns table (drop_id uuid, entry_id uuid, voter_id uuid, ref_entry_id uuid, created_at timestamptz,
               city text, country_code text, geo boolean)
language sql stable as $$
  select v.drop_id, v.entry_id, v.voter_id, v.ref_entry_id, v.created_at, v.city, v.country_code,
         (p.consent_insights and v.city is not null and v.country_code is not null) as geo
  from public.insights_drops(p_owner, p_drop, p_type) d
  join public.votes v on v.drop_id = d.id
  join public.profiles p on p.id = v.voter_id
  where not p.is_test and (p_since is null or v.created_at >= p_since)
  union all
  select r.drop_id, r.entry_id, coalesce(r.claimed_by, r.device_id), null::uuid, r.created_at, null::text, null::text, false
  from public.insights_drops(p_owner, p_drop, p_type) d
  join public.room_votes r on r.drop_id = d.id
  where p_since is null or r.created_at >= p_since
$$;
revoke all on function public.insights_votes(uuid, uuid, text, timestamptz) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.insights_overview_compute(p_owner text DEFAULT NULL::text, p_drop uuid DEFAULT NULL::uuid, p_type text DEFAULT NULL::text, p_since timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  parts as (select u.user_id, count(*) as n from (
              select dp.user_id, dp.drop_id from public.drop_participants dp
              join sd on sd.id = dp.drop_id join public.profiles p on p.id = dp.user_id
              where not p.is_test and (p_since is null or dp.created_at >= p_since)
              union all
              -- Room phones that voted without an account and were never claimed: one person per device.
              select distinct r.device_id, r.drop_id from public.room_votes r join sd on sd.id = r.drop_id
              where r.claimed_by is null and (p_since is null or r.created_at >= p_since)) u
            group by u.user_id),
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
                  case when count(distinct voter_id) filter (where geo and public.insights_segment(country_code) = 'diaspora') >= k then count(*) filter (where geo and public.insights_segment(country_code) = 'diaspora') else 0 end::int as diaspora,
                  case when count(distinct voter_id) filter (where geo and country_code = 'RO') >= k then count(*) filter (where geo and country_code = 'RO') else 0 end::int as ro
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
end $function$;
revoke all on function public.insights_overview_compute(text, uuid, text, timestamptz) from public, anon, authenticated;

create or replace function public.claim_room_votes(p_drop_id uuid, p_device_id uuid, p_user_id uuid)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_n integer;
begin
  if not exists (select 1 from profiles where id = p_user_id) then raise exception 'not_found'; end if;
  update room_votes set claimed_by = p_user_id
   where drop_id = p_drop_id and device_id = p_device_id and claimed_by is null;
  get diagnostics v_n = row_count;
  if v_n > 0 or exists (select 1 from room_votes where drop_id = p_drop_id and device_id = p_device_id and claimed_by = p_user_id) then
    perform app_private.touch_participant(p_drop_id, p_user_id, 'voted');
  end if;
  return v_n;
end;
$$;
revoke all on function public.claim_room_votes(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.claim_room_votes(uuid, uuid, uuid) to service_role;
