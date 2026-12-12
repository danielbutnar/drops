import { NotConfiguredError } from "@/lib/env";
import { json } from "@/lib/server/accounts";
import { MEDIA_BUCKET, audioType, mediaPath } from "@/lib/server/media";
import { clientIp, takeToken } from "@/lib/server/rate-limit";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

/**
 * GET /api/media/<path>: the audio bytes of one file in the private `event-media` bucket,
 * proxied same-origin (no redirect to storage), so fetch, decodeAudioData, <audio> and
 * MediaRecorder capture never meet CORS. Streams the body and honours Range (Safari's <audio>
 * needs 206). The secret key stays on the server; the signed URL lives for 60 s and never
 * leaves it.
 */
export async function GET(request: Request, context: RouteContext<"/api/media/[...path]">) {
  const { path: segments } = await context.params;
  const path = mediaPath(segments);
  if (!path) return json({ error: "not_found" }, 404);
  if (!takeToken(`media:${clientIp(request)}`, 120, 2)) return json({ error: "rate_limited" }, 429);
  try {
    const { data, error } = await getSupabaseAdmin().storage.from(MEDIA_BUCKET).createSignedUrl(path, 60);
    if (error || !data?.signedUrl) return json({ error: "not_found" }, 404);
    const range = request.headers.get("range");
    const upstream = await fetch(data.signedUrl, { headers: range ? { Range: range } : {}, cache: "no-store" });
    if (upstream.status === 416) {
      return new Response(null, { status: 416, headers: { "Content-Range": upstream.headers.get("content-range") ?? "bytes */0" } });
    }
    if (!upstream.ok || !upstream.body) return json({ error: upstream.status === 400 || upstream.status === 404 ? "not_found" : "unavailable" }, upstream.status === 400 || upstream.status === 404 ? 404 : 502);
    const headers = new Headers({
      "Content-Type": audioType(path) ?? "application/octet-stream",
      "Accept-Ranges": "bytes",
      // Audio files are replaced rarely and under new names; an hour in the browser, a day at the edge.
      "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
    });
    for (const name of ["content-length", "content-range", "etag", "last-modified"]) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status === 206 ? 206 : 200, headers });
  } catch (error) {
    if (error instanceof NotConfiguredError) return json({ error: "not_configured" }, 503);
    return json({ error: "unavailable" }, 503);
  }
}
