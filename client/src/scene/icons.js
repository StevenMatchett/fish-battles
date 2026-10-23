// Renders small fish portraits (with hats) to data URLs for the DOM UI.
import * as THREE from 'three';
import { buildFish } from '../models.js';
import { makeHat } from './hats.js';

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
    camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    return true;
  } catch (err) {
    console.warn('[icons] unavailable', err);
    renderer = null;
    return false;
  }
}

/**
 * @param {string} key fish model key
 * @param {string} color css color
 * @param {string} hat hat name
 * @returns {string} data URL ('' if unavailable)
 */
export function fishIcon(key, color, hat = 'none') {
  const ck = key + '|' + color + '|' + hat;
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
  scene.add(f.root);
  const box = new THREE.Box3().setFromObject(f.root);
  const c = box.getCenter(new THREE.Vector3());
  const s = box.getSize(new THREE.Vector3());
  const r = Math.max(s.x, s.y) * 0.62;
  camera.position.set(c.x + 0.2, c.y + 0.15, c.z + r / Math.tan(THREE.MathUtils.degToRad(15)));
  camera.lookAt(c);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  scene.remove(f.root);
  cache.set(ck, url);
  return url;
}
