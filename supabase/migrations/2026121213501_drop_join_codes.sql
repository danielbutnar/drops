-- Short join codes for the stage (UX audit #11): drops-black.vercel.app/j/7K3Q → /live/<id>.
-- One code per Drop, made on first ask; 4 characters from an alphabet without 0/O/1/I.
create table if not exists public.drop_join_codes (
  code text primary key check (code ~ '^[2-9A-HJ-NP-Z]{4,6}$'),
  drop_id uuid not null unique references public.drops (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.drop_join_codes enable row level security;
drop policy if exists "join codes are readable" on public.drop_join_codes;
create policy "join codes are readable" on public.drop_join_codes for select using (true);
revoke all on public.drop_join_codes from anon, authenticated;
grant select on public.drop_join_codes to anon, authenticated;

-- The Drop's code, made if it has none yet. Harmless to call for any Drop: a code only
-- redirects to the public /live page.
create or replace function public.drop_join_code(p_drop_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_len int := 4;
  v_tries int := 0;
begin
  select code into v_code from drop_join_codes where drop_id = p_drop_id;
  if v_code is not null then return v_code; end if;
  if not exists (select 1 from drops where id = p_drop_id) then return null; end if;
  loop
    v_code := '';
    for i in 1..v_len loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * 32)::int, 1);
    end loop;
    begin
      insert into drop_join_codes (code, drop_id) values (v_code, p_drop_id);
      return v_code;
    exception when unique_violation then
      select code into v_code from drop_join_codes where drop_id = p_drop_id;
      if v_code is not null then return v_code; end if;
      v_tries := v_tries + 1;
      if v_tries % 10 = 0 then v_len := least(v_len + 1, 6); end if;
      if v_tries > 40 then raise exception 'join_code_exhausted'; end if;
    end;
  end loop;
end;
$$;

revoke execute on function public.drop_join_code(uuid) from public;
grant execute on function public.drop_join_code(uuid) to anon, authenticated, service_role;
