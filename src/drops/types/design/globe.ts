/**
 * The lattice globe, as plain geometry (no three.js here): struts and joints on a unit sphere for
 * each lattice weave. The 3D stage builds meshes from these; the 2D tile projects the same struts,
 * so a feed tile and the 3D installation show the same lattice.
 */
export type V3 = [number, number, number];
export type Strut = [V3, V3];

const sph = (lat: number, lon: number): V3 => [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
const norm = ([x, y, z]: V3): V3 => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

/** A great-circle arc from a to b on the unit sphere, cut into `n` straight struts (reads as curved). */
function arc(a: V3, b: V3, n: number): Strut[] {
  const pts: V3[] = [a];
  const dot = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const om = Math.acos(dot);
  for (let i = 1; i < n; i += 1) {
    const t = i / n;
    if (om < 1e-6) { pts.push(a); continue; }
    const s = Math.sin(om);
    const k0 = Math.sin((1 - t) * om) / s;
    const k1 = Math.sin(t * om) / s;
    pts.push([a[0] * k0 + b[0] * k1, a[1] * k0 + b[1] * k1, a[2] * k0 + b[2] * k1]);
  }
  pts.push(b);
  return pts.slice(1).map((p, i) => [pts[i], p] as Strut);
}

/** A curve sampled along a parametric path on the sphere. */
function path(f: (t: number) => V3, steps: number): Strut[] {
  const out: Strut[] = [];
  let prev = f(0);
  for (let i = 1; i <= steps; i += 1) { const p = f(i / steps); out.push([prev, p]); prev = p; }
  return out;
}

const LAT = (78 * Math.PI) / 180;

/**
 * The struts and the joints (where struts meet: the bulbs at night) of a lattice on the unit
 * sphere. `density` 0…1 sets how many members the lattice has.
 */
export function lattice(kind: string, density: number): { struts: Strut[]; joints: V3[] } {
  const d = Math.min(1, Math.max(0, density));
  const struts: Strut[] = [];
  const joints: V3[] = [];
  if (kind === "geodesic") {
    // An icosphere at frequency 2…4: triangles, the classic dome.
    const f = 2 + Math.round(d * 2);
    const t = (1 + Math.sqrt(5)) / 2;
    const base: V3[] = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((v) => norm(v as V3));
    const faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const key = (v: V3) => v.map((x) => x.toFixed(4)).join(",");
    const seenV = new Map<string, V3>();
    const seenE = new Set<string>();
    const vert = (v: V3) => { const k = key(v); if (!seenV.has(k)) seenV.set(k, v); return seenV.get(k)!; };
    for (const [ia, ib, ic] of faces) {
      const A = base[ia]; const B = base[ib]; const C = base[ic];
      const p = (i: number, j: number): V3 => {
        // Barycentric grid point i (towards B), j (towards C), projected onto the sphere.
        const a = 1 - (i + j) / f; const b = i / f; const c = j / f;
        return vert(norm([A[0] * a + B[0] * b + C[0] * c, A[1] * a + B[1] * b + C[1] * c, A[2] * a + B[2] * b + C[2] * c]));
      };
      const edge = (u: V3, v: V3) => {
        const k = [key(u), key(v)].sort().join("|");
        if (seenE.has(k)) return;
        seenE.add(k);
        struts.push(...arc(u, v, 2));
      };
      for (let i = 0; i < f; i += 1) for (let j = 0; j < f - i; j += 1) {
        const a = p(i, j); const b = p(i + 1, j); const c = p(i, j + 1);
        edge(a, b); edge(b, c); edge(c, a);
        if (i + j < f - 1) { const e = p(i + 1, j + 1); edge(b, e); edge(e, c); }
      }
    }
    joints.push(...seenV.values());
  } else if (kind === "meridian") {
    // A globe grid: meridians and parallels, like the lines on a map.
    const m = 8 + Math.round(d * 12);
    const p = 5 + 2 * Math.round(d * 3);
    for (let i = 0; i < m; i += 1) {
      const lon = (i / m) * Math.PI * 2;
      struts.push(...path((t) => sph(-LAT + 2 * LAT * t, lon), 18));
    }
    for (let j = 0; j < p; j += 1) {
      const lat = -LAT + (2 * LAT * (j + 0.5)) / p;
      struts.push(...path((t) => sph(lat, t * Math.PI * 2), m * 3));
      for (let i = 0; i < m; i += 1) joints.push(sph(lat, (i / m) * Math.PI * 2));
    }
    for (const lat of [-LAT, LAT]) struts.push(...path((t) => sph(lat, t * Math.PI * 2), m * 2));
  } else if (kind === "hoops") {
    // Stacked hoops on a few spines: light, airy, very readable from afar.
    const p = 7 + 2 * Math.round(d * 4);
    const spines = 4 + Math.round(d * 4);
    for (let j = 0; j < p; j += 1) {
      const lat = -LAT + (2 * LAT * j) / (p - 1);
      struts.push(...path((t) => sph(lat, t * Math.PI * 2), 40));
      for (let i = 0; i < spines; i += 1) joints.push(sph(lat, (i / spines) * Math.PI * 2));
    }
    for (let i = 0; i < spines; i += 1) {
      const lon = (i / spines) * Math.PI * 2;
      struts.push(...path((t) => sph(-LAT + 2 * LAT * t, lon), 18));
    }
  } else {
    // Diagrid (the default): two families of spirals crossing in diamonds, a woven lattice.
    const n = 8 + 2 * Math.round(d * 7);
    const twist = Math.PI * 0.75;
    for (const s of [1, -1]) for (let i = 0; i < n; i += 1) {
      const lon0 = (i / n) * Math.PI * 2;
      struts.push(...path((t) => sph(-LAT + 2 * LAT * t, lon0 + s * twist * t), 22));
    }
    // Where the two families cross: lon0_i + tw t = lon0_j − tw t (mod 2π).
    for (let i = 0; i < n; i += 1) for (let j = 0; j < n; j += 1) {
      for (let m = -2; m <= 2; m += 1) {
        const t = (((j - i) / n) * Math.PI * 2 + m * Math.PI * 2) / (2 * twist);
        if (t > 0.001 && t < 0.999) joints.push(sph(-LAT + 2 * LAT * t, (i / n) * Math.PI * 2 + twist * t));
      }
    }
    for (const lat of [-LAT, LAT]) struts.push(...path((t) => sph(lat, t * Math.PI * 2), n * 3));
  }
  return { struts, joints };
}

/**
 * The lattice weave a design gets: on the globe the Pattern choice is the weave (bulbs = the
 * geodesic dome with a bulb at every joint), the density how many members.
 */
export function latticeKind(pattern: string): string {
  return pattern === "starfield" ? "diagrid" : pattern === "sound_wave" ? "meridian" : pattern === "concentric_waves" ? "hoops" : "geodesic";
}
/** What a pattern is called on the globe. */
export const GLOBE_PATTERN: Record<string, string> = { bulbs: "Geodesic", starfield: "Diagrid", sound_wave: "Meridians", concentric_waves: "Hoops", none: "Plain" };
