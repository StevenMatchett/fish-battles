// First-person arms: two skinned hands with cloth sleeves (public/models/arms.glb) and the solved grips in arms_poses.json.
// Everything is in one flat space (the camera's): give each wrist a transform and the elbow, forearm twist and sleeve follow.
import * as THREE from 'three';
import { preload, model } from './assets.js';
import POSES from './arms_poses.json';

preload('arms');
const V = (x, y, z) => new THREE.Vector3(x, y, z), Q = (a) => new THREE.Quaternion(...a);

/** A grip in gun space: wrist position, wrist rotation, fifteen finger joints. */
export class Grip {
  constructor(d) { this.p = V(...(d?.p || [0, 0, 0])); this.q = d ? Q(d.q) : new THREE.Quaternion(); this.f = d ? d.f.map(Q) : Array.from({ length: 15 }, () => new THREE.Quaternion()); }
  copy(g) { this.p.copy(g.p); this.q.copy(g.q); g.f.forEach((q, i) => this.f[i].copy(q)); return this; }
  /** Blend towards g; the fingers may run on their own clock (k2), so a hand opens before it leaves. */
  mix(g, k, k2 = k) { this.p.lerp(g.p, k); this.q.slerp(g.q, k); for (let i = 0; i < 15; i++) this.f[i].slerp(g.f[i], k2); return this; }
}
export function grips(key) { const o = {}; for (const [k, d] of Object.entries(POSES[key] || {})) o[k] = new Grip(d); return o; }

const FINGERS = [];
for (let f = 1; f < 6; f++) for (let j = 1; j < 4; j++) FINGERS.push(`f${f}${j}`);
const a = V(0, 0, 0), b = V(0, 0, 0), d = V(0, 0, 0), pole = V(0, 0, 0), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qe = new THREE.Quaternion();
const turn = (out, from, to, base) => { a.copy(from).applyQuaternion(base); return out.copy(qa.setFromUnitVectors(a.normalize(), to)).multiply(base); };

export class Arms {
  constructor() {
    this.group = new THREE.Group();
    const src = model('arms').scene;
    this.sides = {}; this.tuck = 0;
    for (const s of ['R', 'L']) {
      const bones = {}, sg = s === 'R' ? 1 : -1;
      src.getObjectByName(`arm_${s}`).traverse((o) => { if (o.isBone) bones[o.name.slice(0, -2)] = o; });
      const rest = { e: bones.fore.position.clone(), t: bones.twist.position.clone(), u: bones.upper.position.clone() };
      this.sides[s] = {
        bones, fingers: FINGERS.map((n) => bones[n]), rest, sg, L1: rest.u.distanceTo(rest.e), L2: rest.e.length(),
        fore: rest.e.clone().negate().normalize(), upper: rest.e.clone().sub(rest.u).normalize(), tw: rest.t.length() / rest.e.length(),
        shoulder: s === 'R' ? V(0.24, -0.44, 0.14) : V(-0.22, -0.3, 0.1), tucked: V(0.13 * sg, -0.56, s === 'R' ? 0.1 : 0.0), pole: V(0.6 * sg, -1, 0.15).normalize(),
        neutral: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, 0, -1.1 * sg)),
      };
    }
    src.traverse((o) => { if (o.isSkinnedMesh) { o.frustumCulled = false; o.castShadow = o.receiveShadow = true; } });
    this.group.add(src);
    const mats = {};
    src.traverse((o) => { if (o.isMesh) mats[o.material.name] = o.material; });
    this.cloth = mats.sleeve;
    for (const m of Object.values(mats)) for (const t of [m.map, m.normalMap, m.roughnessMap]) t.anisotropy = 8;
    mats.skin.metalness = mats.sleeve.metalness = 0;
    mats.skin.envMapIntensity = 0.9;
    skinLight(mats.skin);
  }

  setSleeve(c) { this.cloth.color.set(c).multiplyScalar(1.25); }

  /** wrist: Grip already in camera space. */
  pose(side, wrist) {
    const s = this.sides[side], B = s.bones;
    B.hand.position.copy(wrist.p); B.hand.quaternion.copy(wrist.q);
    s.fingers.forEach((o, i) => o.quaternion.copy(wrist.f[i]));
    // elbow by two-bone IK; if the reach is too long the shoulder comes along
    const S = b.copy(s.shoulder).lerp(s.tucked, this.tuck), max = (s.L1 + s.L2) * 0.985;
    d.copy(wrist.p).sub(S);
    let D = d.length();
    if (D > max) { S.addScaledVector(d, (D - max) / D); D = max; }
    d.copy(wrist.p).sub(S).normalize();
    const x = (s.L1 * s.L1 - s.L2 * s.L2 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, s.L1 * s.L1 - x * x));
    pole.copy(s.pole).addScaledVector(d, -s.pole.dot(d)).normalize();
    B.upper.position.copy(S);
    B.fore.position.copy(S).addScaledVector(d, x).addScaledVector(pole, h);
    const fd = pole.copy(wrist.p).sub(B.fore.position).normalize(), ud = d.copy(B.fore.position).sub(S).normalize();
    B.twist.position.copy(wrist.p).addScaledVector(fd, -s.L2 * s.tw);
    turn(qe, s.fore, fd, s.neutral);
    turn(qb, s.fore, fd, wrist.q);
    B.fore.quaternion.copy(qe).slerp(qb, 0.35);
    B.twist.quaternion.copy(qe).slerp(qb, 0.85);
    turn(B.upper.quaternion, s.upper, ud, s.neutral);
  }
}

/** Skin lets a little light through: wrap the diffuse term and warm its shadow edge. */
function skinLight(m) {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
      void RE_Direct_Skin( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
        RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
        float nl = dot( geometryNormal, directLight.direction );
        vec3 wrap = clamp( ( nl + vec3( 0.45, 0.16, 0.09 ) ) / vec3( 1.45, 1.16, 1.09 ), 0.0, 1.0 ) - max( nl, 0.0 );
        reflectedLight.directDiffuse += max( wrap, vec3( 0.0 ) ) * directLight.color * BRDF_Lambert( material.diffuseColor );
      }
      #undef RE_Direct
      #define RE_Direct RE_Direct_Skin`);
  };
}
