-- Stage: an honest "voted by N people" (ops/quality/demo/BAR.md D6, C2a). participants_count counts
-- everyone who took part (entrants, remixers, voters, phones), from anywhere; the stage and the
-- phones said "in the room" and "voted by" with it. get_room_state now also carries:
--   voters_count        distinct people who voted on this Drop, either round: accounts (their own
--                       votes, or room votes they kept on a profile) + phones not kept on a profile
--   final_voters_count  the same, final round only
-- Read-time only, no new writes. Base: get_room_state as defined in 2026121217200_room_counts.sql
-- (unchanged otherwise). Uses votes_drop_voter_idx and the room_votes drop index.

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
  v_voters integer;
  v_final_voters integer;
begin
  if v_state is null then return null; end if;
  v_room := public.room_tally(p_drop_id);
  select * into v_drop from drops where id = p_drop_id;
  v_open := v_room -> 'open_by_entry';
  select demo_note into v_demo from profiles where id = v_drop.owner_id;
  v_audio := v_drop.config -> 'audio';
  v_vpu := app_private.rule_int(v_drop.rules, 'votes_per_user', 3);
  -- People who voted: accounts (their own votes, or room votes they kept) + phones not kept on a profile.
  select count(*) into v_voters from (
    select voter_id from votes where drop_id = p_drop_id
    union select claimed_by from room_votes where drop_id = p_drop_id and claimed_by is not null) v;
  v_voters := v_voters + (v_room ->> 'devices')::integer;
  select count(*) into v_final_voters from (
    select voter_id from votes where drop_id = p_drop_id and phase = 'final'
    union select claimed_by from room_votes where drop_id = p_drop_id and phase = 'final' and claimed_by is not null) v;
  v_final_voters := v_final_voters + (select count(distinct device_id) from room_votes
                                      where drop_id = p_drop_id and phase = 'final' and claimed_by is null)::integer;
  return v_state || jsonb_build_object(
    'votes_count', (v_state ->> 'votes_count')::integer + (v_room ->> 'open_total')::integer,
    'final_votes_count', (v_state ->> 'final_votes_count')::integer + (v_room ->> 'final_total')::integer,
    'participants_count', (v_state ->> 'participants_count')::integer + (v_room ->> 'devices')::integer,
    'voters_count', v_voters,
    'final_voters_count', v_final_voters,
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
