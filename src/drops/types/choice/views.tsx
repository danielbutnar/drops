"use client";

/** How a `choice` call looks: the club's big screen at the moment, and the "played" card once real. */
import clsx from "clsx";
import { Stamp } from "@/components/ui/Stamp";
import { DemoTag, FitOrHide, PosterWord, StageLayer } from "@/drops/types/line/views";
import { isDemoConcept, proofText } from "@/drops/types/shared/credits";
import { hash } from "@/drops/types/shared/text";
import { CreditList, FullPanel, STAMP_ZONE } from "@/drops/types/shared/ui";
import type { EntryViewProps, RealViewProps } from "@/drops/types/types";
import { calledLabel, momentClock, splitOption, type ChoiceConfig, type ChoiceEntry } from "./model";

export function Preview({ drop, payload, author, stamped }: EntryViewProps<ChoiceConfig, ChoiceEntry>) {
  const config = drop.config;
  const clock = momentClock(config.moment);
  const { act, song } = splitOption(payload.option_label.trim() || "Your call");
  const demo = isDemoConcept(drop);
  return (
    <div data-type="choice" className="art @container h-full min-h-40 w-full rounded-[inherit]">
      <StageLayer seed={hash(drop.id)} />
      <div className="relative flex h-full flex-col">
        <div className={clsx("flex items-start gap-2 px-3 pt-3 @max-[220px]:hidden", stamped ? `justify-start ${STAMP_ZONE}` : "justify-between")}>
          <span className="truncate rounded-tag bg-ink px-2 py-1 font-display text-[0.8125rem] uppercase leading-4 tracking-[0.04em] text-paper">{config.event ? config.event.replace(/\s*\(.*\)\s*/g, "") : "The call"}</span>
          {demo ? <DemoTag /> : null}
        </div>
        <FitOrHide className="pt-3">
          <div className="w-full shrink-0 px-3">
            <PosterWord word={clock ?? "The call"} className="relative truncate text-[3.5rem] @max-[220px]:text-[2rem] @min-[340px]:text-[5.5rem]" />
          </div>
        </FitOrHide>
        <div className="flex shrink-0 flex-col gap-1 scrim-b px-3 pb-3 pt-8 [text-shadow:0_1px_10px_var(--paper)] @min-[300px]:px-4 @min-[300px]:pb-4">
          <span className="text-micro uppercase text-cream/80 @max-[220px]:hidden">{config.moment.length <= 60 ? config.moment : "The fans' call"}</span>
          {act ? <span className="truncate font-mono text-[0.8125rem] uppercase leading-4 tracking-[0.08em] text-cream">{act}</span> : null}
          <p className="line-clamp-2 font-display text-[1.625rem] uppercase leading-[1.6rem] text-cream @max-[220px]:text-[1.125rem] @max-[220px]:leading-[1.15rem] @min-[300px]:text-display-m">{song}</p>
          {payload.why ? <p className="line-clamp-2 text-[0.8125rem] leading-5 text-cream/85 @max-[220px]:hidden @min-[300px]:text-body">&ldquo;{payload.why}&rdquo;</p> : null}
          {author ? <span className="text-caption font-semibold text-cream/90 @max-[220px]:hidden">called by @{author.handle}</span> : null}
        </div>
      </div>
    </div>
  );
}

export function Full(props: EntryViewProps<ChoiceConfig, ChoiceEntry>) {
  const config = props.drop.config;
  return (
    <div className="flex flex-col gap-3">
      <div className="aspect-[4/5] w-full overflow-hidden rounded-card shadow-art"><Preview {...props} /></div>
      <FullPanel>
        <p className="font-mono text-mono uppercase text-ink-2">{[config.event, config.moment].filter(Boolean).join(" · ")}</p>
        {props.payload.fan_added ? <p className="text-caption text-ink-2">A fan added this option.</p> : null}
      </FullPanel>
    </div>
  );
}

export function RealView({ drop, payload, chain }: RealViewProps<ChoiceConfig, ChoiceEntry>) {
  const demo = isDemoConcept(drop);
  return (
    <div data-testid="choice-real" className="relative overflow-hidden rounded-card bg-surface shadow-1">
      <div className="relative aspect-[4/5] w-full">
        <Preview drop={drop} payload={payload} author={null} />
        {demo ? null : <div className="absolute right-3 top-12 rounded-pill bg-paper p-1"><Stamp size={72} /></div>}
      </div>
      <div className="flex flex-col gap-3 p-4">
        <span className="text-micro uppercase text-volt">{demo ? "Demo concept" : "Made real"}</span>
        <p className="font-display text-display-m">{payload.option_label}</p>
        <p className="text-body">{demo ? "The fans' call for a demo concept. Nothing here claims it was played." : proofText(drop) ?? calledLabel(drop, payload.option_label)}</p>
        {payload.why ? <p className="text-quote text-ink-2">&ldquo;{payload.why}&rdquo;</p> : null}
        <CreditList chain={chain} by="called by" />
        <p className="font-mono text-mono text-ink-2">WITH {drop.participants_count} FANS</p>
      </div>
    </div>
  );
}
