// What the Drowned of Haut-Merle carry, hung on the skeletons of drowned.js: a lamp, a dredger's bucket and shovel, an
// eel basket with something in it, and the lock keeper's oilskins. Each is one vertex-coloured mesh, shared by all of its kind.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (...a) => new THREE.Vector3(...a);
const C = new THREE.Color(), M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion();
/** One coloured piece: geometry, colour, place, turn. */
function bit(geo, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv'); C.set(col);
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const k = 0.78 + 0.34 * Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1); c[i * 3] = C.r * k; c[i * 3 + 1] = C.g * k; c[i * 3 + 2] = C.b * k; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g.applyMatrix4(M.compose(V(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), V(sx, sy, sz)));
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (a, b, h, n = 12, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open), ring = (r, t, n = 18) => new THREE.TorusGeometry(r, t, 6, n), ball = (r) => new THREE.IcosahedronGeometry(r, 1);
const IRON = 0x2b2a27, RUST = 0x5a3521, WOOD = 0x4d3b28, WICKER = 0x6b5434, OIL = 0x1d211c, MUD = 0x2a2016;

/** A cloth skirt or cape: rows of [y, radius x, radius z], ragged at the hem, open at the front by `gap`. */
function cloth(rows, col, gap = 0.5) {
  const n = 22, p = [], idx = [];
  rows.forEach(([y, rx, rz], j) => { for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + gap / 2 + ((Math.PI * 2 - gap) * i) / n, f = 1 + 0.07 * Math.sin(a * 9 + j), hem = j === rows.length - 1 ? 0.07 * Math.sin(i * 2.7) + 0.05 * Math.sin(i * 5.1) : 0; p.push(Math.cos(a) * rx * f, y + hem, Math.sin(a) * rz * f); } });
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) { const b = j * (n + 1) + i, t = b + n + 1; idx.push(b, t, b + 1, b + 1, t, t + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((p.length / 3) * 2), 2));
  return bit(g, col);
}

const lantern = () => [
  bit(ring(0.05, 0.008), IRON, 0, -0.05), bit(cyl(0.03, 0.09, 0.06), IRON, 0, -0.13), bit(cyl(0.095, 0.095, 0.02), IRON, 0, -0.17), bit(cyl(0.1, 0.11, 0.05), IRON, 0, -0.44),
  ...[0, 1, 2, 3].map((i) => bit(cyl(0.007, 0.007, 0.25, 5), IRON, Math.cos(i * 1.571) * 0.088, -0.3, Math.sin(i * 1.571) * 0.088)),
];
/** Per prop: the bone it hangs on, where, whether it keeps upright, and its pieces. */
const PROPS = {
  lamp: { bone: 'handR', at: [0, -0.1, -0.05], hang: true, make: lantern },
  yoke: { bone: 'chest', at: [0, 0, 0], make: () => [cloth([[0.3, 0.13, 0.13], [0.16, 0.27, 0.2], [-0.1, 0.33, 0.25], [-0.36, 0.36, 0.29]], 0x2c3631, 0.9), bit(cyl(0.02, 0.02, 1.1, 6), WOOD, 0.05, 0.1, 0.25, 0, 0, 0.5)] },
  bucket: { bone: 'chest', at: [0, 0, 0], make: () => [
    bit(cyl(0.3, 0.22, 0.52, 16, true), RUST, 0, 0.1, 0.42), bit(cyl(0.22, 0.22, 0.03, 16), RUST, 0, -0.15, 0.42), bit(ring(0.3, 0.02, 24), IRON, 0, 0.36, 0.42, 1.571), bit(ring(0.27, 0.016, 24), IRON, 0, 0.05, 0.42, 1.571),
    bit(ball(0.28), MUD, 0, 0.3, 0.42, 0, 0, 0, 1, 0.45, 1), bit(ball(0.13), MUD, 0.12, 0.4, 0.36, 0, 0, 0, 1, 0.6, 1), bit(box(0.06, 0.6, 0.02), 0x3b2a1b, 0.17, 0.12, -0.17, 0.1), bit(box(0.06, 0.6, 0.02), 0x3b2a1b, -0.17, 0.12, -0.17, 0.1),
  ] },
  shovel: { bone: 'handR', at: [0, -0.08, -0.05], hang: true, make: () => [bit(cyl(0.018, 0.02, 1.5, 7), WOOD, 0, -0.1, 0, 0.35), bit(box(0.27, 0.34, 0.025), IRON, 0, -0.98, -0.32, 0.35), bit(ball(0.13), MUD, 0, -0.95, -0.36, 0, 0, 0, 1, 1, 0.4)] },
  creel: { bone: 'chest', at: [0, 0, 0], make: () => {
    const out = []; for (let j = 0; j < 10; j++) { const t = j / 9, r = 0.24 + 0.15 * Math.sin(t * Math.PI * 0.85); out.push(bit(ring(r, 0.027, 20), j % 2 ? WICKER : 0x54411f, 0, -0.34 + j * 0.085, 0.4, 1.571, 0, 0, 1, 0.8, 1)); }
    out.push(bit(cyl(0.3, 0.2, 0.78, 14), 0x231a10, 0, 0.02, 0.4, 0, 0, 0, 1, 1, 0.8), bit(cyl(0.2, 0.27, 0.06, 16), WICKER, 0.05, 0.5, 0.45, 0.35, 0, 0.2));
    for (const s of [-1, 1]) out.push(bit(ring(0.24, 0.022, 14), 0x3b2a1b, s * 0.17, 0.08, 0.06, 0, 1.571));
    return out;
  } },
  coat: { bone: 'hips', at: [0, 0, 0], make: () => [cloth([[0.28, 0.21, 0.17], [0.05, 0.25, 0.2], [-0.35, 0.34, 0.3], [-0.72, 0.44, 0.42]], OIL, 0.75), bit(ring(0.225, 0.02, 20), 0x4a3320, 0, 0.14, 0, 1.571, 0, 0, 1, 0.85, 1), ...[0, 1, 2, 3, 4].map((i) => bit(box(0.02, 0.17, 0.008), RUST, 0.2 + (i - 2) * 0.022, -0.02, -0.12 - Math.abs(i - 2) * 0.006, 0, 0, (i - 2) * 0.16)), bit(ring(0.05, 0.007, 12), IRON, 0.2, 0.09, -0.14)] },
  hood: { bone: 'head', at: [0, 0, 0], make: () => [bit(new THREE.SphereGeometry(0.175, 16, 10, 0, 6.283, 0, 1.55), OIL, 0, 0.09, 0.0, -0.1, 0, 0, 1, 1.05, 1.1), bit(cyl(0.3, 0.31, 0.02, 20), OIL, 0, 0.1, 0.03, -0.16, 0, 0, 1, 1, 1.15)] },
  wheel: { bone: 'chest', at: [0, 0, 0], make: () => [bit(ring(0.44, 0.03, 26), RUST, 0, 0.08, 0.3), ...[0, 1, 2].map((i) => bit(box(0.84, 0.05, 0.03), RUST, 0, 0.08, 0.3, 0, 0, i * 1.047)), bit(cyl(0.07, 0.07, 0.1), IRON, 0, 0.08, 0.3, 1.571), cloth([[0.28, 0.14, 0.14], [0.14, 0.28, 0.2], [-0.12, 0.31, 0.23], [-0.4, 0.3, 0.23]], OIL, 0.8)] },
};
export const LOOKS = { // base skeleton, tints, what they carry
  lamplighter: { base: 'wader', tints: [0x9db5ae], carry: ['lamp', 'yoke'], light: 1 },
  dredger: { base: 'barge', tints: [0x8f7350, 0x7d6746], carry: ['bucket', 'shovel'] },
  creel: { base: 'wader', tints: [0xb9a27a, 0xa99b86], carry: ['creel'] },
  elver: { base: 'eel', tints: [0x9fc4b4, 0x8fae9e], carry: [] },
  keeper: { base: 'wader', tints: [0x8ea3a8], carry: ['lamp', 'coat', 'hood', 'wheel'], light: 1.4 },
};

const geos = {}, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide });
const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 1, 0.82).multiplyScalar(6) }), flameGeo = new THREE.SphereGeometry(0.055, 10, 8).scale(1, 1.5, 1);
let glowMat = null, ringMat = null; const ringGeo = new THREE.RingGeometry(0.985, 1, 72).rotateX(-Math.PI / 2);
function glow() {
  if (glowMat) return;
  const n = 64, d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const r = Math.hypot(x - 31.5, y - 31.5) / 32, v = Math.max(0, 1 - r) ** 2.2, i = (y * n + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255 * Math.min(1, v); d[i + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  glowMat = new THREE.SpriteMaterial({ map: t, color: new THREE.Color(0.3, 0.95, 0.72).multiplyScalar(0.5), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false });
  ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.16, 0.55, 0.42), blending: THREE.AdditiveBlending, transparent: true, opacity: 0.4, depthWrite: false });
}

/** Hang the props of `kind` on a rig. Returns the things that must stay upright: [object, bone]. */
export function dress(rig, kind, aura = 0) {
  const look = LOOKS[kind], up = [];
  for (const name of look.carry) {
    const p = PROPS[name], m = new THREE.Mesh(geos[name] ||= mergeGeometries(p.make()), mat);
    m.position.set(...p.at); m.castShadow = true; m.receiveShadow = true; rig.b[p.bone].add(m);
    if (p.hang) up.push([m, p.bone]);
    if (name === 'lamp') {
      glow();
      const f = new THREE.Mesh(flameGeo, flameMat), s = new THREE.Sprite(glowMat); f.position.y = s.position.y = -0.3; s.scale.setScalar(1.9 * look.light); m.add(f, s); rig.lights = [f, s];
      if (aura) { const r = new THREE.Mesh(ringGeo, ringMat); r.scale.setScalar(aura); r.position.y = 0.06; rig.root.add(r); rig.lights.push(r); }
    }
  }
  return up;
}
