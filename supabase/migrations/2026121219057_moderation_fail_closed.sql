-- Slice 7 (moderation fails closed): entries and comments never publish unchecked.
-- 1. ai_reserve: moderation is what lets a fan publish, so it no longer counts against the
--    per-user daily AI allowance meant for Spark and drafts (10 a day for guests would have
--    blocked a guest's 11th post of the day). It has its own daily allowance (150 checks per
--    person); the per-minute cap (6, shared) and the event and day budgets are unchanged.
-- 2. moderation_source: a hold recorded because the model could not answer is
--    held_by "ai_unavailable".
-- 3. resolve_ai_recheck: the server's re-check of such an entry publishes it or sends it to
--    human review with the model's category. Service role only.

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

create or replace function app_private.moderation_source(p_text text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with t as (
    select lower(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g')) as v
  )
  select coalesce(
    (select jsonb_build_object('held_by', 'blocklist')
       from blocked_terms b, t
      where position(b.term in t.v) > 0
      limit 1),
    (select case when f.category = 'ai_unavailable'
                 then jsonb_build_object('held_by', 'ai_unavailable')
                 else jsonb_build_object('held_by', 'ai_precheck', 'category', f.category) end
       from moderation_flags f, t
      where f.user_id = auth.uid()
        and f.expires_at > now()
        and (position(f.text_norm in t.v) > 0 or position(f.text_json in t.v) > 0)
      order by (f.category = 'ai_unavailable'), f.created_at desc
      limit 1)
  );
$$;

revoke execute on function app_private.moderation_source(text) from public, anon, authenticated;

create or replace function public.resolve_ai_recheck(p_entry_id uuid, p_category text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_entry entries%rowtype;
begin
  select * into v_entry from entries where id = p_entry_id for update;
  if not found or v_entry.status <> 'pending' or (v_entry.moderation ->> 'held_by') is distinct from 'ai_unavailable' then
    return 'skipped';
  end if;
  -- The blocklist still applies, whatever the model said.
  if app_private.moderation_source(coalesce(v_entry.caption, '') || ' ' || v_entry.payload::text) ->> 'held_by' = 'blocklist' then
    p_category := coalesce(p_category, 'blocklist');
  end if;
  if p_category is null then
    update entries
      set status = 'published',
          moderation = moderation || jsonb_build_object('rechecked_at', now(), 'released_by', 'ai_recheck')
      where id = p_entry_id;
    perform app_private.recount_drop(v_entry.drop_id);
    perform app_private.broadcast_tally(v_entry.drop_id, false);
    return 'published';
  end if;
  update entries
    set moderation = moderation || jsonb_build_object('held_by', 'ai_precheck', 'category', p_category, 'rechecked_at', now())
    where id = p_entry_id;
  return 'held';
end;
$$;

revoke execute on function public.resolve_ai_recheck(uuid, text) from public, anon, authenticated;
grant execute on function public.resolve_ai_recheck(uuid, text) to service_role;
