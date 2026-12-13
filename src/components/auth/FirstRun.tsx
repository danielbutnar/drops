"use client";

import clsx from "clsx";
import { Check, Droplet } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { artPhotoProps } from "@/components/social/social-utils";
import { useProfile } from "@/lib/api/social";
import { useDropCredits, useDropEntries, useDrops, useEntry } from "@/lib/api/drops";
import { formatPct } from "@/lib/api/feed";
import { entryText } from "@/drops/registry";
import { DemoTag } from "@/drops/components/Clarity";
import { Avatar, formatCount } from "@/components/ui/Bits";
import type { MadeRealProof } from "@/lib/types";
import { Stamp } from "@/components/ui/Stamp";
import { useSession } from "@/lib/auth/session";
import { DESKTOP, useMedia } from "@/components/shell/useMedia";
import { ONE_SENTENCE } from "@/drops/clarity";

/**
 * First run (PRODUCT_MODEL §4; QUICK_WINS #3, product owner 13 Dec 03:47): a new visitor, signed
 * out, opening the home feed sees content in the first frame. The feed renders at once, and a
 * non-modal coach strip under card 1 says what Drops is and what to do: Got it, the first scroll or
 * a tap on the card dismiss it; "How it works" opens the three swipeable cards (who asks, you create
 * and vote, the winner becomes real and you're credited). Done is stored as drops.firstRun=done.
 * Never for signed-in people, never over a shared link (only on "/").
 * Content is real seed content (Beach, Please!, fans' title entries, and the made-real title
 * „5:04 (Primul tren)” of the fictional Ceață pe Someș: real artists and partners are never shown
 * as made real, DESIGN rule 8; no lyric Drops since 13 Dec).
 */
const KEY = "drops.firstRun";
const listeners = new Set<() => void>();
// Done in this tab even if storage refuses the write; the three cards opened from the coach.
let doneNow = false;
let cardsOpen = false;

function readDone(): string {
  if (doneNow) return "done";
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "done"; // storage blocked: never trap anyone in the intro
  }
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
function markDone() {
  doneNow = true;
  cardsOpen = false;
  try {
    window.localStorage.setItem(KEY, "done");
  } catch {
    // ignore: the in-memory listeners still hide it
  }
  listeners.forEach((listener) => listener());
}

function openCards() {
  cardsOpen = true;
  listeners.forEach((listener) => listener());
}
const readCards = () => cardsOpen;

/** A signed-out first visit to the home feed that hasn't dismissed the coach or the cards yet. */
function useFirstVisit(): { show: boolean; cards: boolean } {
  const session = useSession();
  const pathname = usePathname();
  const stored = useSyncExternalStore(subscribe, readDone, () => "done");
  const cards = useSyncExternalStore(subscribe, readCards, () => false);
  return { show: stored !== "done" && pathname === "/" && session.status === "signed_out", cards };
}

/**
 * Mounted once for the whole app. The three cards as a portal to <body>, above the header, the
 * bottom nav and sheets (the shell's stacking contexts can never paint over it): on phones when
 * asked for from the coach; from 1024 px, where Home is the programme rather than a swipe feed,
 * as before (a floating strip there would sit on the lead Drop's buttons). On phones the feed
 * lays the coach out itself (FirstRunCoach) so it never covers a card. Client only: the server
 * snapshot is "done".
 */
export function FirstRun() {
  const { show, cards } = useFirstVisit();
  const desktop = useMedia(DESKTOP);
  if (!show || !(cards || desktop)) return null;
  return createPortal(<Cards onDone={markDone} />, document.body);
}

/** The phone feed's coach, laid out under card 1 (the feed's scroller shrinks to make room). */
export function FirstRunCoach({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const { show, cards } = useFirstVisit();
  const desktop = useMedia(DESKTOP);
  if (!show || cards || desktop) return null;
  return <Coach scroller={scroller} />;
}

/**
 * The coach: one sentence on what Drops is, how to move, and two buttons. Not a dialog: the feed
 * behind it is live from the first frame. Dismissed by Got it, by the first scroll of the feed or
 * by a tap on the card.
 */
function Coach({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  useEffect(() => {
    const feed = scroller.current;
    if (!feed) return;
    const from = feed.scrollTop;
    const onScroll = () => { if (Math.abs(feed.scrollTop - from) > 24) markDone(); };
    const onTap = (e: PointerEvent) => { if (e.isPrimary) markDone(); };
    feed.addEventListener("scroll", onScroll, { passive: true });
    feed.addEventListener("pointerup", onTap);
    return () => {
      feed.removeEventListener("scroll", onScroll);
      feed.removeEventListener("pointerup", onTap);
    };
  }, [scroller]);
  return (
    <section aria-label="New to Drops" data-testid="first-run" data-variant="coach"
      className="relative z-[1] shrink-0 rounded-t-card bg-surface px-gutter pb-3 pt-3 shadow-[inset_0_0_0_1px_var(--line)] [@media(max-height:500px)]:hidden">
      <div className="min-w-0">
        <p className="flex items-start gap-2 text-caption text-ink">
          <Droplet size={16} strokeWidth={2} fill="currentColor" aria-hidden className="mt-0.5 shrink-0 text-action" />
          <span>{ONE_SENTENCE}</span>
        </p>
        <p className="mt-1 pl-6 text-micro text-ink-2">Swipe up for the next Drop · double-tap to like</p>
      </div>
      <div className="mt-2 flex gap-2 pl-6">
        <button type="button" onClick={openCards} data-testid="first-run-how"
          className="flex h-11 items-center rounded-pill px-4 text-label text-ink shadow-[inset_0_0_0_1.5px_var(--line-2)] hover:bg-raised">How it works</button>
        <button type="button" onClick={markDone} data-testid="first-run-skip"
          className="flex h-11 items-center rounded-pill bg-action px-5 text-label font-bold text-action-ink">Got it</button>
      </div>
    </section>
  );
}

/** While the intro shows, everything else on the page is inert and hidden from assistive tech. */
function useInertBackground(dialog: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const own = dialog.current;
    if (!own) return;
    const others = [...document.body.children].filter((el): el is HTMLElement => el instanceof HTMLElement && el !== own && !el.contains(own) && !el.inert);
    for (const el of others) {
      el.inert = true;
      el.setAttribute("aria-hidden", "true");
    }
    return () => {
      for (const el of others) {
        el.inert = false;
        el.removeAttribute("aria-hidden");
      }
    };
  }, [dialog]);
}

/**
 * The card art is drawn at 350×400 and scaled to fit the space left after the words and the
 * buttons: on short phones the art shrinks first, never the controls.
 */
function FitArt({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const outer = box.current;
    const inner = art.current;
    if (!outer || !inner) return;
    const fit = () => {
      const { width, height } = outer.getBoundingClientRect();
      const scale = Math.max(0.1, Math.min(1, width / 350, height / 400));
      inner.style.transform = `translateX(-50%) scale(${scale})`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(outer);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={box} className="relative min-h-[132px] w-full shrink basis-[min(400px,calc(100cqw*8/7))] overflow-hidden lg:h-[400px]">
      <div ref={art} className="absolute left-1/2 top-0 h-[400px] w-[350px] origin-top overflow-hidden rounded-[28px]">{children}</div>
    </div>
  );
}

function Cards({ onDone }: { onDone: () => void }) {
  const data = useFirstRunData();
  const router = useRouter();
  // Start: straight to the card-2 Drop's leaderboard, so the first vote is one tap away.
  const start = () => {
    onDone();
    if (data.vote) router.push(`/d/${data.vote.id}#entries`);
  };
  const dialog = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  useInertBackground(dialog);
  const [index, setIndex] = useState(0);
  const go = (to: number) => {
    const el = track.current;
    if (!el) return;
    el.scrollTo({ left: to * el.clientWidth, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const slides: { title: string; body: string; visual: ReactNode }[] = [
    {
      title: "Artists & brands ask",
      body: "A Drop is a challenge from someone you follow: a title, a pick, a lineup, a design, a tee or a video.",
      visual: <AskVisual data={data} />,
    },
    {
      title: "You create and vote",
      body: `Answer with your own entry, remix someone else's, and spend ${data.vote ? `your ${data.vote.rules.votes_per_user} votes` : "your votes"} on the ones you love.`,
      visual: <VoteVisual data={data} />,
    },
    {
      title: "The winner becomes real, and you're credited",
      body: "The artist or brand makes it real. Everyone in the chain is named, with their share.",
      visual: <RealVisual data={data} />,
    },
  ];
  const last = index === slides.length - 1;

  return (
    <div ref={dialog} role="dialog" aria-modal="true" aria-label="How Drops works" data-testid="first-run"
      className="fixed inset-0 z-[65] flex justify-center bg-paper lg:items-center lg:bg-dim lg:p-6">
      {/* From 1024 px: a centred two-column modal (art left, words right), never the phone column. */}
      <div className="flex h-full w-full max-w-app flex-col pb-[calc(env(safe-area-inset-bottom)+20px)] pt-[env(safe-area-inset-top)] lg:h-[min(600px,100%)] lg:max-w-[960px] lg:overflow-hidden lg:rounded-sheet lg:bg-paper lg:pb-6 lg:shadow-2">
        <div className="flex h-14 shrink-0 items-center justify-end px-gutter">
          <button type="button" onClick={onDone} data-testid="first-run-skip" className="-mr-2 flex h-11 items-center px-2 text-[14px] font-semibold text-ink-2">Skip</button>
        </div>
        <div ref={track} onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
          className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {slides.map((slide, i) => (
            <section key={slide.title} aria-roledescription="slide" aria-label={`${i + 1} of ${slides.length}`} data-testid="first-run-card"
              className="@container flex w-full shrink-0 snap-center flex-col overflow-y-auto px-gutter motion-reduce:transition-opacity lg:grid lg:grid-cols-2 lg:items-center lg:gap-10 lg:overflow-hidden lg:px-10">
              <FitArt>{slide.visual}</FitArt>
              <div className="flex shrink-0 flex-col">
                <p className="mt-6 shrink-0 text-micro text-ink-2 lg:mt-0">{i + 1} OF {slides.length}</p>
                <h2 className="mt-2 shrink-0 font-display text-display uppercase [text-wrap:balance]">{slide.title}</h2>
                <p className="mt-3 shrink-0 text-body text-ink-2">{slide.body}</p>
              </div>
            </section>
          ))}
        </div>
        <div className="flex shrink-0 items-center justify-between px-gutter pt-4 lg:px-10">
          <div className="flex items-center gap-1.5" aria-hidden>
            {slides.map((slide, i) => (
              <span key={slide.title} className={clsx("h-2 rounded-pill transition-all duration-[240ms]", i === index ? "w-[22px] bg-ink" : "w-2 bg-line-2")} />
            ))}
          </div>
          {last ? (
            <button type="button" onClick={start} data-testid="first-run-start"
              className="flex h-14 items-center rounded-pill bg-action px-8 font-display text-title uppercase text-action-ink">Start</button>
          ) : (
            <button type="button" onClick={() => go(index + 1)} data-testid="first-run-next"
              className="flex h-14 items-center rounded-pill px-7 font-display text-title uppercase text-ink shadow-[inset_0_0_0_2px_var(--ink)]">Next</button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * What the three cards show, read from the database (Daniel 13 Dec 00:28: no number that the data
 * does not back). Card 1: the busiest open 3D-design Drop (a tee, a hoodie, a sign) of an artist or
 * brand, with its owner's face (Beach, Please!'s open Drop when none is open). Card 2: the top
 * three entries of the busiest open title Drop, with their vote counts; Start opens its
 * leaderboard. Card 3: Zefira's made-real sign, its credit chain and its demo disclaimer.
 */
function useFirstRunData() {
  const live = useDrops("live", { limit: 30 }).data ?? [];
  const zefira = useProfile("zefira").data;
  const ask = live.find((d) => d.status === "live" && (d.type === "merch" || d.type === "design") && d.owner.kind !== "fan")
    ?? live.find((d) => d.status === "live" && d.owner.handle === "beachplease") ?? null;
  const vote = live.filter((d) => d.type === "song_title" && d.status === "live" && d.entries_count >= 3)
    .sort((a, b) => b.participants_count - a.participants_count)[0] ?? null;
  const entries = (useDropEntries(vote?.id ?? "", "top").data ?? []).slice(0, 3);
  const real = (useDrops("made_real", { ownerId: zefira?.id, limit: 1, enabled: !!zefira }).data ?? []).find((d) => d.owner.handle === "zefira") ?? null;
  const credits = useDropCredits(real?.id ?? "", !!real).data ?? [];
  const winner = useEntry(real?.winner_entry_id ?? "").data ?? null;
  return { ask, vote, entries, real, credits, winner };
}
type FirstRunData = ReturnType<typeof useFirstRunData>;

/** Card 1: the owner row and the ask, as on a Drop card. */
function AskVisual({ data }: { data: FirstRunData }) {
  // The real account: its logo is its photo, drawn large in the art (never a bare gradient).
  const { ask } = data;
  const owner = ask?.owner ?? null;
  return (
    <div data-type={ask?.type ?? "merch"} data-owner={owner?.handle} {...artPhotoProps(owner ?? undefined)} className="art relative flex h-full flex-col justify-end p-5">
      {ask && owner ? (
        <div className="rounded-[20px] bg-art-chip p-4 backdrop-blur-sm">
          <div className="flex items-center gap-2.5">
            <Avatar name={owner.display_name} avatar={owner.avatar} kind={owner.kind} size={40} />
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-1.5 font-display text-heading uppercase text-cream">{owner.display_name}{owner.demo_note ? <DemoTag className="border-cream/70 text-cream" /> : null}</p>
              <p className="text-caption text-cream/80">asks:</p>
            </div>
          </div>
          <p className="mt-3 font-display text-display-m uppercase leading-[0.95] text-cream">{ask.title}</p>
        </div>
      ) : null}
    </div>
  );
}

/** Card 2: the top entries of an open title Drop, each with its real votes and an empty vote disc. */
function VoteVisual({ data }: { data: FirstRunData }) {
  const { vote, entries } = data;
  return (
    <div data-type="song_title" className="art flex h-full flex-col justify-center gap-2.5 p-5">
      {vote ? (
        <p className="flex flex-wrap items-center gap-1.5 text-caption text-cream/85">
          <Avatar name={vote.owner.display_name} avatar={vote.owner.avatar} kind={vote.owner.kind} size={18} />
          {vote.owner.display_name}: {vote.title}
          {vote.owner.demo_note ? <DemoTag className="border-cream/70 text-cream" /> : null}
        </p>
      ) : null}
      {entries.map((entry) => (
        <div key={entry.id} className="flex items-center gap-3 rounded-[16px] bg-art-chip p-3">
          <Avatar name={entry.author.display_name} avatar={entry.author.avatar} size={36} />
          <div className="min-w-0 flex-1">
            <p className="font-display text-[17px] font-black uppercase leading-[1] text-cream [overflow-wrap:anywhere]">{entryText(vote?.type ?? "song_title", entry.payload)}</p>
            <p className="mt-0.5 text-[11px] text-cream/75">@{entry.author.handle} · {formatCount(entry.votes_count)} {entry.votes_count === 1 ? "vote" : "votes"}</p>
          </div>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill text-cream shadow-[inset_0_0_0_1.5px_var(--line-2)]" aria-label="Vote"><Droplet size={18} strokeWidth={2} /></span>
        </div>
      ))}
      {vote ? (
        <p className="self-end rounded-pill bg-art-chip px-3 py-1.5 text-micro text-cream"><Droplet size={12} className="mr-1 inline" aria-hidden />{vote.rules.votes_per_user} votes each</p>
      ) : null}
    </div>
  );
}

/** Card 3: the made-real proof (Zefira, fictional), its whole credit chain with shares, its disclaimer. */
function RealVisual({ data }: { data: FirstRunData }) {
  const { real, credits, winner } = data;
  const owner = real?.owner;
  const proof = real?.made_real as (MadeRealProof & { real_view?: string; demo_disclaimer?: string }) | null | undefined;
  const name = winner && real ? entryText(real.type, winner.payload) : null;
  return (
    <div data-type={real?.type ?? "design"} {...artPhotoProps(owner)} className="art relative flex h-full flex-col justify-end p-5">
      <Stamp size={72} className="absolute right-4 top-4 text-win" />
      {real && owner ? (
        <div className="rounded-[20px] bg-art-chip p-4">
          <p className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-pill bg-win px-2.5 py-1 text-micro text-win-ink"><Check size={12} strokeWidth={3} aria-hidden />Made real</span>
            {proof?.demo_disclaimer ? <span data-testid="first-run-demo-scenario" className="rounded-pill px-2 py-0.5 text-micro text-cream shadow-[inset_0_0_0_1px_rgba(255,255,255,.5)]">Demo scenario</span> : null}
          </p>
          {name ? <p className="mt-2 font-display text-display-m uppercase leading-[0.95] text-cream [overflow-wrap:anywhere]">{name}</p> : null}
          <p className="mt-1 flex items-center gap-1.5 text-caption text-cream/80"><Avatar name={owner.display_name} avatar={owner.avatar} kind={owner.kind} size={18} />{proof?.real_view ?? "Made real"} · {owner.display_name}</p>
          <ol className="mt-3 flex items-start gap-1.5" aria-label="Credit chain">
            {credits.map((c) => (
              <li key={c.user.id} className="flex min-w-0 flex-1 flex-col items-center gap-0.5 text-center">
                <Avatar name={c.user.display_name} avatar={c.user.avatar} size={c.role === "winner" ? 34 : 28} />
                <span className="nums font-mono text-[11px] leading-4 text-cream">{formatPct(Number(c.share_pct))}</span>
                <span className="w-full truncate text-[10px] leading-3 text-cream/70">@{c.user.handle}</span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-caption text-cream/85"><span className="font-hand text-[20px] text-cream">we did that</span> · {formatCount(real.participants_count)} fans shaped it</p>
          {proof?.demo_disclaimer ? <p className="mt-1 text-[11px] leading-[14px] text-cream/70">{proof.demo_disclaimer}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
