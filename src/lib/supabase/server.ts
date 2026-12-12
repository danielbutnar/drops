import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@/lib/database.types";
import { NotConfiguredError, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/env";

/**
 * Supabase client for Server Components and Route Handlers. Acts as the signed-in
 * user (RLS applies). Reads cookies, so call it inside a <Suspense> boundary or a
 * route handler (Cache Components is on).
 */
export async function createServerSupabase() {
  if (!isSupabaseConfigured) throw new NotConfiguredError();
  const cookieStore = await cookies();
  return createServerClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) cookieStore.set(name, value, options);
        } catch {
          // Server Components cannot write cookies; proxy.ts refreshes the session.
        }
      },
    },
  });
}

export type ServerClaims = { userId: string; email: string | null; isDemo: boolean };

/** Verified identity of the caller, or null. Uses getClaims (JWT verification). */
export async function getServerClaims(): Promise<ServerClaims | null> {
  if (!isSupabaseConfigured) return null;
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  const appMeta = (claims.app_metadata ?? {}) as Record<string, unknown>;
  return {
    userId: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
    isDemo: appMeta.demo === true,
  };
}
