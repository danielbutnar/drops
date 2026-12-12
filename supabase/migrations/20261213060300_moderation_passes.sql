-- Entries and comments publish only after the AI check (POST /api/ai/moderate) has passed the
-- exact text being published. Until now the check ran in the browser before the publishing RPC,
-- and the RPC itself only applied blocked_terms and the check's holds, so a request made
-- without the browser skipped the check. Now:
-- * moderation_passes: the check's "ok" for one person and one exact text, recorded by the
--   server (service role) and valid for 30 minutes. subject is a SHA-256 of the text as the
--   RPC stores it: entries caption (trimmed) || ' ' || payload::text, comments the trimmed body.
-- * a BEFORE trigger on entries (insert, and edits of payload or caption) and on comments
--   (insert): a row its own author writes as 'published' needs a pass for that text, or the
--   write fails with 'check_unavailable' (the app's "We couldn't check that just now").
--   Rows held as 'pending' (blocked term, AI hold, curated review) need none, and writes
--   without a signed-in author (service role, seeds) are not affected.

create table if not exists public.moderation_passes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('entry', 'comment')),
  subject text not null check (char_length(subject) = 64),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes',
  primary key (user_id, kind, subject)
);

revoke all on public.moderation_passes from anon, authenticated;
grant all on public.moderation_passes to service_role;
alter table public.moderation_passes enable row level security;
-- No policies: the service role and security definer functions only.

create or replace function app_private.entry_subject(p_payload jsonb, p_caption text)
returns text
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select encode(sha256(convert_to(
    coalesce(nullif(btrim(coalesce(p_caption, '')), ''), '') || ' ' || coalesce(p_payload::text, ''), 'UTF8')), 'hex');
$$;

create or replace function app_private.comment_subject(p_body text)
returns text
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select encode(sha256(convert_to(btrim(coalesce(p_body, '')), 'UTF8')), 'hex');
$$;

revoke all on function app_private.entry_subject(jsonb, text) from public, anon, authenticated;
revoke all on function app_private.comment_subject(text) from public, anon, authenticated;
grant execute on function app_private.entry_subject(jsonb, text) to service_role;
grant execute on function app_private.comment_subject(text) to service_role;

-- The server records a pass after the check said "ok" (src/ai/moderate.ts recordPass).
-- Security invoker: only the service role may execute it.
create or replace function public.record_moderation_pass(
  p_user_id uuid,
  p_kind text,
  p_payload jsonb default null,
  p_caption text default null,
  p_body text default null
)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_subject text;
begin
  if p_user_id is null or p_kind is null or p_kind not in ('entry', 'comment')
     or (p_kind = 'entry' and (p_payload is null or jsonb_typeof(p_payload) <> 'object'))
     or (p_kind = 'comment' and p_body is null) then
    raise exception 'invalid_input';
  end if;
  v_subject := case when p_kind = 'entry'
                    then app_private.entry_subject(p_payload, p_caption)
                    else app_private.comment_subject(p_body) end;
  delete from moderation_passes where user_id = p_user_id and expires_at <= now();
  insert into moderation_passes (user_id, kind, subject)
  values (p_user_id, p_kind, v_subject)
  on conflict (user_id, kind, subject)
    do update set created_at = now(), expires_at = now() + interval '30 minutes';
end;
$$;

revoke execute on function public.record_moderation_pass(uuid, text, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.record_moderation_pass(uuid, text, jsonb, text, text) to service_role;

create or replace function app_private.entries_require_pass()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or new.status <> 'published' or new.author_id is distinct from v_uid then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.payload is not distinct from old.payload
     and new.caption is not distinct from old.caption then
    return new;
  end if;
  if not exists (
    select 1 from moderation_passes
     where user_id = v_uid and kind = 'entry' and expires_at > now()
       and subject = app_private.entry_subject(new.payload, new.caption)
  ) then
    raise exception 'check_unavailable';
  end if;
  return new;
end;
$$;

create or replace function app_private.comments_require_pass()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or new.status <> 'published' or new.author_id is distinct from v_uid then
    return new;
  end if;
  if not exists (
    select 1 from moderation_passes
     where user_id = v_uid and kind = 'comment' and expires_at > now()
       and subject = app_private.comment_subject(new.body)
  ) then
    raise exception 'check_unavailable';
  end if;
  return new;
end;
$$;

revoke all on function app_private.entries_require_pass() from public, anon, authenticated;
revoke all on function app_private.comments_require_pass() from public, anon, authenticated;

drop trigger if exists entries_require_pass on public.entries;
create trigger entries_require_pass
  before insert or update of payload, caption on public.entries
  for each row execute function app_private.entries_require_pass();

drop trigger if exists comments_require_pass on public.comments;
create trigger comments_require_pass
  before insert on public.comments
  for each row execute function app_private.comments_require_pass();
