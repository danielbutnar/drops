"use client";

/**
 * The card you're looking at (QUICK_WINS #1): one IntersectionObserver per feed card says whether
 * it is at least 60% on screen in a visible tab. Only that card polls its Drop's public state
 * (GET /api/drops/{id}/state, CDN-cached) every 4 s, and its real numbers roll when they change:
 * "N fans in" and the lead chip's votes (the chip swaps to a new leader). Off-screen cards and
 * hidden tabs never poll; nothing moves unless the database moved.
 *
 * `useCardVisible()` is the one readable "active card" signal for anything inside a card (the
 * sound disc plays only while its card is the one in view).
 */
import { createContext, useContext, useEffect, useState, type ReactNode, type RefObject } from "react";
import { FansIn } from "@/drops/components/Clarity";
import { useDropState } from "@/lib/realtime/useDropState";
import type { AvatarParams, DropState } from "@/lib/types";

const POLL_MS = 4000;

type Live = { visible: boolean; state: DropState | null };
const LiveContext = createContext<Live>({ visible: false, state: null });

/** True while at least `threshold` of the element is on screen and the tab is visible. */
function useInView(ref: RefObject<HTMLElement | null>, threshold = 0.6): boolean {
  const [onScreen, setOnScreen] = useState(false);
  const [tabVisible, setTabVisible] = useState(() => typeof document === "undefined" || document.visibilityState === "visible");
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOnScreen(Boolean(e?.isIntersecting && e.intersectionRatio >= threshold)), { threshold: [0, threshold, 1] });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, threshold]);
  useEffect(() => {
    const sync = () => setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);
  return onScreen && tabVisible;
}

/**
 * Wraps one feed card (CardFrame). `poll` is false for cards whose numbers can no longer move
 * (an ended or made-real Drop): they still report `visible`, they never fetch.
 */
export function CardLiveScope({ cardRef, dropId, poll, children }: { cardRef: RefObject<HTMLElement | null>; dropId: string; poll: boolean; children: ReactNode }) {
  const visible = useInView(cardRef);
  const { state } = useDropState(dropId, { intervalMs: POLL_MS, enabled: poll && visible });
  return <LiveContext.Provider value={{ visible, state: poll ? state : null }}>{children}</LiveContext.Provider>;
}

/** Is this card the one being looked at (at least 60% on screen, tab visible)? */
export function useCardVisible(): boolean {
  return useContext(LiveContext).visible;
}

/** The card's Drop state from its last poll, or null (not polled yet, or the card doesn't poll). */
export function useCardState(): DropState | null {
  return useContext(LiveContext).state;
}

/** "N fans in", live while the card is in view. */
export function LiveFansIn({ count, ended }: { count: number; ended: boolean }) {
  const state = useCardState();
  return <FansIn count={state?.participants_count ?? count} ended={ended} roll />;
}

export type LeadView = { id: string; handle: string; name: string; avatar: AvatarParams | null; votes: number };

/**
 * The leading entry as the card shows it: the feed's lead, with its live vote count, or the new
 * leader once the open ballot (account + room votes) says someone overtook it.
 */
export function useLiveLead(lead: LeadView | null): LeadView | null {
  const state = useCardState();
  if (!lead) return null;
  const top = state?.entries?.[0];
  if (!top) return lead;
  if (top.id === lead.id) return { ...lead, votes: top.votes_count };
  const mine = state?.entries?.find((e) => e.id === lead.id);
  const leadVotes = mine?.votes_count ?? lead.votes;
  return top.votes_count > leadVotes
    ? { id: top.id, handle: top.author_handle, name: top.author_name, avatar: { seed: top.author_handle }, votes: top.votes_count }
    : { ...lead, votes: leadVotes };
}

/** Renders the lead chip with the live lead (a component, so it reads the card's scope). */
export function LiveLead({ lead, children }: { lead: LeadView; children: (lead: LeadView) => ReactNode }) {
  return <>{children(useLiveLead(lead) ?? lead)}</>;
}
