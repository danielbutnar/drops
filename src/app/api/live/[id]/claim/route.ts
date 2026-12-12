import { DEVICE_COOKIE, UUID_RE, roomAdmin } from "@/lib/server/roomVotes";
import { takeToken } from "@/lib/server/rate-limit";
import { createServerSupabase } from "@/lib/supabase/server";

/**
 * "Keep it on your profile" (ops/PRODUCT_MODEL.md §4.5): the signed-in caller claims this
 * device's room votes on the Drop. The account becomes a voter of the Drop (the Voted moment and
 * every later notification); the device stops counting as a separate person. Idempotent.
 * The device is the HttpOnly `drops_device` cookie (the page's localStorage copy only when the
 * cookie is missing, as on the vote route).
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

export async function POST(request: Request, context: RouteContext<"/api/live/[id]/claim">) {
  const { id } = await context.params;
  if (!UUID_RE.test(id)) return Response.json({ error: "not_found" }, { status: 404, headers: noStore });
  let body: { device_id?: unknown } = {};
  try {
    body = (await request.json()) as { device_id?: unknown };
  } catch {
    // no body: the cookie decides
  }
  const cookie = readCookie(request, DEVICE_COOKIE);
  const device = cookie && UUID_RE.test(cookie) ? cookie : typeof body.device_id === "string" && UUID_RE.test(body.device_id) ? body.device_id : null;
  if (!device) return Response.json({ error: "invalid_input" }, { status: 400, headers: noStore });

  const supabase = await createServerSupabase();
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) return Response.json({ error: "not_authenticated" }, { status: 401, headers: noStore });
  if (!takeToken(`room-claim:${user.id}`, 5, 0.2)) return Response.json({ error: "rate_limited" }, { status: 429, headers: noStore });

  const admin = roomAdmin();
  if (!admin) return Response.json({ error: "unavailable" }, { status: 503, headers: noStore });
  const { data, error } = await admin.rpc("claim_room_votes", { p_drop_id: id, p_device_id: device.toLowerCase(), p_user_id: user.id });
  if (error) return Response.json({ error: "unavailable" }, { status: 503, headers: noStore });
  return Response.json({ ok: true, claimed: Number(data ?? 0) }, { headers: noStore });
}
