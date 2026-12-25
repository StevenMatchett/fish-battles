// Pictures made in code for the viewmodel: a small sky for reflections, the side-on muzzle flame, a smoke puff.
import * as THREE from 'three';

const hash = (x, y) => { let t = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); t = Math.imul(t ^ (t >>> 13), 1274126177); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y, wrap) => { const i = Math.floor(x), j = Math.floor(y), s = (t) => t * t * (3 - 2 * t), u = s(x - i), v = s(y - j), h = (a, b) => hash(((a % wrap) + wrap) % wrap, b); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
const fbm = (x, y, w) => { let s = 0, a = 0.5; for (let k = 0; k < 5; k++) { s += a * noise(x, y, w); x *= 2; y *= 2; w *= 2; a *= 0.5; } return s / 0.97; };

/** An overcast-bright street: cloud, rooftops, pale walls, warm ground. HDR, 256 x 128, prefiltered. */
export function skyMap(renderer, night) {
  const W = 256, H = 128, d = new Float32Array(W * H * 4), mix = (a, b, k) => a + (b - a) * k, sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const roof = Array.from({ length: W }, (_, x) => 0.1 + 0.16 * hash(Math.floor(x / 17), 3) + 0.05 * Math.abs(((x % 17) / 17) * 2 - 1));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const el = (0.5 - (H - 1 - j + 0.5) / H) * -Math.PI, v = Math.sin(el), az = ((i + 0.5) / W) * Math.PI * 2, c = fbm((i / W) * 6, (j / H) * 7, 6);
    let r, g, b;
    if (el > roof[i]) {
      const cloud = sm(0.38, 0.68, c), top = sm(0, 1, v); r = mix(mix(0.85, 0.26, top), 1.5, cloud); g = mix(mix(1.0, 0.46, top), 1.52, cloud); b = mix(mix(1.15, 0.85, top), 1.55, cloud);
      const s = Math.max(0, Math.cos(el - 0.95) * Math.cos((az - 4.1) * 0.9)), sun = Math.pow(s, 90) * 34 + Math.pow(s, 9) * 1.6; r += sun; g += sun * 0.92; b += sun * 0.78;
    } else if (v > -0.02) {
      const k = Math.floor(i / 17), wall = 0.22 + 0.2 * hash(k, 9), win = (i % 17) % 6 < 2 && el > 0.05 && el < roof[i] * 0.7 ? 0.35 : 1, sh = (hash(k, 5) > 0.5 ? 1 : 0.45) * win; r = wall * 1.1 * sh; g = wall * sh; b = wall * 0.86 * sh;
      if (el > roof[i] - 0.05) { r = 0.16; g = 0.1; b = 0.08; }
    } else { const n = 0.75 + 0.5 * fbm((i / W) * 20, (j / H) * 24, 20), f = mix(0.3, 0.17, sm(0, -0.9, v)); r = f * n * 1.05; g = f * n * 0.97; b = f * n * 0.8; }
    if (night) { const l = (r + g + b) / 3, up = el > roof[i]; r = l * 0.075; g = l * 0.1; b = l * 0.16; if (up) { const m = Math.pow(Math.max(0, Math.cos(el - 0.8) * Math.cos((az - 4.1) * 0.8)), 60); r += m * 3.2; g += m * 3.8; b += m * 4.8; } const lamp = Math.exp(-((az - 1.3) ** 2 + (el - 0.12) ** 2) / 0.006); r += lamp * 7; g += lamp * 4; b += lamp * 1.5; }
    const o = (j * W + i) * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 1;
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true;
  const p = new THREE.PMREMGenerator(renderer), out = p.fromEquirectangular(t).texture;
  t.dispose();
  return out;
}

const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
/** Flame from the side: muzzle at the left edge. */
export const flameTexture = () => canvas(256, 96, (g) => {
  const im = g.createImageData(256, 96);
  for (let y = 0; y < 96; y++) for (let x = 0; x < 256; x++) {
    const u = x / 256, v = Math.abs(y / 48 - 1), w = 0.16 + 0.75 * Math.sin(Math.PI * Math.min(1, u * 1.25)) ** 0.8 * (1 - u * 0.75), n = fbm(u * 9, (y / 96) * 5 + 3, 64), k = Math.max(0, 1 - v / (w * (0.45 + n))) * Math.max(0, 1 - u) ** 0.8, o = (y * 256 + x) * 4;
    im.data[o] = 255; im.data[o + 1] = 130 + 120 * Math.min(1, k * 1.5); im.data[o + 2] = 40 + 180 * Math.max(0, k * 1.6 - 0.5); im.data[o + 3] = 255 * Math.min(1, k * k * 2.2);
  }
  g.putImageData(im, 0, 0);
});
export const smokeTexture = () => canvas(128, 128, (g) => {
  const im = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const r = Math.hypot(x - 64, y - 64) / 64, n = fbm(x / 22, y / 22, 64), k = Math.max(0, 1 - r) * Math.max(0, n * 1.9 - 0.45), o = (y * 128 + x) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = 255; im.data[o + 3] = 255 * Math.min(1, k * 1.3); }
  g.putImageData(im, 0, 0);
});
