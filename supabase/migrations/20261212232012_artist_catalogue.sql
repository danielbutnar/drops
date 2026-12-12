-- Slice 12: the artist catalogue, for "Name the song" title ideas in an artist's style.
-- One row per artist profile: their released song TITLES only (never lyrics), each with the
-- year and role (lead, featured, promotional, other), from one public discography pinned to the
-- revision read (source_url) and the day it was read (checked_on). Public facts: anyone may
-- read; only the service role writes (supabase/seed/artist_catalogue.sql, built by
-- scripts/catalogue/build.mjs).

create table if not exists public.artist_catalogue (
  artist_id uuid primary key references public.profiles (id) on delete cascade,
  titles jsonb not null default '[]'::jsonb check (jsonb_typeof(titles) = 'array' and pg_column_size(titles) < 65536),
  source_url text not null check (source_url ~ '^https://'),
  source_name text not null default '',
  checked_on date not null,
  updated_at timestamptz not null default now()
);

alter table public.artist_catalogue enable row level security;
revoke all on public.artist_catalogue from anon, authenticated;
grant select on public.artist_catalogue to anon, authenticated;
grant all on public.artist_catalogue to service_role;

drop policy if exists artist_catalogue_read on public.artist_catalogue;
create policy artist_catalogue_read on public.artist_catalogue for select using (true);
