/**
 * The app's own procedural beat (no samples, no web audio files): kick, clap, hats and a bass
 * line synthesised with WebAudio, plus a soft pluck that "sings" each syllable on a melody
 * derived from the line itself. Starts only from a tap (browsers require it).
 *
 * One playback at a time, shared through a tiny store so any view of the same line (the create
 * preview, the entry page) highlights the same syllable.
 */
import { useSyncExternalStore } from "react";

export type KaraokeSnapshot = {
  /** What is playing (a line, a title …), or null when idle. */
  key: string | null;
  /** "count" during the one-bar count-in, "line" while syllables are sung, "tail" after. */
  phase: "idle" | "count" | "line" | "tail";
  /** Current syllable (0-based) while phase is "line"; -1 otherwise. */
  step: number;
  /** Beats left in the count-in (4, 3, 2, 1). */
  count: number;
  /** 0..1 progress through the whole phrase (for progress bars). */
  progress: number;
};

const IDLE: KaraokeSnapshot = { key: null, phase: "idle", step: -1, count: 0, progress: 0 };
let snapshot: KaraokeSnapshot = IDLE;
const listeners = new Set<() => void>();

function publish(next: KaraokeSnapshot) {
  if (
    next.key === snapshot.key && next.phase === snapshot.phase && next.step === snapshot.step &&
    next.count === snapshot.count && Math.abs(next.progress - snapshot.progress) < 0.01
  ) return;
  snapshot = next;
  for (const fn of listeners) fn();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The shared playback state; `key` tells a view whether it is the one playing. */
export function useKaraoke(): KaraokeSnapshot {
  return useSyncExternalStore(subscribe, () => snapshot, () => IDLE);
}

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let current: { bus: GainNode; frame: number } | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  // iOS: play through the ring/silent switch like a media app, not like a ringtone.
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) {
    try { session.type = "playback"; } catch { /* older Safari */ }
  }
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === "suspended") void ctx.resume();
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 7;
    for (let i = 0; i < data.length; i += 1) {
      seed = (seed * 16807) % 2147483647;
      data[i] = (seed / 2147483647) * 2 - 1;
    }
  }
  return ctx;
}

function env(c: AudioContext, bus: AudioNode, t: number, peak: number, decay: number, attack = 0.003): GainNode {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(bus);
  return g;
}

function kick(c: AudioContext, bus: AudioNode, t: number) {
  const o = c.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(150, t);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
  o.connect(env(c, bus, t, 0.9, 0.34));
  o.start(t);
  o.stop(t + 0.4);
}

function noiseHit(c: AudioContext, bus: AudioNode, t: number, kind: "clap" | "hat") {
  if (!noise) return;
  const src = c.createBufferSource();
  src.buffer = noise;
  const filter = c.createBiquadFilter();
  if (kind === "clap") {
    filter.type = "bandpass";
    filter.frequency.value = 1700;
    filter.Q.value = 0.9;
  } else {
    filter.type = "highpass";
    filter.frequency.value = 7200;
  }
  src.connect(filter);
  filter.connect(kind === "clap" ? env(c, bus, t, 0.55, 0.16) : env(c, bus, t, 0.12, 0.045, 0.001));
  src.start(t, Math.random() * 0.5);
  src.stop(t + 0.25);
}

function tone(c: AudioContext, bus: AudioNode, t: number, freq: number, dur: number, type: OscillatorType, peak: number, cutoff?: number) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  let node: AudioNode = o;
  if (cutoff) {
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = cutoff;
    o.connect(f);
    node = f;
  }
  node.connect(env(c, bus, t, peak, dur, 0.006));
  o.start(t);
  o.stop(t + dur + 0.05);
}

// A minor: Am – F – C – G, one chord per bar; the melody walks the A minor pentatonic.
const BASS = [110, 87.31, 130.81, 98];
const SCALE = [392, 440, 523.25, 587.33, 659.25, 783.99, 880];

/** The melody for a line: deterministic from its text, resolving on the root. */
function melody(seed: number, steps: number): number[] {
  const notes: number[] = [];
  let at = 1 + (seed % 4);
  let s = seed || 1;
  for (let i = 0; i < steps; i += 1) {
    s = (s * 48271) % 2147483647;
    const move = [-1, 0, 1, 1, 2, -2][s % 6];
    at = Math.max(0, Math.min(SCALE.length - 1, at + move));
    notes.push(SCALE[i === steps - 1 ? 1 : at]);
  }
  return notes;
}

export function stopKaraoke() {
  if (current) {
    const { bus, frame } = current;
    cancelAnimationFrame(frame);
    try {
      bus.gain.setTargetAtTime(0.0001, bus.context.currentTime, 0.03);
      window.setTimeout(() => bus.disconnect(), 200);
    } catch { /* already gone */ }
    current = null;
  }
  publish(IDLE);
}

/**
 * Plays a one-bar count-in, then one syllable per step over the beat, then a short tail.
 * Slow songs (under 100 bpm) sing on eighth notes so a line never drags.
 * Returns false when this browser has no WebAudio (the view then stays static).
 */
export function playKaraoke(opts: { key: string; bpm: number; steps: number; seed: number; sing?: boolean }): boolean {
  stopKaraoke();
  const c = audio();
  if (!c) return false;
  const bpm = Math.max(60, Math.min(180, Math.round(opts.bpm || 96)));
  const beat = 60 / bpm;
  const perBeat = bpm < 100 ? 2 : 1;
  const step = beat / perBeat;
  const halfTime = bpm >= 130;
  const steps = Math.max(1, opts.steps);

  const bus = c.createGain();
  bus.gain.value = 0.8;
  const comp = c.createDynamicsCompressor();
  bus.connect(comp);
  comp.connect(c.destination);

  const t0 = c.currentTime + 0.08;
  const lineStart = t0 + 4 * beat;
  const lineBeats = Math.ceil((steps * step) / beat);
  const bars = 1 + Math.ceil(lineBeats / 4) + 1;
  const end = t0 + bars * 4 * beat;

  for (let b = 0; b < bars * 4; b += 1) {
    const t = t0 + b * beat;
    const inBar = b % 4;
    const bar = Math.floor(b / 4);
    if (bar === 0) {
      // Count-in: hats and a rim click on every beat, the kick only on one.
      noiseHit(c, bus, t, "hat");
      tone(c, bus, t, inBar === 0 ? 1568 : 1046.5, 0.05, "square", 0.08);
      if (inBar === 0) kick(c, bus, t);
      continue;
    }
    if (halfTime ? inBar === 0 : inBar === 0 || inBar === 2) kick(c, bus, t);
    if (halfTime ? inBar === 2 : inBar === 1 || inBar === 3) noiseHit(c, bus, t, "clap");
    if (!halfTime && inBar === 1) kick(c, bus, t + beat / 2);
    noiseHit(c, bus, t, "hat");
    noiseHit(c, bus, t + beat / 2, "hat");
    if (inBar === 0 || inBar === 2) tone(c, bus, t, BASS[(bar - 1) % 4], beat * 1.6, "sawtooth", 0.22, 520);
  }
  if (opts.sing !== false) {
    melody(opts.seed, steps).forEach((freq, i) => {
      const t = lineStart + i * step;
      tone(c, bus, t, freq, Math.min(0.45, step * 0.9), "triangle", 0.2);
      tone(c, bus, t, freq * 2, 0.12, "sine", 0.05);
    });
  }

  const tick = () => {
    const now = c.currentTime;
    if (now >= end) {
      stopKaraoke();
      return;
    }
    const progress = Math.max(0, Math.min(1, (now - t0) / (end - t0)));
    if (now < lineStart) {
      publish({ key: opts.key, phase: "count", step: -1, count: Math.max(1, 4 - Math.floor((now - t0) / beat)), progress });
    } else {
      const index = Math.floor((now - lineStart) / step);
      publish(index < steps
        ? { key: opts.key, phase: "line", step: index, count: 0, progress }
        : { key: opts.key, phase: "tail", step: -1, count: 0, progress });
    }
    if (current) current.frame = requestAnimationFrame(tick);
  };
  current = { bus, frame: requestAnimationFrame(tick) };
  publish({ key: opts.key, phase: "count", step: -1, count: 4, progress: 0 });
  return true;
}
