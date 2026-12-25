// The guns: original designs modelled in hedgerow/art/weapons. Origin = the trigger hand, barrel towards -z.
// sight = height of the aiming line, muzzle = z of the barrel tip, fore = where the other hand goes.
import * as THREE from 'three';
import { preload, model } from './assets.js';

const DEFS = {
  warden: { sight: 0.106, muzzle: -0.78, muzzleY: 0.05, fore: [0, 0.0, -0.36], port: [0.02, 0.078, -0.12] },
  wasp: { sight: 0.1, muzzle: -0.46, muzzleY: 0.045, fore: [0, -0.05, -0.2], port: [0.022, 0.058, -0.115] },
  anvil: { sight: 0.15, muzzle: -0.88, muzzleY: 0.055, fore: [0, -0.02, -0.34], port: [0.034, 0.045, -0.12] },
  knocker: { sight: 0.098, muzzle: -0.68, muzzleY: 0.052, fore: [0, -0.005, -0.33], port: [0.024, 0.055, -0.03] },
  heron: { sight: 0.13, muzzle: -0.92, muzzleY: 0.052, fore: [0, -0.005, -0.36], port: [0.02, 0.068, -0.08], scope: true },
  pip: { sight: 0.078, muzzle: -0.2, muzzleY: 0.047, fore: [0, -0.05, 0], port: [0.014, 0.066, -0.058] },
};
export const GUN_KEYS = Object.keys(DEFS);
const HAVE = ['warden'];
for (const k of HAVE) { preload(`gun_${k}`); preload(`gun_${k}_lod`); }

const info = (key) => { const d = DEFS[key]; return { sight: d.sight, muzzle: d.muzzle, muzzleY: d.muzzleY, fore: d.fore, port: d.port, scope: !!d.scope }; };
/** The packed ORM texture carries occlusion in red; glTF export leaves it unlinked. */
function finish(m) {
  if (!m.metalnessMap || m.aoMap) return;
  m.aoMap = m.metalnessMap;
  for (const t of [m.map, m.normalMap, m.metalnessMap]) t.anisotropy = 8;
}
const lens = new THREE.MeshStandardMaterial({ color: 0x0a1020, roughness: 0.04, metalness: 0.9, emissive: 0x0b0716, side: THREE.DoubleSide });

const lods = {};
/** The gun as other people see it: one ~2k-triangle mesh. Geometry and material are shared, so clone freely. */
export function makeGun(key) {
  if (!HAVE.includes(key)) key = 'warden';
  if (!lods[key]) { model(`gun_${key}_lod`).scene.traverse((o) => { if (o.isMesh) lods[key] = o; }); finish(lods[key].material); }
  const mesh = new THREE.Mesh(lods[key].geometry, lods[key].material);
  mesh.userData = info(key);
  return mesh;
}

/** The first-person gun. Moving parts are children named bolt, slide, mag, pump, trigger, hammer, cover (where a gun has them),
 *  each with its resting position in userData.home; userData.parts maps names to nodes. */
export function makeGunFP(key) {
  if (!HAVE.includes(key)) key = 'warden';
  const g = model(`gun_${key}`).scene.clone(true), parts = {};
  g.traverse((o) => {
    if (o !== g && o.name) { parts[o.name] = o; o.userData.home = o.position.clone(); }
    if (!o.isMesh) return;
    if (o.name === 'lens') o.material = lens; else finish(o.material);
    o.castShadow = o.receiveShadow = true;
  });
  g.userData = { ...info(key), parts };
  return g;
}
