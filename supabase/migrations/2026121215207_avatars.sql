-- Slice 7: every account has a picture (PRODUCT_MODEL §2).
-- 1. Public "avatars" bucket for uploaded photos: <user id>/<file>.webp, at most 1 MB.
--    Only the server writes to it (service role, after the AI image check in /api/profile/photo),
--    so there are no insert/update policies for users; reads go through the public URL.
--    profiles.avatar.photo holds the object path, e.g. {"seed": "...", "photo": "<uuid>/<file>.webp"}.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 2. Organisers with a palette (artists, brands, festivals, labels, venues…) show a designed mark
--    (initials on their palette, with a ring) instead of an illustrated face. Fans never do.
update public.profiles
   set avatar = avatar || '{"mark": true}'::jsonb
 where kind <> 'fan'
   and avatar ? 'palette'
   and not (avatar ? 'mark');
