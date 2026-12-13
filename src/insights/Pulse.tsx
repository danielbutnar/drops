"use client";

import clsx from "clsx";
import Link from "next/link";
import { memo, useEffect, useMemo, useState, type ReactNode } from "react";
import { formatCount } from "@/components/ui/Bits";
import { EmptyState } from "@/components/ui/States";
import type { Overview, Pulse, PulseDrop, TimeWindow, Windowed } from "@/insights/api";
import { TYPE_LABEL, bucketLabel, countryName, pct } from "@/insights/format";

/**
 * The decision layer of the insights screen (ops/design/insights/INSIGHTS_SPEC.md): pulse KPIs with
 * deltas, the trend, what is moving now, the funnel, demand per Drop, colourway demand, fans in
 * common with other brands, made real, and a CSV / print brief. Every number is read from the
 * insights_pulse payload; sentences are templated from those numbers (no AI text here).
 */

// --- small pieces -------------------------------------------------------------------------------

export function Card({ eyebrow, title, children, className, aside, testId }: {
  eyebrow?: string; title: string; children: ReactNode; className?: string; aside?: ReactNode; testId?: string;
}) {
  return (
    <section aria-label={title} data-testid={testId} className={clsx("flex min-w-0 flex-col gap-3 rounded-card bg-surface p-4 shadow-1 lg:p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {eyebrow ? <p className="text-micro uppercase text-ink-2">{eyebrow}</p> : null}
          <h2 className="font-display text-title [text-wrap:balance]">{title}</h2>
        </div>
        {aside ? <div className="shrink-0">{aside}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** "Demo data" on every card of a demo scope (honesty rule: seeded numbers say so where they are read). */
export function DemoTag({ demo }: { demo: boolean }) {
  if (!demo) return null;
  return <span className="inline-flex h-6 items-center rounded-pill bg-sunken px-2 text-[0.75rem] font-semibold text-ink-2">Demo data</span>;
}

/** Change against a base: "▲ 12%" / "▼ 40%" / "new" / "no change"; arrows and words, never colour alone. */
export function Delta({ cur, prev, suffix }: { cur: number; prev: number; suffix?: string }) {
  if (prev === 0 && cur === 0) return <span className="text-caption text-ink-2">no activity{suffix ? ` ${suffix}` : ""}</span>;
  if (prev === 0) return <span className="text-caption font-semibold text-ink">new{suffix ? ` ${suffix}` : ""}</span>;
  const change = (cur - prev) / prev;
  const flat = Math.abs(change) < 0.005;
  const up = change > 0;
  return (
    <span className={clsx("text-caption font-semibold", flat ? "text-ink-2" : up ? "text-ok" : "text-error")}>
      <span aria-hidden>{flat ? "■ " : up ? "▲ " : "▼ "}</span>
      <span className="sr-only">{flat ? "no change" : up ? "up" : "down"} </span>
      {flat ? "no change" : `${Math.round(Math.abs(change) * 100)}%`}
      {suffix ? <span className="font-normal text-ink-2"> {suffix}</span> : null}
    </span>
  );
}

const WINDOW_PREV: Record<TimeWindow, string> = { "24h": "vs the 24 h before", "7d": "vs the 7 days before", "30d": "vs the 30 days before", all: "" };

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const W = 96, H = 28;
  const max = Math.max(1, ...values);
  const d = values.map((v, i) => `${i === 0 ? "M" : "L"}${((i / (values.length - 1)) * W).toFixed(1)},${(H - 2 - (v / max) * (H - 4)).toFixed(1)}`).join("");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden className="shrink-0">
      <path d={d} fill="none" stroke="var(--seq-5)" strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  );
}

// --- KPI strip ----------------------------------------------------------------------------------

type Tile = { key: string; label: string; w: Windowed; sub?: string; spark?: number[] };

export const PulseKpis = memo(function PulseKpis({ pulse, window, owner }: { pulse: Pulse; window: TimeWindow; owner: boolean }) {
  const k = pulse.kpis;
  const pts = pulse.series.points;
  const tail = pts.slice(-Math.min(pts.length, 48));
  const tiles: Tile[] = [
    { key: "fans", label: "Fans taking part", w: k.fans, sub: `${formatCount(k.fans.cur - k.new_fans.cur)} came back from before` },
    { key: "new", label: "New fans", w: k.new_fans, sub: "first action with you", spark: tail.map((p) => p[3]) },
    { key: "votes", label: "Votes", w: k.votes, sub: k.fans.cur ? `${(k.votes.cur / k.fans.cur).toFixed(1)} per fan` : undefined, spark: tail.map((p) => p[1]) },
    { key: "entries", label: "Entries", w: k.entries, sub: `${formatCount(k.remixes.cur)} remixes`, spark: tail.map((p) => p[2]) },
    { key: "joins", label: "Joined via shares", w: k.joins, sub: `from ${formatCount(k.shares.cur)} shares` },
    ...(owner && k.follows ? [{ key: "follows", label: "New followers", w: k.follows, sub: "followed you" }] : []),
  ];
  const all = window === "all";
  return (
    <dl data-testid="insights-kpis" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {tiles.map((t) => (
        <div key={t.key} data-testid="insights-kpi" className="flex min-w-0 flex-col gap-1 rounded-card bg-surface p-4 shadow-1">
          <dt className="text-caption text-ink-2">{t.label}</dt>
          <dd className="flex items-end justify-between gap-2">
            <span className="nums font-serif text-kpi leading-none">{formatCount(t.w.cur)}</span>
            {t.spark ? <span className="hidden sm:block"><Spark values={t.spark} /></span> : null}
          </dd>
          <dd className="flex flex-col gap-0.5">
            {all
              ? <span className="text-caption text-ink-2"><span className="nums font-semibold text-ink">+{formatCount(t.w.d1)}</span> in 24 h · <Delta cur={t.w.d1} prev={t.w.d0} /></span>
              : <Delta cur={t.w.cur} prev={t.w.prev} suffix={WINDOW_PREV[window]} />}
            {t.sub ? <span className="truncate text-caption text-ink-2">{t.sub}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
});

// --- trend --------------------------------------------------------------------------------------

const METRICS = [
  { i: 1, label: "Votes" },
  { i: 2, label: "Entries" },
  { i: 3, label: "New fans" },
] as const;

export const Trend = memo(function Trend({ pulse, demo }: { pulse: Pulse; demo: boolean }) {
  const [metric, setMetric] = useState<1 | 2 | 3>(1);
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    if (!box) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(box);
    return () => ro.disconnect();
  }, [box]);
  const pts = pulse.series.points;
  const bucket = pulse.series.bucket;
  const unit = (bucket ?? 86_400) <= 3600 ? "hour" : (bucket ?? 86_400) <= 86_400 ? "day" : "week";
  const values = pts.map((p) => p[metric]);
  const total = values.reduce((s, v) => s + v, 0);
  const W = width, H = width < 640 ? 160 : 240, top = 24, bottom = 22, left = 0;
  const max = Math.max(1, ...values);
  const x = (i: number) => left + (pts.length < 2 ? 0 : (i / (pts.length - 1)) * (W - left));
  const y = (v: number) => top + (1 - v / max) * (H - top - bottom);
  const line = values.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const peak = values.reduce((b, v, i) => (v > values[b] ? i : b), 0);
  const hi = hover ?? null;
  const label = METRICS.find((m) => m.i === metric)?.label ?? "";
  return (
    <Card eyebrow={`Trend · per ${unit}`} title={`${label} over time`} aside={<DemoTag demo={demo} />} testId="insights-trend" className="lg:col-span-2">
      <div role="tablist" aria-label="Metric" className="flex gap-1 self-start rounded-pill bg-sunken p-1">
        {METRICS.map((m) => (
          <button key={m.i} type="button" role="tab" aria-selected={metric === m.i} onClick={() => setMetric(m.i)}
            className={clsx("h-8 rounded-pill px-3 text-chip", metric === m.i ? "bg-surface text-ink shadow-1" : "text-ink-2")}>{m.label}</button>
        ))}
      </div>
      {pts.length < 2 || total === 0 ? (
        <p className="text-body text-ink-2">No {label.toLowerCase()} in this window yet.</p>
      ) : (
        <div ref={setBox} className="relative">
          <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full touch-pan-y" role="img"
            aria-label={`${label} per ${unit}: ${formatCount(total)} in total, peak ${formatCount(values[peak])} on ${bucketLabel(pts[peak][0], bucket)}.`}
            onPointerMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const f = (e.clientX - r.left) / r.width;
              setHover(Math.max(0, Math.min(pts.length - 1, Math.round(f * (pts.length - 1)))));
            }}
            onPointerLeave={() => setHover(null)}>
            {[0.25, 0.5, 0.75].map((f) => (
              <line key={f} x1={0} x2={W} y1={top + f * (H - top - bottom)} y2={top + f * (H - top - bottom)} stroke="var(--line)" strokeWidth={1} />
            ))}
            <line x1={0} x2={W} y1={H - bottom} y2={H - bottom} stroke="var(--seq-3)" strokeWidth={1} />
            <path d={`${line}L${x(pts.length - 1)},${H - bottom}L${x(0)},${H - bottom}Z`} fill="var(--seq-2)" />
            <path d={line} fill="none" stroke="var(--seq-6)" strokeWidth={2} strokeLinejoin="round" />
            {hi === null ? (
              <>
                <circle cx={x(peak)} cy={y(values[peak])} r={4} fill="var(--seq-6)" stroke="var(--surface)" strokeWidth={2} />
                <text x={x(peak)} y={y(values[peak]) - 9} textAnchor={x(peak) > W * 0.75 ? "end" : x(peak) < W * 0.25 ? "start" : "middle"}
                  fill="var(--ink)" fontSize={12} fontWeight={600}>{`Peak ${formatCount(values[peak])} / ${unit}`}</text>
              </>
            ) : (
              <>
                <line x1={x(hi)} x2={x(hi)} y1={top - 6} y2={H - bottom} stroke="var(--ink-2)" strokeWidth={1} strokeDasharray="3 3" />
                <circle cx={x(hi)} cy={y(values[hi])} r={4} fill="var(--seq-6)" stroke="var(--surface)" strokeWidth={2} />
              </>
            )}
            <text x={0} y={H - 5} fill="var(--ink-2)" fontSize={11}>{bucketLabel(pts[0][0], bucket)}</text>
            <text x={W} y={H - 5} textAnchor="end" fill="var(--ink-2)" fontSize={11}>{bucketLabel(pts[pts.length - 1][0], bucket)}</text>
          </svg>
          {hi !== null ? (
            <div role="status" className="pointer-events-none absolute top-0 rounded-field bg-ink px-2.5 py-1.5 text-caption text-paper shadow-1"
              style={{ left: `clamp(0px, calc(${(x(hi) / W) * 100}% - 70px), calc(100% - 140px))`, width: 140 }}>
              <span className="block opacity-80">{bucketLabel(pts[hi][0], bucket)}</span>
              <span className="nums font-semibold">{formatCount(pts[hi][1])} votes · {formatCount(pts[hi][2])} entries · {formatCount(pts[hi][3])} new</span>
            </div>
          ) : null}
        </div>
      )}
      <p className="text-caption text-ink-2">{formatCount(total)} {label.toLowerCase()} in this window. Counted from each row&apos;s timestamp; empty {unit}s show as zero.</p>
    </Card>
  );
});

// --- moving now ---------------------------------------------------------------------------------

export const MovingNow = memo(function MovingNow({ pulse, demo }: { pulse: Pulse; demo: boolean }) {
  const rising = pulse.rising;
  const cities = pulse.cities_rising;
  return (
    <Card eyebrow="Last 24 h vs the 24 h before" title="What's moving now" aside={<DemoTag demo={demo} />} testId="insights-moving">
      {rising.length === 0 && cities.length === 0 ? (
        <p className="text-body text-ink-2">No votes in the last 24 hours. This fills up as soon as fans vote again.</p>
      ) : null}
      {rising.length > 0 ? (
        <ol className="flex flex-col divide-y divide-line">
          {rising.map((r, i) => (
            <li key={r.id} className="flex items-center gap-3 py-2">
              <span className="nums w-5 shrink-0 text-caption text-ink-2">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <Link href={`/d/${r.drop_id}`} className="block truncate text-label hover:underline">{r.label}</Link>
                <p className="truncate text-caption text-ink-2">{r.drop_title}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end">
                <span className="nums text-label">{formatCount(r.d1)} votes</span>
                <Delta cur={r.d1} prev={r.d0} />
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      {cities.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-label">Cities voting most</h3>
          <ul className="flex flex-wrap gap-2">
            {cities.map((c) => (
              <li key={`${c.country_code}-${c.city}`} className="flex items-center gap-2 rounded-pill bg-sunken px-3 py-1.5 text-caption">
                <span className="font-semibold text-ink">{c.city}</span>
                <span className="nums text-ink-2">{formatCount(c.d1)}</span>
                <Delta cur={c.d1} prev={c.d0} />
              </li>
            ))}
          </ul>
          <p className="text-caption text-ink-2">Cities with at least {pulse.k} consenting voters in the last 24 h.</p>
        </div>
      ) : null}
    </Card>
  );
});

// --- funnel -------------------------------------------------------------------------------------

export const Funnel = memo(function Funnel({ pulse, demo }: { pulse: Pulse; demo: boolean }) {
  const f = pulse.funnel;
  if (f.joined === 0) {
    return <Card eyebrow="Engagement" title="From joining to coming back" aside={<DemoTag demo={demo} />}><p className="text-body text-ink-2">Nobody joined a Drop in this window yet.</p></Card>;
  }
  const steps = [
    { label: "Joined a Drop", n: f.joined },
    { label: "Voted", n: f.voted },
    { label: "Created an entry or remix", n: f.created },
    { label: "Came back another day", n: f.returned },
    ...(f.followed !== null ? [{ label: "Follow you", n: f.followed }] : []),
  ];
  const weakest = steps.slice(1).reduce((w, s) => (s.n / f.joined < w.n / f.joined ? s : w), steps[1]);
  return (
    <Card eyebrow="Engagement" title="From joining to coming back" aside={<DemoTag demo={demo} />} testId="insights-funnel">
      <ol className="flex flex-col gap-2.5">
        {steps.map((s) => {
          const share = s.n / f.joined;
          return (
            <li key={s.label} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 text-caption">
                <span className="text-ink">{s.label}</span>
                <span className="nums text-ink-2"><span className="font-semibold text-ink">{formatCount(s.n)}</span> · {pct(share)}</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-pill bg-sunken">
                <div className="h-full rounded-pill bg-[var(--seq-5)]" style={{ width: `${Math.max(1, share * 100)}%` }} />
              </div>
            </li>
          );
        })}
      </ol>
      <p className="text-caption text-ink-2">
        Biggest gap: <span className="font-semibold text-ink">{weakest.label.toLowerCase()}</span> ({pct(weakest.n, f.joined)} of fans who joined).
        {" "}Accounts only; room phones without an account and page views are not counted.
      </p>
    </Card>
  );
});

// --- demand per Drop ----------------------------------------------------------------------------

function leadLabel(d: PulseDrop): { text: string; tone: "clear" | "close" | "early" } {
  if (d.votes < 30 || d.top.length < 2 || d.lead_z === null) return { text: "Too early to call", tone: "early" };
  if (d.lead_z >= 1.96) return { text: "Clear lead", tone: "clear" };
  return { text: "Too close to call", tone: "close" };
}

export const DemandPerDrop = memo(function DemandPerDrop({ pulse, demo, limit }: { pulse: Pulse; demo: boolean; limit?: number }) {
  const drops = pulse.drops.filter((d) => d.votes > 0).slice(0, limit ?? 6);
  if (drops.length === 0) return null;
  return (
    <Card eyebrow="Demand" title="What fans are choosing" aside={<DemoTag demo={demo} />} testId="insights-demand" className="lg:col-span-2">
      <div className="grid gap-4 md:grid-cols-2">
        {drops.map((d) => {
          const lead = leadLabel(d);
          return (
            <article key={d.id} className="flex min-w-0 flex-col gap-2 rounded-field bg-paper p-3 shadow-[inset_0_0_0_1px_var(--line)]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-micro uppercase text-ink-2">{TYPE_LABEL[d.type] ?? d.type} · {formatCount(d.votes)} votes · {formatCount(d.fans)} fans</p>
                  <Link href={`/d/${d.id}`} className="line-clamp-2 text-label hover:underline">{d.title}</Link>
                </div>
                <span className={clsx("shrink-0 rounded-pill px-2 py-1 text-[0.75rem] font-semibold",
                  lead.tone === "clear" ? "bg-ok-soft text-ink" : lead.tone === "close" ? "bg-warn-soft text-ink" : "bg-sunken text-ink-2")}>
                  {lead.tone === "clear" ? "✓ " : lead.tone === "close" ? "≈ " : ""}{lead.text}
                </span>
              </div>
              <ol className="flex flex-col gap-1.5">
                {d.top.map((t, i) => (
                  <li key={t.id} className="flex flex-col gap-0.5">
                    <div className="flex items-baseline justify-between gap-2 text-caption">
                      <span className={clsx("truncate", i === 0 ? "font-semibold text-ink" : "text-ink")}>{t.label}</span>
                      <span className="nums shrink-0 text-ink-2">{pct(t.share)} · {formatCount(t.votes)}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-pill bg-sunken">
                      <div className="h-full rounded-pill" style={{ width: `${Math.max(1, t.share * 100)}%`, background: i === 0 ? "var(--seq-6)" : "var(--seq-4)" }} />
                    </div>
                  </li>
                ))}
              </ol>
              <p className="text-caption text-ink-2">
                Last 24 h: <span className="nums font-semibold text-ink">{formatCount(d.votes_d1)}</span> votes <Delta cur={d.votes_d1} prev={d.votes_d0} />
              </p>
            </article>
          );
        })}
      </div>
      <p className="text-caption text-ink-2">A lead is “clear” when the gap between the top two is larger than chance would explain at 95% (two-proportion test on these votes).</p>
    </Card>
  );
});

// --- colourways ---------------------------------------------------------------------------------

export const Colourways = memo(function Colourways({ pulse, demo }: { pulse: Pulse; demo: boolean }) {
  const colors = pulse.attributes.filter((a) => a.attr === "color");
  const garments = pulse.attributes.filter((a) => a.attr === "garment");
  if (colors.length === 0 && garments.length === 0) return null;
  return (
    <Card eyebrow="Merch demand" title="Colourway and garment by votes" aside={<DemoTag demo={demo} />} testId="insights-colourways">
      {colors.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {colors.map((c) => (
            <li key={c.value} className="flex items-center gap-3">
              <span aria-hidden className="h-6 w-6 shrink-0 rounded-pill shadow-[inset_0_0_0_1px_var(--line-2)]" style={{ background: c.hex ?? "var(--sunken)" }} />
              <span className="w-20 shrink-0 truncate text-label">{c.value}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-pill bg-sunken">
                <div className="h-full rounded-pill bg-[var(--seq-5)]" style={{ width: `${Math.max(1, c.share * 100)}%` }} />
              </div>
              <span className="nums w-24 shrink-0 text-right text-caption text-ink-2"><span className="font-semibold text-ink">{pct(c.share)}</span> · {formatCount(c.votes)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {garments.length > 0 ? (
        <p className="text-caption text-ink-2">
          Garment: {garments.map((g, i) => <span key={g.value}>{i ? " · " : ""}<span className="font-semibold text-ink">{g.value}</span> {pct(g.share)}</span>)}
        </p>
      ) : null}
      <p className="text-caption text-ink-2">Votes on every merch entry, grouped by the colour and garment the fan chose. A print run split by this share matches what fans voted for.</p>
    </Card>
  );
});

// --- fans in common -----------------------------------------------------------------------------

export const Overlap = memo(function Overlap({ pulse, demo }: { pulse: Pulse; demo: boolean }) {
  const o = pulse.overlap;
  if (!o) return null;
  return (
    <Card eyebrow="Booking and partners" title="Your fans also take part with" aside={<DemoTag demo={demo} />} testId="insights-overlap">
      {o.owners.length === 0 ? (
        <p className="text-body text-ink-2">No other brand shares at least {pulse.k} fans with you yet.</p>
      ) : (
        <ol className="flex flex-col divide-y divide-line">
          {o.owners.map((x) => (
            <li key={x.handle} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <Link href={`/u/${x.handle}`} className="block truncate text-label hover:underline">{x.display_name}</Link>
                <p className="text-caption capitalize text-ink-2">{x.kind}</p>
              </div>
              <div className="w-28 shrink-0">
                <div className="h-1.5 overflow-hidden rounded-pill bg-sunken">
                  <div className="h-full rounded-pill bg-[var(--seq-5)]" style={{ width: `${Math.max(2, (x.shared / Math.max(1, o.fans)) * 100)}%` }} />
                </div>
              </div>
              <span className="nums w-24 shrink-0 text-right text-caption text-ink-2"><span className="font-semibold text-ink">{pct(x.shared, o.fans)}</span> · {formatCount(x.shared)}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="text-caption text-ink-2">Share of your {formatCount(o.fans)} fans who also joined that account&apos;s Drops. Accounts with at least {pulse.k} fans in common.</p>
    </Card>
  );
});

// --- made real ----------------------------------------------------------------------------------

export const MadeReal = memo(function MadeReal({ pulse, demo }: { pulse: Pulse; demo: boolean }) {
  const made = pulse.drops.filter((d) => d.status === "made_real");
  return (
    <Card eyebrow="Outcomes" title="Made real" aside={<DemoTag demo={demo} />} testId="insights-made-real">
      {made.length === 0 ? (
        <p className="text-body text-ink-2">Nothing made real in this view yet. When you make a winner real, what fans shaped and how far it travelled shows here.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {made.map((d) => (
            <li key={d.id} className="flex flex-col gap-0.5 py-2">
              <Link href={`/d/${d.id}`} className="text-label hover:underline">{d.title}</Link>
              <p className="text-caption text-ink-2">
                Winner: <span className="font-semibold text-ink">{d.top[0]?.label ?? "–"}</span> · {formatCount(d.fans)} fans shaped it · {formatCount(d.votes)} votes · {formatCount(d.shares)} shares
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
});

// --- drops compared + export ---------------------------------------------------------------------

export const DropsTable = memo(function DropsTable({ pulse, demo }: { pulse: Pulse; demo: boolean }) {
  const drops = pulse.drops;
  if (drops.length < 2) return null;
  return (
    <Card eyebrow="Compare" title="Your Drops side by side" aside={<DemoTag demo={demo} />} testId="insights-drops-table" className="lg:col-span-2">
      <div className="-mx-4 overflow-x-auto px-4 lg:-mx-5 lg:px-5">
        <table className="w-full min-w-[640px] text-left text-caption">
          <thead className="text-ink-2">
            <tr className="border-b border-line">
              <th className="py-2 pr-3 font-medium">Drop</th>
              <th className="py-2 pr-3 text-right font-medium">Fans</th>
              <th className="py-2 pr-3 text-right font-medium">Votes</th>
              <th className="py-2 pr-3 text-right font-medium">Votes / fan</th>
              <th className="py-2 pr-3 text-right font-medium">Entries</th>
              <th className="py-2 pr-3 text-right font-medium">Shares</th>
              <th className="py-2 pr-3 font-medium">Last 24 h</th>
              <th className="py-2 font-medium">Leader</th>
            </tr>
          </thead>
          <tbody>
            {drops.map((d) => (
              <tr key={d.id} className="border-b border-line last:border-0">
                <td className="max-w-[220px] py-2 pr-3">
                  <Link href={`/d/${d.id}`} className="line-clamp-1 font-semibold text-ink hover:underline">{d.title}</Link>
                  <span className="text-ink-2">{TYPE_LABEL[d.type] ?? d.type} · {d.status.replace("_", " ")}</span>
                </td>
                <td className="nums py-2 pr-3 text-right">{formatCount(d.fans)}</td>
                <td className="nums py-2 pr-3 text-right">{formatCount(d.votes)}</td>
                <td className="nums py-2 pr-3 text-right">{d.fans ? (d.votes / d.fans).toFixed(1) : "–"}</td>
                <td className="nums py-2 pr-3 text-right">{formatCount(d.entries)}{d.remixes ? <span className="text-ink-2"> ({formatCount(d.remixes)} remix)</span> : null}</td>
                <td className="nums py-2 pr-3 text-right">{formatCount(d.shares)}</td>
                <td className="py-2 pr-3"><span className="nums">{formatCount(d.votes_d1)}</span> <Delta cur={d.votes_d1} prev={d.votes_d0} /></td>
                <td className="max-w-[200px] py-2"><span className="line-clamp-1">{d.top[0] ? `${d.top[0].label} · ${pct(d.top[0].share)}` : "–"}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
});

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The brief as CSV, built in the browser from the payload already on screen (no extra request). */
export function buildCsv(pulse: Pulse, overview: Overview, scopeName: string): string {
  const rows: unknown[][] = [];
  const demo = pulse.source !== "live";
  rows.push(["Drops insights brief", scopeName]);
  rows.push(["Generated", pulse.generated_at]);
  rows.push(["Source", demo ? "Demo data (seeded for the demo; describes no real audience)" : "Real people"]);
  rows.push(["Window from", pulse.period.since ?? "all time"]);
  rows.push([]);
  rows.push(["KPI", "This window", "Previous window", "Last 24 h", "24 h before"]);
  for (const [k, w] of Object.entries(pulse.kpis)) if (w) rows.push([k, w.cur, pulse.period.prev_since ? w.prev : "", w.d1, w.d0]);
  rows.push([]);
  rows.push(["Funnel step", "Fans"]);
  for (const [k, v] of Object.entries(pulse.funnel)) if (v !== null) rows.push([k, v]);
  rows.push([]);
  rows.push(["Drop", "Type", "Status", "Fans", "Votes", "Entries", "Remixes", "Shares", "Votes last 24 h", "Votes 24 h before", "Leader", "Leader share", "Runner-up", "Runner-up share", "Lead z"]);
  for (const d of pulse.drops) {
    rows.push([d.title, d.type, d.status, d.fans, d.votes, d.entries, d.remixes, d.shares, d.votes_d1, d.votes_d0,
      d.top[0]?.label ?? "", d.top[0]?.share ?? "", d.top[1]?.label ?? "", d.top[1]?.share ?? "", d.lead_z ?? ""]);
  }
  if (pulse.attributes.length) {
    rows.push([]);
    rows.push(["Merch attribute", "Value", "Votes", "Share"]);
    for (const a of pulse.attributes) rows.push([a.attr, a.value, a.votes, a.share]);
  }
  if (pulse.overlap?.owners.length) {
    rows.push([]);
    rows.push(["Fans also take part with", "Kind", "Shared fans", "Share of your fans"]);
    for (const o of pulse.overlap.owners) rows.push([o.display_name, o.kind, o.shared, (o.shared / Math.max(1, pulse.overlap.fans)).toFixed(4)]);
  }
  if (overview.cities.length) {
    rows.push([]);
    rows.push([`City (>= ${overview.k} consenting voters)`, "Country", "Votes", "Voters"]);
    for (const c of overview.cities) rows.push([c.city, c.country_code, c.votes, c.voters]);
  }
  rows.push([]);
  rows.push(["Series bucket (s)", pulse.series.bucket ?? ""]);
  rows.push(["Bucket start", "Votes", "Entries", "New fans"]);
  for (const p of pulse.series.points) rows.push(p);
  return rows.map((r) => r.map(csvCell).join(",")).join("\n");
}

export function ExportBar({ pulse, overview, scopeName }: { pulse: Pulse; overview: Overview; scopeName: string }) {
  const download = () => {
    const blob = new Blob([buildCsv(pulse, overview, scopeName)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `drops-insights-${(overview.scope?.handle ?? "all").replace(/[^a-z0-9-]/gi, "")}-${pulse.generated_at.slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden" data-testid="insights-export">
      <button type="button" onClick={download} className="inline-flex h-9 items-center rounded-pill bg-ink px-4 text-chip text-paper">Download CSV</button>
      <button type="button" onClick={() => window.print()} className="inline-flex h-9 items-center rounded-pill bg-sunken px-4 text-chip text-ink shadow-[inset_0_0_0_1px_var(--line-2)]">Print brief</button>
    </div>
  );
}

// --- the headline (templated from the numbers, never generated) ----------------------------------

export function headlines(pulse: Pulse, window: TimeWindow): string[] {
  const out: string[] = [];
  const v = pulse.kpis.votes;
  if (window === "all") {
    if (v.d1 + v.d0 > 0) {
      const ch = v.d0 ? Math.round(((v.d1 - v.d0) / v.d0) * 100) : null;
      out.push(`${formatCount(v.d1)} votes in the last 24 h${ch === null ? "" : `, ${ch >= 0 ? "up" : "down"} ${Math.abs(ch)}% on the 24 h before`}.`);
    }
  } else if (v.cur + v.prev > 0) {
    const ch = v.prev ? Math.round(((v.cur - v.prev) / v.prev) * 100) : null;
    out.push(`${formatCount(v.cur)} votes in this window${ch === null ? "" : `, ${ch >= 0 ? "up" : "down"} ${Math.abs(ch)}% on the one before`}.`);
  }
  const top = pulse.drops.find((d) => d.votes >= 30 && d.top.length >= 2);
  if (top) {
    const lead = leadLabel(top);
    out.push(`“${top.top[0].label}” leads “${top.title}” with ${pct(top.top[0].share)} of votes; ${lead.tone === "clear" ? "a clear lead" : lead.tone === "close" ? "too close to call" : "too early to call"}.`);
  }
  const o = pulse.overlap?.owners[0];
  if (o && pulse.overlap) out.push(`${pct(o.shared, pulse.overlap.fans)} of your fans also take part in ${o.display_name}'s Drops.`);
  const nf = pulse.kpis.new_fans;
  if (out.length < 3 && pulse.kpis.fans.cur > 0) out.push(`${formatCount(nf.cur)} of ${formatCount(pulse.kpis.fans.cur)} fans in this window are new to you.`);
  return out.slice(0, 3);
}

export function SeededNote({ pulse }: { pulse: Pulse }) {
  const { rows, seeded_rows } = pulse.seeded;
  if (rows === 0) return null;
  const real = rows - seeded_rows;
  if (pulse.source === "live") return <p className="text-caption text-ink-2">Real people: every number here comes from real accounts.</p>;
  return (
    <p className="text-caption text-ink-2" data-testid="insights-seeded">
      Demo data: {pct(seeded_rows, rows)} of the {formatCount(rows)} votes and entries in this view come from seeded demo profiles
      {real > 0 ? `; ${formatCount(real)} from real people who tried it` : ""}. The numbers show how the product reads a real audience; they do not describe one.
    </p>
  );
}

export function PulseEmpty({ owner }: { owner: boolean }) {
  return (
    <EmptyState title={owner ? "Your first Drop's numbers land here" : "No activity in this view yet"}
      body={owner
        ? "Open a Drop and share it. As fans vote, enter and remix, this page shows who joined, what they chose, where they are and whether they come back, updated every minute."
        : "Widen the time window or pick another Drop."} />
  );
}

export function usePulseHeadlines(pulse: Pulse | undefined, window: TimeWindow) {
  return useMemo(() => (pulse ? headlines(pulse, window) : []), [pulse, window]);
}

export { countryName };
