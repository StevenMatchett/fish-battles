// GLB model registry. Each GLB (see blender/) holds many models as named root nodes; anchors
// and animated parts are child nodes named '<model>__<Part>'.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const registry = new Map(); // model name -> Object3D (never added to a scene; clone it)
export const modelStatus = { files: 0, loaded: 0, failed: [] };

function withTimeout(p, ms) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

export async function loadModels(onProgress = () => {}) {
  let files = [];
  let hashes = {};
  try {
    const res = await withTimeout(fetch(import.meta.env.BASE_URL + 'models/manifest.json', { cache: 'no-cache' }), 5000);
    if (res.ok) {
      const m = await res.json();
      files = m.files || [];
      hashes = m.hashes || {};
    }
  } catch (err) {
    console.warn('[models] no manifest', err);
  }
  modelStatus.files = files.length;
  const loader = new GLTFLoader();
  let done = 0;
  await Promise.all(files.map(async (f) => {
    try {
      // ?v=<content hash>: a rebuilt model gets a new URL, so no cache can hand out a stale one
      const v = hashes[f] ? `?v=${hashes[f]}` : '';
      const gltf = await withTimeout(loader.loadAsync(import.meta.env.BASE_URL + 'models/' + f + v), 60000);
      for (const child of [...gltf.scene.children]) registry.set(child.name, child);
      modelStatus.loaded++;
    } catch (err) {
      console.warn(`[models] ${f} failed`, err?.message || err);
      modelStatus.failed.push(f);
    }
    onProgress(++done / Math.max(1, files.length));
  }));
  console.info(`[models] ${registry.size} models from ${modelStatus.loaded}/${files.length} files`);
}

export const hasModel = (name) => registry.has(name);
export const modelNames = () => [...registry.keys()];

/** Deep clone (materials shared; tint by swapping materials, never by editing them). */
export function cloneModel(name) {
  const src = registry.get(name);
  return src ? src.clone(true) : null;
}

/** First descendant whose name ends with '__<suffix>'. */
export function findPart(root, suffix) {
  let hit = null;
  const want = '__' + suffix;
  root.traverse((o) => {
    if (!hit && o.name.endsWith(want)) hit = o;
  });
  return hit;
}
