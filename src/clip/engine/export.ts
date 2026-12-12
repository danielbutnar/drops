/**
 * Clip export. The goal is a file TikTok and Instagram accept: MP4, H.264 + AAC, 1080×1920,
 * constant 30 fps, metadata at the front.
 *
 * 1. WebCodecs + mp4-muxer (Chrome, Edge, recent Safari): frames are drawn and encoded faster
 *    than real time, the beat is rendered offline, and the MP4 is muxed in memory (fast start).
 * 2. MediaRecorder (real time): MP4 where the browser records it (Safari, recent Chrome),
 *    else WebM. Used when WebCodecs or its AAC encoder is missing.
 */
import { scheduleClipAudio } from "@/clip/engine/audio";
import { CLIP_H, CLIP_W, drawFrame } from "@/clip/engine/draw";
import type { ClipLook } from "@/clip/engine/look";
import type { ClipPlan } from "@/clip/engine/plan";

export type ClipFile = {
  blob: Blob;
  mime: string;
  ext: "mp4" | "webm";
  method: "webcodecs" | "mediarecorder";
  durationMs: number;
};

const FPS = 30;
const SAMPLE_RATE = 48000;
const VIDEO_CODECS = ["avc1.640028", "avc1.4d0028", "avc1.42e028", "avc1.640032"];
const AUDIO_CONFIG = { codec: "mp4a.40.2", sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: 160_000 };

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function makeCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = CLIP_W;
  canvas.height = CLIP_H;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("canvas_unavailable");
  return { canvas, ctx };
}

async function webCodecsSupport(): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === "undefined" || typeof AudioEncoder === "undefined" || typeof VideoFrame === "undefined" || typeof AudioData === "undefined" || typeof OfflineAudioContext === "undefined") return null;
  try {
    const audio = await AudioEncoder.isConfigSupported(AUDIO_CONFIG);
    if (!audio.supported) return null;
    for (const codec of VIDEO_CODECS) {
      const config: VideoEncoderConfig = { codec, width: CLIP_W, height: CLIP_H, bitrate: 8_000_000, framerate: FPS, avc: { format: "avc" } };
      const result = await VideoEncoder.isConfigSupported(config);
      if (result.supported) return config;
    }
  } catch {
    return null;
  }
  return null;
}

async function renderAudio(plan: ClipPlan, look: ClipLook): Promise<AudioBuffer> {
  const seconds = plan.totalMs / 1000;
  const offline = new OfflineAudioContext(2, Math.ceil(seconds * SAMPLE_RATE), SAMPLE_RATE);
  scheduleClipAudio(offline, offline.destination, { start: 0, duration: seconds, bpm: plan.bpm, seed: plan.seed, track: look.track, offset: plan.audio?.startS ?? 0 });
  return offline.startRendering();
}

async function exportWebCodecs(plan: ClipPlan, look: ClipLook, videoConfig: VideoEncoderConfig, onProgress: (p: number) => void): Promise<ClipFile> {
  const { Muxer, ArrayBufferTarget } = await import("mp4-muxer");
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: "avc", width: CLIP_W, height: CLIP_H, frameRate: FPS },
    audio: { codec: "aac", numberOfChannels: 2, sampleRate: SAMPLE_RATE },
    fastStart: "in-memory",
    firstTimestampBehavior: "offset",
  });
  let failure: unknown = null;
  const video = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      failure = e;
    },
  });
  video.configure(videoConfig);
  const audio = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (e) => {
      failure = e;
    },
  });
  audio.configure(AUDIO_CONFIG);

  // Audio first (fast, offline), then the frames.
  const buffer = await renderAudio(plan, look);
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const block = 1024;
  for (let offset = 0; offset < buffer.length; offset += block) {
    const frames = Math.min(block, buffer.length - offset);
    const data = new Float32Array(frames * 2);
    data.set(left.subarray(offset, offset + frames), 0);
    data.set(right.subarray(offset, offset + frames), frames);
    const chunk = new AudioData({ format: "f32-planar", sampleRate: SAMPLE_RATE, numberOfFrames: frames, numberOfChannels: 2, timestamp: Math.round((offset / SAMPLE_RATE) * 1e6), data });
    audio.encode(chunk);
    chunk.close();
  }
  onProgress(0.05);

  const { canvas, ctx } = makeCanvas();
  const total = Math.ceil((plan.totalMs / 1000) * FPS);
  for (let i = 0; i < total; i += 1) {
    if (failure) throw failure;
    drawFrame(ctx, plan, look, (i * 1000) / FPS);
    const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    video.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
    frame.close();
    while (video.encodeQueueSize > 6) await new Promise((resolve) => setTimeout(resolve, 4));
    if (i % 6 === 0) {
      onProgress(0.05 + 0.9 * (i / total));
      await pause();
    }
  }
  await video.flush();
  await audio.flush();
  if (failure) throw failure;
  video.close();
  audio.close();
  muxer.finalize();
  onProgress(1);
  const { buffer: bytes } = muxer.target;
  return { blob: new Blob([bytes], { type: "video/mp4" }), mime: "video/mp4", ext: "mp4", method: "webcodecs", durationMs: plan.totalMs };
}

const RECORDER_TYPES = [
  'video/mp4;codecs="avc1.640028,mp4a.40.2"',
  'video/mp4;codecs="avc1.4d0028,mp4a.40.2"',
  'video/mp4;codecs="avc1.42E01E,mp4a.40.2"',
  "video/mp4;codecs=avc1,mp4a.40.2",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];

export function recorderType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  return RECORDER_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? null;
}

/** Real-time fallback: plays the clip into a hidden canvas and records it with its sound. */
async function exportRecorder(plan: ClipPlan, look: ClipLook, onProgress: (p: number) => void): Promise<ClipFile> {
  const mime = recorderType();
  if (!mime) throw new Error("recording_unsupported");
  const { canvas, ctx } = makeCanvas();
  drawFrame(ctx, plan, look, 0);
  const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  await audioCtx.resume();
  const destination = audioCtx.createMediaStreamDestination();
  const stream = canvas.captureStream(FPS);
  for (const track of destination.stream.getAudioTracks()) stream.addTrack(track);
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 160_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  const start = audioCtx.currentTime + 0.15;
  const beat = scheduleClipAudio(audioCtx, destination, { start, duration: plan.totalMs / 1000, bpm: plan.bpm, seed: plan.seed, track: look.track, offset: plan.audio?.startS ?? 0 });
  recorder.start(250);
  await new Promise<void>((resolve) => {
    const tick = () => {
      const t = (audioCtx.currentTime - start) * 1000;
      drawFrame(ctx, plan, look, Math.max(t, 0));
      onProgress(Math.min(Math.max(t / plan.totalMs, 0), 1));
      if (t >= plan.totalMs + 120) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  recorder.stop();
  await stopped;
  beat.stop();
  void audioCtx.close();
  const type = mime.split(";")[0];
  return { blob: new Blob(chunks, { type }), mime: type, ext: type === "video/mp4" ? "mp4" : "webm", method: "mediarecorder", durationMs: plan.totalMs };
}

/** Best available export. Throws only when the browser can record nothing at all. */
export async function exportClip(plan: ClipPlan, look: ClipLook, onProgress: (p: number) => void = () => {}): Promise<ClipFile> {
  const config = await webCodecsSupport();
  if (config) {
    try {
      return await exportWebCodecs(plan, look, config, onProgress);
    } catch {
      onProgress(0);
      // Fall through to the real-time recorder.
    }
  }
  return exportRecorder(plan, look, onProgress);
}

/** Which path this browser will take, for the honest label in the UI. */
export async function exportCapability(): Promise<"mp4" | "webm" | "none"> {
  if (await webCodecsSupport()) return "mp4";
  const type = recorderType();
  return type ? (type.startsWith("video/mp4") ? "mp4" : "webm") : "none";
}
