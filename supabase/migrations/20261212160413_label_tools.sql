-- Slice 13 (label tools): top contributors, the "Worth releasing?" inputs and cache, and the
-- credits export. Every function runs insights_guard first (20261212155313): the caller owns the
-- Drop, or it is a demo Drop of a demo account.

-- ---------------------------------------------------------------------------------------------
-- insights_contributors (R120, C3-20): an owner's top 10 fans by PUBLIC actions only: entries,
-- remixes, wins and the votes their entries received. Never by votes cast (votes are private).
-- Ranked by wins, then entries + remixes, then votes received. The owner and test accounts are
-- left out.
-- ---------------------------------------------------------------------------------------------
create or replace function public.insights_contributors(
  p_owner text default null, p_drop uuid default null, p_type text default null, p_since timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_owner uuid := public.insights_guard(p_owner, p_drop);
  v_out jsonb;
begin
  if v_owner is null then raise exception 'invalid_input'; end if;
  with
  sd as (select id, winner_entry_id from public.insights_drops(v_owner, p_drop, p_type)),
  ee as (select e.id, e.author_id, e.drop_id, e.parent_id from public.entries e join sd on sd.id = e.drop_id
         where e.status = 'published' and (p_since is null or e.created_at >= p_since)),
  per as (select ee.author_id,
                 count(*) filter (where ee.parent_id is null)::int as entries,
                 count(*) filter (where ee.parent_id is not null)::int as remixes,
                 count(distinct ee.drop_id)::int as drops
          from ee join public.profiles p on p.id = ee.author_id
          where not p.is_test and ee.author_id <> v_owner
          group by ee.author_id),
  wins as (select ee.author_id, count(*)::int as wins from sd join ee on ee.id = sd.winner_entry_id group by 1),
  rv as (select ee.author_id, count(*)::int as votes
         from public.insights_votes(v_owner, p_drop, p_type, p_since) v join ee on ee.id = v.entry_id group by 1),
  ranked as (select per.*, coalesce(w.wins, 0) as wins, coalesce(rv.votes, 0) as votes_received
             from per left join wins w using (author_id) left join rv using (author_id)
             order by coalesce(w.wins, 0) desc, per.entries + per.remixes desc, coalesce(rv.votes, 0) desc, per.author_id
             limit 10)
  select jsonb_build_object(
    'fans', coalesce((
      select jsonb_agg(jsonb_build_object(
               'handle', p.handle, 'display_name', p.display_name, 'avatar', p.avatar, 'kind', p.kind,
               'verified', p.verified, 'entries', r.entries, 'remixes', r.remixes, 'wins', r.wins,
               'votes_received', r.votes_received, 'drops', r.drops)
             order by r.wins desc, r.entries + r.remixes desc, r.votes_received desc, r.author_id)
      from ranked r join public.profiles p on p.id = r.author_id), '[]'::jsonb),
    'total', (select count(*) from per),
    'generated_at', now())
  into v_out;
  return v_out;
end $$;

-- ---------------------------------------------------------------------------------------------
-- insights_verdict_inputs (R123, R103): one Drop's existing aggregates for the release read.
-- Numbers only: no handle, name or id of any fan. Geography counts consenting voters only, and a
-- country counts only with at least 10 of them.
-- ---------------------------------------------------------------------------------------------
create or replace function public.insights_verdict_inputs(p_drop uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  k constant integer := 10;
  d public.drops;
  v_out jsonb;
begin
  perform public.insights_guard(null, p_drop);
  select * into d from public.drops where id = p_drop;
  with
  vv as materialized (select * from public.insights_votes(null, p_drop, null, null)),
  ee as (select e.* from public.entries e join public.profiles p on p.id = e.author_id
         where e.drop_id = p_drop and e.status = 'published' and not p.is_test),
  geo as (select country_code, count(*)::int as votes, count(distinct voter_id)::int as voters from vv where geo group by 1),
  lead as (select entry_id, count(*)::int as n from vv group by 1 order by 2 desc limit 1),
  parts as (select dp.user_id from public.drop_participants dp join public.profiles p on p.id = dp.user_id
            where dp.drop_id = p_drop and not p.is_test),
  rep as (select count(*)::int as n from parts
          where exists (select 1 from public.drop_participants dp2 join public.drops d2 on d2.id = dp2.drop_id
                        where dp2.user_id = parts.user_id and d2.owner_id = d.owner_id and dp2.drop_id <> p_drop)),
  sh as (select s.id from public.shares s left join public.entries e on e.id = s.entry_id
         where coalesce(s.drop_id, e.drop_id) = p_drop),
  span as (select greatest(1, extract(epoch from (coalesce(d.closed_at, least(now(), d.closes_at)) - d.opens_at)) / 3600.0) as hours)
  select jsonb_build_object(
    'drop_id', d.id, 'owner_id', d.owner_id, 'title', d.title, 'type', d.type, 'status', d.status,
    'is_live_real', d.is_live_real,
    'numbers', jsonb_build_object(
      'entries', (select count(*) from ee where parent_id is null),
      'remixes', (select count(*) from ee where parent_id is not null),
      'remix_depth', coalesce((select max(generation) from ee), 0),
      'votes', (select count(*) from vv),
      'voters', (select count(distinct voter_id) from vv),
      'hours_open', (select round(hours)::int from span),
      'votes_per_hour', (select round((select count(*) from vv) / hours, 1) from span),
      'votes_first_24h', (select count(*) from vv where created_at < d.opens_at + interval '24 hours'),
      'votes_last_24h', (select count(*) from vv where created_at >= now() - interval '24 hours'),
      'countries_10plus', (select count(*) from geo where voters >= k),
      'abroad_vote_share', (select case when sum(voters) >= k then round(sum(votes) filter (where country_code <> 'RO')::numeric / nullif(sum(votes), 0), 3) end from geo),
      'leader_vote_share', (select round(n::numeric / nullif((select count(*) from vv), 0), 3) from lead),
      'participants', (select count(*) from parts),
      'repeat_participants', (select n from rep),
      'shares', (select count(*) from sh)))
  into v_out;
  return v_out;
end $$;

-- One cached verdict per Drop (written by the server with the service role only).
create table if not exists public.insights_verdicts (
  drop_id uuid primary key references public.drops (id) on delete cascade,
  input_hash text not null,
  verdict text not null check (verdict in ('Release it', 'Test it more', 'Not yet')),
  reasons jsonb not null,
  source text not null check (source in ('ai', 'rules')),
  note text,
  model text,
  created_at timestamptz not null default now()
);
alter table public.insights_verdicts enable row level security;
revoke all on public.insights_verdicts from anon, authenticated;
grant all on public.insights_verdicts to service_role;

-- ---------------------------------------------------------------------------------------------
-- insights_credits_export (N-40): the credit chain of a Drop's winning entry, for the CSV.
-- Credits are public on the entry page already; this is the same rows in one call.
-- ---------------------------------------------------------------------------------------------
create or replace function public.insights_credits_export(p_drop uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_out jsonb;
begin
  perform public.insights_guard(null, p_drop);
  select jsonb_build_object(
    'title', d.title, 'status', d.status, 'owner_name', o.display_name,
    'made_real_at', d.made_real->>'at', 'closed_at', d.closed_at, 'winner_entry_id', d.winner_entry_id,
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'handle', p.handle, 'display_name', p.display_name,
               'role', case when e.generation = 0 then 'author' else 'remixer' end,
               'generation', e.generation, 'entry_id', c.entry_id, 'share_pct', c.share_pct,
               'winner', c.role = 'winner')
             order by e.generation, c.created_at)
      from public.credits c join public.entries e on e.id = c.entry_id join public.profiles p on p.id = c.user_id
      where c.drop_id = d.id), '[]'::jsonb))
  into v_out
  from public.drops d join public.profiles o on o.id = d.owner_id
  where d.id = p_drop;
  return v_out;
end $$;

revoke all on function public.insights_contributors(text, uuid, text, timestamptz) from public;
revoke all on function public.insights_verdict_inputs(uuid) from public;
revoke all on function public.insights_credits_export(uuid) from public;
grant execute on function public.insights_contributors(text, uuid, text, timestamptz) to anon, authenticated;
grant execute on function public.insights_verdict_inputs(uuid) to anon, authenticated;
grant execute on function public.insights_credits_export(uuid) to anon, authenticated;
