import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { z } from "zod";
import { NotConfiguredError } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createServerSupabase, getServerClaims } from "@/lib/supabase/server";
import { json } from "@/lib/server/accounts";
import { clientIp, takeToken } from "@/lib/server/rate-limit";

const bodySchema = z.object({ confirm: z.string().trim().toLowerCase() });

/**
 * Delete my account (Settings, typed confirmation). Deletes the auth user; the profile and
 * everything it made (entries, votes, likes, comments, follows, notifications) cascade. Then the
 * Drop counters are recounted. Demo and partner accounts run by us can't be deleted this way.
 */
export async function POST(request: Request) {
  if (!takeToken(`delete:${clientIp(request)}`, 20, 0.2)) return json({ error: "rate_limited" }, 429);
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_input" }, 400);

  try {
    const claims = await getServerClaims();
    if (!claims) return json({ error: "not_authenticated" }, 401);
    const admin = getSupabaseAdmin();
    const { data: profile } = await admin.from("profiles").select("id, handle, demo_note, is_test, verified").eq("id", claims.userId).maybeSingle();
    if (profile && parsed.data.confirm !== profile.handle) return json({ error: "confirm_mismatch" }, 400);
    if (claims.isDemo || profile?.demo_note || profile?.verified) return json({ error: "demo_account" }, 403);

    // End every session first and clear this browser's auth cookies in this response, so the
    // browser never calls the auth server with a token for a user that no longer exists.
    await (await createServerSupabase()).auth.signOut({ scope: "global" }).catch(() => undefined);
    const { error } = await admin.auth.admin.deleteUser(claims.userId);
    if (error) return json({ error: "delete_failed" }, 500);
    // Counters on the Drops and profiles this account touched, after the response is sent.
    after(async () => {
      await (admin as unknown as SupabaseClient).rpc("recount_counters", { p_drop_id: null });
    });
    return json({ ok: true });
  } catch (error) {
    if (error instanceof NotConfiguredError) return json({ error: "not_configured" }, 503);
    return json({ error: "delete_failed" }, 500);
  }
}
