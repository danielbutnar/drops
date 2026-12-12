"use client";

import clsx from "clsx";
import { Check, Clapperboard, Droplet, Flag, Gift, ListChecks, Mic2, Palette, PenLine, Play, Shirt, Tag, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Avatar, VerifiedTick, formatCount } from "@/components/ui/Bits";
import { dropVerb, getDropType } from "@/drops/registry";
import type { DropRules, DropWithOwner, EntryWithAuthor, ProfileLite } from "@/lib/types";

/**
 * The 5 questions every Drop card answers, in this order (ops/PRODUCT_MODEL.md section 3, mock
 * ops/polish-audit/card-mock.html): who asks, what they need, what you make, what the winner
 * gets, and whether it is open. One status language everywhere: OPEN (volt, the only colour that
 * means "you can act now"), FINAL VOTE (heat, pulsing), ENDED (grey, desaturated art, ribbon),
 * MADE REAL (cream).
 */
export type CardStateKind = "open" | "final" | "ended" | "made_real";
export type CardState = {
  kind: CardStateKind;
  word: string;
  detail: string | null;
  cta: string;
  ctaIcon: LucideIcon | null;
  /** The winning entry when the feed row carries it. */
  winner: EntryWithAuthor | null;
};

/** "2 days left", "1 day left", "5h left", "12m left"; null once it has closed. */
export function timeLeft(closesAt: string | null, now: number | null): string | null {
  if (!closesAt || now === null) return null;
  const s = Math.floor((new Date(closesAt).getTime() - now) / 1000);
  if (s <= 0) return null;
  const days = Math.floor(s / 86_400);
  if (days >= 2) return `${days} days left`;
  if (days === 1) return "1 day left";
  if (s >= 3600) return `${Math.floor(s / 3600)}h left`;
  return `${Math.max(1, Math.floor(s / 60))}m left`;
}

type StateDrop = Pick<DropWithOwner, "status" | "phase" | "closes_at" | "winner_entry_id" | "type">;

export function cardState(drop: StateDrop, lead: EntryWithAuthor | null, now: number | null): CardState {
  const winner = lead && drop.winner_entry_id === lead.id ? lead : null;
  if (drop.status === "made_real") {
    return { kind: "made_real", word: "Made real", detail: null, cta: "See what it became", ctaIcon: Play, winner };
  }
  if (drop.status === "finalists") {
    return drop.phase === "final"
      ? { kind: "final", word: "Final vote", detail: "live now", cta: "Vote for a finalist", ctaIcon: Droplet, winner: null }
      : { kind: "final", word: "Finalists", detail: "owner picks", cta: "See the finalists", ctaIcon: null, winner: null };
  }
  const expired = drop.status === "live" && drop.closes_at !== null && now !== null && new Date(drop.closes_at).getTime() <= now;
  if (drop.status === "closed" || expired) {
    return {
      kind: "ended", word: "Ended", detail: winner ? `winner @${winner.author.handle}` : null,
      cta: winner || drop.winner_entry_id ? "See the winner" : "See the entries", ctaIcon: null, winner,
    };
  }
  return { kind: "open", word: "Open", detail: timeLeft(drop.closes_at, now), cta: `Take part · ${dropVerb(drop.type)}`, ctaIcon: PenLine, winner: null };
}

/** Open Drops first, then the final vote, then made real and ended (PRODUCT_MODEL "Open first"). Stable. */
export function openFirst<T>(items: T[], stateOf: (item: T) => CardStateKind): T[] {
  const rank: Record<CardStateKind, number> = { open: 0, final: 1, made_real: 2, ended: 3 };
  return items.map((item, index) => ({ item, index }))
    .sort((a, b) => rank[stateOf(a.item)] - rank[stateOf(b.item)] || a.index - b.index)
    .map((x) => x.item);
}

const MAKE_ICONS: Record<string, LucideIcon> = {
  line: PenLine, song_title: Tag, lineup: Mic2, design: Palette, choice: ListChecks, merch: Shirt, video: Clapperboard, video_moment: Clapperboard,
};

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

const LANGUAGE: Record<string, string> = { ro: "Romanian", en: "English" };

/** What exactly a fan makes: "1 line in Romanian · ~9 syllables · rhymes „trecut”", "Pick one of 4". */
export function youMake(drop: Pick<DropWithOwner, "type" | "config">): { icon: LucideIcon; text: string } {
  const config = (drop.config ?? {}) as Record<string, unknown>;
  const icon = MAKE_ICONS[drop.type] ?? PenLine;
  switch (drop.type) {
    case "line": {
      const language = typeof config.language === "string" ? LANGUAGE[config.language] : undefined;
      const syllables = num(config.target_syllables);
      const rhyme = typeof config.rhyme_target === "string" && config.rhyme_target.trim() !== "" ? config.rhyme_target.trim() : null;
      return { icon, text: [language ? `1 line in ${language}` : "1 line", syllables ? `~${syllables} syllables` : null, rhyme ? `rhymes „${rhyme}”` : null].filter(Boolean).join(" · ") };
    }
    case "song_title": return { icon, text: "A song title" };
    case "lineup": {
      const slots = Array.isArray(config.slots) ? config.slots.length : num(config.slots);
      return { icon, text: slots && slots > 1 ? `A ${slots}-act lineup` : "Pick the act + 1 reason" };
    }
    case "design": return { icon, text: "A design" };
    case "choice": {
      const options = Array.isArray(config.options) ? config.options.length : 0;
      return { icon, text: options > 1 ? `Pick one of ${options} + say why` : "Your pick + say why" };
    }
    case "merch": return { icon, text: "A merch design" };
    case "video":
    case "video_moment": return { icon, text: `A ${num(config.max_seconds) ?? 15}-s vertical video` };
    default: return { icon, text: getDropType(drop.type)?.label ?? "Your entry" };
  }
}

/** What the winner gets, from the Drop's rewards: the real prizes first, then the credit. */
export function winnerGets(rules: Pick<DropRules, "rewards">): string {
  const rewards = rules.rewards ?? [];
  const ordered = [...rewards.filter((r) => r.kind !== "credit"), ...rewards.filter((r) => r.kind === "credit")];
  const labels = ordered.map((r) => r.label.trim()).filter((l) => l !== "").slice(0, 2);
  return labels.length > 0 ? labels.join(" + ") : "Credit in the clip";
}

const KIND_LABEL: Record<string, string> = {
  fan: "Fan", artist: "Artist", festival: "Festival", venue: "Venue", label: "Label", brand: "Brand", film: "Film",
  creator: "Creator", club: "Club", studio: "Studio", streamer: "Streamer", comedian: "Comedian",
};

export function kindLabel(kind: string): string {
  return KIND_LABEL[kind] ?? kind.charAt(0).toUpperCase() + kind.slice(1);
}

export function KindBadge({ kind }: { kind: string }) {
  return (
    <span className="shrink-0 rounded-[6px] px-[5px] text-[10px] font-bold uppercase leading-[14px] tracking-[0.09em] text-cream shadow-[inset_0_0_0_1.5px_var(--line-2)]">
      {kindLabel(kind)}
    </span>
  );
}

export function DemoTag() {
  return (
    <span className="rounded-[6px] border border-dashed border-ink-3 px-[5px] text-[10px] font-bold uppercase leading-[14px] tracking-[0.09em] text-ink-2">Demo concept</span>
  );
}

/**
 * Question 1: the owner's face (44 px), name, verified tick and kind badge, then "asks:"
 * ("asked:" once it has ended), with the demo tag beside it when it applies.
 */
export function OwnerAsks({ owner, demo, past = false, size = 44, after }: { owner: ProfileLite; demo: boolean; past?: boolean; size?: number; after?: ReactNode }) {
  return (
    <div data-testid="card-owner" className="flex min-w-0 items-center gap-2.5">
      <Link href={`/u/${owner.handle}`} className="pointer-events-auto flex min-w-0 items-center gap-2.5">
        <Avatar name={owner.display_name} avatar={owner.avatar} size={size} className="shrink-0 shadow-[0_0_0_2px_var(--paper),0_0_0_3.5px_rgba(246,246,241,0.85)]" />
        <span className="flex min-w-0 flex-col">
          <span className="flex min-w-0 items-center gap-1.5 font-display text-[19px] uppercase leading-5 tracking-[0.01em]">
            <span className="truncate">{owner.display_name}</span>
            {owner.verified ? <VerifiedTick className="shrink-0 text-cream" /> : null}
            <KindBadge kind={owner.kind} />
          </span>
          <span className="flex items-center gap-1 text-[13px] font-medium leading-4 text-ink-2">{past ? "asked:" : "asks:"}{demo ? <DemoTag /> : null}</span>
        </span>
      </Link>
      {after}
    </div>
  );
}

/** [font px, line px, max lines], largest first. */
export type FitStep = readonly [number, number, number];
export const ASK_FIT: readonly FitStep[] = [[38, 36, 3], [32, 30, 3], [26, 26, 4]];
export const ASK_FIT_COMPACT: readonly FitStep[] = [[30, 29, 3], [25, 25, 3], [21, 22, 4]];
export const TILE_FIT: readonly FitStep[] = [[22, 22, 2], [18, 19, 3]];
export const SLOT_FIT: readonly FitStep[] = [[24, 24, 3], [21, 21, 3], [18, 18, 4]];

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
    };
    fit();
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; fit(); } });
    ro.observe(el);
    void document.fonts?.ready.then(fit);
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
      <Link href={href} className="pointer-events-auto">{title}</Link>
    </Tag>
  );
}

/** Questions 3 and 4: the deal panel, "You make" over "Winner gets" (past tense once it ended). */
export function DealPanel({ drop, past = false, compact = false }: { drop: Pick<DropWithOwner, "type" | "config" | "rules">; past?: boolean; compact?: boolean }) {
  const make = youMake(drop);
  const rows: { icon: LucideIcon; k: string; v: string; testId: string }[] = [
    { icon: make.icon, k: past ? "You made" : "You make", v: make.text, testId: "card-make" },
    { icon: Gift, k: past ? "Winner got" : "Winner gets", v: winnerGets(drop.rules), testId: "card-gets" },
  ];
  return (
    <div className={clsx("rounded-[16px] shadow-[inset_0_0_0_1px_var(--line)]", compact ? "bg-sunken px-3 py-0.5" : "bg-art-chip px-3 py-1")}>
      {rows.map((row, i) => (
        <div key={row.k} data-testid={row.testId} className={clsx("flex items-start gap-2.5", compact ? "py-1.5" : "py-2", i > 0 && "border-t border-line")}>
          <row.icon size={16} strokeWidth={1.75} aria-hidden className="mt-px shrink-0 text-cream" />
          <span className="min-w-0">
            <span className="block text-[10px] font-bold uppercase leading-[13px] tracking-[0.09em] text-ink-2">{row.k}</span>
            <span className={clsx("block font-semibold", compact ? "text-[13px] leading-[17px]" : "text-[14px] leading-[18px]")}>{row.v}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

/** Question 5: one status chip language everywhere. */
export function StatusPill({ state, className }: { state: CardState; className?: string }) {
  const Icon = state.kind === "ended" ? Flag : state.kind === "made_real" ? Check : null;
  return (
    <span data-testid="drop-status" data-status={state.kind}
      className={clsx("inline-flex h-[30px] shrink-0 items-center gap-[7px] whitespace-nowrap rounded-pill px-3 text-[13px] leading-4 tracking-[0.02em]",
        state.kind === "open" && "bg-volt-12 text-volt shadow-[inset_0_0_0_1px_var(--volt-30)]",
        state.kind === "final" && "bg-[rgba(255,59,107,0.14)] text-heat shadow-[inset_0_0_0_1px_rgba(255,59,107,0.4)]",
        state.kind === "ended" && "bg-sunken text-ink-2 shadow-[inset_0_0_0_1px_var(--line-2)]",
        state.kind === "made_real" && "bg-ink text-paper",
        className)}>
      {state.kind === "open" || state.kind === "final" ? (
        <span aria-hidden className={clsx("h-2 w-2 rounded-pill bg-current", state.kind === "final" && "animate-live")} />
      ) : Icon ? <Icon size={14} strokeWidth={2.25} aria-hidden /> : null}
      <span><b className="font-extrabold uppercase">{state.word}</b>{state.detail ? <span className="font-semibold"> · {state.detail}</span> : null}</span>
    </span>
  );
}

export function FansIn({ count, past = false }: { count: number; past?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1 text-[12px] font-semibold leading-4 text-ink-2">
      <Users size={14} strokeWidth={1.75} aria-hidden />
      <b className="nums font-mono font-bold text-cream">{formatCount(count, { compact: true })}</b>
      {past ? (count === 1 ? "fan took part" : "fans took part") : (count === 1 ? "fan in" : "fans in")}
    </span>
  );
}

/** The one action: volt only when you can act now; ENDED is an outline; MADE REAL is cream. */
export function ctaClass(state: CardState, compact = false): string {
  return clsx(
    "pointer-events-auto flex w-full items-center justify-center gap-2 rounded-pill font-display uppercase tracking-[0.04em] transition-transform duration-[120ms] active:scale-[0.98]",
    compact ? "h-11 px-[18px] text-[17px]" : "h-14 text-[22px]",
    state.kind === "open" || state.kind === "final" ? "bg-volt text-volt-ink shadow-volt"
      : state.kind === "made_real" ? "bg-ink text-paper" : "text-cream shadow-[inset_0_0_0_1.5px_var(--cream)]",
  );
}

/** The diagonal ENDED ribbon across a corner. */
export function EndedRibbon({ className }: { className?: string }) {
  return (
    <span aria-hidden className={clsx("pointer-events-none absolute z-20 w-[170px] rotate-[38deg] bg-ink-2 text-center font-display text-[18px] leading-[30px] tracking-[0.12em] text-paper", className)}>
      ENDED
    </span>
  );
}
