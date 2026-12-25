// The baked light grid (tex/sky_volume.bin, made by hedgerow/art/sky/bake_volume.c): loaded once for the
// materials as a 3D texture, and kept in memory so the game can ask how bright the viewer's own spot is.
import * as THREE from 'three';
import { GRID } from './light_const.js';
import { L } from './light_chunks.js';

let data = null;
/** Resolves when the grid is in place; without it everything simply counts as outdoors. */
export async function loadGrid(url) {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const buf = new Uint8Array(await r.arrayBuffer());
    // stored gzipped; some servers unpack it on the way
    data = buf[0] === 0x1f && buf[1] === 0x8b ? new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : buf;
    if (data.length !== GRID.nx * GRID.ny * GRID.nz * 8) throw new Error(`unexpected size ${data.length}`);
    const t = new THREE.Data3DTexture(data, GRID.nx, GRID.ny * 2, GRID.nz);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    L.hlGrid.value = t;
    L.hlGridOn.value = 1;
  } catch (err) { data = null; console.warn('light grid unavailable:', err.message); }
}
const cell = (v, o, n) => Math.max(0, Math.min(n - 1, Math.floor((v - o) / GRID.s)));
/** Light at a point, from the nearest cell: { sky, bounce, lamp } each 0..1-ish. */
export function lightAt(x, y, z, out = {}) {
  if (!data) return Object.assign(out, { sky: 1, bounce: 0.3, lamp: 0 });
  const i = cell(x, GRID.x, GRID.nx), j = cell(y, GRID.y, GRID.ny), k = cell(z, GRID.z, GRID.nz);
  const o = ((k * GRID.ny * 2 + j) * GRID.nx + i) * 4, p = ((k * GRID.ny * 2 + j + GRID.ny) * GRID.nx + i) * 4;
  out.sky = data[o] / 255; out.bounce = (data[o + 1] / 255) ** 2; out.lamp = (data[p + 3] / 255) ** 2;
  return out;
}
