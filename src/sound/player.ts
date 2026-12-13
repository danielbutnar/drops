/**
 * The feed's sound, TikTok-style: the card in view plays its Drop's sound and the next one takes
 * over with a crossfade as it snaps in.
 * - Browsers refuse sound before a tap, so the feed starts muted (a small speaker on each card); one tap
 *   (anywhere, once the person has said yes in this session) turns it on for the session.
 * - Mute is remembered (localStorage). M toggles it on a keyboard.
 * - The tab hidden: the AudioContext is suspended. Data saver: no audio file is fetched until its
 *   card's sound is tapped (our beats cost no data and still play).
 * - Light: one AudioContext, beats rendered lazily (only once sound is on), at most three decoded
 *   buffers (the card in view, the next one, the one fading out).
 */
import { LOOP_BARS, beatMeta, renderMoodLoop } from "./beats";
import { HEAR_S, findHook } from "./hook";
import { masterOut } from "./master";
import type { Playable } from "./model";

export type SoundStatus = "off" | "loading" | "playing" | "saver" | "error" | "silent";
export type SoundState = { on: boolean; muted: boolean; activeId: string | null; status: SoundStatus };

const MUTE_KEY = "drops:sound-muted";
const SESSION_KEY = "drops:sound-on";
const FADE = 0.45;
const MAX_BUFFERS = 3;

let state: SoundState = { on: false, muted: false, activeId: null, status: "off" };
const listeners = new Set<() => void>();
let ctx: AudioContext | null = null;
let bus: GainNode | null = null;
let voice: { key: string; src: AudioBufferSourceNode; gain: GainNode } | null = null;
let active: { id: string; playable: Playable | null } | null = null;
let next: Playable | null = null;
let seq = 0;
let installed = false;
const buffers = new Map<string, Promise<AudioBuffer | null>>();
const allowedRemote = new Set<string>();

function set(patch: Partial<SoundState>) {
  const merged = { ...state, ...patch };
  if (merged.on === state.on && merged.muted === state.muted && merged.activeId === state.activeId && merged.status === state.status) return;
  state = merged;
  for (const l of listeners) l();
}

export function getSoundState(): SoundState {
  return state;
}
const SERVER_STATE: SoundState = { on: false, muted: false, activeId: null, status: "off" };
export function getServerSoundState(): SoundState {
  return SERVER_STATE;
}

export function subscribeSound(listener: () => void): () => void {
  install();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function saveData(): boolean {
  if (typeof navigator === "undefined") return false;
  const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
  return conn?.saveData === true || (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-data: reduce)").matches === true);
}

function ensureContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor({ latencyHint: "playback" });
    bus = ctx.createGain();
    bus.gain.value = 0.8;
    bus.connect(masterOut(ctx));
    // Read-only probe for checks: what plays and how loud the output is right now.
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    bus.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    (window as unknown as { __dropsSound?: unknown }).__dropsSound = {
      state: () => ({ ...state, context: ctx?.state ?? null, voice: voice?.key ?? null, buffers: buffers.size }),
      /** Renders a Drop's beat offline (no playback) for the distinctness check. */
      render: async (p: { mood: Parameters<typeof renderMoodLoop>[0]; bpm: number; seed: number; palette?: string[]; type?: string }) => {
        const buffer = await renderMoodLoop(p.mood, p.bpm, p.seed, { palette: p.palette, type: p.type });
        return { buffer, meta: beatMeta(buffer) };
      },
      hook: () => (voice ? hooks.get(voice.src.buffer as AudioBuffer) ?? null : null),
      level: () => {
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const x of samples) sum += x * x;
        return Math.sqrt(sum / samples.length);
      },
    };
  }
  if (ctx.state === "suspended" && !document.hidden) void ctx.resume().catch(() => {});
  return ctx;
}

function install() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  try {
    state = { ...state, muted: localStorage.getItem(MUTE_KEY) === "1" };
  } catch {
    // Storage blocked: start unmuted.
  }
  // Reels / TikTok web: the feed starts muted (browsers refuse sound before a gesture), and the
  // first tap, click or key anywhere on the page turns the sound on for the session. A person who
  // muted (remembered) stays muted until they tap the speaker.
  const WAKE = ["pointerup", "touchend", "click", "keydown"] as const;
  const wake = (e: Event) => {
    const target = e.target instanceof Element ? e.target : null;
    // The speaker handles its own tap.
    if (target?.closest("[data-sound-control]")) return;
    for (const type of WAKE) window.removeEventListener(type, wake, true);
    // M is the mute key: its own handler turns the sound on (no on-then-off).
    if (e instanceof KeyboardEvent && (e.key === "m" || e.key === "M")) return;
    if (state.muted || state.on) return;
    turnSoundOn();
  };
  for (const type of WAKE) window.addEventListener(type, wake, true);
  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend().catch(() => {});
    else if (state.on && !state.muted) void ctx.resume().catch(() => {});
  });
  // M mutes (desktop), as on TikTok web. Never while typing.
  window.addEventListener("keydown", (e) => {
    if (e.key !== "m" && e.key !== "M") return;
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || listeners.size === 0) return;
    const t = e.target instanceof HTMLElement ? e.target : null;
    if (t && (t.isContentEditable || t.closest("input, textarea, select"))) return;
    if (document.querySelector('[aria-modal="true"]')) return;
    e.preventDefault();
    toggleSound();
  });
}

/** The person's yes: start (or resume) sound for this session. Call inside the tap handler. */
export function turnSoundOn() {
  if (!ensureContext()) return;
  try {
    sessionStorage.setItem(SESSION_KEY, "1");
    localStorage.removeItem(MUTE_KEY);
  } catch {
    // Storage blocked.
  }
  set({ on: true, muted: false });
  if (active?.playable && saveData()) allowedRemote.add(active.playable.key);
  void sync().then(() => prepareSound(next));
}

/** Mute toggle on every card (remembered); turns sound on the first time. */
export function toggleSound() {
  if (!state.on || state.muted) {
    turnSoundOn();
    return;
  }
  try {
    localStorage.setItem(MUTE_KEY, "1");
  } catch {
    // Storage blocked.
  }
  set({ muted: true });
  void sync();
}

/** Data saver: this card's audio file may be fetched (the person tapped it). */
export function allowRemote(key: string) {
  allowedRemote.add(key);
  if (!state.on) turnSoundOn();
  else void sync();
}

/** A card snapped into view. */
export function setActiveSound(id: string, playable: Playable | null) {
  if (active?.id === id && active.playable?.key === playable?.key) return;
  active = { id, playable };
  set({ activeId: id });
  void sync();
}

/** A card left the screen. */
export function clearActiveSound(id: string) {
  if (active?.id !== id) return;
  active = null;
  set({ activeId: null });
  void sync();
}

/** The next card: get its sound ready (only once sound is on; never an audio file on data saver). */
export function prepareSound(playable: Playable | null) {
  next = playable;
  if (!playable || !state.on || state.muted) return;
  if (playable.kind === "file" && saveData() && !allowedRemote.has(playable.key)) return;
  // Ready it when the main thread is free, never in the middle of the swipe that is snapping now.
  const later = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  const run = () => { if (next?.key === playable.key) void load(playable); };
  if (later) later(run, { timeout: 1500 });
  else window.setTimeout(run, 200);
}

/** Owner preview (the wizard): plays one sound now, no card needed. Returns a stop(). */
export function previewSound(playable: Playable): () => void {
  turnSoundOn();
  setActiveSound(`preview:${playable.key}`, playable);
  return () => clearActiveSound(`preview:${playable.key}`);
}

function trim() {
  const keep = new Set([active?.playable?.key, next?.key, voice?.key].filter(Boolean) as string[]);
  for (const key of buffers.keys()) {
    if (buffers.size <= MAX_BUFFERS) break;
    if (!keep.has(key)) buffers.delete(key);
  }
}

function load(p: Playable): Promise<AudioBuffer | null> {
  const known = buffers.get(p.key);
  if (known) {
    buffers.delete(p.key);
    buffers.set(p.key, known);
    return known;
  }
  const c = ensureContext();
  if (!c) return Promise.resolve(null);
  const job = (async () => {
    try {
      if (p.kind === "beat") return await renderMoodLoop(p.mood, p.bpm, p.seed, { palette: p.palette, type: p.type });
      const res = await fetch(p.url);
      if (!res.ok) return null;
      return await c.decodeAudioData(await res.arrayBuffer());
    } catch {
      return null;
    }
  })();
  buffers.set(p.key, job);
  trim();
  return job;
}

const hooks = new WeakMap<AudioBuffer, number>();
function hookOf(buffer: AudioBuffer): number {
  const known = hooks.get(buffer);
  if (known !== undefined) return known;
  const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, c) => buffer.getChannelData(c));
  const at = findHook(channels, buffer.sampleRate);
  hooks.set(buffer, at);
  return at;
}

function fadeOut(v: typeof voice) {
  if (!v || !ctx) return;
  const t = ctx.currentTime;
  v.gain.gain.cancelScheduledValues(t);
  v.gain.gain.setValueAtTime(Math.max(v.gain.gain.value, 0.0001), t);
  v.gain.gain.linearRampToValueAtTime(0.0001, t + FADE);
  try {
    v.src.stop(t + FADE + 0.05);
  } catch {
    // Already stopped.
  }
}

async function sync() {
  const token = ++seq;
  const p = state.on && !state.muted ? active?.playable ?? null : null;
  if (!p) {
    fadeOut(voice);
    voice = null;
    set({ status: !state.on || state.muted ? "off" : "silent" });
    return;
  }
  if (voice?.key === p.key) {
    set({ status: "playing" });
    return;
  }
  fadeOut(voice);
  voice = null;
  if (p.kind === "file" && saveData() && !allowedRemote.has(p.key)) {
    set({ status: "saver" });
    return;
  }
  set({ status: "loading" });
  const buffer = await load(p);
  if (token !== seq) return;
  const c = ctx;
  if (!buffer || !c || !bus) {
    set({ status: "error" });
    return;
  }
  const src = c.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  let offset = 0;
  // A beat starts on its drop (its strongest bar), so it hits as the card settles.
  if (p.kind === "beat") offset = ((beatMeta(buffer)?.dropBar ?? 0) * buffer.duration) / LOOP_BARS;
  if (p.kind === "file") {
    // 15 s of any file, on purpose: the owner's pick, else the loudest stretch (the hook).
    const start = p.startS ?? hookOf(buffer);
    offset = Math.min(Math.max(0, start), Math.max(0, buffer.duration - 1));
    src.loopStart = offset;
    src.loopEnd = Math.min(buffer.duration, offset + HEAR_S);
  }
  const gain = c.createGain();
  const t = c.currentTime;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(1, t + FADE);
  src.connect(gain).connect(bus);
  src.start(t, offset);
  voice = { key: p.key, src, gain };
  set({ status: "playing" });
  trim();
}
