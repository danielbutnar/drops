"use client";

import clsx from "clsx";
import { Heart } from "lucide-react";
import { useState } from "react";
import { formatCount } from "@/components/ui/Bits";
import { useToast } from "@/components/ui/Toast";
import { useMyLikes, useToggleLike } from "@/lib/api/social";
import type { LikeTarget } from "@/lib/types";

/**
 * Like with its count (`like-button` with aria-pressed, `like-count`). Optimistic; the server's
 * count replaces the guess. Signed out: the first tap creates the guest, then likes.
 */
export function LikeButton({ kind, targetId, count, onArt = false }: { kind: LikeTarget; targetId: string; count: number; onArt?: boolean }) {
  const likes = useMyLikes(kind);
  const toggle = useToggleLike(kind);
  const { toastError } = useToast();
  const [override, setOverride] = useState<{ liked: boolean; count: number } | null>(null);

  const liked = override?.liked ?? (likes.data ?? []).includes(targetId);
  const shown = override?.count ?? count;

  const onClick = () => {
    const before = { liked, count: shown };
    setOverride({ liked: !liked, count: Math.max(shown + (liked ? -1 : 1), 0) });
    toggle.mutate(targetId, {
      onSuccess: (result) => setOverride({ liked: result.liked, count: result.likes_count }),
      onError: (error) => { setOverride(before); toastError(error); },
    });
  };

  return (
    <span className="inline-flex items-center gap-1.5">
      <button type="button" data-testid="like-button" aria-pressed={liked} aria-label={liked ? "Unlike" : "Like"} disabled={toggle.isPending} onClick={onClick}
        className={clsx("flex h-11 w-11 items-center justify-center rounded-pill bg-surface shadow-1 transition-transform duration-[120ms] ease-drop active:scale-[0.92]", liked ? "text-heat" : "text-ink")}>
        <Heart size={22} strokeWidth={1.75} fill={liked ? "currentColor" : "none"} aria-hidden />
      </button>
      <span data-testid="like-count" className={clsx("nums text-chip", onArt ? "rounded-pill bg-art-chip px-2 py-1 text-cream" : "text-ink")}>{formatCount(shown)}</span>
    </span>
  );
}
