import type { EmailOtpType, User } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { handleFromEmail, HANDLE_RE } from "@/lib/auth/handles";
import { safeNext } from "@/lib/auth/next";
import { displayNameFromHandle } from "@/lib/server/accounts";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";

const OTP_TYPES: EmailOtpType[] = ["recovery", "email", "signup", "magiclink", "invite", "email_change"];

/**
 * An account without a profile is a new Google sign-up (email sign-ups and guests get theirs in
 * the same request that creates them). It gets a profile at once (email local part + digits) and
 * may change that handle once, in /signup (app_metadata.handle_pending, cleared by /api/auth/profile).
 */
async function ensureProfile(user: User): Promise<"existing" | "created" | "failed"> {
  const admin = getSupabaseAdmin();
  const { data: profile } = await admin.from("profiles").select("id").eq("id", user.id).maybeSingle();
  if (profile) return "existing";
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const googleName = typeof meta.full_name === "string" ? meta.full_name : typeof meta.name === "string" ? meta.name : "";
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const handle = handleFromEmail(user.email, Math.floor((attempt < 3 ? 10 : 1000) + Math.random() * (attempt < 3 ? 90 : 9000)));
    if (!HANDLE_RE.test(handle)) continue;
    const { error } = await admin.from("profiles").insert({
      id: user.id,
      handle,
      display_name: googleName.trim().slice(0, 60) || displayNameFromHandle(handle),
      avatar: { seed: handle },
    });
    if (!error) {
      await admin.auth.admin.updateUserById(user.id, { user_metadata: { handle }, app_metadata: { handle_pending: true } });
      return "created";
    }
    if (error.code !== "23505") return "failed";
  }
  return "failed";
}

/**
 * Where Supabase sends people back: Google sign-in (`?code=`, PKCE) and the password-reset mail
 * (`?code=` from the default template, or `?token_hash=&type=recovery`). Exchanges it for a
 * session cookie, then continues to `next`. A new Google account gets its profile here and
 * picks (or keeps) its username in /signup, then onboarding.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const next = safeNext(url.searchParams.get("next"));
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const to = (path: string) => NextResponse.redirect(new URL(path, url.origin));
  const failed = () => to(`/login?error=link&next=${encodeURIComponent(next === "/reset" ? "/" : next)}`);
  // Google (or Supabase) reports a refused consent or a provider error in the query.
  if (url.searchParams.get("error")) return failed();

  try {
    const supabase = await createServerSupabase();
    let user: User | null = null;
    if (code) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (error || !data.user) return failed();
      user = data.user;
    } else if (tokenHash && type && OTP_TYPES.includes(type)) {
      const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
      if (error || !data.user) return failed();
      user = data.user;
    } else {
      return failed();
    }

    if (type !== "recovery") {
      const outcome = await ensureProfile(user);
      if (outcome === "failed") return failed();
      if (outcome === "created") {
        const as = url.searchParams.get("as");
        const role = as === "fan" || as === "artist" || as === "brand" ? `&as=${as}` : "";
        return to(`/signup?via=google${role}&step=role&next=${encodeURIComponent(next)}`);
      }
    }
    return to(next);
  } catch {
    return failed();
  }
}
