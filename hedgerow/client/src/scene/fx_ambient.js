// Life in the air: sunlit motes, leaves coming off the trees, smoke on the skyline by day; mist off the canal at night.
import * as THREE from 'three';
import { decor, WATER_Y, BOUNDS } from '@shared/map.js';
import { SITE } from './site.js';
import { floorUnder, rayWorld } from '@shared/physics.js';
import { M, SM, SP, T } from './fx_particles.js';

const R = (a, b) => a + Math.random() * (b - a);
const trees = decor.filter((d) => d.type === 'tree');
// Chimneys in town, then fires somewhere beyond the hedges: x, y, z, size, darkness, seconds between puffs
const PLUMES = [
  ...decor.filter((d) => d.type === 'chimney').map((d) => ({ x: d.x, y: d.y + 1.6, z: d.z, s: 0.5, dark: 0.32, every: 0.55, rise: 0.9, life: 11 })),
  { x: 78, y: 2, z: -58, s: 8, dark: 0.075, every: 1.25, rise: 2.3, life: 34 },
  { x: -84, y: 2, z: 40, s: 7, dark: 0.1, every: 1.4, rise: 1.9, life: 34 },
];

export class Ambient {
  constructor(scene, parts) {
    this.p = parts;
    const n = 260, g = new THREE.BufferGeometry(), a = new Float32Array(n * 3), s = new Float32Array(n);
    for (let i = 0; i < n; i++) { a[i * 3] = Math.random(); a[i * 3 + 1] = Math.random(); a[i * 3 + 2] = Math.random(); s[i] = Math.random(); }
    g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('seed', new THREE.BufferAttribute(s, 1));
    this.motes = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { time: { value: 0 }, eye: { value: parts.cam }, col: { value: new THREE.Color() }, px: { value: 500 } },
      vertexShader: `attribute float seed; uniform float time, px; uniform vec3 eye; varying float a;
        void main() {
          vec3 box = vec3(14.0, 7.0, 14.0), drift = vec3(0.32, -0.05 - seed * 0.06, 0.16) * time + vec3(sin(time * 0.5 + seed * 40.0), sin(time * 0.37 + seed * 71.0) * 0.6, cos(time * 0.43 + seed * 23.0)) * 0.35;
          vec3 p = eye + (fract(position + (drift - eye) / box) - 0.5) * box;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          float d = length(mv.xyz);
          a = smoothstep(7.0, 4.0, d) * smoothstep(0.35, 1.2, d) * (0.3 + 0.7 * pow(0.5 + 0.5 * sin(time * (0.6 + seed) + seed * 90.0), 3.0));
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((0.004 + 0.007 * seed) * px / d, 1.0, 9.0);
        }`,
      fragmentShader: `uniform vec3 col; varying float a; void main() { float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(col * a * smoothstep(0.5, 0.1, r), 1.0); #include <colorspace_fragment>\n }`.replace(' #include', '\n#include'),
    }));
    this.motes.frustumCulled = false; this.motes.renderOrder = 7;
    this.motes.onBeforeRender = (r) => { this.motes.material.uniforms.px.value = r.domElement.height; };
    scene.add(this.motes);
    this.night = null;
    this.t = { leaf: 0, mist: 0, haze: 0 };
  }

  setNight(on) {
    if (this.night === on) return;
    this.night = on;
    this.motes.material.uniforms.col.value.setRGB(...(on ? [0.05, 0.07, 0.08] : [0.42, 0.36, 0.25]));
    for (const p of PLUMES) p.t = 0;
    this.warm = 1;
  }
  clear() { this.warm = 1; }

  update(dt) {
    const c = this.p.cam;
    this.motes.material.uniforms.time.value = this.p.time;
    if (this.warm) { // start with the sky already smoking and the mist already down
      this.warm = 0;
      for (const p of PLUMES) if (!this.night) for (let t = p.every; t < p.life; t += p.every) this.plume(p, t);
      for (let i = 0; i < (this.night ? 24 : 5); i++) this.mist(R(0, 8));
      return;
    }
    if (this.night) { if ((this.t.mist -= dt) < 0) { this.t.mist = 0.42; this.mist(0); } return; }
    for (const p of PLUMES) if ((p.t -= dt) < 0) { p.t = p.every; this.plume(p, 0); }
    if ((this.t.haze -= dt) < 0) { this.t.haze = 2.2; this.mist(0); }
    if ((this.t.leaf -= dt) < 0) {
      this.t.leaf = R(0.25, 0.9);
      const near = trees.filter((t) => Math.hypot(t.x - c.x, t.z - c.z) < 40), t = near[(Math.random() * near.length) | 0];
      if (t) this.leaf(t.x + R(-1.6, 1.6), R(3, 4.6), t.z + R(-1.6, 1.6));
    }
  }

  plume(p, age) {
    const q = this.p.add({
      x: p.x + R(-0.15, 0.15) * p.s, y: p.y, z: p.z + R(-0.4, 0.4) * p.s, vx: 0.5 + p.s * 0.06, vy: p.rise * R(0.85, 1.15), vz: 0.2, life: p.life * R(0.85, 1.1),
      s0: p.s, s1: p.s * R(4, 5.4), grow: 0.7, col: [p.dark, p.dark * 0.96, p.dark * 0.92], a: p.s > 2 ? 0.3 : 0.3, fin: 0.06, fout: 0.25, f: Math.random() < 0.6 ? SM.billow() : SM.wisp(), spin: R(-0.05, 0.05), wind: 0.7, drag: 0.02,
    });
    if (q && age) { q.t = age; q.x += (q.vx + this.p.wind.x * 0.7) * age; q.y += q.vy * age; q.z += (q.vz + this.p.wind.z * 0.7) * age; }
  }
  leaf(x, y, z) {
    const floor = floorUnder(x, y, z, 0.02) + 0.015, f = Math.random() < 0.7 ? SP.leaf : SP.leaf + 1;
    const p = this.p.add({ x, y, z, vy: -0.7, life: R(7, 10), s0: R(0.055, 0.085), tex: T.sprite, f, mode: M.tumble, a: 1, fin: 0.03, fout: 0.85, col: [1, 1, 1], floor: -9, rot: 0 });
    if (!p) return;
    const w = R(1.4, 2.6), s = R(0, 6), yaw = R(-1, 1);
    p.ry = s;
    p.step = (q, h) => {
      if (q.y <= floor) { q.y = floor; q.rot = -1.5; q.vx = q.vz = q.vy = 0; return true; }
      const t = q.t * w + s;
      q.vx = 0.5 + Math.cos(t) * 0.9; q.vz = 0.25 + Math.sin(t * 0.7) * 0.6; q.vy = -0.55 - 0.45 * Math.abs(Math.sin(t));
      q.rot = -1.4 + Math.sin(t) * 0.9; q.ry += yaw * 2 * h; q.seed += h * 1.3;
      return true;
    };
  }
  /** Mist at night (thick over the water), the faintest dust haze by day. */
  mist(age) {
    const c = this.p.cam, night = this.night;
    for (let tries = 0; tries < 6; tries++) {
      const a = R(0, 6.28), d = R(4, 30);
      const canal = night && Math.random() < 0.6;
      const x = canal ? R(...SITE.mist) : c.x + Math.cos(a) * d, z = canal && SITE.river ? R(-3, 4) : c.z + Math.sin(a) * d;
      if (Math.abs(x) > BOUNDS.x || Math.abs(z) > BOUNDS.z) continue;
      const f = floorUnder(x, 0.5, z, 0.05), wet = f < -1;
      if (canal && !wet) continue;
      const base = wet ? WATER_Y : 0;
      if (rayWorld(x, base + 0.6, z, 0, 1, 0, 9) < 9) continue; // not indoors
      const s = R(3.5, 6);
      const q = this.p.add({
        x, y: base + R(0.25, 0.7), z, life: R(11, 16), s0: s, s1: s * 1.5, asp: 0.45, rot: R(-0.15, 0.15), spin: R(-0.01, 0.01), a: night ? (wet ? 0.34 : 0.2) : 0.05, fin: 0.3, fout: 0.55, f: SM.wisp(),
        col: night ? [0.62, 0.72, 0.74] : [0.62, 0.55, 0.42], wind: 0.6, plane: [0, 1, 0, base], soft: 0.7,
      });
      if (q) q.t = age;
      return;
    }
  }
}
