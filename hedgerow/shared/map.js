// Saint-Merle: an invented Normandy market town, designed for this game. The canal splits round a market
// island in the middle of town. Three lanes run between the two yards (mill lane and chapel quay in the north, the
// market street over the island, the boat barn quay in the south), joined by the quays, by alleys behind the houses and
// by doors through every building; the canal bed is a fourth, slower way round. The layout is half-turn symmetric
// (x,z -> -x,-z) so both teams get the same town, but each bank's buildings look different.
//
// Everything solid is an axis-aligned box {x0,y0,z0,x1,y1,z1,m}: collision, bullets, bot navigation
// and the renderer all read this one list. `m` is a material key (client/src/scene/world.js).
// `decor` holds visual-only shapes.
export const BOUNDS = { x: 36, z: 27 };
export const WATER_Y = -0.75;
export const BED_Y = -1.5;
const T = 0.3; // wall thickness
const FLOOR = 3; // storey height

export const boxes = [];
export const decor = [];
export const lamps = []; // night lights {x,y,z}
export const STATIONS = []; // Night Tide shop {key,x,y,z,yaw}
export const SPAWNS = { team: [[], []], dm: [], tide: [], night: [] };

let flip = false; // true while building the east bank
const S = (v) => (flip ? -v : v);
function box(x0, y0, z0, x1, y1, z1, m) {
  if (flip) [x0, x1, z0, z1] = [-x1, -x0, -z1, -z0];
  boxes.push({ x0, y0, z0, x1, y1, z1, m });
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
function stairsZ(x0, x1, z0, z1, y0, y1, m) {
  const n = Math.round((y1 - y0) / 0.25), d = (z1 - z0) / n;
  for (let i = 0; i < n; i++) box(x0, y0, Math.min(z0 + d * i, z0 + d * (i + 1)), x1, y0 + 0.25 * (i + 1), Math.max(z0 + d * i, z0 + d * (i + 1)), m);
}
function stairsX(z0, z1, x0, x1, y0, y1, m) {
  const n = Math.round((y1 - y0) / 0.25), d = (x1 - x0) / n;
  for (let i = 0; i < n; i++) box(Math.min(x0 + d * i, x0 + d * (i + 1)), y0, z0, Math.max(x0 + d * i, x0 + d * (i + 1)), y0 + 0.25 * (i + 1), z1, m);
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

function ground() {
  const { x: X, z: Z } = BOUNDS, OX = X + 14, OZ = Z + 11; // land runs on past the hedges, out to the fields
  box(-OX, BED_Y - 1, -OZ, OX, BED_Y, OZ, 'mud');
  // west bank, its quay beside the inlet, and the south bank; then the same turned half a circle
  for (flip of [false, true]) {
    box(-OX, BED_Y, -OZ, -13.5, 0, OZ, 'grass');
    box(-13.5, BED_Y, -OZ, -11.5, 0, -12, 'cobble');
    box(-13.5, BED_Y, 12, 4.5, 0, OZ, 'grass');
  }
  flip = false;
  box(-7, BED_Y, -7, 7, 0, 7, 'cobble'); // the market island
  // the canal carries on past the edge of the map behind iron grates
  box(-11.5, BED_Y, -Z - 0.4, -4.5, 1.2, -Z, 'iron');
  box(4.5, BED_Y, Z, 11.5, 1.2, Z + 0.4, 'iron');
  // edge of the world: tall hedges on the banks, invisible walls above everything
  hedge(-X - 1, -Z - 1.5, -11.5, -Z, 3.4); hedge(-4.5, -Z - 1.5, X + 1, -Z, 3.4);
  hedge(-X - 1, Z, 4.5, Z + 1.5, 3.4); hedge(11.5, Z, X + 1, Z + 1.5, 3.4);
  hedge(-X - 1.5, -Z, -X, Z, 3.4); hedge(X, -Z, X + 1.5, Z, 3.4);
  for (const [a, b, c, d] of [[-X - 3, -Z - 3, X + 3, -Z - 0.4], [-X - 3, Z + 0.4, X + 3, Z + 3], [-X - 3, -Z, -X - 0.2, Z], [X + 0.2, -Z, X + 3, Z]]) box(a, 0, b, c, 14, d, 'none');
  // market hall on the island: a roof on nine posts, open on every side
  for (const x of [-3.4, 0, 3.4]) for (const z of [-4, 0, 4]) box(x - 0.2, 0, z - 0.2, x + 0.2, 3.2, z + 0.2, 'planks');
  box(-4.2, 3.2, -4.8, 4.2, 3.4, 4.8, 'planks');
  deco('gable', 0, 3.4, 0, { p: { w: 9.4, d: 10.6, h: 2.6, ridge: 'z', m: 'roof', wall: 'planks' } });
  lamp(0, 2.8, 2); lamp(0, 2.8, -2);
}

/** Half the town. Written for the west; the east is the same thing turned half a circle. */
function bank(east) {
  flip = east;
  const team = east ? 1 : 0;

  // ---- crossings: a plank bridge to the island, a stone one from the south bank, planks over the inlet
  const planks = (x0, z0, x1) => {
    const z1 = z0 + 2.4;
    box(x0, -0.2, z0, x1, 0, z1, 'planks');
    box(x0, 0.9, z0 - 0.1, x1, 1, z0, 'planks'); box(x0, 0.9, z1, x1, 1, z1 + 0.1, 'planks');
    for (const x of [x0 + 0.1, (x0 + x1) / 2 - 0.06, x1 - 0.2]) { box(x, 0, z0 - 0.1, x + 0.12, 0.9, z0, 'planks'); box(x, 0, z1, x + 0.12, 0.9, z1 + 0.1, 'planks'); }
  };
  planks(-13.5, 2.2, -7);
  planks(4.5, 15.6, 11.5);
  box(-4.4, -0.5, 7, 0.4, 0, 12, 'stone');
  box(-4.7, -0.5, 6.8, -4.4, 0.95, 12.2, 'stone'); box(0.4, -0.5, 6.8, 0.7, 0.95, 12.2, 'stone');
  // steps out of the water: one up to the island, two up to the banks, one out of the inlet. Their sides sit clear of the walking grid's
  // cells (nav.js), or bots try to climb on from the side
  stairsZ(-6.8, -5.2, 9, 7, BED_Y, 0, 'stone');
  stairsX(-8.3, -6.7, -11.5, -13.5, BED_Y, 0, 'stone');
  stairsZ(-10.8, -9.2, 10, 12, BED_Y, 0, 'stone');
  stairsX(20.7, 22.3, 6.5, 4.5, BED_Y, 0, 'stone');
  // knee walls on the island's rim, with gaps
  lowWall(-7, -5.6, -6.6, -1.2, 0.8); lowWall(2, 6.6, 5.4, 7, 0.8);
  // quay kerbs
  lowWall(-13.95, -5, -13.55, -1.6, 0.8); lowWall(-7.6, 12.05, -5.6, 12.45, 0.8);

  // ---- streets: thin paving over the grass (visual, 1 cm)
  box(-28.5, 0, -1.8, -13.5, 0.01, 3.4, 'cobble');
  box(-17, 0, -18.4, -13.5, 0.025, 27, 'cobble');
  box(-13.5, 0, 12, 4.5, 0.02, 15.4, 'cobble');

  // ---- Row house: its upstairs looks over the quay to the market. Doors on three sides
  building({
    x0: -26, z0: -12, x1: -17, z1: -2, floors: 2, m: east ? 'brick' : 'cream', ridge: 'z',
    sides: {
      n: [[door(-23.4)], [win(-19.5)]],
      s: [[door(-19)], [win(-23), win(-19.4)]],
      w: [[win(-4)], [win(-4)]],
      e: [[win(-9.6), door(-5)], [win(-9.4), win(-4.6)]],
    },
    stairs: { x0: -25.6, x1: -24.2, z0: -9.8, z1: -5.8 },
  });
  box(-21.4, 0, -11.7, -21.1, 2.8, -8.2, 'plaster'); // partition, ground floor
  box(-20.6, 0, -4.9, -18.8, 0.85, -3.9, 'planks'); // table
  crate(-22.6, -10.9, 0.9, 3); box(-21.6, 3, -3.2, -19.6, 3.7, -2.3, 'planks');

  // ---- South house: covers the bridge and the south quay
  building({
    x0: -26, z0: 4, x1: -17, z1: 13, floors: 2, m: east ? 'cream' : 'rose', ridge: 'x',
    sides: {
      n: [[door(-20), win(-23.4)], [win(-19.4)]],
      s: [[door(-23)], [win(-19.4)]],
      w: [[win(11.4)], [win(11.4)]],
      e: [[door(10.8), win(7)], [win(6.4), win(10.8)]],
    },
    stairs: { x0: -25.6, x1: -24.2, z0: 5.6, z1: 9.6 },
  });

  // ---- Mill (bakery): straight out of the water, at the inlet bridge end of the north lane
  building({
    x0: -22, z0: -27, x1: -11.5, z1: -19, floors: 2, m: 'stone', ridge: 'x',
    sides: {
      s: [[door(-19.4), win(-15)], [win(-18.6), win(-14.6)]],
      w: [[door(-21)], [win(-23)]],
      e: [[win(-21.4)], [win(-24.6), win(-21.4)]],
    },
    stairs: { x0: -21.6, x1: -20.2, z0: -26.4, z1: -22.4 },
  });
  box(-16.5, 0, -24.9, -14.7, 1, -23.1, 'stone'); // millstone / oven
  if (east) deco('chimney', -14, 7, -25); else deco('waterwheel', -10.7, 0.3, -23);

  // ---- Barn: a short cut through the south lane, hay for cover
  building({
    x0: -26, z0: 17.6, x1: -17, z1: 27, floors: 1, h: 3.6, m: 'barn', floorM: 'dirt', ridge: 'x',
    sides: { n: [[{ c: -21.4, w: 2.6, y0: 0, y1: 2.7 }]], e: [[door(23.4, 2)]], w: [[door(20, 2)]] },
  });
  box(-19.6, 0, 18, -17.4, 1.2, 20, 'hay'); box(-25.6, 0, 24.4, -23.4, 1.2, 26.6, 'hay'); box(-25.4, 1.2, 25.2, -23.8, 2.4, 26.6, 'hay');

  // ---- The big hall by the stone bridge: a chapel on the north bank, a boat barn on the south
  building({
    x0: -11.5, z0: 15.6, x1: -2.5, z1: 27, floors: 1, h: 5, m: east ? 'stone' : 'barn', floorM: east ? 'flag' : 'dirt', ridge: 'z',
    sides: {
      n: [[{ c: -7, w: 2.2, y0: 0, y1: 2.9 }]],
      w: [[win(18.6), door(23.6)]],
      e: [[win(18.4), door(21.4), win(24)]],
    },
  });
  if (east) {
    for (const z of [18, 19.8, 21.6]) { box(-10.7, 0, z, -8.3, 0.85, z + 0.4, 'planks'); box(-5.7, 0, z, -3.3, 0.85, z + 0.4, 'planks'); }
    box(-8.2, 0, 25, -5.8, 1, 25.8, 'stone');
    deco('belltower', -7, 5, 17.4);
    box(-0.4, 0, 20.4, 2.8, 0.7, 23.6, 'stone'); box(0.8, 0.7, 21.6, 1.6, 2.4, 22.4, 'stone'); // fountain
  } else {
    box(-10.9, 0, 18, -8.7, 1.2, 20, 'hay'); box(-5.4, 0, 20, -4.2, 1.3, 23, 'cart'); deco('cart', -4.8, 0, 21.5); crate(-9.8, 25.6, 1.2); crate(-8.5, 25.8, 1);
    box(-0.4, 0, 20.4, 2.8, 1, 22, 'crate'); crate(2, 23, 1.2); crate(0.7, 23.1, 1);
  }

  // ---- cover, spaced so nobody runs more than a few seconds in the open
  box(-3, 0, -2.6, -1.1, 1, -1.4, 'crate'); box(-2.6, 0, 1.6, -0.8, 1, 2.8, 'crate'); crate(-5.6, 5.4, 1.2); // market stalls
  box(-24, 0, 0.4, -20.1, 1.5, 2.2, 'truck'); deco('truck', -22.05, 0, 1.3);
  sandbags(-15.8, -1.4, -15.1, 1); crate(-15, 8.6, 1.2); crate(-14.4, -9.4, 1.2); crate(-15.6, -9.8, 1);
  sandbags(-16.4, -14.4, -14.2, -13.7); lowWall(-16.6, 14, -14, 14.4);
  sandbags(-1.4, 14, 0.8, 14.7); crate(3.2, 13.6, 1.2); crate(3.2, 13.6, 1, 1.2);
  hedge(-14.8, 17.4, -14, 21, 2.3); // splits the south lane: no shot runs the length of the town
  hedge(-23.4, -16.4, -19.4, -15.6, 1.5);

  // ---- spawn yard: three ways out, and a hedge so nobody can see in down the street
  hedge(-29.5, -27, -28.5, -18); hedge(-29.5, -12.6, -28.5, -2.4); hedge(-29.5, 4, -28.5, 13.4); hedge(-29.5, 19, -28.5, 27);
  hedge(-31.8, -1.2, -31, 2.2); hedge(-31.8, -17.4, -31, -14); hedge(-31.8, 14.6, -31, 18);
  tree(-33.8, -22); tree(-34, 22.6); tree(-25.4, -23.4); tree(-26.4, 15.4); tree(3, 25); tree(-14.2, 24.6);
  for (const [x, z] of [[-16.6, -13], [-16.6, 3.7], [-14.2, 11.6], [1.4, 12.6], [-27.6, 3.4], [3.6, 19]]) { box(x - 0.07, 0, z - 0.07, x + 0.07, 3.4, z + 0.07, 'iron'); deco('lamp', x, 3.4, z); lamp(x, 3.4, z); }
  lamp(-21, 2.4, -7); lamp(-21, 2.4, 8.4); lamp(-7, 2.8, 21);

  for (const [x, z] of [[-34.6, -10], [-34.6, -7], [-34.6, -4], [-34.6, 0.5], [-34.6, 5], [-34.6, 8], [-34.6, 11], [-32.6, -8.4], [-32.6, -5.4], [-32.8, 0.5], [-32.6, 6.4], [-32.6, 9.6]]) SPAWNS.team[team].push({ x: S(x), z: S(z), yaw: east ? Math.PI / 2 : -Math.PI / 2 });
  const dm = (x, z, yaw) => ({ x: S(x), z: S(z), yaw: yaw + (east ? Math.PI : 0) });
  for (const a of [[-34, -17, -2.4], [-34, 17, -0.8], [-30.2, 5, -1.6], [-25, -17.6, -1.6], [-19.8, -8, -1], [-18.6, 6, -1], [-21.6, 15, -1.6], [-21, 24, 0], [-15.4, 23.4, 0], [-9, 22.6, 3.1], [1, 25.6, 0.3], [-17, -21.4, 3], [2.6, 18.6, 0.5], [-34, 7, -1.6]]) SPAWNS.dm.push(dm(...a));
  for (const a of [[-21.4, 3, -1.6], [-19.8, -8, -1.6], [-18.6, 6, -1.6], [-22, -14, -1.6], [-21.6, 15, -1.6]]) SPAWNS.night.push(dm(...a));
  // the Drowned climb out here
  for (const [x, z] of [[-8, -24], [-8, -19.4], [-9.6, -10.6], [-10.4, -2], [-10.4, 7], [-7.6, 10.4]]) SPAWNS.tide.push({ x: S(x), z: S(z) });
}

ground();
bank(false);
bank(true);
flip = false;

// Night Tide shop. y is the floor it stands on; yaw is where its front faces.
const station = (key, x, z, yaw = 0, y = 0) => STATIONS.push({ key, x, y, z, yaw });
station('bell', 1.7, 3.4, 0);
station('ammo', -18, 15.2, 0); station('ammo', 18, -15.2, 0);
station('vest', -21.4, 8.6, 0); station('forge', 7, -23.4, 0);
station('warden', -4, 25.2, 0); station('wasp', -19.2, -9.8, 0); station('knocker', 20.8, -8.2, 0);
station('anvil', 18, 21.2, 0); station('heron', 22, 9.4, 0, 3);
