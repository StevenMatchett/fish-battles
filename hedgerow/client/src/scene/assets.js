// Everything fetched from public/: textures and GLB models, with one promise for "all loaded".
// Call these at module load; main.js awaits ready() before building the scene, so by the time any
// constructor runs, model(name) is there.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const base = import.meta.env.BASE_URL;
const jobs = [];
const models = new Map();
const texLoader = new THREE.TextureLoader();

/** Start loading public/models/<name>.glb. */
export function preload(name) {
  if (models.has(name)) return;
  models.set(name, null);
  jobs.push(new GLTFLoader().loadAsync(`${base}models/${name}.glb`).then((g) => models.set(name, g)));
}
/** The loaded gltf ({ scene, animations }). Clone before use (SkeletonUtils.clone for skinned meshes). */
export const model = (name) => models.get(name);

/** public/tex/<file>, repeating. Safe to use at once; it fills in when it arrives. */
export function texture(file, { srgb = false, repeat = true } = {}) {
  let done;
  jobs.push(new Promise((r) => { done = r; }));
  const t = texLoader.load(`${base}tex/${file}`, done, undefined, () => { console.error(`texture ${file} failed to load`); done(); });
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
export const ready = () => Promise.all(jobs);
