-- Slice 7 (trust & safety 2/3): posting rate per person, however the post arrives (app or RPC).
-- Entries 4 a minute and 30 an hour; comments 6 a minute and 60 an hour. Raised as
-- 'posting_fast' (the app says "You're posting fast. Try again in a minute."). Only for a
-- signed-in author posting as themself: seeds and service jobs are exempt.

create or replace function app_private.content_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_minute integer;
  v_hour integer;
begin
  if v_uid is null or v_uid <> new.author_id then
    return new;
  end if;
  if tg_table_name = 'entries' then
    select count(*) filter (where created_at > now() - interval '1 minute'), count(*)
      into v_minute, v_hour
      from entries where author_id = v_uid and created_at > now() - interval '1 hour';
    if v_minute >= 4 or v_hour >= 30 then raise exception 'posting_fast'; end if;
  else
    select count(*) filter (where created_at > now() - interval '1 minute'), count(*)
      into v_minute, v_hour
      from comments where author_id = v_uid and created_at > now() - interval '1 hour';
    if v_minute >= 6 or v_hour >= 60 then raise exception 'posting_fast'; end if;
  end if;
  return new;
end;
$$;

drop trigger if exists entries_rate_limit on public.entries;
create trigger entries_rate_limit before insert on public.entries
  for each row execute function app_private.content_rate_limit();
drop trigger if exists comments_rate_limit on public.comments;
create trigger comments_rate_limit before insert on public.comments
  for each row execute function app_private.content_rate_limit();
