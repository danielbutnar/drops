/**
 * The app's one master output per live AudioContext: every sound (the feed card sound, the Drop
 * cover player, "Play it on a beat", the clip player, the stage music) goes through it instead of
 * straight to ctx.destination.
 *
 * master gain (+6 dB net) → limiter (DynamicsCompressor: -6 dB threshold, hard knee, 20:1, 2 ms
 * attack) → soft clip (a WaveShaper whose curve never passes 0.92) → destination. The browser's
 * compressor adds its own make-up gain (about +3.4 dB at these settings), so the gain in front is
 * +2.6 dB for +6 dB overall below the threshold. The compressor's attack lets a transient through
 * for a few ms; the soft clip catches it, so the output never reaches 1.0 (measured, 13 Dec).
 * Offline renders and exports keep their own levels (they never come here).
 *
 * A read-only probe for checks: window.__dropsAudio lists each context with an analyser after the
 * limiter (what reaches the speakers). No timers, no rAF: it is read only when a check asks.
 */
export const MASTER_GAIN = 1.35;
export const LIMITER = { threshold: -6, knee: 0, ratio: 20, attack: 0.002, release: 0.12 } as const;
/** The soft clip's ceiling: linear up to 0.7, then a tanh knee that never passes 0.7 + 0.27·tanh(1.11) ≈ 0.92. */
function softClip(): Float32Array<ArrayBuffer> {
  const n = 2049;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    curve[i] = a <= 0.7 ? x : Math.sign(x) * (0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27));
  }
  return curve;
}

type Probe = { ctxs: BaseAudioContext[]; analysers: AnalyserNode[]; level: (i?: number) => { rms: number; peak: number; state: string } };

const outs = new WeakMap<BaseAudioContext, GainNode>();

function probe(): Probe | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { __dropsAudio?: Probe };
  if (!w.__dropsAudio) {
    const p: Probe = {
      ctxs: [],
      analysers: [],
      level: (i = p.analysers.length - 1) => {
        const a = p.analysers[i];
        if (!a) return { rms: 0, peak: 0, state: "none" };
        const buf = new Float32Array(a.fftSize);
        a.getFloatTimeDomainData(buf);
        let sum = 0;
        let peak = 0;
        for (const x of buf) {
          sum += x * x;
          peak = Math.max(peak, Math.abs(x));
        }
        return { rms: Math.sqrt(sum / buf.length), peak, state: p.ctxs[i]?.state ?? "none" };
      },
    };
    w.__dropsAudio = p;
  }
  return w.__dropsAudio;
}

/** The node to connect live playback to, in place of ctx.destination. */
export function masterOut(ctx: AudioContext): AudioNode {
  const existing = outs.get(ctx);
  if (existing) return existing;
  const gain = ctx.createGain();
  gain.gain.value = MASTER_GAIN;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = LIMITER.threshold;
  limiter.knee.value = LIMITER.knee;
  limiter.ratio.value = LIMITER.ratio;
  limiter.attack.value = LIMITER.attack;
  limiter.release.value = LIMITER.release;
  const clip = ctx.createWaveShaper();
  clip.curve = softClip();
  gain.connect(limiter).connect(clip).connect(ctx.destination);
  const p = probe();
  if (p) {
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    clip.connect(analyser);
    p.ctxs.push(ctx);
    p.analysers.push(analyser);
  }
  outs.set(ctx, gain);
  return gain;
}
