// Helpers for procedural geometry: coloured boxes and cylinders merged into single meshes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const col = new THREE.Color();
export function paint(geo, color) {
  const n = geo.attributes.position.count, a = new Float32Array(n * 3);
  col.set(color);
  for (let i = 0; i < n; i++) col.toArray(a, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo.index ? geo.toNonIndexed() : geo;
}
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1);
export function place(geo, x, y, z, rx = 0, ry = 0, rz = 0) {
  return geo.applyMatrix4(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S));
}
/** Box w,h,d centred at x,y,z. */
export const bx = (w, h, d, x, y, z, color, rx, ry, rz) => place(paint(new THREE.BoxGeometry(w, h, d), color), x, y, z, rx, ry, rz);
/** Cylinder along y (rotate with rx/rz). */
export const cyl = (r0, r1, h, x, y, z, color, rx, ry, rz, seg = 10) => place(paint(new THREE.CylinderGeometry(r0, r1, h, seg), color), x, y, z, rx, ry, rz);
export const ball = (r, x, y, z, color, sx = 1, sy = 1, sz = 1) => place(paint(new THREE.SphereGeometry(r, 10, 8).scale(sx, sy, sz), color), x, y, z);
/** A cylinder between two points. */
export function rod(a, b, r, color, r1 = r) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const g = paint(new THREE.CylinderGeometry(r1, r, len, 7), color);
  return g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)));
}
export const merge = (list) => mergeGeometries(list, false);
