"use client";

/**
 * The stage (/stage/[id]) for the visual Drop types: what the fans made is the picture, at
 * projector scale. A title is a release cover, a call is a card on the owner's art, a pick is
 * the act's poster, a design and a garment are their own visuals. The race and the final show
 * three of them side by side; the reveal puts the winner full-bleed with its credit.
 * Text Drops (`line`) keep the text stage in StageScreen.
 */
import clsx from "clsx";
import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import { formatCount } from "@/components/ui/Bits";
import { parseEntry, typedDrop } from "@/drops/registry";
import { splitOption, type ChoiceConfig, type ChoiceEntry } from "@/drops/types/choice/model";
import type { DesignConfig, DesignEntry } from "@/drops/types/design/model";
import { StageLayer } from "@/drops/types/line/views";
import type { LineupConfig, LineupEntry } from "@/drops/types/lineup/model";
import { PosterArt } from "@/drops/types/lineup/poster";
import { isDemoConcept } from "@/drops/types/shared/credits";
import { FlatLay } from "@/drops/types/merch/flat";
import type { MerchEntry } from "@/drops/types/merch/model";
import { hash } from "@/drops/types/shared/text";
import { CoverArt } from "@/drops/types/song_title/cover";
import type { SongConfig, SongEntry } from "@/drops/types/song_title/model";
import type { RegisteredDropType } from "@/drops/types/types";
import type { Drop } from "@/lib/types";
import { Design3D, DesignFlat } from "./design3d";
import { T } from "./scale";

export type Typed = { type: RegisteredDropType; drop: Drop };

/** Types whose entries are a picture on the stage. Anything else (line, unknown) stays text. */
const VISUAL = new Set(["song_title", "choice", "lineup", "merch", "design"]);
export const isVisualType = (key: string | null | undefined) => !!key && VISUAL.has(key);

/** Width / height of a type's art: a release cover is square, posters and cards are 4:5. */
export function aspectFor(key: string): number {
  return key === "song_title" || key === "design" ? 1 : 0.8;
}

/** The Drop with its config validated for its type (null while it loads or when it can't be typed). */
export function useTyped(drop: Drop | null | undefined): Typed | null {
  return useMemo(() => (drop ? typedDrop(drop) : null), [drop]);
}

/** An entry's payload through its type's schema, or null (the board falls back to its words). */
export function stagePayload(typed: Typed | null, payload: unknown): Record<string, unknown> | null {
  return typed ? parseEntry(typed.type, payload) : null;
}

/** The call as a card on the owner's art: the act small, the song in poster type, stage lights behind. */
function ChoiceArt({ drop, payload }: { drop: Drop<ChoiceConfig>; payload: ChoiceEntry }) {
  const { act, song } = splitOption(payload.option_label.trim() || "The call");
  const n = song.length;
  const size = n <= 7 ? 22 : n <= 12 ? 16 : n <= 20 ? 12.5 : n <= 32 ? 10 : 8;
  return (
    <div data-type="choice" className="art @container h-full w-full">
      <StageLayer seed={hash(drop.id)} />
      <div className="relative flex h-full flex-col justify-end gap-[2.4cqw] p-[7cqw] [text-shadow:0_0.4cqw_2.4cqw_var(--paper)]">
        {act ? <span className="font-mono text-[6.4cqw] uppercase leading-none tracking-[0.08em] text-cream">{act}</span> : null}
        <span className="break-words font-poster uppercase leading-[0.9] text-cream [text-wrap:balance]" style={{ fontSize: `${size}cqw` }}>{song}</span>
      </div>
    </div>
  );
}

/**
 * The entry's visual, filling its box. `hero` is the big reveal render (it may show the artist on
 * the cover). `live` asks for the real-time render where a type has one (a design in 3D, turning:
 * "card" sways, "hero" walks round); everywhere else, and behind the reveal, the 2D art. Text on
 * the art is decoration; every host repeats it as real text.
 */
export function EntryArt({ typed, payload, hero = false, live, delay }: {
  typed: Typed; payload: Record<string, unknown>; hero?: boolean; live?: "card" | "hero"; delay?: number;
}) {
  const { type, drop } = typed;
  switch (type.key) {
    case "song_title": {
      const p = payload as SongEntry;
      const config = drop.config as SongConfig;
      return <CoverArt cover={p.cover} title={p.title} artist={hero ? config.artist || undefined : undefined} className="h-full w-full" />;
    }
    case "lineup": {
      const p = payload as LineupEntry;
      return <PosterArt config={drop.config as LineupConfig} poster={p.poster} artist={p.artist} demo={isDemoConcept(drop)} className="h-full w-full" />;
    }
    case "merch":
      return <FlatLay entry={payload as MerchEntry} className="h-full w-full" />;
    case "design": {
      const config = drop.config as DesignConfig;
      const p = payload as DesignEntry;
      return live ? <Design3D config={config} design={p} name={p.name.trim()} tour={live} delay={delay} /> : <DesignFlat config={config} design={p} className="h-full w-full" />;
    }
    case "choice":
      return <ChoiceArt drop={drop as Drop<ChoiceConfig>} payload={payload as ChoiceEntry} />;
    default:
      return <div className="art h-full w-full" />;
  }
}

/** One card of the race or the final. `votes` null = the split is hidden (the final). */
export type BoardRow = { id: string; payload: Record<string, unknown> | null; text: string; handle: string; votes: number | null };

/**
 * A call is words (the option, the fan's why), so the board shows calls as wide cards on the
 * owner's art, one under the other: the option in poster type at race size, the why under it
 * signed by the fan, the count on the right, the bar along the bottom. Whole words, never cut (no
 * ellipsis, no clamp): the column's fit scale shrinks the option for 720p.
 */
function ChoiceBoard({ typed, rows, heading, showVotes, testId, rowTestId }: {
  typed: Typed; rows: BoardRow[]; heading: string; showVotes: boolean; testId: string; rowTestId: string;
}) {
  const lead = Math.max(1, ...rows.map((r) => r.votes ?? 0));
  return (
    <div data-testid={testId} className="flex flex-col gap-[1.4vh]">
      <h2 className="text-[28px] font-semibold uppercase leading-none tracking-[0.08em] text-ink-2">{heading}</h2>
      <ol className="flex flex-col gap-[0.9vh]">
        {rows.map((row, i) => {
          const p = row.payload as ChoiceEntry | null;
          const { act, song } = splitOption(row.text);
          const why = p?.why?.trim() ?? "";
          return (
            <li key={row.id} data-testid={rowTestId} data-entry={row.id} data-votes={row.votes ?? undefined}
              className={clsx("art flex animate-rise items-center gap-[2.4vh] rounded-card px-[2.4vh] pt-[0.9vh] shadow-art", showVotes ? "pb-[calc(0.9vh+12px)]" : "pb-[0.9vh]")} style={{ animationDelay: `${i * 90}ms` }}>
              <div aria-hidden className="absolute inset-0 opacity-50"><StageLayer seed={hash(`${typed.drop.id}:${i}`)} /></div>
              <div aria-hidden className="absolute inset-0 bg-[linear-gradient(90deg,var(--paper)_0%,transparent_75%)] opacity-70" />
              <span className="nums relative flex size-[max(48px,5.6vh)] shrink-0 items-center justify-center rounded-pill bg-paper font-mono text-[28px] leading-none text-ink">
                {showVotes ? i + 1 : String(i + 1).padStart(2, "0")}
              </span>
              <div className="relative flex min-w-0 flex-1 flex-col gap-[0.4vh] [text-shadow:0_1px_12px_var(--paper)]">
                {act ? <span className="font-mono text-[28px] uppercase leading-none tracking-[0.08em] text-cream/85">{act}</span> : null}
                <p className={clsx(T.race, "font-poster uppercase text-cream [overflow-wrap:anywhere] [text-wrap:balance]")}>{song}</p>
                {/* The fan's why, signed like a quote: the handle follows it, so the words get the row's width. */}
                <p className="line-clamp-2 text-[28px] leading-[1.15] text-cream/85 [overflow-wrap:anywhere] [text-wrap:pretty]">
                  {why ? <>&ldquo;{why}&rdquo; </> : null}
                  <span className="inline-block max-w-full text-cream/70">&mdash;&nbsp;@{row.handle}</span>
                </p>
              </div>
              {showVotes ? (
                <span key={row.votes} className={clsx(T.race, "nums relative shrink-0 animate-tick font-serif text-cream [text-shadow:0_1px_12px_var(--paper)]")}>{formatCount(row.votes ?? 0)}</span>
              ) : null}
              {showVotes ? (
                <div aria-hidden className="absolute inset-x-0 bottom-0 h-2 bg-[color-mix(in_srgb,var(--paper)_60%,transparent)]">
                  <div className={clsx("h-full transition-[width] duration-700 ease-drop", i === 0 ? "bg-ink" : "bg-ink-3")} style={{ width: `${Math.round(((row.votes ?? 0) / lead) * 100)}%` }} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * Three entries side by side, each as its art with the fan under it: the race while the room
 * votes (live counts and bars against the leader), or the final (numbered, the split hidden).
 * The art takes the height the column leaves (a size container), so 720p and 1080p get the same
 * composition; the caption keeps its stage size.
 */
export function StageBoard(props: {
  typed: Typed; rows: BoardRow[]; heading: string; showVotes: boolean; testId: string; rowTestId: string;
}) {
  if (props.typed.type.key === "choice") return <ChoiceBoard {...props} />;
  return <ArtBoard {...props} />;
}

function ArtBoard({ typed, rows, heading, showVotes, testId, rowTestId }: {
  typed: Typed; rows: BoardRow[]; heading: string; showVotes: boolean; testId: string; rowTestId: string;
}) {
  const ar = aspectFor(typed.type.key);
  const lead = Math.max(1, ...rows.map((r) => r.votes ?? 0));
  // Two shared rows (a subgrid): the art takes what the captions leave, and the captions wrap, whole
  // (never an ellipsis): the longest caption sets the row, so the three arts stay one size.
  return (
    <div data-testid={testId} className="flex min-h-[40vh] flex-1 flex-col gap-[1.4vh]">
      <h2 className="text-[28px] font-semibold uppercase leading-none tracking-[0.08em] text-ink-2">{heading}</h2>
      <ol className="grid min-h-0 flex-1 grid-cols-3 grid-rows-[minmax(0,1fr)_auto] gap-x-[2.4vh] gap-y-[1.2vh]">
        {rows.map((row, i) => {
          const leader = showVotes && i === 0 && (row.votes ?? 0) > 0;
          return (
            <li key={row.id} data-testid={rowTestId} data-entry={row.id} data-votes={row.votes ?? undefined}
              className="row-span-2 grid min-w-0 animate-rise grid-rows-subgrid" style={{ animationDelay: `${i * 90}ms` }}>
              <div className="flex min-h-0 items-end justify-center [container-type:size]">
                <div className={clsx("relative overflow-hidden rounded-card shadow-art", leader && "shadow-[0_0_0_4px_var(--ink),var(--sh-art)]")}
                  style={{ aspectRatio: String(ar), width: `min(100cqw, calc(100cqh * ${ar}))` } as CSSProperties}>
                  {row.payload ? <EntryArt typed={typed} payload={row.payload} live="card" delay={i * 1700} /> : <div className="art h-full w-full" />}
                </div>
              </div>
              <div className="flex w-full min-w-0 flex-col gap-[0.8vh]">
                {/* The rank sits with the words, never on the art (a cover's own title can be anywhere on it). */}
                <p className="text-center text-[max(28px,3.4vh)] font-semibold leading-[1.12] text-ink [overflow-wrap:anywhere] [text-wrap:balance]">
                  <span className="nums mr-3 font-mono text-[28px] font-normal text-ink-3">{showVotes ? i + 1 : String(i + 1).padStart(2, "0")}</span>
                  {row.text}
                </p>
                <div className={clsx("flex min-w-0 items-baseline gap-3", showVotes ? "justify-between" : "justify-center")}>
                  <span className="min-w-0 text-[28px] leading-[1.2] text-ink-2 [overflow-wrap:anywhere]">@{row.handle}</span>
                  {showVotes ? <span key={row.votes} className="nums shrink-0 animate-tick font-serif text-[max(30px,4vh)] leading-none">{formatCount(row.votes ?? 0)}</span> : null}
                </div>
                {showVotes ? (
                  <div className="h-2 w-full rounded-pill bg-sunken">
                    <div className={clsx("h-full rounded-pill transition-[width] duration-700 ease-drop", i === 0 ? "bg-ink" : "bg-ink-3")} style={{ width: `${Math.round(((row.votes ?? 0) / lead) * 100)}%` }} />
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Behind the reveal: the winner's art, blown up and blurred to the screen's edges, dimmed under the words. */
export function RevealBackdrop({ typed, payload }: { typed: Typed; payload: Record<string, unknown> }) {
  return (
    <div aria-hidden data-testid="stage-reveal-backdrop" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute -inset-[10%] opacity-80 blur-[56px] saturate-150">
        <EntryArt typed={typed} payload={payload} />
      </div>
      <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, color-mix(in srgb, var(--paper) 30%, transparent) 0%, color-mix(in srgb, var(--paper) 62%, transparent) 48%, color-mix(in srgb, var(--paper) 84%, transparent) 100%)" }} />
    </div>
  );
}

/**
 * The winner, as big as the screen allows (its box is a size container), entering like a reveal:
 * from slightly small and soft to sharp. `children` sits on the art (the MADE REAL stamp).
 */
export function HeroArt({ typed, payload, children }: { typed: Typed; payload: Record<string, unknown>; children?: ReactNode }) {
  const ar = aspectFor(typed.type.key);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof el.animate !== "function") return;
    const anim = el.animate(
      [{ transform: "scale(0.86)", opacity: 0, filter: "blur(18px)" }, { transform: "scale(1)", opacity: 1, filter: "blur(0px)" }],
      { duration: 1100, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "both" },
    );
    return () => anim.cancel();
  }, []);
  return (
    <div ref={ref} data-testid="stage-winner-art" className="relative overflow-hidden rounded-card shadow-art"
      style={{ aspectRatio: String(ar), width: `min(100cqw, calc(100cqh * ${ar}))` }}>
      <EntryArt typed={typed} payload={payload} hero live="hero" />
      {children}
    </div>
  );
}
