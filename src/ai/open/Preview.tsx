"use client";

/**
 * Step 6: the Drop exactly as fans will see it, built from the same pieces as the feed card and
 * the Drop page (src/drops/components/Clarity.tsx): owner row, the ask, "You make" / "Winner
 * gets", the status chip, the 3-step strip and the main button. Inert: nothing in it is tappable.
 */
import clsx from "clsx";
import { Clapperboard, Plus } from "lucide-react";
import { ownerPalette } from "@/components/social/social-utils";
import { AskBlock, CtaButton, StepsStrip } from "@/drops/components/Clarity";
import { dropStatus } from "@/drops/clarity";
import { getDropType } from "@/drops/registry";
import { parseRules } from "@/drops/rules";
import type { Profile } from "@/lib/types";
import { formatName, rulesOf, type Deal } from "./model";

export type PreviewOwner = Pick<Profile, "handle" | "display_name" | "kind" | "avatar" | "verified">;

/** The owner shown in the preview: you, or "You" until you sign in. */
export function previewOwner(profile: Profile | null, kind = "fan"): PreviewOwner {
  return profile
    ? { handle: profile.handle, display_name: profile.display_name || profile.handle, kind: profile.kind, avatar: profile.avatar, verified: profile.verified }
    : { handle: "you", display_name: "You", kind: kind as Profile["kind"], avatar: { seed: "drops-you" }, verified: false };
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

/** The art card's top: the record sleeve with the format and the empty slot for the first entry. */
function Sleeve({ deal, video, compact = false }: { deal: Deal; video: boolean; compact?: boolean }) {
  const type = getDropType(deal.type);
  return (
    <div className="art -rotate-2 rounded-card shadow-art" style={{ width: compact ? 180 : 210, background: "radial-gradient(60% 45% at 30% 24%, var(--art-glow) 0%, transparent 70%), linear-gradient(160deg, var(--art-b) 0%, var(--art-a) 100%)" }}>
      <div className={clsx("flex flex-col justify-between gap-3 p-3", compact ? "min-h-[128px]" : "min-h-[170px]")}>
        <span className="self-start rounded-tag bg-cream px-2 py-1 font-display text-[0.8125rem] uppercase leading-4 tracking-[0.04em] text-paper">
          {type ? formatName(type) : "Drop"}
        </span>
        {video ? (
          <span className="flex items-center gap-2 self-start rounded-pill bg-art-chip px-3 py-1.5 text-chip"><Clapperboard size={16} aria-hidden />Your short video plays here</span>
        ) : null}
        <span className="slot-on-art rounded-well px-3 py-2">
          <span className="block text-[0.625rem] font-bold uppercase tracking-[0.09em] text-ink-2">Leading right now</span>
          <span className="block font-display text-[1.0625rem] font-black uppercase leading-5">No entries yet</span>
        </span>
      </div>
    </div>
  );
}

/** The feed card, as on Home (PRODUCT_MODEL §3: the 5 questions in order). */
export function PreviewFeedCard({ deal, owner, now, compact = false, className }: { deal: Deal; owner: PreviewOwner; now: number | null; compact?: boolean; className?: string }) {
  const drop = previewDrop(deal, owner);
  const status = dropStatus(drop, now);
  return (
    <article inert data-testid="open-preview-card" data-type={deal.type} data-owner={ownerPalette(owner)}
      className={clsx("art on-art relative flex flex-col overflow-hidden rounded-card shadow-1", className)}>
      <div className={clsx("flex justify-center px-4 pb-2", compact ? "pt-4" : "pt-6")}>
        <Sleeve deal={deal} video={deal.cover.kind === "video"} compact={compact} />
      </div>
      <div className={clsx("scrim-b flex flex-col gap-3 px-4 pb-4", compact ? "pt-4" : "pt-10")}>
        <AskBlock drop={drop} now={now} link={false} heading="h3" titleTestId="open-preview-title"
          aside={<span className="text-[0.75rem] font-semibold text-ink-2">0 fans in · be the first</span>} />
        <CtaButton status={status} icon={<Plus size={20} strokeWidth={2.5} aria-hidden />} />
      </div>
    </article>
  );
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
