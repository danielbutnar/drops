-- Slice 6: a 60-second result cache in front of the insights RPCs.
-- Signed-out visitors run as `anon` (statement_timeout 3 s) and a room of jurors opens the same
-- few views at once, so each view is computed at most once a minute and served from here.
-- The cache holds only the aggregate JSON the RPCs already return (k-anonymous, no voter ids).
-- Access is still checked on every call (insights_owner) before a cached row is returned.

create table public.insights_cache (
  key text primary key check (char_length(key) <= 300),
  payload jsonb not null,
  computed_at timestamptz not null default now()
);

revoke all on public.insights_cache from anon, authenticated;
grant all on public.insights_cache to service_role;

alter table public.insights_cache enable row level security;
-- No policies: only the security definer functions below read and write it.

alter function public.insights_overview(text, uuid, text, timestamptz) rename to insights_overview_compute;
alter function public.insights_taste_map(text, uuid, text, timestamptz, text) rename to insights_taste_map_compute;
alter function public.insights_cards(text, uuid, text, timestamptz) rename to insights_cards_compute;
revoke all on function public.insights_overview_compute(text, uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.insights_taste_map_compute(text, uuid, text, timestamptz, text) from public, anon, authenticated;
revoke all on function public.insights_cards_compute(text, uuid, text, timestamptz) from public, anon, authenticated;

create or replace function public.insights_cache_key(p_fn text, p_owner text, p_drop uuid, p_type text, p_since timestamptz, p_extra text)
returns text language sql immutable as $$
  select p_fn || '|' || coalesce(lower(btrim(p_owner)), '*') || '|' || coalesce(p_drop::text, '*') || '|' || coalesce(p_type, '*')
         || '|' || coalesce(to_char(date_trunc('minute', p_since at time zone 'UTC'), 'YYYY-MM-DD"T"HH24:MI'), '*')
         || '|' || coalesce(p_extra, '*')
$$;
revoke all on function public.insights_cache_key(text, text, uuid, text, timestamptz, text) from public, anon, authenticated;

create or replace function public.insights_overview(
  p_owner text default null, p_drop uuid default null, p_type text default null, p_since timestamptz default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_key text := public.insights_cache_key('overview', p_owner, p_drop, p_type, p_since, null);
  v_out jsonb;
begin
  perform public.insights_owner(p_owner);
  select payload into v_out from public.insights_cache where key = v_key and computed_at > now() - interval '60 seconds';
  if v_out is not null then return v_out; end if;
  delete from public.insights_cache where computed_at < now() - interval '10 minutes';
  v_out := public.insights_overview_compute(p_owner, p_drop, p_type, date_trunc('minute', p_since));
  insert into public.insights_cache (key, payload, computed_at) values (v_key, v_out, now())
  on conflict (key) do update set payload = excluded.payload, computed_at = excluded.computed_at;
  return v_out;
end $$;

create or replace function public.insights_taste_map(
  p_owner text default null, p_drop uuid default null, p_type text default null,
  p_since timestamptz default null, p_country text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_key text := public.insights_cache_key('map', p_owner, p_drop, p_type, p_since, p_country);
  v_out jsonb;
begin
  perform public.insights_owner(p_owner);
  select payload into v_out from public.insights_cache where key = v_key and computed_at > now() - interval '60 seconds';
  if v_out is not null then return v_out; end if;
  v_out := public.insights_taste_map_compute(p_owner, p_drop, p_type, date_trunc('minute', p_since), p_country);
  insert into public.insights_cache (key, payload, computed_at) values (v_key, v_out, now())
  on conflict (key) do update set payload = excluded.payload, computed_at = excluded.computed_at;
  return v_out;
end $$;

create or replace function public.insights_cards(
  p_owner text default null, p_drop uuid default null, p_type text default null, p_since timestamptz default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_key text := public.insights_cache_key('cards', p_owner, p_drop, p_type, p_since, null);
  v_out jsonb;
begin
  perform public.insights_owner(p_owner);
  select payload into v_out from public.insights_cache where key = v_key and computed_at > now() - interval '60 seconds';
  if v_out is not null then return v_out; end if;
  v_out := public.insights_cards_compute(p_owner, p_drop, p_type, date_trunc('minute', p_since));
  insert into public.insights_cache (key, payload, computed_at) values (v_key, v_out, now())
  on conflict (key) do update set payload = excluded.payload, computed_at = excluded.computed_at;
  return v_out;
end $$;

-- Old rows are useless after a minute; keep the table small.
create index insights_cache_computed_idx on public.insights_cache (computed_at);

grant execute on function public.insights_overview(text, uuid, text, timestamptz) to anon, authenticated;
grant execute on function public.insights_taste_map(text, uuid, text, timestamptz, text) to anon, authenticated;
grant execute on function public.insights_cards(text, uuid, text, timestamptz) to anon, authenticated;
