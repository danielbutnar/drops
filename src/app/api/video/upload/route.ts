import { randomUUID } from "node:crypto";
import { z } from "zod";
import { NotConfiguredError } from "@/lib/env";
import { json } from "@/lib/server/accounts";
import { takeToken } from "@/lib/server/rate-limit";
import { VIDEO_BUCKETS, VIDEO_EXT, posterKey } from "@/lib/server/video";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getServerClaims } from "@/lib/supabase/server";

/**
 * POST /api/video/upload — signed upload URLs for one short video and its poster.
 * Request:  { bucket: "drop-video" | "ugc-video", ext: "mp4" | "webm" | "mov", drop_id? }
 * Response: { bucket, video: { path, token }, poster: { path, token } }
 * The browser uploads straight to Storage (no 4.5 MB function body limit) with
 * uploadToSignedUrl; the keys are always in the caller's own folder. The video starts
 * 'unchecked' in video_checks: nobody else sees it until POST /api/video/check clears it.
 */
const bodySchema = z.object({
  bucket: z.enum(VIDEO_BUCKETS),
  ext: z.enum(["mp4", "webm", "mov"]),
  drop_id: z.guid().optional(),
});

export async function POST(request: Request) {
  const claims = await getServerClaims().catch(() => null);
  if (!claims) return json({ error: "not_authenticated" }, 401);
  if (!takeToken(`video-upload:${claims.userId}`, 6, 0.1)) return json({ error: "rate_limited" }, 429);

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_input" }, 400);
  const { bucket, ext, drop_id: dropId } = parsed.data;

  try {
    const admin = getSupabaseAdmin();
    if (bucket === "ugc-video") {
      if (!dropId) return json({ error: "invalid_input" }, 400);
      const { data: drop } = await admin.from("drops").select("id, status, phase").eq("id", dropId).maybeSingle();
      if (!drop) return json({ error: "not_found" }, 404);
      if (drop.status !== "live" || drop.phase !== "open") return json({ error: "drop_not_live" }, 409);
    }
    const id = randomUUID();
    const path = bucket === "drop-video" ? `${claims.userId}/${id}.${ext}` : `${dropId}/${claims.userId}/${id}.${ext}`;
    const poster = posterKey(path);
    const storage = admin.storage.from(bucket);
    const [video, still] = await Promise.all([storage.createSignedUploadUrl(path), storage.createSignedUploadUrl(poster)]);
    if (video.error || still.error || !video.data || !still.data) return json({ error: "unavailable" }, 503);

    const table = (admin as unknown as {
      from: (t: string) => { insert: (row: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }> };
    }).from("video_checks");
    const { error } = await table.insert({ bucket, path, user_id: claims.userId, poster_path: poster, status: "unchecked" });
    if (error) {
      console.error("video_checks insert failed", error.message);
      return json({ error: "unavailable" }, 503);
    }
    return json({
      bucket,
      contentType: VIDEO_EXT[ext],
      video: { path, token: video.data.token },
      poster: { path: poster, token: still.data.token },
    });
  } catch (error) {
    if (error instanceof NotConfiguredError) return json({ error: "not_configured" }, 503);
    return json({ error: "unavailable" }, 503);
  }
}
