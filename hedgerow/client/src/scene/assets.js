// Everything fetched from public/: textures and GLB models, with one promise for "all loaded".
// Call these at module load; main.js awaits ready() before building the scene, so by the time any
// constructor runs, model(name) is there.
import * as THREE from 'three';
import { fileUrl } from '../url.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const jobs = [];
const models = new Map();
const texLoader = new THREE.TextureLoader();
const big = []; // textures worth shrinking on weaker machines: { t, full }

/** Start loading public/models/<name>.glb. */
export function preload(name) {
  if (models.has(name)) return;
  models.set(name, null);
  jobs.push(new GLTFLoader().loadAsync(fileUrl(`models/${name}.glb`)).then(async (g) => { await trim(g.scene); models.set(name, g); }));
}
// Textures packed inside models arrive decoded, 16 MB each at 2048. Halve the big ones on machines that will not
// start on full-size textures, freeing the originals.
let sizeKnown;
const firstSize = new Promise((r) => { sizeKnown = r; });
/** Call once, before ready(): how large model textures may be on this machine (1 or 0.5). */
export const startSize = (k) => sizeKnown(k);
async function trim(scene) {
  const k = await firstSize, all = new Set();
  scene.traverse((o) => { for (const m of [o.material].flat()) if (m) for (const v of Object.values(m)) if (v?.isTexture) all.add(v); });
  const done = new Map(); // several textures can share one image
  for (const t of all) {
    const full = t.image;
    if (!(full instanceof ImageBitmap)) continue;
    if (!done.has(full)) {
      let img = full;
      if (k < 1 && Math.min(full.width, full.height) >= 1024) try { img = await createImageBitmap(full, { resizeWidth: full.width * k, resizeHeight: full.height * k, resizeQuality: 'medium', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch { /* keep the full size */ }
      done.set(full, img);
    }
    if (done.get(full) !== full) { t.source = new THREE.Source(done.get(full)); t.needsUpdate = true; }
  }
  for (const [full, img] of done) if (img !== full) full.close();
}
/** The loaded gltf ({ scene, animations }). Clone before use (SkeletonUtils.clone for skinned meshes). */
export const model = (name) => models.get(name);

/** public/tex/<file>, repeating. Safe to use at once; it fills in when it arrives. */
export function texture(file, { srgb = false, repeat = true } = {}) {
  let done;
  jobs.push(new Promise((r) => { done = r; }));
  const t = texLoader.load(fileUrl(`tex/${file}`), () => { if (Math.min(t.image.width, t.image.height) >= 1024) big.push({ t, full: t.image, flip: t.flipY }); done(); }, undefined, () => { console.error(`texture ${file} failed to load`); done(); });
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
    if (k < 1) try { img = await createImageBitmap(b.full, { resizeWidth: b.full.width * k, resizeHeight: b.full.height * k, resizeQuality: 'medium', premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: b.flip ? 'flipY' : 'from-image' }); } catch { continue; }
    if (size !== k) return;
    b.t.dispose(); b.t.image?.close?.();
    b.t.image = img; b.t.flipY = img === b.full && b.flip; // a bitmap has to be turned beforehand
    b.t.needsUpdate = true;
  }
}
export const ready = () => Promise.all(jobs);
