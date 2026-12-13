/**
 * The studio's camera and light, shared by the editor (which moves the camera to the job) and the
 * stage (which shows it). They are siblings in the create sheet, so a tiny module store links them.
 */
import { useSyncExternalStore } from "react";
import type { ShotKey, TimeOfDay } from "./scene";

/** shotSeq counts camera requests (the same shot asked twice still flies back to it); noteSeq counts notes. */
export type Studio = { shot: ShotKey; time: TimeOfDay; note: string | null; shotSeq: number; noteSeq: number };
const START: Studio = { shot: "hero", time: "dusk", note: null, shotSeq: 0, noteSeq: 0 };
let state: Studio = START;
const subs = new Set<() => void>();

export const studio = {
  get: () => state,
  set: (patch: Partial<Pick<Studio, "shot" | "time" | "note">>) => {
    state = { ...state, ...patch, shotSeq: state.shotSeq + ("shot" in patch ? 1 : 0), noteSeq: state.noteSeq + (patch.note ? 1 : 0) };
    subs.forEach((f) => f());
  },
  subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
  reset: () => { state = START; subs.forEach((f) => f()); },
};

export const useStudio = () => useSyncExternalStore(studio.subscribe, studio.get, () => START);
