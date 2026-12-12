-- Room vote (account-free): a cap on device votes per network address, per Drop and phase.
-- The vote route takes a device id from the cookie, the request body or a fresh random one, so a
-- device id alone does not stand for a person. Each vote now carries voter_key, a keyed hash of
-- the caller's IP address (HMAC with a server secret, never the address itself), and at most
-- c_cap (300) device votes per voter_key count in one phase of one Drop: sized for a venue's
-- phones behind one NAT (twice the load test's 150 phones from one address), while one script
-- can no longer add votes without end. Raised as 'room_network_cap'; tune c_cap in a later file.
-- A repeat tap by a device that already voted in the phase is left to ON CONFLICT DO NOTHING.
-- Votes without a voter_key (written before this file) are not counted against the cap.

alter table public.room_votes add column if not exists voter_key text;

create index if not exists room_votes_voter_key_idx
  on public.room_votes (drop_id, phase, voter_key) where voter_key is not null;

create or replace function app_private.room_votes_network_cap()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c_cap constant integer := 300;
  v_n integer;
begin
  if new.voter_key is null then
    return new;
  end if;
  if exists (select 1 from public.room_votes
             where drop_id = new.drop_id and phase = new.phase and device_id = new.device_id) then
    return new;
  end if;
  -- Serialises one address's votes in one phase so concurrent inserts cannot pass the cap.
  perform pg_advisory_xact_lock(hashtextextended(
    'room_votes_network_cap:' || new.drop_id::text || ':' || new.phase || ':' || new.voter_key, 0));
  select count(*) into v_n from public.room_votes
   where drop_id = new.drop_id and phase = new.phase and voter_key = new.voter_key;
  if v_n >= c_cap then
    raise exception 'room_network_cap';
  end if;
  return new;
end;
$$;

revoke all on function app_private.room_votes_network_cap() from public, anon, authenticated;

drop trigger if exists room_votes_network_cap on public.room_votes;
create trigger room_votes_network_cap
  before insert on public.room_votes
  for each row execute function app_private.room_votes_network_cap();
