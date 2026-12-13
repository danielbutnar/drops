"use client";

/**
 * A Drop as a 560 px horizontal card for desktop grids (ops/polish-audit/card-mock.html §2):
 * the art on the left (type label, the leading or winning line, the ENDED ribbon or the MADE REAL
 * stamp) and the 5 questions on the right (who asks, the ask, You make / Winner gets, the status,
 * one button). The words and the status come from drops/clarity.ts and the pieces from
 * drops/components/Clarity.tsx, so it says exactly what the phone card says, only wider.
 *
 * Driven by props only: pass `slot` (the line on the art) and `winner` when you have them.
 * The whole card is one link (the title's stretched overlay); the button is its visual cue.
 */
import clsx from "clsx";
import Link from "next/link";
import type { ReactNode } from "react";
import { DESKTOP, useMedia } from "@/components/shell/useMedia";
import { artProps } from "@/components/social/social-utils";
import { Stamp } from "@/components/ui/Stamp";
import { dropStatus, statusRank, type DropStatusInfo } from "@/drops/clarity";
import { Deal, ENDED_ART, EndedRibbon, OwnerRow, StatusChip, WinnerRow } from "@/drops/components/Clarity";
import { PresentedBy } from "@/components/social/drop-card";
import { getDropType } from "@/drops/registry";
import type { Drop, ProfileLite } from "@/lib/types";
import { useNow } from "@/lib/useNow";

export type DeskDrop = Pick<
  Drop,
  "id" | "type" | "title" | "config" | "rules" | "status" | "phase" | "closes_at" | "closed_at" | "is_live_real" | "winner_entry_id" | "result"
> & { owner: ProfileLite };

/** A grid or shelf shows many cards, so their buttons are secondary (neutral): the one
    action-coloured element stays the screen's own primary action. Made real is the win colour. */
const CTA_TONE: Record<DropStatusInfo["ctaTone"], string> = {
  volt: "bg-raised text-ink shadow-[inset_0_0_0_1px_var(--line-2)]",
  outline: "bg-transparent text-ink shadow-[inset_0_0_0_1px_var(--line-2)]",
  cream: "bg-transparent text-win shadow-[inset_0_0_0_1px_var(--win-line)]",
};

/** Display 30/29; long asks step down a size instead of being cut (the mock: never an ellipsis). */
function askSize(title: string): string {
  const n = title.length;
  if (n > 64) return "text-[1.375rem] leading-[1.375rem]";
  if (n > 40) return "text-[1.625rem] leading-[1.5625rem]";
  return "text-[1.875rem] leading-[1.8125rem]";
}

export function DeskDropCard({ drop, now, slot, winner, winnerHandle, ctaIcon, heading = "h3", testId = "desk-drop-card", className }: {
  drop: DeskDrop;
  /** null on first paint: an open Drop then shows no time left rather than a guess. */
  now: number | null;
  /** The line on the art: "Leading right now" while open, "The winner" once it ended. */
  slot?: { label: string; text: string; won?: boolean } | null;
  /** The winner row under the deal, once the Drop ended. */
  winner?: { profile: Pick<ProfileLite, "display_name" | "avatar">; title: string; sub: string } | null;
  winnerHandle?: string | null;
  ctaIcon?: ReactNode;
  heading?: "h2" | "h3";
  testId?: string;
  className?: string;
}) {
  const status = dropStatus(drop, now, { winnerHandle });
  const past = status.state === "ended" || status.state === "made_real";
  const label = typeLabel(drop.type);
  const H = heading;
  return (
    <article data-testid={testId} data-state={status.state} data-drop-id={drop.id} data-drop-type={drop.type} data-type={drop.type}
      className={clsx(
        "group relative grid min-h-[340px] w-full max-w-[560px] grid-cols-[220px_minmax(0,1fr)] overflow-hidden rounded-[20px] bg-surface shadow-[var(--sh-1),0_24px_60px_rgba(0,0,0,0.5)]",
        // Hover and keyboard focus lift the card (DESKTOP_DIRECTION §5); no movement under reduced motion.
        "transition-[transform,box-shadow] duration-[250ms] ease-[var(--ease-drop)] hover:shadow-[inset_0_0_0_1px_var(--line-2),0_32px_80px_rgba(0,0,0,0.6)] focus-within:shadow-[inset_0_0_0_1px_var(--line-2),0_32px_80px_rgba(0,0,0,0.6)] motion-safe:hover:-translate-y-1 motion-safe:focus-within:-translate-y-1",
        "transition-transform duration-200 ease-drop hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        className,
      )}>
      {/* COMMON "Layout integrity": the art and the ENDED ribbon are decoration layers; the type
          label, the stamp and the slot are in the column's flow (top row, bottom block), so they
          can never sit on each other. Next to the ribbon the label wraps short of its band. */}
      <div className="relative isolate flex min-h-0 flex-col justify-between gap-3 overflow-hidden p-3">
        <div aria-hidden {...artProps(drop)} className={clsx("art absolute! inset-0 -z-10 transition-transform duration-[600ms] ease-[var(--ease-drop)] motion-safe:group-hover:scale-[1.06]", status.state === "ended" && ENDED_ART)} />
        {status.state === "ended" ? <EndedRibbon className="right-[-46px]! top-[18px]!" /> : null}
        <div className="flex items-start justify-between gap-2">
          <span className={clsx("min-w-0 rounded-[6px] bg-ink px-2 py-[3px] font-sans text-[0.6875rem] font-bold uppercase leading-[18px] tracking-[0.08em] text-paper", status.state === "ended" && "max-w-[104px]")}>{label}</span>
          {status.state === "made_real" ? (
            <span className="-mr-0.5 -mt-0.5 flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-pill bg-paper"><Stamp size={66} /></span>
          ) : null}
        </div>
        {slot ? (
          <div className={clsx("rounded-[12px] bg-art-chip px-2.5 py-2 text-cream", slot.won ? "border-[1.5px] border-cream" : "border-[1.5px] border-dashed border-cream")}>
            <span className="block text-micro uppercase opacity-85">{slot.label}</span>
            <span className="block break-words font-display text-[1.3125rem] uppercase leading-[1.3125rem] [text-wrap:balance]">{slot.text}</span>
          </div>
        ) : null}
      </div>

      <div className="flex min-w-0 flex-col px-[18px] py-4">
        <OwnerRow profile={drop.owner} size={40} link={false} verb={past ? "asked:" : "asks:"} demo={status.demo} />
        <PresentedBy drop={drop} className="mt-1 pl-1 text-ink-2" />
        <H className={clsx("mt-2 break-words font-display uppercase [text-wrap:balance]", askSize(drop.title))}>
          <Link href={`/d/${drop.id}`} className="outline-none after:absolute after:inset-0 after:z-[5] after:rounded-[20px] focus-visible:after:shadow-[inset_0_0_0_2px_var(--focus)]">
            {drop.title}
          </Link>
        </H>
        <Deal drop={drop} state={status.state} className="mt-2.5 bg-sunken! py-0.5!" />
        {winner && past ? <WinnerRow profile={winner.profile} title={winner.title} sub={winner.sub} className="mt-2.5 bg-sunken! px-2.5! py-1.5!" /> : null}
        <div className="flex-1" />
        <div className="mt-3 flex flex-col gap-2.5">
          {/* v2 §6: a long chip (MADE REAL · …) wraps inside the card instead of running out of it. */}
          <StatusChip status={status} className="h-auto! min-h-[30px] min-w-0 max-w-full self-start whitespace-normal! py-1" />
          <span aria-hidden className={clsx(
            "flex min-h-11 max-w-full items-center justify-center gap-2 self-end rounded-pill px-[18px] py-2 text-center font-sans text-[0.9375rem] font-semibold leading-none tracking-[-0.01em] transition-[filter] duration-150 group-hover:brightness-110",
            CTA_TONE[status.ctaTone],
          )}>
            {status.cta}{ctaIcon}
          </span>
        </div>
      </div>
    </article>
  );
}

function typeLabel(type: string): string {
  return getDropType(type)?.label ?? "Drop";
}

/**
 * A Drop grid that becomes 560 px horizontal cards at ≥ 1024 px, open first (POLISH_SPEC C7):
 * wrap the phone grid in it and nothing changes below 1024 px. One set of elements is in the
 * page at a time, so test ids stay unique.
 */
export function DeskDropGrid({ drops, testId, children }: { drops: DeskDrop[]; testId?: string; children: ReactNode }) {
  const desktop = useMedia(DESKTOP);
  const now = useNow(30_000);
  if (!desktop) return <>{children}</>;
  const ordered = drops
    .map((drop, i) => ({ drop, i, rank: statusRank(dropStatus(drop, now).state) }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i);
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,440px),1fr))] justify-items-center gap-4 px-gutter">
      {ordered.map(({ drop }) => <DeskDropCard key={drop.id} drop={drop} now={now} testId={testId} />)}
    </div>
  );
}
