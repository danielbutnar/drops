-- Minimal smoke-test seed: 2 accounts, 1 live song_title Drop, 3 entries (one is a remix).
-- Idempotent. Run as the database owner AFTER the migrations:
--   node scripts/db.mjs seed supabase/seed/minimal.sql
-- The accounts are flagged is_test (hidden from discovery) and have no usable password: sign in
-- through /api/auth/demo?key=<DEMO_LOGIN_KEY>&as=<handle> (app_metadata.demo = true allows it).
-- The full, lively seed is a separate script; this file only proves the plumbing.

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, email_change, email_change_token_new, recovery_token
)
select
  '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
  extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"],"demo":true}'::jsonb, '{}'::jsonb, now(), now(),
  '', '', '', ''
from (values
  ('5eed0000-0000-4000-8000-000000000001'::uuid, 'smoke_artist@seed.drops.local'),
  ('5eed0000-0000-4000-8000-000000000002'::uuid, 'smoke_fan@seed.drops.local')
) as u(id, email)
on conflict (id) do nothing;

insert into auth.identities (
  id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
)
select
  gen_random_uuid(), u.id, u.id::text,
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  'email', now(), now(), now()
from auth.users u
where u.id in ('5eed0000-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-000000000002')
  and not exists (select 1 from auth.identities i where i.user_id = u.id);

insert into public.profiles (id, handle, display_name, kind, bio, avatar, accent_color, city,
                             country_code, is_test, onboarded_at)
values
  ('5eed0000-0000-4000-8000-000000000001', 'smoke_artist', 'Smoke Test Artist', 'artist',
   'Test account for the smoke checks.', '{"seed":"smoke_artist"}', '#7c5cff', 'Bucharest', 'RO',
   true, now()),
  ('5eed0000-0000-4000-8000-000000000002', 'smoke_fan', 'Smoke Test Fan', 'fan',
   'Test account for the smoke checks.', '{"seed":"smoke_fan"}', '#22c55e', 'Cluj-Napoca', 'RO',
   true, now())
on conflict (id) do nothing;

insert into public.drops (id, owner_id, type, title, brief, cover, config, rules, status, opens_at,
                          closes_at)
values (
  '5eed0000-0000-4000-8000-0000000000d1', '5eed0000-0000-4000-8000-000000000001', 'song_title',
  'Name the smoke-test song',
  'A mid-tempo track about leaving the city at 5 am. Give it the title it deserves.',
  '{"seed":"smoke-drop"}',
  '{"artist":"Smoke Test Artist","working_title":"Untitled 5AM","mood_tags":["night drive","bittersweet"],"lyric_snippet":"We left before the streetlights learned our names"}',
  '{"votes_per_user":3,"vote_threshold":1,"decision":"crowd","remix_allowed":true,"max_entries_per_user":3,"allowed":"Original titles only, up to 40 characters.","rewards":[{"label":"Named in the release credits","kind":"credit","shared_along_chain":true}],"credit":"Title by @handle in the release credits","promo_clip":true}',
  'live', now(), now() + interval '30 days'
)
on conflict (id) do nothing;

insert into public.entries (id, drop_id, author_id, parent_id, root_id, generation, payload, caption)
values
  ('5eed0000-0000-4000-8000-0000000000e1', '5eed0000-0000-4000-8000-0000000000d1',
   '5eed0000-0000-4000-8000-000000000002', null, '5eed0000-0000-4000-8000-0000000000e1', 0,
   '{"title":"Before the Streetlights","cover":{"seed":11,"palette":"dusk"}}', 'First thought, best thought.'),
  ('5eed0000-0000-4000-8000-0000000000e2', '5eed0000-0000-4000-8000-0000000000d1',
   '5eed0000-0000-4000-8000-000000000002', null, '5eed0000-0000-4000-8000-0000000000e2', 0,
   '{"title":"5AM, No Goodbye","cover":{"seed":23,"palette":"neon"}}', null),
  ('5eed0000-0000-4000-8000-0000000000e3', '5eed0000-0000-4000-8000-0000000000d1',
   '5eed0000-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-0000000000e1',
   '5eed0000-0000-4000-8000-0000000000e1', 1,
   '{"title":"Before the Streetlights Knew","cover":{"seed":11,"palette":"ember"}}', 'Remix: one word longer.')
on conflict (id) do nothing;

select public.recount_counters('5eed0000-0000-4000-8000-0000000000d1');
