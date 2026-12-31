// Surface materials by key (the `m` of shared/map.js boxes). Everything that draws the town asks here.
//   material(key)  shared MeshStandardMaterial, vertex colours on (a darkening/AO tint, and the paint colour for `trim`)
//   scaleOf(key)   metres covered by one repeat of the texture; UVs are world metres / scale
//   fitOf(key)     true: stretch one repeat over each face instead (crates)
// Puddles in the paving are here too (`puddle`); how wet the town is and what they reflect come from light_chunks.js (hlWet, hlReflect).
// Textures are made by art/materials/make.py: surf_<key>_c (albedo), _n (normal), _o (AO, roughness, metalness).
import * as THREE from 'three';
import { boxes, decor } from '@shared/map.js';
import { texture } from './assets.js';
import { LITE, packOrm } from './lite.js';
import { SITE } from './site.js';

// key: [metres per tile, {
//   tex    another key's normal and ORM (the paint differs, the relief doesn't)
//   vary   strength of the slow colour drift that hides the repeat
//   dirt   how much rain, sills and splashing mark it
//   breakup  cover the repeat by blending in a second, turned copy (only for loose stuff without joints)
//   loose  instanced pieces of it (field stones, filled bags) are scaled every which way, so they take the
//          texture from world space instead of their stretched UVs
//   puddle rain stands in the hollows of it
//   under  render: the masonry that shows where it has fallen off
//   fit, normal (strength), glass }]
const MATS = {
  cream: [3.2, { vary: 1, dirt: 1, under: 'stone' }], rose: [3.2, { tex: 'cream', vary: 1, dirt: 1, under: 'brick' }],
  plaster: [3.2, { tex: 'cream', vary: 0.7, dirt: 0.35, normal: 0.6 }],
  brick: [2, { vary: 1, dirt: 0.8 }], stone: [3.2, { vary: 0.9, dirt: 0.8, loose: true }], limestone: [1.5, { vary: 0.7, dirt: 0.7 }], concrete: [2.4, { vary: 0.8, dirt: 0.9 }],
  flag: [3, { vary: 0.7, dirt: 0.6 }], cobble: [4, { vary: 1.1, dirt: 1, puddle: true }],
  grass: [4, { vary: 1, dirt: 0.5, breakup: true }], mud: [4, { vary: 1, dirt: 0.6, breakup: true }], dirt: [2.5, { vary: 1, dirt: 0.5, breakup: true }],
  planks: [2, { vary: 0.9, dirt: 0.5 }], barn: [1.5, { vary: 1.1, dirt: 0.8 }], timber: [1, { vary: 0.8, dirt: 0.6 }], trim: [1, { vary: 0.5, dirt: 0.6 }], cart: [1, { vary: 0.7, dirt: 0.6 }],
  crate: [1, { fit: true, vary: 0.8, dirt: 0.7 }],
  sandbag: [0.8, { vary: 0.7, dirt: 0.7, loose: true }], canvas: [1, { vary: 0.6, dirt: 0.5, loose: true }], rope: [0.25, { vary: 0.4, dirt: 0.3 }],
  hedge: [1.6, { vary: 1.2, dirt: 0 }], hay: [1.6, { vary: 0.9, dirt: 0.3 }], bark: [1.2, { vary: 0.7, dirt: 0.5 }],
  iron: [1, { vary: 0.5, dirt: 0.3 }], metalDark: [1, { vary: 0.4, dirt: 0.2 }], truck: [2, { vary: 0.5, dirt: 0.7 }],
  roof: [2.4, { vary: 1.1, dirt: 0 }], slate: [2.4, { vary: 1, dirt: 0 }],
  glass: [0.6, { vary: 0, dirt: 0.2, glass: true }],
};

const maps = {};
const map = (key, part) => (maps[key + part] ||= texture(`surf_${key}_${part}.webp`, { srgb: part === 'c' }));
for (const [key, [, o]] of Object.entries(MATS)) { map(key, 'c'); if (!LITE) { map(o.tex || key, 'n'); map(o.tex || key, 'o'); } }

// ---------------------------------------------------------------- where things are, for the weathering
// A plan of the town, 10 cm per pixel: r/g window sills on the ground/first floor (stains run down from
// them), b indoors, a how close the nearest wall foot is (dirt and moss gather there). Beside it, a second
// plan: r house corners, where render breaks first.
const [PW, PH] = SITE.plan, CELL = 0.1;
function plan() {
  const a = new Uint8Array(PW * PH * 4), out = new Uint8Array(PW * PH * 8);
  const fill = (ch, x0, z0, x1, z1, v) => {
    const at = (q, n) => Math.min(n, Math.max(0, Math.round(q / CELL + n / 2)));
    for (let j = at(z0, PH); j < at(z1, PH); j++) for (let i = at(x0, PW); i < at(x1, PW); i++) a[(j * PW + i) * 4 + ch] = v;
  };
  const corners = [], foot = new Float32Array(PW * PH);
  for (const b of boxes) {
    if (b.y0 === 0 && b.y1 === 0.02) {
      fill(2, b.x0 - 0.05, b.z0 - 0.05, b.x1 + 0.05, b.z1 + 0.05, 255);
      for (const x of [b.x0 - 0.3, b.x1 + 0.3]) for (const z of [b.z0 - 0.3, b.z1 + 0.3]) corners.push([x, z]);
    }
    if (b.m !== 'none' && b.y0 > -0.6 && b.y0 < 0.05 && b.y1 > 0.5) fill(3, b.x0, b.z0, b.x1, b.z1, 255);
  }
  for (const d of decor) {
    if (d.type !== 'window') continue;
    const along = Math.abs(Math.cos(d.rot)) > 0.5, w = d.w / 2 + 0.06, t = 0.22;
    fill(d.y > 2.5 ? 1 : 0, d.x - (along ? w : t), d.z - (along ? t : w), d.x + (along ? w : t), d.z + (along ? t : w), 255);
  }
  // spread the walls out over about half a metre
  for (let k = 0; k < foot.length; k++) foot[k] = a[k * 4 + 3];
  const tmp = new Float32Array(foot.length), r = 4;
  for (let pass = 0; pass < 2; pass++) for (const [src, dst, step] of [[foot, tmp, 1], [tmp, foot, PW]]) {
    for (let k = 0; k < src.length; k++) { let s = 0; for (let q = -r; q <= r; q++) s += src[k + q * step] || 0; dst[k] = s / (2 * r + 1); }
  }
  for (let k = 0; k < foot.length; k++) a[k * 4 + 3] = Math.min(255, foot[k] * 1.6);
  for (let j = 0; j < PH; j++) out.set(a.subarray(j * PW * 4, (j + 1) * PW * 4), j * PW * 8);
  for (const [cx, cz] of corners) for (let dj = -12; dj <= 12; dj++) for (let di = -12; di <= 12; di++) {
    const i = Math.round(cx / CELL + PW / 2) + di, j = Math.round(cz / CELL + PH / 2) + dj;
    if (i >= 0 && j >= 0 && i < PW && j < PH) { const k = (j * PW * 2 + PW + i) * 4; out[k] = Math.max(out[k], 255 * Math.max(0, 1 - Math.hypot(di, dj) / 10)); }
  }
  const t = new THREE.DataTexture(out, PW * 2, PH);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
const shared = { uSMacro: { value: texture('surf_macro.webp') }, uSPlan: { value: plan() } };

// ---------------------------------------------------------------- shader
// One addition to the standard material for every key; strengths are uniforms, so the whole town needs only
// five programs (plain, paving with puddles, `breakup` ground, `loose` pieces, render that has fallen off).
const HEAD = `
varying vec3 vSp; varying vec3 vSn;
uniform sampler2D uSMacro, uSPlan; uniform float uSVary, uSDirt;
#ifdef SURF_UNDER
uniform sampler2D uSUC, uSUN; uniform float uSUS;
#endif
#ifdef SURF_LOOSE
varying vec3 vSo; uniform float uSScale; vec2 sLu, sDx, sDy;
#endif
float sWet = 0.0, sRough = 0.0, sLoss = 0.0, sTurn = 0.0, sPool = 0.0;
float sRamp(float a, float b, float x) { return clamp((x - a) / (b - a), 0.0, 1.0); }
`;
const COLOUR = `
vec3 sN = normalize(vSn);
float sFlat = step(0.6, abs(sN.y));
vec2 sUv = sFlat > 0.5 ? vSp.xz : (abs(sN.x) > abs(sN.z) ? vSp.zy : vSp.xy);
vec3 sA = texture2D(uSMacro, sUv * 0.071 + 0.13).rgb, sB = texture2D(uSMacro, sUv.yx * 0.29 + 0.41).rgb;
#ifdef SURF_BREAK
sTurn = smoothstep(0.42, 0.58, sB.g * 0.7 + sA.g * 0.3);
vec4 sampledDiffuseColor = mix(texture2D(map, vMapUv), texture2D(map, 0.37 - vMapUv * 0.83), sTurn);
#elif defined(SURF_LOOSE)
{
  vec3 dx = dFdx(vSp), dy = dFdy(vSp), k = vec3(1.0 / uSScale);
  bool byX = abs(sN.x) > abs(sN.z);
  if (vSo.z > 0.5) {
    sLu = sUv * k.x + vSo.xy;
    sDx = (sFlat > 0.5 ? dx.xz : byX ? dx.zy : dx.xy) * k.x; sDy = (sFlat > 0.5 ? dy.xz : byX ? dy.zy : dy.xy) * k.x;
  } else { sLu = vMapUv; sDx = dFdx(vMapUv); sDy = dFdy(vMapUv); }
}
vec4 sampledDiffuseColor = textureGrad(map, sLu, sDx, sDy);
#else
vec4 sampledDiffuseColor = texture2D(map, vMapUv);
#endif
vec2 sAt = clamp((vSp.xz + sN.xz * 0.12) / vec2(${(PW * CELL).toFixed(1)}, ${(PH * CELL).toFixed(1)}) + 0.5, 0.001, 0.999) * vec2(0.5, 1.0);
vec4 sPlan = texture2D(uSPlan, sAt);
float sOut = 1.0 - sPlan.b * step(-0.1, vSp.y), sWall = 1.0 - sFlat;
#ifdef SURF_UNDER
float sFine = texture2D(uSMacro, sUv * 1.37).b;
// it breaks where walls get wet or knocked: the foot, the corners, under the sills; hardly ever elsewhere
float sWeak = 0.115 * sRamp(1.1, 0.0, vSp.y) + 0.10 * texture2D(uSPlan, sAt + vec2(0.5, 0.0)).r * sRamp(6.5, 1.0, vSp.y);
sWeak = max(sWeak, 0.085 * max(sPlan.r * sRamp(0.35, 0.8, vSp.y) * step(vSp.y, 0.97), sPlan.g * sRamp(3.3, 3.8, vSp.y) * step(vSp.y, 3.97)));
float sL = sA.g * 0.62 + sB.r * 0.2 + sB.b * 0.12 + sFine * 0.06 + sWeak;
sLoss = smoothstep(0.748, 0.758, sL) * sOut * sWall;
vec3 sUnder = texture2D(uSUC, sUv / uSUS).rgb;
// the broken edge of the render: grubby towards it, then its shadow on the masonry
sampledDiffuseColor.rgb *= 1.0 - 0.16 * smoothstep(0.70, 0.75, sL) * sOut * sWall;
sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, sUnder * mix(0.55, 0.92, smoothstep(0.754, 0.79, sL)), sLoss);
#endif
diffuseColor *= sampledDiffuseColor;
{
  vec3 c = diffuseColor.rgb;
  // slow drift in brightness and warmth
  c *= 1.0 + uSVary * ((sA.r - 0.5) * 0.75 + (sB.g - 0.5) * 0.42);
  c *= 1.0 + uSVary * (sA.g - 0.5) * vec3(0.16, 0.02, -0.2);
  sRough += uSVary * (sB.r - 0.5) * 0.16;
  float y = vSp.y, d = uSDirt * sOut;
  if (d > 0.0) {
    float n = texture2D(uSMacro, vec2((sUv.x + sUv.y * 0.02) * 0.53, sUv.y * 0.03)).b, n2 = texture2D(uSMacro, vec2(sUv.x * 1.9, sUv.y * 0.09 + 0.3)).b;
    float run = sRamp(0.42, 0.72, n * 0.6 + n2 * 0.45);
    // rain: faint streaks everywhere, heavy ones from the sills down
    float s0 = sPlan.r * step(y, 0.97) * exp(-max(0.97 - y, 0.0) * 1.3), s1 = sPlan.g * step(y, 3.97) * exp(-max(3.97 - y, 0.0) * 0.9);
    float streak = sWall * d * (run * 0.07 + max(s0, s1) * (0.10 + run * 0.5));
    c *= mix(vec3(1.0), vec3(0.42, 0.40, 0.35), clamp(streak, 0.0, 0.85));
    // splashed earth and moss climbing from the foot of the wall
    float foot = sWall * d * sRamp(0.15 + sA.r * 0.55 + (sB.b - 0.5) * 0.5, 0.0, y) * step(-0.05, y);
    c = mix(c, c * vec3(0.55, 0.49, 0.40), foot * 0.65);
    c = mix(c, vec3(0.052, 0.062, 0.022) * (0.6 + sB.b), foot * smoothstep(0.52, 0.72, sB.b * 0.6 + sA.g * 0.4) * 0.6);
    // and lying along it on the ground
    float edge = (1.0 - sWall) * d * step(0.0, sN.y) * smoothstep(0.12, 0.75, sPlan.a + (sB.b - 0.5) * 0.5) * step(-0.05, y) * step(y, 0.06);
    c = mix(c, vec3(0.092, 0.075, 0.05) * (0.55 + sB.b), edge * 0.62);
    sRough += 0.1 * edge;
    // below the quays: wet, dark, a band of green at the waterline
    float low = sRamp(0.0 + (sB.g - 0.5) * 0.35, -0.55, y);
    c *= mix(vec3(1.0), vec3(0.42, 0.44, 0.38), low);
    c = mix(c, vec3(0.030, 0.040, 0.014) * (0.5 + sB.b * 1.2), low * smoothstep(0.35, 0.6, sB.b * 0.6 + sB.g * 0.4) * 0.75);
    sWet = max(sWet, low * 0.8);
  }
  #ifdef SURF_POOL
  { // the one source of standing water: a clear pool, a damp margin round it, and a sheen on all paving in the wet
    float lie = hlWet * 0.13 + sA.r * 0.72 + sA.b * 0.13 + sB.g * 0.15, p = sOut * step(0.9, sN.y), damp = p * smoothstep(0.57, 0.64, lie);
    sPool = p * smoothstep(0.640, 0.650, lie);
    sWet = max(sWet, max(sPool, max(damp * 0.6, p * hlWet * 0.35 * (1.0 - 0.7 * smoothstep(8.0, 40.0, distance(vSp, cameraPosition))))));
    c *= 1.0 - 0.38 * damp - 0.22 * sPool;
  }
  #endif
  diffuseColor.rgb = max(c, vec3(0.0));
}
`;
const swap = (src, what, by) => { if (!src.includes(what)) throw new Error(`shader chunk changed: ${what}`); return src.replace(what, by); };
function patch(shader, own, kind) {
  Object.assign(shader.uniforms, shared, own);
  shader.vertexShader = swap(shader.vertexShader, '#include <common>', '#include <common>\nvarying vec3 vSp; varying vec3 vSn;\n#ifdef SURF_LOOSE\nvarying vec3 vSo;\n#endif');
  shader.vertexShader = swap(shader.vertexShader, '#include <project_vertex>', `#include <project_vertex>
    { mat4 w = modelMatrix;
    #ifdef USE_INSTANCING
      w = w * instanceMatrix;
    #endif
    #ifdef SURF_LOOSE
      vSo = vec3(0.0);
      #ifdef USE_INSTANCING
        vSo = vec3(fract(w[3].xz * 7.31 + w[3].y * 3.7), 1.0);
      #endif
    #endif
      vSp = (w * vec4(transformed, 1.0)).xyz; vSn = mat3(w) * objectNormal; }`);
  let f = swap(shader.fragmentShader, '#include <common>', `#include <common>${HEAD}`);
  f = swap(f, '#include <map_fragment>', COLOUR);
  f = swap(f, '#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
    roughnessFactor = mix(roughnessFactor + sRough, 0.95, sLoss); roughnessFactor = clamp(mix(roughnessFactor, 0.14, sWet), 0.05, 1.0);
    roughnessFactor = mix(roughnessFactor, 0.03, sPool);`);
  if (kind === 'SURF_POOL') f = swap(f, '#include <lights_fragment_maps>', `#include <lights_fragment_maps>
    #if defined(HL_REFLECT) && defined(USE_FOG)
      radiance *= mix(1.0, hlSkyGain, min(sWet * 1.6, 1.0));
      if (sPool > 0.02) { vec4 got = hlReflect(vSp, reflect(normalize(vSp - cameraPosition), vec3(0.0, 1.0, 0.0))); radiance = mix(radiance, got.rgb, got.a * sPool); }
    #endif`);
  let n = THREE.ShaderChunk.normal_fragment_maps;
  const sample = 'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;';
  n = swap(n, sample, `${sample}
    ${kind === 'SURF_LOOSE' ? 'mapN = textureGrad(normalMap, sLu, sDx, sDy).xyz * 2.0 - 1.0;' : ''}
    ${kind === 'SURF_BREAK' ? 'vec3 turned = texture2D(normalMap, 0.37 - vNormalMapUv * 0.83).xyz * 2.0 - 1.0; mapN = mix(mapN, vec3(-turned.xy, turned.z), sTurn);' : ''}
    ${own.uSUN ? 'mapN = mix(mapN, texture2D(uSUN, sUv / uSUS).xyz * 2.0 - 1.0, sLoss);' : ''}
    mapN.xy *= (1.0 - 0.75 * sWet) * (1.0 - sPool);`);
  shader.fragmentShader = swap(f, '#include <normal_fragment_maps>', n);
  packOrm(shader);
}

const mats = {};
export function material(key) {
  if (mats[key]) return mats[key];
  const [, o] = MATS[key];
  if (LITE) {
    const metal = key === 'iron' || key === 'metalDark';
    return (mats[key] = new THREE.MeshStandardMaterial({ name: key, vertexColors: true, map: map(key, 'c'), roughness: o.glass ? 0.15 : metal ? 0.55 : 0.88, metalness: metal ? 0.6 : 0, ...(o.glass && { transparent: true, depthWrite: false, side: THREE.DoubleSide }) }));
  }
  const rel = o.tex || key, orm = map(rel, 'o');
  const m = (mats[key] = new THREE.MeshStandardMaterial({
    name: key, vertexColors: true, map: map(key, 'c'), normalMap: map(rel, 'n'), aoMap: orm, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1,
    normalScale: new THREE.Vector2().setScalar(o.normal ?? 1),
  }));
  if (o.glass) Object.assign(m, { transparent: true, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.4 });
  const own = { uSVary: { value: o.vary }, uSDirt: { value: o.dirt }, uSScale: { value: MATS[key][0] } };
  if (o.under) Object.assign(own, { uSUC: { value: map(o.under, 'c') }, uSUN: { value: map(o.under, 'n') }, uSUS: { value: MATS[o.under][0] } });
  const kind = o.under ? 'SURF_UNDER' : o.breakup ? 'SURF_BREAK' : o.loose ? 'SURF_LOOSE' : o.puddle ? 'SURF_POOL' : '';
  if (kind) m.defines = { ...m.defines, [kind]: '' };
  if (o.puddle) m.defines.HL_REFLECT = '';
  m.onBeforeCompile = (s) => patch(s, own, kind);
  m.customProgramCacheKey = () => `surface ${kind}`;
  return m;
}

export const scaleOf = (key) => MATS[key][0];
export const fitOf = (key) => !!MATS[key][1].fit;
export const MATERIAL_KEYS = Object.keys(MATS);
