"use client";

/**
 * Desktop Home (DESKTOP_DIRECTION v2 §3.1, items 3): a festival programme, not a phone in a void.
 * - The lead: the feed's own Drops one at a time as a split poster. The art on the left (the
 *   sleeve with the leading line, the lead chip, like / comment / share), the 5 answers on the
 *   right (who asks, the ask, You make | Winner gets, the status, one button). ←/→ or J/K step,
 *   L likes, a double-click on the art likes.
 * - "How a Drop works" as one strip under it (the rail's old card, v2 structure note).
 * - "Open now": a shelf of DeskDropCards.
 * Layout law (§6): everything that carries words is in flow; the text column sets the height and
 * the art fills what is left (its panel is a size container, so it adds no height of its own).
 * FeedScreen renders this from 1024 px; the phone feed is untouched.
 */
import clsx from "clsx";
import { ArrowLeft, ArrowRight, Heart, MessageCircle, Share2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CommentsSheet } from "@/components/social/Comments";
import { RoomRow, Sleeve, nounOf } from "@/components/social/FeedCards";
import { useDoubleTapCard, useHeartBursts, useLikeState } from "@/components/social/likes";
import { artProps, shareLink } from "@/components/social/social-utils";
import { Avatar, formatCount } from "@/components/ui/Bits";
import { LinkButton } from "@/components/ui/Button";
import { DeskDropCard } from "@/components/ui/DeskDropCard";
import { ScrollRow } from "@/components/ui/ScrollRow";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { dropStatus } from "@/drops/clarity";
import { CtaButton, Deal, FansIn, OwnerRow, StatusChip } from "@/drops/components/Clarity";
import { Countdown } from "@/drops/components/Countdown";
import { useDrops } from "@/lib/api/drops";
import { useFeed, type FeedTab } from "@/lib/api/feed";
import { useSession } from "@/lib/auth/session";
import type { DropWithOwner, EntryWithAuthor } from "@/lib/types";
import { useNow } from "@/lib/useNow";
import { CardSound } from "@/sound/CardSound";

type Slide = { key: string; drop: DropWithOwner; lead: EntryWithAuthor | null };

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || !!el.closest('[role="radiogroup"], [role="tablist"]'));

/** The sleeve is drawn at 232 px and scaled to the room the art panel has (§6.1 rule 3: the art shrinks first). */
function useSleeveSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(232);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const { width, height } = el.getBoundingClientRect();
      // 52 px stay free under the sleeve for the lead chip and its gap.
      setSize(Math.round(Math.max(160, Math.min(width * 0.74, height - 52, 440))));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/**
 * The phone card's sleeve (the leading line on the art) and its lead chip, scaled to the box it
 * gets: the art shrinks first and never pushes words (§6.1 rule 3). Used by the lead and by the
 * Drop page's desktop hero.
 */
export function ScaledSleeve({ drop, lead, now, className }: { drop: DropWithOwner; lead: EntryWithAuthor | null; now: number | null; className?: string }) {
  const [box, size] = useSleeveSize();
  return (
    <div ref={box} className={clsx("flex flex-col items-center justify-center gap-3", className)}>
      <Link href={lead ? `/e/${lead.id}` : `/d/${drop.id}`} data-dbltap aria-label={lead ? "Open the leading entry" : `Open ${drop.title}`} className="block shrink-0" style={{ width: size, height: size }}>
        <span className="block origin-top-left" style={{ width: 232, height: 232, transform: `scale(${size / 232})` }}>
          <Sleeve drop={drop} lead={lead} now={now} label={`Fan ${nounOf(drop.type)} leading`} size={232} />
        </span>
      </Link>
      {lead ? (
        <Link href={`/e/${lead.id}`} className="flex max-w-full shrink-0 items-center gap-2 rounded-pill bg-art-chip py-1 pl-1 pr-3 text-chip">
          <Avatar name={lead.author.display_name} avatar={lead.author.avatar} size={22} />
          <span className="break-all">@{lead.author.handle}</span>
          <span className="nums shrink-0 font-mono">{formatCount(lead.votes_count, { compact: true })} {lead.votes_count === 1 ? "vote" : "votes"}</span>
        </Link>
      ) : (
        <span className="shrink-0 rounded-pill bg-art-chip px-3 py-1.5 text-chip">No entries yet · Yours could lead</span>
      )}
    </div>
  );
}

/** The Drop page's desktop hero: the sleeve under the back / share row, filling the sticky art panel. */
export function DeskHeroSleeve({ drop, lead }: { drop: DropWithOwner; lead: EntryWithAuthor | null }) {
  const now = useNow(30_000);
  return <ScaledSleeve drop={drop} lead={lead} now={now} className="relative z-[1] hidden h-[calc(100%-64px)] px-6 pb-6 lg:flex" />;
}

const PILL = "glass flex h-10 shrink-0 items-center gap-2 rounded-pill px-4 text-label font-semibold transition-colors duration-150 hover:bg-raised disabled:opacity-60";

const TAB_LABEL: Record<FeedTab, string> = { "for-you": "For you", following: "Following", live: "Open now" };

function LeadArt({ slide, tab, index, total, onStep, onComments }: {
  slide: Slide; tab: FeedTab; index: number; total: number; onStep: (by: number) => void; onComments: () => void;
}) {
  const { drop, lead } = slide;
  const now = useNow(30_000);
  const like = useLikeState("drop", drop.id, drop.likes_count);
  const bursts = useHeartBursts();
  const { userId } = useSession();
  const { toast } = useToast();
  const [sharing, setSharing] = useState(false);
  const onClickCapture = useDoubleTapCard((x, y) => {
    bursts.add(x, y);
    like.like();
  }, `/d/${drop.id}`);
  const share = async () => {
    setSharing(true);
    const outcome = await shareLink({ path: `/d/${drop.id}`, title: drop.title, text: `${drop.title} · on Drops`, userId, dropId: drop.id });
    setSharing(false);
    if (outcome === "copied") toast("Link copied.");
    if (outcome === "failed") toast("Couldn't share from this browser. Copy the address bar instead.");
  };

  return (
    <div {...artProps(drop)} data-slot="lead-art" onClickCapture={onClickCapture}
      className="art on-art relative isolate flex min-h-0 flex-col gap-3.5 overflow-hidden p-5 [container-type:size] [--art-logo-inset:3%_30%_75%] [--art-photo-inset:0_0_45%_0] [--art-photo-mask:linear-gradient(180deg,#000_55%,transparent)]">
      <Link href={`/d/${drop.id}`} aria-label={`Open ${drop.title}`} tabIndex={-1} data-dbltap className="absolute inset-0 -z-10" />
      <div className="flex items-center justify-between gap-3">
        <span className="text-micro uppercase opacity-90">{TAB_LABEL[tab]}</span>
        {total > 1 ? (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => onStep(-1)} aria-label="Previous Drop" className="glass flex h-9 w-9 items-center justify-center rounded-pill transition-transform duration-150 hover:scale-[1.06] hover:bg-raised">
              <ArrowLeft size={18} strokeWidth={2} aria-hidden />
            </button>
            <span aria-live="polite" aria-label={`Drop ${index + 1} of ${total}`} className="glass nums flex h-9 items-center rounded-pill px-3 font-mono text-[0.8125rem] font-bold">{index + 1} / {total}</span>
            <button type="button" onClick={() => onStep(1)} aria-label="Next Drop" className="glass flex h-9 w-9 items-center justify-center rounded-pill transition-transform duration-150 hover:scale-[1.06] hover:bg-raised">
              <ArrowRight size={18} strokeWidth={2} aria-hidden />
            </button>
          </div>
        ) : null}
      </div>

      <ScaledSleeve drop={drop} lead={lead} now={now} className="min-h-0 flex-1" />

      <div className="flex items-center gap-2">
        <button type="button" onClick={like.toggle} aria-pressed={like.liked} aria-label={like.liked ? "Unlike" : "Like"} className={PILL}>
          <Heart size={18} strokeWidth={2} fill={like.liked ? "currentColor" : "none"} aria-hidden className={like.liked ? "text-ink" : undefined} />
          <span className="nums font-mono">{formatCount(like.count, { compact: true })}</span>
        </button>
        <button type="button" onClick={onComments} aria-label={`Comments, ${drop.comments_count}`} className={PILL}>
          <MessageCircle size={18} strokeWidth={2} aria-hidden />
          <span className="nums font-mono">{formatCount(drop.comments_count, { compact: true })}</span>
        </button>
        <button type="button" onClick={() => void share()} disabled={sharing} className={PILL}>
          <Share2 size={18} strokeWidth={2} aria-hidden />Share
        </button>
        <CardSound drop={drop} mode="lead" className="min-w-0 shrink" />
        <span className="ml-auto text-micro uppercase opacity-80 @max-[560px]:hidden">Double-click the art to like</span>
      </div>
      {bursts.layer}
    </div>
  );
}

function LeadAnswers({ slide }: { slide: Slide }) {
  const { drop } = slide;
  const now = useNow(30_000);
  const status = dropStatus(drop, now);
  return (
    <div key={drop.id} className="flex min-w-0 animate-rise flex-col justify-center gap-5 px-[clamp(28px,3vw,48px)] py-8 [@media(max-height:720px)]:gap-3.5 [@media(max-height:720px)]:py-6">
      <OwnerRow profile={drop.owner} size={56} verb={status.ended ? "asked:" : "asks:"} demo={status.demo} />
      <h2 data-testid="lead-title" className="break-words pb-[0.06em] font-display text-[length:var(--d-hero)] font-black uppercase leading-[0.9] [text-wrap:balance]">
        <Link href={`/d/${drop.id}`} className="hover:underline hover:decoration-2 hover:underline-offset-4">{drop.title.split(/(„[^”]+”)/).map((p, i) => (i % 2 ? <em key={i} className="italic">{p}</em> : p))}</Link>
      </h2>
      {drop.brief ? (
        <p className="line-clamp-3 text-[1.0625rem] leading-[26px] text-ink-2 [@media(max-height:760px)]:hidden">{drop.brief}</p>
      ) : null}
      <Deal drop={drop} state={status.state}
        className="grid grid-cols-2 px-0! py-0! [&>div]:px-4 [&>div]:py-3 [&>div+div]:border-l [&>div+div]:border-t-0 [&>div+div]:border-line" />
      <div className="flex flex-wrap items-center gap-3">
        <StatusChip status={status} />
        {status.state === "open" && drop.closes_at ? <Countdown closesAt={drop.closes_at} size="sm" /> : null}
        <FansIn count={drop.participants_count} ended={status.ended} />
      </div>
      <div className="flex items-center gap-3">
        <CtaButton status={status} href={`/d/${drop.id}`} testId="lead-cta" className="min-w-0 flex-1 transition-transform duration-200 hover:-translate-y-0.5" />
        {drop.entries_count > 0 ? (
          <Link href={`/d/${drop.id}#entries`}
            className="flex h-14 shrink-0 items-center rounded-pill px-6 font-sans text-[1.0625rem] font-semibold tracking-[-0.01em] shadow-[inset_0_0_0_1.5px_var(--line-2)] transition-colors duration-150 hover:bg-raised">
            {formatCount(drop.entries_count, { compact: true })} {drop.entries_count === 1 ? "entry" : "entries"}
          </Link>
        ) : null}
      </div>
    </div>
  );
}

const LEAD_BOX = "grid min-h-[clamp(440px,calc(100dvh-var(--top)-48px),820px)] grid-cols-[minmax(0,1fr)_minmax(460px,1.08fr)] overflow-hidden rounded-sheet bg-surface shadow-[0_0_0_1px_var(--line),0_40px_120px_rgba(0,0,0,0.55)]";

function DeskLead({ tab }: { tab: FeedTab }) {
  const { userId } = useSession();
  const feed = useFeed(tab);
  const { items, hasNextPage, isFetchingNextPage, fetchNextPage } = feed;
  // The feed's own items, one per Drop, in feed order (the Room Drop leads For you).
  const slides = useMemo<Slide[]>(() => {
    const seen = new Set<string>();
    const out: Slide[] = [];
    for (const it of items) {
      if (seen.has(it.drop.id)) continue;
      seen.add(it.drop.id);
      out.push({ key: it.key, drop: it.drop, lead: it.kind === "drop" || it.kind === "moment" ? it.lead : it.entry });
    }
    return out;
  }, [items]);
  const [at, setAt] = useState(0);
  const [comments, setComments] = useState<{ id: string; title: string } | null>(null);
  const index = slides.length ? Math.min(at, slides.length - 1) : 0;
  const total = slides.length;

  const step = useCallback((by: number) => {
    if (!total) return;
    setAt((i) => (Math.min(i, total - 1) + by + total) % total);
  }, [total]);

  // Keep a page ahead: the next page loads when the last two slides come up.
  useEffect(() => {
    if (total && index >= total - 2 && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [index, total, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const slide = slides[index];
  const like = useLikeState("drop", slide?.drop.id ?? "", slide?.drop.likes_count ?? 0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const k = e.key.toLowerCase();
      if (k === "arrowright" || k === "j") { e.preventDefault(); step(1); }
      else if (k === "arrowleft" || k === "k") { e.preventDefault(); step(-1); }
      else if (k === "l" && slide) { e.preventDefault(); like.like(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, slide, like]);

  if (feed.isPending) {
    return (
      <div role="status" aria-label="Loading" className={LEAD_BOX}>
        <Skeleton className="h-full w-full rounded-none" />
        <div className="flex flex-col justify-center gap-5 px-12">
          <Skeleton className="h-14 w-60 rounded-pill" />
          <Skeleton className="h-36 w-4/5" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-14 w-full rounded-pill" />
        </div>
      </div>
    );
  }
  if (feed.isError && !slide) return <ErrorState error={feed.error} onRetry={() => void feed.refetch()} />;
  if (!slide) {
    return tab === "following" ? (
      <EmptyState title={userId ? "Nobody you follow has posted yet" : "Follow artists to fill this tab"}
        body="Find artists, festivals and fans in Discover, then their Drops and entries land here."
        action={<LinkButton href="/discover" variant="secondary" size="sm">Open Discover</LinkButton>} />
    ) : (
      <EmptyState title="Nothing is open right now" body="Open a Drop and let people create with you."
        action={<LinkButton href="/open" variant="secondary" size="sm">Open a Drop</LinkButton>} />
    );
  }

  // Social bar S1: a Room Drop under ROOM_LEAD_MIN entries does not lead; a slim row points at it.
  const head = items[0];
  const room = head?.kind === "drop" ? head.room : undefined;
  return (
    <div className="flex flex-col gap-3">
    {room ? <RoomRow room={room} className="bg-surface text-ink shadow-[inset_0_0_0_1.5px_var(--line)] [&>span:first-child]:bg-ink" /> : null}
    <section aria-roledescription="carousel" aria-label="Drops for you" data-slot="desk-lead" className={LEAD_BOX}>
      <LeadArt key={slide.key} slide={slide} tab={tab} index={index} total={total} onStep={step}
        onComments={() => setComments({ id: slide.drop.id, title: slide.drop.title })} />
      <LeadAnswers slide={slide} />
      {comments ? <CommentsSheet kind="drop" targetId={comments.id} title={comments.title} onClose={() => setComments(null)} /> : null}
    </section>
    </div>
  );
}

const STEPS = [
  { title: "You make it", sub: "A song title, a design, a tee, for the artist or brand who asks." },
  { title: "Fans vote", sub: "Most votes wins." },
  { title: "The winner gets it", sub: "The prize on the card, made real, with every author credited." },
];

/** The rail's old "How a Drop works", as one sentence in three steps under the lead (v2). */
function HowItWorksStrip() {
  return (
    <ol aria-label="How a Drop works" className="grid grid-cols-3 gap-2 rounded-card bg-surface p-2 shadow-1">
      {STEPS.map((s, i) => (
        <li key={s.title} className="flex min-w-0 items-start gap-3 rounded-field px-4 py-3">
          <span aria-hidden className="nums flex h-7 w-7 shrink-0 items-center justify-center rounded-pill font-mono text-[0.8125rem] font-bold shadow-[inset_0_0_0_1.5px_var(--ink-3)]">{i + 1}</span>
          <p className="min-w-0 text-body">
            <span className="font-semibold">{s.title}.</span> <span className="text-ink-2">{s.sub}</span>
          </p>
        </li>
      ))}
    </ol>
  );
}

/** "Open now": OPEN and FINAL Drops as DeskDropCards on one shelf; the next card peeks. */
function OpenNowShelf() {
  const live = useDrops("live", { limit: 12 });
  const now = useNow(30_000);
  const drops = (live.data ?? []).filter((d) => {
    const s = dropStatus(d, now);
    return s.state === "open" || s.state === "final";
  });
  if (live.isError || (!live.isPending && drops.length === 0)) return null;
  return (
    <section aria-labelledby="desk-open-now" className="flex flex-col gap-4">
      <div className="flex items-end justify-between gap-4">
        <h2 id="desk-open-now" className="font-display text-[length:var(--d-2)] font-black uppercase leading-[0.95]">Open now</h2>
        <Link href="/?tab=live" className="text-label font-semibold text-ink-2 hover:text-ink hover:underline">See all</Link>
      </div>
      {live.isPending ? (
        <div role="status" aria-label="Loading" className="flex gap-4 overflow-hidden">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[340px] w-[clamp(460px,34vw,540px)] shrink-0 rounded-[20px]" />)}
        </div>
      ) : (
        <ScrollRow aria-label="Drops open now"
          className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 [scrollbar-width:none] after:w-10 after:shrink-0 after:content-['']">
          {drops.map((d) => (
            <div key={d.id} className="w-[clamp(460px,34vw,540px)] shrink-0 snap-start">
              <DeskDropCard drop={d} now={now} testId="shelf-drop" className="h-full" />
            </div>
          ))}
        </ScrollRow>
      )}
    </section>
  );
}

/** Desktop Home: the lead, how it works, Drops open now. */
export function DeskHome({ tab }: { tab: FeedTab }) {
  return (
    <div data-testid="desk-home" className="flex flex-col gap-(--d-section) px-(--gutter) pb-16 pt-2">
      <h1 className="sr-only">Drops: what fans are making now</h1>
      <DeskLead key={tab} tab={tab} />
      <HowItWorksStrip />
      <OpenNowShelf />
    </div>
  );
}
