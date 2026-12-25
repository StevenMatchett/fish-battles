// Saint-Merle's buildings, streets and props, made from the shared box list and decor list.
import * as THREE from 'three';
import { boxes, decor } from '@shared/map.js';
import { bx, cyl, ball, merge, paint, place } from './build.js';
import { material, scaleOf, fitOf } from './materials.js';

// ---------------------------------------------------------------- boxes -> geometry
const FACES = [
  // normal, corner order; u/v axis picks
  [[1, 0, 0], [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], 2, 1], [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], 2, 1],
  [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], 0, 2], [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], 0, 2],
  [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], 0, 1], [[0, 0, -1], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], 0, 1],
];
class Bucket {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; }
  quad(pts, normal, uvs, shades) {
    const b = this.p.length / 3;
    pts.forEach((p, k) => { this.p.push(...p); this.n.push(...normal); this.uv.push(...uvs[k]); this.c.push(shades[k], shades[k], shades[k]); });
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  mesh(key) {
    const g = new THREE.BufferGeometry();
    for (const [name, arr, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.uv, 2], ['color', this.c, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(arr, n));
    g.setIndex(this.i);
    const m = new THREE.Mesh(g, material(key));
    m.castShadow = !['grass', 'mud', 'cobble'].includes(key);
    m.receiveShadow = true;
    return m;
  }
}

export function buildTown() {
  const buckets = {};
  const B = (k) => (buckets[k] ||= new Bucket());
  for (const b of boxes) {
    if (b.m === 'none') continue;
    const scale = scaleOf(b.m), fit = fitOf(b.m);
    const lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1];
    for (const [normal, corners, ua, va] of FACES) {
      if (normal[1] < 0 && b.y0 <= 0) continue; // never seen
      const pts = corners.map((c) => c.map((q, k) => (q ? hi[k] : lo[k])));
      const uvs = pts.map((p, k) => (fit ? [[0, 0], [1, 0], [1, 1], [0, 1]][k] : [p[ua] / scale, p[va] / scale]));
      // cheap grounding: walls darken towards the floor
      const shades = pts.map((p) => (normal[1] ? 1 : p[1] < 0.05 ? 0.74 : p[1] < 1.2 ? 0.93 : 1));
      B(b.m).quad(pts, normal, uvs, shades);
    }
  }
  const extras = []; // vertex-coloured odds and ends
  const V = (x, y, z) => [x, y, z];
  for (const d of decor) {
    const at = (geo) => { geo.rotateY(d.rot); geo.translate(d.x, d.y, d.z); extras.push(geo); };
    if (d.type === 'gable') {
      // slopes run along the ridge; built in world axes (a half turn changes nothing)
      const o = 0.5, alongX = d.ridge === 'x';
      const L = (alongX ? d.w : d.d) / 2, W = (alongX ? d.d : d.w) / 2, k = d.h / W, drop = o * k;
      const P = (l, w, y) => (alongX ? V(d.x + l, d.y + y, d.z + w) : V(d.x + w, d.y + y, d.z + l));
      const len = Math.hypot(W + o, d.h + drop), sc = scaleOf('roof'), nl = Math.hypot(1, k);
      for (const side of [1, -1]) {
        let pts = [P(-L - o, side * (W + o), -drop), P(L + o, side * (W + o), -drop), P(L + o, 0, d.h), P(-L - o, 0, d.h)];
        let uvs = [[0, 0], [(2 * L + 2 * o) / sc, 0], [(2 * L + 2 * o) / sc, len / sc], [0, len / sc]];
        if ((side < 0) === alongX) { pts = [pts[1], pts[0], pts[3], pts[2]]; uvs = [uvs[1], uvs[0], uvs[3], uvs[2]]; }
        const n = alongX ? V(0, 1 / nl, (side * k) / nl) : V((side * k) / nl, 1 / nl, 0);
        B('roof').quad(pts, n, uvs, [0.9, 0.9, 1, 1]);
        B('roof').quad([...pts].reverse(), n.map((q) => -q), [...uvs].reverse(), [0.45, 0.45, 0.45, 0.45]);
      }
      const ws = scaleOf(d.wall);
      for (const e of [1, -1]) {
        let pts = [P(e * L, -W, 0), P(e * L, W, 0), P(e * L, 0, d.h), P(e * L, 0, d.h)];
        if ((e > 0) === alongX) pts = [pts[1], pts[0], pts[2], pts[3]];
        const uvs = pts.map((p) => [(alongX ? p[2] : p[0]) / ws, p[1] / ws]);
        B(d.wall).quad(pts, alongX ? V(e, 0, 0) : V(0, 0, e), uvs, [1, 1, 1, 1]);
      }
    } else if (d.type === 'window') {
      const tint = { cream: 0x4f7a6a, rose: 0x5b7391, brick: 0xd8cfb8, stone: 0x6b4a35, barn: 0x3c2a20 }[d.m] ?? 0x5a5040;
      if (d.m !== 'barn' && d.w < 1.5) for (const q of [-1, 1]) {
        at(bx(d.w / 2, d.h, 0.05, q * d.w * 0.76, d.h / 2, -0.035, tint));
        for (let k = 1; k < 6; k++) at(bx(d.w / 2 - 0.1, 0.03, 0.02, q * d.w * 0.76, (d.h * k) / 6, -0.065, tint));
      }
      at(bx(d.w + 0.24, 0.09, 0.24, 0, -0.045, -0.06, 0xb9b09c));
      at(bx(d.w + 0.16, 0.12, 0.08, 0, d.h + 0.06, -0.03, 0xa79d88));
    } else if (d.type === 'door') {
      const f = 0x6d5136;
      at(bx(0.12, d.h, 0.12, -d.w / 2 - 0.05, d.h / 2, -0.04, f)); at(bx(0.12, d.h, 0.12, d.w / 2 + 0.05, d.h / 2, -0.04, f)); at(bx(d.w + 0.34, 0.16, 0.14, 0, d.h + 0.08, -0.05, f));
    } else if (d.type === 'lamp') {
      at(bx(0.3, 0.05, 0.3, 0, 0.38, 0, 0x2b2e31)); at(bx(0.24, 0.05, 0.24, 0, 0, 0, 0x2b2e31));
    } else if (d.type === 'waterwheel') {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        at(bx(0.7, 0.05, 0.5, 0, Math.sin(a) * 1.75, Math.cos(a) * 1.75, 0x5b4029, -a));
        for (const q of [-0.32, 0.32]) at(bx(0.06, 0.98, 0.1, q, Math.sin(a + 0.26) * 1.9, Math.cos(a + 0.26) * 1.9, 0x4a3320, -a - 0.26));
        if (k < 6) at(bx(0.06, 3.8, 0.08, 0, 0, 0, 0x4a3320, a));
      }
    } else if (d.type === 'chimney') {
      at(bx(1, 3.4, 1, 0, 0.6, 0, 0x7c4a3a)); at(bx(1.2, 0.2, 1.2, 0, 2.3, 0, 0x5f382c));
    } else if (d.type === 'belltower') {
      const st = 0xa79f8c;
      at(bx(3, 3.4, 3, 0, 1.6, 0, st));
      for (const a of [-1, 1]) for (const e of [-1, 1]) at(bx(0.45, 2, 0.45, a * 1.25, 4.3, e * 1.25, st));
      at(place(paint(new THREE.ConeGeometry(2.4, 3.2, 4), 0x4d5a63), 0, 6.9, 0, 0, Math.PI / 4)); at(cyl(0.3, 0.55, 0.8, 0, 4.4, 0, 0xb58a3c));
    } else if (d.type === 'truck') {
      const g = 0x5a6048;
      at(bx(1.2, 0.9, 1.7, 1.2, 1.95, 0, g)); at(bx(0.05, 0.5, 1.4, 1.82, 2, 0, 0x9fb8bd)); at(bx(2.3, 1, 1.75, -0.75, 1.98, 0, 0x8a8466));
      for (const x of [-1.3, 1.2]) for (const z of [-0.92, 0.92]) at(cyl(0.42, 0.42, 0.22, x, 0.42, z, 0x1f1f1f, Math.PI / 2));
    } else if (d.type === 'cart') {
      for (const x of [-0.68, 0.68]) at(cyl(0.62, 0.62, 0.08, x, 0.6, 0, 0x4a3320, 0, 0, Math.PI / 2, 14));
      for (const [x, z, q] of [[-0.25, -0.8, 0xb5482f], [0.2, -0.3, 0xd8a13a], [-0.15, 0.4, 0x6f8a3a], [0.25, 0.95, 0xb5482f]]) at(ball(0.33, x, 1.35, z, q, 1, 0.7, 1));
    }
  }
  const group = new THREE.Group();
  for (const [k, b] of Object.entries(buckets)) group.add(b.mesh(k));
  const ex = new THREE.Mesh(merge(extras.map((g) => { g.deleteAttribute('uv'); return g; })), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  ex.castShadow = ex.receiveShadow = true;
  group.add(ex);
  return group;
}

