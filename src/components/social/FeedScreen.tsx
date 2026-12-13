"use client";

import clsx from "clsx";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFeedNavigation } from "@/components/shell/useFeedNavigation";
import { DESKTOP, useMedia } from "@/components/shell/useMedia";
import { DeskHome } from "@/components/social/DeskLead";
import { FirstRunCoach } from "@/components/auth/FirstRun";
import { CommentsSheet } from "@/components/social/Comments";
import { FeedCard, type OpenComments } from "@/components/social/FeedCards";
import { ONE_SENTENCE } from "@/drops/clarity";
import { LinkButton } from "@/components/ui/Button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useFeed, type FeedTab } from "@/lib/api/feed";
import { useSession } from "@/lib/auth/session";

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
    <div className="pointer-events-none absolute inset-x-0 top-[60px] z-30 flex h-12 justify-center lg:top-0 lg:h-14 lg:pt-2">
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
  // From 1024 px Home is the desktop programme (DeskLead.tsx); everything below is the phone feed.
  const desktop = useMedia(DESKTOP);
  if (desktop) return <DeskHome tab={tab} />;

  const onArt = items.length > 0;
  return (
    <div ref={wrapRef} data-testid="feed" className="relative -mb-4 flex flex-col overflow-hidden"
      style={{ height: `calc(100dvh - ${top}px - var(--nav-h) - env(safe-area-inset-bottom))` }}>
      <h1 className="sr-only">Drops: what fans are making now</h1>
      <FeedTabs tab={tab} onArt={onArt} onChange={setTab} />
      <div ref={scrollerRef} className="min-h-0 flex-1 snap-y snap-mandatory overflow-y-auto overscroll-y-contain [container-type:size] [scrollbar-width:none] lg:flex lg:scroll-py-6 lg:flex-col lg:gap-6 lg:py-6">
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
            {items.map((item) => <FeedCard key={item.key} item={item} onComments={openComments} />)}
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
      {/* First visit: the coach sits under card 1, never over it (QUICK_WINS #3). */}
      <FirstRunCoach scroller={scrollerRef} />
      {comments ? <CommentsSheet kind={comments.kind} targetId={comments.id} title={comments.title} ownerId={comments.ownerId} authorId={comments.authorId} onClose={closeComments} /> : null}
    </div>
  );
}
