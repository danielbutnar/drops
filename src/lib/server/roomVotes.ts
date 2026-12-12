import "server-only";
import { createHmac } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "@/lib/env";
import type { DropState } from "@/lib/types";

/**
 * The account-free room vote (ops/LOAD_REPORT.md §4, fix (f)), server side. Phones on /live vote
 * with a device id; the vote is one INSERT into room_votes. The state the stage and phones poll
 * (cached 1 s at the CDN) gets the room's tally added here, so a room of phones costs about one
 * read per second, and no vote writes drops, drop_tallies, drop_participants or realtime.
 */

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DEVICE_COOKIE = "drops_device";

let client: SupabaseClient | null | undefined;
/** Untyped service client (room_votes and room_tally are not in the generated types). */
export function roomAdmin(): SupabaseClient | null {
  if (client !== undefined) return client;
  const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  client = SUPABASE_URL && secret ? createClient(SUPABASE_URL, secret, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }) : null;
  return client;
}

/**
 * The network a room vote comes from, as room_votes.voter_key: a keyed hash of the IP address
 * (never the address itself). The database caps device votes per key, Drop and phase.
 */
export function roomVoterKey(ip: string): string {
  const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  return createHmac("sha256", `room-voter:${secret}`).update(roomNetwork(ip)).digest("hex").slice(0, 32);
}

/**
 * The network of an address: an IPv4 address as it is, an IPv6 address as its /64 (one home,
 * phone or venue network; the addresses inside it are the holder's to choose).
 */
export function roomNetwork(ip: string): string {
  const addr = ip.trim().replace(/^\[|\]$/g, "").replace(/%.*$/, "").toLowerCase();
  if (!addr.includes(":")) return addr;
  const mapped = /^(?:0*:)*ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(addr); // ::ffff:a.b.c.d is IPv4
  if (mapped) return mapped[1];
  const [head, tail] = addr.split("::");
  const left = head ? head.split(":") : [];
  const right = tail !== undefined && tail !== "" ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups.slice(0, 4).map((g) => (g.replace(/^0+(?=.)/, "") || "0")).join(":")}::/64`;
}

/**
 * The state /live and the stage poll, with the room's device votes added (get_room_state: one
 * round trip, service role). `undefined` when the service read is unavailable: the caller then
 * serves plain get_drop_state.
 */
export async function readRoomState(dropId: string): Promise<DropState | null | undefined> {
  const admin = roomAdmin();
  if (!admin) return undefined;
  const { data, error } = await admin.rpc("get_room_state", { p_drop_id: dropId });
  if (error) return undefined;
  return (data as DropState | null) ?? null;
}

type Ballot = { status: string; phase: string; shortlist: string[]; entryIds: Set<string>; at: number };
const ballots = new Map<string, Ballot>();

/** The Drop's ballot, memoised 1 s per server instance (a room's votes don't each read the Drop). */
export async function readBallot(dropId: string, fresh = false): Promise<Ballot | null> {
  const cached = ballots.get(dropId);
  if (cached && !fresh && Date.now() - cached.at < 1000) return cached;
  const admin = roomAdmin();
  if (!admin) return null;
  const [d, e] = await Promise.all([
    admin.from("drops").select("status, phase, final_shortlist").eq("id", dropId).maybeSingle<{ status: string; phase: string; final_shortlist: string[] | null }>(),
    admin.from("entries").select("id").eq("drop_id", dropId).eq("status", "published").limit(2000).returns<{ id: string }[]>(),
  ]);
  if (d.error || !d.data) return null;
  const ballot: Ballot = { status: d.data.status, phase: d.data.phase, shortlist: d.data.final_shortlist ?? [], entryIds: new Set((e.data ?? []).map((row) => row.id)), at: Date.now() };
  ballots.set(dropId, ballot);
  if (ballots.size > 500) for (const [k, b] of ballots) if (Date.now() - b.at > 60_000) ballots.delete(k);
  return ballot;
}

type Clock = { status: string; phase: string; final_started_at: string | null; closed_at: string | null };

/** The Drop's status, read fresh: the check after a vote's write (one primary-key read per counted vote). */
export async function readClock(dropId: string): Promise<Clock | null> {
  const admin = roomAdmin();
  if (!admin) return null;
  const { data, error } = await admin.from("drops").select("status, phase, final_started_at, closed_at").eq("id", dropId).maybeSingle<Clock>();
  return error ? null : data;
}

/**
 * A vote that landed after its phase ended (the write was slow: the ballot said open, the Drop
 * closed while the INSERT waited). The Close never counted it, so it must not count anywhere.
 * Only a vote whose write began after the phase ended is late; one that began before may have
 * been counted, and stays (a window of milliseconds either way).
 */
export function landedLate(clock: Clock, phase: "open" | "final", votedAt: string | null): boolean {
  if (devicePhase(clock) === phase) return false;
  const ends = phase === "open" ? [clock.final_started_at, clock.closed_at] : [clock.closed_at];
  const end = Math.min(...ends.map((t) => (t ? Date.parse(t) : Infinity)));
  if (!Number.isFinite(end)) return true; // Out of its phase with no recorded end (e.g. removed): not counted.
  const at = votedAt ? Date.parse(votedAt) : NaN;
  return Number.isFinite(at) && at > end;
}

export function devicePhase(ballot: Pick<Ballot, "status" | "phase">): "open" | "final" | null {
  if (ballot.status === "live" && ballot.phase === "open") return "open";
  if (ballot.status === "finalists" && ballot.phase === "final") return "final";
  return null;
}
