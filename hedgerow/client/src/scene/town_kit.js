// Geometry kit for the town: chamfered boxes, lathes, tubes, extrusions and grids written straight into
// merged buffers (one per material and map quarter), plus instanced prototypes for repeats.
// Tints are linear multipliers on the material's own colour; occlusion is multiplied in by bake().
import * as THREE from 'three';
import { material, scaleOf, MATERIAL_KEYS } from './materials.js';
import { boxes } from '@shared/map.js';

// ---------------------------------------------------------------- materials (with stand-ins)
const STAND_IN = { sandbag: 'canvas', timber: 'planks', trim: 'plaster', metalDark: 'iron', slate: 'roof', concrete: 'stone', limestone: 'plaster', canvas: 'plaster', rope: 'hay', glass: 'iron' };
const own = {
  // still water in basins and troughs, soot-black voids
  pool: () => new THREE.MeshStandardMaterial({ color: 0x1d2a26, roughness: 0.08, metalness: 0, vertexColors: true }),
  void: () => new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1, vertexColors: true }),
  flame: () => new THREE.MeshStandardMaterial({ color: 0x3a2410, emissive: 0xffa348, emissiveIntensity: 2.6, roughness: 0.6, vertexColors: true }),
  ember: () => new THREE.MeshStandardMaterial({ color: 0x40100a, emissive: 0xff5a18, emissiveIntensity: 2.2, roughness: 0.9, vertexColors: true }),
  // overhead wire: never thinner than about two pixels, and it fades by as much as it was thickened
  wire: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.7, transparent: true, depthWrite: false });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vThin;')
        .replace('#include <begin_vertex>', `vec3 transformed = position; { float d = distance(cameraPosition, (modelMatrix * vec4(position, 1.0)).xyz), r = 0.012, w = max(r, d * 0.0021); transformed += objectNormal * (w - r); vThin = r / w; }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vThin;').replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a *= clamp(vThin * 1.25, 0.22, 1.0);');
    };
    m.customProgramCacheKey = () => 'town-wire';
    return m;
  },
  brass: () => new THREE.MeshStandardMaterial({ color: 0x9a7434, roughness: 0.42, metalness: 0.85, vertexColors: true }),
  ware: () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, vertexColors: true }), // pots, produce, paper: colour from tint
};
const made = {};
const known = new Set(MATERIAL_KEYS);
const keyOf = (k) => (known.has(k) ? k : STAND_IN[k] ?? k);
/** Register a one-off material (signs). */
export const addMaterial = (key, m) => { made[key] = m; };
export function mat(key) {
  if (made[key]) return made[key];
  if (own[key]) return (made[key] = own[key]());
  if (key === 'glass' && !known.has('glass')) return (made.glass = new THREE.MeshStandardMaterial({ color: 0x8fa39c, roughness: 0.12, transparent: true, opacity: 0.38, vertexColors: true, side: THREE.DoubleSide }));
  return material(keyOf(key));
}
export const sc = (key) => { try { return scaleOf(keyOf(key)) || 1; } catch { return 1; } };

// ---------------------------------------------------------------- randomness and colour
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.r = (lo, hi) => lo + f() * (hi - lo);
  f.pick = (l) => l[Math.floor(f() * l.length)];
  return f;
}
export const R = rng(1944);
const C = new THREE.Color();
export const hex = (h, k = 1) => { C.set(h); return [C.r * k, C.g * k, C.b * k]; };
export const mul = (t, k) => (typeof t === 'number' ? t * k : [t[0] * k, t[1] * k, t[2] * k]);
/** Slightly different shade each call. */
export const vary = (t = 1, a = 0.1) => mul(t, 1 - a + R() * a * 1.4);
const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
export function noise3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), s = (t) => t * t * (3 - 2 * t), u = s(x - X), v = s(y - Y), w = s(z - Z);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(h3(X, Y, Z), h3(X + 1, Y, Z), u), L(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), u), v), L(L(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), u), L(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), u), v), w);
}

// ---------------------------------------------------------------- what is solid where
const PROP = 13; // metres at which props turn plain
const CX = 22, CZ = 22; // size of the cells detail is switched in
const SMALL = new Set(['trim', 'metalDark', 'ware', 'brass', 'rope']); // too slight to be worth a shadow
const PLAIN = { void: [0.002, 0.002, 0.002], brass: [0.33, 0.175, 0.035] }; // drawn with the plain coloured material: one draw call fewer each
const NEAR_ONLY = new Set(['ware', 'brass', 'rope', 'void', 'glass', 'pool']); // no distant twin
const CELL = 2, grid = new Map(), solids = boxes.filter((b) => b.m !== 'none');
for (const b of solids) {
  for (let i = Math.floor(b.x0 / CELL); i <= Math.floor(b.x1 / CELL); i++) for (let j = Math.floor(b.z0 / CELL); j <= Math.floor(b.z1 / CELL); j++) {
    const k = i * 1000 + j;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(b);
  }
}
export function solidAt(x, y, z, but) {
  const l = grid.get(Math.floor(x / CELL) * 1000 + Math.floor(z / CELL));
  if (l) for (const b of l) if (b !== but && x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1 && z > b.z0 && z < b.z1) return b;
  return null;
}
/** Stretches of [a,b] where test(t) holds. */
export function runs(a, b, test, step = 0.05) {
  const out = [];
  let s = null;
  for (let t = a + step / 2; t < b; t += step) {
    if (test(t)) { if (s === null) s = t - step / 2; } else if (s !== null) { out.push([s, t - step / 2]); s = null; }
  }
  if (s !== null) out.push([s, b]);
  return out;
}

// ---------------------------------------------------------------- buffers
class Buf {
  constructor() { this.n = 0; this.cap = 1024; this.p = new Float32Array(3072); this.nn = new Float32Array(3072); this.uv = new Float32Array(2048); this.c = new Float32Array(3072); this.i = []; }
  v(x, y, z, nx, ny, nz, u, w, r, g, b) {
    if (this.n === this.cap) {
      this.cap *= 2;
      for (const k of ['p', 'nn', 'uv', 'c']) { const a = new Float32Array(this[k].length * 2); a.set(this[k]); this[k] = a; }
    }
    const i = this.n * 3, j = this.n * 2;
    this.p[i] = x; this.p[i + 1] = y; this.p[i + 2] = z;
    this.nn[i] = nx; this.nn[i + 1] = ny; this.nn[i + 2] = nz;
    this.uv[j] = u; this.uv[j + 1] = w;
    this.c[i] = r; this.c[i + 1] = g; this.c[i + 2] = b;
    return this.n++;
  }
  geometry() {
    const g = new THREE.BufferGeometry(), n = this.n;
    const nn = new Int8Array(n * 4), c = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { nn[i * 4 + k] = Math.round(this.nn[i * 3 + k] * 127); c[i * 4 + k] = Math.min(255, Math.round(this.c[i * 3 + k] * 255)); }
    for (let i = 0; i < n; i++) c[i * 4 + 3] = 255;
    g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nn, 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, n * 2), 2));
    g.setAttribute('color', new THREE.BufferAttribute(c, 4, true));
    g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1));
    return g;
  }
}
// box corners: sign triples; faces list corners counter-clockwise from outside
const SG = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
const BF = [[0, 1, [1, 2, 6, 5]], [0, -1, [0, 4, 7, 3]], [1, 1, [3, 7, 6, 2]], [1, -1, [0, 1, 5, 4]], [2, 1, [4, 5, 6, 7]], [2, -1, [0, 3, 2, 1]]];
const EDGES = []; // [cornerA, cornerB, axis1, axis2]
for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) {
  const d = [0, 1, 2].filter((k) => SG[a][k] !== SG[b][k]);
  if (d.length === 1) EDGES.push([a, b, ...[0, 1, 2].filter((k) => k !== d[0])]);
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _v = new THREE.Vector3();

export class Kit {
  constructor() { this.m = new THREE.Matrix4(); this.bufs = new Map(); this.protos = new Map(); this.shadowless = new Set(['glass', 'pool', 'void', 'wire']); this.near = 0; this.far = 0; this.plain = false; }
  /**
   * Draw fn's pieces twice: as written within `r` metres, and beyond that as plain boxes with the small ones
   * left out. Anything that isn't a box is kept in both unless `boxesOnly`.
   */
  lod(r, fn) { const was = this.far; this.far = r; fn(); this.far = was; }
  /** Draw fn's pieces as detail shown only within `r` metres. */
  close(r, fn) { const was = this.near; this.near = r; fn(); this.near = was; }
  /** Run fn with the origin moved (and turned, order YXZ-ish euler). */
  at(x, y, z, ry, fn, rx = 0, rz = 0) {
    const keep = this.m;
    this.m = keep.clone().multiply(_m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(1, 1, 1)));
    fn();
    this.m = keep;
  }
  buf(key, x = 0, z = 0) {
    const e = this.m.elements, wx = e[0] * x + e[8] * z + e[12], wz = e[2] * x + e[10] * z + e[14];
    // fine detail is cut into smaller cells that finish() can switch off at a distance
    const n = this.near || (this.far ? (this.plain ? -this.far : this.far) : 0), k = this.single ? key : n ? `${key}|${Math.floor(wx / CX)},${Math.floor(wz / CZ)}|${n}` : `${key}|${wx > 0 ? 1 : 0}${wz > 0 ? 1 : 0}`;
    let b = this.bufs.get(k);
    if (!b) { this.bufs.set(k, (b = new Buf())); b.key = key; b.near = n; b.lod = !this.near && !!this.far; b.cell = [(Math.floor(wx / CX) + 0.5) * CX, 1.5, (Math.floor(wz / CZ) + 0.5) * CZ]; }
    return b;
  }
  /** Positions (flat array), indices; normals computed unless given; uv: function(x,y,z,nx,ny,nz,i) or box projection. */
  raw(key, pos, idx, opt = {}) {
    if (PLAIN[key]) { opt = { ...opt, tint: mul(PLAIN[key], typeof opt.tint === 'number' ? opt.tint : 1), tints: null }; key = 'ware'; }
    if (this.far && !this.near && !this.plain && !this.single && !NEAR_ONLY.has(key)) { this.plain = true; this.raw(key, pos, idx, { ...opt, off: opt.off ?? 0 }); this.plain = false; }
    let { tint = 1, uv, nrm, flat = false, off, tints } = opt;
    if (flat) {
      const p = []; for (const i of idx) p.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      if (tints) tints = idx.map((i) => tints[i]);
      pos = p; idx = idx.map((_, i) => i);
    }
    const n = pos.length / 3;
    if (!nrm) {
      nrm = new Float32Array(n * 3);
      for (let t = 0; t < idx.length; t += 3) {
        const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
        const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        for (const i of [a, b, c]) { nrm[i] += nx; nrm[i + 1] += ny; nrm[i + 2] += nz; }
      }
    }
    const B = this.buf(key, pos[0], pos[2]), e = this.m.elements, base = B.n, s = sc(key), ox = off ?? R() * 9, oy = off ?? R() * 9;
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      let a = nrm[i * 3], b = nrm[i * 3 + 1], c = nrm[i * 3 + 2];
      const l = Math.hypot(a, b, c) || 1; a /= l; b /= l; c /= l;
      let u, w;
      if (uv) [u, w] = uv(x, y, z, i); else if (Math.abs(b) > 0.7) { u = x; w = z; } else if (Math.abs(a) > Math.abs(c)) { u = z; w = y; } else { u = x; w = y; }
      const t = tints ? tints[i] : tint, num = typeof t === 'number';
      B.v(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14],
        e[0] * a + e[4] * b + e[8] * c, e[1] * a + e[5] * b + e[9] * c, e[2] * a + e[6] * b + e[10] * c, u / s + ox, w / s + oy, num ? t : t[0], num ? t : t[1], num ? t : t[2]);
    }
    for (const i of idx) B.i.push(base + i);
  }
  /**
   * Box w,h,d centred at x,y,z with chamfered edges whose normals blend (reads as a worn, rounded edge).
   * o: c chamfer, rx/ry/rz, tint, skip: 'n' for a square one; jag: random corner offset; hide: faces to drop, e.g. '-z+y'.
   * The longest side runs along the texture's v, so grain follows the piece.
   */
  box(key, w, h, d, x, y, z, o = {}) {
    if (PLAIN[key]) { o = { ...o, tint: mul(PLAIN[key], typeof o.tint === 'number' ? o.tint : 1) }; key = 'ware'; }
    const { tint = 1, jag = 0, hide } = o, c = (o.c ?? 0.012) < 0.0075 ? 0 : o.c ?? 0.012; // a bevel nobody can see isn't worth 32 triangles
    if (this.far && !this.near && !this.plain && !this.single && !NEAR_ONLY.has(key)) {
      // the distant twin
      const big = [w, h, d].sort((a, b) => b - a);
      if (big[0] > 0.24 && big[1] > 0.075) { this.plain = true; this.box(key, w, h, d, x, y, z, { ...o, c: 0, jag: 0 }); this.plain = false; }
    }
    const go = () => {
      const H = [w / 2, h / 2, d / 2], ch = Math.min(c, H[0] * 0.8, H[1] * 0.8, H[2] * 0.8);
      const B = this.buf(key), e = this.m.elements, s = sc(key), ou = R() * 7, ov = R() * 7;
      const T = typeof tint === 'number' ? [tint, tint, tint] : tint;
      const long = H[0] >= H[1] && H[0] >= H[2] ? 0 : H[1] >= H[2] ? 1 : 2;
      const J = SG.map(() => (jag ? [R.r(-jag, jag), R.r(-jag, jag), R.r(-jag, jag)] : null));
      const id = []; // [corner][axis] -> vertex
      const pt = (ci, ax, nx, ny, nz) => {
        const g = SG[ci], p = [0, 1, 2].map((k) => g[k] * (k === ax ? H[k] : H[k] - ch) + (J[ci] ? J[ci][k] : 0));
        const other = [0, 1, 2].filter((k) => k !== ax), va = other.includes(long) ? long : other[1], ua = other[0] === va ? other[1] : other[0];
        const [px, py, pz] = p;
        return B.v(e[0] * px + e[4] * py + e[8] * pz + e[12], e[1] * px + e[5] * py + e[9] * pz + e[13], e[2] * px + e[6] * py + e[10] * pz + e[14],
          e[0] * nx + e[4] * ny + e[8] * nz, e[1] * nx + e[5] * ny + e[9] * nz, e[2] * nx + e[6] * ny + e[10] * nz, p[ua] / s + ou, p[va] / s + ov, T[0], T[1], T[2]);
      };
      const gone = (ax, sg) => hide && hide.includes((sg > 0 ? '+' : '-') + 'xyz'[ax]);
      for (let ci = 0; ci < 8; ci++) {
        id[ci] = [0, 1, 2].map((ax) => (gone(ax, SG[ci][ax]) ? -1 : pt(ci, ax, ax === 0 ? SG[ci][0] : 0, ax === 1 ? SG[ci][1] : 0, ax === 2 ? SG[ci][2] : 0)));
      }
      const I = B.i;
      for (const [ax, sg, q] of BF) { if (gone(ax, sg)) continue; const [a, b, cc, dd] = q.map((k) => id[k][ax]); I.push(a, b, cc, a, cc, dd); }
      if (ch < 0.002) return;
      for (const [a, b, p, q] of EDGES) {
        const v = [id[a][p], id[b][p], id[b][q], id[a][q]];
        if (v.includes(-1)) continue;
        // winding: outward is sign on p and q
        const along = [0, 1, 2].find((k) => k !== p && k !== q), dirA = SG[b][along] - SG[a][along];
        // cross(along * dirA, q-p) sign against outward
        const eps = { '01': 1, 12: 1, '20': 1, 10: -1, 21: -1, '02': -1 };
        const s1 = eps[`${along}${p}`], sp = SG[a][p], sq = SG[a][q];
        // edge vector E = along; D = (q side) - (p side): -sp on p, +sq on q ; E x D has component on q: s1*(-sp), on p: -s1*(sq)... pick by q
        const flip = dirA * s1 * -sp * sq < 0;
        if (flip) I.push(v[0], v[2], v[1], v[0], v[3], v[2]); else I.push(v[0], v[1], v[2], v[0], v[2], v[3]);
      }
      for (let ci = 0; ci < 8; ci++) { const [a, b, cc] = id[ci]; if (a < 0 || b < 0 || cc < 0) continue; if (SG[ci][0] * SG[ci][1] * SG[ci][2] > 0) I.push(a, b, cc); else I.push(a, cc, b); }
    };
    this.at(x, y, z, o.ry || 0, go, o.rx || 0, o.rz || 0);
  }
  /** Box from min/max corners. */
  span(key, x0, y0, z0, x1, y1, z1, o) { this.box(key, x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, o); }
  /** Grid surface: f(i/nu, j/nv) -> [x,y,z]. keep(i,j) can drop cells. */
  grid(key, nu, nv, f, { uv, tint = 1, tintOf, keep, flipped, off } = {}) {
    const p = [], idx = [], t = tintOf ? [] : null, q = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = f(i / nu, j / nv); p.push(...a); if (t) t.push(tintOf(i / nu, j / nv, a)); if (uv) q.push(uv(i / nu, j / nv, a)); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      if (keep && !keep(i, j)) continue;
      const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 2, d = a + nu + 1;
      if (flipped) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
    }
    this.raw(key, p, idx, { tint, tints: t, uv: uv ? (x, y, z, i) => q[i] : undefined, off });
  }
  /** Turned shape round y. prof: [[radius, y], ...] bottom to top. */
  lathe(key, prof, seg, x, y, z, o = {}) {
    let L = 0; const len = prof.map((p, i) => (L += i ? Math.hypot(p[0] - prof[i - 1][0], p[1] - prof[i - 1][1]) : 0)), rm = Math.max(...prof.map((p) => p[0]));
    const arc = o.arc ?? Math.PI * 2;
    this.at(x, y, z, o.ry || 0, () => this.grid(key, seg, prof.length - 1, (u, v) => { const [r, h] = prof[Math.round(v * (prof.length - 1))], a = -u * arc; return [Math.cos(a) * r * (o.sx || 1), h, Math.sin(a) * r * (o.sz || 1)]; },
      { ...o, uv: (u, v) => [u * arc * rm, len[Math.round(v * (prof.length - 1))]] }), o.rx || 0, o.rz || 0);
  }
  cyl(key, r, h, x, y, z, o = {}) { const b = Math.min(o.c ?? 0.01, r * 0.5); this.lathe(key, [[0, 0], [r - b, 0], [r, b], [r, h - b], [r - b, h], [0, h]], o.seg || 10, x, y, z, o); }
  /** Tube through points [[x,y,z],...]. */
  tube(key, pts, r, seg = 6, o = {}) {
    const P = pts.map((p) => new THREE.Vector3(...p)), T = P.map((p, i) => new THREE.Vector3().subVectors(P[Math.min(i + 1, P.length - 1)], P[Math.max(i - 1, 0)]).normalize());
    const N = new THREE.Vector3(Math.abs(T[0].y) > 0.9 ? 1 : 0, Math.abs(T[0].y) > 0.9 ? 0 : 1, 0), F = T.map((t) => { N.addScaledVector(t, -N.dot(t)).normalize(); return [N.clone(), new THREE.Vector3().crossVectors(t, N)]; });
    let L = 0; const len = P.map((p, i) => (L += i ? p.distanceTo(P[i - 1]) : 0));
    const a0 = o.a0 ?? 0, a1 = o.a1 ?? Math.PI * 2;
    this.grid(key, seg, P.length - 1, (u, v) => { const i = Math.round(v * (P.length - 1)), a = a0 + u * (a1 - a0), [n, b] = F[i], k = typeof r === 'function' ? r(v) : r, c = Math.cos(a) * k, s = Math.sin(a) * k; return [P[i].x + n.x * c + b.x * s, P[i].y + n.y * c + b.y * s, P[i].z + n.z * c + b.z * s]; },
      { ...o, uv: (u, v) => [u * 6.28 * (typeof r === 'function' ? r(0.5) : r), len[Math.round(v * (P.length - 1))]] });
  }
  ring(key, R0, r, x, y, z, o = {}) {
    const n = o.n || 16, pts = Array.from({ length: n + 1 }, (_, i) => [Math.cos((i / n) * Math.PI * 2) * R0, Math.sin((i / n) * Math.PI * 2) * R0, 0]);
    this.at(x, y, z, o.ry || 0, () => this.tube(key, pts, r, o.seg || 6, o), o.rx || 0, o.rz || 0);
  }
  /** Prism from a 2D outline (counter-clockwise, x/y), front at z0 towards z1 (z0 < z1); chamfer c on the -z face. */
  prism(key, pts, z0, z1, { tint = 1, c = 0, back = false, holes = [] } = {}) {
    const v2 = (a) => a.map((p) => new THREE.Vector2(p[0], p[1]));
    const tri = THREE.ShapeUtils.triangulateShape(v2(pts), holes.map(v2)), all = [...pts, ...holes.flat()];
    const pos = [], idx = [];
    for (const [x, y] of all) pos.push(x, y, z0);
    for (const [a, b, d] of tri) idx.push(a, d, b); // seen from -z
    if (back) { const b0 = all.length; for (const [x, y] of all) pos.push(x, y, z1); for (const [a, b, d] of tri) idx.push(b0 + a, b0 + b, b0 + d); }
    const off = R() * 5;
    this.raw(key, pos, idx, { tint, off });
    const sp = [], si = [];
    const loop = (l, hole) => l.forEach((p, i) => {
      const q = l[(i + 1) % l.length], b = sp.length / 3;
      sp.push(p[0], p[1], z0, q[0], q[1], z0, q[0], q[1], z1, p[0], p[1], z1);
      si.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    loop(pts); holes.forEach((l) => loop(l));
    this.raw(key, sp, si, { tint, off });
  }
  // ------------------------------------------------------------ instances
  /** Define a repeated piece: build(kit) draws it at the origin. */
  proto(name, build, { cast = true, near = 0, far = null } = {}) {
    const k = new Kit();
    k.single = true;
    build(k);
    const parts = new Map();
    for (const b of k.bufs.values()) { if (!parts.has(b.key)) parts.set(b.key, []); parts.get(b.key).push(b); }
    const p = { parts: [...parts].map(([key, list]) => [key, joined(list)]), list: [], tints: [], cast, near };
    if (far) { const q = new Kit(); q.single = true; far(q); p.far = [...q.bufs.values()].map((b) => [b.key, b.geometry()]); }
    this.protos.set(name, p);
  }
  put(name, x, y, z, { rx = 0, ry = 0, rz = 0, s = 1, sx = s, sy = s, sz = s, tint = 1, up = 0.6 } = {}) {
    const p = this.protos.get(name), m = this.m.clone().multiply(_m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz)));
    p.list.push(m); p.tints.push([...(typeof tint === 'number' ? [tint, tint, tint] : tint), up]);
  }
  // ------------------------------------------------------------ output
  finish(occ) {
    const g = new THREE.Group();
    let tris = 0, calls = 0;
    const detail = [], pairs = [];
    for (const b of this.bufs.values()) {
      // cloth colours are painted as seen; lift them, since the weave underneath is already mid-toned
      if (b.key === 'canvas') for (let i = 0; i < b.n * 3; i++) b.c[i] = Math.sqrt(b.c[i]);
      if (occ) for (let i = 0; i < b.n; i++) {
        const j = i * 3, k = occ(b.p[j], b.p[j + 1], b.p[j + 2], b.nn[j], b.nn[j + 1], b.nn[j + 2]);
        b.c[j] *= k; b.c[j + 1] *= k; b.c[j + 2] *= k;
      }
      const m = new THREE.Mesh(b.geometry(), mat(b.key));
      m.name = b.key; m.receiveShadow = true; m.castShadow = !this.shadowless.has(b.key);
      if (['grass', 'cobble', 'mud', 'sign'].includes(b.key)) m.castShadow = false;
      m.matrixAutoUpdate = false;
      if (b.near) { m.geometry.computeBoundingSphere(); m.castShadow &&= !!b.lod && !SMALL.has(b.key); const s = m.geometry.boundingSphere; if (b.lod) { m.userData.cell = b.cell; m.userData.near = b.near; pairs.push(m); } else detail.push([m, s, b.near]); }
      g.add(m); calls++; tris += b.i.length / 3;
    }
    for (const [name, p] of this.protos) {
      if (!p.list.length) continue;
      // big sets are split by map quarter so the ones behind you are culled
      const split = p.list.length > 120, groups = new Map();
      p.list.forEach((m, i) => { const q = p.far ? Math.floor(m.elements[12] / CX) * 100 + Math.floor(m.elements[14] / CZ) : p.near && p.list.length > 60 ? Math.floor(m.elements[12] / 22) * 10 + Math.floor(m.elements[14] / 32) : split ? (m.elements[12] > 0 ? 1 : 0) + (m.elements[14] > 0 ? 2 : 0) : 0; if (!groups.has(q)) groups.set(q, []); groups.get(q).push(i); });
      for (const ids of groups.values()) for (const [key, geo, away] of p.far ? [...p.parts, ...p.far.map((q) => [...q, true])] : p.parts) {
        const im = new THREE.InstancedMesh(geo, mat(key), ids.length);
        ids.forEach((id, i) => {
          const m = p.list[id];
          im.setMatrixAt(i, m);
          const t = p.tints[id], e = m.elements, k = occ ? occ(e[12], e[13] + 0.12, e[14], 0, t[3] < 0 ? 0 : 1, 0) * 0.6 + 0.4 * occ(e[12], e[13] + 0.12, e[14], 1, 0, 0) : 1;
          im.setColorAt(i, C.setRGB(t[0] * k, t[1] * k, t[2] * k));
        });
        im.name = `${name}:${key}`; im.castShadow = p.cast && !this.shadowless.has(key) && !(key === 'trim' || key === 'rope'); im.receiveShadow = true;
        im.computeBoundingSphere();
        im.matrixAutoUpdate = false;
        if (p.far) detail.push([im, im.boundingSphere, away ? -PROP : PROP]); else if (p.near) detail.push([im, im.boundingSphere, p.near]);
        g.add(im); calls++; tris += (geo.index.count / 3) * ids.length;
      }
    }
    // both versions of a cell switch at the same distance from the cell's middle
    for (const m of pairs) detail.push([m, { center: new THREE.Vector3(...m.userData.cell), radius: 13 }, m.userData.near]);
    // Shadow maps only need the plain versions. Children are walked in order while a map is drawn, so an empty first
    // mesh swaps the plain ones in and an empty last one puts things back.
    const near = detail.filter((e) => e[0].castShadow && (e[0].userData.near > 0 || e[2] === PROP)), away = detail.filter((e) => e[0].castShadow && (e[0].userData.near < 0 || e[2] === -PROP)), was = new Map();
    const mark = (fn) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); const m = new THREE.Mesh(geo, mat('ware')); m.name = 'mark'; m.castShadow = true; m.frustumCulled = false; m.onBeforeShadow = fn; return m; };
    const first = mark(() => { for (const [m] of [...near, ...away]) was.set(m, m.visible); for (const [m] of near) m.visible = false; for (const [m] of away) m.visible = true; });
    g.add(mark(() => { for (const [m, v] of was) m.visible = v; was.clear(); }));
    g.children.unshift(first); first.parent = g;
    // one always-drawn mesh carries the switch: it runs before each view is drawn and settles the next one
    const lead = g.children.find((m) => m.name === 'grass') || g.children[0], at = new THREE.Vector3();
    lead.frustumCulled = false;
    lead.onBeforeRender = (r, s, cam) => { at.setFromMatrixPosition(cam.matrixWorld); for (const [m, b, d] of detail) m.visible = d < 0 ? at.distanceTo(b.center) - b.radius >= -d : at.distanceTo(b.center) - b.radius < d; };
    g.userData = { calls, tris, detail: detail.length };
    return g;
  }
}
function joined(list) {
  if (list.length === 1) return list[0].geometry();
  const b = new Buf();
  for (const l of list) { const base = b.n; for (let i = 0; i < l.n; i++) b.v(...l.p.subarray(i * 3, i * 3 + 3), ...l.nn.subarray(i * 3, i * 3 + 3), l.uv[i * 2], l.uv[i * 2 + 1], ...l.c.subarray(i * 3, i * 3 + 3)); for (const i of l.i) b.i.push(base + i); }
  return b.geometry();
}
