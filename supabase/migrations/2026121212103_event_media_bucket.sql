-- Slice 3: the private bucket for official artist audio (SPEC §10). Files are uploaded by the
-- coordinator with the secret key and read only through short-lived signed URLs minted by
-- /api/clip/audio/[dropId]. No policies on storage.objects for this bucket: anon and
-- authenticated users can neither list nor read it directly. Never commit audio files.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-media', 'event-media', false, 52428800,
        array['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm'])
on conflict (id) do update set public = false;
