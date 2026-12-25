// Every soft particle in one instanced, back-to-front sorted draw. Premultiplied output, so fire
// (additive) and smoke (alpha) blend together correctly. Smoke is relit: its atlas stores how much light
// reaches each texel from the right, above and the left, and the shader weighs those by where the sun is.
import * as THREE from 'three';
import { texture } from './assets.js';

const tex = (f, srgb = false) => { const t = texture(f, { srgb, repeat: false }); t.anisotropy = 2; return t; };
const SMOKE = tex('fx_smoke.webp'), FIRE = tex('fx_fire.webp'), SPRITES = tex('fx_sprites.webp');
/** Which atlas. */
export const T = { smoke: 0, fire: 1, sprite: 2 };
/** Cells of fx_sprites.webp. */
export const SP = { flash: 0, flame: 4, glow: 5, streak: 6, ripple: 7, sheet: 8, spray: 9, blood: 10, clods: 11, splinters: 12, spark: 13, leaf: 14 };
/** Cells of fx_smoke.webp: 8 billowing, 4 wisps, 4 gritty dust. */
export const SM = { billow: () => (Math.random() * 8) | 0, wisp: () => 8 + ((Math.random() * 4) | 0), dust: () => 12 + ((Math.random() * 4) | 0) };
/** face the camera / stretch along axis / lie flat / tumble */
export const M = { face: 0, axis: 1, flat: 2, tumble: 3 };

const MAX = 1400, STRIDE = 24;
const VERT = `
  attribute vec4 iPos, iAxis, iCol, iUv, iFx, iPlane;
  uniform vec3 uFxSun;
  varying vec2 vA, vB, vQ; varying vec4 vCol, vFx, vPlane; varying vec3 vL, vW; varying float vTex, vMix, vSoft, vCard;
  #include <common>
  #include <fog_pars_vertex>
  vec2 cell(vec2 q, float f, float cols, float rows) { f = floor(f); return vec2((mod(f, cols) + q.x) / cols, 1.0 - (floor(f / cols) + 1.0 - q.y) / rows); }
  void main() {
    vec2 q = position.xy; // -0.5..0.5
    vec2 s = q * iPos.w * vec2(1.0, iFx.w);
    float mode = iAxis.w, rot = 0.0;
    vec4 mv; vec3 wp;
    vec3 L = (viewMatrix * vec4(uFxSun, 0.0)).xyz;
    vCard = 1.0;
    if (mode < 0.5) {
      rot = iAxis.x;
      float c = cos(rot), n = sin(rot);
      mv = viewMatrix * vec4(iPos.xyz, 1.0);
      mv.xy += mat2(c, n, -n, c) * s;
      L.xy = mat2(c, -n, n, c) * L.xy;
      wp = (vec4(mv.xyz - viewMatrix[3].xyz, 0.0) * viewMatrix).xyz;
    } else if (mode < 1.5) {
      vec4 a = viewMatrix * vec4(iPos.xyz - iAxis.xyz * 0.5, 1.0), b = viewMatrix * vec4(iPos.xyz + iAxis.xyz * 0.5, 1.0);
      mv = mix(a, b, q.x + 0.5);
      vec3 d = b.xyz - a.xyz, side = normalize(cross(d, mv.xyz) + vec3(1e-6));
      mv.xyz += side * q.y * max(iPos.w, -mv.z * 0.0022);
      wp = iPos.xyz + iAxis.xyz * q.x;
      L = vec3(0.3, 0.8, 0.5);
    } else {
      vec3 e = mode < 2.5 ? vec3(-PI * 0.5, 0.0, iAxis.x) : iAxis.xyz;
      vec3 c = cos(e), n = sin(e);
      mat3 rx = mat3(1,0,0, 0,c.x,n.x, 0,-n.x,c.x), ry = mat3(c.y,0,-n.y, 0,1,0, n.y,0,c.y), rz = mat3(c.z,n.z,0, -n.z,c.z,0, 0,0,1);
      mat3 r = mode < 2.5 ? rx * rz : ry * rx * rz;
      wp = iPos.xyz + r * vec3(s, 0.0);
      mv = viewMatrix * vec4(wp, 1.0);
      vCard = 0.35 + 0.65 * abs(dot(r[2], uFxSun));
    }
    gl_Position = projectionMatrix * mv;
    vec4 mvPosition = mv; vec3 transformed = wp;
    #include <fog_vertex>
    vQ = q + 0.5; vL = L; vW = wp;
    vTex = iUv.x; vMix = fract(iUv.y);
    if (vTex > 0.5 && vTex < 1.5) { vA = cell(vQ, iUv.y, 8.0, 4.0); vB = cell(vQ, min(31.0, iUv.y + 1.0), 8.0, 4.0); } else { vA = cell(vQ, iUv.y, 4.0, 4.0); vB = vA; }
    vCol = iCol; vFx = iFx; vPlane = iPlane; vSoft = iUv.z;
    // don't slap a wall of smoke on the lens
    if (mode < 0.5 && vTex < 1.5) vCol.a *= smoothstep(0.1, 0.35 + iPos.w * 0.45, -mv.z);
  }`;
const FRAG = `
  uniform sampler2D tSmoke, tFire, tSprite;
  uniform vec3 uSun, uSky, uGround, uFxLamp, uGlowCol, uFxSun; uniform vec4 uGlow;
  varying vec2 vA, vB, vQ; varying vec4 vCol, vFx, vPlane; varying vec3 vL, vW; varying float vTex, vMix, vSoft, vCard;
  #ifdef SOFT_DEPTH
    uniform sampler2D tDepth; uniform vec4 uDepth; // near, far, 1/width, 1/height
  #endif
  #include <common>
  #include <fog_pars_fragment>
  vec3 heat(float h) { // black body-ish, 0..1
    return vec3(smoothstep(0.16, 0.62, h), pow(smoothstep(0.17, 1.0, h), 1.25) * 0.55, pow(smoothstep(0.45, 1.15, h), 2.2) * 0.34) * (0.04 + 3.4 * h * h);
  }
  void main() {
    vec4 t; vec3 lit = vec3(0.0), em = vec3(0.0); float a;
    vec3 glow = uGlowCol * uGlow.w / (1.5 + dot(vW - uGlow.xyz, vW - uGlow.xyz));
    vec3 sun = uSun * vFx.y, lamp = uFxLamp * vFx.z;
    if (vTex < 1.5) {
      float R, G, B, h = 0.0;
      if (vTex < 0.5) { t = texture2D(tSmoke, vA); R = t.r; G = t.g; B = t.b; }
      else { t = mix(texture2D(tFire, vA), texture2D(tFire, vB), vMix); h = t.r; G = t.g; R = t.b; B = clamp(1.1 * G + 0.35 - R * 0.5, 0.1, 1.0); }
      a = t.a;
      float bottom = clamp((R + B) * 0.75 - G * 0.6, 0.08, 1.0), mid = (R + G + B) / 3.0;
      vec3 w = vL * vL;
      float behind = mix(1.0, 0.32, a);
      float k = w.x * (vL.x > 0.0 ? R : B) + w.y * (vL.y > 0.0 ? G : bottom) + w.z * (vL.z > 0.0 ? 0.45 + 0.5 * mid : behind);
      // light creeping round thin edges when looking into the sun
      k += pow(max(-vL.z, 0.0), 6.0) * a * (1.0 - a) * 2.2;
      lit = vCol.rgb * (sun * k * 0.85 + mix(uGround, uSky, 0.25 + 0.75 * G) * (0.35 + 0.65 * mid) + lamp * mid + glow * (0.35 + 0.65 * mid));
      em = heat(h) * vFx.x * a;
    } else {
      t = texture2D(tSprite, vA);
      a = t.a;
      lit = t.rgb * vCol.rgb * (sun * 0.62 * vCard + (uSky * 0.65 + uGround * 0.35) + lamp + glow);
      if (vFx.x > 0.0) { em = vCol.rgb * t.r * vFx.x; a = 0.0; }
    }
    float f = vCol.a;
    float d = dot(vPlane.xyz, vW) - vPlane.w;
    f *= smoothstep(0.0, max(vSoft, 1e-4), d);
    #ifdef SOFT_DEPTH
      float z = texture2D(tDepth, gl_FragCoord.xy * uDepth.zw).x;
      float zs = uDepth.x * uDepth.y / (uDepth.y - z * (uDepth.y - uDepth.x)), zp = uDepth.x * uDepth.y / (uDepth.y - gl_FragCoord.z * (uDepth.y - uDepth.x));
      f *= clamp((zs - zp) / max(vSoft, 0.02), 0.0, 1.0);
    #endif
    a *= f; em *= vTex < 1.5 ? f * f : f;
    if (a < 0.003 && max(em.r, em.g) < 0.003) discard;
    gl_FragColor = vec4(lit, 1.0);
    #include <fog_fragment>
    vec3 body = gl_FragColor.rgb;
    #ifdef USE_FOG
      em *= exp(-vFogDepth * 0.012);
    #endif
    #ifdef TONE_MAPPING
      body = toneMapping(body); em = toneMapping(em);
    #endif
    gl_FragColor = vec4(linearToOutputTexel(vec4(body, 1.0)).rgb * a + linearToOutputTexel(vec4(em, 1.0)).rgb, a);
  }`;

const NOPLANE = [0, 0, 0, -1e3];
export class Particles {
  constructor(scene) {
    const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    this.data = new Float32Array(MAX * STRIDE);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, STRIDE).setUsage(THREE.DynamicDrawUsage);
    ['iPos', 'iAxis', 'iCol', 'iUv', 'iFx', 'iPlane'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    g.instanceCount = 0;
    this.uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uSun: { value: new THREE.Color() }, uSky: { value: new THREE.Color() }, uGround: { value: new THREE.Color() }, uFxLamp: { value: new THREE.Color(1, 0.55, 0.22) },
      uFxSun: { value: new THREE.Vector3(0, 1, 0) }, uGlow: { value: new THREE.Vector4() }, uGlowCol: { value: new THREE.Color(1, 0.6, 0.28) },
    }]);
    Object.assign(this.uniforms, { tSmoke: { value: SMOKE }, tFire: { value: FIRE }, tSprite: { value: SPRITES }, tDepth: { value: null }, uDepth: { value: new THREE.Vector4() } });
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms, fog: true, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.cam = new THREE.Vector3();
    this.fwd = new THREE.Vector3(0, 0, -1);
    this.mesh.onBeforeRender = (r, s, cam) => { this.cam.setFromMatrixPosition(cam.matrixWorld); this.fwd.set(0, 0, -1).transformDirection(cam.matrixWorld); };
    scene.add(this.mesh);
    this.live = [];
    this.free = [];
    this.time = 0;
    this.wind = { x: 0.45, z: 0.22 };
  }
  /** Scene depth for true soft particles: a depth texture without these particles in it. */
  setDepth(t, near, far, w, h) {
    this.uniforms.tDepth.value = t; this.uniforms.uDepth.value.set(near, far, 1 / w, 1 / h);
    if (!!t !== !!this.mat.defines?.SOFT_DEPTH) { this.mat.defines = t ? { SOFT_DEPTH: 1 } : {}; this.mat.needsUpdate = true; }
  }
  clear() { this.free.push(...this.live); this.live.length = 0; this.mesh.geometry.instanceCount = 0; }

  /**
   * Add one. x y z; vx vy vz m/s; life s; s0 -> s1 metres (grow = how early it gets there); col [r,g,b] linear; a peak opacity;
   * fin / fout = fractions of life spent fading in / where fading out starts; em emissive strength (fades with emP);
   * drag 1/s; g gravity; wind 0..1; tex, f (cell or first frame), f1 (last frame); mode, rot, spin, len (axis mode), asp; plane [n,d], soft m; wait s.
   */
  add(o) {
    if (this.live.length >= MAX) { if (!o.key) return null; this.free.push(this.live.shift()); }
    const p = this.free.pop() || {};
    p.x = o.x; p.y = o.y; p.z = o.z; p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0;
    p.life = o.life; p.t = -(o.wait || 0); p.s0 = o.s0; p.s1 = o.s1 ?? o.s0; p.grow = o.grow || 2;
    p.r = o.col ? o.col[0] : 1; p.gr = o.col ? o.col[1] : 1; p.b = o.col ? o.col[2] : 1; p.a = o.a ?? 1;
    p.fin = o.fin ?? 0.05; p.fout = o.fout ?? 0.4; p.em = o.em || 0; p.emP = o.emP ?? 1.5;
    p.drag = o.drag || 0; p.g = o.g || 0; p.wind = o.wind || 0; p.tex = o.tex || 0; p.f = o.f || 0; p.f1 = o.f1 ?? p.f;
    p.mode = o.mode || 0; p.rot = o.rot ?? (p.mode === 0 ? Math.random() * 6.283 : 0); p.spin = o.spin || 0; p.len = o.len || 0; p.asp = o.asp || 1;
    p.plane = o.plane || NOPLANE; p.soft = o.soft || 0; p.sun = o.sun ?? 1; p.lamp = o.lamp || 0; p.step = o.step || null; p.floor = o.floor ?? -1e9; p.ry = 0; p.d = 0; p.seed = Math.random() * 6.283;
    this.live.push(p);
    return p;
  }

  update(dt) {
    this.time += dt;
    const L = this.live, c = this.cam, w = this.fwd, T0 = this.time;
    let n = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i], was = p.t;
      p.t += dt;
      if (p.t >= p.life) { this.free.push(p); continue; }
      L[n++] = p;
      if (p.t < 0) continue;
      const h = was < 0 ? p.t : dt;
      if (p.step && p.step(p, h) === false) { n--; this.free.push(p); continue; }
      const k = Math.exp(-p.drag * h), q = p.drag > 0.01 ? (1 - k) / p.drag : h;
      p.vy -= p.g * h;
      p.x += p.vx * q; p.y += p.vy * q; p.z += p.vz * q;
      p.vx *= k; p.vy *= k; p.vz *= k;
      if (p.wind) {
        const gust = 1 + 0.5 * Math.sin(T0 * 0.6 + p.x * 0.2);
        p.x += (this.wind.x * gust + 0.25 * Math.sin(T0 * 0.9 + p.seed + p.z * 0.5)) * p.wind * h;
        p.z += (this.wind.z * gust + 0.25 * Math.cos(T0 * 0.8 + p.seed * 2 + p.x * 0.5)) * p.wind * h;
      }
      if (p.y < p.floor && p.vy < 0) { p.y = p.floor; p.vy *= -0.25; p.vx *= 0.5; p.vz *= 0.5; }
      p.rot += p.spin * h;
      p.d = (p.x - c.x) * w.x + (p.y - c.y) * w.y + (p.z - c.z) * w.z;
    }
    L.length = n;
    L.sort((a, b) => b.d - a.d);
    const D = this.data;
    let o = 0;
    for (const p of L) {
      if (p.t < 0) continue;
      const k = p.t / p.life;
      const s = p.s0 + (p.s1 - p.s0) * (1 - Math.exp(-k * p.grow * 1.6)) / (1 - Math.exp(-p.grow * 1.6));
      const u = k > p.fout ? 1 - (k - p.fout) / (1 - p.fout) : 1;
      const a = p.a * Math.min(1, k / p.fin) * u * u * (3 - 2 * u);
      D[o] = p.x; D[o + 1] = p.y; D[o + 2] = p.z; D[o + 3] = s;
      if (p.mode === 1) {
        const v = Math.hypot(p.vx, p.vy, p.vz) || 1, l = p.len > 0 ? p.len : -p.len * v; // negative: seconds of motion
        D[o + 4] = (p.vx / v) * l; D[o + 5] = (p.vy / v) * l; D[o + 6] = (p.vz / v) * l;
      } else { D[o + 4] = p.rot; D[o + 5] = p.ry; D[o + 6] = p.seed; }
      D[o + 7] = p.mode;
      D[o + 8] = p.r; D[o + 9] = p.gr; D[o + 10] = p.b; D[o + 11] = a;
      D[o + 12] = p.tex; D[o + 13] = Math.min(31, p.f + (p.f1 - p.f) * k); D[o + 14] = p.soft; D[o + 15] = 0;
      D[o + 16] = p.em && p.em * (1 - k) ** p.emP + 1e-4; D[o + 17] = p.sun; D[o + 18] = p.lamp; D[o + 19] = p.asp;
      D[o + 20] = p.plane[0]; D[o + 21] = p.plane[1]; D[o + 22] = p.plane[2]; D[o + 23] = p.plane[3];
      o += STRIDE;
    }
    this.mesh.geometry.instanceCount = o / STRIDE;
    this.mesh.visible = o > 0;
    this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, o); this.buf.needsUpdate = true;
  }
}
