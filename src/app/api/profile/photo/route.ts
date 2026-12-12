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

function photoOf(avatar: unknown): string | null {
  const photo = avatar && typeof avatar === "object" ? (avatar as Record<string, unknown>).photo : null;
  return typeof photo === "string" ? photo : null;
}

/**
 * Profile photo (PRODUCT_MODEL §2). The browser crops to a square and sends the image bytes
 * (≤ 1 MB). Haiku vision checks the frame first; a held photo is never stored. An approved one
 * goes to avatars/<user id>/<random>.<ext> and profiles.avatar.photo; the previous one is removed.
 */
export async function POST(request: Request) {
  if (!takeToken(`photo:${clientIp(request)}`, 12, 0.05)) return json({ error: "rate_limited" }, 429);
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

    const admin = getSupabaseAdmin();
    const { data: profile } = await admin.from("profiles").select("avatar").eq("id", claims.userId).maybeSingle();
    if (!profile) return json({ error: "invalid_state" }, 409);
    const ext = type === "image/webp" ? "webp" : type === "image/png" ? "png" : "jpg";
    const path = `${claims.userId}/${randomBytes(6).toString("hex")}.${ext}`;
    const { error: uploadError } = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: type, cacheControl: "31536000", upsert: false });
    if (uploadError) return json({ error: "update_failed" }, 500);

    const avatar = { ...((profile.avatar as Record<string, unknown> | null) ?? {}), photo: path };
    const { error } = await admin.from("profiles").update({ avatar }).eq("id", claims.userId);
    if (error) {
      await admin.storage.from(BUCKET).remove([path]);
      return json({ error: "update_failed" }, 500);
    }
    const previous = photoOf(profile.avatar);
    if (previous && previous.startsWith(`${claims.userId}/`)) await admin.storage.from(BUCKET).remove([previous]);
    return json({ ok: true, photo: path });
  } catch (error) {
    if (error instanceof NotConfiguredError) return json({ error: "not_configured" }, 503);
    return json({ error: "update_failed" }, 500);
  }
}

/** Remove the photo: the illustrated face (or the organiser's mark) shows again. */
export async function DELETE(request: Request) {
  if (!takeToken(`photo:${clientIp(request)}`, 12, 0.05)) return json({ error: "rate_limited" }, 429);
  try {
    const claims = await getServerClaims();
    if (!claims) return json({ error: "not_authenticated" }, 401);
    const admin = getSupabaseAdmin();
    const { data: profile } = await admin.from("profiles").select("avatar").eq("id", claims.userId).maybeSingle();
    if (!profile) return json({ error: "invalid_state" }, 409);
    const previous = photoOf(profile.avatar);
    const rest = { ...((profile.avatar as Record<string, unknown> | null) ?? {}) };
    delete rest.photo;
    const { error } = await admin.from("profiles").update({ avatar: rest as never }).eq("id", claims.userId);
    if (error) return json({ error: "update_failed" }, 500);
    if (previous && previous.startsWith(`${claims.userId}/`)) await admin.storage.from(BUCKET).remove([previous]);
    return json({ ok: true });
  } catch (error) {
    if (error instanceof NotConfiguredError) return json({ error: "not_configured" }, 503);
    return json({ error: "update_failed" }, 500);
  }
}
