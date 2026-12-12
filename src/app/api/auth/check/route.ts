import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { NotConfiguredError } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { json } from "@/lib/server/accounts";
import { clientIp, takeToken } from "@/lib/server/rate-limit";

const bodySchema = z.object({ email: z.string().trim().toLowerCase().email().max(254) });

/**
 * Sign-up step 1: is this email already registered? Answers only `taken`, rate-limited per IP
 * (the same fact the sign-up route reveals anyway with `email_taken`).
 */
export async function POST(request: Request) {
  if (!takeToken(`check:${clientIp(request)}`, 60, 1)) return json({ error: "rate_limited" }, 429);
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_email" }, 400);
  try {
    // The function is not in the generated types (slice 7 migration); call it untyped.
    const admin = getSupabaseAdmin() as unknown as SupabaseClient;
    const { data, error } = await admin.rpc("auth_email_taken", { p_email: parsed.data.email });
    if (error) return json({ error: "check_failed" }, 500);
    return json({ taken: data === true });
  } catch (error) {
    if (error instanceof NotConfiguredError) return json({ error: "not_configured" }, 503);
    return json({ error: "check_failed" }, 500);
  }
}
