"use client";

import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { useSession } from "@/lib/auth/session";
import type { Tables } from "@/lib/database.types";
import { qk } from "@/lib/query/keys";
import { getPublicSupabase, getSupabase } from "@/lib/supabase/browser";
import {
  PROFILE_LITE, toDrop, toEntry, type DropWithOwner, type EntryWithAuthor, type ProfileLite,
} from "@/lib/types";
import { warmRoom, withRoom } from "@/lib/api/roomTotals";
import { RETIRED_TYPES } from "@/drops/registry";

/**
 * Slice 2 (social) reads: the ranked home feed, Discover shelves, the remix tree. Writes reuse
 * the hooks in drops.ts / social.ts (likes, votes, follows, comments).
 */

type RawDrop = Tables<"drops"> & { owner: ProfileLite };
type RawEntry = Tables<"entries"> & { author: ProfileLite };

/** RPCs added by this slice's migration; typed here until database.types.ts is regenerated. */
async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const client = getSupabase() as unknown as {
    rpc: (name: string, params: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
  };
  const { data, error } = await client.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

/** A live Drop past its deadline is shown closed (get_feed does the same on the server). */
export function dropOf(row: RawDrop): DropWithOwner {
  const drop = { ...toDrop(row), owner: row.owner };
  return drop.status === "live" && drop.closes_at !== null && new Date(drop.closes_at).getTime() <= Date.now()
    ? { ...drop, status: "closed" }
    : drop;
}
export function entryOf(row: RawEntry): EntryWithAuthor {
  return { ...toEntry(row), author: row.author };
}

// --- feed ----------------------------------------------------------------------------------------------

export type FeedTab = "for-you" | "following" | "live";
export type ChainNode = { id: string; generation: number; payload: Record<string, unknown>; author: ProfileLite };
export type CreditLine = { handle: string; role: "winner" | "chain"; share_pct: number; generation: number };

export type FeedItem =
  | { kind: "drop"; key: string; drop: DropWithOwner; lead: EntryWithAuthor | null; room?: DropWithOwner }
  | { kind: "moment"; key: string; drop: DropWithOwner; lead: EntryWithAuthor | null; credits: CreditLine[]; tookPart: boolean }
  | { kind: "entry"; key: string; drop: DropWithOwner; entry: EntryWithAuthor; parentAuthor: ProfileLite | null }
  | { kind: "chain"; key: string; drop: DropWithOwner; entry: EntryWithAuthor; ancestors: ChainNode[] };

type RawPage = {
  page: number;
  drops: { drop: RawDrop; lead: RawEntry | null }[];
  moments: { drop: RawDrop; lead: RawEntry | null; credits: CreditLine[]; took_part: boolean }[];
  entries: { entry: RawEntry; drop: RawDrop; parent_author: ProfileLite | null }[];
  chains: { entry: RawEntry; drop: RawDrop; ancestors: ChainNode[] }[];
};

const PAGE_SIZE = 4;
/**
 * Mix per page (PRODUCT_MODEL v2 change 11, Home row): two MADE REAL proofs in a page of ten, so
 * about 1 card in 4 is a proof. The first page of For you runs the cold start: card 1 the top open
 * Drop (the Room Drop while it runs), card 2 the next open Drop (a Global Records artist's, by rank),
 * card 3 a MADE REAL proof, card 4 card 2's top entry with its context row and Vote.
 */
const PATTERN: FeedItem["kind"][] = ["drop", "drop", "moment", "entry", "drop", "chain", "moment", "entry", "drop", "entry"];

/** The Room Drop leads Home only with this many real entries (social bar S1). */
export const ROOM_LEAD_MIN = 5;
/** The tonight's-room Drop: the official account's live-real Drop, open now (get_feed boosts it). */
export function isRoomDrop(drop: DropWithOwner): boolean {
  return drop.is_live_real && drop.owner.handle === "drops" && (drop.status === "live" || drop.status === "finalists");
}
// The 3D formats lead when the Room Drop cannot: a tee, a hoodie, a sign.
const LEAD_TYPES = ["merch", "design"];

/**
 * Card 1 of For you (social bar S1): never a retired format, and the Room Drop only once it has
 * ROOM_LEAD_MIN entries. Until then the best open 3D-design Drop leads and carries a slim row that
 * points at the room (`room`); the Room Drop itself moves to the third Drop card.
 */
function pickLead(drops: Extract<FeedItem, { kind: "drop" }>[]): Extract<FeedItem, { kind: "drop" }>[] {
  const first = drops[0];
  if (!first) return drops;
  const retired = (d: Extract<FeedItem, { kind: "drop" }>) => RETIRED_TYPES.has(d.drop.type);
  const room = drops.find((d) => isRoomDrop(d.drop) && !retired(d));
  if (room && room.drop.entries_count >= ROOM_LEAD_MIN) return [room, ...drops.filter((d) => d !== room)];
  if (!retired(first) && !isRoomDrop(first.drop)) return drops;
  const lead = drops.find((d) => d !== room && !retired(d) && !isRoomDrop(d.drop) && d.drop.status === "live" && LEAD_TYPES.includes(d.drop.type))
    ?? drops.find((d) => d !== room && !retired(d) && !isRoomDrop(d.drop));
  if (!lead) return drops;
  // Retired formats go last (the old Room Drop stays reachable until its replacement opens).
  const others = drops.filter((d) => d !== lead && d !== room).sort((a, b) => Number(retired(a)) - Number(retired(b)));
  return [{ ...lead, room: room?.drop }, ...others.slice(0, 1), ...(room ? [room] : []), ...others.slice(1)];
}

function interleave(page: RawPage, coldStart = false): FeedItem[] {
  const queues: Record<FeedItem["kind"], FeedItem[]> = {
    drop: page.drops.map((r) => ({ kind: "drop", key: `drop:${r.drop.id}`, drop: dropOf(r.drop), lead: r.lead ? entryOf(r.lead) : null })),
    moment: page.moments.map((r) => ({
      kind: "moment", key: `moment:${r.drop.id}`, drop: dropOf(r.drop), lead: r.lead ? entryOf(r.lead) : null,
      credits: (r.credits ?? []).map((c) => ({ ...c, share_pct: Number(c.share_pct) })), tookPart: r.took_part,
    })),
    entry: page.entries.map((r) => ({ kind: "entry", key: `entry:${r.entry.id}`, drop: dropOf(r.drop), entry: entryOf(r.entry), parentAuthor: r.parent_author })),
    chain: page.chains.map((r) => ({ kind: "chain", key: `chain:${r.entry.id}`, drop: dropOf(r.drop), entry: entryOf(r.entry), ancestors: r.ancestors ?? [] })),
  };
  if (coldStart) queues.drop = pickLead(queues.drop as Extract<FeedItem, { kind: "drop" }>[]);
  // Cold start, card 4: the top entry of card 2's Drop (only while that Drop is open).
  const second = queues.drop[1];
  if (coldStart && second?.kind === "drop" && second.lead && second.drop.status === "live" && second.lead.status === "published") {
    const lead = second.lead;
    queues.entry = [
      { kind: "entry", key: `entry:${lead.id}`, drop: second.drop, entry: lead, parentAuthor: null },
      ...queues.entry.filter((item) => item.key !== `entry:${lead.id}`),
    ];
    queues.chain = queues.chain.filter((item) => item.kind !== "chain" || item.entry.id !== lead.id);
  }
  const out: FeedItem[] = [];
  for (const kind of PATTERN) {
    const next = queues[kind].shift();
    if (next) out.push(next);
  }
  for (const kind of ["drop", "entry", "moment", "chain"] as const) out.push(...queues[kind]);
  return out;
}

/**
 * One page's items, built once per page object: loading the next page keeps every card already
 * built (same objects, so no card re-renders and the sound playing now never restarts).
 */
const built = new WeakMap<RawPage, { coldStart: boolean; items: FeedItem[] }>();
function interleaveOnce(page: RawPage, coldStart: boolean): FeedItem[] {
  const hit = built.get(page);
  if (hit && hit.coldStart === coldStart) return hit.items;
  const items = interleave(page, coldStart);
  built.set(page, { coldStart, items });
  return items;
}

function hasMore(page: RawPage): boolean {
  return page.drops.length === PAGE_SIZE || page.entries.length === PAGE_SIZE - 1 || page.moments.length === 2 || page.chains.length === 1;
}

/** The home feed for a tab, page by page (infinite scroll). Items are unique across pages. */
export function useFeed(tab: FeedTab) {
  const { userId, status } = useSession();
  const query = useInfiniteQuery({
    queryKey: qk.feed(tab, userId),
    enabled: status !== "loading",
    initialPageParam: 0,
    staleTime: 30_000,
    queryFn: ({ pageParam }) => {
      warmRoom();
      return rpc<RawPage>("get_feed", { p_tab: tab, p_page: pageParam, p_size: PAGE_SIZE }).then(withRoom);
    },
    getNextPageParam: (last) => (hasMore(last) ? last.page + 1 : undefined),
  });
  // Stable while the pages are: a re-render of the feed (the card in view changing) keeps every item.
  const pages = query.data?.pages;
  const items = useMemo(() => {
    const seen = new Set<string>();
    const out: FeedItem[] = [];
    for (const page of pages ?? []) {
      for (const item of interleaveOnce(page, tab === "for-you" && page.page === 0)) {
        if (seen.has(item.key)) continue;
        seen.add(item.key);
        out.push(item);
      }
    }
    return out;
  }, [pages, tab]);
  return { ...query, items, isPending: query.isPending || status === "loading" };
}

// --- discover ------------------------------------------------------------------------------------------

export type TopCreator = ProfileLite & { entries: number; votes: number; remixes: number; wins: number };

/** Top creators of the last week, aggregated in the database. */
export function useTopCreators(days = 7) {
  return useQuery({
    queryKey: [...qk.drops("top-creators"), days] as const,
    staleTime: 60_000,
    queryFn: () => rpc<TopCreator[]>("top_creators", { p_days: days, p_limit: 5 }),
  });
}

// `!inner` + the is_test filters keep test accounts out of every public shelf.
const DROP_SELECT = `*, owner:profiles!drops_owner_id_fkey!inner(${PROFILE_LITE})`;
const ENTRY_WITH_DROP = `*, author:profiles!entries_author_id_fkey!inner(${PROFILE_LITE}), drop:drops!entries_drop_id_fkey!inner(*, owner:profiles!drops_owner_id_fkey!inner(${PROFILE_LITE}))`;

/** Drops of one type (or all), people-in first; live and finalists before the rest. */
export function useTrendingDrops(type: string | null) {
  const queryClient = useQueryClient();
  const queryKey = qk.drops(`trending:${type ?? "all"}`);
  return useQuery({
    queryKey,
    staleTime: 60_000,
    queryFn: async (): Promise<DropWithOwner[]> => {
      // Public rows from the session-free client (no wait on auth start-up); the tiles show as
      // soon as they arrive and the room's device votes are filled in afterwards.
      let query = getPublicSupabase().from("drops").select(DROP_SELECT).in("status", ["live", "finalists", "closed", "made_real"]).eq("owner.is_test", false);
      if (type) query = query.eq("type", type);
      const { data, error } = await query.order("participants_count", { ascending: false }).limit(36);
      if (error) throw error;
      const rows = (data ?? []).map((row) => dropOf(row as unknown as RawDrop));
      const rank = (d: DropWithOwner) => (d.status === "made_real" ? 1 : 0);
      const sorted = rows.sort((a, b) => rank(a) - rank(b));
      void withRoom(structuredClone(sorted)).then((filled) => queryClient.setQueryData(queryKey, filled));
      return sorted;
    },
  });
}

/** Type keys that have at least one visible Drop (the filter chips of Discover). */
export function useDropTypesInUse() {
  return useQuery({
    queryKey: qk.drops("types-in-use"),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await getSupabase().from("drops").select("type").in("status", ["live", "finalists", "made_real"]).limit(500);
      if (error) throw error;
      // A retired type (no new Drops of it) gets no chip, even while one of its Drops is still up.
      return [...new Set((data ?? []).map((row) => row.type))].filter((type) => !RETIRED_TYPES.has(type));
    },
  });
}

export type EntryWithDrop = EntryWithAuthor & { drop: DropWithOwner };

/** The Pinterest-style grid: the most-loved entries across Drops. */
export function useEntryGrid() {
  return useQuery({
    queryKey: qk.drops("entry-grid"),
    staleTime: 60_000,
    queryFn: async (): Promise<EntryWithDrop[]> => {
      warmRoom();
      const { data, error } = await getSupabase().from("entries").select(ENTRY_WITH_DROP)
        .eq("status", "published").eq("author.is_test", false).neq("drop.status", "draft").eq("drop.owner.is_test", false)
        .order("likes_count", { ascending: false }).order("votes_count", { ascending: false }).limit(24);
      if (error) throw error;
      return withRoom((data ?? [])
        .map((row) => {
          const r = row as unknown as RawEntry & { drop: RawDrop | null };
          return r.drop ? { ...entryOf(r), drop: dropOf(r.drop) } : null;
        })
        .filter((e): e is EntryWithDrop => e !== null && e.drop.status !== "draft"));
    },
  });
}

// --- remix tree ----------------------------------------------------------------------------------------

/** Every published entry of one remix tree (root first by generation), for the tree view. */
export function useRemixTree(rootId: string | null | undefined) {
  return useQuery({
    queryKey: [...qk.entry(rootId ?? ""), "tree"] as const,
    enabled: !!rootId,
    queryFn: async (): Promise<EntryWithAuthor[]> => {
      const { data, error } = await getSupabase().from("entries").select(`*, author:profiles!entries_author_id_fkey(${PROFILE_LITE})`)
        .or(`root_id.eq.${rootId},id.eq.${rootId}`).eq("status", "published")
        .order("generation", { ascending: true }).order("votes_count", { ascending: false }).limit(200);
      if (error) throw error;
      return withRoom((data ?? []).map((row) => entryOf(row as unknown as RawEntry)));
    },
  });
}

/**
 * SPEC §4: winner 50%, root 25%, the rest shared equally by everyone in between; two
 * generations 50/50; no ancestors 100%. Returns shares root first, winner last.
 */
export function creditSplit(length: number): number[] {
  if (length <= 1) return [100];
  if (length === 2) return [50, 50];
  const middle = 25 / (length - 2);
  return [25, ...Array.from({ length: length - 2 }, () => middle), 50];
}

export function formatPct(value: number): string {
  return `${value.toLocaleString("en", { maximumFractionDigits: 1 })}%`;
}

/**
 * Discover search: accounts and Drops. Drops match by title or by their owner's name or handle
 * (UX audit #22: "nora" finds Nora Vânt's Drops). Voter-only seed fans (avatar.lurker) and test
 * accounts stay out.
 */
export function useDiscoverSearch(term: string) {
  const q = term.trim().replace(/[%_,()]/g, "").slice(0, 40);
  return useQuery({
    queryKey: [...qk.search(q), "discover"],
    enabled: q.length >= 2,
    staleTime: 30_000,
    queryFn: async () => {
      const supabase = getSupabase();
      const dropColumns = "id, title, type, status, participants_count, owner:profiles!drops_owner_id_fkey!inner(is_test, display_name, handle)";
      const [profiles, drops, byOwner] = await Promise.all([
        supabase.from("profiles").select(`${PROFILE_LITE}, followers_count`).eq("is_test", false).not("avatar", "cs", JSON.stringify({ lurker: true }))
          .or(`handle.ilike.${q}%,display_name.ilike.%${q}%`).order("followers_count", { ascending: false }).limit(8),
        supabase.from("drops").select(dropColumns).neq("status", "draft").eq("owner.is_test", false)
          .ilike("title", `%${q}%`).order("participants_count", { ascending: false }).limit(8),
        supabase.from("drops").select(dropColumns).neq("status", "draft").eq("owner.is_test", false)
          .or(`display_name.ilike.%${q}%,handle.ilike.${q}%`, { referencedTable: "owner" })
          .order("participants_count", { ascending: false }).limit(8),
      ]);
      if (profiles.error) throw profiles.error;
      if (drops.error) throw drops.error;
      if (byOwner.error) throw byOwner.error;
      const seen = new Set<string>();
      const merged = [...(drops.data ?? []), ...(byOwner.data ?? [])].filter((d) => !seen.has(d.id) && seen.add(d.id)).slice(0, 12);
      return {
        profiles: (profiles.data ?? []) as unknown as (ProfileLite & { followers_count: number })[],
        drops: await withRoom(merged.map((d) => {
          const owner = d.owner as unknown as { display_name: string; handle: string } | null;
          return { id: d.id, title: d.title, type: d.type, status: d.status, participants_count: d.participants_count, owner_name: owner?.display_name ?? null };
        })),
      };
    },
  });
}
