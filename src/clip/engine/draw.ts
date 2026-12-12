/**
 * Draws one frame of a clip at time t (ms) onto a 1080×1920 canvas, in the Night look
 * (DESIGN.md): saturated grain art, Big Shoulders 900 caps that slam in on the beat, black
 * poster bands behind words, Volt only for the action, the live word and the made-real stamp.
 * Pure function of (plan, look, t): playback, the MP4 export and the recorder all call it, so
 * the file is exactly what plays. Words stay inside the 9:16 safe zone (clear of the
 * TikTok/Instagram top bar, bottom caption and right rail).
 */
import type { ClipLook } from "@/clip/engine/look";
import type { ClipPlan, PlannedScene } from "@/clip/engine/plan";

export const CLIP_W = 1080;
export const CLIP_H = 1920;

type Ctx = CanvasRenderingContext2D;

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 3;
/** ease-stamp: one overshoot, then settle. */
const easeBack = (x: number) => {
  const c1 = 1.7;
  const c3 = c1 + 1;
  const v = clamp01(x);
  return 1 + c3 * (v - 1) ** 3 + c1 * (v - 1) ** 2;
};
const HEX = /^#[0-9a-f]{6}$/i;

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}
function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.trim() !== "") : [];
}
const upper = (text: string) => text.toLocaleUpperCase("ro-RO");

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

// --- text layout -----------------------------------------------------------------------------------

type Font = { family: string; weight: number };
const font = (f: Font, size: number) => `${f.weight} ${size}px ${f.family}`;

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

type Fit = { size: number; lines: string[][] };

/**
 * Largest size from `sizes` that fits `maxLines`. Display sizes keep stepping down past the
 * smallest before a word is ever cut; only then the last line ends in an ellipsis.
 */
function fit(ctx: Ctx, text: string, f: Font, sizes: number[], maxWidth: number, maxLines: number): Fit {
  const words = text.split(/\s+/).filter(Boolean);
  const smallest = sizes[sizes.length - 1];
  // Display type steps further down (never below ~44 px on the 1080 canvas); body text keeps its floor.
  const steps = [...sizes, ...(smallest >= 64 ? [0.88, 0.77, 0.66].map((k) => Math.round(smallest * k)) : [])];
  for (const size of steps) {
    ctx.font = font(f, size);
    const lines = wrapWords(ctx, words, maxWidth);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l.join(" ")).width <= maxWidth)) return { size, lines };
  }
  const size = steps[steps.length - 1];
  ctx.font = font(f, size);
  const lines = wrapWords(ctx, words, maxWidth);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = [...kept[maxLines - 1], "…"];
    return { size, lines: kept };
  }
  return { size, lines };
}

type WordStyle = (index: number) => { color: string; alpha: number };

/**
 * Draws pre-fitted lines word by word. Each word slams in at startMs + i·stepMs (scale 1.35 →
 * 1, fast fade), so a title lands on the beat. Returns the block height.
 */
function slamLines(ctx: Ctx, laid: Fit, f: Font, o: { x: number; y: number; maxWidth: number; lineHeight: number; align?: "left" | "center"; t: number; startMs: number; stepMs: number; style: WordStyle; band?: string; bandPad?: number }): number {
  const { size, lines } = laid;
  const lh = size * o.lineHeight;
  ctx.font = font(f, size);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  const space = ctx.measureText(" ").width;
  const base = ctx.globalAlpha;
  let index = 0;
  lines.forEach((line, row) => {
    const widths = line.map((w) => ctx.measureText(w).width);
    const lineWidth = widths.reduce((a, b) => a + b, 0) + space * (line.length - 1);
    let x = o.align === "center" ? o.x + (o.maxWidth - lineWidth) / 2 : o.x;
    const top = o.y + row * lh;
    const baseline = top + size * 0.86;
    if (o.band) {
      // A black poster band behind each line (text never sits bare on art).
      const firstAppear = o.startMs + index * o.stepMs;
      const a = easeOut((o.t - firstAppear) / 160);
      if (a > 0) {
        const pad = o.bandPad ?? size * 0.16;
        ctx.globalAlpha = base;
        ctx.fillStyle = o.band;
        ctx.fillRect(x - pad, top - pad * 0.5, (lineWidth + pad * 2) * a, size * 1.0 + pad);
      }
    }
    line.forEach((word, i) => {
      const appear = o.startMs + index * o.stepMs;
      const local = o.t - appear;
      if (local >= 0) {
        const s = 1 + 0.35 * (1 - easeBack(local / 220));
        const { color, alpha } = o.style(index);
        ctx.globalAlpha = base * alpha * clamp01(local / 90);
        ctx.fillStyle = color;
        const cx = x + widths[i] / 2;
        const cy = baseline - size * 0.36;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(s, s);
        ctx.fillText(word, -widths[i] / 2, size * 0.36);
        ctx.restore();
      }
      x += widths[i] + space;
      index += 1;
    });
  });
  ctx.globalAlpha = base;
  return lines.length * lh;
}

/** Static wrapped text. Returns the block height. */
function para(ctx: Ctx, laid: Fit, f: Font, x: number, y: number, maxWidth: number, color: string, align: "left" | "center" = "left", lineHeight = 1.2): number {
  const { size, lines } = laid;
  ctx.font = font(f, size);
  ctx.fillStyle = color;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = align;
  const ax = align === "center" ? x + maxWidth / 2 : x;
  lines.forEach((line, row) => ctx.fillText(line.join(" "), ax, y + size * 0.88 + row * size * lineHeight));
  ctx.textAlign = "left";
  return lines.length * size * lineHeight;
}

/** Micro caps label (+0.09em, by hand: canvas letterSpacing is not everywhere yet). */
function micro(ctx: Ctx, look: ClipLook, text: string, x: number, y: number, color: string, size = 30, align: "left" | "center" | "right" = "left", maxWidth = 900): number {
  ctx.font = `700 ${size}px ${look.fonts.sans}`;
  ctx.fillStyle = color;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  const caps = upper(text);
  const spacing = size * 0.09;
  let width = -spacing;
  for (const ch of caps) width += ctx.measureText(ch).width + spacing;
  const scale = width > maxWidth ? maxWidth / width : 1;
  const start = align === "center" ? x - (width * scale) / 2 : align === "right" ? x - width * scale : x;
  ctx.save();
  ctx.translate(start, y);
  ctx.scale(scale, 1);
  let cx = 0;
  for (const ch of caps) {
    ctx.fillText(ch, cx, 0);
    cx += ctx.measureText(ch).width + spacing;
  }
  ctx.restore();
  return width * scale;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** A chip on art (Night `glass` without the blur canvas cannot do cheaply): fill + line-2 ring. */
function chip(ctx: Ctx, x: number, y: number, w: number, h: number, fill: string) {
  ctx.fillStyle = fill;
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.2)";
  ctx.lineWidth = 2;
  ctx.stroke();
}

// --- backgrounds -----------------------------------------------------------------------------------

function grain(ctx: Ctx, look: ClipLook, x = 0, y = 0, w = CLIP_W, h = CLIP_H) {
  const pattern = ctx.createPattern(look.grain, "repeat");
  if (!pattern) return;
  ctx.save();
  ctx.globalCompositeOperation = "overlay";
  ctx.globalAlpha = 0.4;
  ctx.fillStyle = pattern;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

/** The `art` recipe: 160° gradient + one radial light shape + grain, the glow breathing on the beat. */
function art(ctx: Ctx, look: ClipLook, t: number, pulse: number) {
  const { artA, artB, glow } = look.palette;
  const angle = ((160 - 90) * Math.PI) / 180;
  const half = (Math.abs(CLIP_W * Math.cos(angle)) + Math.abs(CLIP_H * Math.sin(angle))) / 2;
  const cx = CLIP_W / 2;
  const cy = CLIP_H / 2;
  const lin = ctx.createLinearGradient(cx - Math.cos(angle) * half, cy - Math.sin(angle) * half, cx + Math.cos(angle) * half, cy + Math.sin(angle) * half);
  lin.addColorStop(0, artA);
  lin.addColorStop(1, artB);
  ctx.fillStyle = lin;
  ctx.fillRect(0, 0, CLIP_W, CLIP_H);

  const gx = CLIP_W * (0.72 + Math.sin(t / 2600) * 0.08);
  const gy = CLIP_H * (0.24 + Math.cos(t / 3300) * 0.05);
  const radius = CLIP_W * 0.7 * (1 + pulse * 0.08);
  ctx.save();
  ctx.translate(gx, gy);
  ctx.scale(1, 1.25);
  const rad = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  rad.addColorStop(0, withAlpha(glow, 0.95));
  rad.addColorStop(0.7, withAlpha(glow, 0));
  ctx.fillStyle = rad;
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
  ctx.restore();
  // Night: the room is dark at the edges.
  const vignette = ctx.createLinearGradient(0, 0, 0, CLIP_H);
  vignette.addColorStop(0, "rgba(5, 5, 7, 0.45)");
  vignette.addColorStop(0.22, "rgba(5, 5, 7, 0)");
  vignette.addColorStop(0.7, "rgba(5, 5, 7, 0.1)");
  vignette.addColorStop(1, "rgba(5, 5, 7, 0.7)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, CLIP_W, CLIP_H);
  grain(ctx, look);
}

/** A panel behind text on art (`art-chip`). */
function panel(ctx: Ctx, look: ClipLook, x: number, y: number, w: number, h: number, r = 40) {
  ctx.fillStyle = look.palette.artChip;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 2;
  ctx.stroke();
}

// --- marks -----------------------------------------------------------------------------------------

/** The MADE REAL stamp in Volt (DESIGN §8): slams in, settles at -4°. `t` = ms since it landed. */
function stamp(ctx: Ctx, look: ClipLook, cx: number, cy: number, size: number, t: number, onArt: boolean) {
  if (t < 0) return;
  const { volt, paper } = look.palette;
  const a = clamp01(t / 480);
  const scale = a < 0.6 ? 1.4 - (0.44 * a) / 0.6 : 0.96 + (0.04 * (a - 0.6)) / 0.4;
  const rot = ((-10 + 6 * easeOut(a)) * Math.PI) / 180;
  const s = size / 120;
  const base = ctx.globalAlpha;
  ctx.save();
  ctx.translate(cx, cy);
  if (t > 440 && t < 900) {
    const r = clamp01((t - 440) / 420);
    ctx.globalAlpha = base * 0.5 * (1 - r);
    ctx.strokeStyle = volt;
    ctx.lineWidth = 8 * s;
    ctx.beginPath();
    ctx.arc(0, 0, 60 * s * (1 + 0.7 * easeOut(r)), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = base * clamp01(a * 4);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  if (onArt) {
    ctx.fillStyle = paper;
    ctx.beginPath();
    ctx.arc(0, 0, 60 * s + 10, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = volt;
  ctx.fillStyle = volt;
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
  ctx.textBaseline = "alphabetic";
  ctx.font = `900 ${21 * s}px ${look.fonts.display}`;
  spacedCenter(ctx, "MADE", -9 * s, 3 * s);
  ctx.font = `900 ${31 * s}px ${look.fonts.display}`;
  spacedCenter(ctx, "REAL", 30 * s, 2 * s);
  ctx.restore();
  ctx.globalAlpha = base;
}

function spacedCenter(ctx: Ctx, text: string, y: number, spacing: number) {
  ctx.textAlign = "left";
  let width = -spacing;
  for (const ch of text) width += ctx.measureText(ch).width + spacing;
  let cx = -width / 2;
  for (const ch of text) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + spacing;
  }
}

/** The droplet glyph (lucide Droplet). */
function droplet(ctx: Ctx, x: number, y: number, size: number, color: string) {
  const s = size / 24;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const p = new Path2D("M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z");
  ctx.fillStyle = color;
  ctx.fill(p);
  ctx.restore();
}

/** QR always dark modules on white, for scanning (DESIGN §8 /stage). */
function qr(ctx: Ctx, look: ClipLook, x: number, y: number, size: number) {
  if (!look.qr) return;
  const { cells, count } = look.qr;
  const quiet = 3;
  const cell = size / (count + quiet * 2);
  ctx.fillStyle = "#FFFFFF";
  roundRect(ctx, x, y, size, size, 24);
  ctx.fill();
  ctx.fillStyle = "#000000";
  for (let r = 0; r < count; r += 1) {
    for (let c = 0; c < count; c += 1) {
      if (cells[r][c]) ctx.fillRect(Math.floor(x + (c + quiet) * cell), Math.floor(y + (r + quiet) * cell), Math.ceil(cell), Math.ceil(cell));
    }
  }
}

// --- chrome ----------------------------------------------------------------------------------------

function chrome(ctx: Ctx, plan: ClipPlan, look: ClipLook, t: number) {
  const { cream } = look.palette;
  // Story-style progress segments, one per scene.
  if (plan.scenes.length > 0) {
    const gap = 12;
    const x0 = 60;
    const width = CLIP_W - 120;
    const segment = (width - gap * (plan.scenes.length - 1)) / plan.scenes.length;
    plan.scenes.forEach((scene, i) => {
      const x = x0 + i * (segment + gap);
      const p = clamp01((t - scene.startMs) / scene.durationMs);
      ctx.fillStyle = withAlpha(cream, 0.28);
      roundRect(ctx, x, 54, segment, 8, 4);
      ctx.fill();
      if (p > 0) {
        ctx.fillStyle = cream;
        roundRect(ctx, x, 54, Math.max(8, segment * p), 8, 4);
        ctx.fill();
      }
    });
  }
  droplet(ctx, 58, 96, 46, cream);
  ctx.font = `900 58px ${look.fonts.display}`;
  ctx.fillStyle = cream;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillText("DROPS", 112, 142);
  // Honesty badge: seeded Drops are demo data, real artists' Drops a demo concept.
  const badge = plan.demoConcept ? "Demo concept" : plan.isLiveReal ? "Live · real people" : "Demo data";
  ctx.font = `600 30px ${look.fonts.sans}`;
  const dot = plan.isLiveReal && !plan.demoConcept;
  const bw = ctx.measureText(badge).width + 48 + (dot ? 26 : 0);
  const bx = CLIP_W - 60 - bw;
  chip(ctx, bx, 92, bw, 58, look.palette.artChip);
  let tx = bx + 24;
  if (dot) {
    ctx.fillStyle = look.palette.volt;
    ctx.beginPath();
    ctx.arc(tx + 8, 121, 8, 0, Math.PI * 2);
    ctx.fill();
    tx += 26;
  }
  ctx.font = `600 30px ${look.fonts.sans}`;
  ctx.fillStyle = cream;
  ctx.fillText(badge, tx, 132);
  // The sound, the way the platforms show it.
  let label = plan.audio && look.track ? `♪ ${plan.audio.title}${plan.audio.artist ? ` · ${plan.audio.artist}` : ""}` : "♪ Original beat by Drops";
  ctx.font = `600 28px ${look.fonts.sans}`;
  while (ctx.measureText(label).width > 640 && label.length > 12) label = `${label.slice(0, -2).trimEnd()}…`;
  const labelW = ctx.measureText(label).width;
  const bpm = `${Math.round(plan.bpm)} BPM`;
  ctx.font = `500 26px ${look.fonts.mono}`;
  const bpmW = ctx.measureText(bpm).width;
  const lw = labelW + bpmW + 72;
  chip(ctx, 60, 176, lw, 52, look.palette.artChip);
  ctx.font = `600 28px ${look.fonts.sans}`;
  ctx.fillStyle = cream;
  ctx.fillText(label, 84, 211);
  ctx.font = `500 26px ${look.fonts.mono}`;
  ctx.fillStyle = withAlpha(cream, 0.72);
  ctx.fillText(bpm, 84 + labelW + 24, 211);
}

// --- scenes ----------------------------------------------------------------------------------------

type SceneArgs = { ctx: Ctx; plan: ClipPlan; look: ClipLook; scene: PlannedScene; t: number; p: number; step: number; beat: number };

const VERBS: Record<string, string> = { line: "Write it", song_title: "Name it", lineup: "Book it", choice: "Call it", design: "Design it", merch: "Wear it", video_moment: "Shape it" };

function titleScene({ ctx, plan, look, scene, t, step }: SceneArgs) {
  const { cream, artChip } = look.palette;
  const display: Font = { family: look.fonts.display, weight: 900 };
  // Decoration: the type's verb as a giant poster word, drifting.
  ctx.save();
  ctx.translate(40 - t * 0.03, 640);
  ctx.rotate((-6 * Math.PI) / 180);
  ctx.globalAlpha *= 0.16 * easeOut(t / 400);
  ctx.font = `900 330px ${look.fonts.display}`;
  ctx.fillStyle = cream;
  ctx.fillText(upper(VERBS[plan.dropType] ?? "Make it"), 0, 0);
  ctx.restore();

  micro(ctx, look, scene.label ?? `${plan.ownerName} asks`, 76, 820, cream, 34, "left", 900);
  const text = upper(scene.text ?? plan.dropTitle);
  const laid = fit(ctx, text, display, [190, 168, 150, 132, 116, 100], 900, 4);
  ctx.save();
  ctx.translate(CLIP_W / 2, 1100);
  ctx.rotate((-3 * Math.PI) / 180);
  ctx.translate(-CLIP_W / 2, -1100);
  slamLines(ctx, laid, display, { x: 84, y: 870, maxWidth: 900, lineHeight: 1.0, t, startMs: 120, stepMs: step, style: () => ({ color: cream, alpha: 1 }), band: artChip, bandPad: 22 });
  ctx.restore();
}

function entryScene(args: SceneArgs) {
  const { plan, scene } = args;
  if (plan.dropType === "line") return lineEntry(args);
  if (plan.dropType === "song_title") return songEntry(args);
  if (plan.dropType === "lineup") {
    const poster = (plan.payload.poster ?? {}) as Record<string, unknown>;
    return posterEntry(args, str(plan.payload.artist) || scene.text || "", str(poster.headline), str(plan.payload.reason));
  }
  return posterEntry(args, scene.text || str(plan.payload.option) || str(plan.payload.option_label), "", str(plan.payload.why) || (scene.lines ?? [])[0] || "");
}

/** Karaoke: the lines around the gap, the fan's line lit word by word on the beat (Volt = now). */
function lineEntry({ ctx, plan, look, scene, t, beat }: SceneArgs) {
  const { cream, volt } = look.palette;
  const display: Font = { family: look.fonts.display, weight: 900 };
  const text: Font = { family: look.fonts.sans, weight: 600 };
  const config = plan.config;
  const before = strList(config.lines_before).slice(-2);
  const after = strList(config.lines_after).slice(0, 1);
  const line = upper(str(plan.payload.line) || scene.text || "");
  const x = 60;
  const w = CLIP_W - 120;
  const inner = w - 96;

  const main = fit(ctx, line, display, [150, 132, 116, 100, 88, 76], inner, 3);
  const ctxFits = (lines: string[]) => lines.map((l) => fit(ctx, l, text, [40, 36], inner - 70, 2));
  const beforeFits = ctxFits(before);
  const afterFits = ctxFits(after);
  const ctxH = (fits: Fit[]) => fits.reduce((sum, f) => sum + f.lines.length * f.size * 1.25 + 16, 0);
  const h = 120 + ctxH(beforeFits) + 36 + main.lines.length * main.size * 1.0 + 40 + 60 + 40 + ctxH(afterFits) + 60;
  const y = Math.max(300, Math.min(520, 1000 - h / 2));

  panel(ctx, look, x, y, w, h);
  micro(ctx, look, `${scene.label ?? "Fan line"} · @${plan.authorHandle}`, x + 48, y + 74, volt, 30, "left", inner - 260);
  ctx.font = `500 28px ${look.fonts.mono}`;
  ctx.fillStyle = withAlpha(cream, 0.72);
  ctx.textAlign = "right";
  ctx.fillText(`${Math.round(plan.bpm)} BPM · bar ${Math.floor(t / (beat * 4)) + 1}`, x + w - 48, y + 74);
  ctx.textAlign = "left";
  let cy = y + 110;
  const contextLine = (fitted: Fit, n: number) => {
    ctx.font = `500 28px ${look.fonts.mono}`;
    ctx.fillStyle = withAlpha(cream, 0.5);
    ctx.fillText(String(n).padStart(2, "0"), x + 48, cy + 34);
    cy += para(ctx, fitted, text, x + 118, cy, inner - 70, withAlpha(cream, 0.78), "left", 1.25) + 16;
  };
  beforeFits.forEach((f, i) => contextLine(f, i + 1));
  cy += 20;

  const words = main.lines.reduce((n, l) => n + l.length, 0);
  const singStart = Math.max(beat, 300);
  const current = t < singStart ? -1 : Math.min(Math.floor((t - singStart) / beat), words - 1);
  slamLines(ctx, main, display, {
    x: x + 48, y: cy, maxWidth: inner, lineHeight: 1.0, t, startMs: 0, stepMs: 45,
    style: (i) => (i === current ? { color: volt, alpha: 1 } : i < current ? { color: cream, alpha: 1 } : { color: cream, alpha: 0.6 }),
  });
  cy += main.lines.length * main.size + 34;
  // Beat cells fill left to right; the current one is Volt.
  const cells = Math.min(words, 12);
  const cellW = Math.min(64, (inner - 12 * (cells - 1)) / cells);
  for (let i = 0; i < cells; i += 1) {
    ctx.fillStyle = i === current ? volt : i < current ? cream : withAlpha(cream, 0.22);
    roundRect(ctx, x + 48 + i * (cellW + 12), cy, cellW, 40, 8);
    ctx.fill();
  }
  cy += 80;
  afterFits.forEach((f, i) => contextLine(f, before.length + 2 + i));
  const meta = [str(config.artist), str(config.song), str(config.section)].filter(Boolean).join(" · ");
  if (meta) {
    const laid = fit(ctx, meta, text, [32, 28], w - 20, 2);
    para(ctx, laid, text, x + 10, y + h + 28, w - 20, cream);
  }
}

/** Now-playing card: generated cover art from the entry's params, then the title. */
function songEntry({ ctx, plan, look, scene, t, p }: SceneArgs) {
  const { cream, volt } = look.palette;
  const display: Font = { family: look.fonts.display, weight: 900 };
  const cover = (plan.payload.cover ?? {}) as Record<string, unknown>;
  const colors = strList(cover.palette).filter((c) => HEX.test(c));
  const [c0, c1, c2] = [colors[0] ?? look.palette.artA, colors[1] ?? look.palette.artB, colors[2] ?? look.palette.glow];
  const title = upper(str(plan.payload.title) || scene.text || "");
  const size = 820;
  const x = (CLIP_W - size) / 2;
  const y = 300;
  const enter = easeOut(t / 420);

  ctx.save();
  ctx.globalAlpha *= enter;
  ctx.translate(CLIP_W / 2, y + size / 2);
  ctx.rotate(((-2 - (1 - enter) * 6) * Math.PI) / 180);
  const sc = 0.9 + 0.1 * easeBack(t / 420);
  ctx.scale(sc, sc);
  ctx.translate(-CLIP_W / 2, -(y + size / 2));
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 30;
  roundRect(ctx, x, y, size, size, 40);
  ctx.fillStyle = c0;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.save();
  roundRect(ctx, x, y, size, size, 40);
  ctx.clip();
  const lin = ctx.createLinearGradient(x, y, x + size, y + size);
  lin.addColorStop(0, c0);
  lin.addColorStop(1, c1);
  ctx.fillStyle = lin;
  ctx.fillRect(x, y, size, size);
  const rad = ctx.createRadialGradient(x + size * 0.7, y + size * 0.3, 0, x + size * 0.7, y + size * 0.3, size * 0.6);
  rad.addColorStop(0, c2);
  rad.addColorStop(1, withAlpha(c2, 0));
  ctx.fillStyle = rad;
  ctx.fillRect(x, y, size, size);
  // Motif: concentric rings that breathe with the music, cut by one line.
  ctx.strokeStyle = withAlpha(cream, 0.7);
  for (let i = 0; i < 6; i += 1) {
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x + size * 0.7, y + size * 0.3, size * (0.08 + i * 0.07) + Math.sin(t / 300 + i) * 5, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(x - 20, y + size * 0.56);
  ctx.lineTo(x + size + 20, y + size * 0.46);
  ctx.stroke();
  grain(ctx, look, x, y, size, size);
  const scrim = ctx.createLinearGradient(0, y + size * 0.4, 0, y + size);
  scrim.addColorStop(0, "rgba(5, 5, 7, 0)");
  scrim.addColorStop(0.5, "rgba(5, 5, 7, 0.8)");
  scrim.addColorStop(1, "rgba(5, 5, 7, 0.94)");
  ctx.fillStyle = scrim;
  ctx.fillRect(x, y + size * 0.4, size, size * 0.6);
  const inCover = fit(ctx, title, display, [120, 104, 90, 78, 66], size - 96, 3);
  slamLines(ctx, inCover, display, { x: x + 48, y: y + size - 48 - inCover.lines.length * inCover.size, maxWidth: size - 96, lineHeight: 1.0, t, startMs: 260, stepMs: 120, style: () => ({ color: cream, alpha: 1 }) });
  ctx.restore();
  ctx.restore();

  // Now playing.
  const py = y + size + 56;
  const w = CLIP_W - 120;
  panel(ctx, look, 60, py, w, 250);
  micro(ctx, look, `${scene.label ?? "Fan title"} · @${plan.authorHandle}`, 108, py + 66, volt, 28, "left", w - 96);
  const artist = str(plan.config.artist) || plan.ownerName;
  ctx.font = `600 40px ${look.fonts.sans}`;
  ctx.fillStyle = cream;
  ctx.fillText(artist, 108, py + 130);
  ctx.fillStyle = withAlpha(cream, 0.25);
  roundRect(ctx, 108, py + 172, w - 96, 10, 5);
  ctx.fill();
  ctx.fillStyle = cream;
  roundRect(ctx, 108, py + 172, Math.max(10, (w - 96) * p), 10, 5);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(108 + Math.max(10, (w - 96) * p), py + 177, 14, 0, Math.PI * 2);
  ctx.fill();
}

/** Poster: the pick in stacked black bands (festival tape), then the reason on a panel. */
function posterEntry({ ctx, plan, look, scene, t, step }: SceneArgs, main: string, headline: string, why: string) {
  const { cream, volt, artChip } = look.palette;
  const display: Font = { family: look.fonts.display, weight: 900 };
  const text: Font = { family: look.fonts.sans, weight: 600 };
  const words = upper(headline || main || scene.text || "");
  const laid = fit(ctx, words, display, [230, 200, 176, 150, 128, 110], 900, 4);
  ctx.save();
  ctx.translate(CLIP_W / 2, 700);
  ctx.rotate((-4 * Math.PI) / 180);
  ctx.translate(-CLIP_W / 2, -700);
  const blockH = slamLines(ctx, laid, display, { x: 84, y: 330, maxWidth: 900, lineHeight: 1.02, t, startMs: 0, stepMs: step, style: () => ({ color: cream, alpha: 1 }), band: artChip, bandPad: 20 });
  ctx.restore();

  const x = 60;
  const w = CLIP_W - 120;
  const subject = str(plan.config.subject) || str(plan.config.slot) || str(plan.config.moment);
  const realMain = headline ? fit(ctx, upper(main), display, [96, 84, 72], w - 96, 2) : null;
  const whyFit = why ? fit(ctx, `“${why}”`, text, [40, 36, 32], w - 96, 4) : null;
  const h = 100 + (realMain ? realMain.lines.length * realMain.size + 20 : 0) + (whyFit ? whyFit.lines.length * whyFit.size * 1.3 + 20 : 0) + 40;
  const y = Math.max(330 + blockH + 90, 1500 - h);
  const a = easeOut((t - 260) / 320);
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(0, (1 - a) * 40);
  panel(ctx, look, x, y, w, h);
  micro(ctx, look, `${scene.label ?? "Fan pick"}${subject ? ` for ${subject}` : ""} · @${plan.authorHandle}`, x + 48, y + 70, volt, 28, "left", w - 96);
  let cy = y + 100;
  if (realMain) cy += para(ctx, realMain, display, x + 48, cy, w - 96, cream, "left", 1.0) + 20;
  if (whyFit) para(ctx, whyFit, text, x + 48, cy, w - 96, withAlpha(cream, 0.92), "left", 1.3);
  ctx.restore();
}

function creditsScene({ ctx, plan, look, scene, t, beat }: SceneArgs) {
  const { cream, volt, artChip } = look.palette;
  const display: Font = { family: look.fonts.display, weight: 900 };
  const lines = scene.lines ?? [];
  const stamped = plan.madeReal && plan.kind === "winner_clip";
  // Header on a band.
  const head = fit(ctx, upper(scene.label ?? "Credits"), display, [150, 130, 110], 900, 1);
  ctx.save();
  ctx.translate(CLIP_W / 2, 400);
  ctx.rotate((-3 * Math.PI) / 180);
  ctx.translate(-CLIP_W / 2, -400);
  slamLines(ctx, head, display, { x: 84, y: 330, maxWidth: 900, lineHeight: 1, t, startMs: 0, stepMs: 90, style: () => ({ color: cream, alpha: 1 }), band: artChip, bandPad: 20 });
  ctx.restore();

  const x = 60;
  const w = CLIP_W - 120;
  const rowH = 150;
  const top = 560;
  const lineStep = Math.max(beat, 380);
  panel(ctx, look, x, top, w, 70 + lines.length * rowH);
  lines.forEach((line, i) => {
    const appear = 240 + i * lineStep;
    const local = t - appear;
    if (local < 0) return;
    const rowY = top + 40 + i * rowH;
    const at = line.indexOf("@");
    ctx.save();
    ctx.globalAlpha *= clamp01(local / 120);
    const s = 1 + 0.2 * (1 - easeBack(local / 240));
    ctx.translate(x + 48, rowY + 60);
    ctx.scale(s, s);
    ctx.translate(-(x + 48), -(rowY + 60));
    if (at === -1) {
      ctx.font = `500 40px ${look.fonts.mono}`;
      ctx.fillStyle = cream;
      ctx.fillText(line, x + 48, rowY + 80);
    } else {
      micro(ctx, look, line.slice(0, at).trim(), x + 48, rowY + 30, withAlpha(cream, 0.75), 28, "left", w - 96);
      const handle = fit(ctx, upper(line.slice(at).trim()), display, [104, 92, 80, 68], w - 96 - (stamped && i === 0 ? 240 : 0), 1);
      para(ctx, handle, display, x + 48, rowY + 36, w - 96, i === 0 ? volt : cream, "left", 1);
    }
    ctx.restore();
  });
  if (stamped) {
    const landAt = 240;
    stamp(ctx, look, x + w - 150, top + 90, 250, t - landAt, true);
    flash(ctx, look, t - landAt - 440);
    const we = t - landAt - 700;
    if (we > 0) {
      ctx.save();
      const yW = top + 70 + lines.length * rowH + 130;
      ctx.beginPath();
      ctx.rect(0, yW - 130, CLIP_W * easeOut(we / 400), 200);
      ctx.clip();
      ctx.font = `700 130px ${look.fonts.hand}`;
      ctx.fillStyle = volt;
      ctx.fillText("we did that", x + 30, yW);
      ctx.restore();
    }
  }
}

/** The Volt flash that crosses the frame when the stamp lands (520 ms). */
function flash(ctx: Ctx, look: ClipLook, t: number) {
  if (t < 0 || t > 520) return;
  const a = t < 120 ? t / 120 : 1 - (t - 120) / 400;
  ctx.save();
  ctx.globalAlpha = 0.33 * clamp01(a);
  ctx.fillStyle = look.palette.volt;
  ctx.fillRect(0, 0, CLIP_W, CLIP_H);
  ctx.restore();
}

function statScene({ ctx, look, scene, t, step }: SceneArgs) {
  const { cream, volt, artChip } = look.palette;
  const display: Font = { family: look.fonts.display, weight: 900 };
  const text: Font = { family: look.fonts.sans, weight: 600 };
  micro(ctx, look, scene.label ?? "", 84, 700, volt, 34, "left", 900);
  const laid = fit(ctx, upper(scene.text ?? ""), display, [200, 170, 140, 120, 100], 900, 4);
  const h = slamLines(ctx, laid, display, { x: 84, y: 740, maxWidth: 900, lineHeight: 1.02, t, startMs: 120, stepMs: step, style: () => ({ color: cream, alpha: 1 }), band: artChip, bandPad: 20 });
  (scene.lines ?? []).slice(0, 3).forEach((line, i) => {
    const laidLine = fit(ctx, line, text, [40, 34], 900, 1);
    para(ctx, laidLine, text, 84, 800 + h + i * 60, 900, cream);
  });
}

/** The Drops end card: the dark room, the call to action, the link in Volt and its QR. */
function endCard({ ctx, plan, look, scene, t, step }: SceneArgs) {
  const { cream, volt, voltInk, paper, ink2 } = look.palette;
  const display: Font = { family: look.fonts.display, weight: 900 };
  const text: Font = { family: look.fonts.sans, weight: 600 };
  const a = easeOut(t / 300);
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, CLIP_W, CLIP_H);
  // A little of the art's light stays in the room.
  const rad = ctx.createRadialGradient(CLIP_W * 0.5, 0, 0, CLIP_W * 0.5, 0, CLIP_W * 1.1);
  rad.addColorStop(0, withAlpha(look.palette.artA, 0.55));
  rad.addColorStop(1, withAlpha(look.palette.artA, 0));
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, CLIP_W, CLIP_H);
  grain(ctx, look);
  ctx.restore();
  if (a < 0.4) return;

  const cta = upper(scene.text ?? "Vote for mine");
  const laid = fit(ctx, cta, display, [230, 200, 176, 150], 940, 2);
  const ctaH = slamLines(ctx, laid, display, { x: 70, y: 360, maxWidth: 940, lineHeight: 0.98, align: "center", t, startMs: 120, stepMs: step, style: () => ({ color: cream, alpha: 1 }) });
  const sub = fit(ctx, scene.lines?.[0] ?? plan.dropTitle, text, [44, 40, 36], 900, 2);
  const fadeIn = (d: number) => easeOut((t - d) / 300);
  ctx.save();
  ctx.globalAlpha *= fadeIn(320);
  const subH = para(ctx, sub, text, 90, 400 + ctaH, 900, withAlpha(cream, 0.78), "center", 1.25);
  ctx.restore();

  // The link, in Volt: it is the action.
  const linkY = 470 + ctaH + subH;
  ctx.save();
  ctx.globalAlpha *= fadeIn(440);
  let linkSize = 42;
  ctx.font = `700 ${linkSize}px ${look.fonts.sans}`;
  while (ctx.measureText(plan.link).width > CLIP_W - 260 && linkSize > 26) {
    linkSize -= 2;
    ctx.font = `700 ${linkSize}px ${look.fonts.sans}`;
  }
  const lw = ctx.measureText(plan.link).width + 96;
  ctx.shadowColor = withAlpha(volt, 0.35);
  ctx.shadowBlur = 40;
  ctx.fillStyle = volt;
  roundRect(ctx, (CLIP_W - lw) / 2, linkY, lw, 104, 52);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = voltInk;
  ctx.textAlign = "center";
  ctx.fillText(plan.link, CLIP_W / 2, linkY + 67);
  ctx.textAlign = "left";
  ctx.restore();

  ctx.save();
  ctx.globalAlpha *= fadeIn(560);
  const qrSize = 340;
  const qrY = Math.min(linkY + 160, 1450 - qrSize);
  qr(ctx, look, (CLIP_W - qrSize) / 2, qrY, qrSize);
  ctx.font = `500 32px ${look.fonts.sans}`;
  ctx.fillStyle = ink2;
  ctx.textAlign = "center";
  ctx.fillText(plan.kind === "entry_clip" ? `Scan to vote for @${plan.authorHandle}` : "Scan to make the next one with us", CLIP_W / 2, qrY + qrSize + 60);
  ctx.textAlign = "left";
  ctx.restore();
  if (plan.madeReal && plan.kind === "winner_clip") stamp(ctx, look, CLIP_W - 170, 300, 190, t - 600, false);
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
  const beat = plan.beatMs;
  const beatPhase = (t % beat) / beat;
  const pulse = Math.exp(-beatPhase * 5);
  const step = Math.min(Math.max(beat / 2, 110), 260);
  const isEnd = scene.kind === "cta" && index === plan.scenes.length - 1;

  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  art(ctx, look, t, pulse);

  const args: SceneArgs = { ctx, plan, look, scene, t: local, p, step, beat };
  const exit = index < plan.scenes.length - 1 ? clamp01((scene.durationMs - local) / 160) : 1;
  ctx.save();
  if (!isEnd) {
    // Beat punch: the content kicks on every beat, harder on the bar's downbeat; a cut lands
    // with a quick zoom from 1.08.
    const downbeat = Math.floor(t / beat) % 4 === 0;
    const punch = 1 + pulse * (downbeat ? 0.028 : 0.012);
    const cutIn = index > 0 ? 1 + 0.08 * (1 - easeOut(local / 240)) : 1;
    const zoom = punch * cutIn;
    ctx.translate(CLIP_W / 2, CLIP_H / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-CLIP_W / 2, -CLIP_H / 2);
    if (exit < 1) {
      ctx.globalAlpha = exit;
      ctx.translate(0, (1 - exit) * -30);
    }
  }
  if (scene.kind === "title") titleScene(args);
  else if (scene.kind === "entry") entryScene(args);
  else if (scene.kind === "credits") creditsScene(args);
  else if (isEnd) endCard(args);
  else statScene(args);
  ctx.restore();
  // White flash on the cut, on the beat.
  if (index > 0 && local < 110 && !isEnd) {
    ctx.globalAlpha = 0.3 * (1 - local / 110);
    ctx.fillStyle = look.palette.cream;
    ctx.fillRect(0, 0, CLIP_W, CLIP_H);
  }
  ctx.globalAlpha = 1;
  chrome(ctx, plan, look, t);
  ctx.restore();
}

/**
 * The "I helped make this" card (a still): art, the words, the winner, "we did that", the
 * people count, and the link strip. Laid out bottom-up so nothing collides at any text length.
 */
export function drawCardFrame(ctx: Ctx, plan: ClipPlan, look: ClipLook, extras: { viewerHandle: string | null; participants: number; madeRealText: string | null; winnerText: string }) {
  const { cream, volt, artChip, paper } = look.palette;
  const display: Font = { family: look.fonts.display, weight: 900 };
  const text: Font = { family: look.fonts.sans, weight: 600 };
  ctx.save();
  art(ctx, look, 1800, 0);
  const x = 60;
  const w = CLIP_W - 120;

  // Bottom up: the link strip, the people line, "we did that", then the winner panel.
  const stripY = 1650;
  const stripH = 220;
  const youY = stripY - 44;
  const handY = youY - 74;
  const win = fit(ctx, upper(extras.winnerText), display, [112, 98, 86, 74, 64], w - 96, 2);
  const real = extras.madeRealText ? fit(ctx, extras.madeRealText, text, [36, 32], w - 96, 2) : null;
  const ph = 88 + win.lines.length * win.size + 64 + (real ? real.lines.length * real.size * 1.3 + 16 : 0) + 28;
  const panelEnd = (plan.madeReal ? handY - 120 : youY - 70);
  const py = panelEnd - ph;

  // The head takes what is left above the panel.
  micro(ctx, look, plan.dropTitle, 84, 330, cream, 32, "left", 900);
  const room = py - 60 - 380;
  const sizes = [180, 160, 140, 124, 110, 96].filter((size) => size * 3 <= room);
  const head = fit(ctx, "I HELPED MAKE THIS", display, sizes.length > 0 ? sizes : [96], 640, 3);
  const headMid = 380 + (head.lines.length * head.size) / 2;
  ctx.save();
  ctx.translate(CLIP_W / 2, headMid);
  ctx.rotate((-3 * Math.PI) / 180);
  ctx.translate(-CLIP_W / 2, -headMid);
  slamLines(ctx, head, display, { x: 84, y: 380, maxWidth: 640, lineHeight: 1.0, t: 10_000, startMs: 0, stepMs: 0, style: () => ({ color: cream, alpha: 1 }), band: artChip, bandPad: 20 });
  ctx.restore();
  if (plan.madeReal) stamp(ctx, look, CLIP_W - 190, headMid, 250, 2000, true);

  panel(ctx, look, x, py, w, ph);
  micro(ctx, look, plan.madeReal ? "Made real" : "The fans' pick", x + 48, py + 68, volt, 28, "left", w - 96);
  let cy = py + 92;
  cy += para(ctx, win, display, x + 48, cy, w - 96, cream, "left", 1.0) + 8;
  ctx.font = `600 34px ${look.fonts.sans}`;
  ctx.fillStyle = withAlpha(cream, 0.8);
  if (plan.authorHandle) ctx.fillText(`by @${plan.authorHandle}`, x + 48, cy + 36);
  cy += 60;
  if (real) para(ctx, real, text, x + 48, cy, w - 96, cream, "left", 1.3);

  if (plan.madeReal) {
    ctx.font = `700 130px ${look.fonts.hand}`;
    ctx.fillStyle = volt;
    ctx.fillText("we did that", x + 16, handY);
  }
  const others = Math.max(extras.participants - 1, 0);
  const you = extras.viewerHandle ? `@${extras.viewerHandle}` : "you";
  ctx.font = `700 42px ${look.fonts.sans}`;
  ctx.fillStyle = cream;
  ctx.fillText(others > 0 ? `${you} + ${others.toLocaleString("en-US")} ${others === 1 ? "person" : "people"}` : you, x + 24, youY);

  // Link and QR on a dark strip.
  ctx.fillStyle = paper;
  roundRect(ctx, x, stripY, w, stripH, 36);
  ctx.fill();
  qr(ctx, look, x + 20, stripY + 20, stripH - 40);
  const tx = x + stripH + 10;
  droplet(ctx, tx, stripY + 40, 42, cream);
  ctx.font = `900 56px ${look.fonts.display}`;
  ctx.fillStyle = cream;
  ctx.fillText("DROPS", tx + 52, stripY + 82);
  let size = 32;
  ctx.font = `700 ${size}px ${look.fonts.sans}`;
  while (ctx.measureText(plan.link).width > w - stripH - 40 && size > 22) {
    size -= 2;
    ctx.font = `700 ${size}px ${look.fonts.sans}`;
  }
  ctx.fillStyle = volt;
  ctx.fillText(plan.link, tx, stripY + 140);
  ctx.font = `500 26px ${look.fonts.sans}`;
  ctx.fillStyle = look.palette.ink2;
  ctx.fillText("Fans make it. Everyone votes. It becomes real.", tx, stripY + 186);
  chrome(ctx, { ...plan, scenes: [] }, look, 0);
  ctx.restore();
}

/** What the owner's "Invite your fans" poster says. */
export type InvitePoster = { title: string; brief: string; ownerName: string; dropType: string; link: string; isLiveReal: boolean; demoConcept: boolean };

/**
 * The owner's 1080×1920 invite poster (N-20): the Drop as a festival poster, the type's verb as
 * the call, and a big scannable QR to the Drop.
 */
export function drawInvitePoster(ctx: Ctx, look: ClipLook, poster: InvitePoster) {
  const { cream, artChip, volt, voltInk } = look.palette;
  const display: Font = { family: look.fonts.display, weight: 900 };
  const text: Font = { family: look.fonts.sans, weight: 600 };
  ctx.save();
  art(ctx, look, 1400, 0.4);
  // Header: the wordmark and the honesty badge.
  droplet(ctx, 58, 70, 46, cream);
  ctx.font = `900 58px ${look.fonts.display}`;
  ctx.fillStyle = cream;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("DROPS", 112, 116);
  const badge = poster.demoConcept ? "Demo concept" : poster.isLiveReal ? "Live · real people" : "Demo data";
  ctx.font = `600 30px ${look.fonts.sans}`;
  const bw = ctx.measureText(badge).width + 48;
  chip(ctx, CLIP_W - 60 - bw, 66, bw, 58, artChip);
  ctx.fillStyle = cream;
  ctx.fillText(badge, CLIP_W - 60 - bw + 24, 106);

  // The giant verb, as decoration (it repeats as real text on the button).
  const verb = upper(VERBS[poster.dropType] ?? "Make it");
  ctx.save();
  ctx.translate(30, 470);
  ctx.rotate((-6 * Math.PI) / 180);
  ctx.globalAlpha = 0.16;
  ctx.font = `900 300px ${look.fonts.display}`;
  ctx.fillStyle = cream;
  ctx.fillText(verb, 0, 0);
  ctx.restore();

  micro(ctx, look, `${poster.ownerName} asks the fans`, 84, 300, cream, 34, "left", 900);
  const title = fit(ctx, upper(poster.title), display, [170, 150, 132, 116, 100, 88], 900, 4);
  ctx.save();
  const mid = 350 + (title.lines.length * title.size) / 2;
  ctx.translate(CLIP_W / 2, mid);
  ctx.rotate((-3 * Math.PI) / 180);
  ctx.translate(-CLIP_W / 2, -mid);
  const titleH = slamLines(ctx, title, display, { x: 84, y: 350, maxWidth: 900, lineHeight: 1.04, t: 10_000, startMs: 0, stepMs: 0, style: () => ({ color: cream, alpha: 1 }), band: artChip, bandPad: 20 });
  ctx.restore();

  let y = 350 + titleH + 70;
  if (poster.brief.trim() !== "") {
    const brief = fit(ctx, poster.brief, text, [40, 36, 32], 860, 3);
    const h = brief.lines.length * brief.size * 1.3 + 64;
    panel(ctx, look, 60, y, CLIP_W - 120, h);
    para(ctx, brief, text, 110, y + 30, 860, cream, "left", 1.3);
    y += h + 50;
  }

  // The call: the verb on a Volt pill, as the app's primary button.
  const cta = `${verb} +`;
  ctx.font = `900 64px ${look.fonts.display}`;
  const cw = ctx.measureText(cta).width + 120;
  ctx.fillStyle = volt;
  roundRect(ctx, 60, y, cw, 112, 56);
  ctx.fill();
  ctx.fillStyle = voltInk;
  ctx.fillText(cta, 120, y + 80);

  // The QR, black on white, big enough to scan across a room.
  const qrSize = 420;
  const qrY = Math.max(y + 160, 1300);
  const qrX = 60;
  qr(ctx, look, qrX, Math.min(qrY, CLIP_H - qrSize - 80), qrSize);
  const qy = Math.min(qrY, CLIP_H - qrSize - 80);
  ctx.font = `900 72px ${look.fonts.display}`;
  ctx.fillStyle = cream;
  ctx.fillText("SCAN TO", qrX + qrSize + 50, qy + 130);
  ctx.fillText("JOIN IN", qrX + qrSize + 50, qy + 205);
  let size = 30;
  ctx.font = `700 ${size}px ${look.fonts.sans}`;
  const maxW = CLIP_W - (qrX + qrSize + 50) - 60;
  while (ctx.measureText(poster.link).width > maxW && size > 20) {
    size -= 2;
    ctx.font = `700 ${size}px ${look.fonts.sans}`;
  }
  const lw = Math.min(ctx.measureText(poster.link).width, maxW) + 40;
  ctx.fillStyle = artChip;
  roundRect(ctx, qrX + qrSize + 50 - 20, qy + 250, lw, size + 34, (size + 34) / 2);
  ctx.fill();
  ctx.fillStyle = cream;
  ctx.fillText(poster.link, qrX + qrSize + 50, qy + 250 + size + 8, maxW);
  ctx.font = `500 30px ${look.fonts.sans}`;
  ctx.fillStyle = withAlpha(cream, 0.85);
  ctx.fillText("No app. One tap to vote.", qrX + qrSize + 50, qy + 360);
  ctx.restore();
}
