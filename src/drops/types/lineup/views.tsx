"use client";

/** How a `lineup` pick looks: the festival poster, and the booking card once real. */
import clsx from "clsx";
import { useState } from "react";
import { Segmented } from "@/components/ui/Bits";
import { Stamp } from "@/components/ui/Stamp";
import { isDemoConcept, proofText } from "@/drops/types/shared/credits";
import { CreditList, FullPanel } from "@/drops/types/shared/ui";
import type { EntryViewProps, RealViewProps } from "@/drops/types/types";
import { squash } from "@/drops/types/shared/text";
import type { Drop } from "@/lib/types";
import { ActImage, signalTiles } from "./acts";
import { LineupPoster } from "./board";
import { bookedLabel, findCandidate, slotParts, type LineupConfig, type LineupEntry } from "./model";
import { PosterArt } from "./poster";
import { OnSite } from "./site";
import { useLineupView } from "./view";
import { actSignals, bareAct, leadingActs, useLineupSignals } from "./signals";

/** The create sheet's hero (live) shows the chosen view; every other Preview is the 2D poster, never a WebGL context. */
function LivePreview(props: EntryViewProps<LineupConfig, LineupEntry>) {
  const { view } = useLineupView();
  const { drop, payload } = props;
  if (view !== "poster" && payload.artist.trim() !== "") {
    return <OnSite config={drop.config} artist={payload.artist} poster={payload.poster} object={view} demo={isDemoConcept(drop)} className="h-full min-h-40 w-full" />;
  }
  return <PosterArt config={drop.config} poster={payload.poster} artist={payload.artist} author={props.author?.handle} demo={isDemoConcept(drop)} stamped
    className="h-full min-h-40 w-full rounded-[inherit]" />;
}

export function Preview(props: EntryViewProps<LineupConfig, LineupEntry>) {
  const { drop, payload, author, stamped, live } = props;
  if (live) return <LivePreview {...props} />;
  return (
    <PosterArt config={drop.config} poster={payload.poster} artist={payload.artist} author={author?.handle} demo={isDemoConcept(drop)} stamped={stamped}
      className="h-full min-h-40 w-full rounded-[inherit]" />
  );
}

/** One serif sentence for the posted moment: "Sunday, 01:30. ZORMAR on the Beach Stage." */
function PickSentence({ config, artist, real }: { config: LineupConfig; artist: string; real: boolean }) {
  const { day, time } = slotParts(config.slot);
  const start = time.split(/[–-]/)[0];
  return (
    <p data-testid="lineup-sentence" className={clsx("text-real", real ? "text-win" : "text-ink")}>
      {[day, start].filter(Boolean).join(", ")}{day || start ? ". " : ""}<em>{artist}</em> on the {config.stage || "stage"}.
    </p>
  );
}

export function Full(props: EntryViewProps<LineupConfig, LineupEntry>) {
  const { drop, payload } = props;
  const config = drop.config;
  // The posted moment opens on the globe powering on with the pick; the poster is one tap away.
  const [view, setView] = useState<"globe" | "poster">("globe");
  return (
    <div className="flex flex-col gap-3">
      <Segmented label="See it" value={view} onChange={setView}
        options={[{ value: "globe", label: "On the globe", testId: "lineup-full-globe" }, { value: "poster", label: "Poster", testId: "lineup-full-poster" }]} />
      <div className="aspect-[4/5] w-full overflow-hidden rounded-card shadow-art">
        {view === "globe"
          ? <OnSite config={config} artist={payload.artist} poster={payload.poster} object="globe" demo={isDemoConcept(drop)} className="h-full w-full" />
          : <Preview {...props} />}
      </div>
      <PickSentence config={config} artist={payload.artist} real={!!drop.made_real && !isDemoConcept(drop)} />
      <FullPanel>
        <p className="font-mono text-mono uppercase text-ink-2">{[config.stage, config.slot].filter(Boolean).join(" · ")}</p>
        {payload.reason ? <p className="text-quote">&ldquo;{payload.reason}&rdquo;</p> : null}
        <PickSignals drop={drop} artist={payload.artist} />
      </FullPanel>
    </div>
  );
}

/** The picked act on the entry page: the owner's facts and the fans' numbers for it, as on its card. */
function PickSignals({ drop, artist }: { drop: Drop<LineupConfig>; artist: string }) {
  const signals = useLineupSignals(drop.id);
  const config = drop.config;
  const act = actSignals(config, signals.data).find((a) => squash(a.name) === squash(artist)) ?? bareAct(artist, findCandidate(config, artist));
  const facts = [act.candidate?.set, act.candidate?.home].filter(Boolean).join(" · ");
  const tiles = signalTiles(act, config, signals.isLoading);
  return (
    <div data-testid="lineup-pick-signals" className="flex flex-col gap-2.5 border-t border-line pt-3">
      <div className="flex items-center gap-3">
        <ActImage act={act} size={44} />
        <div className="min-w-0">
          <p className="break-words font-display text-[1.25rem] uppercase leading-6">{act.name}</p>
          {facts ? <p className="font-mono text-mono uppercase text-ink-2">{facts}</p> : null}
        </div>
      </div>
      <dl className={clsx("grid gap-1.5", tiles.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
        {tiles.map((t) => (
          <div key={t.key} className="flex min-w-0 flex-col gap-0.5 rounded-tag bg-sunken px-2.5 py-2">
            <dt className="text-[0.625rem] font-bold uppercase leading-3 tracking-[0.09em] text-ink-2">{t.label}</dt>
            <dd className={clsx("nums font-display text-[1.25rem] leading-6", t.muted ? "text-ink-3" : "text-ink")}>{t.value}</dd>
            <dd className="break-words text-[0.6875rem] leading-[0.875rem] text-ink-2">{t.sub}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Made real: the announcement. The booked act headlines the fans' lineup; the reason and the credits follow. */
export function RealView({ drop, payload, chain }: RealViewProps<LineupConfig, LineupEntry>) {
  const demo = isDemoConcept(drop);
  const config = drop.config;
  const signals = useLineupSignals(drop.id);
  const acts = leadingActs(actSignals(config, signals.data));
  const head = acts.find((a) => squash(a.name) === squash(payload.artist)) ?? bareAct(payload.artist, findCandidate(config, payload.artist));
  return (
    <div data-testid="lineup-real" className="flex flex-col gap-3">
      <div className="aspect-[4/3] w-full overflow-hidden rounded-card shadow-art">
        <OnSite config={config} artist={payload.artist} poster={payload.poster} object="globe" demo={demo} className="h-full w-full" />
      </div>
      <PickSentence config={config} artist={payload.artist} real={!demo} />
      <LineupPoster config={config} acts={acts.some((a) => a === head) ? acts : [head, ...acts]} headliner={head} state={demo ? "concept" : "booked"}
        totalVotes={signals.data?.total_votes ?? 0} demo={signals.data?.demo ?? demo} />
      <div className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className={clsx("text-micro uppercase", demo ? "text-ink-2" : "text-win")}>{demo ? "Demo concept" : "Booked"}</span>
            <p className="break-words font-display text-display-m">{payload.artist}</p>
            <p className="text-body text-ink-2">{[config.festival, config.stage, config.slot].filter(Boolean).join(" · ")}</p>
          </div>
          {demo ? null : <Stamp size={64} />}
        </div>
        <p className="text-body">{demo ? "The fans' pick for a demo concept. No booking is claimed." : proofText(drop) ?? bookedLabel(drop, payload.artist)}</p>
        {payload.reason ? <p className="text-quote text-ink-2">&ldquo;{payload.reason}&rdquo;</p> : null}
        <CreditList chain={chain} by="picked by" />
        <p className="font-mono text-mono text-ink-2">WITH {drop.participants_count} FANS</p>
      </div>
    </div>
  );
}
