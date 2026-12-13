/**
 * Everything the canvas needs from the design system, read from the live CSS (tokens stay in
 * globals.css): the type and owner palette, the next/font families, a grain tile and the QR.
 */
import qrcode from "qrcode-generator";
import { rng } from "@/clip/engine/audio";

export type ClipPalette = {
  artA: string;
  artB: string;
  glow: string;
  type: string;
  cream: string;
  ink: string;
  ink2: string;
  paper: string;
  surface: string;
  sunken: string;
  line: string;
  seal: string;
  artChip: string;
  volt: string;
  voltInk: string;
};

/** display = Big Shoulders 900 caps; sans = Inter; mono = JetBrains Mono; hand = Caveat. */
export type ClipFonts = { display: string; sans: string; mono: string; hand: string };

export type ClipLook = {
  palette: ClipPalette;
  fonts: ClipFonts;
  grain: HTMLCanvasElement;
  qr: { cells: boolean[][]; count: number } | null;
  /** The Drop's official track, decoded; null = the procedural beat. */
  track: AudioBuffer | null;
  /** Rendered objects (design faces, garments) by entry and size: drawn once, reused every frame. */
  cache: Map<string, HTMLCanvasElement>;
};

/** Owner palettes in globals.css are keyed by a slug, not the handle. */
const OWNER_SLUGS: Record<string, string> = { beachplease: "beach-please", "beach-please": "beach-please", nibiru: "nibiru" };

/** The `data-owner` art palette of an owner (festival owners have their own). */
export function artOwnerSlug(handle: string | null | undefined): string | undefined {
  return handle ? OWNER_SLUGS[handle.toLowerCase()] : undefined;
}

function readVar(style: CSSStyleDeclaration, name: string, fallback: string): string {
  const value = style.getPropertyValue(name).trim();
  return value === "" ? fallback : value;
}

export function readPalette(dropType: string, ownerHandle: string): ClipPalette {
  const probe = document.createElement("div");
  probe.setAttribute("data-type", dropType);
  const slug = OWNER_SLUGS[ownerHandle.toLowerCase()];
  if (slug) probe.setAttribute("data-owner", slug);
  probe.style.display = "none";
  document.body.appendChild(probe);
  const style = getComputedStyle(probe);
  const palette: ClipPalette = {
    artA: readVar(style, "--art-a", "#5B2BFF"),
    artB: readVar(style, "--art-b", "#2E6BFF"),
    glow: readVar(style, "--art-glow", "#FFC46B"),
    type: readVar(style, "--type", "#5B2BFF"),
    cream: readVar(style, "--cream", "#FFF8EE"),
    ink: readVar(style, "--ink", "#1C1815"),
    ink2: readVar(style, "--ink-2", "#5C5349"),
    paper: readVar(style, "--paper", "#F6F1E9"),
    surface: readVar(style, "--surface", "#FFFCF7"),
    sunken: readVar(style, "--sunken", "#EEE7DB"),
    line: readVar(style, "--line", "#E3DACB"),
    seal: readVar(style, "--seal", "#B5301A"),
    artChip: readVar(style, "--art-chip", "rgba(5, 5, 7, 0.72)"),
    volt: readVar(style, "--volt", "#C9FF2F"),
    voltInk: readVar(style, "--volt-ink", "#0A0B05"),
  };
  probe.remove();
  return palette;
}

export function readFonts(): ClipFonts {
  const style = getComputedStyle(document.documentElement);
  return {
    display: `${readVar(style, "--font-big-shoulders", "Impact")}, Impact, sans-serif`,
    sans: `${readVar(style, "--font-inter", "Inter")}, system-ui, sans-serif`,
    mono: `${readVar(style, "--font-jetbrains-mono", "ui-monospace")}, ui-monospace, monospace`,
    hand: `${readVar(style, "--font-caveat", "Caveat")}, cursive`,
  };
}

/** Waits for every face the clip draws (Mono and Caveat are not preloaded). Bounded wait. */
export async function loadFonts(fonts: ClipFonts): Promise<void> {
  const sample = "Aa ăâîșț ĂÂÎȘȚ 0123456789 @·♪";
  const faces = [
    `900 120px ${fonts.display}`,
    `800 64px ${fonts.display}`,
    `700 40px ${fonts.sans}`,
    `600 40px ${fonts.sans}`,
    `500 40px ${fonts.sans}`,
    `500 40px ${fonts.mono}`,
    `700 64px ${fonts.hand}`,
  ];
  const all = Promise.all(faces.map((face) => document.fonts.load(face, sample).catch(() => [])));
  await Promise.race([all, new Promise((resolve) => setTimeout(resolve, 4000))]);
}

/** A grayscale noise tile, deterministic, for the `art` grain (soft-light at 50%). */
export function makeGrain(): HTMLCanvasElement {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const image = ctx.createImageData(size, size);
  const random = rng(1337);
  for (let i = 0; i < size * size; i += 1) {
    const v = Math.floor(random() * 255);
    image.data[i * 4] = v;
    image.data[i * 4 + 1] = v;
    image.data[i * 4 + 2] = v;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export function makeQr(value: string): { cells: boolean[][]; count: number } | null {
  if (!value) return null;
  try {
    const qr = qrcode(0, "M");
    qr.addData(value);
    qr.make();
    const count = qr.getModuleCount();
    const cells: boolean[][] = [];
    for (let r = 0; r < count; r += 1) {
      const row: boolean[] = [];
      for (let c = 0; c < count; c += 1) row.push(qr.isDark(r, c));
      cells.push(row);
    }
    return { cells, count };
  } catch {
    return null;
  }
}

/** The faces a type's object is drawn with (the design's lettering, the tee's print fonts). */
async function loadObjectFonts(dropType: string): Promise<void> {
  try {
    if (dropType === "design") await (await import("@/drops/types/design/fonts")).ensureStudioFonts();
    else if (dropType === "merch") await (await import("@/drops/types/merch/garment")).ensureFonts();
  } catch {
    // The object still draws in the fallback faces.
  }
}

/** Fonts, palette, grain, QR and (when the Drop has one) its official track, in parallel. */
export async function prepareLook(dropType: string, ownerHandle: string, qrValue: string, trackPath: string | null = null): Promise<ClipLook> {
  const fonts = readFonts();
  const track = trackPath ? import("@/clip/track").then((m) => m.loadTrack(trackPath)) : Promise.resolve(null);
  const objectFonts = Promise.race([loadObjectFonts(dropType), new Promise((resolve) => setTimeout(resolve, 4000))]);
  const [, buffer] = await Promise.all([loadFonts(fonts), track, objectFonts]);
  return { palette: readPalette(dropType, ownerHandle), fonts, grain: makeGrain(), qr: makeQr(qrValue), track: buffer, cache: new Map() };
}
