// The two militias: one kit atlas dyed per team, six heads, two hats. Three skinned meshes' worth of
// detail levels share a skeleton; a soldier is two draws plus the gun.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { preload, model, texture } from './assets.js';
import { LITE, packOrm } from './lite.js';
import { Rig, V, turn, mix, ease, clamp } from './rig.js';

preload('soldier');
const srgb = { srgb: true, repeat: false }, data = { repeat: false };
const T = {
  kit: texture('sol_kit_c.webp', srgb), kitM: texture('sol_kit_m.webp', data),
  m: texture('sol_skin_m.webp', srgb), f: texture('sol_skin_f.webp', srgb), skinO: texture('sol_skin_rm.webp', data),
  ...(!LITE && { kitN: texture('sol_kit_n.webp', data), kitO: texture('sol_kit_orm.webp', data), skinN: texture('sol_skin_n.webp', data), weave: texture('sol_weave.webp') }),
};
for (const k in T) if (k !== 'weave') T[k].flipY = false;

// multiplied into the neutral wool (linear greys around 0.36)
const DYE = { kestrel: 0x8199b6, fox: 0x9f7a60, solo: [0x9a9a78, 0x9c7c76, 0x7f9498, 0x8d8492, 0xb09a72, 0x7f9684, 0x8a8a86, 0x9c8670] };
const SKIN = { m1: 0xffffff, m2: 0x8c7468, m3: 0xf2d9b8, m4: 0xffe9dc, f1: 0xfff0e6, f2: 0xbf9f8c };
const HAIR = { m1: 0xb79468, m2: 0x4a423e, m3: 0x5a5350, m4: 0xd8d2c8, f1: 0xe0a060, f2: 0x6a5a50 };
const HEADS = ['m1', 'm3', 'f1', 'm2', 'm4', 'f2'];
const LODS = [0, 11, 27];

/** Colour and dye only. */
function liteKit(dye) {
  const m = new THREE.MeshStandardMaterial({ map: T.kit, roughness: 0.85 }), c = new THREE.Color(dye);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { dye: { value: c }, dyeMap: { value: T.kitM } });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 dye; uniform sampler2D dyeMap;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n        diffuseColor.rgb *= mix(vec3(1.0), dye, texture2D(dyeMap, vMapUv).g);');
  };
  m.customProgramCacheKey = () => 'sol-kit-lite';
  return m;
}
function kitMaterial(dye) {
  if (LITE) return liteKit(dye);
  const m = new THREE.MeshStandardMaterial({ map: T.kit, normalMap: T.kitN, aoMap: T.kitO, roughnessMap: T.kitO, metalnessMap: T.kitO, roughness: 1, metalness: 1, aoMapIntensity: 1 });
  m.normalScale.set(1, -1); // painted v-up, sampled v-down
  const c = new THREE.Color(dye);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { dye: { value: c }, dyeMap: { value: T.kitM }, weave: { value: T.weave } });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 dye; uniform sampler2D dyeMap, weave; vec3 thread;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float dyed = texture2D(dyeMap, vMapUv).g;
        thread = texture2D(weave, vMapUv * 86.0).xyz;
        float close = 1.0 - smoothstep(1.5, 7.0, length(vViewPosition));
        diffuseColor.rgb *= mix(vec3(1.0), dye, dyed) * mix(1.0, 0.72 + 0.62 * thread.b, close);`)
      .replace('#include <normal_fragment_maps>', `vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
        mapN.xy *= normalScale;
        mapN.xy += (thread.xy - 0.5) * vec2(0.55, -0.55) * (1.0 - smoothstep(1.5, 7.0, length(vViewPosition)));
        normal = normalize(tbn * mapN);`)
      // wool scatters light at grazing angles
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n        float rim = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 4.0);\n        diffuseColor.rgb *= 1.0 + rim * 0.9;');
    packOrm(s);
  };
  m.customProgramCacheKey = () => 'sol-kit';
  return m;
}
function skinMaterial(head) {
  const m = new THREE.MeshStandardMaterial({ map: T[head[0]], normalMap: T.skinN, roughnessMap: T.skinO, roughness: 1, metalness: 0, alphaTest: 0.42 });
  if (LITE) { m.normalMap = m.roughnessMap = null; m.roughness = 0.6; }
  m.normalScale.set(0.9, -0.9);
  const tone = new THREE.Color(SKIN[head]), hair = new THREE.Color(HAIR[head]).multiplyScalar(1.6);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tone: { value: tone }, hair: { value: hair }, hairMap: { value: T.skinO } });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 tone, hair; uniform sampler2D hairMap; float flesh;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float hm = texture2D(hairMap, vMapUv).r;
        bool wet = vMapUv.x > 0.555 && vMapUv.x < 0.98 && vMapUv.y > 0.58 && vMapUv.y < 0.745; // eyes and lashes
        flesh = wet ? 0.0 : 1.0 - smoothstep(0.3, 0.9, hm);
        diffuseColor.rgb *= wet ? vec3(1.0) : mix(tone, hair, smoothstep(0.3, 0.9, hm));`)
      // light bleeds red through skin where it turns away from the sun
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= mix(vec3(1.0), vec3(1.03, 1.0, 0.98), flesh);
        reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(1.05, 0.99, 0.97), flesh);`);
  };
  m.customProgramCacheKey = () => 'sol-skin';
  return m;
}

const cache = new Map();
const once = (k, make) => { if (!cache.has(k)) cache.set(k, make()); return cache.get(k); };
let src = null;
/** The gltf sorted by mesh name, geometries merged with their hats. */
function source() {
  if (src) return src;
  const g = model('soldier').scene, geo = {};
  let skinned = null;
  g.traverse((o) => { if (o.isSkinnedMesh) { geo[o.name] = o.geometry; skinned = o; } });
  const kit = (hat, l) => once(`${hat}${l}`, () => mergeGeometries([geo[`kit${l}`], geo[`${hat}${l}`]]));
  src = { geo, kit, g, bind: skinned.bindMatrix };
  return src;
}

/** Everything a soldier wears. team: 0 Kestrels, 1 Foxes, -1 everyone for themselves. */
export function makeSoldier(slot, team) {
  const S = source(), obj = SkeletonUtils.clone(S.g), old = [];
  obj.traverse((o) => { if (o.isSkinnedMesh) old.push(o); });
  const skeleton = old[0].skeleton;
  for (const o of old) o.parent.remove(o);
  const hat = team < 0 ? (slot % 2 ? 'hat' : 'beret') : team === 1 ? 'hat' : 'beret', head = HEADS[slot % HEADS.length];
  const dye = team < 0 ? DYE.solo[slot % DYE.solo.length] : team === 1 ? DYE.fox : DYE.kestrel;
  const mats = [once(`kit${dye}`, () => kitMaterial(dye)), once(`skin${head}`, () => skinMaterial(head))];
  const lod = new THREE.LOD();
  LODS.forEach((dist, l) => {
    const g = new THREE.Group();
    [S.kit(hat, l), S.geo[`${head}_${l}`]].forEach((q, i) => {
      const m = new THREE.SkinnedMesh(q, mats[i]);
      m.castShadow = true; m.receiveShadow = l < 2;
      m.bind(skeleton, S.bind);
      g.add(m);
    });
    lod.addLevel(g, dist, 0.08);
  });
  obj.add(lod);
  return new Soldier(obj);
}

// Frames of the two gripping hands at rest (from art/soldiers/skin.py): fingers, thumb side, palm, and the
// middle of what they hold, seen from the wrist.
const frame = (f, k, c, w) => {
  const A = V(...f).normalize(), B = V(...k); B.addScaledVector(A, -A.dot(B)).normalize();
  return { rest: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(A, B, V().crossVectors(A, B))).invert(), c: V(...c).sub(V(...w)) };
};
const HOLD = {
  L: frame([-0.4348, -0.4673, -0.7698], [0.5035, 0.5826, -0.6381], [-0.5051, 1.0211, -0.2049], [-0.4788, 1.0926, -0.1393]),
  R: frame([0.4348, -0.4673, -0.7698], [-0.5035, 0.5826, -0.6381], [0.5067, 1.0282, -0.1996], [0.4788, 1.0926, -0.1393]),
};
const M = new THREE.Matrix4(), F = V(), K = V(), N = V(), p = V(), c = V(), pole = V(), q = new THREE.Quaternion(), qg = new THREE.Quaternion(), qa = new THREE.Quaternion();

export class Soldier extends Rig {
  constructor(obj) {
    super(obj);
    this.g = { p: V(0.12, 1.2, -0.4), q: new THREE.Quaternion() };
    this.hold = { reload: 0, ads: 0, run: 0, left: 1 };
    this.reloadT = 0;
  }

  /** Cheek down to the stock: the head rolls about the eyes, which stay where the server has them. */
  trunk(s) {
    const e = this.gun && this.gunKey !== 'pip' ? (0.35 + 0.65 * this.hold.ads) * (1 - this.hold.run) * (1 - this.hold.reload) : 0;
    this.b.head.d.multiply(turn(0.05 * e, 0.06 * e, 0.16 * e, q));
    this.b.neck.d.multiply(turn(0.08 * e, 0, 0.1 * e, q));
  }

  /** Turn a hand so its fingers, thumb side and palm face the given ways, then bring what it holds to `at`. */
  grab(n, at, fingers, thumb, elbow) {
    const h = HOLD[n];
    F.copy(fingers).normalize(); K.copy(thumb).addScaledVector(F, -thumb.dot(F)).normalize(); N.crossVectors(F, K);
    q.setFromRotationMatrix(M.makeBasis(F, K, N)).multiply(h.rest);
    c.copy(h.c).applyQuaternion(q);
    this.reach(n, p.copy(at).sub(c), q, elbow);
  }

  arms(s, dt, C, g) {
    const h = this.hold, k = 1 - Math.exp(-dt * 11), gun = this.gun, lie = C.lie;
    h.ads += ((s.ads ? 1 : 0) - h.ads) * k; h.run += ((s.sprint && this.speed > 1 && !s.air ? 1 : 0) - h.run) * k;
    if (s.reload) this.reloadT += dt; else this.reloadT = 0;
    h.reload += ((s.reload ? 1 : 0) - h.reload) * k;
    if (!gun) return this.bare(s, C, g);
    const u = gun.userData, eye = this.eyeAt, pitch = clamp(s.pitch || 0, -1.35, 1.35), pistol = this.gunKey === 'pip', roll = (s.lean || 0) * 0.2;
    const thrust = Math.sin(Math.PI * Math.pow(this.swing, 1.6));
    // ---- the gun: shouldered along the aim, or carried across the chest
    turn(-pitch, 0, roll, qa);
    const sight = u.sight ?? 0.1;
    // sights on the eye when aiming; a hand lower and out over the pocket of the shoulder when not
    const x = pistol ? mix(0.06, 0.02, h.ads) : mix(0.105, 0.045, h.ads), y = -sight - mix(pistol ? 0.13 : 0.115, 0.012, h.ads), z = pistol ? -0.4 : mix(-0.25, -0.24, lie);
    const bob = g.amp * (1 - h.ads * 0.6);
    p.set(x + Math.sin(g.ph) * 0.008 * bob, y + Math.sin(g.ph * 2) * 0.008 * bob - lie * 0.0, z + this.kick * 0.045 - thrust * 0.24).applyQuaternion(qa).add(eye);
    qg.copy(qa).multiply(turn(thrust * 0.12 - this.kick * 0.055, 0, mix(0.06, 0, h.ads), q));
    if (h.run > 0.01) { // port arms, swinging with the stride
      const sw = Math.sin(g.ph);
      c.copy(this.b.chest.p).add(K.set(0.17 + sw * 0.035, 0.02 - Math.abs(sw) * 0.015, -0.27).applyQuaternion(this.b.chest.d));
      p.lerp(c, h.run); qg.slerp(turn(-0.62 + sw * 0.05, 0.95 + sw * 0.13, -0.25, q), h.run);
    }
    if (h.reload > 0.01) { // muzzle up, magazine towards the face
      const e = h.reload * (1 - lie * 0.5);
      p.add(c.set(-0.02, -0.075, 0.05).multiplyScalar(e)); qg.multiply(turn(-0.42 * e, 0.12 * e, -0.5 * e, q));
    }
    this.g.p.copy(p); this.g.q.copy(qg);
    gun.position.copy(p); gun.quaternion.copy(qg);

    // ---- right hand round the grip, finger along the trigger
    const G = this.g, dir = (o, a, b, d) => o.set(a, b, d).applyQuaternion(G.q);
    const at = (o, v) => o.copy(v).applyQuaternion(G.q).add(G.p);
    pole.set(0.95, -1, 0.3 - lie * 0.25).lerp(c.set(0.9, -0.5, 0.6), h.run);
    this.grab('R', at(this.r0 ||= V(), RG), dir(this.r1 ||= V(), -0.12, -0.34, -1), dir(this.r2 ||= V(), 0.0, 1, -0.3), this.r3 = (this.r3 || V()).copy(pole));
    // ---- left hand under the fore-end; off to the pouch and back for a reload
    const f = u.fore || [0, 0, -0.35], cyc = this.reloadT > 0 ? (this.reloadT % 1.25) / 1.25 : 0, away = h.reload * (cyc < 0.5 ? ease(0.05, 0.3, cyc) : 1 - ease(0.62, 0.92, cyc));
    at(this.l0 ||= V(), this.lv = (this.lv || V()).set(f[0], f[1] - (pistol ? 0.03 : 0.022), f[2]));
    // slide the hand back along the fore-end until the elbow can bend
    if (!pistol) {
      const sh = this.follow('clavicle.L') && this.follow('upperarm.L').p, room = (this.len.upper + this.len.fore) * 0.84;
      for (let i = 0; i < 9 && this.l0.distanceTo(sh) > room; i++) at(this.l0, this.lv.multiplyScalar(0.95));
    }
    if (h.reload > 0.01) { at(c, K.set(0, -0.09, -0.11)); this.l0.lerp(c, h.reload); } // to the magazine
    if (away > 0) { c.set(-0.15, 0.10, -0.17).applyQuaternion(this.b.hips.d).add(this.b.hips.p); this.l0.lerp(c, away); }
    if (pistol) { dir(this.l1 ||= V(), 0.55, -0.25, -0.75); dir(this.l2 ||= V(), -0.1, 1, -0.2); } else { dir(this.l1 ||= V(), 0.82, 0.12, -0.55); dir(this.l2 ||= V(), -0.5, 0.25, -0.82); }
    if (away > 0) { this.l1.lerp(c.set(0.3, -0.75, -0.5), away); this.l2.lerp(c.set(0.7, 0.4, -0.4), away); }
    this.grab('L', this.l0, this.l1, this.l2, this.l3 = (this.l3 || V()).set(-0.45, -1, 0.15 - lie * 0.2));
  }

  /** Knocked down, or empty handed. */
  bare(s, C, g) {
    if (C.lie < 0.5) return super.arms(s, 0, C, g);
    for (const [n, k] of [['L', -1], ['R', 1]]) {
      const w = V(k * 0.24, 0.05, this.b.chest.p.z - 0.42 + Math.sin(g.ph + (k > 0 ? 0 : Math.PI)) * 0.07);
      this.reach(n, w, turn(0.35, k * 0.55, 0), V(k, 0.1, 0.5));
    }
  }
}
const RG = V(0, -0.028, 0.02);
