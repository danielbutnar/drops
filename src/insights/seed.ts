import "server-only";

import { createClient } from "@supabase/supabase-js";
import { cacheLife, io } from "next/cache";
import { insightsKey, type InsightFilters, type QuerySeed } from "@/insights/keys";
import { UUID_RE } from "@/insights/server";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/env";

/**
 * Server-side first read of the public insights views (?as=<handle> or ?view=all, all-time window),
 * so the dashboard and the taste map arrive in the HTML instead of after the JS has run (on a phone
 * at 4× CPU that is 4–5 s later; PERF RC1). Anon only, the same RPCs /api/insights calls, cached for
 * 30 s per argument set. Anything that is not public, fails or is slower than the budget is simply
 * left out: the browser then reads it as before.
 */

const HANDLE_RE = /^[a-z0-9][a-z0-9_-]{2,23}$/;
const TYPE_RE = /^[a-z][a-z0-9_]{1,31}$/;
const BUDGET_MS = 1200;

async function publicRead(fn: string, args: Record<string, unknown>): Promise<unknown> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 30, expire: 300 });
  const anon = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const client = anon as unknown as { rpc: (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };
  const { data, error } = await client.rpc(fn, args);
  // Thrown, not returned, so a failure is never cached.
  if (error || data === null) throw new Error("unavailable");
  return data;
}

type Params = Record<string, string | string[] | undefined>;

export async function insightsSeed(sp: Params): Promise<QuerySeed[]> {
  if (!isSupabaseConfigured) return [];
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : null);
  const owner = one("as")?.toLowerCase() || null;
  const win = one("window");
  const drop = one("drop");
  const type = one("type");
  if (win && win !== "all") return [];
  if (!owner && one("view") !== "all") return [];
  if ((owner && !HANDLE_RE.test(owner)) || (drop && !UUID_RE.test(drop)) || (type && !TYPE_RE.test(type))) return [];

  const f: InsightFilters = { owner, drop, type, window: "all", self: false };
  const args = { p_owner: owner, p_drop: drop, p_type: type, p_since: null };
  const jobs: { key: readonly unknown[]; fn: string; args: Record<string, unknown>; pick?: (d: unknown) => unknown }[] = [
    { key: insightsKey.overview(f), fn: "insights_overview", args },
    { key: insightsKey.map(f), fn: "insights_taste_map", args: { ...args, p_country: null } },
    { key: insightsKey.cards(f), fn: "insights_cards", args, pick: (d) => (d as { cards?: unknown }).cards },
    { key: insightsKey.pulse(f), fn: "insights_pulse", args },
    ...(owner ? [{ key: insightsKey.contributors(f), fn: "insights_contributors", args }] : []),
  ];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), BUDGET_MS); });
  const reads = jobs.map((j) => Promise.race([publicRead(j.fn, j.args).catch(() => null), late]));
  // The map's default lens on an owner scope is its most-voted Drop (BUILD_SPEC §3.3): seed that map
  // too, chained on the (cached) overview, inside the same budget, so the lens paints with the HTML.
  const top = owner && !drop
    ? reads[0].then(async (o) => {
      const id = (o as { drops?: { id: string }[] } | null)?.drops?.[0]?.id;
      if (!id) return null;
      const data = await Promise.race([publicRead("insights_taste_map", { ...args, p_drop: id, p_country: null }).catch(() => null), late]);
      return data === null ? null : { key: insightsKey.map({ ...f, drop: id }), data };
    })
    : Promise.resolve(null);
  const [results, lens] = await Promise.all([Promise.all(reads), top]);
  clearTimeout(timer);
  await io();
  const at = Date.now();
  const seeds: QuerySeed[] = jobs.flatMap((j, i) => {
    const data = results[i] === null ? undefined : j.pick ? j.pick(results[i]) : results[i];
    return data === undefined ? [] : [{ key: j.key, data, at }];
  });
  if (lens) seeds.push({ ...lens, at });
  return seeds;
}
