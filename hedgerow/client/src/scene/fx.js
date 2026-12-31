// Short-lived effects: tracers, muzzle flashes, impacts by surface, water, blood, grenades, explosions, the bell.
// Everything soft goes through one sorted, instanced particle draw (fx_particles.js); marks are in
// fx_decals.js, flying chips and grenades are instanced meshes, drifting air is fx_ambient.js.
import * as THREE from 'three';
import { WATER_Y, lamps } from '@shared/map.js';
import { floorUnder, rayWorld, rayHit } from '@shared/physics.js';
import { model, preload } from './assets.js';
import { state, isCoop } from '../state.js';
import { sfx, ambience, earHeight } from '../audio.js';
import { Particles, T, SP, SM, M } from './fx_particles.js';
import { Decals } from './fx_decals.js';
import { Ambient } from './fx_ambient.js';
import { surfaceAt } from './fx_surface.js';

preload('fx_grenade');
const R = (a, b) => a + Math.random() * (b - a);
const O = new THREE.Object3D(), V = new THREE.Vector3(), COL = new THREE.Color(), UPV = new THREE.Vector3(0, 1, 0);
const CHIPS = 220, NADES = 12, TAU = Math.PI * 2;
const lin = (hex) => COL.set(hex).toArray();
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

/** A lump of broken stone: an icosahedron knocked out of round. */
function chipGeometry() {
  const g = new THREE.IcosahedronGeometry(0.5, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    V.fromBufferAttribute(p, i);
    const n = Math.sin(V.x * 7.1 + V.y * 3.3) * Math.cos(V.z * 6.7 - V.x * 2.9);
    V.multiplyScalar(0.8 + 0.34 * n);
    V.y = Math.max(-0.3, Math.min(0.32, V.y)); // a couple of split faces
    p.setXYZ(i, V.x, V.y, V.z);
  }
  g.computeVertexNormals();
  return g;
}

export class Fx {
  constructor(scene) {
    this.scene = scene;
    this.parts = new Particles(scene);
    this.decals = new Decals(scene);
    this.ambient = new Ambient(scene, this.parts);

    this.chips = [];
    this.chipMesh = new THREE.InstancedMesh(chipGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.93 }), CHIPS);
    this.chipMesh.setColorAt(0, COL.set(1, 1, 1));
    this.nades = new Map();
    const src = model('fx_grenade')?.scene.getObjectByProperty('isMesh', true);
    this.nadeMesh = new THREE.InstancedMesh(src ? src.geometry : new THREE.SphereGeometry(0.04), src ? src.material : new THREE.MeshStandardMaterial(), NADES);
    for (const m of [this.chipMesh, this.nadeMesh]) { m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.count = 0; scene.add(m); }

    this.light = new THREE.PointLight(0xffa050, 0, 16, 1.7);
    this.lightDecay = 20;
    scene.add(this.light);
    this.waves = [0, 1].map(() => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 96, 6, true).translate(0, 0.5, 0), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { k: { value: 0 }, r: { value: 1 }, col: { value: new THREE.Color() } },
        vertexShader: `varying vec2 q; varying float face; varying vec3 w; uniform float k, r;
          void main() { q = vec2(uv.x, uv.y); vec3 p = position; float y = uv.y;
            float ripple = sin(uv.x * 50.265 + k * 30.0) * 0.02 + sin(uv.x * 113.1 - k * 21.0) * 0.012;
            p.xz *= 1.0 - y * y * 0.12 + ripple * y + sin(y * 9.0 - k * 26.0) * 0.012;
            vec4 mv = modelViewMatrix * vec4(p, 1.0); w = (modelMatrix * vec4(p, 1.0)).xyz;
            face = abs(dot(normalize(mv.xyz), normalize(normalMatrix * normal))); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `varying vec2 q; varying float face; varying vec3 w; uniform float k, r; uniform vec3 col;
          float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
          float n(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
          void main() {
            vec2 p = vec2(w.x + w.z * 0.7, w.y * 1.8 - k * 2.0) * 1.3 + vec2(0.0, atan(w.x, w.z));
            float m = n(p) * 0.5 + n(p * 2.3) * 0.3 + n(p * 5.1) * 0.2;
            float crest = exp(-pow((q.y - 0.32 - 0.08 * sin(p.x * 2.0)) * 5.5, 2.0));
            float a = (smoothstep(0.3, 0.8, m) * 0.4 + crest * smoothstep(0.25, 0.7, m) * 0.5) * smoothstep(1.0, 0.45, q.y) * smoothstep(0.0, 0.12, q.y) * smoothstep(0.04, 0.45, face) * pow(1.0 - k, 1.4);
            gl_FragColor = vec4(col * (0.75 + 0.6 * crest * m), a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }));
      m.visible = false; m.frustumCulled = false; m.renderOrder = 5; m.userData.t = 9;
      scene.add(m);
      return m;
    });
    this.lightT = 0;
    this.shots = 0;
    this.lampNear = [];
    this.setNight(false);
  }

  /** Switches the ambient layer (motes and leaves, or mist). Called by itself when the mode changes. */
  setNight(on) {
    if (this.night === on) return;
    this.night = on;
    this.parts.clear();
    this.ambient.setNight(on);
    this.lightT = 0;
  }
  /** Optional: scene depth (without these particles) for true soft intersections. */
  setDepth(t, near, far, w, h) { this.parts.setDepth(t, near, far, w, h); }

  clear() {
    this.parts.clear(); this.decals.clear(); this.ambient.clear();
    this.chips.length = 0; this.chipMesh.count = 0;
    this.nades.clear(); this.nadeMesh.count = 0;
    for (const w of this.waves) { w.visible = false; w.userData.t = 9; }
    this.light.intensity = 0;
  }

  /** Read sun and sky from the scene so smoke sits in the same light as the town. */
  readLight() {
    const u = this.parts.uniforms;
    let sun = null, hemi = null;
    for (const o of this.scene.children) {
      if (o.isDirectionalLight && o.visible && (!sun || o.intensity > sun.intensity)) sun = o;
      if (o.isHemisphereLight && o.visible) hemi = o;
    }
    if (sun) {
      u.uFxSun.value.copy(sun.position).sub(sun.target.position).normalize();
      u.uSun.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
    }
    const env = this.scene.environment ? this.scene.environmentIntensity ?? 1 : 0;
    u.uSky.value.setRGB(...(this.night ? [0.03, 0.045, 0.06] : [0.5, 0.56, 0.64])).multiplyScalar(env);
    u.uGround.value.setRGB(...(this.night ? [0.015, 0.018, 0.02] : [0.3, 0.27, 0.21])).multiplyScalar(env);
    if (hemi) {
      u.uSky.value.add(COL.copy(hemi.color).multiplyScalar(hemi.intensity / Math.PI));
      u.uGround.value.add(COL.copy(hemi.groundColor).multiplyScalar(hemi.intensity / Math.PI));
    }
  }
  /** Light at a spot: does the sun reach it, how close is a street lamp. */
  lit(x, y, z) {
    const s = this.parts.uniforms.uFxSun.value;
    let lamp = 0;
    if (this.night) for (const l of lamps) { const d = (l.x - x) ** 2 + (l.y - y) ** 2 + (l.z - z) ** 2; if (d < 90) lamp += 2.2 / (2.5 + d); }
    return { sun: rayWorld(x, y, z, s.x, s.y, s.z, 40) < 40 ? 0.12 : 1, lamp };
  }
  far(x, z) { const c = this.parts.cam; return Math.hypot(x - c.x, z - c.z); }

  // ---------------------------------------------------------------- solid bits
  chip(x, y, z, v, s, long, col, life = 2.5, smoke = 0) {
    if (this.chips.length >= CHIPS) this.chips.shift();
    this.chips.push({ x, y, z, vx: v[0], vy: v[1], vz: v[2], s, long, r: col[0], g: col[1], b: col[2], t: life * R(0.7, 1.2), a: R(0, 6), e: R(0, 6), wa: R(-22, 22), we: R(-22, 22), rest: false, floor: null, smoke, st: 0 });
  }
  stepChips(dt) {
    let n = 0;
    const L = this.chips;
    for (const c of L) {
      if ((c.t -= dt) <= 0) continue;
      L[n] = c;
      if (!c.rest) {
        c.vy -= 11 * dt;
        const v = Math.hypot(c.vx, c.vy, c.vz), step = v * dt;
        if (step > 1e-4) {
          const t = rayWorld(c.x, c.y, c.z, c.vx / v, c.vy / v, c.vz / v, step + c.s * 0.35);
          if (t < step + c.s * 0.35) {
            const f = Math.max(0, t - c.s * 0.35) / v;
            c.x += c.vx * f; c.y += c.vy * f; c.z += c.vz * f;
            const { nx, ny, nz } = rayHit, d = c.vx * nx + c.vy * ny + c.vz * nz;
            const b = R(1.2, 1.45);
            c.vx = (c.vx - b * d * nx) * 0.62; c.vy = (c.vy - b * d * ny) * 0.62; c.vz = (c.vz - b * d * nz) * 0.62;
            c.wa *= 0.6; c.we *= 0.6;
            if (ny > 0.5 && Math.abs(c.vy) < 0.55) { c.rest = true; c.a = Math.round(c.a / Math.PI) * Math.PI + 0.1; if (c.long > 1.5) c.e = R(-0.1, 0.1); }
          } else { c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; }
          if (c.y < WATER_Y && c.y > WATER_Y - 0.4 && c.vy < 0) { this.ripple(c.x, c.z, 0.35 + c.s * 4, 0.7); c.t = 0; }
        }
        c.a += c.wa * dt; c.e += c.we * dt;
        if (c.smoke && (c.st -= dt) < 0 && v > 2) {
          c.st = 0.035;
          this.parts.add({ x: c.x, y: c.y, z: c.z, life: R(0.6, 1.1), s0: 0.12, s1: 0.5, a: 0.3, f: SM.dust(), col: [0.16, 0.14, 0.12], wind: 0.6, sun: 1 });
        }
      }
      const s = c.s * Math.min(1, c.t * 2.5);
      O.position.set(c.x, c.y, c.z); O.rotation.set(c.a, c.a * 0.7, c.e);
      if (c.long > 1.5) O.scale.set(s * 0.22, s * 0.16, s * c.long); else O.scale.set(s, s * 0.75, s * c.long);
      O.updateMatrix();
      this.chipMesh.setMatrixAt(n, O.matrix); this.chipMesh.setColorAt(n, COL.setRGB(c.r, c.g, c.b));
      n++;
    }
    L.length = n;
    this.chipMesh.count = n;
    if (n) { this.chipMesh.instanceMatrix.needsUpdate = true; this.chipMesh.instanceColor.needsUpdate = true; }
  }

  // ---------------------------------------------------------------- soft bits
  /** A generic burst of coloured mist and drops (the Drowned coming apart). */
  puff(x, y, z, n, color, speed, size, life, grav = 6, up = 0) {
    const c = lin(color), l = this.lit(x, y, z), big = size * 9;
    for (let i = 0; i < Math.ceil(n / 3); i++) {
      const a = R(0, TAU), v = speed * R(0.1, 0.4);
      this.parts.add({ x: x + R(-0.2, 0.2), y: y + R(-0.5, 0.4), z: z + R(-0.2, 0.2), vx: Math.cos(a) * v, vy: R(-0.2, 0.7) + up * 0.4, vz: Math.sin(a) * v, life: life * R(1, 1.9), s0: big * 0.5, s1: big * R(1.2, 2), a: 0.55, tex: i % 2 ? T.sprite : T.smoke, f: i % 2 ? SP.blood : SM.dust(), col: mul(c, i % 2 ? 0.5 : 0.7), drag: 3, g: grav * 0.12, fout: 0.2, ...l });
    }
    for (let i = 0; i < n; i++) this.drop(x, y + R(-0.4, 0.5), z, speed * R(0.4, 1.1), mul(c, 0.55), size * 0.35, l);
  }
  drop(x, y, z, v, col, s, l) {
    const a = R(0, TAU), u = R(-0.3, 1);
    this.parts.add({ x, y, z, vx: Math.cos(a) * v, vy: u * v + 0.6, vz: Math.sin(a) * v, life: R(0.4, 0.75), s0: s * R(0.6, 1.2), a: 0.95, tex: T.sprite, f: SP.streak, mode: M.axis, len: -0.028, col, g: 9.8, drag: 0.6, fout: 0.75, fin: 0.01, ...l });
  }
  spark(x, y, z, n, v, em = 5) {
    const a = R(0, TAU), u = Math.random(), r = Math.sqrt(1 - u * u) * 0.9;
    // half-sphere round n
    V.set(Math.cos(a) * r, Math.sin(a) * r, u).applyQuaternion(O.quaternion.setFromUnitVectors(V.set(0, 0, 1), n));
    this.parts.add({ x, y, z, vx: V.x * v, vy: V.y * v, vz: V.z * v, life: R(0.12, 0.4), s0: R(0.006, 0.011), tex: T.sprite, f: SP.streak, mode: M.axis, len: -0.022, em, emP: 0.8, col: [1, R(0.42, 0.66), R(0.12, 0.3)], g: 9, drag: 2.2, floor: floorUnder(x, y + 0.05, z, 0.01) + 0.01 });
  }
  ripple(x, z, size, life, wait = 0, a = 0.5) {
    const l = this.lit(x, 0.2, z);
    this.parts.add({ x, y: WATER_Y + 0.012, z, life, wait, s0: size * 0.12, s1: size, grow: 0.9, a, tex: T.sprite, f: SP.ripple, mode: M.flat, rot: R(0, 6), col: this.night ? [0.7, 0.8, 0.85] : [0.85, 0.86, 0.8], fin: 0.04, fout: 0.15, ...l });
  }
  /** Something fast went into the canal. */
  splash(x, z, k = 1) {
    const l = this.lit(x, 0.2, z), y = WATER_Y, col = [0.72, 0.76, 0.72], plane = [0, 1, 0, y - 0.01];
    for (let i = 0; i < 2; i++) this.parts.add({ x: x + R(-0.03, 0.03) * k, y: y + 0.24 * k, z, vy: 0.9 * Math.sqrt(k), life: 0.42 * Math.sqrt(k), s0: 0.18 * k, s1: 0.5 * k, grow: 3, asp: 1.9, rot: R(-0.12, 0.12), a: 1, tex: T.sprite, f: SP.sheet, col, g: 3.5, fin: 0.04, fout: 0.25, plane, soft: 0.02, ...l });
    this.parts.add({ x, y: y + 0.2 * k, z, vy: 1.6 * Math.sqrt(k), life: 0.6 * Math.sqrt(k), s0: 0.15 * k, s1: 0.75 * k, grow: 2, a: 0.85, tex: T.sprite, f: SP.spray, col, g: 6, fout: 0.3, plane, soft: 0.02, ...l });
    this.parts.add({ x, y: y + 0.12 * k, z, vy: 0.25, life: 1.1 * Math.sqrt(k), s0: 0.2 * k, s1: 0.9 * k, a: 0.5, f: SM.wisp(), col: [0.8, 0.84, 0.84], wind: 0.5, plane, soft: 0.15 * k, ...l });
    for (let i = 0; i < 9 * Math.min(4, k); i++) {
      const a = R(0, TAU), v = R(0.3, 1.3) * Math.sqrt(k);
      this.parts.add({ x, y: y + 0.03, z, vx: Math.cos(a) * v, vy: R(1.4, 3.6) * Math.sqrt(k), vz: Math.sin(a) * v, life: R(0.45, 0.75) * Math.sqrt(k), s0: R(0.008, 0.02) * Math.sqrt(k), a: 0.8, tex: T.sprite, f: SP.streak, mode: M.axis, len: -0.03, col: [0.8, 0.84, 0.82], g: 9.8, fout: 0.8, fin: 0.02, plane, ...l });
    }
    this.ripple(x, z, 1.1 * k, 1.3); this.ripple(x, z, 1.7 * k, 2, 0.16, 0.36); this.ripple(x, z, 2.3 * k, 2.8, 0.36, 0.24);
  }

  tracer(from, to) {
    V.set(to[0] - from.x, to[1] - from.y, to[2] - from.z);
    const d = V.length(), c = this.parts.cam;
    if (d < 0.01) return;
    V.multiplyScalar(1 / d);
    // where it goes into the water
    if (from.y > WATER_Y && to[1] < WATER_Y) {
      const t = (WATER_Y - from.y) / V.y, x = from.x + V.x * t, z = from.z + V.z * t;
      if (this.far(x, z) < 60) this.splash(x, z, R(1.5, 2.2));
      sfx('plip', { x, y: WATER_Y, z }, undefined, 34);
    }
    // someone else's round passing your head
    const along = Math.max(0, Math.min(d, (c.x - from.x) * V.x + (c.y - from.y) * V.y + (c.z - from.z) * V.z));
    const px = from.x + V.x * along, py = from.y + V.y * along, pz = from.z + V.z * along, miss = Math.hypot(px - c.x, py - c.y, pz - c.z);
    if (along > 4 && miss < 2.6) sfx('whizz', { x: px, y: py, z: pz }, miss, 20);
    if (d < 3) return;
    const hot = this.shots++ % 3 === 0 ? 1 : 0.5, speed = 260, len = Math.min(7, d * 0.4), start = Math.min(1.2, d * 0.15);
    const mk = (s0, em, col, l) => {
      const p = this.parts.add({ x: from.x, y: from.y, z: from.z, vx: V.x * speed, vy: V.y * speed, vz: V.z * speed, life: 9, s0, tex: T.sprite, f: SP.streak, mode: M.axis, len: l, em, emP: 0, col, fin: 1e-6, fout: 1 });
      if (!p) return;
      const { x, y, z } = from, vx = V.x, vy = V.y, vz = V.z;
      let at = start;
      p.step = (q, h) => { at += speed * h * (at === start ? 0.4 : 1); const b = Math.min(at, d), a = Math.max(0, at - l); if (a >= d) return false; const m = (a + b) / 2; q.x = x + vx * m; q.y = y + vy * m; q.z = z + vz * m; q.len = Math.max(0.05, b - a); q.vx = vx * 1e-3; q.vy = vy * 1e-3; q.vz = vz * 1e-3; return true; };
    };
    mk(0.014, 5 * hot, [1, 0.72, 0.36], len);
    mk(0.075, 0.42 * hot, [1, 0.42, 0.12], len * 1.1);
  }

  /** kind: 1 wall, 2 body. n: the surface normal from the shooter's own ray. */
  impact(p, kind, n, wet) {
    const [x, y, z] = p, dist = this.far(x, z), few = dist > 38 ? 0.4 : dist > 18 ? 0.7 : 1;
    if (kind === 2) return this.blood(x, y, z, wet, few);
    if (kind !== 1 || !n || !(n.x || n.y || n.z)) return;
    const s = surfaceAt(x, y, z, n);
    if (!s) return;
    if (y < WATER_Y) { // on the canal bed: all you see is stirred-up mud
      if (dist < 30) this.parts.add({ x, y: y + 0.1, z, life: 2, s0: 0.2, s1: 0.8, a: 0.3, f: SM.wisp(), col: s.dust, ...this.lit(x, 0, z) });
      return;
    }
    const N = V.clone().set(n.x, n.y, n.z), l = this.lit(x + n.x * 0.05, y + n.y * 0.05, z + n.z * 0.05), k = s.kind, plane = [n.x, n.y, n.z, x * n.x + y * n.y + z * n.z - 0.005];
    const at = (o) => ({ x: x + n.x * o, y: y + n.y * o, z: z + n.z * o });
    const dir = (v, spread) => ({ vx: n.x * v + R(-spread, spread), vy: n.y * v + R(-spread, spread) + 0.25, vz: n.z * v + R(-spread, spread) });
    const puff = (v, spread, s0, s1, life, a, col, f, o = {}) => this.parts.add({ ...at(0.04), ...dir(v, spread), life, s0, s1, a, f, col, drag: 4.5, g: 0.25, wind: 0.35, grow: 2.2, fin: 0.03, fout: 0.12, spin: R(-0.6, 0.6), plane, soft: 0.1, ...l, ...o });
    const chips = (c, sMin, sMax, long, col, v, life) => { for (let i = 0; i < c * few; i++) { const w = R(0.35, 1) * v, j = v * 0.45; this.chip(x + n.x * 0.03, y + n.y * 0.03, z + n.z * 0.03, [n.x * w + R(-j, j), n.y * w + R(-j, j) + 1, n.z * w + R(-j, j)], R(sMin, sMax), long, mul(col, R(0.7, 1.15)), life); } };
    const burst = (cell, s0, s1, life, col, a = 0.95) => this.parts.add({ ...at(0.06), vx: n.x * 1.6, vy: n.y * 1.6 + 0.5, vz: n.z * 1.6, life, s0, s1, a, tex: T.sprite, f: cell, col, g: 5, drag: 2, grow: 3, fin: 0.02, fout: 0.3, ...l });

    if (k === 'stone' || k === 'plaster' || k === 'brick') {
      const soft = k === 'plaster' ? 1.35 : 1;
      puff(4, 0.5, 0.07, 0.62 * soft, 0.65, 0.9, s.dust, SM.dust()); // the jet straight out
      puff(2.2, 0.7, 0.1, 0.85 * soft, 1.1, 0.65, s.dust, SM.dust());
      for (let i = 0; i < 2 * few; i++) puff(0.8, 0.5, 0.12, R(0.7, 1) * soft, R(1.4, 2.4), 0.3, s.dust, i ? SM.wisp() : SM.billow()); // hangs about
      burst(SP.clods, 0.08, 0.5, 0.3, mul(s.dust, 0.85), 0.8);
      chips(k === 'plaster' ? 5 : 7, 0.008, 0.028, 1.1, s.dust, 3.6, 2.4);
      if (k === 'stone') { for (let i = 0; i < 2 * few; i++) this.spark(x, y, z, N, R(3, 7), 1.6); this.pop(x, y, z, n, 0.16, 2.2); }
      if (Math.random() < 0.16 && k === 'stone') sfx('ricochet', { x, y, z }, undefined, 45);
    } else if (k === 'wood') {
      burst(SP.splinters, 0.08, 0.55, 0.32, mul([0.62, 0.45, 0.27], 1), 1);
      puff(2.2, 0.4, 0.05, 0.34, 0.6, 0.5, mul(s.dust, 1.1), SM.dust());
      puff(0.7, 0.3, 0.08, 0.5, 1.2, 0.22, mul(s.dust, 1.1), SM.wisp());
      chips(8, 0.03, 0.075, 2.2, [0.55, 0.39, 0.22], 3.4, 3);
    } else if (k === 'metal') {
      this.pop(x, y, z, n, 0.34, 7);
      for (let i = 0; i < 16 * few; i++) this.spark(x, y, z, N, R(4, 13), 6);
      puff(1.2, 0.3, 0.04, 0.32, 0.7, 0.32, [0.3, 0.29, 0.28], SM.wisp());
      this.glow(V.set(x + n.x * 0.2, y + n.y * 0.2, z + n.z * 0.2), 3);
      if (Math.random() < 0.4) sfx('ricochet', { x, y, z }, undefined, 45);
    } else if (k === 'dirt' || k === 'grass') {
      const up = n.y > 0.5, dark = mul(s.dust, 0.75);
      for (let i = 0; i < 2; i++) this.parts.add({ ...at(0.12), vx: n.x * 1.5 + R(-0.3, 0.3), vy: up ? R(2.4, 3.6) : 1.4, vz: n.z * 1.5 + R(-0.3, 0.3), life: R(0.5, 0.75), s0: 0.12, s1: R(0.45, 0.65), asp: up ? 1.7 : 1, rot: up ? R(-0.2, 0.2) : R(0, 6), a: 0.9, f: SM.dust(), col: dark, g: 7, drag: 1.5, grow: 3, fin: 0.03, fout: 0.25, plane, soft: 0.08, ...l });
      burst(SP.clods, 0.12, 0.75, 0.5, mul(dark, 0.8), 1);
      puff(0.8, 0.5, 0.2, 0.95, 1.7, 0.34, s.dust, SM.dust());
      chips(8, 0.012, 0.04, 1.2, mul(dark, 0.7), 4, 2.4);
      if (k === 'grass') chips(3, 0.03, 0.06, 2.2, [0.1, 0.16, 0.04], 2.6, 2);
    } else if (k === 'cloth') {
      puff(1.5, 0.3, 0.06, 0.4, 0.8, 0.6, s.dust, SM.dust());
      puff(0.5, 0.3, 0.1, 0.6, 1.5, 0.3, s.dust, SM.wisp());
      burst(SP.clods, 0.05, 0.3, 0.35, mul(s.dust, 0.9), 0.9);
      for (let i = 0; i < 5 * few; i++) this.drop(x + n.x * 0.04, y, z + n.z * 0.04, R(0.3, 1), s.dust, 0.012, l); // sand running out
    } else { // hay and hedges: bits of stalk and leaf
      const leaf = k === 'leaf';
      chips(9, 0.04, 0.09, 2.6, leaf ? [0.09, 0.15, 0.035] : [0.5, 0.38, 0.16], 2.4, 2.6);
      puff(0.9, 0.4, 0.1, 0.55, 1, leaf ? 0.16 : 0.4, leaf ? [0.2, 0.22, 0.12] : s.dust, SM.dust());
      for (let i = 0; leaf && i < 5 * few; i++) this.parts.add({ ...at(0.05), ...dir(R(0.4, 1.4), 0.7), life: R(1, 2), s0: R(0.04, 0.07), tex: T.sprite, f: SP.leaf + 1, mode: M.tumble, rot: R(0, 6), spin: R(-7, 7), col: [0.5, 0.75, 0.4], g: 1.6, drag: 2.4, fout: 0.8, floor: 0.02, ...l });
    }
    this.decals.hole(x, y, z, N, s);
    sfx('strike', { x, y, z }, k, 26);
  }
  /** A pinprick of light where metal or flint is struck. */
  pop(x, y, z, n, size, em) {
    const c = this.parts.cam, d = Math.hypot(c.x - x, c.y - y, c.z - z) || 1, k = size * 0.55 / d, q = { x: x + n.x * 0.03 + (c.x - x) * k, y: y + n.y * 0.03 + (c.y - y) * k, z: z + n.z * 0.03 + (c.z - z) * k }; // towards the eye, clear of the wall
    this.parts.add({ ...q, life: 0.05, s0: size, tex: T.sprite, f: SP.spark, em, col: [1, 0.72, 0.4], fin: 1e-6, fout: 1 });
  }
  blood(x, y, z, wet, few) {
    const l = this.lit(x, y, z), c = wet ? [0.05, 0.085, 0.055] : [0.13, 0.008, 0.007];
    for (let i = 0; i < 2; i++) this.parts.add({ x, y, z, vx: R(-0.6, 0.6), vy: R(-0.1, 0.6), vz: R(-0.6, 0.6), life: R(0.28, 0.45), s0: 0.08, s1: i ? 0.5 : 0.34, grow: 3, a: 0.85, tex: T.sprite, f: SP.blood, col: mul(c, 1.3), g: 1.5, drag: 3, fin: 0.02, fout: 0.2, ...l });
    this.parts.add({ x, y, z, vy: 0.15, life: 0.8, s0: 0.12, s1: 0.55, a: 0.3, f: SM.wisp(), col: c, drag: 2, ...l });
    for (let i = 0; i < 8 * few; i++) this.drop(x, y, z, R(0.6, 2.6), c, 0.014, l);
  }

  // ---------------------------------------------------------------- guns
  flash(p, size = 0.55) {
    const c = this.parts.cam, d = V.copy(p).sub(c).length() || 1, l = this.lit(p.x, p.y, p.z);
    const add = (o) => this.parts.add({ x: p.x, y: p.y, z: p.z, tex: T.sprite, fin: 1e-6, fout: 0.6, ...o });
    add({ life: 0.05, s0: size * R(1.1, 1.7), f: (Math.random() * 4) | 0, em: 4.5, emP: 0.6, col: [1, 0.66, 0.3] });
    add({ life: 0.035, s0: size * 0.2, f: SP.glow, em: 6, col: [1, 0.86, 0.6] });
    add({ life: 0.075, s0: size * R(1.9, 2.6), f: SP.glow, em: 0.3, col: [1, 0.45, 0.14] });
    if (d < 45) for (let i = 0; i < 3; i++) this.muzzleSmoke(p, l, 1);
    if (d < 25) for (let i = 0; i < 3; i++) this.spark(p.x, p.y, p.z, UPV, R(1, 5), 4);
    this.flare(p, 16, 26);
  }
  muzzleSmoke(p, l, k) {
    this.parts.add({ x: p.x + R(-0.04, 0.04), y: p.y + R(-0.03, 0.04), z: p.z + R(-0.04, 0.04), vx: R(-0.5, 0.5), vy: R(0.1, 0.5), vz: R(-0.5, 0.5), life: R(0.7, 1.6), s0: 0.07, s1: R(0.45, 0.8), a: 0.26 * k, f: Math.random() < 0.5 ? SM.wisp() : SM.billow(), col: [0.6, 0.59, 0.57], drag: 2.5, wind: 0.7, fin: 0.05, fout: 0.1, g: -0.25, ...l });
  }
  /** Light from a muzzle. main.js calls this for your own shots, so it leaves a curl of smoke too. */
  glow(p, power) {
    if (power >= 8 && power < 12) { const l = this.lit(p.x, p.y, p.z); this.muzzleSmoke(p, l, 0.55); this.muzzleSmoke(p, l, 0.4); }
    this.flare(p, power, 26);
  }
  flare(p, power, decay) {
    if (power < this.light.intensity) return;
    this.light.position.copy(p); this.light.intensity = power; this.lightDecay = decay;
    this.light.distance = power > 100 ? 34 : 16;
  }

  // ---------------------------------------------------------------- grenades
  boom(x, y, z) {
    const P = this.parts, near = this.far(x, z), few = near > 45 ? 0.6 : 1;
    const fy = floorUnder(x, y + 0.2, z, 0.05), ground = Number.isFinite(fy) ? fy : 0, wet = ground < WATER_Y, base = wet ? WATER_Y : ground;
    const s = surfaceAt(x, ground, z, { x: 0, y: 1, z: 0 }, 2), l = this.lit(x, Math.max(y, base) + 1.2, z);
    const low = y - base < 1.2, plane = [0, 1, 0, base - 0.02], cy = Math.max(y, base) + 0.35;
    const dust = s?.dust || [0.3, 0.27, 0.22], soil = s && (s.kind === 'dirt' || s.kind === 'grass'), dark = soil ? mul(dust, 0.62) : mul(dust, 0.5);
    // Puffs can't pass through walls: how far is it clear each way?
    const room = Array.from({ length: 12 }, (_, i) => rayWorld(x, cy, z, Math.cos((i / 12) * TAU), 0, Math.sin((i / 12) * TAU), 9));
    const reach = (a, want) => Math.min(want, Math.max(0.2, room[Math.floor(((a % TAU) / TAU) * 12)] - 0.7));
    const ceil = rayWorld(x, cy, z, 0, 1, 0, 9);
    // things that travel d metres and stop, by drag
    const out = (a, d, drag) => ({ vx: Math.cos(a) * d * drag, vz: Math.sin(a) * d * drag, drag });

    // 0-80 ms: the flash
    const add = (o) => P.add({ x, y: cy, z, key: 1, ...o });
    add({ life: 0.07, s0: 7, tex: T.sprite, f: 3, em: 16, emP: 0.5, col: [1, 0.8, 0.5], fin: 1e-6, fout: 1 });
    add({ life: 0.16, s0: 13, tex: T.sprite, f: SP.glow, em: 1.5, col: [1, 0.55, 0.22], fin: 1e-6, fout: 1 });
    this.flare(V.set(x, cy + 0.9, z), 420, 8);
    // 0-0.9 s: fire, rolling over into black smoke
    for (let i = 0; i < (wet ? 1 : 5); i++) { // the canal swallows most of it
      const a = (i / 5) * TAU + R(-0.4, 0.4), d = i ? reach(a, R(0.7, 1.5)) : 0;
      add({ x: x + Math.cos(a) * d * 0.4, y: cy + R(0, 0.5) + (i ? 0 : 0.35), z: z + Math.sin(a) * d * 0.4, ...out(a, d, 5), vy: Math.min(ceil - 1, R(0.8, 2.2)), wait: i ? R(0, 0.045) : 0, life: R(0.95, 1.5), s0: R(3.4, 4.4), s1: R(5, 6.4), a: 0.96, tex: T.fire, f: 2, f1: 31, em: 3.6, emP: 0.9, col: [0.11, 0.095, 0.085], fin: 0.01, fout: 0.75, rot: R(-0.6, 0.6), spin: R(-0.3, 0.3), plane, soft: 0.6, ...l });
    }
    for (let i = 0; i < (wet ? 6 : 30) * few; i++) this.spark(x, cy, z, UPV, R(6, 18), 3);

    if (wet) { // a column of canal instead of earth
      this.splash(x, z, 7);
      for (let i = 0; i < 16; i++) add({ x: x + R(-0.7, 0.7), y: WATER_Y + 0.6, z: z + R(-0.5, 0.5), vx: R(-0.8, 0.8), vy: R(4, 11), vz: R(-0.8, 0.8), life: R(1, 1.8), s0: 1, s1: R(2.6, 4), asp: 1.5, rot: R(-0.2, 0.2), a: 0.8, tex: i % 2 ? T.smoke : T.sprite, f: i % 2 ? SM.dust() : i % 8 ? SP.sheet : SP.spray, col: [0.68, 0.72, 0.68], g: 9, drag: 0.5, fout: 0.4, plane, soft: 0.3, ...l });
      for (let i = 0; i < 8; i++) { const a = R(0, TAU); add({ y: WATER_Y + 0.5, ...out(a, reach(a, R(1.5, 3.5)), 2), vy: 0.5, life: R(2, 3.6), s0: 1.2, s1: R(3, 4.5), a: 0.4, f: SM.wisp(), col: [0.75, 0.79, 0.8], wind: 0.6, plane, soft: 0.6, ...l }); }
    } else if (low) {
      // 0.03-1.8 s: earth thrown up in a ragged cone, falling back
      for (let i = 0; i < 16 * few; i++) {
        const a = R(0, TAU), v = R(0.2, 1), up = Math.min(R(6, 14) * (1.15 - v * 0.6), Math.max(1, ceil * 2.2)), r = reach(a, 3) / 3;
        add({ x: x + Math.cos(a) * v * 0.5 * r, y: base + 0.35, z: z + Math.sin(a) * v * 0.5 * r, vx: Math.cos(a) * v * 3 * r, vy: up, vz: Math.sin(a) * v * 3 * r, wait: R(0.01, 0.06), life: R(1.1, 1.9), s0: 0.7, s1: R(2.2, 3.6), grow: 1.7, asp: R(1.2, 1.7), rot: -Math.cos(a) * v * 0.25, a: 0.95, f: SM.dust(), col: mul(dark, R(0.7, 1.2)), g: 10, drag: 1.1, fin: 0.03, fout: 0.45, plane, soft: 0.4, ...l });
      }
      for (let i = 0; i < 7 * few; i++) add({ x: x + R(-0.3, 0.3), y: base + 0.6, z: z + R(-0.3, 0.3), vx: R(-3.4, 3.4), vy: R(3, 10), vz: R(-3.4, 3.4), life: R(0.8, 1.4), s0: 0.4, s1: R(1.2, 2.3), a: 0.9, tex: T.sprite, f: SP.clods, col: mul(dark, 0.5), g: 10, drag: 0.5, fin: 0.1, fout: 0.3, ...l });
      // 0.05-4 s: dust racing out along the ground, then rolling and hanging
      const ring = Math.round(20 * few);
      for (let i = 0; i < ring; i++) {
        const a = (i / ring) * TAU + R(-0.15, 0.15), d = reach(a, R(3.6, 6.6)), big = R(2.2, 3.8) * Math.min(1, 0.45 + d / 5);
        add({ x: x + Math.cos(a) * Math.min(0.5, d), y: base + 0.3, z: z + Math.sin(a) * Math.min(0.5, d), ...out(a, d, 3.6), vy: R(0.4, 1.5), wait: R(0.02, 0.06), life: R(2.2, 4.2), s0: 0.6, s1: big, grow: 2.4, a: R(0.5, 0.8), f: i % 3 ? SM.dust() : SM.billow(), col: mul(dust, R(0.8, 1.05)), g: 0.12, wind: 0.5, spin: R(-0.35, 0.35), fin: 0.02, fout: 0.18, plane, soft: 0.5, ...l });
      }
    }
    // 0.3-9 s: the smoke that hangs in the street afterwards
    for (let i = 0; i < (wet ? 5 : 11) * few; i++) {
      const a = R(0, TAU), d = reach(a, R(0.3, 1.8)), t = i / 11;
      add({ x: x + Math.cos(a) * d * 0.3, y: cy + t * Math.min(1.6, ceil * 0.5), z: z + Math.sin(a) * d * 0.3, ...out(a, d, 1.6), vy: Math.min(ceil * 0.5, R(0.9, 2.6)), wait: 0.12 + t * 0.35, life: R(4.5, 9), s0: 1.6, s1: R(4.2, 6.6), grow: 1.4, a: R(0.55, 0.78), f: i % 4 === 3 ? SM.wisp() : SM.billow(), col: mul(wet ? [0.6, 0.62, 0.61] : [0.25, 0.235, 0.22], R(0.7, 1.35)), g: -0.05, wind: 0.8, spin: R(-0.14, 0.14), fin: 0.05, fout: 0.12, plane, soft: 0.7, ...l });
    }
    // pieces
    const bits = s && s.kind === 'wood' ? [0.42, 0.3, 0.18] : soil ? mul(dark, 0.7) : dust;
    for (let i = 0; i < (wet ? 6 : 38) * few; i++) {
      const a = R(0, TAU), v = R(2.5, 10), long = s?.kind === 'wood' && i % 2 ? 2.4 : R(0.8, 1.4);
      this.chip(x, cy, z, [Math.cos(a) * v, R(2, 10), Math.sin(a) * v], long > 2 ? R(0.08, 0.2) : R(0.025, i < 6 ? 0.13 : 0.07), long, mul(bits, R(0.6, 1.1)), R(3, 6), i < 6 && !wet);
    }
    if (low && !wet && s) this.decals.burn(x, ground, z, UPV.clone(), s, R(3.2, 4));
    if (near < 24) P.add({ x, y: base + 1.4, z, wait: 1, life: 9, s0: 5, s1: 9, a: 0.09, f: SM.wisp(), col: dust, wind: 0.6, fin: 0.25, fout: 0.4, plane, soft: 1.2, ...l });
  }

  setNades(list) {
    const seen = new Set();
    for (const [id, x, y, z] of list) {
      seen.add(id);
      let n = this.nades.get(id);
      if (!n) this.nades.set(id, n = { x, y, z, to: [x, y, z], a: R(0, 6), b: R(0, 6), w: 9, vy: 0, st: 0 });
      const vy = y - n.to[1], moved = Math.hypot(x - n.to[0], vy, z - n.to[2]);
      if (n.vy < -0.05 && vy > -0.02) sfx('clink', { x, y, z }, Math.min(1, -n.vy * 2.5), 22);
      n.vy = vy; n.w = moved * 22; n.to = [x, y, z];
    }
    for (const id of this.nades.keys()) if (!seen.has(id)) this.nades.delete(id);
  }

  /** The bell: a wall of mist driven outwards, rippling as it goes. */
  ring(x, y, z, inside = true) {
    const m = this.waves[y > 1 ? 1 : 0], lowRing = y <= 1;
    m.position.set(x, 0, z); m.userData.t = lowRing ? 0 : -0.35; m.userData.h = lowRing ? 2.6 : 1.8;
    if (!lowRing) return;
    for (let i = 0; i < 54; i++) {
      const a = (i / 54) * TAU + R(-0.05, 0.05), d = Math.min(R(20, 34), rayWorld(x, 1.1, z, Math.cos(a), 0, Math.sin(a), 34));
      this.parts.add({ x: x + Math.cos(a) * 0.6, y: R(0.3, 0.9), z: z + Math.sin(a) * 0.6, vx: Math.cos(a) * d * 1.5, vz: Math.sin(a) * d * 1.5, drag: 1.5, life: R(2.2, 4), s0: 0.8, s1: R(2.6, 4), grow: 1.4, asp: 0.7, rot: R(-0.3, 0.3), a: 0.34, f: SM.wisp(), col: [0.75, 0.86, 0.88], fin: 0.04, fout: 0.2, plane: [0, 1, 0, 0], soft: 0.5, lamp: 0.15 });
    }
    // the bell hangs inside: a second front picks up beyond the walls
    if (inside) for (let i = 0; i < 64; i++) {
      const a = (i / 64) * TAU + R(-0.04, 0.04), r0 = 8.5, d = R(9, 22), px = x + Math.cos(a) * r0, pz = z + Math.sin(a) * r0, f = floorUnder(px, 1.2, pz, 0.02), base = f < WATER_Y ? WATER_Y : 0;
      this.parts.add({ x: px, y: base + R(0.3, 0.9), z: pz, vx: Math.cos(a) * d * 1.3, vz: Math.sin(a) * d * 1.3, drag: 1.3, wait: 0.22, life: R(2, 3.8), s0: 1.2, s1: R(2.8, 4.6), grow: 1.4, asp: 0.7, rot: R(-0.3, 0.3), a: 0.42, f: i % 3 ? SM.wisp() : SM.billow(), col: [0.75, 0.86, 0.88], fin: 0.06, fout: 0.2, plane: [0, 1, 0, base], soft: 0.5, lamp: 0.12 });
    }
    for (let i = 0; i < 5; i++) this.ripple(x > 0 ? -2 : 2, z, 14 + i * 5, 2.6, 0.1 + i * 0.22, 0.3);
    this.flare(V.set(x, 2, z), 12, 1.6);
  }

  update(dt) {
    const night = (state.screen === 'game' || state.screen === 'over') && isCoop();
    this.setNight(night);
    ambience(night ? 'night' : 'day');
    earHeight(this.parts.cam.y);
    if ((this.lightT -= dt) <= 0) { this.lightT = 1; this.readLight(); }

    this.light.intensity *= Math.exp(-dt * this.lightDecay);
    if (this.light.intensity < 0.05) this.light.intensity = 0;
    const g = this.parts.uniforms.uGlow.value;
    g.set(this.light.position.x, this.light.position.y, this.light.position.z, this.light.intensity / Math.PI * 0.35);

    this.ambient.update(dt);
    this.stepChips(dt);
    let i = 0;
    for (const n of this.nades.values()) {
      if (i >= NADES) break;
      const k = Math.min(1, dt * 18), px = n.x, pz = n.z;
      n.x += (n.to[0] - n.x) * k; n.y += (n.to[1] - n.y) * k; n.z += (n.to[2] - n.z) * k;
      n.a += n.w * dt; n.b += n.w * 0.4 * dt;
      if ((n.st -= dt) < 0) { n.st = 0.06; this.parts.add({ x: (px + n.x) / 2, y: n.y + 0.04, z: (pz + n.z) / 2, vy: 0.2, life: R(0.5, 0.9), s0: 0.03, s1: 0.2, a: 0.2, f: SM.wisp(), col: [0.55, 0.55, 0.54], wind: 0.6, sun: 1 }); }
      O.position.set(n.x, n.y, n.z); O.rotation.set(n.a, n.b, 1.45); O.scale.setScalar(1.15); O.updateMatrix();
      this.nadeMesh.setMatrixAt(i++, O.matrix);
    }
    this.nadeMesh.count = i;
    if (i) this.nadeMesh.instanceMatrix.needsUpdate = true;

    for (const w of this.waves) {
      const u = w.userData;
      if (u.t > 1.9) { w.visible = false; continue; }
      u.t += dt;
      const k = Math.max(0, u.t / 1.9), r = 0.8 + 38 * (1 - (1 - k) ** 1.8);
      w.visible = u.t > 0;
      w.scale.set(r, u.h * (0.5 + 0.8 * k), r);
      w.material.uniforms.k.value = Math.min(1, k); w.material.uniforms.r.value = r;
      w.material.uniforms.col.value.copy(this.parts.uniforms.uSky.value).multiplyScalar(1.3).addScalar(0.05);
    }
    this.parts.update(dt);
  }
}
