import { z } from "zod";
import { moderate } from "@/ai/moderate";
import { NotConfiguredError } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { handleSchema, joinedViaSchema, json } from "@/lib/server/accounts";
import { clientIp, takeToken } from "@/lib/server/rate-limit";

const bodySchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8).max(72),
  handle: handleSchema,
  display_name: z.string().trim().min(1).max(60).optional(),
  joined_via: joinedViaSchema,
  /** "I'm here as" (sign-up step 1). Organiser kinds beyond these are set by the organisers. */
  kind: z.enum(["fan", "artist", "brand"]).optional(),
});

/**
 * Creates a confirmed user and its profile with the secret key (no email round trip, so thirty
 * judges behind one IP can sign up at once). The browser then calls signInWithPassword.
 */
export async function POST(request: Request) {
  // Generous: a whole venue shares one IP.
  if (!takeToken(`signup:${clientIp(request)}`, 120, 2)) return json({ error: "rate_limited" }, 429);

  const raw: unknown = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return json({ error: field === "password" ? "weak_password" : "invalid_input", field }, 400);
  }
  const { email, password, handle, display_name, joined_via, kind } = parsed.data;

  try {
    const admin = getSupabaseAdmin();
    const { data: taken } = await admin.from("profiles").select("id").eq("handle", handle).maybeSingle();
    if (taken) return json({ error: "handle_taken" }, 409);

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { handle },
    });
    if (createError || !created.user) {
      const already = /already|registered|exists/i.test(createError?.message ?? "");
      return json({ error: already ? "email_taken" : "signup_failed" }, already ? 409 : 500);
    }

    const { error: profileError } = await admin.from("profiles").insert({
      id: created.user.id,
      handle,
      // The name defaults to the handle as typed (UX audit #19); onboarding asks for a real one.
      display_name: display_name ?? handle,
      avatar: { seed: handle },
      kind: kind ?? "fan",
      joined_via: joined_via ?? null,
    });
    if (profileError) {
      // Leave no account without a profile behind.
      await admin.auth.admin.deleteUser(created.user.id);
      const blocked = profileError.message === "handle_blocked" || profileError.message === "content_blocked" ? profileError.message : null;
      // 200 with an error code: an expected refusal, not a failure (no console error).
      if (blocked) return json({ error: blocked });
      return json({ error: profileError.code === "23505" ? "handle_taken" : "signup_failed" },
        profileError.code === "23505" ? 409 : 500);
    }
    // Handles show in credits and on the stage: the AI check (the blocklist already ran in the
    // database). It needs the profile for its spend guard, so it runs right after the insert.
    const check = await moderate(created.user.id, "handle", [handle.replace(/[_.-]+/g, " ")]);
    if (check.verdict === "hold") {
      await admin.auth.admin.deleteUser(created.user.id);
      return json({ error: "handle_blocked" });
    }
    return json({ ok: true, user_id: created.user.id, handle });
  } catch (error) {
    if (error instanceof NotConfiguredError) return json({ error: "not_configured" }, 503);
    return json({ error: "signup_failed" }, 500);
  }
}
