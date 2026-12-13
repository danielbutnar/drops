-- Staging is shared and was starved tonight: never hold locks for long.
-- (set local: scoped to the migration's own transaction; scripts/db.mjs and supabase db push run each file in one)
set local statement_timeout = '20s';
set local lock_timeout = '5s';

-- ---------------------------------------------------------------------------------------------
-- Slice 13 (QUALITY_BAR Q05 + AI bar D8): posting never fails because of AI use, title answers
-- are cached, and "AI-assisted" is set by the server, not only claimed by the client.
--
-- 1. ai_reserve: moderation (what lets a fan publish) leaves the shared per-minute line and gets
--    its own (30 a minute), so a juror who taps 7 moods and asks for titles can still post at
--    once. For the event the shared line is 10 a minute, and the daily allowance is 20 calls
--    for a guest and 40 for an account (moderation keeps its own 150). The event ($60) and day
--    ($20) budgets are unchanged.
-- 2. ai_titles_cache: "Name the song" ideas, first answer kept per (Drop, mode, the fan's draft)
--    and prompt version, so a second fan or a mode switch gets the real answer instantly and
--    spends no AI call. "New ideas" (ideas to avoid) always asks the model. Service role only.
-- 3. ai_ideas_served: which AI title ideas were shown to whom, on which Drop (titles only).
--    An entry whose title is one of them, posted within 6 hours, is AI-assisted whatever the
--    client says (trigger below). Rows older than a day are deleted on write.
-- ---------------------------------------------------------------------------------------------

create or replace function public.ai_reserve(
  p_user_id uuid,
  p_feature text,
  p_model text,
  p_reserve_usd numeric
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  c_event_cap constant numeric := 60;
  c_day_cap constant numeric := 20;
  c_user_day constant integer := 40;
  c_user_minute constant integer := 10;
  c_guest_day constant integer := 20;
  c_moderation_day constant integer := 150;
  c_moderation_minute constant integer := 30;
  v_day_start timestamptz :=
    date_trunc('day', now() at time zone 'Europe/Bucharest') at time zone 'Europe/Bucharest';
  v_is_guest boolean;
  v_total numeric;
  v_today numeric;
  v_user_day integer;
  v_moderation_day integer;
  v_user_minute integer;
  v_moderation_minute integer;
  v_id uuid;
begin
  if p_user_id is null or coalesce(p_feature, '') = '' or coalesce(p_model, '') = ''
     or p_reserve_usd is null or p_reserve_usd <= 0 or p_reserve_usd > 1 then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;

  select is_guest into v_is_guest from profiles where id = p_user_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_user');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('drops:ai_reserve', 0));

  select
    coalesce(sum(case when status = 'reserved' then reserved_usd else cost_usd end), 0),
    coalesce(sum(case when status = 'reserved' then reserved_usd else cost_usd end)
             filter (where created_at >= v_day_start), 0)
  into v_total, v_today
  from ai_calls;

  if v_total + p_reserve_usd > c_event_cap then
    return jsonb_build_object('ok', false, 'reason', 'event_cap');
  end if;
  if v_today + p_reserve_usd > c_day_cap then
    return jsonb_build_object('ok', false, 'reason', 'day_cap');
  end if;

  select
    count(*) filter (where created_at >= v_day_start and feature <> 'moderation'),
    count(*) filter (where created_at >= v_day_start and feature = 'moderation'),
    count(*) filter (where created_at >= now() - interval '1 minute' and feature <> 'moderation'),
    count(*) filter (where created_at >= now() - interval '1 minute' and feature = 'moderation')
  into v_user_day, v_moderation_day, v_user_minute, v_moderation_minute
  from ai_calls
  where user_id = p_user_id and created_at >= least(v_day_start, now() - interval '1 minute');

  if p_feature = 'moderation' then
    if v_moderation_minute >= c_moderation_minute then
      return jsonb_build_object('ok', false, 'reason', 'user_minute');
    end if;
    if v_moderation_day >= c_moderation_day then
      return jsonb_build_object('ok', false, 'reason', 'user_day');
    end if;
  else
    if v_user_minute >= c_user_minute then
      return jsonb_build_object('ok', false, 'reason', 'user_minute');
    end if;
    if v_user_day >= (case when coalesce(v_is_guest, false) then c_guest_day else c_user_day end) then
      return jsonb_build_object('ok', false, 'reason', 'user_day');
    end if;
  end if;

  insert into ai_calls (user_id, feature, model, status, reserved_usd)
  values (p_user_id, p_feature, p_model, 'reserved', p_reserve_usd)
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

revoke execute on function public.ai_reserve(uuid, text, text, numeric) from public, anon, authenticated;
grant execute on function public.ai_reserve(uuid, text, text, numeric) to service_role;

-- 2. The titles cache --------------------------------------------------------------------------
create table if not exists public.ai_titles_cache (
  key text primary key,
  drop_id uuid not null references public.drops (id) on delete cascade,
  mode text not null check (mode in ('style', 'general')),
  model text not null,
  result jsonb not null check (jsonb_typeof(result) = 'object' and pg_column_size(result) <= 32768),
  created_at timestamptz not null default now()
);

create index if not exists ai_titles_cache_drop_idx on public.ai_titles_cache (drop_id);

revoke all on public.ai_titles_cache from anon, authenticated;
grant all on public.ai_titles_cache to service_role;
alter table public.ai_titles_cache enable row level security;
-- No policies: service role only.

-- 3. Ideas served, and the server's AI-assisted ---------------------------------------------------
create or replace function app_private.title_key(p_title text)
returns text
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select lower(btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g')));
$$;

create table if not exists public.ai_ideas_served (
  user_id uuid not null references public.profiles (id) on delete cascade,
  drop_id uuid not null references public.drops (id) on delete cascade,
  title_key text not null check (char_length(title_key) between 1 and 120),
  created_at timestamptz not null default now(),
  primary key (user_id, drop_id, title_key)
);

-- The trigger's lookup is the primary key (user_id, drop_id, title_key): one index probe per
-- titled entry. (user_id, created_at) serves "this fan's recent ideas"; created_at the clean-up.
create index if not exists ai_ideas_served_user_created_idx on public.ai_ideas_served (user_id, created_at);
create index if not exists ai_ideas_served_created_idx on public.ai_ideas_served (created_at);

revoke all on public.ai_ideas_served from anon, authenticated;
grant all on public.ai_ideas_served to service_role;
alter table public.ai_ideas_served enable row level security;
-- No policies: service role only (written by POST /api/ai/titles, read by the trigger below).

create or replace function app_private.entries_ai_assisted()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.ai_assisted then
    return new;
  end if;
  if exists (
    select 1 from ai_ideas_served s
     where s.user_id = new.author_id
       and s.drop_id = new.drop_id
       and s.title_key = app_private.title_key(new.payload ->> 'title')
       and s.created_at > now() - interval '6 hours'
  ) then
    new.ai_assisted := true;
  end if;
  return new;
end;
$$;

revoke execute on function app_private.entries_ai_assisted() from public, anon, authenticated;

drop trigger if exists entries_ai_assisted on public.entries;
create trigger entries_ai_assisted
  before insert or update of payload on public.entries
  for each row
  when (new.payload ? 'title')
  execute function app_private.entries_ai_assisted();
