// GLB model registry. Each GLB (see blender/) holds many models as named root nodes; anchors
// and animated parts are child nodes named '<model>__<Part>'.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const registry = new Map(); // model name -> Object3D (never added to a scene; clone it)
export const modelStatus = { files: 0, loaded: 0, failed: [] };

function withTimeout(p, ms) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

let manifest = null; // { files, hashes }
const fileLoads = new Map(); // file -> Promise (loads at most once)
const byFile = new Map(); // file -> [model names]
const loader = new GLTFLoader();

async function getManifest() {
  if (manifest) return manifest;
  try {
    const res = await withTimeout(fetch(import.meta.env.BASE_URL + 'models/manifest.json', { cache: 'no-cache' }), 5000);
    if (res.ok) manifest = await res.json();
  } catch (err) {
    console.warn('[models] no manifest', err);
  }
  manifest = { files: manifest?.files || [], hashes: manifest?.hashes || {} };
  return manifest;
}

/** Load one GLB (once) and register its root models. Resolves even if it fails. */
export function loadFile(f) {
  if (!fileLoads.has(f)) {
    fileLoads.set(f, (async () => {
      const m = await getManifest();
      if (!m.files.includes(f)) return false;
      try {
        // ?v=<content hash>: a rebuilt model gets a new URL, so no cache can hand out a stale one
        const v = m.hashes[f] ? `?v=${m.hashes[f]}` : '';
        const gltf = await withTimeout(loader.loadAsync(import.meta.env.BASE_URL + 'models/' + f + v), 60000);
        const names = [];
        for (const child of [...gltf.scene.children]) {
          registry.set(child.name, child);
          names.push(child.name);
        }
        byFile.set(f, names);
        modelStatus.loaded++;
        return true;
      } catch (err) {
        console.warn(`[models] ${f} failed`, err?.message || err);
        modelStatus.failed.push(f);
        return false;
      }
    })());
  }
  return fileLoads.get(f);
}

/**
 * Load every GLB except `skip` (location rooms are loaded on demand with loadFile).
 * @param {(p:number)=>void} onProgress
 * @param {string[]} [skip]
 */
export async function loadModels(onProgress = () => {}, skip = []) {
  const m = await getManifest();
  const files = m.files.filter((f) => !skip.includes(f));
  modelStatus.files = m.files.length;
  let done = 0;
  await Promise.all(files.map((f) => loadFile(f).then(() => onProgress(++done / Math.max(1, files.length)))));
  console.info(`[models] ${registry.size} models from ${modelStatus.loaded}/${files.length} files`);
}

/** Root model names that came from a GLB file (e.g. every piece of a location's room). */
export const modelsInFile = (f) => byFile.get(f) || [];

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
