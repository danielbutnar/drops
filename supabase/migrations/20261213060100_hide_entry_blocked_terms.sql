-- hide_entry(p_hidden => false) is how a Drop's owner approves a held entry (the Run panel's
-- held queue). The owner stays the reviewer for every hold, except one: text that contains a
-- blocked term. blocked_terms is the short list chosen to have no false positives
-- (2026121212004_ai_guard.sql), so no review can publish it; the author can edit the entry.
-- Same function as 20261212100100_rpc_v1.sql otherwise.

create or replace function public.hide_entry(p_entry_id uuid, p_hidden boolean default true)
returns public.entries
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_entry entries%rowtype;
  v_drop drops%rowtype;
begin
  select * into v_entry from entries where id = p_entry_id;
  if not found then raise exception 'not_found'; end if;
  select * into v_drop from drops where id = v_entry.drop_id for update;
  if v_drop.owner_id <> v_uid then raise exception 'not_owner'; end if;
  if v_drop.winner_entry_id = p_entry_id then raise exception 'invalid_state'; end if;
  if not coalesce(p_hidden, true) and exists (
    select 1 from blocked_terms b
     where position(b.term in lower(regexp_replace(
             coalesce(v_entry.caption, '') || ' ' || v_entry.payload::text, '\s+', ' ', 'g'))) > 0
  ) then
    raise exception 'content_blocked';
  end if;

  update entries
    set status = case when coalesce(p_hidden, true) then 'hidden' else 'published' end,
        moderation = coalesce(moderation, '{}'::jsonb)
                     || jsonb_build_object('hidden_by_owner', coalesce(p_hidden, true), 'at', now())
    where id = p_entry_id
    returning * into v_entry;

  perform app_private.recount_drop(v_drop.id);
  perform app_private.broadcast_tally(v_drop.id, true);
  return v_entry;
end;
$$;

revoke all on function public.hide_entry(uuid, boolean) from public, anon;
grant execute on function public.hide_entry(uuid, boolean) to authenticated, service_role;
