// Saint-Merle: an invented Normandy market town, designed for this game. A canal makes an S-bend
// through the middle and splits it in two banks with three crossings. The layout is
// half-turn symmetric (x,z -> -x,-z) so both teams get the same town, but each bank has its own
// buildings' looks: a market hall on the west bank faces a chapel on the east bank.
//
// Everything solid is an axis-aligned box {x0,y0,z0,x1,y1,z1,m}: collision, bullets, bot navigation
// and the renderer all read this one list. `m` is a material key (client/src/scene/world.js).
// `decor` holds visual-only shapes.
export const BOUNDS = { x: 44, z: 32 };
export const WATER_Y = -0.75;
export const BED_Y = -1.5;
const T = 0.3; // wall thickness
const FLOOR = 3; // storey height

export const boxes = [];
export const decor = [];
export const lamps = []; // night lights {x,y,z}
export const STATIONS = []; // Night Tide shop {key,x,y,z,yaw}
export const SPAWNS = { team: [[], []], dm: [], tide: [] };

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
  const { x: X, z: Z } = BOUNDS;
  // canal bed, then the banks around the S-bend
  box(-X - 6, BED_Y - 1, -Z - 6, X + 6, BED_Y, Z + 6, 'mud');
  for (flip of [false, true]) {
    box(-X - 6, BED_Y, -Z - 6, -11.5, 0, Z + 6, 'grass');
    box(-11.5, BED_Y, 3.5, 4.5, 0, Z + 6, 'cobble');
  }
  flip = false;
  // the canal carries on past the edge of the map behind iron grates
  box(-11.5, BED_Y, -Z - 0.4, -4.5, 1.2, -Z, 'iron');
  box(4.5, BED_Y, Z, 11.5, 1.2, Z + 0.4, 'iron');
  // edge of the world: tall hedges on the banks, invisible walls above everything
  hedge(-X - 1, -Z - 1.5, -11.5, -Z, 3.4); hedge(-4.5, -Z - 1.5, X + 1, -Z, 3.4);
  hedge(-X - 1, Z, 4.5, Z + 1.5, 3.4); hedge(11.5, Z, X + 1, Z + 1.5, 3.4);
  hedge(-X - 1.5, -Z, -X, Z, 3.4); hedge(X, -Z, X + 1.5, Z, 3.4);
  for (const [a, b, c, d] of [[-X - 3, -Z - 3, X + 3, -Z - 0.4], [-X - 3, Z + 0.4, X + 3, Z + 3], [-X - 3, -Z, -X - 0.2, Z], [X + 0.2, -Z, X + 3, Z]]) box(a, 0, b, c, 14, d, 'none');
  // middle bridge: stone, with parapets to hide behind
  box(-2.4, -0.5, -3.5, 2.4, 0, 3.5, 'stone');
  box(-2.7, -0.5, -3.7, -2.4, 0.95, 3.7, 'stone');
  box(2.4, -0.5, -3.7, 2.7, 0.95, 3.7, 'stone');
}

/** One bank. Written for the west side; the east bank is the same thing turned half a circle. */
function bank(east) {
  flip = east;
  const team = east ? 1 : 0;
  // plank bridge over the north arm, open sided
  box(-11.5, -0.2, -20.2, -4.5, 0, -17.8, 'planks');
  box(-11.5, 0.9, -20.3, -4.5, 1, -20.2, 'planks'); box(-11.5, 0.9, -17.8, -4.5, 1, -17.7, 'planks');
  for (const x of [-11.4, -8.1, -4.7]) { box(x, 0, -20.3, x + 0.12, 0.9, -20.2, 'planks'); box(x, 0, -17.8, x + 0.12, 0.9, -17.7, 'planks'); }
  // steps out of the water
  stairsX(-13.7, -12.2, -9.6, -11.5, BED_Y, 0, 'stone');
  stairsZ(-9.5, -8, 1.6, 3.5, BED_Y, 0, 'stone');
  stairsX(-28, -26.5, -6.4, -4.5, BED_Y, 0, 'stone');
  // quay kerb with gaps: knee-high cover you can shoot over when prone is not enough
  lowWall(-11.95, -9.5, -11.55, -2, 0.8); lowWall(-7, 3.55, -3.4, 3.95, 0.8);

  // streets: thin paving over the grass (visual, 1 cm)
  box(-31, 0, 0.3, -11.5, 0.01, 5, 'cobble');
  box(-15.8, 0, -32, -11.5, 0.025, 32, 'cobble');

  // Row house overlooking the canal, two storeys
  building({
    x0: -27, z0: -12, x1: -16, z1: -1.5, floors: 2, m: east ? 'brick' : 'cream', ridge: 'z',
    sides: {
      n: [[door(-24)], [win(-24), win(-19)]],
      s: [[win(-24.5), door(-19)], [win(-24.5), win(-19)]],
      w: [[win(-4)], [win(-7)]],
      e: [[win(-10), door(-6.5)], [win(-9.5), win(-4)]],
    },
    stairs: { x0: -26.6, x1: -25.2, z0: -10, z1: -6 },
  });
  box(-22.2, 0, -11.7, -21.9, 2.8, -8.2, 'plaster'); // partition, ground floor
  box(-20.8, 0, -4.7, -19, 0.85, -3.7, 'planks'); // table
  crate(-17.2, -10.9, 0.9, 3); box(-23, 3, -2.8, -21, 3.7, -1.9, 'planks');

  // South house, two storeys, opens on the square
  building({
    x0: -27, z0: 7, x1: -16, z1: 17, floors: 2, m: east ? 'cream' : 'rose', ridge: 'x',
    sides: {
      n: [[door(-21), win(-17.8)], [win(-24), win(-18.5)]],
      s: [[door(-24), win(-19)], [win(-21)]],
      w: [[win(15.2)], [win(12)]],
      e: [[door(14), win(10)], [win(10), win(14.5)]],
    },
    stairs: { x0: -26.6, x1: -25.2, z0: 9, z1: 13 },
  });
  // Mill / bakery by the plank bridge
  building({
    x0: -22, z0: -29, x1: -12, z1: -21, floors: 2, m: 'stone', ridge: 'x',
    sides: {
      n: [[win(-17)], [win(-17)]],
      s: [[door(-19.2), win(-15)], [win(-19), win(-15)]],
      w: [[door(-23)], [win(-25)]],
      e: [[win(-27), win(-23)], [win(-27), win(-23)]],
    },
    stairs: { x0: -21.6, x1: -20.2, z0: -28, z1: -24 },
  });
  box(-16.5, 0, -26.5, -14.7, 1, -24.7, 'stone'); // millstone / oven
  if (east) deco('chimney', -14, 7, -27); else deco('waterwheel', -11.2, 0.3, -25);

  // Barn: one big storey, wide doors, hay
  building({
    x0: -28, z0: 21, x1: -16, z1: 30, floors: 1, h: 3.6, m: 'barn', floorM: 'dirt', ridge: 'x',
    sides: { n: [[{ c: -22, w: 2.6, y0: 0, y1: 2.7 }]], e: [[door(25.5, 2)]], w: [[win(24), door(28)]], s: [[win(-22, 2)]] },
  });
  box(-27.6, 0, 21.4, -25.4, 1.2, 23.2, 'hay'); box(-20, 0, 27.6, -17.6, 1.2, 29.6, 'hay'); box(-19.8, 1.2, 28.2, -18, 2.4, 29.6, 'hay');

  // Square
  if (!east) {
    // open market hall on posts
    for (const x of [-9, -5.6, -2.2]) for (const z of [9, 13, 17]) box(x - 0.2, 0, z - 0.2, x + 0.2, 3.2, z + 0.2, 'planks');
    box(-9.8, 3.2, 8.2, -1.4, 3.4, 17.8, 'planks');
    deco('gable', -5.6, 3.4, 13, { p: { w: 9.4, d: 10.6, h: 2.6, ridge: 'z', m: 'roof', wall: 'planks' } });
    box(-8.2, 0, 10.4, -6.4, 1, 11.6, 'crate'); box(-4.8, 0, 14.4, -2.8, 1, 15.6, 'crate'); box(-7.4, 0, 15.2, -6.6, 1.3, 16, 'crate');
    // fountain
    box(-0.2, 0, 22.4, 3, 0.7, 25.6, 'stone'); box(1, 0.7, 23.6, 1.8, 2.4, 24.4, 'stone');
  } else {
    // chapel: tall nave, pews, bell in a turret
    building({
      x0: -10, z0: 8, x1: -1, z1: 21, floors: 1, h: 5, m: 'stone', floorM: 'flag', ridge: 'z',
      sides: {
        n: [[{ c: -5.5, w: 2.2, y0: 0, y1: 2.9 }]],
        s: [[{ c: -5.5, w: 1.6, y0: 1.6, y1: 3.8 }]],
        w: [[win(11), door(18.5), win(15)]],
        e: [[win(11), win(14.5), door(18.5)]],
      },
    });
    for (const z of [11, 12.8, 14.6]) { box(-9.2, 0, z, -6.8, 0.85, z + 0.4, 'planks'); box(-4.2, 0, z, -1.8, 0.85, z + 0.4, 'planks'); }
    box(-6.7, 0, 19, -4.3, 1, 19.8, 'stone');
    deco('belltower', -5.5, 5, 9.8);
    lowWall(-0.2, 23, 3, 23.4); lowWall(-0.2, 26, 3, 26.4);
  }
  lowWall(-10.8, 24, -5.4, 24.4); lowWall(-10.8, 24.4, -10.4, 29); 
  crate(-3.6, 28.5, 1.2); crate(-2.3, 28.8, 1.0); crate(-3.5, 28.5, 0.8, 1.2);

  // street cover
  sandbags(-14.6, -15.2, -12.6, -14.5); sandbags(-14.4, 6, -13.6, 8.2); sandbags(-4.6, 6, -2.9, 6.7);
  crate(-15, 1.4, 1.2); crate(-13.7, 19.5, 1.2); crate(-14.6, 20.6, 1);
  box(-22.5, 0, 1.6, -18.6, 1.5, 3.4, 'truck'); deco('truck', -20.55, 0, 2.5);
  box(2.2, 0, 11, 3.4, 1.3, 14, 'cart'); deco('cart', 2.8, 0, 12.5);
  lowWall(-15.8, 27.6, -13.4, 28);

  // spawn yard behind the houses
  hedge(-33, -24, -32, -13); hedge(-33, -8, -32, -2.4); hedge(-33, 7, -32, 16); hedge(-33, 20.5, -32, 27);
  hedge(-39, 8.5, -35.5, 9.5, 1.5); hedge(-39, -13, -35.5, -12, 1.5);
  lowWall(-30.2, 18.6, -27, 19); lowWall(-30, -15.4, -26, -15);
  sandbags(-31, 1, -30.2, 4);
  tree(-36, -20); tree(-38, 16); tree(-30, -29); tree(-40, 27); tree(-41, -5); tree(-30, 13); tree(-13.4, -31);
  for (const [x, z] of [[-15.4, -13], [-15.4, 5.6], [-11.9, 12], [1.5, 6], [-23.4, 5.6], [-15.4, 24]]) { box(x - 0.07, 0, z - 0.07, x + 0.07, 3.4, z + 0.07, 'iron'); deco('lamp', x, 3.4, z); lamp(x, 3.4, z); }
  lamp(-21, 2.4, -7); lamp(-21, 2.4, 12); lamp(-5.6, 2.8, 14);

  for (const [x, z] of [[-41, -9], [-41, -2], [-41, 2], [-41, 6], [-38, -6], [-38, 0], [-38, 4], [-37, -9.5], [-42, 11], [-36, 11.5], [-35, 2], [-35, -4]]) SPAWNS.team[team].push({ x: S(x), z: S(z), yaw: east ? Math.PI / 2 : -Math.PI / 2 });
  for (const [x, z, yaw] of [[-38, -25, -2.4], [-38, 22, -0.8], [-20, -30.6, 3.1], [-19, -18.5, 2], [-30, 0, -1.6], [-20, 10, -1], [-24, 26, 0], [-13, 30, 0], [0, 29, 0.3], [-24, -9.7, 2.5], [-29, -18, -1.6], [-8, 22.4, 0]]) SPAWNS.dm.push({ x: S(x), z: S(z), yaw: yaw + (east ? Math.PI : 0) });
  // the Drowned climb out here
  for (const [x, z] of [[-8, -30], [-8, -24], [-7.4, -13], [-8, 0], [-7, -5], [7, 1]]) SPAWNS.tide.push({ x: S(x), z: S(z) });
}

ground();
bank(false);
bank(true);
flip = false;

// Night Tide shop. y is the floor it stands on; yaw is where its front faces.
const station = (key, x, z, yaw = 0, y = 0) => STATIONS.push({ key, x, y, z, yaw });
station('ammo', -10.4, 7, 0); station('ammo', 18, -4.4, 0);
station('vest', -23.4, 11, 0); station('forge', 17.2, 20.3, 0);
station('bell', 5.5, -17.6, 0);
station('warden', -3.4, 21.5, 0); station('wasp', -20.8, -9.5, 0); station('knocker', 20.6, -14.8, 0);
station('anvil', 21, -26.5, 0); station('heron', 24, 8, 0, 3);
