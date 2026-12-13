import { qk } from "@/lib/query/keys";

/**
 * The insights filters and query keys, shared by the browser hooks (api.ts, a client module) and the
 * server seed (seed.ts), so a server-read result lands under exactly the key the hook reads.
 */

export type TimeWindow = "24h" | "7d" | "30d" | "all";

/** `self`: the owner's own view (includes their live Drops; never served from the public cache). */
export type InsightFilters = { owner: string | null; drop: string | null; type: string | null; window: TimeWindow; self?: boolean };

export const filtersKey = (f: InsightFilters) => `${f.owner ?? "*"}|${f.drop ?? "*"}|${f.type ?? "*"}|${f.window}${f.self ? "|self" : ""}`;

export const insightsKey = {
  overview: (f: InsightFilters) => qk.insights(`overview|${filtersKey(f)}`),
  cards: (f: InsightFilters) => qk.insights(`cards|${filtersKey(f)}`),
  map: (f: InsightFilters) => qk.insights(`map|${filtersKey(f)}|*`),
  contributors: (f: InsightFilters) => qk.insights(`contributors|${filtersKey(f)}`),
  pulse: (f: InsightFilters) => qk.insights(`pulse|${filtersKey(f)}`),
  city: (f: InsightFilters, city: { city: string; country_code: string } | null) =>
    qk.insights(`city|${filtersKey(f)}|${city?.country_code ?? ""}|${city?.city ?? ""}`),
};

/** One query result read on the server, handed to the browser's cache before the first render. */
export type QuerySeed = { key: readonly unknown[]; data: unknown; at: number };
