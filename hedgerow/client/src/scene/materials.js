// Surface materials by key (the `m` of shared/map.js boxes). Everything that draws the town asks here.
//   material(key)  shared THREE material, vertex colours on (used as a darkening/AO tint)
//   scaleOf(key)   metres covered by one repeat of the texture; UVs are world metres / scale
//   fitOf(key)     true: stretch one repeat over each face instead (crates)
import * as THREE from 'three';

// ---------------------------------------------------------------- textures
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const R = (a, b) => a + rnd() * (b - a);
function tex(draw, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
function speckle(g, S, n, h, s, l, dl, a = 0.35, r = 3) {
  for (let i = 0; i < n; i++) { g.fillStyle = hsl(h + R(-6, 6), s, l + R(-dl, dl), a); const q = R(1, r); g.fillRect(R(0, S), R(0, S), q, q); }
}
const plaster = (h, s, l) => (g, S) => {
  g.fillStyle = hsl(h, s, l); g.fillRect(0, 0, S, S);
  for (let i = 0; i < 26; i++) { g.fillStyle = hsl(h, s - 6, l + R(-9, 5), 0.16); g.beginPath(); g.ellipse(R(0, S), R(0, S), R(12, 50), R(8, 30), R(0, 3), 0, 7); g.fill(); }
  speckle(g, S, 1500, h, s, l, 9);
  g.strokeStyle = hsl(h, 12, l - 26, 0.4);
  for (let i = 0; i < 3; i++) { let x = R(30, S - 30), y = R(30, S - 60); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) g.lineTo(x += R(-9, 9), y += R(3, 10)); g.stroke(); }
};
const bricks = (h, s, l, rows, cols, mortar, dl = 7) => (g, S) => {
  g.fillStyle = mortar; g.fillRect(0, 0, S, S);
  const H = S / rows, W = S / cols;
  for (let r = 0; r < rows; r++) for (let c = -1; c < cols; c++) {
    g.fillStyle = hsl(h + R(-5, 5), s + R(-8, 8), l + R(-dl, dl));
    g.fillRect((c + (r % 2 ? 0.5 : 0)) * W + 1.5, r * H + 1.5, W - 3, H - 3);
    if (c === -1 && r % 2) g.fillRect((cols - 0.5) * W + 1.5, r * H + 1.5, W - 3, H - 3);
  }
  speckle(g, S, 900, h, s, l, 12, 0.22);
};
const cobbles = (h, s, l) => (g, S) => {
  g.fillStyle = hsl(h, s, l - 18); g.fillRect(0, 0, S, S);
  const n = 9, d = S / n;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const x = (c + 0.5 + (r % 2) * 0.5) * d, y = (r + 0.5) * d;
    g.fillStyle = hsl(h + R(-8, 8), s, l + R(-8, 8));
    for (const ox of [0, -S]) { g.beginPath(); g.ellipse(x + ox, y, d * R(0.4, 0.48), d * R(0.36, 0.46), R(-0.3, 0.3), 0, 7); g.fill(); }
  }
  speckle(g, S, 700, h, s, l, 14, 0.25);
};
const boards = (h, s, l, n = 6) => (g, S) => {
  const W = S / n;
  for (let i = 0; i < n; i++) {
    const L = l + R(-5, 5);
    g.fillStyle = hsl(h, s, L); g.fillRect(i * W, 0, W, S);
    for (let k = 0; k < 9; k++) { g.fillStyle = hsl(h, s, L + R(-8, 5), 0.4); g.fillRect(i * W + R(1, W - 2), 0, R(0.5, 2), S); }
    g.fillStyle = hsl(h, s, l - 20); g.fillRect(i * W, 0, 2, S);
    g.fillStyle = hsl(h, 10, 18, 0.7); g.fillRect(i * W + W / 2, 8, 3, 3); g.fillRect(i * W + W / 2, S - 12, 3, 3);
  }
};
const fuzz = (h, s, l, n, len, dl = 9) => (g, S) => {
  g.fillStyle = hsl(h, s, l); g.fillRect(0, 0, S, S);
  g.lineWidth = 1.6;
  for (let i = 0; i < n; i++) { g.strokeStyle = hsl(h + R(-14, 14), s + R(-8, 10), l + R(-dl, dl), 0.7); const x = R(0, S), y = R(0, S); g.beginPath(); g.moveTo(x, y); g.lineTo(x + R(-len, len) * 0.6, y - R(0, len)); g.stroke(); }
};
const leaves = (h, s, l) => (g, S) => {
  g.fillStyle = hsl(h, s, l - 12); g.fillRect(0, 0, S, S);
  for (let i = 0; i < 1500; i++) { g.fillStyle = hsl(h + R(-14, 12), s + R(-10, 8), l + R(-11, 9)); g.beginPath(); g.ellipse(R(0, S), R(0, S), R(3, 6), R(1.5, 3.5), R(0, 3), 0, 7); g.fill(); }
};
const tiles = (h, s, l) => (g, S) => {
  const n = 10, d = S / n;
  for (let r = 0; r < n; r++) for (let c = -1; c <= n; c++) {
    const x = (c + (r % 2) * 0.5) * d;
    g.fillStyle = hsl(h + R(-4, 4), s, l + R(-6, 6)); g.fillRect(x, r * d, d - 1, d);
    g.fillStyle = hsl(h, s, l - 18, 0.75); g.fillRect(x, (r + 1) * d - 3, d, 3);
  }
};
const crateTex = (g, S) => {
  boards(32, 36, 42, 5)(g, S);
  g.fillStyle = hsl(30, 36, 32); for (const [x, y, w, h] of [[0, 0, S, 26], [0, S - 26, S, 26], [0, 0, 26, S], [S - 26, 0, 26, S]]) g.fillRect(x, y, w, h);
  g.save(); g.translate(S / 2, S / 2); g.rotate(Math.PI / 4); g.fillRect(-S * 0.62, -12, S * 1.24, 24); g.restore();
};
// key: [painter, metres per tile, fit (stretch one tile over each face)]
const MATS = {
  cream: [plaster(42, 38, 74), 4], rose: [plaster(14, 34, 66), 4], plaster: [plaster(40, 14, 76), 4],
  brick: [bricks(13, 32, 43, 16, 6, '#a39a8c'), 2], stone: [bricks(38, 12, 58, 8, 4, '#77705f', 9), 2.4], flag: [bricks(40, 8, 50, 4, 4, '#4d4a44', 5), 3],
  cobble: [cobbles(34, 8, 48), 2.2], grass: [fuzz(78, 24, 38, 3600, 10), 5], mud: [plaster(34, 26, 24), 5], dirt: [plaster(30, 26, 40), 4],
  planks: [boards(28, 32, 36), 1.4], barn: [boards(10, 30, 35, 8), 2.4], crate: [crateTex, 1, true],
  sandbag: [bricks(42, 26, 56, 4, 3, '#6d6247', 5), 1.1], hedge: [leaves(92, 26, 29), 1.8], hay: [fuzz(44, 56, 54, 3000, 16, 14), 1.8],
  bark: [boards(26, 22, 26, 7), 1], iron: [plaster(210, 6, 24), 2], truck: [plaster(80, 14, 34), 3], cart: [boards(26, 34, 32, 5), 1.2], roof: [tiles(14, 32, 41), 2.6],
};
const mats = {};
export function material(key) {
  return (mats[key] ||= new THREE.MeshLambertMaterial({ map: tex(MATS[key][0]), vertexColors: true }));
}

export const scaleOf = (key) => MATS[key][1];
export const fitOf = (key) => !!MATS[key][2];
export const MATERIAL_KEYS = Object.keys(MATS);
