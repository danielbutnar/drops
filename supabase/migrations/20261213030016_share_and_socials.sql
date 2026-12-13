-- Share & Connect: (1) more share channels in `shares` (the sheet logs WhatsApp, X, Facebook,
-- Telegram), (2) profiles.socials: plain handles for Instagram, TikTok, YouTube, Spotify and X,
-- shown as links on the profile. Links only: no OAuth, nothing is "connected".
-- Additive and idempotent.

alter table public.shares drop constraint if exists shares_channel_check;
alter table public.shares add constraint shares_channel_check
  check (channel in ('web_share','link','png','download','whatsapp','x','facebook','telegram','story_image'));

alter table public.shares drop constraint if exists shares_kind_check;
alter table public.shares add constraint shares_kind_check
  check (kind in ('entry_clip','winner_clip','helped_card','drop_link','entry_link'));

-- Keys: instagram, tiktok, youtube, spotify, x. Values: a handle (no @, no URL), 1-60 chars
-- of letters, digits, dot, dash, underscore; Spotify is "artist/<id>" or "user/<id>".
create or replace function public.socials_ok(j jsonb) returns boolean
  language sql immutable parallel safe
as $$
  select jsonb_typeof(j) = 'object'
    and not exists (
      select 1 from jsonb_each(j) e
      where e.key not in ('instagram','tiktok','youtube','spotify','x')
         or jsonb_typeof(e.value) <> 'string'
         or (e.value #>> '{}') !~ case e.key
              when 'spotify' then '^(artist|user)/[A-Za-z0-9]{1,40}$'
              else '^[A-Za-z0-9._-]{1,60}$' end
    )
$$;

alter table public.profiles add column if not exists socials jsonb not null default '{}'::jsonb;
alter table public.profiles drop constraint if exists profiles_socials_check;
alter table public.profiles add constraint profiles_socials_check check (public.socials_ok(socials));

grant update (socials) on public.profiles to authenticated;
