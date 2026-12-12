-- Drops RPCs v1. Every rule-enforcing write goes through these functions.
--
-- Conventions
-- * SECURITY DEFINER + fixed search_path; each function resolves the caller with
--   app_private.require_user() (auth.uid()) and checks ownership itself.
-- * Errors are short codes raised as exceptions (SQLSTATE P0001). The client maps them in
--   src/lib/errors.ts: not_authenticated, profile_missing, not_found, invalid_input,
--   drop_not_live, no_votes_left, entry_limit_reached, remix_not_allowed, terms_required,
--   not_owner, invalid_state, not_finalist, content_blocked, own_entry, remix_identical,
--   not_enough_entries, entries_locked.
-- * Lock order inside a transaction: entries -> drops -> drop_participants -> drop_tallies.
-- * Helpers live in app_private, which PostgREST does not expose.

create schema if not exists app_private;
revoke all on schema app_private from public;
grant usage on schema app_private to service_role;

-- ---------------------------------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------------------------------
create or replace function app_private.require_user()
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not exists (select 1 from profiles where id = v_uid) then
    raise exception 'profile_missing';
  end if;
  return v_uid;
end;
$$;

create or replace function app_private.rule_int(p_rules jsonb, p_key text, p_default integer)
returns integer
language sql
immutable
as $$
  select case
    when p_rules ->> p_key ~ '^[0-9]{1,6}$' then (p_rules ->> p_key)::integer
    else p_default
  end;
$$;

-- 'published' or 'pending' (held). Deterministic fallback; the AI classifier adds terms and
-- reviews held content with the secret key.
create or replace function app_private.moderation_status(p_text text)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when exists (
      select 1 from blocked_terms b
      where position(b.term in lower(coalesce(p_text, ''))) > 0
    ) then 'pending'
    else 'published'
  end;
$$;

create or replace function app_private.notify(
  p_user_id uuid,
  p_kind text,
  p_actor_id uuid,
  p_drop_id uuid,
  p_entry_id uuid,
  p_data jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_user_id is null or p_user_id = p_actor_id then
    return;
  end if;
  insert into notifications (user_id, kind, actor_id, drop_id, entry_id, data)
  values (p_user_id, p_kind, p_actor_id, p_drop_id, p_entry_id, coalesce(p_data, '{}'::jsonb));
end;
$$;

create or replace function app_private.tally_json(p_drop_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'drop_id', t.drop_id,
    'status', t.status,
    'phase', t.phase,
    'votes_count', t.votes_count,
    'final_votes_count', t.final_votes_count,
    'shortlist', t.shortlist,
    'result', t.result,
    'entries_count', t.entries_count,
    'participants_count', t.participants_count,
    'entry_votes', t.entry_votes,
    'winner_entry_id', t.winner_entry_id,
    'version', t.version,
    'updated_at', t.updated_at
  )
  from drop_tallies t
  where t.drop_id = p_drop_id;
$$;

-- One coalesced broadcast per Drop on the public topic `drop:<id>`, event `tally`.
-- Throttled to 2 messages/s; a skipped trailing update is picked up by the slow reconcile
-- poll every client runs (see src/lib/realtime/useDropTally.ts). Never raises: the vote
-- must not fail because Realtime is unavailable.
create or replace function app_private.broadcast_tally(p_drop_id uuid, p_force boolean default false)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_last timestamptz;
begin
  select last_broadcast_at into v_last from drop_tallies where drop_id = p_drop_id;
  if not found then
    return;
  end if;
  if not p_force and v_last is not null and v_last > clock_timestamp() - interval '500 milliseconds' then
    return;
  end if;
  update drop_tallies set last_broadcast_at = clock_timestamp() where drop_id = p_drop_id;
  begin
    perform realtime.send(app_private.tally_json(p_drop_id), 'tally', 'drop:' || p_drop_id::text, false);
  exception when others then
    null;
  end;
end;
$$;

-- Records that a user shaped a Drop. Returns true when the user is new to the Drop.
create or replace function app_private.touch_participant(p_drop_id uuid, p_user_id uuid, p_role text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_new boolean := false;
begin
  insert into drop_participants (drop_id, user_id, entered, remixed, voted)
  values (p_drop_id, p_user_id, p_role = 'entered', p_role = 'remixed', p_role = 'voted')
  on conflict (drop_id, user_id) do nothing;
  v_new := found;

  if v_new then
    update drops set participants_count = participants_count + 1 where id = p_drop_id;
    update drop_tallies
      set participants_count = participants_count + 1, version = version + 1, updated_at = now()
      where drop_id = p_drop_id;
  else
    update drop_participants
      set entered = entered or p_role = 'entered',
          remixed = remixed or p_role = 'remixed',
          voted = voted or p_role = 'voted'
      where drop_id = p_drop_id and user_id = p_user_id;
  end if;
  return v_new;
end;
$$;

-- Every Drop gets its tally row, however it is inserted (RPC or seed).
create or replace function app_private.drops_create_tally()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into drop_tallies (drop_id, status, phase, shortlist, result, winner_entry_id)
  values (new.id, new.status, new.phase, new.final_shortlist, new.result, new.winner_entry_id)
  on conflict (drop_id) do nothing;
  return new;
end;
$$;

create trigger drops_create_tally
  after insert on public.drops
  for each row execute function app_private.drops_create_tally();

-- Rebuilds every counter of one Drop from the raw rows. Used after seeding, after moderation
-- changes a status, and by hide_entry.
create or replace function app_private.recount_drop(p_drop_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update entries e set
    votes_count = (select count(*) from votes v where v.entry_id = e.id and v.phase = 'open'),
    likes_count = (select count(*) from likes l where l.target_kind = 'entry' and l.target_id = e.id),
    comments_count = (select count(*) from comments c
                      where c.target_kind = 'entry' and c.target_id = e.id and c.status = 'published'),
    remixes_count = (select count(*) from entries r where r.parent_id = e.id and r.status = 'published')
  where e.drop_id = p_drop_id;

  insert into drop_participants (drop_id, user_id, entered, remixed, voted)
  select p_drop_id, u.user_id, bool_or(u.entered), bool_or(u.remixed), bool_or(u.voted)
  from (
    select author_id as user_id, true as entered, parent_id is not null as remixed, false as voted
      from entries where drop_id = p_drop_id and status = 'published'
    union all
    select voter_id, false, false, true from votes where drop_id = p_drop_id
  ) u
  group by u.user_id
  on conflict (drop_id, user_id) do update
    set entered = drop_participants.entered or excluded.entered,
        remixed = drop_participants.remixed or excluded.remixed,
        voted = drop_participants.voted or excluded.voted;

  update drops d set
    entries_count = (select count(*) from entries e where e.drop_id = d.id and e.status = 'published'),
    remixes_count = (select count(*) from entries e
                     where e.drop_id = d.id and e.status = 'published' and e.parent_id is not null),
    votes_count = (select count(*) from votes v where v.drop_id = d.id and v.phase = 'open'),
    final_votes_count = (select count(*) from votes v where v.drop_id = d.id and v.phase = 'final'),
    participants_count = (select count(*) from drop_participants p where p.drop_id = d.id),
    likes_count = (select count(*) from likes l where l.target_kind = 'drop' and l.target_id = d.id),
    comments_count = (select count(*) from comments c
                      where c.target_kind = 'drop' and c.target_id = d.id and c.status = 'published')
  where d.id = p_drop_id;

  insert into drop_tallies (drop_id, status, phase, votes_count, final_votes_count, shortlist, result,
                            entries_count, participants_count,
                            entry_votes, winner_entry_id, version, updated_at)
  select d.id, d.status, d.phase, d.votes_count, d.final_votes_count, d.final_shortlist, d.result,
         d.entries_count, d.participants_count,
         coalesce((select jsonb_object_agg(e.id::text, e.votes_count)
                   from entries e where e.drop_id = d.id and e.status = 'published'), '{}'::jsonb),
         d.winner_entry_id, 1, now()
  from drops d where d.id = p_drop_id
  on conflict (drop_id) do update
    set status = excluded.status,
        phase = excluded.phase,
        votes_count = excluded.votes_count,
        final_votes_count = excluded.final_votes_count,
        shortlist = excluded.shortlist,
        result = excluded.result,
        entries_count = excluded.entries_count,
        participants_count = excluded.participants_count,
        entry_votes = excluded.entry_votes,
        winner_entry_id = excluded.winner_entry_id,
        version = drop_tallies.version + 1,
        updated_at = now();
end;
$$;

-- Service role only: rebuild counters for one Drop or for everything (after the seed).
create or replace function public.recount_counters(p_drop_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_n integer := 0;
begin
  for v_id in select id from drops where p_drop_id is null or id = p_drop_id loop
    perform app_private.recount_drop(v_id);
    v_n := v_n + 1;
  end loop;

  if p_drop_id is null then
    update profiles p set
      followers_count = (select count(*) from follows f where f.followee_id = p.id),
      following_count = (select count(*) from follows f where f.follower_id = p.id);
    update comments c set
      likes_count = (select count(*) from likes l where l.target_kind = 'comment' and l.target_id = c.id);
  end if;
  return v_n;
end;
$$;

revoke execute on function public.recount_counters(uuid) from public, anon, authenticated;
grant execute on function public.recount_counters(uuid) to service_role;

-- ---------------------------------------------------------------------------------------------
-- get_drop_tally: the polling fallback of the live vote (public data)
-- ---------------------------------------------------------------------------------------------
create or replace function public.get_drop_tally(p_drop_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select app_private.tally_json(p_drop_id)
  where exists (select 1 from drops d where d.id = p_drop_id and d.status <> 'draft');
$$;

revoke execute on function public.get_drop_tally(uuid) from public;
grant execute on function public.get_drop_tally(uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- open_drop / publish_drop
-- ---------------------------------------------------------------------------------------------
create or replace function public.open_drop(
  p_type text,
  p_title text,
  p_brief text,
  p_config jsonb default '{}'::jsonb,
  p_rules jsonb default '{}'::jsonb,
  p_cover jsonb default '{}'::jsonb,
  p_closes_at timestamptz default null,
  p_publish boolean default true
)
returns public.drops
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_title text := btrim(coalesce(p_title, ''));
  v_brief text := btrim(coalesce(p_brief, ''));
  v_rules jsonb := coalesce(p_rules, '{}'::jsonb);
  v_drop drops%rowtype;
  v_kind text;
begin
  if v_title = '' or v_brief = '' or coalesce(p_type, '') = ''
     or jsonb_typeof(v_rules) <> 'object'
     or jsonb_typeof(coalesce(p_config, '{}'::jsonb)) <> 'object'
     or (p_closes_at is not null and p_closes_at <= now()) then
    raise exception 'invalid_input';
  end if;
  if app_private.moderation_status(v_title || ' ' || v_brief) <> 'published' then
    raise exception 'content_blocked';
  end if;
  if p_closes_at is not null then
    v_rules := v_rules || jsonb_build_object('closes_at', p_closes_at);
  end if;
  -- Artists keep control by default; everyone else lets the crowd decide.
  if coalesce(v_rules ->> 'decision', '') not in ('crowd', 'artist_pick', 'live_final') then
    select kind into v_kind from profiles where id = v_uid;
    v_rules := v_rules || jsonb_build_object(
      'decision', case when v_kind = 'artist' then 'artist_pick' else 'crowd' end);
  end if;

  insert into drops (owner_id, type, title, brief, cover, config, rules, status, opens_at, closes_at,
                     final_min_votes)
  values (v_uid, p_type, v_title, v_brief, coalesce(p_cover, '{}'::jsonb),
          coalesce(p_config, '{}'::jsonb), v_rules,
          case when coalesce(p_publish, true) then 'live' else 'draft' end, now(), p_closes_at,
          app_private.rule_int(v_rules, 'final_min_votes', 5))
  returning * into v_drop;

  if v_drop.status = 'live' then
    insert into notifications (user_id, kind, actor_id, drop_id, data)
    select f.follower_id, 'drop_live', v_uid, v_drop.id, jsonb_build_object('title', v_drop.title)
    from follows f where f.followee_id = v_uid;
  end if;
  return v_drop;
end;
$$;

create or replace function public.publish_drop(p_drop_id uuid)
returns public.drops
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_drop drops%rowtype;
begin
  select * into v_drop from drops where id = p_drop_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_drop.owner_id <> v_uid then raise exception 'not_owner'; end if;
  if v_drop.status <> 'draft' then raise exception 'invalid_state'; end if;

  update drops set status = 'live', opens_at = now() where id = p_drop_id returning * into v_drop;
  update drop_tallies set status = 'live', version = version + 1, updated_at = now()
    where drop_id = p_drop_id;

  insert into notifications (user_id, kind, actor_id, drop_id, data)
  select f.follower_id, 'drop_live', v_uid, v_drop.id, jsonb_build_object('title', v_drop.title)
  from follows f where f.followee_id = v_uid;
  return v_drop;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- create_entry (sets root_id / generation from the parent, notifies the parent's author)
-- ---------------------------------------------------------------------------------------------
create or replace function public.create_entry(
  p_drop_id uuid,
  p_payload jsonb,
  p_caption text default null,
  p_parent_id uuid default null,
  p_terms_accepted boolean default false,
  p_ai_assisted boolean default false
)
returns public.entries
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_drop drops%rowtype;
  v_parent entries%rowtype;
  v_entry entries%rowtype;
  v_id uuid := gen_random_uuid();
  v_caption text := nullif(btrim(coalesce(p_caption, '')), '');
  v_max integer;
  v_mine integer;
  v_status text;
  v_is_remix boolean := p_parent_id is not null;
begin
  if not coalesce(p_terms_accepted, false) then
    raise exception 'terms_required';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or pg_column_size(p_payload) > 16384
     or char_length(coalesce(v_caption, '')) > 280 then
    raise exception 'invalid_input';
  end if;

  select * into v_drop from drops where id = p_drop_id;
  if not found then raise exception 'not_found'; end if;
  if v_drop.status <> 'live' or v_drop.phase <> 'open'
     or (v_drop.closes_at is not null and v_drop.closes_at <= now()) then
    raise exception 'drop_not_live';
  end if;
  if v_drop.entries_lock_at is not null and v_drop.entries_lock_at <= now() then
    raise exception 'entries_locked';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_drop_id::text, 0));

  v_max := app_private.rule_int(v_drop.rules, 'max_entries_per_user', 3);
  select count(*) into v_mine from entries
    where drop_id = p_drop_id and author_id = v_uid and status <> 'hidden';
  if v_mine >= v_max then
    raise exception 'entry_limit_reached';
  end if;

  if v_is_remix then
    if v_drop.rules ->> 'remix_allowed' = 'false' then
      raise exception 'remix_not_allowed';
    end if;
    select * into v_parent from entries
      where id = p_parent_id and drop_id = p_drop_id and status = 'published';
    if not found then raise exception 'not_found'; end if;
    -- A remix must change something (types add stricter checks in their own feedback).
    if v_parent.payload = p_payload then raise exception 'remix_identical'; end if;
  end if;

  v_status := app_private.moderation_status(coalesce(v_caption, '') || ' ' || p_payload::text);

  insert into entries (id, drop_id, author_id, parent_id, root_id, generation, payload, caption,
                       ai_assisted, status, moderation)
  values (
    v_id, p_drop_id, v_uid, p_parent_id,
    case when v_is_remix then coalesce(v_parent.root_id, v_parent.id) else v_id end,
    case when v_is_remix then v_parent.generation + 1 else 0 end,
    p_payload, v_caption, coalesce(p_ai_assisted, false), v_status,
    case when v_status = 'pending' then jsonb_build_object('held_by', 'blocklist', 'at', now()) end
  )
  returning * into v_entry;

  -- Held entries count once moderation publishes them (recount_counters).
  if v_status = 'published' then
    if v_is_remix then
      update entries set remixes_count = remixes_count + 1 where id = p_parent_id;
    end if;
    update drops
      set entries_count = entries_count + 1,
          remixes_count = remixes_count + (case when v_is_remix then 1 else 0 end)
      where id = p_drop_id;
    perform app_private.touch_participant(
      p_drop_id, v_uid, case when v_is_remix then 'remixed' else 'entered' end);
    if v_is_remix then
      -- A remixer has also entered.
      update drop_participants set entered = true where drop_id = p_drop_id and user_id = v_uid;
    end if;
    update drop_tallies
      set entries_count = entries_count + 1,
          entry_votes = entry_votes || jsonb_build_object(v_id::text, 0),
          version = version + 1, updated_at = now()
      where drop_id = p_drop_id;

    if v_is_remix then
      perform app_private.notify(v_parent.author_id, 'remix', v_uid, p_drop_id, v_id,
        jsonb_build_object('parent_entry_id', p_parent_id, 'drop_title', v_drop.title));
    end if;
    perform app_private.broadcast_tally(p_drop_id, false);
  end if;

  return v_entry;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- cast_vote / unvote
--   phase 'open'  (Drop live): votes_per_user votes per account, one per entry, never your own.
--   phase 'final' (decision = live_final, after start_final): one vote per account on the
--                 shortlist; only the total is public until close_drop.
--   p_ref_entry_id: attribution, the shared entry whose link or clip brought the voter.
-- ---------------------------------------------------------------------------------------------
create or replace function public.cast_vote(
  p_entry_id uuid,
  p_phase text default 'open',
  p_ref_entry_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_phase text := coalesce(p_phase, 'open');
  v_entry entries%rowtype;
  v_drop drops%rowtype;
  v_limit integer;
  v_used integer;
  v_city text;
  v_cc text;
  v_votes integer;
  v_ref uuid;
begin
  if v_phase not in ('open', 'final') then raise exception 'invalid_input'; end if;

  select * into v_entry from entries where id = p_entry_id and status = 'published';
  if not found then raise exception 'not_found'; end if;
  select * into v_drop from drops where id = v_entry.drop_id;

  if v_phase = 'open' then
    if v_drop.status <> 'live' or v_drop.phase <> 'open'
       or (v_drop.closes_at is not null and v_drop.closes_at <= now()) then
      raise exception 'drop_not_live';
    end if;
    v_limit := app_private.rule_int(v_drop.rules, 'votes_per_user', 3);
  else
    if v_drop.status <> 'finalists' or v_drop.phase <> 'final'
       or (v_drop.final_closes_at is not null and v_drop.final_closes_at <= now()) then
      raise exception 'drop_not_live';
    end if;
    if not (p_entry_id = any (v_drop.final_shortlist)) then raise exception 'not_finalist'; end if;
    v_limit := 1;
  end if;

  if v_entry.author_id = v_uid then raise exception 'own_entry'; end if;

  -- Serialises one user's votes in one Drop so the limits cannot be raced.
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || v_drop.id::text, 0));

  select count(*) into v_used from votes
    where voter_id = v_uid and drop_id = v_drop.id and phase = v_phase;

  if exists (select 1 from votes
             where voter_id = v_uid and entry_id = p_entry_id and phase = v_phase) then
    -- Idempotent: a double tap is not an error.
    return jsonb_build_object(
      'drop_id', v_drop.id, 'entry_id', p_entry_id, 'phase', v_phase, 'voted', true,
      'entry_votes', case when v_phase = 'open' then v_entry.votes_count end,
      'votes_left', greatest(v_limit - v_used, 0), 'votes_per_user', v_limit,
      'tally', app_private.tally_json(v_drop.id));
  end if;

  if v_used >= v_limit then
    raise exception 'no_votes_left';
  end if;

  -- Location only with consent (guests have none until they add their city).
  select case when consent_insights then city end, case when consent_insights then country_code end
    into v_city, v_cc
    from profiles where id = v_uid;

  if p_ref_entry_id is not null then
    select id into v_ref from entries where id = p_ref_entry_id and drop_id = v_drop.id;
  end if;

  insert into votes (drop_id, entry_id, voter_id, phase, ref_entry_id, city, country_code)
  values (v_drop.id, p_entry_id, v_uid, v_phase, v_ref, v_city, v_cc);

  if v_phase = 'open' then
    update entries set votes_count = votes_count + 1 where id = p_entry_id
      returning votes_count into v_votes;
    update drops set votes_count = votes_count + 1 where id = v_drop.id;
    perform app_private.touch_participant(v_drop.id, v_uid, 'voted');
    update drop_tallies
      set votes_count = votes_count + 1,
          entry_votes = entry_votes || jsonb_build_object(p_entry_id::text, v_votes),
          version = version + 1, updated_at = now()
      where drop_id = v_drop.id;

    if v_votes in (10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000) then
      perform app_private.notify(v_entry.author_id, 'vote_milestone', null, v_drop.id, p_entry_id,
        jsonb_build_object('votes', v_votes, 'drop_title', v_drop.title));
    end if;
  else
    update drops set final_votes_count = final_votes_count + 1 where id = v_drop.id;
    perform app_private.touch_participant(v_drop.id, v_uid, 'voted');
    update drop_tallies
      set final_votes_count = final_votes_count + 1, version = version + 1, updated_at = now()
      where drop_id = v_drop.id;
  end if;

  perform app_private.broadcast_tally(v_drop.id, false);

  return jsonb_build_object(
    'drop_id', v_drop.id, 'entry_id', p_entry_id, 'phase', v_phase, 'voted', true,
    'entry_votes', v_votes, 'votes_left', v_limit - v_used - 1, 'votes_per_user', v_limit,
    'tally', app_private.tally_json(v_drop.id));
end;
$$;

-- Takes back an open-phase vote. Final votes are final.
create or replace function public.unvote(p_entry_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_entry entries%rowtype;
  v_drop drops%rowtype;
  v_limit integer;
  v_used integer;
  v_votes integer;
  v_deleted integer;
begin
  select * into v_entry from entries where id = p_entry_id;
  if not found then raise exception 'not_found'; end if;
  select * into v_drop from drops where id = v_entry.drop_id;
  if v_drop.status <> 'live' or v_drop.phase <> 'open'
     or (v_drop.closes_at is not null and v_drop.closes_at <= now()) then
    raise exception 'drop_not_live';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || v_drop.id::text, 0));
  v_limit := app_private.rule_int(v_drop.rules, 'votes_per_user', 3);

  delete from votes where voter_id = v_uid and entry_id = p_entry_id and phase = 'open';
  get diagnostics v_deleted = row_count;
  v_votes := v_entry.votes_count;

  if v_deleted > 0 then
    update entries set votes_count = greatest(votes_count - 1, 0) where id = p_entry_id
      returning votes_count into v_votes;
    update drops set votes_count = greatest(votes_count - 1, 0) where id = v_drop.id;
    update drop_tallies
      set votes_count = greatest(votes_count - 1, 0),
          entry_votes = entry_votes || jsonb_build_object(p_entry_id::text, v_votes),
          version = version + 1, updated_at = now()
      where drop_id = v_drop.id;
    perform app_private.broadcast_tally(v_drop.id, false);
  end if;

  select count(*) into v_used from votes
    where voter_id = v_uid and drop_id = v_drop.id and phase = 'open';
  return jsonb_build_object(
    'drop_id', v_drop.id, 'entry_id', p_entry_id, 'phase', 'open', 'voted', false,
    'entry_votes', v_votes, 'votes_left', greatest(v_limit - v_used, 0),
    'votes_per_user', v_limit, 'tally', app_private.tally_json(v_drop.id));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- toggle_like
-- ---------------------------------------------------------------------------------------------
create or replace function public.toggle_like(p_target_kind text, p_target_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_owner uuid;
  v_drop_id uuid;
  v_entry_id uuid;
  v_liked boolean;
  v_rows integer;
  v_delta integer;
  v_count integer;
begin
  if p_target_kind = 'entry' then
    select author_id, drop_id, id into v_owner, v_drop_id, v_entry_id
      from entries where id = p_target_id and status = 'published';
  elsif p_target_kind = 'drop' then
    select owner_id, id into v_owner, v_drop_id
      from drops where id = p_target_id and status <> 'draft';
  elsif p_target_kind = 'comment' then
    select c.author_id,
           case when c.target_kind = 'drop' then c.target_id end,
           case when c.target_kind = 'entry' then c.target_id end
      into v_owner, v_drop_id, v_entry_id
      from comments c where c.id = p_target_id and c.status = 'published';
  else
    raise exception 'invalid_input';
  end if;
  if v_owner is null then raise exception 'not_found'; end if;

  delete from likes where user_id = v_uid and target_kind = p_target_kind and target_id = p_target_id;
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    v_liked := false;
    v_delta := -1;
  else
    insert into likes (user_id, target_kind, target_id) values (v_uid, p_target_kind, p_target_id)
      on conflict do nothing;
    get diagnostics v_rows = row_count;
    v_liked := true;
    v_delta := v_rows;
  end if;

  if p_target_kind = 'entry' then
    update entries set likes_count = greatest(likes_count + v_delta, 0) where id = p_target_id
      returning likes_count into v_count;
  elsif p_target_kind = 'drop' then
    update drops set likes_count = greatest(likes_count + v_delta, 0) where id = p_target_id
      returning likes_count into v_count;
  else
    update comments set likes_count = greatest(likes_count + v_delta, 0) where id = p_target_id
      returning likes_count into v_count;
  end if;

  if v_liked and v_delta = 1 and not exists (
    select 1 from notifications n
    where n.user_id = v_owner and n.kind = 'like' and n.actor_id = v_uid
      and n.data ->> 'target_id' = p_target_id::text
  ) then
    perform app_private.notify(v_owner, 'like', v_uid, v_drop_id, v_entry_id,
      jsonb_build_object('target_kind', p_target_kind, 'target_id', p_target_id));
  end if;

  return jsonb_build_object('target_kind', p_target_kind, 'target_id', p_target_id,
                            'liked', v_liked, 'likes_count', v_count);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- toggle_follow
-- ---------------------------------------------------------------------------------------------
create or replace function public.toggle_follow(p_followee_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_rows integer;
  v_following boolean;
  v_delta integer;
  v_count integer;
begin
  if p_followee_id is null or p_followee_id = v_uid then
    raise exception 'invalid_input';
  end if;
  if not exists (select 1 from profiles where id = p_followee_id) then
    raise exception 'not_found';
  end if;

  delete from follows where follower_id = v_uid and followee_id = p_followee_id;
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    v_following := false;
    v_delta := -1;
  else
    insert into follows (follower_id, followee_id) values (v_uid, p_followee_id)
      on conflict do nothing;
    get diagnostics v_rows = row_count;
    v_following := true;
    v_delta := v_rows;
  end if;

  update profiles set followers_count = greatest(followers_count + v_delta, 0)
    where id = p_followee_id returning followers_count into v_count;
  update profiles set following_count = greatest(following_count + v_delta, 0) where id = v_uid;

  if v_following and v_delta = 1 and not exists (
    select 1 from notifications n
    where n.user_id = p_followee_id and n.kind = 'follow' and n.actor_id = v_uid
  ) then
    perform app_private.notify(p_followee_id, 'follow', v_uid, null, null, '{}'::jsonb);
  end if;

  return jsonb_build_object('followee_id', p_followee_id, 'following', v_following,
                            'followers_count', v_count);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- add_comment
-- ---------------------------------------------------------------------------------------------
create or replace function public.add_comment(p_target_kind text, p_target_id uuid, p_body text)
returns public.comments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_body text := btrim(coalesce(p_body, ''));
  v_owner uuid;
  v_drop_id uuid;
  v_entry_id uuid;
  v_status text;
  v_comment comments%rowtype;
begin
  if v_body = '' or char_length(v_body) > 500 then
    raise exception 'invalid_input';
  end if;

  if p_target_kind = 'entry' then
    select author_id, drop_id, id into v_owner, v_drop_id, v_entry_id
      from entries where id = p_target_id and status = 'published';
  elsif p_target_kind = 'drop' then
    select owner_id, id into v_owner, v_drop_id
      from drops where id = p_target_id and status <> 'draft';
  else
    raise exception 'invalid_input';
  end if;
  if v_owner is null then raise exception 'not_found'; end if;

  v_status := app_private.moderation_status(v_body);

  insert into comments (target_kind, target_id, author_id, body, status)
  values (p_target_kind, p_target_id, v_uid, v_body, v_status)
  returning * into v_comment;

  if v_status = 'published' then
    if p_target_kind = 'entry' then
      update entries set comments_count = comments_count + 1 where id = p_target_id;
    else
      update drops set comments_count = comments_count + 1 where id = p_target_id;
    end if;
    perform app_private.notify(v_owner, 'comment', v_uid, v_drop_id, v_entry_id,
      jsonb_build_object('comment_id', v_comment.id, 'target_kind', p_target_kind,
                         'excerpt', left(v_body, 120)));
  end if;

  return v_comment;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- hide_entry (the Drop owner hides or restores an entry in their Drop)
-- ---------------------------------------------------------------------------------------------
create or replace function public.hide_entry(p_entry_id uuid, p_hidden boolean default true)
returns public.entries
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_entry entries%rowtype;
  v_drop drops%rowtype;
begin
  select * into v_entry from entries where id = p_entry_id;
  if not found then raise exception 'not_found'; end if;
  select * into v_drop from drops where id = v_entry.drop_id for update;
  if v_drop.owner_id <> v_uid then raise exception 'not_owner'; end if;
  if v_drop.winner_entry_id = p_entry_id then raise exception 'invalid_state'; end if;

  update entries
    set status = case when coalesce(p_hidden, true) then 'hidden' else 'published' end,
        moderation = coalesce(moderation, '{}'::jsonb)
                     || jsonb_build_object('hidden_by_owner', coalesce(p_hidden, true), 'at', now())
    where id = p_entry_id
    returning * into v_entry;

  perform app_private.recount_drop(v_drop.id);
  perform app_private.broadcast_tally(v_drop.id, true);
  return v_entry;
end;
$$;

-- lock_entries (owner only): entries and remixes stop at p_at (default now) while open voting
-- continues. Pass null to unlock.
create or replace function public.lock_entries(p_drop_id uuid, p_at timestamptz default now())
returns public.drops
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_uid uuid := app_private.require_user();
  v_drop drops%rowtype;
begin
  select * into v_drop from drops where id = p_drop_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_drop.owner_id <> v_uid then raise exception 'not_owner'; end if;
  if v_drop.status <> 'live' then raise exception 'invalid_state'; end if;
  update drops set entries_lock_at = p_at where id = p_drop_id returning * into v_drop;
  return v_drop;
end;
$fn$;

-- ---------------------------------------------------------------------------------------------
-- start_final (owner only, decision = live_final): entries lock, the top shortlist_size
-- entries by open votes go on the ballot, everyone gets one fresh vote.
-- ---------------------------------------------------------------------------------------------
create or replace function public.start_final(p_drop_id uuid, p_duration_seconds integer default null)
returns public.drops
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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
      select e.id, e.votes_count, e.created_at from entries e
      where e.drop_id = p_drop_id and e.status = 'published'
      order by e.votes_count desc, e.created_at asc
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
$$;

-- ---------------------------------------------------------------------------------------------
-- close_drop (owner only). Writes drops.result:
--   { mode, decided_by: final_votes | open_votes | artist | none, reason?, vote_threshold?,
--     final_votes?, final_min_votes?, split?: { <entry_id>: final votes } }
--   decision = crowd:       most open votes wins, ties to the earlier entry; needs
--                           vote_threshold, otherwise the Drop closes with no winner
--                           (reason threshold_not_reached / no_entries).
--   decision = artist_pick: first call (no entry id) moves live -> finalists with the top
--                           shortlist_size entries; a call with an entry id from the shortlist
--                           closes the Drop with that winner.
--   decision = live_final:  after start_final, most final votes wins; tie -> more open votes ->
--                           earlier entry. Fewer than final_min_votes final votes: the
--                           open-phase leader wins (reason final_below_min_votes). Closed before
--                           a final started: decided like crowd (reason final_not_started).
-- ---------------------------------------------------------------------------------------------
create or replace function public.close_drop(p_drop_id uuid, p_winner_entry_id uuid default null)
returns public.drops
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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
          select e.id, e.votes_count, e.created_at from entries e
          where e.drop_id = p_drop_id and e.status = 'published'
          order by e.votes_count desc, e.created_at asc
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
               (select count(*) from votes v where v.entry_id = e.id and v.phase = 'final') as final_votes
        from entries e where e.id = any (v_drop.final_shortlist)
      ) s;

    if v_final_total >= v_drop.final_min_votes then
      select e.* into v_winner from entries e
        where e.id = any (v_drop.final_shortlist) and e.status = 'published'
        order by (select count(*) from votes v where v.entry_id = e.id and v.phase = 'final') desc,
                 e.votes_count desc, e.created_at asc
        limit 1;
      v_has_winner := found;
      v_result := jsonb_build_object('mode', 'live_final', 'decided_by', 'final_votes');
    else
      select e.* into v_winner from entries e
        where e.id = any (v_drop.final_shortlist) and e.status = 'published'
        order by e.votes_count desc, e.created_at asc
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
      order by votes_count desc, created_at asc
      limit 1;
    v_any_entry := found;
    v_has_winner := v_any_entry and v_winner.votes_count >= v_threshold;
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
$$;

-- ---------------------------------------------------------------------------------------------
-- mark_made_real (owner only): proof, credits along the remix chain (STRATEGY §5.6), notifications
-- for every participant (authors, remixers, voters) and credit notifications for the chain.
-- ---------------------------------------------------------------------------------------------
create or replace function public.mark_made_real(p_drop_id uuid, p_proof jsonb)
returns public.drops
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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
$$;

-- ---------------------------------------------------------------------------------------------
-- mark_notifications_read
-- ---------------------------------------------------------------------------------------------
create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_rows integer;
begin
  update notifications set read_at = now()
    where user_id = v_uid and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

-- Marks own notifications as actually shown on this device ("N phones got it").
create or replace function public.mark_notifications_seen(p_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_rows integer;
begin
  update notifications set seen_at = now()
    where user_id = v_uid and seen_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- get_drop_state: everything the light vote page (/live) and the stage need in one public,
-- cacheable read (served through /api/drops/[id]/state with s-maxage=1). No per-entry final
-- votes before close; no individual votes ever.
-- ---------------------------------------------------------------------------------------------
create or replace function public.get_drop_state(p_drop_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select (app_private.tally_json(d.id) - 'entry_votes') || jsonb_build_object(
    'title', d.title,
    'brief', d.brief,
    'type', d.type,
    'decision', coalesce(d.rules ->> 'decision', 'crowd'),
    'closes_at', d.closes_at,
    'entries_lock_at', d.entries_lock_at,
    'final_started_at', d.final_started_at,
    'final_closes_at', d.final_closes_at,
    'final_min_votes', d.final_min_votes,
    'result_note', d.result_note,
    'is_live_real', d.is_live_real,
    'made_real', d.made_real,
    'owner', (select jsonb_build_object('handle', o.handle, 'display_name', o.display_name,
                                        'avatar', o.avatar, 'verified', o.verified)
              from profiles o where o.id = d.owner_id),
    'shortlist_entries', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'payload', e.payload, 'caption', e.caption,
               'votes_count', e.votes_count, 'generation', e.generation,
               'author_handle', p.handle, 'author_name', p.display_name)
             order by array_position(d.final_shortlist, e.id))
      from entries e join profiles p on p.id = e.author_id
      where e.id = any (d.final_shortlist) and e.status = 'published'), '[]'::jsonb),
    'winner', (
      select jsonb_build_object(
               'id', e.id, 'payload', e.payload, 'caption', e.caption,
               'votes_count', e.votes_count, 'generation', e.generation,
               'author_handle', p.handle, 'author_name', p.display_name)
      from entries e join profiles p on p.id = e.author_id
      where e.id = d.winner_entry_id),
    'joined', coalesce((
      select jsonb_agg(j.handle)
      from (select p.handle from drop_participants dp join profiles p on p.id = dp.user_id
            where dp.drop_id = d.id and not p.is_test
            order by dp.created_at desc limit 40) j), '[]'::jsonb),
    'got_it', (select count(*) from notifications n
               where n.drop_id = d.id and n.kind = 'made_real' and n.seen_at is not null)
  )
  from drops d
  where d.id = p_drop_id and d.status <> 'draft';
$$;

revoke execute on function public.get_drop_state(uuid) from public;
grant execute on function public.get_drop_state(uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- complete_onboarding: interests -> auto-follows, city, consent
-- Interests: music, festivals, film, brands, gaming, sport, comedy, creators.
-- ---------------------------------------------------------------------------------------------
create or replace function public.complete_onboarding(
  p_interests text[] default '{}',
  p_city text default null,
  p_country_code text default null,
  p_lat double precision default null,
  p_lng double precision default null,
  p_consent_insights boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_interests text[] := coalesce(p_interests, '{}');
  v_kinds text[] := '{}';
  v_cc text := nullif(upper(btrim(coalesce(p_country_code, ''))), '');
  v_followed integer := 0;
begin
  if v_cc is not null and v_cc !~ '^[A-Z]{2}$' then
    raise exception 'invalid_input';
  end if;
  if cardinality(v_interests) > 16 then
    raise exception 'invalid_input';
  end if;

  if 'music' = any (v_interests) then v_kinds := v_kinds || array['artist', 'label']; end if;
  if 'festivals' = any (v_interests) then v_kinds := v_kinds || array['festival', 'venue']; end if;
  if 'film' = any (v_interests) then v_kinds := v_kinds || array['film', 'studio']; end if;
  if 'brands' = any (v_interests) then v_kinds := v_kinds || array['brand']; end if;
  if 'gaming' = any (v_interests) then v_kinds := v_kinds || array['streamer', 'studio']; end if;
  if 'sport' = any (v_interests) then v_kinds := v_kinds || array['club']; end if;
  if 'comedy' = any (v_interests) then v_kinds := v_kinds || array['comedian']; end if;
  if 'creators' = any (v_interests) then v_kinds := v_kinds || array['creator']; end if;

  update profiles set
    interests = v_interests,
    city = nullif(btrim(coalesce(p_city, '')), ''),
    country_code = v_cc,
    lat = p_lat,
    lng = p_lng,
    consent_insights = coalesce(p_consent_insights, false),
    onboarded_at = now()
  where id = v_uid;

  if cardinality(v_kinds) > 0 then
    with picked as (
      select p.id from profiles p
      where p.kind = any (v_kinds) and p.id <> v_uid and not p.is_test
      order by p.verified desc, p.followers_count desc, p.created_at asc
      limit 24
    ), ins as (
      insert into follows (follower_id, followee_id)
      select v_uid, id from picked
      on conflict do nothing
      returning followee_id
    ), bumped as (
      update profiles set followers_count = followers_count + 1
      where id in (select followee_id from ins)
      returning 1
    )
    select count(*) into v_followed from bumped;

    update profiles set following_count = following_count + v_followed where id = v_uid;
  end if;

  return jsonb_build_object('followed', v_followed);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- EXECUTE grants: signed-in users only (plus the service role for scripts)
-- ---------------------------------------------------------------------------------------------
do $$
declare
  v_sig text;
begin
  foreach v_sig in array array[
    'public.open_drop(text, text, text, jsonb, jsonb, jsonb, timestamptz, boolean)',
    'public.publish_drop(uuid)',
    'public.create_entry(uuid, jsonb, text, uuid, boolean, boolean)',
    'public.cast_vote(uuid, text, uuid)',
    'public.start_final(uuid, integer)',
    'public.lock_entries(uuid, timestamptz)',
    'public.mark_notifications_seen(uuid[])',
    'public.unvote(uuid)',
    'public.toggle_like(text, uuid)',
    'public.toggle_follow(uuid)',
    'public.add_comment(text, uuid, text)',
    'public.hide_entry(uuid, boolean)',
    'public.close_drop(uuid, uuid)',
    'public.mark_made_real(uuid, jsonb)',
    'public.mark_notifications_read(uuid[])',
    'public.complete_onboarding(text[], text, text, double precision, double precision, boolean)'
  ] loop
    execute format('revoke execute on function %s from public, anon', v_sig);
    execute format('grant execute on function %s to authenticated, service_role', v_sig);
  end loop;
end;
$$;

-- Helpers are reachable only through the functions above.
revoke execute on all functions in schema app_private from public;
grant execute on all functions in schema app_private to service_role;
