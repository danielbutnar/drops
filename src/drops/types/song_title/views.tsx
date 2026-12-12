"use client";

/** How a `song_title` looks: a streaming-style now-playing card, and the release card once real. */
import clsx from "clsx";
import { ExternalLink, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { useEffect } from "react";
import { Stamp } from "@/components/ui/Stamp";
import { playLoop, stopKaraoke, useKaraoke } from "@/drops/types/shared/beat";
import { isDemoConcept, mediaUrl, proofText } from "@/drops/types/shared/credits";
import { hash } from "@/drops/types/shared/text";
import { CreditList, PlayButton } from "@/drops/types/shared/ui";
import type { EntryViewProps, RealViewProps } from "@/drops/types/types";
import type { Drop } from "@/lib/types";
import { CoverArt, coverVars } from "./cover";
import { releaseLabel, type SongConfig, type SongEntry } from "./model";

export const songKey = (drop: Drop<SongConfig>, title: string) => `song:${drop.id}:${title.trim()}`;

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Plays the official instrumental when the Drop has one, else our beat, under the card. */
export function useSongPlayer(drop: Drop<SongConfig>, title: string) {
  const k = useKaraoke();
  const key = songKey(drop, title);
  const playing = k.key === key;
  const audio = drop.config.audio;
  const toggle = () => {
    if (playing) stopKaraoke();
    else playLoop({ key, bpm: audio?.bpm ?? drop.config.bpm ?? 96, seed: hash(title), bars: 4, track: audio ? { url: mediaUrl(audio.path), startS: audio.start_s, bpm: audio.bpm } : null });
  };
  return { playing, toggle, progress: playing ? k.progress : 0 };
}

export function Preview({ drop, payload, author }: EntryViewProps<SongConfig, SongEntry>) {
  const title = payload.title.trim();
  const artist = drop.config.artist;
  const k = useKaraoke();
  const playing = title !== "" && k.key === songKey(drop, title);
  const total = 150 + (hash(title) % 90);
  const at = playing ? k.progress * total * 0.12 + 42 : 42;
  const demo = isDemoConcept(drop);
  return (
    <div className="art @container h-full min-h-40 w-full rounded-[inherit]" style={coverVars(payload.cover)}>
      <div className="absolute inset-x-[12%] top-[7%] aspect-square overflow-hidden rounded-card shadow-art @max-[220px]:inset-0 @max-[220px]:top-0 @max-[220px]:rounded-none">
        <CoverArt cover={payload.cover} title={title} artist={artist} className="h-full w-full" />
      </div>
      <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2 @max-[220px]:hidden">
        <span className="rounded-pill bg-art-chip px-2.5 py-1 text-micro uppercase text-cream">{playing ? "Now playing" : "Fan title"}</span>
        {demo ? <span className="rounded-tag bg-art-chip px-2 py-1 text-micro uppercase text-cream">Demo concept</span> : null}
      </div>
      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1.5 scrim-b px-4 pb-3 pt-10 @max-[220px]:hidden">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className={clsx("truncate font-display text-[1.625rem] leading-7 text-cream @min-[320px]:text-display-m", title === "" && "text-cream/60")}>{title || "Your title here"}</p>
            <p className="truncate text-chip text-cream/80">{artist || "Single"}{author ? ` · named by @${author.handle}` : ""}</p>
          </div>
        </div>
        <div aria-hidden className="flex flex-col gap-1">
          <span className="relative h-1 overflow-hidden rounded-pill bg-cream/25">
            <span className="absolute inset-y-0 left-0 rounded-pill bg-cream transition-[width] duration-[120ms]" style={{ width: `${Math.min(100, (at / total) * 100)}%` }} />
          </span>
          <span className="flex justify-between font-mono text-[0.6875rem] leading-3 text-cream/80"><span>{fmt(at)}</span><span>-{fmt(total - at)}</span></span>
        </div>
        <div aria-hidden className="flex items-center justify-center gap-7 text-cream @max-[300px]:hidden">
          <SkipBack size={20} strokeWidth={2} fill="currentColor" />
          <span className="flex h-11 w-11 items-center justify-center rounded-pill bg-cream text-paper">
            {playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" className="translate-x-[1px]" />}
          </span>
          <SkipForward size={20} strokeWidth={2} fill="currentColor" />
        </div>
      </div>
      <p className="absolute inset-x-0 bottom-0 hidden bg-art-chip px-2 py-1.5 font-display text-[1rem] leading-4 text-cream @max-[220px]:block">{title || "Your title"}</p>
    </div>
  );
}

export function Full(props: EntryViewProps<SongConfig, SongEntry>) {
  const { drop, payload } = props;
  const { playing, toggle } = useSongPlayer(drop, payload.title);
  useEffect(() => () => stopKaraoke(), []);
  const audio = drop.config.audio;
  return (
    <div className="flex flex-col gap-3">
      <div className="aspect-[4/5] w-full overflow-hidden rounded-card shadow-art">
        <Preview {...props} />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <PlayButton playing={playing} onClick={toggle} label={audio ? "Play the track" : "Play it on a beat"} testId="song-play" />
        {drop.config.official_link ? (
          <a href={drop.config.official_link} target="_blank" rel="noreferrer noopener" className="inline-flex min-h-11 items-center gap-1.5 text-chip underline">
            {drop.config.artist || "The artist"} on official channels <ExternalLink size={14} aria-hidden />
          </a>
        ) : null}
        <span className="w-full text-caption text-ink-2">
          {audio ? `Official audio: „${audio.title}”${audio.artist ? ` by ${audio.artist}` : ""}.` : "Our own beat, made in your browser. No track is claimed."}
        </span>
      </div>
    </div>
  );
}

export function RealView({ drop, payload, chain }: RealViewProps<SongConfig, SongEntry>) {
  const demo = isDemoConcept(drop);
  const label = releaseLabel(drop, payload.title);
  const year = (drop.made_real?.at ?? drop.created_at ?? "").slice(0, 4);
  return (
    <div data-testid="song-real" className="relative overflow-hidden rounded-card bg-surface shadow-1">
      <div className="art relative p-5 pb-4" style={coverVars(payload.cover)}>
        <div className="relative mx-auto aspect-square w-[78%] overflow-hidden rounded-card shadow-art">
          <CoverArt cover={payload.cover} title={payload.title} artist={drop.config.artist} className="h-full w-full" />
        </div>
        {demo ? null : <div className="absolute bottom-3 right-3 rounded-pill bg-paper p-1"><Stamp size={80} /></div>}
      </div>
      <div className="flex flex-col gap-3 p-4">
        <span className="text-micro uppercase text-volt">{demo ? "Demo concept" : drop.made_real?.kind === "release" || !drop.made_real ? "Out now" : "Made real"}</span>
        <div>
          <p className="font-display text-display-m">{payload.title}</p>
          <p className="text-body text-ink-2">{drop.config.artist || "Single"}{year ? ` · Single · ${year}` : " · Single"}</p>
        </div>
        <p className="text-body">{demo ? "The fans' pick for a demo concept. No release is claimed." : proofText(drop) ?? label}</p>
        <CreditList chain={chain} by="title by" />
        <p className="font-mono text-mono text-ink-2">WITH {drop.participants_count} FANS</p>
      </div>
    </div>
  );
}
