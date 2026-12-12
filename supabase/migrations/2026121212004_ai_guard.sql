-- Slice 4 (AI): the spend guard, the moderation cache and AI holds, and the blocklist fallback.
-- Additive: new columns on ai_calls, new tables, new functions; moderation_status keeps its
-- signature and only gains one more reason to hold.

-- ---------------------------------------------------------------------------------------------
-- ai_calls: model, cost and the reservation state
--   status 'reserved' = slot taken, call in flight (counts at reserved_usd, the worst case);
--   'done' / 'failed' = finished (counts at cost_usd, computed in src/ai/pricing.ts).
-- ---------------------------------------------------------------------------------------------
alter table public.ai_calls
  add column if not exists model text,
  add column if not exists status text not null default 'done',
  add column if not exists reserved_usd numeric(12, 6) not null default 0,
  add column if not exists cost_usd numeric(12, 6) not null default 0,
  add column if not exists latency_ms integer,
  add column if not exists finished_at timestamptz;

alter table public.ai_calls drop constraint if exists ai_calls_status_check;
alter table public.ai_calls
  add constraint ai_calls_status_check check (status in ('reserved', 'done', 'failed'));

-- ---------------------------------------------------------------------------------------------
-- ai_reserve: the only way to start a Claude call. Sums the spend and takes a slot atomically
-- (one advisory lock serialises reservations, so concurrent calls cannot overshoot a cap).
-- Caps (docs/ARCHITECTURE.md "AI spend guard"): whole event $60, per calendar day
-- (Europe/Bucharest) $20, per user 30 calls/day and 6 calls/minute, guests 10 calls/day.
-- Returns {"ok": true, "id": <uuid>} or {"ok": false, "reason": <code>}.
-- Security invoker: only the service role (src/ai/client.ts) may execute it.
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
  c_user_day constant integer := 30;
  c_user_minute constant integer := 6;
  c_guest_day constant integer := 10;
  v_day_start timestamptz :=
    date_trunc('day', now() at time zone 'Europe/Bucharest') at time zone 'Europe/Bucharest';
  v_is_guest boolean;
  v_total numeric;
  v_today numeric;
  v_user_day integer;
  v_user_minute integer;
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
    count(*) filter (where created_at >= v_day_start),
    count(*) filter (where created_at >= now() - interval '1 minute')
  into v_user_day, v_user_minute
  from ai_calls
  where user_id = p_user_id and created_at >= least(v_day_start, now() - interval '1 minute');

  if v_user_minute >= c_user_minute then
    return jsonb_build_object('ok', false, 'reason', 'user_minute');
  end if;
  if v_user_day >= (case when coalesce(v_is_guest, false) then c_guest_day else c_user_day end) then
    return jsonb_build_object('ok', false, 'reason', 'user_day');
  end if;

  insert into ai_calls (user_id, feature, model, status, reserved_usd)
  values (p_user_id, p_feature, p_model, 'reserved', p_reserve_usd)
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- Closes a reservation with what the call really used (tokens and cost from the response).
create or replace function public.ai_finish(
  p_id uuid,
  p_tokens_in integer,
  p_tokens_out integer,
  p_cost_usd numeric,
  p_ok boolean,
  p_latency_ms integer default null
)
returns void
language sql
security invoker
set search_path = public, pg_temp
as $$
  update ai_calls
  set tokens_in = greatest(coalesce(p_tokens_in, 0), 0),
      tokens_out = greatest(coalesce(p_tokens_out, 0), 0),
      cost_usd = greatest(coalesce(p_cost_usd, 0), 0),
      status = case when coalesce(p_ok, false) then 'done' else 'failed' end,
      latency_ms = p_latency_ms,
      finished_at = now()
  where id = p_id and status = 'reserved';
$$;

revoke execute on function public.ai_reserve(uuid, text, text, numeric) from public, anon, authenticated;
revoke execute on function public.ai_finish(uuid, integer, integer, numeric, boolean, integer) from public, anon, authenticated;
grant execute on function public.ai_reserve(uuid, text, text, numeric) to service_role;
grant execute on function public.ai_finish(uuid, integer, integer, numeric, boolean, integer) to service_role;

-- ---------------------------------------------------------------------------------------------
-- ai_moderation_cache: identical text → identical verdict, no second call (keyed by a hash of
-- the normalised, redacted text plus the prompt version; never stores the text itself).
-- ---------------------------------------------------------------------------------------------
create table if not exists public.ai_moderation_cache (
  text_hash text primary key,
  verdict text not null check (verdict in ('ok', 'hold')),
  category text,
  model text,
  created_at timestamptz not null default now()
);

revoke all on public.ai_moderation_cache from anon, authenticated;
grant all on public.ai_moderation_cache to service_role;
alter table public.ai_moderation_cache enable row level security;
-- No policies: service role only.

-- ---------------------------------------------------------------------------------------------
-- moderation_flags: the AI check runs just before a publish (POST /api/ai/moderate). When it
-- holds a text, it records the text for that user here; the publishing RPC (create_entry,
-- add_comment, open_drop) then sees it through moderation_status() and holds the row as
-- 'pending'. Short-lived, per user, exact text: no global false positives.
-- text_norm: lower-case, single spaces. text_json: the same, JSON-escaped (entries are matched
-- against payload::text, where quotes and backslashes are escaped).
-- ---------------------------------------------------------------------------------------------
create table if not exists public.moderation_flags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  text_norm text not null check (char_length(text_norm) >= 2),
  text_json text not null check (char_length(text_json) >= 2),
  category text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes'
);

create index if not exists moderation_flags_user_idx
  on public.moderation_flags (user_id, expires_at desc);

revoke all on public.moderation_flags from anon, authenticated;
grant all on public.moderation_flags to service_role;
alter table public.moderation_flags enable row level security;
-- No policies: service role and security definer functions only.

create or replace function app_private.moderation_status(p_text text)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with t as (
    select lower(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g')) as v
  )
  select case
    when exists (
      select 1 from blocked_terms b, t
      where position(b.term in t.v) > 0
    ) then 'pending'
    when exists (
      select 1 from moderation_flags f, t
      where f.user_id = auth.uid()
        and f.expires_at > now()
        and (position(f.text_norm in t.v) > 0 or position(f.text_json in t.v) > 0)
    ) then 'pending'
    else 'published'
  end;
$$;

-- ---------------------------------------------------------------------------------------------
-- blocked_terms: the deterministic fallback when the AI check cannot run (API down, caps hit).
-- Matched as substrings of lower-cased text, so only terms that do not occur inside ordinary
-- Romanian or English words are listed (no "porn": "pornit"; no "curva": "curvature").
-- ---------------------------------------------------------------------------------------------
insert into public.blocked_terms (term) values
  ('nigger'), ('nigga'), ('faggot'), ('kike'), ('tranny'),
  ('kill yourself'), ('kys '),
  ('blowjob'), ('cumshot'), ('pornhub'), ('xvideos'), ('onlyfans.com'),
  ('jidan'), ('bozgor'), ('poponar'), ('muist'),
  ('pizda'), ('pizdă'), ('futu-ți'), ('futu-ti'), ('futui'), ('sugi pula'), ('sugi pulă'),
  ('pula mea'), ('pulă mea'), ('muie '), ('du-te-n pizda'),
  ('omoară-te'), ('omoara-te'), ('sinucide-te')
on conflict (term) do nothing;
