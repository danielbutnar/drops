"use client";

import clsx from "clsx";
import Link from "next/link";
import { useLayoutEffect, useRef } from "react";
import { artProps } from "@/components/social/social-utils";
import { Avatar } from "@/components/ui/Bits";
import { Stamp } from "@/components/ui/Stamp";
import { Deal, ENDED_ART, EndedRibbon, KindBadge, StatusChip } from "@/drops/components/Clarity";
import { dropStatus } from "@/drops/clarity";
import { getDropType } from "@/drops/registry";
import type { DropWithOwner } from "@/lib/types";

/**
 * Card-side helpers around the shared clarity pieces (src/drops/clarity.ts and
 * src/drops/components/Clarity.tsx): the ask fitted to whole words by its rendered size
 * (POLISH_SPEC item 2), which the shared AskBlock does not do because it never clamps.
 */
/** [font px, line px, max lines], largest first. */
export type FitStep = readonly [number, number, number];
// Instrument Serif's line box is 1.3em: lines at ~1.1em keep its descenders inside the 4px fit padding.
export const ASK_FIT: readonly FitStep[] = [[40, 44, 3], [34, 38, 3], [28, 31, 4]];
export const ASK_FIT_COMPACT: readonly FitStep[] = [[32, 36, 3], [27, 30, 3], [22, 25, 4]];
export const TILE_FIT: readonly FitStep[] = [[22, 25, 2], [19, 22, 3]];
export const SLOT_FIT: readonly FitStep[] = [[18, 22, 3], [16, 20, 3], [14, 18, 4]];

/**
 * Display faces draw descenders and diacritics past a tight line box; 4 px of bottom padding
 * (taken back by the margin) keeps them inside, so "fits" means the lines fit, not the ink.
 */
const FIT_BOX = { overflow: "hidden", paddingBottom: "4px", marginBottom: "-4px", boxSizing: "border-box" } as const;
export function fitHeight(line: number, lines: number): number {
  return line * lines + 4;
}
export function fitStyle(steps: readonly FitStep[]) {
  const [font, line, lines] = steps[0];
  return { ...FIT_BOX, fontSize: font, lineHeight: `${line}px`, maxHeight: fitHeight(line, lines) };
}

/**
 * Display text never ellipsizes (POLISH_SPEC item 2): the first size whose rendered text fits
 * its lines wins, measured on the real element (fonts loaded, real width), refitted on resize.
 * The server renders the largest step; the layout effect settles it before the first paint.
 */
export function useFit<T extends HTMLElement>(steps: readonly FitStep[], text: string) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      Object.assign(el.style, FIT_BOX);
      for (const [font, line, lines] of steps) {
        el.style.fontSize = `${font}px`;
        el.style.lineHeight = `${line}px`;
        el.style.maxHeight = `${fitHeight(line, lines)}px`;
        if (el.scrollHeight <= el.clientHeight + 1) return;
      }
      // Even the smallest step needs more lines: take them, never cut the text.
      el.style.maxHeight = "none";
    };
    fit();
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; fit(); } });
    ro.observe(el);
    // Refit when the fonts land, unless they already have: then the fit above used them and a second
    // pass (a forced layout per card) would land on the same result.
    if (document.fonts && document.fonts.status !== "loaded") void document.fonts.ready.then(fit);
    return () => ro.disconnect();
  }, [steps, text]);
  return ref;
}

/** Question 2: the ask, as a plain imperative headline in whole words, fitted to its lines. */
export function Ask({ title, href, lang, steps = ASK_FIT, as: Tag = "h2", className }: {
  title: string; href: string; lang?: string; steps?: readonly FitStep[]; as?: "h2" | "h3"; className?: string;
}) {
  const ref = useFit<HTMLHeadingElement>(steps, title);
  return (
    <Tag ref={ref} lang={lang} data-testid="card-ask" className={clsx("font-display uppercase [text-wrap:balance]", className)} style={fitStyle(steps)}>
      <Link href={href} data-dbltap className="pointer-events-auto">{title}</Link>
    </Tag>
  );
}

/**
 * The compact Drop tile for Discover shelves, profile grids and lists (POLISH_SPEC C6 "tiles"):
 * the art with the type label (desaturated with the ENDED ribbon once it ended, the stamp once
 * made real), then who asks (face and name), the ask in whole words, and the status chip.
 */
/**
 * "Presented by VÂRTEJ" on a sponsored Drop (PRODUCT_MODEL §4.4: `config.sponsor`, else
 * `cover.presented_by`), or null. Same reading as the types slice's sponsorOf().
 */
export function presentedBy(drop: { config?: unknown; cover?: unknown }): string | null {
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const raw = (drop.config as { sponsor?: unknown } | null | undefined)?.sponsor;
  if (raw && typeof raw === "object") {
    const s = raw as Record<string, unknown>;
    const name = str(s.display_name) || str(s.handle);
    if (name) return str(s.label) || `Presented by ${name}`;
  }
  const by = str((drop.cover as { presented_by?: unknown } | null | undefined)?.presented_by);
  return by ? `Presented by ${by}` : null;
}

/** The quiet sponsor line under an owner row; renders nothing (and takes no space) without a sponsor. */
export function PresentedBy({ drop, className }: { drop: { config?: unknown; cover?: unknown }; className?: string }) {
  const label = presentedBy(drop);
  if (!label) return null;
  return <span data-testid="presented-by" className={clsx("block text-[11px] font-semibold uppercase leading-4 tracking-[0.08em]", className)}>{label}</span>;
}

export function DropTile({ drop, now, testId = "drop-tile", className }: {
  drop: DropWithOwner; now: number | null; testId?: string; className?: string;
}) {
  const status = dropStatus(drop, now);
  const ref = useFit<HTMLSpanElement>(TILE_FIT, drop.title);
  return (
    <Link href={`/d/${drop.id}`} data-testid={testId} data-kind="drop" data-drop-type={drop.type} data-state={status.state}
      className={clsx("flex flex-col overflow-hidden rounded-card bg-surface shadow-1", className)}>
      <span className="relative block h-[104px] overflow-hidden">
        {/* A logo sits centred under the chip row: never under the type chip or the stamp (social bar S6). */}
        <span {...artProps(drop)} className={clsx("art absolute inset-0 [--art-logo-inset:32%_28%_6%_28%]", status.state === "ended" && ENDED_ART)} />
        <span className="absolute left-2 top-2 rounded-tag bg-ink px-1.5 py-0.5 font-sans text-[10px] font-bold uppercase leading-4 tracking-[0.08em] text-paper">{getDropType(drop.type)?.label ?? "Drop"}</span>
        {status.state === "ended" ? <EndedRibbon className="right-[-52px] top-[14px] scale-75" /> : null}
        {status.state === "made_real" ? <span className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-pill bg-paper"><Stamp size={36} /></span> : null}
      </span>
      <span className="flex flex-1 flex-col gap-2 p-2.5">
        {/* The owner's full name: it wraps to a second line before anything is cut (social bar S6). */}
        <span className="flex min-w-0 items-center gap-1.5">
          <Avatar name={drop.owner.display_name} avatar={drop.owner.avatar} size={24} />
          <span data-testid="tile-owner" className="line-clamp-2 min-w-0 text-[12px] font-semibold leading-[15px] [overflow-wrap:anywhere]">{drop.owner.display_name}</span>
          <KindBadge kind={drop.owner.kind} />
        </span>
        <PresentedBy drop={drop} className="-mt-1 text-ink-2" />
        <span ref={ref} data-testid="card-ask" className="font-display uppercase [text-wrap:balance]" style={fitStyle(TILE_FIT)}>{drop.title}</span>
        {/* You make / Winner gets: the five answers on every Drop card, size M included (S6). */}
        <Deal drop={drop} state={status.state} className="bg-sunken! px-2! py-0! shadow-none! [&>div]:gap-2! [&>div]:py-1.5! [&_.font-semibold]:text-[0.75rem]! [&_.font-semibold]:leading-4! [&_svg]:size-4" />
        <span className="mt-auto flex"><StatusChip status={status} className="h-[26px] px-2.5 text-[11px]" /></span>
      </span>
    </Link>
  );
}
