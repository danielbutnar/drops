"use client";

/**
 * One shared AudioContext for clip playback. Browsers (iOS Safari above all) only start audio
 * from a tap, and iOS also needs a "playback" audio session to sound in silent mode: call unlockAudio() inside any
 * tap handler (Play, Make it real) and later playback can start without another tap.
 * Light on purpose: /live and /stage import it without the clip engine.
 */
let shared: AudioContext | null = null;

export function audioContext(): AudioContext | null {
  return shared;
}

/** iPhone/iPad (iPadOS reports a Mac with touch). */
function isIos(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

let keepAlive: HTMLAudioElement | null = null;

/** A tiny silent WAV (0.25 s, 8 kHz, 8-bit mono) as a blob URL. */
function silentWavUrl(): string {
  const samples = 2000;
  const bytes = new Uint8Array(44 + samples);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) => [...value].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 8000, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, "data");
  view.setUint32(40, samples, true);
  bytes.fill(128, 44);
  return URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
}

/**
 * iOS mutes Web Audio when the ringer switch is on silent, unless the page's audio session is
 * "playback". Safari 16.4+ has navigator.audioSession for that; older iOS switches the session
 * when an HTML media element plays, so a silent looping <audio> starts inside the same tap.
 */
function iosPlaybackSession() {
  const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
  if (session) {
    try {
      session.type = "playback";
    } catch {
      // Read-only in some versions.
    }
  }
  if (!isIos() || keepAlive) return;
  try {
    keepAlive = new Audio(silentWavUrl());
    keepAlive.loop = true;
    keepAlive.setAttribute("playsinline", "");
    void keepAlive.play().catch(() => {
      keepAlive = null;
    });
  } catch {
    keepAlive = null;
  }
}

export function unlockAudio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    iosPlaybackSession();
    if (!shared || shared.state === "closed") {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      shared = new Ctor({ latencyHint: "playback" });
    }
    // "suspended", or Safari's "interrupted" after another app or tab took the audio.
    if (shared.state !== "running") void shared.resume();
    // A silent one-sample buffer, started inside the gesture, unlocks iOS output.
    const buffer = shared.createBuffer(1, 1, shared.sampleRate);
    const source = shared.createBufferSource();
    source.buffer = buffer;
    source.connect(shared.destination);
    source.start(0);
    return shared;
  } catch {
    return null;
  }
}

export function audioRunning(): boolean {
  return shared?.state === "running";
}
