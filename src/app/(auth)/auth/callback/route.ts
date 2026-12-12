import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/auth/next";
import { createServerSupabase } from "@/lib/supabase/server";

const OTP_TYPES: EmailOtpType[] = ["recovery", "email", "signup", "magiclink", "invite", "email_change"];

/**
 * Where Supabase sends people back: Google sign-in (`?code=`, PKCE) and the password-reset mail
 * (`?code=` from the default template, or `?token_hash=&type=recovery`). Exchanges it for a
 * session cookie, then continues to `next`. A Google account without a profile picks its
 * username in /signup first.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const next = safeNext(url.searchParams.get("next"));
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const to = (path: string) => NextResponse.redirect(new URL(path, url.origin));
  const failed = () => to(`/login?error=link&next=${encodeURIComponent(next === "/reset" ? "/" : next)}`);

  try {
    const supabase = await createServerSupabase();
    let userId: string | null = null;
    let provider: string | null = null;
    if (code) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (error || !data.user) return failed();
      userId = data.user.id;
      provider = typeof data.user.app_metadata?.provider === "string" ? data.user.app_metadata.provider : null;
    } else if (tokenHash && type && OTP_TYPES.includes(type)) {
      const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
      if (error || !data.user) return failed();
      userId = data.user.id;
    } else {
      return failed();
    }

    if (provider && provider !== "email") {
      const { data: profile } = await supabase.from("profiles").select("id").eq("id", userId).maybeSingle();
      if (!profile) return to(`/signup?via=google&next=${encodeURIComponent(next)}`);
    }
    return to(next);
  } catch {
    return failed();
  }
}
