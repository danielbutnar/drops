import { isSupabaseConfigured } from "@/lib/env";
import { NO_STORE, UUID_RE, insightsRpc } from "@/insights/server";

/**
 * Same-origin read of the insights RPCs (slice 6). The phone already has a connection to this
 * origin, so this skips a second TLS handshake and a CORS preflight to Supabase, and the server
 * (same region as the database) adds little. Public scopes (every Drop, demo brands) are the same
 * bytes for everyone, so the CDN keeps them for 30 s; an owner's private view falls back to the
 * caller's own session and is never cached. `self=1` (the owner's own view) goes straight to the
 * session: it includes the owner's live Drops, which the public view of a demo account leaves out.
 */

const HANDLE_RE = /^[a-z0-9][a-z0-9_-]{2,23}$/;
const TYPE_RE = /^[a-z][a-z0-9_]{1,31}$/;
const COUNTRY_RE = /^([A-Z]{2}|RO|MD|diaspora|global)$/;
const FNS = {
  overview: "insights_overview", cards: "insights_cards", map: "insights_taste_map", city: "insights_city",
  contributors: "insights_contributors", pulse: "insights_pulse",
} as const;
type Fn = keyof typeof FNS;

export async function GET(request: Request) {
  if (!isSupabaseConfigured) return Response.json({ error: "not_configured" }, { status: 503, headers: NO_STORE });
  const q = new URL(request.url).searchParams;
  const fn = q.get("fn") as Fn | null;
  if (!fn || !(fn in FNS)) return Response.json({ error: "invalid_input" }, { status: 400, headers: NO_STORE });

  const owner = q.get("owner")?.toLowerCase() || null;
  const drop = q.get("drop") || null;
  const type = q.get("type") || null;
  const since = q.get("since") || null;
  const country = q.get("country") || null;
  const city = q.get("city") || null;
  const self = q.get("self") === "1";
  if ((owner && !HANDLE_RE.test(owner)) || (drop && !UUID_RE.test(drop)) || (type && !TYPE_RE.test(type))
    || (since && Number.isNaN(Date.parse(since))) || (country && !COUNTRY_RE.test(country))
    || (city && city.length > 80) || (fn === "city" && (!city || !country)) || (fn === "contributors" && !owner)) {
    return Response.json({ error: "invalid_input" }, { status: 400, headers: NO_STORE });
  }

  const args: Record<string, unknown> = { p_owner: owner, p_drop: drop, p_type: type, p_since: since };
  if (fn === "map") args.p_country = country;
  if (fn === "city") Object.assign(args, { p_city: city, p_country: country });

  let result = await insightsRpc(FNS[fn], args, self);
  // A transient DB error (503) gets one retry before the caller sees it.
  if (!result.ok && result.status === 503) result = await insightsRpc(FNS[fn], args, self);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status, headers: NO_STORE });
  if (result.scope === "private") return Response.json(result.data, { headers: NO_STORE });
  return Response.json(result.data, {
    headers: {
      "Cache-Control": "public, max-age=0, s-maxage=30, stale-while-revalidate=60",
      "CDN-Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
    },
  });
}
