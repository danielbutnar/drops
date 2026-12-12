"use client";

import clsx from "clsx";
import { Droplet, GitFork, Heart, MessageCircle, Share2 } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { formatCount } from "@/components/ui/Bits";
import { useToast } from "@/components/ui/Toast";
import { useMyVotes, useVote } from "@/lib/api/drops";
import { useMyLikes, useToggleLike } from "@/lib/api/social";
import { useSession } from "@/lib/auth/session";
import type { DropWithOwner, EntryWithAuthor, LikeTarget } from "@/lib/types";
import { shareLink } from "@/components/social/social-utils";

/**
 * The right-edge action rail of a feed card (DESIGN §8): like, comment, remix, vote, share.
 * 46 px surface discs with the count under each in an art-chip pill; the vote disc is the only
 * filled one. Every control works signed out: the first tap creates the guest.
 */
export function Rail({ children }: { children: ReactNode }) {
  return <div className="pointer-events-auto flex flex-col items-center gap-3">{children}</div>;
}

const disc = "glass relative flex h-[46px] w-[46px] items-center justify-center rounded-pill text-ink transition-transform duration-[120ms] ease-drop active:scale-[0.92] hover:bg-raised";

function Count({ children, testId }: { children: ReactNode; testId?: string }) {
  return <span data-testid={testId} className="nums mt-1 rounded-pill bg-art-chip px-2 py-0.5 font-mono text-[12px] font-semibold leading-4 text-cream">{children}</span>;
}

/** One ripple ring out of a disc (like burst, vote pulse). Keyed so each tap replays it. */
function Burst({ id, className }: { id: number; className?: string }) {
  if (id === 0) return null;
  return <span key={id} aria-hidden className={clsx("pointer-events-none absolute inset-0 animate-ripple rounded-pill border-2", className)} style={{ animationDelay: "0ms" }} />;
}

export function LikeDisc({ kind, targetId, count }: { kind: LikeTarget; targetId: string; count: number }) {
  const likes = useMyLikes(kind);
  const toggle = useToggleLike(kind);
  const { toastError } = useToast();
  const [override, setOverride] = useState<{ liked: boolean; count: number } | null>(null);
  const [burst, setBurst] = useState(0);
  const liked = override?.liked ?? (likes.data ?? []).includes(targetId);
  const shown = override?.count ?? count;

  const onClick = () => {
    const before = { liked, count: shown };
    setOverride({ liked: !liked, count: Math.max(shown + (liked ? -1 : 1), 0) });
    if (!liked) {
      setBurst((n) => n + 1);
      navigator.vibrate?.(10);
    }
    toggle.mutate(targetId, {
      onSuccess: (result) => setOverride({ liked: result.liked, count: result.likes_count }),
      onError: (error) => { setOverride(before); toastError(error); },
    });
  };

  return (
    <div className="flex flex-col items-center">
      <button type="button" data-testid="like-button" aria-pressed={liked} aria-label={liked ? "Unlike" : "Like"} disabled={toggle.isPending} onClick={onClick} className={disc}>
        <span key={liked ? `on-${burst}` : "off"} className={clsx("flex", liked && "text-heat", liked && burst > 0 && "animate-vote")}>
          <Heart size={22} strokeWidth={1.75} fill={liked ? "currentColor" : "none"} aria-hidden />
        </span>
        <Burst id={liked ? burst : 0} className="border-heat" />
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
  const open = !!entry && drop.status === "live" && drop.phase === "open" && drop.rules.remix_allowed && drop.entries_lock_at === null;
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
        <Link href={`/d/${drop.id}`} aria-label="Vote in the final" className="flex h-14 w-14 items-center justify-center rounded-pill bg-volt text-volt-ink shadow-volt">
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
          empty ? "bg-sunken text-ink-2" : "bg-volt text-volt-ink shadow-volt")}>
        <span key={pulse} className={clsx("flex", pulse > 0 && "animate-vote")}>
          <Droplet size={24} strokeWidth={voted ? 2 : 1.75} fill={voted ? "currentColor" : "none"} aria-hidden />
        </span>
        <Burst id={voted ? pulse : 0} className="border-volt" />
      </button>
      <span data-testid="votes-left" className="nums mt-1 rounded-pill bg-art-chip px-2 py-0.5 text-[12px] font-semibold leading-4 text-cream">
        {voted ? "Voted" : "Vote"} &middot; {left} left
      </span>
      <span aria-hidden className="mt-1 flex gap-1">
        {Array.from({ length: Math.min(per, 6) }, (_, i) => (
          <span key={i} className={clsx("h-1.5 w-1.5 rounded-pill", i < left ? "bg-volt" : "bg-art-chip shadow-[inset_0_0_0_1px_var(--cream)]")} />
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
        className="flex h-14 w-14 items-center justify-center rounded-pill bg-volt text-volt-ink shadow-volt transition-transform duration-[120ms] ease-drop active:scale-[0.92]">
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
