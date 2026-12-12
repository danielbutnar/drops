"use client";

/**
 * Browser side of a short video: read a file's duration and size, grab JPEG frames, upload
 * to Storage through signed URLs (POST /api/video/upload), then ask for the moderation check
 * (POST /api/video/check). Every function resolves; failures carry a calm message.
 */
import { getSupabase } from "@/lib/supabase/browser";
import type { VideoBucket } from "./model";

export type ProbedVideo = { duration: number; width: number; height: number };

/** Loads metadata for a blob URL. MediaRecorder webm reports Infinity until seeked to the end. */
export function probeVideo(url: string): Promise<ProbedVideo> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    const done = () => {
      // Read first: cleanup() unloads the element and resets its duration.
      const probed = { duration: video.duration, width: video.videoWidth, height: video.videoHeight };
      cleanup();
      resolve(probed);
    };
    const fail = () => { cleanup(); reject(new Error("unreadable_video")); };
    const timer = window.setTimeout(fail, 15_000);
    function cleanup() {
      window.clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
    }
    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) { done(); return; }
      // Chrome's MediaRecorder webm: seek far to learn the real duration.
      video.ontimeupdate = () => { video.ontimeupdate = null; video.currentTime = 0; done(); };
      video.currentTime = 1e6;
    };
    video.onerror = fail;
    video.src = url;
  });
}

/** JPEG frames at the given times, longest side ≤ `maxSide`. */
export async function grabFrames(url: string, times: number[], maxSide = 640, quality = 0.78): Promise<Blob[]> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  video.src = url;
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("unreadable_video")), 15_000);
    video.onloadeddata = () => { window.clearTimeout(timer); resolve(); };
    video.onerror = () => { window.clearTimeout(timer); reject(new Error("unreadable_video")); };
  });
  const scale = Math.min(1, maxSide / Math.max(video.videoWidth || 1, video.videoHeight || 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(2, Math.round((video.videoWidth || 360) * scale));
  canvas.height = Math.max(2, Math.round((video.videoHeight || 640) * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("unreadable_video");
  const out: Blob[] = [];
  for (const t of times) {
    await new Promise<void>((resolve) => {
      const timer = window.setTimeout(resolve, 4_000);
      video.onseeked = () => { window.clearTimeout(timer); resolve(); };
      video.currentTime = Math.max(0, t);
    });
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob) throw new Error("unreadable_video");
    out.push(blob);
  }
  video.removeAttribute("src");
  video.load();
  return out;
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function extOf(type: string, name = ""): "mp4" | "webm" | "mov" | null {
  if (type.includes("webm") || /\.webm$/i.test(name)) return "webm";
  if (type.includes("quicktime") || /\.mov$/i.test(name)) return "mov";
  if (type.includes("mp4") || /\.(mp4|m4v)$/i.test(name)) return "mp4";
  return null;
}

const CONTENT_TYPE = { mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime" } as const;

export type Uploaded = { bucket: VideoBucket; video_path: string; poster_path: string };

/** Uploads the video and its poster; throws an Error whose message is a calm sentence. */
export async function uploadVideo(bucket: VideoBucket, file: Blob, ext: "mp4" | "webm" | "mov", poster: Blob, dropId?: string): Promise<Uploaded> {
  const response = await fetch("/api/video/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bucket, ext, drop_id: dropId }),
  });
  if (response.status === 401) throw new Error("Join first: uploading needs an account.");
  if (response.status === 429) throw new Error("Too many uploads in a row. Wait a minute and try again.");
  if (!response.ok) throw new Error("The upload could not start. Try again.");
  const slot = (await response.json()) as { video: { path: string; token: string }; poster: { path: string; token: string } };
  const storage = getSupabase().storage.from(bucket);
  const [video, still] = await Promise.all([
    storage.uploadToSignedUrl(slot.video.path, slot.video.token, file, { contentType: CONTENT_TYPE[ext], upsert: false }),
    storage.uploadToSignedUrl(slot.poster.path, slot.poster.token, poster, { contentType: "image/jpeg", upsert: false }),
  ]);
  if (video.error || still.error) throw new Error("The upload was interrupted. Check your connection and try again.");
  return { bucket, video_path: slot.video.path, poster_path: slot.poster.path };
}

export type CheckVerdict = "ok" | "hold" | "unchecked";

/** Sends 3 frames (0.5 s, the middle, the end − 0.5 s) for moderation. Never throws. */
export async function checkVideo(bucket: VideoBucket, path: string, source: string, duration: number, texts: string[] = []): Promise<CheckVerdict> {
  try {
    const d = Math.max(0.6, duration);
    const frames = await grabFrames(source, [Math.min(0.5, d / 4), d / 2, Math.max(0, d - 0.5)], 512, 0.72);
    const response = await fetch("/api/video/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bucket, path, frames: await Promise.all(frames.map(blobToBase64)), texts: texts.filter(Boolean).slice(0, 4) }),
    });
    if (!response.ok) return "unchecked";
    const data = (await response.json()) as { verdict?: string };
    return data.verdict === "ok" || data.verdict === "hold" ? data.verdict : "unchecked";
  } catch {
    return "unchecked";
  }
}
