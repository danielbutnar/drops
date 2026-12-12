/**
 * The clip's procedural beat: original, synthesised with WebAudio oscillators and noise, no
 * samples. The same function schedules it on a live AudioContext (playback, MediaRecorder) and
 * on an OfflineAudioContext (the MP4 export), so what you hear is what you export.
 */

type Rng = () => number;

/** Small deterministic PRNG (mulberry32): one seed, one beat. */
export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const midiHz = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** Minor-key progressions as semitone offsets from the key's root (i–VI–III–VII and friends). */
const PROGRESSIONS = [
  [0, -4, 3, -2],
  [0, 5, -4, -2],
  [0, -2, -4, -5],
  [0, 3, -4, -2],
];

export type BeatOptions = {
  /** When the first beat lands, in the context's time (seconds). */
  start: number;
  /** Length of the music in seconds; the last 0.6 s fade out. */
  duration: number;
  bpm: number;
  seed: number;
};

function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 1);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const random = rng(7);
  for (let i = 0; i < length; i += 1) data[i] = random() * 2 - 1;
  return buffer;
}

/**
 * Schedules the whole beat at once (a 10–15 s clip is a few hundred nodes). Returns a stop()
 * for live playback.
 */
export function scheduleBeat(ctx: BaseAudioContext, destination: AudioNode, options: BeatOptions): { stop: () => void } {
  const random = rng(options.seed);
  // Keep the beat in a lively range: slow ballads run in double time.
  let bpm = options.bpm;
  while (bpm < 84) bpm *= 2;
  while (bpm > 150) bpm /= 2;
  const beat = 60 / bpm;
  const t0 = options.start;
  const end = t0 + options.duration;
  const keyRoot = 45 + Math.floor(random() * 7); // A2..D#3
  const progression = PROGRESSIONS[Math.floor(random() * PROGRESSIONS.length)];
  const noise = noiseBuffer(ctx);
  const sources: AudioScheduledSourceNode[] = [];

  // Master: gentle glue compression, then a fade at the end.
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, t0);
  master.gain.exponentialRampToValueAtTime(0.9, t0 + 0.04);
  master.gain.setValueAtTime(0.9, Math.max(t0 + 0.05, end - 0.6));
  master.gain.linearRampToValueAtTime(0.0001, end);
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.knee.value = 8;
  comp.ratio.value = 4;
  comp.attack.value = 0.004;
  comp.release.value = 0.18;
  master.connect(comp);
  comp.connect(destination);

  const keep = <T extends AudioScheduledSourceNode>(node: T, at: number, stopAt: number): T => {
    node.start(at);
    node.stop(Math.min(stopAt, end + 0.05));
    sources.push(node);
    return node;
  };

  const kick = (at: number, level = 1) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(150, at);
    osc.frequency.exponentialRampToValueAtTime(42, at + 0.13);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.95 * level, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.38);
    osc.connect(gain).connect(master);
    keep(osc, at, at + 0.4);
  };

  const snare = (at: number, level = 1) => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 1900;
    band.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.42 * level, at + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
    src.connect(band).connect(gain).connect(master);
    keep(src, at, at + 0.22);
    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    body.type = "triangle";
    body.frequency.setValueAtTime(200, at);
    body.frequency.exponentialRampToValueAtTime(140, at + 0.08);
    bodyGain.gain.setValueAtTime(0.0001, at);
    bodyGain.gain.exponentialRampToValueAtTime(0.22 * level, at + 0.003);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.1);
    body.connect(bodyGain).connect(master);
    keep(body, at, at + 0.12);
  };

  const hat = (at: number, open: boolean, level = 1) => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const high = ctx.createBiquadFilter();
    high.type = "highpass";
    high.frequency.value = 7200;
    const gain = ctx.createGain();
    const decay = open ? 0.22 : 0.045;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.16 * level, at + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    src.connect(high).connect(gain).connect(master);
    keep(src, at, at + decay + 0.02);
  };

  const bass = (at: number, note: number, length: number) => {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(midiHz(note), at);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(900, at);
    filter.frequency.exponentialRampToValueAtTime(220, at + length);
    filter.Q.value = 6;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.3, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(filter).connect(gain).connect(master);
    keep(osc, at, at + length + 0.02);
  };

  const pad = (at: number, root: number, length: number) => {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 1500;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(0.05, at + 0.25);
    gain.gain.setValueAtTime(0.05, at + length - 0.2);
    gain.gain.linearRampToValueAtTime(0.0001, at + length);
    filter.connect(gain).connect(master);
    // Minor triad an octave up, two detuned voices each.
    for (const interval of [12, 15, 19]) {
      for (const detune of [-7, 7]) {
        const osc = ctx.createOscillator();
        osc.type = "triangle";
        osc.frequency.value = midiHz(root + interval);
        osc.detune.value = detune;
        osc.connect(filter);
        keep(osc, at, at + length + 0.02);
      }
    }
  };

  const pluck = (at: number, note: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.value = midiHz(note);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(2600, at);
    filter.frequency.exponentialRampToValueAtTime(500, at + 0.18);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.045, at + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
    osc.connect(filter).connect(gain).connect(master);
    keep(osc, at, at + 0.24);
  };

  const crash = (at: number) => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const high = ctx.createBiquadFilter();
    high.type = "highpass";
    high.frequency.value = 4500;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.14, at + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.6);
    src.connect(high).connect(gain).connect(master);
    keep(src, at, at + 1.7);
  };

  // Patterns, chosen once per seed.
  const kickPattern = random() < 0.5 ? [0, 2.5] : [0, 1.75, 2.5];
  const bassPattern = random() < 0.5 ? [0, 0.75, 2, 2.75] : [0, 1.5, 2, 3.5];
  const arpOrder = random() < 0.5 ? [0, 7, 12, 15] : [0, 3, 7, 12];
  const bar = beat * 4;
  const bars = Math.ceil(options.duration / bar) + 1;

  crash(t0);
  for (let b = 0; b < bars; b += 1) {
    const barStart = t0 + b * bar;
    if (barStart >= end) break;
    const root = keyRoot + progression[b % progression.length];
    pad(barStart, root, Math.min(bar, end - barStart));
    for (const k of kickPattern) if (barStart + k * beat < end) kick(barStart + k * beat);
    for (const s of [1, 3]) if (barStart + s * beat < end) snare(barStart + s * beat, b === 0 && s === 1 ? 0.7 : 1);
    for (let e = 0; e < 8; e += 1) {
      const at = barStart + (e * beat) / 2;
      if (at < end) hat(at, e === 7 && b % 2 === 1, e % 2 === 0 ? 0.8 : 1);
    }
    for (const p of bassPattern) {
      const at = barStart + p * beat;
      if (at < end) bass(at, root, beat * 0.7);
    }
    if (b >= 1) {
      for (let s = 0; s < 8; s += 1) {
        const at = barStart + (s * beat) / 2;
        if (at < end - 0.3) pluck(at, root + 24 + arpOrder[s % arpOrder.length]);
      }
    }
  }
  // Land the ending on a downbeat hit.
  const lastBar = t0 + Math.floor((options.duration - 0.05) / bar) * bar;
  if (lastBar > t0 && lastBar < end - 0.4) crash(lastBar);

  return {
    stop: () => {
      for (const source of sources) {
        try {
          source.stop();
        } catch {
          // Already stopped.
        }
      }
      try {
        master.disconnect();
      } catch {
        // Already disconnected.
      }
    },
  };
}

/** Beat length in ms as the visuals should follow it (same double-time rule as the audio). */
export function beatMs(bpm: number): number {
  let b = bpm;
  while (b < 84) b *= 2;
  while (b > 150) b /= 2;
  return 60000 / b;
}

/** An official track never plays for longer than this, from its start_s (never the full song). */
export const MAX_TRACK_S = 30;

const phases = new WeakMap<AudioBuffer, Map<string, number>>();

/**
 * Where the track's beats fall near `startS`: the offset φ in [0, one beat) such that beats sit at
 * startS + φ + k·(60/bpm). Found from an onset envelope (10 ms energy rises) over 8 s, by testing
 * every phase in 10 ms steps against the bpm grid. Starting the track at startS + φ puts its beats
 * on the clip's cuts, which run on the same grid from the clip's first frame. Cached per buffer.
 */
export function beatPhase(buffer: AudioBuffer, startS: number, bpm: number): number {
  const key = `${startS.toFixed(3)}:${bpm}`;
  const known = phases.get(buffer)?.get(key);
  if (known !== undefined) return known;
  const beat = 60 / Math.max(40, Math.min(220, bpm));
  const rate = buffer.sampleRate;
  const hop = Math.round(rate / 100);
  const fps = rate / hop;
  const from = Math.max(0, Math.floor(startS * rate));
  const to = Math.min(buffer.length, from + 8 * rate);
  const frames = Math.floor((to - from) / hop);
  let phase = 0;
  if (frames > 2 * beat * fps) {
    const channels = Array.from({ length: Math.min(buffer.numberOfChannels, 2) }, (_, c) => buffer.getChannelData(c));
    const energy = new Float32Array(frames);
    for (let f = 0; f < frames; f += 1) {
      let sum = 0;
      const base = from + f * hop;
      for (const data of channels) for (let i = 0; i < hop; i += 1) sum += data[base + i] * data[base + i];
      energy[f] = Math.log1p(1000 * sum / (hop * channels.length));
    }
    const onset = new Float32Array(frames);
    for (let f = 1; f < frames; f += 1) onset[f] = Math.max(0, energy[f] - energy[f - 1]);
    let best = -1;
    for (let p = 0; p < beat; p += 0.01) {
      let score = 0;
      for (let t = p; t * fps < frames - 1; t += beat) {
        const f = Math.round(t * fps);
        score += Math.max(onset[f], 0.5 * onset[f - 1] || 0, 0.5 * onset[f + 1] || 0);
      }
      if (score > best) {
        best = score;
        phase = p;
      }
    }
  }
  if (!phases.has(buffer)) phases.set(buffer, new Map());
  phases.get(buffer)?.set(key, phase);
  return phase;
}

/**
 * The official track from `offset` for `duration` (capped at MAX_TRACK_S), with a short ramp in
 * and a longer ramp out so it never starts or stops on a click.
 */
export function scheduleTrack(ctx: BaseAudioContext, destination: AudioNode, options: { start: number; duration: number; buffer: AudioBuffer; offset: number }): { stop: () => void } {
  const { start, buffer } = options;
  const offset = Math.min(Math.max(options.offset, 0), Math.max(buffer.duration - 0.5, 0));
  const duration = Math.min(options.duration, MAX_TRACK_S, Math.max(buffer.duration - offset, 0.5));
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const gain = ctx.createGain();
  const end = start + duration;
  const fadeIn = Math.min(0.25, duration / 4);
  const fadeOut = Math.min(1, duration / 4);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.9, start + fadeIn);
  gain.gain.setValueAtTime(0.9, Math.max(start + fadeIn + 0.01, end - fadeOut));
  gain.gain.linearRampToValueAtTime(0.0001, end);
  source.connect(gain).connect(destination);
  source.start(start, offset, duration + 0.05);
  return {
    stop: () => {
      try {
        source.stop();
      } catch {
        // Already stopped.
      }
      try {
        gain.disconnect();
      } catch {
        // Already disconnected.
      }
    },
  };
}

/** The clip's sound: the official track when the Drop has one and it loaded, else the beat. */
export function scheduleClipAudio(ctx: BaseAudioContext, destination: AudioNode, options: { start: number; duration: number; bpm: number; seed: number; track: AudioBuffer | null; offset: number }): { stop: () => void } {
  if (options.track) {
    // Start on the track's own beat so the cuts (on the bpm grid from the first frame) land on it.
    const offset = options.offset + beatPhase(options.track, options.offset, options.bpm);
    return scheduleTrack(ctx, destination, { start: options.start, duration: options.duration, buffer: options.track, offset });
  }
  return scheduleBeat(ctx, destination, options);
}
