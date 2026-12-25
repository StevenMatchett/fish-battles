// What a shot or a boot is touching: surface kind, dust colour and the flat patch a mark may cover.
import { boxes, WATER_Y } from '@shared/map.js';

// kind drives chips, dust, decal and sound; dust is linear albedo
const K = {
  stone: ['stone', 0.5, 0.47, 0.41], flag: ['stone', 0.42, 0.4, 0.36], cobble: ['stone', 0.36, 0.34, 0.31], limestone: ['stone', 0.6, 0.57, 0.49], concrete: ['stone', 0.45, 0.44, 0.42], slate: ['stone', 0.25, 0.26, 0.29],
  cream: ['plaster', 0.66, 0.6, 0.48], rose: ['plaster', 0.6, 0.47, 0.4], plaster: ['plaster', 0.66, 0.63, 0.56],
  brick: ['brick', 0.42, 0.22, 0.15], roof: ['brick', 0.36, 0.2, 0.14],
  planks: ['wood', 0.36, 0.26, 0.16], barn: ['wood', 0.3, 0.2, 0.14], crate: ['wood', 0.4, 0.29, 0.17], cart: ['wood', 0.34, 0.24, 0.15], bark: ['wood', 0.24, 0.17, 0.11], timber: ['wood', 0.3, 0.22, 0.14], trim: ['wood', 0.5, 0.47, 0.4],
  iron: ['metal', 0.25, 0.24, 0.23], truck: ['metal', 0.24, 0.25, 0.2], metalDark: ['metal', 0.2, 0.2, 0.2],
  mud: ['dirt', 0.15, 0.11, 0.07], dirt: ['dirt', 0.24, 0.17, 0.11], grass: ['grass', 0.2, 0.15, 0.095],
  sandbag: ['cloth', 0.44, 0.36, 0.24], canvas: ['cloth', 0.4, 0.36, 0.27], rope: ['cloth', 0.4, 0.33, 0.22],
  hay: ['straw', 0.52, 0.4, 0.19], hedge: ['leaf', 0.12, 0.17, 0.06], none: [null, 0, 0, 0],
};
const E = 0.035;
const span = (b, a) => (a === 'x' ? [b.x0, b.x1] : a === 'y' ? [b.y0, b.y1] : [b.z0, b.z1]);

/** The surface at a hit point p (x,y,z) with axis-aligned normal n. `clip` = [min, max] of the flat face around it, or null. */
export function surfaceAt(x, y, z, n, reach = 0.2) {
  const ax = n.x ? 'x' : n.y ? 'y' : 'z', s = n[ax] > 0 ? 1 : 0, at = ax === 'x' ? x : ax === 'y' ? y : z;
  const near = [];
  let best = null, bd = 1e9;
  for (const b of boxes) {
    if (x < b.x0 - reach || x > b.x1 + reach || y < b.y0 - reach || y > b.y1 + reach || z < b.z0 - reach || z > b.z1 + reach) continue;
    const face = span(b, ax)[s], d = Math.abs(face - at);
    if (d > E) continue;
    near.push(b);
    if (x < b.x0 - 0.01 || x > b.x1 + 0.01 || y < b.y0 - E || y > b.y1 + E || z < b.z0 - 0.01 || z > b.z1 + 0.01) continue;
    const score = d - (s ? face : -face) * 0.01; // thin paving over grass: the top one wins
    if (score < bd) { bd = score; best = b; }
  }
  if (!best) return null;
  const k = K[best.m] || K.stone;
  if (!k[0]) return null;
  // Walls are cut into several boxes round their openings; grow the patch over coplanar neighbours
  // that continue it edge to edge, so a mark isn't sliced at an invisible seam.
  const lo = [best.x0, best.y0, best.z0], hi = [best.x1, best.y1, best.z1], P = [x, y, z];
  for (let pass = 0; pass < 2; pass++) for (const b of near) {
    const l = [b.x0, b.y0, b.z0], h = [b.x1, b.y1, b.z1];
    for (let i = 0; i < 3; i++) {
      if ('xyz'[i] === ax) continue;
      const o = [0, 1, 2].find((q) => q !== i && 'xyz'[q] !== ax);
      if (l[o] > P[o] + 0.01 || h[o] < P[o] - 0.01) continue; // must continue the face at this height
      if (l[i] <= hi[i] + 0.01 && h[i] > hi[i]) hi[i] = h[i];
      if (h[i] >= lo[i] - 0.01 && l[i] < lo[i]) lo[i] = l[i];
    }
  }
  return { kind: k[0], m: best.m, dust: [k[1], k[2], k[3]], lo, hi };
}

/** What's underfoot at x,z for feet at height y (metres). */
export function groundAt(x, y, z) {
  let best = null, top = -1e9;
  for (const b of boxes) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.y1 <= y + 0.3 && b.y1 >= top) { top = b.y1; best = b; }
  return best ? { kind: (K[best.m] || K.stone)[0] || 'dirt', y: top, wet: top < WATER_Y - 0.3 } : { kind: 'dirt', y: 0, wet: false };
}
