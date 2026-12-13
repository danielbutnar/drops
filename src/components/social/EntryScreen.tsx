"use client";

import clsx from "clsx";
import { ArrowLeft, Droplet, GitFork, Share2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ClipButton } from "@/clip/ClipButton";
import { Comments } from "@/components/social/Comments";
import { EntryMenu } from "@/components/social/ContentMenu";
import { LikeButton } from "@/components/social/LikeButton";
import { useDoubleTap, useHeartBursts, useLikeState } from "@/components/social/likes";
import { RemixTree } from "@/components/social/RemixTree";
import { artProps, demoScenario, isDemoConcept, isDemoData, langOf, shareLink } from "@/components/social/social-utils";
import { Avatar, Chip, SourceBadge, VerifiedTick, formatCount, timeAgo } from "@/components/ui/Bits";
import { Button, LinkButton } from "@/components/ui/Button";
import { Stamp } from "@/components/ui/Stamp";
import { EmptyState, ErrorState, ScreenSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { EntryFull } from "@/drops/components/EntryRender";
import { isEntriesLocked } from "@/drops/clarity";
import { entryText } from "@/drops/registry";
import { useDrop, useDropCredits, useEntry, useEntryChain, useMyVotes, useVote } from "@/lib/api/drops";
import { creditSplit, formatPct } from "@/lib/api/feed";
import { rememberArrival } from "@/lib/auth/actions";
import { useSession } from "@/lib/auth/session";
import type { DropWithOwner, EntryWithAuthor } from "@/lib/types";
import { useNow } from "@/lib/useNow";
import { goBack } from "@/components/auth/back";

/** The vote control on paper: ink disc, "Vote · 3 left" (`votes-left`), the entry's count. */
function EntryVote({ drop, entry }: { drop: DropWithOwner; entry: EntryWithAuthor }) {
  const { userId } = useSession();
  const myVotes = useMyVotes(drop.id);
  const vote = useVote(drop.id);
  const { toast, toastError } = useToast();
  const [count, setCount] = useState<number | null>(null);
  const [pulse, setPulse] = useState(0);
  const per = drop.rules.votes_per_user;
  const shown = count ?? entry.votes_count;

  const number = (
    <span className="flex flex-col">
      <span data-testid="vote-count" className="nums font-serif text-numeral">{formatCount(shown)}</span>
      <span className="text-micro uppercase text-ink-2">{shown === 1 ? "vote" : "votes"}</span>
    </span>
  );

  if (drop.status === "finalists" && drop.phase === "final") {
    return (
      <div className="flex items-center gap-3">
        {number}
        <LinkButton href={`/d/${drop.id}`} variant="secondary" size="sm" icon={<Droplet size={16} aria-hidden />}>Vote in the final</LinkButton>
      </div>
    );
  }
  if (drop.status !== "live" || drop.phase !== "open") {
    return <div className="flex items-center gap-3">{number}<Chip>Voting closed</Chip></div>;
  }
  if (userId && entry.author_id === userId) {
    return <div className="flex items-center gap-3">{number}<Chip>Yours &middot; others vote on it</Chip></div>;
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
        if (result.entry_votes !== null) setCount(result.entry_votes);
        toast(action === "vote" ? `Vote counted. ${result.votes_left} left.` : `Vote taken back. ${result.votes_left} left.`);
      },
      onError: toastError,
    });
  };

  return (
    <div className="flex items-center gap-3">
      <button type="button" data-testid="vote-button" aria-pressed={voted} aria-label={voted ? "Take back your vote" : "Vote for this"} disabled={vote.isPending} onClick={onClick}
        className={clsx("relative flex h-14 w-14 shrink-0 items-center justify-center rounded-pill transition-transform duration-[120ms] ease-drop active:scale-[0.92]",
          voted ? "bg-action text-action-ink" : empty ? "bg-sunken text-ink-2" : "text-ink shadow-[inset_0_0_0_1.5px_var(--line-2)]")}>
        <span key={pulse} className={clsx("flex", pulse > 0 && "animate-vote")}>
          <Droplet size={24} strokeWidth={voted ? 2 : 1.75} fill={voted ? "currentColor" : "none"} aria-hidden />
        </span>
        {voted && pulse > 0 ? <span key={`r${pulse}`} aria-hidden className="pointer-events-none absolute inset-0 animate-ripple rounded-pill border-2 border-action" style={{ animationDelay: "0ms" }} /> : null}
      </button>
      <span className="flex flex-col">
        <span className="text-label">{voted ? "Voted" : "Vote"}</span>
        <span data-testid="votes-left" className="nums text-caption text-ink-2">{voted ? "Voted" : "Vote"} &middot; {left} left</span>
      </span>
      <span aria-hidden className="mx-1 h-8 w-px bg-line" />
      {number}
    </div>
  );
}

/** Ancestors, root first, joined by a line; each with its share of the credit. */
function CreditChain({ drop, entry, ancestors }: { drop: DropWithOwner; entry: EntryWithAuthor; ancestors: EntryWithAuthor[] }) {
  const credits = useDropCredits(drop.id, drop.status === "made_real");
  const nodes = [...ancestors, entry];
  const split = creditSplit(nodes.length);
  const actual = new Map((credits.data ?? []).map((c) => [c.entry_id, Number(c.share_pct)]));
  const isCredited = nodes.some((n) => actual.has(n.id));
  return (
    <section aria-label="Credit chain" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-serif text-title">Credit chain</h2>
        <span className="text-caption text-ink-2">{isCredited ? "Credited" : nodes.length > 1 ? "If this one wins" : "Original entry"}</span>
      </div>
      <ol data-testid="remix-chain" className="relative flex flex-col gap-2 rounded-card bg-surface p-4 shadow-1">
        {nodes.length > 1 ? <span aria-hidden className="absolute bottom-9 left-[35px] top-9 w-[1.5px] bg-ink-3" /> : null}
        {nodes.map((node, i) => {
          const self = node.id === entry.id;
          const share = isCredited ? actual.get(node.id) ?? null : split[i] ?? null;
          const role = drop.winner_entry_id === node.id ? "Winner" : i === 0 ? "Original" : self ? "This remix" : `Remix · gen ${node.generation}`;
          const body = (
            <>
              <Avatar name={node.author.display_name} avatar={node.author.avatar} size={36} className="relative" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-label">@{node.author.handle}</span>
                  <span className="shrink-0 rounded-pill px-2 py-0.5 text-micro uppercase shadow-[inset_0_0_0_1.5px_var(--line)]">{role}</span>
                </span>
                <span className="block truncate font-serif text-[1rem] leading-6">{entryText(drop.type, node.payload)}</span>
              </span>
              {share !== null ? <span className="nums shrink-0 font-serif text-[19px] font-semibold">{formatPct(share)}</span> : null}
              {drop.status === "made_real" && drop.winner_entry_id === node.id ? <Stamp size={32} /> : null}
            </>
          );
          return (
            <li key={node.id}>
              {self ? (
                <div className="flex min-h-14 items-center gap-3 rounded-field bg-sunken px-2 py-2">{body}</div>
              ) : (
                <Link href={`/e/${node.id}`} data-testid="remix-chain-link" className="flex min-h-14 items-center gap-3 rounded-field px-2 py-2 active:bg-sunken">{body}</Link>
              )}
            </li>
          );
        })}
      </ol>
      <p className="text-caption text-ink-2">
        {nodes.length >= 3 ? "Winner 50%, original 25%, the rest shared by everyone in between." : nodes.length === 2 ? "Two generations split the credit 50/50." : "A remix of this keeps this author in the credits."}
        {" "}Credit and shared rewards only; not a songwriting share.
      </p>
    </section>
  );
}

/** The entry page: full render, votes, credit chain, the remix tree, comments, share. */
export function EntryScreen({ entryId }: { entryId: string }) {
  const router = useRouter();
  const now = useNow(60_000);
  const { userId } = useSession();
  const { toast } = useToast();
  const entryQuery = useEntry(entryId);
  const entry = entryQuery.data;
  const dropQuery = useDrop(entry?.drop_id ?? "");
  const chain = useEntryChain(entry);
  const like = useLikeState("entry", entryId, entry?.likes_count ?? 0);
  const bursts = useHeartBursts();
  const onRenderClick = useDoubleTap((x, y) => {
    if (like.signedIn) bursts.add(x, y);
    if (!like.liked) navigator.vibrate?.(10);
    like.like();
  });

  useEffect(() => {
    rememberArrival(`entry:${entryId}`);
    try {
      // Votes cast after arriving on a shared entry are attributed to it (votes.ref_entry_id).
      if (!window.sessionStorage.getItem("drops.ref_entry")) window.sessionStorage.setItem("drops.ref_entry", entryId);
    } catch {
      // Attribution is best effort.
    }
  }, [entryId]);

  if (entryQuery.isLoading || (entry && dropQuery.isLoading)) return <ScreenSkeleton />;
  if (entryQuery.isError) return <div className="px-gutter py-6"><ErrorState error={entryQuery.error} onRetry={() => void entryQuery.refetch()} /></div>;
  const drop = dropQuery.data;
  if (!entry || !drop) {
    return (
      <div className="px-gutter py-6">
        <EmptyState title="This entry isn't here" body="It may have been removed, or the link is incomplete." action={<LinkButton href="/" variant="secondary" size="sm">See live Drops</LinkButton>} />
      </div>
    );
  }

  if (entry.status === "hidden") {
    return (
      <div className="px-gutter py-6">
        <EmptyState testId="entry-removed" title="This entry was removed" body={entry.author_id === userId ? "You deleted it, or the Drop's owner hid it. It no longer counts in the Drop." : "Its author or the Drop's owner took it down."}
          action={<LinkButton href={`/d/${drop.id}`} variant="secondary" size="sm">Back to the Drop</LinkButton>} />
      </div>
    );
  }

  const title = entryText(drop.type, entry.payload);
  const canRemix = drop.status === "live" && drop.phase === "open" && drop.rules.remix_allowed && !isEntriesLocked(drop.entries_lock_at, now);
  const isWinner = drop.winner_entry_id === entry.id && (drop.status === "closed" || drop.status === "made_real");
  const madeReal = isWinner && drop.status === "made_real";

  const onShare = async () => {
    const outcome = await shareLink({
      path: `/e/${entry.id}`, title: drop.title, text: `${title} · in "${drop.title}" on Drops`,
      userId, dropId: drop.id, entryId: entry.id, kind: madeReal ? "winner_clip" : "entry_clip",
    });
    if (outcome === "copied") toast("Link copied.");
    if (outcome === "failed") toast("Couldn't share from this browser. Copy the address bar instead.");
  };

  return (
    <article className="flex flex-col gap-5 pb-8" data-testid="entry-page" data-entry-id={entry.id}>
      <div {...artProps(drop)} className="art on-art relative -mb-2 flex flex-col gap-4 px-gutter pb-6 pt-3">
        {/* relative z-10: the row paints above the owner's name drawn big behind it (decoration). */}
        <div className="relative z-10 flex items-center justify-between gap-3">
          <button type="button" onClick={() => goBack(router, `/d/${entry.drop_id}`)} aria-label="Back" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pill bg-surface text-ink shadow-1">
            <ArrowLeft size={22} strokeWidth={1.75} aria-hidden />
          </button>
          <Link href={`/d/${drop.id}`} className="min-w-0 rounded-[18px] bg-art-chip px-3 py-1.5 text-chip [overflow-wrap:anywhere]">in {drop.title}</Link>
          {/* Made real: the stamp gets its own place in the row, never over the render's labels. */}
          {madeReal ? <span className="ml-auto flex h-14 w-14 shrink-0 items-center justify-center rounded-pill bg-surface shadow-1"><Stamp size={48} /></span> : null}
        </div>
        <span aria-hidden className="pointer-events-none absolute -right-6 top-10 -z-0 select-none whitespace-nowrap font-poster text-[96px] uppercase leading-none opacity-[0.16]">{drop.owner.display_name}</span>
        {/* a design entry is a live 3D object: on a laptop it gets room to turn (>= 480 px at 1440, Q35) */}
        <div className={clsx("relative z-10 mx-auto w-full max-w-[340px] touch-manipulation", drop.type === "design" && "lg:max-w-[500px]")} onClick={onRenderClick} data-testid="entry-render">
          <EntryFull drop={drop} entry={entry} author={entry.author} />
          {bursts.layer}
        </div>
      </div>

      <header className="flex flex-col gap-3 px-gutter">
        <div className="flex items-center gap-2">
          <Link href={`/u/${entry.author.handle}`} className="flex min-w-0 flex-1 items-center gap-3">
            <Avatar name={entry.author.display_name} avatar={entry.author.avatar} size={40} />
            <span className="min-w-0">
              <span className="flex items-center gap-1 text-label"><span className="truncate">{entry.author.display_name}</span>{entry.author.verified ? <VerifiedTick /> : null}</span>
              <span className="block truncate text-caption text-ink-2">@{entry.author.handle}{now ? ` · ${timeAgo(entry.created_at, now)}` : ""}</span>
            </span>
          </Link>
          <EntryMenu drop={drop} entry={entry} />
        </div>
        <h1 data-testid="entry-title" lang={langOf(title, drop.config.language ?? entry.payload.lang)} className="font-serif text-display">{title}</h1>
        <div className="flex flex-wrap gap-2">
          {isWinner ? <Chip tone="outline" className="uppercase">Winner</Chip> : null}
          {entry.generation > 0 ? <Chip>Remix &middot; gen {entry.generation}</Chip> : <Chip>Original</Chip>}
          {entry.ai_assisted ? <Chip>AI-assisted</Chip> : null}
          {isDemoConcept(drop.owner) ? <Chip>demo concept</Chip> : null}
          <SourceBadge live={!isDemoData(drop)} />
        </div>
        {entry.status === "pending" ? (
          <p role="status" data-testid="entry-held" className="rounded-card bg-sunken p-4 text-body text-ink-2">
            {(entry.moderation as { held_by?: string } | null)?.held_by === "owner_review"
              ? `Waiting for @${drop.owner.handle}'s review. Only you can see it until then.`
              : "Held for a quick check. Only you can see it for now; it joins the Drop once someone clears it."}
          </p>
        ) : null}
        {entry.caption ? <p lang={langOf(entry.caption)} className="text-quote font-serif">&ldquo;{entry.caption}&rdquo;</p> : null}
        {madeReal ? (
          <div className="flex items-center gap-3 rounded-card bg-seal-soft p-4">
            <Stamp size={40} />
            <span className="min-w-0">
              <span className="block font-serif text-heading">{drop.made_real?.text ?? "It's real now."}</span>
              <span className="font-hand text-hand text-seal">we did that</span>
              <span className="ml-2 text-chip">{formatCount(drop.participants_count)} fans</span>
              {demoScenario(drop) ? <span data-testid="demo-scenario" className="mt-1 block text-caption text-ink-2">{demoScenario(drop)}</span> : null}
            </span>
          </div>
        ) : null}
      </header>

      <section aria-label="Vote and actions" className="flex flex-col gap-4 px-gutter">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-surface p-4 shadow-1">
          <EntryVote drop={drop} entry={entry} />
          <LikeButton kind="entry" targetId={entry.id} count={entry.likes_count} state={like} />
        </div>
        <div className="flex gap-2">
          {canRemix ? (
            <LinkButton href={`/d/${drop.id}?remix=${entry.id}`} className="flex-1" icon={<GitFork size={18} aria-hidden />} data-testid="remix-button">Remix</LinkButton>
          ) : (
            <Button className="flex-1" disabled icon={<GitFork size={18} aria-hidden />} data-testid="remix-button">Remix closed</Button>
          )}
          <Button variant="secondary" onClick={() => void onShare()} icon={<Share2 size={18} aria-hidden />} data-testid="share-button">Share</Button>
        </div>
        <ClipButton entryId={entry.id} block size="lg" winner={drop.winner_entry_id === entry.id && (drop.status === "closed" || drop.status === "made_real")} />
      </section>

      <div className="px-gutter">
        <CreditChain drop={drop} entry={entry} ancestors={chain.data ?? []} />
      </div>

      <div className="px-gutter">
        <RemixTree drop={drop} entry={entry} canRemix={canRemix} />
      </div>

      <section id="comments" aria-label="Comments" className="flex flex-col gap-3 px-gutter">
        <h2 className="font-serif text-title">Comments <span className="nums text-ink-2">{entry.comments_count > 0 ? formatCount(entry.comments_count) : ""}</span></h2>
        <Comments kind="entry" targetId={entry.id} ownerId={drop.owner_id} authorId={entry.author_id} />
      </section>
    </article>
  );
}
