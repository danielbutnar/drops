import { NotConfiguredError } from "@/lib/env";
import { json } from "@/lib/server/accounts";
import { clientIp, takeToken } from "@/lib/server/rate-limit";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKET = "event-media";
const TTL_SECONDS = 600;

/**
 * The official track of a Drop (SPEC §10): reads drops.config.audio on the server and returns a
 * short-lived signed URL into the private `event-media` bucket. The client never names a
 * storage path itself, so only files a Drop points at can be read, and only for 10 minutes.
 */
export async function GET(request: Request, context: RouteContext<"/api/clip/audio/[dropId]">) {
  const { dropId } = await context.params;
  const noStore = { "Cache-Control": "no-store" };
  if (!UUID_RE.test(dropId)) return Response.json({ error: "not_found" }, { status: 404, headers: noStore });
  if (!takeToken(`clip-audio:${clientIp(request)}`, 60, 1)) return json({ error: "rate_limited" }, 429);
  try {
    const admin = getSupabaseAdmin();
    const { data: drop } = await admin.from("drops").select("config, status").eq("id", dropId).maybeSingle();
    const audio = (drop?.config as Record<string, unknown> | null)?.audio as Record<string, unknown> | undefined;
    const path = typeof audio?.path === "string" ? audio.path.replace(/^\/+/, "") : "";
    if (!drop || drop.status === "draft" || path === "" || path.includes("..")) {
      return Response.json({ error: "not_found" }, { status: 404, headers: noStore });
    }
    const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(path, TTL_SECONDS);
    if (error || !data?.signedUrl) return Response.json({ error: "unavailable" }, { status: 503, headers: noStore });
    return Response.json(
      { url: data.signedUrl, expires_in: TTL_SECONDS, title: audio?.title ?? null, artist: audio?.artist ?? null, start_s: audio?.start_s ?? 0, bpm: audio?.bpm ?? null },
      { headers: noStore },
    );
  } catch (error) {
    if (error instanceof NotConfiguredError) return Response.json({ error: "not_configured" }, { status: 503, headers: noStore });
    return Response.json({ error: "unavailable" }, { status: 503, headers: noStore });
  }
}
