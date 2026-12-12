-- Slice 8 (UX audit #14): @mentions in comments notify the people mentioned.
-- Additive: add_comment keeps its signature and behaviour, and only gains the mention step.
-- Up to 5 distinct handles per comment; never the author, never the person already notified
-- about the comment, never someone who blocked the author. Held comments notify nobody.

create or replace function app_private.notify_mentions(
  p_body text, p_actor_id uuid, p_skip uuid, p_drop_id uuid, p_entry_id uuid, p_data jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_target uuid;
begin
  for v_target in
    select p.id
      from (
        select distinct lower(rtrim(m[2], '.-')) as handle
          from regexp_matches(coalesce(p_body, ''), '(^|[^[:alnum:]_])@([[:alnum:]_.-]{2,40})', 'g') as m
        limit 5
      ) h
      join profiles p on p.handle = h.handle
     where p.id <> p_actor_id
       and (p_skip is null or p.id <> p_skip)
       and not exists (select 1 from blocks b where b.blocker_id = p.id and b.blocked_id = p_actor_id)
  loop
    perform app_private.notify(v_target, 'mention', p_actor_id, p_drop_id, p_entry_id, p_data);
  end loop;
end;
$$;

revoke all on function app_private.notify_mentions(text, uuid, uuid, uuid, uuid, jsonb) from public;

create or replace function public.add_comment(p_target_kind text, p_target_id uuid, p_body text)
returns comments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_body text := btrim(coalesce(p_body, ''));
  v_owner uuid;
  v_drop_id uuid;
  v_entry_id uuid;
  v_status text;
  v_comment comments%rowtype;
  v_data jsonb;
begin
  if v_body = '' or char_length(v_body) > 500 then
    raise exception 'invalid_input';
  end if;

  if p_target_kind = 'entry' then
    select author_id, drop_id, id into v_owner, v_drop_id, v_entry_id
      from entries where id = p_target_id and status = 'published';
  elsif p_target_kind = 'drop' then
    select owner_id, id into v_owner, v_drop_id
      from drops where id = p_target_id and status <> 'draft';
  else
    raise exception 'invalid_input';
  end if;
  if v_owner is null then raise exception 'not_found'; end if;

  v_status := app_private.moderation_status(v_body);

  insert into comments (target_kind, target_id, author_id, body, status)
  values (p_target_kind, p_target_id, v_uid, v_body, v_status)
  returning * into v_comment;

  if v_status = 'published' then
    if p_target_kind = 'entry' then
      update entries set comments_count = comments_count + 1 where id = p_target_id;
    else
      update drops set comments_count = comments_count + 1 where id = p_target_id;
    end if;
    v_data := jsonb_build_object('comment_id', v_comment.id, 'target_kind', p_target_kind,
                                 'excerpt', left(v_body, 120));
    perform app_private.notify(v_owner, 'comment', v_uid, v_drop_id, v_entry_id, v_data);
    perform app_private.notify_mentions(v_body, v_uid, v_owner, v_drop_id, v_entry_id, v_data);
  end if;

  return v_comment;
end;
$$;

grant execute on function public.add_comment(text, uuid, text) to authenticated, service_role;
