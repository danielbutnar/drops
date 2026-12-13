-- Sound, step 2 (Daniel 13 Dec 05:05: "choose the part of the clip and make it intentional"): an
-- owner's upload keeps where the 15 s fans hear start (config.sound.start_s, picked in the trimmer,
-- the hook suggested). Same function as 20261213034412_drop_sound plus start_s; cheap DDL only.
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
         or char_length(btrim(coalesce(v_sound ->> 'title', ''))) not between 1 and 80
         or (v_sound ? 'start_s' and (jsonb_typeof(v_sound -> 'start_s') <> 'number'
                                      or (v_sound ->> 'start_s')::numeric not between 0 and 1200)) then
        raise exception 'invalid_input';
      end if;
      v_sound := jsonb_build_object('kind', 'upload', 'path', v_sound ->> 'path',
                                    'title', btrim(v_sound ->> 'title'), 'owner_rights', true,
                                    'rights_confirmed_at', now())
                 || case when v_sound ? 'start_s' then jsonb_build_object('start_s', (v_sound ->> 'start_s')::numeric) else '{}'::jsonb end;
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
