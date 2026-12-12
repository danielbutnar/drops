import { z } from "zod";
import { NotConfiguredError } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getServerClaims } from "@/lib/supabase/server";
import { json } from "@/lib/server/accounts";
import { clientIp, takeToken } from "@/lib/server/rate-limit";

const bodySchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8).max(72),
});

/** "Secure account": a guest sets a real email and password and keeps everything they made. */
export async function POST(request: Request) {
  if (!takeToken(`secure:${clientIp(request)}`, 60, 1)) return json({ error: "rate_limited" }, 429);
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return json({ error: field === "password" ? "weak_password" : "invalid_input", field }, 400);
  }

  try {
    const claims = await getServerClaims();
    if (!claims) return json({ error: "not_authenticated" }, 401);
    const admin = getSupabaseAdmin();

    const { data: profile } = await admin
      .from("profiles").select("id, is_guest").eq("id", claims.userId).maybeSingle();
    if (!profile) return json({ error: "profile_missing" }, 404);
    if (!profile.is_guest) return json({ error: "invalid_state" }, 409);

    const { error } = await admin.auth.admin.updateUserById(claims.userId, {
      email: parsed.data.email,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: { guest: false },
    });
    if (error) {
      const already = /already|registered|exists/i.test(error.message);
      return json({ error: already ? "email_taken" : "secure_failed" }, already ? 409 : 500);
    }
    await admin.from("profiles").update({ is_guest: false }).eq("id", claims.userId);
    return json({ ok: true });
  } catch (error) {
    if (error instanceof NotConfiguredError) return json({ error: "not_configured" }, 503);
    return json({ error: "secure_failed" }, 500);
  }
}
