// Saint-Merle's buildings, streets and props, made from the shared box list and decor list.
// Every solid box is either a wall/floor (town_walls.js) or is filled by one object (town_props.js);
// openings, roofs and loose dressing hang off those. Occlusion comes from town_ao.js.
import { boxes, decor } from '@shared/map.js';
import { Kit, solidAt, vary } from './town_kit.js';
import { skyVolume } from './town_ao.js';
import { buildings, shell, groundBox, masonry, inBuilding, WALLS } from './town_walls.js';
import { openingProtos, openings } from './town_openings.js';
import { roofProtos, roofs, eaveBoxes } from './town_roofs.js';
import * as P from './town_props.js';
import { quays, debris, signs, cables, furnish } from './town_dressing.js';

const near = (a, b) => Math.abs(a - b) < 0.02;
const size = (b) => [b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0];

function solidBox(k, b) {
  const [w, h, d] = size(b), cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, east = cx > 0, hw = Math.min(w, d);
  const home = buildings.find((q) => q.kind !== 'hall' && b.x0 > q.x0 - 0.02 && b.x1 < q.x1 + 0.02 && b.z0 > q.z0 - 0.02 && b.z1 < q.z1 + 0.02);
  const inside = home && inBuilding(cx, cz);
  if (b.draw === 'mass') return P.ashlar(k, b);
  if (b.draw === 'grave') return P.grave(k, b);
  if (b.draw === 'post') { k.span('metalDark', b.x0, b.y0, b.z0, b.x1, b.y1 + 0.1, b.z1, { c: 0.02, tint: 1.2 }); k.box('metalDark', 0.4, 0.05, 0.4, cx, b.y1 + 0.3, cz, { c: 0.02 }); return; }
  switch (b.m) {
    case 'none': case 'hedge': case 'bark': return; // nature.js grows these
    case 'grass': case 'cobble': case 'mud': case 'dirt': case 'flag': return groundBox(k, b);
    case 'crate': return near(w, d) && !(w === d && h > w + 0.1) ? P.crate(k, b) : P.counter(k, b);
    case 'sandbag': return P.bagWall(k, b);
    case 'hay': return P.hay(k, b);
    case 'truck': return P.lorry(k, b, east ? Math.PI : 0);
    case 'cart': return P.handcart(k, b);
    case 'iron': if (hw > 0.3) return d > w ? P.riverGrate(k, b) : P.grate(k, b); k.put('lamppost', cx, 0, cz, { ry: east ? Math.PI : 0, up: -1 }); return;
    case 'planks':
      if (home && near(b.y1, 0.02)) return shell(k, b, home); // ground floor boards
      if (home && near(h, 0.2)) return shell(k, b, home); // upper floor
      if (home?.kind === 'chapel') return P.pew(k, b);
      if (home && near(h, 0.9)) return P.balustrade(k, b);
      if (home && near(h, 0.85)) return P.table(k, b);
      if (home && near(h, 0.7)) return P.bed(k, b);
      if (home) return P.steps(k, b, true);
      if (w > 6 && near(d, 2.4)) return P.plankBridge(k, b);
      if (w > 6 && d > 6) return shell(k, b); // market hall ceiling
      if (w < 0.5 && d < 0.5 && h > 3) { // market hall posts, on stone pads
        k.box('timber', w, h, d, cx, h / 2, cz, { c: 0.035, jag: 0.006, tint: vary(0.95) }); k.box('limestone', w + 0.14, 0.24, d + 0.14, cx, 0.12, cz, { c: 0.04, tint: 0.7 }); return;
      }
      k.span('timber', b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, { c: 0.018, jag: 0.004, tint: vary(0.95, 0.2) }); return;
    case 'stone':
      if (home?.kind === 'mill' && inside && near(h, 1)) return P.oven(k, b, home.east);
      if (home?.kind === 'chapel' && inside && near(h, 1)) return P.altar(k, b);
      if (home) return shell(k, b, home);
      if (b.y0 < -1 || b.step) return P.steps(k, b, false);
      if (near(w, 4.8)) return P.stoneBridge(k, b);
      if (near(b.y0, -0.5)) return P.parapet(k, b);
      if (near(w, 3.2) && near(d, 3.2)) return P.fountain(k, b, boxes.find((q) => near(q.x0, b.x0 + 1.2) && near(q.z0, b.z0 + 1.2) && near(q.y1, 2.4)));
      if (near(b.y0, 0.7)) return; // the fountain's column, drawn with its basin
      if (near(h, 0.8)) return P.parapet(k, b);
      return P.dryWall(k, b);
    default:
      if (WALLS.has(b.m)) return shell(k, b, home);
      return shell(k, b, home); // plaster ceilings, partitions
  }
}

export function buildTown() {
  const k = new Kit();
  openingProtos(k); roofProtos(k); P.propProtos(k);
  k.lod(13, () => {
    for (const b of boxes) solidBox(k, b);
    for (const b of buildings) masonry(k, b);
  });
  openings(k);
  roofs(k, decor);
  for (const d of decor) if (d.type === 'waterwheel') P.millWheel(k, d);
  quays(k); signs(k); cables(k);
  k.close(26, () => furnish(k));
  debris(k);
  const occ = skyVolume(eaveBoxes()); // softened: the light grid (light_chunks.js) already darkens what sees little sky
  const group = k.finish((...a) => 0.6 + 0.4 * occ(...a));
  group.name = 'town';
  return group;
}
void solidAt;
