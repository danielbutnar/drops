"use client";

/**
 * Official audio for a Drop (SPEC §10). Fetches a short-lived signed URL from
 * /api/clip/audio/[dropId], downloads the file and decodes it to an AudioBuffer once per page.
 * The buffer plays through the same AudioContext routing as the procedural beat (live playback,
 * MediaRecorder, and the offline MP4 render), so there is no cross-origin media element to taint
 * anything. Any failure returns null and the clip falls back to the procedural beat.
 */
const cache = new Map<string, Promise<AudioBuffer | null>>();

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

export function loadDropTrack(dropId: string): Promise<AudioBuffer | null> {
  const cached = cache.get(dropId);
  if (cached) return cached;
  const job = (async () => {
    try {
      const meta = await fetch(`/api/clip/audio/${dropId}`, { headers: { Accept: "application/json" } });
      if (!meta.ok) return null;
      const { url } = (await meta.json()) as { url?: string };
      if (!url) return null;
      const file = await fetch(url, { mode: "cors", credentials: "omit" });
      if (!file.ok) return null;
      return await decode(await file.arrayBuffer());
    } catch {
      return null;
    }
  })();
  cache.set(dropId, job);
  // A failure may be transient: forget it so the next clip tries again.
  void job.then((buffer) => {
    if (!buffer) cache.delete(dropId);
  });
  return job;
}
