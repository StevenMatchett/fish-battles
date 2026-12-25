// Shared by everything that grows: textures, the leaf material (wind, light through leaves, stable
// alpha edges), seeded random numbers and a builder for leaf cards.
import * as THREE from 'three';
import { texture } from './assets.js';

export const TEX = {
  leaves: texture('nat_leaves.webp', { srgb: true, repeat: false }), leavesN: texture('nat_leaves_n.webp', { repeat: false }),
  plants: texture('nat_plants.webp', { srgb: true, repeat: false }), plantsN: texture('nat_plants_n.webp', { repeat: false }),
  turf: texture('nat_turf.webp', { srgb: true }), turfN: texture('nat_turf_n.webp'),
  thicket: texture('nat_thicket.webp', { srgb: true }), thicketN: texture('nat_thicket_n.webp'),
  bark: texture('nat_bark.webp', { srgb: true }), barkN: texture('nat_bark_n.webp'),
  waterN: texture('nat_water_n.webp'), scum: texture('nat_scum.webp'),
};
/** Shared uniforms: time, and how strongly light comes through leaves. */
export const U = { uTime: { value: 0 }, uThru: { value: 1 } };

export function random(seed) {
  let s = seed;
  const r = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const f = (a = 0, b = 1) => a + (b - a) * r();
  f.pick = (list) => list[Math.floor(r() * list.length)];
  return f;
}
/** Smooth value noise, about 0..1, for patches on the ground. */
export function noise2(x, z) {
  const h = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
}

export const WIND = /* glsl */`
  uniform float uTime;
  vec3 windAt(vec3 p, float w) {
    float gust = 0.55 + 0.45 * sin(uTime * 0.37 + p.x * 0.045 + p.z * 0.03);
    float sway = sin(uTime * 1.15 + p.x * 0.31 + p.z * 0.23);
    vec3 fl = sin(uTime * vec3(3.1, 4.3, 3.7) + p.zxy * vec3(2.3, 2.9, 2.1) + p.x);
    return w * gust * (vec3(0.10, -0.02, 0.06) * (0.6 + sway) + fl * 0.022);
  }`;
const swap = (src, a, b) => { if (!src.includes(a)) console.error('nature: shader chunk changed:', a.slice(0, 60)); return src.replace(a, b); };

/** Leaves: normals keep facing the way the plant bulges, light leaks through from behind. */
export function leafMaterial({ map, normalMap, thru = 0.55, normalScale = 0.7, alphaTest = 0.42, roughness = 0.62, side = THREE.DoubleSide, wind = true }) {
  const mat = new THREE.MeshStandardMaterial({ map, normalMap, roughness, metalness: 0, side, vertexColors: true, alphaTest, alphaToCoverage: alphaTest > 0, envMapIntensity: 1.25 });
  mat.normalScale.setScalar(normalScale);
  mat.onBeforeCompile = (s) => leafShader(s, thru, wind);
  mat.customProgramCacheKey = () => `leaf${thru}${wind}`;
  return mat;
}
export function leafShader(s, thru, wind) {
  Object.assign(s.uniforms, U);
  if (wind) {
    s.vertexShader = swap(s.vertexShader, 'void main() {', `attribute float aWind; ${WIND}\nvoid main() {`);
    s.vertexShader = swap(s.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        transformed += windAt(instanceMatrix[3].xyz + transformed, aWind);
      #else
        transformed += windAt(transformed, aWind);
      #endif`);
  }
  s.fragmentShader = swap(s.fragmentShader, '#include <map_fragment>', `#include <map_fragment>
    #ifdef USE_MAP
      { // keep leaves from thinning out in the smaller mip levels
        vec2 ts = vec2(textureSize(map, 0)), dx = dFdx(vMapUv) * ts, dy = dFdy(vMapUv) * ts;
        diffuseColor.a *= 1.0 + max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))) * 0.28;
      }
    #endif`);
  s.fragmentShader = swap(s.fragmentShader, '#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  // bent normals can point away from the viewer; without this every such leaf turns to silver at its edges
  s.fragmentShader = swap(s.fragmentShader, '#include <lights_physical_fragment>', `{ vec3 toEye = normalize(vViewPosition); float d = dot(normal, toEye); if (d < 0.15) normal = normalize(normal + toEye * (0.15 - d)); }
    #include <lights_physical_fragment>
    { float open = saturate(max(vColor.r, vColor.g)); material.specularF90 = 0.05 * open; material.specularColor *= 0.6 * open; }`);
  s.fragmentShader = swap(s.fragmentShader, '#include <lights_physical_pars_fragment>', `uniform float uThru;\n${swap(THREE.ShaderChunk.lights_physical_pars_fragment,
    'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution ) * ( 1.0 - F );',
    `reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution ) * ( 1.0 - F );
    { float behind = saturate((0.3 - dot(geometryNormal, directLight.direction)) / 1.3), toward = pow(saturate(dot(-geometryViewDir, directLight.direction)), 3.0);
      reflectedLight.directDiffuse += uThru * ${thru.toFixed(3)} * (behind * 0.7 + toward * 0.45) * directLight.color * BRDF_Lambert(material.diffuseContribution * vec3(1.15, 1.15, 0.42)); }`)}`);
}
/** The shadow-pass twin of a leaf material. */
export function leafDepth(map, alphaTest = 0.42) {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('void main() {', `attribute float aWind; ${WIND}\nvoid main() {`).replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        transformed += windAt(instanceMatrix[3].xyz + transformed, aWind);
      #else
        transformed += windAt(transformed, aWind);
      #endif`);
  };
  return mat;
}

/** UV rectangle of a cell in an atlas, [u0, v0, size u, size v]. */
export const LEAF = { elm: [0, 0.5, 0.5, 0.5], beech: [0.5, 0.5, 0.5, 0.5], thorn: [0, 0, 0.5, 0.5], ivy: [0.5, 0, 0.5, 0.5] };
const PLANTS = ['grass1', 'grass2', 'grass3', 'dry1', 'nettle', 'daisy', 'butter', 'poppy', 'dock', 'clover', 'fern', '', 'litter', 'litter2'];
export const PLANT = Object.fromEntries(PLANTS.map((k, i) => [k, [(i % 4) / 4, 1 - (Math.floor(i / 4) + 1) / 4, 0.25, 0.25]]));

const a = new THREE.Vector3(), n = new THREE.Vector3();
/** Collects quads (each a little bent grid) into one geometry. */
export class Cards {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.w = []; this.i = []; }
  /**
   * base: middle of the bottom edge; up, right: unit vectors; w,h: size; cell: atlas rect;
   * normal(p, out): shading normal at a point; tint: [r,g,b]; shade0/1: brightness at the bottom and top;
   * bend: how far the middle bulges along the card's own normal; wind0/1: sway at the bottom and top.
   */
  add({ base, up, right, w, h, cell, normal, tint = [1, 1, 1], shade0 = 1, shade1 = 1, bend = 0.12, nu = 2, nv = 2, wind0 = 0, wind1 = 1, flip = false }) {
    const b = this.p.length / 3, own = n.crossVectors(right, up).normalize().clone();
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const s = i / nu, t = j / nv, d = bend * h * (Math.sin(Math.PI * s) * 0.6 - t * t);
      a.copy(base).addScaledVector(right, (s - 0.5) * w).addScaledVector(up, t * h).addScaledVector(own, d);
      this.p.push(a.x, a.y, a.z);
      normal ? normal(a, n) : n.copy(own);
      n.normalize();
      this.n.push(n.x, n.y, n.z);
      this.uv.push(cell[0] + (flip ? 1 - s : s) * cell[2], cell[1] + t * cell[3]);
      const k = shade0 + (shade1 - shade0) * t;
      this.c.push(tint[0] * k, tint[1] * k, tint[2] * k);
      this.w.push(wind0 + (wind1 - wind0) * t);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = b + j * (nu + 1) + i; this.i.push(q, q + 1, q + nu + 2, q, q + nu + 2, q + nu + 1); }
  }
  /** Shuffle the cards, so that drawing only the first part of them thins the whole plant evenly. */
  shuffle(R, tris) {
    const n = this.i.length / (tris * 3), out = [], order = Array.from({ length: n }, (_, k) => k);
    for (let k = n - 1; k > 0; k--) { const j = Math.floor(R() * (k + 1)); [order[k], order[j]] = [order[j], order[k]]; }
    for (const k of order) for (let q = 0; q < tris * 3; q++) out.push(this.i[k * tris * 3 + q]);
    this.i = out;
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [k, arr, size] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.uv, 2], ['color', this.c, 3], ['aWind', this.w, 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(arr, size));
    g.setIndex(this.i);
    return g;
  }
}
