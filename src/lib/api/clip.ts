"use client";

import { useMemo } from "react";
import type { ClipSource } from "@/clip/engine/plan";
import { useDrop, useDropEntries, useEntry, useEntryChain } from "@/lib/api/drops";

/**
 * Everything a clip of one entry needs: the entry, its Drop (with owner), its remix ancestors
 * and the Drop's entries by votes (the field it stood in). Reuses the cached entry/drop/chain/
 * entries queries, so opening a clip from a page that already shows them costs no extra reads.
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
  const entries = useDropEntries(entry?.drop_id ?? "", "top", !!entry);
  const chainReady = !entry || !entry.parent_id || chain.isSuccess || chain.isError;
  // The field is a nice-to-have: a failed read still makes the clip (without the field beat).
  const fieldReady = !entry || entries.isSuccess || entries.isError;
  // One object per change of the underlying rows (query data is structurally shared), so pages
  // that re-render on every poll do not re-plan the clip and restart its playback.
  const ancestors = chain.data;
  const field = entries.data;
  const source = useMemo(
    () => (entry && drop && chainReady && fieldReady ? { drop, entry, ancestors: ancestors ?? [], field: field ?? [] } : null),
    [entry, drop, chainReady, fieldReady, ancestors, field],
  );
  return {
    source,
    isLoading: !!entryId && (entryQuery.isLoading || (!!entry && dropQuery.isLoading) || (!!entry?.parent_id && chain.isLoading) || (!!entry && entries.isLoading)),
    isError: entryQuery.isError || dropQuery.isError,
    refetch: () => {
      void entryQuery.refetch();
      void dropQuery.refetch();
    },
  };
}
