"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/**
 * The account-free room vote on /live (ops/LOAD_REPORT.md §4, fix (f)): this browser's device id
 * (localStorage `drops.device`, mirrored by the server in the HttpOnly `drops_device` cookie),
 * its votes on one Drop, and the one-tap vote. One vote per device per phase; the first stands.
 */

export type RoomMine = { open: string | null; final: string | null };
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
      return merged;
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
