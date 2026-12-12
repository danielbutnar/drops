"use client";

/**
 * The real-time 3D garment. three.js is imported only here and only in the browser (a dynamic
 * import inside an effect: the ssr:false split), so tiles and pages that never show 3D never load
 * it. The garment is two inflated panels (front and back) built from the same silhouette the 2D
 * render uses, textured with the same drawing, lit by a small studio rig. It renders on demand:
 * frames run only while dragging, easing or coasting, so an idle viewer costs nothing.
 * Without WebGL it falls back to the 2D product shot.
 */
import clsx from "clsx";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type * as Three from "three";
import { FlatLay } from "./flat";
import { drawGarment, ensureFonts, knitCanvas, tracePath, UH, UW, type Side } from "./garment";
import { isDark, type Garment, type MerchEntry } from "./model";

const TW = 1024;
const TH = Math.round((TW * UH) / UW);
const K = 2 / UW; // unit space → world (the garment is 2 world units wide)
const SX = 150;
const SY = 165;
const MW = 160;
const MH = Math.round((MW * UH) / UW);

/** Chamfer distance (in units) from every mask cell to the silhouette's edge; 0 outside. */
function distanceField(garment: Garment, side: Side): Float32Array {
  const c = document.createElement("canvas");
  c.width = MW;
  c.height = MH;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.setTransform(MW / UW, 0, 0, MH / UH, 0, 0);
  g.beginPath();
  tracePath(g, garment, side);
  g.fillStyle = "#fff";
  g.fill();
  const alpha = g.getImageData(0, 0, MW, MH).data;
  const d = new Float32Array(MW * MH);
  const INF = 1e6;
  for (let i = 0; i < MW * MH; i += 1) d[i] = alpha[i * 4 + 3] > 127 ? INF : 0;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= MW || y >= MH ? 0 : d[y * MW + x]);
  for (let y = 0; y < MH; y += 1) for (let x = 0; x < MW; x += 1) {
    const i = y * MW + x;
    if (d[i] === 0) continue;
    d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.414, at(x + 1, y - 1) + 1.414);
  }
  for (let y = MH - 1; y >= 0; y -= 1) for (let x = MW - 1; x >= 0; x -= 1) {
    const i = y * MW + x;
    if (d[i] === 0) continue;
    d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.414, at(x - 1, y + 1) + 1.414);
  }
  const unit = UW / MW;
  for (let i = 0; i < d.length; i += 1) d[i] *= unit;
  return d;
}

/** Separable box blur, three passes (close to a Gaussian): rounds the medial-axis ridges of a
 * distance field, which otherwise show as creases (diagonals at the hem, streaks on the sleeves). */
function blur(src: Float32Array, r: number): Float32Array {
  const a = src.slice();
  const b = new Float32Array(a.length);
  const n = 2 * r + 1;
  for (let pass = 0; pass < 3; pass += 1) {
    for (let y = 0; y < MH; y += 1) {
      let acc = 0;
      for (let x = -r; x <= r; x += 1) acc += x >= 0 && x < MW ? a[y * MW + x] : 0;
      for (let x = 0; x < MW; x += 1) {
        b[y * MW + x] = acc / n;
        const add = x + r + 1; const sub = x - r;
        acc += (add < MW ? a[y * MW + add] : 0) - (sub >= 0 ? a[y * MW + sub] : 0);
      }
    }
    for (let x = 0; x < MW; x += 1) {
      let acc = 0;
      for (let y = -r; y <= r; y += 1) acc += y >= 0 && y < MH ? b[y * MW + x] : 0;
      for (let y = 0; y < MH; y += 1) {
        a[y * MW + x] = acc / n;
        const add = y + r + 1; const sub = y - r;
        acc += (add < MH ? b[add * MW + x] : 0) - (sub >= 0 ? b[sub * MW + x] : 0);
      }
    }
  }
  return a;
}

function sample(d: Float32Array, u: number, v: number) {
  const x = Math.min(MW - 1.001, Math.max(0, u * MW - 0.5));
  const y = Math.min(MH - 1.001, Math.max(0, v * MH - 0.5));
  const x0 = Math.floor(x); const y0 = Math.floor(y);
  const fx = x - x0; const fy = y - y0;
  const a = d[y0 * MW + x0]; const b = d[y0 * MW + x0 + 1];
  const c = d[(y0 + 1) * MW + x0]; const e = d[(y0 + 1) * MW + x0 + 1];
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + e * fx) * fy;
}

/** One inflated panel: deep near the middle, rounding to a seam at the silhouette, soft folds. */
function panel(T: typeof Three, garment: Garment, side: Side): Three.BufferGeometry {
  const geo = new T.PlaneGeometry(UW * K, UH * K, SX, SY);
  const raw = distanceField(garment, side);
  const soft = blur(raw, 3);
  const pos = geo.attributes.position as Three.BufferAttribute;
  for (let iy = 0; iy <= SY; iy += 1) for (let ix = 0; ix <= SX; ix += 1) {
    const i = iy * (SX + 1) + ix;
    const u = ix / SX;
    const v = iy / SY;
    const edge = sample(raw, u, v);
    if (edge <= 0) { pos.setZ(i, 0); continue; }
    // The smoothed depth, less what the blur spreads onto a straight edge (about 0.4 sigma, 9 units),
    // then pinned to zero at the silhouette so front and back still meet at the seam.
    const e = Math.min(edge / 14, 1);
    const dd = Math.max(0, sample(soft, u, v) - 9) * e * e * (3 - 2 * e);
    const ux = u * UW; const vy = v * UH;
    // A torso-like profile: a finite slope at the seam (small steps where the alpha cuts), full
    // and round through the body; the back sits a little flatter, as on an invisible mannequin.
    const t = Math.min(dd / 170, 1);
    const fold = (Math.sin((ux + vy) * 0.017) * 3 + Math.sin(ux * 0.031 - vy * 0.012) * 2) * t;
    const z = (side === "front" ? 118 : 100) * (1 - Math.pow(1 - t, 2.4)) + fold;
    pos.setZ(i, z * K);
  }
  geo.computeVertexNormals();
  if (side === "back") geo.rotateY(Math.PI);
  return geo;
}

function texture(T: typeof Three, entry: MerchEntry, side: Side, existing?: Three.CanvasTexture): Three.CanvasTexture {
  const canvas = (existing?.image as HTMLCanvasElement | undefined) ?? Object.assign(document.createElement("canvas"), { width: TW, height: TH });
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, TW, TH);
  ctx.setTransform(TW / UW, 0, 0, TH / UH, 0, 0);
  drawGarment(ctx, entry, side, { interior: false });
  if (existing) { existing.needsUpdate = true; return existing; }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

type Stage = {
  update: (entry: MerchEntry) => void;
  turnTo: (side: Side) => void;
  dispose: () => void;
};

const angleOf = (side: Side) => (side === "back" ? Math.PI : 0);

export function GarmentViewer({ entry, side, onSide, className, children }: {
  entry: MerchEntry;
  /** The side to face; changing it turns the garment. */
  side: Side;
  /** Told when a drag brings the other side round. */
  onSide?: (side: Side) => void;
  className?: string;
  /** Controls drawn inside the viewer's frame (the Front/Back switch). */
  children?: ReactNode;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const entryRef = useRef(entry);
  const sideRef = useRef(side);
  const onSideRef = useRef(onSide);
  const [mode, setMode] = useState<"loading" | "3d" | "flat">("loading");
  const [touched, setTouched] = useState(false);
  useEffect(() => { entryRef.current = entry; onSideRef.current = onSide; });

  useEffect(() => {
    let disposed = false;
    const canvas = canvasRef.current;
    const box = wrap.current;
    if (!canvas || !box) return;
    void (async () => {
      const probe = document.createElement("canvas");
      if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) { setMode("flat"); return; }
      const T = await import("three");
      if (disposed) return;
      let renderer: Three.WebGLRenderer;
      try {
        renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
      } catch {
        setMode("flat");
        return;
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.toneMapping = T.NeutralToneMapping;
      // Dark cloth needs more light to show its shape, as in a product shoot.
      const expose = (cloth: string) => { renderer.toneMappingExposure = isDark(cloth) ? 1.75 : 1.02; };
      expose(entryRef.current.color.hex);
      const scene = new T.Scene();
      const camera = new T.PerspectiveCamera(28, 1, 0.1, 50);
      scene.add(new T.HemisphereLight(0xffffff, 0x3a3a44, 1.5));
      const key = new T.DirectionalLight(0xffffff, 2.6); key.position.set(2.2, 3, 4.5); scene.add(key);
      const fill = new T.DirectionalLight(0xcfdcff, 0.55); fill.position.set(-3.5, 0.5, 2.5); scene.add(fill);
      const rim = new T.DirectionalLight(0xffe3cc, 1.1); rim.position.set(-1.5, 2.5, -4); scene.add(rim);

      const knit = new T.CanvasTexture(knitCanvas());
      knit.wrapS = knit.wrapT = T.RepeatWrapping;
      knit.repeat.set(30, 33);
      const material = (map: Three.Texture) => new T.MeshStandardMaterial({ map, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.9, metalness: 0, bumpMap: knit, bumpScale: 0.45 });

      const group = new T.Group();
      scene.add(group);
      let garment = entryRef.current.garment;
      let frontGeo = panel(T, garment, "front");
      let backGeo = panel(T, garment, "back");
      const frontTex = texture(T, entryRef.current, "front");
      const backTex = texture(T, entryRef.current, "back");
      const front = new T.Mesh(frontGeo, material(frontTex));
      const back = new T.Mesh(backGeo, material(backTex));
      group.add(front, back);

      // Soft contact shadow on the floor.
      const sc = document.createElement("canvas"); sc.width = 256; sc.height = 128;
      const sg = sc.getContext("2d")!;
      const grad = sg.createRadialGradient(128, 64, 0, 128, 64, 128);
      grad.addColorStop(0, "rgba(0,0,0,0.55)"); grad.addColorStop(1, "rgba(0,0,0,0)");
      sg.fillStyle = grad; sg.fillRect(0, 0, 256, 128);
      const shadow = new T.Mesh(new T.PlaneGeometry(2.4, 0.7), new T.MeshBasicMaterial({ map: new T.CanvasTexture(sc), transparent: true, depthWrite: false }));
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = -1.22;
      scene.add(shadow);

      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let rot = angleOf(sideRef.current) - (reduce ? 0 : 0.7);
      let target: number | null = reduce ? null : angleOf(sideRef.current);
      let vel = 0;
      let dragging = false;
      let lastX = 0;
      let raf = 0;
      let facing: Side = sideRef.current;

      const fit = () => {
        const w = box.clientWidth; const h = box.clientHeight;
        if (w < 2 || h < 2) return;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        const t = Math.tan((camera.fov * Math.PI) / 360);
        const dist = Math.max(2.62 / 2 / t, 2.3 / 2 / (t * camera.aspect)) + 0.25;
        camera.position.set(0, 0.08, dist);
        camera.lookAt(0, -0.04, 0);
        camera.updateProjectionMatrix();
      };
      let last = 0;
      const frame = (time: number) => {
        raf = 0;
        // Time-based easing and inertia: the same feel at 30, 60 or 120 frames a second.
        const steps = last ? Math.min((time - last) / 16.7, 6) : 1;
        last = dragging || target !== null || vel !== 0 ? time : 0;
        if (!dragging) {
          if (target !== null) {
            rot += (target - rot) * (1 - Math.pow(1 - 0.14, steps));
            if (Math.abs(target - rot) < 0.003) { rot = target; target = null; }
          } else if (Math.abs(vel) >= 0.012) {
            rot += vel * steps; vel *= Math.pow(0.93, steps);
          } else {
            // When the spin runs out, settle on the nearer face: a garment is shown front or back,
            // never edge-on.
            vel = 0;
            const face = Math.round(rot / Math.PI) * Math.PI;
            if (Math.abs(face - rot) > 0.003) target = face;
          }
        }
        group.rotation.y = rot;
        const now: Side = Math.cos(rot) >= 0 ? "front" : "back";
        if (now !== facing) { facing = now; onSideRef.current?.(now); }
        renderer.render(scene, camera);
        if (dragging || target !== null || vel !== 0) raf = requestAnimationFrame(frame);
        else last = 0;
      };
      const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

      const down = (e: PointerEvent) => { dragging = true; lastX = e.clientX; target = null; vel = 0; canvas.setPointerCapture(e.pointerId); setTouched(true); kick(); };
      const move = (e: PointerEvent) => { if (!dragging) return; const dx = e.clientX - lastX; lastX = e.clientX; vel = dx * 0.0105; rot += vel; kick(); };
      const up = () => { dragging = false; kick(); };
      canvas.addEventListener("pointerdown", down);
      canvas.addEventListener("pointermove", move);
      canvas.addEventListener("pointerup", up);
      canvas.addEventListener("pointercancel", up);
      const lost = (e: Event) => { e.preventDefault(); setMode("flat"); };
      canvas.addEventListener("webglcontextlost", lost);
      const ro = new ResizeObserver(() => { fit(); kick(); });
      ro.observe(box);
      fit();

      stage.current = {
        update: (next) => {
          if (next.garment !== garment) {
            garment = next.garment;
            frontGeo.dispose(); backGeo.dispose();
            frontGeo = panel(T, garment, "front"); backGeo = panel(T, garment, "back");
            front.geometry = frontGeo; back.geometry = backGeo;
          }
          expose(next.color.hex);
          texture(T, next, "front", frontTex);
          texture(T, next, "back", backTex);
          kick();
        },
        turnTo: (s) => {
          // The side a drag just brought round is reported back as a prop: don't fight the spin.
          if (s === facing) return;
          const want = angleOf(s);
          const delta = Math.atan2(Math.sin(want - rot), Math.cos(want - rot));
          target = rot + delta; vel = 0; kick();
        },
        dispose: () => {
          cancelAnimationFrame(raf);
          ro.disconnect();
          canvas.removeEventListener("pointerdown", down);
          canvas.removeEventListener("pointermove", move);
          canvas.removeEventListener("pointerup", up);
          canvas.removeEventListener("pointercancel", up);
          canvas.removeEventListener("webglcontextlost", lost);
          frontGeo.dispose(); backGeo.dispose(); frontTex.dispose(); backTex.dispose(); knit.dispose();
          (front.material as Three.Material).dispose(); (back.material as Three.Material).dispose();
          renderer.dispose();
          renderer.forceContextLoss();
        },
      };
      setMode("3d");
      kick();
      // The prints use webfonts that may still be loading: redraw once they are in.
      void ensureFonts().then(() => { if (!disposed) stage.current?.update(entryRef.current); });
    })();
    return () => { disposed = true; stage.current?.dispose(); stage.current = null; };
  }, []);

  const sig = JSON.stringify(entry);
  useEffect(() => { stage.current?.update(entryRef.current); }, [sig]);
  useEffect(() => { sideRef.current = side; stage.current?.turnTo(side); }, [side]);

  return (
    <div ref={wrap} className={clsx("relative h-full w-full overflow-hidden", className)} data-testid="merch-3d" data-mode={mode}
      style={{ background: isDark(entry.color.hex) ? "radial-gradient(120% 90% at 50% 38%, #45454f, #18181d)" : "radial-gradient(120% 90% at 50% 38%, #2b2b33, #0c0c0f)" }}>
      {mode !== "3d" ? <FlatLay entry={entry} sides={[side]} className="absolute inset-0" /> : null}
      <canvas ref={canvasRef} aria-label={`${entry.color.name} ${entry.garment} in 3D: drag to turn it`} role="img"
        className={clsx("absolute inset-0 h-full w-full touch-pan-y select-none", mode === "3d" ? "cursor-grab active:cursor-grabbing" : "invisible")} />
      {mode === "3d" && !touched ? (
        <span aria-hidden className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-pill bg-art-chip px-3 py-1 text-caption text-cream">Drag to turn</span>
      ) : null}
      {children}
    </div>
  );
}
