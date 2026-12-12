-- Slice 7 (moderation fix): entries.moderation.held_by named "blocklist" for every hold, even
-- when the hold came from the AI precheck (a moderation_flags row). The publishing RPCs stamp
-- {"held_by":"blocklist"}; this trigger replaces it with the real source, computed the same way
-- moderation_status() decides: a blocked term first ("blocklist"), else the caller's live AI
-- flag ("ai_precheck", with its category). It reads the stamp, not the RPC bodies, so create_entry
-- and edit_entry stay as their owners wrote them.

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
    (select jsonb_build_object('held_by', 'ai_precheck', 'category', f.category)
       from moderation_flags f, t
      where f.user_id = auth.uid()
        and f.expires_at > now()
        and (position(f.text_norm in t.v) > 0 or position(f.text_json in t.v) > 0)
      order by f.created_at desc
      limit 1)
  );
$$;

revoke execute on function app_private.moderation_source(text) from public, anon, authenticated;

create or replace function app_private.entries_held_by()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_source jsonb;
begin
  -- Only a fresh stamp: an insert, or an edit that stamped a new hold time.
  if new.moderation ->> 'held_by' = 'blocklist'
     and (tg_op = 'INSERT' or (new.moderation ->> 'at') is distinct from (old.moderation ->> 'at')) then
    v_source := app_private.moderation_source(coalesce(new.caption, '') || ' ' || new.payload::text);
    if v_source is not null then
      new.moderation := new.moderation || v_source;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists entries_held_by on public.entries;
create trigger entries_held_by
  before insert or update of moderation on public.entries
  for each row execute function app_private.entries_held_by();
