"use client";

import { safeNext } from "@/lib/auth/next";
import { AppError } from "@/lib/errors";
import { getSupabase } from "@/lib/supabase/browser";

const GUEST_KEY = "drops.guest";
const VIA_KEY = "drops.via";

type GuestCredentials = { email: string; password: string; handle: string };
export type AccountResult = { userId: string; created: boolean; handle?: string };

async function postJson(path: string, body: unknown): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
  } catch {
    throw new AppError("network");
  }
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  // An expected refusal can come as a 200 with an error code (no console error in the browser).
  if (!response.ok || typeof data.error === "string") throw new AppError(typeof data.error === "string" ? data.error : "unknown");
  return data;
}

/**
 * Attribution: remember how this browser first arrived (`drop:<id>`, `entry:<id>`,
 * `share:<id>`). The first account created here stores it in profiles.joined_via.
 */
export function rememberArrival(via: string): void {
  try {
    if (!window.sessionStorage.getItem(VIA_KEY)) window.sessionStorage.setItem(VIA_KEY, via);
  } catch {
    // Storage can be blocked; attribution is best effort.
  }
}
function arrival(): string | null {
  try {
    return window.sessionStorage.getItem(VIA_KEY);
  } catch {
    return null;
  }
}

function readGuest(): GuestCredentials | null {
  try {
    const raw = window.localStorage.getItem(GUEST_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GuestCredentials>;
    return parsed.email && parsed.password && parsed.handle ? (parsed as GuestCredentials) : null;
  } catch {
    return null;
  }
}
function forgetGuest(): void {
  try {
    window.localStorage.removeItem(GUEST_KEY);
  } catch {
    // ignore
  }
}

async function signIn(email: string, password: string): Promise<string> {
  const { data, error } = await getSupabase().auth.signInWithPassword({ email, password });
  if (error || !data.user) throw error ?? new AppError("invalid_credentials");
  return data.user.id;
}

export async function signUp(input: { email: string; password: string; handle: string; kind?: "fan" | "artist" | "brand" }): Promise<string> {
  await postJson("/api/auth/signup", { ...input, joined_via: arrival() });
  // A real account replaces any guest this browser kept.
  forgetGuest();
  return signIn(input.email.trim().toLowerCase(), input.password);
}

export async function logIn(input: { email: string; password: string }): Promise<string> {
  const userId = await signIn(input.email.trim().toLowerCase(), input.password);
  forgetGuest();
  return userId;
}

export async function logOut(): Promise<void> {
  await getSupabase().auth.signOut();
}

/** Is there an account with this email? (Sign-up step 1: "Log in instead?") */
export async function isEmailTaken(email: string): Promise<boolean> {
  // A courtesy check: after 4 s, go on (the sign-up itself still refuses a taken email).
  const timeout = new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), 4_000));
  const check = postJson("/api/auth/check", { email: email.trim().toLowerCase() }).then((data) => data.taken === true);
  return Promise.race([check, timeout]);
}

/** "Forgot password?": Supabase mails a link that lands on /auth/callback, then /reset. */
export async function sendPasswordReset(email: string): Promise<void> {
  const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent("/reset")}`;
  const { error } = await getSupabase().auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo });
  if (!error) return;
  const code = (error as { code?: string }).code ?? "";
  if (code === "email_address_invalid") throw new AppError("mail_invalid");
  if (code === "over_email_send_rate_limit" || error.status === 429) throw new AppError("mail_limit");
  // e.g. email_address_not_authorized: the mailer can't reach this address right now.
  throw new AppError("mail_unavailable");
}

/** /reset: the recovery link signed this browser in; set the new password. */
export async function setNewPassword(password: string): Promise<void> {
  const { error } = await getSupabase().auth.updateUser({ password });
  if (error) {
    if (/should be different|same/i.test(error.message)) throw new AppError("same_password");
    if (/session|not authenticated|jwt/i.test(error.message)) throw new AppError("reset_expired");
    throw error;
  }
}

/** Google sign-in (behind NEXT_PUBLIC_AUTH_GOOGLE=1). New Google users pick a username next. */
export async function signInWithGoogle(next: string, as?: "fan" | "artist" | "brand"): Promise<void> {
  // The role picked before Google ("I'm here as") rides along, so the username step keeps it.
  const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext(next))}${as ? `&as=${as}` : ""}`;
  const { error } = await getSupabase().auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
  if (error) throw error;
}

/** Google users: create the profile for the signed-in account (handle chosen in /signup). */
export async function completeProfile(handle: string): Promise<void> {
  await postJson("/api/auth/profile", { handle, joined_via: arrival() });
}

let joining: Promise<{ userId: string; handle: string }> | null = null;

/**
 * Guest account ("Continue as guest", and the one-tap button on /live). Reuses the guest this
 * browser already created (credentials kept in localStorage) before asking the server for a new
 * one. Concurrent calls share one request. Never called silently: always behind a tap.
 */
export function joinAsGuest(): Promise<{ userId: string; handle: string }> {
  joining ??= (async () => {
    const kept = readGuest();
    if (kept) {
      try {
        return { userId: await signIn(kept.email, kept.password), handle: kept.handle };
      } catch {
        forgetGuest();
      }
    }
    const created = await postJson("/api/auth/guest", { joined_via: arrival() });
    const creds: GuestCredentials = {
      email: String(created.email),
      password: String(created.password),
      handle: String(created.handle),
    };
    try {
      window.localStorage.setItem(GUEST_KEY, JSON.stringify(creds));
    } catch {
      // Without storage the guest lasts as long as the session cookie.
    }
    return { userId: await signIn(creds.email, creds.password), handle: creds.handle };
  })().finally(() => {
    joining = null;
  });
  return joining;
}

// --- the join gate --------------------------------------------------------------------------------

/** What the signed-out person just tried to do; picks the join sheet's copy. */
export type JoinIntent = "vote" | "like" | "enter" | "remix" | "follow" | "comment" | "spark" | "ideas" | "open" | "keep" | "default";
type JoinGate = (intent: JoinIntent) => Promise<AccountResult>;

let gate: JoinGate | null = null;
let lastIntent: { intent: JoinIntent; at: number } | null = null;

/** The join sheet registers itself here (src/components/auth/JoinSheet.tsx). */
export function registerJoinGate(next: JoinGate): () => void {
  gate = next;
  return () => {
    if (gate === next) gate = null;
  };
}

/** Recorded by the join sheet's click listener: the tap that led to ensureAccount(). */
export function noteIntent(intent: JoinIntent): void {
  lastIntent = { intent, at: Date.now() };
}

/**
 * Every Vote / Like / Enter / Remix / Follow / Comment mutation calls this first. Signed in:
 * returns the user id. Signed out: opens the "Join Drops to …" sheet and resolves once the person
 * is signed in (guest, sign-up or log-in); rejects with `join_cancelled` when they dismiss it.
 * Never creates an account silently.
 */
export async function ensureAccount(intent?: JoinIntent): Promise<AccountResult> {
  const { data } = await getSupabase().auth.getSession();
  if (data.session) return { userId: data.session.user.id, created: false };
  if (!gate) throw new AppError("not_authenticated");
  const recent = lastIntent && Date.now() - lastIntent.at < 4000 ? lastIntent.intent : "default";
  return gate(intent ?? recent);
}

/** Settings → Change password. With an email login, the current password is checked first. */
export async function changePassword(input: { email: string | null; current: string | null; next: string }): Promise<void> {
  const supabase = getSupabase();
  if (input.email && input.current !== null) {
    const { error } = await supabase.auth.signInWithPassword({ email: input.email, password: input.current });
    if (error) throw new AppError("wrong_current_password");
  }
  const { error } = await supabase.auth.updateUser({ password: input.next });
  if (error) {
    if (/should be different|same/i.test(error.message)) throw new AppError("same_password");
    throw error;
  }
}

/** Settings → Change email (the server checks the current password). */
export async function changeEmail(input: { email: string; currentPassword: string }): Promise<void> {
  await postJson("/api/auth/email", { email: input.email.trim().toLowerCase(), current_password: input.currentPassword });
  // New JWT, so the new address shows everywhere.
  await getSupabase().auth.refreshSession();
}

/**
 * Settings → Delete account: the server ends the sessions, clears the auth cookies and deletes the
 * user (everything cascades). The caller then reloads the app (window.location) so no in-memory
 * session of the deleted user survives.
 */
export async function deleteAccount(confirmHandle: string): Promise<void> {
  await postJson("/api/auth/delete", { confirm: confirmHandle });
  forgetGuest();
}

/** "Secure account": the guest keeps everything and gets a real email and password. */
export async function secureAccount(input: { email: string; password: string }): Promise<void> {
  await postJson("/api/auth/secure", input);
  forgetGuest();
  await signIn(input.email.trim().toLowerCase(), input.password);
}
