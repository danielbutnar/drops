"use client";

import { useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { SourceBadge, formatCount } from "@/components/ui/Bits";
import { LinkButton } from "@/components/ui/Button";
import { ScrollRow } from "@/components/ui/ScrollRow";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { ownerPalette } from "@/components/social/social-utils";
import { useDrops } from "@/lib/api/drops";
import { useSession } from "@/lib/auth/session";
import {
  WINDOWS, contributorsOptions, insightCardsOptions, pulseOptions, tasteMapOptions, useInsightCards, useInsightsOverview, usePulse,
  type InsightFilters, type Overview, type Pulse, type TimeWindow,
} from "@/insights/api";
import {
  Colourways, DemandPerDrop, DropsTable, ExecutiveSummary, Funnel, MadeReal, MovingNow, Overlap, PulseEmpty, PulseKpis, SeededNote, Trend,
} from "@/insights/Pulse";
import { BarList } from "@/insights/charts";
import { ContentEngineCard, InsightCard } from "@/insights/InsightCards";
import { ReleaseVerdict, Takeaway, TopContributors } from "@/insights/LabelCards";
import { AskPanel } from "@/insights/AskPanel";
import { MyImpact } from "@/insights/MyImpact";
import { TasteMap } from "@/insights/TasteMap";
import { Wrapped } from "@/insights/Wrapped";
import { SEGMENT_LABEL, TYPE_LABEL, pct, times } from "@/insights/format";

/** The demo brand a juror reaches in one tap (N-26). Its Drops are all demo data. */
export const DEMO_BRAND = "beachplease";
const NOBODY = "00000000-0000-0000-0000-000000000000";

type Mode = "mine" | "brand" | "platform" | "me";

/**
 * Insights (SPEC §7): the brand view of an owner's Drops, the platform view across every Drop, and
 * the fan's own impact. All state lives in the URL: ?as=<handle> · ?view=all|me · ?drop · ?type · ?window
 * · ?country. The URL is written with history.replaceState (no router navigation), and the dashboard
 * below the filters is memoised, so a change that does not alter the filters re-renders nothing heavy.
 */
export function InsightsScreen() {
  const params = useSearchParams();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { status, userId, profile } = useSession();
  const owned = useDrops("all", { ownerId: userId ?? NOBODY, limit: 1 });
  const ownsDrops = !!userId && (owned.data?.length ?? 0) > 0;

  const as = params.get("as")?.toLowerCase() || null;
  const view = params.get("view");
  const mode: Mode = as ? (profile?.handle === as ? "mine" : "brand") : view === "me" ? "me" : view === "all" ? "platform" : ownsDrops ? "mine" : "platform";
  const owner = mode === "brand" ? as : mode === "mine" ? (as ?? profile?.handle ?? null) : null;
  const win = (WINDOWS.some((w) => w.value === params.get("window")) ? params.get("window") : "all") as TimeWindow;
  const countryParam = params.get("country");
  const country = countryParam && /^([A-Z]{2}|diaspora|global)$/.test(countryParam) ? countryParam : null;
  // The map owns the country chip once it is on screen; the URL only seeds it.
  const [initialCountry] = useState(country);
  const drop = params.get("drop");
  const type = params.get("type");
  const self = mode === "mine";
  const filters: InsightFilters = useMemo(() => ({ owner, drop, type, window: win, self }), [owner, drop, type, win, self]);
  // Signed in with no explicit view: wait until we know whether this account owns Drops.
  const deciding = !as && !view && (status === "loading" || (status === "signed_in" && owned.isLoading));
  const ready = !deciding && mode !== "me" && (mode !== "mine" || owner !== null);

  const overview = useInsightsOverview(filters, ready);
  // The map, cards and contributors reads start with the overview's, not when their sections mount
  // after it (PERF RC1). On a cold load the page has usually started them already (EARLY_FETCH).
  useEffect(() => {
    if (!ready) return;
    void queryClient.prefetchQuery(pulseOptions(filters));
    void queryClient.prefetchQuery(tasteMapOptions(filters));
    void queryClient.prefetchQuery(insightCardsOptions(filters));
    if (filters.owner !== null) void queryClient.prefetchQuery(contributorsOptions(filters));
  }, [ready, filters, queryClient]);
  // The map's default lens on an owner scope is its most-voted Drop (BUILD_SPEC §3.4): start that read too.
  const lensDrop = !filters.drop && (filters.owner !== null || filters.self) ? overview.data?.drops[0]?.id ?? null : null;
  useEffect(() => {
    if (ready && lensDrop) void queryClient.prefetchQuery(tasteMapOptions({ ...filters, drop: lensDrop }));
  }, [ready, filters, lensDrop, queryClient]);

  // Native replaceState: Next syncs useSearchParams in a transition, with no navigation or RSC read.
  const setParams = useCallback((patch: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === "") next.delete(key);
      else next.set(key, value);
    }
    const qs = next.toString();
    window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
  }, [pathname]);
  const onCountry = useCallback((c: string | null) => setParams({ country: c }), [setParams]);

  const tabs: { mode: Mode; label: string; href: string }[] = [
    ...(ownsDrops && profile ? [{ mode: "mine" as const, label: "My Drops", href: `/insights?as=${profile.handle}` }] : []),
    { mode: "brand", label: "Brand view", href: `/insights?as=${DEMO_BRAND}` },
    { mode: "platform", label: "All Drops", href: "/insights?view=all" },
    { mode: "me", label: "My impact", href: "/insights?view=me" },
  ];
  const data = overview.data;
  const scopeName = mode === "me" ? "My impact" : data?.scope?.display_name ?? (mode === "platform" ? "All Drops" : "Insights");
  const live = data?.source === "live";

  return (
    <div data-slot="insights" className="flex min-w-0 flex-col gap-4 overflow-x-clip pb-8 lg:gap-6">
      <header className="flex flex-col gap-3 px-gutter pt-2 lg:px-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-micro uppercase text-ink-2">Insights{mode === "brand" ? " · brand view" : mode === "platform" ? " · every Drop" : ""}</p>
            <h1 className="font-serif text-display [text-wrap:balance]">{scopeName}</h1>
          </div>
          {mode !== "me" && data ? <div className="mt-1 shrink-0"><SourceBadge live={live} /></div> : null}
        </div>
        <nav aria-label="Insights views" className="flex rounded-pill bg-sunken p-1 lg:max-w-[520px]">
          {tabs.map((t) => (
            <Link key={t.mode} href={t.href} scroll={false} aria-current={mode === t.mode ? "page" : undefined}
              className={clsx("flex h-9 flex-1 items-center justify-center rounded-pill px-1 text-center text-chip", mode === t.mode ? "bg-surface text-ink shadow-1" : "text-ink-2")}>
              {t.label}
            </Link>
          ))}
        </nav>
        {mode === "platform" ? (
          <LinkButton href={`/insights?as=${DEMO_BRAND}`} variant="secondary" size="sm" className="self-start" data-testid="insights-brand-view">
            See the brand view (demo data)
          </LinkButton>
        ) : null}
      </header>

      {mode === "me" ? (
        <div className="flex flex-col gap-4 px-gutter">
          <MyImpact />
          <LinkButton href={`/insights?as=${DEMO_BRAND}`} variant="secondary" size="sm" className="self-start">See the brand view (demo data)</LinkButton>
        </div>
      ) : deciding || (mode === "mine" && owner === null) ? (
        <ScreenSkeleton />
      ) : overview.isError ? (
        <div className="px-gutter"><ErrorState error={overview.error} onRetry={() => void overview.refetch()} /></div>
      ) : !data ? (
        <ScreenSkeleton />
      ) : (
        <>
          <Filters data={data} filters={filters} setParams={setParams} />
          <Dashboard data={data} filters={filters} owner={owner} scopeName={scopeName} ready={ready}
            initialCountry={initialCountry} setParams={setParams} onCountry={onCountry} />
        </>
      )}
    </div>
  );
}

type DashboardProps = {
  data: Overview; filters: InsightFilters; owner: string | null; scopeName: string; ready: boolean;
  initialCountry: string | null; setParams: (p: Record<string, string | null>) => void; onCountry: (c: string | null) => void;
};

/** Everything under the filters. Memoised: its props change only when the data or the filters do. */
const Dashboard = memo(function Dashboard({ data, filters, owner, scopeName, ready, initialCountry, setParams, onCountry }: DashboardProps) {
  const cards = useInsightCards(filters, ready);
  const pulseQ = usePulse(filters, ready);
  const pulse = pulseQ.data;
  const live = data.source === "live";
  const demo = !live;
  // "Worth releasing?" reads one Drop: the one picked, else the scope's most-voted Drop.
  const verdictDrop = data.drops.find((d) => d.id === filters.drop) ?? (filters.drop ? null : data.drops[0] ?? null);
  const palette = useMemo(() => ownerPalette(data.scope ? { handle: data.scope.handle } : null), [data.scope]);
  const showAllTime = useCallback(() => setParams({ window: null }), [setParams]);
  const isOwnerScope = owner !== null;
  if (data.kpis.votes === 0 && data.kpis.entries === 0) {
    return (
      <div className="flex flex-col gap-4 px-gutter lg:px-6">
        {isOwnerScope && filters.window === "all" && !filters.drop && !filters.type ? <PulseEmpty owner /> : (
          <EmptyState title="No votes in this view yet" body="Widen the time window or pick another Drop. Every entry, remix and vote shows up here."
            action={<button type="button" className="text-chip underline underline-offset-4" onClick={() => setParams({ drop: null, type: null, window: null, country: null })}>Clear filters</button>} />
        )}
      </div>
    );
  }
  const map = (
    <TasteMap filters={filters} initialCountry={initialCountry} live={live} onCountry={onCountry} drops={data.drops}
      scopeKind={data.scope?.kind === "owner" || filters.self ? "owner" : "platform"} source={data.source} onShowAllTime={showAllTime} />
  );
  const whatItMeans = (
    <section aria-label="What it means" className="flex flex-col gap-3 lg:col-span-2 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 xl:col-span-3 xl:grid-cols-3">
      <div className="lg:col-span-2 xl:col-span-3">
        <p className="text-micro uppercase text-ink-2">What it means</p>
        <h2 className="font-sans font-semibold tracking-tight text-title">Read it, then act</h2>
      </div>
      {cards.isLoading ? <Skeleton className="h-48 rounded-card" /> : cards.isError ? (
        <ErrorState error={cards.error} onRetry={() => void cards.refetch()} />
      ) : (cards.data ?? []).length === 0 ? (
        <EmptyState testId="insight-card-empty" title="Not enough signal yet" body="Insights appear once a Drop has a few hundred votes from enough cities." />
      ) : (
        (cards.data ?? []).map((card, i) => (
          <InsightCard key={`${card.key}-${i}`} card={card} live={live} scopeDropHref={data.drops[0] ? `/d/${data.drops[0].id}` : "/discover"} />
        ))
      )}
    </section>
  );
  const footnote = (
    <div className="flex flex-col gap-1 lg:col-span-2 xl:col-span-3">
      {pulse ? <SeededNote pulse={pulse} /> : null}
      <p className="text-caption text-ink-2">
        {live ? "Real people: every number comes from real people." : "Demo data: these numbers were planted for the HACKSTAGE demo and describe no real audience."}
        {" "}Aggregates only; individual votes are never shown. Cities and audiences appear with at least {data.k} consenting voters. Test accounts and hidden Drops are left out.
        {data.scope?.demo_note ? ` ${data.scope.demo_note}.` : ""}
      </p>
    </div>
  );
  const pulseBlock = (render: (p: Pulse) => ReactNode) =>
    pulse ? render(pulse) : pulseQ.isError ? <ErrorState error={pulseQ.error} onRetry={() => void pulseQ.refetch()} /> : <Skeleton className="h-40 rounded-card lg:col-span-2" />;

  return (
    <div className="flex flex-col gap-4 px-gutter lg:gap-5 lg:px-6">
      {pulse ? (
        <ExecutiveSummary pulse={pulse} overview={data} scopeName={scopeName} window={filters.window} demo={demo} actions={<AskPanel filters={filters} />}>
          <PulseKpis pulse={pulse} window={filters.window} owner={isOwnerScope} />
        </ExecutiveSummary>
      ) : pulseQ.isError ? <ErrorState error={pulseQ.error} onRetry={() => void pulseQ.refetch()} /> : <Skeleton className="h-[480px] rounded-card" />}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5 xl:grid-cols-3 lg:*:min-w-0">
        {pulseBlock((p) => <Trend pulse={p} demo={demo} />)}
        {pulse ? <Funnel pulse={pulse} demo={demo} className="lg:col-span-2 xl:col-span-1" /> : null}
        {pulse ? <DemandPerDrop pulse={pulse} demo={demo} /> : null}
        {pulse ? <MovingNow pulse={pulse} demo={demo} /> : null}
        {/* The taste map (its own builder) sizes itself for a 2-column grid; give it a full row of its own. */}
        <div className="min-w-0 lg:col-span-2 xl:col-span-3">{map}</div>
        {pulse?.overlap ? <Overlap pulse={pulse} demo={demo} /> : null}
        {pulse && pulse.attributes.length > 0 ? <Colourways pulse={pulse} demo={demo} /> : null}
        <Audience data={data} />
        {pulse ? <DropsTable pulse={pulse} demo={demo} /> : null}
        {isOwnerScope ? <TopContributors filters={filters} /> : null}
        {isOwnerScope && verdictDrop ? (
          <ReleaseVerdict key={verdictDrop.id} drop={verdictDrop} picked={filters.drop === verdictDrop.id} only={data.drops.length === 1} />
        ) : null}
        <ContentEngineCard data={data} />
        {isOwnerScope && verdictDrop ? <Takeaway drop={verdictDrop} /> : null}
        {pulse ? <MadeReal pulse={pulse} demo={demo} /> : null}
        {whatItMeans}
        <section aria-label="Share card" className="flex flex-col gap-2 lg:col-span-2 xl:col-span-3">
          <p className="text-micro uppercase text-ink-2">Share card · post it or send it to the team</p>
          <Wrapped data={data} scopeName={scopeName} ownerPalette={palette} />
        </section>
        {footnote}
      </div>
    </div>
  );
});

function ScreenSkeleton() {
  return (
    <div role="status" aria-label="Loading insights" className="flex flex-col gap-4 px-gutter">
      <Skeleton className="h-10 rounded-pill" />
      <Skeleton className="h-[452px] rounded-card" />
      <div className="grid grid-cols-2 gap-3">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24 rounded-card" />)}</div>
    </div>
  );
}

function Filters({ data, filters, setParams }: { data: Overview; filters: InsightFilters; setParams: (p: Record<string, string | null>) => void }) {
  const types = [...new Set(data.drops.map((d) => d.type))];
  const chip = (on: boolean) => clsx("h-[30px] shrink-0 rounded-pill px-3 text-chip", on ? "bg-ink text-paper" : "bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)]");
  return (
    <section data-testid="insights-filter" aria-label="Filters" className="flex flex-col gap-2">
      <div className="px-gutter">
        <select aria-label="Drop" value={filters.drop ?? ""} onChange={(e) => setParams({ drop: e.target.value || null })}
          className="h-11 w-full rounded-field bg-sunken px-3 text-label text-ink shadow-[inset_0_0_0_1px_var(--line)] focus:outline-none focus:shadow-ring-focus">
          <option value="">{data.scope ? `All Drops (${formatCount(data.drops.length)})` : "Every Drop"}</option>
          {data.drops.map((d) => (
            <option key={d.id} value={d.id}>{data.scope ? d.title : `${d.owner_name}: ${d.title}`}</option>
          ))}
        </select>
      </div>
      <ScrollRow className="flex items-center gap-2 overflow-x-auto px-gutter pb-0.5 [scrollbar-width:none] lg:px-6">
        <div role="group" aria-label="Time window" className="flex shrink-0 gap-2">
          {WINDOWS.map((w) => (
            <button key={w.value} type="button" aria-pressed={filters.window === w.value} className={chip(filters.window === w.value)}
              onClick={() => setParams({ window: w.value === "all" ? null : w.value })}>
              {w.label}
            </button>
          ))}
        </div>
        {types.length > 1 ? (
          <>
            <span aria-hidden className="h-5 w-px shrink-0 bg-line-2" />
            <div role="group" aria-label="Drop type" className="flex shrink-0 gap-2">
              {types.map((t) => (
                <button key={t} type="button" aria-pressed={filters.type === t} className={chip(filters.type === t)}
                  onClick={() => setParams({ type: filters.type === t ? null : t, drop: null })}>
                  {TYPE_LABEL[t] ?? t}
                </button>
              ))}
            </div>
          </>
        ) : null}
      </ScrollRow>
    </section>
  );
}

const LANG_NAME: Record<string, string> = { ro: "Romanian", en: "English", mixed: "Bilingual", es: "Spanish", tr: "Turkish" };

function Audience({ data }: { data: Overview }) {
  const segTotal = data.segments.reduce((s, x) => s + x.votes, 0);
  const langTotal = data.languages.reduce((s, x) => s + x.votes, 0);
  if (segTotal === 0 && langTotal === 0) return null;
  return (
    <section aria-label="Audience" className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-1">
      <div>
        <p className="text-micro uppercase text-ink-2">Audience</p>
        <h2 className="font-sans font-semibold tracking-tight text-title">Home, Moldova, diaspora, world</h2>
      </div>
      {segTotal > 0 ? (
        <BarList rows={data.segments.map((s) => {
          const share = s.votes / segTotal;
          const lift = s.baseline ? share / s.baseline : null;
          return {
            key: s.segment, label: SEGMENT_LABEL[s.segment], value: share,
            display: `${pct(share)} · ${formatCount(s.votes)}`,
            note: lift !== null && data.scope ? `${times(lift)} its share across all Drops (${pct(s.baseline)})` : undefined,
          };
        })} max={1} />
      ) : null}
      {langTotal > 0 ? (
        <>
          <h3 className="pt-1 text-label">Votes by title language</h3>
          <BarList rows={data.languages.map((l) => ({
            key: l.lang, label: LANG_NAME[l.lang] ?? l.lang, value: l.votes / langTotal, display: pct(l.votes, langTotal),
            note: l.diaspora + l.ro > 0 ? `Diaspora ${pct(l.diaspora, data.languages.reduce((s, x) => s + x.diaspora, 0))} · Romania ${pct(l.ro, data.languages.reduce((s, x) => s + x.ro, 0))}` : undefined,
            tone: "var(--seq-4)",
          }))} max={1} />
        </>
      ) : null}
      <p className="text-caption text-ink-2">Diaspora = Romanian communities abroad (UK, Spain, Italy, Germany, France…). Global = everyone else outside Romania and Moldova.</p>
    </section>
  );
}
