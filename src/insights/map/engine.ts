import { K_MAX, K_MIN, clamp, interpZoom, type Cam, type Size } from "@/insights/map/geo";

/**
 * The taste map's gesture engine (BUILD_SPEC §5.4, ported from design A's app.js). No React and no
 * DOM it does not own: it listens on the viewport, moves one wrapper <div> with a CSS transform while
 * a gesture or fly runs, and reports the final camera with `onCommit`. React then re-renders the
 * viewBox, pins and labels and calls `settle()` in a layout effect, in the same frame.
 */
export type EngineHooks = {
  cam: () => Cam;            // the committed camera (what React rendered)
  size: () => Size;          // the viewport size React rendered for
  onCommit: (cam: Cam) => void;
  onTap: (sx: number, sy: number, clientX: number, clientY: number) => void;
  onMove: () => void;        // the user moved the map (pan, pinch, wheel)
  onHint: (text: string | null) => void;
};

export function createEngine(viewport: HTMLElement, wrapper: HTMLElement, hooks: EngineHooks) {
  const ac = new AbortController();
  const opt = { signal: ac.signal };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const live: Cam = { cx: 0, cy: 0, k: 1 };
  let moving = false, raf = 0, flyId = 0;

  const begin = () => { if (!moving) { Object.assign(live, hooks.cam()); moving = true; wrapper.dataset.moving = ""; } };
  // the basemap, pins and labels move as one composited layer; React re-renders only at the end
  function frame() {
    raf = 0;
    const com = hooks.cam(), { w, h } = hooks.size();
    const s = live.k / com.k;
    const tx = (w / 2) * (1 - s) + (com.cx - live.cx) * live.k;
    const ty = (h / 2) * (1 - s) + (com.cy - live.cy) * live.k;
    wrapper.style.transform = `translate(${tx.toFixed(1)}px,${ty.toFixed(1)}px) scale(${s.toFixed(4)})`;
  }
  const req = () => { if (!raf) raf = requestAnimationFrame(frame); };
  function commit() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; frame(); }
    if (!moving) return;
    hooks.onCommit({ ...live });
  }

  function fly(to: Cam, ms?: number): Promise<void> {
    const target = { ...to, k: clamp(to.k, K_MIN, K_MAX) };
    const id = ++flyId;
    const { w } = hooks.size();
    if (reduce.matches || !w) { flyId++; begin(); Object.assign(live, target); commit(); return Promise.resolve(); }
    begin();
    const ip = interpZoom([live.cx, live.cy, w / live.k], [target.cx, target.cy, w / target.k]);
    const dur = ms ?? clamp(ip.duration * 0.55, 260, 700);
    const t0 = performance.now();
    return new Promise((done) => {
      const step = (now: number) => {
        if (id !== flyId) return done();
        const t = Math.min(1, (now - t0) / dur), e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const [cx, cy, vw] = ip.at(e);
        live.cx = cx; live.cy = cy; live.k = w / vw;
        if (t < 1) { frame(); requestAnimationFrame(step); } else { Object.assign(live, target); commit(); done(); }
      };
      requestAnimationFrame(step);
    });
  }
  function zoomAt(f: number, sx?: number, sy?: number, animate = true) {
    const { w, h } = hooks.size();
    const px = sx ?? w / 2, py = sy ?? h / 2;
    const base = moving ? live : hooks.cam();
    const k = clamp(base.k * f, K_MIN, K_MAX);
    const wx = base.cx + (px - w / 2) / base.k, wy = base.cy + (py - h / 2) / base.k;
    const to = { k, cx: wx - (px - w / 2) / k, cy: wy - (py - h / 2) / k };
    if (animate) return void fly(to, 240);
    begin(); Object.assign(live, to); req();
  }

  // ---------- gestures: drag, pinch, cooperative wheel ----------
  type Pt = { x: number; y: number };
  const ptrs = new Map<number, Pt>();
  let g: { t0: number; moved: number; start: Cam; rect: DOMRect; pts: Pt[]; pinch: boolean } | null = null;
  viewport.addEventListener("pointerdown", (e) => {
    if ((e.target as Element).closest("button,a")) return;
    viewport.setPointerCapture?.(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    flyId++; // stop a running fly where it is
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    const start = moving ? { ...live } : { ...hooks.cam() };
    g = { t0: performance.now(), moved: 0, start, rect: g?.rect ?? viewport.getBoundingClientRect(), pts: [...ptrs.values()].map((p) => ({ ...p })), pinch: ptrs.size >= 2 };
  }, opt);
  viewport.addEventListener("pointermove", (e) => {
    if (!ptrs.has(e.pointerId) || !g) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const P = [...ptrs.values()];
    if (P.length === 1 && !g.pinch) {
      const dx = P[0].x - g.pts[0].x, dy = P[0].y - g.pts[0].y;
      g.moved = Math.max(g.moved, Math.hypot(dx, dy));
      if (g.moved < 5) return;
      if (!moving) { begin(); hooks.onMove(); viewport.dataset.dragging = ""; }
      live.cx = g.start.cx - dx / g.start.k; live.cy = g.start.cy - dy / g.start.k; live.k = g.start.k;
      req();
    } else if (P.length >= 2) {
      if (!g.pinch || g.pts.length < 2) { g = { ...g, pinch: true, start: moving ? { ...live } : { ...hooks.cam() }, pts: P.map((p) => ({ ...p })) }; return; }
      if (!moving) { begin(); hooks.onMove(); }
      const { w, h } = hooks.size();
      const d0 = Math.hypot(g.pts[0].x - g.pts[1].x, g.pts[0].y - g.pts[1].y) || 1, d1 = Math.hypot(P[0].x - P[1].x, P[0].y - P[1].y);
      const m0x = (g.pts[0].x + g.pts[1].x) / 2 - g.rect.left, m0y = (g.pts[0].y + g.pts[1].y) / 2 - g.rect.top;
      const m1x = (P[0].x + P[1].x) / 2 - g.rect.left, m1y = (P[0].y + P[1].y) / 2 - g.rect.top;
      const k = clamp(g.start.k * (d1 / d0), K_MIN, K_MAX);
      const wx = g.start.cx + (m0x - w / 2) / g.start.k, wy = g.start.cy + (m0y - h / 2) / g.start.k;
      live.k = k; live.cx = wx - (m1x - w / 2) / k; live.cy = wy - (m1y - h / 2) / k;
      g.moved = 99; req();
    }
  }, opt);
  const end = (e: PointerEvent) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (!g) return;
    if (e.type === "pointerup" && !g.pinch && g.moved < 5 && performance.now() - g.t0 < 700) {
      const r = g.rect;
      g = null;
      return hooks.onTap(e.clientX - r.left, e.clientY - r.top, e.clientX, e.clientY);
    }
    if (ptrs.size === 0) { g = null; delete viewport.dataset.dragging; commit(); }
    else if (g.pinch) g = { ...g, pinch: false, start: { ...live }, pts: [...ptrs.values()].map((p) => ({ ...p })) };
  };
  viewport.addEventListener("pointerup", end, opt);
  viewport.addEventListener("pointercancel", end, opt);
  let wheelT = 0, hintT = 0;
  viewport.addEventListener("wheel", (e) => {
    if (!(e.ctrlKey || e.metaKey)) { // cooperative: a plain wheel scrolls the page
      hooks.onHint(/Mac|iPhone|iPad/.test(navigator.userAgent) ? "Use ⌘ + scroll or pinch to zoom the map" : "Use Ctrl + scroll or pinch to zoom the map");
      clearTimeout(hintT); hintT = window.setTimeout(() => hooks.onHint(null), 1400);
      return;
    }
    e.preventDefault(); flyId++;
    if (!moving) hooks.onMove();
    const r = viewport.getBoundingClientRect();
    zoomAt(Math.exp(-e.deltaY * (e.ctrlKey && Math.abs(e.deltaY) < 30 ? 0.02 : 0.0025)), e.clientX - r.left, e.clientY - r.top, false);
    clearTimeout(wheelT); wheelT = window.setTimeout(commit, 140);
  }, { passive: false, signal: ac.signal });
  viewport.addEventListener("dblclick", (e) => {
    if ((e.target as Element).closest("button,a")) return;
    hooks.onMove();
    const r = viewport.getBoundingClientRect();
    zoomAt(2.2, e.clientX - r.left, e.clientY - r.top);
  }, opt);

  return {
    fly,
    zoomAt,
    /** Called by React in the layout effect after it rendered a committed camera. */
    settle() { if (!moving || raf) return; moving = false; delete wrapper.dataset.moving; wrapper.style.transform = ""; },
    get moving() { return moving; },
    destroy() { ac.abort(); flyId++; if (raf) cancelAnimationFrame(raf); clearTimeout(wheelT); clearTimeout(hintT); },
  };
}
export type Engine = ReturnType<typeof createEngine>;
