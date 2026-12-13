/**
 * The app's own procedural beat (no samples, no web audio files): kick, clap, hats and a bass
 * line synthesised with WebAudio, plus a soft pluck that "sings" each syllable on a melody
 * derived from the line itself. Starts only from a tap (browsers require it).
 *
 * One playback at a time, shared through a tiny store so any view of the same line (the create
 * preview, the entry page) highlights the same syllable.
 */
import { useSyncExternalStore } from "react";
import { unlockAudio } from "@/clip/audioUnlock";
import { masterOut } from "@/sound/master";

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
/** Bumped on every play/stop so a track that finishes loading late never starts. */
let generation = 0;
const tracks = new Map<string, Promise<AudioBuffer | null>>();

/** An official track excerpt (served by /api/media from the private bucket), decoded once. */
function loadTrack(c: AudioContext, url: string): Promise<AudioBuffer | null> {
  let pending = tracks.get(url);
  if (!pending) {
    pending = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((data) => c.decodeAudioData(data))
      .catch(() => {
        tracks.delete(url);
        return null;
      });
    tracks.set(url, pending);
  }
  return pending;
}

function audio(): AudioContext | null {
  // The same tap unlock as the clips: one shared context resumed inside the tap, a silent buffer
  // that unlocks iOS output, and the iOS "playback" session (navigator.audioSession plus a silent
  // <audio> loop), so the beat is not muted by the ringer switch or left suspended/interrupted.
  const c = unlockAudio();
  if (!c) return null;
  if (c !== ctx) noise = null;
  ctx = c;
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
  generation += 1;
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

export type KaraokeTrack = { url: string; startS: number; bpm: number };

/**
 * Plays a one-bar count-in, then one syllable per step over the beat, then a short tail.
 * Slow songs (under 100 bpm) sing on eighth notes so a line never drags. With `track` (an
 * artist's official track excerpt) the track plays from `startS` (its first bar is the count-in)
 * and the highlight follows its bpm; if it cannot load, the procedural beat plays instead.
 * Returns false when this browser has no WebAudio (the view then stays static).
 */
export function playKaraoke(opts: { key: string; bpm: number; steps: number; seed: number; sing?: boolean; track?: KaraokeTrack | null }): boolean {
  stopKaraoke();
  const c = audio();
  if (!c) return false;
  const mine = generation;
  if (opts.track) {
    publish({ key: opts.key, phase: "count", step: -1, count: 4, progress: 0 });
    const track = opts.track;
    void loadTrack(c, track.url).then((buffer) => {
      if (mine !== generation) return;
      schedule(c, { ...opts, bpm: buffer ? track.bpm : opts.bpm }, buffer ? { buffer, startS: track.startS } : null);
    });
    return true;
  }
  schedule(c, opts, null);
  return true;
}

/** The beat's level into the master chain: +4 dB (10^(4/20)). */
const BEAT_LIFT = 1.585;

function schedule(c: AudioContext, opts: { key: string; bpm: number; steps: number; seed: number; sing?: boolean }, track: { buffer: AudioBuffer; startS: number } | null) {
  const bpm = Math.max(50, Math.min(200, opts.bpm || 96));
  const beat = 60 / bpm;
  const perBeat = bpm < 100 ? 2 : 1;
  const step = beat / perBeat;
  const halfTime = bpm >= 130;
  const steps = Math.max(1, opts.steps);

  const bus = c.createGain();
  bus.gain.value = 0.8;
  const comp = c.createDynamicsCompressor();
  bus.connect(comp);
  // +4 dB after the beat's own compressor, before the master limiter (13 Dec 08:28: the beat was the
  // quietest sound). After the compressor so its -24 dB threshold doesn't take the lift back.
  const lift = c.createGain();
  lift.gain.value = BEAT_LIFT;
  comp.connect(lift).connect(masterOut(c));

  const t0 = c.currentTime + 0.08;
  const lineStart = t0 + 4 * beat;
  const lineBeats = Math.ceil((steps * step) / beat);
  const bars = 1 + Math.ceil(lineBeats / 4) + 1;
  const end = t0 + bars * 4 * beat;

  if (track) {
    const src = c.createBufferSource();
    src.buffer = track.buffer;
    const g = c.createGain();
    g.gain.setValueAtTime(1, t0);
    g.gain.setValueAtTime(1, end - 0.6);
    g.gain.linearRampToValueAtTime(0.0001, end);
    src.connect(g);
    g.connect(bus);
    src.start(t0, Math.max(0, Math.min(track.buffer.duration - 1, track.startS)));
    src.stop(end + 0.05);
  } else {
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
  }

  const tick = () => {
    const now = c.currentTime;
    if (now >= end) {
      stopKaraoke();
      return;
    }
    const progress = Math.max(0, Math.min(1, (now - t0) / (end - t0)));
    if (now < lineStart) {
      publish({ key: opts.key, phase: "count", step: -1, count: Math.max(1, Math.min(4, 4 - Math.floor((now - t0) / beat))), progress });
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
}

/** A loop under a now-playing card: just the beat (or the track), no sung melody. */
export function playLoop(opts: { key: string; bpm: number; seed: number; bars?: number; track?: KaraokeTrack | null }): boolean {
  return playKaraoke({ key: opts.key, bpm: opts.bpm, steps: Math.max(1, (opts.bars ?? 3) * 4 * (opts.bpm < 100 ? 2 : 1) - 1), seed: opts.seed, sing: false, track: opts.track });
}
