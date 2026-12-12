"use client";

/**
 * Official audio for a Drop (SPEC §10, config.audio.path). Fetches the bytes same-origin from
 * /api/media/<path> (no CORS anywhere) and decodes them once per page. The buffer plays through
 * the same AudioContext routing as the procedural beat (live playback, MediaRecorder, and the
 * offline MP4 render). Any failure returns null and the clip falls back to the beat.
 */
const cache = new Map<string, Promise<AudioBuffer | null>>();

export function mediaUrl(path: string): string {
  return `/api/media/${path.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/")}`;
}

async function decode(bytes: ArrayBuffer): Promise<AudioBuffer> {
  const Offline = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!Offline) throw new Error("audio_unsupported");
  const ctx = new Offline(2, 1, 48000);
  return new Promise<AudioBuffer>((resolve, reject) => {
    // Callback form as well: older Safari ignores the promise.
    const result = ctx.decodeAudioData(bytes, resolve, reject) as Promise<AudioBuffer> | undefined;
    if (result && typeof result.then === "function") result.then(resolve, reject);
  });
}

export function loadTrack(path: string): Promise<AudioBuffer | null> {
  const cached = cache.get(path);
  if (cached) return cached;
  const job = (async () => {
    try {
      const response = await fetch(mediaUrl(path));
      if (!response.ok) return null;
      return await decode(await response.arrayBuffer());
    } catch {
      return null;
    }
  })();
  cache.set(path, job);
  // A failure may be transient: forget it so the next clip tries again.
  void job.then((buffer) => {
    if (!buffer) cache.delete(path);
  });
  return job;
}
