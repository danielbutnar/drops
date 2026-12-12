-- Slice 10 (N-10, ops/LOAD_REPORT.md §5): open_drop notifies every follower in one INSERT … SELECT,
-- but notifications_broadcast was a FOR EACH ROW trigger: per follower one plpgsql call, one
-- realtime.send (SET LOCAL + insert) and one EXCEPTION subtransaction (~0.5–0.75 ms each, and the
-- subxid cache overflows past 64). At 30k followers that passes the 8 s statement_timeout.
-- Now one FOR EACH STATEMENT trigger with a transition table queues every broadcast in a single
-- insert into realtime.messages, inside one exception block: same rows, same topic
-- (user:<user_id>), event, payload and privacy as realtime.send wrote, so clients don't change.
-- The realtime schema exists on Supabase; on a plain Postgres the insert fails inside the
-- exception block and is ignored, as before.

create or replace function app_private.broadcast_notifications()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  begin
    insert into realtime.messages (id, payload, event, topic, private, extension)
    select gen_random_uuid(),
           jsonb_build_object(
             'id', n.id, 'kind', n.kind, 'actor_id', n.actor_id, 'drop_id', n.drop_id,
             'entry_id', n.entry_id, 'data', n.data, 'created_at', n.created_at),
           'notification',
           'user:' || n.user_id::text,
           true,
           'broadcast'
    from new_rows n;
  exception when others then
    -- A notification must never fail the write that caused it.
    null;
  end;
  return null;
end;
$$;

revoke execute on function app_private.broadcast_notifications() from public;

drop trigger if exists notifications_broadcast on public.notifications;
create trigger notifications_broadcast
  after insert on public.notifications
  referencing new table as new_rows
  for each statement execute function app_private.broadcast_notifications();
