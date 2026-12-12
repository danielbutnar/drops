-- Account-free room vote (ops/LOAD_REPORT.md §4, fix (f)): a phone on /live votes with a device
-- id (HttpOnly cookie + localStorage) through POST /api/live/<id>/vote, which does ONE insert here
-- with the service key. No auth, no per-vote update of drops / drop_tallies / drop_participants,
-- no realtime. The state endpoint adds room_tally() (service role) to what it serves, cached 1 s.
--
-- One vote per device per phase: PK (drop_id, phase, device_id). The phase is in the key so a
-- walk-up who voted in the open round can still vote in the final.
-- No foreign keys on purpose: an FK check takes KEY SHARE on the drops row for every vote
-- (multixact contention on the hot row). The route validates the entry; a trigger deletes a
-- Drop's room votes with the Drop.
--
-- Decisions count them: start_final's shortlist and close_drop (open-vote winners, the
-- live_final split, total and winner) use account votes + room votes.

create table if not exists public.room_votes (
  drop_id uuid not null,
  phase text not null check (phase in ('open', 'final')),
  device_id uuid not null,
  entry_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (drop_id, phase, device_id)
);
create index if not exists room_votes_entry_idx on public.room_votes (drop_id, phase, entry_id);
alter table public.room_votes enable row level security;
revoke all on public.room_votes from anon, authenticated;

create or replace function app_private.room_votes_drop_deleted()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.room_votes where drop_id = old.id;
  return old;
end;
$$;
drop trigger if exists room_votes_drop_deleted on public.drops;
create trigger room_votes_drop_deleted after delete on public.drops
  for each row execute function app_private.room_votes_drop_deleted();

-- Room votes of one entry in one phase (decisions only).
create or replace function app_private.room_n(p_drop_id uuid, p_entry_id uuid, p_phase text)
returns integer language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)::integer from public.room_votes
  where drop_id = p_drop_id and phase = p_phase and entry_id = p_entry_id;
$$;

-- The room's tally of one Drop: totals per phase, devices, and the per-entry split per phase.
-- The caller (the state route) hides final_by_entry until the Drop is closed.
create or replace function public.room_tally(p_drop_id uuid)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  with g as (
    select phase, entry_id, count(*)::integer as n
    from public.room_votes where drop_id = p_drop_id group by phase, entry_id
  )
  select jsonb_build_object(
    'open_total', coalesce((select sum(n) from g where phase = 'open'), 0)::integer,
    'final_total', coalesce((select sum(n) from g where phase = 'final'), 0)::integer,
    'devices', (select count(distinct device_id) from public.room_votes where drop_id = p_drop_id)::integer,
    'open_by_entry', coalesce((select jsonb_object_agg(entry_id::text, n) from g where phase = 'open'), '{}'::jsonb),
    'final_by_entry', coalesce((select jsonb_object_agg(entry_id::text, n) from g where phase = 'final'), '{}'::jsonb));
$$;
revoke all on function public.room_tally(uuid) from public, anon, authenticated;
grant execute on function public.room_tally(uuid) to service_role;
revoke all on function app_private.room_n(uuid, uuid, text) from public, anon, authenticated;

-- start_final: the shortlist ranks account votes + room votes of the open round.
CREATE OR REPLACE FUNCTION public.start_final(p_drop_id uuid, p_duration_seconds integer DEFAULT NULL::integer)
 RETURNS drops
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := app_private.require_user();
  v_drop drops%rowtype;
  v_size integer;
  v_shortlist uuid[];
begin
  select * into v_drop from drops where id = p_drop_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_drop.owner_id <> v_uid then raise exception 'not_owner'; end if;
  if v_drop.status <> 'live' or v_drop.phase <> 'open'
     or coalesce(v_drop.rules ->> 'decision', 'crowd') <> 'live_final' then
    raise exception 'invalid_state';
  end if;

  v_size := greatest(app_private.rule_int(v_drop.rules, 'shortlist_size', 3), 2);
  select coalesce(array_agg(s.id order by s.votes_count desc, s.created_at asc), '{}')
    into v_shortlist
    from (
      select e.id, e.votes_count + app_private.room_n(p_drop_id, e.id, 'open') as votes_count, e.created_at from entries e
      where e.drop_id = p_drop_id and e.status = 'published'
      order by 2 desc, e.created_at asc
      limit v_size
    ) s;
  if cardinality(v_shortlist) < 2 then raise exception 'not_enough_entries'; end if;

  update drops
    set status = 'finalists', phase = 'final', final_shortlist = v_shortlist,
        final_started_at = now(), final_votes_count = 0,
        final_closes_at = case when p_duration_seconds is not null and p_duration_seconds > 0
                               then now() + make_interval(secs => p_duration_seconds) end
    where id = p_drop_id returning * into v_drop;

  -- Everyone who shaped the Drop hears that the final is on.
  insert into notifications (user_id, kind, actor_id, drop_id, entry_id, data)
  select p.user_id, 'drop_closing', v_uid, p_drop_id, null,
         jsonb_build_object('stage', 'final_started', 'drop_title', v_drop.title,
                            'finalist', exists (select 1 from entries e
                                                where e.id = any (v_shortlist) and e.author_id = p.user_id))
  from drop_participants p
  where p.drop_id = p_drop_id and p.user_id <> v_uid;

  update drop_tallies
    set status = 'finalists', phase = 'final', shortlist = v_shortlist, final_votes_count = 0,
        version = version + 1, updated_at = now()
    where drop_id = p_drop_id;
  perform app_private.broadcast_tally(p_drop_id, true);
  return v_drop;
end;
$function$
;

-- close_drop: every decision counts room votes too.
CREATE OR REPLACE FUNCTION public.close_drop(p_drop_id uuid, p_winner_entry_id uuid DEFAULT NULL::uuid)
 RETURNS drops
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := app_private.require_user();
  v_drop drops%rowtype;
  v_decision text;
  v_threshold integer;
  v_size integer;
  v_shortlist uuid[];
  v_winner entries%rowtype;
  v_has_winner boolean := false;
  v_result jsonb;
  v_split jsonb;
  v_final_total integer;
  v_any_entry boolean;
begin
  select * into v_drop from drops where id = p_drop_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_drop.owner_id <> v_uid then raise exception 'not_owner'; end if;
  if v_drop.status not in ('live', 'finalists') then raise exception 'invalid_state'; end if;

  v_decision := coalesce(v_drop.rules ->> 'decision', 'crowd');
  if v_decision not in ('crowd', 'artist_pick', 'live_final') then v_decision := 'crowd'; end if;
  v_threshold := app_private.rule_int(v_drop.rules, 'vote_threshold', 10);
  v_size := greatest(app_private.rule_int(v_drop.rules, 'shortlist_size', 3), 1);

  if v_decision = 'artist_pick' then
    if v_drop.status = 'finalists' then
      v_shortlist := v_drop.final_shortlist;
    else
      select coalesce(array_agg(s.id order by s.votes_count desc, s.created_at asc), '{}')
        into v_shortlist
        from (
          select e.id, e.votes_count + app_private.room_n(p_drop_id, e.id, 'open') as votes_count, e.created_at from entries e
          where e.drop_id = p_drop_id and e.status = 'published'
          order by 2 desc, e.created_at asc
          limit v_size
        ) s;
    end if;

    if p_winner_entry_id is null then
      if v_drop.status = 'finalists' then raise exception 'invalid_input'; end if;
      if cardinality(v_shortlist) = 0 then
        -- Nothing to shortlist: close with no winner.
        update drops
          set status = 'closed', closed_at = now(), final_shortlist = '{}',
              result = jsonb_build_object('mode', 'artist_pick', 'decided_by', 'none',
                                          'reason', 'no_entries')
          where id = p_drop_id returning * into v_drop;
      else
        update drops set status = 'finalists', final_shortlist = v_shortlist
          where id = p_drop_id returning * into v_drop;
        insert into notifications (user_id, kind, actor_id, drop_id, entry_id, data)
        select e.author_id, 'drop_closing', v_uid, p_drop_id, e.id,
               jsonb_build_object('stage', 'finalist', 'drop_title', v_drop.title)
        from entries e
        where e.id = any (v_shortlist) and e.author_id <> v_uid;
      end if;
    else
      if not (p_winner_entry_id = any (v_shortlist)) then raise exception 'not_finalist'; end if;
      select * into v_winner from entries where id = p_winner_entry_id and status = 'published';
      if not found then raise exception 'not_found'; end if;
      v_has_winner := true;
      update drops
        set status = 'closed', closed_at = now(), final_shortlist = v_shortlist,
            winner_entry_id = p_winner_entry_id,
            result = jsonb_build_object('mode', 'artist_pick', 'decided_by', 'artist')
        where id = p_drop_id returning * into v_drop;
    end if;

  elsif v_decision = 'live_final' and v_drop.status = 'finalists' and v_drop.phase = 'final' then
    select coalesce(jsonb_object_agg(s.id::text, s.final_votes), '{}'::jsonb),
           coalesce(sum(s.final_votes), 0)
      into v_split, v_final_total
      from (
        select e.id,
               ((select count(*) from votes v where v.entry_id = e.id and v.phase = 'final') + app_private.room_n(p_drop_id, e.id, 'final')) as final_votes
        from entries e where e.id = any (v_drop.final_shortlist)
      ) s;

    if v_final_total >= v_drop.final_min_votes then
      select e.* into v_winner from entries e
        where e.id = any (v_drop.final_shortlist) and e.status = 'published'
        order by ((select count(*) from votes v where v.entry_id = e.id and v.phase = 'final') + app_private.room_n(p_drop_id, e.id, 'final')) desc,
                 e.votes_count desc, e.created_at asc
        limit 1;
      v_has_winner := found;
      v_result := jsonb_build_object('mode', 'live_final', 'decided_by', 'final_votes');
    else
      select e.* into v_winner from entries e
        where e.id = any (v_drop.final_shortlist) and e.status = 'published'
        order by e.votes_count + app_private.room_n(p_drop_id, e.id, 'open') desc, e.created_at asc
        limit 1;
      v_has_winner := found;
      v_result := jsonb_build_object('mode', 'live_final', 'decided_by', 'open_votes',
                                     'reason', 'final_below_min_votes');
    end if;
    if not v_has_winner then
      v_result := jsonb_build_object('mode', 'live_final', 'decided_by', 'none', 'reason', 'no_entries');
    end if;
    v_result := v_result || jsonb_build_object(
      'final_votes', v_final_total, 'final_min_votes', v_drop.final_min_votes, 'split', v_split);

    update drops
      set status = 'closed', closed_at = now(), result = v_result,
          winner_entry_id = case when v_has_winner then v_winner.id end
      where id = p_drop_id returning * into v_drop;

  else
    -- crowd, or a live_final Drop closed before its final started.
    select * into v_winner from entries
      where drop_id = p_drop_id and status = 'published'
      order by votes_count + app_private.room_n(p_drop_id, id, 'open') desc, created_at asc
      limit 1;
    v_any_entry := found;
    v_has_winner := v_any_entry and v_winner.votes_count + app_private.room_n(p_drop_id, v_winner.id, 'open') >= v_threshold;
    v_result := jsonb_build_object(
      'mode', v_decision,
      'decided_by', case when v_has_winner then 'open_votes' else 'none' end,
      'vote_threshold', v_threshold);
    if not v_has_winner then
      v_result := v_result || jsonb_build_object(
        'reason', case when v_any_entry then 'threshold_not_reached' else 'no_entries' end);
    elsif v_decision = 'live_final' then
      v_result := v_result || jsonb_build_object('reason', 'final_not_started');
    end if;

    update drops
      set status = 'closed', closed_at = now(), result = v_result,
          winner_entry_id = case when v_has_winner then v_winner.id end
      where id = p_drop_id returning * into v_drop;
  end if;

  if v_drop.status = 'closed' then
    update drops set result_note = case
        when result ->> 'reason' = 'final_below_min_votes' then 'Decided by last night''s votes'
        when result ->> 'reason' = 'final_not_started' then 'Decided by the open vote'
        when result ->> 'reason' = 'threshold_not_reached'
          then 'Closed without a winner: no entry reached ' || v_threshold || ' votes'
        when result ->> 'reason' = 'no_entries' then 'Closed without a winner: there were no entries'
        when result ->> 'decided_by' = 'final_votes' then 'Decided by the final vote'
        when result ->> 'decided_by' = 'artist' then 'Picked by the owner from the fans'' top entries'
        else 'Decided by the fans'' votes'
      end
      where id = p_drop_id returning * into v_drop;
  end if;

  if v_has_winner then
    perform app_private.notify(v_winner.author_id, 'winner', v_uid, p_drop_id, v_winner.id,
      jsonb_build_object('drop_title', v_drop.title, 'votes', v_winner.votes_count));
  end if;

  update drop_tallies
    set status = v_drop.status, phase = v_drop.phase, shortlist = v_drop.final_shortlist,
        result = v_drop.result, winner_entry_id = v_drop.winner_entry_id,
        version = version + 1, updated_at = now()
    where drop_id = p_drop_id;
  perform app_private.broadcast_tally(p_drop_id, true);
  return v_drop;
end;
$function$
;

-- What /live and the stage poll, in ONE round trip (service role, via the state route, cached
-- 1 s at the CDN): get_drop_state with the room's device votes added to the counts, the open
-- ballot (top 12, account + room votes), the track credit, the demo-concept mark and the room
-- split once closed (the final split stays hidden before close).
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
    'room', jsonb_build_object('open_total', v_room -> 'open_total', 'final_total', v_room -> 'final_total', 'devices', v_room -> 'devices'),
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
