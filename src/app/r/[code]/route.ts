import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { requestOrigin } from "@/lib/server/origin";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/env";

const CODE_RE = /^[a-z0-9]{6,32}$/;

/**
 * Short share links printed on clips and cards: /r/<ref_code> → the shared entry (entry clips)
 * or the Drop (winner clips, helped cards), with ?ref=<code> so the visit, the join and the
 * votes are attributed to the share.
 */
export async function GET(request: Request, context: RouteContext<"/r/[code]">) {
  const { code } = await context.params;
  const home = new URL("/", requestOrigin(request));
  if (!CODE_RE.test(code) || !isSupabaseConfigured) return Response.redirect(home, 307);

  const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data } = await supabase.from("shares").select("kind, channel, drop_id, entry_id").eq("ref_code", code).maybeSingle();
  if (!data) return Response.redirect(home, 307);
  const path = (data.kind === "entry_clip" || data.kind === "entry_link") && data.entry_id ? `/e/${data.entry_id}` : data.drop_id ? `/d/${data.drop_id}` : data.entry_id ? `/e/${data.entry_id}` : "/";
  const target = new URL(path, requestOrigin(request));
  target.searchParams.set("ref", code);
  // Brands see where fans came from: the channel the share was made through.
  target.searchParams.set("utm_source", "share");
  target.searchParams.set("utm_medium", data.channel);
  return Response.redirect(target, 307);
}
