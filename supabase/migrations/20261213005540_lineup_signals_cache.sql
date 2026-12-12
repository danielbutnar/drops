-- Lineup signals behind the same 60-second cache as the insights RPCs (2026121213506): a room of
-- jurors opening one lineup Drop computes its signals at most once a minute. The cache holds only
-- the aggregate JSON lineup_signals already returns (k-anonymous, no voter ids). The key says
-- whether fan cities are in it, so a viewer who may not see cities never gets a cached copy that has them.

alter function public.lineup_signals(uuid) rename to lineup_signals_compute;
revoke all on function public.lineup_signals_compute(uuid) from public, anon, authenticated;

create or replace function public.lineup_signals(p_drop uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_owner uuid;
  v_live boolean;
  v_key text;
  v_out jsonb;
begin
  select owner_id, is_live_real into v_owner, v_live from public.drops
  where id = p_drop and status <> 'draft' and type = 'lineup';
  if v_owner is null then raise exception 'not_found'; end if;
  v_key := 'lineup|' || p_drop::text || case
    when v_owner is not distinct from auth.uid() or (not v_live and public.insights_is_demo_owner(v_owner)) then '|cities' else '' end;
  select payload into v_out from public.insights_cache where key = v_key and computed_at > now() - interval '60 seconds';
  if v_out is not null then return v_out; end if;
  v_out := public.lineup_signals_compute(p_drop);
  insert into public.insights_cache (key, payload, computed_at) values (v_key, v_out, now())
  on conflict (key) do update set payload = excluded.payload, computed_at = excluded.computed_at;
  return v_out;
end $$;

revoke all on function public.lineup_signals(uuid) from public, anon, authenticated;
grant execute on function public.lineup_signals(uuid) to anon, authenticated;
