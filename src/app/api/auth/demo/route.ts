import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { NotConfiguredError } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { handleSchema, json } from "@/lib/server/accounts";
import { clientIp, takeToken } from "@/lib/server/rate-limit";

function keyMatches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Demo login for the pitch: GET /api/auth/demo?key=<DEMO_LOGIN_KEY>&as=<handle>.
 * Works only with the secret key in the URL, and only for accounts whose auth user carries
 * app_metadata.demo = true (set by the seed). Signs in on the server and redirects home.
 */
export async function GET(request: Request) {
  if (!takeToken(`demo:${clientIp(request)}`, 20, 0.2)) return json({ error: "rate_limited" }, 429);

  const url = new URL(request.url);
  const expected = process.env.DEMO_LOGIN_KEY ?? "";
  const given = url.searchParams.get("key") ?? "";
  // Without a configured key, or with a wrong one, this route does not exist.
  if (expected.length < 12 || !keyMatches(given, expected)) return json({ error: "not_found" }, 404);

  const handle = handleSchema.safeParse(url.searchParams.get("as") ?? "");
  if (!handle.success) return json({ error: "invalid_input" }, 400);

  try {
    const admin = getSupabaseAdmin();
    const { data: profile } = await admin
      .from("profiles").select("id").eq("handle", handle.data).maybeSingle();
    if (!profile) return json({ error: "not_found" }, 404);

    const { data: found } = await admin.auth.admin.getUserById(profile.id);
    const user = found?.user;
    if (!user?.email || user.app_metadata?.demo !== true) return json({ error: "not_found" }, 404);

    const { data: link, error: linkError } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email: user.email,
    });
    const tokenHash = link?.properties?.hashed_token;
    if (linkError || !tokenHash) return json({ error: "login_failed" }, 500);

    const supabase = await createServerSupabase();
    let { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
    if (error) ({ error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" }));
    if (error) return json({ error: "login_failed" }, 500);

    const next = url.searchParams.get("next") ?? "/";
    const target = next.startsWith("/") && !next.startsWith("//") ? next : "/";
    return NextResponse.redirect(new URL(target, url.origin), { status: 303 });
  } catch (error) {
    if (error instanceof NotConfiguredError) return json({ error: "not_configured" }, 503);
    return json({ error: "login_failed" }, 500);
  }
}
