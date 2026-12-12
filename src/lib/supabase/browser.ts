"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { NotConfiguredError, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/env";

export type DropsClient = SupabaseClient<Database>;

let client: DropsClient | undefined;

/**
 * The one browser Supabase client (session in cookies, shared with the server).
 * Throws `NotConfiguredError` when the public env is missing so queries land in
 * their error state instead of crashing the page.
 */
export function getSupabase(): DropsClient {
  if (!isSupabaseConfigured) throw new NotConfiguredError();
  client ??= createBrowserClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  return client;
}
