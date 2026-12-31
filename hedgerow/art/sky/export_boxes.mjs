// Writes a map's solid boxes, roofs (as stepped boxes) and lamps as text for bake_volume.c.
//   node export_boxes.mjs <out.txt> [map id]
import { writeFileSync } from 'node:fs';
globalThis.HEDGEROW_MAP = process.argv[3] || 'town'; // read by shared/map.js as it loads
const { boxes, decor, lamps } = await import('../../shared/map.js');
const { SUN_DIR, MOON_DIR, GRID, LAMP_LIFT } = await import('../../client/src/scene/light_const.js');

const ALB = { cream: 0.55, rose: 0.42, plaster: 0.6, brick: 0.25, stone: 0.35, flag: 0.3, cobble: 0.24, grass: 0.14, mud: 0.1, dirt: 0.18, planks: 0.2, barn: 0.14, hedge: 0.08, hay: 0.4, iron: 0.1, roof: 0.18, sandbag: 0.35, crate: 0.25 };
const out = [];
const list = boxes.filter((b) => b.m !== 'none').map((b) => {
  const post = b.m === 'iron' && (b.x1 - b.x0 < 0.2 || b.z1 - b.z0 > 5); // lamp posts and river grates: too thin for the grid
  return post ? null : [b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, ALB[b.m] ?? 0.22];
}).filter(Boolean);
const STEPS = 6;
for (const d of decor) if (d.type === 'gable') {
  const X = d.ridge === 'x', o = 0.5;
  for (let i = 0; i < STEPS; i++) {
    const k = 1 - (i + 0.5) / STEPS, hx = X ? d.w / 2 + (i ? 0 : o) : (d.w / 2) * k, hz = X ? (d.d / 2) * k : d.d / 2 + (i ? 0 : o);
    list.push([d.x - hx, d.y + (d.h * i) / STEPS, d.z - hz, d.x + hx, d.y + (d.h * (i + 1)) / STEPS, d.z + hz, ALB.roof]);
  }
}
out.push(`${GRID.nx} ${GRID.ny} ${GRID.nz} ${GRID.x} ${GRID.y} ${GRID.z} ${GRID.s}`, SUN_DIR.join(' '), MOON_DIR.join(' '), String(list.length), ...list.map((b) => b.join(' ')), String(lamps.length), ...lamps.map((l) => `${l.x} ${l.y + LAMP_LIFT} ${l.z}`));
writeFileSync(process.argv[2], out.join('\n'));
console.log(list.length, 'boxes', lamps.length, 'lamps');
