"use client";

/**
 * "▶ Play the track" on the Drop page, for Drops with the artist's official audio (config.audio):
 * a 30-second excerpt from start_s, through the same one-at-a-time player as the entry pages,
 * credited "♪ title · artist".
 */
import { Music2, Play, Square } from "lucide-react";
import { audioSchema } from "@/drops/types/shared/audio";
import { playLoop, stopKaraoke, useKaraoke } from "@/drops/types/shared/beat";
import { mediaUrl } from "@/drops/types/shared/credits";

const EXCERPT_S = 30;

export function TrackPlay({ dropId, config }: { dropId: string; config: unknown }) {
  const k = useKaraoke();
  const parsed = audioSchema.safeParse((config as { audio?: unknown } | null)?.audio);
  if (!parsed.success) return null;
  const audio = parsed.data;
  const key = `track:${dropId}`;
  const playing = k.key === key;
  // playLoop adds a count-in bar and a tail bar around its bars: total ≈ EXCERPT_S.
  const bars = Math.max(2, Math.round((EXCERPT_S * audio.bpm) / 240) - 2);
  const toggle = () => {
    if (playing) stopKaraoke();
    else playLoop({ key, bpm: audio.bpm, seed: 1, bars, track: { url: mediaUrl(audio.path), startS: audio.start_s, bpm: audio.bpm } });
  };
  return (
    <div data-testid="drop-track" className="flex items-center gap-3 rounded-[16px] bg-surface px-3 py-2 shadow-[inset_0_0_0_1px_var(--line)]">
      <button type="button" onClick={toggle} aria-pressed={playing} data-testid="drop-track-play"
        className="inline-flex h-11 shrink-0 items-center gap-2 rounded-pill bg-cream px-4 text-chip font-semibold text-paper active:scale-[0.97]">
        {playing ? <Square size={14} strokeWidth={2.5} aria-hidden fill="currentColor" /> : <Play size={16} strokeWidth={2.5} aria-hidden fill="currentColor" />}
        {playing ? "Stop" : "Play the track"}
      </button>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 truncate text-[0.8125rem] font-semibold leading-4">
          <Music2 size={14} strokeWidth={2} aria-hidden className="shrink-0" />
          <span className="truncate">{[audio.title, audio.artist].filter(Boolean).join(" · ") || "Official track"}</span>
        </span>
        <span className="mt-1 block h-1 overflow-hidden rounded-pill bg-sunken" aria-hidden>
          <span className="block h-full rounded-pill bg-cream transition-[width] duration-200" style={{ width: `${Math.round((playing ? k.progress : 0) * 100)}%` }} />
        </span>
        <span className="mt-0.5 block text-[0.6875rem] leading-4 text-ink-2">Official audio · {EXCERPT_S}-second excerpt</span>
      </span>
    </div>
  );
}
