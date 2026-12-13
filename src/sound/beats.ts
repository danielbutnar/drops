/**
 * Drops beats by mood: original loops synthesised with WebAudio oscillators and noise (no samples,
 * no AI music, royalty-free). Same idea and PRNG as the clip's beat (src/clip/engine/audio.ts), with
 * one recipe per mood. A loop is rendered once, offline, into a short buffer (8 bars, mono) whose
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

export const LOOP_BARS = 8;
const RATE = 32000;

/** One mood's loop, rendered offline: ~16 s at 120 bpm, mono, 32 kHz (about 2 MB in memory). */
export async function renderMoodLoop(mood: MoodId, bpm: number, seed: number): Promise<AudioBuffer> {
  const r = RECIPES[mood] ?? RECIPES.anthem;
  const beat = 60 / Math.max(60, Math.min(180, bpm));
  const bar = beat * 4;
  const loop = bar * LOOP_BARS;
  const tail = 1.5;
  const Offline = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const ctx = new Offline(1, Math.ceil((loop + tail) * RATE), RATE);
  const random = rng(seed);
  const key = 45 + Math.floor(random() * 7);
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
  feedback.gain.value = r.echo;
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
  for (let b = 0; b < LOOP_BARS + 1; b += 1) {
    const t0 = b * bar;
    if (t0 >= loop + tail - 0.01) break;
    const root = key + progression[Math.floor(b / 2) % progression.length];
    const at = (s: number) => t0 + s * step + (s % 2 === 1 ? r.swing * step : 0);
    pad(t0, root, bar);
    for (const s of r.kick) kick(at(s));
    for (const s of r.snare) {
      noiseHit(at(s), "bandpass", mood === "hype" ? 1500 : 1900, 0.42, mood === "chill" ? 0.12 : 0.2);
      if (mood === "anthem" || mood === "festival") noiseHit(at(s) + 0.012, "bandpass", 1200, 0.25, 0.14);
    }
    if (r.hats > 0) {
      for (let s = 0; s < 16; s += r.hats) noiseHit(at(s), "highpass", 7600, s % 4 === 2 ? 0.16 : 0.1, 0.04);
      // Hype: a hat roll at the end of every second bar.
      if (mood === "hype" && b % 2 === 1) for (let k = 0; k < 6; k += 1) noiseHit(t0 + 14 * step + (k * step) / 3, "highpass", 8000, 0.11, 0.03);
    }
    if (r.openHat) for (const s of [2, 6, 10, 14]) noiseHit(at(s), "highpass", 6500, 0.12, 0.18);
    for (const s of r.bass) {
      const length = mood === "hype" ? step * 5 : mood === "dreamy" ? step * 7 : step * 1.6;
      tone(at(s), root - 12 + (mood === "hype" ? 0 : 12), length, r.bassWave, mood === "hype" ? 0.5 : 0.28, mood === "afterhours" ? 500 : 900);
    }
    if (r.arp > 0 && b >= 2) {
      const n = r.arp;
      for (let i = 0; i < n; i += 1) {
        const t = t0 + (i * bar) / n;
        tone(t, root + 24 + arpShape[i % arpShape.length], mood === "dreamy" ? 0.45 : 0.16, r.arpWave, mood === "dreamy" ? 0.07 : 0.04, r.cutoff, true);
      }
    }
    if (b % 4 === 0) noiseHit(t0, "highpass", 4500, mood === "chill" || mood === "dreamy" ? 0.05 : 0.12, 1.4);
  }

  const out = await ctx.startRendering();
  // Fold the tail onto the head and cut at the loop point: a seamless loop.
  const length = Math.floor(loop * RATE);
  const loopBuffer = ctx.createBuffer(1, length, RATE);
  const src = out.getChannelData(0);
  const dst = loopBuffer.getChannelData(0);
  dst.set(src.subarray(0, length));
  for (let i = length; i < src.length; i += 1) dst[i - length] += src[i];
  return loopBuffer;
}
