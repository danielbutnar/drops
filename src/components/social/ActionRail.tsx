"use client";

import clsx from "clsx";
import { Droplet, GitFork, Heart, Info, MessageCircle, Share2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatCount } from "@/components/ui/Bits";
import { isEntriesLocked } from "@/drops/clarity";
import { useToast } from "@/components/ui/Toast";
import { useMyVotes, useVote } from "@/lib/api/drops";
import { useSession } from "@/lib/auth/session";
import type { DropWithOwner, EntryWithAuthor, LikeTarget } from "@/lib/types";
import { useNow } from "@/lib/useNow";
import { useLikeState, type LikeState } from "@/components/social/likes";
import { shareLink } from "@/components/social/social-utils";

/**
 * The right-edge action rail of a feed card (DESIGN §8): like, comment, remix, vote, share.
 * 46 px surface discs with the count under each in an art-chip pill; the vote disc is the only
 * filled one. Every control works signed out: the first tap creates the guest.
 */
export function Rail({ children }: { children: ReactNode }) {
  return <div className="pointer-events-auto flex flex-col items-center gap-3 max-lg:[@container(max-height:712px)]:gap-2 lg:[@container(max-height:660px)]:gap-2">{children}</div>;
}

const disc = "glass relative flex h-[46px] w-[46px] items-center justify-center rounded-pill text-ink transition-transform duration-[120ms] ease-drop active:scale-[0.92] hover:bg-raised";

function Count({ children, testId }: { children: ReactNode; testId?: string }) {
  return <span data-testid={testId} className="nums mt-1 rounded-pill max-lg:[@container(max-height:712px)]:mt-0.5 lg:[@container(max-height:660px)]:mt-0.5 bg-art-chip px-2 py-0.5 font-mono text-[12px] font-semibold leading-4 text-cream">{children}</span>;
}

/** One ripple ring out of a disc (like burst, vote pulse). Keyed so each tap replays it. */
/**
 * The vote lands: droplets splash out of the button's drop (QUICK_WINS #2). A one-shot WAAPI
 * animation per vote; nothing under reduced motion (the count still rolls, as a fade).
 */
const SPLASH = [-150, -110, -70, -30, 10, 50, 190, 230];
function DropletSplash() {
  const ref = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    const host = ref.current;
    if (!host || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const ease = "cubic-bezier(0.2, 0.8, 0.2, 1)";
    const animations = [...host.children].map((drop, i) => {
      const angle = (SPLASH[i] * Math.PI) / 180;
      const far = 30 + (i % 3) * 8;
      const x = Math.cos(angle) * far;
      const y = Math.sin(angle) * far;
      return (drop as HTMLElement).animate([
        { transform: "translate(0, 0) scale(0.3)", opacity: 0 },
        { transform: `translate(${x * 0.6}px, ${y * 0.6}px) scale(1)`, opacity: 1, offset: 0.35, easing: ease },
        { transform: `translate(${x}px, ${y + 10}px) scale(0.5)`, opacity: 0 },
      ], { duration: 620, delay: (i % 2) * 40, easing: ease, fill: "forwards" });
    });
    return () => animations.forEach((a) => a.cancel());
  }, []);
  return (
    <span ref={ref} aria-hidden data-testid="vote-splash" className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0">
      {SPLASH.map((deg) => (
        <span key={deg} className="absolute -left-[5px] -top-[6px] text-action opacity-0">
          <Droplet size={10 + (Math.abs(deg) % 3) * 2} fill="currentColor" strokeWidth={1.5} className="drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]" />
        </span>
      ))}
    </span>
  );
}

function Burst({ id, className }: { id: number; className?: string }) {
  if (id === 0) return null;
  return <span key={id} aria-hidden className={clsx("pointer-events-none absolute inset-0 animate-ripple rounded-pill border-2", className)} style={{ animationDelay: "0ms" }} />;
}

export function LikeDisc({ kind, targetId, count, state }: { kind: LikeTarget; targetId: string; count: number; state?: LikeState }) {
  const own = useLikeState(kind, targetId, count);
  const like = state ?? own;
  const [burst, setBurst] = useState(0);
  const liked = like.liked;
  const shown = like.count;

  const onClick = () => {
    if (!liked) {
      setBurst((n) => n + 1);
      navigator.vibrate?.(10);
    }
    like.toggle();
  };

  return (
    <div className="flex flex-col items-center">
      <button type="button" data-testid="like-button" aria-pressed={liked} aria-label={liked ? "Unlike" : "Like"} disabled={like.pending} onClick={onClick} className={disc}>
        <span key={liked ? `on-${burst}` : "off"} className={clsx("flex", liked && "text-ink", liked && burst > 0 && "animate-vote")}>
          <Heart size={22} strokeWidth={1.75} fill={liked ? "currentColor" : "none"} aria-hidden />
        </span>
        <Burst id={liked ? burst : 0} className="border-ink" />
      </button>
      <Count testId="like-count">{formatCount(shown, { compact: true })}</Count>
    </div>
  );
}

export function CommentDisc({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <div className="flex flex-col items-center">
      <button type="button" aria-label="Comments" data-testid="rail-comment" onClick={onOpen} className={disc}>
        <MessageCircle size={22} strokeWidth={1.75} aria-hidden />
      </button>
      <Count>{formatCount(count, { compact: true })}</Count>
    </div>
  );
}

export function RemixDisc({ drop, entry }: { drop: DropWithOwner; entry: EntryWithAuthor | null }) {
  const now = useNow(60_000);
  const open = !!entry && drop.status === "live" && drop.phase === "open" && drop.rules.remix_allowed && !isEntriesLocked(drop.entries_lock_at, now);
  const href = entry ? (open ? `/d/${drop.id}?remix=${entry.id}` : `/e/${entry.id}`) : `/d/${drop.id}`;
  return (
    <div className="flex flex-col items-center">
      <Link href={href} aria-label={open ? "Remix this" : "See the remixes"} data-testid="rail-remix" className={disc}>
        <GitFork size={22} strokeWidth={1.75} aria-hidden />
      </Link>
      <Count>{formatCount(entry?.remixes_count ?? drop.remixes_count, { compact: true })}</Count>
    </div>
  );
}

/**
 * The scarce act. Ink disc with the drop glyph, caption "Vote · 3 left" (`votes-left`), three
 * pips. Pressed = filled glyph + "Voted · 2 left". Own entry: "Yours". No votes left: sunken.
 * Final phase: one vote each on the Drop page.
 */
export function VoteDisc({ drop, entry, onVoted }: { drop: DropWithOwner; entry: EntryWithAuthor | null; onVoted?: (votes: number) => void }) {
  const { userId } = useSession();
  const myVotes = useMyVotes(drop.id);
  const vote = useVote(drop.id);
  const { toast, toastError } = useToast();
  const [pulse, setPulse] = useState(0);
  const per = drop.rules.votes_per_user;

  if (drop.status === "finalists" && drop.phase === "final") {
    return (
      <div className="flex flex-col items-center">
        <Link href={`/d/${drop.id}`} aria-label="Vote in the final" className="flex h-14 w-14 items-center justify-center rounded-pill bg-action text-action-ink">
          <Droplet size={24} strokeWidth={2} aria-hidden />
        </Link>
        <Count>Final on</Count>
      </div>
    );
  }
  if (drop.status !== "live" || drop.phase !== "open" || !entry) return null;

  if (userId && entry.author_id === userId) {
    return (
      <div className="flex flex-col items-center">
        <span className="glass flex h-14 w-14 items-center justify-center rounded-pill text-ink-2">
          <Droplet size={24} strokeWidth={1.75} aria-hidden />
        </span>
        <Count>Yours</Count>
      </div>
    );
  }

  const open = myVotes.data?.open ?? [];
  const voted = open.includes(entry.id);
  const left = Math.max(per - open.length, 0);
  const empty = !voted && left === 0 && userId !== null;

  const onClick = () => {
    if (empty) {
      toast("You've used all your votes in this Drop.");
      return;
    }
    const action = voted ? "unvote" : "vote";
    if (action === "vote") {
      setPulse((n) => n + 1);
      navigator.vibrate?.(10);
    }
    vote.mutate({ entryId: entry.id, action }, {
      onSuccess: (result) => {
        if (result.entry_votes !== null) onVoted?.(result.entry_votes);
        toast(action === "vote" ? `Vote counted. ${result.votes_left} left.` : `Vote taken back. ${result.votes_left} left.`);
      },
      onError: toastError,
    });
  };

  return (
    <div className="flex flex-col items-center">
      <button type="button" data-testid="vote-button" aria-pressed={voted} aria-label={voted ? "Take back your vote" : "Vote for this"} disabled={vote.isPending} onClick={onClick}
        className={clsx("relative flex h-14 w-14 items-center justify-center rounded-pill transition-transform duration-[120ms] ease-drop active:scale-[0.92]",
          empty ? "bg-sunken text-ink-2" : "bg-action text-action-ink")}>
        <span key={pulse} className={clsx("flex", pulse > 0 && "animate-vote")}>
          <Droplet size={24} strokeWidth={voted ? 2 : 1.75} fill={voted ? "currentColor" : "none"} aria-hidden />
        </span>
        <Burst id={voted ? pulse : 0} className="border-action" />
      </button>
      <span data-testid="votes-left" className="nums mt-1 rounded-pill bg-art-chip px-2 py-0.5 text-[12px] font-semibold leading-4 text-cream">
        {voted ? "Voted" : "Vote"} &middot; {left} left
      </span>
      <span aria-hidden className="mt-1 flex gap-1">
        {Array.from({ length: Math.min(per, 6) }, (_, i) => (
          <span key={i} className={clsx("h-1.5 w-1.5 rounded-pill", i < left ? "bg-cream" : "bg-art-chip shadow-[inset_0_0_0_1px_var(--cream)]")} />
        ))}
      </span>
    </div>
  );
}

/**
 * The vote on a Drop card acts on the Drop (UX audit #4): it opens the Drop's leaderboard, where
 * people see every entry before they spend a vote. Hidden once voting is over.
 */
export function LeaderboardDisc({ drop }: { drop: DropWithOwner }) {
  const final = drop.status === "finalists" && drop.phase === "final";
  const open = drop.status === "live" && drop.phase === "open";
  if (!final && !open) return null;
  return (
    <div className="flex flex-col items-center">
      <Link href={`/d/${drop.id}#entries`} aria-label={final ? "Vote in the final" : "See the entries and vote"} data-testid="rail-leaderboard"
        className="flex h-14 w-14 items-center justify-center rounded-pill bg-action text-action-ink transition-transform duration-[120ms] ease-drop active:scale-[0.92]">
        <Droplet size={24} strokeWidth={1.75} aria-hidden />
      </Link>
      <Count>{final ? "Final on" : "Vote"}</Count>
    </div>
  );
}

export function ShareDisc({ path, title, text, dropId, entryId, kind }: { path: string; title: string; text: string; dropId: string; entryId?: string | null; kind?: "entry_clip" | "winner_clip" }) {
  const { userId } = useSession();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const onClick = async () => {
    setBusy(true);
    const outcome = await shareLink({ path, title, text, userId, dropId, entryId, kind });
    setBusy(false);
    if (outcome === "copied") toast("Link copied.");
    if (outcome === "failed") toast("Couldn't share from this browser. Copy the address bar instead.");
  };
  return (
    <div className="flex flex-col items-center">
      <button type="button" aria-label="Share" data-testid="rail-share" disabled={busy} onClick={() => void onClick()} className={disc}>
        <Share2 size={22} strokeWidth={1.75} aria-hidden />
      </button>
      <Count>Share</Count>
    </div>
  );
}

/**
 * What a vote is, said once in plain words (COMPREHENSION #3): "3 votes left on this Drop", and
 * an (i) that opens one sentence about how votes work.
 */
export function VotesLeftHint({ left, per, voted, className }: { left: number; per: number; voted?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className={clsx("flex flex-col gap-1", className)}>
      <span className="flex items-center gap-1">
        <span data-testid="votes-left" className="nums text-[12px] font-semibold leading-4 text-cream">
          {voted ? "Voted · " : ""}{left} {left === 1 ? "vote" : "votes"} left on this Drop
        </span>
        <button type="button" aria-expanded={open} aria-label="How votes work" onClick={() => setOpen((v) => !v)}
          className="pointer-events-auto -my-3 flex h-11 w-9 items-center justify-center text-ink-2">
          <Info size={15} strokeWidth={2} aria-hidden />
        </button>
      </span>
      {open ? (
        <span role="note" className="max-w-[260px] rounded-field bg-art-chip px-2.5 py-1.5 text-[12px] leading-4 text-cream">
          Everyone gets {per} votes per Drop. Give them to the entries you&rsquo;d pick; you can take one back while voting is open. Most votes wins.
        </span>
      ) : null}
    </span>
  );
}

/**
 * The vote as a full button on a fan-entry card: "Vote for it", with the votes left spelled out
 * under it. Same rules as VoteDisc (own entry, none left, the live final on the Drop page).
 */
export function VoteCta({ drop, entry, className, onVoted }: { drop: DropWithOwner; entry: EntryWithAuthor; className?: string; onVoted?: (votes: number) => void }) {
  const { userId } = useSession();
  const myVotes = useMyVotes(drop.id);
  const vote = useVote(drop.id);
  const { toast, toastError } = useToast();
  const [pulse, setPulse] = useState(0);
  const per = drop.rules.votes_per_user;
  const big = "pointer-events-auto flex h-14 w-full items-center justify-center gap-2 rounded-pill font-display text-[22px] uppercase leading-none tracking-[0.04em] transition-transform duration-[120ms] active:scale-[0.98]";

  if (drop.phase === "final" && (drop.status === "finalists" || drop.status === "live")) {
    return <Link href={`/d/${drop.id}`} data-testid="feed-card-open" className={clsx(big, "bg-action text-action-ink", className)}><Droplet size={20} strokeWidth={2} aria-hidden />Vote in the final</Link>;
  }
  if (drop.status !== "live" || drop.phase !== "open") {
    return <Link href={`/e/${entry.id}`} data-testid="feed-card-open" className={clsx(big, "text-cream shadow-[inset_0_0_0_1.5px_var(--cream)]", className)}>See the entry</Link>;
  }
  if (userId && entry.author_id === userId) {
    return <Link href={`/e/${entry.id}`} data-testid="feed-card-open" className={clsx(big, "text-cream shadow-[inset_0_0_0_1.5px_var(--cream)]", className)}>Your entry · see it</Link>;
  }
  const open = myVotes.data?.open ?? [];
  const voted = open.includes(entry.id);
  const left = Math.max(per - open.length, 0);
  const empty = !voted && left === 0 && userId !== null;
  const onClick = () => {
    if (empty) {
      toast("You've used all your votes on this Drop. Take one back to move it.");
      return;
    }
    const action = voted ? "unvote" : "vote";
    if (action === "vote") {
      setPulse((n) => n + 1);
      navigator.vibrate?.(10);
    }
    vote.mutate({ entryId: entry.id, action }, {
      onSuccess: (result) => {
        // The card's count shows the server's real number for this entry, up or down (QUICK_WINS #2).
        if (result.entry_votes !== null) onVoted?.(result.entry_votes);
        toast(action === "vote" ? `Vote counted. ${result.votes_left} left on this Drop.` : `Vote taken back. ${result.votes_left} left on this Drop.`);
      },
      onError: toastError,
    });
  };
  return (
    <span className={clsx("flex flex-col gap-1.5", className)}>
      <button type="button" data-testid="vote-button" aria-pressed={voted} disabled={vote.isPending} onClick={onClick}
        className={clsx(big, "relative", empty ? "bg-sunken text-ink-2" : voted ? "bg-art-chip text-action shadow-[inset_0_0_0_1.5px_var(--action)]" : "bg-action text-action-ink")}>
        <span key={pulse} className={clsx("relative flex", pulse > 0 && "animate-vote")}>
          <Droplet size={20} strokeWidth={2} fill={voted ? "currentColor" : "none"} aria-hidden />
          {pulse > 0 ? <DropletSplash /> : null}
        </span>
        {voted ? "Voted · take it back" : "Vote for it"}
        <Burst id={voted ? pulse : 0} className="border-action" />
      </button>
      <VotesLeftHint left={left} per={per} voted={false} />
    </span>
  );
}

