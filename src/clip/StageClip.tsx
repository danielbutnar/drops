"use client";

import { useMemo } from "react";
import { ClipPlayer } from "@/clip/ClipPlayer";
import { usePlanAndLook } from "@/clip/ClipStudio";
import { useClipSource } from "@/lib/api/clip";
import type { DropStatus } from "@/lib/types";

/**
 * The winner clip on the projector. Plays silently on a loop; with sound at once when this
 * device already unlocked audio (the owner's "Make it real" tap), otherwise after a tap on
 * "Play with sound". The end card points the room at /live/<id>. Loaded on demand so the
 * stage stays light until there is a winner.
 */
export default function StageClip({ winnerId, dropId, status, counts }: {
  winnerId: string; dropId: string; status: DropStatus;
  /** The room's numbers (get_room_state: accounts + phones), so the clip never says fewer than the stage beside it. */
  counts?: { participants_count: number; votes_count: number };
}) {
  const { source } = useClipSource(winnerId);
  // The cached Drop row may predate the close: the stage's polled status is the truth.
  const people = counts?.participants_count;
  const votes = counts?.votes_count;
  const live = useMemo(() => (source ? {
    ...source,
    drop: { ...source.drop, status, ...(people != null ? { participants_count: people } : {}), ...(votes != null ? { votes_count: votes } : {}) },
  } : null), [source, status, people, votes]);
  const { plan, look } = usePlanAndLook(live, "winner_clip", "stage", `/live/${dropId}`);
  if (!plan || !look) return <div aria-hidden className="aspect-[9/16] h-full animate-skeleton rounded-card bg-sunken" />;
  return <ClipPlayer plan={plan} look={look} loop autoSound spaceKey className="h-full" buttonClassName="h-16 px-7 text-[28px] font-semibold" />;
}
