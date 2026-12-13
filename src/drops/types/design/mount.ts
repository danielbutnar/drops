/**
 * The public way to put a design object (the lattice globe, the entrance sign) on screen in 3D.
 * Used by the design studio and the entry page, and by any other surface (the /stage page):
 *
 *   const view = await mountDesign(box, { model: "globe", design, text: "NIBIRU", aspect: "5:1" });
 *   if (!view) showFlatArt();            // no WebGL, or the page went away while loading
 *   view.setDesign(next);                // repaints the face, lattice and light; no rebuild
 *   view.shot("far");                    // hero | far | close | side | drone, eased
 *   view.setTime("night");
 *   view.dispose();                      // frees the GPU and removes the canvas
 *
 * The box must have a size (the canvas fills it and follows it). Nothing renders while the box is
 * off screen or the tab is hidden, or while nothing moves. A lost GPU context calls onLost.
 */
import { createEngine, hasWebGL, LOOK, loadThree } from "@/drops/types/shared/stage3d";
import { ensureStudioFonts } from "./fonts";
import type { DesignEntry, ObjectModel } from "./model";
import { buildScene, type Scene3D, type ShotKey, type TimeOfDay } from "./scene";

export type { ShotKey, TimeOfDay } from "./scene";

export type DesignView = {
  setDesign: (d: DesignEntry) => void;
  /** The name on the plaque at the foot of the object. */
  setName: (name: string) => void;
  setTime: (t: TimeOfDay) => void;
  /** Eases to a named shot (ms = 0: cut). Ignored while the fan is dragging. */
  shot: (key: ShotKey, ms?: number) => void;
  /** The made-public moment: the face switches on with a flicker. */
  powerOn: () => void;
  /** Draw calls in the last frame. */
  calls: () => number;
  canvas: HTMLCanvasElement;
  dispose: () => void;
};

export async function mountDesign(box: HTMLElement, opts: {
  model: ObjectModel;
  design: DesignEntry;
  /** The owner's locked word ("NIBIRU"). */
  text: string;
  /** The face's aspect ("5:1"). */
  aspect: string;
  time?: TimeOfDay;
  shot?: ShotKey;
  /** Drag looks around and springs back when let go (phones); otherwise drag orbits and stays, wheel zooms. */
  spring?: boolean;
  /** The canvas's accessible name. */
  label?: string;
  onTouched?: () => void;
  onLost?: () => void;
}): Promise<DesignView | null> {
  if (!hasWebGL()) return null;
  const [T] = await Promise.all([loadThree(), ensureStudioFonts()]);
  if (!box.isConnected) return null;
  const canvas = document.createElement("canvas");
  // -z-1: the canvas is appended after React's overlays (time toggle, chips, the name), so in DOM order it would
  // paint over them; the stage box is `isolate`, so -1 keeps it above the box's background and under every overlay
  canvas.className = "absolute inset-0 -z-1 h-full w-full select-none outline-none";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", opts.label ?? `${opts.text} in 3D: drag to look around`);
  box.appendChild(canvas);
  let scene: Scene3D | null = null;
  let e: ReturnType<typeof createEngine> | null = null;
  try {
    e = createEngine(T, canvas, box, { tone: "aces", exposure: LOOK.exposure, fov: 40, near: 0.1, far: 1200, onLost: opts.onLost });
    scene = buildScene(e, opts);
  } catch {
    scene?.dispose(); e?.dispose(); canvas.remove();
    return null;
  }
  const s = scene; const engine = e;
  let gone = false;
  return {
    setDesign: (d) => { if (!gone) s.setDesign(d); },
    setName: (n) => { if (!gone) s.setName(n); },
    setTime: (t) => { if (!gone) s.setTime(t); },
    shot: (k, ms) => { if (!gone) { if (ms === 0) s.shotNow(k); else s.shot(k, ms); } },
    powerOn: () => { if (!gone) s.powerOn(); },
    calls: s.calls,
    canvas,
    dispose: () => { if (gone) return; gone = true; s.dispose(); engine.dispose(); canvas.remove(); },
  };
}
