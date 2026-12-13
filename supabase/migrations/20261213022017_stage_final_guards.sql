-- Stage, before the room final (ops/quality/QUALITY_BAR.md Q13 + Q32). Additive; prod via ops/ship.sh.
--
-- Q13. The server refuses to decide a real name: start_final, close_drop and mark_made_real raise
--      'demo_concept' when the Drop's owner has a demo_note (the real artists, festivals and venues
--      seeded as fan concepts). Until now only the stage hid the buttons (StageScreen.tsx). Each
--      function is its live definition (pg_get_functiondef on staging, md5(prosrc) start_final
--      880703f0873c7ece914865b155e13b05, close_drop 18dbe5fdbb9a90ac58ea93878f897030,
--      mark_made_real d9ebcc05135e8d849abc9cb7142b5470) plus one guard right after the owner check.
--      Seeds write these states with SQL, not through these functions, so they are unaffected.
--
-- Q32. The room final can't be stuffed from one address. room_votes gains ip_key (a salted hash of
--      the caller's IP, for the cap) and net_hash (a salted hash of its /24, or /48 for IPv6, for
--      the audit); the IP itself is never stored. room_vote_cast() is the vote route's one write:
--      a repeat from a device never counts (the first vote stands); in the final phase, at most
--      p_cap counted votes a minute per ip_key, serialised per Drop and address by an advisory
--      lock so a burst can't overshoot. The route passes the cap (ROOM_FINAL_IP_CAP, default 30;
--      0 turns it off if a venue's NAT puts more than 30 phones a minute behind one address).

alter table public.room_votes add column if not exists ip_key text;
alter table public.room_votes add column if not exists net_hash text;
create index if not exists room_votes_ip_idx on public.room_votes (drop_id, phase, ip_key, created_at) where ip_key is not null;

create or replace function public.room_vote_cast(p_drop_id uuid, p_phase text, p_device_id uuid, p_entry_id uuid,
                                                 p_ip_key text, p_net_hash text, p_cap integer)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_at timestamptz;
  v_n integer;
begin
  if p_phase is null or p_phase not in ('open', 'final') then raise exception 'invalid_input'; end if;
  -- A repeat from this device: the first vote stands, and a repeat never counts against the cap.
  if exists (select 1 from room_votes where drop_id = p_drop_id and phase = p_phase and device_id = p_device_id) then
    return jsonb_build_object('counted', false);
  end if;
  if p_phase = 'final' and coalesce(p_cap, 0) > 0 and p_ip_key is not null then
    perform pg_advisory_xact_lock(hashtextextended('room_vote:' || p_drop_id::text || ':' || p_ip_key, 0));
    select count(*) into v_n from room_votes
      where drop_id = p_drop_id and phase = 'final' and ip_key = p_ip_key and created_at > clock_timestamp() - interval '1 minute';
    if v_n >= p_cap then return jsonb_build_object('counted', false, 'capped', true); end if;
  end if;
  insert into room_votes (drop_id, phase, device_id, entry_id, ip_key, net_hash, created_at)
  values (p_drop_id, p_phase, p_device_id, p_entry_id, p_ip_key, p_net_hash, clock_timestamp())
  on conflict (drop_id, phase, device_id) do nothing
  returning created_at into v_at;
  return jsonb_build_object('counted', v_at is not null, 'created_at', v_at);
end;
$$;
revoke all on function public.room_vote_cast(uuid, text, uuid, uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.room_vote_cast(uuid, text, uuid, uuid, text, text, integer) to service_role;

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
  -- Q13: a demo concept (the owner has a demo_note) is never decided or made real, whoever calls.
  if exists (select 1 from profiles where id = v_drop.owner_id and coalesce(btrim(demo_note), '') <> '') then raise exception 'demo_concept'; end if;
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
$function$;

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
  -- Q13: a demo concept (the owner has a demo_note) is never decided or made real, whoever calls.
  if exists (select 1 from profiles where id = v_drop.owner_id and coalesce(btrim(demo_note), '') <> '') then raise exception 'demo_concept'; end if;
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
$function$;

CREATE OR REPLACE FUNCTION public.mark_made_real(p_drop_id uuid, p_proof jsonb)
 RETURNS drops
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := app_private.require_user();
  v_drop drops%rowtype;
  v_proof jsonb;
  v_n integer;
  v_sum numeric := 0;
  v_share numeric;
  v_link record;
  v_rewards jsonb;
begin
  select * into v_drop from drops where id = p_drop_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_drop.owner_id <> v_uid then raise exception 'not_owner'; end if;
  -- Q13: a demo concept (the owner has a demo_note) is never decided or made real, whoever calls.
  if exists (select 1 from profiles where id = v_drop.owner_id and coalesce(btrim(demo_note), '') <> '') then raise exception 'demo_concept'; end if;
  if v_drop.status <> 'closed' or v_drop.winner_entry_id is null then
    raise exception 'invalid_state';
  end if;
  if p_proof is null or jsonb_typeof(p_proof) <> 'object'
     or coalesce(p_proof ->> 'kind', '') not in
        ('release', 'booking', 'filming', 'install', 'on_sale', 'announcement')
     or btrim(coalesce(p_proof ->> 'text', '')) = ''
     or char_length(p_proof ->> 'text') > 400
     or (p_proof ? 'url' and coalesce(p_proof ->> 'url', '') !~ '^https?://') then
    raise exception 'invalid_input';
  end if;

  v_proof := jsonb_build_object(
    'kind', p_proof ->> 'kind',
    'text', btrim(p_proof ->> 'text'),
    'at', coalesce(p_proof ->> 'at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
  ) || case when p_proof ? 'url' then jsonb_build_object('url', p_proof ->> 'url') else '{}'::jsonb end;

  update drops set status = 'made_real', made_real = v_proof
    where id = p_drop_id returning * into v_drop;

  -- Winner 50 %, root 25 %, the remaining 25 % shared equally by everyone in between.
  -- Two generations: 50 / 50. No ancestors: 100 %. The root (last in the loop) absorbs rounding.
  -- The split covers credit and the rewards the owner marked as shared; it is not a
  -- songwriting share.
  -- The chain is the winner (depth 0) and its ancestors up to the root.
  for v_link in
    with recursive chain as (
      select e.id, e.author_id, e.parent_id, 0 as depth
        from entries e where e.id = v_drop.winner_entry_id
      union all
      select p.id, p.author_id, p.parent_id, c.depth + 1
        from entries p join chain c on p.id = c.parent_id
        where c.depth < 64
    )
    select id as entry_id, author_id, depth, (count(*) over ())::integer as n
    from chain order by depth asc
  loop
    v_n := v_link.n;
    if v_n = 1 then
      v_share := 100;
    elsif v_link.depth = 0 then
      v_share := 50;
    elsif v_link.depth = v_n - 1 then
      v_share := 100 - v_sum;
    else
      v_share := round(25 / (v_n - 2)::numeric, 6);
    end if;
    v_sum := v_sum + v_share;

    select coalesce(jsonb_agg(
      case
        when coalesce(r ->> 'shared_along_chain', 'false') = 'true'
             and r ->> 'kind' in ('cash', 'royalty') then
          case
            when jsonb_typeof(r -> 'amount') = 'number'
              then r || jsonb_build_object('amount', round((r ->> 'amount')::numeric * v_share / 100, 2),
                                           'share_pct', v_share)
            else r || jsonb_build_object('share_pct', v_share)
          end
        else r
      end), '[]'::jsonb)
    into v_rewards
    from jsonb_array_elements(
      case when jsonb_typeof(v_drop.rules -> 'rewards') = 'array'
           then v_drop.rules -> 'rewards' else '[]'::jsonb end) r
    where v_link.depth = 0
       or (coalesce(r ->> 'shared_along_chain', 'false') = 'true' and r ->> 'kind' in ('cash', 'royalty'));

    insert into credits (drop_id, entry_id, user_id, role, share_pct, rewards)
    values (p_drop_id, v_link.entry_id, v_link.author_id,
            case when v_link.depth = 0 then 'winner' else 'chain' end, v_share, v_rewards)
    on conflict (drop_id, entry_id) do nothing;

    perform app_private.notify(v_link.author_id, 'credit', v_uid, p_drop_id, v_link.entry_id,
      jsonb_build_object(
        'role', case when v_link.depth = 0 then 'winner' else 'chain' end,
        'share_pct', v_share, 'rewards', v_rewards, 'drop_title', v_drop.title,
        'credit', v_drop.rules ->> 'credit'));
  end loop;

  -- "You helped make this. It's real now." for everyone who entered, remixed or voted.
  insert into notifications (user_id, kind, actor_id, drop_id, entry_id, data)
  select p.user_id, 'made_real', v_uid, p_drop_id, v_drop.winner_entry_id,
         jsonb_build_object(
           'drop_title', v_drop.title, 'proof_kind', v_proof ->> 'kind',
           'proof_text', v_proof ->> 'text', 'participants', v_drop.participants_count,
           'entered', p.entered, 'remixed', p.remixed, 'voted', p.voted)
  from drop_participants p
  where p.drop_id = p_drop_id and p.user_id <> v_uid;

  update drop_tallies
    set status = 'made_real', version = version + 1, updated_at = now()
    where drop_id = p_drop_id;
  perform app_private.broadcast_tally(p_drop_id, true);
  return v_drop;
end;
$function$;
