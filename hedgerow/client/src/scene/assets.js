// Everything fetched from public/: textures and GLB models, with one promise for "all loaded".
// Call these at module load; main.js awaits ready() before building the scene, so by the time any
// constructor runs, model(name) is there.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const base = import.meta.env.BASE_URL;
const jobs = [];
const models = new Map();
const texLoader = new THREE.TextureLoader();
const big = []; // textures worth shrinking on weaker machines: { t, full }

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
  const t = texLoader.load(`${base}tex/${file}`, () => { if (Math.min(t.image.width, t.image.height) >= 1024) big.push({ t, full: t.image }); done(); }, undefined, () => { console.error(`texture ${file} failed to load`); done(); });
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/**
 * Large textures at full size (1) or half (0.5), a quarter of the GPU memory. Shrunk without premultiplying, so
 * cut-out leaves keep their colour under the transparent edge. A browser that cannot do that keeps the full size.
 */
let size = 1;
export async function textureSize(k) {
  if (k === size) return;
  size = k;
  for (const b of big) {
    if (size !== k) return; // changed again meanwhile
    let img = b.full;
    if (k < 1) try { img = await createImageBitmap(b.full, { resizeWidth: b.full.width * k, resizeHeight: b.full.height * k, resizeQuality: 'medium', premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'flipY' }); } catch { continue; }
    if (size !== k) return;
    b.t.dispose(); b.t.image?.close?.();
    b.t.image = img; b.t.flipY = img === b.full; b.t.needsUpdate = true;
  }
}
export const ready = () => Promise.all(jobs);
