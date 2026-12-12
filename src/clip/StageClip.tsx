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
export default function StageClip({ winnerId, dropId, status }: { winnerId: string; dropId: string; status: DropStatus }) {
  const { source } = useClipSource(winnerId);
  // The cached Drop row may predate the close: the stage's polled status is the truth.
  const live = useMemo(() => (source ? { ...source, drop: { ...source.drop, status } } : null), [source, status]);
  const { plan, look } = usePlanAndLook(live, "winner_clip", "stage", `/live/${dropId}`);
  if (!plan || !look) return <div aria-hidden className="aspect-[9/16] h-full animate-skeleton rounded-card bg-sunken" />;
  return <ClipPlayer plan={plan} look={look} loop autoSound spaceKey className="h-full" buttonClassName="h-16 px-7 text-[28px] font-semibold" />;
}
