"use client";

import { useQuery } from "@tanstack/react-query";
import { qk } from "@/lib/query/keys";
import type { DropState } from "@/lib/types";

const POLL_MS = 1500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Polls the public, edge-cached state of a Drop (GET /api/drops/[id]/state, s-maxage=1). This
 * is what /live phones and the stage read: no session, no realtime connection, the same bytes
 * for everyone. `fresh` is false after a failed poll (show "Reconnecting", keep the last state).
 * The stage passes `origin` (one client per room) and polls every second. `enabled: false` stops
 * polling (a feed card that is off screen).
 */
export function useDropState(dropId: string, options: { intervalMs?: number; origin?: boolean; enabled?: boolean } = {}) {
  // Not a saved Drop yet (the /open live preview passes "preview"): nothing to poll, no 404s.
  const real = UUID.test(dropId);
  const origin = options.origin === true;
  const query = useQuery({
    queryKey: qk.dropState(dropId),
    enabled: real && (options.enabled ?? true),
    // A 404 (a stale QR, a deleted Drop) is final: stop polling instead of asking every tick.
    refetchInterval: (q) => (q.state.data === null ? false : options.intervalMs ?? POLL_MS),
    refetchIntervalInBackground: false,
    staleTime: 0,
    retry: 0,
    queryFn: async (): Promise<DropState | null> => {
      // no-cache: the browser would otherwise answer from its own stale-while-revalidate copy and
      // show a change (final, close, made real) up to 2 s late; the CDN still absorbs the room.
      // `origin`: the one projector skips the CDN's 1 s copy (a vote reaches the stage within ~1.5 s).
      const url = origin ? `/api/drops/${dropId}/state?at=${Date.now()}` : `/api/drops/${dropId}/state`;
      const response = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-cache" });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error("state_unavailable");
      return (await response.json()) as DropState;
    },
  });
  return {
    state: query.data ?? null,
    notFound: query.isSuccess && query.data === null,
    isLoading: query.isLoading,
    /** True while the last poll succeeded. */
    fresh: !query.isError,
    /** True when nothing has ever loaded and the last attempt failed. */
    failed: query.isError && query.data === undefined,
    refetch: query.refetch,
  };
}
