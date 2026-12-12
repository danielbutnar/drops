"use client";

import type { ClipSource } from "@/clip/engine/plan";
import { useDrop, useEntry, useEntryChain } from "@/lib/api/drops";

/**
 * Everything a clip of one entry needs: the entry, its Drop (with owner) and its remix
 * ancestors. Reuses the cached entry/drop/chain queries, so opening a clip from a page that
 * already shows them costs no extra reads.
 */
export function useClipSource(entryId: string | null | undefined): {
  source: ClipSource | null;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
} {
  const entryQuery = useEntry(entryId ?? "");
  const entry = entryQuery.data ?? null;
  const dropQuery = useDrop(entry?.drop_id ?? "");
  const chain = useEntryChain(entry);
  const drop = dropQuery.data ?? null;
  const chainReady = !entry || !entry.parent_id || chain.isSuccess || chain.isError;
  const source = entry && drop && chainReady ? { drop, entry, ancestors: chain.data ?? [] } : null;
  return {
    source,
    isLoading: !!entryId && (entryQuery.isLoading || (!!entry && dropQuery.isLoading) || (!!entry?.parent_id && chain.isLoading)),
    isError: entryQuery.isError || dropQuery.isError,
    refetch: () => {
      void entryQuery.refetch();
      void dropQuery.refetch();
    },
  };
}
