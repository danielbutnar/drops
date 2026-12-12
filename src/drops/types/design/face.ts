/**
 * The design's face, drawn on a canvas: the one renderer behind the 3D sign's panel, the globe's
 * letter band, the look tiles and (later) the merch print, so the same pixels appear everywhere.
 * Real faces per lettering style, the planet ring wraps the letters (back half behind, front
 * half in front), neon tubes have a core and a halo, and the light animations run on `t`.
 */
import { hash } from "@/drops/types/shared/text";
import { faceOf } from "./fonts";
import { LETTER_METRICS, type DesignEntry } from "./model";

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function mix(a: string, b: string, t: number): string {
  const A = rgb(a); const B = rgb(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(",")})`;
}
export function rgba(hex: string, a: number): string {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
}

/** The light's period in seconds and how bright it is at time t (0…1): the same beat everywhere. */
export function beatAt(d: DesignEntry, t: number, live: boolean): { ph: number; beat: number; period: number } {
  const anim = live ? d.animation.kind : "none";
  const period = anim === "bpm_sync" ? 60 / (d.animation.bpm || 124) : anim === "scan" ? 3.2 : anim === "orbit" ? 6 : anim === "wave" ? 3 : 2.4;
  const ph = (t % period) / period;
  const beat = anim === "bpm_sync" ? Math.pow(1 - ph, 2.2) : anim === "pulse" ? 0.5 + 0.5 * Math.cos(ph * Math.PI * 2) : 1;
  return { ph, beat, period };
}

/** Draws the face into ctx (W×H). `text` is the owner's locked word; t = seconds; live = animate. */
export function drawSign(ctx: CanvasRenderingContext2D, W: number, H: number, d: DesignEntry, text: string, t = 0, live = false) {
  const s = H / 100;
  const { colors, shape, lettering, pattern, animation } = d;
  const anim = live ? animation.kind : "none";
  const { ph, beat } = beatAt(d, t, live);
  const seed = hash(`${colors.primary}|${pattern.kind}`);
  const cx = W / 2; const cy = H / 2;
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, colors.background);
  sky.addColorStop(1, mix(colors.background, colors.primary, 0.22));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  if (pattern.kind === "starfield") {
    const n = Math.round((18 + pattern.density * 140) * Math.max(1, W / H / 5));
    for (let i = 0; i < n; i += 1) {
      const v = hash(`${seed}:${i}`);
      const x = ((v % 1000) / 1000) * W; const y = (((v >>> 10) % 1000) / 1000) * H; const r = (0.35 + ((v >>> 20) % 10) / 10) * s;
      const tw = live && i % 3 === 0 ? 0.55 + 0.45 * Math.sin(t * 2.2 + i) : 1;
      ctx.globalAlpha = (0.35 + (i % 5) / 8) * tw;
      ctx.fillStyle = colors.glow;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (pattern.kind === "sound_wave") {
    ctx.fillStyle = rgba(colors.primary, 0.38);
    for (let i = 0; i < 64; i += 1) {
      let h = (8 + Math.abs(Math.sin(i * 0.55 + seed)) * 70 * (0.4 + pattern.density)) * s;
      if (live) h *= 0.35 + 0.65 * Math.abs(Math.sin(t * 3 + i * 0.4));
      const bw = W / 64;
      roundRect(ctx, i * bw + s, cy - h / 2, bw - 2.2 * s, h, 1.2 * s); ctx.fill();
    }
  } else if (pattern.kind === "concentric_waves") {
    const n = Math.round(4 + pattern.density * 8);
    const shift = anim === "wave" ? ph : 0;
    ctx.lineWidth = 1.1 * s;
    for (let i = 0; i < n; i += 1) {
      const k = i + shift;
      ctx.strokeStyle = rgba(colors.primary, Math.max(0, 0.6 - k * 0.045));
      ctx.beginPath(); ctx.ellipse(cx, cy, 40 * s + k * (W / 18), 14 * s + k * 8 * s, 0, 0, Math.PI * 2); ctx.stroke();
    }
  } else if (pattern.kind === "bulbs") {
    const step = 12 * s; const n = Math.floor((W - step) / step) + 1;
    ctx.fillStyle = colors.accent; ctx.shadowColor = colors.glow; ctx.shadowBlur = 6 * s;
    for (let row = 0; row < 2; row += 1) for (let i = 0; i < n; i += 1) {
      ctx.globalAlpha = live && (i + row) % 2 === Math.floor(t * 2.2) % 2 ? 0.25 : 1;
      ctx.beginPath(); ctx.arc(6 * s + i * step, row ? H - 6 * s : 6 * s, 2.4 * s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
  }

  const glowOn = (blur: number) => { ctx.shadowColor = colors.glow; ctx.shadowBlur = blur * s; };
  const rx = W * 0.4; const ry = 31 * s; const tilt = (-shape.tilt_deg * Math.PI) / 180;
  const ringW = shape.stroke * 0.7 * s;
  const ring = (a0: number, a1: number, alpha: number) => {
    ctx.save(); ctx.globalAlpha = alpha; ctx.strokeStyle = colors.accent; ctx.lineWidth = ringW; ctx.lineCap = "round"; glowOn(7);
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, tilt, a0, a1); ctx.stroke(); ctx.restore();
  };
  const ringBeat = anim === "pulse" || anim === "bpm_sync" ? 0.7 + 0.3 * beat : 1;
  if (shape.kind === "ellipse_ring") ring(Math.PI, Math.PI * 2, 0.9 * ringBeat);
  if (shape.kind === "wave_line") {
    ctx.save(); ctx.strokeStyle = colors.accent; ctx.lineWidth = shape.stroke * 0.6 * s; ctx.lineCap = "round"; glowOn(7);
    const off = anim === "wave" ? -ph * (W / 4) : 0;
    ctx.beginPath();
    for (let x = -W / 4; x <= W + W / 4; x += 2) { const y = cy + 30 * s + Math.sin(((x - off) / (W / 8)) * Math.PI) * 9 * s; if (x === -W / 4) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.globalAlpha = ringBeat; ctx.stroke(); ctx.restore();
  } else if (shape.kind === "arrow") {
    ctx.save(); ctx.strokeStyle = colors.accent; ctx.lineWidth = shape.stroke * 0.55 * s; ctx.lineJoin = "round"; glowOn(7); ctx.globalAlpha = ringBeat;
    ctx.beginPath(); ctx.moveTo(W * 0.06, cy - 30 * s); ctx.lineTo(W * 0.8, cy - 30 * s); ctx.lineTo(W * 0.8, cy - 44 * s); ctx.lineTo(W * 0.96, cy); ctx.lineTo(W * 0.8, cy + 44 * s); ctx.lineTo(W * 0.8, cy + 30 * s); ctx.lineTo(W * 0.06, cy + 30 * s); ctx.closePath(); ctx.stroke();
    ctx.restore();
  }

  // The letters, in the style's real face.
  const f = faceOf(lettering.style);
  const m = LETTER_METRICS[lettering.style] ?? LETTER_METRICS.wide_geometric;
  const word = f.script ? text.charAt(0) + text.slice(1).toLowerCase() : text;
  const track = Math.max(-0.05, Math.min(0.4, lettering.tracking));
  const spacing = "letterSpacing" in ctx;
  ctx.save();
  ctx.font = `${f.weight} 100px ${f.family}`;
  if (spacing) ctx.letterSpacing = `${track * 100}px`;
  const w100 = ctx.measureText(word).width;
  const size = Math.min((H * 0.58) / m.cap, (W * 0.7 * 100) / Math.max(1, w100));
  ctx.font = `${f.weight} ${size}px ${f.family}`;
  if (spacing) ctx.letterSpacing = `${track * size}px`;
  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  const baseY = cy + (size * m.cap) / 2;
  const tx = cx + (spacing ? (track * size) / 2 : 0); // letterSpacing adds trailing space: recentre
  let ink: string | CanvasGradient = colors.primary;
  if (colors.gradient) { const g = ctx.createLinearGradient(W * 0.15, 0, W * 0.85, 0); g.addColorStop(0, colors.primary); g.addColorStop(1, colors.glow); ink = g; }
  ctx.globalAlpha = anim === "pulse" || anim === "bpm_sync" ? 0.62 + 0.38 * beat : 1;
  if (lettering.outline || f.tube) {
    ctx.lineJoin = "round";
    if (lettering.outline) {
      glowOn(16); ctx.strokeStyle = colors.glow; ctx.lineWidth = 4.2 * s; ctx.strokeText(word, tx, baseY);
      ctx.shadowBlur = 0; ctx.strokeStyle = mix(colors.primary, "#ffffff", 0.55); ctx.lineWidth = 1.5 * s; ctx.strokeText(word, tx, baseY);
    } else {
      glowOn(18); ctx.fillStyle = colors.glow; ctx.fillText(word, tx, baseY);
      ctx.shadowBlur = 0; ctx.fillStyle = mix(colors.primary, "#ffffff", 0.5); ctx.fillText(word, tx, baseY);
    }
  } else {
    glowOn(10 * (anim === "bpm_sync" ? 0.6 + 0.8 * beat : 1));
    ctx.fillStyle = ink; ctx.fillText(word, tx, baseY);
  }
  ctx.restore();

  if (shape.kind === "ellipse_ring") ring(0, Math.PI, ringBeat);
  if (shape.kind === "ellipse_ring" && (anim === "orbit" || (live && animation.audio_reactive))) {
    const a = ph * Math.PI * 2;
    const ex = rx * Math.cos(a); const ey = ry * Math.sin(a);
    const x = cx + ex * Math.cos(tilt) - ey * Math.sin(tilt); const y = cy + ex * Math.sin(tilt) + ey * Math.cos(tilt);
    ctx.save(); glowOn(10); ctx.fillStyle = colors.glow; ctx.beginPath(); ctx.arc(x, y, shape.stroke * 0.9 * s, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  if (anim === "scan") {
    const x = -W * 0.3 + ph * W * 1.35;
    const g = ctx.createLinearGradient(x, 0, x + W * 0.22, 0);
    g.addColorStop(0, rgba(colors.glow, 0)); g.addColorStop(0.5, rgba(colors.glow, 0.5)); g.addColorStop(1, rgba(colors.glow, 0));
    ctx.save(); ctx.globalCompositeOperation = "screen"; ctx.fillStyle = g; ctx.fillRect(x, 0, W * 0.22, H); ctx.restore();
  }
  ctx.restore();
}

/** Paints a design into a canvas sized to its CSS box (look tiles). */
export function paintCanvas(canvas: HTMLCanvasElement, d: DesignEntry, text: string, t = 0, live = false) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr)); const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const ctx = canvas.getContext("2d");
  if (ctx) drawSign(ctx, w, h, d, text, t, live);
}
