-- Slice 7 (trust & safety 1/3): auto-hide on reports, however the report arrives (app or RPC).
-- An entry or comment reported by 3 distinct accounts (the author excluded) goes back to
-- 'pending' for review (moderation.held_by "reports" on entries); its counters are rebuilt.
-- Reversible: review publishes it again. Entries in a result (winner, shortlist, credits) stay.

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
    if exists (select 1 from drops d where d.id = v_entry.drop_id
                 and (d.winner_entry_id = v_entry.id or v_entry.id = any (d.final_shortlist)))
       or exists (select 1 from credits c where c.entry_id = v_entry.id) then
      return null;
    end if;
    select count(distinct r.reporter_id) into v_count from reports r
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

drop trigger if exists reports_auto_hide on public.reports;
create trigger reports_auto_hide after insert or update on public.reports
  for each row execute function app_private.reports_auto_hide();
