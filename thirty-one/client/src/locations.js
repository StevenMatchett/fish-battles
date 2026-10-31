// Places the table can be. Each location: its Blender GLB (loaded only when someone picks it),
// table + seat shapes (superellipses: n = 2 oval, larger n = rounded rectangle), chairs, drinks,
// where late joiners sit, lighting, and the music playlist. Coordinates are three.js (Y-up;
// blender (x, y, z) -> three (x, z, -y)); numbers shared with Blender live in shared/layout.json.
import layout from '@shared/layout.json';

const K = layout.kitchen;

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
    castShadow: ['kitchen_table', 'kitchen_lamps'],
    env: { background: '#e9dcc4', fog: [14, 28], hemi: ['#fff8ec', '#8d7259', 1.25], fill: ['#fff4e0', 0.6], exposure: 0.92 },
    lights: {
      lamp: { spot: true, color: '#ffe2b0', intensity: [1.4, 2.0] },
      window: { color: '#dff2ff', intensity: 3, distance: 7 },
      sun: { sun: true, color: '#fff1d0', intensity: 0.9 },
    },
  },
};

export const LOCATION_KEYS = Object.keys(LOCATIONS);
export const locationOf = (key) => LOCATIONS[key] || LOCATIONS.bar;
