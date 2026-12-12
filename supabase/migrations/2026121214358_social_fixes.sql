-- Slice 8: social fixes from the UX audit (12 Dec). Rows #5, #6, #8, #12 of ops/UX_AUDIT.md.
--  1. Real Drops are real (#6): open_drop sets is_live_real = true; Drops already opened by people
--     (no cover.demo_data) are backfilled. Seeded Drops carry cover.demo_data = true and stay demo.
--  2. open_drop (#12): the owner accepts the owner terms (rules.owner_terms_accepted = true, stored
--     as owner_terms_accepted_at); prize rewards (anything but credit) need a full, non-guest account.
--  3. get_feed (#5): a live Drop past closes_at is closed (status in the JSON, the Live tab, the
--     ranking). The +20 boost is for the Room Drop (@drops) only; other real live Drops get +2.
--     Drops of accounts you blocked stay out.
--  4. blocks (#8): block_user; a blocker no longer sees the blocked account's entries or comments
--     (RLS), and the blocker and the blocked stop following each other.
--  5. delete_entry, edit_entry (text, while it has no votes), delete_comment, report_content (#8).
-- Same signatures for open_drop and get_feed; everything else is new.

-- ---------------------------------------------------------------------------------------------
-- blocks
-- ---------------------------------------------------------------------------------------------
create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create index blocks_blocked_idx on public.blocks (blocked_id);

revoke all on public.blocks from anon, authenticated;
-- anon needs SELECT for the entries/comments policies below; RLS returns it no rows.
grant select on public.blocks to anon, authenticated;
grant all on public.blocks to service_role;

alter table public.blocks enable row level security;

create policy blocks_select_own on public.blocks
  for select to anon, authenticated using (blocker_id = (select auth.uid()));

-- Entries and comments of an account you blocked are hidden from you (your own stay visible).
drop policy if exists entries_select_visible on public.entries;
create policy entries_select_visible on public.entries
  for select to anon, authenticated
  using (
    (status = 'published' and not exists (
      select 1 from public.blocks b
      where b.blocker_id = (select auth.uid()) and b.blocked_id = entries.author_id))
    or author_id = (select auth.uid())
    or exists (
      select 1 from public.drops d
      where d.id = entries.drop_id and d.owner_id = (select auth.uid())
    )
  );

drop policy if exists comments_select_visible on public.comments;
create policy comments_select_visible on public.comments
  for select to anon, authenticated
  using (
    (status = 'published' and not exists (
      select 1 from public.blocks b
      where b.blocker_id = (select auth.uid()) and b.blocked_id = comments.author_id))
    or author_id = (select auth.uid())
  );

create or replace function public.block_user(p_user_id uuid, p_block boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
begin
  if p_user_id is null or p_user_id = v_uid then
    raise exception 'invalid_input';
  end if;
  if not exists (select 1 from profiles where id = p_user_id) then
    raise exception 'not_found';
  end if;

  if coalesce(p_block, true) then
    insert into blocks (blocker_id, blocked_id) values (v_uid, p_user_id) on conflict do nothing;
    delete from follows
      where (follower_id = v_uid and followee_id = p_user_id)
         or (follower_id = p_user_id and followee_id = v_uid);
    update profiles p set
      followers_count = (select count(*) from follows f where f.followee_id = p.id),
      following_count = (select count(*) from follows f where f.follower_id = p.id)
    where p.id in (v_uid, p_user_id);
  else
    delete from blocks where blocker_id = v_uid and blocked_id = p_user_id;
  end if;

  return jsonb_build_object('user_id', p_user_id, 'blocked', coalesce(p_block, true));
end;
$$;

revoke execute on function public.block_user(uuid, boolean) from public, anon;
grant execute on function public.block_user(uuid, boolean) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- report_content: one report per person and target (a repeat updates the reason)
-- ---------------------------------------------------------------------------------------------
create unique index if not exists reports_one_per_target_idx
  on public.reports (reporter_id, target_kind, target_id);

create or replace function public.report_content(p_target_kind text, p_target_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_reason text := btrim(coalesce(p_reason, ''));
  v_exists boolean;
begin
  if v_reason = '' or char_length(v_reason) > 500 or p_target_id is null then
    raise exception 'invalid_input';
  end if;
  v_exists := case p_target_kind
    when 'entry' then exists (select 1 from entries where id = p_target_id)
    when 'comment' then exists (select 1 from comments where id = p_target_id)
    when 'profile' then exists (select 1 from profiles where id = p_target_id)
    when 'drop' then exists (select 1 from drops where id = p_target_id)
    else null
  end;
  if v_exists is null then raise exception 'invalid_input'; end if;
  if not v_exists then raise exception 'not_found'; end if;
  if (select count(*) from reports where reporter_id = v_uid and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'rate_limited';
  end if;

  insert into reports (reporter_id, target_kind, target_id, reason)
  values (v_uid, p_target_kind, p_target_id, v_reason)
  on conflict (reporter_id, target_kind, target_id)
    do update set reason = excluded.reason, created_at = now();
end;
$$;

revoke execute on function public.report_content(text, uuid, text) from public, anon;
grant execute on function public.report_content(text, uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- delete_entry: the author removes their entry. It is hidden (remix chains keep their credit
-- history), its votes go back to the voters, and the counters are rebuilt. An entry that is part
-- of a result (winner, shortlist, credits) stays.
-- ---------------------------------------------------------------------------------------------
create or replace function public.delete_entry(p_entry_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_entry entries%rowtype;
  v_drop drops%rowtype;
begin
  select * into v_entry from entries where id = p_entry_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_entry.author_id <> v_uid then raise exception 'not_author'; end if;
  select * into v_drop from drops where id = v_entry.drop_id for update;
  if v_drop.winner_entry_id = p_entry_id or p_entry_id = any (v_drop.final_shortlist)
     or exists (select 1 from credits c where c.entry_id = p_entry_id) then
    raise exception 'entry_in_result';
  end if;

  delete from votes where entry_id = p_entry_id;
  update entries
    set status = 'hidden',
        moderation = coalesce(moderation, '{}'::jsonb)
                     || jsonb_build_object('deleted_by_author', true, 'deleted_at', now())
    where id = p_entry_id;

  perform app_private.recount_drop(v_drop.id);
  perform app_private.broadcast_tally(v_drop.id, true);
end;
$$;

revoke execute on function public.delete_entry(uuid) from public, anon;
grant execute on function public.delete_entry(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- edit_entry: the author changes the words while nobody has voted for it yet and the Drop is
-- still taking entries. Same moderation as create_entry; a remix must still differ from its parent.
-- ---------------------------------------------------------------------------------------------
create or replace function public.edit_entry(p_entry_id uuid, p_payload jsonb, p_caption text default null)
returns public.entries
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_entry entries%rowtype;
  v_drop drops%rowtype;
  v_caption text := nullif(btrim(coalesce(p_caption, '')), '');
  v_status text;
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or pg_column_size(p_payload) > 16384
     or char_length(coalesce(v_caption, '')) > 280 then
    raise exception 'invalid_input';
  end if;
  select * into v_entry from entries where id = p_entry_id for update;
  if not found or v_entry.status = 'hidden' then raise exception 'not_found'; end if;
  if v_entry.author_id <> v_uid then raise exception 'not_author'; end if;
  select * into v_drop from drops where id = v_entry.drop_id for update;
  if v_drop.status <> 'live' or v_drop.phase <> 'open'
     or (v_drop.closes_at is not null and v_drop.closes_at <= now()) then
    raise exception 'drop_not_live';
  end if;
  if v_drop.entries_lock_at is not null and v_drop.entries_lock_at <= now() then
    raise exception 'entries_locked';
  end if;
  if exists (select 1 from votes v where v.entry_id = p_entry_id) then
    raise exception 'entry_has_votes';
  end if;
  if v_entry.parent_id is not null
     and exists (select 1 from entries pe where pe.id = v_entry.parent_id and pe.payload = p_payload) then
    raise exception 'remix_identical';
  end if;

  v_status := app_private.moderation_status(coalesce(v_caption, '') || ' ' || p_payload::text);
  update entries
    set payload = p_payload,
        caption = v_caption,
        status = case when v_status = 'pending' then 'pending' else status end,
        moderation = coalesce(moderation, '{}'::jsonb) || jsonb_build_object('edited_at', now())
                     || case when v_status = 'pending'
                          then jsonb_build_object('held_by', 'blocklist', 'at', now()) else '{}'::jsonb end
    where id = p_entry_id
    returning * into v_entry;

  perform app_private.recount_drop(v_drop.id);
  perform app_private.broadcast_tally(v_drop.id, false);
  return v_entry;
end;
$$;

revoke execute on function public.edit_entry(uuid, jsonb, text) from public, anon;
grant execute on function public.edit_entry(uuid, jsonb, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- delete_comment: the author removes their comment; counters follow.
-- ---------------------------------------------------------------------------------------------
create or replace function public.delete_comment(p_comment_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_comment comments%rowtype;
begin
  select * into v_comment from comments where id = p_comment_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_comment.author_id <> v_uid then raise exception 'not_author'; end if;

  delete from likes where target_kind = 'comment' and target_id = p_comment_id;
  delete from comments where id = p_comment_id;
  if v_comment.target_kind = 'entry' then
    update entries e set comments_count = (select count(*) from comments c
      where c.target_kind = 'entry' and c.target_id = e.id and c.status = 'published')
    where e.id = v_comment.target_id;
  else
    update drops d set comments_count = (select count(*) from comments c
      where c.target_kind = 'drop' and c.target_id = d.id and c.status = 'published')
    where d.id = v_comment.target_id;
  end if;
end;
$$;

revoke execute on function public.delete_comment(uuid) from public, anon;
grant execute on function public.delete_comment(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- open_drop: real by default, owner terms, prizes need a full account (same signature)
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
  v_is_guest boolean;
begin
  if v_title = '' or v_brief = '' or coalesce(p_type, '') = ''
     or jsonb_typeof(v_rules) <> 'object'
     or jsonb_typeof(coalesce(p_config, '{}'::jsonb)) <> 'object'
     or (p_closes_at is not null and p_closes_at <= now()) then
    raise exception 'invalid_input';
  end if;
  if coalesce(v_rules ->> 'owner_terms_accepted', '') <> 'true' then
    raise exception 'owner_terms_required';
  end if;
  select kind, is_guest into v_kind, v_is_guest from profiles where id = v_uid;
  -- Cash, tickets, merch, meet-ups and custom prizes are promises to people: a guest account
  -- (no email, no password) cannot make them.
  if v_is_guest and exists (
    select 1 from jsonb_array_elements(
      case when jsonb_typeof(v_rules -> 'rewards') = 'array' then v_rules -> 'rewards' else '[]'::jsonb end) r
    where coalesce(r ->> 'kind', 'custom') <> 'credit'
  ) then
    raise exception 'full_account_required';
  end if;
  if app_private.moderation_status(v_title || ' ' || v_brief) <> 'published' then
    raise exception 'content_blocked';
  end if;
  v_rules := (v_rules - 'owner_terms_accepted') || jsonb_build_object('owner_terms_accepted_at', now());
  if p_closes_at is not null then
    v_rules := v_rules || jsonb_build_object('closes_at', p_closes_at);
  end if;
  -- Artists keep control by default; everyone else lets the crowd decide.
  if coalesce(v_rules ->> 'decision', '') not in ('crowd', 'artist_pick', 'live_final') then
    v_rules := v_rules || jsonb_build_object(
      'decision', case when v_kind = 'artist' then 'artist_pick' else 'crowd' end);
  end if;

  -- People open real Drops: every number on them comes from real people.
  insert into drops (owner_id, type, title, brief, cover, config, rules, status, opens_at, closes_at,
                     final_min_votes, is_live_real)
  values (v_uid, p_type, v_title, v_brief, coalesce(p_cover, '{}'::jsonb) - 'demo_data',
          coalesce(p_config, '{}'::jsonb), v_rules,
          case when coalesce(p_publish, true) then 'live' else 'draft' end, now(), p_closes_at,
          app_private.rule_int(v_rules, 'final_min_votes', 5), true)
  returning * into v_drop;

  if v_drop.status = 'live' then
    insert into notifications (user_id, kind, actor_id, drop_id, data)
    select f.follower_id, 'drop_live', v_uid, v_drop.id, jsonb_build_object('title', v_drop.title)
    from follows f where f.followee_id = v_uid;
  end if;
  return v_drop;
end;
$$;

-- Drops people already opened through the app are real too (seeded ones carry demo_data).
update public.drops set is_live_real = true
  where not is_live_real and coalesce(cover ->> 'demo_data', '') <> 'true';

-- ---------------------------------------------------------------------------------------------
-- get_feed v3: expired Drops are closed; blocked owners out; Room Drop boost only
-- ---------------------------------------------------------------------------------------------
-- A Drop as the feed sends it: the row, its owner, and the status people should see (a live
-- Drop past its deadline is closed even before the owner closes it).
create or replace function public.feed_drop_json(p_drop public.drops)
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select to_jsonb(p_drop)
         || jsonb_build_object('owner', public.profile_lite_json(p_drop.owner_id))
         || case when p_drop.status = 'live' and p_drop.closes_at is not null and p_drop.closes_at <= now()
              then jsonb_build_object('status', 'closed') else '{}'::jsonb end;
$$;

revoke execute on function public.feed_drop_json(public.drops) from public;
grant execute on function public.feed_drop_json(public.drops) to anon, authenticated, service_role;

create or replace function public.get_feed(p_tab text default 'for-you', p_page integer default 0, p_size integer default 4)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_tab text := coalesce(p_tab, 'for-you');
  v_size integer := least(greatest(coalesce(p_size, 4), 2), 12);
  v_page integer := least(greatest(coalesce(p_page, 0), 0), 200);
  v_followees uuid[] := '{}';
  v_blocked uuid[] := '{}';
  v_drops jsonb;
  v_moments jsonb := '[]'::jsonb;
  v_entries jsonb := '[]'::jsonb;
  v_chains jsonb := '[]'::jsonb;
begin
  if v_tab not in ('for-you', 'following', 'live') then
    raise exception 'invalid_input';
  end if;
  if v_uid is not null then
    select coalesce(array_agg(f.followee_id), '{}') into v_followees
    from follows f where f.follower_id = v_uid;
    select coalesce(array_agg(b.blocked_id), '{}') into v_blocked
    from blocks b where b.blocker_id = v_uid;
  end if;
  if v_tab = 'following' and cardinality(v_followees) = 0 then
    return jsonb_build_object('page', v_page, 'drops', '[]'::jsonb, 'moments', '[]'::jsonb,
                              'entries', '[]'::jsonb, 'chains', '[]'::jsonb);
  end if;

  select coalesce(jsonb_agg(x.item order by x.score desc, x.id), '[]'::jsonb) into v_drops
  from (
    select d.id,
           jsonb_build_object(
             'drop', public.feed_drop_json(d),
             'lead', (select to_jsonb(e) || jsonb_build_object('author', public.profile_lite_json(e.author_id))
                      from entries e
                      where e.drop_id = d.id and e.status = 'published'
                      order by (e.id = d.winner_entry_id) desc, e.votes_count desc, e.created_at, e.id
                      limit 1)
           ) as item,
           (case when d.is_live_real and o.handle = 'drops' and s.open_now then 20 else 0 end)
           + (case when d.is_live_real and s.open_now then 2 else 0 end)
           + (case when s.open_now then 6 else 0 end)
           + ln(1 + d.participants_count + d.entries_count + 0.5 * d.likes_count + 0.5 * d.comments_count)
           - extract(epoch from now() - d.created_at) / 604800.0
           - (case when d.entries_count = 0 then 4 else 0 end)
           + (case when d.owner_id = any (v_followees) then 1.5 else 0 end) as score
    from drops d
    cross join lateral (
      select (d.status = 'finalists'
              or (d.status = 'live' and (d.closes_at is null or d.closes_at > now()))) as open_now
    ) s
    join profiles o on o.id = d.owner_id
    where d.status in ('live', 'finalists', 'closed')
      and not o.is_test
      and not (d.owner_id = any (v_blocked))
      and (v_tab <> 'live' or s.open_now)
      and (v_tab <> 'following' or d.owner_id = any (v_followees))
    order by score desc, d.id
    offset v_page * v_size
    limit v_size
  ) x;

  if v_tab = 'live' then
    return jsonb_build_object('page', v_page, 'drops', v_drops, 'moments', v_moments,
                              'entries', v_entries, 'chains', v_chains);
  end if;

  select coalesce(jsonb_agg(x.item order by x.score desc, x.id), '[]'::jsonb) into v_moments
  from (
    select d.id,
           jsonb_build_object(
             'drop', public.feed_drop_json(d),
             'lead', (select to_jsonb(e) || jsonb_build_object('author', public.profile_lite_json(e.author_id))
                      from entries e where e.id = d.winner_entry_id),
             'credits', (select coalesce(jsonb_agg(jsonb_build_object(
                                  'handle', p.handle, 'role', c.role, 'share_pct', c.share_pct,
                                  'generation', ce.generation) order by ce.generation), '[]'::jsonb)
                         from credits c
                         join profiles p on p.id = c.user_id
                         join entries ce on ce.id = c.entry_id
                         where c.drop_id = d.id),
             'took_part', (v_uid is not null and exists (
                             select 1 from drop_participants dp
                             where dp.drop_id = d.id and dp.user_id = v_uid))
           ) as item,
           ln(1 + d.participants_count + 0.5 * d.likes_count)
           - extract(epoch from now() - coalesce(d.closed_at, d.created_at)) / 2592000.0
           + (case when d.owner_id = any (v_followees) then 1.5 else 0 end) as score
    from drops d
    join profiles o on o.id = d.owner_id
    where d.status = 'made_real'
      and not o.is_test
      and not (d.owner_id = any (v_blocked))
      and (v_tab <> 'following' or d.owner_id = any (v_followees))
    order by score desc, d.id
    offset v_page
    limit 1
  ) x;

  select coalesce(jsonb_agg(x.item order by x.score desc, x.id), '[]'::jsonb) into v_entries
  from (
    select e.id,
           jsonb_build_object(
             'entry', to_jsonb(e) || jsonb_build_object('author', public.profile_lite_json(e.author_id)),
             'drop', public.feed_drop_json(d),
             'parent_author', (select public.profile_lite_json(pe.author_id) from entries pe where pe.id = e.parent_id)
           ) as item,
           ln(1 + e.likes_count + 2 * e.votes_count + 3 * e.remixes_count + e.comments_count)
           - extract(epoch from now() - e.created_at) / 1209600.0
           + (case when d.status = 'finalists'
                     or (d.status = 'live' and (d.closes_at is null or d.closes_at > now())) then 1 else 0 end)
           + (case when e.author_id = any (v_followees) or d.owner_id = any (v_followees) then 1.5 else 0 end) as score
    from entries e
    join drops d on d.id = e.drop_id
    join profiles a on a.id = e.author_id
    join profiles o on o.id = d.owner_id
    where e.status = 'published'
      and e.generation < 2
      and d.status <> 'draft'
      and not a.is_test
      and not o.is_test
      and not (e.author_id = any (v_blocked))
      and not (d.owner_id = any (v_blocked))
      and (v_tab <> 'following' or e.author_id = any (v_followees) or d.owner_id = any (v_followees))
    order by score desc, e.id
    offset v_page * (v_size - 1)
    limit v_size - 1
  ) x;

  select coalesce(jsonb_agg(x.item order by x.score desc, x.id), '[]'::jsonb) into v_chains
  from (
    select l.id,
           jsonb_build_object(
             'entry', to_jsonb(l) || jsonb_build_object('author', public.profile_lite_json(l.author_id)),
             'drop', public.feed_drop_json(d),
             'ancestors', (
               with recursive up as (
                 select pe.id, pe.parent_id, pe.generation, pe.payload, pe.author_id, 1 as depth
                 from entries pe where pe.id = l.parent_id
                 union all
                 select pe.id, pe.parent_id, pe.generation, pe.payload, pe.author_id, up.depth + 1
                 from entries pe join up on pe.id = up.parent_id
                 where up.depth < 16
               )
               select coalesce(jsonb_agg(jsonb_build_object(
                        'id', up.id, 'generation', up.generation, 'payload', up.payload,
                        'author', public.profile_lite_json(up.author_id)) order by up.generation), '[]'::jsonb)
               from up)
           ) as item,
           2 + ln(1 + l.likes_count + 2 * l.votes_count + 3 * l.remixes_count + d.participants_count)
           - extract(epoch from now() - l.created_at) / 1209600.0
           + (case when l.author_id = any (v_followees) or d.owner_id = any (v_followees) then 1.5 else 0 end) as score
    from (
      select distinct on (e.root_id) e.*
      from entries e
      where e.generation >= 2 and e.status = 'published' and e.root_id is not null
      order by e.root_id, e.generation desc, e.votes_count desc, e.id
    ) l
    join drops d on d.id = l.drop_id
    join profiles a on a.id = l.author_id
    join profiles o on o.id = d.owner_id
    where d.status <> 'draft'
      and not a.is_test
      and not o.is_test
      and not (l.author_id = any (v_blocked))
      and not (d.owner_id = any (v_blocked))
      and (v_tab <> 'following' or l.author_id = any (v_followees) or d.owner_id = any (v_followees))
    order by score desc, l.id
    offset v_page
    limit 1
  ) x;

  return jsonb_build_object('page', v_page, 'drops', v_drops, 'moments', v_moments,
                            'entries', v_entries, 'chains', v_chains);
end;
$$;

revoke execute on function public.get_feed(text, integer, integer) from public;
grant execute on function public.get_feed(text, integer, integer) to anon, authenticated, service_role;
