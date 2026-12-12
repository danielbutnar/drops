import { createClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/env";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The Drop's short join code for the stage (/j/<code>), made on first ask. It never changes. */
export async function GET(_request: Request, context: RouteContext<"/api/drops/[id]/join-code">) {
  const { id } = await context.params;
  const noStore = { "Cache-Control": "no-store" };
  if (!UUID_RE.test(id)) return Response.json({ error: "not_found" }, { status: 404, headers: noStore });
  if (!isSupabaseConfigured) return Response.json({ error: "not_configured" }, { status: 503, headers: noStore });
  const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await supabase.rpc("drop_join_code", { p_drop_id: id });
  if (error) return Response.json({ error: "unavailable" }, { status: 503, headers: noStore });
  if (typeof data !== "string") return Response.json({ error: "not_found" }, { status: 404, headers: noStore });
  return Response.json({ code: data }, { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } });
}
