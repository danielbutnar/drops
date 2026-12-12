/**
 * The studio's camera and light, shared by the editor (which moves the camera to the job) and the
 * stage (which shows it). They are siblings in the create sheet, so a tiny module store links them.
 */
import { useSyncExternalStore } from "react";
import type { ShotKey, TimeOfDay } from "./scene";

export type Studio = { shot: ShotKey; time: TimeOfDay; note: string | null; seq: number };
const START: Studio = { shot: "hero", time: "dusk", note: null, seq: 0 };
let state: Studio = START;
const subs = new Set<() => void>();

export const studio = {
  get: () => state,
  /** Every set bumps seq, so asking for the same shot again still moves the camera back to it. */
  set: (patch: Partial<Omit<Studio, "seq">>) => { state = { ...state, ...patch, seq: state.seq + 1 }; subs.forEach((f) => f()); },
  subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
  reset: () => { state = START; subs.forEach((f) => f()); },
};

export const useStudio = () => useSyncExternalStore(studio.subscribe, studio.get, () => START);
