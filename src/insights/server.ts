import "server-only";

import { createClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/env";
import { createServerSupabase } from "@/lib/supabase/server";

/**
 * Calls an insights RPC the way /api/insights does: first as anon (public scopes: the platform
 * view and demo Drops of demo accounts), and on not_owner as the caller's own session, so an owner
 * reads their own Drops. `self` skips the anon try (the owner's own view: it includes their live
 * Drops, which the public view leaves out). Access is decided in Postgres (insights_guard).
 */

type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;

export type RpcOutcome =
  | { ok: true; data: unknown; scope: "public" | "private" }
  | { ok: false; status: 400 | 403 | 404 | 503; error: "invalid_input" | "not_owner" | "not_found" | "unavailable" };

function failure(message: string | undefined): RpcOutcome {
  if (message === "not_owner") return { ok: false, status: 403, error: "not_owner" };
  if (message === "not_found") return { ok: false, status: 404, error: "not_found" };
  if (message === "invalid_input") return { ok: false, status: 400, error: "invalid_input" };
  return { ok: false, status: 503, error: "unavailable" };
}

export async function insightsRpc(fn: string, args: Record<string, unknown>, self = false): Promise<RpcOutcome> {
  if (!self) {
    const anon = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const first = await (anon.rpc as unknown as Rpc)(fn, args);
    if (!first.error) return { ok: true, data: first.data, scope: "public" };
    if (first.error.message !== "not_owner") return failure(first.error.message);
  }
  const supabase = await createServerSupabase();
  const own = await (supabase.rpc as unknown as Rpc)(fn, args);
  if (own.error) return failure(own.error.message);
  return { ok: true, data: own.data, scope: "private" };
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const NO_STORE = { "Cache-Control": "private, no-store" };
