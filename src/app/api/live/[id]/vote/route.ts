import { DEVICE_COOKIE, UUID_RE, devicePhase, landedLate, readBallot, readClock, roomAdmin, roomVoterKey } from "@/lib/server/roomVotes";
import { clientIp, takeToken } from "@/lib/server/rate-limit";

/**
 * The account-free room vote (ops/LOAD_REPORT.md §4, fix (f)). A phone on /live votes with a
 * device id: the HttpOnly `drops_device` cookie, or, the first time, the id the page keeps in
 * localStorage. One vote per device per phase; the first vote stands, so a second tap never
 * counts twice. One INSERT … ON CONFLICT DO NOTHING with the service key; no account, no
 * GoTrue, no counter or realtime write. The stage and phones see it in the cached state (1 s).
 */

const noStore = { "Cache-Control": "no-store" };

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

function deviceFor(request: Request, fromClient: unknown): { id: string; fromCookie: boolean } {
  const cookie = readCookie(request, DEVICE_COOKIE);
  if (cookie && UUID_RE.test(cookie)) return { id: cookie.toLowerCase(), fromCookie: true };
  if (typeof fromClient === "string" && UUID_RE.test(fromClient)) return { id: fromClient.toLowerCase(), fromCookie: false };
  return { id: crypto.randomUUID(), fromCookie: false };
}

function withCookie(body: unknown, device: { id: string; fromCookie: boolean }, init: ResponseInit = {}) {
  const headers = new Headers({ ...noStore, ...(init.headers as Record<string, string> | undefined) });
  if (!device.fromCookie) {
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    headers.append("Set-Cookie", `${DEVICE_COOKIE}=${device.id}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${secure}`);
  }
  return Response.json(body, { ...init, headers });
}

type Mine = { open: string | null; final: string | null; kept: boolean };

async function readMine(dropId: string, deviceId: string): Promise<Mine | null> {
  const admin = roomAdmin();
  if (!admin) return null;
  const { data, error } = await admin.from("room_votes").select("phase, entry_id, claimed_by").eq("drop_id", dropId).eq("device_id", deviceId).returns<{ phase: "open" | "final"; entry_id: string; claimed_by: string | null }[]>();
  if (error) return null;
  const mine: Mine = { open: null, final: null, kept: false };
  for (const row of data ?? []) {
    mine[row.phase] = row.entry_id;
    if (row.claimed_by) mine.kept = true;
  }
  return mine;
}

/** This device's votes on the Drop: { open, final } entry ids (or null), and whether an account kept them. */
export async function GET(request: Request, context: RouteContext<"/api/live/[id]/vote">) {
  const { id } = await context.params;
  if (!UUID_RE.test(id)) return Response.json({ error: "not_found" }, { status: 404, headers: noStore });
  const device = deviceFor(request, request.headers.get("x-drops-device"));
  if (!takeToken(`room-read:${device.id}`, 10, 1)) return Response.json({ error: "rate_limited" }, { status: 429, headers: noStore });
  const mine = await readMine(id, device.id);
  if (!mine) return Response.json({ error: "unavailable" }, { status: 503, headers: noStore });
  return withCookie({ device_id: device.id, ...mine }, device);
}

export async function POST(request: Request, context: RouteContext<"/api/live/[id]/vote">) {
  const { id } = await context.params;
  if (!UUID_RE.test(id)) return Response.json({ error: "not_found" }, { status: 404, headers: noStore });
  const body = (await request.json().catch(() => null)) as { entry_id?: unknown; device_id?: unknown } | null;
  const entryId = typeof body?.entry_id === "string" && UUID_RE.test(body.entry_id) ? body.entry_id.toLowerCase() : null;
  if (!entryId) return Response.json({ error: "invalid_input" }, { status: 400, headers: noStore });
  const device = deviceFor(request, body?.device_id);

  // Per device: a burst of 5, then one every 2 s. Per IP: sized for a whole venue behind one NAT.
  if (!takeToken(`room:${device.id}`, 5, 0.5) || !takeToken(`room-ip:${clientIp(request)}`, 3000, 60)) {
    return withCookie({ error: "rate_limited" }, device, { status: 429, headers: { "Retry-After": "2" } });
  }

  let ballot = await readBallot(id);
  if (!ballot) return Response.json({ error: "unavailable" }, { status: 503, headers: noStore });
  let phase = devicePhase(ballot);
  // A new entry or a phase change in the last second: read the ballot once more before refusing.
  const onBallot = () => (phase === "final" ? ballot!.shortlist.includes(entryId) : ballot!.entryIds.has(entryId));
  if (!phase || !onBallot()) {
    ballot = (await readBallot(id, true)) ?? ballot;
    phase = devicePhase(ballot);
  }
  if (!phase) return withCookie({ error: "voting_closed" }, device, { status: 409 });
  if (!onBallot()) return withCookie({ error: "not_on_ballot" }, device, { status: 400 });

  const admin = roomAdmin();
  if (!admin) return Response.json({ error: "not_configured" }, { status: 503, headers: noStore });
  const vote = { drop_id: id, phase, device_id: device.id, entry_id: entryId };
  const write = (row: Record<string, unknown>) => admin
    .from("room_votes")
    .upsert(row, { onConflict: "drop_id,phase,device_id", ignoreDuplicates: true })
    .select("entry_id, created_at");
  let { data, error } = await write({ ...vote, voter_key: roomVoterKey(clientIp(request)) });
  // Code deployed before its migration (no voter_key column yet): the vote still counts.
  if (error?.code === "PGRST204" && error.message.includes("voter_key")) ({ data, error } = await write(vote));
  // The database caps device votes per network in one phase (room_votes_network_cap).
  if (error?.message?.includes("room_network_cap")) return withCookie({ error: "rate_limited" }, device, { status: 429, headers: { "Retry-After": "30" } });
  if (error) return withCookie({ error: "unavailable" }, device, { status: 503 });
  const counted = (data ?? []).length === 1;
  if (counted) {
    // The ballot was read before the write: re-check the Drop now. A vote that landed after
    // Close (or after the final started) is taken back, so no number shows a vote the result never saw.
    const clock = await readClock(id);
    if (clock && landedLate(clock, phase, (data![0] as { created_at?: string }).created_at ?? null)) {
      await admin.from("room_votes").delete().eq("drop_id", id).eq("phase", phase).eq("device_id", device.id);
      return withCookie({ error: "voting_closed" }, device, { status: 409 });
    }
  }
  // Already voted in this phase: say which entry holds the vote (one read, only on a repeat).
  const votedFor = counted ? entryId : (await readMine(id, device.id))?.[phase] ?? entryId;
  return withCookie({ ok: true, counted, phase, entry_id: votedFor, device_id: device.id }, device);
}
