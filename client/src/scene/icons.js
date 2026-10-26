// Renders small portraits (fish with hats, enemies, tank items) to data URLs for the DOM UI.
import * as THREE from 'three';
import { buildFish, buildCreature, getProp } from '../models.js';
import { makeHat } from './hats.js';
import { buildNet } from './net.js';

let renderer = null;
let scene = null;
let camera = null;
const cache = new Map();
const SIZE = 128;

function init() {
  if (renderer) return true;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE, SIZE, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#ffffff', '#5a7a8a', 2.2));
    const d = new THREE.DirectionalLight('#ffffff', 1.6);
    d.position.set(2, 4, 5);
    scene.add(d);
    camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
    return true;
  } catch (err) {
    console.warn('[icons] unavailable', err);
    renderer = null;
    return false;
  }
}

function snap(ck, obj, fill = 0.62) {
  scene.add(obj);
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const c = box.getCenter(new THREE.Vector3());
  const s = box.getSize(new THREE.Vector3());
  const r = Math.max(s.x, s.y) * fill;
  camera.position.set(c.x + r * 0.08, c.y + r * 0.1, c.z + r / Math.tan(THREE.MathUtils.degToRad(15)));
  camera.near = r * 0.1;
  camera.far = r * 20;
  camera.updateProjectionMatrix();
  camera.lookAt(c);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  scene.remove(obj);
  cache.set(ck, url);
  return url;
}

/** Player fish portrait. */
export function fishIcon(key, color, hat = 'none') {
  const ck = 'f|' + key + '|' + color + '|' + hat;
  if (cache.has(ck)) return cache.get(ck);
  if (!init()) return '';
  const f = buildFish(key, color, false);
  const h = makeHat(hat);
  if (h) {
    h.scale.setScalar(0.85);
    h.rotation.z = 0.22;
    f.hatAnchor.add(h);
  }
  f.inner.rotation.set(0, -0.45, 0);
  f.tail.rotation.y = 0.3;
  return snap(ck, f.root);
}

/** Enemy portrait. */
export function enemyIcon(key, faceCamera = false) {
  const ck = 'e|' + key;
  if (cache.has(ck)) return cache.get(ck);
  if (!init()) return '';
  if (key === 'net') return snap(ck, buildNet(4).root, 0.6);
  const c = buildCreature(key);
  c.inner.rotation.set(0, faceCamera ? 0 : -0.45, 0);
  return snap(ck, c.root, 0.6);
}

/** Tank item portrait. */
export function itemIcon(key) {
  const ck = 'i|' + key;
  if (cache.has(ck)) return cache.get(ck);
  if (!init()) return '';
  const p = getProp(key);
  p.rotation.y = -0.35;
  return snap(ck, p, 0.6);
}
