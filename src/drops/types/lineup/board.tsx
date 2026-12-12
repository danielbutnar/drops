"use client";

/**
 * The result as a festival announcement: the fans' lineup for the slot, typeset like a poster
 * (headliner, then tiers that shrink), with the day, stage and time; and under it the standings
 * that back every name with Drops' own numbers. Live while the Drop is open, final once it ends;
 * once made real, the booked act headlines.
 */
import clsx from "clsx";
import type { CSSProperties } from "react";
import { Skeleton } from "@/components/ui/States";
import type { Drop } from "@/lib/types";
import { slotParts, type LineupConfig } from "./model";
import { actSignals, leadingActs, pct, useLineupSignals, type ActSignal } from "./signals";

const fmt = (n: number) => n.toLocaleString("en");
const cq = (v: number, maxPx: number, minPx = 11): CSSProperties => ({ fontSize: `clamp(${minPx}px, ${v}cqw, ${maxPx}px)` });

/** Names in one tier: no name ever breaks inside; the row wraps between names. */
function Tier({ acts, size, maxPx, className }: { acts: ActSignal[]; size: number; maxPx: number; className?: string }) {
  if (acts.length === 0) return null;
  return (
    <p className={clsx("flex flex-wrap items-baseline justify-center gap-x-[0.45em] gap-y-[0.1em] font-display uppercase leading-[1.02]", className)} style={cq(size, maxPx)}>
      {acts.map((a, i) => (
        <span key={a.name} className="inline-flex items-baseline gap-x-[0.45em]">
          {i > 0 ? <span aria-hidden className="text-[0.5em] opacity-60">•</span> : null}
          <span className="whitespace-nowrap">{a.name}</span>
        </span>
      ))}
    </p>
  );
}

export function LineupPoster({ config, acts, headliner, state, totalVotes, demo }: {
  config: LineupConfig; acts: ActSignal[]; headliner: ActSignal | null; state: "live" | "final" | "booked" | "concept"; totalVotes: number; demo: boolean;
}) {
  const { day, date, time, label } = slotParts(config.slot);
  const rest = acts.filter((a) => a !== headliner);
  const head = headliner?.name ?? "";
  const headSize = Math.min(19, 92 / Math.max(5, head.length * 0.52));
  const unpicked = config.candidates.length - acts.length;
  return (
    <div data-testid="lineup-poster" data-type="lineup" className="art relative isolate overflow-hidden rounded-card text-cream shadow-art [container-type:inline-size]">
      <div className="relative flex flex-col items-center gap-[2.4cqw] px-[6cqw] pb-[5cqw] pt-[6cqw] text-center">
        <p className="font-display uppercase leading-[0.92]" style={cq(8.5, 56, 22)}>{config.festival || "The festival"}</p>
        {config.location || config.dates ? (
          <p className="font-mono uppercase tracking-[0.08em] text-cream/80" style={cq(2.6, 14)}>{[config.location, config.dates].filter(Boolean).join(" · ")}</p>
        ) : null}
        <span aria-hidden className="my-[1cqw] h-px w-full bg-cream/30" />
        <p className="flex flex-wrap items-center justify-center gap-x-[1.6cqw] gap-y-1 font-mono uppercase tracking-[0.1em]" style={cq(2.8, 15)}>
          {day ? <span className="rounded-tag bg-cream px-[0.5em] font-bold text-paper">{day}</span> : null}
          {[date, config.stage, time].filter(Boolean).map((part, i) => (
            <span key={part} className="inline-flex items-center gap-x-[1.6cqw]">{i > 0 ? <span aria-hidden className="opacity-50">|</span> : null}<span className="nums">{part}</span></span>
          ))}
        </p>
        {label ? <p className="font-mono uppercase tracking-[0.18em] text-cream/80" style={cq(2.6, 14)}>{label}</p> : null}
        {headliner ? (
          <div className="flex w-full flex-col items-center gap-[1.2cqw] py-[1.5cqw]">
            <p data-testid="lineup-headliner" className="max-w-full break-words font-display uppercase leading-[0.86]" style={{ fontSize: `clamp(30px, ${headSize}cqw, 132px)` }}>{head}</p>
            <p className={clsx("font-mono uppercase tracking-[0.12em]", state === "booked" ? "text-win" : "text-rank-1")} style={cq(2.5, 13)}>
              {state === "booked" ? "Booked · the fans' pick" : state === "concept" ? "The fans' pick · demo concept" : `${state === "live" ? "Leading" : "Most votes"} · ${pct(headliner.share)} of votes`}
            </p>
          </div>
        ) : null}
        <Tier acts={rest.slice(0, 2)} size={8} maxPx={52} />
        <Tier acts={rest.slice(2, 5)} size={5.6} maxPx={36} className="text-cream/90" />
        <Tier acts={rest.slice(5, 9)} size={4.2} maxPx={26} className="text-cream/80" />
        {unpicked > 0 && state === "live" ? <p className="font-mono uppercase tracking-[0.1em] text-cream/70" style={cq(2.4, 12)}>+ {unpicked} more in the pool, not picked yet</p> : null}
        <span aria-hidden className="mt-[1cqw] h-px w-full bg-cream/30" />
        <div className="flex w-full flex-wrap items-end justify-between gap-x-3 gap-y-1">
          <span className="border border-cream px-[0.6em] py-[0.25em] font-display uppercase leading-none" style={cq(3, 16)}>Picked by the fans</span>
          <span className="nums font-mono uppercase tracking-[0.06em] text-cream/80" style={cq(2.3, 12)}>
            {fmt(totalVotes)} vote{totalVotes === 1 ? "" : "s"} · {state === "live" ? "live standings" : state === "booked" ? "booked" : "final"}{demo || state === "concept" ? " · demo data" : ""}
          </span>
        </div>
      </div>
    </div>
  );
}

/** The numbers under the poster: place, act, picks, votes and share, the podium in metals. */
export function Standings({ acts, limit = 6 }: { acts: ActSignal[]; limit?: number }) {
  const top = acts[0]?.votes ?? 0;
  const shown = acts.slice(0, limit);
  return (
    <ol data-testid="lineup-standings" className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-[inset_0_0_0_1px_var(--line)]">
      {shown.map((a, i) => (
        <li key={a.name} className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2.5">
          <span className="flex justify-center">
            {i < 3
              ? <span className={clsx("nums flex size-7 items-center justify-center rounded-pill font-display text-[1rem] leading-none text-rank-ink", ["bg-rank-1", "bg-rank-2", "bg-rank-3"][i])}>{i + 1}</span>
              : <span className="nums font-mono text-[0.9375rem] text-rank-n">{i + 1}</span>}
          </span>
          <span className="min-w-0">
            <span className="block break-words font-display text-[1.125rem] uppercase leading-5">{a.name}</span>
            <span className="mt-1 block h-1 overflow-hidden rounded-pill bg-sunken" aria-hidden>
              <span className={clsx("block h-full rounded-pill", i === 0 ? "bg-rank-1" : "bg-ink-2")} style={{ width: `${top > 0 ? Math.max(3, (a.votes / top) * 100) : 0}%` }} />
            </span>
          </span>
          <span className="nums text-right">
            <span className={clsx("block font-mono text-[0.9375rem] font-bold leading-5", i === 0 ? "text-rank-1" : "text-ink")}>{fmt(a.votes)}</span>
            <span className="block text-[0.6875rem] leading-4 text-ink-2">{pct(a.share)} · {a.picks} pick{a.picks === 1 ? "" : "s"}</span>
          </span>
        </li>
      ))}
      {acts.length > limit ? <li className="px-3 py-2 text-caption text-ink-2">+ {acts.length - limit} more picked</li> : null}
    </ol>
  );
}

/** The Drop page's board: the fans' lineup so far (or final), then the standings. */
export function Board({ drop }: { drop: Drop<LineupConfig> }) {
  const signals = useLineupSignals(drop.id);
  const config = drop.config;
  const acts = leadingActs(actSignals(config, signals.data));
  const state = drop.status === "live" || drop.status === "finalists" ? "live" : "final";
  if (signals.isError || (signals.data && acts.length === 0)) return null;
  return (
    <section id="lineup" aria-label="The fans' lineup" data-testid="lineup-board" className="flex scroll-mt-20 flex-col gap-3">
      <div className="flex items-end justify-between gap-3">
        <h2 className="font-serif text-title">{state === "live" ? "The fans' lineup so far" : "The fans' lineup"}</h2>
        <span className="text-caption text-ink-2">by votes on picks</span>
      </div>
      {signals.isLoading ? <Skeleton className="h-[420px] w-full rounded-card" /> : (
        <>
          <LineupPoster config={config} acts={acts} headliner={acts[0] ?? null} state={state} totalVotes={signals.data?.total_votes ?? 0} demo={signals.data?.demo ?? false} />
          <Standings acts={acts} />
        </>
      )}
    </section>
  );
}
