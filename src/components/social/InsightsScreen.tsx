"use client";

import { useAuthSheet } from "@/components/shell/AuthSheet";
import { ScreenHeader } from "@/components/shell/AppFrame";
import { SourceBadge, formatCount } from "@/components/ui/Bits";
import { Button, LinkButton } from "@/components/ui/Button";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/States";
import { useDrops } from "@/lib/api/drops";
import { useSession } from "@/lib/auth/session";

const NOBODY = "00000000-0000-0000-0000-000000000000";

/**
 * Insights for a Drop owner. The foundation shows only what is counted exactly from the
 * owner's own Drops; the taste map and the written insight cards are filled by the insights
 * module (aggregates over consenting fans only) and show an honest empty state until then.
 */
export function InsightsScreen() {
  const { status, userId } = useSession();
  const sheet = useAuthSheet();
  const drops = useDrops("all", { ownerId: userId ?? NOBODY, limit: 50 });
  const mine = userId ? drops.data ?? [] : [];
  const sum = (pick: (d: (typeof mine)[number]) => number) => mine.reduce((total, d) => total + pick(d), 0);
  const allLive = mine.length > 0 && mine.every((d) => d.is_live_real);
  const kpis = [
    { label: "Drops", value: mine.length },
    { label: "Fans taking part", value: sum((d) => d.participants_count) },
    { label: "Entries", value: sum((d) => d.entries_count) },
    { label: "Votes", value: sum((d) => d.votes_count + d.final_votes_count) },
    { label: "Remixes", value: sum((d) => d.remixes_count) },
    { label: "Made real", value: mine.filter((d) => d.status === "made_real").length },
  ];

  return (
    <div className="flex flex-col gap-4 pb-6">
      <ScreenHeader title="Insights" caption="What your Drops tell you about your fans." action={mine.length > 0 ? <SourceBadge live={allLive} /> : undefined} />
      <div className="flex flex-col gap-4 px-gutter">
        {status === "loading" || (status === "signed_in" && drops.isLoading) ? <SkeletonRows rows={4} /> : status === "signed_out" ? (
          <EmptyState title="Insights come from your own Drops" body="Join, open a Drop, and this page fills with what your fans did." action={<Button variant="secondary" size="sm" onClick={() => sheet.open("choose")}>Join Drops</Button>} />
        ) : drops.isError ? <ErrorState error={drops.error} onRetry={() => void drops.refetch()} /> : mine.length === 0 ? (
          <EmptyState title="No Drops yet, so nothing to read" body="Open a Drop. Every entry, remix and vote becomes a signal here." action={<LinkButton href="/open" variant="secondary" size="sm">Open a Drop</LinkButton>} />
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-3">
              {kpis.map((kpi) => (
                <div key={kpi.label} data-testid="insights-kpi" className="rounded-card bg-surface p-4 shadow-1">
                  <dt className="text-caption text-ink-2">{kpi.label}</dt>
                  <dd className="nums font-serif text-kpi">{formatCount(kpi.value)}</dd>
                </div>
              ))}
            </dl>
            <section aria-label="Where your fans are" data-testid="taste-map-empty" className="slot flex min-h-40 flex-col items-center justify-center gap-1 p-5 text-center">
              <h2 className="font-serif text-heading">Where your fans are</h2>
              <p className="text-body text-ink-2">The map appears once enough fans have added their city and agreed to be counted.</p>
            </section>
            <section aria-label="What it means" data-testid="insight-card-empty" className="slot flex flex-col gap-1 p-5 text-center">
              <h2 className="font-serif text-heading">What it means</h2>
              <p className="text-body text-ink-2">Written insights appear after your first Drop closes.</p>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
