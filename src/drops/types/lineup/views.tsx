"use client";

/** How a `lineup` pick looks: the festival poster, and the booking card once real. */
import { Stamp } from "@/components/ui/Stamp";
import { isDemoConcept, proofText } from "@/drops/types/shared/credits";
import { CreditList, FullPanel } from "@/drops/types/shared/ui";
import type { EntryViewProps, RealViewProps } from "@/drops/types/types";
import { bookedLabel, type LineupConfig, type LineupEntry } from "./model";
import { PosterArt } from "./poster";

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

export function RealView({ drop, payload, chain }: RealViewProps<LineupConfig, LineupEntry>) {
  const demo = isDemoConcept(drop);
  const config = drop.config;
  return (
    <div data-testid="lineup-real" className="relative overflow-hidden rounded-card bg-surface shadow-1">
      <div className="relative aspect-[4/5] w-full">
        <PosterArt config={config} poster={payload.poster} artist={payload.artist} demo={demo} className="h-full w-full" />
        {demo ? null : <div className="absolute right-3 top-3 rounded-pill bg-paper p-1"><Stamp size={72} /></div>}
      </div>
      <div className="flex flex-col gap-3 p-4">
        <span className="text-micro uppercase text-volt">{demo ? "Demo concept" : "Booked"}</span>
        <div>
          <p className="font-display text-display-m">{payload.artist}</p>
          <p className="text-body text-ink-2">{[config.festival, config.stage, config.slot].filter(Boolean).join(" · ")}</p>
        </div>
        <p className="text-body">{demo ? "The fans' pick for a demo concept. No booking is claimed." : proofText(drop) ?? bookedLabel(drop, payload.artist)}</p>
        {payload.reason ? <p className="text-quote text-ink-2">&ldquo;{payload.reason}&rdquo;</p> : null}
        <CreditList chain={chain} by="picked by" />
        <p className="font-mono text-mono text-ink-2">WITH {drop.participants_count} FANS</p>
      </div>
    </div>
  );
}
