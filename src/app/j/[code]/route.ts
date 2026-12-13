import { createClient } from "@supabase/supabase-js";
import { requestOrigin } from "@/lib/server/origin";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/env";

const CODE_RE = /^[2-9A-HJ-NP-Z]{4,6}$/;

/**
 * The stage's short join link: /j/<code> → /live/<id>, the light vote page. Codes are typed
 * off a projector, so lower case is accepted (the alphabet has no 0/O/1/I to confuse).
 */
export async function GET(request: Request, context: RouteContext<"/j/[code]">) {
  const { code: raw } = await context.params;
  const code = raw.trim().toUpperCase();
  const home = new URL("/", requestOrigin(request));
  if (!CODE_RE.test(code) || !isSupabaseConfigured) return Response.redirect(home, 307);
  const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data } = await supabase.from("drop_join_codes").select("drop_id").eq("code", code).maybeSingle();
  const dropId = (data as { drop_id?: string } | null)?.drop_id;
  if (!dropId) return Response.redirect(home, 307);
  return Response.redirect(new URL(`/live/${dropId}`, requestOrigin(request)), 307);
}
