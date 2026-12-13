"use client";

import { qualityFailure, QualityBarError, rulesChecked, type QualityBar } from "@/drops/quality";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { assertChecked, payloadTexts, precheck } from "@/ai/precheck";
import { ensureAccount } from "@/lib/auth/actions";
import { useSession } from "@/lib/auth/session";
import type { Json } from "@/lib/database.types";
import { qk } from "@/lib/query/keys";
import { getSupabase } from "@/lib/supabase/browser";
import {
  PROFILE_LITE, toDrop, toEntry, type CreditWithUser, type Drop, type DropTally, type DropWithOwner,
  type Entry, type EntryWithAuthor, type MadeRealProof, type ProfileLite, type Reward, type VoteResult,
} from "@/lib/types";
import type { DropRules } from "@/drops/rules";
import { warmRoom, withRoom } from "@/lib/api/roomTotals";

const DROP_SELECT = `*, owner:profiles!drops_owner_id_fkey(${PROFILE_LITE})`;
const ENTRY_SELECT = `*, author:profiles!entries_author_id_fkey(${PROFILE_LITE})`;

type WithOwner = { owner: unknown };
type WithAuthor = { author: unknown };

function withOwner(row: Parameters<typeof toDrop>[0] & WithOwner): DropWithOwner {
  return { ...toDrop(row), owner: row.owner as ProfileLite };
}
function withAuthor(row: Parameters<typeof toEntry>[0] & WithAuthor): EntryWithAuthor {
  return { ...toEntry(row), author: row.author as ProfileLite };
}

export type DropFilter = "live" | "made_real" | "all";
export type EntrySort = "top" | "new" | "remixes";

/** Drops for feeds and pickers, most people in first. Drafts never show. */
export function useDrops(filter: DropFilter = "live", options: { ownerId?: string; limit?: number; enabled?: boolean } = {}) {
  const key = `${filter}:${options.ownerId ?? ""}:${options.limit ?? 30}`;
  return useQuery({
    queryKey: qk.drops(key),
    enabled: options.enabled ?? true,
    queryFn: async (): Promise<DropWithOwner[]> => {
      warmRoom();
      let query = getSupabase().from("drops").select(DROP_SELECT).neq("status", "draft");
      if (filter === "live") query = query.in("status", ["live", "finalists"]);
      if (filter === "made_real") query = query.eq("status", "made_real");
      if (options.ownerId) query = query.eq("owner_id", options.ownerId);
      const { data, error } = await query
        .order("participants_count", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(options.limit ?? 30);
      if (error) throw error;
      return withRoom((data ?? []).map(withOwner));
    },
  });
}

export function useDrop(dropId: string) {
  return useQuery({
    queryKey: qk.drop(dropId),
    enabled: dropId !== "",
    queryFn: async (): Promise<DropWithOwner | null> => {
      const { data, error } = await getSupabase().from("drops").select(DROP_SELECT).eq("id", dropId).maybeSingle();
      if (error) throw error;
      return data ? withOwner(data) : null;
    },
  });
}

export function useDropEntries(dropId: string, sort: EntrySort = "top", enabled = true) {
  return useQuery({
    queryKey: qk.dropEntries(dropId, sort),
    enabled: enabled && dropId !== "",
    queryFn: async (): Promise<EntryWithAuthor[]> => {
      let query = getSupabase().from("entries").select(ENTRY_SELECT).eq("drop_id", dropId).eq("status", "published");
      if (sort === "remixes") query = query.not("parent_id", "is", null);
      query = sort === "new"
        ? query.order("created_at", { ascending: false })
        : query.order("votes_count", { ascending: false }).order("created_at", { ascending: true });
      const { data, error } = await query.limit(100);
      if (error) throw error;
      return (data ?? []).map(withAuthor);
    },
  });
}

export function useEntry(entryId: string) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: qk.entry(entryId),
    enabled: entryId !== "",
    queryFn: async (): Promise<EntryWithAuthor | null> => {
      warmRoom();
      // The entry and its Drop in one request (no waterfall on the entry page): the Drop seeds its own query.
      const { data, error } = await getSupabase().from("entries")
        .select(`${ENTRY_SELECT}, drop:drops!entries_drop_id_fkey(${DROP_SELECT})`).eq("id", entryId).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const { drop, ...row } = data as unknown as Parameters<typeof withAuthor>[0] & { drop: Parameters<typeof withOwner>[0] | null };
      if (drop) queryClient.setQueryData(qk.drop(drop.id), withOwner(drop));
      return withRoom(withAuthor(row));
    },
  });
}

/** Ancestors of an entry, root first, ending with the entry itself (the credit chain). */
export function useEntryChain(entry: Pick<Entry, "id" | "root_id" | "parent_id" | "generation"> | null | undefined) {
  return useQuery({
    queryKey: qk.entryChain(entry?.id ?? ""),
    enabled: !!entry,
    queryFn: async (): Promise<EntryWithAuthor[]> => {
      const e = entry as NonNullable<typeof entry>;
      if (!e.parent_id || !e.root_id) return [];
      // One read of the tree above this entry, then walk parent links in memory.
      const { data, error } = await getSupabase().from("entries").select(ENTRY_SELECT)
        .eq("root_id", e.root_id).lt("generation", e.generation).limit(500);
      if (error) throw error;
      const byId = new Map((data ?? []).map((row) => [row.id, withAuthor(row)]));
      const chain: EntryWithAuthor[] = [];
      let cursor: string | null = e.parent_id;
      while (cursor && byId.has(cursor) && chain.length < 64) {
        const node = byId.get(cursor) as EntryWithAuthor;
        chain.unshift(node);
        cursor = node.parent_id;
      }
      return withRoom(chain);
    },
  });
}

export function useEntryRemixes(entryId: string) {
  return useQuery({
    queryKey: qk.entryRemixes(entryId),
    queryFn: async (): Promise<EntryWithAuthor[]> => {
      const { data, error } = await getSupabase().from("entries").select(ENTRY_SELECT)
        .eq("parent_id", entryId).eq("status", "published").order("votes_count", { ascending: false }).limit(50);
      if (error) throw error;
      return withRoom((data ?? []).map(withAuthor));
    },
  });
}

export function useDropCredits(dropId: string, enabled = true) {
  return useQuery({
    queryKey: qk.dropCredits(dropId),
    enabled,
    queryFn: async (): Promise<(CreditWithUser & { generation: number })[]> => {
      const { data, error } = await getSupabase().from("credits")
        .select(`*, user:profiles!credits_user_id_fkey(${PROFILE_LITE}), entry:entries!credits_entry_id_fkey(generation)`)
        .eq("drop_id", dropId);
      if (error) throw error;
      return (data ?? [])
        .map((row) => ({
          ...row,
          role: row.role as "winner" | "chain",
          rewards: (Array.isArray(row.rewards) ? row.rewards : []) as unknown as Reward[],
          user: row.user as unknown as ProfileLite,
          generation: (row.entry as unknown as { generation: number } | null)?.generation ?? 0,
        }))
        .sort((a, b) => a.generation - b.generation);
    },
  });
}

// --- votes -------------------------------------------------------------------------------------------

export type MyVotes = { open: string[]; final: string | null };
const NO_VOTES: MyVotes = { open: [], final: null };

/** The signed-in user's own votes in a Drop (RLS returns nobody else's). */
export function useMyVotes(dropId: string) {
  const { userId } = useSession();
  return useQuery({
    queryKey: qk.myVotes(dropId, userId),
    enabled: userId !== null,
    queryFn: async (): Promise<MyVotes> => {
      const { data, error } = await getSupabase().from("votes").select("entry_id, phase")
        .eq("drop_id", dropId).eq("voter_id", userId as string);
      if (error) throw error;
      return {
        open: (data ?? []).filter((v) => v.phase === "open").map((v) => v.entry_id),
        final: (data ?? []).find((v) => v.phase === "final")?.entry_id ?? null,
      };
    },
  });
}

/** True when the signed-in user entered, remixed or voted in the Drop (their Moment). */
export function useIsParticipant(dropId: string, enabled = true) {
  const { userId } = useSession();
  return useQuery({
    queryKey: [...qk.drop(dropId), "participant", userId] as const,
    enabled: enabled && userId !== null,
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await getSupabase().from("drop_participants").select("user_id")
        .eq("drop_id", dropId).eq("user_id", userId as string).maybeSingle();
      if (error) throw error;
      return data !== null;
    },
  });
}

/** Attribution: the entry whose shared link brought this browser here (?ref-entry in the URL). */
function refEntry(): string | null {
  try {
    return window.sessionStorage.getItem("drops.ref_entry");
  } catch {
    return null;
  }
}

/**
 * Cast or take back a vote. Action-first: a signed-out tap creates the guest, then votes.
 * Optimistic on the tally and on "my votes"; the RPC's tally snapshot replaces the guess, and a
 * failure rolls both back (the caller toasts the error).
 */
export function useVote(dropId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { entryId: string; action: "vote" | "unvote"; phase?: "open" | "final" }): Promise<VoteResult & { userId: string; joinedAs?: string }> => {
      const account = await ensureAccount();
      const supabase = getSupabase();
      const { data, error } = input.action === "unvote"
        ? await supabase.rpc("unvote", { p_entry_id: input.entryId })
        : await supabase.rpc("cast_vote", { p_entry_id: input.entryId, p_phase: input.phase ?? "open", p_ref_entry_id: refEntry() });
      if (error) throw error;
      return { ...(data as unknown as VoteResult), userId: account.userId, joinedAs: account.handle };
    },
    onMutate: async (input) => {
      // Signed out, show nothing until the vote has happened (DESKTOP_AUDIT #12): the join sheet
      // opens inside mutationFn, and the server's answer updates the tally after joining.
      const { data: auth } = await getSupabase().auth.getSession();
      if (!auth.session) return { previousTally: undefined, votesQueries: [] as [readonly unknown[], MyVotes | undefined][] };
      const tallyKey = qk.dropTally(dropId);
      await queryClient.cancelQueries({ queryKey: tallyKey });
      const previousTally = queryClient.getQueryData<DropTally | null>(tallyKey);
      const votesQueries = queryClient.getQueriesData<MyVotes>({ queryKey: ["drop", dropId, "my-votes"] });
      const delta = input.action === "vote" ? 1 : -1;
      const phase = input.phase ?? "open";
      if (previousTally) {
        queryClient.setQueryData<DropTally>(tallyKey, phase === "final"
          ? { ...previousTally, final_votes_count: previousTally.final_votes_count + 1 }
          : {
              ...previousTally,
              votes_count: Math.max(previousTally.votes_count + delta, 0),
              entry_votes: { ...previousTally.entry_votes, [input.entryId]: Math.max((previousTally.entry_votes[input.entryId] ?? 0) + delta, 0) },
            });
      }
      for (const [key, value] of votesQueries) {
        const mine = value ?? NO_VOTES;
        queryClient.setQueryData<MyVotes>(key, phase === "final"
          ? { ...mine, final: input.entryId }
          : { ...mine, open: input.action === "vote" ? [...new Set([...mine.open, input.entryId])] : mine.open.filter((id) => id !== input.entryId) });
      }
      return { previousTally, votesQueries };
    },
    onError: (_error, _input, context) => {
      if (context?.previousTally !== undefined) queryClient.setQueryData(qk.dropTally(dropId), context.previousTally);
      for (const [key, value] of context?.votesQueries ?? []) queryClient.setQueryData(key, value);
    },
    onSuccess: (result) => {
      queryClient.setQueryData<DropTally | null>(qk.dropTally(dropId), (current) =>
        !current || result.tally.version >= current.version ? result.tally : current);
      void queryClient.invalidateQueries({ queryKey: qk.myVotes(dropId, result.userId) });
    },
  });
}

// --- entries and owner actions --------------------------------------------------------------------------

/**
 * Quality bar "checked" (src/drops/quality.ts): the type's own rules, before anything is sent, so
 * the toast names the rule. The database enforces the same rules (quality_rules) as a backstop.
 */
export async function assertQualityBar(
  queryClient: QueryClient, dropId: string, payload: Record<string, unknown>, parentId: string | null, saving = false,
): Promise<void> {
  const drop = queryClient.getQueryData<DropWithOwner | null>(qk.drop(dropId))
    ?? (await getSupabase().from("drops").select("type, config").eq("id", dropId).maybeSingle()).data;
  if (!drop || !rulesChecked(drop.config)) return;
  const parent = parentId
    ? (await getSupabase().from("entries").select("payload").eq("id", parentId).maybeSingle()).data?.payload ?? null
    : null;
  const hint = qualityFailure(drop as DropWithOwner, payload, parent);
  if (hint) throw new QualityBarError(hint, saving);
}

export function useCreateEntry(dropId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { payload: Record<string, unknown>; caption?: string | null; parentId?: string | null; termsAccepted: boolean; aiAssisted?: boolean }): Promise<Entry> => {
      await ensureAccount();
      await assertQualityBar(queryClient, dropId, input.payload, input.parentId ?? null);
      // AI moderation before publish: a hold makes create_entry store the entry as pending.
      // An entry that doesn't fit the Drop throws here (FitError): nothing is sent, the sheet keeps it.
      assertChecked(await precheck("entry", [input.caption ?? "", ...payloadTexts(input.payload)], dropId));
      const { data, error } = await getSupabase().rpc("create_entry", {
        p_drop_id: dropId,
        p_payload: input.payload as Json,
        p_caption: input.caption ?? null,
        p_parent_id: input.parentId ?? null,
        p_terms_accepted: input.termsAccepted,
        p_ai_assisted: input.aiAssisted ?? false,
      });
      if (error) throw error;
      return toEntry(data);
    },
    onSuccess: () => {
      // Only what a new entry changes: the Drop's entry lists (every sort) and the Drop row itself.
      // The tally moves by broadcast; votes, credits and state are untouched.
      void queryClient.invalidateQueries({ queryKey: [...qk.drop(dropId), "entries"] });
      void queryClient.invalidateQueries({ queryKey: qk.drop(dropId), exact: true });
    },
  });
}

export function useOpenDrop() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { type: string; title: string; brief: string; config: Record<string, unknown>; rules: Partial<DropRules>; cover?: Record<string, unknown>; closesAt?: string | null; closesInHours?: number }): Promise<Drop> => {
      await ensureAccount();
      // Computed here, at the moment of publishing (never during render).
      const closesAt = input.closesAt ?? (input.closesInHours ? new Date(Date.now() + input.closesInHours * 3_600_000).toISOString() : null);
      const { data, error } = await getSupabase().rpc("open_drop", {
        p_type: input.type, p_title: input.title, p_brief: input.brief,
        p_config: input.config as Json, p_rules: input.rules as Json, p_cover: (input.cover ?? {}) as Json,
        p_closes_at: closesAt, p_publish: true,
      });
      if (error) throw error;
      return toDrop(data);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["drops"] });
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
  });
}

export type OwnerAction =
  | { kind: "start_final"; durationSeconds?: number }
  | { kind: "close"; winnerEntryId?: string }
  | { kind: "made_real"; proof: Omit<MadeRealProof, "at"> }
  | { kind: "lock_entries" }
  | { kind: "hide_entry"; entryId: string; hidden: boolean }
  | { kind: "quality_bar"; bar: QualityBar };

/** Owner controls of a Drop. The database checks ownership; the UI only hides the buttons. */
export function useOwnerAction(dropId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (action: OwnerAction): Promise<void> => {
      const supabase = getSupabase();
      const { error } =
        action.kind === "start_final" ? await supabase.rpc("start_final", { p_drop_id: dropId, p_duration_seconds: action.durationSeconds ?? null })
        : action.kind === "close" ? await supabase.rpc("close_drop", { p_drop_id: dropId, p_winner_entry_id: action.winnerEntryId ?? null })
        : action.kind === "made_real" ? await supabase.rpc("mark_made_real", { p_drop_id: dropId, p_proof: action.proof as Json })
        : action.kind === "lock_entries" ? await supabase.rpc("lock_entries", { p_drop_id: dropId })
        : action.kind === "quality_bar" ? await supabase.rpc("set_drop_quality_bar", { p_drop_id: dropId, p_bar: action.bar })
        : await supabase.rpc("hide_entry", { p_entry_id: action.entryId, p_hidden: action.hidden });
      if (error) throw error;
    },
    onSuccess: () => {
      // The Drop row, its entry lists (hide, close) and its tally (status, phase); not the rest of the family.
      void queryClient.invalidateQueries({ queryKey: [...qk.drop(dropId), "entries"] });
      void queryClient.invalidateQueries({ queryKey: qk.drop(dropId), exact: true });
      void queryClient.invalidateQueries({ queryKey: qk.dropTally(dropId) });
      void queryClient.invalidateQueries({ queryKey: ["drops"] });
    },
  });
}
