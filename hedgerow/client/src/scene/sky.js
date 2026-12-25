// The sky: single-scattering atmosphere (Rayleigh, Mie, ozone) computed once into a small table, with
// ray-marched clouds from tex/sky_*.webp lit over it, plus sun, moon and stars. Also makes the
// image-based light for the scene from the same sky, so light and backdrop always agree.
import * as THREE from 'three';
import { SUN_DIR, MOON_DIR } from './light_const.js';
import { L } from './light_chunks.js';

// ---------------------------------------------------------------- atmosphere
const RG = 6360, RT = 6420, HR = 8, HM = 1.2;
const BR = [5.8e-3, 13.5e-3, 33.1e-3], BM = 6.5e-3, BO = [0.65e-3, 1.88e-3, 0.085e-3];
function depth(h, mu) { // optical depth from height h (km) along cos-zenith mu
  const r = RG + h, b = r * mu, far = -b + Math.sqrt(Math.max(0, b * b - r * r + RT * RT));
  if (mu < 0 && b * b - r * r + RG * RG > 0) return null; // into the ground
  let dr = 0, dm = 0, dz = 0;
  const N = 16;
  for (let i = 0; i < N; i++) { const t = ((i + 0.5) / N) ** 2 * far, w = ((2 * (i + 0.5)) / N / N) * far, y = Math.sqrt(r * r + t * t + 2 * r * t * mu) - RG; dr += Math.exp(-y / HR) * w; dm += Math.exp(-y / HM) * w; dz += Math.max(0, 1 - Math.abs(y - 25) / 15) * w; }
  return [0, 1, 2].map((k) => Math.exp(-(BR[k] * dr + BM * 1.1 * dm + BO[k] * dz)));
}
/** Sky radiance for light of unit irradiance from `sun`, looking along `d`. */
function scatter(d, sun) {
  const y = Math.max(d[1], 0.004), mu = d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2], b = RG * y, far = -b + Math.sqrt(b * b + RT * RT - RG * RG);
  const pr = (3 / (16 * Math.PI)) * (1 + mu * mu), g = 0.76, pm = ((3 / (8 * Math.PI)) * (1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * (1 + g * g - 2 * g * mu) ** 1.5);
  const out = [0, 0, 0], od = [0, 0, 0], N = 28;
  for (let i = 0; i < N; i++) {
    const t = ((i + 0.5) / N) ** 2 * far, w = ((2 * (i + 0.5)) / N / N) * far, r = Math.sqrt(RG * RG + t * t + 2 * b * t), h = r - RG, dr = Math.exp(-h / HR), dm = Math.exp(-h / HM), oz = Math.max(0, 1 - Math.abs(h - 25) / 15);
    const ms = (RG * sun[1] + t * mu) / r, tr = depth(h, ms) || [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const step = (BR[k] * dr + BM * 1.1 * dm + BO[k] * oz) * w, T = Math.exp(-(od[k] + step / 2));
      out[k] += T * w * (tr[k] * (BR[k] * dr * pr + BM * dm * pm) + (0.055 + 0.05 * tr[k]) * (BR[k] * dr + BM * dm) / (4 * Math.PI) * 2.2); // last term: light scattered more than once
      od[k] += step;
    }
  }
  return out;
}
const W = 64, H = 48;
function table(sun) {
  const data = new Uint16Array(W * H * 4), len = Math.hypot(sun[0], sun[2]), ax = sun[0] / len, az = sun[2] / len;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const a = (i / (W - 1)) * Math.PI, el = (j / (H - 1)) ** 2 * Math.PI * 0.5, c = Math.cos(el), x = Math.cos(a) * c, z = Math.sin(a) * c;
    const s = scatter([x * ax - z * az, Math.sin(el), x * az + z * ax], sun), o = (j * W + i) * 4;
    for (let k = 0; k < 3; k++) data[o + k] = THREE.DataUtils.toHalfFloat(s[k]);
    data[o + 3] = THREE.DataUtils.toHalfFloat(1);
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Everything that differs between day and night. `fill` lifts sky light in the shade the way a camera's shadows are lifted. Radiances are relative: a sunlit white wall is about 1. */
export const LOOK = {
  day: { sun: 4.9, sky: 12, tint: [1.08, 1.01, 0.9], disc: 260, fill: 2.3, dir: SUN_DIR, clouds: 'sky_day.webp' },
  night: { sun: 0.95, sky: 0.95, tint: [0.62, 0.8, 1.15], disc: 1.3, fill: 1.9, dir: MOON_DIR, clouds: 'sky_night.webp' },
};

const FRAG = /* glsl */`
  varying vec3 vDir;
  uniform sampler2D table, clouds; uniform float night, sunK, skyK, disc, time, envMode, gain; uniform vec3 sun, tint, sunCol, ambCol, ground;
  float h1(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float n2(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(mix(h1(i), h1(i+vec3(1,0,0)), f.x), mix(h1(i+vec3(0,1,0)), h1(i+vec3(1,1,0)), f.x), f.y), mix(mix(h1(i+vec3(0,0,1)), h1(i+vec3(1,0,1)), f.x), mix(h1(i+vec3(0,1,1)), h1(i+vec3(1,1,1)), f.x), f.y), f.z); }
  vec3 air(vec3 v) {
    float a = acos(clamp(dot(normalize(v.xz + 1e-5), normalize(sun.xz)), -1.0, 1.0)) / PI, e = sqrt(asin(clamp(v.y, 0.0, 1.0)) / (PI * 0.5));
    return texture2D(table, vec2(mix(0.5 / 64.0, 63.5 / 64.0, a), mix(0.5 / 48.0, 47.5 / 48.0, e))).rgb * skyK * tint;
  }
  float tile(vec2 q, float k) { return texture2D(clouds, vec2(q.x, (2.0 - k + clamp(q.y, 0.002, 0.998)) / 3.0)).r; }
  void main() {
    vec3 v = normalize(vDir); float y = v.y;
    vec3 up = normalize(vec3(v.x, max(y, 0.0), v.z)), c = air(up);
    float mu = dot(v, sun);
    // stars and the disc sit behind the clouds
    vec3 behind = vec3(0.0);
    if (envMode < 0.5) {
      if (night > 0.5) {
        vec3 p = up * 210.0, id = floor(p); float r = h1(id);
        vec3 o = vec3(h1(id + 3.1), h1(id + 7.7), h1(id + 13.3)) * 0.6 + 0.2;
        behind += step(0.988, r) * smoothstep(0.24, 0.0, length(fract(p) - o)) * mix(vec3(1.0, 0.82, 0.65), vec3(0.7, 0.85, 1.0), h1(id + 21.0)) * (0.05 + 0.5 * pow(h1(id + 5.0), 6.0)) * smoothstep(0.02, 0.35, y);
        float dd = acos(clamp(mu, -1.0, 1.0)) / 0.0125;
        vec3 q = (v - sun) / 0.0125; float mare = n2(q * 1.4 + 4.0) * 0.6 + n2(q * 3.4) * 0.3;
        behind += disc * vec3(1.0, 0.97, 0.9) * smoothstep(1.0, 0.93, dd) * (1.05 - 0.75 * smoothstep(0.3, 0.75, mare)) * (0.7 + 0.3 * sqrt(max(0.0, 1.0 - dd * dd)));
      } else behind += sunCol * disc * smoothstep(0.99993, 0.99998, mu);
    }
    vec2 q = vec2(fract(atan(v.z, v.x) / (2.0 * PI) + 0.5), pow(asin(max(up.y, 0.0)) / (PI * 0.5), 1.0 / 1.7));
    float S = tile(q, 0.0), A = tile(q, 1.0), O = tile(q, 2.0);
    float far = smoothstep(0.015, 0.16, up.y); // haze swallows clouds near the horizon
    O *= far * 0.97 + 0.0; S *= S * 0.9; 
    float cl = clamp(O, 0.0, 1.0);
    vec3 lit = sunCol * S * sunK * far + (ambCol * (0.35 + 0.65 * A) ) * A * far;
    float rim = night * pow(max(mu, 0.0), 24.0) * (1.0 - cl * 0.8) * 0.6;
    c = (c + behind) * (1.0 - cl) + lit * smoothstep(0.0, 0.04, O + S) + rim * sunCol * sunK * 0.12;
    // the sun burns through thin cloud as a soft glare, never as a grey disc
    if (envMode < 0.5) c += (1.0 - night) * sunCol * (pow(max(mu, 0.0), 2600.0) * 26.0 + pow(max(mu, 0.0), 260.0) * 1.6) * (1.0 - 0.6 * cl);
    c = mix(c, ground, smoothstep(0.0, -0.05, y));
    gl_FragColor = vec4(c * gain, 1.0);
  }`;

export class Sky {
  constructor(textures) {
    this.tables = { day: table(SUN_DIR), night: table(MOON_DIR) };
    this.clouds = textures;
    this.uniforms = {
      table: { value: null }, clouds: { value: null }, night: { value: 0 }, sunK: { value: 1 }, skyK: { value: 1 }, disc: { value: 1 }, time: { value: 0 }, envMode: { value: 0 }, gain: { value: 1 },
      sun: { value: new THREE.Vector3() }, tint: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, ambCol: { value: new THREE.Color() }, ground: { value: new THREE.Color() },
    };
    const make = (extra) => new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: { ...this.uniforms, ...extra },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: `#include <common>\n${FRAG}`,
    });
    this.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(100, 3), make());
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000; // last of the opaque things, so hidden sky costs nothing
    this.envScene = new THREE.Scene();
    this.envScene.add(new THREE.Mesh(new THREE.IcosahedronGeometry(50, 3), make({ envMode: { value: 1 }, gain: this.gain = { value: 1 } })));
    this.env = {};
  }

  /** Average light: colour of the sun after the air, of the zenith and of the horizon. */
  set(name, renderer) {
    const k = LOOK[name], u = this.uniforms, col = (c, s) => new THREE.Color(c[0] * s * k.tint[0], c[1] * s * k.tint[1], c[2] * s * k.tint[2]);
    const t = depth(0.1, k.dir[1]), top = Math.max(...t);
    this.sunColor = new THREE.Color(...t.map((v, i) => (v / top) * (name === 'night' ? [0.72, 0.86, 1.1][i] : 1)));
    const len = Math.hypot(k.dir[0], k.dir[2]), at = (az, el) => { const ca = Math.cos(az), sa = Math.sin(az), x = k.dir[0] / len, z = k.dir[2] / len; return scatter([(x * ca - z * sa) * Math.cos(el), Math.sin(el), (x * sa + z * ca) * Math.cos(el)], k.dir); };
    const zen = at(1.6, 0.9), hor = at(2.0, 0.1);
    this.zenith = col(zen, k.sky);
    this.horizon = col(hor, k.sky);
    u.table.value = this.tables[name]; u.clouds.value = this.clouds[name];
    u.night.value = name === 'night' ? 1 : 0; u.sunK.value = k.sun * 0.62; u.skyK.value = k.sky; u.disc.value = k.disc;
    u.sun.value.fromArray(k.dir); u.tint.value.fromArray(k.tint); u.sunCol.value.copy(this.sunColor);
    u.ambCol.value.copy(this.zenith).lerp(this.horizon, 0.6).multiplyScalar(0.95);
    u.ground.value.copy(this.zenith).lerp(this.horizon, 0.5).multiply(new THREE.Color(0.2, 0.18, 0.13)); // what the ground throws back
    if (!this.env[name]) {
      this.gain.value = k.fill;
      const g = new THREE.PMREMGenerator(renderer);
      this.env[name] = g.fromScene(this.envScene, 0, 1, 100).texture;
      g.dispose();
    }
    // the visible sky ends in haze, not in ground
    u.ground.value.copy(this.horizon).multiplyScalar(0.8);
    L.hlSunDir.value.fromArray(k.dir);
    return this.env[name];
  }
}
