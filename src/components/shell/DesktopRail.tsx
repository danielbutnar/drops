"use client";

import Link from "next/link";
import { WIDE, useMedia } from "@/components/shell/useMedia";
import { formatCount } from "@/components/ui/Bits";
import { ErrorState, Skeleton } from "@/components/ui/States";
import { dropStatus, type DropStatusInfo } from "@/drops/clarity";
import { OwnerRow, StatusChip } from "@/drops/components/Clarity";
import { entryText } from "@/drops/registry";
import { useDrops } from "@/lib/api/drops";
import { useEntryGrid } from "@/lib/api/feed";
import { useNow } from "@/lib/useNow";

function RailSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="h-12 w-12 shrink-0 rounded-thumb" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * OPEN and FINAL VOTE only (PRODUCT_MODEL §3): ended Drops never sit under "Live Drops now".
 * Each item answers who asks (face, name, kind), what they ask, and whether it is open, in the
 * shared status language (drops/clarity.ts).
 */
const railRank = (s: DropStatusInfo) => (s.pulse ? 0 : s.canEnter ? 1 : 2);

function LiveNow() {
  const live = useDrops("live", { limit: 12 });
  const now = useNow(30_000);
  const drops = (live.data ?? [])
    .map((d) => ({ d, status: dropStatus(d, now) }))
    .filter(({ status }) => status.state === "open" || status.state === "final")
    // What you can act on comes first: a final vote live now, then open Drops, then shortlists
    // the owner is still picking from.
    .sort((a, b) => railRank(a.status) - railRank(b.status))
    .slice(0, 4);
  return (
    <section aria-labelledby="rail-live" className="flex flex-col gap-3">
      <h2 id="rail-live" className="flex items-center gap-2 text-micro uppercase text-ink-2">
        <span aria-hidden className="h-2 w-2 animate-live rounded-pill bg-heat" />Live Drops now
      </h2>
      {live.isPending ? <RailSkeleton /> : live.isError ? <ErrorState error={live.error} onRetry={() => void live.refetch()} /> : drops.length === 0 ? (
        <p className="text-body text-ink-2">Nothing is open right now. <Link href="/open" className="text-ink underline underline-offset-2 hover:text-volt">Open a Drop</Link></p>
      ) : (
        <ul className="-mx-2 flex flex-col gap-1">
          {drops.map(({ d, status }) => (
            <li key={d.id}>
              <Link href={`/d/${d.id}`} data-testid="rail-drop" data-state={status.state}
                className="flex flex-col gap-2 rounded-field p-2 transition-colors duration-150 hover:bg-surface">
                <OwnerRow profile={d.owner} size={40} link={false} demo={status.demo} />
                <span className="break-words font-display text-[1.375rem] uppercase leading-[1.375rem] [text-wrap:balance]">{d.title}</span>
                <StatusChip status={status} className="self-start" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Trending() {
  const grid = useEntryGrid();
  const entries = (grid.data ?? []).slice(0, 4);
  return (
    <section aria-labelledby="rail-trending" className="flex flex-col gap-3">
      <h2 id="rail-trending" className="text-micro uppercase text-ink-2">Trending entries</h2>
      {grid.isPending ? <RailSkeleton /> : grid.isError ? <ErrorState error={grid.error} onRetry={() => void grid.refetch()} /> : entries.length === 0 ? (
        <p className="text-body text-ink-2">No entries yet. The first ones land here.</p>
      ) : (
        <ol className="-mx-2 flex flex-col">
          {entries.map((e, i) => (
            <li key={e.id}>
              <Link href={`/e/${e.id}`} className="flex items-center gap-3 rounded-field p-2 transition-colors duration-150 hover:bg-surface">
                <span className="nums w-4 shrink-0 text-center font-mono text-mono text-ink-2">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-[1.125rem] leading-6">{entryText(e.drop.type, e.payload)}</span>
                  <span className="block truncate text-caption text-ink-2">@{e.author.handle} &middot; in {e.drop.title}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end">
                  <span className="nums font-mono text-[0.875rem] font-bold leading-5">{formatCount(e.votes_count, { compact: true })}</span>
                  <span className="text-[0.6875rem] uppercase leading-4 tracking-[0.08em] text-ink-2">{e.votes_count === 1 ? "vote" : "votes"}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function HowItWorks() {
  return (
    <section aria-labelledby="rail-how" className="flex flex-col gap-3 rounded-card p-4 shadow-1">
      <h2 id="rail-how" className="text-micro uppercase text-ink-2">How a Drop works</h2>
      <ol className="flex flex-col gap-2 text-caption text-ink-2">
        <li><span className="font-semibold text-ink">1. Create.</span> Enter a live Drop or remix someone&rsquo;s entry.</li>
        <li><span className="font-semibold text-ink">2. Vote.</span> Three votes per Drop. Make them count.</li>
        <li><span className="font-semibold text-ink">3. Made real.</span> The winner ships, and everyone who shaped it is credited.</li>
      </ol>
    </section>
  );
}

/** The right rail from 1280 px: live Drops, trending entries, how a Drop works. Mounts (and fetches) only there. */
export function DesktopRail() {
  const wide = useMedia(WIDE);
  if (!wide) return null;
  return (
    <>
      <LiveNow />
      <Trending />
      <HowItWorks />
    </>
  );
}
