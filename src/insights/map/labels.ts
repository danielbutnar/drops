import { GEO_LABELS, SEAS } from "@/insights/map/basemap.gen";
import { mx, my, toMap, toScreen, type Cam, type Size } from "@/insights/map/geo";

/**
 * Greedy, collision-free label placement (BUILD_SPEC §5.5). Pure: positions are computed in screen px
 * for the committed camera and returned in map units, so React renders them inside the one <svg>.
 * Widths are estimates (Inter 600 12 px ≈ 7.1 px a character; 10 px caps ≈ 7.6 px): no measureText.
 */

export type Box = { x0: number; y0: number; x1: number; y1: number };
export type LabelPin = { key: string; city: string; x: number; y: number; r: number; fans: number; act: string | null; tie: boolean; color: string };
export type CityLabel = { key: string; x: number; y: number; anchor: "start" | "middle" | "end"; name: string; act: string | null; color: string; sel: boolean };
export type GeoLabel = { kind: "sea" | "country" | "county"; text: string; x: number; y: number };

const CHW = 7.1, ACTW = 7.6, GAP = 4;
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const distTo = (b: Box, x: number, y: number) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1));

/** The map's own controls, in screen px for a box of this size (no layout reads). */
export function controlBoxes(size: Size, peek: boolean): Box[] {
  const { w, h } = size;
  const out: Box[] = [
    { x0: 0, y0: 0, x1: Math.min(w, 252), y1: 60 },        // view tabs, top-left
    { x0: w - 110, y0: 0, x1: w, y1: 60 },                 // + and −, top-right
    { x0: w - 96, y0: h - 22, x1: w, y1: h },               // "Natural Earth"
  ];
  out.push(peek ? { x0: 0, y0: h - 56, x1: w, y1: h } : { x0: 0, y0: h - 52, x1: 210, y1: h }); // peek strip, or the off-map chip
  return out;
}

export function placeLabels(o: {
  pins: readonly LabelPin[]; cam: Cam; size: Size; selKey: string | null; act: string | null; peek: boolean;
}): { cities: CityLabel[]; geo: GeoLabel[] } {
  const { cam, size } = o;
  const wide = size.w >= 640;
  const max = wide ? 22 : 12, twoLines = wide ? 12 : 6;
  const placed: Box[] = controlBoxes(size, o.peek);
  const inside = (b: Box) => b.x0 >= 4 && b.y0 >= 4 && b.x1 <= size.w - 4 && b.y1 <= size.h - 4;
  const scr = o.pins.map((p) => { const [x, y] = toScreen(p.x, p.y, cam, size); return { p, x, y }; });
  const circles = scr.map(({ p, x, y }) => ({ key: p.key, x, y, r: p.r, b: { x0: x - p.r - 2, y0: y - p.r - 2, x1: x + p.r + 2, y1: y + p.r + 2 } }));

  // order: the selected city, the 3 biggest, the focused act's cities, then the rest by fans
  const byFans = [...scr].sort((a, b) => b.p.fans - a.p.fans);
  const top3 = new Set(byFans.slice(0, 3).map((s) => s.p.key));
  const rank = (s: (typeof scr)[number]) => (s.p.key === o.selKey ? 0 : top3.has(s.p.key) ? 1 : o.act && s.p.act === o.act ? 2 : 3);
  const order = byFans.map((s, i) => ({ s, i })).sort((a, b) => rank(a.s) - rank(b.s) || a.i - b.i).map((x) => x.s);

  const cities: CityLabel[] = [];
  for (const { p, x, y } of order) {
    if (cities.length >= max) break;
    if (x < 0 || y < 0 || x > size.w || y > size.h) continue;
    const sel = p.key === o.selKey;
    if (o.act && p.act !== o.act && !sel) continue;
    const actText = p.tie ? "TIED" : p.act ? (p.act.length > 20 ? `${p.act.slice(0, 19)}…` : p.act).toUpperCase() : null;
    const lines = actText && (cities.length < twoLines || sel) ? [true, false] : [false];
    let done = false;
    for (const two of lines) {
      const w = Math.max(p.city.length * CHW, two && actText ? actText.length * ACTW : 0) + 2, h = two ? 29 : 15;
      const d = (p.r + GAP) * 0.72; // diagonal offset: the box corner sits just off the circle
      const tries: [number, number, CityLabel["anchor"]][] = [
        [x + p.r + GAP, y - h / 2, "start"],            // right
        [x - p.r - GAP - w, y - h / 2, "end"],          // left
        [x - w / 2, y - p.r - GAP - h, "middle"],       // above
        [x - w / 2, y + p.r + GAP, "middle"],           // below
        [x + d, y - d - h, "start"],                    // above right
        [x + d, y + d, "start"],                        // below right
        [x - d - w, y - d - h, "end"],                  // above left
        [x - d - w, y + d, "end"],                      // below left
      ];
      // the selected city and the 3 biggest may sit as close to a neighbour as to their own pin, never closer
      const margin = rank({ p, x, y }) <= 1 ? 0 : 4;
      for (const [bx, by, anchor] of tries) {
        const b = { x0: bx, y0: by, x1: bx + w, y1: by + h };
        // other circles by their bounding square; the own circle by true distance (a diagonal box clears it)
        if (!inside(b) || placed.some((q) => overlaps(q, b)) || circles.some((c) => c.key !== p.key && overlaps(c.b, b))) continue;
        // a label must read as its own pin's: every other circle's edge stays at least 4 px further away than its own
        const own = distTo(b, x, y) - p.r;
        if (circles.some((c) => c.key !== p.key && distTo(b, c.x, c.y) - c.r < own + margin)) continue;
        placed.push(b);
        const ax = anchor === "start" ? b.x0 + 1 : anchor === "end" ? b.x1 - 1 : (b.x0 + b.x1) / 2;
        const [mxp, myp] = toMap(ax, b.y0 + 11.5, cam, size);
        cities.push({ key: p.key, x: mxp, y: myp, anchor, name: p.city, act: two ? actText : null, color: p.color, sel });
        done = true;
        break;
      }
      if (done) break;
    }
  }

  // geography fills the gaps: seas, countries, then counties when zoomed in on Romania
  const geo: GeoLabel[] = [];
  const cand: { kind: GeoLabel["kind"]; text: string; x: number; y: number; cw: number }[] = [];
  for (const [name, lng, lat, k0, k1] of SEAS) if (cam.k >= k0 && cam.k < k1) cand.push({ kind: "sea", text: name, x: mx(lng), y: my(lat), cw: 7 });
  for (const [, name, x, y, w] of GEO_LABELS.countries) if (w * cam.k > name.length * 8.6 + 24) cand.push({ kind: "country", text: name.toUpperCase(), x, y, cw: 8.6 });
  if (cam.k >= 0.42) for (const [, name, x, y, w] of GEO_LABELS.counties) if (w * cam.k > name.length * 6.4 + 10) cand.push({ kind: "county", text: name, x, y, cw: 6.4 });
  for (const g of cand) {
    const [x, y] = toScreen(g.x, g.y, cam, size);
    const w = g.text.length * g.cw, h = 13;
    const b = { x0: x - w / 2 - 6, y0: y - h / 2 - 3, x1: x + w / 2 + 6, y1: y + h / 2 + 3 };
    if (!inside(b) || placed.some((q) => overlaps(q, b)) || circles.some((c) => overlaps(c.b, b))) continue;
    placed.push(b);
    const [gx, gy] = toMap(x, y + 4, cam, size);
    geo.push({ kind: g.kind, text: g.text, x: gx, y: gy });
  }
  return { cities, geo };
}
