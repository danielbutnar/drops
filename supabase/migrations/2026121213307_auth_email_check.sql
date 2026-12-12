-- Slice 7 (auth): sign-up step 1 says "There's already an account with this email. Log in instead?"
-- before asking for a password. Only the server (service_role, /api/auth/check, rate-limited) may
-- call it; anon and authenticated cannot enumerate emails through PostgREST.
create or replace function public.auth_email_taken(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from auth.users u where lower(u.email) = lower(trim(p_email)));
$$;

revoke all on function public.auth_email_taken(text) from public;
revoke all on function public.auth_email_taken(text) from anon;
revoke all on function public.auth_email_taken(text) from authenticated;
grant execute on function public.auth_email_taken(text) to service_role;
