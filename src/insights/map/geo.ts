/**
 * Projection and camera maths for the taste map (BUILD_SPEC §5.2, ported from design A's app.js).
 * Map units are Web Mercator at scale 10000 (the basemap's space); a camera is a centre plus k, the
 * screen pixels per map unit. Pure functions: no DOM, safe on the server.
 */

export const S = 10000;
const RAD = Math.PI / 180;
export const mx = (lng: number) => S * lng * RAD;
// Rounded to 0.01 map units: Math.log/Math.tan may differ in the last bit between the server's V8 and the
// browser's, and the server-rendered pins, labels and viewBox must hydrate to the same attribute strings.
export const my = (lat: number) => Math.round(-S * Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) * 100) / 100;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export type ViewKey = "home" | "europe" | "world";
export const VIEWS: Record<ViewKey, { label: string; box: readonly [number, number, number, number] }> = {
  home: { label: "RO + MD", box: [20.25, 43.55, 30.15, 48.35] },
  europe: { label: "Europe", box: [-10.5, 36.8, 31.5, 55.8] },
  world: { label: "World", box: [-128, -38, 158, 63] },
};
export const VIEW_KEYS: ViewKey[] = ["home", "europe", "world"];
export const K_MIN = 0.0045;
export const K_MAX = 1.8;

export type Cam = { cx: number; cy: number; k: number };
export type Size = { w: number; h: number };
/** The map box at 390×844 (BUILD_SPEC §5.3): the server renders for this size. */
export const NOMINAL: Size = { w: 358, h: 456 };

/** The part of the map not under its own controls (view tabs on top, chips at the bottom). */
export function visibleArea(size: Size) {
  const t = 58, b = 54;
  const bottom = Math.max(size.h - b, t + 90);
  return { w: size.w - 12, h: bottom - t, ox: 0, oy: (t + bottom) / 2 - size.h / 2 };
}

export function fit(box: readonly number[], size: Size, pad = 0.9): Cam {
  const [lng0, lat0, lng1, lat1] = box;
  const a = visibleArea(size);
  const x0 = mx(lng0), x1 = mx(lng1), y0 = my(lat1), y1 = my(lat0);
  const k = clamp(Math.min(a.w / (x1 - x0), a.h / (y1 - y0)) * pad, K_MIN, K_MAX);
  return { cx: (x0 + x1) / 2 - a.ox / k, cy: (y0 + y1) / 2 - a.oy / k, k };
}

/** Frame a set of points; capped at k 0.3 because Europe is only 1:50m. */
export function fitPoints(pts: readonly { x: number; y: number }[], size: Size, pad = 0.82): Cam {
  if (!pts.length) return fit(VIEWS.home.box, size);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const a = visibleArea(size);
  const span = Math.max(x1 - x0, (y1 - y0) * (a.w / a.h), 2600);
  const k = clamp((a.w / span) * pad, K_MIN, 0.3);
  return { k, cx: (x0 + x1) / 2 - a.ox / k, cy: (y0 + y1) / 2 - a.oy / k };
}

/** Largest pin radius in screen px at zoom k. */
export const rMax = (k: number) => clamp(Math.round((5 + 3.2 * Math.log2(k / 0.006)) * 1000) / 1000, 5, 26);
/** A pin's radius in screen px. */
export const pinPx = (fans: number, maxFans: number, k: number) => Math.max(4, rMax(k) * Math.sqrt(fans / Math.max(1, maxFans)));

export const toScreen = (x: number, y: number, cam: Cam, size: Size) => [(x - cam.cx) * cam.k + size.w / 2, (y - cam.cy) * cam.k + size.h / 2] as const;
export const toMap = (sx: number, sy: number, cam: Cam, size: Size) => [cam.cx + (sx - size.w / 2) / cam.k, cam.cy + (sy - size.h / 2) / cam.k] as const;

export function viewBoxOf(cam: Cam, size: Size): string {
  const w = size.w / cam.k, h = size.h / cam.k;
  return `${(cam.cx - w / 2).toFixed(1)} ${(cam.cy - h / 2).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`;
}

/** Level of detail: z0 world only, z1 + Europe 1:50m, z2 + Romania 1:10m and counties. */
export const lod = (k: number) => (k < 0.02 ? "z0" : k < 0.09 ? "z1" : "z2");

/** Hairlines in screen px expressed in each layer's user units (world q20, Europe q6, RO q2). */
export function strokeVars(k: number): Record<string, string> {
  return {
    "--sw-w": (0.6 / (k * 20)).toFixed(4),
    "--sw-e": (0.75 / (k * 6)).toFixed(4),
    "--sw-r": (0.8 / (k * 2)).toFixed(4),
    "--sw-c": (0.6 / (k * 2)).toFixed(4),
  };
}

/** Which preset (if any) the camera shows. */
export function viewOf(cam: Cam, size: Size): ViewKey | null {
  let best: ViewKey | null = null;
  for (const key of VIEW_KEYS) {
    const f = fit(VIEWS[key].box, size);
    if (Math.abs(Math.log(f.k / cam.k)) < 0.18 && Math.hypot(f.cx - cam.cx, f.cy - cam.cy) * cam.k < 60) best = key;
  }
  return best;
}

/** The smallest preset that holds most of the fans. */
export function bestView(pts: readonly { x: number; y: number; fans: number }[]): ViewKey {
  const total = pts.reduce((s, p) => s + p.fans, 0);
  if (total === 0) return "home";
  for (const key of ["home", "europe"] as const) {
    const [lng0, lat0, lng1, lat1] = VIEWS[key].box;
    const x0 = mx(lng0), x1 = mx(lng1), y0 = my(lat1), y1 = my(lat0);
    const inside = pts.filter((p) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1).reduce((s, p) => s + p.fans, 0);
    if (inside / total >= (key === "home" ? 0.55 : 0.7)) return key;
  }
  return "world";
}

/** Van Wijk & Nuij smooth zoom: the maths of d3.interpolateZoom. Points are [cx, cy, width in map units]. */
export function interpZoom(p0: readonly number[], p1: readonly number[]) {
  const rho = Math.SQRT2, rho2 = 2, rho4 = 4;
  const [ux0, uy0, w0] = p0, [ux1, uy1, w1] = p1, dx = ux1 - ux0, dy = uy1 - uy0, d2 = dx * dx + dy * dy;
  let at: (t: number) => [number, number, number];
  let Sv: number;
  if (d2 < 1e-12) {
    Sv = Math.log(w1 / w0) / rho;
    at = (t) => [ux0 + t * dx, uy0 + t * dy, w0 * Math.exp(rho * t * Sv)];
  } else {
    const d1 = Math.sqrt(d2);
    const b0 = (w1 * w1 - w0 * w0 + rho4 * d2) / (2 * w0 * rho2 * d1), b1 = (w1 * w1 - w0 * w0 - rho4 * d2) / (2 * w1 * rho2 * d1);
    const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
    Sv = (r1 - r0) / rho;
    at = (t) => {
      const s = t * Sv, c0 = Math.cosh(r0), u = (w0 / (rho2 * d1)) * (c0 * Math.tanh(rho * s + r0) - Math.sinh(r0));
      return [ux0 + u * dx, uy0 + u * dy, (w0 * c0) / Math.cosh(rho * s + r0)];
    };
  }
  return { at, duration: Math.abs(Sv) * 1000 };
}
