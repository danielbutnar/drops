"use client";

/**
 * Desktop For you (Daniel 13 Dec 03:00, "bring the desktop home to the level of the phone"): the
 * feed runs as on the phone, one card at a time in the centre with its action rail beside it, and
 * this column on the right carries the card's context in full: who asks, the ask, the brief, the
 * deal with its promise, the status with the time left, then what comes next. It follows the
 * card in view (FeedScreen passes it) and rises in with the card. Phones never mount it.
 */
import clsx from "clsx";
import { ArrowDown } from "lucide-react";
import Link from "next/link";
import { artProps, isDemoConcept } from "@/components/social/social-utils";
import { dropStatus } from "@/drops/clarity";
import { Deal, FansIn, OwnerRow, StatusChip } from "@/drops/components/Clarity";
import { Countdown } from "@/drops/components/Countdown";
import type { FeedItem } from "@/lib/api/feed";
import { useNow } from "@/lib/useNow";

const KIND_LABEL: Record<FeedItem["kind"], string> = {
  drop: "About this Drop",
  moment: "Made real",
  entry: "An entry to this Drop",
  chain: "A remix chain on this Drop",
};

function Key({ children }: { children: string }) {
  return (
    <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-[6px] px-1.5 font-mono text-[0.75rem] font-bold text-ink-2 shadow-[inset_0_0_0_1px_var(--line-2)]">
      {children}
    </kbd>
  );
}

export function DeskFeedAside({ item, next, onNext, moving = false }: { item: FeedItem | undefined; next: FeedItem | undefined; onNext: () => void; moving?: boolean }) {
  const now = useNow(30_000);
  if (!item) return <aside aria-hidden className="hidden lg:block" />;
  const { drop } = item;
  const lead = item.kind === "drop" || item.kind === "moment" ? item.lead : null;
  const winner = lead && drop.winner_entry_id === lead.id ? lead : null;
  const status = dropStatus(drop, now, { winnerHandle: winner?.author.handle });
  const demo = isDemoConcept(drop.owner);
  return (
    <aside data-testid="feed-context" aria-label="About the card in view" data-moving={moving ? "" : undefined}
      className={clsx("hidden min-h-0 min-w-0 flex-col gap-5 overflow-hidden py-6 transition-opacity duration-150 lg:flex [@media(max-height:700px)]:gap-4", moving && "opacity-25")}>
      {/* keyed on the card: its context rises in with it, as the card's own words do */}
      <div key={item.key} className="flex min-w-0 animate-rise flex-col gap-4 [@media(max-height:700px)]:gap-3">
        <p className="text-micro uppercase text-ink-2">{KIND_LABEL[item.kind]}</p>
        <OwnerRow profile={drop.owner} size={48} verb={status.ended ? "asked:" : "asks:"} demo={demo} />
        <h2 data-testid="feed-context-title" className="text-balance break-words pb-[0.06em] font-display text-[length:var(--d-3)] leading-[1.02]">
          <Link href={`/d/${drop.id}`} className="hover:underline hover:decoration-2 hover:underline-offset-4">
            {drop.title.split(/(„[^”]+”)/).map((p, i) => (i % 2 ? <em key={i} className="italic">{p}</em> : p))}
          </Link>
        </h2>
        {drop.brief ? <p className="line-clamp-4 text-body text-ink-2 [@media(max-height:800px)]:hidden">{drop.brief}</p> : null}
        <Deal drop={drop} state={status.state} promise={demo ? null : { handle: drop.owner.handle }} funding />
        <div className="flex flex-wrap items-center gap-2.5">
          <StatusChip status={status} testId="feed-context-status" className="h-auto! min-h-[30px] max-w-full whitespace-normal! py-1" />
          {status.state === "open" && drop.closes_at ? <Countdown closesAt={drop.closes_at} size="sm" /> : <FansIn count={drop.participants_count} ended={status.ended} />}
        </div>
      </div>

      {next ? (
        <button type="button" onClick={onNext} data-testid="feed-up-next"
          className="group mt-auto flex min-w-0 items-center gap-3 rounded-card p-2 pr-4 text-left shadow-[inset_0_0_0_1px_var(--line)] transition-[background-color,transform] duration-200 ease-[var(--ease-drop)] hover:bg-raised active:scale-[0.98] [@media(max-height:660px)]:hidden">
          <span {...artProps(next.drop)} aria-hidden className="art relative h-14 w-14 shrink-0 overflow-hidden rounded-field" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-micro uppercase text-ink-2">Up next</span>
            <span className="truncate font-semibold">{next.drop.title}</span>
            <span className="truncate text-caption text-ink-2">{next.drop.owner.display_name}</span>
          </span>
          <ArrowDown size={18} strokeWidth={2} aria-hidden className="shrink-0 text-ink-2 transition-transform duration-200 group-hover:translate-y-0.5" />
        </button>
      ) : null}
      <p className={clsx("flex flex-wrap items-center gap-1.5 text-caption text-ink-2 [@media(max-height:720px)]:hidden", !next && "mt-auto")}>
        <Key>↑</Key><Key>↓</Key> move <span aria-hidden className="px-1">·</span> <Key>L</Key> like
      </p>
    </aside>
  );
}
