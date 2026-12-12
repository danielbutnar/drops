-- Stage-live-clip: one number everywhere. Lists (feed, Discover, profiles, entry pages) read the
-- account counters on drops/entries; room phones vote without an account (room_votes), so the
-- client adds this small map to what it shows. Read-time only: no per-vote write.
-- drops:   { drop_id: { open, final, devices } }  (devices = phones not kept on a profile)
-- entries: { entry_id: open votes }               (open round only, public like entries.votes_count)
-- Only Drops with room votes appear; served by /api/room/totals with a 3 s CDN cache.
create or replace function public.room_totals()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'drops', coalesce((
      select jsonb_object_agg(t.drop_id::text, jsonb_build_object('open', t.o, 'final', t.f, 'devices', t.dv))
      from (select drop_id,
                   count(*) filter (where phase = 'open')::integer as o,
                   count(*) filter (where phase = 'final')::integer as f,
                   count(distinct device_id) filter (where claimed_by is null)::integer as dv
            from public.room_votes group by drop_id) t), '{}'::jsonb),
    'entries', coalesce((
      select jsonb_object_agg(t.entry_id::text, t.n)
      from (select entry_id, count(*)::integer as n from public.room_votes where phase = 'open' group by entry_id) t), '{}'::jsonb));
$$;
revoke all on function public.room_totals() from public, anon, authenticated;
grant execute on function public.room_totals() to service_role;
