// Haut-Merle: the drowned village a mile above Saint-Merle, and the weir that drowned it. An invented place, designed
// for the "Upstream" campaign (story.js, server/campaign.js).
//
// The river runs east (+x) out of the weir at the western end. The way there crosses it three times:
//
//        north   C  church  <---- gate ----  B  school
//                |                                  ^
//   E weir ~~~~~ bridge ~~~~~~~~~ river ~~~~~~~~ drawbridge ~~~~  (water flows this way ->)
//     ^          v                                  |
//     +-- gate - D  pump house                      A  landing  <- start
//
// so every crossing gives the same long view up the water to the weir, a little closer each time. Rules it was drawn to
// (research and sources in art/LEVEL_DESIGN.md):
//  - each part has one holdout, with two or three ways in that cannot all be watched from one spot, and a way out;
//  - every holdout is a different kind of place: open quay, house with three doors, church, two-storey mill, long high wall;
//  - at least two routes between holdouts, joined into a loop; cover every 5-8 m, never one piece that covers everything;
//  - the Drowned come out of water, and there is water on two or three sides of every holdout;
//  - a quiet stretch with a shop between fights; nothing ahead opens until the holdout is won;
//  - no shortcuts: iron grates cut the river into pools, and steps out of each pool lead to one bank only.
import { mapKit, BED_Y } from './map_kit.js';

const BOUNDS = { x: 52, z: 30 };
const DAM = { x0: -47, x1: -42, y: 3, z: 24 }; // its crest, and how far it runs each way
/** Flooded hollows: cellars, a pond, gardens. All of them join up with the river underground, as far as the Drowned care. */
const PITS = { pond: [38, -29, 50, -21], garden: [2, -28, 7, -22], vault: [-27, -29, -19, -26], orchard: [19.5, 23, 24.5, 28], cellar: [-8, 22, -1, 28] };
const RIVER = [-3, 4];

export function weir() {
  const kit = mapKit();
  const { SPAWNS, box, deco, lamp, door, win, stairsZ, stairsX, building, crate, sandbags, hedge, lowWall, tree, post, station, turn } = kit;
  const mass = (x0, y0, z0, x1, y1, z1) => box(x0, y0, z0, x1, y1, z1, 'stone', { draw: 'mass' });
  const paving = (x0, z0, x1, z1, y = 0.02) => box(x0, 0, z0, x1, y, z1, 'cobble');

  // ---------------------------------------------------------------- ground, water, edges
  const { x: X, z: Z } = BOUNDS, OX = X + 14, OZ = Z + 11;
  box(-OX, BED_Y - 1, -OZ, OX, BED_Y, OZ, 'mud');
  /** Land over a rectangle, with holes in it: strips between the holes' edges. */
  const land = (x0, z0, x1, z1) => {
    const holes = Object.values(PITS).filter(([a, b, c, d]) => a >= x0 && c <= x1 && b >= z0 && d <= z1);
    const xs = [...new Set([x0, x1, ...holes.flatMap(([a, , c]) => [a, c])])].sort((a, b) => a - b);
    for (let i = 0; i < xs.length - 1; i++) {
      const a = xs[i], b = xs[i + 1], here = holes.filter((h) => h[0] < b && h[2] > a).sort((p, q) => p[1] - q[1]);
      let z = z0;
      for (const h of here) { box(a, BED_Y, z, b, 0, h[1], 'grass'); z = h[3]; }
      box(a, BED_Y, z, b, 0, z1, 'grass');
    }
  };
  land(DAM.x1, -OZ, OX, RIVER[0]); land(DAM.x1, RIVER[1], OX, OZ);

  // iron grates across the river: each pool belongs to one part of the map
  for (const x of [51.6, 18, 13, 8, -10.4, -28.4]) box(x, BED_Y, RIVER[0], x + 0.4, 1.2, RIVER[1], 'iron');
  // steps out of the water: [x0, x1, z at the foot, z at the top]
  for (const [x0, x1, a, b] of [
    [28.2, 30.8, 1.9, 4], [38.2, 40.8, 1.9, 4], [18.6, 21.2, 1.9, 4], // A
    [13.5, 16.8, -0.9, -3], // B
    [-6.8, -4.2, -0.9, -3], // C
    [-16.8, -14.2, 1.9, 4], [8.5, 11.8, 1.9, 4], [-27.4, -24.8, 1.9, 4], // D
    [-31.8, -28.5, 1.9, 4], [-31.8, -28.5, -0.9, -3], [-41.8, -39.2, 1.9, 4], [-41.8, -39.2, -0.9, -3], // E
    [21.2, 23.8, 25.1, 23], [44.2, 46.8, -23.1, -21], [-5.8, -3.2, 24.1, 22],
  ]) stairsZ(x0, x1, a, b, BED_Y, 0, 'stone', { step: true });
  for (const [z0, z1, a, b] of [[-26.8, -24.2, 40.1, 38], [-26.8, -24.2, 4.1, 2], [-28.8, -26.2, -21.1, -19]]) stairsX(z0, z1, a, b, BED_Y, 0, 'stone', { step: true });

  // edge of the world
  hedge(-42, -Z - 1.5, X + 1.5, -Z, 3.4); hedge(-42, Z, X + 1.5, Z + 1.5, 3.4);
  hedge(X, -Z, X + 1.5, RIVER[0], 3.4); hedge(X, RIVER[1], X + 1.5, Z, 3.4);
  for (const [a, b, c, d] of [[-OX, -Z - 3, OX, -Z - 0.4], [-OX, Z + 0.4, OX, Z + 3], [X + 0.2, -Z, X + 3, Z]]) box(a, 0, b, c, 14, d, 'none');
  box(DAM.x0 - 3, 3.9, -Z, DAM.x0, 14, Z, 'none'); // nobody swims in the lake

  // between the parts
  hedge(17.5, RIVER[1], 18.4, Z, 3.4); // A | D
  mass(7.6, 0, -Z, 8.4, 3.2, -18); mass(7.6, 0, -15, 8.4, 3.2, RIVER[0]); // B | C, the churchyard wall
  hedge(-28.5, -Z, -27.6, RIVER[0], 3.4); // C | E
  hedge(-28.5, RIVER[1], -27.6, 14.5, 3.4); hedge(-28.5, 17.5, -27.6, Z, 3.4); // D | E
  lowWall(8.4, -3.4, 13.4, -3, 1.1); // too high to climb: the pools below belong to the other bank
  lowWall(-27.6, -3.4, -22.7, -3, 1.1); lowWall(-17.3, -3.4, -9.9, -3, 1.1);

  // the four gates (box.gate = the holdout that opens it). Drawn by client/src/scene/weir.js
  const gate = (n, x0, y0, z0, x1, y1, z1, lowered) => box(x0, y0, z0, x1, y1, z1, 'none', { gate: n, ...(lowered ? { lowered } : {}) });
  gate(0, 21.5, -0.25, RIVER[0], 24.5, 0, RIVER[1], true); // the drawbridge
  gate(0, 21.3, -0.25, RIVER[0], 21.5, 1, RIVER[1], true); gate(0, 24.5, -0.25, RIVER[0], 24.7, 1, RIVER[1], true);
  gate(0, 21.3, 0, RIVER[0] - 0.3, 24.7, 3, RIVER[0]);
  gate(1, 7.8, 0, -18, 8.2, 3, -15);
  gate(2, -22.4, 0, -3.4, -17.6, 3, -3);
  gate(3, -28.2, 0, 14.5, -27.9, 3, 17.5);

  // ---------------------------------------------------------------- houses, all with the same insides as Saint-Merle's
  /** 9 x 10, gable to the river, stairs on the west wall. */
  const tall = (x0, z0, m, sides) => building({ x0, z0, x1: x0 + 9, z1: z0 + 10, floors: 2, m, ridge: 'z', sides, stairs: { x0: x0 + 0.4, x1: x0 + 1.8, z0: z0 + 2.2, z1: z0 + 6.2 } });
  /** 9 x 9, timber-framed above, stairs on the west wall. */
  const framed = (x0, z0, m, sides) => building({ x0, z0, x1: x0 + 9, z1: z0 + 9, floors: 2, m, ridge: 'x', sides, stairs: { x0: x0 + 0.4, x1: x0 + 1.8, z0: z0 + 1.6, z1: z0 + 5.6 } });
  const barn = (x0, z0, sides) => building({ x0, z0, x1: x0 + 9, z1: z0 + 9.4, floors: 1, h: 3.6, m: 'barn', floorM: 'dirt', ridge: 'x', sides });

  // ---------------------------------------------------------------- A: the landing
  // Nothing may squeeze in where nothing can follow (sim-test looks for such places): behind the lorry, the butcher's and the priest's.
  hedge(43.2, 29, 47.1, Z, 1.6); hedge(11, -Z, 20, -29, 2.4); hedge(6.6, -12.6, 7.6, -5, 1.6);
  // Start behind a hedge with a lorry; go through the lane, or through the boathouse and along the quay.
  box(43.2, 0, 27.2, 47.1, 1.5, 29, 'truck'); deco('truck', 45.15, 0, 28.1);
  hedge(38.4, 18.2, 39.2, 21.2, 2.3); hedge(38.4, 24.4, 39.2, Z, 2.3);
  barn(41, 7.6, { s: [[{ c: 45.5, w: 2.6, y0: 0, y1: 2.7 }]], w: [[door(12, 2)]], n: [[door(47.4, 2)]] });
  box(41.6, 0, 14.6, 43.6, 1.2, 16.6, 'hay'); box(47.2, 0, 11, 48.4, 1.3, 14, 'cart'); deco('cart', 47.8, 0, 12.5);
  tall(28, 8.6, 'cream', {
    n: [[door(30.6), win(34.6)], [win(30.6), win(34.6)]], s: [[door(35)], [win(31.6)]],
    w: [[door(17)], [win(12), win(16.8)]], e: [[win(12.4)], [win(12.4)]],
  });
  crate(35.7, 9.7, 0.9); box(32.4, 0, 13.4, 34.2, 0.85, 14.4, 'planks');
  sandbags(25.6, 5.4, 26.3, 8); sandbags(20.2, 10.6, 23, 11.3); crate(26, 12.4, 1.2); crate(26, 13.7, 1);
  lowWall(31.6, 3.3, 37.4, 3.7, 0.8); crate(37.4, 6.6, 1.2); crate(19.6, 15.6, 1.2);
  hedge(26, 20.4, 33.4, 21.2, 1.5); lowWall(24.9, 22.6, 25.3, 28.6, 1);
  tree(29.4, 25.4); tree(34.6, 23.8); tree(33, 28.2); tree(50.4, 20.4);
  paving(18.5, 4, 40.9, 8.4); paving(21, 8.4, 25, 22.8); paving(25, 21.4, 50, 24.2, 0.015);

  // ---------------------------------------------------------------- B: the village street and the school
  framed(29, -16, 'rose', {
    w: [[door(-8.4)], [win(-8.4)]], n: [[door(33), win(36)], [win(33.4)]], s: [[door(35.2), win(31.6)], [win(31.6), win(35.2)]], e: [[door(-9.2), win(-13)], [win(-9.6), win(-13)]],
  });
  for (const [x, z] of [[33, -13.6], [35.4, -13.6], [33, -11.4]]) box(x - 0.8, 0, z - 0.35, x + 0.8, 0.85, z + 0.35, 'planks'); // school benches
  tall(10, -14, 'cream', {
    n: [[door(12.6), win(16.6)], [win(16.6)]], s: [[door(17)], [win(13), win(16.8)]], e: [[door(-7), win(-11.4)], [win(-7), win(-11.4)]], w: [[], [win(-6)]],
  });
  box(15.4, 0, -11.6, 17.2, 0.85, -10.6, 'planks');
  framed(11, -29, 'brick', { s: [[door(17.6), win(14)], [win(14), win(17.6)]], e: [[door(-22.2), win(-26)], [win(-22.2)]], n: [[], [win(17.6)]], w: [[], [win(-21.6)]] });
  box(23.4, 0, -21.6, 26.6, 0.7, -18.4, 'stone'); box(24.6, 0.7, -20.4, 25.4, 2.4, -19.6, 'stone'); // fountain
  box(24.4, 0, -11.6, 28.3, 1.5, -9.8, 'truck'); deco('truck', 26.35, 0, -10.7); // the lorry that never left
  sandbags(20.6, -15.6, 21.3, -13); crate(27.8, -17.6, 1.2); crate(27.6, -5.4, 1.2); crate(28.9, -5.6, 1);
  box(33, 0, -20.4, 36, 1.3, -19.2, 'cart'); deco('cart', 34.5, 0, -19.8);
  sandbags(39.4, -13.4, 40.1, -10.6); hedge(42, -17.4, 50, -16.6, 1.5); hedge(43.4, -12, 44.2, -5, 2.3); crate(40.6, -5.6, 1.2);
  tree(48, -9); tree(46.6, -13.6); tree(28.6, -26.4); tree(50, -19);
  paving(21, -29, 28.6, -3); paving(8.4, -19.4, 21, -14.4, 0.015); paving(28.6, -6.6, 42, -3.2, 0.015);

  // ---------------------------------------------------------------- C: the church on its mound
  building({ x0: 1, z0: -12.6, x1: 6.6, z1: -5, floors: 1, m: 'cream', ridge: 'z', sides: { w: [[door(-7), win(-10.4)]], n: [[door(4)]], s: [[win(3.8)]] } }); // the priest's house
  // the church is Saint-Merle's chapel turned round: its great door looks south, over the river
  turn(true);
  building({
    x0: 4, z0: 15.6, x1: 13, z1: 27, floors: 1, h: 5, m: 'stone', floorM: 'flag', ridge: 'z',
    sides: { n: [[{ c: 8.5, w: 2.2, y0: 0, y1: 2.9 }]], w: [[win(18.6), door(23.6)]], e: [[win(18.4), door(21.4), win(24)]] },
  });
  for (const z of [19.4, 21.2]) { box(4.8, 0, z, 7.2, 0.85, z + 0.4, 'planks'); box(9.8, 0, z, 12.2, 0.85, z + 0.4, 'planks'); }
  box(7.3, 0, 25, 9.7, 1, 25.8, 'stone');
  deco('belltower', 8.5, 5, 17.4);
  turn(false);
  box(-26, 0, -25, -16, 1, -14, 'grass'); // the graveyard, a metre up
  stairsX(-20.8, -18.2, -14.6, -16, 0, 1, 'stone', { step: true }); stairsZ(-22.8, -20.2, -12.6, -14, 0, 1, 'stone', { step: true });
  for (const [x, z] of [[-24.6, -23.4], [-22.4, -23.4], [-20.2, -23.4], [-18, -23.4], [-24.6, -20.4], [-22.4, -20.6], [-19.6, -20.8], [-24.8, -17.4], [-22.6, -17.2], [-19.4, -16.6], [-17.4, -17.4]]) box(x - 0.36, 1, z - 0.1, x + 0.36, 1.95, z + 0.1, 'stone', { draw: 'grave' });
  sandbags(-11.6, -10.6, -9.4, -9.9); lowWall(-14, -13.4, -13.6, -9.6, 1); crate(-3, -13.4, 1.2); crate(-2.2, -8.4, 1.2);
  hedge(-1.4, -21, -0.6, -15.4, 2.3); lowWall(-3.4, -21.6, -1.4, -21.2, 1); box(-25.4, 0, -8.6, -23.4, 1.2, -6.6, 'hay');
  tree(-15, -28); tree(0.4, -29); tree(-26.4, -11.6); tree(5.8, -15);
  paving(-12, -12.6, -5, -3.2); paving(-5, -20, 7.6, -13.8, 0.015); paving(-22.4, -9.4, -12, -3.5, 0.015);

  // ---------------------------------------------------------------- D: the pump house
  const bridge = (x) => { box(x - 2.4, -0.5, RIVER[0], x + 2.4, 0, RIVER[1], 'stone'); for (const s of [-1, 1]) box(x + s * 2.55 - 0.15, -0.5, RIVER[0], x + s * 2.55 + 0.15, 0.95, RIVER[1] + 0.2, 'stone'); };
  bridge(-20);
  tall(-13, 7, 'brick', {
    n: [[door(-10.4), win(-6.4)], [win(-10.4), win(-6.4)]], w: [[door(15.4)], [win(15.2)]], e: [[door(14), win(9.6)], [win(9.8), win(14)]], s: [[win(-7)], [win(-7)]],
  });
  building({
    x0: 0, z0: 9, x1: 10.5, z1: 17, floors: 2, m: 'stone', ridge: 'x',
    sides: { n: [[door(5.4), win(8.6)], [win(3.6), win(7.4)]], w: [[door(15)], [win(13)]], s: [[win(4), door(8)], [win(5.4)]], e: [[win(13)], [win(11.4), win(14.6)]] },
    stairs: { x0: 0.4, x1: 1.8, z0: 9.6, z1: 13.6 },
  });
  deco('chimney', 9.6, 7, 16);
  barn(8, 20, { n: [[{ c: 12.6, w: 2.6, y0: 0, y1: 2.7 }]], w: [[door(25.8, 2)]] });
  box(14.4, 0, 20.6, 16.4, 1.2, 22.6, 'hay'); box(14.4, 0, 26.6, 16.4, 1.2, 28.8, 'hay');
  sandbags(-1.6, 5.4, -0.9, 8); sandbags(2, 6.6, 4, 7.3); crate(12.4, 7.4, 1.2); crate(13.4, 12.8, 1.2); crate(-2.2, 18.8, 1.2); crate(4.6, 19, 1.2);
  hedge(-18.4, 8, -17.6, 17.4, 2.3); hedge(-25.8, 19.4, -15, 20.2, 2.3); lowWall(-11.6, 20, -11.2, 25, 1);
  box(-24.6, 0, 8, -23.4, 1.3, 11, 'cart'); deco('cart', -24, 0, 9.5); box(-22, 0, 12.6, -20, 1.2, 14.6, 'hay'); box(-16.4, 0, 25.4, -14.4, 1.2, 27.4, 'hay');
  tree(-24.4, 24.8); tree(-18.6, 27.4); tree(-11, 28.4); tree(3.4, 25.6); tree(15.6, 9.6);
  paving(-22.4, 4, 12.4, 6.6); paving(-27.6, 14.2, -14, 18.4, 0.015); paving(-3.6, 6.6, -0.2, 21, 0.015);

  // ---------------------------------------------------------------- E: the weir
  const { x0: W0, x1: W1, y: TOP, z: LEN } = DAM;
  mass(W0, BED_Y - 1, -LEN, W1, TOP, LEN);
  mass(W0, BED_Y - 1, -OZ, W1, 6, -LEN); mass(W0, BED_Y - 1, LEN, W1, 6, OZ); // its shoulders
  mass(W0, TOP, -LEN, W0 + 0.35, TOP + 0.9, LEN);
  for (const [a, b] of [[-LEN, -19], [-17, -6.8], [-5.2, 5.2], [6.8, 18], [20, LEN]]) mass(W1 - 0.3, TOP, a, W1, TOP + 1, b); // gaps: two stairs, two places to jump down
  stairsZ(W1, W1 + 1.8, 13, 18, 0, TOP, 'stone', { step: true }); mass(W1, 0, 18, W1 + 1.8, TOP, 20);
  stairsZ(W1, W1 + 1.8, -12, -17, 0, TOP, 'stone', { step: true }); mass(W1, 0, -19, W1 + 1.8, TOP, -17);
  for (const z of [-13.4, 4.9, 14.6]) crate(W0 + 1.5, z, 1.1, TOP); // on the crest
  bridge(-36.2);
  building({ x0: -39, z0: -28, x1: -32, z1: -21.6, floors: 1, m: 'stone', floorM: 'planks', ridge: 'x', sides: { s: [[door(-36.6), win(-33.6)]], w: [[win(-25)]], e: [[door(-25)]] } }); // the keeper's cabin
  box(-38.4, 0, -27.4, -36.4, 0.85, -26.6, 'planks');
  sandbags(-33.6, 8.6, -31, 9.3); crate(-38.2, 8, 1.2); crate(-31, 20.6, 1.2); box(-37, 0, 23.4, -35, 1.2, 25.4, 'hay'); lowWall(-39, 12, -36, 12.4, 1);
  sandbags(-33.6, -8, -31, -7.3); crate(-38, -7.6, 1.2); lowWall(-34.6, -14.4, -31.4, -14, 1); crate(-30, -19, 1.2);
  tree(-30, 27); tree(-30, -27);
  paving(-42, 4, -28, 8); paving(-42, -8, -28, -3); paving(-40.2, 8, -36, 20, 0.015); paving(-40.2, -21, -36, -8, 0.015);

  // ---------------------------------------------------------------- light
  for (const [x, z] of [
    [49.4, 24.8], [37.6, 20], [27.2, 7.2], [20, 5], [40.4, 5.4], [26.6, 19],
    [20.4, -4.4], [28.2, -7], [21.8, -17.6], [38.8, -18.4], [9.6, -19.8], [41.6, -4.4],
    [-1, -14.4], [-10.8, -13.6], [-5.8, -13.6], [-23, -4.4], [-15.4, -5.6],
    [-16.8, 5], [-3, 7.4], [13, 5], [-23.4, 13.4], [-2.6, 20.8],
    [-29.4, 9.4], [-39.2, 6], [-39, -5], [-29.4, -8.6], [-37.4, 21.6], [-31, -20.6],
  ]) post(x, z);
  for (const z of [-22, -10.8, 0.4, 11.4, 22]) { box(W0 + 0.4, TOP, z - 0.07, W0 + 0.54, TOP + 3, z + 0.07, 'iron', { draw: 'post' }); lamp(W0 + 0.47, TOP + 3, z); }
  for (const [x, y, z] of [[32.6, 2.4, 13], [45.5, 2.8, 12.4], [34, 2.4, -11.4], [14.6, 2.4, -8], [16, 2.4, -25], [-8.5, 2.8, -20.6], [3.8, 2.4, -9], [-8.4, 2.4, 12], [5.6, 2.4, 13], [12.6, 2.8, 25], [-35.4, 2.4, -24.8]]) lamp(x, y, z);

  // ---------------------------------------------------------------- shops: something by every holdout
  station('ammo', 38.3, 11.4, Math.PI / 2); station('warden', 48.6, 19.4); station('wasp', 34.6, 17);
  station('ammo', 30, -18.4); station('vest', 12.4, -5.6); station('knocker', 18.2, -26.4); station('wasp', 39.6, -15.2, -Math.PI / 2);
  station('ammo', -2.6, -11); station('forge', -5.6, -26); station('anvil', 5.4, -6.4); station('heron', -11.4, -22.4);
  station('ammo', -2.4, 10.4); station('vest', 9.2, 10.4); station('anvil', 10.4, 27.6); station('forge', -11.6, 13.6, Math.PI / 2);
  station('ammo', -34.4, 6.2); station('ammo', -34.4, -5.4); station('vest', -33.6, -26.8); station('forge', -32.6, 17); station('bell', -36, 16);
  [3, 7, 11, 15, 20].forEach((end, part) => { for (const s of kit.STATIONS.slice(0, end)) s.part ??= part; }); // which part of the map each is in

  // ---------------------------------------------------------------- the holdouts, in order
  const at = (yaw, ...list) => list.map(([x, z, y = 0]) => ({ x, y, z, yaw }));
  const wet = (...list) => list.map(([x, z, y = BED_Y]) => ({ x, y, z }));
  const STAGES = [
    {
      key: 'landing', name: 'The Landing', hold: [18.6, 4, 27.4, 14], device: { kind: 'winch', x: 20.4, y: 0, z: 6.6, yaw: Math.PI / 2 },
      start: at(Math.PI / 2, [47.4, 22.6], [47.4, 24.4], [49, 23.4], [45.6, 25.4], [49.4, 21.4], [45.4, 21.6]),
      guard: at(0, [35.4, 6.4], [24, 9], [34, 20], [27, 17], [22.6, 20]),
      tide: wet([19.6, -0.6], [34, 0], [43, -1], [48, 1], [25.6, 0.4], [20.6, 26.4], [23.4, 26.8]),
    },
    {
      key: 'school', name: 'The School', hold: [29, -16, 38, -7], device: { kind: 'exchange', x: 36.9, y: 0, z: -14.9, yaw: 0 },
      start: at(0, [22.4, 6], [23.8, 6], [21.4, 7.6], [24.6, 7.6], [22.4, 9], [23.8, 9]),
      guard: at(0, [24, -8], [27, -14], [22, -19], [34, -18], [41, -8], [31, -24]),
      tide: wet([42, -23], [48, -23], [48, -27], [41, -27.6], [17.2, 0.4], [14.6, 1.6]),
    },
    {
      key: 'church', name: 'The Church', hold: [-13, -27, -4, -11.6], device: { kind: 'rope', x: -8.5, y: 0, z: -18, yaw: 0 },
      start: at(Math.PI / 2, [10.4, -16.6], [10.4, -18], [12, -16], [12, -17.4], [13.6, -16.8], [13.6, -18.4]),
      guard: at(0, [2, -17], [-9, -9], [-3, -18], [-19, -11], [-20, -18.6, 1], [-14.6, -24]),
      tide: wet([0, 0], [5, 0.6], [-8.6, 1.6], [5.6, -23.4], [5.8, -26.8], [-24, -27.4], [-25.8, -27.6]),
    },
    {
      key: 'pumps', name: 'The Pump House', hold: [-1, 4.6, 11, 17], device: { kind: 'pump', x: 6.6, y: 0, z: 13.4, yaw: 0 },
      start: at(Math.PI, [-20.8, -5.4], [-19.2, -5.4], [-21.6, -7], [-18.4, -7], [-20.8, -8.4], [-19.2, -8.4]),
      guard: at(0, [-20, 8], [-14.6, 6], [-8, 5.6], [-3, 12], [-14, 18.6], [3, 7.8], [-21.6, 17]),
      tide: wet([-13, 0], [-12.4, 2.6], [-15.6, 0.4], [-25, 0], [10.8, 0.4], [9, -1.6], [-6.4, 26], [-2.6, 25.4]),
    },
    {
      key: 'weir', name: 'The Weir', hold: [-47, -12, -42, -7], // the wheels: one after the other, end to end
      devices: [{ kind: 'wheel', x: -46.1, y: TOP, z: 10, yaw: Math.PI / 2 }, { kind: 'wheel', x: -46.1, y: TOP, z: -9, yaw: Math.PI / 2 }, { kind: 'wheel', x: -46.1, y: TOP, z: 0.4, yaw: Math.PI / 2 }],
      start: at(Math.PI / 2, [-25.8, 16], [-25.8, 14.8], [-24, 16.6], [-24, 15.2], [-22.6, 17.2], [-25.6, 17.4]),
      guard: at(0, [-34, 14], [-38, 18], [-33, 6], [-44, 3, TOP], [-34, -10], [-38, -16]),
      tide: wet([-40.6, 0], [-40, 1], [-31, 0.6], [-32.8, 0], [-45.8, -20.6, TOP], [-45.8, 20.6, TOP], [-45.8, -4.6, TOP], [-45.8, 8, TOP]),
    },
  ];
  const last = STAGES.at(-1);
  last.device = last.devices[0];
  SPAWNS.night.push(...STAGES[0].start);
  for (const s of STAGES) SPAWNS.tide.push(...s.tide);

  return {
    ...kit, id: 'weir', name: 'Haut-Merle', BOUNDS, STAGES, DAM, PITS, RIVER,
    boss: { x: -39.6, y: BED_Y, z: 0.4 }, // where the keeper comes up
  };
}
