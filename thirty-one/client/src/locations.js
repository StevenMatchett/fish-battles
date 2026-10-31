// Places the table can be. Each location: its Blender GLB (loaded only when someone picks it),
// table + seat shapes (superellipses: n = 2 oval, larger n = rounded rectangle), chairs, drinks,
// where late joiners sit, lighting, and the music playlist. Coordinates are three.js (Y-up;
// blender (x, y, z) -> three (x, z, -y)); numbers shared with Blender live in shared/layout.json.
import layout from '@shared/layout.json';

const K = layout.kitchen;

/** Spectator seats from a layout block's stools (blender [x, y] -> three [x, -y]) + how high they sit. */
const stoolsOf = (blk) => blk.stools.pts.map(([x, y]) => [x, -y]);
const liftOf = (blk) => blk.stools.top - 0.44;
const shapes = (blk, n) => ({
  felt: { a: blk.table.feltA, b: blk.table.feltB, n: n ?? blk.table.n },
  seats: { a: blk.seats.a, b: blk.seats.b, n: n ?? blk.seats.n },
  room: blk.room,
});

/** Bar stools along the bar counter. */
function barStools() {
  const { x0, x1, stoolY } = layout.bar;
  return Array.from({ length: 8 }, (_, i) => [x0 + 0.6 + (i * (x1 - x0 - 1.2)) / 7, -stoolY]);
}

/** Stools on the west side of the kitchen island. */
function islandStools() {
  const { y0, y1, stoolX } = K.island;
  return Array.from({ length: 5 }, (_, i) => [stoolX, -(y0 + 0.35 + (i * (y1 - y0 - 0.7)) / 4)]);
}

export const LOCATIONS = {
  // the neutral room everyone starts in, until the vote picks somewhere (never voted for itself)
  lounge: {
    key: 'lounge',
    name: 'Game Night Lounge',
    emoji: '🎲',
    blurb: 'Where everyone hangs out before the vote',
    lobbyOnly: true,
    file: 'lounge.glb',
    ...shapes(layout.lounge),
    chairs: ['lounge_chair_0', 'lounge_chair_1', 'lounge_chair_2', 'lounge_chair_3'],
    drinks: ['lounge_soda', 'lounge_cola', 'lounge_juice'],
    stool: 'lounge_stool',
    stools: stoolsOf(layout.lounge),
    stoolLift: liftOf(layout.lounge),
    castShadow: ['lounge_table', 'lounge_lamp'],
    env: { background: '#2a2238', fog: [12, 24], hemi: ['#fff1dc', '#3a2a4a', 1.15], fill: ['#ffe8c8', 0.5], exposure: 1.0 },
    lights: {
      lamp: { spot: true, color: '#fff0d0', intensity: [2.6, 3.6] },
      neon: { color: '#ff7ac0', intensity: 3, distance: 5 },
      string: { color: '#ffd98a', intensity: 2.5, distance: 6 },
      arcade: { color: '#6fd0ff', intensity: 2.5, distance: 4 },
    },
  },
  bar: {
    key: 'bar',
    name: 'The Bar',
    emoji: '🍸',
    blurb: 'Green felt, neon and a jukebox',
    file: 'room.glb',
    room: layout.room,
    felt: { a: layout.table.feltA, b: layout.table.feltB, n: 2 },
    seats: { a: layout.seats.a, b: layout.seats.b, n: 2 },
    chairs: ['chair'],
    drinks: ['mug', 'cocktail', 'soda'],
    stoolLift: 0.36,
    stool: 'stool',
    stools: barStools(),
    castShadow: ['table', 'lamp'],
    env: { background: '#1a0f0c', fog: [11, 22], hemi: ['#ffe6c4', '#3b2015', 1.1], fill: ['#ffe2c0', 0.55], exposure: 1.0 },
    lights: {
      lamp: { spot: true, color: '#ffd9a0', intensity: [3.5, 5.5] },
      bar: { color: '#ffb36b', intensity: 6, distance: 7 },
      neon: { color: ['#ff5f8f', '#5fd8ff', '#ff5fa0'], intensity: 3.5, distance: 4.5 },
      sconce: { color: '#ffc27a', intensity: 3, distance: 4.5 },
      juke: { color: '#7a8cff', intensity: 3, distance: 3.5 },
    },
  },
  kitchen: {
    key: 'kitchen',
    name: 'Kitchen Table',
    emoji: '🍝',
    blurb: 'Gingham, sunshine and a napping cat',
    file: 'kitchen.glb',
    room: K.room,
    felt: { a: K.table.feltA, b: K.table.feltB, n: K.table.n },
    seats: { a: K.seats.a, b: K.seats.b, n: K.seats.n },
    chairs: ['kitchen_chair_0', 'kitchen_chair_1', 'kitchen_chair_2', 'kitchen_chair_3'],
    drinks: ['milk', 'juice', 'coffee'],
    stool: 'kitchen_stool',
    stools: islandStools(),
    stoolLift: 0.36,
    castShadow: ['kitchen_table', 'kitchen_lamps'],
    env: { background: '#e9dcc4', fog: [14, 28], hemi: ['#fff8ec', '#8d7259', 1.25], fill: ['#fff4e0', 0.6], exposure: 0.92 },
    lights: {
      lamp: { spot: true, color: '#ffe2b0', intensity: [1.4, 2.0] },
      window: { color: '#dff2ff', intensity: 3, distance: 7 },
      sun: { sun: true, color: '#fff1d0', intensity: 0.9 },
    },
  },
  bbq: {
    key: 'bbq',
    name: 'Backyard BBQ',
    emoji: '🌭',
    blurb: 'String lights, a smoking grill and a pink flamingo',
    file: 'bbq.glb',
    ...shapes(layout.bbq),
    chairs: ['bbq_chair_0', 'bbq_chair_1', 'bbq_chair_2', 'bbq_chair_3'],
    drinks: ['bbq_lemonade', 'bbq_soda', 'bbq_rootbeer'],
    stool: 'bbq_stool',
    stools: stoolsOf(layout.bbq),
    stoolLift: liftOf(layout.bbq),
    castShadow: ['bbq_table'],
    env: { background: '#6a4a5a', fog: [30, 90], hemi: ['#ffc79a', '#3a4a2a', 1.35], fill: ['#ffb27a', 0.6], exposure: 1.0 },
    lights: {
      string: { color: '#ffd98a', intensity: 3, distance: 6 },
      house: { color: '#ffc96b', intensity: 4, distance: 9 },
      grill: { color: '#ff7a2a', intensity: 3, distance: 3, flicker: true },
      sun: { sun: true, color: '#ff9a6a', intensity: 1.1 },
    },
  },
  pirate: {
    key: 'pirate',
    name: 'Pirate Ship',
    emoji: '🏴‍☠️',
    blurb: 'Lanterns, treasure and the moonlit sea',
    file: 'pirate.glb',
    ...shapes(layout.pirate),
    chairs: ['pirate_chair_0', 'pirate_chair_1'],
    drinks: ['pirate_tankard', 'pirate_bottle', 'pirate_coconut'],
    stool: 'pirate_stool',
    stools: stoolsOf(layout.pirate),
    stoolLift: liftOf(layout.pirate),
    castShadow: ['pirate_table', 'pirate_lanterns'],
    env: { background: '#0b1430', fog: [25, 80], hemi: ['#8aa0d8', '#2a1a10', 0.85], fill: ['#9ab0ff', 0.35], exposure: 1.05 },
    lights: {
      lamp: { spot: true, color: '#ffc77a', intensity: [3.0, 4.2] },
      lantern: { color: '#ffb84a', intensity: 3.5, distance: 6, flicker: true },
      moon: { sun: true, color: '#bcd0ff', intensity: 0.6 },
    },
  },
  space: {
    key: 'space',
    name: 'Space Station',
    emoji: '🚀',
    blurb: 'A glowing table in orbit, robot bartender included',
    file: 'space.glb',
    ...shapes(layout.space),
    chairs: ['space_chair_0', 'space_chair_1'],
    drinks: ['space_tube_0', 'space_tube_1', 'space_tube_2'],
    stool: 'space_stool',
    stools: stoolsOf(layout.space),
    stoolLift: liftOf(layout.space),
    castShadow: ['space_table', 'space_lamp'],
    env: { background: '#05060f', fog: [20, 60], hemi: ['#cfe0ff', '#1a2030', 1.0], fill: ['#d0e0ff', 0.5], exposure: 1.0 },
    lights: {
      lamp: { spot: true, color: '#e8f4ff', intensity: [2.6, 3.6] },
      planet: { color: '#ffb080', intensity: 3, distance: 9 },
      console: { color: '#3fd8ff', intensity: 2.5, distance: 4 },
    },
  },
  cabin: {
    key: 'cabin',
    name: 'Cozy Cabin',
    emoji: '🏔️',
    blurb: 'Snow outside, a crackling fire inside',
    file: 'cabin.glb',
    ...shapes(layout.cabin),
    chairs: ['cabin_chair_0', 'cabin_chair_1'],
    drinks: ['cabin_cocoa', 'cabin_cocoa2', 'cabin_cider'],
    stool: 'cabin_stool',
    stools: stoolsOf(layout.cabin),
    stoolLift: liftOf(layout.cabin),
    castShadow: ['cabin_table', 'cabin_lamp'],
    env: { background: '#140c08', fog: [12, 24], hemi: ['#ffd9b0', '#2a1a10', 0.85], fill: ['#ffd0a0', 0.35], exposure: 1.0 },
    lights: {
      lamp: { spot: true, color: '#ffd29a', intensity: [2.4, 3.4] },
      fire: { color: '#ff8a3a', intensity: 6, distance: 9, flicker: true },
      window: { color: '#9ab8ff', intensity: 1.5, distance: 5 },
    },
  },
  casino: {
    key: 'casino',
    name: 'High-Roller Casino',
    emoji: '🎰',
    blurb: 'Chandeliers, slots and velvet ropes',
    file: 'casino.glb',
    ...shapes(layout.casino),
    chairs: ['casino_chair_0', 'casino_chair_1'],
    drinks: ['casino_flute', 'casino_martini', 'casino_whiskey'],
    stool: 'casino_stool',
    stools: stoolsOf(layout.casino),
    stoolLift: liftOf(layout.casino),
    castShadow: ['casino_table', 'casino_chandeliers'],
    env: { background: '#1a0a0c', fog: [12, 24], hemi: ['#ffe0c0', '#3a1018', 1.0], fill: ['#ffe0c0', 0.45], exposure: 1.0 },
    lights: {
      lamp: { spot: true, color: '#ffe2b0', intensity: [3.0, 4.2] },
      sign: { color: '#ffc61a', intensity: 3, distance: 6 },
      slots: { color: '#3fc8ff', intensity: 2.5, distance: 5 },
    },
  },
};

export const LOCATION_KEYS = Object.keys(LOCATIONS);
/** Places you can vote for (the lounge is only where you wait). */
export const VOTABLE = LOCATION_KEYS.filter((k) => !LOCATIONS[k].lobbyOnly);
export const locationOf = (key) => LOCATIONS[key] || LOCATIONS.lounge;
