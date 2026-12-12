-- Slice 7: a profile photo must be the profile's own (no wearing someone else's official photo).
-- Users can write their own avatar JSON directly (column grant + RLS), so the database checks
-- that avatar.photo, when present, is an object in the row's own folder: "<id>/<file>.<ext>".
-- avatar.url (an outside image URL) is not allowed at all: pictures come from our bucket only.
alter table public.profiles drop constraint if exists profiles_avatar_photo_owner;
alter table public.profiles add constraint profiles_avatar_photo_owner check (
  avatar is null
  or (
    not (avatar ? 'url')
    and (
      not (avatar ? 'photo')
      or (
        jsonb_typeof(avatar -> 'photo') = 'string'
        and (avatar ->> 'photo') ~ ('^' || id::text || '/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,80}\.(webp|jpg|jpeg|png)$')
      )
    )
  )
);
