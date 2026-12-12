"use client";

import clsx from "clsx";
import Link from "next/link";
import { Avatar } from "@/components/ui/Bits";
import { Skeleton } from "@/components/ui/States";
import { dropStatus, type DropStatusInfo } from "@/drops/clarity";
import { StatusChip } from "@/drops/components/Clarity";
import { useDrops } from "@/lib/api/drops";
import { useNow } from "@/lib/useNow";

/** What you can act on comes first: a final vote now, then open Drops, then shortlists. */
const rank = (s: DropStatusInfo) => (s.pulse ? 0 : s.canEnter ? 1 : 2);

/**
 * The nav never scrolls (DESKTOP_DIRECTION v2 §2): 3 rows from 940 px of window height, 2 from
 * 820, 1 from 700, none below that.
 */
const FITS = ["[@media(max-height:699px)]:hidden", "[@media(max-height:819px)]:hidden", "[@media(max-height:939px)]:hidden"];

/**
 * "Open now" in the desktop left nav (DESKTOP_DIRECTION §1, as Spotify's library sits in its nav):
 * OPEN and FINAL Drops only (PRODUCT_MODEL §3), as size-S rows: face, owner, the full ask, and the
 * shared status chip, so colour is the state only (§0.5). No demo tag here: the page header carries
 * the one DEMO notice.
 */
export function NavOpenNow() {
  const live = useDrops("live", { limit: 12 });
  const now = useNow(30_000);
  const rows = (live.data ?? [])
    .map((d) => ({ d, status: dropStatus(d, now) }))
    .filter(({ status }) => status.state === "open" || status.state === "final")
    .sort((a, b) => rank(a.status) - rank(b.status))
    .slice(0, 3);
  // Nothing open, or the list failed: the nav stays quiet (Discover lists every Drop).
  if (live.isError || (!live.isPending && rows.length === 0)) return null;

  return (
    <section aria-labelledby="nav-open-now" className={clsx("flex shrink-0 flex-col gap-0.5", FITS[0])}>
      <h2 id="nav-open-now" className="px-3 pb-1 text-micro uppercase text-ink-3">Open now</h2>
      {live.isPending ? (
        <div role="status" aria-label="Loading" className="flex flex-col gap-2 px-2.5 py-1">
          {[0, 1].map((i) => (
            <div key={i} className="flex items-center gap-2.5">
              <Skeleton className="h-8 w-8 shrink-0 rounded-pill" />
              <div className="flex flex-1 flex-col gap-1.5"><Skeleton className="h-3.5 w-4/5" /><Skeleton className="h-3 w-1/2" /></div>
            </div>
          ))}
        </div>
      ) : (
        <ul className="flex flex-col">
          {rows.map(({ d, status }, i) => (
            <li key={d.id} className={FITS[i]}>
              <Link href={`/d/${d.id}`} data-testid="rail-drop" data-state={status.state}
                className="flex items-start gap-2.5 rounded-[12px] px-2.5 py-2 transition-colors duration-150 hover:bg-surface">
                <Avatar name={d.owner.display_name || d.owner.handle} avatar={d.owner.avatar} kind={d.owner.kind} size={32} className="mt-0.5 shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                  <span className="break-words text-label font-semibold leading-[18px]">{d.owner.display_name || `@${d.owner.handle}`}</span>
                  <span className="break-words text-caption leading-4 text-ink-2">{d.title}</span>
                  <StatusChip status={status} testId="rail-drop-status" className="mt-1 h-auto! min-h-6 max-w-full whitespace-normal! px-2! py-0.5 text-[0.6875rem]!" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
