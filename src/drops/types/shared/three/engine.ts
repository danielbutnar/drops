/**
 * The one 3D engine every Drop type shares (the merch garment, the design installation). three.js
 * is imported only here, lazily and only in the browser, so pages that never show 3D never load
 * it. An engine renders on demand: frames run only while something moves (a drag, a tween, a live
 * light), never while it sits still or off screen, so an idle stage costs nothing on a phone.
 */
import type * as Three from "three";

export type T3 = typeof Three;
export type Vec3 = [number, number, number];

let threeP: Promise<T3> | null = null;
/** three.js, loaded once on first use (its own chunk). */
export const loadThree = (): Promise<T3> => (threeP ??= import("three"));

let webgl: boolean | null = null;
/** Whether this browser can draw WebGL at all (checked once). */
export function hasWebGL(): boolean {
  if (webgl !== null) return webgl;
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") ?? c.getContext("webgl")) as WebGLRenderingContext | null;
    webgl = gl !== null;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webgl = false;
  }
  return webgl;
}

/** A mid or low-end phone (≤ 4 cores or ≤ 4 GB): render at 1.5× instead of 2×. */
export function isLowEnd(): boolean {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
}

export const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export type Engine = {
  T: T3;
  renderer: Three.WebGLRenderer;
  scene: Three.Scene;
  camera: Three.PerspectiveCamera;
  low: boolean;
  reduced: boolean;
  /** Ask for a frame. Frames keep coming while any animator returns true. */
  kick: () => void;
  /**
   * Runs before every render with the time and the frame's length in 60 fps steps; return true to
   * keep frames coming. An `ambient` animator (a live light, nothing the person is touching) keeps
   * frames coming at most every 33 ms (50 ms on a low-end phone); interaction runs at full rate.
   */
  animate: (fn: (now: number, steps: number) => boolean, opts?: { ambient?: boolean }) => () => void;
  /** Told the stage's size (CSS px) on every resize, before the next render. */
  onResize: (fn: (w: number, h: number) => void) => () => void;
  /** Renders right now (thumbnails, snapshots). */
  render: () => void;
  size: () => { w: number; h: number };
  dispose: () => void;
};

/**
 * A renderer on `canvas`, sized to `box`. Pauses continuous frames while the box is off screen or
 * the tab is hidden. `onLost` is told when the GPU drops the context (the host shows its 2D
 * fallback).
 */
export function createEngine(T: T3, canvas: HTMLCanvasElement, box: HTMLElement, opts: {
  alpha?: boolean;
  tone?: "neutral" | "aces";
  exposure?: number;
  fov?: number;
  near?: number;
  far?: number;
  onLost?: () => void;
} = {}): Engine {
  const low = isLowEnd();
  const reduced = prefersReducedMotion();
  // Touch screens (coarse pointer) render at 1.5x at most: the fill cost of 2x+ buys little on a phone.
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: opts.alpha ?? true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low || coarse ? 1.5 : 2));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = opts.tone === "aces" ? T.ACESFilmicToneMapping : T.NeutralToneMapping;
  renderer.toneMappingExposure = opts.exposure ?? 1;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(opts.fov ?? 35, 1, opts.near ?? 0.1, opts.far ?? 100);

  // Each animator, and whether it is ambient (throttled) rather than driven by interaction.
  const animators = new Map<(now: number, steps: number) => boolean, boolean>();
  const resizers = new Set<(w: number, h: number) => void>();
  const ambientMs = low ? 50 : 33;
  let raf = 0;
  let timer = 0;
  let last = 0;
  let onScreen = true;
  let w = 0;
  let h = 0;

  const fit = () => {
    w = box.clientWidth;
    h = box.clientHeight;
    if (w < 2 || h < 2) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    for (const fn of resizers) fn(w, h);
  };
  const frame = (now: number) => {
    raf = 0;
    if (timer) { clearTimeout(timer); timer = 0; }
    // Time-based steps: the same feel at 30, 60 or 120 frames a second.
    const steps = last ? Math.min((now - last) / 16.7, 6) : 1;
    let more = false;
    let ambient = false;
    for (const [fn, amb] of animators) if (fn(now, steps)) { if (amb) ambient = true; else more = true; }
    renderer.render(scene, camera);
    const visible = onScreen && !document.hidden;
    if (more && visible) { last = now; raf = requestAnimationFrame(frame); return; }
    last = 0;
    // Only ambient motion left: the next frame comes after the ambient interval, not the next vsync.
    if (ambient && visible) timer = window.setTimeout(() => { timer = 0; kick(); }, Math.max(0, ambientMs - (performance.now() - now)));
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

  const lost = (e: Event) => { e.preventDefault(); opts.onLost?.(); };
  canvas.addEventListener("webglcontextlost", lost);
  const ro = new ResizeObserver(() => { fit(); kick(); });
  ro.observe(box);
  const io = new IntersectionObserver(([en]) => { onScreen = en?.isIntersecting ?? true; if (onScreen) kick(); });
  io.observe(box);
  const vis = () => { if (!document.hidden) kick(); };
  document.addEventListener("visibilitychange", vis);
  fit();

  return {
    T, renderer, scene, camera, low, reduced, kick,
    animate: (fn, o) => { animators.set(fn, o?.ambient ?? false); kick(); return () => { animators.delete(fn); }; },
    onResize: (fn) => { resizers.add(fn); if (w >= 2 && h >= 2) fn(w, h); return () => { resizers.delete(fn); }; },
    render: () => renderer.render(scene, camera),
    size: () => ({ w, h }),
    dispose: () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", vis);
      canvas.removeEventListener("webglcontextlost", lost);
      animators.clear();
      resizers.clear();
      disposeTree(scene);
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

/** Frees every geometry, material and texture under `root`. */
export function disposeTree(root: Three.Object3D) {
  root.traverse((o) => {
    const mesh = o as Three.Mesh;
    mesh.geometry?.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const mat of mats) {
      for (const v of Object.values(mat)) if (v && (v as Three.Texture).isTexture) (v as Three.Texture).dispose();
      mat.dispose();
    }
  });
}

/** Where the camera looks from: yaw around the target, pitch above level (radians), distance, lens. */
export type Pose = { yaw: number; pitch: number; dist: number; fov: number; target: Vec3 };

export type Rig = {
  /** Eases to a pose (instant under reduced motion). */
  go: (pose: Partial<Pose>, ms?: number) => void;
  /** Jumps to a pose. */
  set: (pose: Partial<Pose>) => void;
  pose: () => Pose;
  /** Sets the pose a released drag springs back to (spring mode). */
  home: (pose: Partial<Pose>) => void;
  dragging: () => boolean;
  dispose: () => void;
};

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp = (v: number, [a, b]: [number, number]) => Math.min(b, Math.max(a, v));

/**
 * Direct manipulation for a stage. "orbit" moves the camera round the target (an installation you
 * walk around); "turntable" turns `object` under fixed studio light (a product shot) and settles
 * on the nearest `snap` angle (π: a garment rests front or back, never edge-on). Drag turns with
 * inertia; pinch and wheel zoom when `zoom` is on; `spring` eases back home on release.
 */
export function createRig(e: Engine, opts: {
  mode: "orbit" | "turntable";
  object?: Three.Object3D;
  pose: Pose;
  yawLimit?: [number, number];
  pitchLimit?: [number, number];
  distLimit?: [number, number];
  pitchDrag?: boolean;
  zoom?: boolean;
  spring?: boolean;
  snap?: number;
  /** Narrow stages widen the lens so a subject this wide (aspect) still fits. */
  minAspect?: number;
  /** Keep a subject this big (world units, at the target) in frame: `dist` then scales the fitted distance (1 = fitted). */
  frame?: { w: number; h: number; pad?: number };
  /** The camera never goes below this height (orbit). */
  minY?: number;
  /** Radians of turn per pixel of drag (default 0.0105). */
  sensitivity?: number;
  onTouched?: () => void;
  onChange?: (pose: Pose) => void;
}): Rig {
  const { T, camera } = e;
  const canvas = e.renderer.domElement;
  const cur: Pose = { ...opts.pose, target: [...opts.pose.target] };
  let homePose: Pose = { ...opts.pose, target: [...opts.pose.target] };
  const yawLimit = opts.yawLimit ?? [-Infinity, Infinity];
  const pitchLimit = opts.pitchLimit ?? [-0.2, 1.3];
  const distLimit = opts.distLimit ?? [cur.dist * 0.5, cur.dist * 2];
  let tween: { t0: number; ms: number; a: Pose; b: Pose } | null = null;
  let vel = 0;
  let dragging = false;
  let touched = false;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  const look = new T.Vector3();

  const place = () => {
    const camYaw = opts.mode === "orbit" ? cur.yaw : 0;
    if (opts.mode === "turntable" && opts.object) opts.object.rotation.y = cur.yaw;
    const [tx, ty, tz] = cur.target;
    let dist = cur.dist;
    if (opts.frame) {
      const t = Math.tan((cur.fov * Math.PI) / 360);
      dist *= Math.max(opts.frame.h / 2 / t, opts.frame.w / 2 / (t * camera.aspect)) + (opts.frame.pad ?? 0);
    }
    camera.position.set(
      tx + dist * Math.cos(cur.pitch) * Math.sin(camYaw),
      Math.max(opts.minY ?? -Infinity, ty + dist * Math.sin(cur.pitch)),
      tz + dist * Math.cos(cur.pitch) * Math.cos(camYaw),
    );
    const narrow = opts.minAspect && camera.aspect < opts.minAspect ? opts.minAspect / camera.aspect : 1;
    camera.fov = Math.min(80, (2 * Math.atan(Math.tan((cur.fov * Math.PI) / 360) * narrow) * 180) / Math.PI);
    camera.updateProjectionMatrix();
    camera.lookAt(look.set(tx, ty, tz));
    opts.onChange?.(cur);
  };

  const stop = e.animate((now, steps) => {
    if (tween) {
      const k = Math.min(1, (now - tween.t0) / tween.ms);
      const x = ease(k);
      cur.yaw = tween.a.yaw + (tween.b.yaw - tween.a.yaw) * x;
      cur.pitch = tween.a.pitch + (tween.b.pitch - tween.a.pitch) * x;
      cur.dist = tween.a.dist + (tween.b.dist - tween.a.dist) * x;
      cur.fov = tween.a.fov + (tween.b.fov - tween.a.fov) * x;
      cur.target = tween.a.target.map((v, i) => v + (tween!.b.target[i] - v) * x) as Vec3;
      if (k >= 1) tween = null;
    } else if (!dragging && Math.abs(vel) >= 0.0012) {
      cur.yaw = clamp(cur.yaw + vel * steps, yawLimit);
      vel *= Math.pow(0.93, steps);
    } else if (!dragging && opts.snap) {
      vel = 0;
      const goal = Math.round(cur.yaw / opts.snap) * opts.snap;
      if (Math.abs(goal - cur.yaw) > 0.003) cur.yaw += (goal - cur.yaw) * (1 - Math.pow(1 - 0.14, steps));
      else cur.yaw = goal;
    } else vel = 0;
    place();
    const settling = opts.snap ? Math.abs(Math.round(cur.yaw / opts.snap) * opts.snap - cur.yaw) > 0.003 : false;
    return dragging || tween !== null || Math.abs(vel) >= 0.0012 || settling;
  });
  e.onResize(() => place());

  const touch = () => { if (!touched) { touched = true; opts.onTouched?.(); } };
  const down = (ev: PointerEvent) => {
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    canvas.setPointerCapture(ev.pointerId);
    dragging = true; tween = null; vel = 0; touch();
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
    e.kick();
  };
  const move = (ev: PointerEvent) => {
    const p = pointers.get(ev.pointerId);
    if (!p || !dragging) return;
    const dx = ev.clientX - p.x;
    const dy = ev.clientY - p.y;
    p.x = ev.clientX; p.y = ev.clientY;
    if (pointers.size >= 2) {
      if (!opts.zoom) return;
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0 && d > 0) cur.dist = clamp(cur.dist * (pinch / d), distLimit);
      pinch = d;
    } else {
      // Turntable: dragging right turns the object right; orbit: the camera goes round the other way.
      vel = (opts.mode === "turntable" ? 1 : -1) * dx * (opts.sensitivity ?? 0.0105);
      cur.yaw = clamp(cur.yaw + vel, yawLimit);
      if (opts.pitchDrag) cur.pitch = clamp(cur.pitch + dy * 0.004, pitchLimit);
    }
    e.kick();
  };
  const up = (ev: PointerEvent) => {
    pointers.delete(ev.pointerId);
    if (pointers.size > 0) { pinch = 0; return; }
    dragging = false;
    if (opts.spring) { vel = 0; tween = { t0: performance.now(), ms: e.reduced ? 1 : 900, a: { ...cur, target: [...cur.target] }, b: { ...homePose, target: [...homePose.target] } }; }
    e.kick();
  };
  const wheel = (ev: WheelEvent) => {
    if (!opts.zoom) return;
    ev.preventDefault();
    tween = null;
    cur.dist = clamp(cur.dist * (1 + ev.deltaY * 0.0012), distLimit);
    touch();
    e.kick();
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("wheel", wheel, { passive: false });
  place();

  return {
    go: (pose, ms = 1100) => {
      // The camera never moves under the fan's finger: a move asked for mid-drag is dropped.
      if (dragging) return;
      vel = 0;
      const b: Pose = { ...cur, ...pose, target: [...(pose.target ?? cur.target)] };
      if (e.reduced || ms <= 1) { tween = null; Object.assign(cur, b); place(); e.kick(); return; }
      tween = { t0: performance.now(), ms, a: { ...cur, target: [...cur.target] }, b };
      e.kick();
    },
    set: (pose) => { tween = null; vel = 0; Object.assign(cur, pose, { target: [...(pose.target ?? cur.target)] }); place(); e.kick(); },
    pose: () => ({ ...cur, target: [...cur.target] }),
    home: (pose) => { homePose = { ...homePose, ...pose, target: [...(pose.target ?? homePose.target)] }; },
    dragging: () => dragging,
    dispose: () => {
      stop();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("wheel", wheel);
    },
  };
}
