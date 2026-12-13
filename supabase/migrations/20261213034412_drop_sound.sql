-- Sound (Daniel 13 Dec: "the artist, brand… must be able to choose the music, if any, for the
-- Drop"). The choice lives in drops.config.sound (no new column):
--   { kind: 'beat', mood, bpm }                    a Drops beat, synthesised in the browser
--   { kind: 'upload', path, title, owner_rights }  the owner's own audio (<= 30 s), in drop-sound
--   null                                           no sound
-- open_drop already stores config as given; this adds the owner's later change and the bucket.
-- Additive only: one public bucket, one owner RPC. Cheap DDL, no backfill here.

-- ---------------------------------------------------------------------------------------------
-- Bucket: public reads (the feed streams it); no insert policy. Uploads only through signed
-- upload URLs that POST /api/sound/upload creates with the secret key, for the caller's folder.
-- 6 MB is ~30 s of a high-quality mp3/m4a (wav at 30 s is larger and is refused by the client).
-- ---------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('drop-sound', 'drop-sound', true, 6291456,
        array['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------------------------
-- set_drop_sound: the owner changes the Drop's sound. p_sound null = "No sound".
-- An upload must sit in the owner's own folder and carry the owner's rights confirmation.
-- ---------------------------------------------------------------------------------------------
create or replace function public.set_drop_sound(p_drop_id uuid, p_sound jsonb)
returns public.drops
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_drop drops%rowtype;
  v_sound jsonb := case when p_sound is null or jsonb_typeof(p_sound) = 'null' then 'null'::jsonb else p_sound end;
  v_kind text := v_sound ->> 'kind';
begin
  select * into v_drop from drops where id = p_drop_id;
  if not found then
    raise exception 'not_found';
  end if;
  if v_drop.owner_id <> v_uid then
    raise exception 'forbidden';
  end if;
  if v_sound <> 'null'::jsonb then
    if jsonb_typeof(v_sound) <> 'object' then
      raise exception 'invalid_input';
    end if;
    if v_kind = 'beat' then
      if coalesce(v_sound ->> 'mood', '') not in ('anthem', 'festival', 'hype', 'chill', 'dreamy', 'afterhours')
         or jsonb_typeof(v_sound -> 'bpm') <> 'number'
         or (v_sound ->> 'bpm')::numeric not between 60 and 180 then
        raise exception 'invalid_input';
      end if;
      v_sound := jsonb_build_object('kind', 'beat', 'mood', v_sound ->> 'mood', 'bpm', round((v_sound ->> 'bpm')::numeric)::int);
    elsif v_kind = 'upload' then
      if coalesce(v_sound ->> 'path', '') not like v_uid::text || '/%'
         or char_length(v_sound ->> 'path') > 300
         or coalesce(v_sound ->> 'owner_rights', '') <> 'true'
         or char_length(btrim(coalesce(v_sound ->> 'title', ''))) not between 1 and 80 then
        raise exception 'invalid_input';
      end if;
      v_sound := jsonb_build_object('kind', 'upload', 'path', v_sound ->> 'path',
                                    'title', btrim(v_sound ->> 'title'), 'owner_rights', true,
                                    'rights_confirmed_at', now());
    else
      raise exception 'invalid_input';
    end if;
  end if;

  update drops set config = jsonb_set(coalesce(config, '{}'::jsonb), '{sound}', v_sound, true)
  where id = p_drop_id
  returning * into v_drop;
  return v_drop;
end;
$$;

revoke all on function public.set_drop_sound(uuid, jsonb) from public, anon;
grant execute on function public.set_drop_sound(uuid, jsonb) to authenticated;
