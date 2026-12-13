"use client";

/**
 * The fan signals behind every act in a lineup pool, from Drops' own activity only
 * (supabase/migrations/20261212235540_lineup_signals.sql): picks and votes on them, where those
 * voters are (consenting voters, k >= 10 per city, only where insights may show this Drop), and
 * the audience overlap with the festival's own Drops. No external stats, ever.
 */
import { useQuery } from "@tanstack/react-query";
import { squash } from "@/drops/types/shared/text";
import { qk } from "@/lib/query/keys";
import { getSupabase } from "@/lib/supabase/browser";
import type { AvatarParams } from "@/lib/types";
import type { Candidate, LineupConfig } from "./model";

type City = { city: string; country_code: string; n: number };
export type Reason = { id: string; handle: string; reason: string; votes: number };
type ActRow = {
  key: string; name: string; picks: number; pickers: number; votes: number; geo_voters: number | null; cities: City[] | null;
  /** v2 (20261213011540): different people who voted for this act's picks (k >= 10, else null), and its best reasons. */
  voters?: number | null; new_voters?: number | null; top_reasons?: Reason[];
};
type PoolRow = {
  key: string; name: string; fans: number | null; overlap: number | null;
  account: { handle: string; display_name: string; kind: string; avatar: AvatarParams | null; verified: boolean; city: string | null } | null;
};
export type LineupSignals = {
  k: number; demo: boolean; cities_visible: boolean; platform_fans: number;
  festival: { handle: string; display_name: string; fans: number } | null;
  total_votes: number; acts: ActRow[]; pool: PoolRow[]; generated_at: string;
  /** The Drop's leading entry: its rule picks an entry, the board ranks acts. */
  top_entry?: { id: string; artist: string; handle: string; votes: number } | null;
};

/** Everything one act card shows, merged by name. Nulls mean "not ours to show" or "not enough". */
export type ActSignal = {
  name: string;
  candidate: Candidate | undefined;
  account: PoolRow["account"];
  picks: number;
  votes: number;
  /** Different people who voted for this act's picks (each fan has 3 votes); null under k or unknown. */
  voters: number | null;
  /** Of those voters, people who never joined the festival's other Drops (null under k). */
  newVoters: number | null;
  /** The 3 most-voted published picks of this act, with the fan's reason. */
  reasons: Reason[];
  /** Share of all votes in this Drop that went to picks of this act, 0..1. */
  share: number;
  /** Rank by votes among picked acts (1 = leading); null when nobody picked the act yet. */
  rank: number | null;
  /** Consenting voters with a city, and the cities with at least k of them. Null: hidden here. */
  geoVoters: number | null;
  cities: City[] | null;
  /** People active on the act's own Drops (null under k), and how many also joined the festival's. */
  fans: number | null;
  overlap: number | null;
};

export function useLineupSignals(dropId: string | null) {
  return useQuery({
    queryKey: qk.insights(`lineup|${dropId ?? ""}`),
    enabled: dropId !== null,
    staleTime: 60_000,
    retry: 1,
    queryFn: async () => {
      const client = getSupabase() as unknown as {
        rpc: (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
      };
      const { data, error } = await client.rpc("lineup_signals", { p_drop: dropId });
      if (error) throw error;
      return data as LineupSignals;
    },
  });
}

/** One row per act: the owner's pool first (in the owner's order), then any other picked names. */
export function actSignals(config: LineupConfig, s: LineupSignals | undefined): ActSignal[] {
  const acts = new Map((s?.acts ?? []).map((a) => [squash(a.name), a]));
  const pool = new Map((s?.pool ?? []).map((p) => [squash(p.name), p]));
  const total = s?.total_votes ?? 0;
  const ranked = (s?.acts ?? []).filter((a) => a.picks > 0).map((a) => squash(a.name));
  const names = [...config.candidates.map((c) => c.name), ...(s?.acts ?? []).map((a) => a.name)];
  const seen = new Set<string>();
  const out: ActSignal[] = [];
  for (const name of names) {
    const key = squash(name);
    if (key === "" || seen.has(key)) continue;
    seen.add(key);
    const a = acts.get(key);
    const p = pool.get(key);
    const rank = ranked.indexOf(key);
    out.push({
      name,
      candidate: config.candidates.find((c) => squash(c.name) === key),
      account: p?.account ?? null,
      picks: a?.picks ?? 0,
      votes: a?.votes ?? 0,
      voters: a?.voters ?? null,
      newVoters: a?.new_voters ?? null,
      reasons: a?.top_reasons ?? [],
      share: total > 0 ? (a?.votes ?? 0) / total : 0,
      rank: rank >= 0 ? rank + 1 : null,
      geoVoters: s?.cities_visible ? a?.geo_voters ?? 0 : null,
      cities: s?.cities_visible ? a?.cities ?? [] : null,
      fans: p?.fans ?? null,
      overlap: p?.overlap ?? null,
    });
  }
  return out;
}

/** An act nobody's numbers cover yet (a pick outside the pool, or before the signals load). */
export const bareAct = (name: string, candidate?: Candidate): ActSignal =>
  ({ name, candidate, account: null, picks: 0, votes: 0, voters: null, newVoters: null, reasons: [], share: 0, rank: null, geoVoters: null, cities: null, fans: null, overlap: null });

/** The leading acts by votes on their picks, for the lineup poster. */
export const leadingActs = (acts: ActSignal[]) => acts.filter((a) => a.rank !== null).sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));

export const pct = (x: number) => `${Math.round(x * 100)}%`;

/** How old the numbers are, from the server's own timestamp (they sit behind a 60 s cache). */
export function freshness(generatedAt: string | undefined, now = Date.now()): string {
  const t = generatedAt ? Date.parse(generatedAt) : NaN;
  if (!Number.isFinite(t)) return "updating";
  const s = Math.max(0, Math.round((now - t) / 1000));
  return s < 10 ? "updated just now" : s < 120 ? `updated ${s} s ago` : `updated ${Math.round(s / 60)} min ago`;
}
