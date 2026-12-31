// Everything the renderer has to know about a map that the box list doesn't say: how far its baked light reaches, which way
// the water runs, where feet have worn the grass, what lies beyond the hedges. Plain JS (art/sky uses it too).
import { MAP } from '../../../shared/map.js';

const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const town = {
  /** The baked light grid: a cell every `s` metres from (x,y,z). */
  grid: { x: -46, y: -1.5, z: -34, nx: 184, ny: 19, nz: 136, s: 0.5 }, volume: 'tex/sky_volume.bin',
  shadowR: 56, // half-size of the whole-map shadow map
  plan: [1024, 768], // pixels of the weathering plan, 10 cm each
  rim: [43, 31.5], // hedges beyond this are the edge of the world
  turns: [1, -1], // paths, ivy and quays are listed for one half and repeated turned half a circle
  // where feet have worn the grass away: [half width, points...]
  paths: [
    [0.75, -35, 0.5, -32.6, -2, -29, 0.4, -27, 1], [0.6, -34, -8, -31, -11, -29.8, -15.4, -27, -15, -24, -13.6, -23.4, -12.2], [0.55, -24, -13.6, -19.6, -17, -19.4, -18.8], [0.5, -23, -20.6, -25, -21, -27.4, -17],
    [0.6, -34, 8, -30.6, 11.6, -29.8, 16.4, -26.6, 16.6, -21.4, 17.4], [0.5, -23, 13.2, -21.4, 17.4], [0.45, -27.2, -11, -27.3, 0, -27.3, 13], [0.45, -26.2, 20, -27.6, 18], [0.55, -17, 23.4, -14, 23, -11.6, 23.6],
    [0.45, -2.5, 21.4, -0.6, 19, 4.4, 16.8], [0.4, -0.6, 19, -1, 15.6], [0.4, 4.4, 21.5, 3.4, 19, 4, 17], [0.5, -34, -10, -34.4, -18, -31, -24], [0.45, -34, 11, -34.4, 19, -31, 24],
  ],
  // ivy on outside walls: [axis of the wall, its outer plane, from, to, height, outward sign]
  ivy: [
    ['z', -27, -11.9, -8.4, 5.3, -1], ['x', -1.5, -22.6, -20.4, 3.4, 1], ['z', -16, -1.9, -3.6, 4.2, 1],
    ['z', -27, 7.4, 11, 4.8, -1], ['x', 17, -18, -16.1, 5.6, 1], ['x', -21, -13.9, -12.2, 5.7, 1], ['z', -22, -29, -26, 5.2, -1],
    ['x', 21, -27.8, -24, 3.1, -1], ['z', -28, 21.2, 23, 3.2, -1],
  ],
  // bank edges over the water: [axis, where, from, to, side the water is on]: west bank, inlet, south bank, and two rims of the island
  quays: [['z', -13.5, -12, 12, 1], ['x', -12, -13.5, -11.5, 1], ['z', -11.5, -33, -12, 1], ['x', 12, -13.5, 4.5, -1], ['z', 4.5, 12, 33, 1], ['z', -7, -7, 7, -1], ['x', 7, -7, 7, 1]],
  grit: [31, 31],
  mist: [-13.5, 13.5], // x range of the water
  water: {
    half: [14, 40], // reach of the shore map
    plane: [28, 300, 0, 0],
    wet: [[-11.5, -90, -4.5, -12], [-13.5, -12, 13.5, -7], [-13.5, -7, -7, 7], [7, -7, 13.5, 7], [-13.5, 7, 13.5, 12], [4.5, 12, 11.5, 90]],
    // down the north arm, across the middle and out of the south arm
    flow: 'float mid = (1.0 - smoothstep(2.2, 5.0, abs(p.y))) * (1.0 - smoothstep(7.5, 11.0, abs(p.x))); return normalize(mix(vec2(0.0, 1.0), vec2(1.0, 0.25), mid));',
    dry: (x, z) => Math.abs(z) > 38 && Math.abs(x - (z < 0 ? -8 : 8)) > 3.5, // the banks carry on past the end of the map
  },
  far: {
    inner: [50, 38], // the box list's own ground ends here
    xs: [-210, -170, -135, -108, -88, -74, -62, -50, -34, -20, -11.5, -4.5, 4.5, 11.5, 20, 34, 50, 62, 74, 88, 108, 135, 170, 210],
    zs: [-210, -170, -135, -105, -82, -64, -50, -38, -20, 0, 20, 38, 50, 64, 82, 105, 135, 170, 210],
    cut: (x0, x1, z0, z1) => (x0 === -11.5 && x1 === -4.5 && z1 <= -38) || (x0 === 4.5 && x1 === 11.5 && z0 >= 38),
    arms: [[-1, -11.5, -4.5], [1, 4.5, 11.5]],
    wet: (x, z) => Math.abs(Math.abs(x) - 8) < 5.5 && x * z > 0,
    trees: (x, z) => !(z < 0 && x > -14 && x < -2) && !(z > 0 && x > 2 && x < 14),
  },
};

const lakeBed = (x, z) => 1 + 5.5 * step(25, 46, Math.abs(z)) + 3 * step(-110, -190, x);
const weir = {
  grid: { x: -56, y: -1.5, z: -36, nx: 224, ny: 19, nz: 144, s: 0.5 }, volume: 'tex/sky_volume_weir.bin',
  shadowR: 66,
  plan: [1088, 704],
  rim: [51, 30],
  turns: [1],
  paths: [
    [0.7, 45, 21.6, 43, 18.6, 40.4, 13, 40, 7.6], [0.55, 35, 19.4, 33.4, 21.8, 27, 22.4], [0.5, 40.6, 22, 36, 21.4, 34.6, 19.4],
    [0.6, 39.4, -9, 41.2, -15, 38, -19, 31, -22.6, 28, -23], [0.5, 20.6, -8, 19.6, -11.6, 21.4, -16], [0.5, 42, -4.4, 47, -7, 46, -12],
    [0.55, -5, -9.4, -1.6, -13.6, 2, -17], [0.6, -12.4, -13.4, -15.6, -14, -16.6, -15.2], [0.5, -20, -11.6, -18.6, -8.6, -14, -5.6], [0.5, -4.2, -23.6, -2.4, -20, 0.4, -14.4],
    [0.6, -14, 18.6, -9.6, 18.8, -4.4, 21.4], [0.5, -22, 6.6, -22.8, 13, -25.4, 16], [0.5, 11.6, 9, 12.4, 15, 12.8, 19.6], [0.45, -3.4, 14.4, -2, 13.6, -0.4, 15],
    [0.65, -28.6, 16, -33.6, 14.4, -37.6, 12.8], [0.5, -30.4, 9, -30.6, 15, -33, 22], [0.6, -33.6, -9, -35, -12.6, -36.6, -20.8], [0.5, -31.4, -22.6, -30, -14, -31.6, -8.4],
  ],
  ivy: [
    ['z', 37, 14.6, 18.2, 5.2, 1], ['z', 28, 13.4, 15.3, 4.6, -1], ['x', -16, 29.2, 31.6, 5, -1], ['z', 10, -13.6, -8.4, 5.4, -1], ['x', -4, 10.3, 11.8, 4.4, 1],
    ['z', -4, -22.2, -19.6, 4.6, 1], ['z', -13, -16.6, -15.8, 3.6, -1], ['x', 17, -12.7, -8.2, 5.6, 1], ['z', 10.5, 9.2, 11.8, 5, 1], ['x', -21.6, -39, -37.8, 2.8, 1],
    ['z', 7.6, -29, -20.4, 3.1, -1], ['z', 8.4, -13.4, -5, 3.1, 1], ['z', -42, 6.6, 12.6, 4.2, 1], ['z', -42, -11.6, -6.4, 4, 1],
  ],
  quays: [
    ['x', -3, -42, 52, 1], ['x', 4, -42, 52, -1],
    ...Object.values(MAP.PITS || {}).flatMap(([a, b, c, d]) => [['x', b, a, c, 1], ['x', d, a, c, -1], ['z', a, b, d, 1], ['z', c, b, d, -1]]),
  ],
  grit: [50, 29],
  mist: [-41, 50], river: true,
  water: {
    half: [66, 31],
    plane: [252, 62, 84, 0],
    lake: [170, 110, -132, 0, 2.35], // behind the dam, and its level
    wet: [[-42, -3, 210, 4], ...Object.values(MAP.PITS || {}), [-210, -40, -47, 40]],
    flow: 'return normalize(vec2(1.0, 0.18 * sin(p.x * 0.21) + 0.1 * sin(p.x * 0.07)));',
    dry: () => false,
  },
  signs: [
    ['CAFÉ DES PASSEURS', '#3d2b1f', '#d8b979'], ['ÉCOLE COMMUNALE', '#cbbf9f', '#33291d'], ['POSTE  -  TÉLÉPHONE', '#26406b', '#e6e6da'], ['BOUCHERIE ROUVRAY', '#5b2a22', '#dcc9a0'],
    ['SERVICE DES EAUX', '#cbbf9f', '#33291d'], ['MAISON DU GARDE', '#6b6047', '#e0d6b8'], ['PASSAGE D’EAU', '#26406b', '#e6e6da'], ['HAUT-MERLE', '#26406b', '#e6e6da'],
    ['LINGERIE AUBEL', '#2f4a3e', '#d9c58c'], ['PRESBYTÈRE', '#cbbf9f', '#33291d'],
  ],
  /** Which sign goes over which house's street doors: find houses by a point inside them. */
  hang(buildings, over) {
    const at = (x, z) => buildings.find((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1);
    for (const [x, z, sign, w, pick] of [
      [32, 13, 0, 2.6, (o) => o.nz === -1], [45, 12, 6, 2.4, (o) => o.w > 2.2], [33, -11, 1, 2.4, (o) => o.nx === -1 || o.nz === 1], [14, -9, 2, 2.4, (o) => o.nx === 1 || o.nz === 1],
      [15, -25, 3, 2.4, (o) => o.nz === 1], [5, 13, 4, 2.6, (o) => o.nz === -1], [-8, 12, 8, 2.2, (o) => o.nz === -1], [-35, -25, 5, 2, (o) => o.nz === 1], [4, -9, 9, 1.8, (o) => o.nx === -1],
    ]) over(at(x, z), sign, w, pick);
  },
  wires: [
    [[28, 5.5, 9.4], [20.6, 5.6, -4], 0.9], [[29, 5.5, -9], [19, 5.5, -9.4], 0.6], [[29, 5.4, -14], [20, 5.4, -24], 0.7], [[10, 5.5, -10], [6.6, 3.4, -9], 0.2],
    [[-4, 5.6, 11], [0, 5.6, 12], 0.25], [[-13, 5.5, 12], [-23, 4, 13.6], 0.6], [[10.5, 5.6, 11], [17, 4, 5], 0.5],
  ],
  far: {
    inner: [66, 41],
    xs: [-210, -175, -145, -120, -98, -80, -66, -56, -47, -42, -20, 0, 20, 42, 66, 80, 95, 115, 140, 170, 210],
    zs: [-210, -170, -135, -105, -82, -64, -52, -41, -34, -27, -18, -3, 4, 18, 27, 34, 41, 52, 64, 82, 105, 135, 170, 210],
    // under the box list's own land and the dam, and the river running on to the east
    cut: (x0, x1, z0, z1) => (x0 >= -47 && x1 <= 66 && z0 >= -41 && z1 <= 41) || (x0 >= 66 && z0 === -3 && z1 === 4),
    river: [66, -3, 4],
    // a valley: its sides climb away from the river, and behind the dam it is full
    lift: (x, z) => (x < -44 ? lakeBed(x, z) : 0) + Math.max(0, Math.abs(z) - 41) * 0.075 + Math.max(0, x - 66) * 0.012 * Math.min(1, Math.max(0, Math.abs(z - 0.5) - 3.5) / 20),
    wet: (x, z) => (x > 60 && Math.abs(z - 0.5) < 7) || (x < -42 && Math.abs(z) < 36),
    trees: (x, z) => !(x > 50 && Math.abs(z - 0.5) < 7) && !(x < -42 && Math.abs(z) < 35),
  },
};
export const SITE = MAP.id === 'weir' ? weir : town;
