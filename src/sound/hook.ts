/**
 * The part of an audio clip fans hear: the loudest stretch (the hook or chorus, which sits above
 * the verses in energy), found from 0.25 s RMS frames with a sliding window. Pure: works on the
 * decoded samples, in the browser (the feed, the owner's trimmer).
 */
export const HEAR_S = 15;

export function findHook(channels: Float32Array[], sampleRate: number, windowS = HEAR_S): number {
  const hop = Math.max(1, Math.floor(sampleRate / 4));
  const length = channels[0]?.length ?? 0;
  const frames = Math.floor(length / hop);
  const win = Math.max(1, Math.round(windowS * 4));
  if (frames <= win) return 0;
  const energy = new Float64Array(frames);
  for (let f = 0; f < frames; f += 1) {
    let sum = 0;
    for (const data of channels) for (let i = f * hop; i < (f + 1) * hop; i += 8) sum += data[i] * data[i];
    energy[f] = sum;
  }
  let run = 0;
  for (let f = 0; f < win; f += 1) run += energy[f];
  let best = run;
  let at = 0;
  for (let f = win; f < frames; f += 1) {
    run += energy[f] - energy[f - win];
    if (run > best) {
      best = run;
      at = f - win + 1;
    }
  }
  return at / 4;
}

/** Peaks for a small waveform: `bars` values in 0..1. */
export function peaks(channel: Float32Array, bars: number): number[] {
  const size = Math.max(1, Math.floor(channel.length / bars));
  const out: number[] = [];
  let max = 0;
  for (let b = 0; b < bars; b += 1) {
    let peak = 0;
    for (let i = b * size; i < Math.min(channel.length, (b + 1) * size); i += 16) peak = Math.max(peak, Math.abs(channel[i]));
    out.push(peak);
    max = Math.max(max, peak);
  }
  return out.map((p) => (max > 0 ? p / max : 0));
}
