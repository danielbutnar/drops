"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { isSupabaseConfigured } from "@/lib/env";
import { qk } from "@/lib/query/keys";
import { getSupabase } from "@/lib/supabase/browser";
import type { DropTally } from "@/lib/types";

export type TallyMode = "live" | "polling" | "connecting";

const POLL_FAST_MS = 1500; // channel down: the fallback the architecture promises (1-2 s)
const POLL_RECONCILE_MS = 20_000; // channel up: catches the trailing update the 2/s throttle skipped

function newer(next: DropTally, current: DropTally | undefined): boolean {
  return !current || next.version >= current.version;
}

/**
 * The live tally of one Drop, for the Drop page and the stage (phones on /live poll the cached
 * state endpoint instead and hold no connection).
 *
 * One coalesced broadcast per Drop (topic `drop:<id>`, event `tally`, at most 2 per second,
 * sent by cast_vote / create_entry / close_drop in the database). While the channel is
 * subscribed the mode is "live" and a slow reconcile poll runs; if it errors, times out or
 * closes, the mode is "polling" and get_drop_tally is polled every 1.5 s. The mode is the
 * truth: show it with <LiveIndicator mode={mode} />.
 *
 * The tally lives in the query cache under qk.dropTally(id); mutations (useCastVote) write
 * their RPC result there too, and versions keep an older snapshot from overwriting a newer one.
 */
export function useDropTally(dropId: string | null | undefined, options: { enabled?: boolean; realtime?: boolean } = {}) {
  const enabled = (options.enabled ?? true) && !!dropId && isSupabaseConfigured;
  const useRealtime = options.realtime ?? true;
  const queryClient = useQueryClient();
  const [channelState, setChannelState] = useState<"connecting" | "up" | "down">("connecting");

  useEffect(() => {
    if (!enabled || !useRealtime || !dropId) return;
    const supabase = getSupabase();
    const key = qk.dropTally(dropId);
    const channel = supabase
      .channel(`drop:${dropId}`)
      .on("broadcast", { event: "tally" }, (message) => {
        const next = message.payload as DropTally;
        if (!next || typeof next.version !== "number") return;
        queryClient.setQueryData<DropTally>(key, (current) => (newer(next, current) ? next : current));
      })
      .subscribe((status) => {
        setChannelState(status === "SUBSCRIBED" ? "up" : status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED" ? "down" : "connecting");
      });
    return () => {
      void supabase.removeChannel(channel);
      setChannelState("connecting");
    };
  }, [enabled, useRealtime, dropId, queryClient]);

  const mode: TallyMode = !useRealtime || channelState === "down" ? "polling" : channelState === "up" ? "live" : "connecting";

  const query = useQuery({
    queryKey: qk.dropTally(dropId ?? ""),
    enabled,
    refetchInterval: mode === "live" ? POLL_RECONCILE_MS : POLL_FAST_MS,
    refetchIntervalInBackground: false,
    staleTime: 0,
    queryFn: async (): Promise<DropTally | null> => {
      const { data, error } = await getSupabase().rpc("get_drop_tally", { p_drop_id: dropId as string });
      if (error) throw error;
      const next = data as unknown as DropTally | null;
      const current = queryClient.getQueryData<DropTally | null>(qk.dropTally(dropId as string)) ?? undefined;
      // A poll that raced an optimistic or broadcast update must not roll it back.
      return next && newer(next, current) ? next : (current ?? next);
    },
  });

  return {
    tally: query.data ?? null,
    /** "live" = realtime channel subscribed; "polling" = fallback; "connecting" = not yet known. */
    mode: query.isError && mode !== "live" ? ("polling" as const) : mode,
    isLoading: query.isLoading,
    /** True when even polling fails: show stale numbers, never invented ones. */
    isStale: query.isError,
  };
}
