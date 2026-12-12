import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { NotConfiguredError, SUPABASE_URL } from "@/lib/env";

if (typeof window !== "undefined") {
  throw new Error("src/lib/supabase/admin.ts must never be imported in client code.");
}

let admin: SupabaseClient<Database> | undefined;

/**
 * Service client (secret key): bypasses RLS. Route handlers and scripts only.
 * Never pass its results to the client without filtering.
 */
export function getSupabaseAdmin(): SupabaseClient<Database> {
  const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (SUPABASE_URL === "" || secret === "") throw new NotConfiguredError();
  admin ??= createClient<Database>(SUPABASE_URL, secret, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return admin;
}
