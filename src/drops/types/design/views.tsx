"use client";

/** How a `design` looks: the sign at the entrance at dusk; its mockups; the installed sign once real. */
import clsx from "clsx";
import { Stamp } from "@/components/ui/Stamp";
import { isDemoConcept, proofText } from "@/drops/types/shared/credits";
import { CreditList, FullPanel, STAMP_ZONE } from "@/drops/types/shared/ui";
import type { EntryViewProps, RealViewProps, ShowcaseProps } from "@/drops/types/types";
import { GLOBE_PATTERN } from "./globe";
import { designFor, lookEntry, PINK_GLOBE, realLabel, type DesignConfig, type DesignEntry } from "./model";
import { GlobeAtNight, SignAtDusk, SignPoster, Wristband } from "./sign";
import { DesignStage } from "./stage";

const LABEL: Record<string, string> = {
  ellipse_ring: "Planet ring", wave_line: "Wave line", arrow: "Motel arrow", none: "None",
  wide_geometric: "Wide geometric", neon_tube: "Neon tube", grotesk: "Grotesk", stencil_custom: "Stencil", rounded: "Rounded", retro_script: "Retro script",
  starfield: "Starfield", sound_wave: "Sound wave", concentric_waves: "Concentric waves", bulbs: "Bulbs",
  pulse: "Pulse", orbit: "Orbit", scan: "Scan", wave: "Wave", bpm_sync: "Beat sync",
};
export const label = (k: string) => LABEL[k] ?? k.replace(/_/g, " ");

/** The 2D art for a design on its object: the lattice globe, or the sign at dusk. */
function Flat({ drop, payload, className }: { drop: EntryViewProps<DesignConfig, DesignEntry>["drop"]; payload: DesignEntry; className?: string }) {
  const Art = drop.config.model === "globe" ? GlobeAtNight : SignAtDusk;
  return <Art design={payload} text={drop.config.locked.text} aspect={drop.config.locked.aspect} className={className} />;
}

export function Preview({ drop, payload, author, stamped, live }: EntryViewProps<DesignConfig, DesignEntry>) {
  // The create preview: the design on its real object in 3D, with the studio's camera and light.
  if (live) return <DesignStage drop={drop} design={payload} name={payload.name.trim()} className="h-full w-full" />;
  const demo = isDemoConcept(drop);
  return (
    <div className="@container relative h-full min-h-40 w-full overflow-hidden rounded-[inherit]">
      {/* The object is the picture; its lettering is drawn art, named by the labels below. */}
      <div aria-hidden className="absolute inset-0"><Flat drop={drop} payload={payload} className="h-full w-full" /></div>
      <div className={clsx("absolute inset-x-3 top-3 flex flex-wrap items-start gap-1.5 @max-[220px]:hidden", stamped ? STAMP_ZONE : "pr-16")}>
        <span className="truncate rounded-tag bg-cream px-2 py-1 font-sans text-[10px] font-bold uppercase leading-4 tracking-[0.08em] text-paper">{drop.config.object.split(",")[0]}</span>
        {demo ? <span className="shrink-0 rounded-tag bg-art-chip px-2 py-1 text-micro uppercase text-cream">Demo concept</span> : null}
      </div>
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 px-3 pb-3 @min-[300px]:px-4 @min-[300px]:pb-4">
        <div className="min-w-0">
          <p className="truncate font-sans text-[1.5rem] font-semibold normal-case leading-7 tracking-[-0.01em] text-cream @max-[220px]:text-[1.0625rem] @max-[220px]:leading-5 @min-[300px]:text-display-m">{payload.name.trim() ? `„${payload.name.trim()}”` : "Your design"}</p>
          {author ? <p className="truncate text-caption text-cream/80 @max-[220px]:hidden">designed by @{author.handle}</p> : null}
        </div>
        {payload.animation.kind !== "none" ? (
          <span className="shrink-0 rounded-pill bg-art-chip px-2.5 py-1 font-mono text-[0.75rem] uppercase leading-4 text-cream @max-[220px]:hidden">
            {payload.animation.audio_reactive ? "Live sync" : payload.animation.kind === "bpm_sync" && payload.animation.bpm ? `${payload.animation.bpm} BPM` : label(payload.animation.kind)}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function Specs({ payload, globe }: { payload: DesignEntry; globe: boolean }) {
  const rows: [string, string][] = [
    [globe ? "Ring" : "Shape", label(payload.shape.kind)],
    ["Lettering", `${label(payload.lettering.style)}${payload.lettering.outline ? ", outline" : ""}`],
    [globe ? "Lattice" : "Pattern", globe ? GLOBE_PATTERN[payload.pattern.kind] ?? label(payload.pattern.kind) : label(payload.pattern.kind)],
    ["Light", payload.animation.kind === "none" ? "Steady" : payload.animation.audio_reactive ? "Follows the music live" : `${label(payload.animation.kind)}${payload.animation.bpm ? ` at ${payload.animation.bpm} BPM` : ""}`],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
      {rows.map(([k, v]) => (
        <div key={k}><dt className="text-micro uppercase text-ink-2">{k}</dt><dd className="text-body">{v}</dd></div>
      ))}
      <div className="col-span-2 flex items-center gap-2">
        {(["background", "primary", "accent", "glow"] as const).map((k) => <span key={k} title={k} className="h-6 w-6 rounded-pill shadow-[inset_0_0_0_1px_var(--line-2)]" style={{ background: payload.colors[k] }} />)}
        {payload.colors.gradient ? <span className="text-caption text-ink-2">{payload.colors.gradient}</span> : null}
      </div>
    </dl>
  );
}

export function Full(props: EntryViewProps<DesignConfig, DesignEntry>) {
  const { drop, payload, author } = props;
  const { text, aspect } = drop.config.locked;
  return (
    <div className="flex flex-col gap-3">
      {/* The entry page: the one live 3D view on it, at night, switching on once. */}
      <div className="relative aspect-[4/5] w-full overflow-hidden rounded-card shadow-art">
        <DesignStage drop={drop} design={payload} name={payload.name.trim()} mode="view" className="h-full w-full">
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-4 pb-4 pt-10">
            <p className="truncate font-sans text-display-m font-semibold normal-case tracking-[-0.01em] text-cream">{payload.name.trim() ? `„${payload.name.trim()}”` : "Your design"}</p>
            {author ? <p className="truncate text-caption text-cream/80">designed by @{author.handle}</p> : null}
          </div>
        </DesignStage>
      </div>
      <FullPanel>
      <div className="grid grid-cols-2 gap-3">
        <figure className="flex flex-col gap-1.5">
          <Wristband design={payload} text={text} aspect={aspect} className="aspect-square rounded-card" />
          <figcaption className="text-caption text-ink-2">On the wristband</figcaption>
        </figure>
        <figure className="flex flex-col gap-1.5">
          <SignPoster design={payload} text={text} aspect={aspect} className="aspect-square rounded-card" />
          <figcaption className="text-caption text-ink-2">On the poster</figcaption>
        </figure>
      </div>
      {payload.animation.effect || payload.lettering.cut ? (
        <p className="text-quote text-ink-2">&ldquo;{[payload.lettering.cut, payload.animation.effect].filter(Boolean).join("; ")}&rdquo;</p>
      ) : null}
      <Specs payload={payload} globe={drop.config.model === "globe"} />
      </FullPanel>
    </div>
  );
}

export function RealView({ drop, payload, chain }: RealViewProps<DesignConfig, DesignEntry>) {
  const proof = drop.made_real as (NonNullable<typeof drop.made_real> & { demo_disclaimer?: string }) | null;
  // A real artist's Drop is never shown as made real (DESIGN §10.8); an approved venue's is.
  const artistDemo = isDemoConcept(drop) && !proof?.demo_disclaimer;
  return (
    <div data-testid="design-real" className="relative overflow-hidden rounded-card bg-surface shadow-1">
      <div className="relative aspect-[4/5] w-full">
        <div className="absolute inset-0"><Flat drop={drop} payload={payload} className="h-full w-full" /></div>
        {artistDemo ? null : <div className="absolute right-3 top-3 rounded-pill bg-paper p-1"><Stamp size={80} /></div>}
        <p className="absolute inset-x-0 bottom-0 px-4 pb-4 font-serif text-display-m italic normal-case text-cream">„{payload.name}”</p>
      </div>
      <div className="flex flex-col gap-3 p-4">
        <span className={clsx("text-micro uppercase", artistDemo ? "text-ink-2" : "text-win")}>{artistDemo ? "Demo concept" : realLabel(drop)}</span>
        <p className="text-body">{artistDemo ? "The fans' design for a demo concept. Nothing here claims it was installed." : proofText(drop) ?? realLabel(drop)}</p>
        {proof?.demo_disclaimer ? <p className="rounded-field bg-sunken px-3 py-2 text-caption text-ink-2">{proof.demo_disclaimer}</p> : null}
        <CreditList chain={chain} by="designed by" />
        <p className="font-mono text-mono text-ink-2">WITH {drop.participants_count} FANS</p>
      </div>
    </div>
  );
}

/**
 * The Drop page's showcase: the object itself in 3D at night, wearing the leading design (the
 * winner once decided; the globe's own look before the first entry). Drag to look round.
 */
export function Showcase({ drop, lead, still, notice }: ShowcaseProps<DesignConfig, DesignEntry>) {
  const design = lead?.payload ?? (drop.config.model === "globe" ? lookEntry(PINK_GLOBE) : designFor(drop.id));
  const name = lead?.payload.name.trim() ?? "";
  const caption = (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-4 pb-3 pt-10">
      <p className="text-micro uppercase text-cream/80">{lead ? (lead.winner ? "The winner" : "Leading now") : "Be the first to design it"}</p>
      {lead ? (
        <p className="truncate text-[1.0625rem] font-semibold leading-6 text-cream">
          {name ? `„${name}”` : "Untitled"}{lead.author ? <span className="font-normal text-cream/80"> · @{lead.author.handle}</span> : null}
        </p>
      ) : null}
    </div>
  );
  return (
    <section data-testid="drop-showcase" aria-label={`${drop.config.object.split(",")[0]} in 3D`} className="flex flex-col gap-2">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-card shadow-art lg:aspect-[16/10]">
        {still ? (
          <div className="absolute inset-0"><Flat drop={drop} payload={design} className="h-full w-full" />{caption}</div>
        ) : (
          <DesignStage drop={drop} design={design} name={name} mode="view" className="h-full w-full">{caption}</DesignStage>
        )}
      </div>
      {notice ? <p data-testid="drop-concept-notice" className="text-caption text-ink-2">{notice}</p> : null}
    </section>
  );
}

