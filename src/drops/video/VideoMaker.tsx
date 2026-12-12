"use client";

/**
 * Record or upload one short vertical video (PRODUCT_MODEL §6), then upload it with its poster
 * and send three frames to moderation. Used by the Drop cover picker (≤ 30 s) and by fans'
 * video entries (≤ 20 s). The camera loads only when the person taps Record.
 */
import clsx from "clsx";
import { Camera, Check, Clock3, RefreshCw, ShieldAlert, SwitchCamera, Upload, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ensureAccount } from "@/lib/auth/actions";
import { checkVideo, extOf, grabFrames, probeVideo, uploadVideo, type CheckVerdict } from "./media";
import type { VideoBucket } from "./model";

export type MadeVideo = {
  video_path: string;
  poster_path: string;
  duration_s: number;
  start_s: number;
  check: CheckVerdict;
};

type Phase =
  | { kind: "idle" }
  | { kind: "camera" }
  | { kind: "review"; url: string; duration: number; step: "uploading" | "checking" | "done"; made: MadeVideo | null };

const ACCEPT = "video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v";

function recorderType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  for (const type of ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

export function VideoMaker({ bucket, dropId, maxSeconds, maxBytes, texts, onMade, onBusyChange, onReset, testId = "video-maker" }: {
  bucket: VideoBucket;
  /** Required for fans' entries (ugc-video). */
  dropId?: string;
  maxSeconds: number;
  maxBytes: number;
  /** Words shown with the video (title, caption): sent with the frames to moderation. */
  texts: string[];
  /** Called after the upload and each moderation verdict, and when the trim changes. */
  onMade: (made: MadeVideo) => void;
  onBusyChange?: (busy: boolean) => void;
  /** The person discarded the video. */
  onReset?: () => void;
  testId?: string;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [problem, setProblem] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const textsRef = useRef(texts);
  useEffect(() => { textsRef.current = texts; }, [texts]);
  const busy = phase.kind === "review" && phase.step !== "done";
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);

  // Revoke the local preview URL when it is replaced or the maker unmounts.
  const url = phase.kind === "review" ? phase.url : null;
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const accept = useCallback(async (blob: Blob, name: string, knownDuration: number | null) => {
    setProblem(null);
    const ext = extOf(blob.type, name);
    if (!ext) { setProblem("That file isn't a video we can play. Use an mp4, webm or mov."); return; }
    if (blob.size > maxBytes) { setProblem(`That video is ${Math.round(blob.size / 1048576)} MB. The limit is ${Math.round(maxBytes / 1048576)} MB.`); return; }
    const local = URL.createObjectURL(blob);
    let duration = knownDuration ?? 0;
    try {
      const probed = await probeVideo(local);
      if (Number.isFinite(probed.duration) && probed.duration > 0) duration = probed.duration;
    } catch {
      if (!knownDuration) { URL.revokeObjectURL(local); setProblem("That video can't be read in this browser. Try an mp4."); return; }
    }
    if (!(duration > 0.4)) { URL.revokeObjectURL(local); setProblem("That video seems empty. Try another one."); return; }
    if (duration > maxSeconds + 0.5) { URL.revokeObjectURL(local); setProblem(`That video is ${Math.round(duration)} s. Keep it to ${maxSeconds} s or less.`); return; }
    setPhase({ kind: "review", url: local, duration, step: "uploading", made: null });
    try {
      await ensureAccount();
      const [poster] = await grabFrames(local, [Math.min(1, duration / 2)], 720, 0.82);
      const uploaded = await uploadVideo(bucket, blob, ext, poster, dropId);
      setPhase((p) => (p.kind === "review" && p.url === local ? { ...p, step: "checking" } : p));
      const check = await checkVideo(bucket, uploaded.video_path, local, duration, textsRef.current);
      const made: MadeVideo = { video_path: uploaded.video_path, poster_path: uploaded.poster_path, duration_s: Math.round(duration * 10) / 10, start_s: 0, check };
      setPhase((p) => (p.kind === "review" && p.url === local ? { ...p, step: "done", made } : p));
      onMade(made);
    } catch (error) {
      setPhase((p) => (p.kind === "review" && p.url === local ? { kind: "idle" } : p));
      setProblem(error instanceof Error && error.message.endsWith(".") ? error.message : "The upload didn't go through. Try again.");
    }
  }, [bucket, dropId, maxBytes, maxSeconds, onMade]);

  const recheck = async () => {
    if (phase.kind !== "review" || !phase.made) return;
    const { url: local, made, duration } = phase;
    setPhase({ ...phase, step: "checking" });
    const check = await checkVideo(bucket, made.video_path, local, duration, textsRef.current);
    const next = { ...made, check };
    setPhase((p) => (p.kind === "review" && p.url === local ? { ...p, step: "done", made: next } : p));
    onMade(next);
  };

  const reset = () => { setPhase({ kind: "idle" }); setProblem(null); onReset?.(); };

  return (
    <div data-testid={testId} className="flex flex-col gap-3">
      {phase.kind === "idle" ? (
        <div className="grid grid-cols-2 gap-3">
          <button type="button" data-testid="video-record" onClick={() => { setProblem(null); setPhase({ kind: "camera" }); }}
            className="flex h-28 flex-col items-center justify-center gap-2 rounded-card bg-ink text-paper transition-transform duration-[120ms] ease-drop active:scale-[0.97]">
            <Camera size={26} strokeWidth={1.75} aria-hidden />
            <span className="font-display text-[1.125rem] uppercase leading-5 tracking-[0.04em]">Record</span>
          </button>
          <button type="button" data-testid="video-upload" onClick={() => fileInput.current?.click()}
            className="flex h-28 flex-col items-center justify-center gap-2 rounded-card bg-sunken text-ink shadow-[inset_0_0_0_1.5px_var(--line)] transition-transform duration-[120ms] ease-drop active:scale-[0.97]">
            <Upload size={26} strokeWidth={1.75} aria-hidden />
            <span className="font-display text-[1.125rem] uppercase leading-5 tracking-[0.04em]">Upload</span>
          </button>
          <input ref={fileInput} type="file" accept={ACCEPT} className="hidden" data-testid="video-file"
            onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void accept(file, file.name, null); }} />
          <p className="col-span-2 text-caption text-ink-2">Vertical 9:16, up to {maxSeconds} s{bucket === "drop-video" ? "" : ", made by you"}. It&rsquo;s checked before anyone else sees it.</p>
        </div>
      ) : null}

      {phase.kind === "camera" ? (
        <CameraRecorder maxSeconds={maxSeconds} onCancel={() => setPhase({ kind: "idle" })}
          onProblem={(message) => { setPhase({ kind: "idle" }); setProblem(message); }}
          onRecorded={(blob, seconds) => void accept(blob, "", seconds)} />
      ) : null}

      {phase.kind === "review" ? (
        <Review phase={phase} maxSeconds={maxSeconds}
          onTrim={(start_s) => {
            if (!phase.made) return;
            const made = { ...phase.made, start_s };
            setPhase({ ...phase, made });
            onMade(made);
          }}
          onRecheck={recheck} onReset={reset} />
      ) : null}

      {problem ? <p role="alert" data-testid="video-problem" className="rounded-field bg-warn-soft px-3 py-2 text-caption text-ink">{problem}</p> : null}
    </div>
  );
}

function Review({ phase, maxSeconds, onTrim, onRecheck, onReset }: {
  phase: Extract<Phase, { kind: "review" }>; maxSeconds: number;
  onTrim: (start: number) => void; onRecheck: () => void; onReset: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const start = phase.made?.start_s ?? 0;
  const maxTrim = Math.max(0, Math.floor((phase.duration - 1) * 2) / 2);
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const loop = () => { if (el.currentTime < start - 0.05 || el.ended) { el.currentTime = start; void el.play().catch(() => {}); } };
    el.currentTime = start;
    el.addEventListener("timeupdate", loop);
    el.addEventListener("ended", loop);
    return () => { el.removeEventListener("timeupdate", loop); el.removeEventListener("ended", loop); };
  }, [start]);

  const check = phase.made?.check;
  return (
    <div className="flex flex-col gap-3">
      <div className="relative mx-auto aspect-[9/16] w-full max-w-[240px] overflow-hidden rounded-card bg-sunken shadow-art">
        <video ref={video} src={phase.url} data-testid="video-review" muted autoPlay playsInline loop={start === 0} className="h-full w-full object-cover" />
        <button type="button" onClick={onReset} aria-label="Discard this video" data-testid="video-discard"
          className="glass absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-pill text-cream">
          <X size={20} aria-hidden />
        </button>
        <span className="glass absolute bottom-2 left-2 rounded-pill px-2.5 py-1 font-mono text-[0.75rem] text-cream">
          {Math.round(Math.max(0, phase.duration - start))} / {maxSeconds} s
        </span>
      </div>

      <div data-testid="video-status" data-step={phase.step} data-check={check ?? ""} className="flex items-start gap-2 rounded-field bg-sunken px-3 py-2.5 text-caption">
        {phase.step === "uploading" ? (<><RefreshCw size={16} aria-hidden className="mt-px shrink-0 animate-spin" /><span>Uploading your video&hellip;</span></>)
          : phase.step === "checking" ? (<><RefreshCw size={16} aria-hidden className="mt-px shrink-0 animate-spin" /><span>Checking it before anyone else sees it&hellip;</span></>)
            : check === "ok" ? (<><Check size={16} aria-hidden className="mt-px shrink-0 text-ok" /><span>Checked. Everyone will see it.</span></>)
              : check === "hold" ? (<><ShieldAlert size={16} aria-hidden className="mt-px shrink-0 text-warn" /><span>Held: this video can&rsquo;t be shown to others. Only you see it. Try another one.</span></>)
                : (<><Clock3 size={16} aria-hidden className="mt-px shrink-0 text-ink-2" />
                  <span className="flex-1">Only you see it for now: the check couldn&rsquo;t run.{" "}
                    <button type="button" onClick={onRecheck} data-testid="video-recheck" className="font-semibold underline">Check again</button>
                  </span></>)}
      </div>

      {phase.made && maxTrim > 0 ? (
        <label className="flex flex-col gap-1">
          <span className="flex justify-between text-micro uppercase text-ink-2"><span>Start at</span><span className="nums font-mono">{start.toFixed(1)} s</span></span>
          <input type="range" min={0} max={maxTrim} step={0.5} value={start} data-testid="video-trim" aria-label="Start at"
            onChange={(e) => onTrim(Number(e.target.value))} className="h-11 accent-[var(--volt)]" />
        </label>
      ) : null}
    </div>
  );
}

function CameraRecorder({ maxSeconds, onRecorded, onCancel, onProblem }: {
  maxSeconds: number;
  onRecorded: (blob: Blob, seconds: number) => void;
  onCancel: () => void;
  onProblem: (message: string) => void;
}) {
  const preview = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [ready, setReady] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState<number | null>(null);
  // The parent re-renders often (live counters): keep its callbacks out of the effects' deps,
  // or a re-render would restart the camera mid-recording.
  const callbacks = useRef({ onRecorded, onProblem });
  useEffect(() => { callbacks.current = { onRecorded, onProblem }; }, [onRecorded, onProblem]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia || !recorderType()) {
        callbacks.current.onProblem("This browser can't record video here. Upload one instead.");
        return;
      }
      try {
        const media = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing, width: { ideal: 720 }, height: { ideal: 1280 }, aspectRatio: { ideal: 9 / 16 } },
          audio: true,
        });
        if (cancelled) { media.getTracks().forEach((t) => t.stop()); return; }
        stream.current = media;
        if (preview.current) {
          preview.current.srcObject = media;
          await preview.current.play().catch(() => {});
        }
        setReady(true);
      } catch {
        if (!cancelled) callbacks.current.onProblem("The camera is blocked. Allow it in your browser settings, or upload a video instead.");
      }
    })();
    return () => {
      cancelled = true;
      // Leaving the camera mid-recording discards the take.
      const rec = recorder.current;
      if (rec && rec.state === "recording") { rec.onstop = null; rec.stop(); }
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
    };
  }, [facing]);

  // 3-2-1, then record until stopped or maxSeconds.
  useEffect(() => {
    if (count === null) return;
    if (count > 0) {
      const id = window.setTimeout(() => setCount(count - 1), 1000);
      return () => window.clearTimeout(id);
    }
    const media = stream.current;
    const type = recorderType();
    if (!media || !type) { setCount(null); return; }
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(media, { mimeType: type, videoBitsPerSecond: 2_500_000 });
    const started = performance.now();
    rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
    rec.onstop = () => {
      const seconds = Math.min(maxSeconds, (performance.now() - started) / 1000);
      callbacks.current.onRecorded(new Blob(chunks, { type: type.split(";")[0] }), seconds);
    };
    rec.start(250);
    recorder.current = rec;
    setCount(null);
    setElapsed(0);
  }, [count, maxSeconds]);

  useEffect(() => {
    if (elapsed === null) return;
    if (elapsed >= maxSeconds) { recorder.current?.stop(); return; }
    const id = window.setTimeout(() => setElapsed(elapsed + 0.25), 250);
    return () => window.clearTimeout(id);
  }, [elapsed, maxSeconds]);

  const recording = elapsed !== null;
  const stop = () => { if (recorder.current?.state === "recording") recorder.current.stop(); };

  return (
    <div className="flex flex-col gap-3">
      <div className="relative mx-auto aspect-[9/16] w-full max-w-[280px] overflow-hidden rounded-card bg-sunken shadow-art">
        <video ref={preview} muted playsInline autoPlay data-testid="video-camera" className={clsx("h-full w-full object-cover", facing === "user" && "-scale-x-100")} />
        {!ready ? <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-body text-ink-2">Opening the camera&hellip;</p> : null}
        {count !== null && count > 0 ? (
          <span aria-live="assertive" data-testid="video-countdown" className="absolute inset-0 flex items-center justify-center font-display text-[6rem] leading-none text-cream [text-shadow:0_2px_16px_rgb(0_0_0/0.5)]">{count}</span>
        ) : null}
        {recording ? (
          <>
            <span className="absolute inset-x-0 top-0 h-1 bg-[color-mix(in_srgb,var(--cream)_30%,transparent)]">
              <span className="block h-full bg-heat transition-[width] duration-200 ease-linear" style={{ width: `${(elapsed / maxSeconds) * 100}%` }} />
            </span>
            <span className="glass absolute left-2 top-3 flex items-center gap-1.5 rounded-pill px-2.5 py-1 font-mono text-[0.75rem] text-cream">
              <span aria-hidden className="h-2 w-2 animate-live rounded-pill bg-heat" />{Math.floor(elapsed)} / {maxSeconds} s
            </span>
          </>
        ) : null}
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between px-4 pb-4">
          <button type="button" onClick={onCancel} disabled={recording} aria-label="Close the camera"
            className="glass flex h-11 w-11 items-center justify-center rounded-pill text-cream disabled:opacity-0"><X size={20} aria-hidden /></button>
          <button type="button" data-testid={recording ? "video-stop" : "video-shutter"} disabled={!ready || count !== null}
            aria-label={recording ? "Stop recording" : "Start recording"} onClick={recording ? stop : () => setCount(3)}
            className="flex h-[72px] w-[72px] items-center justify-center rounded-pill shadow-[inset_0_0_0_4px_var(--cream)] disabled:opacity-60">
            <span className={clsx("bg-heat transition-all duration-200", recording ? "h-7 w-7 rounded-[6px]" : "h-14 w-14 rounded-pill")} />
          </button>
          <button type="button" onClick={() => { setReady(false); setFacing(facing === "user" ? "environment" : "user"); }} disabled={recording || count !== null}
            aria-label="Switch camera" data-testid="video-flip"
            className="glass flex h-11 w-11 items-center justify-center rounded-pill text-cream disabled:opacity-0"><SwitchCamera size={20} aria-hidden /></button>
        </div>
      </div>
      {!recording && count === null ? <Button variant="tertiary" size="sm" className="self-center" onClick={onCancel}>Upload instead</Button> : null}
    </div>
  );
}
