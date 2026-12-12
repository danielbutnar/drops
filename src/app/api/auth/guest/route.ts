import { z } from "zod";
import { NotConfiguredError } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import {
  displayNameFromHandle, generateGuestHandle, joinedViaSchema, json, randomPassword,
} from "@/lib/server/accounts";
import { clientIp, takeToken } from "@/lib/server/rate-limit";

const bodySchema = z.object({ joined_via: joinedViaSchema }).optional();

/**
 * One-tap / action-first join: a real account with a generated handle, a synthetic email and a
 * random password, returned exactly once. The browser signs in with them and keeps them;
 * "Secure account" later swaps in a real email and password (POST /api/auth/secure).
 * Never Supabase anonymous sign-ins (30 per hour per IP).
 */
export async function POST(request: Request) {
  // A room of phones behind one IP, plus the load test (150 joins in 60 s).
  if (!takeToken(`guest:${clientIp(request)}`, 400, 5)) return json({ error: "rate_limited" }, 429);

  const raw: unknown = await request.json().catch(() => undefined);
  const parsed = bodySchema.safeParse(raw ?? undefined);
  const joinedVia = parsed.success ? (parsed.data?.joined_via ?? null) : null;

  try {
    const admin = getSupabaseAdmin();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const handle = generateGuestHandle();
      const email = `${handle}@guest.drops.local`;
      const password = randomPassword();

      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { handle, guest: true },
      });
      if (createError || !created.user) {
        if (/already|registered|exists/i.test(createError?.message ?? "")) continue;
        return json({ error: "join_failed" }, 500);
      }

      const { error: profileError } = await admin.from("profiles").insert({
        id: created.user.id,
        handle,
        display_name: displayNameFromHandle(handle),
        avatar: { seed: handle },
        is_guest: true,
        joined_via: joinedVia,
      });
      if (profileError) {
        await admin.auth.admin.deleteUser(created.user.id);
        // Taken, or a generated handle that happens to hit the blocklist: draw another.
        if (profileError.code === "23505" || profileError.message === "handle_blocked") continue;
        return json({ error: "join_failed" }, 500);
      }
      return json({ ok: true, user_id: created.user.id, handle, email, password });
    }
    return json({ error: "join_failed" }, 500);
  } catch (error) {
    if (error instanceof NotConfiguredError) return json({ error: "not_configured" }, 503);
    return json({ error: "join_failed" }, 500);
  }
}
