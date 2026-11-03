// 3D thumbnails for the wardrobe, rendered once per (part, colors) into an offscreen target of
// the main renderer (a second WebGL context gets dropped by some browsers).
import * as THREE from 'three';
import { dressedClone } from './avatar.js';
import { findPart } from '../models.js';
import { SPECIES } from '@shared/avatar.js';

const SIZE = 112;
const RS = SIZE * 2; // rendered at 2x without MSAA (MSAA readback lags a frame), then downscaled
let renderer = null;
let scene, camera, target, canvas, ctx2d, big, bigCtx, pixels;
const cache = new Map();

export function initIcons(r) {
  renderer = r;
}

function init() {
  if (!renderer) return false;
  if (target) return true;
  target = new THREE.WebGLRenderTarget(RS, RS);
  target.texture.colorSpace = THREE.SRGBColorSpace;
  canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  ctx2d = canvas.getContext('2d', { willReadFrequently: true }); // software canvases: a burst of GPU ones can hand back stale images
  big = document.createElement('canvas');
  big.width = big.height = RS;
  bigCtx = big.getContext('2d', { willReadFrequently: true });
  pixels = new Uint8Array(RS * RS * 4);
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#fff6e8', '#5a4030', 1.5));
  const key = new THREE.DirectionalLight('#ffffff', 1.5);
  key.position.set(1.5, 2, 3);
  scene.add(key);
  camera = new THREE.PerspectiveCamera(30, 1, 0.01, 20);
  return true;
}

let lastUrl = '';

function snapshot() {
  const prev = renderer.getRenderTarget();
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.setClearColor(prevClear, prevAlpha);
  renderer.readRenderTargetPixels(target, 0, 0, RS, RS, pixels);
  renderer.setRenderTarget(prev);
  const img = bigCtx.createImageData(RS, RS);
  for (let y = 0; y < RS; y++) img.data.set(pixels.subarray((RS - 1 - y) * RS * 4, (RS - y) * RS * 4), y * RS * 4);
  bigCtx.putImageData(img, 0, 0);
  ctx2d.clearRect(0, 0, SIZE, SIZE);
  ctx2d.imageSmoothingQuality = 'high';
  ctx2d.drawImage(big, 0, 0, SIZE, SIZE);
  return canvas.toDataURL();
}

function headWith(look, extra, anchor) {
  const head = dressedClone('head_' + look.species, look);
  if (!head) return null;
  if (extra) {
    const part = dressedClone(extra, look);
    if (part) (anchor ? findPart(head, anchor) || head : head).add(part);
  }
  return head;
}

function build(kind, key, look) {
  switch (kind) {
    case 'species': {
      const sp = SPECIES.find((s) => s.key === key);
      return headWith({ ...look, species: key, skin: sp.skin, skin2: sp.skin2 }, null);
    }
    case 'outfit': return dressedClone('body_' + key, look);
    case 'hat': return dressedClone('hat_' + key, look);
    case 'hair': return headWith({ ...look }, 'hair_' + key, null);
    case 'glasses': return headWith(look, 'glasses_' + key, 'Face');
    case 'facial': return headWith(look, 'facial_' + key, 'Mouth');
    case 'mouth': return headWith(look, 'mouth_' + key, 'Mouth');
    case 'neck': return dressedClone('neck_' + key, look);
    default: return null;
  }
}

/** Data URL of a thumbnail, or '' if it can't be drawn. */
export function iconFor(kind, key, look, colorKey = '') {
  if (key === 'none') return '';
  const ck = `${kind}:${key}:${colorKey}`;
  if (cache.has(ck)) return cache.get(ck);
  if (!init()) return '';
  const obj = build(kind, key, look);
  if (!obj) {
    cache.set(ck, '');
    return '';
  }
  scene.add(obj);
  obj.rotation.y = kind === 'outfit' ? 0.5 : 0.45;
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const c = box.getCenter(new THREE.Vector3());
  const r = Math.max(size.x, size.y, size.z) * 0.5;
  const d = r / Math.tan(THREE.MathUtils.degToRad(15)) * 1.08;
  camera.position.set(c.x + d * 0.12, c.y + d * 0.16, c.z + d);
  camera.lookAt(c);
  const url = snapshot();
  scene.remove(obj);
  // A blank render (programs still compiling on the very first frames) or a repeat of the last
  // icon (a stale read) is retried next time.
  if (url.length < 1500 || url === lastUrl) return '';
  lastUrl = url;
  cache.set(ck, url);
  return url;
}
