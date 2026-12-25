// Roofs with thickness, sag and missing tiles; ridge, eaves and verges in real tiles; rafters, gutters,
// downpipes, chimneys, and the chapel's bell turret.
import { boxes } from '@shared/map.js';
import { R, hex, mul, vary, noise3 } from './town_kit.js';
import { buildings, STONE } from './town_walls.js';

const EAVE = 0.46, VERGE = 0.24, TH = 0.09;
export const eaveBoxes = () => buildings.flatMap((b) => { // for the sky volume
  const ax = b.ridge === 'x', y0 = b.top - 0.3, y1 = b.top + 0.15, o = EAVE;
  const rows = ax ? [[b.x0 - VERGE, b.z0 - o, b.x1 + VERGE, b.z0], [b.x0 - VERGE, b.z1, b.x1 + VERGE, b.z1 + o]] : [[b.x0 - o, b.z0 - VERGE, b.x0, b.z1 + VERGE], [b.x1, b.z0 - VERGE, b.x1 + o, b.z1 + VERGE]];
  return rows.map(([x0, z0, x1, z1]) => ({ x0, z0, x1, z1, y0, y1 }));
});

export function roofProtos(k) {
  k.proto('tile', (q) => { q.box('roof', 0.21, 0.018, 0.34, 0, 0, 0, { c: 0, jag: 0.003 }); }, { near: 17, cast: false });
  k.proto('slateTile', (q) => { q.box('slate', 0.23, 0.012, 0.36, 0, 0, 0, { c: 0, jag: 0.003 }); }, { near: 17, cast: false });
  k.proto('ridge', (q) => { q.tube('roof', [[-0.2, 0, 0], [-0.17, 0.008, 0], [0.2, 0.002, 0]], (v) => 0.125 + (v < 0.4 ? 0.012 : 0), 8, { a0: -1.75, a1: 1.75 }); q.tube('roof', [[-0.2, -0.018, 0], [0.2, -0.018, 0]], 0.12, 6, { a0: -1.75, a1: 1.75, flipped: true, tint: 0.5 }); }, { far: (q) => q.tube('roof', [[-0.19, 0, 0], [0.19, 0, 0]], 0.128, 4, { a0: -1.75, a1: 1.75 }) });
}

export function roof(k, b) {
  const L = b.ridge === 'x' ? b.w : b.d, W = (b.ridge === 'x' ? b.d : b.w) / 2, H = b.rise, slope = H / W, ang = Math.atan(slope), cs = Math.cos(ang);
  const slate = b.kind === 'chapel' || (b.kind === 'row' && b.east), key = slate ? 'slate' : 'roof', tileName = slate ? 'slateTile' : 'tile', hall = b.kind === 'hall';
  const seed = b.cx * 3.1 + b.cz, half = L / 2 + VERGE, across = W + EAVE, lift = TH / cs;
  // gentle: the surface must stay above the wall tops, and clear of the solid roof the light grid was baked from
  const sag = (x, a) => 0.05 * (1 - a / across) - 0.06 * Math.cos((x / half) * Math.PI * 0.5) * (1 - 0.7 * (a / across)) + 0.03 * (noise3(x * 0.7 + seed, a * 0.7, 1) - 0.5);
  const yTop = (x, a) => H - slope * a + lift + sag(x, a);
  // shell holes
  const holes = [];
  if ((b.kind === 'south' && b.east) || (b.kind === 'mill' && !b.east) || (b.kind === 'barn' && !b.east)) holes.push([R.r(-half * 0.45, half * 0.45), R.pick([-1, 1]), across * R.r(0.5, 0.62), R.r(0.5, 0.72)]);
  const gone = (x, s, a) => holes.some((h) => h[1] === s && Math.hypot(x - h[0], a - h[2]) < h[3] * (0.72 + 0.56 * noise3(x * 2.4, a * 2.4, seed)));
  k.at(b.cx, b.top, b.cz, b.ridge === 'x' ? 0 : Math.PI / 2, () => {
    for (const s of [1, -1]) {
      const nx = Math.round((2 * half) / 0.24), nz = Math.round(across / cs / 0.3), P = (u, v) => [-half + 2 * half * u, v * across];
      const tone = (x, a) => (0.8 + 0.3 * noise3(x * 0.45 + seed, a * 0.45, 2)) * (0.9 + 0.2 * noise3(x * 2.6, a * 2.6, seed));
      const moss = (x, a) => Math.max(0, noise3(x * 0.8, a * 0.5, seed + 9) - 0.52) * 1.6 * (0.4 + 0.6 * (a / across));
      const keep = (i, j) => !gone(-half + (2 * half * (i + 0.5)) / nx, s, ((j + 0.5) / nz) * across);
      k.grid(key, nx, nz, (u, v) => { const [x, a] = P(u, v); return [x, yTop(x, a), s * a]; }, { off: 0, flipped: s > 0, keep, uv: (u, v) => [2 * half * u, (-v * across) / cs], tintOf: (u, v) => { const [x, a] = P(u, v), t = tone(x, a), m = moss(x, a); return [t * (1 - 0.35 * m), t * (1 - 0.12 * m), t * (1 - 0.45 * m)]; } });
      const lx = Math.round(nx / 3), lz = 5; // boarding underneath
      k.grid('planks', lx, lz, (u, v) => { const [x, a] = P(u, v); return [x, yTop(x, a) - lift, s * a]; }, { flipped: s < 0, tint: 0.45, keep: (i, j) => !gone(-half + (2 * half * (i + 0.5)) / lx, s, ((j + 0.5) / lz) * across), uv: (u, v) => [2 * half * u, v * across] });
      k.grid('timber', nx, 1, (u, v) => { const x = -half + 2 * half * u; return [x, yTop(x, across) - (lift + 0.02) * v, s * (across - 0.004)]; }, { flipped: s > 0, tint: 0.6 }); // closes the edge
      // rafters: tails show under the eaves, whole lengths in the holes
      for (let x = -half + 0.1; x <= half - 0.05; x += 0.6) {
        const inHole = holes.some((h) => h[1] === s && Math.abs(x - h[0]) < h[3] * 1.3), a0 = inHole ? 0.15 : W - 0.25, a1 = across - 0.05, m = (a0 + a1) / 2;
        if (Math.abs(x) > L / 2 - 0.3 && Math.abs(x) < L / 2) continue;
        k.box('timber', hall ? 0.1 : 0.08, hall ? 0.14 : 0.11, (a1 - a0) / cs, x, yTop(x, m) - lift - 0.05, s * m, { rx: s * ang, c: 0, hide: '+y', tint: vary(0.8, 0.15) });
      }
      for (const h of holes) if (h[1] === s) { // loose battens and slipped tiles round the hole
        for (let a = h[2] - h[3]; a < h[2] + h[3]; a += 0.3) if (R() < 0.75) k.box('timber', R.r(0.7, 1.7), 0.03, 0.045, h[0] + R.r(-0.2, 0.2), yTop(h[0], a) - lift * 0.6, s * a, { rx: s * ang, ry: R.r(-0.05, 0.05), c: 0.004, tint: vary(0.9) });
        for (let i = 0; i < 34; i++) { const t = R() * 6.28, r = h[3] * R.r(0.85, 1.25), x = h[0] + Math.cos(t) * r, a = h[2] + Math.sin(t) * r; if (a > 0.3 && a < across) k.put(tileName, x, yTop(x, a) + R.r(0, 0.03), s * a, { rx: s * ang + R.r(-0.15, 0.15), ry: R.r(-0.5, 0.5), tint: vary(0.9, 0.2) }); }
      }
      // tiles you can count: eaves, verges, and slipped or lifted ones across the slope
      for (let x = -half + 0.1; x < half; x += 0.215) for (const lay of [0, 1]) { const a = across - 0.125 - lay * 0.05 + R.r(-0.006, 0.01), X = Math.min(half - 0.1, x + lay * 0.107); k.put(tileName, X, yTop(X, a) + 0.004 + lay * 0.019, s * a, { rx: s * ang - s * 0.02, ry: R.r(-0.018, 0.018), rz: R.r(-0.008, 0.008), tint: vary(0.86, 0.14) }); }
      for (const e of [-1, 1]) for (let a = 0.15; a < across; a += 0.27) k.put(tileName, e * (half - 0.05), yTop(e * half, a) + 0.008, s * a, { rx: s * ang - s * 0.05, ry: R.r(-0.04, 0.04), tint: vary(0.95, 0.18) });
      for (let i = 0; i < L * across * 0.4; i++) { const x = R.r(-half + 0.2, half - 0.2), a = R.r(0.3, across - 0.3); if (!gone(x, s, a)) k.put(tileName, x, yTop(x, a) + R.r(0.002, 0.014), s * a, { rx: s * ang - s * R.r(0.01, 0.08), ry: R() < 0.15 ? R.r(-0.35, 0.35) : R.r(-0.03, 0.03), tint: vary(0.72, 0.22) }); }
      // barge boards
      for (const e of [-1, 1]) k.box('timber', 0.035, 0.2, across / cs, e * (half - 0.03), yTop(half, across / 2) - 0.12, s * across * 0.5, { rx: s * ang, c: 0.008, tint: 0.85 });
      if (hall) {
        // straight fascia under the tiles, and boards filling the gap between wall plate and roof
        for (let i = 0; i < 6; i++) { const w = (2 * half) / 6, x = -half + w * (i + 0.5); k.box('timber', w - 0.006, 0.2, 0.04, x, yTop(x, across) - 0.125, s * (across + 0.012), { c: 0.01, tint: vary(0.9, 0.1) }); }
        const y0 = -0.1, y1 = yTop(0, W + 0.02) - lift;
        k.box('timber', L + 0.06, y1 - y0 + 0.06, 0.06, 0, (y0 + y1) / 2, s * (W + 0.02), { c: 0.01, tint: 0.7 });
      }
      gutter(k, half, across, s, yTop, b, W);
    }
    for (let x = -half + 0.18; x < half; x += 0.36) k.put('ridge', x, yTop(x, 0.0) - 0.055, 0, { ry: R.r(-0.03, 0.03), rz: R.r(-0.02, 0.02), tint: slate ? vary(hex(0x9a9088, 1.2), 0.2) : vary(0.92, 0.2) });
    if (!hall || true) for (const e of [-1, 1]) gableWall(k, b, e, L, W, H);
  });
}

function gutter(k, half, across, s, yTop, b, W) {
  if (b.kind === 'barn' || b.kind === 'hall') return;
  const y = yTop(half, across) - 0.05, z = s * (across + 0.03), tint = vary(0.95), pts = [];
  for (let i = 0; i <= 8; i++) { const x = -half + 0.02 + ((2 * half - 0.04) * i) / 8; pts.push([x, y - 0.02 - 0.035 * (x / half) + R.r(-0.006, 0.006), z]); }
  k.tube('metalDark', pts, 0.065, 6, { a0: Math.PI / 2, a1: Math.PI * 1.5, tint }); k.tube('metalDark', pts, 0.06, 6, { a0: Math.PI / 2, a1: Math.PI * 1.5, flipped: true, tint: 0.6 });
  for (let x = -half + 0.5; x < half; x += 1.2) k.box('metalDark', 0.02, 0.02, 0.2, x, y - 0.03 - 0.035 * (x / half), z - s * 0.06, { c: 0.004 });
  // downpipe at the low end, tight to the wall
  const x = half - VERGE - 0.68, zw = s * (W + 0.1), base = -b.top;
  k.tube('metalDark', [[x, y - 0.1, z], [x, y - 0.24, z], [x, y - 0.4, zw + s * 0.02], [x, y - 0.55, zw], [x, base + 0.3, zw], [x, base + 0.16, zw], [x, base + 0.07, zw + s * 0.09]], 0.045, 8, { tint });
  for (let q = base + 0.6; q < y - 0.7; q += 1.7) { k.cyl('metalDark', 0.056, 0.05, x, q, zw, { seg: 8, tint }); k.box('metalDark', 0.15, 0.025, 0.1, x, q + 0.02, zw - s * 0.05, { c: 0.004 }); }
}

function gableWall(k, b, e, L, W, H) {
  const m = b.kind === 'hall' ? 'planks' : b.m, x = e * (L / 2), n = 12, rows = 7;
  const f = (u, v) => { const y = v * (H - 0.02), z = (u * 2 - 1) * W * (1 - v); return [x, y, z]; };
  k.grid(m, n, rows, f, { flipped: e > 0, off: 0, uv: (u, v, p) => [p[2] + b.cz, p[1] + b.top], tintOf: (u, v, p) => (0.86 + 0.16 * noise3(p[2] * 0.6, p[1] * 0.6, b.cx)) * (0.72 + 0.28 * Math.min(1, ((1 - v) * W * (1 - Math.abs(u * 2 - 1)) * 1.6) / 0.7)) });
  k.at(x, 0, 0, e > 0 ? -Math.PI / 2 : Math.PI / 2, () => { // -z is now outwards
    if (b.kind === 'south' || b.kind === 'hall') {
      const bar = (u0, v0, u1, v1, w) => k.box('timber', Math.hypot(u1 - u0, v1 - v0), w, 0.06, (u0 + u1) / 2, (v0 + v1) / 2, -0.012, { rz: Math.atan2(v1 - v0, u1 - u0), c: 0.014, jag: 0.007, tint: vary(1, 0.15), hide: '+z' });
      const y = H * 0.44, hw = W * (1 - 0.44);
      bar(-hw, y, hw, y, 0.18); bar(0, 0.05, 0, H - 0.1, 0.17); for (const q of [-1, 1]) { bar(q * hw * 0.55, 0.02, q * hw * 0.55, y, 0.14); bar(q * W * 0.86, 0.06, q * hw * 0.6, y - 0.06, 0.12); bar(q * 0.08, y + 0.7, q * hw * 0.5, y + 0.06, 0.12); }
    } else if (b.kind !== 'chapel' || e * (b.ridge === 'x' ? 1 : -1) !== 0) {
      // attic light: a stone ring with louvres
      const r = b.kind === 'chapel' ? 0.55 : 0.32, y = H * 0.42, seg = 12;
      for (let i = 0; i < seg; i++) { const a = ((i + 0.5) / seg) * Math.PI * 2; k.box(b.kind === 'barn' ? 'timber' : 'limestone', (2 * Math.PI * (r + 0.07)) / seg - 0.006, 0.16, 0.1, Math.cos(a) * (r + 0.06), y + Math.sin(a) * (r + 0.06), -0.01, { rz: a + Math.PI / 2, c: 0.02, tint: vary(mul(STONE, 0.95)) }); }
      k.lathe('void', [[0, 0], [r, 0]], 14, 0, y, -0.006, { rx: -Math.PI / 2, flipped: true });
      for (let i = -3; i <= 3; i++) { const h = (i / 3.6) * r, w = Math.sqrt(r * r - h * h) * 2; k.box('trim', w, 0.09, 0.012, 0, y + h, -0.03, { rx: 0.7, c: 0, tint: 0.5 }); }
    }
  });
}

/** Brick stack: base at y0, corbelled head, clay pots. */
function stack(k, x, y0, z, h, w = 0.72, d = 0.5, pots = 2, key = 'brick') {
  const t = vary(0.85, 0.1), soot = (q, n) => mul(t, q > n - 2 ? 0.55 : 1);
  const n = Math.max(2, Math.round(h / 0.5));
  for (let i = 0; i < n; i++) k.box(key, w, h / n + 0.002, d, x, y0 + ((i + 0.5) * h) / n, z, { c: 0.018, hide: '+y-y', tint: soot(i, n) });
  [[0.04, 0.08], [0.08, 0.08], [0.03, 0.07]].forEach(([o, q], i) => k.box(key, w + o * 2, q, d + o * 2, x, y0 + h + 0.04 + i * 0.078, z, { c: 0.014, jag: 0.005, tint: mul(t, 0.6) }));
  k.box('concrete', w + 0.02, 0.06, d + 0.02, x, y0 + h + 0.26, z, { c: 0.03, tint: 0.6 });
  k.box('metalDark', w + 0.05, 0.16, d + 0.05, x, y0 + h * 0.36, z, { c: 0.01, tint: 1.3 }); // flashing
  for (let i = 0; i < pots; i++) { const px = x + ((i + 0.5) / pots - 0.5) * w * 0.86, ph = R.r(0.34, 0.5); k.lathe('roof', [[0.115, 0], [0.095, 0.05], [0.085, ph - 0.08], [0.11, ph - 0.05], [0.11, ph], [0.075, ph], [0.07, ph - 0.25]], 10, px, y0 + h + 0.27, z, { tint: vary(0.8, 0.2), rz: R.r(-0.04, 0.04) }); }
}

export function roofs(k, decor) {
  for (const b of buildings) {
    roof(k, b);
    const at = (l, a) => (b.ridge === 'x' ? [b.cx + l, b.cz + a] : [b.cx + a, b.cz + l]), L = b.ridge === 'x' ? b.w : b.d;
    if (b.kind === 'row' || b.kind === 'south') for (const e of b.kind === 'row' ? [-1, 1] : [1]) { const [x, z] = at(e * (L / 2 - 0.5), b.kind === 'row' ? 0.5 : -0.4), turn = b.ridge === 'x'; stack(k, x, b.top + b.rise - 0.9, z, 1.75, turn ? 0.5 : 0.85, turn ? 0.85 : 0.5, 2); }
    if (b.kind === 'mill' && !b.east) { const [x, z] = at(L / 2 - 0.5, 0.3); stack(k, x, b.top + b.rise - 0.8, z, 1.5, 0.5, 0.7, 1, 'stone'); }
  }
  for (const d of decor) {
    if (d.type === 'chimney') stack(k, d.x, d.y - 1.1, d.z, 4.2, 1, 1, 1);
    if (d.type === 'belltower') k.at(d.x, d.y, d.z, d.rot, () => belfry(k));
  }
  void boxes;
}

function belfry(k) {
  const S = (q = 1) => vary(mul(STONE, q), 0.1), H = 3.3, w = 1.42;
  // shaft in coursed blocks at the corners, rubble panels between
  k.box('stone', 2 * w - 0.06, H, 2 * w - 0.06, 0, H / 2, 0, { c: 0.02, hide: '-y', tint: 0.9 });
  const corner = (y0, y1, r) => { for (const x of [-1, 1]) for (const z of [-1, 1]) for (let y = y0, i = 0; y < y1 - 0.02; i++) { const h = Math.min(0.34, y1 - y), a = i % 2 ? 0.36 : 0.52, c = i % 2 ? 0.52 : 0.36; k.box('limestone', a, h - 0.006, c, x * (r - a / 2 + 0.02), y + h / 2, z * (r - c / 2 + 0.02), { c: 0.025, jag: 0.005, tint: S(0.95) }); y += h; } };
  corner(0, H, w);
  k.box('limestone', 2 * w + 0.2, 0.14, 2 * w + 0.2, 0, H + 0.03, 0, { c: 0.04, tint: S() }); k.box('limestone', 2 * w + 0.1, 0.1, 2 * w + 0.1, 0, H + 0.14, 0, { c: 0.03, tint: S(0.9) });
  // belfry: corner piers and a pointed arch on each side
  const y0 = H + 0.18, h1 = 2.05, r = 1.32;
  corner(y0, y0 + h1, r);
  for (let q = 0; q < 4; q++) k.at(0, y0, 0, (q * Math.PI) / 2, () => {
    const a = 0.72, sp = 1.0, pts = [[-r + 0.3, 0], [-a, 0]], n = 8;
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push([-a + a * (1 - Math.cos((t * Math.PI) / 2.6)) / (1 - Math.cos(Math.PI / 2.6)), sp + 0.72 * Math.sin((t * Math.PI) / 2) ** 0.9]); }
    for (let i = n - 1; i >= 0; i--) pts.push([-pts[2 + i][0], pts[2 + i][1]]);
    pts.push([a, 0], [r - 0.3, 0], [r - 0.3, h1], [-r + 0.3, h1]);
    k.prism('limestone', pts, -r + 0.05, -r + 0.36, { tint: 0.9, back: true });
    for (let i = 0; i < 4; i++) k.box('timber', 2 * a, 0.12, 0.02, 0, 0.12 + i * 0.17, -r + 0.2, { rx: 0.7, c: 0.004, tint: 0.7 }); // low louvres
  });
  k.box('timber', 2 * r - 0.2, 0.06, 2 * r - 0.2, 0, y0 + 0.02, 0, { tint: 0.6 });
  // the bell on its headstock
  k.lathe('brass', [[0.36, 0], [0.385, 0.03], [0.33, 0.1], [0.255, 0.26], [0.22, 0.42], [0.19, 0.5], [0.08, 0.56], [0, 0.57]], 18, 0, y0 + 0.62, 0, { tint: 0.75 });
  k.lathe('brass', [[0.34, 0], [0.2, 0.4], [0, 0.45]], 14, 0, y0 + 0.625, 0, { flipped: true, tint: 0.25 }); k.cyl('metalDark', 0.02, 0.5, 0, y0 + 0.55, 0); k.lathe('metalDark', [[0, 0], [0.05, 0.04], [0.05, 0.08], [0, 0.12]], 8, 0, y0 + 0.5, 0);
  k.box('timber', 2.2, 0.16, 0.16, 0, y0 + 1.28, 0, { c: 0.02 });
  k.box('limestone', 2 * r + 0.22, 0.12, 2 * r + 0.22, 0, y0 + h1 + 0.05, 0, { c: 0.035, tint: S() });
  // broached spire: square at the foot, eight-sided above, slightly bellcast
  const y1 = y0 + h1 + 0.1, prof = [[1.62, 0], [1.3, 0.35], [1.06, 0.8], [0.72, 1.75], [0.36, 2.9], [0.05, 3.95]], pos = [], idx = [], uv = [], tint = [];
  prof.forEach(([rad, y], i) => { for (let q = 0; q <= 8; q++) { const a = (q / 8) * Math.PI * 2, sq = i === 0 ? 1 : i === 1 ? 0.45 : 0, m = q % 2 ? 1 : 1 / Math.SQRT2, f = rad * (sq * (m * Math.SQRT2) + (1 - sq) * 1.04); pos.push(Math.cos(a) * f, y, -Math.sin(a) * f); uv.push([(a * rad), y * 1.08]); tint.push(0.85 + 0.2 * R()); } });
  for (let i = 0; i < prof.length - 1; i++) for (let q = 0; q < 8; q++) { const a = i * 9 + q, c = a + 9; idx.push(a, a + 1, c + 1, a, c + 1, c); }
  const at = (list) => { const p = [], u = []; for (const j of list) { p.push(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]); u.push(uv[j]); } return [p, u]; };
  const [fp, fu] = at(idx), ft = idx.map((j) => tint[j]);
  k.at(0, y1, 0, 0, () => k.raw('slate', fp, fp.map((_, i) => i).filter((i) => i < fp.length / 3), { uv: (x, y, z, i) => fu[i], tints: ft, off: 0 }));
  for (let q = 0; q < 8; q++) k.tube('metalDark', prof.map((_, i) => { const j = (i * 9 + q) * 3; return [pos[j] * 1.01, pos[j + 1] + y1 + 0.01, pos[j + 2] * 1.01]; }), 0.022, 4, { tint: 1.2 });
  k.box('timber', 3, 0.03, 3, 0, y1 - 0.01, 0, { tint: 0.4 });
  // weathercock
  const t = y1 + 3.9;
  k.cyl('metalDark', 0.018, 1.0, 0, t, 0, { seg: 6 }); k.lathe('brass', [[0, 0], [0.07, 0.05], [0.09, 0.1], [0.07, 0.15], [0, 0.2]], 10, 0, t + 0.15, 0, { tint: 0.7 });
  k.box('metalDark', 0.7, 0.016, 0.016, 0, t + 0.55, 0); k.box('metalDark', 0.016, 0.016, 0.7, 0, t + 0.55, 0);
  k.at(0, t + 0.78, 0, 0.7, () => k.prism('metalDark', [[-0.24, 0.02], [-0.1, 0], [0.08, -0.03], [0.18, 0.06], [0.2, 0.2], [0.28, 0.21], [0.21, 0.27], [0.18, 0.33], [0.12, 0.27], [0.08, 0.14], [-0.08, 0.12], [-0.2, 0.32], [-0.33, 0.28], [-0.36, 0.14]], -0.008, 0.008, { back: true }));
}
