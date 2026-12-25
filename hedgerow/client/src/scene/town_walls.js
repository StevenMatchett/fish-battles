// Flat surfaces (walls, floors, ground) and the masonry that dresses them: quoins, plinths, cornices,
// timber framing, chipped plaster, skirting, ceiling beams.
import { decor, WATER_Y } from '@shared/map.js';
import { R, runs, solidAt, noise3, hex, mul, vary } from './town_kit.js';

export const T = 0.3; // wall thickness in the map
export const WALLS = new Set(['cream', 'rose', 'brick', 'stone', 'barn']);
export const STONE = [1.0, 0.97, 0.9];

// ---------------------------------------------------------------- the buildings, read back from the map
export const buildings = decor.filter((d) => d.type === 'gable').map((d) => {
  const b = { x0: d.x - d.w / 2, x1: d.x + d.w / 2, z0: d.z - d.d / 2, z1: d.z + d.d / 2, top: d.y, rise: d.h, ridge: d.ridge, m: d.wall, cx: d.x, cz: d.z, w: d.w, d: d.d, east: d.x > 0, openings: [] };
  b.kind = d.wall === 'planks' ? 'hall' : d.wall === 'barn' ? 'barn' : d.y === 5 ? 'chapel' : d.wall === 'stone' ? 'mill' : d.ridge === 'z' ? 'row' : 'south';
  b.floors = b.top === 6 ? 2 : 1;
  b.storey = b.top / b.floors;
  // inside colours: painted plaster above a darker dado
  b.paint = hex({ row: b.east ? 0xe2d9bd : 0xd6e0cc, south: b.east ? 0xe6d2ba : 0xe2dcc6, mill: 0xd8d2c4, chapel: 0xe0dccf, barn: 0xffffff, hall: 0xffffff }[b.kind], 1.05);
  b.dado = hex({ row: b.east ? 0xa08c70 : 0x8a9f8e, south: b.east ? 0x9a8470 : 0xa29c80, mill: 0xaaa498, chapel: 0xb8b2a2, barn: 0xffffff, hall: 0xffffff }[b.kind], 1.05);
  return b;
});
for (const d of decor) {
  if (d.type !== 'window' && d.type !== 'door') continue;
  const on = (b) => (Math.abs(d.x - b.x0) < 0.01 || Math.abs(d.x - b.x1) < 0.01 || Math.abs(d.z - b.z0) < 0.01 || Math.abs(d.z - b.z1) < 0.01) && d.x > b.x0 - 0.01 && d.x < b.x1 + 0.01 && d.z > b.z0 - 0.01 && d.z < b.z1 + 0.01;
  const b = buildings.find(on), o = { ...d, b, soot: 0 };
  // unit vector out of the wall, and along it (local +x)
  o.nx = -Math.round(Math.sin(d.rot)); o.nz = -Math.round(Math.cos(d.rot)); o.tx = Math.round(Math.cos(d.rot)); o.tz = -Math.round(Math.sin(d.rot));
  // fire has been through a few upstairs rooms
  if (d.type === 'window' && b.floors > 1 && d.y > 3 && (b.kind === 'south' ? b.east : b.kind === 'mill' ? !b.east : b.east) && R() < 0.55) o.soot = R.r(0.7, 1);
  b.openings.push(o);
}
export const inBuilding = (x, z, m = T) => buildings.find((b) => b.kind !== 'hall' && x > b.x0 + m - 0.01 && x < b.x1 - m + 0.01 && z > b.z0 + m - 0.01 && z < b.z1 - m + 0.01);
/** The four sides as wall frames: origin at one end, local +x along the wall, local -z outwards. */
export const sides = (b) => [
  { x: b.x0, z: b.z0, ry: 0, len: b.w, nx: 0, nz: -1, tx: 1, tz: 0 }, { x: b.x1, z: b.z1, ry: Math.PI, len: b.w, nx: 0, nz: 1, tx: -1, tz: 0 },
  { x: b.x0, z: b.z1, ry: Math.PI / 2, len: b.d, nx: -1, nz: 0, tx: 0, tz: -1 }, { x: b.x1, z: b.z0, ry: -Math.PI / 2, len: b.d, nx: 1, nz: 0, tx: 0, tz: 1 },
].map((s) => ({ ...s, b, at: (u, out = 0) => [s.x + s.tx * u + s.nx * out, s.z + s.tz * u + s.nz * out],
  ops: b.openings.filter((o) => o.nx === s.nx && o.nz === s.nz).map((o) => ({ ...o, u: (o.x - s.x) * s.tx + (o.z - s.z) * s.tz })) }));

// ---------------------------------------------------------------- weathering painted into vertex colours
const allOps = buildings.flatMap((b) => b.openings);
function weather(x, y, z, nx, nz, b) {
  let k = 0.93 + 0.14 * noise3(x * 0.55, y * 0.55, z * 0.55);
  k *= 0.68 + 0.32 * Math.min(1, Math.max(0, y) / 1.1 + 0.4 * noise3(x * 1.7, 0, z * 1.7)); // splash and damp
  if (b) k *= 1 - 0.24 * Math.max(0, 1 - (b.top - y) / (0.5 + 1.3 * noise3(x * 2.3, 3, z * 2.3))); // washed down from the eaves
  let soot = 0;
  for (const o of allOps) {
    if (o.nx !== nx || o.nz !== nz || Math.abs((x - o.x) * nx + (z - o.z) * nz) > 0.4) continue;
    const u = Math.abs((x - o.x) * o.tx + (z - o.z) * o.tz); if (u > 1.6) continue;
    const under = o.y - y;
    if (o.type === 'window' && under > 0 && under < 1.1 && u < o.w / 2 + 0.2) k *= 1 - 0.2 * (1 - under / 1.1) * (0.4 + noise3(x * 6, 1, z * 6)); // sill streaks
    const up = y - (o.y + o.h * 0.75);
    if (o.soot && up > 0 && up < 2.3) soot = Math.max(soot, o.soot * (1 - up / 2.3) * Math.max(0, 1 - Math.max(0, u - o.w * 0.35 - up * 0.12) / 0.55) * (0.65 + 0.5 * noise3(x * 2, y * 2, z * 2)));
  }
  return k * (1 - 0.86 * Math.min(1, soot));
}

const FLAT = new Set(['cream', 'rose', 'brick', 'barn', 'plaster', 'grass', 'cobble', 'mud', 'dirt', 'flag', 'planks']);
const FACES = [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]];
/** One box's visible faces, cut into cells so occlusion and dirt have somewhere to live. */
export function surface(k, b, { key = () => b.m, tess = 0.5, tint = () => 1, faces } = {}) {
  const keep = k.far; k.far = 0; // walls and ground are the same at any distance
  const lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1];
  for (const [ax, s] of FACES) {
    if (faces && !faces.includes((s > 0 ? '+' : '-') + 'xyz'[ax])) continue;
    if (ax === 1 && s < 0 && b.y0 <= 0) continue;
    const [p, q] = ax === 0 ? [2, 1] : ax === 1 ? [0, 2] : [0, 1], plane = s > 0 ? hi[ax] : lo[ax], nor = [0, 0, 0];
    nor[ax] = s;
    const K = key(nor, [0, 1, 2].map((i) => (i === ax ? plane : (lo[i] + hi[i]) / 2)));
    if (!K) continue;
    const ts = typeof tess === 'function' ? tess(nor) : tess;
    const np = Math.max(1, Math.ceil((hi[p] - lo[p]) / ts - 0.01)), nq = Math.max(1, Math.ceil((hi[q] - lo[q]) / ts - 0.01));
    const pt = (u, v) => { const a = [0, 0, 0]; a[ax] = plane; a[p] = lo[p] + (hi[p] - lo[p]) * u; a[q] = lo[q] + (hi[q] - lo[q]) * v; return a; };
    // only flat-sided neighbours hide a face; props are smaller than the box they stand in
    const hid = (u, v) => { const a = pt(u, v); a[ax] += s * 0.004; const q = solidAt(...a, b); return q && ((FLAT.has(q.m) && (q.m !== 'planks' || (q.x1 - q.x0 > 1 && q.z1 - q.z0 > 1 && q.y1 - q.y0 < 0.25))) || (q.m === 'stone' && b.m === 'stone')); };
    k.grid(K, np, nq, pt, {
      off: 0, flipped: (ax === 2 ? 1 : -1) * s < 0, uv: (u, v, a) => [a[p], a[q]], tintOf: (u, v, a) => tint(a, nor),
      keep: (i, j) => ![[0.5, 0.5], [0.03, 0.03], [0.97, 0.97], [0.03, 0.97], [0.97, 0.03]].every(([a, c]) => hid((i + a) / np, (j + c) / nq)),
    });
  }  k.far = keep;
}

/** The box as a wall, floor or ceiling of building b. */
export function shell(k, box, b) {
  if (WALLS.has(box.m) && b) {
    const plastered = b.kind !== 'barn';
    const beyond = (x, z) => x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1;
    surface(k, box, {
      tess: (n) => (n[1] ? 0.6 : 0.42),
      key: (n, c) => { const x = c[0] + n[0] * 0.05, z = c[2] + n[2] * 0.05; return plastered && (inBuilding(x, z) || (!beyond(x, z) && !n[1])) ? 'plaster' : box.m; },
      tint: (a, n) => {
        const x = a[0] + n[0] * 0.05, z = a[2] + n[2] * 0.05;
        if (plastered && !beyond(x, z)) { const y = a[1] % b.storey; return mul(y < 0.95 && b.kind !== 'mill' ? b.dado : b.paint, 0.8 + 0.2 * Math.min(1, y * 2 + 0.3) - 0.12 * noise3(a[0], a[1], a[2])); }
        return weather(...a, n[0], n[2], b);
      },
    });
  } else surface(k, box, { tess: 0.6, key: (n) => (n[1] < 0 && b && b.floors > 1 ? 'plaster' : box.m), tint: (a) => 0.86 + 0.2 * noise3(a[0] * 0.8, a[1], a[2] * 0.8) });
}

/** Banks and streets. Their sides, down in the canal, are quay masonry. */
export function groundBox(k, b) {
  const thin = b.y1 - b.y0 < 0.05 || b.y1 < 0;
  surface(k, b, {
    faces: thin ? '+y' : '+y+x-x+z-z', tess: (n) => (n[1] ? (b.m === 'mud' ? 2 : 0.7) : 0.5), key: (n) => (n[1] ? b.m : 'stone'),
    tint: (a, n) => {
      const g = noise3(a[0] * 0.35, 1, a[2] * 0.35) * 0.6 + noise3(a[0] * 1.1, 4, a[2] * 1.1) * 0.4;
      if (n[1]) return 0.8 + 0.3 * g;
      const wet = Math.max(0, Math.min(1, (WATER_Y + 0.28 + g * 0.2 - a[1]) / 0.3)); // weed below the tide line
      return [0.8 - 0.5 * wet, 0.78 - 0.38 * wet, 0.72 - 0.5 * wet].map((v) => v * (0.8 + 0.3 * g));
    },
  });
}

// ---------------------------------------------------------------- masonry
const spans = (s, y) => runs(0, s.len, (u) => { const [x, z] = s.at(u, -0.15); return !!solidAt(x, y, z); }, 0.04);

export function masonry(k, b) {
  if (b.kind === 'hall') return;
  const stone = b.m === 'stone', barn = b.kind === 'barn', framed = b.kind === 'south';
  for (const [x, z, sx, sz] of [[b.x0, b.z0, 1, 1], [b.x1, b.z0, -1, 1], [b.x0, b.z1, 1, -1], [b.x1, b.z1, -1, -1]]) {
    const block = (key, y0, y1, p, lx, lz, o) => k.span(key, Math.min(x - p * sx, x + lx * sx), y0, Math.min(z - p * sz, z + lz * sz), Math.max(x - p * sx, x + lx * sx), y1, Math.max(z - p * sz, z + lz * sz), o);
    if (barn) { block('timber', 0.35, b.top, 0.035, 0.2, 0.2, { c: 0.02, tint: vary(0.95) }); continue; }
    const top = framed ? b.storey - 0.12 : b.top - 0.14;
    for (let y = 0, i = R() < 0.5 ? 0 : 1; y < top - 0.08; i++) {
      const h = Math.min(top - y, R.r(0.27, 0.36));
      block('limestone', y + 0.004, y + h - 0.004, 0.012 + R.r(0, 0.007), (i % 2 ? 0.3 : 0.5) + R.r(-0.03, 0.03), (i % 2 ? 0.5 : 0.3) + R.r(-0.03, 0.03), { c: 0.016, jag: 0.004, tint: vary(mul(STONE, y < 0.4 ? 0.62 : 0.84), 0.16), hide: (sx > 0 ? '+x' : '-x') + (sz > 0 ? '+z' : '-z') });
      y += h;
    }
    if (framed) block('timber', b.storey, b.top, 0.035, 0.2, 0.2, { c: 0.02 });
  }
  for (const s of sides(b)) {
    k.at(s.x, 0, s.z, s.ry, () => {
      const strip = (key, y, h, out, o = {}) => {
        for (const [p, q] of spans(s, y + h / 2)) {
          const a = p < 0.02 ? -out : p, e = q > s.len - 0.02 ? s.len + out : q, n = Math.max(1, Math.round((e - a) / (o.len || 1.4)));
          for (let i = 0; i < n; i++) k.span(key, a + ((e - a) * i) / n + 0.003, y, -out - R() * 0.006, a + ((e - a) * (i + 1)) / n - 0.003, y + h, 0.02, { c: 0.018, hide: '+z', ...o, tint: vary(o.tint ?? 1, 0.1) });
        }
      };
      if (stone) strip('limestone', 0, 0.26, 0.05, { c: 0.035, len: 0.9, tint: mul(STONE, 0.66) }); else strip('stone', 0, 0.36, 0.05, { c: 0.035, len: 0.95, tint: 0.74 });
      if (barn) { strip('timber', b.top - 0.24, 0.2, 0.04, { len: 5 }); strip('timber', 0.36, 0.14, 0.045, { len: 5 }); battens(k, s, b); }
      else if (framed) frame(k, s, b);
      else {
        if (b.floors > 1) strip('limestone', b.storey - 0.09, 0.14, 0.035, { tint: STONE });
        strip('limestone', b.top - 0.15, 0.08, 0.035, { tint: STONE }); strip('limestone', b.top - 0.08, 0.1, 0.075, { c: 0.025, tint: STONE });
      }
      if (b.kind === 'chapel') for (const u of [2.05, s.len / 2, s.len - 2.05]) {
        // shallow pilaster buttresses, where nothing opens
        if (s.ops.some((o) => Math.abs(o.u - u) < o.w / 2 + 0.55)) continue;
        for (let y = 0; y < 3.5; y += 0.36) k.span('limestone', u - R.r(0.29, 0.31), y, -0.18, u + R.r(0.29, 0.31), y + 0.352, 0.02, { c: 0.025, jag: 0.004, hide: '+z', tint: vary(mul(STONE, y < 0.4 ? 0.7 : 0.9), 0.12) });
        k.box('limestone', 0.64, 0.6, 0.14, u, 3.84, -0.07, { rx: 0.32, c: 0.025, tint: 0.85 });
      }
    });
    if (!stone && !barn) chips(k, s, b, framed);
    if (!barn) k.close(26, () => skirting(k, s, b));
  }
  k.close(34, () => beams(k, b));
}

/** Board-and-batten cladding on the barn. */
function battens(k, s, b) {
  for (let u = 0.45; u < s.len - 0.3; u += 0.42) for (const [y0, y1] of runs(0.5, b.top - 0.24, (y) => { const [x, z] = s.at(u, -0.15); return !!solidAt(x, y, z); })) {
    if (y1 - y0 < 0.1 || R() < 0.04) continue;
    k.span('barn', u - 0.028, y0, -0.024, u + 0.028, y1 - (R() < 0.06 ? R.r(0.1, 0.5) : 0), 0.01, { c: 0.008, hide: '+z', tint: vary(0.9, 0.2) });
  }
}

/** Oak framing on an upper storey: sole plate, top plate, posts, braces; clear of the windows. */
function frame(k, s, b) {
  const y0 = b.storey, H = b.storey, out = 0.032;
  const bar = (u0, v0, u1, v1, w) => k.box('timber', Math.hypot(u1 - u0, v1 - v0), w, 0.05, (u0 + u1) / 2, y0 + (v0 + v1) / 2, -out + 0.025, { rz: Math.atan2(v1 - v0, u1 - u0), c: 0.014, jag: 0.007, tint: vary(1, 0.15), hide: '+z' });
  bar(-0.03, -0.02, s.len + 0.03, -0.02, 0.22); bar(-0.03, H - 0.12, s.len + 0.03, H - 0.12, 0.2);
  for (let u = 0.35; u < s.len; u += 0.62) k.box('timber', 0.16, 0.16, 0.1, u, y0 - 0.2, -0.045, { c: 0.02, tint: vary(1, 0.15), hide: '+z' }); // joist ends
  const ups = s.ops.filter((o) => o.y > y0 - 0.1), posts = [0.1];
  for (const o of ups) for (const e of [-1, 1]) posts.push(o.u + e * (o.w / 2 + 0.17));
  for (let i = 1, n = Math.round(s.len / 1.05); i < n; i++) { const u = (s.len * i) / n; if (!ups.some((o) => Math.abs(o.u - u) < o.w / 2 + 0.45) && !posts.some((p) => Math.abs(p - u) < 0.5)) posts.push(u); }
  posts.push(s.len - 0.1); posts.sort((a, c) => a - c);
  posts.forEach((u, i) => {
    if (i && i < posts.length - 1) bar(u, 0.09, u, H - 0.22, 0.15);
    const q = posts[i + 1]; if (!q || q - u < 0.4) return;
    const last = i === posts.length - 2;
    if (ups.some((o) => o.u > u && o.u < q)) bar(u, 0.72, q, 0.72, 0.13);
    else if (i === 0 || last || i % 3 === 0) { if (last || i % 2) bar(q - 0.08, 0.12, u + 0.08, H - 0.26, 0.13); else bar(u + 0.08, 0.12, q - 0.08, H - 0.26, 0.13); } else bar(u, 1.4, q, 1.4, 0.12);
  });
}

/** Places where the render has come away and the brick or rubble behind shows. */
function chips(k, s, b, framed) {
  const count = b.m === 'brick' ? 0 : Math.round(s.len / 2.2), under = b.east ? 'stone' : 'brick', n = 40;
  for (let i = 0, tries = 0; i < count && tries < 80; tries++) {
    const big = R() < 0.4, rx = big ? R.r(0.4, 0.85) : R.r(0.12, 0.35), ry = big ? R.r(0.3, 0.6) : R.r(0.1, 0.3);
    const u = R.r(0.55 + rx, s.len - 0.55 - rx), y = R() < 0.6 ? R.r(0.37 + ry * 0.5, 1.1) : R.r(1.2, (framed ? b.storey : b.top) - 0.5 - ry);
    if (s.ops.some((o) => Math.abs(o.u - u) < o.w / 2 + rx + (o.type === 'window' ? 0.8 : 0.3) && y + ry > o.y - 0.25 && y - ry < o.y + o.h + 0.3)) continue;
    if (b.floors > 1 && Math.abs(y - b.storey) < ry + 0.15) continue;
    const sd = R() * 90, r = Array.from({ length: n }, (_, j) => { const a = (j / n) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a); return 0.42 + 0.62 * noise3(c * 1.3 + sd, q * 1.3, 1) + 0.3 * noise3(c * 4 + sd, q * 4, 2) + 0.12 * R(); }), cut = Math.max(0.37, y - ry * 1.2);
    k.at(s.x, 0, s.z, s.ry, () => {
      const ring = (f, z) => r.map((q, j) => { const a = -(j / n) * Math.PI * 2; return [u + Math.cos(a) * (rx * q + f), Math.max(cut - f * 0.4, y + Math.sin(a) * (ry * q + f)), z]; });
      const inner = ring(0, -0.004), pos = [u, y, -0.004, ...inner.flat()], idx = [];
      for (let j = 0; j < n; j++) idx.push(0, 1 + j, 1 + ((j + 1) % n));
      k.raw(under, pos, idx, { tints: [0.9, ...inner.map(() => 0.5)], off: 0 });
      const p2 = [], t2 = [], i2 = [];
      for (const [l, t] of [[inner, 0.5], [ring(0.008, -0.014), 1.1], [ring(0.06, -0.001), 0.95]]) for (const p of l) { p2.push(...p); t2.push(t); }
      for (let q = 0; q < 2; q++) for (let j = 0; j < n; j++) { const a = q * n + j, c = q * n + ((j + 1) % n); i2.push(a, a + n, c, c, a + n, c + n); }
      k.raw(b.m, p2, i2, { tints: t2, off: 0 });
    });
    (s.b.fallen ||= []).push([...s.at(u, 0.12), rx]); // what fell off lies below
    i++;
  }
}

/** Skirting boards and a dado rail inside. */
function skirting(k, s, b) {
  k.at(s.x, 0, s.z, s.ry, () => {
    for (let f = 0; f < b.floors; f++) {
      const y = f * b.storey;
      const put = (key, y0, h, t, tint) => {
        const clear = (u) => { const [x, z] = s.at(u, -0.15), [ix, iz] = s.at(u, -0.34); return !!solidAt(x, y + y0 + h / 2, z) && !solidAt(ix, y + y0 + h / 2, iz); };
        for (const [p, q] of runs(T, s.len - T, clear)) if (q - p > 0.1) k.span(key, p, y + y0, T - 0.01, q, y + y0 + h, T + t, { c: 0.007, tint, hide: '-z' });
      };
      if (b.kind === 'row' || b.kind === 'south') { put('trim', 0.02, 0.13, 0.018, mul(b.dado, 0.6)); put('trim', 0.93, 0.05, 0.022, mul(b.dado, 0.6)); } else put('limestone', 0.02, 0.16, 0.03, 0.75);
    }
  });
}

/** Ceiling beams under every ceiling, stopping at stairwells. */
function beams(k, b) {
  const alongX = b.w <= b.d, across = alongX ? b.d : b.w, span = alongX ? b.w : b.d, big = b.kind === 'chapel' || b.kind === 'barn', step = big ? 2 : 0.95, W = big ? 0.22 : 0.14, H = big ? 0.24 : 0.16;
  const P = (l, a) => (alongX ? [b.x0 + l, b.z0 + a] : [b.x0 + a, b.z0 + l]);
  for (let f = 0; f < b.floors; f++) {
    const y = (f + 1) * b.storey - 0.2, n = Math.round((across - 0.6) / step);
    for (let i = 0; i < n; i++) {
      const a = T + ((i + 0.5) / n) * (across - 0.6);
      for (const [p, q] of runs(T, span - T, (l) => { const [x, z] = P(l, a); return !!solidAt(x, y + 0.1, z) && !solidAt(x, y - H * 0.5, z); })) {
        if (q - p < 0.3) continue;
        const [x, z] = P((p + q) / 2, a);
        k.box('timber', alongX ? q - p : W, H, alongX ? W : q - p, x, y - H / 2 + 0.01, z, { c: 0.018, jag: 0.006, tint: vary(0.85, 0.12), hide: '+y' });
        if (big) for (const e of [p, q]) { // knee braces up from the wall
          const dir = e === p ? 1 : -1, [bx, bz] = P(e + dir * 0.32, a);
          k.box('timber', alongX ? 0.9 : 0.14, 0.14, alongX ? 0.14 : 0.9, bx, y - H - 0.2, bz, { c: 0.014, tint: 0.8, rz: alongX ? dir * 0.8 : 0, rx: alongX ? 0 : -dir * 0.8 });
        }
      }
    }
  }
}
