// The guns: original designs, boxes and tubes. Origin = the trigger hand, barrel towards -z.
// sight = height of the aiming line, muzzle = z of the barrel tip, fore = where the other hand goes.
import * as THREE from 'three';
import { bx, cyl, merge } from './build.js';

const WOOD = 0x6e5238, WOOD2 = 0x54402d, STEEL = 0x3b4046, DARK = 0x24272b, BRASS = 0xb58a3c, OLIVE = 0x5a6048;
const tube = (r, len, y, z, c, r1 = r) => cyl(r, r1, len, 0, y, z, c, Math.PI / 2);

/** Ring rear sight and a post up front; leaves a clear line at height y. */
const irons = (y, rear, front) => [
  bx(0.004, 0.022, 0.01, -0.011, y, rear, DARK), bx(0.004, 0.022, 0.01, 0.011, y, rear, DARK), bx(0.026, 0.024, 0.01, 0, y - 0.023, rear, DARK),
  bx(0.004, 0.056, 0.008, 0, y - 0.0285, front, DARK), bx(0.016, 0.02, 0.012, 0, y - 0.05, front, DARK),
];
const DEFS = {
  warden: { sight: 0.106, muzzle: -0.78, fore: [0, 0.0, -0.36], parts: () => [
    bx(0.045, 0.075, 0.42, 0, 0.035, 0.03, WOOD), bx(0.042, 0.11, 0.24, 0, -0.015, 0.31, WOOD, -0.13), bx(0.044, 0.12, 0.02, 0, -0.03, 0.43, DARK, -0.13),
    bx(0.05, 0.05, 0.36, 0, 0.022, -0.32, WOOD), bx(0.04, 0.035, 0.24, 0, 0.068, -0.02, STEEL), tube(0.011, 0.44, 0.05, -0.56, STEEL),
    bx(0.03, 0.06, 0.09, 0, -0.03, -0.1, STEEL), bx(0.05, 0.012, 0.02, 0.03, 0.065, 0.04, STEEL), bx(0.012, 0.03, 0.06, 0, -0.012, 0, DARK), tube(0.015, 0.05, 0.05, -0.75, DARK), ...irons(0.106, 0.08, -0.72)] },
  wasp: { sight: 0.1, muzzle: -0.46, fore: [0, -0.05, -0.2], parts: () => [
    tube(0.026, 0.42, 0.045, -0.08, STEEL), tube(0.012, 0.16, 0.045, -0.36, DARK), tube(0.019, 0.05, 0.045, -0.42, STEEL),
    bx(0.034, 0.1, 0.045, 0, -0.045, 0.02, WOOD2, 0.25), bx(0.026, 0.2, 0.036, 0, -0.1, -0.2, DARK, 0.06), bx(0.045, 0.03, 0.1, 0, 0.01, -0.19, STEEL),
    bx(0.012, 0.012, 0.26, 0.018, 0.045, 0.24, STEEL), bx(0.012, 0.012, 0.26, -0.018, 0.045, 0.24, STEEL), bx(0.05, 0.11, 0.014, 0, 0.0, 0.37, STEEL), bx(0.03, 0.01, 0.02, 0.03, 0.055, -0.04, BRASS), ...irons(0.1, 0.08, -0.4)] },
  anvil: { sight: 0.15, muzzle: -0.88, fore: [0, -0.02, -0.34], parts: () => [
    bx(0.07, 0.09, 0.36, 0, 0.045, -0.02, OLIVE), bx(0.05, 0.12, 0.26, 0, 0.0, 0.29, WOOD2, -0.08), bx(0.036, 0.11, 0.045, 0, -0.05, 0.05, WOOD2, 0.25),
    tube(0.024, 0.42, 0.055, -0.4, STEEL), tube(0.013, 0.3, 0.055, -0.72, DARK), cyl(0.026, 0.014, 0.07, 0, 0.055, -0.86, DARK, Math.PI / 2),
    cyl(0.075, 0.075, 0.07, 0, -0.045, -0.1, DARK, 0, 0, Math.PI / 2, 14), bx(0.05, 0.03, 0.16, 0, 0.005, -0.32, WOOD), bx(0.01, 0.22, 0.012, 0.05, -0.06, -0.66, STEEL, 0.3, 0, 0.35), bx(0.01, 0.22, 0.012, -0.05, -0.06, -0.66, STEEL, 0.3, 0, -0.35), bx(0.012, 0.035, 0.12, 0, 0.105, -0.26, STEEL), ...irons(0.15, 0.06, -0.6)] },
  knocker: { sight: 0.098, muzzle: -0.68, fore: [0, -0.005, -0.33], parts: () => [
    bx(0.046, 0.075, 0.24, 0, 0.03, 0.02, STEEL), bx(0.042, 0.11, 0.27, 0, -0.02, 0.27, WOOD, -0.16), tube(0.017, 0.58, 0.052, -0.38, STEEL), tube(0.015, 0.42, 0.016, -0.3, DARK),
    bx(0.052, 0.045, 0.17, 0, 0.014, -0.33, WOOD2), bx(0.052, 0.006, 0.17, 0, 0.0, -0.33, DARK), bx(0.012, 0.03, 0.06, 0, -0.018, 0.01, DARK), bx(0.05, 0.028, 0.05, 0.005, 0.035, -0.02, BRASS), ...irons(0.098, 0.08, -0.64)] },
  heron: { sight: 0.13, muzzle: -0.92, fore: [0, -0.005, -0.36], scope: true, parts: () => [
    bx(0.044, 0.07, 0.5, 0, 0.025, -0.05, WOOD2), bx(0.042, 0.12, 0.27, 0, -0.015, 0.32, WOOD2, -0.12), bx(0.04, 0.05, 0.3, 0, 0.012, -0.42, WOOD2), tube(0.012, 0.6, 0.052, -0.6, STEEL),
    bx(0.036, 0.034, 0.22, 0, 0.07, 0, STEEL), cyl(0.008, 0.008, 0.08, 0.05, 0.06, 0.08, STEEL, 0, 0, 1.1), ball0(0.09, 0.045, 0.08), tube(0.017, 0.3, 0.13, -0.02, DARK), cyl(0.026, 0.018, 0.07, 0, 0.13, -0.19, DARK, -Math.PI / 2), cyl(0.018, 0.024, 0.06, 0, 0.13, 0.14, DARK, -Math.PI / 2),
    bx(0.018, 0.05, 0.03, 0, 0.095, -0.08, STEEL), bx(0.018, 0.05, 0.03, 0, 0.095, 0.05, STEEL), cyl(0.01, 0.01, 0.025, 0, 0.152, -0.02, BRASS)] },
  pip: { sight: 0.078, muzzle: -0.2, fore: [0.0, -0.05, 0.0], parts: () => [
    bx(0.028, 0.034, 0.2, 0, 0.045, -0.08, STEEL), tube(0.009, 0.05, 0.047, -0.18, DARK), bx(0.026, 0.11, 0.042, 0, -0.03, 0.015, WOOD2, 0.22), bx(0.01, 0.022, 0.05, 0, 0.012, -0.04, DARK), bx(0.02, 0.02, 0.02, 0, 0.055, 0.03, DARK), ...irons(0.078, 0.012, -0.17)] },
};
function ball0(x, y, z) { return cyl(0.013, 0.013, 0.02, x, y, z, STEEL, 0, 0, 1.1); }

const geos = {};
const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
export function makeGun(key) {
  const d = DEFS[key];
  const mesh = new THREE.Mesh(geos[key] ||= merge(d.parts()), mat);
  mesh.userData = { sight: d.sight, muzzle: d.muzzle, fore: d.fore, scope: !!d.scope, muzzleY: 0.05 };
  return mesh;
}
