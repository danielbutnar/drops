/**
 * Draws one frame of a clip at time t (ms) onto a 1080×1920 canvas. Pure function of
 * (plan, look, t): playback, the MP4 export and the MediaRecorder fallback all call it, so the
 * file is exactly what plays. Layout keeps words inside the 9:16 safe zone (clear of the
 * TikTok/Instagram top bar, bottom caption and right rail).
 */
import type { ClipLook, ClipPalette } from "@/clip/engine/look";
import type { ClipPlan, PlannedScene } from "@/clip/engine/plan";

export const CLIP_W = 1080;
export const CLIP_H = 1920;

type Ctx = CanvasRenderingContext2D;

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 3;
/** The stamp's single overshoot (ease-stamp). */
const easeBack = (x: number) => {
  const c1 = 1.9;
  const c3 = c1 + 1;
  const v = clamp01(x);
  return 1 + c3 * (v - 1) ** 3 + c1 * (v - 1) ** 2;
};
const DIACRITICS = /[ăâîșțşţĂÂÎȘȚŞŢ]/;

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}
function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.trim() !== "") : [];
}
const HEX = /^#[0-9a-f]{6}$/i;

// --- text layout -----------------------------------------------------------------------------------

type Font = { family: string; weight: string | number; style?: "italic" | "normal" };
const fontString = (f: Font, size: number) => `${f.style === "italic" ? "italic " : ""}${f.weight} ${size}px ${f.family}`;

function wrapWords(ctx: Ctx, words: string[], maxWidth: number): string[][] {
  const lines: string[][] = [];
  let current: string[] = [];
  const space = ctx.measureText(" ").width;
  let width = 0;
  for (const word of words) {
    const w = ctx.measureText(word).width;
    if (current.length > 0 && width + space + w > maxWidth) {
      lines.push(current);
      current = [word];
      width = w;
    } else {
      width += (current.length > 0 ? space : 0) + w;
      current.push(word);
    }
  }
  if (current.length > 0) lines.push(current);
  return lines;
}

/** Largest size from `sizes` that fits `maxLines`; the smallest otherwise (with an ellipsis). */
function fit(ctx: Ctx, text: string, font: Font, sizes: number[], maxWidth: number, maxLines: number): { size: number; lines: string[][] } {
  const words = text.split(/\s+/).filter(Boolean);
  for (const size of sizes) {
    ctx.font = fontString(font, size);
    const lines = wrapWords(ctx, words, maxWidth);
    if (lines.length <= maxLines && lines.every((l) => l.length > 1 || ctx.measureText(l[0]).width <= maxWidth)) return { size, lines };
  }
  const size = sizes[sizes.length - 1];
  ctx.font = fontString(font, size);
  const lines = wrapWords(ctx, words, maxWidth);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = [...kept[maxLines - 1], "…"];
    return { size, lines: kept };
  }
  return { size, lines };
}

type Kinetic = {
  text: string;
  font: Font;
  sizes: number[];
  x: number;
  y: number;
  maxWidth: number;
  maxLines: number;
  lineHeight?: number;
  align?: "left" | "center";
  color: string;
  /** Local time and when each word lands. */
  t: number;
  startMs: number;
  stepMs: number;
  uppercase?: boolean;
  /** Karaoke: index of the current word, drawn as an ink-on-surface pill. */
  current?: number;
  pill?: { bg: string; fg: string };
  dimUpcoming?: boolean;
};

/** Words rise in one by one on the beat. Returns the block height. */
function kinetic(ctx: Ctx, k: Kinetic): number {
  const text = k.uppercase ? k.text.toLocaleUpperCase("ro-RO") : k.text;
  const { size, lines } = fit(ctx, text, k.font, k.sizes, k.maxWidth, k.maxLines);
  const lh = size * (k.lineHeight ?? 1.12);
  ctx.font = fontString(k.font, size);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  const space = ctx.measureText(" ").width;
  let index = 0;
  lines.forEach((line, row) => {
    const widths = line.map((w) => ctx.measureText(w).width);
    const lineWidth = widths.reduce((a, b) => a + b, 0) + space * (line.length - 1);
    let x = k.align === "center" ? k.x + (k.maxWidth - lineWidth) / 2 : k.x;
    const baseline = k.y + size * 0.9 + row * lh;
    line.forEach((word, i) => {
      const appear = k.startMs + index * k.stepMs;
      const a = easeOut((k.t - appear) / 260);
      if (a > 0) {
        const lift = (1 - a) * size * 0.45;
        if (k.current === index && k.pill) {
          ctx.globalAlpha = a;
          ctx.fillStyle = k.pill.bg;
          roundRect(ctx, x - size * 0.16, baseline - size * 0.86 + lift, widths[i] + size * 0.32, size * 1.12, size * 0.3);
          ctx.fill();
          ctx.fillStyle = k.pill.fg;
        } else {
          const upcoming = k.dimUpcoming && k.current !== undefined && index > k.current;
          ctx.globalAlpha = a * (upcoming ? 0.72 : 1);
          ctx.fillStyle = k.color;
        }
        ctx.fillText(word, x, baseline + lift);
      }
      x += widths[i] + space;
      index += 1;
    });
  });
  ctx.globalAlpha = 1;
  return lines.length * lh;
}

/** Static wrapped text. Returns the block height. */
function para(ctx: Ctx, text: string, font: Font, sizes: number[], x: number, y: number, maxWidth: number, maxLines: number, color: string, align: "left" | "center" = "left", lineHeight = 1.18): number {
  if (!text) return 0;
  const { size, lines } = fit(ctx, text, font, sizes, maxWidth, maxLines);
  ctx.font = fontString(font, size);
  ctx.fillStyle = color;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = align;
  const ax = align === "center" ? x + maxWidth / 2 : x;
  lines.forEach((line, row) => ctx.fillText(line.join(" "), ax, y + size * 0.9 + row * size * lineHeight));
  ctx.textAlign = "left";
  return lines.length * size * lineHeight;
}

function micro(ctx: Ctx, look: ClipLook, text: string, x: number, y: number, color: string, size = 30, align: "left" | "center" = "left", maxWidth = 900) {
  ctx.font = `600 ${size}px ${look.fonts.sans}`;
  ctx.fillStyle = color;
  ctx.textBaseline = "alphabetic";
  const upper = text.toLocaleUpperCase("ro-RO");
  // Letter-spacing +0.08em, by hand (canvas letterSpacing is not everywhere yet).
  const spacing = size * 0.08;
  let width = 0;
  for (const ch of upper) width += ctx.measureText(ch).width + spacing;
  let scale = 1;
  if (width > maxWidth) scale = maxWidth / width;
  let cx = align === "center" ? x - (width * scale) / 2 : x;
  ctx.save();
  ctx.translate(cx, y);
  ctx.scale(scale, 1);
  cx = 0;
  for (const ch of upper) {
    ctx.fillText(ch, cx, 0);
    cx += ctx.measureText(ch).width + spacing;
  }
  ctx.restore();
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

// --- backgrounds -----------------------------------------------------------------------------------

function grain(ctx: Ctx, look: ClipLook, x = 0, y = 0, w = CLIP_W, h = CLIP_H) {
  const pattern = ctx.createPattern(look.grain, "repeat");
  if (!pattern) return;
  ctx.save();
  ctx.globalCompositeOperation = "soft-light";
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = pattern;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

/** The `art` recipe: 160° gradient + one radial light shape + grain, with a slow beat pulse. */
function art(ctx: Ctx, look: ClipLook, t: number, pulse: number, a = look.palette.artA, b = look.palette.artB, glow = look.palette.glow) {
  // 160deg in CSS points the gradient slightly right of straight down.
  const angle = ((160 - 90) * Math.PI) / 180;
  const half = (Math.abs(CLIP_W * Math.cos(angle)) + Math.abs(CLIP_H * Math.sin(angle))) / 2;
  const cx = CLIP_W / 2;
  const cy = CLIP_H / 2;
  const lin = ctx.createLinearGradient(cx - Math.cos(angle) * half, cy - Math.sin(angle) * half, cx + Math.cos(angle) * half, cy + Math.sin(angle) * half);
  lin.addColorStop(0, a);
  lin.addColorStop(1, b);
  ctx.fillStyle = lin;
  ctx.fillRect(0, 0, CLIP_W, CLIP_H);

  const gx = CLIP_W * (0.72 + Math.sin(t / 2600) * 0.05);
  const gy = CLIP_H * (0.22 + Math.cos(t / 3300) * 0.03);
  const radius = CLIP_W * 0.62 * (1 + pulse * 0.06);
  ctx.save();
  ctx.translate(gx, gy);
  ctx.scale(1, (0.45 * CLIP_H) / (0.6 * CLIP_W));
  const rad = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  rad.addColorStop(0, glow);
  rad.addColorStop(0.7, withAlpha(glow, 0));
  ctx.fillStyle = rad;
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
  ctx.restore();
  grain(ctx, look);
}

/** Hex or rgb() colour with a new alpha (gradients need a transparent twin of the colour). */
function withAlpha(color: string, alpha: number): string {
  const c = color.trim();
  if (HEX.test(c)) {
    const n = parseInt(c.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }
  const m = /rgba?\(([^)]+)\)/.exec(c);
  if (m) {
    const [r, g, b] = m[1].split(",").map((p) => p.trim());
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return `rgba(0, 0, 0, ${alpha})`;
}

/** A panel behind text on art (`--art-chip`). */
function chipPanel(ctx: Ctx, look: ClipLook, x: number, y: number, w: number, h: number, r = 40) {
  ctx.fillStyle = look.palette.artChip;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
}

// --- marks -----------------------------------------------------------------------------------------

/** The MADE REAL stamp (DESIGN §8), on a surface disc when over art. `t` = ms since it landed. */
function stamp(ctx: Ctx, look: ClipLook, cx: number, cy: number, size: number, t: number, onArt: boolean) {
  if (t < 0) return;
  const a = clamp01(t / 420);
  const scale = 1.6 - 0.6 * easeBack(a);
  const rot = ((-14 + 8 * easeOut(a)) * Math.PI) / 180;
  const s = size / 120;
  ctx.save();
  ctx.translate(cx, cy);
  // Ripple once it lands.
  if (t > 420 && t < 800) {
    const r = clamp01((t - 420) / 380);
    ctx.globalAlpha = 0.35 * (1 - r);
    ctx.strokeStyle = look.palette.seal;
    ctx.lineWidth = 6 * s;
    ctx.beginPath();
    ctx.arc(0, 0, 60 * s * (1 + 0.6 * easeOut(r)), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = clamp01(a * 3);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  if (onArt) {
    ctx.fillStyle = look.palette.surface;
    ctx.beginPath();
    ctx.arc(0, 0, 60 * s + 8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = look.palette.seal;
  ctx.fillStyle = look.palette.seal;
  ctx.lineWidth = 4 * s;
  ctx.beginPath();
  ctx.arc(0, 0, 56 * s, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.5 * s;
  ctx.beginPath();
  ctx.arc(0, 0, 47 * s, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-30 * s, -1 * s);
  ctx.lineTo(30 * s, -1 * s);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.font = `400 ${19 * s}px ${look.fonts.poster}`;
  spacedCenter(ctx, "MADE", 0, -9 * s, 3 * s);
  ctx.font = `400 ${28 * s}px ${look.fonts.poster}`;
  spacedCenter(ctx, "REAL", 0, 28 * s, 2 * s);
  ctx.restore();
  ctx.textAlign = "left";
}

function spacedCenter(ctx: Ctx, text: string, x: number, y: number, spacing: number) {
  ctx.textAlign = "left";
  let width = 0;
  for (const ch of text) width += ctx.measureText(ch).width + spacing;
  width -= spacing;
  let cx = x - width / 2;
  for (const ch of text) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + spacing;
  }
}

/** The droplet glyph (lucide Droplet), stroked. */
function droplet(ctx: Ctx, x: number, y: number, size: number, color: string, fill = false) {
  const s = size / 24;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const p = new Path2D("M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z");
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  if (fill) ctx.fill(p);
  ctx.stroke(p);
  ctx.restore();
}

function qr(ctx: Ctx, look: ClipLook, x: number, y: number, size: number) {
  if (!look.qr) return;
  const { cells, count } = look.qr;
  const quiet = 3;
  const cell = size / (count + quiet * 2);
  ctx.fillStyle = look.palette.surface;
  roundRect(ctx, x, y, size, size, 28);
  ctx.fill();
  ctx.fillStyle = look.palette.ink;
  for (let r = 0; r < count; r += 1) {
    for (let c = 0; c < count; c += 1) {
      if (cells[r][c]) ctx.fillRect(Math.floor(x + (c + quiet) * cell), Math.floor(y + (r + quiet) * cell), Math.ceil(cell), Math.ceil(cell));
    }
  }
}

// --- chrome ----------------------------------------------------------------------------------------

function chrome(ctx: Ctx, plan: ClipPlan, look: ClipLook, t: number, onPaper: boolean) {
  const fg = onPaper ? look.palette.ink : look.palette.cream;
  // Story-style progress segments, one per scene.
  const gap = 12;
  const x0 = 60;
  const width = CLIP_W - 120;
  const segment = (width - gap * (plan.scenes.length - 1)) / plan.scenes.length;
  plan.scenes.forEach((scene, i) => {
    const x = x0 + i * (segment + gap);
    const p = clamp01((t - scene.startMs) / scene.durationMs);
    ctx.fillStyle = withAlpha(onPaper ? look.palette.ink : look.palette.cream, 0.3);
    roundRect(ctx, x, 56, segment, 8, 4);
    ctx.fill();
    if (p > 0) {
      ctx.fillStyle = fg;
      roundRect(ctx, x, 56, Math.max(8, segment * p), 8, 4);
      ctx.fill();
    }
  });
  // Wordmark.
  droplet(ctx, 60, 104, 44, fg, true);
  ctx.font = `600 46px ${look.fonts.serif}`;
  ctx.fillStyle = fg;
  ctx.textBaseline = "alphabetic";
  ctx.fillText("Drops", 114, 142);
  // Honesty badge: seeded Drops are demo data, the Room Drop is real people.
  const badge = plan.demoConcept ? "Demo concept" : plan.isLiveReal ? "Live · real people" : "Demo data";
  ctx.font = `600 30px ${look.fonts.sans}`;
  const bw = ctx.measureText(badge).width + 48 + (plan.isLiveReal ? 26 : 0);
  const bx = CLIP_W - 60 - bw;
  ctx.fillStyle = onPaper ? look.palette.sunken : look.palette.artChip;
  roundRect(ctx, bx, 98, bw, 56, 28);
  ctx.fill();
  let tx = bx + 24;
  if (plan.isLiveReal) {
    ctx.fillStyle = look.palette.seal;
    ctx.beginPath();
    ctx.arc(tx + 8, 126, 8, 0, Math.PI * 2);
    ctx.fill();
    tx += 26;
  }
  ctx.fillStyle = onPaper ? look.palette.ink2 : look.palette.cream;
  ctx.fillText(badge, tx, 137);
}

// --- scenes ----------------------------------------------------------------------------------------

type SceneArgs = { ctx: Ctx; plan: ClipPlan; look: ClipLook; scene: PlannedScene; t: number; p: number; step: number };

function titleScene({ ctx, plan, look, scene, t, step }: SceneArgs) {
  const { palette, fonts } = look;
  // Decoration: the type's verb as a poster word (repeated as real text in the panel label).
  const verb = (plan.dropType === "line" ? "Write it" : plan.dropType === "song_title" ? "Name it" : plan.dropType === "lineup" ? "Book it" : plan.dropType === "choice" ? "Call it" : "Make it").toUpperCase();
  ctx.save();
  ctx.translate(80, 560);
  ctx.rotate((-4 * Math.PI) / 180);
  ctx.globalAlpha = 0.22 * easeOut(t / 500);
  ctx.font = `400 260px ${fonts.poster}`;
  ctx.fillStyle = palette.cream;
  ctx.fillText(verb, 0, 0);
  ctx.restore();

  const x = 70;
  const w = CLIP_W - 140;
  const y = 700;
  ctx.font = `600 96px ${fonts.serif}`;
  const { size, lines } = fit(ctx, scene.text ?? plan.dropTitle, { family: fonts.serif, weight: 600 }, [104, 92, 80, 68, 58], w - 100, 5);
  const h = 150 + lines.length * size * 1.1 + 60;
  ctx.globalAlpha = easeOut(t / 300);
  chipPanel(ctx, look, x, y, w, h);
  ctx.globalAlpha = 1;
  micro(ctx, look, scene.label ?? `${plan.ownerName} asks`, x + 50, y + 90, withAlpha(palette.cream, 0.85), 32, "left", w - 100);
  kinetic(ctx, { text: scene.text ?? plan.dropTitle, font: { family: fonts.serif, weight: 600 }, sizes: [size], x: x + 50, y: y + 130, maxWidth: w - 100, maxLines: 5, lineHeight: 1.1, color: palette.cream, t, startMs: 180, stepMs: step });
  if (scene.lines?.[0]) para(ctx, scene.lines[0], { family: fonts.sans, weight: 500 }, [36, 32], x + 10, y + h + 40, w - 20, 3, withAlpha(palette.cream, 0.9));
}

function entryScene(args: SceneArgs) {
  const { plan } = args;
  if (plan.dropType === "line") return lineEntry(args);
  if (plan.dropType === "song_title") return songEntry(args);
  if (plan.dropType === "lineup") return posterEntry(args, str(plan.payload.artist) || args.scene.text || "", str((plan.payload.poster as Record<string, unknown> | undefined)?.headline), str(plan.payload.reason));
  return posterEntry(args, args.scene.text || str(plan.payload.option) || str(plan.payload.option_label), "", str(plan.payload.why) || (args.scene.lines ?? [])[0] || "");
}

/** Karaoke: the lines around the gap, and the fan's line lit word by word on the beat. */
function lineEntry({ ctx, plan, look, scene, t, step }: SceneArgs) {
  const { palette, fonts } = look;
  const config = plan.config;
  const before = strList(config.lines_before).slice(-2);
  const after = strList(config.lines_after).slice(0, 1);
  const text = str(plan.payload.line) || scene.text || "";
  const x = 70;
  const w = CLIP_W - 140;
  const inner = w - 100;

  ctx.font = `600 80px ${fonts.serif}`;
  const main = fit(ctx, text, { family: fonts.serif, weight: 600 }, [88, 78, 68, 60, 52], inner, 4);
  const ctxLine = (line: string) => fit(ctx, line, { family: fonts.serif, weight: 500, style: "italic" }, [46, 40], inner, 2);
  const beforeFits = before.map(ctxLine);
  const afterFits = after.map(ctxLine);
  const ctxHeight = (fits: { size: number; lines: string[][] }[]) => fits.reduce((sum, f) => sum + f.lines.length * f.size * 1.2 + 18, 0);
  const h = 130 + ctxHeight(beforeFits) + 40 + main.lines.length * main.size * 1.2 + 50 + ctxHeight(afterFits) + 90;
  const y = Math.max(300, Math.min(560, 1060 - h / 2));

  chipPanel(ctx, look, x, y, w, h);
  micro(ctx, look, `${scene.label ?? "Fan line"} · @${plan.authorHandle}`, x + 50, y + 80, withAlpha(palette.cream, 0.85), 30, "left", inner);
  let cy = y + 120;
  before.forEach((line, i) => {
    cy += para(ctx, line, { family: fonts.serif, weight: 500, style: "italic" }, [beforeFits[i].size], x + 50, cy, inner, 2, withAlpha(palette.cream, 0.62), "left", 1.2) + 18;
  });
  cy += 30;
  const words = text.split(/\s+/).filter(Boolean).length;
  const singStart = 420;
  const current = Math.min(Math.floor((t - singStart) / step), words - 1);
  kinetic(ctx, {
    text, font: { family: fonts.serif, weight: 600 }, sizes: [main.size], x: x + 50, y: cy, maxWidth: inner, maxLines: 4, lineHeight: 1.2,
    color: palette.cream, t, startMs: 0, stepMs: 40, current: t >= singStart ? current : -1, pill: { bg: palette.surface, fg: palette.ink }, dimUpcoming: true,
  });
  cy += main.lines.length * main.size * 1.2 + 26;
  // Beat dots, filling left to right.
  const dots = Math.min(words, 16);
  for (let i = 0; i < dots; i += 1) {
    ctx.fillStyle = withAlpha(palette.cream, i <= current ? 1 : 0.3);
    ctx.beginPath();
    ctx.arc(x + 62 + i * 34, cy, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  cy += 40;
  after.forEach((line, i) => {
    cy += para(ctx, line, { family: fonts.serif, weight: 500, style: "italic" }, [afterFits[i].size], x + 50, cy, inner, 2, withAlpha(palette.cream, 0.62), "left", 1.2) + 18;
  });
  const meta = [str(config.artist), str(config.song), str(config.section)].filter(Boolean).join(" · ");
  if (meta) para(ctx, meta, { family: fonts.sans, weight: 600 }, [34, 30], x + 10, y + h + 34, w - 20, 2, palette.cream);
}

/** Now-playing card: generated cover art from the entry's params, then the title. */
function songEntry({ ctx, plan, look, scene, t, p, step }: SceneArgs) {
  const { palette, fonts } = look;
  const cover = (plan.payload.cover ?? {}) as Record<string, unknown>;
  const colors = strList(cover.palette).filter((c) => HEX.test(c));
  const [c0, c1, c2] = [colors[0] ?? palette.artA, colors[1] ?? palette.artB, colors[2] ?? palette.glow];
  const title = str(plan.payload.title) || scene.text || "";
  const size = 800;
  const x = (CLIP_W - size) / 2;
  const y = 300;
  const enter = easeOut(t / 420);

  ctx.save();
  ctx.globalAlpha = enter;
  ctx.translate(CLIP_W / 2, y + size / 2);
  ctx.rotate(((-2 + (1 - enter) * -4) * Math.PI) / 180);
  ctx.scale(0.94 + 0.06 * enter, 0.94 + 0.06 * enter);
  ctx.translate(-CLIP_W / 2, -(y + size / 2));
  ctx.shadowColor = "rgba(20, 16, 12, 0.45)";
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 30;
  roundRect(ctx, x, y, size, size, 36);
  ctx.fillStyle = c0;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.save();
  roundRect(ctx, x, y, size, size, 36);
  ctx.clip();
  const lin = ctx.createLinearGradient(x, y, x + size, y + size);
  lin.addColorStop(0, c0);
  lin.addColorStop(1, c1);
  ctx.fillStyle = lin;
  ctx.fillRect(x, y, size, size);
  const rad = ctx.createRadialGradient(x + size * 0.7, y + size * 0.3, 0, x + size * 0.7, y + size * 0.3, size * 0.55);
  rad.addColorStop(0, c2);
  rad.addColorStop(1, withAlpha(c2, 0));
  ctx.fillStyle = rad;
  ctx.fillRect(x, y, size, size);
  // Motif: a line through a ring, turning slowly with the music.
  ctx.strokeStyle = withAlpha(palette.cream, 0.85);
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(x + size * 0.7, y + size * 0.3, size * 0.18 + Math.sin(t / 400) * 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 20, y + size * 0.52);
  ctx.lineTo(x + size + 20, y + size * 0.44);
  ctx.stroke();
  grain(ctx, look, x, y, size, size);
  const scrim = ctx.createLinearGradient(0, y + size * 0.45, 0, y + size);
  scrim.addColorStop(0, "rgba(20, 16, 12, 0)");
  scrim.addColorStop(0.55, "rgba(20, 16, 12, 0.78)");
  scrim.addColorStop(1, "rgba(20, 16, 12, 0.86)");
  ctx.fillStyle = scrim;
  ctx.fillRect(x, y + size * 0.45, size, size * 0.55);
  para(ctx, title, { family: fonts.serif, weight: 500, style: "italic" }, [76, 64, 54, 46], x + 48, y + size - 230, size - 96, 3, palette.cream, "left", 1.1);
  ctx.restore();
  ctx.restore();

  // Now playing.
  const py = y + size + 70;
  const w = CLIP_W - 140;
  chipPanel(ctx, look, 70, py, w, 330);
  micro(ctx, look, `${scene.label ?? "Fan title"} · @${plan.authorHandle}`, 120, py + 70, withAlpha(palette.cream, 0.85), 28, "left", w - 100);
  kinetic(ctx, { text: title, font: { family: fonts.serif, weight: 600 }, sizes: [64, 56, 48, 42], x: 120, y: py + 92, maxWidth: w - 100, maxLines: 2, color: palette.cream, t, startMs: 200, stepMs: step });
  const artist = str(plan.config.artist) || plan.ownerName;
  ctx.font = `500 34px ${fonts.sans}`;
  ctx.fillStyle = withAlpha(palette.cream, 0.85);
  ctx.fillText(artist, 120, py + 250);
  ctx.fillStyle = withAlpha(palette.cream, 0.3);
  roundRect(ctx, 120, py + 280, w - 100, 8, 4);
  ctx.fill();
  ctx.fillStyle = palette.cream;
  roundRect(ctx, 120, py + 280, Math.max(8, (w - 100) * p), 8, 4);
  ctx.fill();
}

/** Poster: the pick in big poster words (decoration), then the same words as real text on a panel. */
function posterEntry({ ctx, plan, look, scene, t, step }: SceneArgs, main: string, headline: string, why: string) {
  const { palette, fonts } = look;
  const text = main || scene.text || "";
  const poster = headline || text;
  const useSerif = DIACRITICS.test(poster);
  ctx.save();
  ctx.globalAlpha = 0.95;
  kinetic(ctx, {
    text: poster, font: useSerif ? { family: fonts.serif, weight: 600 } : { family: fonts.poster, weight: 400 },
    sizes: useSerif ? [120, 104, 92, 80] : [190, 160, 136, 116, 100], x: 70, y: 250, maxWidth: CLIP_W - 140, maxLines: 4, lineHeight: useSerif ? 1.02 : 0.95,
    color: palette.cream, t, startMs: 0, stepMs: step, uppercase: true,
  });
  ctx.restore();
  const x = 70;
  const w = CLIP_W - 140;
  ctx.font = `600 64px ${fonts.serif}`;
  const mainFit = fit(ctx, text, { family: fonts.serif, weight: 600 }, [68, 60, 52, 46], w - 100, 3);
  ctx.font = `italic 500 40px ${fonts.serif}`;
  const whyFit = why ? fit(ctx, `“${why}”`, { family: fonts.serif, weight: 500, style: "italic" }, [40, 36, 32], w - 100, 4) : null;
  const h = 120 + mainFit.lines.length * mainFit.size * 1.15 + (whyFit ? 30 + whyFit.lines.length * whyFit.size * 1.25 : 0) + 60;
  const y = Math.min(1500 - h, 1080);
  const a = easeOut((t - 300) / 320);
  ctx.globalAlpha = a;
  chipPanel(ctx, look, x, y + (1 - a) * 30, w, h);
  const subject = str(plan.config.subject) || str(plan.config.slot) || str(plan.config.moment);
  micro(ctx, look, `${scene.label ?? "Fan pick"}${subject ? ` for ${subject}` : ""} · @${plan.authorHandle}`, x + 50, y + 80 + (1 - a) * 30, withAlpha(palette.cream, 0.85), 28, "left", w - 100);
  let cy = y + 110 + (1 - a) * 30;
  cy += para(ctx, text, { family: fonts.serif, weight: 600 }, [mainFit.size], x + 50, cy, w - 100, 3, palette.cream, "left", 1.15);
  if (whyFit) para(ctx, `“${why}”`, { family: fonts.serif, weight: 500, style: "italic" }, [whyFit.size], x + 50, cy + 30, w - 100, 4, withAlpha(palette.cream, 0.9), "left", 1.25);
  ctx.globalAlpha = 1;
}

function creditsScene({ ctx, plan, look, scene, t, step }: SceneArgs) {
  const { palette, fonts } = look;
  const lines = scene.lines ?? [];
  const x = 70;
  const w = CLIP_W - 140;
  const rowH = 118;
  const h = 170 + lines.length * rowH + 40;
  const y = Math.max(330, 1000 - h / 2);
  const stamped = plan.madeReal && plan.kind === "winner_clip";
  chipPanel(ctx, look, x, y, w, h);
  micro(ctx, look, scene.label ?? "Made by the fans", x + 50, y + 84, withAlpha(palette.cream, 0.85), 32, "left", stamped ? w - 360 : w - 100);
  const lineStep = Math.max(step, 420);
  lines.forEach((line, i) => {
    const appear = 260 + i * lineStep;
    const a = easeOut((t - appear) / 300);
    if (a <= 0) return;
    const rowY = y + 150 + i * rowH + (1 - a) * 30;
    ctx.globalAlpha = a;
    const at = line.indexOf("@");
    const isStat = at === -1;
    if (isStat) {
      para(ctx, line, { family: fonts.sans, weight: 600 }, [42, 38, 34], x + 50, rowY + 10, w - 100, 2, palette.cream);
    } else {
      const prefix = line.slice(0, at).trim();
      const handle = line.slice(at).trim();
      ctx.font = `500 36px ${fonts.sans}`;
      ctx.fillStyle = withAlpha(palette.cream, 0.8);
      ctx.fillText(prefix, x + 50, rowY + 34);
      para(ctx, handle, { family: fonts.serif, weight: 600 }, [62, 54, 46, 40], x + 50, rowY + 36, w - 100, 1, palette.cream);
    }
    ctx.globalAlpha = 1;
  });
  if (stamped) stamp(ctx, look, x + w - 150, y + 20, 280, t - 300, true);
}

function statScene({ ctx, look, scene, t, step }: SceneArgs) {
  const { palette, fonts } = look;
  const x = 70;
  const w = CLIP_W - 140;
  chipPanel(ctx, look, x, 560, w, 760);
  micro(ctx, look, scene.label ?? "", x + 50, 660, withAlpha(palette.cream, 0.85), 34, "left", w - 100);
  const h = kinetic(ctx, { text: scene.text ?? "", font: { family: fonts.serif, weight: 600 }, sizes: [120, 100, 84, 70, 60], x: x + 50, y: 700, maxWidth: w - 100, maxLines: 4, color: palette.cream, t, startMs: 200, stepMs: step });
  (scene.lines ?? []).slice(0, 3).forEach((line, i) => para(ctx, line, { family: fonts.sans, weight: 500 }, [38, 34], x + 50, 760 + h + i * 56, w - 100, 1, withAlpha(palette.cream, 0.9)));
}

/** The Drops end card: paper and ink, the call to action, the link and its QR. */
function endCard({ ctx, plan, look, scene, t }: SceneArgs) {
  const { palette, fonts } = look;
  const a = easeOut(t / 360);
  ctx.globalAlpha = a;
  ctx.fillStyle = palette.paper;
  ctx.fillRect(0, 0, CLIP_W, CLIP_H);
  ctx.globalAlpha = 1;
  if (a < 0.5) return;
  const rise = (d: number) => (1 - easeOut((t - d) / 320)) * 40;
  const fade = (d: number) => easeOut((t - d) / 320);

  ctx.globalAlpha = fade(120);
  droplet(ctx, CLIP_W / 2 - 170, 300 + rise(120), 84, palette.ink, true);
  ctx.font = `600 120px ${fonts.serif}`;
  ctx.fillStyle = palette.ink;
  ctx.fillText("Drops", CLIP_W / 2 - 70, 384 + rise(120));

  ctx.globalAlpha = fade(260);
  const cta = scene.text ?? "Vote for mine";
  const ctaH = para(ctx, cta, { family: fonts.serif, weight: 600 }, [112, 96, 84], 90, 520 + rise(260), CLIP_W - 180, 2, palette.ink, "center", 1.05);
  ctx.globalAlpha = fade(380);
  const sub = scene.lines?.[0] ?? plan.dropTitle;
  const subH = para(ctx, sub, { family: fonts.serif, weight: 500, style: "italic" }, [52, 46, 40], 110, 560 + ctaH + rise(380), CLIP_W - 220, 3, palette.ink2, "center", 1.2);

  // Link pill.
  const linkY = 640 + ctaH + subH;
  ctx.globalAlpha = fade(500);
  ctx.font = `600 40px ${fonts.sans}`;
  let linkSize = 40;
  while (ctx.measureText(plan.link).width > CLIP_W - 280 && linkSize > 26) {
    linkSize -= 2;
    ctx.font = `600 ${linkSize}px ${fonts.sans}`;
  }
  const lw = ctx.measureText(plan.link).width + 80;
  ctx.fillStyle = palette.surface;
  roundRect(ctx, (CLIP_W - lw) / 2, linkY + rise(500), lw, 96, 48);
  ctx.fill();
  ctx.strokeStyle = palette.line;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = palette.ink;
  ctx.textAlign = "center";
  ctx.fillText(plan.link, CLIP_W / 2, linkY + 62 + rise(500));
  ctx.textAlign = "left";

  ctx.globalAlpha = fade(640);
  const qrSize = 330;
  const qrY = Math.min(linkY + 150, 1470 - qrSize);
  ctx.save();
  ctx.shadowColor = "rgba(64, 44, 20, 0.12)";
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 18;
  qr(ctx, look, (CLIP_W - qrSize) / 2, qrY + rise(640), qrSize);
  ctx.restore();
  ctx.font = `500 32px ${fonts.sans}`;
  ctx.fillStyle = palette.ink2;
  ctx.textAlign = "center";
  ctx.fillText(plan.kind === "entry_clip" ? `Scan to vote for @${plan.authorHandle}` : "Scan to make the next one", CLIP_W / 2, qrY + qrSize + 64 + rise(640));
  ctx.textAlign = "left";
  ctx.globalAlpha = 1;
  if (plan.madeReal && plan.kind === "winner_clip") stamp(ctx, look, CLIP_W - 190, 500, 200, t - 700, false);
}

// --- frame -----------------------------------------------------------------------------------------

export function sceneAt(plan: ClipPlan, t: number): { scene: PlannedScene; index: number } {
  for (let i = plan.scenes.length - 1; i >= 0; i -= 1) if (t >= plan.scenes[i].startMs) return { scene: plan.scenes[i], index: i };
  return { scene: plan.scenes[0], index: 0 };
}

export function drawFrame(ctx: Ctx, plan: ClipPlan, look: ClipLook, tRaw: number) {
  const t = Math.min(Math.max(tRaw, 0), plan.totalMs - 1);
  const { scene, index } = sceneAt(plan, t);
  const local = t - scene.startMs;
  const p = clamp01(local / scene.durationMs);
  const beatPhase = (t % plan.beatMs) / plan.beatMs;
  const pulse = Math.exp(-beatPhase * 5);
  const step = Math.min(Math.max(plan.beatMs / 2, 110), 260);

  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  art(ctx, look, t, pulse);

  const args: SceneArgs = { ctx, plan, look, scene, t: local, p, step };
  const isEnd = scene.kind === "cta" && index === plan.scenes.length - 1;
  // Cross-fade out of a scene into the next (never on the last).
  const exit = index < plan.scenes.length - 1 ? clamp01((scene.durationMs - local) / 180) : 1;
  ctx.globalAlpha = 1;
  ctx.save();
  if (!isEnd) {
    // Beat punch: the content kicks on every beat, harder on the bar's downbeat.
    const downbeat = Math.floor(t / plan.beatMs) % 4 === 0;
    const punch = 1 + pulse * (downbeat ? 0.022 : 0.01);
    // A cut lands with a quick zoom-in from 1.06.
    const cutIn = index > 0 ? 1 + 0.06 * (1 - easeOut(local / 260)) : 1;
    const zoom = punch * cutIn;
    ctx.translate(CLIP_W / 2, CLIP_H / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-CLIP_W / 2, -CLIP_H / 2);
  }
  if (exit < 1 && !isEnd) {
    ctx.globalAlpha = exit;
    ctx.translate(0, (1 - exit) * -24);
  }
  if (scene.kind === "title") titleScene(args);
  else if (scene.kind === "entry") entryScene(args);
  else if (scene.kind === "credits") creditsScene(args);
  else if (scene.kind === "stat") statScene(args);
  else if (isEnd) endCard(args);
  else statScene({ ...args, scene: { ...scene, label: scene.label ?? "", text: scene.text ?? "" } });
  ctx.restore();
  // Flash on the cut, on the beat.
  if (index > 0 && local < 120) {
    ctx.globalAlpha = 0.32 * (1 - local / 120);
    ctx.fillStyle = look.palette.cream;
    ctx.fillRect(0, 0, CLIP_W, CLIP_H);
  }
  ctx.globalAlpha = 1;
  chrome(ctx, plan, look, t, isEnd && local > 180);
  ctx.restore();
}

/** The "I helped make this" card (a still): art, the winning words, the stamp, "we did that". */
export function drawCardFrame(ctx: Ctx, plan: ClipPlan, look: ClipLook, extras: { viewerHandle: string | null; participants: number; madeRealText: string | null; winnerText: string }) {
  const { palette, fonts } = look;
  ctx.save();
  art(ctx, look, 1800, 0);
  // Poster decoration, repeated as real text below.
  ctx.save();
  ctx.translate(60, 420);
  ctx.rotate((-5 * Math.PI) / 180);
  ctx.globalAlpha = 0.2;
  ctx.font = `400 230px ${fonts.poster}`;
  ctx.fillStyle = palette.cream;
  ctx.fillText("WE DID", 0, 0);
  ctx.fillText("THAT", 0, 220);
  ctx.restore();

  const x = 70;
  const w = CLIP_W - 140;
  const inner = w - 100;
  ctx.font = `600 80px ${fonts.serif}`;
  const head = fit(ctx, "I helped make this", { family: fonts.serif, weight: 600 }, [96, 84], inner - 220, 2);
  const win = fit(ctx, extras.winnerText, { family: fonts.serif, weight: 600 }, [76, 66, 58, 50, 44], inner, 4);
  const real = extras.madeRealText ? fit(ctx, extras.madeRealText, { family: fonts.sans, weight: 500 }, [38, 34], inner, 3) : null;
  const h = 90 + head.lines.length * head.size * 1.08 + 60 + 40 + win.lines.length * win.size * 1.15 + 30 + 50 + (real ? 30 + real.lines.length * real.size * 1.25 : 0) + 160 + 60;
  const y = Math.max(240, 1000 - h / 2);
  chipPanel(ctx, look, x, y, w, h);
  let cy = y + 70;
  cy += para(ctx, "I helped make this", { family: fonts.serif, weight: 600 }, [head.size], x + 50, cy, inner - 220, 2, palette.cream, "left", 1.08) + 50;
  micro(ctx, look, plan.dropTitle, x + 50, cy + 10, withAlpha(palette.cream, 0.85), 28, "left", inner);
  cy += 40;
  cy += para(ctx, extras.winnerText, { family: fonts.serif, weight: 600 }, [win.size], x + 50, cy, inner, 4, palette.cream, "left", 1.15) + 10;
  ctx.font = `500 34px ${fonts.sans}`;
  ctx.fillStyle = withAlpha(palette.cream, 0.85);
  if (plan.authorHandle) ctx.fillText(`by @${plan.authorHandle}`, x + 50, cy + 34);
  cy += 50;
  if (real && extras.madeRealText) cy += 30 + para(ctx, extras.madeRealText, { family: fonts.sans, weight: 500 }, [real.size], x + 50, cy + 10, inner, 3, palette.cream, "left", 1.25);
  ctx.font = `700 120px ${fonts.hand}`;
  ctx.fillStyle = palette.cream;
  ctx.fillText("we did that", x + 50, cy + 130);
  const others = Math.max(extras.participants - 1, 0);
  const you = extras.viewerHandle ? `@${extras.viewerHandle}` : "you";
  ctx.font = `600 38px ${fonts.sans}`;
  ctx.fillText(others > 0 ? `${you} + ${others.toLocaleString("en-US")} ${others === 1 ? "person" : "people"}` : you, x + 50, cy + 190);
  if (plan.madeReal) stamp(ctx, look, x + w - 150, y + 120, 260, 2000, true);

  // Link and QR on a paper strip.
  const sy = Math.min(y + h + 50, 1470);
  ctx.fillStyle = palette.paper;
  roundRect(ctx, x, sy, w, 230, 40);
  ctx.fill();
  qr(ctx, look, x + 20, sy + 15, 200);
  droplet(ctx, x + 250, sy + 48, 40, palette.ink, true);
  ctx.font = `600 44px ${fonts.serif}`;
  ctx.fillStyle = palette.ink;
  ctx.fillText("Drops", x + 300, sy + 82);
  ctx.font = `600 32px ${fonts.sans}`;
  let size = 32;
  while (ctx.measureText(plan.link).width > w - 300 && size > 22) {
    size -= 2;
    ctx.font = `600 ${size}px ${fonts.sans}`;
  }
  ctx.fillText(plan.link, x + 250, sy + 150);
  ctx.font = `500 28px ${fonts.sans}`;
  ctx.fillStyle = palette.ink2;
  ctx.fillText("Fans make it. Everyone votes. It becomes real.", x + 250, sy + 196);
  chrome(ctx, { ...plan, scenes: [] }, look, 0, false);
  ctx.restore();
}

export type { ClipPalette };
