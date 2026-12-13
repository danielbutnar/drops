"use client";

import { keepPreviousData, queryOptions, useQuery } from "@tanstack/react-query";
import { qk } from "@/lib/query/keys";
import { insightsKey, type InsightFilters, type TimeWindow } from "@/insights/keys";
import { getSupabase } from "@/lib/supabase/browser";
import type { AvatarParams } from "@/lib/types";

/**
 * Slice 6 (insights) reads. Every number comes from the SQL RPCs in
 * supabase/migrations/2026121213306_insights.sql: aggregates only, consenting voters only for
 * geography, k ≥ 10 distinct voters per city or segment. The browser never sees a vote row.
 */

/** RPC added by this slice's migration; typed here until database.types.ts is regenerated. */
async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const client = getSupabase() as unknown as {
    rpc: (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
  };
  const { data, error } = await client.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

// --- filters (URL-driven) ---------------------------------------------------------------------

export type { InsightFilters, TimeWindow };
export const WINDOWS: { value: TimeWindow; label: string }[] = [
  { value: "24h", label: "24 h" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "all", label: "All time" },
];
const WINDOW_MS: Record<TimeWindow, number | null> = { "24h": 86_400_000, "7d": 7 * 86_400_000, "30d": 30 * 86_400_000, all: null };

/** Read inside queryFn only (never in render): the start of the time window. */
function sinceOf(window: TimeWindow): string | null {
  const ms = WINDOW_MS[window];
  // Floored to the minute so every viewer in that minute shares one cached result.
  return ms === null ? null : new Date(Math.floor((Date.now() - ms) / 60_000) * 60_000).toISOString();
}

/**
 * Overview, cards, map and city go through the same-origin route /api/insights (no second TLS
 * handshake or CORS preflight; public scopes are CDN-cached for 30 s). It calls the same RPCs.
 */
async function read<T>(fn: "overview" | "cards" | "map" | "city" | "contributors" | "pulse", f: InsightFilters, extra: Record<string, string | null> = {}): Promise<T> {
  const q = new URLSearchParams({ fn });
  const since = sinceOf(f.window);
  for (const [key, value] of Object.entries({ owner: f.owner, drop: f.drop, type: f.type, since, ...extra })) {
    if (value) q.set(key, value);
  }
  if (f.self) q.set("self", "1");
  const url = `/api/insights?${q.toString()}`;
  const early = takeEarly(url);
  if (early) {
    const r = await early.catch(() => null);
    if (r && r.ok && r.body !== null) return r.body as T;
  }
  const res = await fetch(url);
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || body === null) throw new Error(body?.error ?? "unknown");
  return body;
}

/**
 * Reads the page started before the JS arrived (INSIGHTS_EARLY_FETCH in the insights page): the
 * same URLs `read` builds, fetched while the bundles download and parse. Each is used once; later
 * reads go to the network.
 */
type Early = Promise<{ ok: boolean; body: unknown }>;
function takeEarly(url: string): Early | null {
  // Only on the page's first reads: a refetch minutes later must not get the load-time answer.
  if (typeof window === "undefined" || performance.now() > 20_000) return null;
  const store = (window as unknown as { __insightsEarly?: Record<string, Early> }).__insightsEarly;
  const hit = store?.[url];
  if (!store || !hit) return null;
  delete store[url];
  return hit;
}


// --- types ------------------------------------------------------------------------------------

export type Segment = "RO" | "MD" | "diaspora" | "global";
export type Source = "live" | "demo" | "none";

export type ScopeDrop = {
  id: string; title: string; type: string; status: string; votes: number;
  is_live_real: boolean; owner_handle: string; owner_name: string;
};

export type CityStat = {
  city: string; country_code: string; segment: Segment; votes: number; voters: number;
  lat: number | null; lng: number | null;
};

export type Overview = {
  scope: { kind: "owner" | "platform"; handle: string; display_name: string; owner_kind: string; demo_note: string | null } | null;
  source: Source;
  drops: ScopeDrop[];
  kpis: {
    drops: number; made_real: number; participants: number; returning: number; entries: number; remixes: number;
    votes: number; remix_votes: number; shares: number; clipped_entries: number; ref_votes: number; joins: number;
    cities: number; countries: number;
  };
  cities: CityStat[];
  other: { votes: number; cities: number };
  segments: { segment: Segment; votes: number; baseline: number | null }[];
  languages: { lang: string; votes: number; diaspora: number; ro: number }[];
  curve: { bucket: number | null; points: [string, number][] };
  top_entries: {
    id: string; drop_id: string; drop_title: string; type: string; label: string; generation: number;
    votes: number; author_handle: string; author_name: string;
  }[];
  k: number;
  generated_at: string;
};

/** An act: one entry label within one Drop (an original and its remixes count together). */
export type MapAct = { label: string; type: string; drop_id?: string; drop_title?: string; votes: number; share?: number };
export type MapEntry = {
  id: string; label: string; type: string; drop_id: string; drop_title: string; votes: number; share: number; author_handle: string;
};
export type MapCity = CityStat & {
  category: string | null;
  top: { id: string; label: string; type: string; drop_title: string; votes: number } | null;
  /** Since migration 20261213022000 (absent on an older database): the leading act, the next one, the top 5 entries. */
  lead?: MapAct | null;
  runner_up?: MapAct | null;
  top5?: MapEntry[];
  /** The city's share of all consenting fans with a city: the platform base rate for over-index. */
  fans_share?: number | null;
};
export type TasteMapData = {
  cities: MapCity[];
  other: { votes: number; cities: number };
  countries: { country_code: string; votes: number; segment: Segment }[];
  total: number;
  k: number;
  generated_at: string;
};

export type CityTop = {
  city: string; country_code: string; segment?: Segment; votes?: number; voters?: number; hidden: boolean; k: number;
  top?: { id: string; drop_id: string; drop_title: string; type: string; owner_name: string; label: string; votes: number; share: number; author_handle: string }[];
};

type CardDrop = { id: string; title: string; type: string; status?: string; owner_handle: string; owner_name: string; is_live_real?: boolean };
export type InsightCardData =
  | { key: "fan_clips"; drop: CardDrop; entry: { id: string; label: string; author_handle: string }; via: number; total: number; joins: number; scope_ref_votes: number; scope_votes: number; scope_joins: number }
  | { key: "remixes_win"; remixes: number; entries: number; remix_votes: number; votes: number; decided: number; by_remix: number }
  | { key: "audience_over_index"; drop: CardDrop; segment: Segment; share: number; baseline: number; lift: number; top_city: { city: string; rank: number } | null; favourite: { id: string; label: string; segment_share: number; ro_share: number | null } }
  | { key: "languages"; drop: CardDrop; diaspora_share: number; ro_share: number; langs: string[] | null }
  | { key: "city_split"; drop: CardDrop; leaders: number; overall: { pick: string; share: number } | null; cities: { city: string; pick: string; share: number }[] }
  | { key: "timing"; fast: { drop: CardDrop; opens_at: string; share_2h: number; votes: number }; slow: { drop: CardDrop; opens_at: string; share_24h: number; votes: number } }
  | { key: "chain_abroad"; drop: CardDrop; links: number; leader: { id: string; label: string; generation: number } | null; diaspora_share: number; ro_share: number };

export type MyImpact = {
  shaped: number; made_real: number; entries: number; remixed_by_others: number; votes_cast: number;
  decided_votes: number; votes_on_winner: number; shares: number; joins_via_me: number; votes_via_me: number;
  credits: number; wins: number;
  recent: { drop_id: string; title: string; type: string; status: string; fans: number; role: "remixed" | "entered" | "voted" }[];
  generated_at: string;
};

// --- hooks ------------------------------------------------------------------------------------

export function useInsightsOverview(f: InsightFilters, enabled = true) {
  return useQuery({
    queryKey: insightsKey.overview(f),
    enabled,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    queryFn: () => read<Overview>("overview", f),
  });
}

export function insightCardsOptions(f: InsightFilters) {
  return queryOptions({
    queryKey: insightsKey.cards(f),
    staleTime: 60_000,
    queryFn: async () => (await read<{ cards: InsightCardData[] }>("cards", f)).cards,
  });
}

export function useInsightCards(f: InsightFilters, enabled = true) {
  return useQuery({ ...insightCardsOptions(f), enabled, placeholderData: keepPreviousData });
}

/**
 * The taste map is read once per filter set, for every country: the country and segment chips
 * filter it in the browser (a chip's payload is an exact subset of this one), so a chip costs no
 * request. Started next to the overview (InsightsScreen), not when the map mounts.
 */
export function tasteMapOptions(f: InsightFilters) {
  return queryOptions({
    queryKey: insightsKey.map(f),
    staleTime: 30_000,
    queryFn: () => read<TasteMapData>("map", f),
  });
}

/** Re-reads every 60 s (R127) only while the data is live; demo data never changes. */
export function useTasteMap(f: InsightFilters, live = false, enabled = true) {
  return useQuery({
    ...tasteMapOptions(f),
    enabled,
    refetchInterval: live ? 60_000 : false,
    placeholderData: keepPreviousData,
  });
}

type CityRef = { city: string; country_code: string };
export function cityTopOptions(f: InsightFilters, city: CityRef | null) {
  return queryOptions({
    queryKey: insightsKey.city(f, city),
    staleTime: 60_000,
    queryFn: () => read<CityTop>("city", f, { city: city?.city ?? null, country: city?.country_code ?? null }),
  });
}

/** Keeps the last city on screen (dimmed by the caller) while the next one loads: no skeleton flash. */
export function useCityTop(f: InsightFilters, city: CityRef | null) {
  return useQuery({ ...cityTopOptions(f, city), enabled: city !== null, placeholderData: keepPreviousData });
}

export function useMyImpact(userId: string | null) {
  return useQuery({
    queryKey: qk.insights(`me|${userId ?? ""}`),
    enabled: userId !== null,
    staleTime: 30_000,
    queryFn: () => rpc<MyImpact>("insights_my_impact", {}),
  });
}

// --- label tools (slice 13) -------------------------------------------------------------------

export type Contributor = {
  handle: string; display_name: string; avatar: AvatarParams | null; kind: string; verified: boolean;
  entries: number; remixes: number; wins: number; votes_received: number; drops: number;
};
export type Contributors = { fans: Contributor[]; total: number; generated_at: string };

/** Top 10 fans of an owner's Drops by public actions (insights_contributors). */
export function contributorsOptions(f: InsightFilters) {
  return queryOptions({
    queryKey: insightsKey.contributors(f),
    staleTime: 60_000,
    queryFn: () => read<Contributors>("contributors", f),
  });
}

export function useContributors(f: InsightFilters, enabled = true) {
  return useQuery({ ...contributorsOptions(f), enabled: enabled && f.owner !== null, placeholderData: keepPreviousData });
}

export type Verdict = {
  verdict: "Release it" | "Test it more" | "Not yet" | "Not enough data yet";
  reasons: string[];
  source: "ai" | "rules";
  note: string | null;
  generated_at: string;
  demo: boolean;
};

/** "Worth releasing?" for one Drop (/api/insights/verdict; cached per Drop on the server). */
export function useVerdict(dropId: string | null) {
  return useQuery({
    queryKey: qk.insights(`verdict|${dropId ?? ""}`),
    enabled: dropId !== null,
    staleTime: 5 * 60_000,
    retry: 1,
    queryFn: async () => {
      const res = await fetch(`/api/insights/verdict?drop=${encodeURIComponent(dropId ?? "")}`);
      const body = (await res.json().catch(() => null)) as (Verdict & { error?: string }) | null;
      if (!res.ok || body === null) throw new Error(body?.error ?? "unknown");
      return body;
    },
  });
}

// --- pulse (the decision layer: INSIGHTS_SPEC.md) ----------------------------------------------

/** One count in four windows: the chosen period, the equal period before it, the last 24 h and the 24 h before. */
export type Windowed = { cur: number; prev: number; d1: number; d0: number };
export type PulseDrop = {
  id: string; title: string; type: string; status: string; is_live_real: boolean;
  opens_at: string | null; closes_at: string | null; created_at: string;
  fans: number; votes: number; votes_d1: number; votes_d0: number; entries: number; remixes: number; shares: number;
  top: { id: string; label: string; votes: number; share: number }[];
  /** Two-proportion z of leader vs runner-up; >= 1.96 is a clear lead. */
  lead_z: number | null;
  made_real: Record<string, unknown> | null;
};
export type Pulse = {
  period: { since: string | null; prev_since: string | null; now: string };
  kpis: { fans: Windowed; new_fans: Windowed; votes: Windowed; entries: Windowed; remixes: Windowed; shares: Windowed; joins: Windowed; follows: Windowed | null };
  /** [bucket start, votes, entries, first-time fans] */
  series: { bucket: number | null; points: [string, number, number, number][] };
  funnel: { joined: number; voted: number; created: number; shared: number; returned: number; followed: number | null };
  rising: { id: string; drop_id: string; drop_title: string; type: string; label: string; d1: number; d0: number; author_handle: string }[];
  cities_rising: { city: string; country_code: string; d1: number; d0: number; voters: number }[];
  drops: PulseDrop[];
  attributes: { attr: "color" | "garment"; value: string; hex: string | null; votes: number; share: number }[];
  overlap: { fans: number; owners: { handle: string; display_name: string; kind: string; shared: number }[] } | null;
  seeded: { rows: number; seeded_rows: number };
  source: Source;
  k: number;
  generated_at: string;
};

export function pulseOptions(f: InsightFilters) {
  return queryOptions({
    queryKey: insightsKey.pulse(f),
    staleTime: 30_000,
    queryFn: () => read<Pulse>("pulse", f),
  });
}

export function usePulse(f: InsightFilters, enabled = true) {
  return useQuery({ ...pulseOptions(f), enabled, placeholderData: keepPreviousData });
}
