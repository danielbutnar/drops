"use client";

import clsx from "clsx";
import { Heart } from "lucide-react";
import { useLikeState, type LikeState } from "@/components/social/likes";
import { formatCount } from "@/components/ui/Bits";
import type { LikeTarget } from "@/lib/types";

/**
 * Like with its count (`like-button` with aria-pressed, `like-count`). Optimistic; the server's
 * count replaces the guess. Signed out: the first tap creates the guest, then likes.
 */
export function LikeButton({ kind, targetId, count, onArt = false, state }: { kind: LikeTarget; targetId: string; count: number; onArt?: boolean; state?: LikeState }) {
  const own = useLikeState(kind, targetId, count);
  const like = state ?? own;
  const liked = like.liked;
  const shown = like.count;
  const onClick = like.toggle;

  return (
    <span className="inline-flex items-center gap-1.5">
      <button type="button" data-testid="like-button" aria-pressed={liked} aria-label={liked ? "Unlike" : "Like"} disabled={like.pending} onClick={onClick}
        className={clsx("flex h-11 w-11 items-center justify-center rounded-pill bg-surface shadow-1 transition-transform duration-[120ms] ease-drop active:scale-[0.92]", liked ? "text-heat" : "text-ink")}>
        <Heart size={22} strokeWidth={1.75} fill={liked ? "currentColor" : "none"} aria-hidden />
      </button>
      <span data-testid="like-count" className={clsx("nums text-chip", onArt ? "rounded-pill bg-art-chip px-2 py-1 text-cream" : "text-ink")}>{formatCount(shown)}</span>
    </span>
  );
}
