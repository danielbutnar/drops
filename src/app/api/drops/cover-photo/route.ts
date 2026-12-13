import { randomBytes } from "node:crypto";
import { moderateImage } from "@/ai/moderate";
import { NotConfiguredError } from "@/lib/env";
import { json } from "@/lib/server/accounts";
import { clientIp, takeToken } from "@/lib/server/rate-limit";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getServerClaims } from "@/lib/supabase/server";

const MAX_BYTES = 1024 * 1024;
const BUCKET = "avatars";
type ImageType = "image/webp" | "image/jpeg" | "image/png";

/** Trust the bytes, not the header: WebP, JPEG or PNG only. */
function sniff(bytes: Uint8Array): ImageType | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length > 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length > 8 && bytes[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  return null;
}

/**
 * A Drop's own photo for its For You card (/open, "How you post it"). The browser shrinks it
 * (≤ 1080 px, ≤ 1 MB) and finds its focus; Haiku vision checks the frame first, as for profile
 * photos, and a held photo is never stored. An approved one goes to the owner's own folder,
 * avatars/<user id>/cover-<random>.<ext>; the card only shows a photo from its owner's folder
 * (src/drops/cover-art.ts), so nobody can put someone else's picture on their Drop.
 */
export async function POST(request: Request) {
  if (!takeToken(`cover-photo:${clientIp(request)}`, 12, 0.05)) return json({ error: "rate_limited" }, 429);
  try {
    const claims = await getServerClaims();
    if (!claims) return json({ error: "not_authenticated" }, 401);
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length === 0) return json({ error: "invalid_input" }, 400);
    if (bytes.length > MAX_BYTES) return json({ error: "photo_too_big" }, 413);
    const type = sniff(bytes);
    if (!type) return json({ error: "photo_type" }, 415);

    const verdict = await moderateImage(claims.userId, { mediaType: type, data: Buffer.from(bytes).toString("base64") });
    if (verdict.verdict === "hold") return json({ error: "photo_held", category: verdict.category }, 422);
    if (verdict.verdict === "unavailable") return json({ error: "photo_check_unavailable" }, 503);

    const ext = type === "image/webp" ? "webp" : type === "image/png" ? "png" : "jpg";
    const path = `${claims.userId}/cover-${randomBytes(6).toString("hex")}.${ext}`;
    const { error } = await getSupabaseAdmin().storage.from(BUCKET).upload(path, bytes, { contentType: type, cacheControl: "31536000", upsert: false });
    if (error) return json({ error: "upload_failed" }, 500);
    return json({ ok: true, path });
  } catch (error) {
    if (error instanceof NotConfiguredError) return json({ error: "not_configured" }, 503);
    return json({ error: "upload_failed" }, 500);
  }
}
