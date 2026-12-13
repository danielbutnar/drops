"use client";

import clsx from "clsx";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { stepFeed, useFeedNavigation } from "@/components/shell/useFeedNavigation";
import { DESKTOP, useMedia } from "@/components/shell/useMedia";
import { FirstRunCoach } from "@/components/auth/FirstRun";
import { CommentsSheet } from "@/components/social/Comments";
import { DeskFeedAside } from "@/components/social/DeskFeedAside";
import { FeedCard, type OpenComments } from "@/components/social/FeedCards";
import { artProps } from "@/components/social/social-utils";
import { ONE_SENTENCE } from "@/drops/clarity";
import { LinkButton } from "@/components/ui/Button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useFeed, type FeedTab } from "@/lib/api/feed";
import { useSession } from "@/lib/auth/session";

/** A card re-renders only when its own item does (the feed's items are stable per page). */
const MemoFeedCard = memo(FeedCard);

const TABS: { value: FeedTab; label: string }[] = [
  { value: "following", label: "Following" },
  { value: "for-you", label: "For you" },
  { value: "live", label: "Open now" },
];

function parseTab(value: string | null): FeedTab {
  return value === "following" || value === "live" ? value : "for-you";
}

/** For you / Following / Live. Cream over art with the top scrim; ink on paper when empty. */
function FeedTabs({ tab, onArt, onChange }: { tab: FeedTab; onArt: boolean; onChange: (tab: FeedTab) => void }) {
  return (
    // Phones: the account row (droplet, For artists, Log in) floats over the feed's first 60 px, so the
    // tabs sit on their own row under it; desktop keeps them on top of the card.
    // Desktop: the top bar carries the same three tabs (TopBar), so these are phone-only there.
    <div className="pointer-events-none absolute inset-x-0 top-[60px] z-30 flex h-12 justify-center lg:hidden">
      <div role="tablist" aria-label="Feed" className="pointer-events-auto flex h-11 items-center gap-6">
        {TABS.map((t) => {
          const active = t.value === tab;
          return (
            <button key={t.value} type="button" role="tab" aria-selected={active} data-testid={`feed-tab-${t.value}`} onClick={() => onChange(t.value)}
              className={clsx("relative flex h-11 items-center gap-1.5 border-b-2 text-label font-bold",
                onArt ? "text-cream [text-shadow:0_1px_3px_rgba(20,16,12,.5)]" : "text-ink",
                active ? (onArt ? "border-cream" : "border-ink") : clsx("border-transparent font-medium", onArt ? "opacity-80" : "text-ink-2"))}>
              {t.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Home: full-screen cards that snap one per screen (Drops, entries, made-real moments, remix
 * chains), ranked in the database (live first, engagement, recency, people you follow), with
 * infinite scroll. The tab lives in the URL (?tab=live).
 */
export function FeedScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = parseTab(params.get("tab"));
  const { userId, status, isGuest } = useSession();
  const feed = useFeed(tab);
  const { items, hasNextPage, isFetchingNextPage, fetchNextPage } = feed;

  const wrapRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  useFeedNavigation(scrollerRef);
  const [top, setTop] = useState(52);
  const [comments, setComments] = useState<Parameters<OpenComments>[0] | null>(null);

  // The feed fills the screen between whatever sits above it (the account strip) and the nav.
  useLayoutEffect(() => {
    const measure = () => {
      const el = wrapRef.current;
      if (el) setTop(Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY)));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [status, isGuest]);

  // Infinite scroll: fetch the next page when the end is within a screen and a half.
  useEffect(() => {
    const root = scrollerRef.current;
    const target = sentinelRef.current;
    if (!root || !target || !hasNextPage) return;
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting && !isFetchingNextPage) void fetchNextPage();
    }, { root, rootMargin: "0px 0px 150% 0px" });
    io.observe(target);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, items.length]);

  const setTab = (next: FeedTab) => {
    scrollerRef.current?.scrollTo({ top: 0 });
    router.replace(next === "for-you" ? pathname : `${pathname}?tab=${next}`, { scroll: false });
  };
  const openComments = useCallback<OpenComments>((target) => setComments(target), []);
  const closeComments = useCallback(() => setComments(null), []);

  // Desktop (TikTok web's For you): the same feed, one card in the centre with its rail beside it and
  // the card's context in a column on the right. The card in view is tracked here: it is marked
  // data-active (globals.css §7 settles it in and dims the next one peeking under it) and its Drop
  // fills the context column. Phones never track: their feed is exactly as it was.
  const desktop = useMedia(DESKTOP);
  const [active, setActive] = useState(0);
  // The context column follows the card only once the scroll has landed (not mid-glide, when the card in
  // the middle is still changing): while the feed moves the column dims, then the landed card's context
  // rises in with it, so the two never show different Drops.
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    const root = scrollerRef.current;
    if (!desktop || !root) return;
    let raf = 0;
    let settle = 0;
    const track = () => {
      raf = 0;
      const cards = Array.from(root.querySelectorAll<HTMLElement>(':scope > [data-testid="feed-card"]'));
      if (cards.length === 0) return;
      const box = root.getBoundingClientRect();
      const mid = box.top + box.height / 2;
      let best = 0;
      let bestDist = Infinity;
      cards.forEach((card, i) => {
        const r = card.getBoundingClientRect();
        const d = Math.abs(r.top + r.height / 2 - mid);
        if (d < bestDist) { best = i; bestDist = d; }
      });
      cards.forEach((card, i) => card.toggleAttribute("data-active", i === best));
      setActive(best);
    };
    // A wheel/key glide announces its target card up front: the card and its context change together.
    let targeted = false;
    const onTarget = (e: Event) => {
      const el = (e as CustomEvent<HTMLElement>).detail;
      const cards = Array.from(root.querySelectorAll<HTMLElement>(':scope > [data-testid="feed-card"]'));
      const i = cards.indexOf(el);
      if (i < 0) return;
      targeted = true;
      cards.forEach((card, j) => card.toggleAttribute("data-active", j === i));
      setActive(i);
      setMoving(false);
    };
    const land = () => { settle = 0; targeted = false; setMoving(false); if (!raf) raf = requestAnimationFrame(track); };
    const onScroll = () => {
      if (!targeted) setMoving(true);
      window.clearTimeout(settle);
      settle = window.setTimeout(land, 140);
    };
    const onResize = () => { if (!raf) raf = requestAnimationFrame(track); };
    onResize();
    root.addEventListener("scroll", onScroll, { passive: true });
    root.addEventListener("scrollend", land);
    root.addEventListener("feed:target", onTarget);
    window.addEventListener("resize", onResize);
    return () => {
      root.removeEventListener("scroll", onScroll);
      root.removeEventListener("scrollend", land);
      root.removeEventListener("feed:target", onTarget);
      window.removeEventListener("resize", onResize);
      window.clearTimeout(settle);
      if (raf) cancelAnimationFrame(raf);
      root.querySelectorAll("[data-active]").forEach((el) => el.removeAttribute("data-active"));
    };
  }, [desktop, items.length]);
  // L likes the card in view (never un-likes), as the double-click does.
  useEffect(() => {
    if (!desktop) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "l" || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target instanceof HTMLElement ? e.target : null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const like = scrollerRef.current?.querySelector<HTMLButtonElement>('[data-active] [data-testid="like-button"][aria-pressed="false"]:not(:disabled)');
      if (!like) return;
      e.preventDefault();
      like.click();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [desktop]);
  // The cards are built once per page of items: the card in view changing (desktop) re-renders the
  // context column, never every card.
  const cards = useMemo(() => items.map((item) => <MemoFeedCard key={item.key} item={item} onComments={openComments} />), [items, openComments]);
  const shown = items[Math.min(active, Math.max(items.length - 1, 0))];
  const upNext = items[Math.min(active, Math.max(items.length - 1, 0)) + 1];
  const goNext = useCallback(() => { if (scrollerRef.current) stepFeed(scrollerRef.current, 1); }, []);

  const onArt = items.length > 0;
  return (
    <div ref={wrapRef} data-testid="feed" data-tracking={desktop && items.length > 0 ? "" : undefined}
      className="relative -mb-4 flex flex-col overflow-hidden lg:grid lg:grid-cols-[minmax(0,1fr)_clamp(320px,24vw,400px)] lg:pr-(--gutter) lg:grid-rows-[minmax(0,1fr)] lg:gap-x-[clamp(24px,3vw,56px)]"
      style={{ height: `calc(100dvh - ${top}px - var(--nav-h) - env(safe-area-inset-bottom))` }}>
      <h1 className="sr-only">Drops: what fans are making now</h1>
      {/* Desktop ambient light: the card in view's own art, blurred far behind the stage (YouTube's ambient mode). */}
      {desktop && shown ? (
        <div key={shown.drop.id} aria-hidden {...artProps(shown.drop)} data-slot="feed-ambient"
          className="art pointer-events-none absolute! inset-[8%_14%] col-start-1 row-start-1 animate-[fade_700ms_var(--ease-drop)_both] rounded-full opacity-35 blur-[80px]" />
      ) : null}
      <FeedTabs tab={tab} onArt={onArt} onChange={setTab} />
      <div ref={scrollerRef} className="min-h-0 flex-1 snap-y snap-mandatory overflow-y-auto overscroll-y-contain [container-type:size] [scrollbar-width:none] lg:col-start-1 lg:row-start-1 lg:flex lg:scroll-py-6 lg:flex-col lg:gap-6 lg:py-6">
        {feed.isPending ? (
          <div role="status" aria-label="Loading" className="flex h-full flex-col gap-4 px-gutter pt-16">
            <Skeleton className="mx-auto h-[232px] w-[232px] rounded-field" />
            <div className="mt-auto flex flex-col gap-3 pb-6">
              <Skeleton className="h-9 w-40 rounded-pill" />
              <Skeleton className="h-16 w-4/5" />
              <Skeleton className="h-[52px] w-36 rounded-pill" />
            </div>
          </div>
        ) : feed.isError && items.length === 0 ? (
          <div className="flex h-full items-center px-gutter pt-12">
            <ErrorState error={feed.error} onRetry={() => void feed.refetch()} className="w-full" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex h-full items-center px-gutter pt-12">
            {tab === "following" ? (
              <EmptyState className="w-full" title={userId ? "Nobody you follow has posted yet" : "Follow artists to fill this tab"}
                body="Find artists, festivals and fans in Discover, then their Drops and entries land here."
                action={<LinkButton href="/discover" variant="secondary" size="sm">Open Discover</LinkButton>} />
            ) : tab === "live" ? (
              <EmptyState className="w-full" title="Nothing is open right now" body={ONE_SENTENCE}
                action={<LinkButton href="/open" variant="secondary" size="sm">Open a Drop</LinkButton>} />
            ) : (
              <EmptyState className="w-full" title="No Drops yet" body={ONE_SENTENCE}
                action={<LinkButton href="/open" variant="secondary" size="sm">Open a Drop</LinkButton>} />
            )}
          </div>
        ) : (
          <>
            {cards}
            <div ref={sentinelRef} aria-hidden className="h-px" />
            {isFetchingNextPage ? (
              <div role="status" aria-label="Loading more" className="flex h-full snap-start flex-col justify-end gap-3 bg-sunken px-gutter pb-6">
                <Skeleton className="h-9 w-40 rounded-pill bg-paper" />
                <Skeleton className="h-16 w-4/5 bg-paper" />
              </div>
            ) : !hasNextPage ? (
              <div className="flex h-[60%] snap-start flex-col items-center justify-center gap-2 px-gutter text-center">
                <p className="font-serif text-heading">You&rsquo;re all caught up</p>
                <p className="text-body text-ink-2">Find more Drops, entries and people in Discover.</p>
                <LinkButton href="/discover" variant="secondary" size="sm" className="mt-2">Open Discover</LinkButton>
              </div>
            ) : null}
          </>
        )}
      </div>
      {desktop && items.length > 0 ? <DeskFeedAside item={shown} next={upNext} onNext={goNext} moving={moving} /> : null}
      {/* First visit: the coach sits under card 1, never over it (QUICK_WINS #3); phones only. */}
      <FirstRunCoach scroller={scrollerRef} />
      {comments ? <CommentsSheet kind={comments.kind} targetId={comments.id} title={comments.title} ownerId={comments.ownerId} authorId={comments.authorId} onClose={closeComments} /> : null}
    </div>
  );
}
