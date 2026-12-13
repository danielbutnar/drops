"use client";

import Link from "next/link";
import { useAuthSheet } from "@/components/shell/AuthSheet";
import { formatCount } from "@/components/ui/Bits";
import { Button, LinkButton } from "@/components/ui/Button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useSession } from "@/lib/auth/session";
import { useMyImpact } from "@/insights/api";
import { pct } from "@/insights/format";

/**
 * A fan's own impact (R126): what they shaped, how many of their votes landed on the winner,
 * who joined through their shares, how far their entries travelled. Only the caller's own rows
 * feed it (insights_my_impact). Exported for the profile screen too.
 */
export function MyImpact() {
  const { status, userId, profile } = useSession();
  const sheet = useAuthSheet();
  const impact = useMyImpact(userId);

  if (status === "loading" || (status === "signed_in" && impact.isLoading)) {
    return (
      <section data-testid="my-impact" aria-label="My impact" className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-1">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-28 rounded-field" />
      </section>
    );
  }
  if (status === "signed_out") {
    return (
      <section data-testid="my-impact" aria-label="My impact">
        <EmptyState title="Your impact starts with one vote" body="Join, vote or enter a Drop, and this shows what you shaped and who you brought in."
          action={<Button variant="secondary" size="sm" onClick={() => sheet.open("choose")}>Join Drops</Button>} />
      </section>
    );
  }
  if (impact.isError || !impact.data) {
    return <section data-testid="my-impact" aria-label="My impact"><ErrorState error={impact.error} onRetry={() => void impact.refetch()} /></section>;
  }
  const d = impact.data;
  if (d.shaped === 0 && d.entries === 0 && d.shares === 0) {
    return (
      <section data-testid="my-impact" aria-label="My impact">
        <EmptyState title="Nothing shaped yet" body="Vote on a live Drop or write an entry. Every vote, remix and share shows up here."
          action={<LinkButton href="/discover" variant="secondary" size="sm">Find a live Drop</LinkButton>} />
      </section>
    );
  }
  const stats = [
    { label: "Drops shaped", value: d.shaped, sub: `${formatCount(d.made_real)} made real` },
    { label: "Votes on the winner", value: d.votes_on_winner, sub: d.decided_votes > 0 ? `${pct(d.votes_on_winner, d.decided_votes)} of your votes in decided Drops` : `${formatCount(d.votes_cast)} votes cast so far` },
    { label: "Joined via your shares", value: d.joins_via_me, sub: `${formatCount(d.shares)} shares · ${formatCount(d.votes_via_me)} votes via your clips` },
    { label: "Your entries", value: d.entries, sub: `${formatCount(d.remixed_by_others)} remixed by others${d.wins > 0 ? ` · ${formatCount(d.wins)} won` : ""}` },
  ];
  return (
    <section data-testid="my-impact" aria-label="My impact" className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-1">
      <header>
        <p className="text-micro uppercase text-ink-2">My impact{profile ? ` · @${profile.handle}` : ""}</p>
        <h2 className="font-sans font-semibold tracking-tight text-title">What you shaped</h2>
      </header>
      <dl className="grid grid-cols-2 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col gap-0.5 rounded-field bg-sunken p-3">
            <dt className="text-caption text-ink-2">{s.label}</dt>
            <dd className="nums font-sans font-bold tabular-nums text-numeral">{formatCount(s.value)}</dd>
            <dd className="text-caption text-ink-2">{s.sub}</dd>
          </div>
        ))}
      </dl>
      {d.recent.length > 0 ? (
        <ul className="flex flex-col gap-1.5">
          {d.recent.map((r) => (
            <li key={r.drop_id}>
              <Link href={`/d/${r.drop_id}`} className="flex min-h-11 items-center justify-between gap-3 rounded-field bg-sunken px-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate text-label">{r.title}</span>
                  <span className="block text-caption text-ink-2">You {r.role} · {formatCount(r.fans)} fans took part</span>
                </span>
                {r.status === "made_real" ? <span className="shrink-0 rounded-tag px-2 py-1 text-micro uppercase text-seal shadow-[inset_0_0_0_1.5px_var(--seal)]">Made real</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-caption text-ink-2">Only you see this. Your votes stay private: owners only ever see totals.</p>
    </section>
  );
}
