import { z } from "zod";
import { moderate } from "@/ai/moderate";
import { NotConfiguredError } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getServerClaims } from "@/lib/supabase/server";
import { displayNameFromHandle, handleSchema, joinedViaSchema, json } from "@/lib/server/accounts";
import { clientIp, takeToken } from "@/lib/server/rate-limit";

const bodySchema = z.object({ handle: handleSchema, joined_via: joinedViaSchema });

const spaced = (handle: string) => handle.replace(/[_.-]+/g, " ");

function failure(error: { code?: string; message: string }) {
  // 200 with an error code: an expected refusal, not a failure (no console error).
  if (error.message === "handle_blocked" || error.message === "content_blocked") return json({ error: error.message });
  const taken = error.code === "23505";
  return json({ error: taken ? "handle_taken" : "signup_failed" }, taken ? 409 : 500);
}

/**
 * Google sign-up, username step: keep or change the handle /auth/callback derived from the
 * email. Only once, right after that sign-up (app_metadata.handle_pending, set by the callback;
 * handles appear in credits, so they don't change later). Creates the profile if the callback
 * could not.
 */
export async function POST(request: Request) {
  if (!takeToken(`profile:${clientIp(request)}`, 60, 1)) return json({ error: "rate_limited" }, 429);
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_input", field: parsed.error.issues[0]?.path[0] }, 400);

  try {
    const claims = await getServerClaims();
    if (!claims) return json({ error: "not_authenticated" }, 401);
    const admin = getSupabaseAdmin();
    const { data: auth } = await admin.auth.admin.getUserById(claims.userId);
    if (!auth.user) return json({ error: "not_authenticated" }, 401);
    const pending = auth.user.app_metadata?.handle_pending === true;

    const { handle, joined_via } = parsed.data;
    const { data: existing } = await admin.from("profiles").select("id, handle").eq("id", claims.userId).maybeSingle();
    if (existing) {
      if (existing.handle === handle && !pending) return json({ ok: true, handle });
      if (!pending) return json({ error: "invalid_state" }, 409);
      if (existing.handle !== handle) {
        if ((await moderate(claims.userId, "handle", [spaced(handle)])).verdict === "hold") return json({ error: "handle_blocked" });
        const { error } = await admin.from("profiles").update({ handle }).eq("id", claims.userId);
        if (error) return failure(error);
      }
    } else {
      const { error } = await admin.from("profiles").insert({
        id: claims.userId, handle, display_name: displayNameFromHandle(handle), avatar: { seed: handle }, joined_via: joined_via ?? null,
      });
      if (error) return failure(error);
      // The AI check needs the profile for its spend guard: insert, check, and undo on a hold.
      if ((await moderate(claims.userId, "handle", [spaced(handle)])).verdict === "hold") {
        await admin.from("profiles").delete().eq("id", claims.userId);
        return json({ error: "handle_blocked" });
      }
    }
    await admin.auth.admin.updateUserById(claims.userId, { user_metadata: { handle }, app_metadata: { handle_pending: false } });
    return json({ ok: true, handle });
  } catch (error) {
    if (error instanceof NotConfiguredError) return json({ error: "not_configured" }, 503);
    return json({ error: "signup_failed" }, 500);
  }
}
