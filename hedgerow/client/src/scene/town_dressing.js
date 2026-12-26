// The lived-in, knocked-about layer: quay copings, rubble and dirt where walls meet the ground, signs,
// cables, lamps indoors, shelves, frames, the chapel hood and market hall braces.
import * as THREE from 'three';
import { boxes, lamps, WATER_Y } from '@shared/map.js';
import { R, rng, hex, mul, vary, solidAt, addMaterial, noise3 } from './town_kit.js';
import { buildings, sides, STONE, T, inBuilding } from './town_walls.js';
import { clutter, loaves } from './town_props.js';

// ---------------------------------------------------------------- quay
export function quays(k) {
  // every exposed bank edge over the canal: big worn copings, weed below, mooring rings
  // [axis it runs along, where, from, to, side the water is on]: west bank, inlet, south bank, and two rims of the island
  const E = [['z', -13.5, -12, 12, 1], ['x', -12, -13.5, -11.5, 1], ['z', -11.5, -33, -12, 1], ['x', 12, -13.5, 4.5, -1], ['z', 4.5, 12, 33, 1], ['z', -7, -7, 7, -1], ['x', 7, -7, 7, 1]];
  for (const flip of [1, -1]) for (const [ax, at, a, b, side] of E) {
    for (let t = a; t < b - 0.05;) {
      const w = Math.min(R.r(0.7, 1.25), b - t), m = t + w / 2, y = -0.09 + R.r(-0.006, 0.01), o = { c: 0.045, jag: 0.012, tint: vary(mul(STONE, 0.72), 0.16) };
      t += w;
      const out = at + side * 0.03 - side * 0.24, x = (ax === 'x' ? m : out) * flip, z = (ax === 'x' ? out : m) * flip;
      if (deck(x, z, (ax === 'x' ? w / 2 : 0) + 0.05, (ax === 'z' ? w / 2 : 0) + 0.05)) continue;
      if (ax === 'x') k.box('limestone', w - 0.01, 0.24, 0.52, x, y, z, o); else k.box('limestone', 0.52, 0.24, w - 0.01, x, y, z, o);
    }
    for (let t = a + 3.1; t < b - 1; t += 6.3) { const x = (ax === 'x' ? t : at) * flip, z = (ax === 'x' ? at : t) * flip, nx = ax === 'x' ? 0 : side * flip, nz = ax === 'x' ? side * flip : 0; if (deck(x, z, 0.6, 0.6)) continue; k.put('ring', x + nx * 0.02, -0.36, z + nz * 0.02, { ry: Math.atan2(-nx, -nz) }); }
  }
  void WATER_Y;
}

// ---------------------------------------------------------------- dirt and debris
/** Under a bridge deck, or its landing. */
const decks = boxes.filter((b) => Math.abs(b.y1) < 0.01 && b.y0 > -1 && b.y0 < -0.1);
const deck = (x, z, px, pz) => decks.some((b) => x > b.x0 - 0.3 - px && x < b.x1 + 0.3 + px && z > b.z0 - 0.3 - pz && z < b.z1 + 0.3 + pz);
const canal = (x, z) => !solidAt(x, -0.1, z);
function pebble(k, x, z, y, s, i = Math.floor(R() * 2) * 2) { k.put(`rubble${i}`, x, y + s * 0.12, z, { s: s * R.r(0.7, 1.3), ry: R() * 6, rx: R.r(-0.5, 0.5), rz: R.r(-0.5, 0.5), tint: vary(0.85, 0.3) }); }
/** A low heap; never higher than about 15 cm. */
export function heap(k, x, z, r, n, y = 0) {
  k.at(x, y, z, R() * 6, () => k.grid('dirt', 14, 5, (u, v) => { const a = -u * 6.2832, q = 1 - v, rr = r * q * (0.8 + 0.4 * noise3(Math.cos(a) * 1.5 + x, 0, Math.sin(a) * 1.5 + z)); return [Math.cos(a) * rr, 0.004 + 0.1 * Math.pow(v, 1.4) * (0.6 + 0.8 * noise3(Math.cos(a) * rr * 5 + x, 3, Math.sin(a) * rr * 5)), Math.sin(a) * rr]; }, { tintOf: (u, v) => 0.75 + 0.25 * R() }));
  for (let i = 0; i < n; i++) { const a = R() * 6.283, q = Math.pow(R(), 0.7) * r * 1.15; pebble(k, x + Math.cos(a) * q, z + Math.sin(a) * q, y + 0.07 * Math.max(0, 1 - q / r), R.r(0.05, 0.17)); }
}
export function debris(k) {
  for (const b of buildings) {
    if (b.kind === 'hall') continue;
    for (const s of sides(b)) {
      // a skirt of trodden dirt and grit where the wall meets the ground
      const n = Math.round(s.len / 0.45), depth = Array.from({ length: n + 1 }, () => R.r(0.16, 0.6));
      k.at(s.x, 0, s.z, s.ry, () => k.grid('dirt', n, 2, (u, v) => [u * s.len, [0.075, 0.03, 0.004][Math.round(v * 2)] * (v < 1 ? R.r(0.6, 1.2) : 1) + 0.012, -0.045 - depth[Math.round(u * n)] * v], { flipped: true, tintOf: (u, v) => 0.7 + 0.2 * v + R() * 0.15,
        keep: (i) => { const u = ((i + 0.5) / n) * s.len, [x, z] = s.at(u, 0.4); return !canal(x, z) && !s.ops.some((o) => o.type === 'door' && Math.abs(o.u - u) < o.w / 2 + 0.25); } }));
      for (let i = 0; i < s.len * 2.6; i++) { const u = R.r(-0.1, s.len + 0.1), out = 0.08 + Math.pow(R(), 2.2) * 0.8, [x, z] = s.at(u, out); if (canal(x, z) || solidAt(x, 0.1, z)) continue; pebble(k, x, z, 0.02, R.r(0.025, 0.1)); }
      for (const o of s.ops) if (o.soot) { const [x, z] = s.at(o.u, 0.45); if (!canal(x, z)) heap(k, x, z, 0.7, 34); }
    }
    // indoors: plaster dust, splinters, a scatter by the doors
    for (let i = 0; i < b.w * b.d * 0.55; i++) { const x = R.r(b.x0 + 0.5, b.x1 - 0.5), z = R.r(b.z0 + 0.5, b.z1 - 0.5), f = b.floors > 1 && R() < 0.4 ? 3 : 0.02; if (solidAt(x, f + 0.2, z) || !solidAt(x, f - 0.04, z)) continue; if (R() < 0.25) k.put('splinter', x, f + 0.02, z, { sx: R.r(0.15, 0.5), ry: R() * 6, tint: vary(1, 0.3) }); else pebble(k, x, z, f, R.r(0.02, 0.075), R() < 0.7 ? 2 : 0); }
  }
  // grit along street edges and round every solid prop
  for (const b of boxes) {
    if (!['sandbag', 'crate', 'truck', 'cart'].includes(b.m) && !(b.m === 'stone' && b.y0 === 0 && b.y1 < 1.1) || b.y0 > 0) continue;
    const per = 2 * (b.x1 - b.x0 + b.z1 - b.z0);
    for (let i = 0; i < per * 2.6; i++) { let q = R() * per, x, z; const w = b.x1 - b.x0, d = b.z1 - b.z0, o = 0.03 + Math.pow(R(), 2) * 0.35; if (q < w) { x = b.x0 + q; z = b.z0 - o; } else if ((q -= w) < d) { x = b.x1 + o; z = b.z0 + q; } else if ((q -= d) < w) { x = b.x0 + q; z = b.z1 + o; } else { x = b.x0 - o; z = b.z0 + q - w; } if (canal(x, z) || solidAt(x, 0.1, z)) continue; pebble(k, x, z, inBuilding(x, z) ? 0.02 : 0.02, R.r(0.02, 0.07)); }
  }
  for (let i = 0; i < 900; i++) { const x = R.r(-31, 31), z = R.r(-31, 31), g = solidAt(x, 0.005, z); if (!g || g.m !== 'cobble' || solidAt(x, 0.2, z)) continue; pebble(k, x, z, 0.02, R.r(0.015, 0.06)); }
}

// ---------------------------------------------------------------- signs (all invented)
const SIGNS = [
  ['ÉPICERIE VAUBRILLE', '#2f4a3e', '#d9c58c'], ['AU CYGNE BOITEUX', '#5b2a22', '#dcc9a0'], ['QUINCAILLERIE ORBEC-DUVAL', '#29394a', '#d2c7a8'], ['CAFÉ DU MÉANDRE', '#3d2b1f', '#d8b979'],
  ['MOULIN DE SAINT-MERLE', '#cbbf9f', '#33291d'], ['BOULANGERIE TOURTEMINE', '#7a5a2c', '#efe2bd'], ['HALLE AU BEURRE', '#c9bd9c', '#40342a'], ['QUAI DES TANNEURS', '#26406b', '#e6e6da'],
  ['RUE DU PUITS SEC', '#26406b', '#e6e6da'], ['PLACE AUX OIES', '#26406b', '#e6e6da'], ['FOURRAGE  -  GRAINES', '#6b6047', '#e0d6b8'], ['CHAPELLE SAINT-MERLE', '#cbbf9f', '#33291d'],
];
function signAtlas() {
  const c = document.createElement('canvas'), q = rng(77), W = 1024, H = 1024, h = H / 8;
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  SIGNS.forEach(([text, bg, fg], i) => {
    const x = (i % 2) * (W / 2), y = Math.floor(i / 2) * h, w = W / 2;
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y);
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    for (let n = 0; n < 60; n++) { g.fillStyle = `rgba(${q() < 0.5 ? '0,0,0' : '255,245,220'},${q() * 0.06})`; g.fillRect(0, q() * h, w, 1 + q() * 4); }
    g.strokeStyle = fg; g.globalAlpha = 0.75; g.lineWidth = 3; g.strokeRect(9, 9, w - 18, h - 18); g.globalAlpha = 0.92;
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let s = 58; do { g.font = `${--s}px Georgia, "Times New Roman", serif`; } while (g.measureText(text).width > w - 56);
    g.fillText(text, w / 2, h / 2 + 3); g.globalAlpha = 1;
    // flaking paint and rust runs
    for (let n = 0; n < 420; n++) { const e = q() < 0.6, px = e ? (q() < 0.5 ? q() * 26 : w - q() * 26) : q() * w, py = e ? q() * h : (q() < 0.5 ? q() * 16 : h - q() * 16); g.fillStyle = q() < 0.6 ? 'rgba(74,62,48,.75)' : 'rgba(150,140,120,.6)'; g.beginPath(); g.ellipse(px, py, 1 + q() * 5, 1 + q() * 3, q() * 3, 0, 7); g.fill(); }
    for (let n = 0; n < 240; n++) { g.fillStyle = 'rgba(80,68,54,.55)'; g.fillRect(q() * w, q() * h, 1 + q() * 3, 1 + q() * 3); }
    for (let n = 0; n < 9; n++) { const px = q() * w, l = 20 + q() * 70, gr = g.createLinearGradient(0, 0, 0, l); gr.addColorStop(0, 'rgba(70,45,25,.4)'); gr.addColorStop(1, 'rgba(70,45,25,0)'); g.fillStyle = gr; g.fillRect(px, 0, 3 + q() * 7, l); }
    g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  addMaterial('sign', new THREE.MeshStandardMaterial({ map: t, roughness: 0.7, vertexColors: true }));
}
function board(k, i, w, h, x, y, z, ry = 0) { // front to -z
  const u0 = (i % 2) / 2, v1 = 1 - Math.floor(i / 2) / 8, d = 0.004;
  k.at(x, y, z, ry, () => {
    k.box('timber', w + 0.06, h + 0.06, 0.035, 0, 0, 0.02, { c: 0.01, tint: 0.7 });
    k.grid('sign', 1, 1, (u, v) => [(0.5 - u) * w, (v - 0.5) * h, -0.002], { off: 0, uv: (u, v) => [u0 + d + u * (0.5 - 2 * d), v1 - 0.125 + d + v * (0.125 - 2 * d)] });
  });
}
export function signs(k) {
  signAtlas();
  const find = (kind, east) => buildings.find((b) => b.kind === kind && b.east === east);
  const over = (b, i, pick, w = 2.7) => { for (const s of sides(b)) for (const o of s.ops) if (o.type === 'door' && o.y < 1 && pick(o)) k.at(o.x, 0, o.z, o.rot, () => board(k, i, w, w / 4.6, 0, 2.3 + 0.46 + w / 9.2, -0.075)); };
  const canalSide = (o) => Math.abs(o.x) < 17.1 && Math.abs(o.nx) === 1, square = (o) => (o.x > 0 ? o.nz === 1 : o.nz === -1);
  over(find('row', false), 0, canalSide); over(find('row', true), 2, canalSide); over(find('south', false), 3, square, 2.3); over(find('south', true), 1, square, 2.3);
  over(find('mill', false), 4, (o) => o.nz === 1, 2.2); over(find('mill', true), 5, (o) => o.nz === -1, 2.2); over(find('barn', false), 10, (o) => o.w > 2.2); over(find('barn', true), 10, (o) => o.w > 2.2);
  // street plates near corners
  const plate = (b, side, u, i) => { const s = sides(b)[side]; k.at(s.x, 0, s.z, s.ry, () => board(k, i, 0.92, 0.2, u, 2.62, -0.05)); };
  plate(find('row', false), 3, 1.05, 7); plate(find('row', true), 2, 1.05, 7); plate(find('south', false), 0, 0.95, 8); plate(find('south', true), 1, 0.95, 8); plate(find('south', false), 3, 1.2, 9); plate(find('south', true), 2, 1.2, 9);
}

// ---------------------------------------------------------------- cables
export function cables(k) {
  const line = (a, b, drop) => {
    const n = 14, pts = Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - drop * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; });
    k.tube('wire', pts, 0.012, 5);
    for (const p of [a, b]) { k.lathe('ware', [[0.02, 0], [0.045, 0.02], [0.03, 0.05], [0.045, 0.08], [0.02, 0.11]], 8, p[0], p[1] - 0.05, p[2], { tint: hex(0x8f9a90) }); }
  };
  for (const s of [1, -1]) {
    const f = (x, y, z) => [x * s, y, z * s];
    line(f(-16.9, 5.55, -2.4), f(-16.9, 5.6, 4.4), 0.5); line(f(-16.9, 5.35, -2.6), f(-16.9, 5.4, 4.7), 0.62); // over the street
    line(f(-16.9, 5.5, -11.6), f(-15.6, 5.5, -18.9), 0.4); line(f(-16.9, 5.5, 12.6), f(-11.6, 4.7, 16.4), 0.35);
    line(f(-16.9, 5.2, -7), f(-4.6, 3.5, -3), 0.7);
  }
}

// ---------------------------------------------------------------- hung on walls, indoors and out
export function furnish(k) {
  for (const b of buildings) {
    if (b.kind === 'hall') { hall(k, b); continue; }
    if (b.kind === 'chapel') chapel(k, b);
    for (const s of sides(b)) for (let f = 0; f < b.floors; f++) {
      const y0 = f * b.storey, free = [];
      for (let u = 0.9; u < s.len - 0.9; u += 0.4) { // stretches of clear wall
        const ok = [-0.55, 0, 0.55].every((d) => { const [ix, iz] = s.at(u + d, -T - 0.14); return !solidAt(ix, y0 + 1.4, iz) && !solidAt(ix, y0 + 0.5, iz); }) && !s.ops.some((o) => Math.abs(o.y - y0) < 2 && Math.abs(o.u - u) < o.w * 1.05 + 0.65);
        if (ok) free.push(u);
      }
      let last = -9, big = false;
      const chapelish = b.kind === 'chapel';
      for (const u of free) {
        if (u - last < 1.45 || R() < 0.12) continue;
        last = u;
        const q = R();
        k.at(...(([x, z]) => [x, y0, z])(s.at(u, -T)), s.ry, () => { // +z points into the room
          if (b.kind === 'barn') { k.box('timber', 0.9, 0.09, 0.03, 0, 1.7, 0.015, { c: 0.008 }); for (let i = 0; i < 3; i++) tool(k, (i - 1) * 0.3, 1.7, i); }
          else if (!chapelish && !big && b.floors > 1 && u > 1.6 && u < s.len - 1.6) { big = true; if (f) wardrobe(k); else hearth(k); }
          else if (q < 0.3) { // shelf
            for (const y of [1.25, 1.62]) { k.box('timber', 1.05, 0.03, 0.15, 0, y, 0.08, { c: 0.008, tint: vary(0.8), rz: R() < 0.2 ? 0.08 : 0 }); for (const e of [-0.42, 0.42]) k.box('timber', 0.03, 0.13, 0.12, e, y - 0.08, 0.065, { c: 0.008, tint: 0.7 }); clutter(k, 0, y + 0.015, 0.085, 0.85, 0.03, 5); }
          } else if (q < 0.42 && !chapelish) dresser(k);
          else if (q < 0.54 && !chapelish) { // enamel basin and towel rail
            k.lathe('ware', [[0.02, 0], [0.12, 0.02], [0.17, 0.09], [0.18, 0.095], [0.165, 0.09], [0.11, 0.035], [0, 0.03]], 18, 0, 0.86, 0.17, { sz: 0.85, tint: hex(0xcfd0c4) }); k.box('metalDark', 0.3, 0.02, 0.16, 0, 0.85, 0.08, { c: 0 }); k.box('ware', 0.34, 0.42, 0.012, 0, 1.55, 0.02, { c: 0.004, tint: hex(0x59605e) }); for (const e of [-1, 1]) { k.box('timber', 0.03, 0.48, 0.025, e * 0.18, 1.55, 0.02, { c: 0.008 }); k.box('timber', 0.36, 0.03, 0.025, 0, 1.55 + e * 0.225, 0.02, { c: 0.008 }); } k.grid('canvas', 6, 6, (a, v) => [0.28 + a * 0.24, 0.75 + v * 0.5, 0.05 + 0.012 * Math.sin(a * 14)], { tint: hex(0xb9b3a0) });
          } else if (q < 0.76) { // framed print, knocked askew
            k.at(0, 1.65, 0.02, 0, () => { const w = R.r(0.34, 0.6), h = R.r(0.3, 0.5); for (const e of [-1, 1]) { k.box('timber', 0.04, h, 0.03, (e * w) / 2, 0, 0, { c: 0.01, tint: 0.6 }); k.box('timber', w + 0.04, 0.04, 0.03, 0, (e * h) / 2, 0, { c: 0.01, tint: 0.6 }); } k.box('ware', w, h, 0.01, 0, 0, 0, { c: 0, tint: vary(hex(R.pick([0x8f866c, 0x6f7460, 0x7d6a55])), 0.2) }); k.box('ware', w * 0.55, h * 0.3, 0.012, 0, -h * 0.1, 0.001, { c: 0, tint: hex(0x4d4a3c) }); }, 0, R.r(-0.12, 0.12));
          } else if (q < 0.9) { k.box('timber', 0.95, 0.1, 0.025, 0, 1.72, 0.013, { c: 0.008 }); for (let i = 0; i < 4; i++) { k.tube('metalDark', [[(i - 1.5) * 0.22, 1.73, 0.02], [(i - 1.5) * 0.22, 1.71, 0.07], [(i - 1.5) * 0.22, 1.75, 0.09]], 0.007, 4); } k.grid('canvas', 8, 10, (u2, v) => [(u2 - 0.5) * (0.16 + 0.24 * (1 - v)) - 0.11, 0.85 + v * 0.86, 0.05 + 0.03 * Math.sin(u2 * 9) * (1 - v) + 0.02], { tint: hex(R.pick([0x4d4638, 0x5a4a3a, 0x3f4a4c]), 1.3) }); }
        });
      }
    }
  }
  // worn rugs, and what is left of the curtains
  for (const b of buildings) {
    if (b.kind !== 'row' && b.kind !== 'south') continue;
    for (let f = 0; f < 2; f++) { const [x, z] = [b.cx + R.r(0.5, 1.4), b.cz + R.r(0.6, 1.6)], y = f ? 3.004 : 0.024, c = R.pick([0x6d2f28, 0x3f4d5c, 0x5d5a3a]); if (!solidAt(x, y - 0.01, z) || solidAt(x - 0.9, y + 0.2, z) || solidAt(x + 0.9, y + 0.2, z) || solidAt(x, y + 0.2, z - 0.6) || solidAt(x, y + 0.2, z + 0.6)) continue; k.at(x, y, z, R.r(-0.2, 0.2), () => k.grid('canvas', 24, 14, (u, v) => [(u - 0.5) * 2.2, 0.006 + 0.012 * noise3(u * 7, f, v * 6) * (u > 0.02 && u < 0.98 ? 1 : 0), (v - 0.5) * 1.4], { flipped: true, tintOf: (u, v) => { const e = Math.min(u * 2.2, (1 - u) * 2.2, v * 1.4, (1 - v) * 1.4); return mul(hex(e > 0.1 && e < 0.18 ? 0xb9a47a : c), 0.7 + 0.3 * noise3(u * 9, 3, v * 6)); } })); }
    for (const s of sides(b)) for (const o of s.ops) if (o.type === 'window' && !o.soot && R() < 0.6) k.at(o.x, o.y, o.z, o.rot, () => { k.tube('metalDark', [[-o.w / 2 - 0.25, o.h + 0.12, T + 0.09], [o.w / 2 + 0.25, o.h + 0.12, T + 0.09]], 0.01, 5); const e = R.pick([-1, 1]), torn = R.r(0.1, 0.5), c = hex(R.pick([0xb8ad94, 0x8c8f7c, 0xa38a72])); for (const back of [false, true]) k.grid('canvas', 12, 10, (u, v) => { const x = e * (o.w / 2 + 0.22 - u * 0.3), low = -0.25 + torn * noise3(u * 5, o.x, 2); return [x, low + (o.h + 0.1 - low) * v, T + 0.09 + 0.022 * Math.sin(u * 22)]; }, { flipped: (e > 0) !== back, tint: mul(c, 1.2) }); });
  }
  // lamps that hang indoors
  for (const l of lamps) if (l.y < 3) k.at(l.x, l.y, l.z, 0, () => { const top = inBuilding(l.x, l.z)?.storey === 5 ? 4.6 : l.y > 2.7 ? 3.2 : 2.8; k.tube('metalDark', [[0, 0.36, 0], [0, top - l.y, 0]], 0.008, 4); k.lathe('trim', [[0.24, 0.16], [0.2, 0.24], [0.07, 0.33], [0.04, 0.38]], 18, 0, 0, 0, { tint: hex(0x3c5a4c, 1.4) }); k.lathe('trim', [[0.235, 0.16], [0.195, 0.235], [0.065, 0.325]], 18, 0, 0, 0, { flipped: true, tint: 1.1 }); });
}
/** Chimney breast in shallow relief: stone surround, mantel, cold ashes. */
function hearth(k) {
  k.box('plaster', 1.75, 2.72, 0.09, 0, 1.38, 0.04, { c: 0.02, tint: 0.95, hide: '-z' });
  for (const e of [-1, 1]) { for (let i = 0; i < 4; i++) k.box('limestone', 0.2, 0.265, 0.12, e * 0.6, 0.155 + i * 0.27, 0.12, { c: 0.02, tint: vary(0.85, 0.12) }); k.box('limestone', 0.22, 0.16, 0.14, e * 0.62, 1.17, 0.12, { c: 0.03 }); }
  k.box('limestone', 1.42, 0.2, 0.13, 0, 1.2, 0.12, { c: 0.02, tint: 0.9 }); k.box('timber', 1.66, 0.07, 0.19, 0, 1.335, 0.1, { c: 0.02, tint: 0.8 });
  k.box('void', 0.99, 1.08, 0.02, 0, 0.55, 0.085, { c: 0 }); k.box('limestone', 1.5, 0.03, 0.2, 0, 0.02, 0.1, { c: 0.01, tint: 0.6 });
  for (let i = 0; i < 9; i++) k.box('timber', R.r(0.12, 0.34), 0.05, 0.05, R.r(-0.3, 0.3), 0.06 + R() * 0.08, 0.14, { ry: R.r(-0.4, 0.4), rz: R.r(-0.3, 0.3), c: 0.01, tint: 0.16 });
  k.box('ware', 0.42, 0.5, 0.02, 0, 1.95, 0.1, { c: 0.004, tint: hex(0x55604f) }); for (const e of [-1, 1]) { k.box('timber', 0.05, 0.6, 0.035, e * 0.235, 1.95, 0.105, { c: 0.012 }); k.box('timber', 0.52, 0.05, 0.035, 0, 1.95 + e * 0.275, 0.105, { c: 0.012 }); }
  clutter(k, 0, 1.37, 0.11, 1.4, 0.05, 6);
}
/** Tall press built into the wall, one door ajar. */
function wardrobe(k) {
  k.box('timber', 1.2, 2.05, 0.15, 0, 1.03, 0.075, { c: 0.012, tint: 0.7, hide: '-z' }); k.box('timber', 1.32, 0.09, 0.2, 0, 2.08, 0.09, { c: 0.025, tint: 0.8 }); k.box('timber', 1.26, 0.12, 0.17, 0, 0.06, 0.085, { c: 0.015, tint: 0.65 });
  for (const e of [-1, 1]) { k.box('timber', 0.55, 1.78, 0.025, e * 0.285, 1.06, 0.162, { c: 0.008, tint: vary(0.85, 0.1) }); for (const [y, h] of [[0.62, 0.68], [1.5, 0.72]]) k.box('timber', 0.36, h, 0.02, e * 0.285, y, 0.175, { c: 0.012, tint: vary(0.95, 0.1) }); k.lathe('brass', [[0, 0], [0.012, 0], [0.018, 0.015], [0, 0.025]], 8, e * 0.05, 1.05, 0.175, { rx: Math.PI / 2 }); }
}
/** Plate rack over a shallow counter. */
function dresser(k) {
  k.box('timber', 1.15, 0.8, 0.17, 0, 0.4, 0.085, { c: 0.012, tint: 0.75, hide: '-z' }); k.box('timber', 1.22, 0.04, 0.195, 0, 0.82, 0.095, { c: 0.012, tint: 0.95 });
  for (const e of [-1, 1]) { k.box('timber', 0.46, 0.56, 0.02, e * 0.27, 0.42, 0.172, { c: 0.01, tint: vary(0.95, 0.1) }); k.box('timber', 0.035, 1.05, 0.12, e * 0.56, 1.36, 0.06, { c: 0.008, tint: 0.85 }); }
  k.box('timber', 1.12, 1.03, 0.015, 0, 1.36, 0.012, { c: 0, tint: 0.55 });
  for (const y of [1.18, 1.52, 1.86]) { k.box('timber', 1.12, 0.025, 0.12, 0, y, 0.065, { c: 0.006, tint: 0.9 }); if (y < 1.8) for (let i = 0; i < 5; i++) if (R() < 0.75) k.lathe('ware', [[0, 0], [0.06, 0.004], [0.115, 0.018], [0.118, 0.022], [0.06, 0.01], [0, 0.008]], 16, (i - 2) * 0.21, y + 0.13, 0.05, { rx: Math.PI / 2 - 0.2, tint: hex(R.pick([0xd6d2c2, 0xc2c8c6, 0xb9a88a])) }); }
  clutter(k, 0, 0.84, 0.1, 0.95, 0.04, 5);
}
function tool(k, x, y, i) {
  k.tube('timber', [[x, y + 0.05, 0.06], [x + 0.02, y - 1.25, 0.07]], 0.016, 6);
  if (i === 0) for (let j = -1; j <= 1; j++) k.tube('metalDark', [[x + j * 0.02, y + 0.05, 0.06], [x + j * 0.07, y + 0.12, 0.06], [x + j * 0.075, y + 0.4, 0.075]], 0.007, 4);
  else if (i === 1) k.box('metalDark', 0.2, 0.26, 0.02, x + 0.02, y - 1.32, 0.07, { c: 0.02 }); else { k.box('timber', 0.42, 0.04, 0.04, x, y + 0.05, 0.07, { c: 0.01 }); for (let j = 0; j < 8; j++) k.box('timber', 0.012, 0.08, 0.012, x + (j - 3.5) * 0.052, y + 0.0, 0.07, { c: 0 }); }
}
function hall(k, b) {
  // posts are solid boxes; up in the shade go the arched braces and plates that make it a butter market
  const posts = boxes.filter((p) => p.m === 'planks' && p.x0 > b.x0 - 1 && p.x1 < b.x1 + 1 && p.z0 > b.z0 - 1 && p.z1 < b.z1 + 1 && p.y1 === 3.2 && p.x1 - p.x0 < 0.5);
  for (const p of posts) {
    const x = (p.x0 + p.x1) / 2, z = (p.z0 + p.z1) / 2;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (x + dx < b.x0 || x + dx > b.x1 || z + dz < b.z0 || z + dz > b.z1) continue;
      const pts = Array.from({ length: 6 }, (_, i) => { const a = (i / 5) * Math.PI / 2, r = 0.92; return [x + dx * (0.16 + r - Math.cos(a) * r), 2.24 + Math.sin(a) * r, z + dz * (0.16 + r - Math.cos(a) * r)]; });
      for (let i = 0; i < 5; i++) { const [p0, p1] = [pts[i], pts[i + 1]], l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) + 0.03, a = Math.atan2(p1[1] - p0[1], (p1[0] - p0[0]) * dx + (p1[2] - p0[2]) * dz); k.box('timber', l, 0.13, 0.1, (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2, { ry: Math.atan2(-dz, dx), rz: a, c: 0.012, tint: 0.85 }); }
    }
  }
  for (const x of [...new Set(posts.map((p) => (p.x0 + p.x1) / 2))]) k.box('timber', 0.24, 0.2, b.d - 1, x, 3.1, b.cz, { c: 0.02, jag: 0.006, tint: 0.85 });
  for (let z = b.z0 + 0.8; z < b.z1 - 0.4; z += 0.8) k.box('timber', b.w - 0.5, 0.1, 0.09, b.cx, 3.16, z, { c: 0.01, tint: vary(0.7) });
  // onions, hams and a scale hung from the ties
  for (let i = 0; i < 9; i++) { const x = R.pick(posts).x0 + 0.2 + R.r(-0.1, 0.1), z = R.r(b.z0 + 1.2, b.z1 - 1.2); k.tube('rope', [[x, 3.0, z], [x + 0.01, 2.5, z]], 0.008, 4); for (let j = 0; j < 6; j++) k.lathe('ware', [[0, -0.04], [0.04, -0.015], [0.042, 0.01], [0.012, 0.04], [0, 0.06]], 8, x + Math.cos(j * 2.4) * 0.035, 2.46 + j * 0.055, z + Math.sin(j * 2.4) * 0.035, { tint: vary(hex(0xa2662f), 0.25) }); }
  board(k, 6, 2.4, 0.5, b.cx, 3.0, b.z1 - 0.14, Math.PI); board(k, 6, 2.4, 0.5, b.cx, 3.0, b.z0 + 0.14, 0);
}
function chapel(k, b) {
  // a stone hood and slim shafts round the great door
  const o = b.openings.find((q) => q.type === 'door' && q.w > 2);
  k.at(o.x, 0, o.z, o.rot, () => {
    const w = o.w / 2 + 0.42;
    for (const e of [-1, 1]) { k.lathe('limestone', [[0.1, 0], [0.11, 0.1], [0.075, 0.2], [0.07, 2.7], [0.1, 2.78], [0.13, 2.95], [0.13, 3.02]], 12, e * w, 0, -0.08, { tint: 0.85 }); k.box('limestone', 0.3, 0.12, 0.26, e * w, 3.07, -0.09, { c: 0.03 }); }
    // gable over the door on corbels, above head height
    const rise = 1.15, reach = 0.62, half = w + 0.3, a = Math.atan2(rise, half), len = Math.hypot(rise, half);
    for (const e of [-1, 1]) { k.box('limestone', len + 0.06, 0.12, reach, (e * half) / 2, 3.2 + rise / 2, -reach / 2 + 0.02, { rz: -e * a, c: 0.03, tint: vary(0.85) }); k.box('slate', len + 0.12, 0.04, reach + 0.08, (e * half) / 2 + e * 0.02, 3.3 + rise / 2, -reach / 2, { rz: -e * a, c: 0.01, tint: 0.9 }); k.box('limestone', 0.18, 0.42, 0.42, e * (w + 0.05), 2.98, -0.2, { rx: -0.35, c: 0.05, tint: 0.8 }); }
    k.prism('limestone', [[-half + 0.1, 3.14], [half - 0.1, 3.14], [0, 3.14 + rise]], -0.05, 0.02, { tint: 0.95 }); k.lathe('limestone', [[0.26, -0.03], [0.3, 0], [0.26, 0.03], [0.22, 0.03], [0.2, 0]], 18, 0, 3.58, -0.08, { rx: Math.PI / 2 }); board(k, 11, 1.1, 0.22, 0, 3.26, -0.1);
  });
  // iron corona over the aisle and tapers
  const cz = b.cz - 1;
  k.ring('metalDark', 0.75, 0.022, b.cx, 3.1, cz, { rx: Math.PI / 2, n: 28 }); for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.283; k.tube('metalDark', [[b.cx + Math.cos(a) * 0.75, 3.1, cz + Math.sin(a) * 0.75], [b.cx, 4.0, cz]], 0.008, 4); }
  for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; k.lathe('metalDark', [[0.02, 0], [0.04, 0.03], [0, 0.02]], 8, b.cx + Math.cos(a) * 0.75, 3.12, cz + Math.sin(a) * 0.75); k.cyl('ware', 0.014, 0.12, b.cx + Math.cos(a) * 0.75, 3.13, cz + Math.sin(a) * 0.75, { seg: 6, tint: hex(0xe3d9bd) }); }
  k.tube('metalDark', [[b.cx, 4.0, cz], [b.cx, 4.8, cz]], 0.012, 5);
}
void loaves;
