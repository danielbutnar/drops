-- ai_reserve: moderation is what lets anyone publish (entries and comments never publish
-- unchecked; without a verdict they are held). So the other features (spark, draft, verdict)
-- may no longer spend the whole budget: they stop $5 short of the event cap and $5 short of the
-- day cap, and that last $5 of each is kept for moderation (several thousand Haiku checks).
-- Same caps and same answers otherwise ('event_cap' / 'day_cap' read as "resting").
-- Same function as 2026121219057_moderation_fail_closed.sql otherwise.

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
  c_moderation_day constant integer := 150;
  -- Kept for moderation only: the other features stop this much short of the caps.
  c_moderation_event constant numeric := 5;
  c_moderation_today constant numeric := 5;
  v_day_start timestamptz :=
    date_trunc('day', now() at time zone 'Europe/Bucharest') at time zone 'Europe/Bucharest';
  v_is_guest boolean;
  v_total numeric;
  v_today numeric;
  v_user_day integer;
  v_moderation_day integer;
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
  if p_feature <> 'moderation' then
    if v_total + p_reserve_usd > c_event_cap - c_moderation_event then
      return jsonb_build_object('ok', false, 'reason', 'event_cap');
    end if;
    if v_today + p_reserve_usd > c_day_cap - c_moderation_today then
      return jsonb_build_object('ok', false, 'reason', 'day_cap');
    end if;
  end if;

  select
    count(*) filter (where created_at >= v_day_start and feature <> 'moderation'),
    count(*) filter (where created_at >= v_day_start and feature = 'moderation'),
    count(*) filter (where created_at >= now() - interval '1 minute')
  into v_user_day, v_moderation_day, v_user_minute
  from ai_calls
  where user_id = p_user_id and created_at >= least(v_day_start, now() - interval '1 minute');

  if v_user_minute >= c_user_minute then
    return jsonb_build_object('ok', false, 'reason', 'user_minute');
  end if;
  if p_feature = 'moderation' then
    if v_moderation_day >= c_moderation_day then
      return jsonb_build_object('ok', false, 'reason', 'user_day');
    end if;
  elsif v_user_day >= (case when coalesce(v_is_guest, false) then c_guest_day else c_user_day end) then
    return jsonb_build_object('ok', false, 'reason', 'user_day');
  end if;

  insert into ai_calls (user_id, feature, model, status, reserved_usd)
  values (p_user_id, p_feature, p_model, 'reserved', p_reserve_usd)
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

revoke execute on function public.ai_reserve(uuid, text, text, numeric) from public, anon, authenticated;
grant execute on function public.ai_reserve(uuid, text, text, numeric) to service_role;
