"use client";

/**
 * The result, typeset like a festival announcement but read as what it is, the fans' vote: the
 * leader large, every other name with its share, the day, stage and time; under it the standings
 * that back every name with Drops' own numbers, and for the festival (or anyone, on a demo
 * concept) the booking brief: the top 3 acts by fans, new audience, cities and the fans' best
 * reasons. Once made real, the booked act headlines.
 */
import clsx from "clsx";
import type { CSSProperties } from "react";
import Link from "next/link";
import { Skeleton } from "@/components/ui/States";
import { squash } from "@/drops/types/shared/text";
import type { Drop } from "@/lib/types";
import { ActImage } from "./acts";
import { slotParts, type LineupConfig } from "./model";
import { actSignals, freshness, leadingActs, pct, useLineupSignals, type ActSignal, type LineupSignals } from "./signals";

const fmt = (n: number) => n.toLocaleString("en");
const cq = (v: number, maxPx: number, minPx = 11): CSSProperties => ({ fontSize: `clamp(${minPx}px, ${v}cqw, ${maxPx}px)` });

/** Names in one tier: no name ever breaks inside; the row wraps between names. */
function Tier({ acts, size, maxPx, className, shares }: { acts: ActSignal[]; size: number; maxPx: number; className?: string; shares: boolean }) {
  if (acts.length === 0) return null;
  return (
    <p className={clsx("flex flex-wrap items-baseline justify-center gap-x-[0.45em] gap-y-[0.1em] font-display uppercase leading-[1.02]", className)} style={cq(size, maxPx)}>
      {acts.map((a, i) => (
        <span key={a.name} className="inline-flex items-baseline gap-x-[0.45em]">
          {i > 0 ? <span aria-hidden className="text-[0.5em] opacity-60">•</span> : null}
          <span className="whitespace-nowrap">{a.name}{shares ? <span className="nums ml-[0.3em] font-mono text-[0.5em] tracking-normal opacity-75">{pct(a.share)}</span> : null}</span>
        </span>
      ))}
    </p>
  );
}

export function LineupPoster({ config, acts, headliner, state, totalVotes, demo, updated }: {
  config: LineupConfig; acts: ActSignal[]; headliner: ActSignal | null; state: "live" | "final" | "booked" | "concept"; totalVotes: number; demo: boolean;
  updated?: string;
}) {
  const vote = state !== "booked";
  const shares = vote && totalVotes > 0;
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
        <Tier acts={rest.slice(0, 2)} size={8} maxPx={52} shares={shares} />
        <Tier acts={rest.slice(2, 5)} size={5.6} maxPx={36} className="text-cream/90" shares={shares} />
        <Tier acts={rest.slice(5, 9)} size={4.2} maxPx={26} className="text-cream/80" shares={shares} />
        {unpicked > 0 && state === "live" ? <p className="font-mono uppercase tracking-[0.1em] text-cream/70" style={cq(2.4, 12)}>+ {unpicked} more in the pool, not picked yet</p> : null}
        <span aria-hidden className="mt-[1cqw] h-px w-full bg-cream/30" />
        <div className="flex w-full flex-wrap items-end justify-between gap-x-3 gap-y-1">
          <span data-testid={demo || state === "concept" ? "lineup-vote-mark" : undefined} className="border border-cream px-[0.6em] py-[0.25em] font-display uppercase leading-none" style={cq(3, 16)}>
            {demo || state === "concept" ? "Fans' vote" : "Picked by the fans"}
          </span>
          <span className="nums font-mono uppercase tracking-[0.06em] text-cream/80" style={cq(2.3, 12)}>
            {fmt(totalVotes)} vote{totalVotes === 1 ? "" : "s"} · {state === "live" ? updated ?? "live" : state === "booked" ? "booked" : "final"}{demo || state === "concept" ? " · demo data" : ""}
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
            <span className="block text-[0.6875rem] leading-4 text-ink-2">{pct(a.share)} · {a.voters !== null ? `${fmt(a.voters)} fans` : `${a.picks} pick${a.picks === 1 ? "" : "s"}`}</span>
          </span>
        </li>
      ))}
      {acts.length > limit ? <li className="px-3 py-2 text-caption text-ink-2">+ {acts.length - limit} more picked</li> : null}
    </ol>
  );
}

/** One number in the brief: micro label, big tabular value, a caption saying what it counts. */
function Fig({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-[0.625rem] font-bold uppercase leading-3 tracking-[0.09em] text-ink-2">{label}</dt>
      <dd className="nums font-display text-[1.375rem] leading-6">{value}</dd>
      <dd className="break-words text-[0.6875rem] leading-[0.875rem] text-ink-2">{sub}</dd>
    </div>
  );
}

/**
 * The festival's booking brief: what no streaming dashboard gives them. The top 3 acts by fans,
 * how many of those fans are new to the festival, where they are, and the fans' best reasons, each
 * linked to its entry. Shown where insights may show (the Drop's owner, or a demo concept).
 */
export function BookingBrief({ acts, s, festival }: { acts: ActSignal[]; s: LineupSignals; festival: string }) {
  const top = [...acts].sort((a, b) => (b.voters ?? 0) - (a.voters ?? 0) || b.votes - a.votes).slice(0, 3);
  if (top.length === 0) return null;
  // One factual read of the shortlist: who leads on fans, and who brings the most new audience.
  const lead = top[0].voters !== null ? top[0] : null;
  const newShare = (a: ActSignal) => (a.newVoters !== null && a.voters ? a.newVoters / a.voters : -1);
  const fresh = [...top].sort((a, b) => newShare(b) - newShare(a))[0];
  return (
    <section data-testid="lineup-brief" aria-label="Booking brief" className="@container flex flex-col gap-3 rounded-card bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line)] sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="font-serif text-title">Booking brief</h3>
        <span className="text-caption text-ink-2">{s.demo ? `What ${festival} sees` : "Only you see this"}</span>
      </div>
      {lead ? (
        <p data-testid="lineup-brief-read" className="text-body">
          <b className="font-semibold">{lead.name}</b> leads with {fmt(lead.voters ?? 0)} fans
          {lead.newVoters !== null && lead.voters ? <>; {pct(lead.newVoters / lead.voters)} of them have never joined a {festival} Drop</> : null}.
          {fresh && fresh !== lead ? <> Newest audience: <b className="font-semibold">{fresh.name}</b> ({pct((fresh.newVoters ?? 0) / (fresh.voters ?? 1))} new).</> : null}
        </p>
      ) : null}
      <p className="text-caption text-ink-2">Top {top.length} acts by fans, counted once each (a fan has 3 votes). Cities from 10 voters each.</p>
      {/* Three columns only when the brief itself is wide: on desktop it often sits in a narrow side column. */}
      <ol className="grid gap-3 @3xl:grid-cols-3">
        {top.map((a, i) => {
          const geo = a.geoVoters ?? 0;
          return (
            <li key={a.name} data-testid="lineup-brief-act" className="flex min-w-0 flex-col gap-3 rounded-field bg-sunken p-3.5">
              <div className="flex items-center gap-3">
                <span className={clsx("nums flex size-7 shrink-0 items-center justify-center rounded-pill font-display text-[1rem] leading-none text-rank-ink", ["bg-rank-1", "bg-rank-2", "bg-rank-3"][i])}>{i + 1}</span>
                <ActImage act={a} size={40} />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-sans text-[1.0625rem] font-semibold leading-6">{a.name}</span>
                  {[a.candidate?.set, a.candidate?.home].filter(Boolean).length ? <span className="truncate text-[0.6875rem] uppercase leading-4 tracking-[0.04em] text-ink-2">{[a.candidate?.set, a.candidate?.home].filter(Boolean).join(" · ")}</span> : null}
                </span>
              </div>
              <dl className="grid grid-cols-3 gap-2">
                <Fig label="Fans" value={a.voters !== null ? fmt(a.voters) : "<10"} sub="different people" />
                <Fig label="New audience" value={a.newVoters !== null && a.voters ? pct(a.newVoters / a.voters) : "—"} sub={a.newVoters !== null ? `${fmt(a.newVoters)} new to ${festival}` : "Under 10 fans"} />
                <Fig label="Votes" value={fmt(a.votes)} sub={`${pct(a.share)} of all`} />
              </dl>
              <div className="flex flex-col gap-1">
                <span className="text-micro uppercase text-ink-2">Where their voters are</span>
                <p className="nums text-[0.8125rem] leading-5">
                  {a.cities && a.cities.length && geo ? a.cities.slice(0, 3).map((c) => `${c.city} ${pct(c.n / geo)}`).join(" · ") : "Not enough data yet"}
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-micro uppercase text-ink-2">The fans&rsquo; best reasons</span>
                {/* "Best" means voted for: a reason nobody has voted on yet stays in Entries. */}
                {a.reasons.some((r) => r.votes > 0) ? (
                  <ul className="flex flex-col gap-2">
                    {a.reasons.filter((r) => r.votes > 0).map((r) => (
                      <li key={r.id}>
                        <Link href={`/e/${r.id}`} data-testid="lineup-brief-reason" data-entry={r.id} className="block rounded-field text-[0.8125rem] leading-5 hover:text-ink">
                          <span className="break-words">&ldquo;{r.reason}&rdquo;</span>
                          <span className="nums mt-0.5 block text-[0.6875rem] leading-4 text-ink-2">@{r.handle} · {fmt(r.votes)} vote{r.votes === 1 ? "" : "s"}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-caption text-ink-2">No voted reasons yet.</p>}
              </div>
            </li>
          );
        })}
      </ol>
      <p data-testid="lineup-brief-decision" className="border-t border-line pt-3 text-caption text-ink-2">
        Book one with Make it real, with proof: every fan who took part gets the news.
      </p>
    </section>
  );
}

/** The Drop page's board: the fans' vote so far (or final), the standings, then the brief. */
export function Board({ drop }: { drop: Drop<LineupConfig> }) {
  const signals = useLineupSignals(drop.id);
  const config = drop.config;
  const s = signals.data;
  const acts = leadingActs(actSignals(config, s));
  const state = drop.status === "live" || drop.status === "finalists" ? "live" : "final";
  if (signals.isError || (s && acts.length === 0)) return null;
  const festival = s?.festival?.display_name ?? (config.festival || "The festival");
  const updated = freshness(s?.generated_at);
  const topEntry = s?.top_entry ?? null;
  const split = topEntry && acts[0] && squash(topEntry.artist) !== squash(acts[0].name);
  return (
    <section id="lineup" aria-label="The fans' vote" data-testid="lineup-board" className="flex scroll-mt-20 flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        <h2 className="font-serif text-title">{state === "live" ? "The fans\u2019 lineup so far" : "The fans\u2019 lineup"}</h2>
        <span className="text-caption text-ink-2">{state === "live" ? `Acts by votes on their picks · ${updated}` : "Acts by votes on their picks"}</span>
      </div>
      {signals.isLoading || !s ? <Skeleton className="h-[420px] w-full rounded-card" /> : (
        <>
          <LineupPoster config={config} acts={acts} headliner={acts[0] ?? null} state={state} totalVotes={s.total_votes} demo={s.demo} updated={updated} />
          {split && topEntry ? (
            <p data-testid="lineup-top-entry" className="rounded-field bg-sunken px-3.5 py-2.5 text-caption text-ink-2">
              <b className="font-semibold text-ink">Top entry: {topEntry.artist}</b> by <Link href={`/e/${topEntry.id}`} className="underline underline-offset-2">@{topEntry.handle}</Link> ({fmt(topEntry.votes)} votes). The Drop&rsquo;s rule picks one entry; this board adds up every pick of an act.
            </p>
          ) : null}
          <Standings acts={acts} />
          {s.cities_visible ? <BookingBrief acts={acts} s={s} festival={festival} /> : null}
        </>
      )}
    </section>
  );
}
