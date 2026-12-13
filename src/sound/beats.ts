/**
 * Drops beats by mood: original loops synthesised with WebAudio oscillators and noise (no samples,
 * no AI music, royalty-free). Same idea and PRNG as the clip's beat (src/clip/engine/audio.ts), with
 * one recipe per mood. A loop is rendered once, offline, into a short buffer (4 bars, mono) whose
 * tail is folded onto its head, so it loops without a seam; the feed then plays the buffer, which
 * keeps scrolling light (no live scheduling of hundreds of nodes per card).
 */
import { rng } from "@/clip/engine/audio";
import type { MoodId } from "./model";

type Recipe = {
  /** Kick steps in a 16-step bar. */
  kick: number[];
  /** Clap/snare steps. */
  snare: number[];
  /** Closed hats: every n-th 16th (1 = all, 2 = 8ths, 0 = none); open hats on the off-beats. */
  hats: number;
  openHat: boolean;
  swing: number;
  /** Bass steps; "glide" = a long 808 that follows the root. */
  bass: number[];
  bassWave: OscillatorType;
  pad: number;
  padWave: OscillatorType;
  major: boolean;
  /** Chord extensions on top of the triad (7ths for chill). */
  seventh: boolean;
  /** Arp from bar 3: 16ths, 8ths or none; and its voice. */
  arp: 0 | 8 | 16;
  arpWave: OscillatorType;
  echo: number;
  kickLevel: number;
  cutoff: number;
};

const RECIPES: Record<MoodId, Recipe> = {
  anthem: { kick: [0, 4, 8, 12], snare: [4, 12], hats: 2, openHat: true, swing: 0, bass: [0, 3, 6, 8, 11, 14], bassWave: "sawtooth", pad: 0.075, padWave: "sawtooth", major: true, seventh: false, arp: 8, arpWave: "square", echo: 0.25, kickLevel: 1, cutoff: 2600 },
  festival: { kick: [0, 4, 8, 12], snare: [4, 12], hats: 1, openHat: true, swing: 0, bass: [2, 6, 10, 14], bassWave: "sawtooth", pad: 0.05, padWave: "triangle", major: false, seventh: false, arp: 16, arpWave: "square", echo: 0.3, kickLevel: 1, cutoff: 2200 },
  hype: { kick: [0, 7, 10], snare: [8], hats: 1, openHat: false, swing: 0, bass: [0, 7, 10], bassWave: "sine", pad: 0.03, padWave: "triangle", major: false, seventh: false, arp: 8, arpWave: "square", echo: 0.15, kickLevel: 1.1, cutoff: 1800 },
  chill: { kick: [0, 7, 10], snare: [4, 12], hats: 2, openHat: false, swing: 0.18, bass: [0, 7, 10], bassWave: "triangle", pad: 0.06, padWave: "triangle", major: true, seventh: true, arp: 0, arpWave: "sine", echo: 0.2, kickLevel: 0.7, cutoff: 1100 },
  dreamy: { kick: [0, 10], snare: [], hats: 4, openHat: false, swing: 0, bass: [0, 8], bassWave: "sine", pad: 0.085, padWave: "sawtooth", major: true, seventh: true, arp: 8, arpWave: "sine", echo: 0.45, kickLevel: 0.6, cutoff: 1300 },
  afterhours: { kick: [0, 4, 8, 12], snare: [], hats: 1, openHat: true, swing: 0, bass: [3, 7, 11, 15], bassWave: "square", pad: 0, padWave: "triangle", major: false, seventh: false, arp: 16, arpWave: "sawtooth", echo: 0.35, kickLevel: 1, cutoff: 900 },
};

const MINOR_PROGRESSIONS = [[0, -4, 3, -2], [0, 5, -4, -2], [0, -2, -4, -5], [0, 3, -4, -2]];
const MAJOR_PROGRESSIONS = [[0, 7, 9, 5], [0, 5, 9, 7], [0, 9, 5, 7], [5, 7, 0, 0]];
const midiHz = (note: number) => 440 * 2 ** ((note - 69) / 12);

export const LOOP_BARS = 4;
const RATE = 24000;

/** One mood's loop, rendered offline: 8 s at 120 bpm, mono, 24 kHz (under 1 MB in memory). */
/** What makes one Drop's beat its own: the Drop's colours and format, next to its id (the seed). */
export type BeatSignature = { palette?: readonly string[]; type?: string };

/** Key, tempo, motif and lead of a rendered loop (for the credits and the distinctness check). */
export type BeatMeta = { key: string; bpm: number; motif: string; lead: OscillatorType; dropBar: number };
const metas = new WeakMap<AudioBuffer, BeatMeta>();
export const beatMeta = (buffer: AudioBuffer) => metas.get(buffer) ?? null;

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

function hueOf(hex: string | undefined): { hue: number; light: number; sat: number } | null {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex ?? "").trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const light = (max + min) / 2;
  const d = max - min;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * light - 1));
  let hue = 0;
  if (d !== 0) hue = max === r ? 60 * (((g - b) / d) % 6) : max === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  return { hue: (hue + 360) % 360, light, sat };
}

export async function renderMoodLoop(mood: MoodId, bpmIn: number, seed: number, sig: BeatSignature = {}): Promise<AudioBuffer> {
  const r = RECIPES[mood] ?? RECIPES.anthem;
  // Every Drop its own tempo inside the mood (±4 bpm from the seed), key and motif.
  const bpm = Math.max(60, Math.min(180, Math.round(bpmIn) + (((seed >>> 4) % 9) - 4)));
  const beat = 60 / bpm;
  const bar = beat * 4;
  const loop = bar * LOOP_BARS;
  const tail = 1.5;
  const Offline = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const ctx = new Offline(1, Math.ceil((loop + tail) * RATE), RATE);
  const random = rng(seed);
  const key = 40 + (seed % 12);
  const progs = r.major ? MAJOR_PROGRESSIONS : MINOR_PROGRESSIONS;
  const progression = progs[Math.floor(random() * progs.length)];

  // Bus: glue compression, a feedback echo for the melodic parts.
  const master = ctx.createGain();
  master.gain.value = 0.85;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 4;
  comp.attack.value = 0.004;
  comp.release.value = 0.2;
  master.connect(comp).connect(ctx.destination);
  const echoIn = ctx.createGain();
  const delay = ctx.createDelay(2);
  delay.delayTime.value = beat * 0.75;
  const feedback = ctx.createGain();
  // The lead's voice from the Drop's accent colour: hue picks the wave, lightness the brightness.
  const accent = hueOf(sig.palette?.[1]) ?? hueOf(sig.palette?.[2]) ?? { hue: (seed % 360), light: 0.5, sat: 0.5 };
  const LEADS: OscillatorType[] = ["square", "sawtooth", "triangle", "sine"];
  const lead: OscillatorType = LEADS[Math.floor(accent.hue / 90) % 4];
  const leadCutoff = 1400 + accent.light * 2600;
  feedback.gain.value = Math.min(0.55, r.echo + accent.sat * 0.12);
  const echoTone = ctx.createBiquadFilter();
  echoTone.type = "lowpass";
  echoTone.frequency.value = 2400;
  echoIn.connect(delay).connect(echoTone).connect(feedback).connect(delay);
  echoTone.connect(master);

  const noise = ctx.createBuffer(1, RATE, RATE);
  const data = noise.getChannelData(0);
  const nr = rng(7);
  for (let i = 0; i < data.length; i += 1) data[i] = nr() * 2 - 1;

  const env = (g: GainNode, at: number, peak: number, attack: number, decay: number) => {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  };
  const kick = (at: number) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(mood === "hype" ? 120 : 150, at);
    o.frequency.exponentialRampToValueAtTime(mood === "hype" ? 38 : 45, at + 0.12);
    env(g, at, 0.95 * r.kickLevel, 0.004, mood === "hype" ? 0.5 : 0.32);
    o.connect(g).connect(master);
    o.start(at);
    o.stop(at + 0.6);
  };
  const noiseHit = (at: number, type: BiquadFilterType, freq: number, peak: number, decay: number) => {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    env(g, at, peak, 0.002, decay);
    s.connect(f).connect(g).connect(master);
    s.start(at, random() * 0.5);
    s.stop(at + decay + 0.05);
  };
  const tone = (at: number, note: number, length: number, wave: OscillatorType, peak: number, cutoff: number, toEcho = false) => {
    const o = ctx.createOscillator();
    o.type = wave;
    o.frequency.setValueAtTime(midiHz(note), at);
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(cutoff, at);
    f.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff / 4), at + length);
    const g = ctx.createGain();
    env(g, at, peak, 0.006, length);
    o.connect(f).connect(g).connect(master);
    if (toEcho) g.connect(echoIn);
    o.start(at);
    o.stop(at + length + 0.05);
  };
  const pad = (at: number, root: number, length: number) => {
    if (r.pad <= 0) return;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(r.cutoff * 0.6, at);
    f.frequency.linearRampToValueAtTime(r.cutoff, at + length * 0.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(r.pad, at + Math.min(0.4, length / 3));
    g.gain.setValueAtTime(r.pad, at + length - 0.15);
    g.gain.linearRampToValueAtTime(0.0001, at + length);
    f.connect(g).connect(master);
    if (mood === "dreamy") g.connect(echoIn);
    const third = r.major ? 4 : 3;
    const voices = r.seventh ? [12, 12 + third, 19, 12 + (r.major ? 11 : 10)] : [12, 12 + third, 19];
    for (const interval of voices) {
      for (const detune of [-8, 8]) {
        const o = ctx.createOscillator();
        o.type = r.padWave;
        o.frequency.value = midiHz(root + interval);
        o.detune.value = detune;
        o.connect(f);
        o.start(at);
        o.stop(at + length + 0.05);
      }
    }
  };

  const step = beat / 4;
  const arpShape = random() < 0.5 ? [0, 7, 12, r.major ? 16 : 15] : [0, r.major ? 4 : 3, 7, 12];
  // The Drop's 2-bar motif: 16 eighth notes on the pentatonic scale, a seeded random walk with
  // rests (sparser for art formats, busier for naming ones). It is the recognisable part.
  const scale = r.major ? [0, 2, 4, 7, 9, 12, 14, 16] : [0, 3, 5, 7, 10, 12, 15, 17];
  const density = sig.type === "design" || sig.type === "merch" ? 0.45 : sig.type === "song_title" ? 0.7 : 0.58;
  const motif: (number | null)[] = [];
  let degree = Math.floor(random() * 4);
  for (let i = 0; i < 16; i += 1) {
    if (i > 0 && random() > density) { motif.push(null); continue; }
    degree = Math.max(0, Math.min(scale.length - 1, degree + Math.floor(random() * 5) - 2));
    motif.push(scale[degree]);
  }
  // Drum variants from the seed: one extra kick, a ghost snare, hats straight or busier.
  const extraKick = [3, 6, 11, 14][seed % 4];
  const ghost = (seed >>> 3) % 2 === 0 ? 7 : 15;
  const hatEvery = r.hats === 0 ? 0 : (seed >>> 5) % 3 === 0 ? Math.max(1, r.hats / 2) : r.hats;
  for (let b = 0; b < LOOP_BARS + 1; b += 1) {
    const t0 = b * bar;
    if (t0 >= loop + tail - 0.01) break;
    const root = key + progression[b % progression.length];
    const at = (s: number) => t0 + s * step + (s % 2 === 1 ? r.swing * step : 0);
    pad(t0, root, bar);
    const bi = b % LOOP_BARS;
    // Bar 3 builds (kick out for its last beat, a snare roll), bar 0 is the drop (crash, full kit):
    // playback starts on the drop, so it hits as the card settles into view.
    const build = bi === LOOP_BARS - 1;
    for (const s of [...r.kick, ...(r.kick.length >= 3 ? [extraKick] : [])]) if (!(build && s >= 12)) kick(at(s));
    if (r.snare.length) noiseHit(at(ghost), "bandpass", 2200, 0.12, 0.06);
    if (build) for (let k = 0; k < 4; k += 1) noiseHit(at(12 + k), "bandpass", 1800 + k * 250, 0.12 + k * 0.06, 0.08);
    for (const s of r.snare) {
      noiseHit(at(s), "bandpass", mood === "hype" ? 1500 : 1900, 0.42, mood === "chill" ? 0.12 : 0.2);
      if (mood === "anthem" || mood === "festival") noiseHit(at(s) + 0.012, "bandpass", 1200, 0.25, 0.14);
    }
    if (r.hats > 0) {
      for (let s = 0; s < 16; s += hatEvery) noiseHit(at(s), "highpass", 7600, s % 4 === 2 ? 0.16 : 0.1, 0.04);
      // Hype: a hat roll at the end of every second bar.
      if (mood === "hype" && b % 2 === 1) for (let k = 0; k < 6; k += 1) noiseHit(t0 + 14 * step + (k * step) / 3, "highpass", 8000, 0.11, 0.03);
    }
    if (r.openHat) for (const s of [2, 6, 10, 14]) noiseHit(at(s), "highpass", 6500, 0.12, 0.18);
    for (const s of r.bass) {
      const length = mood === "hype" ? step * 5 : mood === "dreamy" ? step * 7 : step * 1.6;
      tone(at(s), root - 12 + (mood === "hype" ? 0 : 12), length, r.bassWave, mood === "hype" ? 0.5 : 0.28, mood === "afterhours" ? 500 : 900);
    }
    // The mood's arp, quiet, under the motif.
    if (r.arp > 0) {
      const n = r.arp;
      for (let i = 0; i < n; i += 1) {
        const t = t0 + (i * bar) / n;
        tone(t, root + 24 + arpShape[i % arpShape.length], 0.14, r.arpWave, 0.022, r.cutoff, true);
      }
    }
    // The motif: two bars, again and again, in the Drop's lead voice.
    for (let i = 0; i < 8; i += 1) {
      const note = motif[(bi % 2) * 8 + i];
      if (note === null) continue;
      tone(t0 + i * 2 * step, key + 24 + note, mood === "dreamy" || mood === "chill" ? 0.4 : 0.2, lead, mood === "hype" ? 0.06 : 0.05, leadCutoff, true);
    }
    if (bi === 0) noiseHit(t0, "highpass", 4500, mood === "chill" || mood === "dreamy" ? 0.06 : 0.14, 1.4);
  }

  const out = await ctx.startRendering();
  // Fold the tail onto the head and cut at the loop point: a seamless loop.
  const length = Math.floor(loop * RATE);
  const loopBuffer = ctx.createBuffer(1, length, RATE);
  const src = out.getChannelData(0);
  const dst = loopBuffer.getChannelData(0);
  dst.set(src.subarray(0, length));
  for (let i = length; i < src.length; i += 1) dst[i - length] += src[i];
  // The strongest bar (the drop, by design bar 0): where playback starts.
  const barLen = Math.floor(length / LOOP_BARS);
  let dropBar = 0;
  let best = -1;
  for (let k = 0; k < LOOP_BARS; k += 1) {
    let sum = 0;
    for (let i = k * barLen; i < (k + 1) * barLen; i += 4) sum += dst[i] * dst[i];
    if (sum > best) { best = sum; dropBar = k; }
  }
  const motifText = motif.map((n) => (n === null ? "-" : NOTE_NAMES[(key + n) % 12])).join(" ");
  metas.set(loopBuffer, { key: `${NOTE_NAMES[key % 12]} ${r.major ? "major" : "minor"}`, bpm, motif: motifText, lead, dropBar });
  return loopBuffer;
}
