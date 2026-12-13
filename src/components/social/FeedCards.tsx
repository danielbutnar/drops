"use client";

import clsx from "clsx";
import { Droplet, GitFork, PenLine, Play } from "lucide-react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CommentDisc, LikeDisc, Rail, ShareDisc, VoteCta } from "@/components/social/ActionRail";
import { CardLiveScope, LiveFansIn, LiveLead } from "@/components/social/cardLive";
import { DeadlineBar } from "@/components/social/DeadlineBar";
import { ASK_FIT, ASK_FIT_COMPACT, Ask, PresentedBy, SLOT_FIT, fitStyle, useFit, type FitStep } from "@/components/social/drop-card";
import { CtaButton, Deal, EndedRibbon, OwnerRow, StatusChip } from "@/drops/components/Clarity";
import { dropStatus, isEntriesLocked, type DropStatusInfo } from "@/drops/clarity";
import { useDoubleTapCard, useHeartBursts, useLikeState, type LikeState } from "@/components/social/likes";
import { artProps, burstHours, demoScenario, isDemoConcept, isDemoData, langOf, statusLabel } from "@/components/social/social-utils";
import { Avatar, RealPeopleChip, formatCount } from "@/components/ui/Bits";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { Stamp } from "@/components/ui/Stamp";
import { EntryPreview } from "@/drops/components/EntryRender";
import { entryText, getDropType } from "@/drops/registry";
import { DropCoverVideo, useVisibleVideoCover } from "@/drops/video/CoverVideo";
import { creditSplit, formatPct, type FeedItem } from "@/lib/api/feed";
import type { DropWithOwner, EntryWithAuthor } from "@/lib/types";
import { useNow } from "@/lib/useNow";
import { useSession } from "@/lib/auth/session";
import { SoundDisc } from "@/components/social/SoundDisc";
import { CardSoundScope, CardSoundSlot } from "@/sound/CardSound";

export type OpenComments = (target: { kind: "entry" | "drop"; id: string; title: string; ownerId?: string | null; authorId?: string | null }) => void;

const NOUNS: Record<string, string> = {
  line: "line", song_title: "title", lineup: "pick", choice: "pick", design: "design", merch: "design", video_moment: "scene",
};
/** What one entry is called for a type: "title", "line", "pick". */
export function nounOf(type: string): string {
  return getDropType(type)?.noun ?? NOUNS[type] ?? "pick";
}

const LABELS: Record<string, string> = {
  line: "Write the line", song_title: "Name the song", lineup: "Book the lineup", choice: "Call the shot", design: "Design it", merch: "Wear it", video_moment: "Shape the video",
};
/** The printed type label on the sleeve ("NAME THE SONG"). */
export function typeLabel(type: string): string {
  return getDropType(type)?.label ?? LABELS[type] ?? "Drop";
}

/**
 * The MADE REAL stamp lands once per moment per device (DESIGN §7): the first time the card is
 * 60% on screen; afterwards it simply sits there.
 */
function useStampMoment<T extends Element>(dropId: string, handle: string | null = null): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T | null>(null);
  const [animate, setAnimate] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      // Credited people get the stamp once more, for themselves (QUICK_WINS #6).
      const key = handle ? `drops.stamped.${dropId}.${handle}` : `drops.stamped.${dropId}`;
      try {
        if (window.localStorage.getItem(key)) return;
        window.localStorage.setItem(key, "1");
      } catch {
        return;
      }
      setAnimate(true);
      navigator.vibrate?.(30);
    }, { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [dropId, handle]);
  return [ref, animate];
}

/** The sleeve slot's line: whole words, stepped down until it fits (POLISH_SPEC item 2). */
function SlotText({ text, lang, caret, real = false }: { text: string; lang?: string; caret: boolean; real?: boolean }) {
  const ref = useFit<HTMLParagraphElement>(SLOT_FIT, text);
  return (
    <p ref={ref} lang={lang} className={real ? "text-real [text-wrap:balance]" : "font-sans font-semibold tracking-[-0.01em] [text-wrap:balance]"} style={fitStyle(SLOT_FIT)}>
      &bdquo;{text}&rdquo;{caret ? <span aria-hidden className="ml-0.5 inline-block h-[0.8em] w-[3px] animate-live bg-live align-baseline" /> : null}
    </p>
  );
}

// --- art pieces ------------------------------------------------------------------------------------------

/** Giant Anton words in the art: decoration only, the same words appear as real text on the card. */
function PosterWords({ words, className }: { words: string; className?: string }) {
  return (
    <div aria-hidden className={clsx("pointer-events-none absolute inset-x-0 z-0 select-none overflow-hidden whitespace-nowrap font-display uppercase leading-[0.82] text-cream opacity-[0.12]", className)}>
      <div className="-ml-6 -rotate-6 text-[112px]">{words} &middot; {words}</div>
      <div className="-ml-24 -rotate-6 text-[112px]">{words} &middot; {words}</div>
    </div>
  );
}

/** 12-point burst sticker: time left under a day. */
function BurstSticker({ hours }: { hours: number }) {
  return (
    <span aria-label={`${hours} hours left`} className="absolute -right-5 -top-5 z-20 flex h-[68px] w-[68px] rotate-[8deg] items-center justify-center">
      {[0, 30, 60].map((deg) => <span key={deg} aria-hidden className="absolute h-[52px] w-[52px] bg-ink" style={{ transform: `rotate(${deg}deg)` }} />)}
      <span className="relative flex flex-col items-center text-paper">
        <span className="font-display text-[17px] leading-none">{hours}H</span>
        <span className="text-[9px] font-semibold uppercase leading-3 tracking-[0.08em]">left</span>
      </span>
    </span>
  );
}

/**
 * The record sleeve (DESIGN §8): the Drop's art with stops swapped, tilted, the owner in Anton,
 * and the dashed fan slot holding the leading entry. Made real: solid line + the stamp.
 */
export function Sleeve({ drop, lead, label, real = false, ended = false, animateStamp = false, now, size = 232 }: {
  drop: DropWithOwner; lead: EntryWithAuthor | null; label: string; real?: boolean; ended?: boolean; animateStamp?: boolean; now: number | null; size?: number;
}) {
  const hours = drop.status === "live" ? burstHours(drop.closes_at, now) : null;
  const text = lead ? entryText(drop.type, lead.payload) : null;
  const noun = nounOf(drop.type);
  // The Drop's own palette (cover.art) holds on the sleeve too; its photo stays on the card behind.
  const sleeveArt = artProps(drop);
  const swapped: CSSProperties = {
    width: size, height: size,
    background: "radial-gradient(60% 45% at 30% 24%, var(--art-glow) 0%, transparent 70%), linear-gradient(160deg, var(--art-b) 0%, var(--art-a) 100%)",
  };
  return (
    <div className="relative" style={{ width: size, height: size }}>
      {/* A flow column: the label row on top (the rank chip wraps under the label when both don't fit
          side by side), the printed slot at the bottom; only the ENDED ribbon is laid over the art. */}
      <div {...sleeveArt} data-art-photo={undefined} className="art relative flex -rotate-2 flex-col overflow-hidden rounded-card shadow-art" style={ended ? { ...sleeveArt.style, ...swapped, filter: "saturate(0.4) brightness(0.8)" } : { ...sleeveArt.style, ...swapped }}>
        <div className="flex flex-wrap items-start gap-1.5 px-3 pt-3">
          <span className="rounded-tag bg-ink px-2 py-1 font-sans text-[10px] font-bold uppercase leading-4 tracking-[0.08em] text-paper">{typeLabel(drop.type)}</span>
          {lead && !real && !ended && hours === null ? (
            <span className="ml-auto rounded-tag bg-art-chip px-1.5 py-1 font-mono text-[11px] leading-4">#1 of {formatCount(drop.entries_count, { compact: true })}</span>
          ) : null}
        </div>
        {ended ? <EndedRibbon className="right-[-52px] top-[14px] scale-75" /> : null}
        <div className="scrim-b mt-auto rounded-b-card px-3 pb-3 pt-8">
          {/* Printed on the sleeve; the card says the same in its owner row and status chip. */}
          <p aria-hidden className="break-words text-micro uppercase opacity-90">{drop.owner.display_name} &middot; {real ? "made real" : ended ? "ended" : drop.status === "live" ? "open now" : statusLabel(drop, now)}</p>
          <div className={clsx("mt-1.5 px-3 pb-2 pt-1.5", real ? "rounded-well shadow-[inset_0_0_0_1.5px_var(--win)]" : "slot-on-art")}>
            <p className="font-mono text-[10px] uppercase leading-4 tracking-[0.08em] opacity-90">{real ? "the winner" : drop.winner_entry_id ? "picked by the fans" : ended ? (lead ? "top entry" : "no entries") : lead ? "leading right now" : "open slot"}</p>
            {text ? (
              <SlotText text={text} lang={langOf(text, drop.config.language ?? lead?.payload.lang)} caret={!real && !ended && drop.status === "live"} real={real} />
            ) : (
              <p className="font-display text-display-m opacity-60">Your {noun} here</p>
            )}
          </div>
        </div>
      </div>
      {hours !== null ? <BurstSticker hours={hours} /> : null}
      {real ? (
        <span className="absolute -right-8 -top-8 z-20 flex h-[104px] w-[104px] items-center justify-center rounded-pill bg-paper shadow-art">
          <Stamp size={96} animate={animateStamp} />
          {animateStamp ? <span aria-hidden className="absolute inset-0 animate-ripple rounded-pill border-2 border-win" /> : null}
        </span>
      ) : null}
      <span className="sr-only">{label}</span>
    </div>
  );
}

// --- card chrome -----------------------------------------------------------------------------------------

/** The card frame: full-bleed art, a stretched link under everything, the rail on the right. */
/**
 * What kind of card this is, said at the top (COMPREHENSION #2): a Drop (a challenge you can take
 * part in), a fan's entry (an answer you can vote for) or a made-real moment (the result).
 */
const KIND_TAG: Record<string, { text: string; className: string }> = {
  drop: { text: "Drop", className: "glass text-cream" },
  entry: { text: "Fan entry", className: "bg-art-chip text-cream shadow-[inset_0_0_0_1.5px_var(--cream)]" },
  chain: { text: "Fan remixes", className: "bg-art-chip text-cream shadow-[inset_0_0_0_1.5px_var(--cream)]" },
  moment: { text: "Made real", className: "bg-cream text-paper" },
};

function KindTag({ kind }: { kind: keyof typeof KIND_TAG }) {
  const tag = KIND_TAG[kind];
  return (
    <span data-testid="card-kind" data-kind={kind} className={clsx("inline-flex h-5 shrink-0 items-center self-start rounded-pill px-2 text-[10px] font-bold uppercase leading-none tracking-[0.1em]", tag.className)}>
      {tag.text}
    </span>
  );
}

/** The ask's size steps by screen height: full, short (phones with browser bars, 1366×657), tiny. */
const ASK_FIT_TINY: readonly FitStep[] = [[26, 29, 3], [22, 25, 3], [19, 22, 4]];
function useAskSteps(): readonly FitStep[] {
  const [steps, setSteps] = useState<readonly FitStep[]>(ASK_FIT);
  useEffect(() => {
    const short = window.matchMedia("(max-height: 760px)");
    const tiny = window.matchMedia("(max-height: 660px) and (max-width: 1023px), (max-height: 600px)");
    const on = () => setSteps(tiny.matches ? ASK_FIT_TINY : short.matches ? ASK_FIT_COMPACT : ASK_FIT);
    on();
    short.addEventListener("change", on);
    tiny.addEventListener("change", on);
    return () => { short.removeEventListener("change", on); tiny.removeEventListener("change", on); };
  }, []);
  return steps;
}

/**
 * The art (sleeve, entry preview, remix chain) zoomed to the room its row has left, never past
 * its natural size; below `min` it hides instead, before anything could collide. The row grows
 * from a 0 px basis (never from its content), so it is the part of the card that gives way first.
 */
function FitZoom({ children, min = 0.5, align = "start" }: { children: ReactNode; min?: number; align?: "start" | "center" }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const fit = () => {
      i.style.zoom = "1";
      // Both boxes as drawn (getBoundingClientRect), so the ratio stays right when the card scales its rows (useFitCard).
      const r = i.getBoundingClientRect();
      const b = o.getBoundingClientRect();
      const z = Math.min(1, b.height / Math.max(r.height, 1), b.width / Math.max(r.width, 1));
      i.style.zoom = String(Math.max(z, min));
      i.style.visibility = z < min ? "hidden" : "";
      o.dataset.zoom = z < min ? "hidden" : z.toFixed(2);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(o);
    // Refit when the fonts land, unless they already have: then the fit above used them and a second
    // pass (a forced layout per card) would land on the same result.
    if (document.fonts && document.fonts.status !== "loaded") void document.fonts.ready.then(fit);
    return () => ro.disconnect();
  }, [min]);
  return (
    <div ref={outer} data-testid="card-art" className={clsx("flex min-h-0 w-full grow basis-0 overflow-hidden", align === "center" ? "items-center" : "items-start")}>
      <div ref={inner} className="w-max max-w-none">{children}</div>
    </div>
  );
}

/** What the card is (DROP, FAN ENTRY…), in flow. No "Demo data" chip on feed cards (PRODUCT_MODEL v2 change 8). */
function CardHeader({ kind }: { kind: keyof typeof KIND_TAG }) {
  return <div className="flex items-center"><KindTag kind={kind} /></div>;
}

/**
 * Every card is a flow layout, a grid (no content is positioned over other content):
 *   row 1: the safe area of the floating account row and the tabs (nothing sits under them)
 *   row 2: the top rows: what the card is, context, and the art, which gives way first
 *   row 3: the info block at its natural height
 * with the rail in its own column beside rows 2–3 (outside the card on desktop). Only decoration
 * (the scrims, the ENDED tint, the poster words, the tap target) is absolutely placed. A card
 * keeps the feed's height; only a screen too short for even the info block makes it taller.
 */
function CardFrame({ item, href, label, rail, poster, children, variant, like, ended = false, media }: {
  item: FeedItem; href: string; label: string; rail: ReactNode; poster: string | null; children: ReactNode; variant?: string; like: LikeState; ended?: boolean;
  /** Full-bleed background under everything (a Drop posted as a short video, slice 11). */
  media?: ReactNode;
}) {
  const kind = item.kind === "chain" ? "entry" : item.kind;
  const bursts = useHeartBursts();
  const cardRef = useFitCard();
  // Double-tap anywhere on the card but its controls: like (never un-like), a heart where the finger is.
  const onClickCapture = useDoubleTapCard((x, y) => {
    if (like.signedIn) bursts.add(x, y);
    if (!like.liked) navigator.vibrate?.(10);
    like.like();
  }, href);
  // The card in view polls its open Drop's real numbers (QUICK_WINS #1); every card reports useCardVisible().
  return (
    <CardLiveScope cardRef={cardRef} dropId={item.drop.id} poll={item.kind === "drop" && (item.drop.status === "live" || item.drop.status === "finalists")}>
    <article ref={cardRef} data-testid="feed-card" data-kind={kind} data-variant={variant} data-drop-id={item.drop.id} data-drop-type={item.drop.type}
      data-entry-id={item.kind === "entry" || item.kind === "chain" ? item.entry.id : undefined}
      onClickCapture={onClickCapture}
      {...artProps(item.drop)} className="art on-art relative grid min-h-full w-full max-lg:[--art-logo-inset:19%_5%_58%_50%] shrink-0 touch-manipulation snap-start snap-always grid-cols-[minmax(0,1fr)_auto] grid-rows-[6.75rem_minmax(0,1fr)_auto] lg:grid-rows-[3.5rem_minmax(0,1fr)_auto] lg:mx-auto lg:min-h-[100cqh] lg:w-[clamp(400px,calc(100cqh*0.5625),560px)] lg:rounded-card">
      {media}
      {/* Decoration only, under the content: the scrims, the ENDED tint, the poster words, the tap target. */}
      <div aria-hidden className="scrim-t pointer-events-none absolute inset-x-0 top-0 z-0 h-[160px] lg:h-[120px] lg:rounded-t-card" />
      {ended ? <div aria-hidden className="pointer-events-none absolute inset-0 z-0 [backdrop-filter:saturate(0.4)_brightness(0.78)] lg:rounded-card" /> : null}
      <Link href={href} aria-label={label} aria-hidden tabIndex={-1} data-dbltap className="absolute inset-0 z-0" />
      {poster ? <PosterWords words={poster} className="top-[30%]" /> : null}
      <div aria-hidden className="scrim-b pointer-events-none relative z-0 col-span-2 row-start-3 -mt-16 lg:rounded-b-card" />
      <DeadlineBar drop={item.drop} />
      <CardSoundScope drop={item.drop} showsVideo={media != null}>
        {children}
        <div data-rail className="pointer-events-none relative z-10 col-start-2 row-span-2 row-start-2 self-end pb-4 pr-3 lg:absolute lg:bottom-0 lg:left-[calc(100%+16px)] lg:p-0">{rail}<SoundDisc item={item} /></div>
      </CardSoundScope>
      {bursts.layer}
    </article>
    </CardLiveScope>
  );
}

/**
 * One card = one screen, at any height. The art gives way first (FitZoom); when even the info block
 * and the rail at their natural size are taller than the screen under the safe area (landscape
 * phones, 360 px tall), they scale down together (CSS zoom, never below 0.45) instead of growing the
 * card, so nothing ever scrolls under the account row or the tabs.
 */
function useFitCard() {
  const ref = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const card = ref.current;
    if (!card) return;
    let box: HTMLElement | null = card.parentElement;
    while (box && !getComputedStyle(box).containerType.includes("size")) box = box.parentElement;
    const scroller = box;
    const info = card.querySelector<HTMLElement>(":scope > [data-fit=info]");
    const top = card.querySelector<HTMLElement>(":scope > [data-fit=top]");
    const rail = card.querySelector<HTMLElement>(":scope > [data-rail]");
    if (!scroller || !info) return;
    const parts = [top, info, rail].filter((el): el is HTMLElement => el !== null);
    const fit = () => {
      for (const el of parts) el.style.zoom = "";
      const sc = getComputedStyle(scroller);
      const screen = scroller.clientHeight - parseFloat(sc.paddingTop) - parseFloat(sc.paddingBottom);
      if (card.getBoundingClientRect().height - screen <= 0.5) return;
      // Overflowing, the art row is at 0: rows 2-3 hold the top rows (kind, entry context) over the
      // info block in column 1, and the rail in column 2. One factor for all keeps them in proportion.
      const avail = screen - (parseFloat(getComputedStyle(card).gridTemplateRows.split(" ")[0]) || 0);
      const railIn = rail !== null && getComputedStyle(rail).position !== "absolute";
      let z = avail / ((top?.getBoundingClientRect().height ?? 0) + info.getBoundingClientRect().height);
      if (railIn) z = Math.min(z, avail / rail.getBoundingClientRect().height);
      z = Math.max(0.45, Math.min(1, z));
      if (z >= 0.995) return;
      for (const el of parts) if (el !== rail || railIn) el.style.zoom = String(z);
    };
    fit();
    const ro = new ResizeObserver(fit);
    for (const el of [scroller, info, top, rail]) if (el) ro.observe(el);
    // Refit when the fonts land, unless they already have: then the fit above used them and a second
    // pass (a forced layout per card) would land on the same result.
    if (document.fonts && document.fonts.status !== "loaded") void document.fonts.ready.then(fit);
    return () => ro.disconnect();
  }, []);
  return ref;
}

/** Row 2: the top of the card (kind, context) and the art, which gives way first. */
function TopRows({ children }: { children: ReactNode }) {
  return <div data-fit="top" className="pointer-events-none relative z-10 col-start-1 row-start-2 flex min-h-0 animate-rise flex-col gap-2 px-5 pb-1 pt-1 max-lg:[@container(max-height:592px)]:py-0 lg:[@container(max-height:540px)]:py-0">{children}</div>;
}

/** Row 3: the info block at its natural height. */
function Info({ children }: { children: ReactNode }) {
  return (
    <div data-fit="info" className="pointer-events-none relative z-10 col-start-1 row-start-3 flex min-w-0 animate-rise flex-col gap-2.5 pb-4 pl-4 pr-3 pt-2 lg:pr-5 max-lg:[@container(max-height:712px)]:gap-2 lg:[@container(max-height:660px)]:gap-2 max-lg:[@container(max-height:712px)]:pb-3 lg:[@container(max-height:660px)]:pb-3 max-lg:[@container(max-height:592px)]:pt-1 lg:[@container(max-height:540px)]:pt-1">
      {children}
      <CardSoundSlot />
    </div>
  );
}

/** On short cards the deal's labels run inline and the main button is 48 px. */
const DEAL_SHORT = "max-lg:[@container(max-height:712px)]:[&>div]:py-1.5 lg:[@container(max-height:660px)]:[&>div]:py-1.5 max-lg:[@container(max-height:712px)]:[&_.block]:inline lg:[@container(max-height:660px)]:[&_.block]:inline max-lg:[@container(max-height:712px)]:[&_.block:first-child]:mr-1.5 lg:[@container(max-height:660px)]:[&_.block:first-child]:mr-1.5";
const CTA_SHORT = "max-lg:[@container(max-height:712px)]:h-12 lg:[@container(max-height:660px)]:h-12 max-lg:[@container(max-height:712px)]:text-[1.25rem] lg:[@container(max-height:660px)]:text-[1.25rem]";
/** On tiny cards (360×560 phones, 1280×577 laptops) the extras go: the lead chip, the caption. */
const TINY_HIDDEN = "max-lg:[@container(max-height:592px)]:hidden lg:[@container(max-height:540px)]:hidden";

// --- the four card kinds -----------------------------------------------------------------------------------

/** The bottom block of every Drop-shaped card: the 5 questions in order, then the one action. */
function DropQuestions({ drop, status, cta, ctaHref, ctaIcon, aside }: {
  drop: DropWithOwner; status: DropStatusInfo; cta?: string; ctaHref: string; ctaIcon?: ReactNode; aside?: ReactNode;
}) {
  const over = status.state === "ended" || status.state === "made_real";
  const steps = useAskSteps();
  return (
    <>
      <div data-testid="ask-block" data-state={status.state} className="flex flex-col gap-2.5 max-lg:[@container(max-height:712px)]:gap-2 lg:[@container(max-height:660px)]:gap-2">
        <OwnerRow profile={drop.owner} verb={over ? "asked:" : "asks:"} demo={isDemoConcept(drop.owner)} className="pointer-events-auto self-start" />
        <PresentedBy drop={drop} className="-mt-1 pl-1 text-cream/80" />
        <Ask title={drop.title} href={`/d/${drop.id}`} lang={langOf(drop.title)} steps={steps} />
        <Deal drop={drop} state={status.state} className={DEAL_SHORT} />
        <div className="flex flex-wrap items-center gap-2.5">
          <StatusChip status={status} className="h-auto! min-h-[30px] max-w-full whitespace-normal! py-1" />
          {aside ?? <LiveFansIn count={drop.participants_count} ended={over} />}
          {drop.is_live_real && !isDemoData(drop) ? <RealPeopleChip className="pointer-events-auto" /> : null}
        </div>
      </div>
      <CtaButton status={status} label={cta} href={ctaHref} icon={ctaIcon} testId="feed-card-open" className={clsx("pointer-events-auto", CTA_SHORT)} />
    </>
  );
}

/**
 * Social bar S1: while tonight's Room Drop has fewer than ROOM_LEAD_MIN entries it does not lead
 * Home; this slim row above the lead points at it, with its real count.
 */
export function RoomRow({ room, className }: { room: DropWithOwner; className?: string }) {
  const n = room.entries_count;
  return (
    <Link href={`/d/${room.id}`} data-testid="room-row" data-drop-id={room.id}
      className={clsx("pointer-events-auto flex min-h-9 max-w-full items-center gap-2 self-start rounded-pill bg-art-chip py-1 pl-2 pr-3 text-[12px] font-semibold text-cream", className)}>
      <span aria-hidden className="h-2 w-2 shrink-0 rounded-pill bg-cream" />
      <span className="min-w-0">Tonight&rsquo;s real Drop &middot; Real people &middot; <span className="nums font-mono">{formatCount(n)}</span> {n === 1 ? "entry" : "entries"}</span>
    </Link>
  );
}

function DropFeedCard({ item, onComments }: { item: Extract<FeedItem, { kind: "drop" }>; onComments: OpenComments }) {
  const now = useNow(30_000);
  const { drop, lead } = item;
  const like = useLikeState("drop", drop.id, drop.likes_count);
  const winner = lead && drop.winner_entry_id === lead.id ? lead : null;
  const status = dropStatus(drop, now, { winnerHandle: winner?.author.handle });
  const ended = status.state === "ended";
  const video = useVisibleVideoCover(drop);
  return (
    <CardFrame item={item} href={`/d/${drop.id}`} label={drop.title} poster={null} like={like} variant={status.state} ended={ended}
      media={video ? <DropCoverVideo drop={drop} variant="feed" /> : undefined}
      rail={(
        <Rail>
          <LikeDisc kind="drop" targetId={drop.id} count={drop.likes_count} state={like} />
          <CommentDisc count={drop.comments_count} onOpen={() => onComments({ kind: "drop", id: drop.id, title: drop.title, ownerId: drop.owner_id })} />
          <ShareDisc path={`/d/${drop.id}`} title={drop.title} text={`${drop.title} · on Drops`} dropId={drop.id} />
        </Rail>
      )}>
      <TopRows>
        {item.room ? <RoomRow room={item.room} /> : null}
        {/* The kind and the lead in one row above the art: the middle of the card is the card itself
            (a tap there opens the Drop), never a link to somewhere else. */}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <CardHeader kind="drop" />
          {lead ? (
            <LiveLead lead={{ id: lead.id, handle: lead.author.handle, name: lead.author.display_name, avatar: lead.author.avatar, votes: lead.votes_count }}>{(l) => (
            <Link href={`/e/${l.id}`} data-testid={winner ? "drop-winner" : "drop-lead"} className={clsx("pointer-events-auto flex max-w-full items-center gap-2 self-start rounded-pill bg-art-chip py-1 pl-1 pr-3 text-[12px] font-semibold", TINY_HIDDEN)}>
              <Avatar name={l.name} avatar={l.avatar ?? undefined} size={24} />
              <span className="min-w-0 break-all">@{l.handle}</span>
              <span data-testid="vote-count" data-value={l.votes} className={clsx("nums inline-flex shrink-0 gap-[0.3em] font-mono", ended ? "text-cream" : "text-win")}><RollingNumber value={l.votes} compact /> votes</span>
              {winner ? <span className="shrink-0 font-mono text-ink-2">&middot; winner</span> : null}
            </Link>
            )}</LiveLead>
          ) : (
            <span className={clsx("self-start rounded-pill bg-art-chip px-3 py-1.5 text-chip", TINY_HIDDEN)}>{ended ? "Ended with no entries." : "No entries yet. Be the first."}</span>
          )}
        </div>
        {video ? <div aria-hidden className="min-h-0 grow basis-0" /> : (
        <FitZoom>
          {/* The cover: the record sleeve for a post. A short-video Drop shows its video behind the card instead. Room for the sticker. */}
          <Link href={`/d/${drop.id}`} data-dbltap className="pointer-events-auto block pb-2 pl-2 pr-6 pt-5" aria-label={`Open ${drop.title}`}>
            <Sleeve drop={drop} lead={lead} now={now} ended={ended} label={ended ? `Fan ${nounOf(drop.type)}, ${winner ? "the winner" : "top entry"}` : `Fan ${nounOf(drop.type)} leading`} size={212} />
          </Link>
        </FitZoom>
        )}
      </TopRows>
      <Info>
        <DropQuestions drop={drop} status={status} ctaHref={winner && ended ? `/e/${winner.id}` : `/d/${drop.id}`}
          ctaIcon={status.state === "open" && status.canEnter ? <PenLine size={18} strokeWidth={2} aria-hidden /> : status.state === "final" ? <Droplet size={18} strokeWidth={2} aria-hidden /> : undefined} />
      </Info>
    </CardFrame>
  );
}

function MomentFeedCard({ item, onComments }: { item: Extract<FeedItem, { kind: "moment" }>; onComments: OpenComments }) {
  const now = useNow(60_000);
  const { drop, lead, tookPart } = item;
  const like = useLikeState("drop", drop.id, drop.likes_count);
  // QUICK_WINS #6: the signed-in person's own credit rows on this result (real rows from get_feed).
  const { profile: me } = useSession();
  const mine = me ? item.credits.filter((c) => c.handle === me.handle) : [];
  const myShare = mine.reduce((sum, c) => sum + c.share_pct, 0);
  const iWon = mine.some((c) => c.role === "winner");
  const [ref, animate] = useStampMoment<HTMLDivElement>(drop.id, mine.length > 0 && me ? me.handle : null);
  const status = dropStatus(drop, now, { winnerHandle: lead?.author.handle });
  const others = Math.max(drop.participants_count - (tookPart ? 1 : 0), 0);
  const href = lead ? `/e/${lead.id}` : `/d/${drop.id}`;
  return (
    <CardFrame item={item} href={href} label={drop.title} poster={null} like={like} variant="made_real"
      rail={(
        <Rail>
          <LikeDisc kind="drop" targetId={drop.id} count={drop.likes_count} state={like} />
          <CommentDisc count={drop.comments_count} onOpen={() => onComments({ kind: "drop", id: drop.id, title: drop.title, ownerId: drop.owner_id })} />
          <ShareDisc path={href} title={drop.title} text={`${drop.title} · made real on Drops`} dropId={drop.id} entryId={lead?.id ?? null} kind="winner_clip" />
        </Rail>
      )}>
      <TopRows>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <CardHeader kind="moment" />
          {demoScenario(drop) ? (
            // a made-real result staged for the demo says so beside the claim (Q23); the full sentence for screen readers and on hover
            <span data-testid="demo-scenario" title={demoScenario(drop) ?? undefined} className="rounded-tag bg-art-chip px-2 py-1 font-sans text-[10px] font-bold uppercase leading-4 tracking-[0.08em] text-cream">
              Demo scenario<span className="sr-only">: {demoScenario(drop)}</span>
            </span>
          ) : null}
          {me && mine.length > 0 ? (
            <span data-testid="in-credits" data-share={myShare} className="flex max-w-full items-center gap-2 self-start rounded-pill bg-win py-1 pl-1 pr-3 text-[12px] font-semibold text-win-ink">
              <Avatar name={me.display_name || me.handle} avatar={me.avatar} size={24} />
              <span className="min-w-0">{iWon ? "You won this" : "You\u2019re in the credits"} &middot; <span className="nums font-mono">{formatPct(myShare)}</span></span>
            </span>
          ) : null}
          {lead && !(iWon && mine.length > 0) ? (
            <Link href={`/e/${lead.id}`} data-testid="drop-winner" className={clsx("pointer-events-auto flex max-w-full items-center gap-2 self-start rounded-pill bg-art-chip py-1 pl-1 pr-3 text-[12px] font-semibold", TINY_HIDDEN)}>
              <Avatar name={lead.author.display_name} avatar={lead.author.avatar} size={24} />
              <span className="min-w-0 break-all">@{lead.author.handle}</span>
              <span data-testid="vote-count" className="nums shrink-0 font-mono">{formatCount(lead.votes_count, { compact: true })} votes</span>
              <span className="shrink-0 font-mono text-ink-2">&middot; winner</span>
            </Link>
          ) : null}
        </div>
        <FitZoom>
          <div ref={ref}>
            <Link href={`/d/${drop.id}`} data-dbltap className="pointer-events-auto block pb-2 pl-2 pr-9 pt-8" aria-label={`Open ${drop.title}`}>
              <Sleeve drop={drop} lead={lead} now={now} label="Fan winner, made real" real animateStamp={animate} size={212} />
            </Link>
          </div>
        </FitZoom>
      </TopRows>
      <Info>
        <DropQuestions drop={drop} status={status} ctaHref={href} ctaIcon={<Play size={18} strokeWidth={2} fill="currentColor" aria-hidden />}
          aside={(
            <span className="flex items-center gap-2">
              <span className={clsx("font-hand text-[24px] leading-[24px] text-cream", TINY_HIDDEN)}>we did that</span>
              <span className="nums text-[12px] font-semibold text-ink-2">{tookPart ? `you + ${formatCount(others)} fans` : `${formatCount(drop.participants_count)} fans`}</span>
            </span>
          )} />
      </Info>
    </CardFrame>
  );
}

function remixOpen(drop: DropWithOwner, now: number | null): boolean {
  return drop.status === "live" && drop.phase === "open" && drop.rules.remix_allowed && !isEntriesLocked(drop.entries_lock_at, now);
}

/** "Remix: build on this line" (COMPREHENSION #3): what a remix is, in the button itself. */
function RemixLink({ drop, entry }: { drop: DropWithOwner; entry: EntryWithAuthor }) {
  const now = useNow(60_000);
  if (!remixOpen(drop, now)) return null;
  return (
    <Link href={`/d/${drop.id}?remix=${entry.id}`} data-testid="card-remix"
      className="pointer-events-auto inline-flex h-11 items-center gap-1.5 self-start rounded-pill px-1 text-[14px] font-semibold text-cream underline decoration-1 underline-offset-4">
      <GitFork size={16} strokeWidth={2} aria-hidden />Remix: build on this {nounOf(drop.type)}
    </Link>
  );
}

/** A fan entry answers a Drop: whose Drop and its ask first, then whose entry, then the action. */
function EntryContext({ drop, now }: { drop: DropWithOwner; now: number | null }) {
  const status = dropStatus(drop, now);
  const steps = useAskSteps();
  return (
    <div data-testid="entry-context" className="flex flex-col gap-1.5">
      <OwnerRow profile={drop.owner} size={40} verb="asks:" demo={isDemoConcept(drop.owner)} className="pointer-events-auto self-start" />
      <PresentedBy drop={drop} className="pl-1 text-cream/80" />
      <Ask title={drop.title} href={`/d/${drop.id}`} lang={langOf(drop.title)} steps={steps === ASK_FIT_TINY ? ASK_FIT_TINY : ASK_FIT_COMPACT} as="h3" />
      <div className="flex flex-wrap items-center gap-2"><StatusChip status={status} className="h-auto! min-h-[30px] max-w-full whitespace-normal! py-1" />{drop.is_live_real && !isDemoData(drop) ? <RealPeopleChip /> : null}</div>
    </div>
  );
}

/**
 * The entry's vote count on the card. After this fan votes (or takes it back) it shows the
 * server's real count for the entry and the changed digits roll (QUICK_WINS #2); before that, the
 * feed's own number, still.
 */
function EntryVotes({ votes, fallback, className }: { votes: number | null; fallback: number; className?: string }) {
  const value = votes ?? fallback;
  return (
    <span data-testid="entry-votes" data-value={value} className={clsx("nums shrink-0 font-mono", className)}>
      {votes === null ? formatCount(fallback, { compact: true }) : <RollingNumber value={votes} />} {value === 1 ? "vote" : "votes"}
    </span>
  );
}

function EntryFeedCard({ item, onComments }: { item: Extract<FeedItem, { kind: "entry" }>; onComments: OpenComments }) {
  const now = useNow(60_000);
  const { drop, entry, parentAuthor } = item;
  const [votes, setVotes] = useState<number | null>(null);
  const text = entryText(drop.type, entry.payload);
  const like = useLikeState("entry", entry.id, entry.likes_count);
  return (
    <CardFrame item={item} href={`/e/${entry.id}`} label={text} poster={null} like={like}
      rail={(
        <Rail>
          <LikeDisc kind="entry" targetId={entry.id} count={entry.likes_count} state={like} />
          <CommentDisc count={entry.comments_count} onOpen={() => onComments({ kind: "entry", id: entry.id, title: text, ownerId: drop.owner_id, authorId: entry.author_id })} />
          <ShareDisc path={`/e/${entry.id}`} title={text} text={`${text} · in "${drop.title}" on Drops`} dropId={drop.id} entryId={entry.id} />
        </Rail>
      )}>
      <TopRows>
        <CardHeader kind="entry" />
        <EntryContext drop={drop} now={now} />
        <p data-testid="entry-byline" className="flex min-w-0 items-center gap-2 pt-1 text-[13px] font-semibold">
          <Avatar name={entry.author.display_name} avatar={entry.author.avatar} size={28} />
          <span className="min-w-0 break-words">@{entry.author.handle}&rsquo;s {nounOf(drop.type)}{parentAuthor ? <span className="font-medium text-ink-2"> &middot; remix of @{parentAuthor.handle}</span> : null}</span>
          <EntryVotes votes={votes} fallback={entry.votes_count} className="text-cream" />
        </p>
        <FitZoom min={0.45}>
          <Link href={`/e/${entry.id}`} aria-label={text} data-dbltap
            className="pointer-events-auto m-1.5 block aspect-[5/4] w-[290px] -rotate-1 overflow-hidden rounded-card shadow-art ring-[3px] ring-cream">
            <EntryPreview drop={drop} entry={entry} author={entry.author} />
          </Link>
        </FitZoom>
      </TopRows>
      <Info>
        {entry.caption ? <p lang={langOf(entry.caption)} className={clsx("break-words text-body", TINY_HIDDEN)}>{entry.caption}</p> : null}
        <VoteCta drop={drop} entry={entry} onVoted={setVotes} />
        <RemixLink drop={drop} entry={entry} />
      </Info>
    </CardFrame>
  );
}

function ChainFeedCard({ item, onComments }: { item: Extract<FeedItem, { kind: "chain" }>; onComments: OpenComments }) {
  const now = useNow(60_000);
  const { drop, entry, ancestors } = item;
  const nodes = [...ancestors.map((a) => ({ id: a.id, generation: a.generation, payload: a.payload, author: a.author })),
    { id: entry.id, generation: entry.generation, payload: entry.payload, author: entry.author }];
  const shares = creditSplit(nodes.length);
  const shown = nodes.length > 4 ? [nodes[0], { ...nodes[nodes.length - 3], skipped: nodes.length - 3 }, nodes[nodes.length - 2], nodes[nodes.length - 1]] : nodes;
  const text = entryText(drop.type, entry.payload);
  const authors = new Set(nodes.map((n) => n.author.id)).size;
  const like = useLikeState("entry", entry.id, entry.likes_count);
  const [votes, setVotes] = useState<number | null>(null);
  return (
    <CardFrame item={item} variant="chain" href={`/e/${entry.id}`} label={`Remix chain: ${text}`} poster="Remix" like={like}
      rail={(
        <Rail>
          <LikeDisc kind="entry" targetId={entry.id} count={entry.likes_count} state={like} />
          <CommentDisc count={entry.comments_count} onOpen={() => onComments({ kind: "entry", id: entry.id, title: text, ownerId: drop.owner_id, authorId: entry.author_id })} />
          <ShareDisc path={`/e/${entry.id}`} title={text} text={`${text} · a remix chain in "${drop.title}" on Drops`} dropId={drop.id} entryId={entry.id} />
        </Rail>
      )}>
      <TopRows>
        <CardHeader kind="chain" />
        <EntryContext drop={drop} now={now} />
        <p data-testid="entry-byline" className={clsx("pt-1 text-[13px] font-semibold", TINY_HIDDEN)}>{authors} fans built this {nounOf(drop.type)} together, each on the one before &middot; <EntryVotes votes={votes} fallback={entry.votes_count} /></p>
        <FitZoom min={0.7}>
            <Link href={`/e/${entry.id}`} data-dbltap className="pointer-events-auto m-1.5 block w-[300px] rounded-card bg-art-chip p-3 shadow-art ring-[3px] ring-cream">
              <p className="text-micro uppercase">Remix chain &middot; {nodes.length} generations</p>
              <ol className="relative mt-2 flex flex-col gap-2">
                <span aria-hidden className="absolute bottom-4 left-[15px] top-4 w-[1.5px] bg-cream opacity-60" />
                {shown.map((node, i) => {
                  const index = nodes.findIndex((n) => n.id === node.id);
                  const isLeaf = index === nodes.length - 1;
                  const skipped = "skipped" in node ? (node as { skipped: number }).skipped : 0;
                  return (
                    <li key={`${node.id}-${i}`} className="relative flex items-center gap-3">
                      <Avatar name={node.author.display_name} avatar={node.author.avatar} size={32} className="shadow-[0_0_0_2px_var(--cream)]" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-caption opacity-90">
                          <span className="text-micro uppercase">{index === 0 ? "Original" : isLeaf ? "Latest remix" : skipped > 1 ? `+ ${skipped - 1} more · remix ${index}` : `Remix ${index}`}</span> &middot; @{node.author.handle}
                        </span>
                        <span lang={langOf(entryText(drop.type, node.payload), drop.config.language)} className={clsx("line-clamp-2 block font-serif", isLeaf ? "text-[17px] font-semibold leading-5" : "text-[15px] leading-5")}>{entryText(drop.type, node.payload)}</span>
                      </span>
                      <span className="nums shrink-0 font-serif text-[19px] font-semibold">{formatPct(shares[index] ?? 0)}</span>
                    </li>
                  );
                })}
              </ol>
              <p className="mt-2 text-caption opacity-90">If the latest one wins, the credit is split like this</p>
            </Link>
        </FitZoom>
      </TopRows>
      <Info>
        <VoteCta drop={drop} entry={entry} onVoted={setVotes} />
        <RemixLink drop={drop} entry={entry} />
      </Info>
    </CardFrame>
  );
}

export function FeedCard({ item, onComments }: { item: FeedItem; onComments: OpenComments }) {
  switch (item.kind) {
    case "drop": return <DropFeedCard item={item} onComments={onComments} />;
    case "moment": return <MomentFeedCard item={item} onComments={onComments} />;
    case "entry": return <EntryFeedCard item={item} onComments={onComments} />;
    case "chain": return <ChainFeedCard item={item} onComments={onComments} />;
  }
}
