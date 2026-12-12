import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { NotConfiguredError, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getServerClaims } from "@/lib/supabase/server";
import { json } from "@/lib/server/accounts";
import { clientIp, takeToken } from "@/lib/server/rate-limit";

const bodySchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  current_password: z.string().min(1).max(72),
});

/**
 * Settings → Change email. Asks for the current password (checked here, not trusted from the
 * browser), then sets the new address. Like sign-up, no confirmation mail: the default mailer
 * can't send one reliably (UX audit #28, a named gap).
 */
export async function POST(request: Request) {
  if (!takeToken(`email:${clientIp(request)}`, 20, 0.2)) return json({ error: "rate_limited" }, 429);
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.path[0] === "email" ? "invalid_email" : "invalid_input" }, 400);

  try {
    const claims = await getServerClaims();
    if (!claims) return json({ error: "not_authenticated" }, 401);
    const admin = getSupabaseAdmin();
    const { data: auth } = await admin.auth.admin.getUserById(claims.userId);
    const user = auth.user;
    if (!user?.email) return json({ error: "invalid_state" }, 409);
    const { data: profile } = await admin.from("profiles").select("is_guest").eq("id", claims.userId).maybeSingle();
    if (profile?.is_guest) return json({ error: "invalid_state" }, 409);
    if (parsed.data.email === user.email.toLowerCase()) return json({ ok: true });

    // Check the current password with a throwaway client, then end that extra session.
    const probe = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error: signInError } = await probe.auth.signInWithPassword({ email: user.email, password: parsed.data.current_password });
    if (signInError) return json({ error: "invalid_credentials" }, 401);
    await probe.auth.signOut({ scope: "local" }).catch(() => undefined);

    const { data: taken } = await (admin as unknown as SupabaseClient).rpc("auth_email_taken", { p_email: parsed.data.email });
    if (taken === true) return json({ error: "email_taken" }, 409);
    const { error } = await admin.auth.admin.updateUserById(claims.userId, { email: parsed.data.email, email_confirm: true });
    if (error) {
      const already = /already|registered|exists/i.test(error.message);
      return json({ error: already ? "email_taken" : "update_failed" }, already ? 409 : 500);
    }
    return json({ ok: true });
  } catch (error) {
    if (error instanceof NotConfiguredError) return json({ error: "not_configured" }, 503);
    return json({ error: "update_failed" }, 500);
  }
}
