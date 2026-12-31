// The parts of Haut-Merle that change as the campaign goes: the gates, the drawbridge, the thing to be worked at each
// holdout, the water coming through the weir, papers left lying about, and mud where the dredgers have thrown it.
import * as THREE from 'three';
import { MAP, WATER_Y } from '@shared/map.js';
import { NOTES } from '@shared/story.js';
import { STORY } from '@shared/constants.js';
import { Kit, R, hex, mul, vary } from './town_kit.js';
import { STONE } from './town_walls.js';

const make = (fn) => { const k = new Kit(); k.single = true; fn(k); return k.finish(null); };
const ease = (t) => t * t * (3 - 2 * t);
const group = (x, y, z, ry = 0, ...kids) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; g.add(...kids); return g; };
const IRON = [1.25, 1.2, 1.1], RUST = hex(0x7a5138, 1.5), RED = hex(0x8f2e24, 1.5);

// ---------------------------------------------------------------- gates
/** One leaf, hinged at x = 0 and reaching along +x. */
const ironLeaf = (w, h) => make((k) => {
  const n = Math.round(w / 0.15);
  for (let i = 0; i <= n; i++) { const x = (w * i) / n, top = h - 0.35 + 0.3 * Math.sin((x / w) * Math.PI * 0.5); k.box('metalDark', 0.028, top, 0.028, x, top / 2 + 0.06, 0, { tint: vary(IRON, 0.2) }); k.lathe('metalDark', [[0.026, 0], [0.03, 0.03], [0, 0.13]], 6, x, top + 0.05, 0, { tint: IRON }); }
  for (const y of [0.16, 1.15, h - 0.55]) k.box('metalDark', w, 0.06, 0.045, w / 2, y, 0, { tint: IRON });
  for (const x of [0, w]) k.box('metalDark', 0.06, h - 0.1, 0.06, x, h / 2, 0, { tint: RUST });
});
const woodLeaf = (w, h) => make((k) => {
  const n = Math.round(w / 0.2);
  for (let i = 0; i < n; i++) k.box('planks', w / n - 0.012, h - 0.1 - R() * 0.06, 0.04, (w * (i + 0.5)) / n, h / 2, 0, { c: 0.008, tint: vary(0.8, 0.2) });
  for (const y of [0.4, h - 0.45]) { k.box('timber', w, 0.16, 0.06, w / 2, y, 0.05, { tint: 0.75 }); k.box('metalDark', w * 0.8, 0.05, 0.02, w * 0.4, y, -0.03, { tint: RUST }); }
  const a = Math.atan2(h - 0.85, w); k.box('timber', Math.hypot(w, h - 0.85), 0.14, 0.05, w / 2, h / 2, 0.05, { rz: a, tint: 0.7 });
});
const piers = (d, h) => make((k) => { for (let i = 0; i < Math.round(h / 0.4); i++) k.box('limestone', d, 0.39, d, 0, 0.2 + i * 0.4, 0, { c: 0.03, jag: 0.01, tint: vary(mul(STONE, 0.75), 0.2) }); k.box('limestone', d + 0.16, 0.14, d + 0.16, 0, h + 0.06, 0, { c: 0.04, tint: 0.75 }); k.lathe('limestone', [[0.09, 0], [0.17, 0.1], [0.19, 0.22], [0.12, 0.36], [0, 0.4]], 14, 0, h + 0.13, 0, { tint: 0.8 }); });

/** A pair of leaves in the gap from a to b (both [x,z]); they swing towards `side`. */
function pair(a, b, leaf, h, side) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), ry = -Math.atan2(dz, dx), g = new THREE.Group();
  const l = group(a[0], 0, a[1], ry, leaf(L / 2 - 0.03, h)), r = group(b[0], 0, b[1], ry + Math.PI, leaf(L / 2 - 0.03, h));
  g.add(l, r);
  return { g, open: (t) => { l.rotation.y = ry + side * 1.62 * ease(t); r.rotation.y = ry + Math.PI - side * 1.62 * ease(t); } };
}

/** The lifting bridge: a deck hinged on the south bank, hung on chains from a frame. */
function drawbridge() {
  const L = 7, W = 3, z0 = 4, x0 = 23, g = new THREE.Group();
  const deck = make((k) => { // reaching along -z from the hinge
    for (let i = 0; i < 30; i++) k.box('planks', W, 0.08, L / 30 - 0.015, 0, -0.05, -(L * (i + 0.5)) / 30, { c: 0.008, tint: vary(0.85, 0.22) });
    for (const x of [-1.25, 0, 1.25]) k.box('timber', 0.2, 0.16, L, x, -0.17, -L / 2, { tint: 0.7 });
    for (const s of [-1, 1]) {
      for (let z = 0.25; z < L; z += 1.6) k.box('timber', 0.1, 1.05, 0.1, s * (W / 2 + 0.05), 0.42, -z, { c: 0.015, tint: vary(0.85) });
      k.box('timber', 0.08, 0.1, L, s * (W / 2 + 0.05), 0.95, -L / 2, { c: 0.02, tint: 0.95 }); k.box('timber', 0.05, 0.1, L, s * (W / 2 + 0.05), 0.48, -L / 2, { c: 0.01, tint: 0.85 });
      k.box('metalDark', 0.1, 0.12, L, s * (W / 2 - 0.05), -0.02, -L / 2, { tint: RUST });
    }
  });
  const pivot = group(x0, 0, z0, 0, deck), H = 4.6;
  const frame = make((k) => {
    for (const s of [-1, 1]) {
      k.box('timber', 0.3, H, 0.3, s * 1.95, H / 2, 0, { c: 0.03, jag: 0.008, tint: 0.9 }); k.box('limestone', 0.6, 0.5, 0.6, s * 1.95, 0.2, 0, { c: 0.05, tint: 0.7 });
      k.box('timber', 0.18, 0.18, 2.6, s * 1.95, 1.6, 0.95, { rx: -0.95, tint: 0.8 }); k.lathe('metalDark', [[0, -0.04], [0.2, -0.04], [0.17, 0], [0.2, 0.04], [0, 0.04]], 18, s * 1.6, H + 0.02, 0, { rz: Math.PI / 2, tint: RUST });
    }
    k.box('timber', 4.5, 0.32, 0.34, 0, H + 0.1, 0, { c: 0.03, tint: 0.85 }); k.box('metalDark', 4.2, 0.07, 0.07, 0, H + 0.02, 0, { tint: IRON });
  });
  g.add(pivot, group(x0, 0, z0 + 0.35, 0, frame));
  // chains from the frame to two thirds along the deck, drawn as thin straight rods of links
  const link = make((k) => { for (let i = 0; i < 40; i++) k.box('metalDark', i % 2 ? 0.012 : 0.035, 0.03, i % 2 ? 0.035 : 0.012, 0, (i + 0.5) / 40, 0, { c: 0, tint: IRON }); });
  const chains = [-1, 1].map((s) => { const c = group(x0 + s * 1.6, H, z0 + 0.35, 0, s < 0 ? link : link.clone()); g.add(c); return [c, s]; });
  const to = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  return { g, open: (t) => {
    const a = (1 - ease(t)) * 1.42, r = L * 0.72;
    pivot.rotation.x = a;
    for (const [c, s] of chains) { to.set(x0 + s * 1.55, 0.1 + Math.sin(a) * r, z0 - Math.cos(a) * r).sub(c.position); c.scale.set(1, to.length(), 1); c.quaternion.setFromUnitVectors(up, to.normalize()); }
  } };
}
/** A striped pole across the far end of the bridge. */
function pole() {
  const g = group(21.2, 1, -3.2, 0, make((k) => { for (let i = 0; i < 9; i++) k.box('trim', 0.4, 0.1, 0.1, 0.2 + i * 0.4, 0, 0, { c: 0.02, tint: i % 2 ? hex(0xcfc9b8, 1.2) : RED }); }));
  return { g, open: (t) => { g.rotation.z = ease(t) * 1.35; } };
}

// ---------------------------------------------------------------- what is worked at each holdout; each returns { g, turn(angle) }
const crank = (r) => (k) => { k.lathe('metalDark', [[0, -0.05], [0.07, -0.05], [0.07, 0.05], [0, 0.05]], 10, 0, 0, 0, { rx: Math.PI / 2, tint: IRON }); k.box('metalDark', 0.05, r, 0.04, 0, r / 2, 0.02, { tint: IRON }); k.tube('timber', [[0, r, 0.02], [0, r, 0.3]], 0.024, 8); };
const DEVICES = {
  winch() {
    const g = new THREE.Group(), drum = group(0, 0.95, 0, 0, make((k) => {
      k.lathe('timber', [[0, -0.42], [0.2, -0.42], [0.2, 0.42], [0, 0.42]], 18, 0, 0, 0, { rz: Math.PI / 2, tint: 0.8 });
      for (let i = 0; i < 12; i++) k.ring('metalDark', 0.225, 0.022, -0.36 + i * 0.065, 0, 0, { ry: Math.PI / 2, n: 16, tint: IRON });
    }));
    const arm = group(0.62, 0.95, 0, Math.PI / 2, make(crank(0.4)));
    g.add(make((k) => { for (const s of [-1, 1]) { k.box('timber', 0.12, 1.25, 0.16, s * 0.52, 0.62, 0.22, { rx: -0.2, tint: 0.85 }); k.box('timber', 0.12, 1.25, 0.16, s * 0.52, 0.62, -0.22, { rx: 0.2, tint: 0.85 }); k.box('metalDark', 0.14, 0.2, 0.2, s * 0.52, 0.95, 0, { tint: RUST }); } k.box('timber', 1.3, 0.14, 0.8, 0, 0.07, 0, { tint: 0.7 }); }), drum, arm);
    return { g, turn: (a) => { drum.rotation.x = a; arm.rotation.z = a; } };
  },
  exchange() {
    const g = new THREE.Group(), arm = group(0.52, 1.05, 0.2, Math.PI / 2, make(crank(0.16)));
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x2a1a08, emissive: 0xffa040, emissiveIntensity: 0 }), bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.016, 8, 6), lampMat, 24), m = new THREE.Matrix4();
    for (let i = 0; i < 24; i++) bulbs.setMatrixAt(i, m.makeTranslation(-0.38 + (i % 8) * 0.108, 1.38 + Math.floor(i / 8) * 0.14, 0.125));
    g.add(make((k) => {
      k.box('timber', 1.0, 0.95, 0.42, 0, 0.48, 0, { c: 0.02, tint: 0.6 }); k.box('timber', 1.0, 1.0, 0.2, 0, 1.45, 0, { c: 0.02, tint: 0.65 }); k.box('metalDark', 0.9, 0.86, 0.02, 0, 1.45, 0.105, { tint: 0.9 }); k.box('timber', 1.04, 0.05, 0.6, 0, 0.96, 0.1, { rx: 0.12, tint: 0.85 });
      for (let i = 0; i < 24; i++) k.lathe('brass', [[0.018, 0], [0.018, 0.012], [0.009, 0.012], [0.009, 0]], 10, -0.38 + (i % 8) * 0.108, 1.33 + Math.floor(i / 8) * 0.14, 0.115, { rx: Math.PI / 2 });
      for (let i = 0; i < 6; i++) { const x = -0.34 + i * 0.135, to = -0.38 + ((i * 3) % 8) * 0.108, y = 1.33 + (i % 3) * 0.14; k.tube('canvas', [[x, 1.0, 0.24], [x + 0.02, 1.02, 0.34], [(x + to) / 2, 1.06, 0.36], [to, y - 0.05, 0.22], [to, y, 0.12]], 0.008, 6, { tint: i % 2 ? RED : hex(0x3a3a30, 1.4) }); }
      k.tube('metalDark', [[-0.62, 1.2, 0.1], [-0.62, 1.42, 0.14]], 0.028, 8, { tint: 0.7 }); k.lathe('metalDark', [[0.045, 0], [0.03, 0.04]], 10, -0.62, 1.42, 0.14, { rx: 0.8, tint: 0.7 });
    }), arm, bulbs);
    return { g, turn: (a, p) => { arm.rotation.z = a * 1.7; lampMat.emissiveIntensity = p > 0 ? 6 + 5 * Math.sin(a * 5) : 0; } };
  },
  rope() {
    const rope = group(0, 5.4, 0, 0, make((k) => { k.tube('rope', Array.from({ length: 20 }, (_, i) => [0.012 * Math.sin(i * 0.6), -4.7 + i * 0.25, 0.012 * Math.cos(i * 0.5)]), 0.022, 7); k.tube('canvas', Array.from({ length: 10 }, (_, i) => [0, -4.2 + i * 0.07, 0]), (v) => 0.044 + 0.004 * Math.sin(v * 70), 10, { tint: hex(0x8f3a2c, 1.5) }); k.tube('rope', [[0, -4.68, 0], [0.12, -5.2, 0.05], [0.22, -5.36, -0.1], [0.02, -5.37, -0.2], [-0.14, -5.37, 0]], 0.022, 7); }));
    return { g: group(0, 0, 0, 0, rope), turn: (a, p) => { rope.position.y = 5.4 - (p > 0 ? 0.35 * Math.max(0, Math.sin(a * 0.6)) : 0); rope.rotation.z = p > 0 ? 0.03 * Math.sin(a * 0.6 + 1) : 0; } };
  },
  pump() {
    const g = new THREE.Group(), wheel = group(-1.0, 0.95, 0, Math.PI / 2, make((k) => {
      k.ring('metalDark', 0.78, 0.06, 0, 0, 0, { n: 36, tint: RED }); for (let i = 0; i < 6; i++) k.box('metalDark', 0.07, 1.5, 0.05, 0, 0, 0, { rz: (i / 6) * Math.PI, tint: RED }); k.lathe('metalDark', [[0, -0.12], [0.12, -0.12], [0.12, 0.12], [0, 0.12]], 14, 0, 0, 0, { rx: Math.PI / 2, tint: IRON });
    }));
    g.add(make((k) => {
      k.box('concrete', 2.6, 0.24, 1.3, 0, 0.12, 0, { c: 0.04, tint: 0.7 }); k.lathe('metalDark', [[0, -0.8], [0.42, -0.8], [0.45, -0.74], [0.45, 0.74], [0.42, 0.8], [0, 0.8]], 22, 0.1, 0.95, 0, { rz: Math.PI / 2, tint: hex(0x3f5a4c, 1.6) });
      for (const x of [-0.55, 0.1, 0.75]) k.ring('metalDark', 0.46, 0.03, x, 0.95, 0, { ry: Math.PI / 2, n: 24, tint: IRON });
      k.tube('metalDark', [[0.9, 0.95, 0], [1.25, 0.95, 0], [1.32, 0.8, 0], [1.32, 0.1, 0]], 0.13, 12, { tint: RUST }); k.tube('metalDark', [[0.35, 1.35, 0], [0.35, 2.2, 0], [0.35, 2.35, -0.15], [0.35, 2.4, -0.9]], 0.09, 10, { tint: RUST });
      k.lathe('ware', [[0, 0], [0.11, 0], [0.11, 0.03], [0, 0.03]], 18, -0.2, 1.42, 0.24, { rx: 1.1, tint: hex(0xd8d4c0) }); k.lathe('brass', [[0.11, -0.01], [0.13, 0.01], [0.11, 0.04]], 18, -0.2, 1.42, 0.24, { rx: 1.1 });
      for (let i = 0; i < 10; i++) k.lathe('metalDark', [[0.03, 0], [0.03, 0.02], [0, 0.02]], 6, 0.91, 0.95 + Math.sin(i * 0.628) * 0.38, Math.cos(i * 0.628) * 0.38, { rz: -Math.PI / 2, tint: IRON });
    }), wheel);
    return { g, turn: (a, p, done) => { wheel.rotation.z = done ? a * 3 : a; } };
  },
  wheel() {
    const g = new THREE.Group(), w = group(0, 1.12, 0.12, 0, make((k) => { k.ring('metalDark', 0.52, 0.032, 0, 0, 0, { n: 30, tint: RED }); for (let i = 0; i < 4; i++) { k.box('metalDark', 0.05, 1.02, 0.035, 0, 0, 0, { rz: (i / 4) * Math.PI, tint: RED }); } for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; k.tube('timber', [[Math.cos(a) * 0.52, Math.sin(a) * 0.52, 0], [Math.cos(a) * 0.52, Math.sin(a) * 0.52, 0.16]], 0.022, 6); } }));
    g.add(make((k) => { k.box('metalDark', 0.36, 1.3, 0.34, 0, 0.65, -0.16, { c: 0.04, tint: RUST }); k.box('limestone', 0.8, 0.16, 0.8, 0, 0.08, -0.1, { c: 0.03, tint: 0.7 }); k.lathe('metalDark', [[0.05, 0], [0.05, 1.7], [0, 1.72]], 10, 0, 1.2, -0.16, { tint: IRON }); for (let i = 0; i < 16; i++) k.ring('metalDark', 0.05, 0.008, 0, 1.36 + i * 0.09, -0.16, { rx: Math.PI / 2, n: 8, tint: IRON }); }), w);
    return { g, turn: (a) => { w.rotation.z = -a; } };
  },
};

// ---------------------------------------------------------------- water through the weir
const VENTS = [2.8, -1.8, 0.5]; // where each wheel's opening is: under the crest, over the river
/** Streaks of white water, tiling downwards. */
function streaks() {
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d');
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * n, y = Math.random() * n, l = 20 + Math.random() * 110, w = 0.6 + Math.random() * 2.6, a = 0.05 + Math.random() * 0.3;
    for (const o of [0, -n]) { const q = g.createLinearGradient(0, y + o, 0, y + o + l); q.addColorStop(0, 'rgba(235,242,244,0)'); q.addColorStop(0.4, `rgba(235,242,244,${a})`); q.addColorStop(1, 'rgba(235,242,244,0)'); g.fillStyle = q; g.fillRect(x, y + o, w, l); }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function sheet(tex, w, layers) {
  // a strip that leaves the arch flat and falls into the pool
  const p = [], uv = [], nn = [], idx = [], N = 14;
  for (let l = 0; l < layers; l++) for (let i = 0; i <= N; i++) {
    const t = i / N, x = t * (2.1 + l * 0.35), y = (1.15 - l * 0.12) - 1.95 * t * t;
    for (const s of [-1, 1]) { p.push(x, y + (s * s * 0.02), s * w * (0.5 + 0.16 * t)); uv.push((s * 0.5 + 0.5) * 0.8 + l * 0.37, 1 - t * 0.9); nn.push(0.75, 0.66, 0); }
    if (i < N) { const b = (l * (N + 1) + i) * 2; idx.push(b, b + 1, b + 3, b, b + 3, b + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.35, color: 0xdfe8e8 }));
}

export class Weir {
  constructor(world) {
    this.world = world;
    const g = this.group = new THREE.Group(); // still things: their shadows are cached with the town's
    world.fixed.add(g);
    // the way on
    const post = (d, h, ...at) => { for (const [x, z] of at) g.add(group(x, 0, z, 0, piers(d, h))); };
    post(0.55, 3.1, [-22.7, -3.2], [-17.3, -3.2], [8, -18.05], [8, -14.95], [-28.05, 14.3], [-28.05, 17.7]);
    this.gates = [
      [drawbridge(), pole()],
      [pair([8, -17.75], [8, -15.25], ironLeaf, 2.7, 1)],
      [pair([-22.4, -3.2], [-17.6, -3.2], ironLeaf, 2.7, 1)],
      [pair([-28.05, 14.6], [-28.05, 17.4], woodLeaf, 2.7, -1)],
    ].map((parts) => { for (const q of parts) { g.add(q.g); q.open(0); } return { parts, t: 0 }; });
    // what has to be worked
    this.devices = MAP.STAGES.map((s) => (s.devices || [s.device]).map((d) => { const q = DEVICES[d.kind](); q.g.position.set(d.x, d.y, d.z); q.g.rotation.y = d.yaw; world.scene.add(q.g); q.a = 0; q.p = 0; return q; }));
    // three arches in the face of the dam
    const face = MAP.DAM.x1;
    g.add(group(face, 0, 0, Math.PI / 2, make((k) => { for (const z of VENTS) {
      const pts = [[-0.8, -0.35], [0.8, -0.35]], n = 14; for (let i = 0; i <= n; i++) { const a = (Math.PI * i) / n; pts.push([Math.cos(a) * 0.8, 0.75 + Math.sin(a) * 0.6]); }
      k.at(-z, 0, 0, 0, () => {
        k.prism('void', pts, 0.1, 0.12, {});
        for (let i = 0; i < 11; i++) { const f = (t, o) => { const a = Math.PI * t; return [Math.cos(a) * (0.8 + o), 0.75 + Math.sin(a) * (0.6 + o)]; }; k.prism('limestone', [f(i / 11 + 0.004, 0), f(i / 11 + 0.004, 0.32), f((i + 1) / 11 - 0.004, 0.32), f((i + 1) / 11 - 0.004, 0)], 0.04, i === 5 ? 0.3 : 0.2, { tint: vary(mul(STONE, 0.7), 0.2) }); }
        for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.box('limestone', 0.34, 0.36, 0.2, s * 0.97, -0.17 + i * 0.37, 0.1, { c: 0.03, tint: vary(mul(STONE, 0.65), 0.2) });
        k.box('metalDark', 1.7, 0.05, 0.05, 0, 2.05, 0.12, { tint: RUST }); for (const s of [-0.5, 0.5]) k.box('metalDark', 0.06, 1.6, 0.05, s, 2.1, 0.12, { tint: RUST });
      });
    } })));
    this.tex = streaks(); this.tex2 = this.tex.clone();
    this.jets = VENTS.map((z) => {
      const leaf = group(face + 0.16, 1.5, z, Math.PI / 2, make((k) => { for (let i = 0; i < 4; i++) k.box('timber', 1.55, 0.4, 0.09, 0, i * 0.42, 0, { c: 0.02, tint: vary(0.55, 0.2) }); k.box('metalDark', 0.08, 1.7, 0.12, -0.5, 0.65, 0.01, { tint: RUST }); k.box('metalDark', 0.08, 1.7, 0.12, 0.5, 0.65, 0.01, { tint: RUST }); }));
      const water = sheet(this.tex, 1.5, 3); water.position.set(face + 0.08, 0, z); world.scene.add(leaf, water);
      return { z, water, leaf, open: 1 };
    });
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(10, 6.8).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: this.tex2, transparent: true, depthWrite: false, roughness: 0.6, color: 0xc9d4d2, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.tex2.repeat.set(2, 1.4); this.tex2.rotation = Math.PI / 2;
    foam.position.set(face + 5, WATER_Y + 0.03, 0.5); world.scene.add(foam); this.foam = foam;
    // papers
    this.papers = make((k) => { for (const { at: [x, y, z] } of NOTES) { const wall = y > 1.2; k.at(x, y, z, wall ? 0 : R.r(-0.5, 0.5), () => { k.box('ware', 0.24, wall ? 0.32 : 0.006, wall ? 0.006 : 0.32, 0, 0, 0, { c: 0, tint: hex(0xd9cfae, 1.2) }); for (let i = 0; i < 7; i++) k.box('ware', 0.17 - (i % 3) * 0.02, wall ? 0.008 : 0.002, wall ? 0.002 : 0.008, -0.01, wall ? 0.11 - i * 0.035 : 0.005, wall ? -0.005 : -0.11 + i * 0.035, { c: 0, tint: hex(0x4a4436) }); }); if (wall) k.box('timber', 0.14, 2, 0.14, x, 1, z + 0.08, { c: 0.02, tint: 0.7 }); } });
    world.scene.add(this.papers);
    // mud
    const blob = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), a = blob.attributes.position;
    for (let i = 1; i < a.count; i++) { const t = Math.atan2(a.getZ(i), a.getX(i)), q = 0.86 + 0.1 * Math.sin(t * 5) + 0.07 * Math.sin(t * 9 + 1); a.setX(i, a.getX(i) * q); a.setZ(i, a.getZ(i) * q); }
    this.mud = new THREE.InstancedMesh(blob, new THREE.MeshStandardMaterial({ color: 0x1c1710, roughness: 0.18, transparent: true, opacity: 0.93, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 16);
    this.mud.count = 0; this.mud.frustumCulled = false; this.mud.receiveShadow = true; world.scene.add(this.mud);
    this.lobs = []; this.ball = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.22, 1), new THREE.MeshStandardMaterial({ color: 0x241d14, roughness: 0.25 }), 12); this.ball.count = 0; this.ball.frustumCulled = false; world.scene.add(this.ball);
    this.m = new THREE.Matrix4(); this.drain = 0; this.t = 0;
  }

  reset() { for (const q of this.gates) { q.t = 0; for (const p of q.parts) p.open(0); } this.drain = 0; this.lobs.length = 0; for (const j of this.jets) j.open = 1; for (const s of this.devices) for (const d of s) d.p = 0; this.level(); this.world.redraw = true; }
  /** A dredger has thrown: from a to b, landing in STORY.slick.flight seconds. */
  lob(a, b) { this.lobs.push({ a, b, t: 0 }); if (this.lobs.length > 12) this.lobs.shift(); }
  level() {
    const w = this.world.nature.water, d = ease(this.drain);
    w.mesh.position.y = -0.34 * d; this.foam.position.y = WATER_Y + 0.03 - 0.34 * d;
  }

  /** c, slicks: from the snapshot (server/campaign.js). */
  update(dt, c, slicks = []) {
    this.t += dt; const t = this.t;
    const [at, phase, work, , mask, , wheel] = c || [0, 0, 0, 0, 0, 0, 0], over = phase === 3;
    this.gates.forEach((q, i) => {
      const want = (mask >> i) & 1; if (q.t === want) return;
      q.t = want > q.t ? Math.min(1, q.t + dt / (i ? 1.6 : 3)) : 0;
      for (const p of q.parts) p.open(q.t);
      if (q.t === want) this.world.redraw = true;
    });
    this.devices.forEach((s, i) => s.forEach((d, n) => {
      const done = i < at || over || (i === at && n < wheel), on = i === at && phase === 1 && n === wheel;
      const p = done ? 1 : on ? Math.max(0.001, work) : 0;
      if (on || (done && i === 3)) d.a += dt * 3; // the pumps, once going, keep going
      d.turn(d.a, p, done);
    }));
    this.jets.forEach((j, i) => {
      const shut = at === 4 && (over || i < wheel) ? 1 : at === 4 && phase === 1 && i === wheel ? work : 0, want = 1 - shut;
      j.open += (want - j.open) * Math.min(1, dt * 1.5); if (over && j.open < 0.01) j.open = 0;
      j.leaf.position.y = 0.2 + 1.3 * j.open; j.water.scale.set(0.6 + 0.4 * j.open, 1, 0.75 + 0.25 * j.open); j.water.position.y = -0.55 * (1 - j.open); j.water.visible = j.open > 0.03; j.water.material.opacity = Math.min(1, j.open * 1.6);
    });
    this.tex.offset.y = (this.tex.offset.y + dt * 1.15) % 1; this.tex2.offset.y = (this.tex2.offset.y - dt * 0.12 + 1) % 1;
    this.foam.material.opacity = Math.min(1, this.jets.reduce((s, j) => s + j.open, 0) * 0.5); this.foam.visible = this.foam.material.opacity > 0.02;
    const drain = over ? 1 : 0; if (this.drain !== drain) { this.drain = drain ? Math.min(1, this.drain + dt / 6) : 0; this.level(); }

    this.mud.count = Math.min(16, slicks.length);
    for (let i = 0; i < this.mud.count; i++) { const [id, x, y, z, left] = slicks[i], r = STORY.slick.r * Math.min(1, left * 1.5, (STORY.slick.life - left) * 6 + 0.2); this.m.makeRotationY(id * 1.7).scale(new THREE.Vector3(r, 1, r)).setPosition(x, y + 0.03, z); this.mud.setMatrixAt(i, this.m); }
    if (this.mud.count) this.mud.instanceMatrix.needsUpdate = true;
    this.lobs = this.lobs.filter((l) => (l.t += dt / STORY.slick.flight) < 1);
    this.ball.count = this.lobs.length;
    this.lobs.forEach((l, i) => { const k = l.t; this.m.makeRotationX(t * 9).setPosition(l.a[0] + (l.b[0] - l.a[0]) * k, l.a[1] + (l.b[1] - l.a[1]) * k + 9 * k * (1 - k), l.a[2] + (l.b[2] - l.a[2]) * k); this.ball.setMatrixAt(i, this.m); });
    if (this.ball.count) this.ball.instanceMatrix.needsUpdate = true;
  }
}
