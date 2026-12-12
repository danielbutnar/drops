"use client";

import clsx from "clsx";
import { FlaskConical, GitFork, Play } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CommentDisc, LikeDisc, Rail, RemixDisc, ShareDisc, VoteDisc } from "@/components/social/ActionRail";
import { Ask, DealPanel, EndedRibbon, FansIn, OwnerAsks, SLOT_FIT, StatusPill, cardState, ctaClass, fitStyle, useFit } from "@/components/social/drop-card";
import { useDoubleTapCard, useHeartBursts, useLikeState, type LikeState } from "@/components/social/likes";
import { artProps, burstHours, isDemoConcept, isDemoData, langOf, sourceLabel, statusLabel } from "@/components/social/social-utils";
import { Avatar, VerifiedTick, formatCount } from "@/components/ui/Bits";
import { buttonClass } from "@/components/ui/Button";
import { Stamp } from "@/components/ui/Stamp";
import { useToast } from "@/components/ui/Toast";
import { EntryPreview } from "@/drops/components/EntryRender";
import { entryText, getDropType } from "@/drops/registry";
import { creditSplit, formatPct, type FeedItem } from "@/lib/api/feed";
import { useIsFollowing, useToggleFollow } from "@/lib/api/social";
import { useSession } from "@/lib/auth/session";
import type { DropWithOwner, EntryWithAuthor, ProfileLite } from "@/lib/types";
import { useNow } from "@/lib/useNow";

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
function useStampMoment<T extends Element>(dropId: string): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T | null>(null);
  const [animate, setAnimate] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      const key = `drops.stamped.${dropId}`;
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
  }, [dropId]);
  return [ref, animate];
}

/** The sleeve slot's line: whole words, stepped down until it fits (POLISH_SPEC item 2). */
function SlotText({ text, lang, caret }: { text: string; lang?: string; caret: boolean }) {
  const ref = useFit<HTMLParagraphElement>(SLOT_FIT, text);
  return (
    <p ref={ref} lang={lang} className="font-display uppercase [text-wrap:balance]" style={fitStyle(SLOT_FIT)}>
      {text}{caret ? <span aria-hidden className="ml-0.5 inline-block h-[0.8em] w-[3px] animate-live bg-volt align-baseline" /> : null}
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
  const swapped: CSSProperties = {
    width: size, height: size,
    background: "radial-gradient(60% 45% at 30% 24%, var(--art-glow) 0%, transparent 70%), linear-gradient(160deg, var(--art-b) 0%, var(--art-a) 100%)",
  };
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <div {...artProps(drop)} className="art -rotate-2 rounded-card shadow-art" style={ended ? { ...swapped, filter: "saturate(0.4) brightness(0.8)" } : swapped}>
        <span className="absolute left-3 top-3 rounded-tag bg-ink px-2 py-1 font-display text-[15px] leading-4 tracking-[0.04em] text-paper">{typeLabel(drop.type)}</span>
        {lead && !real && hours === null ? (
          <span className="absolute right-3 top-3 rounded-tag bg-art-chip px-1.5 py-1 font-mono text-[11px] leading-4">#1 of {formatCount(drop.entries_count, { compact: true })}</span>
        ) : null}
        <div className="scrim-b absolute inset-x-0 bottom-0 rounded-b-card px-3 pb-3 pt-12">
          <p className="truncate text-micro uppercase opacity-90">{drop.owner.display_name} &middot; {real ? "made real" : ended ? "ended" : drop.status === "live" ? "open now" : statusLabel(drop, now)}</p>
          <div className={clsx("mt-1.5 px-3 pb-2 pt-1.5", real ? "rounded-well shadow-[inset_0_0_0_1.5px_var(--volt)]" : "slot-on-art")}>
            <p className="font-mono text-[10px] uppercase leading-4 tracking-[0.08em] opacity-90">{real ? "the winner" : drop.winner_entry_id ? "picked by the fans" : ended ? (lead ? "top entry" : "no entries") : lead ? "leading right now" : "open slot"}</p>
            {text ? (
              <SlotText text={text} lang={langOf(text, drop.config.language ?? lead?.payload.lang)} caret={!real && !ended && drop.status === "live"} />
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
          {animateStamp ? <span aria-hidden className="absolute inset-0 animate-ripple rounded-pill border-2 border-volt" /> : null}
        </span>
      ) : null}
      <span className="sr-only">{label}</span>
    </div>
  );
}

// --- card chrome -----------------------------------------------------------------------------------------

function FollowGhost({ owner }: { owner: ProfileLite }) {
  const { userId } = useSession();
  const following = useIsFollowing(owner.id);
  const toggle = useToggleFollow();
  const { toastError } = useToast();
  const [override, setOverride] = useState<boolean | null>(null);
  if (userId === owner.id) return null;
  const isFollowing = override ?? following.data ?? false;
  return (
    <button type="button" data-testid="feed-follow" aria-pressed={isFollowing} disabled={toggle.isPending}
      onClick={() => {
        setOverride(!isFollowing);
        toggle.mutate(owner.id, { onSuccess: (r) => setOverride(r.following), onError: (e) => { setOverride(isFollowing); toastError(e); } });
      }}
      className="pointer-events-auto ml-1 h-8 shrink-0 rounded-pill px-3 text-chip text-cream shadow-[inset_0_0_0_1.5px_var(--cream)] transition-transform duration-[120ms] active:scale-[0.97]">
      {isFollowing ? "Following" : "Follow"}
    </button>
  );
}

function PersonRow({ person, caption, follow = false, demo = false }: { person: ProfileLite; caption?: ReactNode; follow?: boolean; demo?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Link href={`/u/${person.handle}`} className="pointer-events-auto flex min-w-0 items-center gap-2">
        <Avatar name={person.display_name} avatar={person.avatar} size={36} className="shadow-[0_0_0_2px_var(--cream)]" />
        <span className="min-w-0">
          <span className="flex items-center gap-1 font-display text-[19px] leading-5 tracking-[0.02em]">
            <span className="truncate">{person.display_name}</span>
            {person.verified ? <VerifiedTick className="text-cream" /> : null}
          </span>
          {caption ? <span className="block truncate text-caption opacity-90">{caption}</span> : null}
        </span>
      </Link>
      {demo ? <span className="shrink-0 rounded-pill bg-art-chip px-2 py-1 text-micro uppercase">demo concept</span> : null}
      {follow ? <FollowGhost owner={person} /> : null}
    </div>
  );
}

/** The card frame: full-bleed art, a stretched link under everything, the rail on the right. */
function CardFrame({ item, href, label, rail, poster, children, variant, like, ended = false }: {
  item: FeedItem; href: string; label: string; rail: ReactNode; poster: string | null; children: ReactNode; variant?: string; like: LikeState; ended?: boolean;
}) {
  const kind = item.kind === "chain" ? "entry" : item.kind;
  const bursts = useHeartBursts();
  // Double-tap the art or the poster: like (never un-like) with a heart where the finger is.
  const onClickCapture = useDoubleTapCard((x, y) => {
    bursts.add(x, y);
    if (!like.liked) navigator.vibrate?.(10);
    like.like();
  });
  return (
    <article data-testid="feed-card" data-kind={kind} data-variant={variant} data-drop-id={item.drop.id}
      data-entry-id={item.kind === "entry" || item.kind === "chain" ? item.entry.id : undefined}
      onClickCapture={onClickCapture}
      {...artProps(item.drop)} className="art on-art relative h-full w-full shrink-0 touch-manipulation snap-start snap-always lg:mx-auto lg:aspect-[9/16] lg:w-auto lg:max-w-[560px] lg:overflow-visible lg:rounded-card">
      {/* ENDED: the card's art at 40% saturation (the content above it keeps its colour) and the ribbon. */}
      {ended ? <div aria-hidden className="pointer-events-none absolute inset-0 z-0 [backdrop-filter:saturate(0.4)_brightness(0.78)]" /> : null}
      {ended ? <div aria-hidden className="pointer-events-none absolute inset-x-0 top-14 z-20 h-44 overflow-hidden"><EndedRibbon className="-right-10 top-6" /></div> : null}
      <Link href={href} aria-label={label} tabIndex={-1} data-dbltap className="absolute inset-0 z-0" />
      {poster ? <PosterWords words={poster} className="top-[30%]" /> : null}
      <div className="pointer-events-none relative z-10 flex h-full animate-rise flex-col lg:overflow-hidden lg:rounded-card">{children}</div>
      <div className="absolute bottom-5 right-3 z-20 lg:bottom-0 lg:left-[calc(100%+16px)] lg:right-auto">{rail}</div>
      {(item.kind === "drop" || item.kind === "moment") && isDemoData(item.drop) ? (
        <span className={clsx("glass absolute right-3 z-20 inline-flex h-6 items-center gap-1 rounded-pill px-2 text-[11px] font-bold uppercase tracking-[0.06em]", ended ? "top-[200px]" : "top-16")}>
          <FlaskConical size={12} strokeWidth={2} aria-hidden />Demo data
        </span>
      ) : null}
      {bursts.layer}
    </article>
  );
}

function Bottom({ children }: { children: ReactNode }) {
  return <div className="scrim-b flex flex-col gap-2.5 pb-4 pl-4 pr-[84px] pt-20 lg:pr-5">{children}</div>;
}

function Numeral({ value, label }: { value: number; label: string }) {
  return (
    <span className="flex flex-col leading-none">
      <span className="nums font-serif text-numeral">{formatCount(value, { compact: true })}</span>
      <span className="mt-1 text-micro uppercase opacity-90">{label}</span>
    </span>
  );
}

// --- the four card kinds -----------------------------------------------------------------------------------

function DropFeedCard({ item, onComments }: { item: Extract<FeedItem, { kind: "drop" }>; onComments: OpenComments }) {
  const now = useNow(30_000);
  const { drop, lead } = item;
  const like = useLikeState("drop", drop.id, drop.likes_count);
  const state = cardState(drop, lead, now);
  const ended = state.kind === "ended";
  const href = ended && lead && drop.winner_entry_id === lead.id ? `/e/${lead.id}` : `/d/${drop.id}`;
  const CtaIcon = state.ctaIcon;
  return (
    <CardFrame item={item} href={`/d/${drop.id}`} label={drop.title} poster={null} like={like} variant={state.kind} ended={ended}
      rail={(
        <Rail>
          <LikeDisc kind="drop" targetId={drop.id} count={drop.likes_count} state={like} />
          <CommentDisc count={drop.comments_count} onOpen={() => onComments({ kind: "drop", id: drop.id, title: drop.title, ownerId: drop.owner_id })} />
          <ShareDisc path={`/d/${drop.id}`} title={drop.title} text={`${drop.title} · on Drops`} dropId={drop.id} />
        </Rail>
      )}>
      <div className="h-14 shrink-0" />
      <div className="flex min-h-0 flex-1 flex-col items-start justify-start gap-3 pl-5 pr-[64px] pt-5 lg:pr-6">
        {/* The cover: the record sleeve for a post; a short-video cover mounts here (slice 11). */}
        <Link href={`/d/${drop.id}`} data-dbltap className="pointer-events-auto" aria-label={`Open ${drop.title}`}>
          <Sleeve drop={drop} lead={lead} now={now} ended={ended} label={ended ? `Fan ${nounOf(drop.type)}, ${drop.winner_entry_id ? "the winner" : "top entry"}` : `Fan ${nounOf(drop.type)} leading`} size={212} />
        </Link>
        {lead ? (
          <Link href={`/e/${lead.id}`} data-testid={drop.winner_entry_id === lead.id ? "drop-winner" : "drop-lead"} className="pointer-events-auto flex max-w-full items-center gap-2 rounded-pill bg-art-chip py-1 pl-1 pr-3 text-[12px] font-semibold">
            <Avatar name={lead.author.display_name} avatar={lead.author.avatar} size={24} />
            <span className="truncate">@{lead.author.handle}</span>
            <span data-testid="vote-count" className={clsx("nums shrink-0 font-mono", ended ? "text-cream" : "text-volt")}>{formatCount(lead.votes_count, { compact: true })} votes</span>
            {drop.winner_entry_id === lead.id ? <span className="shrink-0 font-mono text-ink-2">&middot; winner</span> : null}
          </Link>
        ) : (
          <span className="rounded-pill bg-art-chip px-3 py-1.5 text-chip">{ended ? "Ended with no entries." : "No entries yet. Be the first."}</span>
        )}
      </div>
      <Bottom>
        <OwnerAsks owner={drop.owner} demo={isDemoConcept(drop.owner)} past={ended} />
        <Ask title={drop.title} href={`/d/${drop.id}`} lang={langOf(drop.title)} />
        <DealPanel drop={drop} past={ended} />
        <div className="flex flex-wrap items-center gap-2.5">
          <StatusPill state={state} />
          <FansIn count={drop.participants_count} past={ended} />
        </div>
        <Link href={href} data-testid="feed-card-open" className={ctaClass(state)}>
          {state.cta}{CtaIcon ? <CtaIcon size={18} strokeWidth={2} aria-hidden /> : null}
        </Link>
      </Bottom>
    </CardFrame>
  );
}

function MomentFeedCard({ item, onComments }: { item: Extract<FeedItem, { kind: "moment" }>; onComments: OpenComments }) {
  const now = useNow(60_000);
  const { drop, lead, tookPart } = item;
  const like = useLikeState("drop", drop.id, drop.likes_count);
  const [ref, animate] = useStampMoment<HTMLDivElement>(drop.id);
  const state = cardState(drop, lead, now);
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
      <div className="h-14 shrink-0" />
      <div ref={ref} className="flex min-h-0 flex-1 flex-col items-start justify-start gap-3 pl-5 pr-[64px] pt-5 lg:pr-6">
        <Link href={`/d/${drop.id}`} data-dbltap className="pointer-events-auto" aria-label={`Open ${drop.title}`}>
          <Sleeve drop={drop} lead={lead} now={now} label="Fan winner, made real" real animateStamp={animate} size={212} />
        </Link>
        {lead ? (
          <Link href={`/e/${lead.id}`} data-testid="drop-winner" className="pointer-events-auto flex max-w-full items-center gap-2 rounded-pill bg-art-chip py-1 pl-1 pr-3 text-[12px] font-semibold">
            <Avatar name={lead.author.display_name} avatar={lead.author.avatar} size={24} />
            <span className="truncate">@{lead.author.handle}</span>
            <span data-testid="vote-count" className="nums shrink-0 font-mono">{formatCount(lead.votes_count, { compact: true })} votes</span>
            <span className="shrink-0 font-mono text-ink-2">&middot; winner</span>
          </Link>
        ) : null}
      </div>
      <Bottom>
        <OwnerAsks owner={drop.owner} demo={isDemoConcept(drop.owner)} past />
        <Ask title={drop.title} href={`/d/${drop.id}`} lang={langOf(drop.title)} />
        <DealPanel drop={drop} past />
        <div className="flex flex-wrap items-center gap-2.5">
          <StatusPill state={state} />
          <span className={clsx("font-hand text-[26px] leading-[26px] text-cream", animate && "animate-write")}>we did that</span>
          <span className="nums text-[12px] font-semibold text-ink-2">{tookPart ? `you + ${formatCount(others)} fans` : `${formatCount(drop.participants_count)} fans`}</span>
        </div>
        <Link href={href} data-testid="feed-card-open" className={ctaClass(state)}>
          <Play size={18} strokeWidth={2} fill="currentColor" aria-hidden />{state.cta}
        </Link>
      </Bottom>
    </CardFrame>
  );
}

function remixOpen(drop: DropWithOwner): boolean {
  return drop.status === "live" && drop.phase === "open" && drop.rules.remix_allowed && drop.entries_lock_at === null;
}

function EntryFeedCard({ item, onComments }: { item: Extract<FeedItem, { kind: "entry" }>; onComments: OpenComments }) {
  const { drop, entry, parentAuthor } = item;
  const text = entryText(drop.type, entry.payload);
  const like = useLikeState("entry", entry.id, entry.likes_count);
  return (
    <CardFrame item={item} href={`/e/${entry.id}`} label={text} poster={entry.author.display_name} like={like}
      rail={(
        <Rail>
          <LikeDisc kind="entry" targetId={entry.id} count={entry.likes_count} state={like} />
          <CommentDisc count={entry.comments_count} onOpen={() => onComments({ kind: "entry", id: entry.id, title: text, ownerId: drop.owner_id, authorId: entry.author_id })} />
          <RemixDisc drop={drop} entry={entry} />
          <VoteDisc drop={drop} entry={entry} />
          <ShareDisc path={`/e/${entry.id}`} title={text} text={`${text} · in "${drop.title}" on Drops`} dropId={drop.id} entryId={entry.id} />
        </Rail>
      )}>
      <div className="h-14 shrink-0" />
      <div className="flex min-h-0 flex-1 items-center justify-center pr-[58px] pl-4 lg:pr-4">
        <Link href={`/e/${entry.id}`} aria-label={text} data-dbltap
          className="pointer-events-auto block aspect-[4/5] h-full max-h-[330px] rotate-1 overflow-hidden rounded-card shadow-art ring-[3px] ring-cream">
          <EntryPreview drop={drop} entry={entry} author={entry.author} />
        </Link>
      </div>
      <Bottom>
        <PersonRow person={entry.author} follow caption={parentAuthor ? <>remix of @{parentAuthor.handle}</> : entry.generation === 0 ? "original" : undefined} />
        <p lang={langOf(text, drop.config.language ?? entry.payload.lang)} className="line-clamp-2 font-serif text-quote font-semibold">{text}</p>
        {entry.caption ? <p lang={langOf(entry.caption)} className="line-clamp-2 text-body">{entry.caption}</p> : null}
        <p className="truncate text-caption">
          in <Link href={`/d/${drop.id}`} className="pointer-events-auto font-semibold underline">{drop.title}</Link>
          {" · "}{sourceLabel(drop)}
        </p>
        <div className="mt-1 flex items-center gap-4">
          {remixOpen(drop) ? (
            <Link href={`/d/${drop.id}?remix=${entry.id}`} className={buttonClass({ variant: "secondary", onArt: true, className: "pointer-events-auto h-[52px] px-6" })}>
              <GitFork size={18} aria-hidden /> Remix
            </Link>
          ) : (
            <Link href={`/e/${entry.id}`} className={buttonClass({ variant: "secondary", onArt: true, className: "pointer-events-auto h-[52px] px-6" })}>See it</Link>
          )}
          <Numeral value={entry.votes_count} label={entry.votes_count === 1 ? "vote" : "votes"} />
        </div>
      </Bottom>
    </CardFrame>
  );
}

function ChainFeedCard({ item, onComments }: { item: Extract<FeedItem, { kind: "chain" }>; onComments: OpenComments }) {
  const { drop, entry, ancestors } = item;
  const nodes = [...ancestors.map((a) => ({ id: a.id, generation: a.generation, payload: a.payload, author: a.author })),
    { id: entry.id, generation: entry.generation, payload: entry.payload, author: entry.author }];
  const shares = creditSplit(nodes.length);
  const shown = nodes.length > 4 ? [nodes[0], { ...nodes[nodes.length - 3], skipped: nodes.length - 3 }, nodes[nodes.length - 2], nodes[nodes.length - 1]] : nodes;
  const text = entryText(drop.type, entry.payload);
  const authors = new Set(nodes.map((n) => n.author.id)).size;
  const like = useLikeState("entry", entry.id, entry.likes_count);
  return (
    <CardFrame item={item} variant="chain" href={`/e/${entry.id}`} label={`Remix chain: ${text}`} poster="Remix" like={like}
      rail={(
        <Rail>
          <LikeDisc kind="entry" targetId={entry.id} count={entry.likes_count} state={like} />
          <CommentDisc count={entry.comments_count} onOpen={() => onComments({ kind: "entry", id: entry.id, title: text, ownerId: drop.owner_id, authorId: entry.author_id })} />
          <RemixDisc drop={drop} entry={entry} />
          <VoteDisc drop={drop} entry={entry} />
          <ShareDisc path={`/e/${entry.id}`} title={text} text={`${text} · a remix chain in "${drop.title}" on Drops`} dropId={drop.id} entryId={entry.id} />
        </Rail>
      )}>
      <div className="h-14 shrink-0" />
      <div className="flex min-h-0 flex-1 items-center justify-center pr-[58px] pl-4 lg:pr-4">
        <Link href={`/e/${entry.id}`} data-dbltap className="pointer-events-auto w-full max-w-[290px] rounded-card bg-art-chip p-4 shadow-art">
          <p className="text-micro uppercase">Remix chain &middot; {nodes.length} generations</p>
          <ol className="relative mt-3 flex flex-col gap-3">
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
                    <span lang={langOf(entryText(drop.type, node.payload), drop.config.language)} className={clsx("block truncate font-serif", isLeaf ? "text-[18px] font-semibold leading-6" : "text-[15px] leading-5")}>{entryText(drop.type, node.payload)}</span>
                  </span>
                  <span className="nums shrink-0 font-serif text-[19px] font-semibold">{formatPct(shares[index] ?? 0)}</span>
                </li>
              );
            })}
          </ol>
          <p className="mt-3 text-caption opacity-90">Credit split if the latest one wins</p>
        </Link>
      </div>
      <Bottom>
        <p className="font-poster text-[34px] uppercase leading-[0.95]">{authors} fans, one {nounOf(drop.type)}</p>
        <p className="truncate text-caption">
          in <Link href={`/d/${drop.id}`} className="pointer-events-auto font-semibold underline">{drop.title}</Link>
          {" · "}{sourceLabel(drop)}
        </p>
        <div className="mt-1 flex items-center gap-4">
          <Link href={`/e/${entry.id}`} className={buttonClass({ variant: "secondary", onArt: true, className: "pointer-events-auto h-[52px] px-6" })}>See the chain</Link>
          <Numeral value={entry.votes_count} label={entry.votes_count === 1 ? "vote" : "votes"} />
        </div>
      </Bottom>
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
