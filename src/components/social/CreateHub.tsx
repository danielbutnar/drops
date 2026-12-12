"use client";

import clsx from "clsx";
import { PenLine, Plus } from "lucide-react";
import Link from "next/link";
import { ScreenHeader } from "@/components/shell/AppFrame";
import { Avatar, Chip } from "@/components/ui/Bits";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/States";
import { StatusChip } from "@/drops/components/Clarity";
import { ONE_SENTENCE, dropStatus } from "@/drops/clarity";
import { dropVerb, getDropType } from "@/drops/registry";
import { isExpired } from "@/components/social/social-utils";
import { useDrops } from "@/lib/api/drops";
import { useSession } from "@/lib/auth/session";
import { useNow } from "@/lib/useNow";

/** The + tab: two equal doors, Take part and Open a Drop, then the open Drops. */
export function CreateHub() {
  const live = useDrops("live", { limit: 20 });
  const now = useNow(60_000);
  const { profile } = useSession();
  // Artists, brands and festivals see "Open a Drop" first; fans see "Take part" first.
  const host = !!profile && profile.kind !== "fan";
  // Taking entries now: live, not locked, deadline not passed (expired Drops are never offered).
  const open = now === null ? [] : (live.data ?? []).filter((d) =>
    d.status === "live" && d.phase === "open" && !isExpired(d, now) && getDropType(d.type) !== undefined
    && (d.entries_lock_at === null || new Date(d.entries_lock_at).getTime() > now));
  return (
    <div className="flex flex-col gap-4">
      <ScreenHeader title="Create" caption="Take part in a Drop, or open your own." />
      {/* Two equal doors (PRODUCT_MODEL v2 change 13): ordered by kind, never gated by it (§2.1). */}
      <nav aria-label="Create" className={clsx("grid grid-cols-2 gap-3 px-gutter", host && "[&>*:first-child]:order-2")}>
        <a href="#open-drops" data-testid="create-take-part" className="flex min-h-[132px] flex-col justify-between gap-3 rounded-card bg-surface p-4 shadow-1 ring-1 ring-line">
          <span className="flex h-14 w-14 items-center justify-center rounded-well bg-raised text-cream"><PenLine size={24} strokeWidth={2} aria-hidden /></span>
          <span>
            <span className="block font-display text-[1.375rem] uppercase leading-6">Take part</span>
            <span className="block text-caption text-ink-2">Answer an open Drop: write, pick, vote.</span>
          </span>
        </a>
        <Link href="/open" data-testid="open-drop-link" className="flex min-h-[132px] flex-col justify-between gap-3 rounded-card bg-surface p-4 shadow-1 ring-1 ring-volt-30">
          <span className="flex h-14 w-14 items-center justify-center rounded-well bg-raised text-volt"><Plus size={26} strokeWidth={2.25} aria-hidden /></span>
          <span>
            <span className="block font-display text-[1.375rem] uppercase leading-6">Open a Drop</span>
            <span className="block text-caption text-ink-2">Artists, brands, festivals and fans: ask people to make it with you.</span>
          </span>
        </Link>
      </nav>
      <section id="open-drops" aria-label="Open Drops" className="flex scroll-mt-4 flex-col gap-2 px-gutter">
        <h2 className="text-micro uppercase text-ink-2">Open now: take part</h2>
        {live.isLoading || now === null ? <SkeletonRows rows={4} /> : live.isError ? <ErrorState error={live.error} onRetry={() => void live.refetch()} /> : open.length === 0 ? (
          <EmptyState title="No Drops are taking entries right now" body={ONE_SENTENCE} />
        ) : (
          <ul className="flex flex-col gap-2">
            {open.map((drop) => (
              <li key={drop.id}>
                <Link href={`/d/${drop.id}`} data-testid="create-drop-option" className="flex min-h-[72px] items-center gap-3 rounded-field bg-surface p-3 shadow-1">
                  <Avatar name={drop.owner.display_name} avatar={drop.owner.avatar} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-caption font-semibold">{drop.owner.display_name} <span className="font-medium text-ink-2">asks:</span></span>
                    <span className="block font-display text-[1.0625rem] uppercase leading-5 [text-wrap:balance]">{drop.title}</span>
                    <span className="mt-1 flex items-center gap-2">
                      <StatusChip status={dropStatus(drop, now)} className="h-6 px-2 text-[11px]" />
                    </span>
                  </span>
                  <Chip>{dropVerb(drop.type)}</Chip>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
