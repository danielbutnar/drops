/**
 * The design tool's real faces, one per lettering style (the 2D tiles fake them with Inter
 * weights). Not preloaded: they download only when the studio or a 3D view draws with them.
 */
import { Big_Shoulders_Stencil, Nunito, Tilt_Neon, Unbounded, Yellowtail } from "next/font/google";

const unbounded = Unbounded({ weight: "800", subsets: ["latin", "latin-ext"], display: "swap", preload: false });
const tiltNeon = Tilt_Neon({ weight: "400", subsets: ["latin", "latin-ext"], display: "swap", preload: false });
const nunito = Nunito({ weight: "900", subsets: ["latin", "latin-ext"], display: "swap", preload: false });
const yellowtail = Yellowtail({ weight: "400", subsets: ["latin", "latin-ext"], display: "swap", preload: false });
const stencil = Big_Shoulders_Stencil({ weight: "900", subsets: ["latin", "latin-ext"], display: "swap", preload: false });

export type Face = { family: string; weight: number; tube?: true; script?: true };

let inter: string | null = null;
/** Inter is the app's own face; its hashed family name lives in a CSS variable. */
function interFamily(): string {
  if (inter) return inter;
  const v = typeof document === "undefined" ? "" : getComputedStyle(document.documentElement).getPropertyValue("--font-inter").trim();
  inter = v || "Inter, sans-serif";
  return inter;
}

/** The face for a lettering style. `family` is ready for `ctx.font` and CSS (already quoted). */
export function faceOf(style: string): Face {
  switch (style) {
    case "neon_tube": return { family: tiltNeon.style.fontFamily, weight: 400, tube: true };
    case "grotesk": return { family: interFamily(), weight: 900 };
    case "stencil_custom": return { family: stencil.style.fontFamily, weight: 900 };
    case "rounded": return { family: nunito.style.fontFamily, weight: 900 };
    case "retro_script": return { family: yellowtail.style.fontFamily, weight: 400, script: true };
    default: return { family: unbounded.style.fontFamily, weight: 800 };
  }
}

const STYLES = ["wide_geometric", "neon_tube", "grotesk", "stencil_custom", "rounded", "retro_script"];
let ready: Promise<void> | null = null;
/** Loads the five faces (once). Resolves even if a face fails: the canvas then falls back. */
export function ensureStudioFonts(): Promise<void> {
  ready ??= Promise.all(STYLES.map((s) => { const f = faceOf(s); return document.fonts.load(`${f.weight} 64px ${f.family}`, "NIBIRU Nibiru").catch(() => null); })).then(() => undefined);
  return ready;
}
