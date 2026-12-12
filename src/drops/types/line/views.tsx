"use client";

/**
 * How a `line` looks: a stage lyric screen (lyric mode) or a film still with subtitles (script
 * mode). Layers are CSS/SVG only; every word on art sits on the scrim, a glass or a chip.
 */
import clsx from "clsx";
import { useEffect, useId, useMemo, type ReactNode } from "react";
import { Stamp } from "@/components/ui/Stamp";
import { playKaraoke, stopKaraoke, useKaraoke } from "@/drops/types/shared/beat";
import { isDemoConcept, mediaUrl, proofText } from "@/drops/types/shared/credits";
import { countSyllables, hash, syllabify } from "@/drops/types/shared/text";
import { CreditList, FullPanel, PlayButton, STAMP_ZONE } from "@/drops/types/shared/ui";
import type { EntryViewProps, RealViewProps } from "@/drops/types/types";
import type { Drop } from "@/lib/types";
import { bestRhyme, clean, realLabel, type LineConfig, type LineEntry } from "./model";

export const karaokeKey = (drop: Drop<LineConfig>, line: string) => `line:${drop.id}:${line.trim()}`;

/** Start or stop the beat (or the artist's official track excerpt) for a line; one playback app-wide. */
export function useLinePlayer(drop: Drop<LineConfig>, line: string) {
  const k = useKaraoke();
  const key = karaokeKey(drop, line);
  const playing = k.key === key;
  const syllables = useMemo(() => syllabify(line, drop.config.language), [line, drop.config.language]);
  const audio = drop.config.audio;
  const toggle = () => {
    if (playing) stopKaraoke();
    else if (line.trim() !== "") {
      playKaraoke({
        key, bpm: drop.config.bpm, steps: syllables.length, seed: hash(line.trim()),
        track: audio ? { url: mediaUrl(audio.path), startS: audio.start_s, bpm: audio.bpm } : null,
      });
    }
  };
  return { playing, toggle, snapshot: k, syllables };
}

/** The line in Display caps; sung syllables cream, upcoming 60%, the current one Volt (DESIGN §7). */
function KaraokeLine({ drop, line, className }: { drop: Drop<LineConfig>; line: string; className?: string }) {
  const k = useKaraoke();
  const active = k.key === karaokeKey(drop, line);
  const syllables = useMemo(() => syllabify(line, drop.config.language), [line, drop.config.language]);
  const step = active && k.phase === "line" ? k.step : active && k.phase === "tail" ? syllables.length : -1;
  const singing = active && (k.phase === "line" || k.phase === "tail" || k.phase === "count");

  const grouped: { text: string; i: number }[][] = [];
  syllables.forEach((s, i) => {
    (grouped[s.word] ??= []).push({ text: s.text, i });
  });
  return (
    <p className={clsx("font-display text-cream", className)} aria-label={line}>
      {grouped.map((parts, wi) => (
        <span key={wi} aria-hidden>
          {wi > 0 ? " " : null}
          {parts.map((p) => (
            <span key={p.i}
              className={clsx("transition-[color,opacity] duration-[80ms]",
                p.i === step ? "text-volt" : singing && p.i > step ? "opacity-60 motion-reduce:opacity-100" : "")}>
              {p.text}
            </span>
          ))}
        </span>
      ))}
    </p>
  );
}

/** One cell per syllable, filled left to right as the line is sung. */
function BeatCells({ drop, line }: { drop: Drop<LineConfig>; line: string }) {
  const k = useKaraoke();
  const active = k.key === karaokeKey(drop, line);
  const n = Math.min(24, countSyllables(line, drop.config.language));
  const step = active ? (k.phase === "line" ? k.step : k.phase === "tail" ? n : -1) : -1;
  return (
    <span aria-hidden className="flex flex-1 gap-[3px]">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={clsx("h-1.5 max-w-5 flex-1 rounded-pill transition-colors duration-[80ms]", i === step ? "bg-volt" : i < step ? "bg-cream" : "bg-cream/25")} />
      ))}
    </span>
  );
}

/** Light beams, an LED dot wall, a truss of lamps and a crowd at the front: the stage. */
export function StageLayer({ seed }: { seed: number }) {
  const id = useId().replace(/:/g, "");
  const tilt = (seed % 24) - 12;
  const crowd = useMemo(() => {
    let s = seed || 7;
    const heads: { x: number; y: number; r: number; arm: number }[] = [];
    for (let x = -4; x < 106; x += 5.5) {
      s = (s * 48271) % 2147483647;
      heads.push({ x: x + (s % 3), y: 116 + (s % 5), r: 3.2 + (s % 3) * 0.4, arm: s % 4 === 0 ? 1 : s % 7 === 0 ? -1 : 0 });
    }
    return heads;
  }, [seed]);
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 125" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={`beam${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--cream)" stopOpacity=".7" />
          <stop offset=".75" stopColor="var(--cream)" stopOpacity="0" />
        </linearGradient>
        <pattern id={`led${id}`} width="2.6" height="2.6" patternUnits="userSpaceOnUse">
          <circle cx="1.3" cy="1.3" r=".42" fill="var(--cream)" fillOpacity=".14" />
        </pattern>
        <radialGradient id={`floor${id}`} cx=".5" cy="1" r=".75">
          <stop offset="0" stopColor="var(--art-glow)" stopOpacity=".9" />
          <stop offset="1" stopColor="var(--art-glow)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="100" height="125" fill={`url(#led${id})`} />
      {[10, 30, 50, 70, 90].map((x, i) => (
        <polygon key={x} points={`${x - 1.2},3 ${x + 1.2},3 ${x + 22 + tilt * (i % 2 ? -1 : 1)},125 ${x - 22 + tilt * (i % 2 ? -1 : 1)},125`}
          fill={`url(#beam${id})`} opacity={i % 2 ? 0.28 : 0.42} />
      ))}
      <ellipse cx="50" cy="128" rx="85" ry="40" fill={`url(#floor${id})`} />
      <rect x="0" y="0" width="100" height="3.2" fill="var(--paper)" opacity=".85" />
      {[10, 30, 50, 70, 90].map((x) => <circle key={`l${x}`} cx={x} cy="3.4" r="1.8" fill="var(--cream)" />)}
      <g fill="var(--paper)">
        {crowd.map((h, i) => (
          <g key={i}>
            <circle cx={h.x} cy={h.y} r={h.r} />
            <rect x={h.x - h.r * 1.5} y={h.y + h.r * 0.6} width={h.r * 3} height="12" rx={h.r} />
            {h.arm !== 0 ? <rect x={h.x + h.arm * h.r} y={h.y - 11} width="1.6" height="12" rx=".8" transform={`rotate(${h.arm * 12} ${h.x} ${h.y})`} /> : null}
          </g>
        ))}
      </g>
    </svg>
  );
}

/** Big Shoulders poster word, solid with an outlined echo behind it. Decoration only. */
export function PosterWord({ word, className }: { word: string; className?: string }) {
  return (
    <div aria-hidden className={clsx("pointer-events-none select-none font-poster uppercase leading-[0.82]", className)}>
      <span className="absolute left-[0.06em] top-[0.06em] text-transparent [-webkit-text-stroke:1.5px_var(--cream)] opacity-60">{word}</span>
      <span className="relative text-cream">{word}</span>
    </div>
  );
}

/**
 * Shows the poster word only when it fits whole above the lyrics: a zero-height first item plus
 * column wrapping pushes a word that does not fit into a second column, out of view (so the
 * slot itself has no horizontal padding: the child carries it). The word
 * never overlaps the lines and is never cut in half, whatever the box height or line length.
 */
export function FitOrHide({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={clsx("flex min-h-0 flex-1 flex-col flex-wrap content-start overflow-hidden", className)}>
      <span aria-hidden className="h-0 w-full" />
      {children}
    </div>
  );
}

export function DemoTag() {
  return <span className="shrink-0 rounded-tag bg-art-chip px-2 py-1 text-micro uppercase text-cream">Demo concept</span>;
}

/** The tempo (or the count-in while it plays). */
function TempoChip({ drop, line }: { drop: Drop<LineConfig>; line: string }) {
  const k = useKaraoke();
  const config = drop.config;
  const active = line !== "" && k.key === karaokeKey(drop, line);
  return (
    <span className="nums shrink-0 rounded-pill bg-art-chip px-2.5 py-1 font-mono text-[0.75rem] leading-4 text-cream">
      {active && k.phase === "count" ? `${k.count}…` : config.audio ? `♪ ${Math.round(config.audio.bpm)} BPM` : `${config.bpm} BPM`}
    </span>
  );
}

function LyricPreview({ drop, payload, author, stamped }: EntryViewProps<LineConfig, LineEntry>) {
  const config = drop.config;
  const line = payload.line.trim();
  const before = clean(config.lines_before);
  const after = clean(config.lines_after);
  const poster = (config.song || config.artist || "Fan line").replace(/\s*\(.*\)\s*/g, "").trim();
  const demo = isDemoConcept(drop);
  return (
    <div data-type="line" className="art @container h-full min-h-40 w-full rounded-[inherit]">
      <StageLayer seed={hash(drop.id)} />
      <div className="relative flex h-full flex-col">
        <div className={clsx("flex items-start justify-between gap-2 px-3 pt-3 @max-[220px]:hidden", stamped && STAMP_ZONE)}>
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate rounded-tag bg-ink px-2 py-1 font-display text-[0.8125rem] leading-4 tracking-[0.04em] text-paper">Fan line{config.section ? ` · ${config.section}` : ""}</span>
            {demo ? <DemoTag /> : null}
          </span>
          {/* Stamped: the tempo moves to the bottom row, out of the stamp's corner. */}
          {stamped ? null : <TempoChip drop={drop} line={line} />}
        </div>
        <FitOrHide className="pt-2 @max-[220px]:pt-3">
          <div className="w-full shrink-0 px-3">
            <PosterWord word={poster} className="relative truncate text-[3rem] @max-[220px]:text-[2rem] @min-[340px]:text-[4.25rem]" />
          </div>
        </FitOrHide>
        <div className="flex shrink-0 flex-col gap-1 scrim-b px-3 pb-3 pt-8 [text-shadow:0_1px_10px_var(--paper)] @min-[300px]:gap-1.5 @min-[300px]:px-4 @min-[300px]:pb-4">
          {before.length > 0 ? <p className="line-clamp-1 text-[0.8125rem] leading-5 text-cream/80 @max-[220px]:hidden @min-[300px]:text-body">{before[before.length - 1]}</p> : null}
          {line === "" ? (
            <p className="slot-on-art px-3 py-2 font-display text-[1.625rem] leading-7 text-cream/60">Your line here</p>
          ) : (
            <KaraokeLine drop={drop} line={line} className="line-clamp-3 text-[1.625rem] leading-[1.6rem] @max-[220px]:text-[1.125rem] @max-[220px]:leading-[1.1rem] @min-[300px]:text-display-m" />
          )}
          {after.length > 0 ? <p className="line-clamp-1 text-[0.8125rem] leading-5 text-cream/80 @max-[220px]:hidden @min-[300px]:text-body">{after[0]}</p> : null}
          <div className="mt-1 flex items-center gap-3 @max-[220px]:hidden">
            {stamped ? <TempoChip drop={drop} line={line} /> : null}
            <BeatCells drop={drop} line={line} />
            {author ? <span className="shrink-0 text-caption font-semibold text-cream/90">@{author.handle}</span> : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/** A film still: letterbox, a light in the dark, the cue and the fan's line as subtitles. */
function ScriptPreview({ drop, payload, author, stamped }: EntryViewProps<LineConfig, LineEntry>) {
  const config = drop.config;
  const line = payload.line.trim();
  const id = useId().replace(/:/g, "");
  const demo = isDemoConcept(drop);
  return (
    <div data-type="line" className="art @container h-full min-h-40 w-full rounded-[inherit]">
      <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 125" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id={`lamp${id}`} cx=".72" cy=".3" r=".55">
            <stop offset="0" stopColor="var(--art-glow)" stopOpacity=".95" />
            <stop offset="1" stopColor="var(--art-glow)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="100" height="125" fill={`url(#lamp${id})`} />
        <circle cx="72" cy="36" r="6" fill="var(--cream)" opacity=".92" />
        <path d="M0 74 Q 25 68 50 73 T 100 71 V125 H0Z" fill="var(--paper)" opacity=".4" />
        <path d="M0 83 Q 30 77 60 83 T 100 81 V125 H0Z" fill="var(--paper)" opacity=".55" />
        <path d="M14 80 l10 -12 l10 12 z M58 79 l6 -8 l6 8 z" fill="var(--paper)" opacity=".7" />
      </svg>
      <div aria-hidden className="absolute inset-x-0 top-0 h-[9%] min-h-3 bg-paper" />
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-[9%] min-h-3 bg-paper" />
      <div className="absolute inset-x-0 bottom-[max(9%,0.75rem)] top-[max(9%,0.75rem)] flex flex-col">
        <div className={clsx("flex gap-2 px-3 pt-2 @max-[220px]:hidden", stamped ? `justify-start ${STAMP_ZONE}` : "justify-end")}>
          {demo ? <DemoTag /> : null}
          <span className="max-w-[60%] truncate rounded-pill bg-art-chip px-2.5 py-1 font-mono text-[0.75rem] leading-4 text-cream">{config.episode || config.production || "Scene"}</span>
        </div>
        <FitOrHide className="pt-1">
          <div className="w-full shrink-0 px-3">
            <PosterWord word={config.character || "Scene"} className="relative truncate text-[3rem] @max-[220px]:text-[1.75rem] @min-[340px]:text-[4.5rem]" />
          </div>
        </FitOrHide>
        <div className="flex shrink-0 flex-col items-center gap-2 px-3 pb-3 text-center">
          {config.cue.line ? (
            <p className="line-clamp-2 rounded-field bg-art-chip px-3 py-1.5 text-caption text-cream/90 @max-[220px]:hidden">
              <span className="font-bold uppercase">{config.cue.character}:</span> {config.cue.line}
            </p>
          ) : null}
          <div className="flex w-full flex-col items-center gap-1 rounded-field bg-art-chip px-3 py-2.5">
            <span className="text-micro uppercase text-cream/90">{config.character || "Fan line"}{payload.delivery ? ` (${payload.delivery})` : ""}</span>
            {line === "" ? (
              <span className="font-display text-[1.5rem] leading-7 text-cream/60">Your line here</span>
            ) : (
              <span className="line-clamp-4 text-[1.0625rem] font-bold leading-6 text-cream @max-[220px]:text-[0.875rem] @max-[220px]:leading-5 @min-[300px]:text-[1.25rem] @min-[300px]:leading-7">{line}</span>
            )}
            {author ? <span className="text-caption text-cream/80 @max-[220px]:hidden">written by @{author.handle}</span> : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export function Preview(props: EntryViewProps<LineConfig, LineEntry>) {
  return props.drop.config.mode === "script" ? <ScriptPreview {...props} /> : <LyricPreview {...props} />;
}

export function Full(props: EntryViewProps<LineConfig, LineEntry>) {
  const { drop, payload } = props;
  const script = drop.config.mode === "script";
  const { playing, toggle } = useLinePlayer(drop, payload.line);
  useEffect(() => () => stopKaraoke(), []);
  const n = countSyllables(payload.line, drop.config.language);
  const rhyme = !script && drop.config.rhyme_target ? bestRhyme(payload.line, drop.config) : null;
  const audio = drop.config.audio;
  return (
    <div className="flex flex-col gap-3">
      <div className="aspect-[4/5] w-full overflow-hidden rounded-card shadow-art">
        <Preview {...props} />
      </div>
      <FullPanel>
      {script ? (
        payload.delivery ? <p className="text-caption text-ink-2">Delivery: {payload.delivery}</p> : null
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <PlayButton playing={playing} onClick={toggle} label={audio ? "Hear it on the track" : "Hear it on the beat"} testId="line-play" />
          <span className="font-mono text-mono text-ink-2">
            ~{n} SYL{rhyme && (rhyme.kind === "perfect" || rhyme.kind === "near") ? ` · RHYMES „${drop.config.rhyme_target.toUpperCase()}”` : ""} · {audio ? Math.round(audio.bpm) : drop.config.bpm} BPM
          </span>
          {audio ? <span className="w-full text-caption text-ink-2">Track: „{audio.title}”{audio.artist ? ` by ${audio.artist}` : ""} (official audio)</span> : null}
          {drop.config.concept_note ? <span className="w-full text-caption text-ink-2">{drop.config.concept_note}</span> : null}
        </div>
      )}
      {payload.note ? <p className="text-quote text-ink-2">&ldquo;{payload.note}&rdquo;</p> : null}
      </FullPanel>
    </div>
  );
}

export function RealView({ drop, payload, chain }: RealViewProps<LineConfig, LineEntry>) {
  const config = drop.config;
  const script = config.mode === "script";
  const demo = isDemoConcept(drop);
  const label = realLabel(drop);
  const before = clean(config.lines_before);
  const after = clean(config.lines_after);
  return (
    <div data-testid="line-real" className="relative overflow-hidden rounded-card bg-surface shadow-1">
      <div data-type="line" className="art relative flex min-h-72 flex-col justify-end p-4">
        {script ? null : <StageLayer seed={hash(drop.id)} />}
        <PosterWord word={script ? config.character || "Scene" : (config.song || "The line").replace(/\s*\(.*\)\s*/g, "")} className="absolute left-4 right-24 top-4 line-clamp-2 text-[3.5rem]" />
        <div className="relative flex flex-col gap-1.5 rounded-field bg-art-chip p-4">
          <span className="text-micro uppercase text-cream/90">{label}</span>
          {script ? (
            config.cue.line ? <p className="text-caption text-cream/80"><span className="font-bold uppercase">{config.cue.character}:</span> {config.cue.line}</p> : null
          ) : before.map((l, i) => <p key={`${i}${l}`} className="text-body text-cream/75">{l}</p>)}
          <p className="font-display text-display-m text-cream">
            {script && config.character ? <span className="mr-2 text-[1.125rem] text-cream/80">{config.character}:</span> : null}
            {payload.line}
          </p>
          {script ? null : after.map((l, i) => <p key={`${i}${l}`} className="text-body text-cream/75">{l}</p>)}
        </div>
        {demo ? null : (
          <div className="absolute right-3 top-3 rounded-pill bg-paper p-1"><Stamp size={72} /></div>
        )}
      </div>
      <div className="flex flex-col gap-3 p-4">
        <p className="text-body">{demo ? "Demo concept: the fans picked this line; no release is claimed." : proofText(drop) ?? label}</p>
        <CreditList chain={chain} by={script ? "dialogue by" : "line by"} />
      </div>
    </div>
  );
}
