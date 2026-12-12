"use client";

/**
 * How a `line` looks: a stage lyric screen (lyric mode) or a film still with subtitles (script
 * mode). Decorative layers are CSS/SVG only; every word on art sits on the scrim or a chip.
 */
import clsx from "clsx";
import { useEffect, useId, useMemo } from "react";
import { Stamp } from "@/components/ui/Stamp";
import { playKaraoke, stopKaraoke, useKaraoke } from "@/drops/types/shared/beat";
import { countSyllables, hash, syllabify } from "@/drops/types/shared/text";
import { CreditList, PlayButton, creditRoll, posterFont } from "@/drops/types/shared/ui";
import type { EntryViewProps, RealViewProps } from "@/drops/types/types";
import type { Drop } from "@/lib/types";
import { bestRhyme, clean, realLabel, type LineConfig, type LineEntry } from "./model";

export const karaokeKey = (drop: Drop<LineConfig>, line: string) => `line:${drop.id}:${line.trim()}`;

/** Start or stop the beat for a line; one playback app-wide. */
export function useLinePlayer(drop: Drop<LineConfig>, line: string) {
  const k = useKaraoke();
  const key = karaokeKey(drop, line);
  const playing = k.key === key;
  const syllables = useMemo(() => syllabify(line, drop.config.language), [line, drop.config.language]);
  const toggle = () => {
    if (playing) stopKaraoke();
    else if (line.trim() !== "") playKaraoke({ key, bpm: drop.config.bpm, steps: syllables.length, seed: hash(line.trim()) });
  };
  return { playing, toggle, snapshot: k, syllables };
}

/** The line split into syllables; the current one is a surface pill (DESIGN §7 karaoke). */
function KaraokeLine({ drop, line, className }: { drop: Drop<LineConfig>; line: string; className?: string }) {
  const k = useKaraoke();
  const active = k.key === karaokeKey(drop, line);
  const syllables = useMemo(() => syllabify(line, drop.config.language), [line, drop.config.language]);
  const step = active && k.phase === "line" ? k.step : active && k.phase === "tail" ? syllables.length : -1;
  const singing = active && (k.phase === "line" || k.phase === "tail");

  const wordsOut: { parts: { text: string; i: number }[] }[] = [];
  syllables.forEach((s, i) => {
    if (!wordsOut[s.word]) wordsOut[s.word] = { parts: [] };
    wordsOut[s.word].parts.push({ text: s.text, i });
  });
  return (
    <p className={clsx("font-serif font-semibold text-cream", className)}>
      {wordsOut.map((w, wi) => (
        <span key={wi}>
          {wi > 0 ? " " : null}
          {w.parts.map((p) => (
            <span key={p.i}
              className={clsx(
                "rounded-[6px] transition-[background-color,color,opacity] duration-[80ms] [box-decoration-break:clone]",
                p.i === step ? "bg-surface text-ink" : singing && p.i > step ? "opacity-[.72] motion-reduce:opacity-100" : "",
              )}>
              {p.text}
            </span>
          ))}
        </span>
      ))}
    </p>
  );
}

function BeatDots({ drop, line }: { drop: Drop<LineConfig>; line: string }) {
  const k = useKaraoke();
  const active = k.key === karaokeKey(drop, line);
  const n = Math.min(24, countSyllables(line, drop.config.language));
  const step = active ? (k.phase === "line" ? k.step : k.phase === "tail" ? n : -1) : -1;
  return (
    <span aria-hidden className="flex flex-wrap gap-1">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={clsx("h-1.5 w-1.5 rounded-pill transition-colors duration-[80ms]", i <= step ? "bg-cream" : "bg-cream/30")} />
      ))}
    </span>
  );
}

/** Light beams, an LED dot wall and the stage floor glow: the stage behind the lyric. */
function StageLayer({ seed }: { seed: number }) {
  const id = useId().replace(/:/g, "");
  const tilt = (seed % 30) - 15;
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 125" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={`beam${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--cream)" stopOpacity=".55" />
          <stop offset="1" stopColor="var(--cream)" stopOpacity="0" />
        </linearGradient>
        <pattern id={`led${id}`} width="3" height="3" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r=".45" fill="var(--cream)" fillOpacity=".16" />
        </pattern>
        <radialGradient id={`floor${id}`} cx=".5" cy="1" r=".7">
          <stop offset="0" stopColor="var(--art-glow)" stopOpacity=".75" />
          <stop offset="1" stopColor="var(--art-glow)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="100" height="125" fill={`url(#led${id})`} />
      {[12, 38, 62, 88].map((x, i) => (
        <polygon key={x} points={`${x - 1.5},-2 ${x + 1.5},-2 ${x + 26 + tilt * (i % 2 ? -1 : 1)},128 ${x - 26 + tilt * (i % 2 ? -1 : 1)},128`}
          fill={`url(#beam${id})`} opacity={i % 2 ? 0.35 : 0.5} style={{ mixBlendMode: "screen" }} />
      ))}
      <ellipse cx="50" cy="125" rx="80" ry="34" fill={`url(#floor${id})`} />
      {[12, 38, 62, 88].map((x) => <circle key={`l${x}`} cx={x} cy="1" r="2.2" fill="var(--cream)" opacity=".85" />)}
    </svg>
  );
}

function LyricPreview({ drop, payload, author }: EntryViewProps<LineConfig, LineEntry>) {
  const config = drop.config;
  const line = payload.line.trim();
  const k = useKaraoke();
  const active = line !== "" && k.key === karaokeKey(drop, line);
  const before = clean(config.lines_before);
  const after = clean(config.lines_after);
  const poster = (config.song || config.artist || "Fan line").replace(/\s*\(.*\)\s*/g, "").trim();
  return (
    <div data-type="line" className="art @container flex h-full min-h-40 w-full flex-col rounded-[inherit]">
      <StageLayer seed={hash(drop.id)} />
      <div className="relative flex items-start justify-between gap-2 p-3 @max-[220px]:hidden">
        <span className="max-w-[75%] truncate rounded-pill bg-art-chip px-2.5 py-1 text-micro uppercase text-cream">
          Fan line{config.section ? ` · ${config.section}` : ""}{config.song ? ` · ${config.song}` : ""}
        </span>
        <span className="nums shrink-0 rounded-pill bg-art-chip px-2.5 py-1 text-micro uppercase text-cream">
          {active && k.phase === "count" ? `${k.count}…` : `${config.bpm} bpm`}
        </span>
      </div>
      <p aria-hidden className={clsx("relative line-clamp-2 break-words px-3 text-[3.25rem] uppercase leading-[0.92] text-cream opacity-90 @max-[220px]:text-[1.75rem] @min-[340px]:text-[4.5rem]", posterFont(poster))}>
        {poster}
      </p>
      <div className="relative mt-auto flex flex-col gap-1.5 scrim-b px-3 pb-3 pt-10 @min-[300px]:px-4 @min-[300px]:pb-4">
        {before.length > 0 ? <p className="line-clamp-1 font-serif text-[0.8125rem] leading-5 text-cream/[.78] @max-[220px]:hidden @min-[300px]:text-quote">{before[before.length - 1]}</p> : null}
        {line === "" ? (
          <p className="slot-on-art px-3 py-2 font-serif text-[1.375rem] font-semibold leading-7 text-cream/[.72]">Your line here</p>
        ) : (
          <KaraokeLine drop={drop} line={line} className="line-clamp-3 text-[1.25rem] leading-7 @max-[220px]:text-[1rem] @max-[220px]:leading-5 @min-[300px]:text-[1.625rem] @min-[300px]:leading-[2.125rem]" />
        )}
        {after.length > 0 ? <p className="line-clamp-1 font-serif text-[0.8125rem] leading-5 text-cream/[.78] @max-[220px]:hidden @min-[300px]:text-quote">{after[0]}</p> : null}
        <div className="mt-1 flex items-center justify-between gap-2 @max-[220px]:hidden">
          <BeatDots drop={drop} line={line} />
          {author ? <span className="shrink-0 text-caption text-cream/90">@{author.handle}</span> : null}
        </div>
      </div>
    </div>
  );
}

/** A film still: letterbox, a light in the dark, the cue and the fan's line as subtitles. */
function ScriptPreview({ drop, payload, author }: EntryViewProps<LineConfig, LineEntry>) {
  const config = drop.config;
  const line = payload.line.trim();
  const id = useId().replace(/:/g, "");
  return (
    <div data-type="line" className="art @container flex h-full min-h-40 w-full flex-col rounded-[inherit]">
      <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 125" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id={`lamp${id}`} cx=".72" cy=".3" r=".5">
            <stop offset="0" stopColor="var(--art-glow)" stopOpacity=".9" />
            <stop offset="1" stopColor="var(--art-glow)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="100" height="125" fill={`url(#lamp${id})`} />
        <path d="M0 78 Q 25 72 50 77 T 100 75 V125 H0Z" fill="var(--ink)" opacity=".45" />
        <path d="M0 86 Q 30 80 60 86 T 100 84 V125 H0Z" fill="var(--ink)" opacity=".5" />
        <circle cx="72" cy="38" r="5" fill="var(--cream)" opacity=".9" />
      </svg>
      <div aria-hidden className="relative h-[9%] min-h-3 bg-ink" />
      <div className="relative flex items-center justify-between gap-2 px-3 pt-2 @max-[220px]:hidden">
        <span className="max-w-[80%] truncate rounded-pill bg-art-chip px-2.5 py-1 text-micro uppercase text-cream">
          Scene{config.episode ? ` · ${config.episode}` : ""}{config.production ? ` · ${config.production}` : ""}
        </span>
      </div>
      <div className="relative mt-auto flex flex-col items-center gap-2 px-3 pb-3 text-center">
        {config.cue.line ? (
          <p className="line-clamp-2 rounded-field bg-art-chip px-3 py-1.5 text-caption text-cream/90 @max-[220px]:hidden">
            <span className="font-semibold uppercase">{config.cue.character}:</span> {config.cue.line}
          </p>
        ) : null}
        <div className="flex w-full flex-col items-center gap-1 rounded-field bg-art-chip px-3 py-2.5">
          <span className="text-micro uppercase text-cream/90">{config.character || "Fan line"}{payload.delivery ? ` (${payload.delivery})` : ""}</span>
          {line === "" ? (
            <span className="font-serif text-[1.25rem] font-semibold leading-7 text-cream/[.72]">Your line here</span>
          ) : (
            <span className="line-clamp-4 font-serif text-[1.125rem] font-semibold leading-6 text-cream @max-[220px]:text-[0.9375rem] @max-[220px]:leading-5 @min-[300px]:text-[1.375rem] @min-[300px]:leading-[1.875rem]">{line}</span>
          )}
          {author ? <span className="text-caption text-cream/80 @max-[220px]:hidden">written by @{author.handle}</span> : null}
        </div>
      </div>
      <div aria-hidden className="relative h-[9%] min-h-3 bg-ink" />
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
  return (
    <div className="flex flex-col gap-3">
      <div className="aspect-[4/5] w-full overflow-hidden rounded-card shadow-art">
        <Preview {...props} />
      </div>
      {script ? (
        payload.delivery ? <p className="text-caption text-ink-2">Delivery: {payload.delivery}</p> : null
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <PlayButton playing={playing} onClick={toggle} label="Hear it on the beat" testId="line-play" />
          <span className="text-caption text-ink-2">
            About {n} syllables{rhyme && (rhyme.kind === "perfect" || rhyme.kind === "near") ? ` · rhymes with „${drop.config.rhyme_target}”` : ""} · {drop.config.bpm} bpm
          </span>
        </div>
      )}
      {payload.note ? <p className="font-serif text-quote text-ink-2">&ldquo;{payload.note}&rdquo;</p> : null}
    </div>
  );
}

export function RealView({ drop, payload, chain }: RealViewProps<LineConfig, LineEntry>) {
  const config = drop.config;
  const script = config.mode === "script";
  const label = realLabel(drop);
  const before = clean(config.lines_before);
  const after = clean(config.lines_after);
  const roll = creditRoll(chain, script ? "Dialogue by" : "Line by");
  return (
    <div data-testid="line-real" className="relative overflow-hidden rounded-card bg-surface shadow-1">
      <div data-type="line" className="art flex min-h-56 flex-col justify-end p-4">
        {script ? null : <StageLayer seed={hash(drop.id)} />}
        <div className="relative flex flex-col gap-1.5 rounded-field bg-art-chip p-4">
          <span className="text-micro uppercase text-cream/90">{label}</span>
          {script ? (
            config.cue.line ? <p className="text-caption text-cream/80"><span className="font-semibold uppercase">{config.cue.character}:</span> {config.cue.line}</p> : null
          ) : before.map((l) => <p key={l} className="font-serif text-body text-cream/80">{l}</p>)}
          <p className="font-serif text-title text-cream">
            {script && config.character ? <span className="mr-1 text-micro uppercase">{config.character}:</span> : null}
            {payload.line}
          </p>
          {script ? null : after.map((l) => <p key={l} className="font-serif text-body text-cream/80">{l}</p>)}
        </div>
        <div className="absolute right-3 top-3 rounded-pill bg-surface p-1"><Stamp size={56} /></div>
      </div>
      <div className="flex flex-col gap-3 p-4">
        <p className="text-body">{drop.made_real?.text ?? label}</p>
        {roll.length > 0 ? <CreditList chain={chain} by={script ? "dialogue by" : "line by"} /> : null}
      </div>
    </div>
  );
}
