"use client";

/** How a `lineup` pick looks: the festival poster, and the booking card once real. */
import clsx from "clsx";
import { Stamp } from "@/components/ui/Stamp";
import { isDemoConcept, proofText } from "@/drops/types/shared/credits";
import { CreditList, FullPanel } from "@/drops/types/shared/ui";
import type { EntryViewProps, RealViewProps } from "@/drops/types/types";
import { squash } from "@/drops/types/shared/text";
import { LineupPoster } from "./board";
import { bookedLabel, findCandidate, type LineupConfig, type LineupEntry } from "./model";
import { PosterArt } from "./poster";
import { actSignals, bareAct, leadingActs, useLineupSignals } from "./signals";

export function Preview({ drop, payload, author, stamped }: EntryViewProps<LineupConfig, LineupEntry>) {
  return (
    <PosterArt config={drop.config} poster={payload.poster} artist={payload.artist} author={author?.handle} demo={isDemoConcept(drop)} stamped={stamped}
      className="h-full min-h-40 w-full rounded-[inherit]" />
  );
}

export function Full(props: EntryViewProps<LineupConfig, LineupEntry>) {
  const { drop, payload } = props;
  const config = drop.config;
  return (
    <div className="flex flex-col gap-3">
      <div className="aspect-[4/5] w-full overflow-hidden rounded-card shadow-art">
        <Preview {...props} />
      </div>
      <FullPanel>
        <p className="font-mono text-mono uppercase text-ink-2">{[config.stage, config.slot].filter(Boolean).join(" · ")}</p>
        {payload.reason ? <p className="text-quote">&ldquo;{payload.reason}&rdquo;</p> : null}
      </FullPanel>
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
