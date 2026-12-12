"use client";

import { Heart } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { useToast } from "@/components/ui/Toast";
import { useMyLikes, useToggleLike } from "@/lib/api/social";
import { useSession } from "@/lib/auth/session";
import type { LikeTarget } from "@/lib/types";

/**
 * One like target's state, shared by its heart button and the double-tap on its art: optimistic,
 * the server's count replaces the guess. `like()` never un-likes (double-tap); `toggle()` does
 * (the heart). Signed out, the mutation asks for an account first (ensureAccount).
 */
export type LikeState = { liked: boolean; count: number; pending: boolean; signedIn: boolean; toggle: () => void; like: () => void };

export function useLikeState(kind: LikeTarget, targetId: string, count: number): LikeState {
  const { userId } = useSession();
  const likes = useMyLikes(kind);
  const mutation = useToggleLike(kind);
  const { toastError } = useToast();
  const [override, setOverride] = useState<{ liked: boolean; count: number } | null>(null);
  const liked = override?.liked ?? (likes.data ?? []).includes(targetId);
  const shown = override?.count ?? count;

  const toggle = () => {
    if (mutation.isPending) return;
    const before = { liked, count: shown };
    // Signed out, nothing changes until the like has happened (DESKTOP_AUDIT #12): the mutation
    // opens the join sheet, and the heart fills only once the server has counted it.
    if (userId !== null) setOverride({ liked: !liked, count: Math.max(shown + (liked ? -1 : 1), 0) });
    mutation.mutate(targetId, {
      onSuccess: (result) => setOverride({ liked: result.liked, count: result.likes_count }),
      onError: (error) => { setOverride(before); toastError(error); },
    });
  };
  const like = () => {
    if (!liked) toggle();
  };
  return { liked, count: shown, pending: mutation.isPending, signedIn: userId !== null, toggle, like };
}

const DOUBLE_MS = 300;

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

function HeartBurst({ x, y }: { x: number; y: number }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    const ease = "cubic-bezier(0.2, 0.8, 0.2, 1)";
    const animation = ref.current?.animate(
      [
        { transform: "scale(0.2) rotate(-12deg)", opacity: 0, easing: ease },
        { transform: "scale(1.15) rotate(-6deg)", opacity: 1, offset: 0.2, easing: ease },
        { transform: "scale(0.95) rotate(-6deg)", opacity: 1, offset: 0.35 },
        { transform: "scale(1) rotate(-6deg)", opacity: 1, offset: 0.7, easing: "ease-in" },
        { transform: "scale(1.1) translateY(-64px) rotate(-6deg)", opacity: 0 },
      ],
      { duration: 900, fill: "forwards" },
    );
    return () => animation?.cancel();
  }, []);
  return (
    <span ref={ref} className="absolute text-heat opacity-0" style={{ left: x - 48, top: y - 48 }}>
      <Heart size={96} strokeWidth={1.25} fill="currentColor" className="drop-shadow-[0_6px_18px_rgba(0,0,0,0.45)]" />
    </span>
  );
}

/** Big Heat hearts at the tap point (Instagram-style); none under reduced motion. */
export function useHeartBursts() {
  const [bursts, setBursts] = useState<{ id: number; x: number; y: number }[]>([]);
  const next = useRef(0);
  const add = useCallback((x: number, y: number) => {
    if (reducedMotion()) return;
    next.current += 1;
    const id = next.current;
    setBursts((list) => [...list.slice(-2), { id, x, y }]);
    window.setTimeout(() => setBursts((list) => list.filter((b) => b.id !== id)), 950);
  }, []);
  const layer = (
    <span aria-hidden className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
      {bursts.map((b) => <HeartBurst key={b.id} x={b.x} y={b.y} />)}
    </span>
  );
  return { add, layer };
}

/**
 * Double-tap (or double-click) to like on a feed card. Taps on elements marked `data-dbltap`
 * inside the card wait a moment: a second tap likes and never navigates; a single tap then
 * follows the link as before. Keyboard activation and modified clicks pass straight through.
 */
export function useDoubleTapCard(onDouble: (x: number, y: number) => void) {
  const router = useRouter();
  const last = useRef<{ at: number; timer: number | null }>({ at: 0, timer: null });
  return (e: MouseEvent<HTMLElement>) => {
    const zone = (e.target as HTMLElement).closest<HTMLElement>("[data-dbltap]");
    if (!zone || !e.currentTarget.contains(zone)) return;
    if (e.detail === 0 || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const state = last.current;
    if (state.timer !== null && e.timeStamp - state.at < DOUBLE_MS) {
      window.clearTimeout(state.timer);
      state.timer = null;
      onDouble(e.clientX - rect.left, e.clientY - rect.top);
      return;
    }
    const href = zone.closest("a")?.getAttribute("href") ?? null;
    state.at = e.timeStamp;
    if (state.timer !== null) window.clearTimeout(state.timer);
    state.timer = window.setTimeout(() => {
      state.timer = null;
      if (href) router.push(href);
    }, DOUBLE_MS);
  };
}

/** Double-tap on something that does not navigate (the entry page's render): no delay. */
export function useDoubleTap(onDouble: (x: number, y: number) => void) {
  const last = useRef(0);
  return (e: MouseEvent<HTMLElement>) => {
    if (e.detail === 0 || (e.target as HTMLElement).closest("button, a, input, textarea, select")) return;
    if (e.timeStamp - last.current < DOUBLE_MS) {
      last.current = 0;
      const rect = e.currentTarget.getBoundingClientRect();
      onDouble(e.clientX - rect.left, e.clientY - rect.top);
      return;
    }
    last.current = e.timeStamp;
  };
}
