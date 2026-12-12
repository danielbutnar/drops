-- Realtime v1.
-- * Tallies: app_private.broadcast_tally() sends one coalesced `tally` event per Drop on the
--   public topic `drop:<id>` (see 20261212100100_rpc_v1.sql). Nothing to configure here.
-- * Notifications: every new row is broadcast as event `notification` on the PRIVATE topic
--   `user:<user_id>`; the policy below lets a signed-in user receive only their own topic.
-- The realtime schema exists on Supabase; the guards keep this file valid on a plain Postgres
-- (scripts/test-db.mjs).

create or replace function app_private.broadcast_notification()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  begin
    perform realtime.send(
      jsonb_build_object(
        'id', new.id, 'kind', new.kind, 'actor_id', new.actor_id, 'drop_id', new.drop_id,
        'entry_id', new.entry_id, 'data', new.data, 'created_at', new.created_at),
      'notification',
      'user:' || new.user_id::text,
      true);
  exception when others then
    -- A notification must never fail the write that caused it.
    null;
  end;
  return new;
end;
$$;

revoke execute on function app_private.broadcast_notification() from public;

create trigger notifications_broadcast
  after insert on public.notifications
  for each row execute function app_private.broadcast_notification();

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'realtime')
     and exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'realtime' and c.relname = 'messages') then
    execute 'drop policy if exists drops_user_topic_read on realtime.messages';
    execute $policy$
      create policy drops_user_topic_read on realtime.messages
        for select to authenticated
        using (realtime.topic() = 'user:' || (select auth.uid())::text)
    $policy$;
  end if;
end;
$$;
