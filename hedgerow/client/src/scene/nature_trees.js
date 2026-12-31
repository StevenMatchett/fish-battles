// Trees: branching trunks grown from a seed, with sprays of leaves on the twigs.
import * as THREE from 'three';
import { decor, BOUNDS } from '@shared/map.js';
import { SITE } from './site.js';
import { TEX, LEAF, Cards, leafMaterial, leafDepth, random } from './nature_foliage.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

/** Swept tubes with bark; base flare and slight lumpiness so nothing is a clean cylinder. */
class Bark {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; }
  tube(pts, radii, seg, flare) {
    const b0 = this.p.length / 3;
    let side = V(1, 0, 0), v = 0;
    const around = Math.max(1, Math.round(radii[0] * 6.28 / 0.75));
    pts.forEach((p, k) => {
      const T = V().subVectors(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)]).normalize();
      side.addScaledVector(T, -side.dot(T)).normalize();
      const B = V().crossVectors(T, side);
      if (k) v += p.distanceTo(pts[k - 1]);
      for (let s = 0; s <= seg; s++) {
        const a = (s % seg) / seg * Math.PI * 2, root = flare ? Math.exp(-Math.max(p.y, 0) * 4.2) : 0;
        const lump = 1 + 0.07 * Math.sin(a * 3 + p.y * 1.7) + 0.045 * Math.sin(a * 5 - p.y * 3.1) + root * (0.28 + 0.2 * Math.sin(a * 5 + 1.3));
        const d = V().addScaledVector(side, Math.cos(a)).addScaledVector(B, Math.sin(a)), r = radii[k] * lump;
        this.p.push(p.x + d.x * r, p.y + d.y * r, p.z + d.z * r); this.n.push(d.x, d.y, d.z);
        this.uv.push((s / seg) * around, v / 1.5);
        const ao = flare ? 0.55 + 0.45 * Math.min(1, Math.max(p.y, 0) / 0.5) : 0.85; this.c.push(ao, ao, ao);
      }
    });
    for (let k = 0; k < pts.length - 1; k++) for (let s = 0; s < seg; s++) { const q = b0 + k * (seg + 1) + s; this.i.push(q, q + seg + 1, q + 1, q + 1, q + seg + 1, q + seg + 2); }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [k, arr, s] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.uv, 2], ['color', this.c, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(arr, s));
    // smooth normals across the lumps, except along the uv seam where the analytic ones match anyway
    g.setIndex(this.i);
    return g;
  }
}

const KINDS = [
  { seed: 11, cell: 'elm', height: 8.4, crown: 2.7, boughs: 15, r: 0.235, size: 1.18, tint: [0.94, 0.96, 0.9], rise: 0.55 },
  { seed: 29, cell: 'beech', height: 7.3, crown: 2.6, boughs: 14, r: 0.225, size: 1.12, tint: [0.9, 0.9, 0.86], rise: 0.4 },
  { seed: 47, cell: 'elm', height: 9.2, crown: 1.7, boughs: 18, r: 0.215, size: 1.0, tint: [0.86, 0.95, 0.88], rise: 1.05 },
];

/** Returns { bark, leaves, lodBark, lodLeaves }. */
function grow(kind) {
  const R = random(kind.seed), bark = new Bark(), lodBark = new Bark(), leaves = new Cards(), lod = new Cards(), tips = [];
  const line = (p, d, len, n, wob, lift) => {
    const out = [p.clone()], q = p.clone(), dir = d.clone().normalize();
    for (let i = 1; i < n; i++) { dir.add(V(R(-wob, wob), R(-wob, wob) + lift, R(-wob, wob))).normalize(); q.addScaledVector(dir, len / (n - 1)); out.push(q.clone()); }
    return out;
  };
  // the leader stands still inside its collision box up to 3.2 m, then wanders
  const top = kind.height - 1.1, trunk = [V(0, -0.15, 0)];
  for (let i = 1; i <= 13; i++) { const y = (i / 13) * top, k = Math.max(0, y - 2.6) / 5; trunk.push(V(Math.sin(y * 0.9 + kind.seed) * 0.32 * k + 0.02 * Math.sin(y * 2.3), y, Math.cos(y * 0.75 + kind.seed) * 0.3 * k)); }
  const rad = (y) => kind.r * (y < 3 ? 1 - 0.05 * y : 0.85 * Math.pow(Math.max(0, 1 - (y - 3) / (top - 2.6)), 0.8) + 0.05);
  bark.tube(trunk, trunk.map((p) => rad(p.y)), 14, true);
  lodBark.tube(trunk.filter((_, i) => i % 3 === 0), trunk.filter((_, i) => i % 3 === 0).map((p) => rad(p.y)), 5, true);
  for (let b = 0; b < kind.boughs; b++) {
    const t = Math.min(1, Math.max(0, (b + R(-0.6, 0.6)) / (kind.boughs - 1))), y = 2.75 + t * (top - 3.1), a = b * 2.4 + R(-0.35, 0.35), i = Math.min(12, Math.floor((y / top) * 13));
    const start = trunk[i].clone().lerp(trunk[i + 1], (y / top) * 13 - i);
    const len = kind.crown * (0.92 - 0.62 * Math.pow(Math.abs(t - 0.3) / 0.7, 1.7)) * R(0.8, 1.12);
    const c = line(start, V(Math.cos(a), kind.rise * R(0.7, 1.35) + t * 0.5, Math.sin(a)), len, 7, 0.16, 0.03);
    const r0 = Math.min(0.1, rad(y) * 0.6);
    bark.tube(c, c.map((_, k) => r0 * (1 - 0.8 * (k / 6))), 7, false);
    if (b % 2 === 0) lodBark.tube([c[0], c[3], c[6]], [r0 * 1.2, r0 * 0.6, 0.012], 4, false);
    tips.push([c[6], V().subVectors(c[6], c[5])], [c[4], V().subVectors(c[4], c[3])]);
    for (let k = 0; k < 6; k++) {
      const u = 1.6 + k * 0.72, j = Math.floor(u), p = c[j].clone().lerp(c[Math.min(6, j + 1)], u - j), T = V().subVectors(c[Math.min(6, j + 1)], c[j]).normalize();
      const s = V().crossVectors(T, UP).normalize().multiplyScalar(k % 2 ? 1 : -1), d = T.clone().multiplyScalar(0.55).add(s).add(V(0, R(-0.9, 1.5), 0)).normalize();
      const tw = line(p, d, len * R(0.3, 0.5), 4, 0.2, -0.02);
      bark.tube(tw, [r0 * 0.36, r0 * 0.27, r0 * 0.18, 0.006], 4, false);
      tips.push([tw[3], d], [tw[2], d], [tw[1], d]);
    }
  }
  tips.push([trunk[13], UP.clone()], [trunk[12], V(0.4, 1, 0.2)], [trunk[12], V(-0.5, 1, -0.3)], [trunk[13], V(0.2, 1, -0.6)]);

  // crown shape, for bent normals and for how deep inside the leaves a spray sits
  const box = new THREE.Box3().setFromPoints(tips.map((t) => t[0])).expandByScalar(0.45), mid = box.getCenter(V()), half = box.getSize(V()).multiplyScalar(0.5);
  const depth = (p) => Math.min(1.15, V((p.x - mid.x) / half.x, (p.y - mid.y) / half.y, (p.z - mid.z) / half.z).length());
  tips.forEach(([p, d], i) => {
    const e = depth(p), n = i % 2 === 0 ? 3 : 2;
    for (let k = 0; k < n; k++) {
      const up = d.clone().normalize().add(V(R(-1, 1), R(-0.8, 0.7), R(-1, 1))).normalize();
      const right = V().crossVectors(up, V(R(-1, 1), R(0.2, 1), R(-1, 1))).normalize();
      if (right.lengthSq() < 0.5) right.set(1, 0, 0);
      const size = kind.size * R(0.78, 1.16), v = R(0.84, 1.12), warm = R(-0.05, 0.07);
      const normal = (q, out) => { out.set((q.x - mid.x) / half.x, (q.y - mid.y) / half.y * 0.9 + 0.25, (q.z - mid.z) / half.z).normalize().multiplyScalar(0.8); out.addScaledVector(up, 0.2); };
      // light reaches the outside and the top; the middle of the crown is dim
      const s1 = (0.42 + 0.62 * e * e) * (0.82 + 0.2 * (p.y - mid.y) / half.y), s0 = s1 * 0.62;
      const card = { base: p.clone().add(V(R(-0.25, 0.25), R(-0.25, 0.25), R(-0.25, 0.25))).addScaledVector(up, -size * 0.45), nu: 1, nv: 2, up, right, w: size, h: size, cell: LEAF[kind.cell], normal, tint: [kind.tint[0] * v * (1 + warm), kind.tint[1] * v, kind.tint[2] * v * (1 - warm)], shade0: s0, shade1: s1, bend: R(0.1, 0.26), wind0: 0.35, wind1: 0.9, flip: R() < 0.5 };
      leaves.add(card);
      if (k === 0 && i % 2 === 0) lod.add({ ...card, w: size * 1.55, h: size * 1.55, base: p.clone().addScaledVector(up, -size * 0.7), nu: 1, nv: 1, bend: 0 });
    }
  });
  return { bark: bark.geometry(), leaves: leaves.geometry(), lodBark: lodBark.geometry(), lodLeaves: lod.geometry() };
}

const DETAIL = 24; // metres out to which a tree gets all its leaves
export function buildTrees(group) {
  const kinds = KINDS.map(grow), R = random(5);
  const barkMat = new THREE.MeshStandardMaterial({ map: TEX.bark, normalMap: TEX.barkN, roughness: 0.93, vertexColors: true });
  barkMat.normalScale.setScalar(1.4);
  const leafMat = leafMaterial({ map: TEX.leaves, normalMap: TEX.leavesN, thru: 0.62 }), depthMat = leafDepth(TEX.leaves);
  const near = [[], [], []], far = [[], [], []];
  const put = (list, x, y, z, s, sy = s) => list.push({ x, z, m: new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, R(0, 6.28)), V(s, sy, s)) });
  decor.filter((d) => d.type === 'tree').forEach((d) => {
    const ax = Math.abs(d.x), kind = ax < 20 || Math.abs(ax - 30) < 1 ? 2 : (Math.round(ax) + (d.x > 0 ? 1 : 0)) % 2;
    put(near[kind], d.x, 0, d.z, 1, R(0.93, 1.06));
  });
  // beyond the edge: trees standing in the far hedgerows, thick enough to close the view
  const { trees: clear, lift = () => 0, river } = SITE.far;
  const ring = (dist, step, jitter, lo, hi) => {
    for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) {
      const X = BOUNDS.x + 3 + dist, Z = BOUNDS.z + 3 + dist, L = Math.hypot((bx - ax) * X, (bz - az) * Z), n = Math.round(L / step);
      for (let i = 0; i < n; i++) { const t = (i + R(-0.35, 0.35)) / n, x = (ax + (bx - ax) * t) * X + R(-jitter, jitter), z = (az + (bz - az) * t) * Z + R(-jitter, jitter), s = R(lo, hi); if (clear(x, z)) put(far[Math.floor(R(0, 3))], x, lift(x, z) - 0.05, z, s, s * R(0.9, 1.15)); }
    }
  };
  ring(5, 9, 1.4, 0.75, 1.1); ring(17, 7.5, 3.5, 0.95, 1.4); ring(38, 10, 6, 1.1, 1.6);
  // poplars down both banks of the canal, where the view runs furthest
  if (river) for (let i = 0; i < 9; i++) for (const z of [river[1] - 2, river[2] + 2]) put(far[2], 58 + i * 9 + R(-1, 1), lift(58 + i * 9, z), z + R(-0.4, 0.4), R(1.05, 1.25), R(1.15, 1.45));
  else for (const [side, x0, x1] of [[-1, -13.6, -2.4], [1, 2.4, 13.6]]) for (let i = 0; i < 9; i++) for (const x of [x0, x1]) put(far[2], x + R(-0.4, 0.4), 0, side * (39 + i * 9 + R(-1, 1)), R(1.05, 1.25), R(1.15, 1.45));
  const add = (geo, mat, n, shadow, depth) => {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.castShadow = shadow; m.receiveShadow = shadow; m.frustumCulled = false; m.count = 0;
    if (depth) m.customDepthMaterial = depth;
    group.add(m);
    return m;
  };
  const sets = kinds.map((k, i) => ({
    near: near[i], far: far[i],
    full: [add(k.bark, barkMat, near[i].length, true), add(k.leaves, leafMat, near[i].length, true, depthMat)],
    light: [add(k.lodBark, barkMat, near[i].length, true), add(k.lodLeaves, leafMat, near[i].length, true, depthMat)],
    back: [add(k.lodBark, barkMat, far[i].length, false), add(k.lodLeaves, leafMat, far[i].length, false)],
  }));
  const fill = (meshes, list) => { for (const m of meshes) { list.forEach((t, i) => m.setMatrixAt(i, t.m)); m.count = list.length; m.visible = list.length > 0; m.instanceMatrix.needsUpdate = true; } };
  return (v) => {
    for (const s of sets) {
      // trees of the town stay in even behind the viewer: they still throw shadows
      const close = (t) => Math.hypot(t.x - v.x, t.z - v.z) < DETAIL;
      fill(s.full, s.near.filter(close)); fill(s.light, s.near.filter((t) => !close(t))); fill(s.back, s.far.filter((t) => v.sees(t.x, t.z, 6)));
    }
  };
}
