// Model loading (GLB via manifest) with procedural fallbacks. Player fish use merged
// "templates" (body + wagging tail, tinted "Body" material); enemies use cloned hierarchies
// so named nodes (claws, tentacles, tails) can be animated.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PROCEDURAL_FISH, PROCEDURAL_PROPS } from './scene/procedural.js';
import { PROCEDURAL_CREATURES, PROCEDURAL_ITEMS } from './scene/procedural2.js';
import { CLASSES } from '@shared/constants.js';

const loaded = new Map(); // name -> THREE.Object3D (gltf scene) | null
export function hasModel(name) {
  return loaded.has(name);
}

export const modelStatus = { manifest: false, loaded: [], failed: [] };

/** Player class id -> model key */
export const CLASS_KEYS = Object.keys(CLASSES).map((k) => CLASSES[k].key);

function withTimeout(p, ms) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

export async function loadModels() {
  let manifest = null;
  if (new URLSearchParams(location.search).has('procedural')) {
    console.info('[models] ?procedural — skipping GLB models');
    return;
  }
  try {
    const res = await withTimeout(fetch(import.meta.env.BASE_URL + 'models/manifest.json', { cache: 'no-cache' }), 3000);
    if (res.ok && (res.headers.get('content-type') || '').includes('json')) manifest = await res.json();
    else if (res.ok) {
      const txt = await res.text();
      if (txt.trim().startsWith('{')) manifest = JSON.parse(txt);
    }
  } catch {
    manifest = null;
  }
  if (!manifest || !manifest.models) {
    console.info('[models] no manifest — using procedural models');
    return;
  }
  modelStatus.manifest = true;
  const loader = new GLTFLoader();
  const entries = Object.entries(manifest.models);
  await Promise.all(
    entries.map(async ([name, info]) => {
      if (!info || !info.file) return;
      try {
        const gltf = await withTimeout(loader.loadAsync(import.meta.env.BASE_URL + 'models/' + info.file), 15000);
        loaded.set(name, gltf.scene);
        modelStatus.loaded.push(name);
      } catch (err) {
        console.warn(`[models] ${name} failed, using procedural`, err?.message || err);
        modelStatus.failed.push(name);
      }
    }),
  );
  console.info(`[models] loaded ${modelStatus.loaded.length}/${entries.length}`);
}

function rawModel(name) {
  if (loaded.has(name)) return { obj: loaded.get(name), gltf: true };
  const b = PROCEDURAL_FISH[name] || PROCEDURAL_CREATURES[name] || PROCEDURAL_PROPS[name] || PROCEDURAL_ITEMS[name];
  return b ? { obj: b(), gltf: false } : null;
}

// ---------------------------------------------------------------- props

const propCache = new Map();

/**
 * Returns a clone of a prop with base at y=0, centered on x/z.
 * @param {string} name
 * @param {number} [targetWidth] sanity-scale to this footprint if the model is wildly off.
 */
export function getProp(name, targetWidth) {
  const key = name + '|' + (targetWidth || 0);
  if (!propCache.has(key)) {
    const raw = rawModel(name);
    if (!raw) return new THREE.Group();
    const src = raw.gltf ? raw.obj.clone(true) : raw.obj;
    const wrap = new THREE.Group();
    wrap.add(src);
    wrap.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(src);
    if (!box.isEmpty()) {
      const size = box.getSize(new THREE.Vector3());
      let s = 1;
      if (raw.gltf && targetWidth) {
        const w = Math.max(size.x, size.z);
        if (w < targetWidth * 0.35 || w > targetWidth * 2.5) s = (targetWidth * 0.9) / w;
      }
      const c = box.getCenter(new THREE.Vector3());
      src.position.set(-c.x * s, -box.min.y * s, -c.z * s);
      src.scale.multiplyScalar(s);
    }
    wrap.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = false;
        o.receiveShadow = false;
      }
    });
    propCache.set(key, wrap);
  }
  return propCache.get(key).clone(true);
}

// ---------------------------------------------------------------- fish templates

const templates = new Map();
const _m = new THREE.Matrix4();

function isBodyMat(m) {
  return !!m && typeof m.name === 'string' && /^body/i.test(m.name);
}

function prepGeo(geo, matrix) {
  const g = geo.clone();
  for (const k of Object.keys(g.attributes)) {
    if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  }
  g.morphAttributes = {};
  if (!g.attributes.normal) g.computeVertexNormals();
  g.applyMatrix4(matrix);
  return g;
}

export function mergeGroup(geos) {
  if (geos.length === 1) return geos[0];
  // make attribute sets compatible
  const common = Object.keys(geos[0].attributes).filter((k) => geos.every((g) => g.attributes[k]));
  const anyNonIndexed = geos.some((g) => !g.index);
  const fixed = geos.map((g) => {
    let gg = anyNonIndexed && g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(gg.attributes)) if (!common.includes(k)) gg.deleteAttribute(k);
    return gg;
  });
  try {
    const merged = mergeGeometries(fixed, false);
    if (merged) return merged;
  } catch {
    /* fall through */
  }
  return null;
}

/**
 * Template: { parts:[{geometry, material, tail, body}], tailMatrix, tailBase, head:{x,y}, length }
 * Geometry is baked: non-tail parts in fish space, tail parts in tail-pivot space.
 */
export function getFishTemplate(key) {
  if (templates.has(key)) return templates.get(key);
  const raw = rawModel(key) || rawModel('goldfish');
  const root = raw.gltf ? raw.obj.clone(true) : raw.obj;
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  root.scale.set(1, 1, 1);
  root.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const s = size.x > 0.0001 ? 2 / size.x : 1;
  const N = new THREE.Matrix4().makeScale(s, s, s).multiply(new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z));

  let tailNode = root.getObjectByName('Tail');
  if (!tailNode) root.traverse((o) => { if (!tailNode && /^tail/i.test(o.name)) tailNode = o; });
  const tailWorld = tailNode ? tailNode.matrixWorld.clone() : null;
  const tailInv = tailWorld ? tailWorld.clone().invert() : null;
  const tailMatrix = tailWorld ? N.clone().multiply(tailWorld) : new THREE.Matrix4();
  // keep only the translation of the tail pivot (rotation is applied by the wag)
  const tailPos = new THREE.Vector3().setFromMatrixPosition(tailMatrix);
  const tailQuat = new THREE.Quaternion();
  const tailScale = new THREE.Vector3();
  tailMatrix.decompose(new THREE.Vector3(), tailQuat, tailScale);

  const groups = new Map(); // material uuid|tail -> {material, tail, geos:[]}
  let biggest = null;
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const material = Array.isArray(o.material) ? o.material[0] : o.material;
    if (material.transparent || material.opacity < 1) {
      // semi-transparent fins sort badly with instancing; make them opaque
      material.transparent = false;
      material.opacity = 1;
      material.depthWrite = true;
      material.alphaTest = 0;
    }
    let inTail = false;
    if (tailNode) {
      let p = o;
      while (p) {
        if (p === tailNode) { inTail = true; break; }
        p = p.parent;
      }
    }
    const mat = inTail ? _m.copy(tailInv).multiply(o.matrixWorld) : _m.copy(N).multiply(o.matrixWorld);
    const geo = prepGeo(o.geometry, mat);
    const gk = material.uuid + '|' + inTail;
    if (!groups.has(gk)) groups.set(gk, { material, tail: inTail, geos: [] });
    groups.get(gk).geos.push(geo);
    const vc = o.geometry.attributes.position.count;
    if (!biggest || vc > biggest.vc) biggest = { vc, material };
  });
  const anyBody = [...groups.values()].some((g) => isBodyMat(g.material));
  const parts = [];
  for (const g of groups.values()) {
    const body = isBodyMat(g.material) || (!anyBody && g.material === biggest?.material);
    const fin = /fin/i.test(g.material.name || '');
    const merged = mergeGroup(g.geos);
    const list = merged ? [merged] : g.geos;
    for (const geometry of list) {
      geometry.computeBoundingSphere();
      parts.push({ geometry, material: g.material, tail: g.tail, body, fin });
    }
  }
  // tail pivot scale from N (tail space geometry is unscaled)
  const tailBase = new THREE.Matrix4().compose(tailPos, tailQuat, tailScale);

  // head position for the hat: highest body vertex near the front
  let headY = 0.5;
  let headX = 0.35;
  for (const p of parts) {
    if (p.tail || !p.body || p.fin) continue;
    const pos = p.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      if (x > 0.25 && x < 0.55) {
        const y = pos.getY(i);
        if (y > headY) headY = y;
      }
    }
  }
  if (headY === 0.5) headY = Math.max(0.4, (box.max.y - center.y) * s * 0.85);
  const t = { key, parts, tailBase, head: { x: headX, y: headY - 0.06 }, gltf: raw.gltf };
  templates.set(key, t);
  return t;
}

// ---------------------------------------------------------------- tinting

const tintCache = new Map();
const _c = new THREE.Color();

/** Clone `base` tinted with colorHex. Cached per material+color. */
export function tinted(base, colorHex, fin = false) {
  const key = base.uuid + '|' + colorHex + '|' + fin;
  let m = tintCache.get(key);
  if (!m) {
    m = base.clone();
    _c.set(colorHex);
    if (fin) _c.lerp(new THREE.Color('#ffffff'), 0.3);
    m.color = _c.clone();
    if (m.emissive && colorHex) {
      m.emissive = _c.clone().multiplyScalar(0.12);
    }
    tintCache.set(key, m);
  }
  return m;
}

export function partMaterial(part, colorHex) {
  return part.body ? tinted(part.material, colorHex, part.fin) : part.material;
}

/**
 * Build a standalone fish object (for leaders, shark, podium, icons).
 * Returns { root, inner, tail, mats, hatAnchor }. `inner` is what you yaw/scale.
 * If ownMaterials, body materials are cloned so they can flash independently.
 */
export function buildFish(key, colorHex, ownMaterials = false) {
  const t = getFishTemplate(key);
  const root = new THREE.Group();
  const inner = new THREE.Group();
  root.add(inner);
  const tail = new THREE.Group();
  tail.matrixAutoUpdate = false;
  tail.matrix.copy(t.tailBase);
  const tailWag = new THREE.Group();
  tail.add(tailWag);
  inner.add(tail);
  const mats = [];
  for (const p of t.parts) {
    let mat = partMaterial(p, colorHex);
    if (ownMaterials && p.body) {
      mat = mat.clone();
      mats.push(mat);
    }
    const m = new THREE.Mesh(p.geometry, mat);
    (p.tail ? tailWag : inner).add(m);
  }
  const hatAnchor = new THREE.Group();
  hatAnchor.position.set(t.head.x, t.head.y, 0);
  inner.add(hatAnchor);
  return { root, inner, tail: tailWag, mats, hatAnchor, template: t };
}

// ---------------------------------------------------------------- creatures (enemies)

const creatureBase = new Map();
const CREATURE_BODY_COLOR = { shark: '#7d8b99' };

/**
 * Build an enemy model: hierarchy cloned (named nodes kept), normalized so the larger of
 * width/height is 2 and centered on the origin. Materials are cloned per instance so each
 * enemy can flash/tint independently.
 * Returns { root, inner, nodes:{tail,clawL,clawR,tentacles,tent:[]}, mats, glowMats }.
 */
export function buildCreature(key) {
  let base = creatureBase.get(key);
  if (!base) {
    const raw = rawModel(key) || rawModel('piranha');
    const src = raw.gltf ? raw.obj.clone(true) : raw.obj;
    const wrap = new THREE.Group();
    wrap.add(src);
    wrap.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(src);
    const size = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const s = 2 / Math.max(0.001, size.x, size.y);
    src.scale.multiplyScalar(s);
    src.position.set(-c.x * s, -c.y * s, -c.z * s);
    base = { wrap, height: size.y * s, width: size.x * s };
    creatureBase.set(key, base);
  }
  const inner = base.wrap.clone(true);
  const mats = [];
  const glowMats = [];
  const map = new Map();
  inner.traverse((o) => {
    if (!o.isMesh) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!map.has(m.uuid)) {
      const cm = m.clone();
      // the shark GLB shares the white tintable "Body" with player fish; enemies aren't tinted
      if (cm.name === 'Body' && CREATURE_BODY_COLOR[key]) cm.color.set(CREATURE_BODY_COLOR[key]);
      if (cm.transparent) {
        cm.depthWrite = false;
        o.renderOrder = 3;
      }
      map.set(m.uuid, cm);
      mats.push(cm);
      if (/glow/i.test(cm.name || '')) glowMats.push(cm);
      if (cm.emissive) cm.userData.baseEmissive = cm.emissive.clone();
      if (cm.color) cm.userData.baseColor = cm.color.clone();
      cm.userData.baseEI = cm.emissiveIntensity ?? 1;
    }
    o.material = map.get(m.uuid);
  });
  const find = (n) => inner.getObjectByName(n) || null;
  const nodes = { tail: find('Tail'), clawL: find('ClawL'), clawR: find('ClawR'), tentacles: find('Tentacles'), tent: [] };
  for (let k = 0; k < 8; k++) {
    const t = find('Tentacle' + k);
    if (t) nodes.tent.push(t);
  }
  for (const n of [nodes.tail, nodes.clawL, nodes.clawR, nodes.tentacles, ...nodes.tent]) {
    if (n) n.userData.baseRot = n.rotation.clone();
  }
  const root = new THREE.Group();
  root.add(inner);
  return { root, inner, nodes, mats, glowMats, height: base.height, width: base.width };
}
