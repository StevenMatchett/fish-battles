// The building blocks every map is made with. A map is a function that lays boxes, decor, lamps, shop stalls and
// spawn points with these and returns the lot (see town.js and weir.js next door).
//
// Everything solid is an axis-aligned box {x0,y0,z0,x1,y1,z1,m}: collision, bullets, bot navigation and the renderer
// all read this one list. `m` is a material key (client/src/scene/materials.js). `decor` holds visual-only shapes.
export const WATER_Y = -0.75;
export const BED_Y = -1.5;

export function mapKit() {
  const T = 0.3; // wall thickness
  const FLOOR = 3; // storey height

  const boxes = [];
  const decor = [];
  const lamps = []; // night lights {x,y,z}
  const STATIONS = []; // Night Tide shop {key,x,y,z,yaw}
  const SPAWNS = { team: [[], []], dm: [], tide: [], night: [] };

  let flip = false; // true while building the other half of a map that is the same turned half a circle
  const S = (v) => (flip ? -v : v);
  /** Last argument: extra properties for the renderer or the rules, such as { draw: 'mass' } or { gate: 0 }. */
  function box(x0, y0, z0, x1, y1, z1, m, more) {
    if (flip) [x0, x1, z0, z1] = [-x1, -x0, -z1, -z0];
    boxes.push({ x0, y0, z0, x1, y1, z1, m, ...more });
  }
  const deco = (type, x, y, z, o = {}) => decor.push({ type, x: S(x), y, z: S(z), rot: (o.rot || 0) + (flip ? Math.PI : 0), ...o.p });
  const lamp = (x, y, z) => lamps.push({ x: S(x), y, z: S(z) });

  /** A wall along x or z, from a to b at `at`, with openings [{c, w, y0, y1}] (c = centre along the wall). */
  function wall(axis, at, a, b, y0, y1, m, openings = []) {
    const put = (p, q, lo, hi) => {
      if (q - p < 0.01 || hi - lo < 0.01) return;
      if (axis === 'x') box(p, lo, at, q, hi, at + T, m);
      else box(at, lo, p, at + T, hi, q, m);
    };
    let p = a;
    for (const o of [...openings].sort((u, v) => u.c - v.c)) {
      put(p, o.c - o.w / 2, y0, y1);
      put(o.c - o.w / 2, o.c + o.w / 2, y0, y0 + o.y0);
      put(o.c - o.w / 2, o.c + o.w / 2, y0 + o.y1, y1);
      p = o.c + o.w / 2;
    }
    put(p, b, y0, y1);
  }
  const door = (c, w = 1.5) => ({ c, w, y0: 0, y1: 2.3 });
  const win = (c, w = 1.3) => ({ c, w, y0: 0.95, y1: 2.15 });

  /** Slab over a rectangle with a rectangular hole. */
  function slab(x0, z0, x1, z1, y0, y1, m, hole) {
    if (!hole) return box(x0, y0, z0, x1, y1, z1, m);
    const h = hole;
    if (h.x0 > x0) box(x0, y0, z0, h.x0, y1, z1, m);
    if (h.x1 < x1) box(h.x1, y0, z0, x1, y1, z1, m);
    if (h.z0 > z0) box(h.x0, y0, z0, h.x1, y1, h.z0, m);
    if (h.z1 < z1) box(h.x0, y0, h.z1, h.x1, y1, z1, m);
  }
  /** Solid steps climbing from (x0..x1) at z0 towards z1. */
  function stairsZ(x0, x1, z0, z1, y0, y1, m, more) {
    const n = Math.round((y1 - y0) / 0.25), d = (z1 - z0) / n;
    for (let i = 0; i < n; i++) box(x0, y0, Math.min(z0 + d * i, z0 + d * (i + 1)), x1, y0 + 0.25 * (i + 1), Math.max(z0 + d * i, z0 + d * (i + 1)), m, more);
  }
  function stairsX(z0, z1, x0, x1, y0, y1, m, more) {
    const n = Math.round((y1 - y0) / 0.25), d = (x1 - x0) / n;
    for (let i = 0; i < n; i++) box(Math.min(x0 + d * i, x0 + d * (i + 1)), y0, z0, Math.max(x0 + d * i, x0 + d * (i + 1)), y0 + 0.25 * (i + 1), z1, m, more);
  }

  /** A building. sides: n (z0) s (z1) w (x0) e (x1), each an array of openings per storey. */
  function building({ x0, z0, x1, z1, floors = 1, m, floorM = 'planks', sides, stairs, roof = 'roof', ridge = 'x', h = FLOOR }) {
    for (let f = 0; f < floors; f++) {
      const y0 = f * h, y1 = y0 + h;
      const op = (s) => sides[s]?.[f] || [];
      wall('x', z0, x0, x1, y0, y1, m, op('n'));
      wall('x', z1 - T, x0, x1, y0, y1, m, op('s'));
      wall('z', x0, z0 + T, z1 - T, y0, y1, m, op('w'));
      wall('z', x1 - T, z0 + T, z1 - T, y0, y1, m, op('e'));
      const hole = f < floors - 1 ? stairs : null;
      slab(x0 + T, z0 + T, x1 - T, z1 - T, y1 - 0.2, y1, f < floors - 1 ? floorM : 'plaster', hole);
    }
    // shutters, sills and door frames on the outside
    for (const [k, rot] of [['n', 0], ['s', Math.PI], ['w', Math.PI / 2], ['e', -Math.PI / 2]]) {
      (sides[k] || []).forEach((list, f) => list.forEach((o) => {
        const x = k === 'w' ? x0 : k === 'e' ? x1 : o.c, z = k === 'n' ? z0 : k === 's' ? z1 : o.c;
        deco(o.y0 > 0 ? 'window' : 'door', x, f * h + o.y0, z, { rot, p: { w: o.w, h: o.y1 - o.y0, m } });
      }));
    }
    if (stairs) stairsZ(stairs.x0, stairs.x1, stairs.z0, stairs.z1, 0, h, 'planks');
    if (stairs) {
      // banister round the stairwell upstairs
      box(stairs.x1, h, stairs.z0, stairs.x1 + 0.08, h + 0.9, stairs.z1 - 0.3, 'planks');
      box(stairs.x0, h, stairs.z0 - 0.08, stairs.x1 + 0.08, h + 0.9, stairs.z0, 'planks');
    }
    // visible floor (2 cm: well under a step)
    box(x0 + T, 0, z0 + T, x1 - T, 0.02, z1 - T, floorM);
    const w = x1 - x0, d = z1 - z0;
    if (roof) deco('gable', (x0 + x1) / 2, floors * h, (z0 + z1) / 2, { p: { w, d, h: Math.min(w, d) * 0.36, ridge, m: roof, wall: m } });
  }
  const crate = (x, z, s = 1.1, y = 0) => box(x - s / 2, y, z - s / 2, x + s / 2, y + s, z + s / 2, 'crate');
  const sandbags = (x0, z0, x1, z1, h = 0.95) => box(x0, 0, z0, x1, h, z1, 'sandbag');
  const hedge = (x0, z0, x1, z1, h = 2.3) => box(x0, 0, z0, x1, h, z1, 'hedge');
  const lowWall = (x0, z0, x1, z1, h = 1) => box(x0, 0, z0, x1, h, z1, 'stone');
  function tree(x, z) {
    box(x - 0.22, 0, z - 0.22, x + 0.22, 3.2, z + 0.22, 'bark');
    deco('tree', x, 0, z);
  }
  /** A lamp post. */
  function post(x, z) {
    box(x - 0.07, 0, z - 0.07, x + 0.07, 3.4, z + 0.07, 'iron'); deco('lamp', x, 3.4, z); lamp(x, 3.4, z);
  }
  // Shop stall. y is the floor it stands on; yaw is where its front faces.
  const station = (key, x, z, yaw = 0, y = 0) => STATIONS.push({ key, x, y, z, yaw });
  const turn = (on) => { flip = on; };
  return { boxes, decor, lamps, STATIONS, SPAWNS, S, box, deco, lamp, wall, door, win, slab, stairsZ, stairsX, building, crate, sandbags, hedge, lowWall, tree, post, station, turn };
}
