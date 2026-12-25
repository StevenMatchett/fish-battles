// Night Tide shop stalls (shown only in that mode): ammunition chest, padded vest on a stand, forge anvil,
// chapel bell rope, and three sorts of gun rack (crate top for the short guns, trestle for the long ones,
// a wall rack for the scoped rifle). None is solid, so each stays small and open.
import * as THREE from 'three';
import { Kit, R, hex, vary } from './town_kit.js';
import { makeGun } from './guns.js';

function ammo(k) {
  k.box('planks', 0.98, 0.09, 0.6, 0, 0.045, 0, { c: 0.01, tint: 0.7 });
  const g = [1.5, 1.55, 1.2];
  k.box('truck', 0.9, 0.36, 0.52, 0, 0.28, 0, { c: 0.015, tint: g }); k.box('void', 0.82, 0.01, 0.44, 0, 0.462, 0, { c: 0 });
  for (const x of [-0.44, 0.44]) k.box('truck', 0.03, 0.06, 0.52, x, 0.48, 0, { c: 0.008, tint: g });
  for (const z of [-0.25, 0.25]) k.box('truck', 0.9, 0.06, 0.03, 0, 0.48, z, { c: 0.008, tint: g });
  k.box('truck', 0.92, 0.05, 0.54, 0, 0.72, -0.35, { rx: -1.25, c: 0.015, tint: vary(g) }); // lid thrown back
  for (const x of [-0.3, 0.3]) { k.box('metalDark', 0.05, 0.38, 0.012, x, 0.28, 0.266, { c: 0.004 }); k.box('metalDark', 0.08, 0.07, 0.03, x, 0.42, 0.275, { c: 0.008 }); }
  k.tube('rope', [[-0.46, 0.34, -0.09], [-0.53, 0.26, 0], [-0.46, 0.34, 0.09]], 0.012, 6); k.tube('rope', [[0.46, 0.34, -0.09], [0.53, 0.26, 0], [0.46, 0.34, 0.09]], 0.012, 6);
  for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) if (R() < 0.85) { const x = -0.36 + i * 0.045, z = -0.15 + j * 0.05; k.lathe('brass', [[0.012, 0.45], [0.012, 0.515], [0.007, 0.525], [0.007, 0.545], [0.002, 0.565], [0, 0.565]], 7, x, 0, z, { tint: vary(1, 0.2) }); }
  for (let i = 0; i < 4; i++) { k.lathe('ware', [[0, 0], [0.035, 0.005], [0.045, 0.045], [0.035, 0.085], [0.016, 0.1], [0.014, 0.12], [0, 0.125]], 10, 0.13 + (i % 2) * 0.11, 0.46, -0.1 + Math.floor(i / 2) * 0.13, { tint: hex(0x3a4030) }); k.box('metalDark', 0.012, 0.06, 0.03, 0.17 + (i % 2) * 0.11, 0.55, -0.1 + Math.floor(i / 2) * 0.13, { rz: 0.2, c: 0.003 }); }
  k.box('metalDark', 0.3, 0.19, 0.14, -0.3, 0.185, 0.4, { c: 0.02, ry: 0.4, tint: [1.4, 1.5, 1.1] }); k.box('metalDark', 0.14, 0.015, 0.02, -0.3, 0.295, 0.4, { c: 0.005, ry: 0.4 });
}

function vest(k) {
  k.lathe('timber', [[0.26, 0], [0.26, 0.03], [0.1, 0.07], [0.045, 0.12], [0.035, 0.4], [0.05, 0.44], [0.032, 0.5], [0.032, 0.95]], 16, 0, 0, 0, { tint: 0.8 });
  // front and back panels, quilted, joined at the sides below open armholes and by straps at the shoulder
  const cloth = hex(0x8a7a56, 1.35), trim = hex(0x4a3b28, 1.4);
  const half = (v) => (v < 0.55 ? 0.225 + 0.02 * Math.cos(v * 5) : v < 0.86 ? 0.225 - 0.055 * Math.sin(((v - 0.55) / 0.31) * Math.PI) : 0.225 - (v - 0.86) * 0.35);
  const top = (t) => 1.5 - 0.02 * Math.abs(t) - 0.13 * Math.max(0, 1 - Math.abs(t) * 2.3); // scooped neck
  for (const s of [-1, 1]) for (const [inn, key, tint] of [[0, 'canvas', cloth], [0.03, 'canvas', trim]]) k.grid(key, 28, 22, (u, v) => {
    const t = u * 2 - 1, x = t * half(v), bulge = Math.pow(Math.max(0, 1 - t * t), 0.45), y = 0.88 + (top(t) - 0.88) * v;
    const lines = inn ? 0 : 0.007 * Math.pow(Math.abs(Math.sin(t * 9.4)), 0.4);
    return [x, y, s * ((0.05 + 0.115 * bulge * (0.92 + 0.12 * Math.sin(v * 3)) + lines) * (v > 0.8 ? 1 - (v - 0.8) * 1.5 : 1) - inn)];
  }, { tint, flipped: (s < 0) !== !!inn });
  for (const s of [-1, 1]) {
    k.tube('canvas', [[s * 0.15, 1.45, 0.1], [s * 0.15, 1.51, 0.06], [s * 0.15, 1.53, 0], [s * 0.15, 1.51, -0.06], [s * 0.15, 1.45, -0.1]], 0.03, 7, { tint: trim });
    for (const y of [0.96, 1.1]) { k.box('canvas', 0.03, 0.04, 0.13, s * 0.235, y, 0, { c: 0.01, tint: trim }); k.box('brass', 0.012, 0.05, 0.05, s * 0.252, y, 0.02, { c: 0.004, tint: 0.7 }); }
    k.box('canvas', 0.13, 0.14, 0.05, s * 0.1, 1.0, 0.178, { c: 0.02, tint: hex(0x7a6a48, 1.35) }); k.box('canvas', 0.14, 0.05, 0.056, s * 0.1, 1.065, 0.181, { c: 0.018, tint: hex(0x6a5b3e, 1.35) });
    k.tube('timber', [[0, 1.42, 0], [s * 0.13, 1.44, 0], [s * 0.21, 1.4, 0]], 0.018, 6, { tint: 0.8 });
  }
  k.lathe('timber', [[0, 0], [0.05, 0.01], [0.06, 0.06], [0.03, 0.1], [0, 0.11]], 12, 0, 1.52, 0);
}

function forge(k) {
  // oak round, hooped, with a plain anvil and the tools leaning on it
  k.lathe('timber', [[0.31, 0], [0.3, 0.03], [0.275, 0.3], [0.285, 0.52], [0.275, 0.54], [0, 0.54]], 20, 0, 0, 0, { tint: 0.85 });
  for (const y of [0.12, 0.44]) k.lathe('metalDark', [[0.285, y - 0.02], [0.3, y - 0.018], [0.3, y + 0.018], [0.285, y + 0.02]], 24, 0, 0, 0);
  const steel = [1.7, 1.75, 1.85];
  k.box('metalDark', 0.36, 0.07, 0.24, 0, 0.575, 0, { c: 0.02, tint: 1.2 }); k.box('metalDark', 0.24, 0.05, 0.17, 0, 0.63, 0, { c: 0.02, tint: 1.2 }); k.box('metalDark', 0.2, 0.09, 0.11, 0, 0.69, 0, { c: 0.02, tint: 1.2 });
  k.box('metalDark', 0.46, 0.11, 0.14, -0.03, 0.785, 0, { c: 0.014, tint: 1.3 }); k.box('metalDark', 0.44, 0.012, 0.128, -0.03, 0.842, 0, { c: 0.004, tint: steel });
  k.lathe('metalDark', [[0.062, 0], [0.056, 0.1], [0.034, 0.21], [0.008, 0.29], [0, 0.292]], 14, 0.19, 0.79, 0, { rz: -Math.PI / 2 + 0.06, tint: 1.4 });
  k.tube('timber', [[-0.18, 0.872, 0.09], [0.16, 0.868, -0.02]], 0.013, 6); k.box('metalDark', 0.05, 0.05, 0.13, -0.18, 0.876, 0.09, { ry: 0.3, c: 0.01, tint: 1.3 });
  for (const s of [-1, 1]) k.tube('metalDark', [[0.34 + s * 0.03, 0.02, 0.12], [0.25 + s * 0.014, 0.4, 0.13], [0.2 - s * 0.02, 0.62, 0.14]], 0.009, 5);
  // pail of coals; the hot iron is what you see from across the street
  k.lathe('metalDark', [[0.11, 0], [0.145, 0.24], [0.155, 0.245], [0.15, 0.25], [0.135, 0.2]], 18, -0.42, 0, 0.16); for (let i = 0; i < 26; i++) { const a = R() * 6.28, r = R() * 0.1; k.box(R() < 0.45 ? 'ember' : 'void', 0.05, 0.04, 0.045, -0.42 + Math.cos(a) * r, 0.2 + R() * 0.03, 0.16 + Math.sin(a) * r, { c: 0.008, jag: 0.01, rx: R() * 3, ry: R() * 3 }); }
}

function bell(k) {
  const pts = Array.from({ length: 26 }, (_, i) => [0.012 * Math.sin(i * 0.5), 0.62 + (i / 25) * 4.38, 0.01 * Math.cos(i * 0.4)]);
  k.tube('rope', pts, 0.016, 7, { tint: 0.95 });
  // the woollen grip, with its tail looped back
  k.tube('canvas', Array.from({ length: 14 }, (_, i) => [0, 0.95 + i * 0.042, 0]), (v) => 0.036 + 0.004 * Math.sin(v * 80), 10, { tint: hex(0x8f3a2c, 1.5) });
  for (let i = 0; i < 5; i++) k.lathe('canvas', [[0.036, 0], [0.041, 0.018], [0.036, 0.036]], 10, 0, 1.0 + i * 0.11, 0, { tint: hex(0xd8cdb0, 1.3) });
  k.tube('rope', [[0, 0.64, 0], [0.03, 0.52, 0.01], [0.07, 0.6, 0.02], [0.05, 0.78, 0.02], [0, 0.88, 0.02]], 0.016, 7); k.tube('rope', [[0.01, 0.86, 0.035], [-0.03, 0.83, 0.02], [0, 0.83, -0.03], [0.04, 0.85, 0]], 0.014, 6);
  k.lathe('timber', [[0.2, 0], [0.2, 0.025], [0.17, 0.03], [0, 0.03]], 18, 0, 0, 0, { tint: 0.7 });
}

/** Gun rests. Returns the gun's height. */
function crateTop(k) {
  for (let s = 0; s < 4; s++) k.at(0, 0.32, 0, (s * Math.PI) / 2, () => { const L = s % 2 ? 0.44 : 1.0, D = s % 2 ? 0.5 : 0.22; for (let i = 0; i < 4; i++) k.box('planks', L, 0.148, 0.022, 0, -0.23 + i * 0.154, -D, { c: 0.005, jag: 0.002, tint: vary(0.95, 0.2) }); for (const e of [-1, 1]) k.box('planks', 0.08, 0.62, 0.02, e * (L / 2 - 0.04), 0, -D - 0.018, { c: 0.006, tint: vary(0.8) }); });
  for (let i = 0; i < 3; i++) k.box('planks', 1.02, 0.02, 0.145, 0, 0.64, (i - 1) * 0.15, { c: 0.005, tint: vary(0.9, 0.2) });
  k.grid('canvas', 18, 8, (u, v) => { const x = (u - 0.5) * 0.98, z = (v - 0.5) * 0.74, o = Math.max(0, Math.abs(z) - 0.235); return [x + 0.02 * Math.sin(z * 9), 0.668 + 0.007 * Math.sin(x * 19 + z * 7) - o * 1.6, Math.sign(z) * (Math.min(Math.abs(z), 0.235) + o * 0.2 + (o ? 0.018 + 0.012 * Math.sin(x * 24) : 0))]; }, { flipped: true, tint: hex(0x74694c, 1.45) });
  return 0.735;
}
function trestle(k) {
  for (const x of [-0.46, 0.46]) { for (const s of [-1, 1]) k.box('timber', 0.055, 0.8, 0.055, x, 0.37, s * 0.13, { rx: s * -0.24, c: 0.01, tint: vary(0.95) }); k.box('timber', 0.06, 0.055, 0.34, x, 0.2, 0, { c: 0.01, tint: 0.85 }); for (const s of [-1, 1]) k.box('timber', 0.06, 0.1, 0.05, x, 0.8, s * 0.06, { rx: s * 0.25, c: 0.012, tint: vary(0.95) }); k.box('timber', 0.06, 0.06, 0.14, x, 0.745, 0, { c: 0.012 }); }
  k.box('timber', 1.06, 0.05, 0.05, 0, 0.42, 0, { c: 0.01, tint: 0.85 });
  for (let i = 0; i < 3; i++) k.box('truck', 0.2, 0.13, 0.12, -0.24 + i * 0.23, 0.065, 0.02, { ry: R.r(-0.2, 0.2), c: 0.012, tint: [1.5, 1.55, 1.2] });
  return 0.86;
}
function wallRack(k) {
  for (const x of [-0.42, 0.42]) { k.box('timber', 0.09, 1.5, 0.05, x, 0.75, -0.16, { c: 0.012, tint: vary(0.95) }); k.box('timber', 0.06, 0.05, 0.3, x, 1.02, -0.02, { c: 0.012 }); k.box('timber', 0.06, 0.1, 0.045, x, 1.08, 0.12, { c: 0.012 }); k.box('timber', 0.09, 0.06, 0.4, x, 0.03, 0, { c: 0.012 }); }
  for (const y of [0.35, 1.3]) k.box('timber', 1.1, 0.12, 0.03, 0, y, -0.125, { c: 0.01, tint: vary(0.85) });
  for (let i = 0; i < 5; i++) k.lathe('brass', [[0.009, 0], [0.009, 0.06], [0.005, 0.07], [0.005, 0.09], [0, 0.105]], 8, -0.1 + i * 0.05, 1.36, -0.125, { tint: vary(1, 0.2) });
  k.box('timber', 0.3, 0.02, 0.06, 0, 1.355, -0.12, { c: 0.005 });
  return 1.1;
}

// ---------------------------------------------------------------- the marker that floats above
const line = (x, p) => { x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); };
const MARK = {
  ammo(x) { for (const q of [44, 64, 84]) { x.beginPath(); x.moveTo(q - 7, 88); x.lineTo(q - 7, 56); x.quadraticCurveTo(q - 6, 42, q, 36); x.quadraticCurveTo(q + 6, 42, q + 7, 56); x.lineTo(q + 7, 88); x.closePath(); x.fill(); } },
  vest(x) { line(x, [[44, 38], [54, 38], [64, 52], [74, 38], [84, 38], [90, 54], [84, 62], [84, 92], [44, 92], [44, 62], [38, 54]]); x.closePath(); x.fill(); },
  forge(x) { line(x, [[32, 48], [44, 44], [92, 44], [92, 56], [78, 62], [72, 74], [84, 86], [44, 86], [56, 74], [52, 60], [40, 56]]); x.closePath(); x.fill(); },
  bell(x) { x.beginPath(); x.moveTo(36, 84); x.quadraticCurveTo(48, 76, 48, 58); x.quadraticCurveTo(50, 38, 64, 36); x.quadraticCurveTo(78, 38, 80, 58); x.quadraticCurveTo(80, 76, 92, 84); x.closePath(); x.fill(); x.beginPath(); x.arc(64, 91, 6, 0, 7); x.fill(); },
  gun(x) { line(x, [[28, 58], [86, 54], [86, 50], [102, 50], [102, 57], [82, 63], [64, 65], [62, 78], [54, 78], [54, 66], [46, 67], [30, 80]]); x.closePath(); x.fill(); },
};
const marks = {};
function mark(key) {
  const id = MARK[key] ? key : 'gun';
  return (marks[id] ||= (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = 'rgba(18,20,18,.72)'; x.beginPath(); x.arc(64, 64, 56, 0, 7); x.fill();
    x.strokeStyle = 'rgba(214,186,120,.9)'; x.lineWidth = 3; x.stroke();
    x.fillStyle = '#d9c08a'; MARK[id](x);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.SpriteMaterial({ map: t, fog: false, transparent: true, depthWrite: false });
  })());
}

/** A hand lantern left burning, so a stall can be found in an unlit room. */
function lantern(k, x, y, z) {
  k.lathe('metalDark', [[0.055, 0], [0.06, 0.03], [0.045, 0.045], [0, 0.045]], 12, x, y, z, { tint: 1.2 }); k.lathe('flame', [[0.034, 0.05], [0.042, 0.09], [0.036, 0.14], [0.02, 0.155]], 12, x, y, z);
  k.lathe('metalDark', [[0.045, 0.152], [0.035, 0.175], [0.018, 0.19], [0, 0.2]], 12, x, y, z, { tint: 1.2 });
  for (const e of [-1, 1]) k.tube('metalDark', [[x + e * 0.052, y + 0.03, z], [x + e * 0.056, y + 0.1, z], [x + e * 0.04, y + 0.165, z]], 0.004, 4);
  k.tube('metalDark', [[x - 0.045, y + 0.16, z], [x - 0.03, y + 0.24, z], [x + 0.03, y + 0.24, z], [x + 0.045, y + 0.16, z]], 0.003, 4);
}
const LIGHT = { ammo: [0.62, 0, 0.1], vest: [0.4, 0, 0.12], forge: [0.42, 0, 0.3], wasp: [0.64, 0, 0.1], knocker: [0.64, 0, 0.1], warden: [0, 0, 0.32], anvil: [0, 0, 0.32], heron: [0.12, 1.365, -0.12] };

const BUILD = { ammo, vest, forge, bell, wasp: crateTop, knocker: crateTop, warden: trestle, anvil: trestle, heron: wallRack };
const cache = {};
/** The last child is always the floating marker (world.js bobs it). */
export function makeStall(s) {
  const g = new THREE.Group();
  g.position.set(s.x, s.y, s.z);
  g.rotation.y = s.yaw || 0;
  const { parts, top } = (cache[s.key] ||= (() => { const k = new Kit(); k.single = true; const y = BUILD[s.key](k); if (LIGHT[s.key]) lantern(k, ...LIGHT[s.key]); return { parts: k.finish(null), top: y }; })());
  g.add(parts.clone());
  if (top) {
    const gun = makeGun(s.key);
    gun.rotation.set(0, Math.PI / 2, 0);
    gun.position.set(0.12, top, 0);
    g.add(gun);
  }
  const sp = new THREE.Sprite(mark(s.key));
  sp.scale.setScalar(0.36);
  sp.position.y = 2;
  g.add(sp);
  return g;
}
