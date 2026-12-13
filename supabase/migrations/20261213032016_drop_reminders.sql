set statement_timeout = '20s';
set lock_timeout = '5s';

-- "Remind me when it ends": one row per user and Drop. When the Drop closes or is made real, the
-- user gets an in-app notification (inbox) with the result. No email is sent from here.
create table if not exists public.drop_reminders (
  user_id uuid not null references public.profiles (id) on delete cascade,
  drop_id uuid not null references public.drops (id) on delete cascade,
  created_at timestamptz not null default now(),
  notified_at timestamptz,
  primary key (user_id, drop_id)
);
create index if not exists drop_reminders_pending_idx on public.drop_reminders (drop_id) where notified_at is null;

revoke all on public.drop_reminders from anon, authenticated;
grant select, insert, delete on public.drop_reminders to authenticated;
grant all on public.drop_reminders to service_role;
alter table public.drop_reminders enable row level security;

drop policy if exists drop_reminders_select_own on public.drop_reminders;
create policy drop_reminders_select_own on public.drop_reminders for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists drop_reminders_insert_own on public.drop_reminders;
create policy drop_reminders_insert_own on public.drop_reminders for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists drop_reminders_delete_own on public.drop_reminders;
create policy drop_reminders_delete_own on public.drop_reminders for delete to authenticated using (user_id = (select auth.uid()));

create or replace function app_private.notify_drop_reminders() returns trigger
  language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  with due as (
    update drop_reminders set notified_at = now()
    where drop_id = new.id and notified_at is null
    returning user_id
  )
  insert into notifications (user_id, kind, drop_id, data)
  select user_id, 'drop_closing', new.id,
         jsonb_build_object('stage', 'ended', 'title', new.title,
           'result', case when new.status = 'made_real' then 'It was made real.'
                          when new.winner_entry_id is not null then 'A winner was picked.'
                          else 'It has closed.' end)
  from due;
  return new;
end;
$$;

drop trigger if exists drops_notify_reminders on public.drops;
create trigger drops_notify_reminders after update of status on public.drops
  for each row when (new.status in ('closed', 'made_real') and old.status is distinct from new.status)
  execute function app_private.notify_drop_reminders();
