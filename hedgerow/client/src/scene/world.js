// Saint-Merle: turns the shared box list into textured meshes, plus sky, water, roofs, trees, lamps
// and the Night Tide shop stalls. Every texture is painted on a canvas at load.
import * as THREE from 'three';
import { boxes, decor, lamps, BOUNDS, WATER_Y, STATIONS } from '@shared/map.js';
import { SHOP } from '@shared/constants.js';
import { bx, cyl, ball, merge, paint, place } from './build.js';
import { makeGun } from './guns.js';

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
function matOf(key) {
  return (mats[key] ||= new THREE.MeshLambertMaterial({ map: tex(MATS[key][0]), vertexColors: true }));
}

// ---------------------------------------------------------------- boxes -> geometry
const FACES = [
  // normal, corner order; u/v axis picks
  [[1, 0, 0], [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], 2, 1], [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], 2, 1],
  [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], 0, 2], [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], 0, 2],
  [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], 0, 1], [[0, 0, -1], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], 0, 1],
];
class Bucket {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; }
  quad(pts, normal, uvs, shades) {
    const b = this.p.length / 3;
    pts.forEach((p, k) => { this.p.push(...p); this.n.push(...normal); this.uv.push(...uvs[k]); this.c.push(shades[k], shades[k], shades[k]); });
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  mesh(key) {
    const g = new THREE.BufferGeometry();
    for (const [name, arr, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.uv, 2], ['color', this.c, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(arr, n));
    g.setIndex(this.i);
    const m = new THREE.Mesh(g, matOf(key));
    m.castShadow = !['grass', 'mud', 'cobble'].includes(key);
    m.receiveShadow = true;
    return m;
  }
}

function townMeshes() {
  const buckets = {};
  const B = (k) => (buckets[k] ||= new Bucket());
  for (const b of boxes) {
    if (b.m === 'none') continue;
    const [, scale, fit] = MATS[b.m];
    const lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1];
    for (const [normal, corners, ua, va] of FACES) {
      if (normal[1] < 0 && b.y0 <= 0) continue; // never seen
      const pts = corners.map((c) => c.map((q, k) => (q ? hi[k] : lo[k])));
      const uvs = pts.map((p, k) => (fit ? [[0, 0], [1, 0], [1, 1], [0, 1]][k] : [p[ua] / scale, p[va] / scale]));
      // cheap grounding: walls darken towards the floor
      const shades = pts.map((p) => (normal[1] ? 1 : p[1] < 0.05 ? 0.74 : p[1] < 1.2 ? 0.93 : 1));
      B(b.m).quad(pts, normal, uvs, shades);
    }
  }
  const extras = []; // vertex-coloured odds and ends
  const V = (x, y, z) => [x, y, z];
  for (const d of decor) {
    const at = (geo) => { geo.rotateY(d.rot); geo.translate(d.x, d.y, d.z); extras.push(geo); };
    if (d.type === 'gable') {
      // slopes run along the ridge; built in world axes (a half turn changes nothing)
      const o = 0.5, alongX = d.ridge === 'x';
      const L = (alongX ? d.w : d.d) / 2, W = (alongX ? d.d : d.w) / 2, k = d.h / W, drop = o * k;
      const P = (l, w, y) => (alongX ? V(d.x + l, d.y + y, d.z + w) : V(d.x + w, d.y + y, d.z + l));
      const len = Math.hypot(W + o, d.h + drop), sc = MATS.roof[1], nl = Math.hypot(1, k);
      for (const side of [1, -1]) {
        let pts = [P(-L - o, side * (W + o), -drop), P(L + o, side * (W + o), -drop), P(L + o, 0, d.h), P(-L - o, 0, d.h)];
        let uvs = [[0, 0], [(2 * L + 2 * o) / sc, 0], [(2 * L + 2 * o) / sc, len / sc], [0, len / sc]];
        if ((side < 0) === alongX) { pts = [pts[1], pts[0], pts[3], pts[2]]; uvs = [uvs[1], uvs[0], uvs[3], uvs[2]]; }
        const n = alongX ? V(0, 1 / nl, (side * k) / nl) : V((side * k) / nl, 1 / nl, 0);
        B('roof').quad(pts, n, uvs, [0.9, 0.9, 1, 1]);
        B('roof').quad([...pts].reverse(), n.map((q) => -q), [...uvs].reverse(), [0.45, 0.45, 0.45, 0.45]);
      }
      const ws = MATS[d.wall][1];
      for (const e of [1, -1]) {
        let pts = [P(e * L, -W, 0), P(e * L, W, 0), P(e * L, 0, d.h), P(e * L, 0, d.h)];
        if ((e > 0) === alongX) pts = [pts[1], pts[0], pts[2], pts[3]];
        const uvs = pts.map((p) => [(alongX ? p[2] : p[0]) / ws, p[1] / ws]);
        B(d.wall).quad(pts, alongX ? V(e, 0, 0) : V(0, 0, e), uvs, [1, 1, 1, 1]);
      }
    } else if (d.type === 'window') {
      const tint = { cream: 0x4f7a6a, rose: 0x5b7391, brick: 0xd8cfb8, stone: 0x6b4a35, barn: 0x3c2a20 }[d.m] ?? 0x5a5040;
      if (d.m !== 'barn' && d.w < 1.5) for (const q of [-1, 1]) {
        at(bx(d.w / 2, d.h, 0.05, q * d.w * 0.76, d.h / 2, -0.035, tint));
        for (let k = 1; k < 6; k++) at(bx(d.w / 2 - 0.1, 0.03, 0.02, q * d.w * 0.76, (d.h * k) / 6, -0.065, tint));
      }
      at(bx(d.w + 0.24, 0.09, 0.24, 0, -0.045, -0.06, 0xb9b09c));
      at(bx(d.w + 0.16, 0.12, 0.08, 0, d.h + 0.06, -0.03, 0xa79d88));
    } else if (d.type === 'door') {
      const f = 0x6d5136;
      at(bx(0.12, d.h, 0.12, -d.w / 2 - 0.05, d.h / 2, -0.04, f)); at(bx(0.12, d.h, 0.12, d.w / 2 + 0.05, d.h / 2, -0.04, f)); at(bx(d.w + 0.34, 0.16, 0.14, 0, d.h + 0.08, -0.05, f));
    } else if (d.type === 'tree') {
      for (const [x, y, z, r, q] of [[0, 4.2, 0, 1.7, 0x4d6b2f], [0.9, 3.7, 0.5, 1.15, 0x587836], [-0.9, 3.9, -0.4, 1.2, 0x446028], [0.1, 5.3, -0.2, 1.15, 0x638541]]) at(ball(r, x, y, z, q, 1, 0.82, 1));
    } else if (d.type === 'lamp') {
      at(bx(0.3, 0.05, 0.3, 0, 0.38, 0, 0x2b2e31)); at(bx(0.24, 0.05, 0.24, 0, 0, 0, 0x2b2e31));
    } else if (d.type === 'waterwheel') {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        at(bx(0.7, 0.05, 0.5, 0, Math.sin(a) * 1.75, Math.cos(a) * 1.75, 0x5b4029, -a));
        for (const q of [-0.32, 0.32]) at(bx(0.06, 0.98, 0.1, q, Math.sin(a + 0.26) * 1.9, Math.cos(a + 0.26) * 1.9, 0x4a3320, -a - 0.26));
        if (k < 6) at(bx(0.06, 3.8, 0.08, 0, 0, 0, 0x4a3320, a));
      }
    } else if (d.type === 'chimney') {
      at(bx(1, 3.4, 1, 0, 0.6, 0, 0x7c4a3a)); at(bx(1.2, 0.2, 1.2, 0, 2.3, 0, 0x5f382c));
    } else if (d.type === 'belltower') {
      const st = 0xa79f8c;
      at(bx(3, 3.4, 3, 0, 1.6, 0, st));
      for (const a of [-1, 1]) for (const e of [-1, 1]) at(bx(0.45, 2, 0.45, a * 1.25, 4.3, e * 1.25, st));
      at(place(paint(new THREE.ConeGeometry(2.4, 3.2, 4), 0x4d5a63), 0, 6.9, 0, 0, Math.PI / 4)); at(cyl(0.3, 0.55, 0.8, 0, 4.4, 0, 0xb58a3c));
    } else if (d.type === 'truck') {
      const g = 0x5a6048;
      at(bx(1.2, 0.9, 1.7, 1.2, 1.95, 0, g)); at(bx(0.05, 0.5, 1.4, 1.82, 2, 0, 0x9fb8bd)); at(bx(2.3, 1, 1.75, -0.75, 1.98, 0, 0x8a8466));
      for (const x of [-1.3, 1.2]) for (const z of [-0.92, 0.92]) at(cyl(0.42, 0.42, 0.22, x, 0.42, z, 0x1f1f1f, Math.PI / 2));
    } else if (d.type === 'cart') {
      for (const x of [-0.68, 0.68]) at(cyl(0.62, 0.62, 0.08, x, 0.6, 0, 0x4a3320, 0, 0, Math.PI / 2, 14));
      for (const [x, z, q] of [[-0.25, -0.8, 0xb5482f], [0.2, -0.3, 0xd8a13a], [-0.15, 0.4, 0x6f8a3a], [0.25, 0.95, 0xb5482f]]) at(ball(0.33, x, 1.35, z, q, 1, 0.7, 1));
    }
  }
  const group = new THREE.Group();
  for (const [k, b] of Object.entries(buckets)) group.add(b.mesh(k));
  const ex = new THREE.Mesh(merge(extras.map((g) => { g.deleteAttribute('uv'); return g; })), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  ex.castShadow = ex.receiveShadow = true;
  group.add(ex);
  return group;
}

// ---------------------------------------------------------------- sky + water
function skyMesh() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { night: { value: 0 }, sun: { value: new THREE.Vector3(0.5, 0.6, 0.35).normalize() }, time: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 d; uniform float night, time; uniform vec3 sun;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){
        vec3 v = normalize(d); float y = max(v.y, 0.0);
        vec3 day = mix(vec3(0.86, 0.83, 0.74), vec3(0.36, 0.55, 0.76), pow(y, 0.55));
        vec3 dark = mix(vec3(0.075, 0.11, 0.14), vec3(0.012, 0.02, 0.05), pow(y, 0.5));
        vec3 c = mix(day, dark, night);
        vec2 q = v.xz / (y + 0.18) * 1.6 + time * 0.006;
        float cl = smoothstep(0.48, 0.85, n(q) * 0.55 + n(q * 2.1) * 0.3 + n(q * 4.3) * 0.15) * smoothstep(0.0, 0.2, y);
        c = mix(c, mix(vec3(0.97, 0.95, 0.9), vec3(0.09, 0.12, 0.16), night), cl * 0.75);
        float s = max(dot(v, sun), 0.0);
        c += mix(vec3(1.0, 0.85, 0.6) * (pow(s, 350.0) * 2.0 + pow(s, 12.0) * 0.18), vec3(0.75, 0.85, 1.0) * (smoothstep(0.9988, 0.9992, s) + pow(s, 40.0) * 0.16), night);
        c += night * (1.0 - cl) * step(0.9975, h(floor(v.xz / (y + 0.3) * 160.0))) * y * 0.9;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 16), mat);
  m.frustumCulled = false;
  m.renderOrder = -1;
  return m;
}
const waterTex = () => tex((g, S) => {
  g.fillStyle = '#3f5d56'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(190,220,205,${R(0.05, 0.22)})`; g.lineWidth = R(1, 3); const x = R(0, S), y = R(0, S), w = R(10, 40); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y + R(-6, 6), x + w, y); g.stroke(); }
});

// ---------------------------------------------------------------- Night Tide stalls
function stall(s) {
  const g = new THREE.Group();
  g.position.set(s.x, s.y, s.z);
  const wood = 0x6d4d2e, parts = [];
  if (s.key === 'ammo') parts.push(bx(0.9, 0.5, 0.55, 0, 0.25, 0, 0x55603c), bx(0.94, 0.08, 0.6, 0, 0.53, 0, 0x3e472b), bx(0.4, 0.25, 0.3, -0.1, 0.7, 0, 0xb58a3c));
  else if (s.key === 'vest') parts.push(cyl(0.05, 0.05, 1.3, 0, 0.65, 0, wood), bx(0.5, 0.04, 0.4, 0, 0.02, 0, wood), bx(0.5, 0.62, 0.28, 0, 1.15, 0, 0x8d7b52), bx(0.52, 0.06, 0.3, 0, 1.05, 0, 0x4c4128), bx(0.52, 0.06, 0.3, 0, 1.25, 0, 0x4c4128));
  else if (s.key === 'forge') parts.push(cyl(0.3, 0.36, 0.55, 0, 0.27, 0, wood), bx(0.7, 0.2, 0.26, 0, 0.7, 0, 0x3c4147), bx(0.3, 0.14, 0.2, 0, 0.56, 0, 0x3c4147), cyl(0.09, 0.02, 0.3, 0.45, 0.72, 0, 0x3c4147, 0, 0, Math.PI / 2));
  else if (s.key === 'bell') parts.push(cyl(0.02, 0.02, 5, 0, 2.6, 0, 0xc9b98a), cyl(0.05, 0.05, 0.4, 0, 0.9, 0, 0xa33b2b));
  else parts.push(bx(1.3, 0.08, 0.36, 0, 0.75, 0, wood), bx(0.08, 0.75, 0.3, -0.5, 0.37, 0, wood), bx(0.08, 0.75, 0.3, 0.5, 0.37, 0, wood));
  g.add(new THREE.Mesh(merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true })));
  if (!['ammo', 'vest', 'forge', 'bell'].includes(s.key)) { const gun = makeGun(s.key); gun.rotation.set(0, Math.PI / 2, 0); gun.position.set(0.1, 0.88, 0); g.add(gun); }
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = 'rgba(16,20,22,.8)'; x.beginPath(); x.arc(64, 64, 58, 0, 7); x.fill();
  x.strokeStyle = '#e8c15a'; x.lineWidth = 6; x.stroke();
  x.font = '64px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(SHOP[s.key].icon, 64, 70);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), fog: false }));
  sp.scale.setScalar(0.42);
  sp.position.y = 2;
  g.add(sp);
  return g;
}

export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.town = townMeshes();
    scene.add(this.town);
    this.sky = skyMesh();
    scene.add(this.sky);
    this.waterMap = waterTex();
    this.waterMap.repeat.set(24, 18);
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(BOUNDS.x * 2 + 12, BOUNDS.z * 2 + 12).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ map: this.waterMap, transparent: true, opacity: 0.86, shininess: 80, specular: 0x8899a0 }));
    this.water.position.y = WATER_Y;
    this.water.receiveShadow = true;
    scene.add(this.water);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x887755, 1);
    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 140 });
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.hemi, this.sun, this.sun.target);
    scene.fog = new THREE.Fog(0xd8d2bf, 40, 130);

    this.glow = new THREE.Group();
    const bulb = new THREE.SphereGeometry(0.11, 8, 6);
    this.bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd48a });
    for (const l of lamps) { const b = new THREE.Mesh(bulb, this.bulbMat); b.position.set(l.x, l.y + 0.18, l.z); this.glow.add(b); }
    scene.add(this.glow);
    this.pool = Array.from({ length: 5 }, () => { const l = new THREE.PointLight(0xffb866, 0, 15, 1.6); scene.add(l); return l; });

    this.stalls = new THREE.Group();
    for (const s of STATIONS) this.stalls.add(stall(s));
    scene.add(this.stalls);
    this.dir = new THREE.Vector3();
    this.setNight(false);
  }

  setNight(on) {
    this.night = on;
    this.sky.material.uniforms.night.value = on ? 1 : 0;
    this.dir.set(on ? -0.45 : 0.5, on ? 0.62 : 0.6, 0.35).normalize();
    this.sky.material.uniforms.sun.value.copy(this.dir);
    this.hemi.color.set(on ? 0x5f7f9c : 0xdfe9f2);
    this.hemi.groundColor.set(on ? 0x36453f : 0x8f8262);
    this.hemi.intensity = on ? 2.3 : 2.1;
    this.sun.color.set(on ? 0x8fb4dd : 0xffe2b0);
    this.sun.intensity = on ? 1.3 : 2.9;
    this.scene.fog.color.set(on ? 0x141d24 : 0xd8d2bf);
    this.scene.fog.near = on ? 10 : 45;
    this.scene.fog.far = on ? 62 : 150;
    this.water.material.color.set(on ? 0x7fa89a : 0xffffff);
    this.bulbMat.color.set(on ? 0xffd48a : 0xb9b39f);
    this.stalls.visible = on;
    for (const l of this.pool) l.visible = on;
  }

  update(dt, t, cam) {
    this.sky.position.copy(cam);
    this.sky.material.uniforms.time.value = t;
    this.waterMap.offset.set(t * 0.012, t * 0.02);
    // keep the shadow box round the viewer, snapped so edges don't shimmer
    const sx = Math.round(cam.x / 4) * 4, sz = Math.round(cam.z / 4) * 4;
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.set(sx, 0, sz).addScaledVector(this.dir, 70);
    if (!this.night) return;
    for (const s of this.stalls.children) s.children.at(-1).position.y = 2 + Math.sin(t * 2 + s.position.x) * 0.06;
    const near = lamps.map((l) => [l, (l.x - cam.x) ** 2 + (l.z - cam.z) ** 2 + (l.y - cam.y) ** 2]).sort((a, b) => a[1] - b[1]);
    this.pool.forEach((l, i) => {
      const p = near[i];
      if (!p) return;
      l.position.set(p[0].x, p[0].y, p[0].z);
      l.intensity = 26 * (0.94 + 0.06 * Math.sin(t * 9 + p[0].x * 3));
    });
  }
}
