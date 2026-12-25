// Windows and doors. Every opening is shot and climbed through, so the hole itself stays clear: leaves are
// folded back against the wall, and only a slim frame and a few teeth of broken glass sit in the reveal.
import { R, hex, mul, vary, solidAt } from './town_kit.js';
import { buildings, sides, STONE, T } from './town_walls.js';

const PAINT = { row: [0x6f8478, 0x7c3f34], south: [0x5f7688, 0x5c6b4c], mill: [0x7a5a44, 0x6d7d84], chapel: [0x5a3d2c, 0x5a3d2c], barn: [0x4b3a2e, 0x4b3a2e] };
export const paintOf = (b) => hex(PAINT[b.kind][b.east ? 1 : 0], 1.25);

/** Louvred shutter leaf, hinge edge at x=0, 1 m wide and tall (scaled when placed), face to -z. */
function shutter(k) {
  const o = { c: 0.006 };
  for (const x of [0.05, 0.95]) k.box('trim', 0.1, 1, 0.035, x, 0.5, 0, o);
  for (const y of [0.04, 0.5, 0.96]) k.box('trim', 0.82, 0.08, 0.033, 0.5, y, 0, o);
  for (let i = 0; i < 14; i++) k.box('trim', 0.82, 0.07, 0.008, 0.5, i < 7 ? 0.112 + i * 0.055 : 0.572 + (i - 7) * 0.055, 0, { rx: 0.62, c: 0, hide: '+x-x', tint: 0.86 });
  k.box('trim', 0.84, 0.86, 0.004, 0.5, 0.5, 0.014, { c: 0, tint: 0.22, hide: '+x-x+y-y' }); // shade behind the louvres
  for (const y of [0.13, 0.85]) { k.box('metalDark', 0.42, 0.028, 0.008, 0.2, y, -0.021, { c: 0.002 }); k.cyl('metalDark', 0.012, 0.05, -0.005, y - 0.025, -0.015, { seg: 6 }); }
}
/** Casement leaf, hinge edge at x=0, 1x1, two panes over a bar. */
function casement(k) {
  const o = { c: 0.006 };
  for (const x of [0.05, 0.95]) k.box('trim', 0.09, 1, 0.04, x, 0.5, 0, o);
  for (const y of [0.04, 0.96]) k.box('trim', 0.84, 0.08, 0.038, 0.5, y, 0, o);
  for (const y of [0.35, 0.65]) k.box('trim', 0.84, 0.025, 0.026, 0.5, y, 0, { c: 0.004 });
  k.box('metalDark', 0.02, 0.5, 0.012, 0.95, 0.5, 0.026, { c: 0.003 });
}
export function openingProtos(k) { k.proto('shutter', shutter, { far: (q) => { q.box('trim', 1, 1, 0.035, 0.5, 0.5, 0, { c: 0, tint: 0.72 }); for (const x of [0.05, 0.95]) q.box('trim', 0.1, 1, 0.012, x, 0.5, -0.02, { c: 0, hide: '+z+y-y' }); for (const y of [0.04, 0.5, 0.96]) q.box('trim', 0.82, 0.08, 0.012, 0.5, y, -0.02, { c: 0, hide: '+z+x-x' }); } });
  k.proto('casement', casement, { near: 26, cast: false }); }

/** Broken pane: teeth of glass left round the edge of a w x h light at x0,y0. */
function teeth(k, x0, y0, w, h, z) {
  const pos = [], idx = [];
  const tri = (a, b, c) => { const n = pos.length / 3; pos.push(...a, z, ...b, z, ...c, z); idx.push(n, n + 1, n + 2); };
  for (let i = 0, n = R() < 0.3 ? 2 : 5; i < n; i++) {
    const s = R.r(0.08, 0.24), side = Math.floor(R() * 4), t = R.r(0.05, 0.85 - s), d = R.r(0.05, 0.16);
    if (side === 0) tri([x0 + t * w, y0], [x0 + (t + s) * w, y0], [x0 + (t + R() * s) * w, y0 + d]);
    if (side === 1) tri([x0 + t * w, y0 + h], [x0 + (t + s) * w, y0 + h], [x0 + (t + R() * s) * w, y0 + h - d]);
    if (side === 2) tri([x0, y0 + t * h], [x0, y0 + (t + s) * h], [x0 + d, y0 + (t + R() * s) * h]);
    if (side === 3) tri([x0 + w, y0 + t * h], [x0 + w, y0 + (t + s) * h], [x0 + w - d, y0 + (t + R() * s) * h]);
  }
  if (idx.length) k.raw('glass', pos, idx, { flat: true });
}

function surround(k, o, b) {
  // dressed stone round the hole: blocks up the jambs, one long lintel, a sill that throws water off
  const w = o.w / 2, dirt = o.soot ? 0.6 : 0.95, inn = 0.012, door = o.type === 'door', arch = b.kind === 'chapel';
  if (b.kind === 'barn') {
    for (const e of [-1, 1]) k.box('timber', 0.16, o.h, 0.36, e * (w + 0.068), o.h / 2, 0.14, { c: 0.02, jag: 0.006, tint: vary(0.9) });
    k.box('timber', o.w + 0.5, 0.2, 0.36, 0, o.h + 0.088, 0.14, { c: 0.02, jag: 0.008, tint: vary(0.85) });
    if (!door) k.box('timber', o.w + 0.3, 0.07, 0.42, 0, -0.03, 0.12, { c: 0.015, tint: 0.9 });
    return;
  }
  for (const e of [-1, 1]) for (let y = door ? 0 : 0, i = e > 0 ? 0 : 1; y < o.h - 0.05; i++) {
    const h = Math.min(o.h - y, R.r(0.26, 0.34)), wide = i % 2 ? 0.2 : 0.32;
    k.box('limestone', wide, h - 0.007, 0.2, e * (w - inn + wide / 2), y + h / 2, 0.076 - R() * 0.005, { c: 0.024, jag: 0.004, tint: vary(mul(STONE, dirt * (door && y < 0.3 ? 0.75 : 1)), 0.1), hide: '+z' });
    y += h;
  }
  const L = o.w + 0.62, lh = arch ? 0.3 : 0.26;
  // flat arch: a keystone and splayed voussoirs
  const n = o.w > 1.55 ? 7 : 5;
  for (let i = 0; i < n; i++) {
    const a = i / n - 0.5, c = (i + 1) / n - 0.5, sp = 0.13, key = i === (n - 1) / 2, y1 = o.h + lh + (key ? 0.05 : 0), bot = o.h - inn;
    k.prism('limestone', [[a * L + 0.003, bot], [c * L - 0.003, bot], [c * (L + sp) - 0.003, y1], [a * (L + sp) + 0.003, y1]], key ? -0.045 : -0.026, 0.12, { tint: vary(mul(STONE, dirt), 0.12) });
  }
  if (arch) {
    // a blind pointed arch over the head
    const r0 = w + 0.24, pts = [], hgt = r0 * 1.15;
    for (let i = 0; i <= 14; i++) { const t = i / 14, u = t * 2 - 1; pts.push([u * r0, o.h + 0.3 + hgt * Math.pow(1 - Math.pow(Math.abs(u), 1.6), 0.8), -0.03]); }
    if (o.y + o.h + hgt < b.top + 0.1) { k.tube('limestone', pts, 0.055, 6, { tint: 0.92 }); for (const e of [-1, 1]) k.box('limestone', 0.17, 0.12, 0.16, e * r0, o.h + 0.28, -0.03, { c: 0.03, tint: 0.85 }); }
  }
  if (door) { k.box('limestone', o.w + 0.1, 0.05, 0.46, 0, 0.008, 0.1, { c: 0.02, tint: 0.7 }); return; }
  k.box('limestone', o.w + 0.34, 0.1, 0.34, 0, -0.046, 0.035, { c: 0.02, rx: 0.06, tint: vary(mul(STONE, dirt * 0.9)) });
  for (const e of [-1, 1]) k.box('limestone', 0.12, 0.14, 0.1, e * (w - 0.05), -0.15, -0.03, { c: 0.02, tint: 0.85 });
}

function windowParts(k, o, s, b, paint) {
  const w = o.w / 2, char = o.soot ? 0.22 : 1;
  if (b.kind === 'barn') return;
  // the fixed frame, tight to the reveal
  const f = 0.045, z = 0.17, ft = mul(paint, 0.95 * char);
  for (const e of [-1, 1]) k.box('trim', f, o.h, 0.07, e * (w - f / 2 + 0.004), o.h / 2, z, { c: 0.008, tint: ft });
  for (const y of [f / 2, o.h - f / 2]) k.box('trim', o.w, f, 0.07, 0, y, z, { c: 0.008, tint: ft });
  if (o.w > 1.55 || o.y % 3 > 1.2) { teeth(k, -w + f, f, o.w - 2 * f, o.h - 2 * f, z); return; }
  if (R() < 0.5) teeth(k, -w + f, f, o.w - 2 * f, o.h - 2 * f, z);
  k.box('trim', o.w + 0.16, 0.03, 0.1, 0, -0.014, T + 0.03, { c: 0.008, tint: ft }); // inner sill
  const clear = (u0, u1, side) => { // does the wall run on far enough there?
    const [x0, z0] = s.at(o.u + u0, -0.15), [x1, z1] = s.at(o.u + u1, -0.15), [ix, iz] = s.at(o.u + (u0 + u1) / 2, side), y = o.y + 0.5;
    return solidAt(x0, y, z0) && solidAt(x1, y, z1) && !solidAt(ix, y, iz) && !solidAt(ix, o.y - 0.3, iz);
  };
  for (const e of [-1, 1]) {
    const lw = w - f;
    // casement swung right back against the room wall
    if (clear(e * (w + 0.02), e * (w + lw + 0.06), -T - 0.1) && R() > 0.12) {
      const lean = R.r(0.02, 0.12);
      k.at(e * (w + 0.01), 0.03, T + 0.035, e > 0 ? -lean : lean, () => {
        k.put('casement', 0, 0, 0, { sx: e * lw, sy: o.h - 0.06, tint: ft });
        for (const [y, h] of [[0.08, 0.25], [0.37, 0.27], [0.67, 0.25]]) { const H = o.h - 0.06; if (R() < 0.45) k.box('glass', lw * 0.8, h * H, 0.004, e * lw * 0.5, (y + h / 2) * H, 0, { c: 0 }); else teeth(k, Math.min(e * lw * 0.1, e * lw * 0.9), y * H, lw * 0.8, h * H, 0); }
      });
    }
    // shutter folded back against the outer wall, some hanging off a hinge, some gone
    const sw = w - 0.005;
    if (b.kind === 'chapel' || !clear(e * (w + 0.05), e * (w + sw + 0.04), 0.1) || R() < 0.1) continue;
    const sag = R() < 0.22 ? R.r(0.05, 0.16) : R.r(-0.012, 0.012), open = R.r(0.01, 0.1);
    k.at(e * (w + 0.035), 0.01, -0.062, e * open, () => k.put('shutter', 0, 0, 0, { sx: e * sw, sy: o.h - 0.02, rz: -e * sag, tint: vary(mul(paint, char), 0.16) }));
    k.box('metalDark', 0.02, 0.09, 0.03, e * (w + sw + 0.06), -0.02, -0.05, { c: 0.004 }); // stay
  }
}

/** Plank door standing open, flat to the wall, wherever there is wall free for it. */
function doorLeaf(k, o, s, b, paint) {
  const wide = o.w > 1.75, lw = wide ? o.w / 2 : o.w - 0.06;
  const others = s.ops.filter((p) => p !== o && Math.abs(p.y - o.y) < 2);
  const spot = (e, out) => {
    const a = o.u + e * (o.w / 2 + 0.04), c = a + e * lw, lo = Math.min(a, c), hi = Math.max(a, c);
    if (lo < (out ? 0.08 : T + 0.04) || hi > s.len - (out ? 0.08 : T + 0.04)) return false;
    if (others.some((p) => { const m = p.w / 2 + (p.type === 'window' ? p.w / 2 + 0.08 : 0.1); return p.u + m > lo && p.u - m < hi; })) return false;
    for (let t = 0.1; t < 1; t += 0.2) { const [x, z] = s.at(lo + (hi - lo) * t, out ? 0.12 : -T - 0.12); if (solidAt(x, o.y + 0.5, z) || solidAt(x, o.y + 1.4, z)) return false; }
    return true;
  };
  const leaf = (e, out) => {
    const z = out ? -0.085 : T + 0.055, H = o.h - 0.05, t = mul(paint, 1), n = Math.max(4, Math.round(lw / 0.17));
    k.at(e * (o.w / 2 + 0.03), 0.035, z, (out ? 1 : -1) * e * R.r(0.01, 0.05), () => {
      for (let i = 0; i < n; i++) k.box(b.kind === 'barn' ? 'barn' : 'trim', lw / n - 0.006, H - R() * 0.012, 0.034, e * ((i + 0.5) / n) * lw, H / 2, 0, { c: 0.006, jag: 0.002, tint: vary(t, 0.14) });
      k.box('trim', lw - 0.02, H - 0.03, 0.006, e * lw / 2, H / 2, 0, { c: 0, tint: mul(t, 0.2) }); // no daylight between the boards
      const f = out ? -1 : 1;
      for (const y of [0.28, H / 2, H - 0.28]) k.box(b.kind === 'barn' ? 'barn' : 'trim', lw - 0.06, 0.13, 0.03, e * lw * 0.5, y, f * 0.031, { c: 0.008, tint: vary(mul(t, 0.9), 0.1) });
      const d = Math.hypot(lw - 0.12, H / 2 - 0.4); // brace
      for (const y of [H * 0.25 + 0.07, H * 0.75 - 0.07]) k.box(b.kind === 'barn' ? 'barn' : 'trim', d, 0.11, 0.026, e * lw * 0.5, y, f * 0.029, { c: 0.007, rz: -e * Math.atan2(H / 2 - 0.42, lw - 0.12), tint: vary(mul(t, 0.88), 0.1) });
      for (const y of [0.28, H - 0.28]) { k.box('metalDark', lw * 0.62, 0.045, 0.01, e * lw * 0.31, y, f * 0.05, { c: 0.003 }); for (let i = 0; i < 4; i++) k.box('metalDark', 0.018, 0.018, 0.012, e * lw * (0.08 + i * 0.16), y, f * 0.058, { c: 0.005 }); }
      k.ring('metalDark', 0.045, 0.008, e * (lw - 0.1), H * 0.46, f * 0.03, { n: 10, seg: 4 }); k.box('metalDark', 0.07, 0.2, 0.012, e * (lw - 0.1), H * 0.48, f * 0.022, { c: 0.004 });
    });
  };
  if (wide) for (const e of [-1, 1]) { if (spot(e, true)) leaf(e, true); else if (spot(e, false)) leaf(e, false); }
  else for (const [e, out] of R() < 0.5 ? [[-1, true], [1, true], [1, false], [-1, false]] : [[1, true], [-1, true], [-1, false], [1, false]]) if (spot(e, out)) { leaf(e, out); o.leaf = [e, out]; break; }
  // frame lining the reveal
  if (b.kind !== 'barn') {
    for (const e of [-1, 1]) k.box('trim', 0.04, o.h, 0.09, e * (o.w / 2 - 0.016), o.h / 2, 0.2, { c: 0.008, tint: mul(paint, 0.85) });
    k.box('trim', o.w, 0.05, 0.09, 0, o.h - 0.02, 0.2, { c: 0.008, tint: mul(paint, 0.85) });
  }
}

export function openings(k) {
  for (const b of buildings) {
    if (b.kind === 'hall') continue;
    const paint = paintOf(b);
    for (const s of sides(b)) for (const o of s.ops) k.at(o.x, o.y, o.z, o.rot, () => {
      k.lod(13, () => surround(k, o, b));
      k.lod(13, () => { if (o.type === 'window') windowParts(k, o, s, b, paint); else doorLeaf(k, o, s, b, paint); });
    });
  }
}
