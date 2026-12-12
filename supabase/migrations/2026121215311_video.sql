-- Slice 11: video (PRODUCT_MODEL §6). A Drop can be posted as a short vertical video, like a
-- Reel announcing the challenge: drops.cover = { kind: 'video', video_path, poster_path,
-- duration_s, start_s, sound } next to the art params the cover already holds.
--
-- Every video is checked before anyone else sees it: three frames go to Haiku vision
-- (POST /api/video/check). video_checks keeps the verdict; a trigger on drops writes
-- cover.cleared from it, so no client can mark its own video as cleared. Until cleared, the
-- owner sees the video ("only you see it for now") and everyone else sees the art cover.
--
-- Additive only: two public buckets, one table, two functions, one trigger, one owner RPC.

-- ---------------------------------------------------------------------------------------------
-- Buckets. Public reads (the feed streams them); no insert policy: uploads only through signed
-- upload URLs that POST /api/video/upload creates with the secret key, for the caller's folder.
-- ---------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('drop-video', 'drop-video', true, 52428800, array['video/mp4', 'video/webm', 'video/quicktime', 'image/jpeg']),
  ('ugc-video', 'ugc-video', true, 26214400, array['video/mp4', 'video/webm', 'video/quicktime', 'image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------------------------
-- video_checks: one row per uploaded video, written only by the server (service role).
-- path is the object key inside its bucket: drop-video '<user>/<uuid>.<ext>',
-- ugc-video '<drop>/<user>/<uuid>.<ext>'.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.video_checks (
  bucket text not null check (bucket in ('drop-video', 'ugc-video')),
  path text not null check (char_length(path) between 10 and 300),
  user_id uuid not null references public.profiles (id) on delete cascade,
  poster_path text,
  status text not null default 'unchecked' check (status in ('unchecked', 'ok', 'hold')),
  category text,
  source text,
  created_at timestamptz not null default now(),
  checked_at timestamptz,
  primary key (bucket, path)
);

create index if not exists video_checks_user_idx on public.video_checks (user_id, created_at desc);

revoke all on public.video_checks from anon, authenticated;
grant select on public.video_checks to authenticated;
grant all on public.video_checks to service_role;
alter table public.video_checks enable row level security;

drop policy if exists video_checks_select_own on public.video_checks;
create policy video_checks_select_own on public.video_checks
  for select to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- drops.cover guard: a video cover must point at the owner's own folder; cover.cleared is
-- always recomputed from video_checks (never taken from the client).
-- ---------------------------------------------------------------------------------------------
create or replace function app_private.drop_cover_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_path text;
  v_poster text;
  v_ok boolean;
begin
  if new.cover is null or jsonb_typeof(new.cover) <> 'object' then
    return new;
  end if;
  if coalesce(new.cover ->> 'kind', '') <> 'video' then
    if new.cover ? 'cleared' then
      new.cover := new.cover - 'cleared';
    end if;
    return new;
  end if;

  v_path := new.cover ->> 'video_path';
  v_poster := new.cover ->> 'poster_path';
  if v_path is null
     or v_path !~ ('^' || new.owner_id::text || '/[0-9a-f-]{36}\.(mp4|webm|mov)$')
     or (v_poster is not null and v_poster !~ ('^' || new.owner_id::text || '/[0-9a-f-]{36}\.jpg$')) then
    raise exception 'invalid_cover';
  end if;

  select (c.status = 'ok') into v_ok
    from video_checks c
    where c.bucket = 'drop-video' and c.path = v_path and c.user_id = new.owner_id;
  new.cover := new.cover || jsonb_build_object('cleared', coalesce(v_ok, false));
  return new;
end;
$$;

drop trigger if exists drops_cover_guard on public.drops;
create trigger drops_cover_guard
  before insert or update of cover on public.drops
  for each row execute function app_private.drop_cover_guard();

-- ---------------------------------------------------------------------------------------------
-- apply_video_check: after a verdict, re-derive cover.cleared on the Drops that use the video
-- (the trigger does the work). Service role only (POST /api/video/check).
-- ---------------------------------------------------------------------------------------------
create or replace function public.apply_video_check(p_bucket text, p_path text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Service role only (no user identity); a signed-in caller is refused.
  if auth.uid() is not null then
    raise exception 'not_allowed';
  end if;
  if p_bucket = 'drop-video' then
    update drops set cover = cover where cover ->> 'video_path' = p_path;
  end if;
end;
$$;

revoke execute on function public.apply_video_check(text, text) from public, anon, authenticated;
grant execute on function public.apply_video_check(text, text) to service_role;

-- ---------------------------------------------------------------------------------------------
-- set_drop_cover: the owner switches their Drop between the art card ('post') and a short
-- video. Only the cover's video keys change; the art params (palette, motif, demo_data) stay.
-- ---------------------------------------------------------------------------------------------
create or replace function public.set_drop_cover(p_drop_id uuid, p_cover jsonb)
returns public.drops
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_drop drops%rowtype;
  v_base jsonb;
  v_kind text := coalesce(p_cover ->> 'kind', 'post');
  v_video jsonb;
begin
  if p_cover is null or jsonb_typeof(p_cover) <> 'object' or pg_column_size(p_cover) > 4096
     or v_kind not in ('post', 'video') then
    raise exception 'invalid_input';
  end if;
  select * into v_drop from drops where id = p_drop_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_drop.owner_id <> v_uid then raise exception 'not_owner'; end if;

  v_base := coalesce(v_drop.cover, '{}'::jsonb)
    - 'kind' - 'video_path' - 'poster_path' - 'duration_s' - 'start_s' - 'sound' - 'cleared';
  if v_kind = 'video' then
    select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into v_video
      from jsonb_each(p_cover)
      where key in ('kind', 'video_path', 'poster_path', 'duration_s', 'start_s', 'sound');
    v_base := v_base || v_video;
  end if;

  update drops set cover = v_base where id = p_drop_id returning * into v_drop;
  return v_drop;
end;
$$;

revoke execute on function public.set_drop_cover(uuid, jsonb) from public, anon;
grant execute on function public.set_drop_cover(uuid, jsonb) to authenticated, service_role;
