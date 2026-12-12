/**
 * Public environment, safe in the browser. Server secrets live in
 * `src/lib/supabase/admin.ts` and `src/ai/` only.
 *
 * The legacy names (ANON_KEY) are accepted so an older .env.local keeps working.
 */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

export const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  "";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");

/** False until the Supabase URL and publishable key are present. */
export const isSupabaseConfigured = SUPABASE_URL !== "" && SUPABASE_PUBLISHABLE_KEY !== "";

export class NotConfiguredError extends Error {
  constructor() {
    super("not_configured");
    this.name = "NotConfiguredError";
  }
}
