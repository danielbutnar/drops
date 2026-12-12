import { z } from "zod";
import { moderateVideo } from "@/ai/moderate-video";
import { NotConfiguredError } from "@/lib/env";
import { json } from "@/lib/server/accounts";
import { takeToken } from "@/lib/server/rate-limit";
import { VIDEO_BUCKETS, ownsVideoPath } from "@/lib/server/video";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getServerClaims } from "@/lib/supabase/server";

/**
 * POST /api/video/check — moderation of one uploaded video before anyone else sees it.
 * Request:  { bucket, path, frames: [3 base64 JPEGs], texts?: string[] }
 * Response: { verdict: "ok" | "hold" | "unchecked", category }
 * "ok" clears it (video_checks.status = 'ok'; apply_video_check re-derives cover.cleared).
 * "unchecked" (AI unavailable) keeps it visible to its author only; the author can retry.
 */
const FRAME = z.string().min(100).max(400_000).regex(/^[A-Za-z0-9+/=]+$/);
const bodySchema = z.object({
  bucket: z.enum(VIDEO_BUCKETS),
  path: z.string().min(10).max(300),
  frames: z.array(FRAME).min(1).max(3),
  texts: z.array(z.string().max(400)).max(4).optional(),
});

type CheckRow = { status: string; category: string | null; user_id: string };
type Untyped = {
  from: (t: string) => {
    select: (c: string) => { eq: (k: string, v: string) => { eq: (k: string, v: string) => { maybeSingle: () => PromiseLike<{ data: CheckRow | null }> } } };
    update: (row: Record<string, unknown>) => { eq: (k: string, v: string) => { eq: (k: string, v: string) => PromiseLike<{ error: { message: string } | null }> } };
  };
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }>;
};

export async function POST(request: Request) {
  const claims = await getServerClaims().catch(() => null);
  if (!claims) return json({ error: "not_authenticated" }, 401);
  if (!takeToken(`video-check:${claims.userId}`, 6, 0.1)) return json({ error: "rate_limited" }, 429);

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_input" }, 400);
  const { bucket, path, frames, texts } = parsed.data;
  if (!ownsVideoPath(bucket, path, claims.userId)) return json({ error: "not_found" }, 404);

  try {
    const admin = getSupabaseAdmin() as unknown as Untyped;
    const { data: row } = await admin.from("video_checks").select("status, category, user_id").eq("bucket", bucket).eq("path", path).maybeSingle();
    if (!row || row.user_id !== claims.userId) return json({ error: "not_found" }, 404);
    if (row.status === "ok") return json({ verdict: "ok", category: null });

    const result = await moderateVideo(claims.userId, frames, texts ?? []);
    if (result.verdict !== "unchecked") {
      const { error } = await admin.from("video_checks")
        .update({ status: result.verdict, category: result.category, source: result.source, checked_at: new Date().toISOString() })
        .eq("bucket", bucket).eq("path", path);
      if (error) {
        console.error("video_checks update failed", error.message);
        return json({ verdict: "unchecked", category: null });
      }
      const applied = await admin.rpc("apply_video_check", { p_bucket: bucket, p_path: path });
      if (applied.error) console.error("apply_video_check failed", applied.error.message);
    }
    return json({ verdict: result.verdict, category: result.category });
  } catch (error) {
    if (error instanceof NotConfiguredError) return json({ error: "not_configured" }, 503);
    return json({ verdict: "unchecked", category: null });
  }
}
