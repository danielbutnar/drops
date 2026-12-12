/**
 * The one 3D engine for every Drop (the design stage, the merch garment, the live stage on
 * /stage): import it from here. The engine itself is ./three/engine; this adds the one look.
 *
 *   const T = await loadThree();                       // null-safe: check hasWebGL() first
 *   const e = createEngine(T, canvas, box, { onLost }); // render on demand, paused off screen
 *   const rig = createRig(e, { mode: "orbit", pose, spring: true });
 *   ... build into e.scene; call e.kick() after a change; rig.dispose(); e.dispose();
 *
 * For a whole design object (globe, sign) use `mountDesign` in drops/types/design/mount.ts.
 */
export * from "./three/engine";

/** One look for every 3D object in Drops. */
export const LOOK = {
  exposure: 1.05,
  hint: "Drag to turn",
  hintClass: "pointer-events-none rounded-pill bg-art-chip px-3 py-1 text-caption text-cream",
} as const;
