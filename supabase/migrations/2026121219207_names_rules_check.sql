-- Slice 7 (trust & safety 3/3): names and Drop text.
-- Handles: checked against blocked_terms with separators and digit look-alikes normalised
-- ("sugi_pula", "pul4_mea"); raised as 'handle_blocked'. Display names: the plain blocklist,
-- raised as 'content_blocked'. (The sign-up routes add the AI check: src/ai/moderate.ts.)
-- Drop text: going live, or changing rules/config while live, checks the rules and the type
-- config (allowed, credit, rewards, prompts) against the blocklist, not only title and brief.
-- Raised as 'content_blocked'.

create or replace function app_private.handle_blocked(p_handle text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with h as (
    select ' ' || regexp_replace(lower(coalesce(p_handle, '')), '[_.\-]+', ' ', 'g') || ' ' as spaced,
           regexp_replace(translate(lower(coalesce(p_handle, '')), '013457@$', 'oieastas'), '[^a-z]+', '', 'g') as squashed
  ), t as (
    select b.term, regexp_replace(translate(lower(b.term), 'ăâîșşțţ', 'aaisstt'), '[^a-z]+', '', 'g') as squashed
    from blocked_terms b
  )
  select exists (
    select 1 from t, h
    where position(t.term in h.spaced) > 0
       or (char_length(t.squashed) >= 5 and position(t.squashed in h.squashed) > 0)
  );
$$;

revoke execute on function app_private.handle_blocked(text) from public, anon, authenticated;

create or replace function app_private.profiles_name_check()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if (tg_op = 'INSERT' or new.handle is distinct from old.handle) and app_private.handle_blocked(new.handle) then
    raise exception 'handle_blocked';
  end if;
  if (tg_op = 'INSERT' or new.display_name is distinct from old.display_name)
     and exists (select 1 from blocked_terms b
                 where position(b.term in ' ' || lower(regexp_replace(coalesce(new.display_name, ''), '\s+', ' ', 'g')) || ' ') > 0) then
    raise exception 'content_blocked';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_name_check on public.profiles;
create trigger profiles_name_check before insert or update of handle, display_name on public.profiles
  for each row execute function app_private.profiles_name_check();

create or replace function app_private.drops_text_check()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'draft' then
    return new;
  end if;
  if tg_op = 'INSERT' or old.status = 'draft'
     or new.rules is distinct from old.rules or new.config is distinct from old.config then
    if exists (select 1 from blocked_terms b
               where position(b.term in lower(regexp_replace(coalesce(new.rules::text, '') || ' ' || coalesce(new.config::text, ''), '\s+', ' ', 'g'))) > 0) then
      raise exception 'content_blocked';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists drops_text_check on public.drops;
create trigger drops_text_check before insert or update of status, rules, config on public.drops
  for each row execute function app_private.drops_text_check();
