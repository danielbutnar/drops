-- Slice 2 (social): the ranked home feed and the weekly top creators. Read-only.
--
-- SECURITY INVOKER on purpose: these run with the caller's rights, so RLS decides what they see
-- exactly as for a direct select (drafts, hidden entries and other people's votes stay out).
-- Accounts with is_test never appear. Ranking = live first + engagement (log scale) + recency
-- (one point per three days) + a boost for accounts the viewer follows.

-- The columns every card needs about a person (same list as PROFILE_LITE in src/lib/types.ts).
create or replace function public.profile_lite_json(p_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
           'id', p.id, 'handle', p.handle, 'display_name', p.display_name, 'kind', p.kind,
           'avatar', p.avatar, 'accent_color', p.accent_color, 'verified', p.verified,
           'demo_note', p.demo_note)
  from profiles p
  where p.id = p_id;
$$;

-- One page of the home feed, as four ranked lists the client interleaves:
--   drops   (live, finalists, closed) with the leading entry (the winner once decided);
--   moments (made real) with the winner, the credit chain and whether the viewer took part;
--   entries (generation 0 and 1) with their Drop and the parent's author;
--   chains  (the deepest remix of each tree with generation >= 2) with its ancestors.
-- p_tab: for-you | following | live. Page sizes: p_size drops, p_size - 1 entries, 1 moment,
-- 1 chain. The live tab holds live Drops only.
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
  end if;
  if v_tab = 'following' and cardinality(v_followees) = 0 then
    return jsonb_build_object('page', v_page, 'drops', '[]'::jsonb, 'moments', '[]'::jsonb,
                              'entries', '[]'::jsonb, 'chains', '[]'::jsonb);
  end if;

  select coalesce(jsonb_agg(x.item order by x.score desc, x.id), '[]'::jsonb) into v_drops
  from (
    select d.id,
           jsonb_build_object(
             'drop', to_jsonb(d) || jsonb_build_object('owner', public.profile_lite_json(d.owner_id)),
             'lead', (select to_jsonb(e) || jsonb_build_object('author', public.profile_lite_json(e.author_id))
                      from entries e
                      where e.drop_id = d.id and e.status = 'published'
                      order by (e.id = d.winner_entry_id) desc, e.votes_count desc, e.created_at, e.id
                      limit 1)
           ) as item,
           (case when d.is_live_real and d.status in ('live', 'finalists') then 20 else 0 end)
           + (case when d.status in ('live', 'finalists') then 6 else 0 end)
           + ln(1 + d.participants_count + d.entries_count + 0.5 * d.likes_count + 0.5 * d.comments_count)
           - extract(epoch from now() - d.created_at) / 259200.0
           + (case when d.owner_id = any (v_followees) then 1.5 else 0 end) as score
    from drops d
    join profiles o on o.id = d.owner_id
    where d.status in ('live', 'finalists', 'closed')
      and not o.is_test
      and (v_tab <> 'live' or d.status in ('live', 'finalists'))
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
             'drop', to_jsonb(d) || jsonb_build_object('owner', public.profile_lite_json(d.owner_id)),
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
           - extract(epoch from now() - coalesce(d.closed_at, d.created_at)) / 259200.0
           + (case when d.owner_id = any (v_followees) then 1.5 else 0 end) as score
    from drops d
    join profiles o on o.id = d.owner_id
    where d.status = 'made_real'
      and not o.is_test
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
             'drop', to_jsonb(d) || jsonb_build_object('owner', public.profile_lite_json(d.owner_id)),
             'parent_author', (select public.profile_lite_json(pe.author_id) from entries pe where pe.id = e.parent_id)
           ) as item,
           ln(1 + e.likes_count + 2 * e.votes_count + 3 * e.remixes_count + e.comments_count)
           - extract(epoch from now() - e.created_at) / 172800.0
           + (case when d.status in ('live', 'finalists') then 1 else 0 end)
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
             'drop', to_jsonb(d) || jsonb_build_object('owner', public.profile_lite_json(d.owner_id)),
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
           - extract(epoch from now() - l.created_at) / 259200.0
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
      and (v_tab <> 'following' or l.author_id = any (v_followees) or d.owner_id = any (v_followees))
    order by score desc, l.id
    offset v_page
    limit 1
  ) x;

  return jsonb_build_object('page', v_page, 'drops', v_drops, 'moments', v_moments,
                            'entries', v_entries, 'chains', v_chains);
end;
$$;

-- Top creators over the last p_days: votes and remixes their entries drew, plus wins.
-- Aggregated here, never in the browser. Test accounts are left out.
create or replace function public.top_creators(p_days integer default 7, p_limit integer default 5)
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(x.item order by x.score desc, x.author_id), '[]'::jsonb)
  from (
    select e.author_id,
           public.profile_lite_json(e.author_id) || jsonb_build_object(
             'entries', count(*),
             'votes', sum(e.votes_count),
             'remixes', sum(e.remixes_count),
             'wins', (select count(*) from credits c where c.user_id = e.author_id and c.role = 'winner')
           ) as item,
           sum(e.votes_count) + 3 * sum(e.remixes_count) + 0.5 * sum(e.likes_count) as score
    from entries e
    join profiles a on a.id = e.author_id
    join drops d on d.id = e.drop_id
    where e.status = 'published'
      and d.status <> 'draft'
      and not a.is_test
      and e.created_at > now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 365))
    group by e.author_id
    order by score desc, e.author_id
    limit least(greatest(coalesce(p_limit, 5), 1), 20)
  ) x;
$$;

revoke execute on function public.profile_lite_json(uuid) from public;
revoke execute on function public.get_feed(text, integer, integer) from public;
revoke execute on function public.top_creators(integer, integer) from public;
grant execute on function public.profile_lite_json(uuid) to anon, authenticated, service_role;
grant execute on function public.get_feed(text, integer, integer) to anon, authenticated, service_role;
grant execute on function public.top_creators(integer, integer) to anon, authenticated, service_role;
