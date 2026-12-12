"use client";

import { ChevronRight, Megaphone } from "lucide-react";
import Link from "next/link";
import { ScreenHeader } from "@/components/shell/AppFrame";
import { Chip, plural } from "@/components/ui/Bits";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/States";
import { dropVerb, getDropType } from "@/drops/registry";
import { isExpired } from "@/components/social/social-utils";
import { useDrops } from "@/lib/api/drops";
import { useNow } from "@/lib/useNow";

/** The + tab: pick a live Drop to enter, or open your own. */
export function CreateHub() {
  const live = useDrops("live", { limit: 20 });
  const now = useNow(60_000);
  // Taking entries now: live, not locked, deadline not passed (expired Drops are never offered).
  const open = now === null ? [] : (live.data ?? []).filter((d) =>
    d.status === "live" && d.phase === "open" && !isExpired(d, now) && getDropType(d.type) !== undefined
    && (d.entries_lock_at === null || new Date(d.entries_lock_at).getTime() > now));
  return (
    <div className="flex flex-col gap-4">
      <ScreenHeader title="Create" caption="Enter a live Drop, or open your own." />
      <section aria-label="Live Drops" className="flex flex-col gap-2 px-gutter">
        {live.isLoading || now === null ? <SkeletonRows rows={4} /> : live.isError ? <ErrorState error={live.error} onRetry={() => void live.refetch()} /> : open.length === 0 ? (
          <EmptyState title="No Drops are taking entries right now" body="Open one yourself: it takes a minute." />
        ) : (
          <ul className="flex flex-col gap-2">
            {open.map((drop) => (
              <li key={drop.id}>
                <Link href={`/d/${drop.id}`} data-testid="create-drop-option" className="flex min-h-[72px] items-center gap-3 rounded-field bg-surface p-3 shadow-1">
                  <span data-type={drop.type} className="art h-12 w-12 shrink-0 rounded-well" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-serif text-[1rem] font-semibold">{drop.title}</span>
                    <span className="block truncate text-caption text-ink-2">{drop.owner.display_name} &middot; {getDropType(drop.type)?.label ?? "Drop"} &middot; {plural(drop.entries_count, "entry", "entries")}</span>
                  </span>
                  <Chip>{dropVerb(drop.type)}</Chip>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="px-gutter">
        <Link href="/open" data-testid="open-drop-link" className="flex min-h-[72px] items-center gap-3 rounded-card bg-sunken p-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-well bg-surface"><Megaphone size={22} strokeWidth={1.75} aria-hidden /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-serif text-heading">Open a Drop</span>
            <span className="block text-caption text-ink-2">Ask your people to create with you. Anyone can.</span>
          </span>
          <ChevronRight size={22} strokeWidth={1.75} aria-hidden />
        </Link>
      </section>
    </div>
  );
}
