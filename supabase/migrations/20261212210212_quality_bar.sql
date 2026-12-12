-- Slice 12: the quality bar (drops.config.quality_bar = 'open' | 'checked' | 'curated').
-- create_entry as in 20261212100100_rpc_v1.sql, plus one rule: on a 'curated' Drop every entry
-- but the owner's own is stored as pending with moderation {"held_by":"owner_review"}; the owner
-- approves it in the Run panel (hide_entry(..., false)), as for any held entry. 'checked' is
-- enforced in the app before this call (the type's own rules); 'open' changes nothing.

create or replace function public.create_entry(
  p_drop_id uuid,
  p_payload jsonb,
  p_caption text default null,
  p_parent_id uuid default null,
  p_terms_accepted boolean default false,
  p_ai_assisted boolean default false
)
returns public.entries
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_drop drops%rowtype;
  v_parent entries%rowtype;
  v_entry entries%rowtype;
  v_id uuid := gen_random_uuid();
  v_caption text := nullif(btrim(coalesce(p_caption, '')), '');
  v_max integer;
  v_mine integer;
  v_status text;
  v_is_remix boolean := p_parent_id is not null;
  v_review boolean := false;
begin
  if not coalesce(p_terms_accepted, false) then
    raise exception 'terms_required';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or pg_column_size(p_payload) > 16384
     or char_length(coalesce(v_caption, '')) > 280 then
    raise exception 'invalid_input';
  end if;

  select * into v_drop from drops where id = p_drop_id;
  if not found then raise exception 'not_found'; end if;
  if v_drop.status <> 'live' or v_drop.phase <> 'open'
     or (v_drop.closes_at is not null and v_drop.closes_at <= now()) then
    raise exception 'drop_not_live';
  end if;
  if v_drop.entries_lock_at is not null and v_drop.entries_lock_at <= now() then
    raise exception 'entries_locked';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_drop_id::text, 0));

  v_max := app_private.rule_int(v_drop.rules, 'max_entries_per_user', 3);
  select count(*) into v_mine from entries
    where drop_id = p_drop_id and author_id = v_uid and status <> 'hidden';
  if v_mine >= v_max then
    raise exception 'entry_limit_reached';
  end if;

  if v_is_remix then
    if v_drop.rules ->> 'remix_allowed' = 'false' then
      raise exception 'remix_not_allowed';
    end if;
    select * into v_parent from entries
      where id = p_parent_id and drop_id = p_drop_id and status = 'published';
    if not found then raise exception 'not_found'; end if;
    -- A remix must change something (types add stricter checks in their own feedback).
    if v_parent.payload = p_payload then raise exception 'remix_identical'; end if;
  end if;

  v_status := app_private.moderation_status(coalesce(v_caption, '') || ' ' || p_payload::text);
  -- Quality bar "curated" (slice 12): the owner approves each entry before anyone else sees it.
  if v_status = 'published' and coalesce(v_drop.config ->> 'quality_bar', 'open') = 'curated'
     and v_uid <> v_drop.owner_id then
    v_status := 'pending';
    v_review := true;
  end if;

  insert into entries (id, drop_id, author_id, parent_id, root_id, generation, payload, caption,
                       ai_assisted, status, moderation)
  values (
    v_id, p_drop_id, v_uid, p_parent_id,
    case when v_is_remix then coalesce(v_parent.root_id, v_parent.id) else v_id end,
    case when v_is_remix then v_parent.generation + 1 else 0 end,
    p_payload, v_caption, coalesce(p_ai_assisted, false), v_status,
    case when v_review then jsonb_build_object('held_by', 'owner_review', 'at', now())
         when v_status = 'pending' then jsonb_build_object('held_by', 'blocklist', 'at', now()) end
  )
  returning * into v_entry;

  -- Held entries count once moderation publishes them (recount_counters).
  if v_status = 'published' then
    if v_is_remix then
      update entries set remixes_count = remixes_count + 1 where id = p_parent_id;
    end if;
    update drops
      set entries_count = entries_count + 1,
          remixes_count = remixes_count + (case when v_is_remix then 1 else 0 end)
      where id = p_drop_id;
    perform app_private.touch_participant(
      p_drop_id, v_uid, case when v_is_remix then 'remixed' else 'entered' end);
    if v_is_remix then
      -- A remixer has also entered.
      update drop_participants set entered = true where drop_id = p_drop_id and user_id = v_uid;
    end if;
    update drop_tallies
      set entries_count = entries_count + 1,
          entry_votes = entry_votes || jsonb_build_object(v_id::text, 0),
          version = version + 1, updated_at = now()
      where drop_id = p_drop_id;

    if v_is_remix then
      perform app_private.notify(v_parent.author_id, 'remix', v_uid, p_drop_id, v_id,
        jsonb_build_object('parent_entry_id', p_parent_id, 'drop_title', v_drop.title));
    end if;
    perform app_private.broadcast_tally(p_drop_id, false);
  end if;

  return v_entry;
end;
$$;

