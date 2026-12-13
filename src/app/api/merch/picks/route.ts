import { entrySchema } from "@/drops/types/merch/model";
import { NO_STORE, UUID_RE, insightsRpc } from "@/insights/server";
import { isSupabaseConfigured } from "@/lib/env";
import { clientIp, takeToken } from "@/lib/server/rate-limit";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getServerClaims } from "@/lib/supabase/server";

/**
 * GET /api/merch/picks?drop=<id>[&city=<name>&country=<CC>] — what real fans picked in a merch
 * Drop, for the recommender's "fans in your city picked…". Nothing here is invented or estimated:
 *   room   every published entry with its public vote count;
 *   city   one city's most-voted entries, read through the Insights RPC and its guard: only voters
 *          who agreed to share their city, only cities with at least 10 of them (k-anonymous), and
 *          per-Drop numbers only where Insights shows them (demo Drops; a live real Drop only to its
 *          owner). The city is the viewer's own when their profile has one, else the one asked for,
 *          else the city with the most votes;
 *   cities the cities that clear the bar, to switch between.
 * The viewer's city is read server-side and only ever returned to that viewer.
 */

type CityDot = { city: string; country_code: string; votes: number; voters: number };
type CityTop = { hidden?: boolean; k?: number; votes?: number; voters?: number; top?: { id: string; votes: number }[] };
export type PicksResponse = {
  room: { votes: number; entries: { id: string; votes: number; payload: unknown }[] };
  city: { name: string; country: string; mine: boolean; votes: number; voters: number; top: { id: string; votes: number }[] } | null;
  cities: { city: string; country: string; voters: number; mine: boolean }[];
  /** Why there is no city view (or why it isn't the viewer's own city). */
  note: "no_city" | "too_few" | "private" | "no_votes" | null;
  /** The viewer's own city (from their profile), so "not enough fans in Iași yet" can name it. */
  yours: string | null;
  k: number;
};

const CC = /^[A-Z]{2}$/;
const K = 10;

export async function GET(request: Request) {
  if (!isSupabaseConfigured) return Response.json({ error: "not_configured" }, { status: 503, headers: NO_STORE });
  const q = new URL(request.url).searchParams;
  const dropId = q.get("drop") ?? "";
  const askedCity = q.get("city")?.trim() || null;
  const askedCountry = q.get("country")?.trim().toUpperCase() || null;
  if (!UUID_RE.test(dropId) || (askedCity && askedCity.length > 80) || (askedCountry && !CC.test(askedCountry)) || (askedCity === null) !== (askedCountry === null)) {
    return Response.json({ error: "invalid_input" }, { status: 400, headers: NO_STORE });
  }
  // A venue shares one IP: generous, just enough to stop a runaway client.
  if (!takeToken(`merch-picks:${clientIp(request)}`, 30, 3)) return Response.json({ error: "busy" }, { status: 429, headers: NO_STORE });

  const admin = getSupabaseAdmin();
  const { data: drop } = await admin.from("drops").select("id, type, status").eq("id", dropId).maybeSingle();
  if (!drop || drop.type !== "merch" || drop.status === "draft") return Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE });

  const { data: rows } = await admin.from("entries").select("id, payload, votes_count")
    .eq("drop_id", dropId).eq("status", "published").order("votes_count", { ascending: false }).limit(60);
  const entries = (rows ?? []).filter((r) => entrySchema.safeParse(r.payload).success).map((r) => ({ id: r.id, votes: r.votes_count, payload: r.payload }));
  const room = { votes: entries.reduce((n, e) => n + e.votes, 0), entries };

  let viewer: { city: string; country: string } | null = null;
  const claims = await getServerClaims().catch(() => null);
  if (claims) {
    const { data: me } = await admin.from("profiles").select("city, country_code").eq("id", claims.userId).maybeSingle();
    if (me?.city && me.country_code) viewer = { city: me.city, country: me.country_code };
  }

  const out: PicksResponse = { room, city: null, cities: [], note: null, yours: viewer?.city ?? null, k: K };
  if (room.votes === 0) return Response.json({ ...out, note: "no_votes" }, { headers: NO_STORE });

  const args = { p_owner: null, p_drop: dropId, p_type: null, p_since: null };
  const map = await insightsRpc("insights_taste_map", { ...args, p_country: null });
  if (!map.ok) return Response.json({ ...out, note: map.error === "not_owner" ? "private" : null }, { headers: NO_STORE });
  const dots = (((map.data as { cities?: CityDot[] } | null)?.cities) ?? []).filter((d) => d.voters >= K);
  const isMine = (city: string, country: string) => viewer !== null && viewer.city.toLowerCase() === city.toLowerCase() && viewer.country === country;
  out.cities = dots.slice(0, 8).map((d) => ({ city: d.city, country: d.country_code, voters: d.voters, mine: isMine(d.city, d.country_code) }));

  const read = async (city: string, country: string) => {
    const r = await insightsRpc("insights_city", { ...args, p_city: city, p_country: country });
    return r.ok ? (r.data as CityTop | null) : null;
  };
  const show = (name: string, country: string, data: CityTop) => {
    out.city = { name, country, mine: isMine(name, country), votes: data.votes ?? 0, voters: data.voters ?? 0, top: (data.top ?? []).map((t) => ({ id: t.id, votes: t.votes })) };
  };

  const wanted = askedCity && askedCountry ? { city: askedCity, country: askedCountry } : viewer;
  if (wanted) {
    const data = await read(wanted.city, wanted.country);
    if (data && !data.hidden) {
      show(wanted.city, wanted.country, data);
      return Response.json(out, { headers: NO_STORE });
    }
    out.note = "too_few";
  } else {
    out.note = "no_city";
  }
  // Not enough fans in the city asked for (or no city): the city with the most votes, labelled as such.
  const top = dots.find((d) => !(wanted && d.city === wanted.city && d.country_code === wanted.country));
  if (top) {
    const data = await read(top.city, top.country_code);
    if (data && !data.hidden) show(top.city, top.country_code, data);
  }
  return Response.json(out, { headers: NO_STORE });
}
