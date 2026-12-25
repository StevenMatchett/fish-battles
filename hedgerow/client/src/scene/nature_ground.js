// What the ground is made of at every quarter metre, worked out from the shared box list, and all the
// plants that depend on it: hedges, ivy, grass, flowers, weeds, fallen leaves, puddles.
import * as THREE from 'three';
import { boxes, decor, BOUNDS } from '@shared/map.js';
import { TEX, LEAF, PLANT, U, WIND, Cards, leafMaterial, leafShader, random, noise2 } from './nature_foliage.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// ---------------------------------------------------------------- ground map
const CELL = 0.2, W = Math.ceil((BOUNDS.x * 2) / CELL), H = Math.ceil((BOUNDS.z * 2) / CELL);
const kind = new Array(W * H).fill(null), high = new Float32Array(W * H).fill(-9), solid = new Uint8Array(W * H);
{
  const span = (b, f, pad = 0) => {
    const i0 = Math.max(0, Math.ceil((b.x0 - pad + BOUNDS.x) / CELL - 0.5)), i1 = Math.min(W - 1, Math.floor((b.x1 + pad + BOUNDS.x) / CELL - 0.5));
    const j0 = Math.max(0, Math.ceil((b.z0 - pad + BOUNDS.z) / CELL - 0.5)), j1 = Math.min(H - 1, Math.floor((b.z1 + pad + BOUNDS.z) / CELL - 0.5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * W + i);
  };
  for (const b of boxes) {
    if (b.m === 'none') continue;
    if (b.y1 > -0.05 && b.y1 < 0.05) span(b, (k) => { if (b.y1 >= high[k]) { high[k] = b.y1; kind[k] = b.m; } });
    else if (b.y0 < 0.3 && b.y1 >= 0.05) span(b, (k) => { solid[k] = 1; }, 0.03);
  }
}
/** Metres to the nearest solid thing (chamfer distance). */
const toSolid = new Float32Array(W * H);
{
  for (let k = 0; k < W * H; k++) toSolid[k] = solid[k] ? 0 : 99;
  const D = CELL, E = CELL * 1.414;
  for (let j = 1; j < H; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i; toSolid[k] = Math.min(toSolid[k], toSolid[k - 1] + D, toSolid[k - W] + D, toSolid[k - W - 1] + E, toSolid[k - W + 1] + E); }
  for (let j = H - 2; j >= 0; j--) for (let i = W - 2; i > 0; i--) { const k = j * W + i; toSolid[k] = Math.min(toSolid[k], toSolid[k + 1] + D, toSolid[k + W] + D, toSolid[k + W + 1] + E, toSolid[k + W - 1] + E); }
}
// where feet have worn the grass away: [half width, points...], and the same turned half a circle
const PATHS = [
  [0.75, -42, -1, -37, 1, -32, 2.4, -30, 2.6], [0.55, -39, -7, -34, -10.2, -29.5, -11.5, -27.5, -14, -24, -13.2, -23.6, -12], [0.6, -24, -13, -21.5, -16.5, -18.8, -18.4, -15.6, -18.9], [0.45, -19.2, -21, -19, -18.4],
  [0.55, -39, 8, -36, 13, -33.5, 18, -30, 20.2, -25, 20, -22, 21], [0.5, -24, 17, -23.6, 19.4], [0.4, -19, -1.6, -18.8, 0.4], [0.4, -21, 7, -20.6, 4.8], [0.5, -34, -10, -36, -17, -38, -24], [0.45, -34, 18, -37, 22], [0.5, -16, 25.5, -13, 25.2], [0.4, -23, -9.6, -30, -3, -32, 1.6],
];
/** 0 on open grass, towards 1 in the middle of a trodden path. */
export function wornAt(x, z) {
  let best = 0;
  const wx = x + (noise2(x * 0.7, z * 0.7) - 0.5) * 1.1, wz = z + (noise2(x * 0.7 + 50, z * 0.7) - 0.5) * 1.1;
  for (const [w, ...p] of PATHS) for (const s of [1, -1]) for (let i = 0; i < p.length - 2; i += 2) {
    const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, qx = wx * s - ax, qz = wz * s - az;
    if (Math.abs(qx - dx / 2) > Math.abs(dx) / 2 + 2 || Math.abs(qz - dz / 2) > Math.abs(dz) / 2 + 2) continue;
    const t = Math.min(1, Math.max(0, (qx * dx + qz * dz) / (dx * dx + dz * dz))), d = Math.hypot(qx - dx * t, qz - dz * t);
    best = Math.max(best, 1 - Math.min(1, Math.max(0, (d - w * 0.5) / (w * 1.1))));
  }
  return best;
}
export function groundAt(x, z) {
  const i = Math.floor((x + BOUNDS.x) / CELL), j = Math.floor((z + BOUNDS.z) / CELL);
  if (i < 0 || j < 0 || i >= W || j >= H) return null;
  const k = j * W + i;
  return solid[k] ? null : { m: kind[k], y: high[k], edge: toSolid[k] };
}

// ---------------------------------------------------------------- hedges and ivy
/** Doorways and windows (with their shutters), so ivy leaves them alone. */
const openings = decor.filter((d) => d.type === 'window' || d.type === 'door');

export function buildHedges(group) {
  const R = random(77), core = { p: [], n: [], uv: [], c: [], i: [] }, sets = new Map(), creepers = new Map();
  // cards go into chunks of about 15 m, each thinned out by its own distance
  const chunk = (map, p) => { const k = `${Math.floor(p.x / 15)},${Math.floor(p.z / 16)}`; if (!map.has(k)) map.set(k, new Cards()); return map.get(k); };
  const face = (o, u, v, n, lu, lv, tint) => {
    // a gently lumpy sheet, never pushed inwards, so it blocks sight exactly where the box does
    const nu = Math.max(1, Math.min(60, Math.round(lu / 0.8))), nv = Math.max(1, Math.round(lv / 0.6)), b = core.p.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = o.clone().addScaledVector(u, (i / nu) * lu).addScaledVector(v, (j / nv) * lv);
      const lump = i && j && i < nu && j < nv ? 0.05 * noise2(p.x * 1.7 + p.y, p.z * 1.7 + p.y * 1.3) : 0;
      p.addScaledVector(n, lump); core.p.push(p.x, p.y, p.z);
      const nn = n.clone().addScaledVector(u, (noise2(p.x * 2 + 9, p.y * 2 + p.z * 2) - 0.5) * 0.9).addScaledVector(v, (noise2(p.z * 2 + p.x, p.y * 2 + 5) - 0.4) * 0.9).normalize(); core.n.push(nn.x, nn.y, nn.z);
      core.uv.push((p.x * Math.abs(u.x) + p.z * Math.abs(u.z)) / 1.15, (v.y ? p.y : p.x * Math.abs(v.x) + p.z * Math.abs(v.z)) / 1.15);
      const k = tint * (0.45 + 0.55 * Math.min(1, p.y / 1.1)); core.c.push(k, k, k);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = b + j * (nu + 1) + i; core.i.push(q, q + 1, q + nu + 2, q, q + nu + 2, q + nu + 1); }
  };
  for (const b of boxes) {
    if (b.m !== 'hedge') continue;
    const rim = Math.abs(b.x0 + b.x1) / 2 > 43 || Math.abs(b.z0 + b.z1) / 2 > 31.5, h = b.y1 - b.y0;
    const X = V(1, 0, 0), Z = V(0, 0, 1), dx = b.x1 - b.x0, dz = b.z1 - b.z0;
    // [origin, along, up, outward, length, height]
    const faces = [
      [V(b.x0, b.y0, b.z1), X, UP, Z, dx, h], [V(b.x1, b.y0, b.z0), X.clone().negate(), UP, Z.clone().negate(), dx, h],
      [V(b.x1, b.y0, b.z1), Z.clone().negate(), UP, X, dz, h], [V(b.x0, b.y0, b.z0), Z, UP, X.clone().negate(), dz, h],
      [V(b.x0, b.y1, b.z1), X, Z.clone().negate(), UP, dx, dz],
    ];
    for (const [o, u, v, n, lu, lv] of faces) {
      const away = rim && n.y === 0 && (n.x * b.x0 > 20 || n.z * b.z0 > 20); // the back of the outer hedge is never seen
      face(o, u, v, n, lu, lv, 0.85);
      if (away) continue;
      const top = n.y > 0, count = Math.round(lu * lv * (rim ? 12 : 20) + (lu + lv) * 5);
      for (let c = 0; c < count; c++) {
        const edge = c < (lu + lv) * 5, e1 = R() < lu / (lu + lv), s = edge && !e1 ? (R() < 0.5 ? 0.02 : 0.98) : R(), t = edge && e1 ? 0.97 : R(), size = R(0.42, 0.72) * (top ? 0.9 : 1), out = R(0.1, 0.34) / size; // sin of the tilt away from the face
        const p = o.clone().addScaledVector(u, s * lu).addScaledVector(v, t * lv);
        const spin = R(-1.25, 1.25), up = top ? u.clone().multiplyScalar(Math.cos(spin * 2.5)).addScaledVector(v, Math.sin(spin * 2.5)) : v.clone().multiplyScalar(Math.cos(spin)).addScaledVector(u, Math.sin(spin));
        const lift = Math.min(0.9, top ? out * R(0.9, 1.9) : out); // shoots stand up along the top
        up.multiplyScalar(Math.sqrt(1 - lift * lift)).addScaledVector(n, lift);
        const right = V().crossVectors(up, n).normalize().applyAxisAngle(up, R(-0.5, 0.5));
        // don't let the tips run past the ends or into the ground
        const tip = p.clone().addScaledVector(up, size); if (tip.y < 0.02) up.y = Math.abs(up.y);
        const lit = (0.62 + 0.5 * Math.min(1, p.y / 1.3)) * (0.86 + 0.24 * noise2(p.x * 0.8 + p.y, p.z * 0.8)) * (top ? 1.05 : 1), v2 = R(0.82, 1.1), warm = R(-0.06, 0.1);
        const lean = n.clone().multiplyScalar(0.75).add(V(R(-0.45, 0.45), R(0, 0.55), R(-0.45, 0.45))).normalize();
        chunk(sets, p).add({ base: p.clone().addScaledVector(n, -0.09).addScaledVector(up, -size * 0.18), up, right: right.negate(), w: size, h: size, cell: LEAF[R() < 0.95 ? 'thorn' : 'elm'], normal: (q, nn) => nn.copy(lean), tint: [0.92 * v2 * (1 + warm), 0.93 * v2, 0.86 * v2], shade0: lit * 0.5, shade1: lit, bend: R(-0.05, 0.22), nu: 1, nv: 2, wind0: 0, wind1: top ? 0.35 : 0.2, flip: R() < 0.5 });
      }
    }
  }
  buildIvy((p) => chunk(creepers, p), R);
  const g = new THREE.BufferGeometry();
  for (const [k, arr, s] of [['position', core.p, 3], ['normal', core.n, 3], ['uv', core.uv, 2], ['color', core.c, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(arr, s));
  g.setIndex(core.i);
  const inner = new THREE.Mesh(g, leafMaterial({ map: TEX.thicket, normalMap: TEX.thicketN, alphaTest: 0, thru: 0.15, side: THREE.FrontSide, wind: false, normalScale: 1.1, roughness: 0.8 }));
  inner.castShadow = inner.receiveShadow = true;
  group.add(inner);
  const mat = leafMaterial({ map: TEX.leaves, normalMap: TEX.leavesN, thru: 0.4 });
  const list = [];
  for (const [map, tris] of [[sets, 4], [creepers, 4]]) for (const c of map.values()) {
    const g = c.shuffle(R, tris).geometry(), m = new THREE.Mesh(g, mat);
    g.computeBoundingSphere(); m.receiveShadow = true; m.userData.all = g.index.count; m.userData.step = tris * 3; m.userData.keep = map === creepers ? 0.4 : 0.22;
    group.add(m); list.push(m);
  }
  return { meshes: list, follow: (v) => thin(list, v, 9, 34) };
}

/** Draw every card up close and only a share of them further off; the core behind carries the rest. */
function thin(list, v, near, far) {
  for (const m of list) {
    const b = m.geometry.boundingSphere, d = Math.max(0, Math.hypot(b.center.x - v.x, b.center.z - v.z) - b.radius * 0.8), t = Math.min(1, Math.max(0, (d - near) / (far - near)));
    m.geometry.setDrawRange(0, Math.round((m.userData.all * (1 - (1 - m.userData.keep) * Math.sqrt(t))) / m.userData.step) * m.userData.step);
  }
}
/** Ivy climbing outside walls: [x or z axis of the wall, its outer plane, from, to, height, outward sign]. */
const IVY = [
  ['z', -27, -11.9, -8.4, 5.3, -1], ['x', -1.5, -22.6, -20.4, 3.4, 1], ['z', -16, -1.9, -3.6, 4.2, 1],
  ['z', -27, 7.4, 11, 4.8, -1], ['x', 17, -18, -16.1, 5.6, 1], ['x', -21, -13.9, -12.2, 5.7, 1], ['z', -22, -29, -26, 5.2, -1],
  ['x', 21, -27.8, -24, 3.1, -1], ['z', -28, 21.2, 23, 3.2, -1],
];
function buildIvy(chunk, R) {
  for (const turn of [1, -1]) for (const [axis, plane, a, b, top, out] of IVY) {
    const n = axis === 'x' ? V(0, 0, out * turn) : V(out * turn, 0, 0), side = V().crossVectors(UP, n), lo = Math.min(a, b), hi = Math.max(a, b);
    const seed = R(0, 50), blocked = (p) => openings.some((d) => Math.abs((axis === 'x' ? p.z : p.x) - (axis === 'x' ? d.z : d.x)) < 0.6 && Math.abs((axis === 'x' ? p.x : p.z) - (axis === 'x' ? d.x : d.z)) < d.w / 2 + (d.type === 'window' ? 0.62 * d.w : 0.2) + 0.12 && p.y > d.y - 0.35 && p.y < d.y + d.h + 0.25);
    for (let c = 0, N = Math.round((hi - lo) * top * 17); c < N; c++) {
      const s = R(), y = Math.pow(R(), 1.25) * top, reach = top * (0.2 + 0.75 * noise2(seed + s * (hi - lo) * 0.9, seed) + 0.45 * noise2(seed + s * (hi - lo) * 3.4, seed + 9)) * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, Math.max(0, s * 0.94 + 0.03))) ** 0.5);
      if (y > reach || R() < (y / reach) ** 5 * 0.45) continue;
      const u = turn * (lo + s * (hi - lo)), p = axis === 'x' ? V(u, y, turn * plane) : V(turn * plane, y, u);
      if (blocked(p)) continue;
      const thick = 1 - y / reach, size = R(0.3, 0.5) + 0.36 * thick, spin = R(-2.6, 2.6), up = UP.clone().multiplyScalar(Math.cos(spin)).addScaledVector(side, Math.sin(spin)).addScaledVector(n, R(-0.02, 0.12)).normalize();
      if (blocked(p.clone().addScaledVector(up, size * 0.35)) || blocked(p.clone().addScaledVector(up, -size * 0.35)) || p.y < 0.1) continue;
      const lit = (0.55 + 0.45 * Math.min(1, y / 1)) * R(0.8, 1.08);
      chunk(p).add({ base: p.addScaledVector(n, 0.07 + 0.09 * thick * R()).addScaledVector(up, -size * 0.5), up, right: V().crossVectors(up, n).normalize().applyAxisAngle(up, R(-0.1, 0.1)).negate(), w: size, h: size, cell: LEAF.ivy, normal: (q, o) => o.copy(n).addScaledVector(UP, 0.35).addScaledVector(side, Math.sin(c) * 0.4), tint: [1.4, 1.3, 1.1], shade0: lit * 0.6, shade1: lit, bend: R(-0.05, 0.03), nu: 1, nv: 2, wind0: 0.03, wind1: 0.09, flip: R() < 0.5 });
    }
  }
}

// ---------------------------------------------------------------- flowers, weeds, fallen leaves
export function buildPlants(group) {
  const R = random(123), all = new Map(), trees = decor.filter((d) => d.type === 'tree');
  let cards;
  const at = (x, z) => { const k = `${Math.floor(x / 15)},${Math.floor(z / 16)}`; if (!all.has(k)) all.set(k, new Cards()); cards = all.get(k); };
  const plant = (cell, x, y, z, w, h, tint = 1, quads = 2) => {
    at(x, z);
    const a = R(0, 3.14);
    for (let q = 0; q < quads; q++) {
      const b = a + (q * Math.PI) / quads, right = V(Math.cos(b), 0, Math.sin(b)), lean = V(-Math.sin(b), 0, Math.cos(b)).multiplyScalar(R(-0.3, 0.3)), k = tint * R(0.85, 1.08);
      cards.add({ base: V(x - Math.sin(b) * R(-0.04, 0.04), y - 0.01, z + Math.cos(b) * R(-0.04, 0.04)), up: lean.add(UP).normalize(), right, w: w * R(0.85, 1.1), h, cell: PLANT[cell], normal: (p, n) => n.set(right.z * 0.25, 1, -right.x * 0.25), tint: [k, k, k], shade0: 0.5, shade1: 1, bend: R(-0.12, 0.12), nu: 1, nv: 2, wind0: 0, wind1: 0.22, flip: R() < 0.5 });
    }
  };
  const flat = (cell, x, y, z, s, k) => {
    at(x, z);
    const a = R(0, 6.28), t = V(Math.cos(a), R(-0.03, 0.03), Math.sin(a)), r = V(-Math.sin(a), 0, Math.cos(a));
    cards.add({ base: V(x, y + R(0.008, 0.02), z).addScaledVector(t, -s / 2), up: t.normalize(), right: r, w: s, h: s, cell: PLANT[cell], normal: (p, n) => n.set(0, 1, 0), tint: [k, k, k], shade0: 1, shade1: 1, bend: 0, nu: 1, nv: 2, wind0: 0, wind1: 0 });
  };
  for (let i = 0; i < 26000; i++) {
    const x = R(-BOUNDS.x, BOUNDS.x), z = R(-BOUNDS.z, BOUNDS.z), g = groundAt(x, z);
    if (!g || !g.m) continue;
    const near = g.edge, patch = noise2(x * 0.22 + 40, z * 0.22), p2 = noise2(x * 0.5, z * 0.5 + 70), r = R();
    if (g.m === 'grass') {
      if (near < 0.45 && near > 0.05) { if (r < 0.5) plant(R.pick(['nettle', 'nettle', 'fern', 'dock', 'grass3']), x, g.y, z, R(0.26, 0.4), R(0.18, 0.29)); }
      else if (patch > 0.66 && r < 0.10) plant(p2 > 0.62 ? 'butter' : p2 > 0.3 ? 'daisy' : 'poppy', x, g.y, z, R(0.18, 0.26), R(0.13, 0.18));
      else if (r < 0.1) plant(R.pick(['dock', 'clover', 'clover', 'grass3']), x, g.y, z, R(0.2, 0.32), R(0.08, 0.15));
    } else if (g.m === 'cobble' && near < 0.4 && near > 0.04 && r < 0.42) plant(R.pick(['dock', 'grass1', 'grass2', 'clover', 'dry1', 'nettle']), x, g.y, z, R(0.12, 0.26), R(0.06, 0.17), 0.85);
    // leaves gather under trees and against walls
    if (g.m === 'grass' || g.m === 'cobble' || g.m === 'stone') {
      let under = 9; for (const t of trees) under = Math.min(under, Math.hypot(t.x - x, t.z - z));
      const want = under < 4 ? 0.42 : near < 0.6 && g.m !== 'grass' ? 0.24 : 0.025;
      if (R() < want) flat(R() < 0.35 ? 'litter' : 'litter2', x, g.y, z, R(0.22, 0.42), R(0.55, 0.95));
    }
  }
  const mat = leafMaterial({ map: TEX.plants, normalMap: TEX.plantsN, thru: 0.3, normalScale: 0.6 }), list = [];
  for (const c of all.values()) {
    const g = c.shuffle(R, 4).geometry(), m = new THREE.Mesh(g, mat);
    g.computeBoundingSphere(); m.receiveShadow = true; m.userData.all = g.index.count; m.userData.step = 12; m.userData.keep = 0;
    group.add(m); list.push(m);
  }
  return { meshes: list, material: mat, follow: (v) => thin(list, v, 7, 32) };
}

/** The sward itself: turf over the 'grass' boxes, worn through to the earth on paths and against walls. */
export function buildTurf(group) {
  const n = W * H, d = new Uint8Array(n);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i; if (kind[k] !== 'grass' || solid[k]) continue;
    const x = (i + 0.5) * CELL - BOUNDS.x, z = (j + 0.5) * CELL - BOUNDS.z, worn = wornAt(x, z);
    d[k] = 60 + 195 * Math.min(1, Math.max(0, 1.06 - worn * 1.02 - 0.45 * Math.max(0, 0.62 - noise2(x * 0.45 + 3, z * 0.45) * 1.6)));
  }
  const mask = new THREE.DataTexture(d, W, H, THREE.RedFormat); mask.minFilter = mask.magFilter = THREE.LinearFilter; mask.unpackAlignment = 1; mask.needsUpdate = true;
  const p = [], idx = [], nn = [], uv = [], S = 4;
  for (let z = -BOUNDS.z; z < BOUNDS.z; z += S) for (let x = -BOUNDS.x; x < BOUNDS.x; x += S) {
    let any = false; for (let a = 0.1; a < S && !any; a += 0.4) for (let b = 0.1; b < S && !any; b += 0.4) any = groundAt(x + a, z + b)?.m === 'grass';
    if (!any) continue;
    const q = p.length / 3; for (const [a, b] of [[0, S], [S, S], [S, 0], [0, 0]]) { p.push(x + a, 0.004, z + b); nn.push(0, 1, 0); uv.push((x + a) / 1.9, -(z + b) / 1.9); }
    idx.push(q, q + 1, q + 2, q, q + 2, q + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ map: TEX.turf, normalMap: TEX.turfN, roughness: 0.92, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  mat.normalScale.setScalar(0.8);
  mat.onBeforeCompile = (s) => {
    s.uniforms.uMask = { value: mask }; s.uniforms.uScum = { value: TEX.scum };
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vP;\nvoid main() { vP = position;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'varying vec3 vP; uniform sampler2D uMask, uScum;\nvoid main() {').replace('#include <map_fragment>', `
      // two turned copies, swapped by slow noise, so the tile never shows
      vec3 slow = vec3(texture2D(uScum, vP.xz * 0.043).b, texture2D(uScum, vP.xz * 0.137 + 0.4).b, texture2D(uScum, vP.zx * 0.61).b) - 0.5;
      vec2 u2 = mat2(0.8, -0.6, 0.6, 0.8) * vMapUv * 0.87 + 0.31; float pick = smoothstep(-0.05, 0.05, slow.y + slow.z * 0.4);
      vec3 turf = mix(texture2D(map, vMapUv).rgb, texture2D(map, u2).rgb, pick); float tall = dot(turf, vec3(3.0, 5.0, 1.0));
      turf *= 1.0 + 0.9 * slow.x + 0.7 * slow.y; turf *= mix(vec3(1.0), vec3(1.28, 1.08, 0.88), clamp(slow.x * 2.6 + slow.z, 0.0, 1.0));
      float cover = texture2D(uMask, vP.xz / vec2(${(BOUNDS.x * 2).toFixed(1)}, ${(BOUNDS.z * 2).toFixed(1)}) + 0.5).r + slow.z * 0.45 * step(0.02, texture2D(uMask, vP.xz / vec2(${(BOUNDS.x * 2).toFixed(1)}, ${(BOUNDS.z * 2).toFixed(1)}) + 0.5).r);
      float edge = texture2D(uMask, vP.xz / vec2(${(BOUNDS.x * 2).toFixed(1)}, ${(BOUNDS.z * 2).toFixed(1)}) + 0.5).r, green = smoothstep(0.40, 0.72, cover + (tall - 0.7) * 0.25);
      vec3 earth = vec3(0.150, 0.118, 0.078) * (0.62 + tall * 0.35) * (1.0 + slow.y * 0.8 + slow.z * 0.7); // trodden, with bruised grass left in it
      diffuseColor = vec4(mix(mix(earth, turf, 0.28), turf, green), smoothstep(0.06, 0.20, edge + slow.z * 0.1));`);
  };
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.renderOrder = -0.5; group.add(m);
  return m;
}

// ---------------------------------------------------------------- grass
const TILE = 3.2, NEAR = 8, FAR = 46;
/** Grass follows the viewer: cells of tufts are copied into two instanced meshes as they come into view. */
export class Grass {
  constructor(group) {
    this.cells = [];
    const R = random(9);
    for (let z = -BOUNDS.z; z < BOUNDS.z; z += TILE) for (let x = -BOUNDS.x; x < BOUNDS.x; x += TILE) {
      const near = [], far = [];
      for (let i = 0; i < TILE * TILE * 34; i++) {
        const px = x + R() * TILE, pz = z + R() * TILE, g = groundAt(px, pz);
        if (!g) continue;
        const patch = noise2(px * 0.35, pz * 0.35) * 0.65 + noise2(px * 1.1 + 30, pz * 1.1) * 0.35, foot = Math.exp(-g.edge * 2.4);
        let h, d = R();
        if (g.m === 'grass') {
          const worn = wornAt(px, pz); if (d > (0.42 + patch * 0.75 + foot) * (1 - worn * 1.05)) continue; // worn, thinner patches
          h = (0.075 + 0.075 * patch) * (1 - 0.5 * worn) * R(0.72, 1.2) + 0.05 * foot;
        } else if (g.m === 'cobble' && g.edge < 0.5 && d < 0.3) h = R(0.03, 0.09);
        else continue;
        const dry = Math.min(1, Math.max(0, noise2(px * 0.16 + 9, pz * 0.16 + 3) * 1.3 - 0.6 + R(-0.15, 0.2)));
        const row = [px, g.y - 0.01, pz, R(0, 6.28), Math.min(h, 0.175), dry, R(0.78, 1.12) * (1 - 0.3 * foot), Math.floor(R(0, 2.25))];
        near.push(...row);
        if (i % 3 === 0) far.push(...row);
      }
      if (near.length) this.cells.push({ x: x + TILE / 2, z: z + TILE / 2, near: new Float32Array(near), far: new Float32Array(far) });
    }
    this.near = this.mesh(blades(R), 3600, true);
    this.far = this.mesh(crossed(), 16000, false);
    group.add(this.near, this.far);
  }
  mesh(geo, max, real) {
    const g = new THREE.InstancedBufferGeometry();
    g.index = geo.index; Object.assign(g.attributes, geo.attributes);
    g.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(max * 8), 8).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', new THREE.InterleavedBufferAttribute(g.buf, 4, 0)); g.setAttribute('iLook', new THREE.InterleavedBufferAttribute(g.buf, 4, 4));
    g.instanceCount = 0;
    const mat = new THREE.MeshStandardMaterial({ map: real ? null : TEX.plants, vertexColors: true, roughness: 0.68, side: THREE.DoubleSide, alphaTest: real ? 0 : 0.4, alphaToCoverage: !real, envMapIntensity: 1.1 });
    mat.onBeforeCompile = (s) => {
      leafShader(s, 0.5, false);
      s.vertexShader = s.vertexShader.replace('void main() {', `attribute vec4 iPos, iLook; ${WIND}\nvoid main() {
        float away = distance(cameraPosition.xz, iPos.xz), pick = fract(iPos.w * 7.31);
        float grow = ${real ? `1.0 - smoothstep(${(NEAR * 0.75).toFixed(1)}, ${NEAR.toFixed(1)}, away + pick * 4.0)` : `smoothstep(3.6, 7.0, away + pick * 1.5) * (1.0 - smoothstep(${(FAR * 0.55).toFixed(1)}, ${(FAR - 3).toFixed(1)}, away + pick * 9.0))`};
        float ca = cos(iPos.w), sa = sin(iPos.w); mat2 turn = mat2(ca, -sa, sa, ca);`)
        .replace('#include <uv_vertex>', real ? '#include <uv_vertex>' : 'vMapUv = vec2((uv.x + iLook.w) * 0.25, 0.75 + uv.y * 0.25);')
        .replace('#include <color_vertex>', `#include <color_vertex>
          vColor.rgb *= iLook.z * mix(vec3(1.0), vec3(${real ? '1.65, 1.3, 1.3' : '1.25, 1.05, 1.1'}), iLook.y);`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal.xz = turn * objectNormal.xz;')
        .replace('#include <begin_vertex>', `vec3 transformed = position * vec3(iLook.x * ${real ? '1.25' : '2.1'}, iLook.x * ${real ? '1.0' : '1.25'}, iLook.x * ${real ? '1.25' : '2.1'}) * grow;
          transformed.xz = turn * transformed.xz; transformed += iPos.xyz;
          transformed += windAt(iPos.xyz, position.y * iLook.x * 4.0 * grow);`);
    };
    mat.customProgramCacheKey = () => `grass${real}`;
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false; m.receiveShadow = true;
    return m;
  }
  follow(v) {
    const A = this.near.geometry, B = this.far.geometry;
    let a = 0, b = 0;
    for (const c of this.cells) {
      const q = Math.hypot(c.x - v.x, c.z - v.z);
      if (q > FAR + TILE || !v.sees(c.x, c.z, TILE * 0.75)) continue;
      if (q < NEAR + TILE * 0.75) for (let i = 0, s = c.near, o = A.buf.array; i < s.length && a < o.length; i += 8) {
        // tuft by tuft up close, where each one costs 72 triangles
        const x = s[i] - v.x, z = s[i + 2] - v.z, r = x * x + z * z, pick = (s[i + 3] * 7.31) % 1, end = NEAR + 0.8 - pick * 4;
        if (r > end * end || !v.sees(s[i], s[i + 2], 0.8)) continue;
        for (let k = 0; k < 8; k++) o[a + k] = s[i + k];
        a += 8;
      }
      // rows are in random order, so a shorter copy is a thinner lawn
      const share = Math.floor((c.far.length / 8) * (q < 16 ? 1 : q < 28 ? 0.6 : 0.35)) * 8;
      if (b + share <= B.buf.array.length) { B.buf.array.set(share < c.far.length ? c.far.subarray(0, share) : c.far, b); b += share; }
    }
    for (const [g, n] of [[A, a], [B, b]]) { g.instanceCount = n / 8; g.buf.clearUpdateRanges(); g.buf.addUpdateRange(0, n); g.buf.needsUpdate = true; }
  }
}
/** One tuft of real blades, one metre tall and scaled per tuft. */
function blades(R) {
  const p = [], n = [], c = [], idx = [];
  for (let b = 0; b < 24; b++) {
    const a = R(0, 6.28), r = Math.sqrt(R()) * 1.5, x = Math.cos(a) * r, z = Math.sin(a) * r, f = R(0, 6.28), h = R(0.5, 1.05), lean = R(0.3, 1.35) * h, w = R(0.042, 0.078), s = R(0.85, 1.12), dry = R() < 0.12;
    const dx = Math.cos(f), dz = Math.sin(f), base = p.length / 3;
    for (let k = 0; k < 3; k++) {
      const t = [0, 0.55, 1][k], y = h * (t - 0.18 * t * t), o = lean * t * t, q = w * (1 - t * t * 0.95), nx = dx * (0.25 + t * 0.3), nz = dz * (0.25 + t * 0.3);
      const lo = [0.034, 0.048, 0.014], hi = dry ? [0.27, 0.225, 0.10] : [0.125, 0.150, 0.045], g = Math.pow(t, 0.8);
      for (const e of k === 2 ? [0] : [-1, 1]) {
        p.push(x + dx * o - dz * e * q, y, z + dz * o + dx * e * q); n.push(nx - dz * e * 0.35, 1, nz + dx * e * 0.35);
        for (let i = 0; i < 3; i++) c.push((lo[i] + (hi[i] - lo[i]) * g) * s);
      }
    }
    idx.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  return attrs(p, n, c, idx);
}
/** Two crossed cards for the middle distance. */
function crossed() {
  const p = [], n = [], c = [], uv = [], idx = [];
  for (const [x, z] of [[1, 0.15], [-0.2, 1]]) {
    const b = p.length / 3;
    for (const [s, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { p.push(x * s, t * 1.25, z * s); n.push(z * 0.2 * s, 1, -x * 0.2 * s); const k = t ? 0.95 : 0.4; c.push(k, k, k); uv.push(s * 0.48 + 0.5, t); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = attrs(p, n, c, idx); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}
function attrs(p, n, c, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- puddles
const POOLS = [[-20, 1.2, 2.2], [-26.5, 3.6, 1.7], [-14.2, -4.4, 1.6], [-13.2, 3.2, 2.4], [-14.6, 10.6, 1.7], [-12.9, 16.4, 1.9], [-14.7, -10.2, 1.4], [-13.2, -18.8, 1.8], [-6.2, 7.2, 1.8], [-9.6, 20.6, 2.3], [-1.5, 19.6, 1.6], [-6.6, 26.6, 2.1], [-29.4, 1.5, 1.2]];
export function buildPuddles(group) {
  const p = [], uv = [], n = [], idx = [], add = (x, z, r) => {
    const g = groundAt(x, z); if (!g || g.m !== 'cobble') return;
    const b = p.length / 3, y = g.y + 0.004;
    for (const [s, t] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) { p.push(x + s * r, y, z + t * r * 0.8); uv.push(s, t); n.push(0, 1, 0); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  for (const [x, z, r] of POOLS) { add(x, z, r * 0.8); add(-x, -z, r * 0.8); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ color: 0x1a1711, roughness: 0.05, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, defines: { USE_UV: '' } });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uScum = { value: TEX.scum };
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vP;\nvoid main() { vP = position;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'varying vec3 vP; uniform sampler2D uScum;\nvoid main() {').replace('#include <map_fragment>', `
      float edge = 1.0 - length(vUv), lump = (texture2D(uScum, vP.xz * 0.21).b - 0.5) * 2.4 + (texture2D(uScum, vP.xz * 0.9).b - 0.5) * 0.5;
      float level = edge * 1.25 - 0.28 + lump * 0.55, pool = smoothstep(0.10, 0.16, level), damp = smoothstep(0.0, 0.12, level) * smoothstep(0.0, 0.2, edge);
      diffuseColor.a = max(pool * 0.9, damp * 0.4);`).replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularF90 = 0.55; // thin water over rough stone').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.55, 0.04, pool);');
  };
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true; m.renderOrder = 1;
  group.add(m);
  return m;
}
