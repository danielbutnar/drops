import { createClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/env";
import { createServerSupabase } from "@/lib/supabase/server";

/**
 * Same-origin read of the insights RPCs (slice 6). The phone already has a connection to this
 * origin, so this skips a second TLS handshake and a CORS preflight to Supabase, and the server
 * (same region as the database) adds little. Public scopes (every Drop, demo brands) are the same
 * bytes for everyone, so the CDN keeps them for 30 s; an owner's private view falls back to the
 * caller's own session and is never cached.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HANDLE_RE = /^[a-z0-9][a-z0-9_-]{2,23}$/;
const TYPE_RE = /^[a-z][a-z0-9_]{1,31}$/;
const COUNTRY_RE = /^([A-Z]{2}|RO|MD|diaspora|global)$/;
const FNS = { overview: "insights_overview", cards: "insights_cards", map: "insights_taste_map", city: "insights_city" } as const;
type Fn = keyof typeof FNS;

type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;

const noStore = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  if (!isSupabaseConfigured) return Response.json({ error: "not_configured" }, { status: 503, headers: noStore });
  const q = new URL(request.url).searchParams;
  const fn = q.get("fn") as Fn | null;
  if (!fn || !(fn in FNS)) return Response.json({ error: "invalid_input" }, { status: 400, headers: noStore });

  const owner = q.get("owner")?.toLowerCase() || null;
  const drop = q.get("drop") || null;
  const type = q.get("type") || null;
  const since = q.get("since") || null;
  const country = q.get("country") || null;
  const city = q.get("city") || null;
  if ((owner && !HANDLE_RE.test(owner)) || (drop && !UUID_RE.test(drop)) || (type && !TYPE_RE.test(type))
    || (since && Number.isNaN(Date.parse(since))) || (country && !COUNTRY_RE.test(country))
    || (city && city.length > 80) || (fn === "city" && (!city || !country))) {
    return Response.json({ error: "invalid_input" }, { status: 400, headers: noStore });
  }

  const args: Record<string, unknown> = { p_owner: owner, p_drop: drop, p_type: type, p_since: since };
  if (fn === "map") args.p_country = country;
  if (fn === "city") Object.assign(args, { p_city: city, p_country: country });

  const anon = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const first = await (anon.rpc as unknown as Rpc)(FNS[fn], args);
  if (!first.error) {
    return Response.json(first.data, {
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=30, stale-while-revalidate=60",
        "CDN-Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
      },
    });
  }
  if (first.error.message !== "not_owner") {
    const code = first.error.message === "not_found" ? "not_found" : "unavailable";
    return Response.json({ error: code }, { status: code === "not_found" ? 404 : 503, headers: noStore });
  }

  // An owner's own (non-demo) view: run it as the caller.
  const supabase = await createServerSupabase();
  const own = await (supabase.rpc as unknown as Rpc)(FNS[fn], args);
  if (own.error) {
    const code = own.error.message === "not_owner" ? "not_owner" : "unavailable";
    return Response.json({ error: code }, { status: code === "not_owner" ? 403 : 503, headers: noStore });
  }
  return Response.json(own.data, { headers: noStore });
}
