"use client";

import { audioContext, unlockAudio } from "@/clip/audioUnlock";
import { MAX_TRACK_S, beatPhase, scheduleTrack } from "@/clip/engine/audio";
import { loadTrack } from "@/clip/track";
import { masterOut } from "@/sound/master";

/**
 * The Drop's official track under the stage while the room votes (owner's "Play the track").
 * Never the full song: it loops whole bars of at most MAX_TRACK_S from start_s (shifted onto the
 * track's own beat), with ramps in and out. Loaded only when the owner taps.
 */
let current: { stop: () => void } | null = null;

export function stopStageMusic() {
  current?.stop();
  current = null;
}

export async function playStageMusic(track: { path: string; startS: number; bpm: number }): Promise<boolean> {
  stopStageMusic();
  const ctx = audioContext() ?? unlockAudio();
  if (!ctx) return false;
  let stopped = false;
  let timer = 0;
  const nodes: { stop: () => void }[] = [];
  const bus = ctx.createGain();
  bus.gain.value = 0.8;
  bus.connect(masterOut(ctx));
  const session = {
    stop: () => {
      stopped = true;
      window.clearTimeout(timer);
      const now = ctx.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(bus.gain.value, now);
      bus.gain.linearRampToValueAtTime(0.0001, now + 0.6);
      window.setTimeout(() => {
        for (const node of nodes) node.stop();
        bus.disconnect();
      }, 700);
    },
  };
  current = session;

  const buffer = await loadTrack(track.path);
  if (!buffer || stopped) {
    if (current === session) current = null;
    return false;
  }
  const offset = track.startS + beatPhase(buffer, track.startS, track.bpm);
  const bar = (4 * 60) / Math.max(40, Math.min(220, track.bpm));
  const room = Math.min(MAX_TRACK_S, buffer.duration - offset);
  const length = room >= bar ? Math.floor(room / bar) * bar : room;
  if (length < 1) return false;
  const run = (at: number) => {
    if (stopped) return;
    nodes.splice(0, Math.max(0, nodes.length - 1));
    nodes.push(scheduleTrack(ctx, bus, { start: at, duration: length, buffer, offset }));
    timer = window.setTimeout(() => run(at + length), Math.max(0, (at + length - ctx.currentTime - 0.4) * 1000));
  };
  run(ctx.currentTime + 0.05);
  return true;
}
