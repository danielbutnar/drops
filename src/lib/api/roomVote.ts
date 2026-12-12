"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DropState } from "@/lib/types";
import { ensureAccount } from "@/lib/auth/actions";

/**
 * The account-free room vote on /live (ops/LOAD_REPORT.md §4, fix (f)): this browser's device id
 * (localStorage `drops.device`, mirrored by the server in the HttpOnly `drops_device` cookie),
 * its votes on one Drop, and the one-tap vote. One vote per device per phase; the first stands.
 */

export type RoomMine = { open: string | null; final: string | null; kept?: boolean };
export type RoomPhase = "open" | "final";

const DEVICE_KEY = "drops.device";
const mineKey = (dropId: string) => ["room-vote", dropId] as const;
const store = (dropId: string) => `drops.room.${dropId}`;

function randomUuid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function localDevice(): string {
  try {
    const known = localStorage.getItem(DEVICE_KEY);
    if (known && /^[0-9a-f-]{36}$/i.test(known)) return known;
    const id = randomUuid();
    localStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return randomUuid();
  }
}

function readStored(dropId: string): RoomMine | undefined {
  try {
    const raw = localStorage.getItem(store(dropId));
    if (!raw) return undefined;
    const v = JSON.parse(raw) as RoomMine;
    return { open: typeof v.open === "string" ? v.open : null, final: typeof v.final === "string" ? v.final : null };
  } catch {
    return undefined;
  }
}

function writeStored(dropId: string, mine: RoomMine) {
  try {
    localStorage.setItem(store(dropId), JSON.stringify(mine));
  } catch {}
}

/** This device's votes: from localStorage at once, then confirmed by the server (cookie). */
export function useRoomVotes(dropId: string) {
  return useQuery({
    queryKey: mineKey(dropId),
    queryFn: async (): Promise<RoomMine> => {
      const res = await fetch(`/api/live/${dropId}/vote`, { headers: { "x-drops-device": localDevice() }, cache: "no-store" });
      if (!res.ok) return readStored(dropId) ?? { open: null, final: null };
      const body = (await res.json()) as RoomMine & { device_id?: string };
      const mine = { open: body.open ?? null, final: body.final ?? null };
      // The server's word wins; keep a vote this page knows of that the server read raced.
      const local = readStored(dropId);
      const merged = { open: mine.open ?? local?.open ?? null, final: mine.final ?? local?.final ?? null };
      writeStored(dropId, merged);
      return { ...merged, kept: body.kept === true };
    },
    staleTime: Infinity,
    retry: 1,
  });
}

export class RoomVoteError extends Error {}

const MESSAGES: Record<string, string> = {
  voting_closed: "Voting has closed.",
  not_on_ballot: "That entry isn't on the ballot any more.",
  rate_limited: "One moment, then tap again.",
  unavailable: "Couldn't count it. Tap again.",
};

/** One tap, one vote: optimistic, then the server's answer (which entry holds this phase's vote). */
export function useRoomVote(dropId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ entryId }: { entryId: string; phase: RoomPhase }) => {
      let res: Response;
      try {
        res = await fetch(`/api/live/${dropId}/vote`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ entry_id: entryId, device_id: localDevice() }), cache: "no-store" });
      } catch {
        throw new RoomVoteError("No connection. Tap again.");
      }
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; counted?: boolean; phase?: RoomPhase; entry_id?: string; error?: string };
      if (!res.ok || !body.ok || !body.phase) throw new RoomVoteError(MESSAGES[body.error ?? ""] ?? "Couldn't count it. Tap again.");
      return { counted: body.counted === true, phase: body.phase, entryId: body.entry_id ?? entryId };
    },
    onMutate: async ({ entryId, phase }) => {
      await queryClient.cancelQueries({ queryKey: mineKey(dropId) });
      const before = queryClient.getQueryData<RoomMine>(mineKey(dropId));
      queryClient.setQueryData<RoomMine>(mineKey(dropId), { open: before?.open ?? null, final: before?.final ?? null, [phase]: before?.[phase] ?? entryId });
      return { before };
    },
    onError: (_error, _vars, context) => {
      queryClient.setQueryData(mineKey(dropId), context?.before);
    },
    onSuccess: (result) => {
      const now = queryClient.getQueryData<RoomMine>(mineKey(dropId)) ?? { open: null, final: null };
      const next = { ...now, [result.phase]: result.entryId };
      queryClient.setQueryData(mineKey(dropId), next);
      writeStored(dropId, next);
    },
  });
}

/** Device votes on one Drop, to add to the account counts wherever a count is shown. */
export type RoomCounts = { open_total: number; final_total: number; devices: number; open_by_entry: Record<string, number> };
const NO_ROOM: RoomCounts = { open_total: 0, final_total: 0, devices: 0, open_by_entry: {} };

/**
 * The room's device votes on a Drop, read from the cached state endpoint (no extra database read
 * per viewer). While the Drop is open it refreshes every 3 s once phones have voted, else every
 * 15 s; a closed Drop reads once.
 */
export function useRoomCounts(dropId: string, live: boolean): RoomCounts {
  const query = useQuery({
    queryKey: ["room-counts", dropId],
    queryFn: async (): Promise<RoomCounts> => {
      const response = await fetch(`/api/drops/${dropId}/state`);
      if (!response.ok) return NO_ROOM;
      const room = ((await response.json()) as DropState).room;
      if (!room) return NO_ROOM;
      return { open_total: room.open_total, final_total: room.final_total, devices: room.devices, open_by_entry: room.open_by_entry ?? {} };
    },
    staleTime: 2_000,
    refetchInterval: (q) => (!live ? false : (q.state.data?.devices ?? 0) > 0 || (q.state.data?.open_total ?? 0) > 0 ? 3_000 : 15_000),
    refetchIntervalInBackground: false,
  });
  return query.data ?? NO_ROOM;
}

const keepKey = (dropId: string) => `drops.keep.${dropId}`;

/** The person asked to keep this Drop's room vote and has not been signed in for it yet. */
export function keepWanted(dropId: string): boolean {
  try {
    return localStorage.getItem(keepKey(dropId)) === "1";
  } catch {
    return false;
  }
}

/**
 * "Keep it on your profile" (PRODUCT_MODEL §4.5): sign in or join (the join sheet), then claim this
 * device's room votes for the account. The wish is remembered, so a sign-up that reloads the page
 * still ends in the claim when /live opens again signed in.
 */
export function useKeepRoomVote(dropId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<number> => {
      try {
        localStorage.setItem(keepKey(dropId), "1");
      } catch {}
      try {
        await ensureAccount("keep");
      } catch (error) {
        try {
          localStorage.removeItem(keepKey(dropId));
        } catch {}
        throw error;
      }
      let res: Response;
      try {
        res = await fetch(`/api/live/${dropId}/claim`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ device_id: localDevice() }), cache: "no-store" });
      } catch {
        throw new RoomVoteError("No connection. Tap again.");
      }
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; claimed?: number; error?: string };
      if (!res.ok || !body.ok) throw new RoomVoteError(MESSAGES[body.error ?? ""] ?? "Couldn't keep it. Tap again.");
      try {
        localStorage.removeItem(keepKey(dropId));
      } catch {}
      return body.claimed ?? 0;
    },
    onSuccess: () => {
      queryClient.setQueryData<RoomMine>(mineKey(dropId), (m) => (m ? { ...m, kept: true } : m));
      void queryClient.invalidateQueries({ queryKey: ["room-counts", dropId] });
    },
  });
}
