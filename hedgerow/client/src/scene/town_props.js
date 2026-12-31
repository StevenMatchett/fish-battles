// Everything solid that isn't a building: each function fills one box of the shared map with a real object.
import { R, hex, mul, vary, noise3, solidAt } from './town_kit.js';
import { STONE } from './town_walls.js';

/** Lumpy rounded block with half-extents 0.5, for stones, bags and bales. e: squareness (2 = ball). */
export function blob(k, key, nu, nv, e, bump, seed, o = {}) {
  const pw = (v) => Math.sign(v) * Math.pow(Math.abs(v), 2 / e);
  k.grid(key, nu, nv, (u, v) => {
    const a = -u * Math.PI * 2, b = (v - 0.5) * Math.PI, c = Math.cos(b), q = u === 1 ? 0 : a;
    let x = pw(c) * pw(Math.cos(q)), y = pw(Math.sin(b)), z = pw(c) * pw(Math.sin(q));
    const n = 1 + bump * (noise3(x * 1.8 + seed, y * 1.8, z * 1.8) - 0.5) * 2;
    x *= 0.5 * n; y *= 0.5 * n; z *= 0.5 * n;
    return o.shape ? o.shape(x, y, z) : [x, y, z];
  }, { tint: o.tint, tintOf: o.tintOf, uv: (u, v) => [u * (o.us || 0.4) * 3.2, v * (o.us || 0.4) * 1.7 + seed] }); // wrapped, so no face mixes two projections
}
const FINE = { cast: false, near: 24 };
const STONES = 3, BAGS = 2;
export function propProtos(k) {
  for (let i = 0; i < STONES; i++) k.proto(`stone${i}`, (q) => blob(q, 'limestone', 8, 5, 5, 0.2, i * 7.3), { far: (q) => q.box('limestone', 0.96, 0.94, 0.96, 0, 0, 0, { c: 0, jag: 0.05, hide: '-y' }) });
  // a filled bag: flattened, bulging, creased, pinched and tied at one end
  for (let i = 0; i < BAGS; i++) k.proto(`bag${i}`, (q) => {
    blob(q, 'sandbag', 11, 6, 3.2, 0.13, i * 3.1, { us: 0.34, shape: (x, y, z) => { const p = x > 0.34 ? 1 - (x - 0.34) * 2.9 : 1, sag = 0.05 * Math.sin(x * 7 + i * 2) + 0.04 * Math.sin(z * 11 + x * 5 + i); return [x, y * p * (1 - 0.16 * Math.cos(x * 9 + i)) + (y > 0 ? sag : sag * 0.3), z * (0.58 + 0.42 * p) + 0.02 * Math.sin(y * 14 + x * 9)]; }, tintOf: (u, v, p) => 0.62 + 0.38 * Math.min(1, Math.max(0, p[1] * 1.5 + 0.62)) });
    q.box('sandbag', 0.09, 0.28, 0.4, 0.52, 0.02, 0, { c: 0, jag: 0.04, tint: 0.8 });
    q.box('rope', 0.03, 0.4, 0.48, 0.465, 0, 0, { c: 0, hide: '+x-x', tint: 0.7 });
  }, { far: (q) => blob(q, 'sandbag', 6, 4, 3.4, 0.1, i * 3.1, { us: 0.34, tintOf: (u, v, p) => 0.7 + 0.3 * (p[1] + 0.5) }) });
  k.proto('barrel', (q) => {
    const n = 14, prof = [[0.4, 0], [0.45, 0.16], [0.485, 0.38], [0.492, 0.5], [0.485, 0.62], [0.45, 0.84], [0.4, 1]];
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, w = 6.2832 / n * 0.965; q.grid('timber', 2, 6, (u, v) => { const [r, y] = prof[Math.round(v * 6)], t = a - u * w; return [Math.cos(t) * r, y, Math.sin(t) * r]; }, { uv: (u, v) => [u * 0.2 + i, v], tint: vary(0.95, 0.16) }); }
    q.lathe('void', prof.map(([r, y]) => [r - 0.012, y]), 14, 0, 0, 0);
    for (const y of [0.06, 0.25, 0.75, 0.94]) { const r = 0.4 + 0.094 * Math.sin(y * Math.PI) ** 0.85; q.lathe('metalDark', [[r, y - 0.028], [r + 0.009, y - 0.026], [r + 0.009, y + 0.026], [r, y + 0.028]], 28, 0, 0, 0); }
    for (let i = 0; i < 5; i++) { const x = (i - 2) * 0.155, w = Math.sqrt(0.385 ** 2 - x * x) * 2 - 0.02; q.box('timber', 0.15, 0.02, w, x, 0.955, 0, { c: 0.004, tint: vary(0.75, 0.15) }); }
  }, { far: (q) => q.lathe('timber', [[0.4, 0], [0.485, 0.35], [0.485, 0.65], [0.4, 1], [0, 0.97]], 10, 0, 0, 0) });
  // one metre packing case; scaled to its box
  for (const i of [0]) k.proto(`crate${i}`, (q) => {
    const t = i ? 0.8 : 1;
    q.box('planks', 0.94, 0.94, 0.94, 0, 0.5, 0, { c: 0, tint: 0.28, hide: '-y' });
    for (let f = 0; f < 5; f++) q.at(0, 0.5, 0, f < 4 ? (f * Math.PI) / 2 : 0, () => {
      const n = 6; for (let j = 0; j < n; j++) q.box('planks', 0.965, 0.965 / n - R.r(0.006, 0.014), 0.02, 0, ((j + 0.5) / n - 0.5) * 0.965, -0.472, { c: 0.004, jag: 0.002, tint: vary(t, 0.22), hide: '+z' });
      const b = { c: 0.008, jag: 0.002, hide: '+z' };
      for (const s of [-1, 1]) { q.box('planks', 0.1, 1, 0.022, s * 0.45, 0, -0.489, { ...b, c: 0.008, tint: vary(t * 0.85) }); q.box('planks', 0.8, 0.1, 0.022, 0, s * 0.45, -0.489, { ...b, tint: vary(t * 0.85) }); }
      if (f < 4 && (i || f % 2)) q.box('planks', 1.09, 0.09, 0.018, 0, 0, -0.488, { ...b, rz: 0.785, tint: vary(t * 0.85) });
      for (const x of [-0.45, 0.45]) for (const y of [-0.46, -0.43, 0.43, 0.46]) q.box('metalDark', 0.012, 0.012, 0.004, x + R.r(-0.02, 0.02), y, -0.5, { c: 0 });
    }, f === 4 ? Math.PI / 2 : 0);
  }, { far: (q) => { q.box('planks', 0.97, 0.97, 0.97, 0, 0.5, 0, { c: 0, hide: '-y', tint: 0.85 }); for (let f = 0; f < 4; f++) q.at(0, 0.5, 0, (f * Math.PI) / 2, () => { for (const e of [-1, 1]) { q.box('planks', 0.1, 1, 0.02, e * 0.45, 0, -0.49, { c: 0, hide: '+z+y-y', tint: 0.75 }); q.box('planks', 0.8, 0.1, 0.02, 0, e * 0.45, -0.49, { c: 0, hide: '+z+x-x', tint: 0.75 }); } }); } });
  k.proto('lamppost', (q) => {
    const m = 'metalDark';
    q.box(m, 0.36, 0.1, 0.36, 0, 0.05, 0, { c: 0.02 });
    q.lathe(m, [[0.17, 0.1], [0.175, 0.16], [0.13, 0.2], [0.12, 0.55], [0.14, 0.6], [0.14, 0.66], [0.085, 0.74], [0.072, 1.0], [0.085, 1.03], [0.07, 1.06], [0.055, 2.8], [0.085, 2.86], [0.06, 2.92], [0.05, 3.2], [0.1, 3.3], [0.13, 3.36]], 16, 0, 0, 0);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832; q.box(m, 0.018, 0.34, 0.018, Math.cos(a) * 0.123, 0.37, Math.sin(a) * 0.123, { c: 0.006 }); }
    q.tube(m, [[-0.3, 2.95, 0], [0.3, 2.95, 0]], 0.016, 6); for (const e of [-1, 1]) q.lathe(m, [[0, -0.03], [0.03, 0], [0, 0.03]], 8, e * 0.31, 2.95, 0);
    // four-sided lantern, wider at the top
    for (let i = 0; i < 4; i++) q.at(0, 3.38, 0, (i * Math.PI) / 2 + Math.PI / 4, () => q.tube(m, [[0.15, 0, 0], [0.235, 0.42, 0]], 0.011, 4));
    for (const [y, r] of [[3.38, 0.15], [3.8, 0.235]]) for (let i = 0; i < 4; i++) q.at(0, y, 0, (i * Math.PI) / 2, () => q.box(m, r * 1.414, 0.022, 0.022, 0, 0, -r * 0.707, { c: 0.005 }));
    q.lathe(m, [[0.27, 3.8], [0.255, 3.84], [0.11, 4.0], [0.075, 4.02], [0.085, 4.08], [0.03, 4.12], [0.035, 4.16], [0, 4.2]], 4, 0, 0, 0, { ry: Math.PI / 4 });
    }, { far: (q) => { q.lathe('metalDark', [[0.17, 0], [0.13, 0.2], [0.12, 0.6], [0.08, 0.75], [0.06, 2.85], [0.07, 3.3]], 7, 0, 0, 0); q.lathe('metalDark', [[0.27, 3.8], [0.08, 4.02], [0, 4.2]], 4, 0, 0, 0, { ry: Math.PI / 4 }); for (let i = 0; i < 4; i++) q.at(0, 3.38, 0, (i * Math.PI) / 2 + Math.PI / 4, () => q.tube('metalDark', [[0.15, 0, 0], [0.235, 0.42, 0]], 0.014, 3)); q.lathe('glass', [[0.145, 3.39], [0.23, 3.79]], 4, 0, 0, 0, { ry: Math.PI / 4 }); } });
  k.proto('bale', (q) => {
    blob(q, 'hay', 10, 6, 9, 0.05, 2, { us: 0.5, tintOf: (u, v, p) => 0.8 + 0.3 * noise3(p[0] * 9, p[1] * 22, p[2] * 9) });
    for (const x of [-0.24, 0.24]) for (const [w, h, y, z] of [[0.012, 1.02, 0, 0.505], [0.012, 1.02, 0, -0.505]]) { q.box('rope', w, h, 0.012, x, y, z, { c: 0, tint: 0.7 }); q.box('rope', w, 0.012, 1.02, x, 0.507, 0, { c: 0, tint: 0.7 }); }
    for (let i = 0; i < 16; i++) { const s = Math.floor(R() * 3), p = [R.r(-0.5, 0.5), R.r(-0.5, 0.5), R.r(-0.5, 0.5)]; p[s] = Math.sign(p[s]) * 0.505; q.box('hay', R.r(0.08, 0.24), 0.006, 0.006, ...p, { rx: R() * 6, ry: R() * 6, rz: R() * 6, c: 0, tint: vary(1.2, 0.2) }); }
  }, { far: (q) => q.box('hay', 1, 1, 1, 0, 0, 0, { c: 0 }) });
  k.proto('rubble0', (q) => { q.box('stone', 1, 0.7, 0.8, 0, 0, 0, { c: 0, jag: 0.17, tint: 0.9 }); }, FINE);
  k.proto('rubble1', (q) => { q.box('brick', 1, 0.45, 0.5, 0, 0, 0, { c: 0, jag: 0.07, tint: 0.9 }); }, FINE);
  k.proto('rubble2', (q) => { q.box('plaster', 1, 0.22, 0.75, 0, 0, 0, { c: 0, jag: 0.13, tint: 0.85 }); }, FINE);
  k.proto('splinter', (q) => { q.box('timber', 1, 0.05, 0.1, 0, 0, 0, { c: 0, jag: 0.03 }); }, FINE);
  k.proto('veg', (q) => q.lathe('ware', [[0.8, -0.55], [1, 0], [0.78, 0.6], [0.25, 0.86], [0, 0.72]], 7, 0, 0, 0), FINE);
  k.proto('ring', (q) => { q.box('metalDark', 0.16, 0.16, 0.03, 0, 0, -0.01, { c: 0.01 }); q.ring('metalDark', 0.11, 0.016, 0, -0.1, -0.05, { rx: 0.15, n: 18, seg: 6 }); q.lathe('metalDark', [[0.03, 0], [0.03, 0.06], [0, 0.07]], 8, 0, 0, -0.01, { rx: -Math.PI / 2 }); });
}

// ---------------------------------------------------------------- fillers
/** Dry-stone wall: courses of irregular stones, uneven coping. */
export function dryWall(k, b) {
  const alongX = b.x1 - b.x0 > b.z1 - b.z0, L = alongX ? b.x1 - b.x0 : b.z1 - b.z0, D = alongX ? b.z1 - b.z0 : b.x1 - b.x0, H = b.y1 - b.y0, hw = D / 2;
  k.at((b.x0 + b.x1) / 2, b.y0, (b.z0 + b.z1) / 2, alongX ? 0 : Math.PI / 2, () => {
    k.box('stone', L - 0.12, H - 0.12, D - 0.14, 0, (H - 0.12) / 2, 0, { c: 0.02, tint: 0.3, hide: '-y' });
    const rows = Math.round((H - 0.14) / 0.17), top = H - 0.14;
    for (let r = 0; r < rows; r++) for (let x = -L / 2, h = top / rows; x < L / 2 - 0.05;) {
      let w = R.r(0.22, 0.5) * (1.15 - r * 0.04); if (L / 2 - x - w < 0.16) w = L / 2 - x;
      k.put(`stone${Math.floor(R() * STONES)}`, x + w / 2, (r + 0.5) * h, R.r(-0.015, 0.015), { sx: w * 1.05, sy: h * 1.12, sz: 2 * hw + R.r(-0.03, 0.05), ry: R.r(-0.05, 0.05), rz: R.r(-0.06, 0.06), tint: vary(mul([0.5, 0.5, 0.49], r === 0 ? 0.65 : 1), 0.3) });
      x += w;
    }
    for (let x = -L / 2 + 0.02; x < L / 2 - 0.05;) { const w = Math.min(R.r(0.11, 0.24), L / 2 - x), h = R.r(0.16, 0.24); k.put(`stone${Math.floor(R() * STONES)}`, x + w / 2, top + h * 0.42, R.r(-0.02, 0.02), { sx: w * 1.08, sy: h, sz: D * R.r(0.9, 1.08), rz: R.r(-0.25, 0.25), ry: R.r(-0.1, 0.1), tint: vary([0.54, 0.54, 0.52], 0.3) }); x += w; }
  });
}
/** Dressed parapet: ashlar blocks under a rounded coping. */
export function parapet(k, b) {
  const alongX = b.x1 - b.x0 > b.z1 - b.z0, L = alongX ? b.x1 - b.x0 : b.z1 - b.z0, D = alongX ? b.z1 - b.z0 : b.x1 - b.x0, y0 = Math.max(b.y0, 0), H = b.y1 - y0;
  k.at((b.x0 + b.x1) / 2, y0, (b.z0 + b.z1) / 2, alongX ? 0 : Math.PI / 2, () => {
    const rows = Math.max(2, Math.round((H - 0.16) / 0.3)), h = (H - 0.15) / rows;
    for (let r = 0; r < rows; r++) for (let x = -L / 2 - (r % 2 ? 0 : 0.3); x < L / 2;) { const w = R.r(0.5, 0.72), a = Math.max(x, -L / 2), c = Math.min(x + w, L / 2); if (c - a > 0.06) k.box('limestone', c - a - 0.008, h - 0.008, D - 0.03 + R.r(-0.008, 0.008), (a + c) / 2, (r + 0.5) * h, 0, { c: 0.025, jag: 0.006, tint: vary(mul(STONE, r ? 0.86 : 0.64), 0.15) }); x += w; }
    const n = Math.max(1, Math.round(L / 0.85));
    for (let i = 0; i < n; i++) k.box('limestone', L / n - 0.008, 0.15, D + 0.08, ((i + 0.5) / n - 0.5) * L, H - 0.075 + R.r(-0.006, 0.006), 0, { c: 0.045, jag: 0.006, rz: R.r(-0.008, 0.008), tint: vary(mul(STONE, 0.94), 0.14) });
  });
}
export function bagWall(k, b) {
  const alongX = b.x1 - b.x0 > b.z1 - b.z0, L = alongX ? b.x1 - b.x0 : b.z1 - b.z0, D = alongX ? b.z1 - b.z0 : b.x1 - b.x0, rows = 7, h = b.y1 / rows;
  k.at((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2, alongX ? 0 : Math.PI / 2, () => {
    k.box('sandbag', L - 0.3, b.y1 - 0.15, D - 0.3, 0, (b.y1 - 0.15) / 2, 0, { tint: 0.35, hide: '-y' });
    const bag = (x, y, z, w, d, ry) => k.put(`bag${Math.floor(R() * BAGS)}`, x + R.r(-0.02, 0.02), y + R.r(-0.012, 0.012), z, { sx: w, sy: h * R.r(1.28, 1.5), sz: d, ry: ry + R.r(-0.09, 0.09), rz: R.r(-0.05, 0.05), rx: R.r(-0.05, 0.05), tint: mul(R.pick([[1.25, 1.2, 1.1], [1.15, 1.12, 1.05], [1.05, 1.05, 1.0], [1.32, 1.24, 1.1]]), R.r(0.95, 1.35)) });
    for (let r = 0; r < rows; r++) {
      const y = (r + 0.48) * h, ends = r % 3 === 2, inset = r * 0.008;
      if (ends) { const n = Math.round(L / 0.32); for (let i = 0; i < n; i++) bag(((i + 0.5) / n - 0.5) * (L - 0.04), y, 0, D + 0.02 - inset, 0.36, Math.PI / 2 * R.pick([-1, 1])); } else for (const s of [-1, 1]) {
        const n = Math.max(1, Math.round(L / 0.52)), off = r % 2 ? 0.5 : 0;
        for (let i = 0; i < n + (off ? 1 : 0); i++) { const c0 = Math.max(0, i - off) / n, c1 = Math.min(1, (i + 1 - off) / n), w = (c1 - c0) * L; if (w > 0.1) bag(((c0 + c1) / 2 - 0.5) * L, y, s * (D / 4 - inset / 2), w * 1.04, D / 2 + 0.03, R() < 0.5 ? 0 : Math.PI); }
      }
    }
  });
}
export function crate(k, b) {
  const s = b.x1 - b.x0, h = b.y1 - b.y0, x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2;
  if (Math.abs(s - 1) < 0.01 && b.y0 === 0) { k.put('barrel', x, 0, z, { sx: 1, sy: 1, sz: 1, ry: R() * 6, tint: vary(1, 0.2) }); return; }
  k.put('crate0', x, b.y0, z, { sx: s, sy: h, sz: b.z1 - b.z0, ry: Math.floor(R() * 4) * Math.PI / 2, tint: vary(1, 0.24) });
}
export function hay(k, b) {
  const W = b.x1 - b.x0, D = b.z1 - b.z0, H = b.y1 - b.y0, nx = Math.max(1, Math.round(W / 1.05)), nz = Math.max(1, Math.round(D / 0.6)), ny = Math.max(1, Math.round(H / 0.42));
  for (let y = 0; y < ny; y++) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.put('bale', b.x0 + ((i + 0.5) * W) / nx, b.y0 + ((y + 0.5) * H) / ny, b.z0 + ((j + 0.5) * D) / nz, { sx: W / nx + 0.01, sy: H / ny + 0.01, sz: D / nz + 0.01, ry: R.r(-0.025, 0.025) + (R() < 0.5 ? Math.PI : 0), tint: vary(1, 0.2) });
}
/** Market counter: planked trestle with trays of produce sunk in the top. */
export function counter(k, b) {
  const W = b.x1 - b.x0, D = b.z1 - b.z0, H = b.y1 - b.y0;
  k.at((b.x0 + b.x1) / 2, b.y0, (b.z0 + b.z1) / 2, 0, () => {
    k.box('planks', W - 0.06, H - 0.1, D - 0.06, 0, (H - 0.1) / 2, 0, { tint: 0.4, hide: '-y' });
    for (const s of [-1, 1]) { const n = Math.round(W / 0.17); for (let i = 0; i < n; i++) k.box('planks', W / n - 0.008, H - 0.13 - R() * 0.01, 0.025, ((i + 0.5) / n - 0.5) * W, (H - 0.13) / 2, s * (D / 2 - 0.018), { c: 0.005, tint: vary(0.95, 0.22) }); const m = Math.round(D / 0.17); for (let i = 0; i < m; i++) k.box('planks', 0.025, H - 0.13, D / m - 0.008, s * (W / 2 - 0.018), (H - 0.13) / 2, ((i + 0.5) / m - 0.5) * D, { c: 0.005, tint: vary(0.95, 0.22) }); }
    for (const [w, h, d, x, y, z] of [[W + 0.05, 0.12, 0.04, 0, H - 0.07, -D / 2], [W + 0.05, 0.12, 0.04, 0, H - 0.07, D / 2], [0.04, 0.12, D, -W / 2, H - 0.07, 0], [0.04, 0.12, D, W / 2, H - 0.07, 0]]) k.box('timber', w, h, d, x, y, z, { c: 0.01, tint: vary(1) });
    const trays = Math.max(1, Math.round(W / 0.62)), kinds = [[0x9c3a22, 0.045, 1], [0x7b8a3c, 0.09, 0.8], [0xb98a44, 0.05, 0.85], [0xa8652a, 0.035, 1]];
    for (let t = 0; t < trays; t++) { const x0 = ((t + 0.5) / trays - 0.5) * (W - 0.1), w = (W - 0.1) / trays; k.box('timber', 0.03, 0.11, D - 0.08, x0 + w / 2, H - 0.05, 0, { c: 0.006 }); if (R() < 0.25) continue; const [c, r, f] = R.pick(kinds); produce(k, x0, H - 0.09, 0, w - 0.08, D - 0.12, c, r, f); }
  });
}
export function produce(k, x, y, z, w, d, c, r, flat) {
  for (let i = -w / 2 + r; i < w / 2; i += r * 1.9) for (let j = -d / 2 + r; j < d / 2; j += r * 1.9) if (R() < 0.82) k.put('veg', x + i + R.r(-0.2, 0.2) * r, y + r * 0.8 + R() * 0.03, z + j + R.r(-0.2, 0.2) * r, { sx: r, sy: r * flat, sz: r, tint: vary(hex(c), 0.3), rx: R.r(-0.5, 0.5), rz: R.r(-0.5, 0.5) });
}
export function pew(k, b) {
  const W = b.x1 - b.x0, x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, D = b.z1 - b.z0, t = () => vary(0.85, 0.12);
  k.at(x, 0, z, 0, () => {
    for (const e of [-1, 1]) { k.box('timber', 0.06, 0.85, D, e * (W / 2 - 0.03), 0.425, 0, { c: 0.018, tint: t() }); k.box('timber', 0.08, 0.05, D + 0.04, e * (W / 2 - 0.03), 0.84, 0, { c: 0.02, tint: t() }); }
    for (const [y, h] of [[0.18, 0.3], [0.48, 0.28], [0.74, 0.2]]) k.box('timber', W - 0.1, h - 0.008, 0.035, 0, y, -D / 2 + 0.05, { c: 0.008, tint: t() });
    k.box('timber', W - 0.1, 0.4, D - 0.12, 0, 0.2, 0.03, { c: 0.01, tint: 0.6 }); k.box('timber', W - 0.1, 0.045, D - 0.02, 0, 0.43, 0.01, { c: 0.015, tint: t() });
    k.box('timber', W - 0.08, 0.05, 0.1, 0, 0.84, -D / 2 + 0.05, { c: 0.018, tint: t() });
  });
}
export function altar(k, b) {
  const W = b.x1 - b.x0, D = b.z1 - b.z0;
  k.at((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2, 0, () => {
    k.box('limestone', W - 0.14, 0.86, D - 0.14, 0, 0.43, 0, { c: 0.02, tint: 0.85 }); k.box('limestone', W, 0.12, D, 0, 0.06, 0, { c: 0.03, tint: 0.8 }); k.box('limestone', W, 0.12, D, 0, 0.92, 0, { c: 0.035, tint: 0.95 });
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.box('limestone', 0.44, 0.52, 0.03, (i - 1.5) * 0.55, 0.47, s * (D / 2 - 0.065), { c: 0.02, tint: 0.95 });
    k.grid('canvas', 26, 14, (u, v) => { const q = (v - 0.5) * 2 * (D / 2 + 0.36), a = Math.abs(q), over = Math.max(0, a - D / 2), x = (u - 0.5) * 1.5; return [x, 0.99 - over, Math.sign(q) * (Math.min(a, D / 2) + (over ? 0.02 + over * 0.05 * Math.sin(x * 21) : 0))]; }, { flipped: true, tint: hex(0xd8d2c0, 1.4) });
    for (const x of [-0.95, 0.95]) { k.lathe('brass', [[0.08, 0], [0.085, 0.02], [0.03, 0.05], [0.018, 0.12], [0.03, 0.15], [0.016, 0.2], [0.045, 0.26], [0.02, 0.27]], 12, x, 0.98, 0); k.cyl('ware', 0.018, R.r(0.08, 0.16), x, 1.25, 0, { seg: 8, tint: hex(0xe8dfc4) }); }
  });
}
export function oven(k, b, bakery) {
  const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, W = b.x1 - b.x0, H = b.y1;
  k.at(x, 0, z, 0, () => {
    for (let r = 0; r < 4; r++) for (let f = 0; f < 4; f++) k.at(0, r * 0.225, 0, (f * Math.PI) / 2, () => { for (let u = -W / 2 + (r % 2 ? 0 : 0.28); u < W / 2 - 0.12;) { const w = Math.min(R.r(0.4, 0.6), W / 2 - u); k.box(bakery ? 'brick' : 'limestone', w - 0.007, 0.218, 0.12, u + w / 2, 0.112, -W / 2 + 0.06, { c: 0.02, jag: 0.004, hide: '+z', tint: vary(0.86, 0.14) }); u += w; } });
    k.box('stone', W - 0.1, 0.88, W - 0.1, 0, 0.44, 0, { tint: 0.6, hide: '-y' });
    if (bakery) {
      k.box('limestone', W + 0.03, 0.1, W + 0.03, 0, H - 0.05, 0, { c: 0.03, tint: 0.85 });
      for (let f = 0; f < 4; f += 2) k.at(0, 0, 0, (f * Math.PI) / 2, () => { k.prism('void', [[-0.3, 0.42], [0.3, 0.42], [0.3, 0.62], [0.18, 0.76], [-0.18, 0.76], [-0.3, 0.62]], -W / 2 - 0.004, -W / 2 + 0.05); k.box('metalDark', 0.75, 0.05, 0.04, 0, 0.4, -W / 2 - 0.01, { c: 0.01 }); for (let i = 0; i < 7; i++) { const a = (i / 6) * Math.PI; k.box('brick', 0.1, 0.2, 0.06, Math.cos(a) * 0.4, 0.55 + Math.sin(a) * 0.27, -W / 2 - 0.005, { rz: a - Math.PI / 2, c: 0.012, tint: vary(0.7) }); } });
      for (let i = 0; i < 5; i++) loaf(k, R.r(-0.6, 0.6), H, R.r(-0.6, 0.6));
    } else {
      // running stone over bed stone, in a hooped wooden tun
      k.lathe('limestone', [[0.1, 0], [0.82, 0], [0.86, 0.03], [0.86, 0.1], [0.82, 0.13], [0.14, 0.15], [0.12, 0.05]], 28, 0, H - 0.13, 0, { tint: 0.9 }); k.cyl('metalDark', 0.05, 0.22, 0, H - 0.05, 0);
      for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; k.box('stone', 0.6, 0.012, 0.03, Math.cos(a) * 0.48, H + 0.005, -Math.sin(a) * 0.48, { ry: a + 0.35, c: 0, tint: 0.35 }); }
    }
  });
}
const loaf = (k, x, y, z) => k.lathe('ware', [[0, 0], [0.12, 0], [0.15, 0.04], [0.13, 0.09], [0.06, 0.12], [0, 0.125]], 10, x, y, z, { sx: 1.35, tint: vary(hex(0x9a5f28), 0.2), ry: R() * 6 });
export const loaves = loaf;

export function fountain(k, b, col) {
  const S = b.x1 - b.x0, H = b.y1;
  k.at((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2, 0, () => {
    for (let f = 0; f < 4; f++) k.at(0, 0, 0, (f * Math.PI) / 2, () => {
      k.box('limestone', S + 0.06, 0.12, 0.3, 0, 0.06, -S / 2 + 0.1, { c: 0.035, tint: 0.62 });
      for (let i = 0; i < 4; i++) { const w = S / 4; k.box('limestone', w - 0.008, H - 0.2, 0.2, (i - 1.5) * w, 0.32, -S / 2 + 0.12, { c: 0.022, jag: 0.004, tint: vary(mul(STONE, 0.8), 0.12) }); k.box('limestone', w - 0.2, 0.28, 0.02, (i - 1.5) * w, 0.33, -S / 2 + 0.016, { c: 0.012, tint: 0.9 }); }
      for (let i = 0; i < 3; i++) { const w = S / 3; k.box('limestone', w - 0.006, 0.14, 0.42, (i - 1) * w, H - 0.07, -S / 2 + 0.17, { c: 0.05, jag: 0.004, tint: vary(mul(STONE, 0.93), 0.12) }); }
    });
    k.grid('pool', 1, 1, (u, v) => [(u - 0.5) * (S - 0.7), H - 0.07, (v - 0.5) * (S - 0.7)], { flipped: true });
    const c = col.x1 - col.x0;
    k.box('limestone', c + 0.16, 0.34, c + 0.16, 0, H + 0.08, 0, { c: 0.04, tint: 0.7 }); k.box('limestone', c, 1.1, c, 0, H + 0.75, 0, { c: 0.05, tint: 0.88 });
    for (let f = 0; f < 4; f++) k.at(0, 0, 0, (f * Math.PI) / 2, () => { k.box('limestone', c - 0.22, 0.72, 0.03, 0, H + 0.76, -c / 2 - 0.005, { c: 0.02, tint: 0.96 }); k.lathe('brass', [[0.07, 0], [0.075, 0.03], [0.04, 0.05], [0.028, 0.18], [0.034, 0.2], [0.02, 0.19]], 10, 0, H + 0.62, -c / 2, { rx: -1.9, tint: 0.5 }); k.box('limestone', 0.12, 0.5, 0.004, 0, H + 0.33, -c / 2 - 0.021, { c: 0, tint: [0.35, 0.42, 0.3] }); });
    k.box('limestone', c + 0.2, 0.12, c + 0.2, 0, H + 1.34, 0, { c: 0.04, tint: 0.95 });
    k.lathe('limestone', [[0.36, 0], [0.38, 0.06], [0.2, 0.14], [0.15, 0.22], [0.26, 0.34], [0.27, 0.42], [0.16, 0.54], [0.05, 0.62], [0.07, 0.68], [0, 0.74]], 18, 0, H + 1.38, 0, { tint: 0.9 });
  });
}
export function steps(k, b, wood) { // one step of a flight: tread with a nosing
  const w = b.x1 - b.x0, d = b.z1 - b.z0;
  if (wood) { k.span('planks', b.x0 + 0.03, Math.max(b.y0, b.y1 - 0.5), b.z0, b.x1, b.y1 - 0.04, b.z1, { c: 0.004, tint: 0.62, hide: '-y' }); k.span('timber', b.x0, b.y1 - 0.045, b.z0 - 0.02, b.x1 + 0.015, b.y1, b.z1 + 0.02, { c: 0.014, tint: vary(0.95, 0.12) }); return; }
  const alongX = w > d, n = 2;
  for (let i = 0; i < n; i++) { const q = i / n, r = (i + 1) / n, dim = b.y1 < -0.6 ? [0.42, 0.5, 0.34] : 0.75; if (alongX) k.span('limestone', b.x0 + w * q + 0.003, b.y1 - 0.3, b.z0 - 0.01, b.x0 + w * r - 0.003, b.y1, b.z1 + 0.01, { c: 0.03, jag: 0.006, tint: vary(dim, 0.12) }); else k.span('limestone', b.x0 - 0.01, b.y1 - 0.3, b.z0 + d * q + 0.003, b.x1 + 0.01, b.y1, b.z0 + d * r - 0.003, { c: 0.03, jag: 0.006, tint: vary(dim, 0.12) }); }
  k.span('stone', b.x0 + 0.01, b.y0, b.z0 + 0.01, b.x1 - 0.01, b.y1 - 0.15, b.z1 - 0.01, { c: 0, tint: 0.5 });
}
/** Boarded balustrade in a thin solid panel. */
export function balustrade(k, b) {
  const alongX = b.x1 - b.x0 > b.z1 - b.z0, L = alongX ? b.x1 - b.x0 : b.z1 - b.z0, H = b.y1 - b.y0;
  k.at((b.x0 + b.x1) / 2, b.y0, (b.z0 + b.z1) / 2, alongX ? 0 : Math.PI / 2, () => {
    const n = Math.round(L / 0.16); for (let i = 0; i < n; i++) k.box('planks', L / n - 0.006, H - 0.08, 0.03, ((i + 0.5) / n - 0.5) * L, H / 2, 0, { c: 0.005, tint: vary(0.9, 0.18) });
    k.box('timber', L + 0.06, 0.065, 0.1, 0, H - 0.01, 0, { c: 0.02, tint: 0.95 }); for (const e of [-1, 1]) k.box('timber', 0.09, H + 0.08, 0.1, e * (L / 2 - 0.04), H / 2, 0, { c: 0.015 });
  });
}
export function table(k, b) { // farmhouse dresser base: solid to the floor
  const W = b.x1 - b.x0, D = b.z1 - b.z0, H = b.y1 - b.y0, t = () => vary(0.95, 0.12);
  k.at((b.x0 + b.x1) / 2, b.y0, (b.z0 + b.z1) / 2, 0, () => {
    k.box('timber', W - 0.08, H - 0.12, D - 0.08, 0, (H - 0.12) / 2 + 0.06, 0, { c: 0.01, tint: 0.7 }); k.box('timber', W - 0.02, 0.09, D - 0.02, 0, 0.045, 0, { c: 0.015, tint: 0.6 });
    for (let i = 0; i < 4; i++) k.box('timber', W, 0.05, D / 4 - 0.004, 0, H - 0.025, (i - 1.5) * (D / 4), { c: 0.012, jag: 0.002, tint: t() });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const x = (i - 1) * (W / 3 - 0.02); k.box('timber', W / 3 - 0.08, 0.15, 0.03, x, H - 0.16, s * (D / 2 - 0.035), { c: 0.01, tint: t() }); k.box('timber', W / 3 - 0.08, H - 0.4, 0.03, x, (H - 0.4) / 2 + 0.11, s * (D / 2 - 0.035), { c: 0.01, tint: t() }); k.box('timber', W / 3 - 0.2, H - 0.54, 0.02, x, (H - 0.4) / 2 + 0.11, s * (D / 2 - 0.018), { c: 0.014, tint: t() }); k.lathe('brass', [[0, 0], [0.012, 0], [0.018, 0.015], [0, 0.025]], 8, x, H - 0.16, s * (D / 2 - 0.02), { rx: (s * Math.PI) / 2 }); }
    clutter(k, 0, H, 0, W * 0.8, D * 0.6, 8);
  });
}
/** Bottles, bowls, a jug: small enough to stand on solid tops without pretending to be cover. */
export function clutter(k, x, y, z, w, d, n) {
  for (let i = 0; i < n; i++) {
    const px = x + R.r(-w / 2, w / 2), pz = z + R.r(-d / 2, d / 2), q = Math.floor(R() * 5);
    if (q === 0) k.lathe('ware', [[0.036, 0], [0.038, 0.02], [0.038, 0.14], [0.03, 0.18], [0.013, 0.21], [0.013, 0.27], [0.016, 0.275], [0, 0.275]], 10, px, y, pz, { tint: hex(R.pick([0x1f2f1d, 0x2c2415, 0x33443a])) });
    else if (q === 1) k.lathe('ware', [[0.05, 0], [0.055, 0.012], [0.1, 0.06], [0.105, 0.065], [0.095, 0.06], [0.04, 0.015], [0, 0.012]], 14, px, y, pz, { tint: hex(R.pick([0xb7ad97, 0x6c7f86, 0x8e5f42])) });
    else if (q === 2) { k.lathe('ware', [[0.06, 0], [0.085, 0.05], [0.09, 0.1], [0.055, 0.17], [0.06, 0.2], [0.05, 0.19], [0.045, 0.16], [0, 0.1]], 12, px, y, pz, { tint: hex(R.pick([0x8a6a4a, 0xa79c84])) }); k.ring('ware', 0.045, 0.009, px + 0.09, y + 0.12, pz, { n: 10, seg: 5, tint: hex(0x8a6a4a) }); } else if (q === 3) k.box('ware', 0.2, 0.004 + R() * 0.02, 0.28, px, y + 0.008, pz, { ry: R() * 6, c: 0.001, tint: hex(R.pick([0xb8ad92, 0xa89c80, 0x5d4a38])) });
    else k.cyl('metalDark', 0.04, 0.09, px, y, pz, { seg: 12, tint: 1.4 });
  }
}
export function bed(k, b) {
  const W = b.x1 - b.x0, D = b.z1 - b.z0;
  k.at((b.x0 + b.x1) / 2, b.y0, (b.z0 + b.z1) / 2, 0, () => {
    k.box('timber', W - 0.04, 0.42, D - 0.04, 0, 0.21, 0, { c: 0.02, tint: 0.7 });
    for (const e of [-1, 1]) for (const s of [-1, 1]) k.box('timber', 0.07, 0.74, 0.07, e * (W / 2 - 0.035), 0.37, s * (D / 2 - 0.035), { c: 0.015 });
    k.at(0, 0.5, 0, 0, () => k.grid('canvas', 20, 12, (u, v) => { const x = (u - 0.5) * 2, z = (v - 0.5) * 2, e = Math.pow(1 - Math.pow(Math.max(Math.abs(x), Math.abs(z)), 8), 0.5); return [x * (W / 2 - 0.02), -0.12 + 0.28 * e + 0.035 * noise3(x * 4, 1, z * 3), z * (D / 2)]; }, { flipped: true, tintOf: (u) => mul(hex(u < 0.72 ? 0x7a6a55 : 0xc9c0aa), 1.3) }));
    k.at(W * 0.36, 0.7, 0, 0, () => k.at(0, 0, 0, 0.08, () => { blob(k, 'canvas', 12, 8, 3, 0.08, 4, { shape: (x, y, z) => [x * 0.36, y * 0.13, z * 0.62], tint: hex(0xcfc7b2, 1.35) }); }));
  });
}

export function lorry(k, b, turn) {
  // An open-cab market lorry, no maker's mark. Everything up to 1.5 m fills the solid box; above that only
  // thin hoops and a bare windscreen frame, so it never looks like cover it isn't.
  const g = [1.75, 1.8, 1.5], rust = [2.6, 1.5, 0.95], key = 'truck', o = (c = 0.03, t = g) => ({ c, tint: vary(t, 0.06) }), W = 1.8;
  k.at((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2, turn, () => { // front towards +x, 3.9 long
    k.box('void', 3.3, 0.5, 1.2, 0, 0.42, 0, { c: 0 }); for (const s of [-1, 1]) k.box('metalDark', 3.7, 0.12, 0.08, 0, 0.58, s * 0.42, { c: 0.01, tint: 0.7 });
    for (const [x, s] of [[-1.22, 1], [-1.22, -1], [1.28, 1], [1.28, -1]]) wheel(k, x, 0.42, s * 0.77, 0.42, 0.2, s, rust);
    // bed with slatted, dropped-and-pinned sides, and its load
    k.box('planks', 2.12, 0.08, W, -0.88, 0.84, 0, { c: 0.01, tint: 0.8 });
    for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) k.box('planks', 2.12, 0.165, 0.035, -0.88, 0.97 + i * 0.175, s * (W / 2 - 0.02), { c: 0.008, jag: 0.003, tint: mul(vary(g, 0.16), 1.25) }); for (const x of [-1.85, -1.18, -0.52, 0.12]) k.box('metalDark', 0.06, 0.66, 0.03, x, 1.12, s * (W / 2 + 0.005), { c: 0.006, tint: 0.9 }); }
    for (const x of [-1.93, 0.17]) for (let i = 0; i < 3; i++) k.box('planks', 0.035, 0.165, W - 0.08, x, 0.97 + i * 0.175, 0, { c: 0.008, tint: mul(vary(g, 0.16), 1.25) });
    // sacks and a tarpaulin lashed over the load
    k.grid('canvas', 22, 18, (u, v) => { const x = (u - 0.5) * 2, z = (v - 0.5) * 2, e = Math.pow(Math.max(0, 1 - Math.pow(Math.max(Math.abs(x), Math.abs(z)), 7)), 0.6); return [-0.88 + x * 1.02, 1.2 + 0.26 * e + 0.07 * (noise3(x * 3.2, 2, z * 2.6) - 0.5) * e, z * 0.84]; }, { flipped: true, tint: hex(0x8b8763, 1.6) });
    for (const x of [-1.5, -0.88, -0.26]) k.tube('rope', Array.from({ length: 9 }, (_, i) => { const z = (i / 4 - 1) * 0.86, e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(z / 0.86), 7)), 0.6); return [x + 0.04 * Math.sin(i), 1.215 + 0.26 * e, z]; }), 0.011, 5);
    for (const x of [-1.85, -0.88, 0.1]) k.tube('metalDark', Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI; return [x, 1.45 + Math.sin(a) ** 0.7 * 0.72, Math.cos(a) * 0.86]; }), 0.014, 5);
    // scuttle, seat, wheel
    k.box(key, 0.62, 0.36, 1.62, 0.53, 0.8, 0, o(0.03)); k.box('canvas', 0.42, 0.14, 1.5, 0.44, 1.04, 0, { c: 0.05, tint: hex(0x4c3a2a, 1.3) }); k.box('canvas', 0.12, 0.44, 1.5, 0.24, 1.25, 0, { c: 0.05, rz: 0.12, tint: hex(0x4c3a2a, 1.3) });
    for (const s of [-1, 1]) { k.box(key, 0.72, 0.62, 0.035, 0.56, 1.0, s * 0.84, o(0.015)); k.box(key, 0.6, 0.02, 0.02, 0.56, 0.98, s * 0.862, o(0.006, mul(g, 0.8))); k.box('metalDark', 0.1, 0.025, 0.02, 0.32, 1.12, s * 0.872, { c: 0.006 }); k.box('metalDark', 0.95, 0.045, 0.26, 0.52, 0.46, s * 0.76, { c: 0.012, tint: 0.9 }); }
    k.box(key, 0.1, 0.62, 1.64, 0.93, 1.14, 0, o(0.03)); k.ring('metalDark', 0.2, 0.014, 0.7, 1.36, -0.38, { ry: Math.PI / 2, rx: 0, n: 20 }); k.tube('metalDark', [[0.7, 1.36, -0.38], [0.92, 1.18, -0.38]], 0.014, 5);
    for (const s of [-1, 0, 1]) k.box(key, 0.03, 0.5, 0.03, 0.95, 1.7, s * 0.79, o(0.008)); for (const y of [1.47, 1.95]) k.box(key, 0.032, 0.035, 1.62, 0.95, y, 0, o(0.008));
    // bonnet: tapering, louvred, over a slatted radiator
    const bn = (u, v) => { const x = 0.96 + u * 0.82, a = (v * 1.0 - 0.0) * Math.PI, hw = 0.5 - 0.09 * u, top = 1.44 - 0.09 * u, c = Math.cos(a), s = Math.sin(a), q = 4; const z = Math.sign(c) * Math.pow(Math.abs(c), 2 / q) * hw, y = 0.78 + Math.pow(s, 2 / q) * (top - 0.78); return [x, y, z]; };
    k.grid(key, 6, 20, bn, { tint: g, flipped: true });
    for (const s of [-1, 1]) for (let i = 0; i < 8; i++) k.box(key, 0.018, 0.22, 0.012, 1.12 + i * 0.062, 1.06, s * (0.478 - i * 0.0068), { rz: 0, ry: s * 0.5, c: 0.003, tint: mul(g, 0.8) });
    k.tube(key, [[0.96, 1.44, 0], [1.78, 1.35, 0]], 0.012, 5, { tint: mul(g, 0.8) });
    k.box(key, 0.08, 0.66, 0.86, 1.8, 1.04, 0, o(0.035, mul(g, 0.9))); k.box('void', 0.02, 0.5, 0.66, 1.84, 1.04, 0, { c: 0 }); for (let i = 0; i < 9; i++) k.box('metalDark', 0.02, 0.5, 0.018, 1.852, 1.04, (i - 4) * 0.075, { c: 0.004, tint: 1.3 }); k.lathe('brass', [[0.05, 0], [0.05, 0.03], [0.02, 0.05], [0, 0.055]], 10, 1.8, 1.37, 0, { tint: 0.6 });
    // wings, lamps, bumper
    for (const s of [-1, 1]) {
      const wing = (u, v) => { const a = Math.PI * (-0.04 + u * 1.02), r = 0.52; return [1.28 - Math.cos(a) * -r * 1.06, 0.4 + Math.sin(a) * r + (v === 0.5 ? 0.02 : 0), s * (0.62 + v * 0.28)]; };
      k.grid(key, 16, 4, wing, { tint: vary(g, 0.08), flipped: s < 0 }); k.grid(key, 16, 4, (u, v) => { const p = wing(u, v); p[1] -= 0.012; return p; }, { tint: mul(g, 0.35), flipped: s > 0 });
      k.lathe('metalDark', [[0, 0], [0.07, 0.02], [0.105, 0.08], [0.115, 0.13], [0.105, 0.135]], 16, 1.7, 1.02, s * 0.6, { rz: -Math.PI / 2, tint: g }); k.lathe('glass', [[0.105, 0], [0.07, 0.018], [0, 0.026]], 16, 1.83, 1.02, s * 0.6, { rz: -Math.PI / 2 });
      k.box(key, 0.5, 0.03, 0.26, -1.22, 0.86, s * 0.77, { c: 0.01, tint: mul(g, 0.6) });
    }
    k.box('metalDark', 0.06, 0.13, 1.7, 1.91, 0.56, 0, { c: 0.02, tint: rust }); k.tube('metalDark', [[1.95, 0.6, 0.12], [1.98, 0.5, 0.1], [1.95, 0.42, 0.12]], 0.018, 6);
    k.cyl('metalDark', 0.34, 0.16, -0.1, 0.5, 0.75, { rx: Math.PI / 2, seg: 18, tint: 0.7 });
  });
}
function wheel(k, x, y, z, r, w, s, rim) {
  k.at(x, y, z, s > 0 ? 0 : Math.PI, () => k.at(0, 0, 0, 0, () => {
    k.lathe('ware', [[r * 0.62, -w / 2 + 0.02], [r * 0.8, -w / 2], [r * 0.95, -w / 2 + 0.02], [r, -w / 4], [r, w / 4], [r * 0.95, w / 2 - 0.02], [r * 0.8, w / 2], [r * 0.62, w / 2 - 0.02]], 26, 0, 0, 0, { rx: Math.PI / 2, tint: hex(0x1b1a18) });
    for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283; for (const q of [-1, 1]) k.box('ware', 0.05, 0.02, w * 0.4, Math.cos(a + q * 0.05) * r, Math.sin(a + q * 0.05) * r, q * w * 0.22, { rz: a + Math.PI / 2, c: 0.004, tint: hex(0x1e1d1a) }); }
    k.lathe('metalDark', [[r * 0.64, -w * 0.3], [r * 0.64, w * 0.36], [r * 0.58, w * 0.38], [r * 0.55, w * 0.2], [r * 0.3, w * 0.12], [r * 0.24, w * 0.34], [0, w * 0.38]], 20, 0, 0, 0, { rx: Math.PI / 2, tint: rim });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; k.cyl('metalDark', 0.014, 0.02, Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4, w * 0.15, { rx: Math.PI / 2, seg: 6, c: 0.003 }); }
  }));
}
export function handcart(k, b) {
  const W = b.x1 - b.x0, D = b.z1 - b.z0, H = b.y1, t = () => vary(0.95, 0.18);
  k.at((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2, 0, () => {
    // sacks stowed underneath: the whole box is solid, so nothing invites a shot through
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) k.put(`bag${i % BAGS}`, s * 0.2, 0.2 + (i % 2) * 0.02, (i - 1.5) * 0.66, { sx: 0.7, sy: 0.42, sz: 0.46, ry: Math.PI / 2 + R.r(-0.12, 0.12), tint: R.r(0.8, 1.1) });
    k.box('void', W - 0.5, 0.5, D - 0.5, 0, 0.35, 0, { c: 0 });
    k.box('planks', W - 0.36, 0.3, D - 0.25, 0, 0.5, 0, { c: 0.01, tint: 0.4 });
    for (const s of [-1, 1]) k.box('timber', 0.07, 0.09, D, s * 0.4, 0.64, 0, { c: 0.014, tint: t() });
    for (let i = 0; i < 9; i++) k.box('planks', W - 0.2, 0.03, 0.3, 0, 0.7, (i - 4) * 0.315, { c: 0.006, tint: t() });
    for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) k.box('planks', 0.025, 0.14, D - 0.1, s * (W / 2 - 0.12 + i * 0.012), 0.8 + i * 0.15, 0, { c: 0.006, jag: 0.003, tint: t() }); for (let i = 0; i < 5; i++) k.box('timber', 0.04, 0.55, 0.05, s * (W / 2 - 0.07), 0.93, (i - 2) * 0.65, { c: 0.01, tint: t() }); }
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.box('planks', W - 0.24, 0.14, 0.025, 0, 0.8 + i * 0.15, s * (D / 2 - 0.07), { c: 0.006, tint: t() });
    // spoked wheels with an iron tyre
    for (const s of [-1, 1]) k.at(s * (W / 2 - 0.03), 0.56, 0, 0, () => {
      k.ring('timber', 0.49, 0.04, 0, 0, 0, { ry: Math.PI / 2, n: 24, seg: 6 }); k.lathe('metalDark', [[0.53, -0.032], [0.55, -0.032], [0.55, 0.032], [0.53, 0.032]], 28, 0, 0, 0, { rz: Math.PI / 2 }); k.lathe('timber', [[0, -0.1], [0.06, -0.1], [0.085, -0.03], [0.085, 0.03], [0.06, 0.1], [0, 0.1]], 12, 0, 0, 0, { rz: Math.PI / 2 });
      for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; k.tube('timber', [[0, Math.cos(a) * 0.07, Math.sin(a) * 0.07], [0, Math.cos(a) * 0.47, Math.sin(a) * 0.47]], 0.018, 5); }
    });
    const kinds = [[0x8f3420, 0.05, 1], [0x6d7d38, 0.1, 0.8], [0xa9793a, 0.05, 0.85], [0x9a5a26, 0.045, 1], [0xc0a060, 0.075, 0.9]];
    kinds.forEach(([c, r, f], i) => { const z = (i - 2) * 0.56; for (const s of [-1, 1]) k.box('planks', W - 0.34, 0.22, 0.018, 0, 1.12, z + s * 0.26, { c: 0.004, tint: t() }); for (const s of [-1, 1]) k.box('planks', 0.018, 0.22, 0.52, s * (W / 2 - 0.17), 1.12, z, { c: 0.004, tint: t() }); k.box('planks', W - 0.36, 0.02, 0.5, 0, 1.15, z, { tint: 0.4 }); produce(k, 0, 1.17, z, W - 0.4, 0.48, c, r, f); });
  });
}
export function plankBridge(k, b) {
  const L = b.x1 - b.x0, D = b.z1 - b.z0, n = Math.round(L / 0.22);
  for (let i = 0; i < n; i++) k.box('planks', L / n - R.r(0.008, 0.022), 0.07, D + R.r(-0.04, 0.06), b.x0 + ((i + 0.5) * L) / n, -0.036 + R.r(-0.004, 0.006), (b.z0 + b.z1) / 2 + R.r(-0.03, 0.03), { c: 0.012, jag: 0.004, rx: R.r(-0.004, 0.004), ry: R.r(-0.008, 0.008), tint: vary(0.95, 0.26) });
  for (const z of [b.z0 + 0.2, (b.z0 + b.z1) / 2, b.z1 - 0.2]) k.span('timber', b.x0 + 0.01, -0.3, z - 0.1, b.x1 - 0.01, -0.07, z + 0.1, { c: 0.02, tint: 0.6 });
  for (const x of [b.x0 + L * 0.33, b.x0 + L * 0.67]) { k.box('timber', 0.2, 0.2, D + 0.3, x, -0.4, (b.z0 + b.z1) / 2, { c: 0.02, tint: 0.55 }); for (const z of [b.z0 + 0.1, b.z1 - 0.1]) k.cyl('timber', 0.12, 1.25, x, -1.6, z, { seg: 10, tint: [0.42, 0.45, 0.34] }); }
}
export function stoneBridge(k, b) {
  // flagged deck, and an arch ring on each face over the water
  const X = (b.x1 - b.x0) / 2, Z = (b.z1 - b.z0) / 2;
  k.at((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2, 0, () => {
    for (let z = -Z; z < Z - 0.05;) { const d = Math.min(R.r(0.42, 0.62), Z - z); for (let x = -X; x < X - 0.05;) { let w = R.r(0.5, 0.95); if (X - x - w < 0.3) w = X - x; k.box('flag', w - 0.014, 0.08, d - 0.014, x + w / 2, -0.03 + R.r(-0.004, 0.004), z + d / 2, { c: 0.016, jag: 0.005, hide: '-y', tint: vary(0.82, 0.2) }); x += w; } z += d; }
    k.box('stone', 2 * X, 0.3, 2 * Z, 0, -0.35, 0, { c: 0, tint: 0.4, hide: '+y' }); k.box('stone', 2 * X, 0.06, 2 * Z, 0, -0.08, 0, { c: 0, tint: 0.3 });
    for (const s of [-1, 1]) k.at(s * (X + 0.3), 0, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2, () => {
      const n = 26, R0 = Z - 0.12, arch = (t, o = 0) => { const a = Math.PI * t; return [-Math.cos(a) * (R0 + o), -1.5 + Math.sin(a) * (0.86 + o)]; };
      const pts = [[-Z - 0.2, -1.5]]; for (let i = 0; i <= n; i++) pts.push(arch(i / n)); pts.push([Z + 0.2, -1.5], [Z + 0.2, 0.04], [-Z - 0.2, 0.04]);
      k.prism('stone', pts, -0.02, 0.28, { tint: 0.75 });
      for (let i = 0; i < 25; i++) { const a = arch(i / 25 + 0.002), c = arch((i + 1) / 25 - 0.002), d = arch((i + 1) / 25 - 0.002, 0.3), e = arch(i / 25 + 0.002, 0.3), key = i === 12; k.prism('limestone', [a, c, d, e], key ? -0.09 : -0.055, 0.3, { tint: vary(mul(STONE, i < 3 || i > 21 ? 0.55 : 0.86), 0.12) }); }
      for (let i = 0; i < 9; i++) k.box('limestone', (2 * Z + 0.4) / 9 - 0.008, 0.12, 0.14, ((i + 0.5) / 9 - 0.5) * (2 * Z + 0.4), 0.0, -0.03, { c: 0.03, tint: vary(0.85) });
    });
  });
}
export function millWheel(k, d) {
  k.at(d.x, d.y, d.z, d.rot, () => { // turns about local x
    const r = 1.85, wet = (y) => (y < -0.7 ? [0.36, 0.44, 0.3] : vary(0.78, 0.2));
    for (const x of [-0.33, 0.33]) { for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * 6.283, l = (2 * Math.PI * r) / 16 + 0.05; for (const [q, w] of [[r - 0.02, 0.2], [r - 0.32, 0.09]]) k.box('timber', 0.055, w, l * (q / r), x, Math.cos(a) * q, Math.sin(a) * q, { rx: a, c: 0.012, tint: wet(Math.cos(a) * q) }); } for (let i = 0; i < 4; i++) k.box('timber', 0.08, 2 * r - 0.3, 0.12, x * 0.93, 0, 0, { rx: (i * Math.PI) / 4 + 0.1, c: 0.014, tint: vary(0.7) }); k.ring('metalDark', r + 0.075, 0.014, x, 0, 0, { ry: Math.PI / 2, n: 40, seg: 4 }); }
    for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.283; k.box('planks', 0.66, 0.42, 0.028, 0, Math.cos(a) * (r - 0.14), Math.sin(a) * (r - 0.14), { rx: a + 0.35, c: 0.006, jag: 0.004, tint: wet(Math.cos(a) * r) }); }
    k.cyl('timber', 0.17, 1.5, 0.55, 0, 0, { rz: Math.PI / 2, seg: 12, tint: 0.8 }); for (const x of [-0.42, 0.42]) k.lathe('metalDark', [[0.18, -0.03], [0.19, -0.03], [0.19, 0.03], [0.18, 0.03]], 16, x, 0, 0, { rz: Math.PI / 2 });
    k.box('limestone', 0.16, 0.6, 0.6, -0.72, 0, 0, { c: 0.03, tint: 0.7 });
    // the launder that feeds it, on brackets from the mill wall
    k.box('planks', 0.62, 0.04, 2.6, -0.06, 2.16, -1.5, { c: 0.01, tint: 0.6 }); for (const s of [-1, 1]) k.box('planks', 0.035, 0.3, 2.6, -0.06 + s * 0.32, 2.3, -1.5, { c: 0.008, tint: vary(0.8) }); for (const z of [-0.5, -1.5, -2.6]) { k.box('timber', 0.95, 0.1, 0.1, -0.25, 2.09, z, { c: 0.012 }); k.box('timber', 0.8, 0.09, 0.09, -0.38, 1.78, z, { rz: 0.75, c: 0.012 }); }
  });
}
export function grate(k, b) {
  const L = b.x1 - b.x0, zc = (b.z0 + b.z1) / 2, x = (b.x0 + b.x1) / 2, s = Math.sign(zc);
  k.at(x, 0, zc, s > 0 ? 0 : Math.PI, () => { // -z faces the town
    for (let i = 0; i <= Math.round(L / 0.15); i++) k.box('metalDark', 0.035, 2.7, 0.035, -L / 2 + i * 0.15, -0.15, 0, { c: 0.008, tint: vary(0.9, 0.25) });
    for (const y of [-0.55, 0.3, 1.12]) k.box('metalDark', L, 0.08, 0.05, 0, y, 0, { c: 0.01, tint: hex(0x6a4a36, 1.4) });
    // culvert mouth behind
    const pts = [[-L / 2 - 1.2, -1.5], [-L / 2 + 0.4, -1.5]], n = 18; for (let i = 0; i <= n; i++) { const a = Math.PI * (i / n); pts.push([-Math.cos(a) * (L / 2 - 0.4), -0.4 + Math.sin(a) * 2.3]); } pts.push([L / 2 - 0.4, -1.5], [L / 2 + 1.2, -1.5], [L / 2 + 1.2, 3.5], [-L / 2 - 1.2, 3.5]);
    k.prism('stone', pts, 0.5, 1.6, { tint: 0.8 }); k.grid('void', 1, 1, (u, v) => [(0.5 - u) * L, -1.5 + v * 3.6, 1.55], {});
    for (let i = 0; i < 21; i++) { const f = (t, o) => { const a = Math.PI * t; return [-Math.cos(a) * (L / 2 - 0.4 + o), -0.4 + Math.sin(a) * (2.3 + o)]; }; k.prism('limestone', [f(i / 21 + 0.002, 0), f((i + 1) / 21 - 0.002, 0), f((i + 1) / 21 - 0.002, 0.4), f(i / 21 + 0.002, 0.4)], 0.44, 0.7, { tint: vary(0.85, 0.12) }); }
    for (let i = 0; i < 9; i++) k.box('limestone', (L + 2.4) / 9 - 0.01, 0.2, 1.3, ((i + 0.5) / 9 - 0.5) * (L + 2.4), 3.55, 1.05, { c: 0.05, jag: 0.008, tint: vary(0.85) });
  });
}
/** Great dressed blocks in courses: the dam, and the churchyard wall. */
export function ashlar(k, b) {
  const lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1], face = (ax, s) => {
    const p = ax === 0 ? 2 : 0, plane = s > 0 ? hi[ax] : lo[ax], L = hi[p] - lo[p], y0 = Math.max(lo[1], -2.4), H = hi[1] - y0;
    if (L < 0.4) return;
    const rows = Math.max(1, Math.round(H / 0.52)), h = H / rows;
    for (let r = 0; r < rows; r++) for (let u = r % 2 ? -0.55 : 0; u < L; u += 1.1) {
      const a = Math.max(0, u), c = Math.min(L, u + 1.1), y = y0 + (r + 0.5) * h; if (c - a < 0.08) continue;
      const m = lo[p] + (a + c) / 2, x = ax === 0 ? plane + s * 0.05 : m, z = ax === 0 ? m : plane + s * 0.05;
      if (solidAt(x + (ax === 0 ? s * 0.06 : 0), y, z + (ax === 2 ? s * 0.06 : 0), b)) continue;
      const damp = Math.min(1, Math.max(0, 1 - (y + 0.7) / 1.5)), t = vary(mul(STONE, 0.8), 0.22).map((v, i) => v * (1 - damp * [0.5, 0.34, 0.6][i]));
      if (ax === 0) k.box('limestone', 0.16, h - 0.014, c - a - 0.014, plane - s * 0.05 + R.r(-0.012, 0.012), y, m, { c: 0.03, jag: 0.008, tint: t, hide: s > 0 ? '-x' : '+x' });
      else k.box('limestone', c - a - 0.014, h - 0.014, 0.16, m, y, plane - s * 0.05 + R.r(-0.012, 0.012), { c: 0.03, jag: 0.008, tint: t, hide: s > 0 ? '-z' : '+z' });
    }
  };
  k.span('stone', b.x0 + 0.04, b.y0, b.z0 + 0.04, b.x1 - 0.04, b.y1 - 0.05, b.z1 - 0.04, { c: 0, tint: 0.35 });
  face(0, 1); face(0, -1); face(2, 1); face(2, -1);
  // slabs along the top
  const X = b.x1 - b.x0, Z = b.z1 - b.z0, nx = Math.max(1, Math.round(X / 1.2)), nz = Math.max(1, Math.round(Z / 1.2));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = b.x0 + ((i + 0.5) / nx) * X, z = b.z0 + ((j + 0.5) / nz) * Z;
    if (solidAt(x, b.y1 + 0.05, z)) continue;
    k.box('limestone', X / nx + (nx === 1 ? 0.1 : -0.012), 0.12, Z / nz + (nz === 1 ? 0.1 : -0.012), x, b.y1 - 0.06, z, { c: 0.02, jag: 0.004, tint: vary(mul(STONE, 0.78), 0.16) });
  }
}
/** A headstone, leaning a little, on its kerb. */
export function grave(k, b) {
  const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, H = b.y1 - b.y0, kind = Math.floor(R() * 3), tint = vary(mul(STONE, 0.68), 0.3);
  k.at(x, b.y0 - 0.06, z, R.r(-0.06, 0.06), () => {
    if (kind === 0) { k.box('limestone', 0.18, H, 0.14, 0, H / 2, 0, { c: 0.025, tint }); k.box('limestone', 0.6, 0.17, 0.13, 0, H * 0.68, 0, { c: 0.025, tint }); } else {
      const w = 0.33, pts = [[-w, 0], [w, 0]], n = 10; for (let i = 0; i <= n; i++) { const a = (Math.PI * i) / n, r = kind === 1 ? 0.3 : 0.16; pts.push([Math.cos(a) * w, H - r + Math.sin(a) * r]); }
      k.prism('limestone', pts, -0.07, 0.07, { tint, c: 0.02 });
    }
    k.box('stone', 0.78, 0.14, 0.26, 0, 0.09, 0, { c: 0.03, tint: 0.6 });
    for (const s of [-1, 1]) k.box('stone', 0.07, 0.1, 1.5, s * 0.38, 0.08, 0.85, { c: 0.02, tint: vary(0.62) });
    k.box('stone', 0.78, 0.1, 0.07, 0, 0.08, 1.6, { c: 0.02, tint: 0.6 });
  }, R.r(-0.05, 0.09), R.r(-0.07, 0.07));
}
/** Iron bars right across the river, on two stone cheeks. */
export function riverGrate(k, b) {
  const x = (b.x0 + b.x1) / 2, D = b.z1 - b.z0, y0 = Math.max(b.y0, -2), n = Math.round(D / 0.16);
  for (let i = 0; i <= n; i++) k.span('metalDark', x - 0.02, y0, b.z0 + (D * i) / n - 0.02, x + 0.02, b.y1 + (i % 2 ? 0.1 : 0.02), b.z0 + (D * i) / n + 0.02, { c: 0.008, tint: vary(0.9, 0.25) });
  for (const y of [-0.9, -0.1, 0.55, 1.12]) k.box('metalDark', 0.07, 0.09, D, x, y, (b.z0 + b.z1) / 2, { c: 0.012, tint: hex(0x6a4a36, 1.4) });
  for (const z of [b.z0 + 0.1, b.z1 - 0.1]) k.box('limestone', 0.5, 1.5 - y0, 0.34, x, (1.5 + y0) / 2, z, { c: 0.04, jag: 0.01, tint: vary(mul(STONE, 0.7)) });
}
void solidAt;
