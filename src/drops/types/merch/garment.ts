/**
 * Garment drawing in one unit space (1000 × 1100, centre x = 500): silhouettes for each cut,
 * fabric, seams, rib, and the print in its area. The 2D product shot and the 3D textures both
 * draw from here, so what you see in the tile is what wraps the 3D garment.
 */
import { printLines, patternName, type Area, type Garment, type MerchEntry, type MerchPrint } from "./model";
import { designSourceOf } from "./source";
import { drawSign } from "@/drops/types/design/face";

export const UW = 1000;
export const UH = 1100;
export type Side = "front" | "back";

type Cut = {
  top: number; neck: number; depthF: number; depthB: number;
  shoulderX: number; shoulderY: number;
  sleeve: { outerX: number; outerY: number; innerX: number; innerY: number } | null;
  armX: number; armY: number; hemX: number; hemY: number;
  hood?: number;
};

const CUTS: Record<Garment, Cut> = {
  tee: { top: 70, neck: 108, depthF: 100, depthB: 30, shoulderX: 300, shoulderY: 128, sleeve: { outerX: 468, outerY: 350, innerX: 398, innerY: 418 }, armX: 262, armY: 338, hemX: 270, hemY: 1040 },
  "oversized tee": { top: 70, neck: 116, depthF: 96, depthB: 30, shoulderX: 350, shoulderY: 170, sleeve: { outerX: 494, outerY: 460, innerX: 410, innerY: 528 }, armX: 306, armY: 436, hemX: 314, hemY: 1050 },
  "tank top": { top: 70, neck: 96, depthF: 225, depthB: 120, shoulderX: 196, shoulderY: 74, sleeve: null, armX: 282, armY: 400, hemX: 290, hemY: 1040 },
  hoodie: { top: 112, neck: 110, depthF: 60, depthB: 26, shoulderX: 330, shoulderY: 168, sleeve: { outerX: 486, outerY: 935, innerX: 372, innerY: 966 }, armX: 292, armY: 390, hemX: 304, hemY: 1046, hood: 96 },
};
export const cutOf = (g: Garment) => CUTS[g] ?? CUTS.tee;

/** The outline of one side. Tees open at the neck (front deeper than back); a hoodie's hood closes the top. */
export function tracePath(ctx: CanvasRenderingContext2D | Path2D, garment: Garment, side: Side) {
  const c = cutOf(garment);
  const X = (dx: number) => 500 + dx;
  const depth = side === "front" ? c.depthF : c.depthB;
  if (c.hood) {
    ctx.moveTo(X(-c.neck - 18), c.top + 8);
    ctx.bezierCurveTo(X(-c.neck - 30), c.top - c.hood * 0.9, X(-40), c.top - c.hood, X(0), c.top - c.hood);
    ctx.bezierCurveTo(X(40), c.top - c.hood, X(c.neck + 30), c.top - c.hood * 0.9, X(c.neck + 18), c.top + 8);
  } else {
    ctx.moveTo(X(-c.neck), c.top);
    ctx.bezierCurveTo(X(-c.neck * 0.98), c.top + depth * 0.78, X(-c.neck * 0.52), c.top + depth, X(0), c.top + depth);
    ctx.bezierCurveTo(X(c.neck * 0.52), c.top + depth, X(c.neck * 0.98), c.top + depth * 0.78, X(c.neck), c.top);
  }
  const half = (s: 1 | -1) => {
    if (c.sleeve) {
      ctx.lineTo(X(s * c.sleeve.outerX), c.sleeve.outerY);
      ctx.lineTo(X(s * c.sleeve.innerX), c.sleeve.innerY);
      ctx.lineTo(X(s * c.armX), c.armY);
    } else {
      ctx.bezierCurveTo(X(s * (c.shoulderX + 6)), c.armY * 0.52, X(s * (c.armX - 74)), c.armY - 24, X(s * c.armX), c.armY);
    }
  };
  ctx.lineTo(X(c.shoulderX), c.shoulderY);
  half(1);
  ctx.bezierCurveTo(X(c.armX + 4), c.armY + 220, X(c.hemX), c.hemY - 320, X(c.hemX), c.hemY);
  ctx.quadraticCurveTo(X(0), c.hemY + 10, X(-c.hemX), c.hemY);
  ctx.bezierCurveTo(X(-c.hemX), c.hemY - 320, X(-c.armX - 4), c.armY + 220, X(-c.armX), c.armY);
  if (c.sleeve) {
    ctx.lineTo(X(-c.sleeve.innerX), c.sleeve.innerY);
    ctx.lineTo(X(-c.sleeve.outerX), c.sleeve.outerY);
    ctx.lineTo(X(-c.shoulderX), c.shoulderY);
  } else {
    ctx.lineTo(X(-c.armX), c.armY);
    ctx.bezierCurveTo(X(-(c.armX - 74)), c.armY - 24, X(-(c.shoulderX + 6)), c.armY * 0.52, X(-c.shoulderX), c.shoulderY);
  }
  ctx.closePath();
}

function mix(hex: string, to: string, t: number) {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(to.slice(1), 16);
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}
const lumOf = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};
/** A seam or rib tone: darker on light cloth, lighter on dark cloth. */
const seamTone = (hex: string, t = 0.16) => (lumOf(hex) < 0.22 ? mix(hex, "#ffffff", t * 0.9) : mix(hex, "#000000", t));

// ---------- fonts ----------

type FontSet = Record<string, (px: number) => string>;
let fontSet: FontSet | null = null;
let fontsReady: Promise<void> | null = null;

function cssVar(name: string, fallback: string) {
  if (typeof document === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

export function fonts(): FontSet {
  if (fontSet) return fontSet;
  const display = cssVar("--font-big-shoulders", "Impact, sans-serif");
  const sans = cssVar("--font-inter", "system-ui, sans-serif");
  const mono = cssVar("--font-jetbrains-mono", "ui-monospace, monospace");
  const hand = cssVar("--font-caveat", "cursive");
  fontSet = {
    "Grotesk Black": (px) => `900 ${px}px ${sans}`,
    "Condensed Bold": (px) => `900 ${px}px ${display}`,
    Mono: (px) => `700 ${px}px ${mono}`,
    Script: (px) => `700 ${px}px ${hand}`,
    "Serif Italic": (px) => `italic 600 ${px}px Georgia, "Times New Roman", serif`,
  };
  return fontSet;
}

/** Loads the webfonts the prints use (Mono and Caveat are not preloaded) before drawing. */
export function ensureFonts(): Promise<void> {
  if (fontsReady) return fontsReady;
  if (typeof document === "undefined" || !document.fonts) return Promise.resolve();
  const f = fonts();
  fontsReady = Promise.all(Object.values(f).map((make) => document.fonts.load(make(40), "AĂÂÎȘȚ 0123 →").catch(() => [])))
    .then(() => undefined);
  return fontsReady;
}

// ---------- fabric ----------

let noise: HTMLCanvasElement | null = null;
function noiseCanvas(): HTMLCanvasElement {
  if (noise) return noise;
  const c = document.createElement("canvas");
  c.width = 160;
  c.height = 160;
  const g = c.getContext("2d")!;
  const img = g.createImageData(160, 160);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < img.data.length; i += 4) {
    const y = Math.floor(i / 4 / 160);
    const v = 128 + (rnd() - 0.5) * 120 + (y % 3 === 0 ? 18 : 0);
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  noise = c;
  return c;
}

let knit: HTMLCanvasElement | null = null;
/** The knit as a tiling height map (the 3D bump map): fine grain, no rows (rows band under light). */
export function knitCanvas(): HTMLCanvasElement {
  if (knit) return knit;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  const img = g.createImageData(128, 128);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 128 + (rnd() - 0.5) * 70;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  knit = c;
  return c;
}

// ---------- print areas ----------

export type Box = { cx: number; cy: number; w: number; h: number; angle: number };

/** Where an area sits on this side, scaled; null when the area is not visible from this side. */
export function areaBox(garment: Garment, area: Area, side: Side, scale: number): Box | null {
  const c = cutOf(garment);
  const chestTop = c.top + c.depthF + (c.hood ? 90 : 64);
  const body = c.hemX * 2;
  if (area === "front_center" && side === "front") {
    const w = body * 0.74 * scale;
    const maxH = c.hood ? 330 : 470;
    const h = Math.min(maxH, 470 * scale);
    return { cx: 500, cy: chestTop + h / 2, w, h, angle: 0 };
  }
  if (area === "left_chest" && side === "front") {
    const s = 300 * Math.max(0.2, scale);
    return { cx: 500 + c.hemX * 0.5, cy: chestTop + s * 0.4 + 10, w: s, h: s * 0.6, angle: 0 };
  }
  if (area === "back_full" && side === "back") {
    const top = c.top + c.depthB + (c.hood ? 150 : 70);
    const w = body * 0.9 * scale;
    const h = 700 * scale;
    return { cx: 500, cy: top + h / 2, w, h, angle: 0 };
  }
  if ((area === "sleeve_left" || area === "sleeve_right") && c.sleeve) {
    // Wearer's left sleeve is on the viewer's right from the front, on the left from the back.
    const s = (area === "sleeve_left" ? 1 : -1) * (side === "front" ? 1 : -1);
    const sx = 500 + s * c.shoulderX;
    const hx = 500 + s * (c.sleeve.outerX + c.sleeve.innerX) / 2;
    const hy = (c.sleeve.outerY + c.sleeve.innerY) / 2;
    const len = Math.hypot(hx - sx, hy - c.shoulderY);
    const width = Math.hypot(c.sleeve.outerX - c.sleeve.innerX, c.sleeve.outerY - c.sleeve.innerY);
    const along = c.hood ? 0.5 : 0.58;
    const cx = sx + (hx - sx) * along - s * width * 0.06;
    const cy = c.shoulderY + (hy - c.shoulderY) * along + width * 0.1;
    const angle = Math.atan2(hy - c.shoulderY, hx - sx);
    return { cx, cy, w: len * 0.62 * Math.max(0.5, scale + 0.2), h: width * 0.42, angle };
  }
  return null;
}

// ---------- prints ----------

function fitText(ctx: CanvasRenderingContext2D, lines: string[], font: (px: number) => string, w: number, h: number) {
  let px = h / (lines.length * 1.08);
  ctx.font = font(px);
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width), 1);
  if (widest > w) px *= w / widest;
  return Math.max(6, px);
}

function drawText(ctx: CanvasRenderingContext2D, print: MerchPrint, box: Box) {
  const lines = printLines(print);
  if (!lines.length) return;
  const f = fonts()[print.font] ?? fonts()["Grotesk Black"];
  const along = box.angle !== 0;
  const w = along ? box.w : box.w;
  const h = along ? box.h : box.h;
  const px = fitText(ctx, lines, f, w, h);
  ctx.font = f(px);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lh = px * 1.08;
  lines.forEach((line, i) => {
    ctx.fillStyle = print.colors[Math.min(i, print.colors.length - 1)] ?? "#111111";
    ctx.fillText(line, 0, (i - (lines.length - 1) / 2) * lh);
  });
}

function drawPattern(ctx: CanvasRenderingContext2D, print: MerchPrint, box: Box, cloth: string) {
  const c1 = print.colors[0] ?? "#FF6B3D";
  const c2 = print.colors[1] ?? c1;
  const s = Math.min(box.w, box.h);
  const name = patternName(print.pattern ?? "");
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (name === "Sunrise gull") {
    const hz = s * 0.16;
    const r = s * 0.34;
    ctx.save();
    ctx.beginPath(); ctx.rect(-s, -s, 2 * s, s + hz); ctx.clip();
    ctx.fillStyle = c1;
    ctx.beginPath(); ctx.arc(0, hz, r, Math.PI, 0); ctx.fill();
    ctx.fillStyle = cloth;
    for (let i = 0; i < 4; i += 1) { const y = hz - r * (0.12 + i * 0.17); ctx.fillRect(-r, y, 2 * r, r * (0.035 + i * 0.012)); }
    ctx.restore();
    ctx.strokeStyle = c1; ctx.lineWidth = s * 0.018;
    for (let i = 0; i < 9; i += 1) {
      const a = Math.PI + (i + 0.5) * (Math.PI / 9);
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 1.16, hz + Math.sin(a) * r * 1.16); ctx.lineTo(Math.cos(a) * r * 1.42, hz + Math.sin(a) * r * 1.42); ctx.stroke();
    }
    ctx.strokeStyle = c2; ctx.lineWidth = s * 0.022;
    ctx.beginPath(); ctx.moveTo(-s * 0.46, hz); ctx.lineTo(s * 0.46, hz); ctx.stroke();
    for (let k = 1; k <= 2; k += 1) {
      ctx.beginPath();
      for (let x = -s * 0.36 + k * s * 0.05; x <= s * 0.36 - k * s * 0.05; x += s * 0.01) { const y = hz + k * s * 0.07 + Math.sin(x / (s * 0.035)) * s * 0.012; if (x === -s * 0.36 + k * s * 0.05) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke();
    }
    ctx.lineWidth = s * 0.024;
    ctx.beginPath();
    ctx.moveTo(-s * 0.22, -s * 0.28); ctx.quadraticCurveTo(-s * 0.11, -s * 0.38, -s * 0.01, -s * 0.26);
    ctx.quadraticCurveTo(s * 0.09, -s * 0.39, s * 0.22, -s * 0.3);
    ctx.stroke();
    ctx.beginPath(); ctx.moveTo(s * 0.1, -s * 0.42); ctx.quadraticCurveTo(s * 0.15, -s * 0.47, s * 0.2, -s * 0.42); ctx.stroke();
    return;
  }
  if (name === "Wave lines") {
    ctx.fillStyle = c1;
    ctx.beginPath(); ctx.arc(s * 0.22, -s * 0.22, s * 0.16, 0, Math.PI * 2); ctx.fill();
    for (let k = 0; k < 6; k += 1) {
      ctx.strokeStyle = k % 2 ? c2 : c1; ctx.lineWidth = s * 0.03;
      ctx.beginPath();
      const y0 = -s * 0.02 + k * s * 0.085;
      for (let x = -s * 0.45; x <= s * 0.45; x += s * 0.012) { const y = y0 + Math.sin(x / (s * 0.06) + k) * s * 0.022; if (x === -s * 0.45) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke();
    }
    return;
  }
  if (name === "Palm and sun") {
    ctx.fillStyle = c1;
    ctx.beginPath(); ctx.arc(0, -s * 0.06, s * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = c2; ctx.fillStyle = c2; ctx.lineWidth = s * 0.04;
    ctx.beginPath(); ctx.moveTo(s * 0.1, s * 0.46); ctx.quadraticCurveTo(s * 0.12, s * 0.05, -s * 0.03, -s * 0.2); ctx.stroke();
    for (let i = 0; i < 6; i += 1) {
      const a = -Math.PI * 0.95 + i * (Math.PI * 1.15 / 5);
      const ex = -s * 0.03 + Math.cos(a) * s * 0.3;
      const ey = -s * 0.2 + Math.sin(a) * s * 0.2 + s * 0.08;
      ctx.beginPath(); ctx.moveTo(-s * 0.03, -s * 0.2);
      ctx.quadraticCurveTo((ex - s * 0.03) / 2 + Math.cos(a - 1) * s * 0.06, (ey - s * 0.2) / 2 - s * 0.08, ex, ey);
      ctx.quadraticCurveTo((ex - s * 0.03) / 2, (ey - s * 0.2) / 2 - s * 0.02, -s * 0.03, -s * 0.2);
      ctx.fill();
    }
    ctx.lineWidth = s * 0.022;
    ctx.beginPath(); ctx.moveTo(-s * 0.44, s * 0.46); ctx.lineTo(s * 0.44, s * 0.46); ctx.stroke();
    return;
  }
  if (name === "Checker sun") {
    const r = s * 0.42;
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
    const n = 8; const q = (2 * r) / n;
    for (let i = 0; i < n; i += 1) for (let j = 0; j < n; j += 1) {
      ctx.fillStyle = (i + j) % 2 ? c1 : c2 === c1 ? cloth : c2;
      ctx.fillRect(-r + i * q, -r + j * q, q + 0.5, q + 0.5);
    }
    ctx.restore();
    ctx.strokeStyle = c1; ctx.lineWidth = s * 0.03;
    ctx.beginPath(); ctx.arc(0, 0, r + s * 0.04, 0, Math.PI * 2); ctx.stroke();
    return;
  }
  // Sunburst
  const r = s * 0.48;
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = c1;
  for (let i = 0; i < 16; i += 2) {
    const a0 = (i / 16) * Math.PI * 2; const a1 = ((i + 1) / 16) * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, a0, a1); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = c2 === c1 ? cloth : c2;
  ctx.beginPath(); ctx.arc(0, 0, s * 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = c1;
  ctx.beginPath(); ctx.arc(0, 0, s * 0.14, 0, Math.PI * 2); ctx.fill();
}

/**
 * A real fan design as the print (print.design_entry_ref, see source.ts): the design tool's own
 * face, with its Drop's locked word, as a rounded patch fitted to the print area. Until the design
 * is loaded the area stays blank; the garment redraws when it arrives.
 */
function drawDesign(ctx: CanvasRenderingContext2D, print: MerchPrint, box: Box) {
  const src = designSourceOf(print.design_entry_ref);
  if (!src) return;
  let w = box.w;
  let h = w / src.aspect;
  if (h > box.h) { h = box.h; w = h * src.aspect; }
  const r = Math.min(h * 0.12, 24);
  ctx.save();
  ctx.translate(-w / 2, -h / 2);
  if (print.glow_in_dark) {
    // Glow-in-the-dark ink: a soft halo in the design's own glow colour around the patch.
    const k = Math.hypot(ctx.getTransform().a, ctx.getTransform().b);
    ctx.shadowColor = src.design.colors.glow;
    ctx.shadowBlur = h * 0.35 * k;
    ctx.fillStyle = src.design.colors.background;
    ctx.beginPath(); ctx.roundRect(0, 0, w, h, r); ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowColor = "transparent";
  }
  ctx.beginPath(); ctx.roundRect(0, 0, w, h, r); ctx.clip();
  drawSign(ctx, w, h, src.design, src.text, 0, false);
  ctx.restore();
}

function drawPrint(ctx: CanvasRenderingContext2D, entry: MerchEntry, box: Box) {
  ctx.save();
  ctx.translate(box.cx, box.cy);
  ctx.rotate(box.angle);
  const p = entry.print;
  if (p.kind === "text") drawText(ctx, p, box);
  else if (p.kind === "pattern") drawPattern(ctx, p, box, entry.color.hex);
  else drawDesign(ctx, p, box);
  ctx.restore();
}

// ---------- the garment ----------

/**
 * Draws one side in unit space (the caller maps 1000 × 1100 onto its canvas). `shade` adds the
 * product-shot shading for 2D; the 3D textures leave light to the renderer.
 */
export function drawGarment(ctx: CanvasRenderingContext2D, entry: MerchEntry, side: Side, opts: { shade?: boolean; shadow?: boolean; interior?: boolean } = {}) {
  const cloth = entry.color.hex;
  const c = cutOf(entry.garment);
  const seam = seamTone(cloth);
  const inside = seamTone(cloth, 0.3);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Inside of the back, seen through the front neck.
  if (side === "front" && !c.hood && opts.interior !== false) {
    ctx.beginPath(); tracePath(ctx, entry.garment, "back");
    ctx.fillStyle = inside;
    if (opts.shadow) { ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 46; ctx.shadowOffsetY = 22; }
    ctx.fill();
    ctx.shadowColor = "transparent";
  }

  const outline = new Path2D();
  tracePath(outline, entry.garment, side);
  ctx.fillStyle = cloth;
  if (opts.shadow) { ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 46; ctx.shadowOffsetY = 22; }
  ctx.fill(outline);
  ctx.shadowColor = "transparent";
  ctx.save();
  ctx.clip(outline);

  // Hood: lining on the front, the folded hood on the back.
  if (c.hood) {
    if (side === "front") {
      // The hood's lining is in shadow: a quieter tone than the inside seen through a tee's neck.
      ctx.fillStyle = seamTone(cloth, 0.14);
      ctx.beginPath();
      ctx.moveTo(500 - c.neck, c.top + 6);
      ctx.bezierCurveTo(500 - c.neck - 10, c.top - c.hood * 0.75, 460, c.top - c.hood * 0.86, 500, c.top - c.hood * 0.86);
      ctx.bezierCurveTo(540, c.top - c.hood * 0.86, 500 + c.neck + 10, c.top - c.hood * 0.75, 500 + c.neck, c.top + 6);
      ctx.bezierCurveTo(500 + c.neck * 0.6, c.top + c.depthF, 500 - c.neck * 0.6, c.top + c.depthF, 500 - c.neck, c.top + 6);
      ctx.fill();
      // Drawstrings and the kangaroo pocket.
      ctx.strokeStyle = seamTone(cloth, 0.05); ctx.lineWidth = 9;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(500 + s * 42, c.top + c.depthF * 0.9); ctx.quadraticCurveTo(500 + s * 48, c.top + c.depthF + 120, 500 + s * 38, c.top + c.depthF + 210); ctx.stroke(); }
      ctx.fillStyle = seamTone(cloth, 0.08);
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.roundRect(500 + s * 42 - 7, c.top + c.depthF + 206, 14, 22, 4); ctx.fill(); }
      ctx.strokeStyle = seam; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(500 - c.hemX * 0.62, c.hemY - 92); ctx.lineTo(500 - c.hemX * 0.5, c.hemY - 330); ctx.lineTo(500 + c.hemX * 0.5, c.hemY - 330); ctx.lineTo(500 + c.hemX * 0.62, c.hemY - 92);
      ctx.stroke();
    } else {
      ctx.fillStyle = seamTone(cloth, 0.06);
      ctx.beginPath();
      ctx.moveTo(500 - c.neck - 18, c.top + 8);
      ctx.bezierCurveTo(500 - c.neck - 40, c.top + 120, 440, c.top + 250, 500, c.top + 262);
      ctx.bezierCurveTo(560, c.top + 250, 500 + c.neck + 40, c.top + 120, 500 + c.neck + 18, c.top + 8);
      ctx.fill();
      ctx.strokeStyle = seam; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(500, c.top - c.hood); ctx.lineTo(500, c.top + 262); ctx.stroke();
    }
  }

  // Rib collar.
  if (!c.hood) {
    const depth = side === "front" ? c.depthF : c.depthB;
    const neckline = () => {
      ctx.beginPath();
      ctx.moveTo(500 - c.neck, c.top);
      ctx.bezierCurveTo(500 - c.neck * 0.98, c.top + depth * 0.78, 500 - c.neck * 0.52, c.top + depth, 500, c.top + depth);
      ctx.bezierCurveTo(500 + c.neck * 0.52, c.top + depth, 500 + c.neck * 0.98, c.top + depth * 0.78, 500 + c.neck, c.top);
    };
    ctx.strokeStyle = seamTone(cloth, 0.07); ctx.lineWidth = entry.garment === "tank top" ? 30 : 46;
    neckline(); ctx.stroke();
    ctx.strokeStyle = seam; ctx.lineWidth = 2.5; ctx.setLineDash([7, 6]);
    ctx.save(); ctx.translate(0, entry.garment === "tank top" ? 14 : 22); neckline(); ctx.stroke(); ctx.restore();
    ctx.setLineDash([]);
  }

  // Shoulder seams, sleeve and hem stitching (or armhole binding on a tank).
  ctx.strokeStyle = seam; ctx.lineWidth = 2.5;
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(500 + s * c.neck, c.top + (c.hood ? 10 : 0)); ctx.lineTo(500 + s * c.shoulderX, c.shoulderY); ctx.stroke();
    if (c.sleeve) {
      const ox = 500 + s * c.sleeve.outerX; const ix = 500 + s * c.sleeve.innerX;
      const ax = (ox + ix) / 2 - (500 + s * c.shoulderX); const ay = (c.sleeve.outerY + c.sleeve.innerY) / 2 - c.shoulderY;
      const l = Math.hypot(ax, ay); const dx = (-ax / l) * (c.hood ? 70 : 26); const dy = (-ay / l) * (c.hood ? 70 : 26);
      if (c.hood) {
        ctx.fillStyle = seamTone(cloth, 0.05);
        ctx.beginPath(); ctx.moveTo(ox, c.sleeve.outerY); ctx.lineTo(ix, c.sleeve.innerY); ctx.lineTo(ix + dx, c.sleeve.innerY + dy); ctx.lineTo(ox + dx, c.sleeve.outerY + dy); ctx.closePath(); ctx.fill();
      }
      ctx.setLineDash([7, 6]);
      ctx.beginPath(); ctx.moveTo(ox + dx, c.sleeve.outerY + dy); ctx.lineTo(ix + dx, c.sleeve.innerY + dy); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(500 + s * c.shoulderX, c.shoulderY); ctx.quadraticCurveTo(500 + s * (c.armX + 20), (c.shoulderY + c.armY) / 2, 500 + s * c.armX, c.armY); ctx.stroke();
    } else {
      ctx.lineWidth = 22; ctx.strokeStyle = seamTone(cloth, 0.07);
      ctx.beginPath(); ctx.moveTo(500 + s * c.shoulderX, c.shoulderY);
      ctx.bezierCurveTo(500 + s * (c.shoulderX + 6), c.armY * 0.52, 500 + s * (c.armX - 74), c.armY - 24, 500 + s * c.armX, c.armY); ctx.stroke();
      ctx.lineWidth = 2.5; ctx.strokeStyle = seam;
    }
  }
  if (c.hood) {
    ctx.fillStyle = seamTone(cloth, 0.05);
    ctx.fillRect(0, c.hemY - 70, UW, 90);
  }
  ctx.setLineDash([7, 6]);
  ctx.beginPath(); ctx.moveTo(500 - c.hemX, c.hemY - (c.hood ? 70 : 28)); ctx.quadraticCurveTo(500, c.hemY - (c.hood ? 62 : 18), 500 + c.hemX, c.hemY - (c.hood ? 70 : 28)); ctx.stroke();
  ctx.setLineDash([]);

  // The print.
  for (const area of entry.placement) {
    const box = areaBox(entry.garment, area, side, entry.scale);
    if (box) drawPrint(ctx, entry, box);
  }

  // Knit texture over cloth and print, so the ink sits in the fabric.
  const n = ctx.createPattern(noiseCanvas(), "repeat");
  if (n) {
    // One grain per canvas pixel at any scale (a 2048 px texture or a phone tile), never blocky.
    const m = ctx.getTransform();
    const k = Math.hypot(m.a, m.b) || 1;
    n.setTransform(new DOMMatrix().scale(1 / k));
    ctx.globalAlpha = 0.07;
    ctx.globalCompositeOperation = "overlay";
    ctx.fillStyle = n;
    ctx.fillRect(0, 0, UW, UH);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }

  if (opts.shade) {
    // Soft light from the top left, falloff at the sides: a pressed flat-lay.
    const light = ctx.createRadialGradient(380, 260, 40, 460, 420, 820);
    light.addColorStop(0, "rgba(255,255,255,0.16)");
    light.addColorStop(0.55, "rgba(255,255,255,0)");
    light.addColorStop(1, "rgba(0,0,0,0.26)");
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, UW, UH);
    for (const s of [-1, 1]) {
      const edge = ctx.createLinearGradient(500 + s * c.hemX, 0, 500 + s * (c.hemX - 90), 0);
      edge.addColorStop(0, "rgba(0,0,0,0.2)");
      edge.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = edge;
      ctx.fillRect(s < 0 ? 500 - c.hemX : 500 + c.hemX - 90, c.armY, 90, c.hemY - c.armY + 20);
    }
    ctx.strokeStyle = "rgba(0,0,0,0.07)"; ctx.lineWidth = 10;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(500 + s * c.armX, c.armY + 40); ctx.quadraticCurveTo(500 + s * (c.armX - 70), c.armY + 150, 500 + s * (c.armX - 150), c.armY + 170); ctx.stroke(); }
  }
  ctx.restore();
  ctx.restore();
}

/** A print on its own, on a cloth swatch (the pattern picker's thumbnails). */
export function drawPrintThumb(ctx: CanvasRenderingContext2D, entry: MerchEntry, size: number) {
  ctx.fillStyle = entry.color.hex;
  ctx.fillRect(0, 0, size, size);
  drawPrint(ctx, entry, { cx: size / 2, cy: size / 2, w: size * 0.9, h: size * 0.9, angle: 0 });
}

/** Which side to show first: the back when the print is only on the back. */
export const primarySide = (entry: MerchEntry): Side => (entry.placement.every((a) => a === "back_full") ? "back" : "front");
