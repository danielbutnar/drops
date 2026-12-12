"use client";

import clsx from "clsx";
import { ChevronRight, CircleCheck, CircleDot, Download, Hourglass } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Avatar, SourceBadge, VerifiedTick, formatCount } from "@/components/ui/Bits";
import { Button, LinkButton } from "@/components/ui/Button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { StatusChip } from "@/drops/components/Clarity";
import { dropStatus } from "@/drops/clarity";
import { useDrop } from "@/lib/api/drops";
import { useNow } from "@/lib/useNow";
import { useContributors, useVerdict, type Contributor, type InsightFilters, type ScopeDrop, type Verdict } from "@/insights/api";

/**
 * Slice 13, label tools: "Your top contributors" (R120, C3-20), the "Worth releasing?" verdict
 * (R123, R103) and the credits CSV (N-40). Everything here is read from owner-checked routes.
 */

const plural = (n: number, one: string, many: string) => `${formatCount(n)} ${n === 1 ? one : many}`;

function stats(f: Contributor): string {
  const parts = [
    f.wins > 0 ? plural(f.wins, "win", "wins") : null,
    f.entries > 0 ? plural(f.entries, "entry", "entries") : null,
    f.remixes > 0 ? plural(f.remixes, "remix", "remixes") : null,
    `${plural(f.votes_received, "vote", "votes")} received`,
  ];
  return parts.filter(Boolean).join(" · ");
}

export function TopContributors({ filters, live }: { filters: InsightFilters; live: boolean }) {
  const q = useContributors(filters);
  const fans = q.data?.fans ?? [];
  return (
    <section data-testid="top-contributors" aria-labelledby="top-contributors-title" className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-1">
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-micro uppercase text-ink-2">Superfans</p>
          <h2 id="top-contributors-title" className="font-display text-title">Your top contributors</h2>
        </div>
        <div className="shrink-0"><SourceBadge live={live} /></div>
      </header>
      <p className="text-caption text-ink-2">
        The fans who made the most in public: wins first, then entries and remixes, then the votes their entries received. Never ranked by how anyone voted.
      </p>
      {q.isLoading ? (
        <div className="flex flex-col gap-2">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-14 rounded-field" />)}</div>
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : fans.length === 0 ? (
        <EmptyState title="No fan entries here yet" body="When fans post entries or remixes in these Drops, the most active of them appear here." />
      ) : (
        <>
          <ol className="-mx-1 flex flex-col">
            {fans.map((f, i) => (
              <li key={f.handle}>
                <Link href={`/u/${f.handle}`} data-testid="top-contributor" className="flex min-h-14 items-center gap-3 rounded-field px-1 py-2 hover:bg-sunken">
                  <span className="nums w-5 shrink-0 text-center text-label text-ink-2">{i + 1}</span>
                  <Avatar name={f.display_name} avatar={f.avatar} kind={f.kind} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 text-label"><span className="truncate">{f.display_name}</span>{f.verified ? <VerifiedTick /> : null}</span>
                    <span className="block truncate text-caption text-ink-2">@{f.handle}</span>
                    <span className="block text-caption text-ink">{stats(f)}</span>
                  </span>
                  <ChevronRight size={18} strokeWidth={1.75} aria-hidden className="shrink-0 text-ink-2" />
                </Link>
              </li>
            ))}
          </ol>
          <p className="text-caption text-ink-2">
            {q.data && q.data.total > fans.length ? `Top ${fans.length} of ${formatCount(q.data.total)} fans who posted in these Drops.` : `${plural(fans.length, "fan", "fans")} posted in these Drops.`}
            {" "}Entries, remixes and wins are public on every profile.
          </p>
          <LinkButton href="/open" variant="secondary" size="sm" className="self-start">Open your next Drop for them</LinkButton>
        </>
      )}
    </section>
  );
}

const TONE: Record<Verdict["verdict"], { className: string; Icon: typeof CircleCheck }> = {
  "Release it": { className: "bg-ok-soft text-ok", Icon: CircleCheck },
  "Test it more": { className: "bg-warn-soft text-warn", Icon: CircleDot },
  "Not yet": { className: "bg-sunken text-ink", Icon: Hourglass },
};

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Bucharest" });

/** "Worth releasing?" for one Drop, with the credits CSV once a winner is credited. */
export function ReleaseVerdict({ drop, picked, only, live }: { drop: ScopeDrop; picked: boolean; only: boolean; live: boolean }) {
  const q = useVerdict(drop.id);
  const full = useDrop(drop.id);
  const now = useNow(60_000);
  const v = q.data;
  const tone = v ? TONE[v.verdict] : null;
  return (
    <section data-testid="release-verdict" aria-labelledby="release-verdict-title" className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-1">
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-micro uppercase text-ink-2">Release decision</p>
          <h2 id="release-verdict-title" className="font-display text-title">Worth releasing?</h2>
        </div>
        <div className="shrink-0"><SourceBadge live={v ? !v.demo : live} /></div>
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/d/${drop.id}`} className="min-w-0 text-label underline decoration-line-2 underline-offset-4">„{drop.title}”</Link>
        {full.data ? <StatusChip status={dropStatus(full.data, now)} testId="verdict-drop-status" /> : null}
      </div>
      {picked || only ? null : <p className="text-caption text-ink-2">Your most-voted Drop. Pick another Drop above to read it.</p>}
      {q.isLoading ? (
        <div className="flex flex-col gap-2"><Skeleton className="h-12 w-44 rounded-pill" /><Skeleton className="h-20 rounded-field" /></div>
      ) : q.isError || !v || !tone ? (
        <ErrorState error={q.error} message="The release read could not load." onRetry={() => void q.refetch()} />
      ) : (
        <>
          <p data-testid="verdict-word" className={clsx("inline-flex h-12 items-center gap-2 self-start rounded-pill px-4 font-display text-title", tone.className)}>
            <tone.Icon size={22} strokeWidth={2} aria-hidden />
            {v.verdict}
          </p>
          <ul className="flex flex-col gap-2">
            {v.reasons.map((r) => (
              <li key={r} data-testid="verdict-reason" className="flex gap-2 text-body">
                <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-pill bg-ink" />
                <span>{r}</span>
              </li>
            ))}
          </ul>
          <p className="text-caption text-ink-2">
            {v.source === "ai" ? "AI read of your Drop's numbers, not a promise." : `${v.note ?? "Rule-based read."} Not a promise.`}
            {" "}Only totals go in, never a fan&apos;s name. Read at {time.format(new Date(v.generated_at))}; refreshed at most every 10 minutes.
          </p>
        </>
      )}
      <CreditsDownload drop={drop} />
    </section>
  );
}

function CreditsDownload({ drop }: { drop: ScopeDrop }) {
  const [state, setState] = useState<"idle" | "busy" | "none" | "error">("idle");
  const decided = drop.status === "made_real" || drop.status === "closed";
  if (!decided) {
    return (
      <p className="border-t border-line pt-3 text-caption text-ink-2">
        Credits CSV for your rights and royalty paperwork: ready once the winner is chosen.
      </p>
    );
  }
  const download = async () => {
    setState("busy");
    try {
      const res = await fetch(`/api/insights/credits?drop=${encodeURIComponent(drop.id)}`);
      if (res.status === 409) return setState("none");
      if (!res.ok) return setState("error");
      const blob = await res.blob();
      const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "drops-credits.csv";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
      setState("idle");
    } catch {
      setState("error");
    }
  };
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      <p className="text-caption text-ink-2">Everyone credited in the winning remix chain, with their share, for your rights and royalty paperwork.</p>
      <Button variant="secondary" size="sm" className="self-start" data-testid="credits-csv" loading={state === "busy"}
        icon={<Download size={16} strokeWidth={1.75} aria-hidden />} onClick={() => void download()}>
        Download credits (CSV)
      </Button>
      {state === "none" ? <p role="status" className="text-caption text-ink-2">No credited winner in this Drop yet.</p> : null}
      {state === "error" ? <p role="alert" className="text-caption text-warn">The download failed. Try again.</p> : null}
    </div>
  );
}
