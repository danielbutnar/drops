/**
 * The design as a real object on a 3D stage, on the shared engine (shared/stage3d): the 14 m
 * entrance sign, or the lattice globe (inspired by the festival's installation, not a replica).
 * One face canvas (face.ts) dresses both; the globe's lattice follows the design's pattern and
 * density, its nodes the glow and the light. Dusk or night, five camera shots, drag to look
 * around (springs back on touch), render on demand: an idle stage draws nothing.
 */
import type * as Three from "three";
import { createRig, type Engine, type Pose, type Rig, type Vec3 } from "@/drops/types/shared/stage3d";
import { hash } from "@/drops/types/shared/text";
import { beatAt, drawSign } from "./face";
import { lattice, latticeKind } from "./globe";
import { aspectOf, MODELS, type DesignEntry, type ObjectModel } from "./model";

export type ShotKey = "hero" | "far" | "close" | "side" | "drone";
export type TimeOfDay = "dusk" | "night";
type Shot = { label: string; target: Vec3; r: number; theta: number; phi: number; fov: number };

const SIGN_SHOTS: Record<ShotKey, Shot> = {
  hero: { label: "Hero", target: [0, 5.7, 0], r: 21, theta: 0.18, phi: 84, fov: 36 },
  far: { label: "Road · 100 m", target: [0, 6.3, 0], r: 100, theta: 0.04, phi: 92.6, fov: 11 },
  close: { label: "Gate", target: [0, 6.2, 0], r: 13, theta: -0.42, phi: 108, fov: 50 },
  side: { label: "Side", target: [0.6, 5.8, 0], r: 22, theta: 0.98, phi: 92, fov: 36 },
  drone: { label: "Drone", target: [0, 4.4, 0], r: 36, theta: -0.55, phi: 60, fov: 34 },
};
const R = 8;
const CY = R + 1.4;
const GLOBE_SHOTS: Record<ShotKey, Shot> = {
  hero: { label: "Hero", target: [0, CY, 0], r: 34, theta: 0.15, phi: 86, fov: 40 },
  far: { label: "Crowd · 60 m", target: [0, CY + 0.2, 0], r: 60, theta: 0.05, phi: 90, fov: 24 },
  close: { label: "Up close", target: [0, CY, 9.6], r: 14, theta: -0.25, phi: 96, fov: 50 },
  side: { label: "Side", target: [0, CY, 0], r: 34, theta: 0.95, phi: 86, fov: 40 },
  drone: { label: "Drone", target: [0, 7, 0], r: 50, theta: -0.5, phi: 58, fov: 36 },
};
export const SHOTS: Record<ObjectModel, Record<ShotKey, Shot>> = { sign: SIGN_SHOTS, globe: GLOBE_SHOTS, stage: SIGN_SHOTS };
export const SHOT_KEYS: ShotKey[] = ["hero", "far", "close", "side", "drone"];

const deg = (x: number) => (x * Math.PI) / 180;
const poseOf = (s: Shot): Pose => ({ yaw: s.theta, pitch: deg(90 - s.phi), dist: s.r, fov: s.fov, target: [...s.target] as Vec3 });

const SKIES = {
  dusk: { stops: [[0, "#101233"], [0.36, "#2a2457"], [0.47, "#6b4a7a"], [0.5, "#c9826a"], [0.515, "#1b1a2c"], [1, "#0c0c14"]] as [number, string][], fog: 0x241f36, hemi: 0.9, key: 0.55, stars: 0.25, sea: 0x141a2e },
  night: { stops: [[0, "#03040a"], [0.4, "#090b1a"], [0.49, "#17183a"], [0.5, "#2a2550"], [0.515, "#08080e"], [1, "#050507"]] as [number, string][], fog: 0x0c0c1a, hemi: 0.32, key: 0.35, stars: 0.9, sea: 0x0a0d18 },
};


export type Scene3D = {
  setDesign: (d: DesignEntry) => void;
  setName: (name: string) => void;
  setTime: (t: TimeOfDay) => void;
  shot: (key: ShotKey, ms?: number) => void;
  shotNow: (key: ShotKey) => void;
  powerOn: () => void;
  /** Draw calls in the last frame (the perf budget). */
  calls: () => number;
  rig: Rig;
  dispose: () => void;
};

const canvasOf = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: w, height: h });

export function buildScene(e: Engine, opts: {
  model: ObjectModel; design: DesignEntry; text: string; aspect: string;
  time?: TimeOfDay; shot?: ShotKey; spring?: boolean; zoom?: boolean; onTouched?: () => void;
}): Scene3D {
  const { T, scene, renderer } = e;
  const model: ObjectModel = opts.model === "globe" ? "globe" : "sign";
  const shots = SHOTS[model];
  let design = opts.design;
  let time: TimeOfDay = opts.time ?? "dusk";
  let plaqueName = "";
  const aspect = aspectOf(opts.aspect);
  const reduced = e.reduced;
  const low = e.low || window.innerWidth < 768;

  scene.fog = new T.Fog(0x241f36, 70, 420);
  e.camera.near = 0.1; e.camera.far = 1200; e.camera.updateProjectionMatrix();

  // Sky dome and stars.
  const skyC = canvasOf(4, 512);
  const skyTex = new T.CanvasTexture(skyC); skyTex.colorSpace = T.SRGBColorSpace;
  const sky = new T.Mesh(new T.SphereGeometry(600, 32, 24), new T.MeshBasicMaterial({ map: skyTex, side: T.BackSide, fog: false, depthWrite: false, toneMapped: false }));
  scene.add(sky);
  const sp: number[] = [];
  for (let i = 0; i < 700; i += 1) {
    const v = hash(`star${i}`);
    const a = ((v % 1000) / 1000) * Math.PI * 2;
    const el = deg(4 + (((v >>> 10) % 1000) / 1000) * 80);
    sp.push(560 * Math.cos(el) * Math.sin(a), 560 * Math.sin(el), 560 * Math.cos(el) * Math.cos(a));
  }
  const starGeo = new T.BufferGeometry();
  starGeo.setAttribute("position", new T.Float32BufferAttribute(sp, 3));
  const starMat = new T.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.3, fog: false });
  scene.add(new T.Points(starGeo, starMat));

  // Sea and sand.
  const seaMat = new T.MeshStandardMaterial({ color: 0x141a2e, roughness: 0.62, metalness: 0.05 });
  const sea = new T.Mesh(new T.PlaneGeometry(2400, 2400), seaMat);
  sea.rotation.x = -Math.PI / 2; sea.position.y = -0.04; scene.add(sea);
  const sandC = canvasOf(256, 256);
  { const g = sandC.getContext("2d")!; const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, "#fff"); r.addColorStop(0.72, "#fff"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 256, 256); }
  const sand = new T.Mesh(new T.CircleGeometry(model === "globe" ? 80 : 70, 64), new T.MeshStandardMaterial({ color: 0x5a4a3c, roughness: 1, transparent: true, alphaMap: new T.CanvasTexture(sandC) }));
  sand.rotation.x = -Math.PI / 2; sand.position.set(0, 0, model === "globe" ? 6 : 18); scene.add(sand);

  // The face: one canvas, sized to the aspect, smaller on phones.
  const FW = low ? 1024 : aspect >= 3 ? 1600 : 1024;
  const faceC = canvasOf(FW, Math.max(64, Math.round(FW / aspect)));
  const faceTex = new T.CanvasTexture(faceC); faceTex.colorSpace = T.SRGBColorSpace; faceTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const faceMat = new T.MeshBasicMaterial({ map: faceTex, toneMapped: false, side: T.DoubleSide });

  const metal = new T.MeshStandardMaterial({ color: 0x1a1a20, roughness: 0.42, metalness: 0.7 });
  const plaqueC = canvasOf(1024, 320);
  const plaqueTex = new T.CanvasTexture(plaqueC); plaqueTex.colorSpace = T.SRGBColorSpace;
  const plaque = new T.Mesh(new T.PlaneGeometry(1.6, 0.5), new T.MeshStandardMaterial({ map: plaqueTex, roughness: 0.5, metalness: 0.3 }));

  // Soft light: the glow texture for the pool on the ground and the halo.
  const glowC = canvasOf(256, 256);
  { const g = glowC.getContext("2d")!; const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.45, "rgba(255,255,255,.35)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 256, 256); }
  const glowTex = new T.CanvasTexture(glowC);
  const spill = new T.PointLight(0xffffff, 180, 60, 1.6);
  const pool = new T.Mesh(new T.PlaneGeometry(26, 14), new T.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.28, blending: T.AdditiveBlending, depthWrite: false }));
  pool.rotation.x = -Math.PI / 2;
  // A sprite always faces the camera: no edge-on streak.
  const halo = new T.Sprite(new T.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0.16, blending: T.AdditiveBlending, depthWrite: false, fog: false }));

  // Globe-only parts.
  let struts: Three.InstancedMesh | null = null;
  let nodes: Three.InstancedMesh | null = null;
  let nodeDirs: Vec3[] = [];
  let latticeKey = "";
  let ring: Three.Group | null = null;
  const strutMat = new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.45, metalness: 0.55, roughness: 0.35 });
  const nodeMat = new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const globe = new T.Group();

  if (model === "sign") {
    const fh = 14 / aspect; const Y = Math.max(fh / 2 + 3.5, 6.7);
    const cabinet = new T.Mesh(new T.BoxGeometry(14 + 0.6, fh + 0.6, 0.5), metal);
    cabinet.position.set(0, Y, 0); scene.add(cabinet);
    const face = new T.Mesh(new T.PlaneGeometry(14, fh), faceMat);
    face.position.set(0, Y, 0.256); scene.add(face);
    const footMat = new T.MeshStandardMaterial({ color: 0x2c2a2a, roughness: 0.95 });
    for (const x of [-4.8, 4.8]) {
      const ph = Y - fh / 2 - 0.3;
      const post = new T.Mesh(new T.BoxGeometry(0.42, ph, 0.42), metal);
      post.position.set(x, ph / 2, -0.05); scene.add(post);
      const foot = new T.Mesh(new T.BoxGeometry(1.3, 0.45, 1.3), footMat);
      foot.position.set(x, 0.22, -0.05); scene.add(foot);
    }
    plaque.position.set(-4.8, 1.7, 0.17); scene.add(plaque);
    spill.position.set(0, Y - 0.4, 2.2);
    pool.position.set(0, 0.03, 4.5);
    halo.scale.set(14 * 1.55, fh * 3.2, 1); halo.position.set(0, Y, 0.3);
  } else {
    globe.position.y = CY; scene.add(globe);
    // The letter band: the 5:1 face wrapped round a ring through the globe, centred on the front.
    // A long word (HACKSTAGE) keeps the band within ~100° so every letter faces the hero camera:
    // the band gets lower rather than wrapping further round.
    const RB = R * 1.2; const MAX_ARC = 1.75; const BH = Math.min(2.6, (MAX_ARC * RB) / aspect); const arc = (BH * aspect) / RB;
    ring = new T.Group();
    const band = new T.Mesh(new T.CylinderGeometry(RB, RB, BH, 96, 1, true, -arc / 2, arc), faceMat);
    ring.add(band);
    for (const y of [-BH / 2, BH / 2]) {
      const rail = new T.Mesh(new T.TorusGeometry(RB, 0.08, 6, 160), strutMat);
      rail.rotation.x = Math.PI / 2; rail.position.y = y; ring.add(rail);
    }
    globe.add(ring);
    const plinth = new T.Mesh(new T.CylinderGeometry(3.4, 4, 1.4, 48), new T.MeshStandardMaterial({ color: 0x1a1a20, roughness: 0.7, metalness: 0.2 }));
    plinth.position.y = 0.7; scene.add(plinth);
    // On the plinth's sloped face: r(y) = 4 − 0.6·y/1.4, leaning back with it.
    plaque.position.set(0, 0.72, 4 - (0.6 * 0.72) / 1.4 + 0.03); plaque.rotation.x = -Math.atan(0.6 / 1.4); scene.add(plaque);
    spill.position.set(0, CY, RB + 2);
    pool.scale.set(1.4, 2, 1); pool.position.set(0, 0.03, 2);
    halo.scale.set(26, 26, 1); halo.position.set(0, CY, -2);
  }
  scene.add(spill, pool, halo);

  // Scale figures: faceless, 1.7–1.8 m, set back so they read as people, not props.
  const figMat = new T.MeshStandardMaterial({ color: 0x08080b, roughness: 1 });
  const figs: [number, number, number][] = model === "globe" ? [[-4.5, 11, 1.8], [5.2, 12.5, 1.7], [2.4, 15, 1.75]] : [[-3.4, 6.2, 1.8], [4.1, 7.4, 1.7], [-5.6, 9.5, 1.75]];
  for (const [x, z, h] of figs) {
    const body = h - 0.34;
    const fig = new T.Mesh(new T.CapsuleGeometry(0.2, body - 0.4, 4, 10), figMat);
    fig.scale.set(1.25, 1, 0.75); fig.position.set(x, body / 2, z); scene.add(fig);
    const head = new T.Mesh(new T.SphereGeometry(0.12, 14, 10), figMat); head.position.set(x, h - 0.13, z); scene.add(head);
  }

  const hemi = new T.HemisphereLight(0x8a86c0, 0x1a140f, 0.9); scene.add(hemi);
  const key = new T.DirectionalLight(0xffb48a, 1.1); key.position.set(-30, 8, -60); scene.add(key);
  const fill = new T.DirectionalLight(0x9aa6ff, 0.25); fill.position.set(20, 30, 40); scene.add(fill);

  const buildLattice = () => {
    if (model !== "globe") return;
    const kind = latticeKind(design.pattern.kind);
    const k = `${kind}|${design.pattern.density.toFixed(2)}|${design.shape.stroke}`;
    if (k === latticeKey) return;
    latticeKey = k;
    if (struts) { globe.remove(struts); struts.geometry.dispose(); struts.dispose(); }
    if (nodes) { globe.remove(nodes); nodes.geometry.dispose(); nodes.dispose(); }
    const { struts: list, joints } = lattice(kind, design.pattern.density);
    const radius = 0.05 + design.shape.stroke * 0.005;
    struts = new T.InstancedMesh(new T.CylinderGeometry(radius, radius, 1, 6, 1, true), strutMat, list.length);
    const m = new T.Matrix4(); const q = new T.Quaternion(); const up = new T.Vector3(0, 1, 0);
    const a = new T.Vector3(); const b = new T.Vector3(); const dir = new T.Vector3(); const mid = new T.Vector3(); const sc = new T.Vector3();
    list.forEach(([p0, p1], i) => {
      a.set(p0[0] * R, p0[1] * R, p0[2] * R); b.set(p1[0] * R, p1[1] * R, p1[2] * R);
      dir.subVectors(b, a); const len = dir.length(); dir.normalize();
      mid.addVectors(a, b).multiplyScalar(0.5);
      q.setFromUnitVectors(up, dir); sc.set(1, len + radius, 1);
      struts!.setMatrixAt(i, m.compose(mid, q, sc));
    });
    struts.instanceMatrix.needsUpdate = true;
    globe.add(struts);
    nodeDirs = joints;
    nodes = new T.InstancedMesh(new T.SphereGeometry(0.16, 10, 8), nodeMat, joints.length);
    const one = new T.Vector3(1, 1, 1); const id = new T.Quaternion();
    joints.forEach((j, i) => { nodes!.setMatrixAt(i, m.compose(a.set(j[0] * R, j[1] * R, j[2] * R), id, one)); nodes!.setColorAt(i, new T.Color(1, 1, 1)); });
    nodes.instanceMatrix.needsUpdate = true;
    globe.add(nodes);
  };

  const paintSky = () => {
    const sk = SKIES[time];
    const g = skyC.getContext("2d")!; const gr = g.createLinearGradient(0, 0, 0, 512);
    for (const [o, c] of sk.stops) gr.addColorStop(o, c);
    g.fillStyle = gr; g.fillRect(0, 0, 4, 512); skyTex.needsUpdate = true;
    (scene.fog as Three.Fog).color.setHex(sk.fog);
    hemi.intensity = sk.hemi; key.intensity = sk.key; key.color.setHex(time === "night" ? 0x8f9cff : 0xffb48a);
    starMat.opacity = sk.stars; seaMat.color.setHex(sk.sea);
  };
  const paintPlaque = () => {
    const g = plaqueC.getContext("2d")!;
    g.fillStyle = "#cfc8b8"; g.fillRect(0, 0, 1024, 320); g.fillStyle = "#2a2724"; g.textAlign = "center";
    g.font = "600 64px Inter, sans-serif"; g.fillText(plaqueName ? `„${plaqueName}”` : "Your design", 512, 140, 960);
    g.font = "400 44px Inter, sans-serif"; g.fillText("designed by @you and the fans", 512, 230, 960);
    plaqueTex.needsUpdate = true;
  };
  const live = () => !reduced && design.animation.kind !== "none";
  const paintFace = (t = 0) => {
    const ctx = faceC.getContext("2d");
    if (ctx) drawSign(ctx, faceC.width, faceC.height, design, opts.text, t, live());
    faceTex.needsUpdate = true;
  };
  const paintNodes = (t: number) => {
    if (!nodes) return;
    nodes.visible = design.pattern.kind !== "none";
    const glow = new T.Color(design.colors.glow);
    const anim = live() ? design.animation.kind : "none";
    const { ph, beat } = beatAt(design, t, live());
    const c = new T.Color();
    nodeDirs.forEach(([x, y, z], i) => {
      let k = 1;
      if (anim === "pulse" || anim === "bpm_sync") k = 0.55 + 0.45 * beat;
      else if (anim === "orbit") { const lon = Math.atan2(x, z); const d = Math.abs(Math.atan2(Math.sin(lon - ph * Math.PI * 2), Math.cos(lon - ph * Math.PI * 2))); k = 0.35 + 0.65 * Math.max(0, 1 - d / 1.2); }
      else if (anim === "scan") { const band = ph * 2.4 - 1.2; k = 0.35 + 0.65 * Math.max(0, 1 - Math.abs(y - band) / 0.35); }
      else if (anim === "wave") k = 0.55 + 0.45 * Math.sin(Math.atan2(x, z) * 3 + y * 4 - ph * Math.PI * 2);
      nodes!.setColorAt(i, c.copy(glow).multiplyScalar(k * (time === "night" ? 1 : 0.7)));
    });
    if (nodes.instanceColor) nodes.instanceColor.needsUpdate = true;
  };
  const tint = () => {
    const c = new T.Color(design.colors.glow).lerp(new T.Color(design.colors.primary), 0.35);
    spill.color.copy(c); (pool.material as Three.MeshBasicMaterial).color.copy(c); halo.material.color.copy(c);
    spill.intensity = time === "night" ? 260 : 150;
    (pool.material as Three.MeshBasicMaterial).opacity = time === "night" ? 0.34 : 0.2;
    halo.material.opacity = model === "globe" ? (time === "night" ? 0.22 : 0.1) : time === "night" ? 0.2 : 0.12;
    strutMat.color.set(design.colors.accent); strutMat.emissive.set(design.colors.accent);
    strutMat.emissiveIntensity = time === "night" ? 1.1 : 0.45;
    if (ring) ring.rotation.z = -deg(design.shape.kind === "ellipse_ring" ? design.shape.tilt_deg : 0) * 0.8;
  };

  // The camera: spherical round a target; shots ease, a drag orbits (and springs back on touch).
  const rig = createRig(e, {
    mode: "orbit", pose: poseOf(shots[opts.shot ?? "hero"]), spring: opts.spring, zoom: opts.zoom ?? !opts.spring,
    yawLimit: [-1.3, 1.3], pitchLimit: [deg(-22), deg(34)], distLimit: [9, 110], pitchDrag: !opts.spring,
    // A narrow box widens the lens just enough for the object: the 14 m sign needs more width than the globe.
    minY: 0.6, minAspect: model === "globe" ? 0.9 : 1.25, sensitivity: 0.006, onTouched: opts.onTouched,
  });

  // Ambient: the engine wakes for the live light at most every 33 ms (50 ms low-end), not every vsync;
  // a drag still renders at full rate. The 4 ms slack keeps a vsync-aligned wake from skipping a paint.
  let lastFace = 0;
  const stopLive = e.animate((now) => {
    if (!live()) return false;
    if (now - lastFace >= (low ? 50 : 33) - 4) { paintFace(now / 1000); paintNodes(now / 1000); lastFace = now; }
    return true;
  }, { ambient: true });

  buildLattice(); paintSky(); paintFace(); paintNodes(0); paintPlaque(); tint(); e.kick();


  return {
    setDesign: (d) => { design = d; buildLattice(); paintFace(performance.now() / 1000); paintNodes(performance.now() / 1000); tint(); e.kick(); },
    setName: (n) => { plaqueName = n; paintPlaque(); e.kick(); },
    setTime: (t) => { time = t; paintSky(); paintNodes(performance.now() / 1000); tint(); e.kick(); },
    shot: (k, ms = 1100) => { rig.home(poseOf(shots[k])); rig.go(poseOf(shots[k]), ms); },
    shotNow: (k) => { rig.home(poseOf(shots[k])); rig.set(poseOf(shots[k])); },
    powerOn: () => {
      // The made-public moment: the face switches on with two flickers (instant under reduced motion).
      const t0 = performance.now(); const steps: [number, number][] = [[0, 0], [180, 0.9], [260, 0.15], [420, 1], [480, 0.4], [700, 1]];
      const stop = e.animate((now) => {
        const t = now - t0; let k = 1;
        for (const [at, v] of steps) if (t >= at) k = v;
        faceMat.color.setScalar(reduced ? 1 : k); halo.visible = k > 0.5;
        if (t >= 720 || reduced) { faceMat.color.setScalar(1); halo.visible = true; stop(); return false; }
        return true;
      });
    },
    // The last frame's draw calls (info resets at the start of each render).
    calls: () => renderer.info.render.calls,
    rig,
    dispose: () => { stopLive(); rig.dispose(); },
  };
}

/** The label for a shot of this object ("Road · 100 m", "Crowd · 60 m"). */
export const shotLabel = (model: ObjectModel, k: ShotKey) => SHOTS[model === "globe" ? "globe" : "sign"][k].label;
export const lockLabel = (model: ObjectModel) => MODELS[model].lock;
