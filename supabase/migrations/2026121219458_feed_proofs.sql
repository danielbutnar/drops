-- Slice 8 (PRODUCT_MODEL v2, change 11 and section 6.2): For you and Open now never list a plain
-- ENDED Drop (only open ones and the final vote; ended work comes back as MADE REAL proofs), and a
-- page carries two MADE REAL proofs instead of one, so about 1 card in 4 is a proof. Open now lists its
-- Drops ending soonest first (§ Home row). Following keeps every state of the people you follow.
-- Same signature and grants as 2026121215158_feed_open_first.sql.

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

  select coalesce(jsonb_agg(x.item order by x.open_now desc, x.ends, x.score desc, x.id), '[]'::jsonb) into v_drops
  from (
    select d.id, s.open_now,
           -- Open now: ending soonest first (the final vote's end while it runs); other tabs rank by score.
           (case when v_tab = 'live'
                 then coalesce(case when d.status = 'finalists' then d.final_closes_at end, d.closes_at, 'infinity'::timestamptz)
            end) as ends,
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
      and (v_tab = 'following' or s.open_now)
      and (v_tab <> 'following' or d.owner_id = any (v_followees))
    order by s.open_now desc, ends, score desc, d.id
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
    offset v_page * 2
    limit 2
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
