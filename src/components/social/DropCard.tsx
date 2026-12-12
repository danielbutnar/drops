"use client";

import Link from "next/link";
import { LikeButton } from "@/components/social/LikeButton";
import { Avatar, VerifiedTick, formatCount } from "@/components/ui/Bits";
import { sourceLabel } from "@/components/social/social-utils";
import { buttonClass } from "@/components/ui/Button";
import { Stamp } from "@/components/ui/Stamp";
import { EntryPreview } from "@/drops/components/EntryRender";
import { dropVerb, entryText } from "@/drops/registry";
import type { DropWithOwner, EntryWithAuthor } from "@/lib/types";
import { useNow } from "@/lib/useNow";

function timeLeft(closesAt: string | null, now: number | null): string {
  if (!closesAt) return "Open";
  if (now === null) return "Live";
  const s = Math.floor((new Date(closesAt).getTime() - now) / 1000);
  if (s <= 0) return "Closing";
  if (s >= 86_400) return `${Math.floor(s / 86_400)}d ${Math.floor((s % 86_400) / 3600)}h left`;
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m left`;
  return `${Math.max(1, Math.floor(s / 60))}m left`;
}

/** A Drop (or, once made real, a moment) as a feed card. `data-kind` = drop | moment. */
export function DropCard({ drop }: { drop: DropWithOwner }) {
  const now = useNow(30_000);
  const real = drop.status === "made_real";
  const status = real ? "Made real" : drop.status === "closed" ? "Closed" : drop.status === "finalists" ? (drop.phase === "final" ? "Final vote on now" : "Finalists") : `Live · ${timeLeft(drop.closes_at, now)}`;
  return (
    <article data-testid="feed-card" data-kind={real ? "moment" : "drop"} data-drop-id={drop.id} data-drop-type={drop.type} data-type={drop.type} className="art on-art relative flex min-h-[380px] animate-rise flex-col justify-end rounded-card shadow-1">
      {real ? <span className="absolute right-4 top-4 flex h-[104px] w-[104px] items-center justify-center rounded-pill bg-surface"><Stamp size={96} /></span> : null}
      <div className="scrim-b flex flex-col gap-2 rounded-b-card p-4 pt-16">
        <Link href={`/u/${drop.owner.handle}`} className="flex items-center gap-2">
          <Avatar name={drop.owner.display_name} avatar={drop.owner.avatar} size={36} />
          <span className="truncate text-label">{drop.owner.display_name}</span>
          {drop.owner.verified ? <VerifiedTick className="text-cream" /> : null}
          {drop.owner.demo_note ? <span className="rounded-pill bg-art-chip px-2 py-1 text-micro uppercase">demo concept</span> : null}
        </Link>
        <h2 className="font-serif text-display"><Link href={`/d/${drop.id}`}>{drop.title}</Link></h2>
        <p className="line-clamp-2 text-body">{drop.brief}</p>
        <p className="flex items-center gap-2 text-caption">
          {!real && drop.status === "live" ? <span aria-hidden className="h-2 w-2 animate-live rounded-pill bg-seal" /> : null}
          <span>{status} &middot; {formatCount(drop.participants_count, { compact: true })} {drop.participants_count === 1 ? "fan" : "fans"} in &middot; {sourceLabel(drop)}</span>
        </p>
        {real ? <p className="font-hand text-hand">we did that</p> : null}
        <div className="mt-1 flex items-center justify-between gap-3">
          <Link href={`/d/${drop.id}`} data-testid="feed-card-open" className={buttonClass({ variant: "primary", onArt: true, className: "h-[52px] flex-1" })}>
            {real ? "See the credits" : drop.status === "live" ? dropVerb(drop.type) : "See the Drop"}
          </Link>
          <LikeButton kind="drop" targetId={drop.id} count={drop.likes_count} onArt />
        </div>
      </div>
    </article>
  );
}

/** An entry as a feed card (`data-kind` = entry) or a grid tile. */
export function EntryCard({ entry, drop, compact = false }: { entry: EntryWithAuthor; drop: DropWithOwner; compact?: boolean }) {
  return (
    <article data-testid={compact ? "entry-tile" : "feed-card"} data-kind="entry" data-entry-id={entry.id} className="flex flex-col gap-2">
      <Link href={`/e/${entry.id}`} className="block aspect-[4/5] overflow-hidden rounded-field shadow-1" aria-label={entryText(drop.type, entry.payload)}>
        <EntryPreview drop={drop} entry={entry} author={entry.author} />
      </Link>
      <p className="truncate text-caption text-ink-2">
        @{entry.author.handle} &middot; in <Link href={`/d/${drop.id}`} className="underline">{drop.title}</Link>
      </p>
      {compact ? null : <LikeButton kind="entry" targetId={entry.id} count={entry.likes_count} />}
    </article>
  );
}
