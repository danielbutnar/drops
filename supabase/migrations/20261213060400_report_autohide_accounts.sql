-- Auto-hide on reports (2026121219187_report_autohide.sql), two changes:
-- * only reports from accounts count towards the 3 that hold an entry or comment: a guest
--   account takes one tap to make, so three of them could pull any entry off a live vote.
--   Guests' reports are still recorded for review, as before.
-- * an entry its Drop's owner approved or restored (hide_entry(..., false)), and not edited
--   since, is not held again by reports: the owner's review stands, and the owner can still
--   hide it.
-- Same function as 2026121219187_report_autohide.sql otherwise; the trigger is unchanged.

create or replace function app_private.reports_auto_hide()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c_threshold constant integer := 3;
  v_count integer;
  v_entry entries%rowtype;
  v_comment comments%rowtype;
begin
  if new.target_kind = 'entry' then
    select * into v_entry from entries where id = new.target_id for update;
    if not found or v_entry.status <> 'published' then return null; end if;
    -- The owner approved or restored it (hide_entry(false)) and it was not edited since: their
    -- review stands.
    if (v_entry.moderation ->> 'hidden_by_owner') = 'false'
       and ((v_entry.moderation ->> 'edited_at') is null
            or (v_entry.moderation ->> 'edited_at')::timestamptz <= (v_entry.moderation ->> 'at')::timestamptz) then
      return null;
    end if;
    if exists (select 1 from drops d where d.id = v_entry.drop_id
                 and (d.winner_entry_id = v_entry.id or v_entry.id = any (d.final_shortlist)))
       or exists (select 1 from credits c where c.entry_id = v_entry.id) then
      return null;
    end if;
    select count(distinct r.reporter_id) into v_count from reports r
      join profiles p on p.id = r.reporter_id and not p.is_guest
      where r.target_kind = 'entry' and r.target_id = v_entry.id and r.reporter_id <> v_entry.author_id;
    if v_count >= c_threshold then
      update entries
        set status = 'pending',
            moderation = coalesce(moderation, '{}'::jsonb)
                         || jsonb_build_object('held_by', 'reports', 'reports', v_count, 'at', now())
        where id = v_entry.id;
      perform app_private.recount_drop(v_entry.drop_id);
      perform app_private.broadcast_tally(v_entry.drop_id, false);
    end if;
  elsif new.target_kind = 'comment' then
    select * into v_comment from comments where id = new.target_id for update;
    if not found or v_comment.status <> 'published' then return null; end if;
    select count(distinct r.reporter_id) into v_count from reports r
      join profiles p on p.id = r.reporter_id and not p.is_guest
      where r.target_kind = 'comment' and r.target_id = v_comment.id and r.reporter_id <> v_comment.author_id;
    if v_count >= c_threshold then
      update comments set status = 'pending' where id = v_comment.id;
      if v_comment.target_kind = 'entry' then
        update entries set comments_count = greatest(comments_count - 1, 0) where id = v_comment.target_id;
      else
        update drops set comments_count = greatest(comments_count - 1, 0) where id = v_comment.target_id;
      end if;
    end if;
  end if;
  return null;
end;
$$;

revoke all on function app_private.reports_auto_hide() from public, anon, authenticated;
