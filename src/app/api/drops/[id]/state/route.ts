import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/env";
import { readRoomState } from "@/lib/server/roomVotes";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The one public read that /live phones and the stage poll. No cookies, no session: the same
 * bytes for everyone, so the CDN serves it (s-maxage=1) and a room of phones costs about one
 * database read per second. Never contains per-entry final votes before close.
 */
export async function GET(_request: Request, context: RouteContext<"/api/drops/[id]/state">) {
  const { id } = await context.params;
  const noStore = { "Cache-Control": "no-store" };
  if (!UUID_RE.test(id)) return Response.json({ error: "not_found" }, { status: 404, headers: noStore });
  if (!isSupabaseConfigured) {
    return Response.json({ error: "not_configured" }, { status: 503, headers: noStore });
  }

  const headers = {
    "Cache-Control": "public, max-age=0, s-maxage=1, stale-while-revalidate=2",
    "CDN-Cache-Control": "public, s-maxage=1, stale-while-revalidate=2",
  };
  // The room vote (device votes, no accounts) is added in the same one read (get_room_state);
  // the CDN still keeps the whole room to about one read per second.
  const room = await readRoomState(id);
  if (room === null) return Response.json({ error: "not_found" }, { status: 404, headers: noStore });
  if (room !== undefined) return Response.json(room, { headers });

  const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await supabase.rpc("get_drop_state", { p_drop_id: id });
  if (error) return Response.json({ error: "unavailable" }, { status: 503, headers: noStore });
  if (data === null) return Response.json({ error: "not_found" }, { status: 404, headers: noStore });

  return Response.json(data, { headers });
}
