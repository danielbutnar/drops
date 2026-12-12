"use client";

/**
 * One shared AudioContext for clip playback. Browsers (iOS Safari above all, also in silent
 * mode once a context is running) only start audio from a tap: call unlockAudio() inside any
 * tap handler (Play, Make it real) and later playback can start without another tap.
 * Light on purpose: /live and /stage import it without the clip engine.
 */
let shared: AudioContext | null = null;

export function audioContext(): AudioContext | null {
  return shared;
}

export function unlockAudio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    if (!shared || shared.state === "closed") {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      shared = new Ctor({ latencyHint: "playback" });
    }
    if (shared.state === "suspended") void shared.resume();
    // A silent one-sample buffer, started inside the gesture, unlocks iOS output.
    const buffer = shared.createBuffer(1, 1, shared.sampleRate);
    const source = shared.createBufferSource();
    source.buffer = buffer;
    source.connect(shared.destination);
    source.start(0);
    return shared;
  } catch {
    return null;
  }
}

export function audioRunning(): boolean {
  return shared?.state === "running";
}
