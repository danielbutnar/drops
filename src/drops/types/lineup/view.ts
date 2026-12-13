/**
 * What the create sheet's hero shows: the poster, or the pick on site in 3D (the festival's globe or
 * its sign). The editor and the preview are siblings in the sheet, so a tiny module store links them
 * (the same pattern as design/studio.ts). `manualAt` remembers a hand-picked view, so the automatic
 * switches never undo the fan's own choice within 5 s.
 */
import { useSyncExternalStore } from "react";

export type LineupView = "poster" | "globe" | "sign";
type State = { view: LineupView; manualAt: number; autoGlobeDone: boolean };
const START: State = { view: "poster", manualAt: 0, autoGlobeDone: false };
let state: State = START;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export const lineupView = {
  get: () => state,
  /** The fan's own choice. */
  choose: (view: LineupView) => { state = { ...state, view, manualAt: Date.now() }; emit(); },
  /** An automatic switch (first pick → globe; touching the print → poster), unless the fan chose within 5 s. */
  auto: (view: LineupView) => {
    if (state.view === view || Date.now() - state.manualAt < 5000) return;
    state = { ...state, view, autoGlobeDone: state.autoGlobeDone || view === "globe" };
    emit();
  },
  firstPick: () => { if (!state.autoGlobeDone) { lineupView.auto("globe"); state = { ...state, autoGlobeDone: true }; } },
  reset: () => { state = START; emit(); },
  subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
};

export const useLineupView = () => useSyncExternalStore(lineupView.subscribe, lineupView.get, () => START);
