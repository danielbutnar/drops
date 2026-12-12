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
};

export type ClipFonts = { serif: string; sans: string; poster: string; hand: string };

export type ClipLook = {
  palette: ClipPalette;
  fonts: ClipFonts;
  grain: HTMLCanvasElement;
  qr: { cells: boolean[][]; count: number } | null;
};

/** Owner palettes in globals.css are keyed by a slug, not the handle. */
const OWNER_SLUGS: Record<string, string> = { beachplease: "beach-please", "beach-please": "beach-please", nibiru: "nibiru" };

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
    artChip: readVar(style, "--art-chip", "rgba(20, 16, 12, 0.72)"),
  };
  probe.remove();
  return palette;
}

export function readFonts(): ClipFonts {
  const style = getComputedStyle(document.documentElement);
  return {
    serif: `${readVar(style, "--font-fraunces", "Fraunces")}, Georgia, serif`,
    sans: `${readVar(style, "--font-instrument", "Instrument Sans")}, system-ui, sans-serif`,
    poster: `${readVar(style, "--font-anton", "Anton")}, Impact, sans-serif`,
    hand: `${readVar(style, "--font-caveat", "Caveat")}, cursive`,
  };
}

/** Waits for every face the clip draws (Anton and Caveat are not preloaded). Bounded wait. */
export async function loadFonts(fonts: ClipFonts): Promise<void> {
  const sample = "Aa ăâîșț ĂÂÎȘȚ 0123456789 @·";
  const faces = [
    `600 64px ${fonts.serif}`,
    `italic 500 64px ${fonts.serif}`,
    `400 64px ${fonts.serif}`,
    `600 40px ${fonts.sans}`,
    `500 40px ${fonts.sans}`,
    `400 64px ${fonts.poster}`,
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

export async function prepareLook(dropType: string, ownerHandle: string, qrValue: string): Promise<ClipLook> {
  const fonts = readFonts();
  await loadFonts(fonts);
  return { palette: readPalette(dropType, ownerHandle), fonts, grain: makeGrain(), qr: makeQr(qrValue) };
}
