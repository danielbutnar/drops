"use client";

import clsx from "clsx";
import { RotateCcw, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { audioContext, unlockAudio } from "@/clip/audioUnlock";
import { scheduleClipAudio } from "@/clip/engine/audio";
import { CLIP_H, CLIP_W, drawFrame } from "@/clip/engine/draw";
import type { ClipLook } from "@/clip/engine/look";
import type { ClipPlan } from "@/clip/engine/plan";
import { masterOut } from "@/sound/master";

type Mode = "silent" | "sound" | "ended";

/** Preview resolution: 2/3 of the export, sharp on phones and cheap to draw at 60 fps. */
const SCALE = 2 / 3;

type Playback = { start: (withSound: boolean) => void; dispose: () => void };

/** The playback loop, outside React: one rAF loop, clocked by the audio when there is sound. */
function createPlayback(canvas: HTMLCanvasElement, plan: ClipPlan, look: ClipLook, loop: boolean, onMode: (mode: Mode) => void, onEnded: () => void): Playback {
  const ctx2d = canvas.getContext("2d", { alpha: false });
  let clock: { kind: "perf"; start: number } | { kind: "audio"; ctx: AudioContext; start: number; stop: () => void } = { kind: "perf", start: performance.now() };
  let raf: number | null = null;
  let mode: Mode | null = null;
  let pending: Mode = "silent";

  const draw = (t: number) => {
    if (!ctx2d) return;
    ctx2d.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    drawFrame(ctx2d, plan, look, t);
  };
  const setMode = (next: Mode) => {
    pending = next;
  };
  const stopAudio = () => {
    if (clock.kind === "audio") clock.stop();
  };
  const tick = () => {
    const now = performance.now();
    let t = clock.kind === "audio" ? (clock.ctx.currentTime - clock.start) * 1000 : now - clock.start;
    if (t >= plan.totalMs) {
      if (clock.kind === "audio") {
        clock.stop();
        onEnded();
      }
      if (loop) {
        clock = { kind: "perf", start: now };
        setMode("silent");
        t = 0;
      } else {
        draw(plan.totalMs - 1);
        raf = null;
        mode = "ended";
        onMode("ended");
        return;
      }
    }
    draw(Math.max(t, 0));
    if (pending !== mode) {
      mode = pending;
      onMode(pending);
    }
    raf = requestAnimationFrame(tick);
  };

  return {
    start(withSound) {
      if (raf !== null) cancelAnimationFrame(raf);
      stopAudio();
      const running = audioContext();
      const audio = withSound ? (running && running.state === "running" ? running : unlockAudio()) : null;
      if (audio) {
        const at = audio.currentTime + 0.08;
        const beat = scheduleClipAudio(audio, masterOut(audio), { start: at, duration: plan.totalMs / 1000, bpm: plan.bpm, seed: plan.seed, track: look.track, offset: plan.audio?.startS ?? 0 });
        clock = { kind: "audio", ctx: audio, start: at, stop: beat.stop };
        setMode("sound");
      } else {
        clock = { kind: "perf", start: performance.now() };
        setMode("silent");
      }
      raf = requestAnimationFrame(tick);
    },
    dispose() {
      if (raf !== null) cancelAnimationFrame(raf);
      raf = null;
      stopAudio();
    },
  };
}

/**
 * Plays a clip in a canvas: the same frames as the export, with the beat once the viewer taps.
 * `loop`: the preview loops silently after the sound run; otherwise it holds on the end card.
 * `autoSound`: start with sound at once if audio was already unlocked by an earlier tap.
 */
/** The stage's Space key: sound on (from the top) or off (back to the silent loop). */
export const CLIP_SPACE_EVENT = "drops:clip-space";

export function ClipPlayer({ plan, look, loop = true, autoSound = false, spaceKey = false, className, buttonClassName, onEnded }: {
  plan: ClipPlan;
  look: ClipLook;
  loop?: boolean;
  spaceKey?: boolean;
  autoSound?: boolean;
  className?: string;
  /** The play button's size and type (the stage needs 28 px and up). */
  buttonClassName?: string;
  onEnded?: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playback = useRef<Playback | null>(null);
  const endedRef = useRef(onEnded);
  const [mode, setMode] = useState<Mode>("silent");

  useEffect(() => {
    endedRef.current = onEnded;
  }, [onEnded]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const p = createPlayback(canvas, plan, look, loop, setMode, () => endedRef.current?.());
    playback.current = p;
    const sound = autoSound && audioContext()?.state === "running";
    if (loop || sound) p.start(sound);
    else {
      // Hold on a frame of the entry until the tap.
      const ctx = canvas.getContext("2d", { alpha: false });
      if (ctx) {
        ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
        const entry = plan.scenes.find((s) => s.story === "result") ?? plan.scenes.find((s) => s.kind === "entry") ?? plan.scenes[0];
        drawFrame(ctx, plan, look, entry.startMs + entry.durationMs * 0.6);
      }
    }
    return () => {
      p.dispose();
      playback.current = null;
    };
  }, [plan, look, loop, autoSound]);

  useEffect(() => {
    if (!spaceKey) return;
    const onSpace = () => playback.current?.start(mode !== "sound");
    window.addEventListener(CLIP_SPACE_EVENT, onSpace);
    return () => window.removeEventListener(CLIP_SPACE_EVENT, onSpace);
  }, [spaceKey, mode]);

  return (
    <div className={clsx("relative overflow-hidden rounded-card bg-ink shadow-art", className)} style={{ aspectRatio: "9 / 16" }}>
      <canvas ref={canvasRef} width={Math.round(CLIP_W * SCALE)} height={Math.round(CLIP_H * SCALE)} data-testid="clip-canvas" data-state={mode} data-duration-ms={Math.round(plan.totalMs)}
        aria-label={`Clip: ${plan.dropTitle}`} role="img" className="block h-full w-full" />
      {mode !== "sound" ? (
        <button type="button" onClick={() => playback.current?.start(true)} data-testid="clip-play"
          className={clsx("absolute bottom-4 left-1/2 inline-flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-pill bg-surface text-ink shadow-2 transition-transform duration-[120ms] ease-drop active:scale-[0.97]", buttonClassName ?? "h-12 px-5 text-label")}>
          {mode === "ended" ? <RotateCcw size={20} strokeWidth={1.75} aria-hidden /> : <Volume2 size={20} strokeWidth={1.75} aria-hidden />}
          {mode === "ended" ? "Play again" : "Play with sound"}
        </button>
      ) : null}
    </div>
  );
}
