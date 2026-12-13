"use client";

/**
 * Step 6: the Drop exactly as fans will see it: the real For You card (FeedCards.tsx, the code
 * that draws every Drop in the feed) and the top of the Drop page (Clarity.tsx). Inert.
 */
import clsx from "clsx";
import { ownerPalette } from "@/components/social/social-utils";
import { AskBlock, StepsStrip } from "@/drops/components/Clarity";
import { dropStatus } from "@/drops/clarity";
import { parseRules } from "@/drops/rules";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { FeedCard } from "@/components/social/FeedCards";
import type { CoverArt } from "@/drops/cover-art";
import type { DropWithOwner, Profile } from "@/lib/types";
import { rulesOf, type Deal } from "./model";

export type PreviewOwner = Pick<Profile, "id" | "handle" | "display_name" | "kind" | "avatar" | "verified" | "accent_color" | "demo_note">;

/** The owner shown in the preview: you, or "You" until you sign in. */
export function previewOwner(profile: Profile | null, kind = "fan"): PreviewOwner {
  return profile
    ? { id: profile.id, handle: profile.handle, display_name: profile.display_name || profile.handle, kind: profile.kind, avatar: profile.avatar, verified: profile.verified, accent_color: profile.accent_color, demo_note: null }
    : { id: "00000000-0000-4000-8000-000000000000", handle: "you", display_name: "You", kind: kind as Profile["kind"], avatar: { seed: "drops-you" }, verified: false, accent_color: null, demo_note: null };
}

/**
 * The draft as the For You feed will hold it: the real card (FeedCards.tsx), the same code that
 * draws every seeded Drop, with this Drop's own art (cover.art). Nothing in it is tappable.
 */
export function previewFeedDrop(deal: Deal, owner: PreviewOwner, art: CoverArt): DropWithOwner {
  const cover = deal.cover.kind === "video" ? { ...deal.cover, art } : { kind: "post", art };
  return {
    ...previewDrop(deal, owner), id: "preview", owner_id: owner.id, cover, opens_at: null, created_at: new Date(0).toISOString(),
    likes_count: 0, comments_count: 0, participants_count: 0, remixes_count: 0, hidden_at: null,
  } as unknown as DropWithOwner;
}

/**
 * The For You card at phone size (390 × 740; at desktop widths the feed's own desktop card), scaled
 * to fit its column. The feed's container (size queries) is recreated around it.
 */
export function ForYouPreview({ deal, owner, art, className, testId = "open-foryou-preview" }: { deal: Deal; owner: PreviewOwner; art: CoverArt; className?: string; testId?: string }) {
  const drop = previewFeedDrop(deal, owner, art);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const desk = useMediaQuery("(min-width: 1024px)");
  const inner = desk ? { w: 560, h: 760 } : { w: 390, h: 740 };
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    // The observer reports the first size as soon as it starts.
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = width > 0 ? Math.min(1, width / inner.w) : 0;
  return (
    <div ref={box} data-testid={testId} data-art-from={art.from} className={clsx("relative w-full overflow-hidden", className)} style={{ height: scale > 0 ? inner.h * scale : inner.h * 0.8 }}>
      {scale > 0 ? (
        <div inert aria-label="Preview of your For You card" role="img" className="absolute left-0 top-0 origin-top-left overflow-hidden rounded-card bg-paper [container-type:size]"
          style={{ width: inner.w, height: inner.h, transform: `scale(${scale})` }}>
          <div className="flex h-full w-full">
            <FeedCard item={{ kind: "drop", key: "preview", drop, lead: null }} onComments={() => {}} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", onChange);
      return () => m.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** The draft as a live Drop with no entries yet. */
export function previewDrop(deal: Deal, owner: PreviewOwner) {
  return {
    id: "preview", type: deal.type, title: deal.title.trim() || "Your ask", brief: deal.brief.trim(),
    config: deal.config, rules: parseRules(rulesOf(deal)),
    status: "live" as const, phase: "open" as const, closes_at: deal.closesAt, closed_at: null,
    is_live_real: true, winner_entry_id: null, result: null, made_real: null,
    entries_count: 0, votes_count: 0, owner,
  };
}

/** The top of the Drop page: the same 5 answers plus "1 Make → 2 The room votes → 3 Winner gets". */
export function PreviewDropTop({ deal, owner, now, className }: { deal: Deal; owner: PreviewOwner; now: number | null; className?: string }) {
  const drop = previewDrop(deal, owner);
  const status = dropStatus(drop, now);
  return (
    <article inert data-testid="open-preview-page" data-type={deal.type} data-owner={ownerPalette(owner)}
      className={clsx("overflow-hidden rounded-card bg-paper shadow-1", className)}>
      <div className="art h-16" aria-hidden />
      <div className="flex flex-col gap-3 px-4 pb-4 pt-3">
        <AskBlock drop={drop} now={now} link={false} heading="h3" />
        {drop.brief ? <p className="text-body text-ink-2">{drop.brief}</p> : null}
        <StepsStrip drop={drop} state={status.state} ownerName={owner.display_name} />
      </div>
    </article>
  );
}
