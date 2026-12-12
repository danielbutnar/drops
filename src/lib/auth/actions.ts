"use client";

import { AppError } from "@/lib/errors";
import { getSupabase } from "@/lib/supabase/browser";

const GUEST_KEY = "drops.guest";
const VIA_KEY = "drops.via";

type GuestCredentials = { email: string; password: string; handle: string };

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
  if (!response.ok) throw new AppError(typeof data.error === "string" ? data.error : "unknown");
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

async function signIn(email: string, password: string): Promise<string> {
  const { data, error } = await getSupabase().auth.signInWithPassword({ email, password });
  if (error || !data.user) throw error ?? new AppError("invalid_credentials");
  return data.user.id;
}

export async function signUp(input: { email: string; password: string; handle: string }): Promise<string> {
  await postJson("/api/auth/signup", { ...input, joined_via: arrival() });
  return signIn(input.email.trim().toLowerCase(), input.password);
}

export async function logIn(input: { email: string; password: string }): Promise<string> {
  return signIn(input.email.trim().toLowerCase(), input.password);
}

export async function logOut(): Promise<void> {
  await getSupabase().auth.signOut();
}

let joining: Promise<{ userId: string; handle: string }> | null = null;

/**
 * One-tap join. Reuses the guest this browser already created (credentials kept in
 * localStorage) before asking the server for a new one. Concurrent calls share one request.
 */
export function joinAsGuest(): Promise<{ userId: string; handle: string }> {
  joining ??= (async () => {
    const kept = readGuest();
    if (kept) {
      try {
        return { userId: await signIn(kept.email, kept.password), handle: kept.handle };
      } catch {
        window.localStorage.removeItem(GUEST_KEY);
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

/**
 * Action-first join (SPEC §7): every Vote / Like / Enter mutation calls this first. Signed in:
 * returns the user id. Signed out: silently creates a guest, signs in, then the action runs.
 */
export async function ensureAccount(): Promise<{ userId: string; created: boolean; handle?: string }> {
  const { data } = await getSupabase().auth.getSession();
  if (data.session) return { userId: data.session.user.id, created: false };
  const guest = await joinAsGuest();
  return { userId: guest.userId, created: true, handle: guest.handle };
}

/** "Secure account": the guest keeps everything and gets a real email and password. */
export async function secureAccount(input: { email: string; password: string }): Promise<void> {
  await postJson("/api/auth/secure", input);
  try {
    window.localStorage.removeItem(GUEST_KEY);
  } catch {
    // ignore
  }
  await signIn(input.email.trim().toLowerCase(), input.password);
}
