// Beyond the edge of the map: the canal's banks running on, fields between hedgerows, a few farms and a
// church, and wooded rises that fade into the haze. Nobody ever gets nearer than about 10 m.
import * as THREE from 'three';
import { BED_Y } from '@shared/map.js';
import { material, scaleOf } from './materials.js';
import { SITE } from './site.js';
import { TEX, LEAF, Cards, leafMaterial, random, noise2 } from './nature_foliage.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
class Soup {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; }
  quad(pts, n, uvs, cols) { const b = this.p.length / 3; pts.forEach((p, k) => { this.p.push(...p); this.n.push(...n); this.uv.push(...uvs[k]); this.c.push(...cols[k]); }); this.i.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  mesh(mat) { const g = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.uv, 2], ['color', this.c, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); g.setIndex(this.i); return new THREE.Mesh(g, mat); }
}
const rise = SITE.far.lift ?? ((x, z) => { const d = Math.max(0, Math.hypot(Math.max(0, Math.abs(x) - 50), Math.max(0, Math.abs(z) - 38)) - 22); return d * 0.045 * (0.4 + noise2(x * 0.012 + 7, z * 0.012 + 2)) * Math.min(1, Math.abs(Math.abs(x) - 8) / 26); });

export function buildFar(group) {
  const R = random(31);
  // ---- fields: a coarse grid with the canal cut out of it
  const S = new Soup(), E = 210, { xs, zs, cut, wet, inner: [IX, IZ], arms = [], river } = SITE.far;
  const FIELDS = [[0.105, 0.125, 0.036], [0.20, 0.175, 0.07], [0.085, 0.115, 0.034], [0.145, 0.145, 0.05], [0.13, 0.10, 0.055]];
  const field = (x, z) => FIELDS[Math.floor(noise2(Math.floor((x + z * 0.12) / 37) * 5.3, Math.floor((z - x * 0.1) / 31) * 7.1) * 4.99)];
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    const [x0, x1, z0, z1] = [xs[i], xs[i + 1], zs[j], zs[j + 1]];
    if ((!river && x0 >= -IX && x1 <= IX && z0 >= -IZ && z1 <= IZ) || cut(x0, x1, z0, z1)) continue;
    const c = field((x0 + x1) / 2, (z0 + z1) / 2), P = (x, z) => [x, rise(x, z) - 0.005, z];
    S.quad([P(x0, z1), P(x1, z1), P(x1, z0), P(x0, z0)], [0, 1, 0], [[x0, z1], [x1, z1], [x1, z0], [x0, z0]].map((q) => [q[0] / 9, q[1] / 9]), [c, c, c, c]);
  }
  const land = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.95, map: null });
  land.onBeforeCompile = (s) => {
    s.uniforms.uScum = { value: TEX.scum };
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vP;\nvoid main() { vP = position;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'varying vec3 vP; uniform sampler2D uScum;\nvoid main() {').replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb *= 0.35 + 0.65 * texture2D(uScum, vP.xz * 0.031).b * 2.0 * (0.55 + 0.9 * texture2D(uScum, vP.xz * 0.27).b);`);
  };
  // bed and banks of the canal past the last box
  const mud = [0.055, 0.048, 0.03], turf = [0.07, 0.08, 0.03];
  for (const [s, a, b] of arms) {
    const z0 = s * 38, z1 = s * E, uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    S.quad(s < 0 ? [[a, BED_Y, z0], [b, BED_Y, z0], [b, BED_Y, z1], [a, BED_Y, z1]] : [[a, BED_Y, z1], [b, BED_Y, z1], [b, BED_Y, z0], [a, BED_Y, z0]], [0, 1, 0], uv, [mud, mud, mud, mud]);
    const wall = (x, nx) => { const lo = [x + nx * 0.25, BED_Y], hi = [x, 0], f = nx * s < 0 ? [z0, z1] : [z1, z0]; S.quad([[lo[0], lo[1], f[0]], [lo[0], lo[1], f[1]], [hi[0], hi[1], f[1]], [hi[0], hi[1], f[0]]], [nx, 0.3, 0], uv, [mud, mud, turf, turf]); };
    wall(a, 1); wall(b, -1);
  }
  if (river) { // running on to the east
    const [x0, a, b] = river, uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    S.quad([[x0, BED_Y, b], [E, BED_Y, b], [E, BED_Y, a], [x0, BED_Y, a]], [0, 1, 0], uv, [mud, mud, mud, mud]);
    for (const [z, n] of [[a, 1], [b, -1]]) S.quad([[x0, BED_Y, z + n * 0.25], [E, BED_Y, z + n * 0.25], [E, rise(E, z), z], [x0, 0, z]], [0, 0.3, n], uv, [mud, mud, turf, turf]);
  }
  const ground = S.mesh(land); land.side = THREE.DoubleSide; ground.receiveShadow = false; group.add(ground);

  // ---- hedgerows between the fields, scrub on the banks, and the woods behind
  const cards = new Cards(), tint = (k) => [0.92 * k, 0.95 * k, 0.9 * k];
  const bush = (x, z, s, k, cell = 'thorn', y = rise(x, z)) => {
    for (let q = 0; q < 2; q++) { const a = R(0, 3.14) + q * 1.57, r = V(Math.cos(a), 0, Math.sin(a)); cards.add({ base: V(x, y - s * 0.12, z), up: V(R(-0.15, 0.15), 1, R(-0.15, 0.15)).normalize(), right: r, w: s * R(1, 1.35), h: s, cell: LEAF[cell], normal: (p, n) => n.set(p.x - x, 0.5 * s + p.y - y, p.z - z), tint: tint(k * R(0.8, 1.1)), shade0: 0.32, shade1: 0.95, nu: 1, nv: 1, bend: 0, wind0: 0, wind1: 0.4, flip: R() < 0.5 }); }
  };
  const row = (x0, z0, x1, z1, step, s) => { const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / step); for (let i = 0; i < n; i++) { const t = (i + R()) / n, x = x0 + (x1 - x0) * t + R(-0.7, 0.7), z = z0 + (z1 - z0) * t + R(-0.7, 0.7); if (!wet(x, z)) bush(x, z, s * R(0.75, 1.3), 0.9); } };
  for (const s of [-1, 1]) {
    row(-110, s * 52, 110, s * 56, 1.7, 3); row(-120, s * 78, 120, s * 72, 2.4, 3.6); row(-140, s * 106, 140, s * 112, 3.2, 4.6);
    row(s * 64, -60, s * 60, 60, 1.8, 3); row(s * 84, -90, s * 88, 90, 2.6, 3.8); row(s * 116, -110, s * 112, 110, 3.4, 5);
    for (const x of [-84, -46, -24, 30, 58, 92]) row(x * s, s * 53, (x + 4) * s, s * 108, 2.6, 3);
    for (const z of [-34, 6, 38]) row(s * 62, z, s * 114, z + 6, 2.6, 3);
    if (river) for (let i = 0; i < 35; i++) bush(66 + i * 1.6 * (1 + i * 0.01), 0.5 + s * R(3.8, 5.4), R(0.7, 1.9), 0.95, i % 5 ? 'thorn' : 'beech', -0.3);
    else for (let i = 0; i < 70; i++) { const z = s * (38.6 + i * 1.05 * (1 + i * 0.006)), e = i % 2 ? 1 : -1; bush(s * 8 + e * R(3.7, 5.2), z, R(0.7, 1.9), 0.95, i % 5 ? 'thorn' : 'beech', -0.35); }
  }
  const brush = new THREE.Mesh(cards.geometry(), leafMaterial({ map: TEX.leaves, normalMap: TEX.leavesN, thru: 0.4 }));
  group.add(brush);
  // woods on the skyline: overlapping crowns, painted by the leaf tile on lumpy walls
  const W = new Soup();
  for (const [r, h, k, seg] of [[128, 13, 0.62, 150], [176, 22, 0.55, 130]]) for (let i = 0; i < seg; i++) {
    const at = (j) => { const a = (j / seg) * Math.PI * 2, q = r * (1 + 0.1 * noise2(Math.cos(a) * 4 + 9, Math.sin(a) * 4 + 9)); return [Math.cos(a) * q, Math.sin(a) * q * 0.92, h * (0.55 + 0.35 * noise2((j % seg) * 0.21, r) + 0.45 * noise2((j % seg) * 0.83, r + 5))]; };
    const A = at(i), B = at(i + 1), y0 = river ? Math.max(0, rise(A[0], A[1]) - 1.5) : 0, n = [-A[0] / r, 0.45, -A[1] / r], lo = [k * 0.6, k * 0.62, k * 0.6], hi = [k, k * 1.02, k * 0.95], u = (i * 2 * Math.PI * r) / seg / 11, u1 = ((i + 1) * 2 * Math.PI * r) / seg / 11;
    W.quad([[B[0], y0, B[1]], [A[0], y0, A[1]], [A[0], y0 + A[2], A[1]], [B[0], y0 + B[2], B[1]]], n, [[u1, 0], [u, 0], [u, A[2] / 11], [u1, B[2] / 11]], [lo, lo, hi, hi]);
  }
  const wood = W.mesh(new THREE.MeshStandardMaterial({ map: TEX.thicket, vertexColors: true, roughness: 1, side: THREE.DoubleSide })); group.add(wood);

  // ---- farms and a church, half hidden by the trees
  const parts = {}, put = (key, pts, n, k = 1) => { const s = scaleOf(key), a = Math.abs(n[0]) > 0.7 ? 2 : 0; (parts[key] ||= new Soup()).quad(pts, n, pts.map((p) => [p[a] / s, (Math.abs(n[1]) > 0.5 ? Math.hypot(p[1], p[2 - a]) : p[1]) / s]), pts.map(() => [k, k, k])); };
  const house = (x, z, w, d, h, r, wall, turn) => {
    const y = rise(x, z) - 0.6, c = Math.cos(turn), s = Math.sin(turn), P = (a, b, e) => [x + a * c + e * s, y + b, z - a * s + e * c], N = (a, b, e) => { const l = Math.hypot(a, b, e); return [(a * c + e * s) / l, b / l, (-a * s + e * c) / l]; }, X = w / 2, Z = d / 2;
    put(wall, [P(-X, 0, Z), P(X, 0, Z), P(X, h, Z), P(-X, h, Z)], N(0, 0, 1)); put(wall, [P(X, 0, -Z), P(-X, 0, -Z), P(-X, h, -Z), P(X, h, -Z)], N(0, 0, -1));
    for (const e of [1, -1]) { put(wall, [P(e * X, 0, e * Z), P(e * X, 0, -e * Z), P(e * X, h, -e * Z), P(e * X, h, e * Z)], N(e, 0, 0)); put(wall, [P(e * X, h, e * Z), P(e * X, h, -e * Z), P(e * X, h + r, 0), P(e * X, h + r, 0)], N(e, 0, 0)); }
    const o = 0.4, g = r / Z; for (const e of [1, -1]) put('roof', [P(-e * (X + o), h - o * g, e * (Z + o)), P(e * (X + o), h - o * g, e * (Z + o)), P(e * (X + o), h + r, 0), P(-e * (X + o), h + r, 0)], N(0, Z, e * r));
    for (const e of [1, -1]) for (let i = 0; i < Math.floor(w / 3); i++) for (let f = 0; f < Math.floor(h / 2.7); f++) { const a = -X + 1.5 + i * 3, b = 0.6 + f * 2.7 + 1; put('iron', [P(a - e * 0.45, b, e * (Z + 0.02)), P(a + e * 0.45, b, e * (Z + 0.02)), P(a + e * 0.45, b + 1.2, e * (Z + 0.02)), P(a - e * 0.45, b + 1.2, e * (Z + 0.02))], N(0, 0, e), 0.7); }
    const q = 0.45, cx = X * 0.7; for (const [a, e] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const A = a ? [a * q + cx, a * q] : [-e * q + cx, e * q], B = a ? [a * q + cx, -a * q] : [e * q + cx, e * q]; put('brick', [P(A[0], h, A[1]), P(B[0], h, B[1]), P(B[0], h + r + 1.1, B[1]), P(A[0], h + r + 1.1, A[1])], N(a, 0, e)); }
  };
  for (const [x, z, w, d, h, r, m, t] of [[-26, -58, 11, 7, 6, 3, 'cream', 0.2], [-34, -66, 9, 7, 5.6, 3, 'stone', 1.4], [16, -62, 12, 8, 6, 3.4, 'stone', -0.2], [32, -56, 9, 7, 6, 2.9, 'rose', 0.5], [66, -22, 10, 7, 6, 3, 'cream', 1.3], [72, 14, 13, 8, 5.4, 3.6, 'stone', 1.7], [70, 30, 9, 7, 6, 3, 'brick', 1.2], [28, 60, 11, 8, 6, 3.2, 'cream', 0.1], [40, 66, 9, 7, 5.8, 3, 'stone', -0.6], [-18, 58, 12, 8, 6, 3.2, 'rose', 0.15], [-40, 62, 10, 7, 6, 3, 'stone', 0.5], [-68, 20, 11, 8, 6, 3.4, 'stone', 1.5], [-70, -16, 10, 7, 6, 3, 'cream', 1.8], [54, -84, 18, 9, 9, 5, 'stone', 0.25]]) house(x, z, w, d, h, r, m, t);
  { // the church tower of the next village
    const x = 43, z = -86, a = 2.6, h = 19, y = rise(x, z) - 0.5;
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const A = [x + nx * a - (nz ? -nz * a : 0) * -1, z + nz * a + (nx ? nx * a : 0)], B = [x + nx * a + (nz ? nz * a : 0), z + nz * a - (nx ? nx * a : 0)]; const L = nz ? [x - nz * a, z + nz * a] : A, Q = nz ? [x + nz * a, z + nz * a] : B; put('stone', [[L[0], y, L[1]], [Q[0], y, Q[1]], [Q[0], y + h, Q[1]], [L[0], y + h, L[1]]], [nx, 0, nz]); put('roof', [[L[0], y + h, L[1]], [Q[0], y + h, Q[1]], [x, y + h + 11, z], [x, y + h + 11, z]], [nx * 0.97, 0.24, nz * 0.97], 0.6); }
  }
  for (const [k, s] of Object.entries(parts)) group.add(s.mesh(material(k)));
}
