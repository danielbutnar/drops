import { randomUUID } from "node:crypto";
import { z } from "zod";
import { NotConfiguredError } from "@/lib/env";
import { json } from "@/lib/server/accounts";
import { takeToken } from "@/lib/server/rate-limit";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getServerClaims } from "@/lib/supabase/server";
import { SOUND_BUCKET, UPLOAD_EXT } from "@/sound/model";

/**
 * POST /api/sound/upload — a signed upload URL for one short audio clip (<= 30 s, checked in the
 * browser before upload; the bucket caps the size at 6 MB and the type at audio).
 * Request:  { ext: "mp3" | "m4a" | "wav" | "ogg" | "webm" }
 * Response: { bucket, path, token, contentType }
 * The key is always in the caller's own folder: drop-sound/<user>/<uuid>.<ext>. The owner's rights
 * confirmation is stored with the Drop's sound (set_drop_sound / open_drop config.sound).
 */
const bodySchema = z.object({ ext: z.enum(Object.keys(UPLOAD_EXT) as [keyof typeof UPLOAD_EXT, ...(keyof typeof UPLOAD_EXT)[]]) });

export async function POST(request: Request) {
  const claims = await getServerClaims().catch(() => null);
  if (!claims) return json({ error: "not_authenticated" }, 401);
  if (!takeToken(`sound-upload:${claims.userId}`, 6, 0.1)) return json({ error: "rate_limited" }, 429);
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_input" }, 400);
  const { ext } = parsed.data;
  try {
    const path = `${claims.userId}/${randomUUID()}.${ext}`;
    const { data, error } = await getSupabaseAdmin().storage.from(SOUND_BUCKET).createSignedUploadUrl(path);
    if (error || !data) return json({ error: "unavailable" }, 503);
    return json({ bucket: SOUND_BUCKET, path, token: data.token, contentType: UPLOAD_EXT[ext] });
  } catch (error) {
    if (error instanceof NotConfiguredError) return json({ error: "not_configured" }, 503);
    return json({ error: "unavailable" }, 503);
  }
}
