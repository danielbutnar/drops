-- Drops schema v1 (SPEC §5).
-- Unit per table: CREATE TABLE -> indexes -> GRANT -> ENABLE ROW LEVEL SECURITY -> policies.
-- Clients read through RLS; every multi-row or rule-enforcing write goes through the RPCs in
-- 20261212100100_rpc_v1.sql. Tables therefore grant SELECT (and little else) to browsers.
-- Each table first REVOKEs everything from anon/authenticated so the result is the same whether
-- or not the project's default privileges auto-grant on new tables.

-- ---------------------------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  handle text not null unique
    check (handle = lower(handle) and handle ~ '^[a-z0-9][a-z0-9_-]{2,23}$'),
  display_name text not null check (char_length(display_name) between 1 and 60),
  kind text not null default 'fan'
    check (kind in ('fan','artist','festival','venue','label','brand','film','creator','club','studio','streamer','comedian')),
  bio text not null default '' check (char_length(bio) <= 300),
  avatar jsonb not null default '{}'::jsonb,
  accent_color text,
  city text,
  country_code text check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  -- City centroid only, never a device position.
  lat double precision,
  lng double precision,
  verified boolean not null default false,
  demo_note text,
  official_links jsonb not null default '[]'::jsonb,
  consent_insights boolean not null default false,
  is_test boolean not null default false,
  is_guest boolean not null default false,
  -- Attribution: where the account first arrived from: `drop:<id>`, `entry:<id>` or `share:<id>`.
  joined_via text check (joined_via is null or char_length(joined_via) <= 64),
  interests text[] not null default '{}',
  onboarded_at timestamptz,
  followers_count integer not null default 0,
  following_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index profiles_kind_followers_idx on public.profiles (kind, followers_count desc);
create index profiles_display_name_idx on public.profiles (lower(display_name) text_pattern_ops);
create index profiles_handle_pattern_idx on public.profiles (handle text_pattern_ops);

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to anon, authenticated;
-- A user edits only the presentational columns of their own row. handle, verified, is_test,
-- is_guest, demo_note and the counters change through the server or the RPCs.
grant update (display_name, kind, bio, avatar, accent_color, city, country_code, lat, lng,
              official_links, consent_insights, interests, onboarded_at)
  on public.profiles to authenticated;
grant all on public.profiles to service_role;

alter table public.profiles enable row level security;

create policy profiles_select_all on public.profiles
  for select to anon, authenticated using (true);
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- follows
-- ---------------------------------------------------------------------------------------------
create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);

create index follows_followee_idx on public.follows (followee_id, created_at desc);

revoke all on public.follows from anon, authenticated;
grant select on public.follows to anon, authenticated;
grant all on public.follows to service_role;

alter table public.follows enable row level security;

create policy follows_select_all on public.follows
  for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------------------------------
-- drops
-- ---------------------------------------------------------------------------------------------
create table public.drops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type ~ '^[a-z][a-z0-9_]{1,31}$'),
  title text not null check (char_length(title) between 1 and 120),
  brief text not null check (char_length(brief) between 1 and 600),
  cover jsonb not null default '{}'::jsonb,
  config jsonb not null default '{}'::jsonb,
  rules jsonb not null default '{}'::jsonb,
  status text not null default 'draft'
    check (status in ('draft','live','finalists','closed','made_real')),
  opens_at timestamptz not null default now(),
  closes_at timestamptz,
  closed_at timestamptz,
  -- Voting phase. `open`: votes_per_user votes per account. `final` (decision = live_final):
  -- one vote per account on the shortlist, split hidden until close.
  phase text not null default 'open' check (phase in ('open','final')),
  -- Entries (and remixes) lock here while open voting continues. Null: they lock at close.
  entries_lock_at timestamptz,
  final_started_at timestamptz,
  -- Optional end of the final (shown as a countdown; final votes stop here).
  final_closes_at timestamptz,
  final_min_votes integer not null default 5 check (final_min_votes >= 0),
  -- Entry ids on the ballot while the Drop is in `finalists`: the artist_pick shortlist or the
  -- live_final ballot, best first.
  final_shortlist uuid[] not null default '{}',
  -- How the winner was decided; written by close_drop. See 20261212100100_rpc_v1.sql.
  result jsonb,
  -- The same, as one sentence for people, e.g. "Decided by last night's votes".
  result_note text,
  -- True only for Drops whose every number comes from real people (the Room Drop): shown with
  -- the "Live" badge. Everything seeded shows "Demo data". Set with the secret key only.
  is_live_real boolean not null default false,
  winner_entry_id uuid,
  made_real jsonb,
  entries_count integer not null default 0,
  remixes_count integer not null default 0,
  -- Open-phase votes. Final-phase votes are counted apart and never per entry before close.
  votes_count integer not null default 0,
  final_votes_count integer not null default 0,
  participants_count integer not null default 0,
  likes_count integer not null default 0,
  comments_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index drops_status_closes_idx on public.drops (status, closes_at);
create index drops_status_hot_idx on public.drops (status, participants_count desc, created_at desc);
create index drops_owner_idx on public.drops (owner_id, created_at desc);
create index drops_type_status_idx on public.drops (type, status, votes_count desc);
create index drops_created_idx on public.drops (created_at desc);
create index drops_title_idx on public.drops (lower(title) text_pattern_ops);

revoke all on public.drops from anon, authenticated;
grant select on public.drops to anon, authenticated;
grant all on public.drops to service_role;

alter table public.drops enable row level security;

create policy drops_select_visible on public.drops
  for select to anon, authenticated
  using (status <> 'draft' or owner_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- entries
-- ---------------------------------------------------------------------------------------------
create table public.entries (
  id uuid primary key default gen_random_uuid(),
  drop_id uuid not null references public.drops (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  parent_id uuid references public.entries (id) on delete set null,
  -- Root of the remix tree; equals id for generation 0.
  root_id uuid references public.entries (id) on delete set null,
  generation integer not null default 0 check (generation >= 0),
  payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 16384),
  caption text check (caption is null or char_length(caption) <= 280),
  -- True when the author used a Spark suggestion; shown as "AI-assisted".
  ai_assisted boolean not null default false,
  status text not null default 'published' check (status in ('published','hidden','pending')),
  moderation jsonb,
  likes_count integer not null default 0,
  votes_count integer not null default 0,
  comments_count integer not null default 0,
  remixes_count integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.drops
  add constraint drops_winner_entry_id_fkey
  foreign key (winner_entry_id) references public.entries (id) on delete set null;

create index entries_drop_top_idx on public.entries (drop_id, status, votes_count desc, created_at);
create index entries_drop_new_idx on public.entries (drop_id, status, created_at desc);
create index entries_author_idx on public.entries (author_id, created_at desc);
create index entries_parent_idx on public.entries (parent_id);
create index entries_root_idx on public.entries (root_id, generation);
create index entries_feed_idx on public.entries (status, created_at desc);
create index entries_hot_idx on public.entries (status, likes_count desc, created_at desc);

revoke all on public.entries from anon, authenticated;
grant select on public.entries to anon, authenticated;
grant all on public.entries to service_role;

alter table public.entries enable row level security;

create policy entries_select_visible on public.entries
  for select to anon, authenticated
  using (
    status = 'published'
    or author_id = (select auth.uid())
    or exists (
      select 1 from public.drops d
      where d.id = entries.drop_id and d.owner_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------------------------
-- votes (individual votes are private: only the voter can read their own)
-- ---------------------------------------------------------------------------------------------
create table public.votes (
  id uuid primary key default gen_random_uuid(),
  drop_id uuid not null references public.drops (id) on delete cascade,
  entry_id uuid not null references public.entries (id) on delete cascade,
  voter_id uuid not null references public.profiles (id) on delete cascade,
  phase text not null default 'open' check (phase in ('open','final')),
  -- Attribution: the shared entry whose link or clip brought this vote.
  ref_entry_id uuid references public.entries (id) on delete set null,
  -- Copied from the voter's profile only when consent_insights is true.
  city text,
  country_code text,
  created_at timestamptz not null default now(),
  unique (voter_id, entry_id, phase)
);

-- One final vote per account per Drop.
create unique index votes_one_final_idx on public.votes (voter_id, drop_id) where phase = 'final';
create index votes_ref_entry_idx on public.votes (ref_entry_id) where ref_entry_id is not null;

create index votes_drop_voter_idx on public.votes (drop_id, voter_id, phase);
create index votes_entry_idx on public.votes (entry_id, phase);
create index votes_drop_time_idx on public.votes (drop_id, created_at);
create index votes_drop_geo_idx on public.votes (drop_id, country_code, city);

revoke all on public.votes from anon, authenticated;
grant select on public.votes to authenticated;
grant all on public.votes to service_role;

alter table public.votes enable row level security;

create policy votes_select_own on public.votes
  for select to authenticated using (voter_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- likes (own rows only; totals live in the *_count columns)
-- ---------------------------------------------------------------------------------------------
create table public.likes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  target_kind text not null check (target_kind in ('entry','drop','comment')),
  target_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, target_kind, target_id)
);

create index likes_target_idx on public.likes (target_kind, target_id);

revoke all on public.likes from anon, authenticated;
grant select on public.likes to authenticated;
grant all on public.likes to service_role;

alter table public.likes enable row level security;

create policy likes_select_own on public.likes
  for select to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- comments
-- ---------------------------------------------------------------------------------------------
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  target_kind text not null check (target_kind in ('entry','drop')),
  target_id uuid not null,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  status text not null default 'published' check (status in ('published','hidden','pending')),
  sentiment text check (sentiment is null or sentiment in ('positive','neutral','negative')),
  likes_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index comments_target_idx on public.comments (target_kind, target_id, status, created_at desc);
create index comments_author_idx on public.comments (author_id, created_at desc);

revoke all on public.comments from anon, authenticated;
grant select on public.comments to anon, authenticated;
grant all on public.comments to service_role;

alter table public.comments enable row level security;

create policy comments_select_visible on public.comments
  for select to anon, authenticated
  using (status = 'published' or author_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- notifications
-- ---------------------------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null
    check (kind in ('follow','like','comment','remix','vote_milestone','drop_live','drop_closing','winner','made_real','credit','mention')),
  actor_id uuid references public.profiles (id) on delete set null,
  drop_id uuid references public.drops (id) on delete cascade,
  entry_id uuid references public.entries (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  -- Set when the notification was actually shown on the device (toast or inbox row).
  seen_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;
create index notifications_drop_seen_idx on public.notifications (drop_id, kind) where seen_at is not null;

revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant all on public.notifications to service_role;

alter table public.notifications enable row level security;

create policy notifications_select_own on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- credits (the public credit chain of a Drop that was made real)
-- ---------------------------------------------------------------------------------------------
create table public.credits (
  id uuid primary key default gen_random_uuid(),
  drop_id uuid not null references public.drops (id) on delete cascade,
  entry_id uuid not null references public.entries (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('winner','chain')),
  share_pct numeric(9,6) not null check (share_pct >= 0 and share_pct <= 100),
  rewards jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (drop_id, entry_id)
);

create index credits_user_idx on public.credits (user_id, created_at desc);

revoke all on public.credits from anon, authenticated;
grant select on public.credits to anon, authenticated;
grant all on public.credits to service_role;

alter table public.credits enable row level security;

create policy credits_select_all on public.credits
  for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------------------------------
-- reports (write-only for users; read by the service role)
-- ---------------------------------------------------------------------------------------------
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  target_kind text not null check (target_kind in ('entry','comment','profile','drop')),
  target_id uuid not null,
  reason text not null check (char_length(reason) between 1 and 500),
  created_at timestamptz not null default now()
);

create index reports_target_idx on public.reports (target_kind, target_id);

revoke all on public.reports from anon, authenticated;
grant insert on public.reports to authenticated;
grant all on public.reports to service_role;

alter table public.reports enable row level security;

create policy reports_insert_own on public.reports
  for insert to authenticated with check (reporter_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- ai_calls (rate limits and spend; written by the server with the secret key)
-- ---------------------------------------------------------------------------------------------
create table public.ai_calls (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  feature text not null,
  tokens_in integer not null default 0,
  tokens_out integer not null default 0,
  created_at timestamptz not null default now()
);

create index ai_calls_user_feature_idx on public.ai_calls (user_id, feature, created_at desc);
create index ai_calls_created_idx on public.ai_calls (created_at desc);

revoke all on public.ai_calls from anon, authenticated;
grant select on public.ai_calls to authenticated;
grant all on public.ai_calls to service_role;

alter table public.ai_calls enable row level security;

create policy ai_calls_select_own on public.ai_calls
  for select to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- drop_participants (who shaped a Drop: the basis of participants_count, Moments and the
-- made-real notifications). Says that a user took part, never which entry they voted for.
-- ---------------------------------------------------------------------------------------------
create table public.drop_participants (
  drop_id uuid not null references public.drops (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  entered boolean not null default false,
  remixed boolean not null default false,
  voted boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (drop_id, user_id)
);

create index drop_participants_user_idx on public.drop_participants (user_id, created_at desc);

revoke all on public.drop_participants from anon, authenticated;
grant select on public.drop_participants to anon, authenticated;
grant all on public.drop_participants to service_role;

alter table public.drop_participants enable row level security;

create policy drop_participants_select_all on public.drop_participants
  for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------------------------------
-- drop_tallies (one row per Drop; the live vote reads this, never the votes table)
-- ---------------------------------------------------------------------------------------------
create table public.drop_tallies (
  drop_id uuid primary key references public.drops (id) on delete cascade,
  status text not null default 'live',
  phase text not null default 'open',
  votes_count integer not null default 0,
  -- Total only: the final split stays in the private votes table until close.
  final_votes_count integer not null default 0,
  shortlist uuid[] not null default '{}',
  result jsonb,
  entries_count integer not null default 0,
  participants_count integer not null default 0,
  -- { "<entry_id>": votes }
  entry_votes jsonb not null default '{}'::jsonb,
  winner_entry_id uuid,
  version bigint not null default 0,
  last_broadcast_at timestamptz,
  updated_at timestamptz not null default now()
);

revoke all on public.drop_tallies from anon, authenticated;
grant select on public.drop_tallies to anon, authenticated;
grant all on public.drop_tallies to service_role;

alter table public.drop_tallies enable row level security;

create policy drop_tallies_select_all on public.drop_tallies
  for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------------------------------
-- blocked_terms (deterministic moderation fallback used inside create_entry / add_comment;
-- the AI classifier in src/ai adds to it and reviews held content with the secret key)
-- ---------------------------------------------------------------------------------------------
create table public.blocked_terms (
  term text primary key check (term = lower(term) and char_length(term) >= 2),
  created_at timestamptz not null default now()
);

revoke all on public.blocked_terms from anon, authenticated;
grant all on public.blocked_terms to service_role;

alter table public.blocked_terms enable row level security;
-- No policies: only the service role and security definer functions read it.

-- ---------------------------------------------------------------------------------------------
-- shares (attribution: a clip or card someone shared; ref_code travels in the URL as ?ref=.
-- Joins record it in profiles.joined_via as `share:<id>`, votes in votes.ref_entry_id.)
-- ---------------------------------------------------------------------------------------------
create table public.shares (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  drop_id uuid references public.drops (id) on delete cascade,
  entry_id uuid references public.entries (id) on delete cascade,
  kind text not null check (kind in ('entry_clip','winner_clip','helped_card')),
  channel text not null default 'link' check (channel in ('web_share','link','png','download')),
  ref_code text not null unique
    default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)
    check (ref_code ~ '^[a-z0-9]{6,32}$'),
  created_at timestamptz not null default now(),
  check (drop_id is not null or entry_id is not null)
);

create index shares_entry_idx on public.shares (entry_id, created_at desc);
create index shares_drop_idx on public.shares (drop_id, created_at desc);
create index shares_user_idx on public.shares (user_id, created_at desc);

revoke all on public.shares from anon, authenticated;
grant select, insert on public.shares to anon, authenticated;
grant all on public.shares to service_role;

alter table public.shares enable row level security;

create policy shares_select_all on public.shares
  for select to anon, authenticated using (true);
-- Anyone can record a share; a signed-in user can only attribute it to themselves.
create policy shares_insert_self_or_anonymous on public.shares
  for insert to anon, authenticated
  with check (user_id is null or user_id = (select auth.uid()));
