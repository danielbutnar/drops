-- ---------------------------------------------------------------------------------------------
-- ai_mood_cache: Call the shot, by mood (src/ai/mood.ts). The same mood on the same options of a
-- Drop gets the same real answer for everyone, so the first answer is kept and reused: switching
-- moods is instant, a second fan costs nothing, and the per-user AI caps are not spent on repeats.
-- key = sha256 of (prompt version, model, drop id, the mood as typed, the options' facts): a new
-- option, a changed note or a new prompt version is a new key. Stores the ranking the fan sees
-- (option ids, fits, one-line whys), never who asked.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.ai_mood_cache (
  key text primary key,
  drop_id uuid not null references public.drops (id) on delete cascade,
  mood text not null,
  model text not null,
  result jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists ai_mood_cache_drop_idx on public.ai_mood_cache (drop_id);

revoke all on public.ai_mood_cache from anon, authenticated;
grant all on public.ai_mood_cache to service_role;
alter table public.ai_mood_cache enable row level security;
-- No policies: service role only.
