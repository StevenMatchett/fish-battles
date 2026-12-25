// Everything between the scene and the screen. One frame:
//   scene -> HDR target (MSAA) with depth
//   half size: ambient occlusion from depth, and light shafts / lamp glow / ground mist marched through the light grid
//   the hands and gun -> their own HDR target (they never touch the scene's depth, so they never clip into walls)
//   bloom pyramid
//   composite: occlusion, mist, hands, bloom, exposure, filmic curve, colour grade -> 8 bit
//   finish: FXAA, light sharpening, vignette, grain -> canvas
import * as THREE from 'three';
import { L, GRID_GLSL } from './light_chunks.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const COMMON = /* glsl */`
  precision highp float; precision highp sampler3D; precision highp sampler2DShadow;
  varying vec2 vUv;
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;
const DEPTH = /* glsl */`
  uniform highp sampler2D tDepth; uniform vec2 uClip; uniform vec2 uTan; // near/far, tan(half fov) x,y
  float zAt(vec2 uv) { float d = textureLod(tDepth, uv, 0.0).r; return uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x)); }
  vec3 posAt(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * uTan * z, -z); }
`;

const AO = /* glsl */`${COMMON}${DEPTH}
  uniform vec2 uPx; uniform int uSteps; uniform float uProj;
  vec3 P(vec2 uv) { return posAt(uv, zAt(uv)); }
  void main() {
    float z = zAt(vUv);
    if (z > 70.0) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; }
    vec3 p = posAt(vUv, z);
    // normal from the nearer neighbour on each side, so edges stay clean
    vec3 r = P(vUv + vec2(uPx.x, 0.0)) - p, l = p - P(vUv - vec2(uPx.x, 0.0)), u = P(vUv + vec2(0.0, uPx.y)) - p, d = p - P(vUv - vec2(0.0, uPx.y));
    vec3 dx = abs(r.z) < abs(l.z) ? r : l, dy = abs(u.z) < abs(d.z) ? u : d, n = normalize(cross(dx, dy)), v = normalize(-p);
    float R = 0.9, rpx = clamp(uProj * R / z, 4.0, 90.0), noise = ign(gl_FragCoord.xy), jit = fract(noise * 7.13 + 0.37), vis = 0.0;
    const int SLICES = 2;
    for (int s = 0; s < SLICES; s++) {
      float a = (float(s) + noise) * PI / float(SLICES); vec2 w = vec2(cos(a), sin(a));
      vec3 dir = vec3(w, 0.0), od = dir - dot(dir, v) * v, ax = cross(dir, v);
      vec3 pn = n - ax * dot(n, ax) / dot(ax, ax); float pl = length(pn), sg = sign(dot(od, pn)), cn = clamp(dot(pn, v) / pl, 0.0, 1.0), N = sg * acos(cn);
      for (int side = 0; side < 2; side++) {
        float sd = float(side) * 2.0 - 1.0, hc = cos(N + sd * PI * 0.5);
        for (int i = 0; i < uSteps; i++) {
          float t = (float(i) + jit) / float(uSteps); t = t * t * rpx + 1.0;
          vec3 q = P(vUv + sd * w * t * uPx) - p; float len = length(q);
          float f = clamp(1.0 - (len - R * 0.45) / (R * 0.55), 0.0, 1.0); // far occluders fade out instead of haloing
          hc = max(hc, mix(cos(N + sd * PI * 0.5), dot(q / max(len, 1e-4), v), f));
        }
        float h = N + clamp(sd * acos(clamp(hc, -1.0, 1.0)) - N, -PI * 0.5, PI * 0.5);
        vis += pl * (cn + 2.0 * h * sin(N) - cos(2.0 * h - N)) * 0.25;
      }
    }
    vis = clamp(vis / float(SLICES), 0.0, 1.0);
    gl_FragColor = vec4(mix(vis, 1.0, smoothstep(45.0, 70.0, z)), z, 0.0, 1.0);
  }`;
// 4x4 box over the noise pattern, stopping at depth edges
const AO_BLUR = /* glsl */`${COMMON}
  uniform sampler2D tMap; uniform vec2 uPx;
  void main() {
    vec2 c = texture2D(tMap, vUv).rg; float s = 0.0, w = 0.0;
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 q = texture2D(tMap, vUv + vec2(x, y) * uPx).rg; float k = exp(-abs(q.g - c.g) / (0.04 * c.g + 0.02) * 2.0); s += q.r * k; w += k; }
    gl_FragColor = vec4(s / w, c.g, 0.0, 1.0);
  }`;

const MARCH = /* glsl */`${COMMON}${DEPTH}${GRID_GLSL}
  uniform sampler2DShadow tShadow; uniform mat4 uShadowM, uCam; uniform float uShadowOn, uSteps, uNight, uTime; uniform vec3 uSun, uSunCol, uLampCol, uAmb;
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
  void main() {
    float z = zAt(vUv); vec3 vp = posAt(vUv, z), o = uCam[3].xyz, d = (uCam * vec4(vp, 0.0)).xyz; float len = length(d); d /= len;
    float far = min(len, uNight > 0.5 ? 38.0 : 55.0), T = 1.0; vec3 S = vec3(0.0);
    float mu = max(dot(d, uSun), 0.0), ph = 0.25 + 1.9 * pow(mu, 8.0), j = ign(gl_FragCoord.xy); int n = int(uSteps);
    float prev = 0.0;
    for (int i = 0; i < n; i++) {
      float t1 = (float(i) + 1.0) / uSteps; t1 = mix(t1, t1 * t1, 0.6) * far; float dt = t1 - prev, t = prev + dt * j; prev = t1;
      vec3 p = o + d * t; float dens; vec3 Li = vec3(0.0);
      if (uShadowOn > 0.5) { vec4 c = uShadowM * vec4(p, 1.0); vec3 q = c.xyz / c.w; Li += uSunCol * ph * ((min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0) ? 1.0 : texture(tShadow, vec3(q.xy, q.z - 0.001))); }
      if (uNight > 0.5) {
        vec4 g = gridAt(p, 1.0); Li += uLampCol * g.a * g.a;
        float sky = gridAt(p, 0.0).r; Li += uAmb * sky;
        // mist lies on the water and spills over the quays
        vec2 w = p.xz * 0.16 + vec2(uTime * 0.035, uTime * 0.02); float m = n2(w) * 0.6 + n2(w * 2.7 + 3.0) * 0.4;
        float canal = smoothstep(14.0, 5.0, abs(p.x)) ;
        dens = 0.007 + sky * exp(-max(p.y + 0.75, 0.0) * 1.5) * smoothstep(0.35, 0.8, m) * (0.06 + 0.16 * canal);
      } else dens = 0.006 * exp(-max(p.y, 0.0) * 0.08);
      float e = exp(-dens * dt); S += T * (1.0 - e) * Li; T *= e;
    }
    gl_FragColor = vec4(S, T);
  }`;
const MARCH_BLUR = /* glsl */`${COMMON}
  uniform sampler2D tMap, tAO; uniform vec2 uPx;
  void main() { vec4 s = vec4(0.0); for (int y = -2; y <= 1; y++) for (int x = -2; x <= 1; x++) s += texture2D(tMap, vUv + (vec2(x, y) + 0.5) * uPx); gl_FragColor = s / 16.0; }`;

const DOWN = /* glsl */`${COMMON}
  uniform sampler2D tMap, tHands; uniform vec2 uPx; uniform float uFirst, uHands, uExposure;
  vec4 S(vec2 o) { vec4 c = texture2D(tMap, vUv + o * uPx); if (uFirst > 0.5) { if (uHands > 0.5) { vec4 h = texture2D(tHands, vUv + o * uPx); c.rgb = c.rgb * (1.0 - h.a) + h.rgb; } c.rgb *= uExposure; c.rgb = min(c.rgb, vec3(40.0)); c.rgb /= 1.0 + luma(c.rgb) * 0.04; } return c; }
  void main() { // 13 taps, no shimmering
    vec3 a = S(vec2(-2, 2)).rgb, b = S(vec2(0, 2)).rgb, c = S(vec2(2, 2)).rgb, d = S(vec2(-2, 0)).rgb, e = S(vec2(0)).rgb, f = S(vec2(2, 0)).rgb, g = S(vec2(-2, -2)).rgb, h = S(vec2(0, -2)).rgb, i = S(vec2(2, -2)).rgb;
    vec3 j = S(vec2(-1, 1)).rgb, k = S(vec2(1, 1)).rgb, l = S(vec2(-1, -1)).rgb, m = S(vec2(1, -1)).rgb;
    vec3 r = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
    gl_FragColor = vec4(max(r, 0.0), 1.0);
  }`;
const UP = /* glsl */`${COMMON}
  uniform sampler2D tMap; uniform vec2 uPx; uniform float uMix;
  void main() { vec3 s = vec3(0.0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture2D(tMap, vUv + vec2(x, y) * uPx).rgb * float((2 - abs(x)) * (2 - abs(y))); gl_FragColor = vec4(s / 16.0, uMix); }`;

const COMPOSITE = /* glsl */`${COMMON}${DEPTH}
  uniform sampler2D tMap, tHands, tAO, tMarch, tBloom; uniform vec2 uPx, uHalf; uniform float uAO, uMarch, uBloom, uHands, uExposure, uDof, uNight, uAspect;
  // Hill's fit of the ACES reference curve
  vec3 filmic(vec3 c) {
    const mat3 I = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
    const mat3 O = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
    c = I * (c / 0.6); c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081); return clamp(O * c, 0.0, 1.0);
  }
  vec4 hands(vec2 uv) {
    // aiming: the back of the gun, close to the eye, goes soft; the sights stay sharp
    vec2 q = (uv - vec2(0.5, 0.46)) * vec2(uAspect, 1.0); float r = uDof * smoothstep(0.16, 0.55, length(q) + max(0.0, -q.y) * 0.3) * 7.0;
    if (r < 0.4) return texture2D(tHands, uv);
    vec4 s = texture2D(tHands, uv); float a0 = ign(gl_FragCoord.xy) * 6.283; for (int i = 0; i < 12; i++) { float a = a0 + float(i) * 2.399963, k = sqrt((float(i) + 0.5) / 12.0) * r; s += texture2D(tHands, uv + vec2(cos(a), sin(a)) * k * uPx); } return s / 13.0;
  }
  void main() {
    vec3 c = texture2D(tMap, vUv).rgb;
    if (uAO > 0.0 || uMarch > 0.0) {
      float z = zAt(vUv);
      // half-size buffers: weigh the four nearest texels by depth so edges stay sharp
      vec2 st = vUv / uHalf - 0.5, b = floor(st), f = st - b; float ao = 0.0, w = 0.0; vec4 m = vec4(0.0);
      for (int i = 0; i < 4; i++) { vec2 o = vec2(i & 1, i >> 1), uv = (b + o + 0.5) * uHalf; float dz = uAO > 0.0 ? texture2D(tAO, uv).g : z, k = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) * exp(-abs(dz - z) / (0.03 * z + 0.02)) + 1e-5;
        if (uAO > 0.0) ao += texture2D(tAO, uv).r * k; if (uMarch > 0.0) m += texture2D(tMarch, uv) * k; w += k; }
      if (uAO > 0.0) { ao = clamp(ao / w, 0.0, 1.0); ao = pow(ao, 1.35 * uAO); ao = mix(ao, 1.0, smoothstep(0.35, 1.6, luma(c)) * 0.6); c *= mix(vec3(ao), pow(vec3(ao), vec3(0.88, 0.97, 1.04)), 0.6); }
      if (uMarch > 0.0) { m /= w; c = c * m.a + m.rgb; }
    }
    if (uHands > 0.5) { vec4 h = hands(vUv); c = c * (1.0 - h.a) + h.rgb; }
    c *= uExposure;
    c = mix(c, texture2D(tBloom, vUv).rgb, uBloom);
    c = filmic(max(c, 0.0));
    // grade: a little less colour, cool lifted shadows, warm shoulders, a soft S
    float l = luma(c);
    c = mix(vec3(l), c, mix(0.9, 0.86, uNight));
    vec3 cool = mix(vec3(0.94, 0.995, 1.07), vec3(0.88, 1.0, 1.13), uNight), warm = vec3(1.045, 1.005, 0.94);
    c *= mix(cool, warm, smoothstep(0.08, 0.72, l));
    c = c + (1.0 - c) * mix(vec3(0.0025, 0.0032, 0.0048), vec3(0.003, 0.0052, 0.0085), uNight);
    vec3 g = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); g = mix(g, g * g * (3.0 - 2.0 * g), 0.26);
    gl_FragColor = vec4(g, luma(g));
  }`;

const FINISH = /* glsl */`${COMMON}
  uniform sampler2D tMap; uniform vec2 uPx; uniform float uTime, uSharp, uVig, uAspect;
  vec3 fxaa(vec2 uv) {
    vec4 M = textureLod(tMap, uv, 0.0); float nw = textureLod(tMap, uv + vec2(-1, 1) * uPx * 0.5, 0.0).a, ne = textureLod(tMap, uv + vec2(1, 1) * uPx * 0.5, 0.0).a, sw = textureLod(tMap, uv + vec2(-1, -1) * uPx * 0.5, 0.0).a, se = textureLod(tMap, uv + vec2(1, -1) * uPx * 0.5, 0.0).a;
    float lo = min(M.a, min(min(nw, ne), min(sw, se))), hi = max(M.a, max(max(nw, ne), max(sw, se)));
    if (hi - lo < max(0.035, hi * 0.11)) { // flat: sharpen a touch instead
      vec3 s = textureLod(tMap, uv + vec2(uPx.x, 0), 0.0).rgb + textureLod(tMap, uv - vec2(uPx.x, 0), 0.0).rgb + textureLod(tMap, uv + vec2(0, uPx.y), 0.0).rgb + textureLod(tMap, uv - vec2(0, uPx.y), 0.0).rgb;
      return max(M.rgb + (M.rgb - s * 0.25) * uSharp, 0.0);
    }
    vec2 d = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se)); d.y = -d.y; d = vec2(d.x, -d.y);
    float k = 1.0 / (min(abs(d.x), abs(d.y)) + max((nw + ne + sw + se) * 0.03125, 0.0078)); d = clamp(d * k, -8.0, 8.0) * uPx;
    vec3 a = 0.5 * (textureLod(tMap, uv - d / 6.0, 0.0).rgb + textureLod(tMap, uv + d / 6.0, 0.0).rgb); vec3 b = a * 0.5 + 0.25 * (textureLod(tMap, uv - d * 0.5, 0.0).rgb + textureLod(tMap, uv + d * 0.5, 0.0).rgb);
    float lb = luma(b); return lb < lo || lb > hi ? a : b;
  }
  float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  void main() {
    vec3 c = fxaa(vUv); vec2 q = (vUv - 0.5) * vec2(mix(1.0, uAspect, 0.5), 1.0);
    c *= 1.0 - uVig * smoothstep(0.25, 1.05, length(q) * 1.15);
    float t = floor(uTime * 24.0), g = h(gl_FragCoord.xy + t * 17.0) + h(gl_FragCoord.xy + 91.0 + t * 29.0) - 1.0;
    c += g * 0.017 * (1.0 - 0.6 * luma(c));
    gl_FragColor = vec4(c, 1.0);
  }`;

const HF = THREE.HalfFloatType;
export class Post {
  constructor(renderer, scene, camera) {
    Object.assign(this, { renderer, scene, camera });
    renderer.toneMapping = THREE.NoToneMapping; // done here, after everything is in
    this.quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)));
    this.quad.frustumCulled = false;
    this.flat = new THREE.Camera();
    this.px = { value: new THREE.Vector2() }; this.half = { value: new THREE.Vector2() };
    this.clip = { value: new THREE.Vector2() }; this.tan = { value: new THREE.Vector2() }; this.depth = { value: null };
    this.time = { value: 0 }; this.night = { value: 0 }; this.exposure = { value: 1 }; this.aspect = { value: 1 };
    const view = { tDepth: this.depth, uClip: this.clip, uTan: this.tan };
    const v = (value) => ({ value });
    const mat = (fragmentShader, uniforms, o = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: `#include <common>\n${fragmentShader}`, uniforms, depthTest: false, depthWrite: false, toneMapped: false, fog: false, blending: THREE.NoBlending, ...o });
    this.m = {
      ao: mat(AO, { ...view, uPx: this.half, uSteps: v(6), uProj: v(1) }),
      aoBlur: mat(AO_BLUR, { tMap: v(null), uPx: this.half }),
      march: mat(MARCH, { ...view, hlGrid: L.hlGrid, hlGridOn: L.hlGridOn, tShadow: v(null), uShadowM: v(new THREE.Matrix4()), uCam: v(new THREE.Matrix4()), uShadowOn: v(0), uSteps: v(8), uNight: this.night, uTime: this.time, uSun: L.hlSunDir, uSunCol: v(new THREE.Color()), uLampCol: v(new THREE.Color()), uAmb: v(new THREE.Color()) }),
      marchBlur: mat(MARCH_BLUR, { tMap: v(null), tAO: v(null), uPx: this.half }),
      down: mat(DOWN, { tMap: v(null), tHands: v(null), uPx: v(new THREE.Vector2()), uFirst: v(0), uHands: v(0), uExposure: this.exposure }),
      up: mat(UP, { tMap: v(null), uPx: v(new THREE.Vector2()), uMix: v(0.6) }, { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, transparent: true }),
      comp: mat(COMPOSITE, { ...view, tMap: v(null), tHands: v(null), tAO: v(null), tMarch: v(null), tBloom: v(null), uPx: this.px, uHalf: this.half, uAO: v(0), uMarch: v(0), uBloom: v(0.05), uHands: v(0), uExposure: this.exposure, uDof: v(0), uNight: this.night, uAspect: this.aspect }),
      finish: mat(FINISH, { tMap: v(null), uPx: this.px, uTime: this.time, uSharp: v(0.12), uVig: v(0.3), uAspect: this.aspect }),
    };
    this.t = {};
    // stands in for the shadow map while there is none
    this.noShadow = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.noShadow.compareFunction = THREE.LessEqualCompare; this.noShadow.needsUpdate = true;
    this.w = this.h = 0;
  }

  setQuality(p) { this.p = p; this.w = 0; }

  /** Canvas size in CSS pixels. Rebuilds the targets, and says so, when anything changed. */
  resize(cw, ch) {
    const p = this.p, dpr = Math.min(devicePixelRatio || 1, p.maxDpr);
    const w = Math.max(2, Math.round((cw * dpr * p.scale) / 2) * 2), h = Math.max(2, Math.round((ch * dpr * p.scale) / 2) * 2);
    if (w === this.w && h === this.h && this.cw === cw) return false;
    Object.assign(this, { w, h, cw, drawn: false });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(cw, ch, false);
    for (const t of Object.values(this.t)) for (const q of [t].flat()) { q.depthTexture?.dispose(); q.dispose(); }
    const rt = (a, b, o = {}) => new THREE.WebGLRenderTarget(a, b, { type: HF, depthBuffer: false, ...o });
    const hw = w / 2, hh = h / 2;
    const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.t = {
      scene: rt(w, h, { depthBuffer: true, samples: p.msaa, depthTexture }),
      hands: rt(w, h, { depthBuffer: true, samples: p.msaa, resolveDepthBuffer: false }),
      ldr: rt(w, h, { type: THREE.UnsignedByteType }),
      bloom: [],
    };
    if (p.ao) { this.t.ao = rt(hw, hh, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.t.ao2 = this.t.ao.clone(); }
    if (p.march) { this.t.march = rt(hw, hh); this.t.march2 = rt(hw, hh); }
    for (let i = 1; i <= p.bloom; i++) this.t.bloom.push(rt(Math.max(2, w >> i), Math.max(2, h >> i)));
    this.depth.value = depthTexture;
    this.px.value.set(1 / w, 1 / h); this.half.value.set(1 / hw, 1 / hh); this.aspect.value = w / h;
    this.m.ao.uniforms.uSteps.value = p.ao; this.m.march.uniforms.uSteps.value = p.march;
    return true;
  }

  pass(m, target) {
    this.quad.material = m;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad, this.flat);
  }

  /** o: { dt, time, night, exposure, vm (or null), ads, sun: { map, matrix, color }, lamp, amb } */
  render(o) {
    const { renderer: r, camera: c, t, m, p } = this;
    const auto = r.autoClear;
    r.autoClear = false;
    this.time.value = o.time % 1000; this.night.value = o.night ? 1 : 0; this.exposure.value = o.exposure;
    // reflections look back at the last frame; only multisampled targets may be read while they are drawn to
    L.hlPrevOn.value = p.msaa && this.drawn ? 1 : 0; L.hlPrev.value = p.msaa ? t.scene.texture : null; L.hlPrevZ.value = p.msaa ? t.scene.depthTexture : null;
    L.hlClip.value.set(c.near, c.far);
    r.setRenderTarget(t.scene);
    r.clear();
    r.render(this.scene, c);

    L.hlPrevM.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.drawn = true;
    this.clip.value.set(c.near, c.far);
    const ty = Math.tan((c.fov * Math.PI) / 360) / c.zoom;
    this.tan.value.set(ty * c.aspect, ty);
    if (p.ao) {
      m.ao.uniforms.uProj.value = (this.h / 4) / ty;
      this.pass(m.ao, t.ao);
      m.aoBlur.uniforms.tMap.value = t.ao.texture;
      this.pass(m.aoBlur, t.ao2);
    }
    if (p.march) {
      const u = m.march.uniforms, map = o.sun.map;
      u.uCam.value.copy(c.matrixWorld); u.uSunCol.value.copy(o.sun.color); u.uLampCol.value.copy(o.lamp); u.uAmb.value.copy(o.amb);
      u.uShadowOn.value = map ? 1 : 0; u.tShadow.value = map || this.noShadow; if (map) u.uShadowM.value.copy(o.sun.matrix);
      this.pass(m.march, t.march);
      m.marchBlur.uniforms.tMap.value = t.march.texture;
      this.pass(m.marchBlur, t.march2);
    }
    if (o.vm) {
      r.setRenderTarget(t.hands);
      const a = r.getClearAlpha(); r.getClearColor(TMP); r.setClearColor(0, 0); r.clear(); r.setClearColor(TMP, a);
      o.vm.render(r, c.aspect);
    }
    // bloom
    const d = m.down.uniforms;
    let src = t.scene, sw = this.w, sh = this.h;
    t.bloom.forEach((b, i) => {
      d.tMap.value = src.texture; d.uPx.value.set(1 / sw, 1 / sh); d.uFirst.value = i ? 0 : 1; d.uHands.value = o.vm ? 1 : 0; d.tHands.value = t.hands.texture;
      this.pass(m.down, b);
      src = b; sw = b.width; sh = b.height;
    });
    for (let i = t.bloom.length - 2; i >= 0; i--) {
      const s = t.bloom[i + 1];
      m.up.uniforms.tMap.value = s.texture; m.up.uniforms.uPx.value.set(1 / s.width, 1 / s.height); m.up.uniforms.uMix.value = 0.62;
      this.pass(m.up, t.bloom[i]);
    }
    const k = m.comp.uniforms;
    k.tMap.value = t.scene.texture; k.tHands.value = t.hands.texture; k.uHands.value = o.vm ? 1 : 0;
    k.tAO.value = t.ao2?.texture || null; k.uAO.value = p.ao ? 1 : 0; k.tMarch.value = t.march2?.texture || null; k.uMarch.value = p.march ? 1 : 0;
    k.tBloom.value = t.bloom[0].texture; k.uBloom.value = o.night ? 0.085 : 0.05; k.uDof.value = p.dof ? o.ads || 0 : 0;
    this.pass(m.comp, t.ldr);
    const f = m.finish.uniforms;
    f.tMap.value = t.ldr.texture; f.uSharp.value = p.scale < 1 ? 0.3 : 0.12; f.uVig.value = 0.3 + 0.1 * (o.ads || 0);
    this.pass(m.finish, null);
    r.autoClear = auto;
  }
}
const TMP = new THREE.Color();
