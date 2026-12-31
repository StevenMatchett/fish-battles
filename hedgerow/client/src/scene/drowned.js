// The Drowned: villagers the canal kept. Three skinned bodies (public/models/drowned_*.glb, built by
// art/drowned) moved entirely by code: feet planted by distance walked so they never slide, two-bone IK
// for the limbs, a spine that settles so the head stays inside the hit volume in shared/physics.js.
//
// makeDrownedRig(kind) -> { root, pose(state, dt), swing, kick, die(), fall(dt), drips, wet }
//   root   scale it yourself (DROWNED[kind].scale); feet at its origin, facing -z
//   swing  set to 1 on a swipe; it runs down by itself
//   drips  Object3Ds that water runs off: getWorldPosition() them; wet is 1 fresh from the canal, 0.25 dry
import { LITE } from './lite.js';
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { preload, model } from './assets.js';
import { DROWNED, DROWNED_KEYS } from '@shared/constants.js';
import { LOOKS, dress } from './drowned_props.js';

const NAMES = ['wader', 'eel', 'barge'];
NAMES.forEach((n) => preload(`drowned_${n}`));

const V3 = THREE.Vector3, Q4 = THREE.Quaternion;
const LOD_AT = 12, HEAD_Y = 1.665; // HEAD_Y: middle of the head capsule at scale 1
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wob = (t, s) => Math.sin(t * 1.3 + s) * 0.5 + Math.sin(t * 2.17 + s * 3.1) * 0.3 + Math.sin(t * 4.31 + s * 1.7) * 0.2;

// How each one carries itself. Angles in radians, lengths in metres at scale 1; pitch > 0 leans forward.
const KIND = {
  wader: {
    hips: 0.95, pitch: [0.06, 0.15, 0.32, 0.34, -0.06], tilt: 0.2, cycle: [0.85, 0.3], stance: [0.6, 0.72], offset: 0.54, width: [0.12, 0.15], lift: [0.11, 0.015],
    toe: [0.12, 0.62], bob: 0.035, sway: 0.05, roll: 0.09, twist: 0.16, drop: 0.05, swingRate: 1.9, fallTime: 0.95, lie: 0.13, jaw: 0.12, twitch: 1,
  },
  eel: {
    hips: 0.95, pitch: [0.3, 0.27, 0.36, 0.04, -0.4], tilt: 0.1, cycle: [1.1, 0.36], stance: [0.42, 0.42], offset: 0.36, width: [0.13, 0.13], lift: [0.26, 0.26],
    toe: [0.2, 0.2], bob: 0.06, sway: 0.02, roll: 0.05, twist: 0.34, drop: 0, swingRate: 2.8, fallTime: 0.6, lie: 0.1, jaw: 0.3, twitch: 2.2,
  },
  barge: {
    hips: 0.96, pitch: [0.04, 0.1, 0.24, 0.34, -0.1], tilt: 0.05, cycle: [0.95, 0.35], stance: [0.68, 0.68], offset: 0.5, width: [0.2, 0.2], lift: [0.13, 0.13],
    toe: [0.32, 0.32], bob: 0.05, sway: 0.085, roll: 0.13, twist: 0.12, drop: 0.03, swingRate: 1.5, fallTime: 1.35, lie: 0.3, jaw: 0.06, twitch: 0.4,
  },
};

// ---------------------------------------------------------------- shared parts of each kind
const kits = new Map();
function kit(name) {
  if (kits.has(name)) return kits.get(name);
  const g = model(`drowned_${name}`) || model('drowned_wader'), src = g.scene, rest = {}, parent = {};
  src.updateMatrixWorld(true);
  src.traverse((o) => { if (o.isBone) { rest[o.name] = new V3().setFromMatrixPosition(o.matrixWorld); parent[o.name] = o.parent.isBone ? o.parent.name : null; } });
  const limb = (a, b, c, hinge) => {
    const u = rest[b].clone().sub(rest[a]), f = rest[c].clone().sub(rest[b]), h = hinge ? hinge.clone() : u.clone().cross(f).normalize();
    return { a, b, c, l1: u.length(), l2: f.length(), u: frame(u, h, new Q4()).invert(), f: frame(f, h, new Q4()).invert() };
  };
  const k = { src, rest, parent, ud: src.userData, limbs: {} };
  for (const s of ['L', 'R']) { k.limbs[`arm${s}`] = limb(`upperarm${s}`, `forearm${s}`, `hand${s}`); k.limbs[`leg${s}`] = limb(`thigh${s}`, `shin${s}`, `foot${s}`, new V3(-1, 0, 0)); }
  k.foot = rest.footL.y; k.toeLen = Math.abs(rest.toeL.z - rest.footL.z);
  src.traverse((o) => { if (o.isMesh) k.mat = o.material; });
  kits.set(name, k);
  return k;
}
/** Quaternion whose y axis runs along `dir` and whose x axis is as near `hinge` as it can be. */
const _x = new V3(), _y = new V3(), _z = new V3(), _m = new THREE.Matrix4();
function frame(dir, hinge, out) {
  _y.copy(dir).normalize(); _x.copy(hinge).addScaledVector(_y, -hinge.dot(_y)).normalize(); _z.crossVectors(_x, _y);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

const TINTS = { wader: [0xffffff, 0xd9d2bf, 0xc3cfc9, 0xe3cfb8, 0xaeb7a2], eel: [0xffffff, 0xc9d6d2, 0xd8ccb4], barge: [0xffffff, 0xe0d6c4] };
function makeMaterial(k, name, tints = TINTS[name]) {
  const m = k.mat.clone();
  m.color.set(tints[Math.floor(Math.random() * tints.length)]);
  if (LITE) { m.normalMap = m.aoMap = m.roughnessMap = m.metalnessMap = null; m.roughness = 0.6; m.metalness = 0; }
  m.emissiveIntensity = 2.6;
  m.userData.sway = { value: new V3() }; m.userData.ward = { value: 0 };
  // weed and hair live in the right-hand strip of the atlas; they lag behind the body
  m.onBeforeCompile = (sh) => {
    sh.uniforms.sway = m.userData.sway; sh.uniforms.ward = m.userData.ward;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 sway;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nif (uv.x > 0.8955) { float hang = uv.y * uv.y; transformed += sway * hang * (0.75 + 0.5 * fract(uv.x * 311.0 + position.x * 7.0)); }');
    // a film of water catches the sky at grazing angles, so the outline holds against the dark
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float rim = 1.0 - abs(dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += vec3(0.42, 0.58, 0.68) * rim * rim * rim * RIM + vec3(0.10, 0.62, 0.42) * rim * rim * ward; }')
      .replace('#include <common>', '#include <common>\nuniform float ward;\n#define RIM 0.006');
  };
  m.customProgramCacheKey = () => 'drowned';
  return m;
}

// two little halos in front of the eyes: how you find them in the dark
const haloGeo = (() => {
  const g = new THREE.BufferGeometry(), c = [-1, -1, 1, -1, 1, 1, -1, 1];
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24), 3));
  g.setAttribute('corner', new THREE.Float32BufferAttribute([...c, ...c], 2));
  g.setAttribute('eye', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 1, 1, 1], 1));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  g.boundingSphere = new THREE.Sphere(new V3(), 0.35);
  return g;
})();
function makeHalo(eyes, head) {
  const at = eyes.map((e) => new V3(...e).sub(head));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { a: { value: at[0] }, b: { value: at[1] }, power: { value: 1 } },
    vertexShader: `attribute vec2 corner; attribute float eye; uniform vec3 a, b; uniform float power; varying vec2 q; varying float k;
      void main() {
        vec4 p = modelViewMatrix * vec4(eye < 0.5 ? a : b, 1.0); float d = -p.z;
        vec3 f = normalize((modelViewMatrix * vec4(0.0, 0.0, -1.0, 0.0)).xyz);
        k = smoothstep(0.05, 0.6, dot(f, normalize(-p.xyz))) * power * mix(0.35, 1.0, smoothstep(2.0, 12.0, d)) * exp(-d * 0.012);
        p.xyz += normalize(-p.xyz) * min(0.07, d * 0.3); p.xy += corner * max(0.034, d * 0.0052); q = corner; gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `varying vec2 q; varying float k;
      void main() { float r = length(q); float g = exp(-r * r * 26.0) * 1.1 + exp(-r * 4.2) * 0.14 * (1.0 - smoothstep(0.7, 1.0, r)); gl_FragColor = vec4(vec3(0.5, 1.0, 0.52) * g * k * 5.0, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(haloGeo, mat);
  m.renderOrder = 4;
  return m;
}

// ---------------------------------------------------------------- the rig
const Q = () => new Q4();
const _q = Q(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _v = new V3(), _n = new V3(), _p = new V3(), _h = new V3(), _u = new V3(), _f = new V3();
/** Orientation from forward lean, turn (left +) and lean to the right. */
const turn = (pitch, yaw, roll, out) => out.setFromEuler(_e.set(-pitch, yaw, -roll, 'YXZ'));
const SPINE = ['hips', 'spine', 'chest', 'neck', 'head'];

class DrownedRig {
  constructor(kind) {
    const key = DROWNED_KEYS[kind] || kind, look = LOOKS[key]; // the newer ones borrow a skeleton (drowned_props.js)
    this.name = look?.base || key;
    this.c = KIND[this.name];
    const k = (this.k = kit(this.name));
    this.root = new THREE.Group();
    const body = SkeletonUtils.clone(k.src);
    this.mat = makeMaterial(k, this.name, look?.tints);
    this.b = {}; this.abs = {}; this.at = {};
    body.traverse((o) => { if (o.isBone) { this.b[o.name] = o; this.abs[o.name] = Q(); this.at[o.name] = k.rest[o.name].clone(); } });
    const lod = new THREE.LOD(), near = body.getObjectByName('lod0'), far = body.getObjectByName('lod1');
    for (const m of [near, far]) { m.material = this.mat; m.castShadow = m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(new V3(0, 0.9, 0), 2); }
    lod.addLevel(near, 0); lod.addLevel(far, LOD_AT, 0.1);
    this.root.add(body); body.add(lod);
    this.halo = makeHalo(k.ud.eyes, k.rest.head);
    this.b.head.add(this.halo);
    this.drips = [['handL', 0, -0.13, -0.06], ['handR', 0, -0.13, -0.06], ['jaw', 0, -0.09, -0.08], ['hips', 0.12, -0.1, 0], ['forearmL', 0, -0.05, 0]].map(([b, x, y, z]) => { const o = new THREE.Object3D(); o.position.set(x, y, z); this.b[b].add(o); return o; });
    this.wet = 1; this.swing = 0; this.kick = 0; this.hand = 1;
    this.phase = Math.random(); this.t = Math.random() * 100; this.speed = 0; this.go = 0; this.fit = 1; this.vy = 0; this.water = 0; this.climb = 0;
    this.vel = new V3(); this.dir = new V3(0, 0, -1); this.lag = new V3(); this.lagV = new V3(); this.flinch = 0; this.flinchSide = 1; this.hp = null; this.px = null;
    this.twist = 0; this.nod = 0; this.nextTwitch = 1; this.tw = [0, 0, 0]; this.twT = [0, 0, 0]; this.dead = -1; this.base = 0; this.sink = 0;
    this.own = { size: mix(0.97, 1.03, Math.random()), arm: Math.random(), lean: (Math.random() - 0.5) * 0.12, side: Math.random() < 0.5 ? 1 : -1, pace: mix(0.92, 1.1, Math.random()) };
    this.hands = { L: new V3(-0.3, 1, -0.3), R: new V3(0.3, 1, -0.3) }; this.handV = { L: new V3(), R: new V3() };
    this.feet = { L: { p: new V3(), pitch: 0, yaw: 0 }, R: { p: new V3(), pitch: 0, yaw: 0 } };
    this.pos = new V3(); this.first = true;
    this.upright = look ? dress(this, key, DROWNED[key].aura) : null;
    if (look?.light) { this.own.side = 1; this.own.arm = 1; } // the lamp is held out
  }

  /** Point a bone (absolute, in root space) and carry its children's joints along. */
  set(name, q) {
    const p = this.k.parent[name], b = this.b[name];
    this.abs[name].copy(q);
    if (p) { b.quaternion.copy(this.abs[p]).invert().multiply(q); this.at[name].copy(this.k.rest[name]).sub(this.k.rest[p]).applyQuaternion(this.abs[p]).add(this.at[p]); } else b.quaternion.copy(q);
  }
  carry(name) { const p = this.k.parent[name]; this.at[name].copy(this.k.rest[name]).sub(this.k.rest[p]).applyQuaternion(this.abs[p]).add(this.at[p]); }

  /** Two-bone reach for `target` (joint c), bending towards `pole`. */
  reach(limb, target, pole) {
    const L = this.k.limbs[limb], a = this.at[L.a];
    this.carry(L.a);
    _n.copy(target).sub(a); const d = clamp(_n.length(), Math.abs(L.l1 - L.l2) + 0.02, (L.l1 + L.l2) * 0.995); _n.normalize();
    _p.copy(pole).addScaledVector(_n, -pole.dot(_n)).normalize();
    const x = (L.l1 * L.l1 - L.l2 * L.l2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, L.l1 * L.l1 - x * x));
    _h.crossVectors(_p, _n); _u.copy(_n).multiplyScalar(x).addScaledVector(_p, y); _f.copy(_n).multiplyScalar(d).sub(_u);
    this.set(L.a, frame(_u, _h, _q).multiply(L.u)); this.set(L.b, frame(_f, _h, _q).multiply(L.f));
    this.carry(L.c);
  }

  /** Bend the back, put the hips at x,y,z, then nudge them so the head sits where the hit volume is. */
  spine(p, yaw, roll, x, y, z, headX, headZ, hold) {
    const c = this.c, w = this.tw;
    for (let pass = 0; pass < 2; pass++) {
      let a = 0;
      this.at.hips.set(x, y, z);
      SPINE.forEach((b, i) => {
        a += i < 4 ? p[i] * this.fit : p[i];
        const f = [-0.6, 0.1, 0.7, 0.5, 0.15][i], pitch = b === 'head' ? mix(a, p[4] + this.nod, 0.85) + w[0] : a;
        this.set(b, turn(pitch, yaw * f + (b === 'head' ? w[1] : 0), roll * [1, 0.2, -0.8, -0.5, -0.2][i] + (b === 'head' ? c.tilt * this.own.side + w[2] : 0), _q));
      });
      if (!hold) return;
      _v.set(0, 0.07, -0.05).applyQuaternion(this.abs.head).add(this.at.head); // middle of the skull
      x += headX - _v.x; z += headZ - _v.z;
      const over = _v.y - HEAD_Y - this.bob; // too tall: bend the back a little, the knees for the rest
      this.fit = clamp(this.fit + over * 0.5, 0.5, 1.3); const d = clamp(this.sink + over * 0.3, -0.07, 0.24); y -= d - this.sink; this.sink = d;
    }
  }

  pose(s, dt) {
    const c = this.c, k = this.k, root = this.root, size = root.scale.x, own = this.own;
    dt = Math.min(dt, 0.1); this.t += dt;
    const t = this.t;
    if (this.px == null) { this.px = s.x; this.pz = s.z; this.py = s.y; this.pos.set(s.x, s.y, s.z); }
    const idt = dt > 1e-4 ? 1 / dt : 0, vx = (s.x - this.px) * idt, vz = (s.z - this.pz) * idt, vy = (s.y - this.py) * idt, step = Math.min(0.6, Math.hypot(s.x - this.px, s.z - this.pz));
    this.px = s.x; this.pz = s.z; this.py = s.y;
    this.vel.x += (clamp(vx, -7, 7) - this.vel.x) * Math.min(1, dt * 9); this.vel.z += (clamp(vz, -7, 7) - this.vel.z) * Math.min(1, dt * 9);
    this.pos.x = s.x; this.pos.z = s.z; this.pos.y += (s.y - this.pos.y) * Math.min(1, dt * 14);
    root.position.copy(this.pos); root.rotation.y = s.yaw;
    const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), lx = (this.vel.x * cy - this.vel.z * sy) / size, lz = (this.vel.x * sy + this.vel.z * cy) / size, sp = Math.hypot(lx, lz);
    this.speed = sp; this.go += (ease(0.12, 0.7, sp) - this.go) * Math.min(1, dt * 6);
    if (sp > 0.15) { this.dir.lerp(_v.set(lx / sp, 0, lz / sp), Math.min(1, dt * 7)); }
    const wading = s.y < -0.5 ? 1 : 0; this.water += (wading - this.water) * Math.min(1, dt * 3); this.climb += ((vy > 0.25 ? 1 : 0) - this.climb) * Math.min(1, dt * (vy > 0.25 ? 9 : 2.5));
    this.mat.userData.ward.value += ((s.ward ? 1 : 0) - this.mat.userData.ward.value) * Math.min(1, dt * 5);
    this.wet = wading ? 1 : Math.max(0.25, this.wet - dt / 40);
    this.mat.roughness = mix(1.05, 0.85, this.wet);

    // struck: buckle away for a moment
    if (this.hp != null && s.hp != null && s.hp < this.hp) { this.flinch = Math.min(1, this.flinch + clamp((this.hp - s.hp) / (this.name === 'barge' ? 140 : 45), 0.25, 1)); this.flinchSide = Math.random() < 0.5 ? 1 : -1; }
    this.hp = s.hp; this.flinch *= Math.exp(-dt * 6); this.kick *= Math.exp(-dt * 14);
    const hurt = this.flinch * (this.name === 'barge' ? 0.3 : 1);

    // the head never quite rests
    if ((this.nextTwitch -= dt) < 0) { this.nextTwitch = mix(0.35, 3.2, Math.random()) / c.twitch; const a = 0.42 * Math.random(); this.twT = [a * (Math.random() - 0.5) * 1.4, a * (Math.random() - 0.5) * 2.4, a * (Math.random() - 0.5) * 2.4]; if (Math.random() < 0.4) this.twT = [0, 0, 0]; }
    for (let i = 0; i < 3; i++) this.tw[i] += (this.twT[i] - this.tw[i]) * Math.min(1, dt * 16);
    this.nod = 0.05 * wob(t * 0.8, 2);

    // gait: phase advances with ground covered, so a planted foot stays planted
    const cycle = (c.cycle[0] + c.cycle[1] * sp) * own.pace;
    this.phase = (this.phase + (step / size / cycle) * (sp > 0.02 ? 1 : 0)) % 1;
    const ph = this.phase, go = this.go, wave = Math.sin(ph * 2 * Math.PI), two = Math.cos(ph * 4 * Math.PI);
    const slow = 1 - go, breath = Math.sin(t * 1.7);
    let sag = 0;
    ['L', 'R'].forEach((side, i) => {
      const f = this.feet[side], sx = i ? 1 : -1, bad = this.name === 'wader' && (own.side > 0 ? i === 1 : i === 0) ? 1 : 0, j = this.name === 'wader' ? bad : i, st = c.stance[j], travel = cycle * st, p = (ph + (i ? c.offset : 0)) % 1;
      let along, lift = 0, pitch = 0;
      if (p < st) {
        const u = p / st; along = travel * (0.5 - u); pitch = -0.32 * (1 - ease(0, 0.18, u)) * (bad ? 0 : 1) + ease(0.62, 1, u) * (bad ? 0.35 : 0.7); if (bad) sag = Math.sin(u * Math.PI);
      } else {
        const u = (p - st) / (1 - st), e = u * u * (3 - 2 * u); along = travel * (e - 0.5); lift = c.lift[j] * Math.sin(Math.PI * Math.min(1, u * 1.12)) * (1 + this.climb * 1.4); pitch = bad ? 0.55 * (1 - u * 0.8) : mix(0.7, -0.32, ease(0.1, 0.9, u));
      }
      const w = c.width[j] * sx, idleX = w * 1.25 + 0.02 * wob(t * 0.4, i), idleZ = (i ? 0.1 : -0.09) * own.side;
      f.p.set(mix(idleX, w + this.dir.x * along, go), 0, mix(idleZ, this.dir.z * along + 0.03, go));
      f.pitch = pitch * go; f.yaw = -sx * mix(0.3, c.toe[j], go);
      f.p.y = k.foot + lift * go + (f.pitch > 0 ? Math.sin(f.pitch) * k.toeLen * 0.8 : Math.sin(-f.pitch) * 0.045);
    });

    // the swipe: thrown from the back foot, past the target, then dragged home
    this.swing = Math.max(0, this.swing - dt * c.swingRate);
    if (this.swing > 0 && !this.wasSwinging) this.hand = -this.hand;
    this.wasSwinging = this.swing > 0;
    const a = this.swing > 0 ? 1 - this.swing : 1, blow = ease(0, 0.22, a) * (1 - ease(0.42, 1, a)), wind = ease(0, 0.08, a) * (1 - ease(0.08, 0.26, a)), sweep = ease(0.06, 0.45, a);
    const both = this.name === 'barge';

    // the back
    const p = c.pitch.slice(), W = this.water * 0.7;
    p[1] += 0.07 * go + own.lean + 0.03 * breath * slow; p[2] += 0.16 * blow - 0.12 * wind - 0.3 * hurt + 0.12 * W; p[4] += -0.22 * blow - 0.25 * hurt; p[3] += 0.1 * W;
    const yaw = c.twist * wave * go * (this.name === 'wader' ? own.side : 1) + this.hand * (both ? 0.15 : 0.55) * (blow * (sweep * 1.6 - 0.5) - wind * 0.6) + this.flinchSide * hurt * 0.5 + 0.05 * wob(t * 0.5, 9);
    const roll = c.roll * wave * go - 0.12 * sag * own.side * go + 0.03 * wob(t * 0.5, 4) + this.flinchSide * hurt * 0.12;
    this.bob = (this.name === 'eel' ? -Math.cos(ph * 2 * Math.PI + 0.6) : two) * c.bob * go - c.drop * sag * go * 0.8 - 0.05 * blow - 0.08 * hurt;
    const hy = c.hips * own.size + this.bob * 0.8 - 0.02 * slow - 0.1 * W;
    this.spine(p, yaw, roll, 0, hy - this.sink, 0, c.sway * wave * go + this.flinchSide * hurt * 0.05, -0.09 * blow + 0.05 * wind + 0.08 * hurt + 0.03 * go, true);

    // feet step under the weight when the body lunges or leans
    const want = this.at.hips.z * 0.75; this.base += (want - this.base) * (this.first ? 1 : Math.min(1, dt * 7));
    this.feet.L.p.z += this.base; this.feet.R.p.z += this.base;
    this.legs();

    // arms: hanging weight, always half reaching for you
    ['L', 'R'].forEach((side, i) => {
      const sx = i ? 1 : -1, sh = this.at[`clavicle${side}`], hit = this.hand === sx || both ? 1 : 0, op = wave * (i ? 1 : -1), tg = _f;
      this.set(`clavicle${side}`, _q.copy(this.abs.chest)); this.carry(`upperarm${side}`);
      const S = this.at[`upperarm${side}`], len = k.limbs[`arm${side}`].l1 + k.limbs[`arm${side}`].l2;
      if (this.name === 'wader') { const up = (own.side * sx > 0 ? 0.35 + 0.65 * own.arm : 0.25 * own.arm) * (0.4 + 0.6 * go); tg.set(S.x + sx * mix(0.13, 0.02, up), S.y + mix(-0.86, -0.12, up) * len + 0.03 * wob(t, i * 5), S.z + mix(-0.2, -0.9, up) * len - 0.1 * op * go * (1 - up)); }
      else if (this.name === 'eel') tg.set(S.x + sx * mix(0.16, 0.1, go), S.y - len * mix(0.86, 0.72 - 0.22 * op, go), S.z - len * mix(0.3, 0.42 + 0.62 * op, go) + 0.02 * wob(t * 2, i * 4));
      else tg.set(S.x + sx * 0.3, S.y - len * (0.8 - 0.04 * breath), S.z - len * (0.22 + 0.34 * op * go));
      if (W > 0.01) tg.lerp(_v.set(S.x + sx * 0.22, S.y - 0.12 + 0.07 * Math.sin(t * 2.2 + i * 2.6), S.z - len * (0.72 + 0.15 * Math.sin(t * 1.6 + i * 3))), W);
      if (this.climb > 0.01) tg.lerp(_v.set(S.x + sx * 0.06, S.y + 0.16 * Math.sin(t * 5 + i * Math.PI), S.z - len * 0.85), this.climb * 0.8);
      const act = Math.max(wind, blow) * hit;
      if (act > 0) {
        if (both) _v.set(sx * mix(0.3, 0.12, sweep), mix(S.y + 0.5, 0.95, sweep), S.z - len * mix(0.35, 0.95, sweep));
        else _v.set(mix(sx * 0.62, -sx * 0.34, sweep), mix(S.y + 0.22, S.y - 0.24, sweep), S.z - len * (0.45 + 0.6 * Math.sin(Math.PI * clamp(sweep * 0.9 + 0.1, 0, 1))));
        tg.lerp(_v, act);
      }
      if (hurt > 0.02) tg.add(_v.set(sx * 0.18, 0.16, 0.12).multiplyScalar(hurt));
      // hands have weight: a loose spring, stiffer in a blow
      const hp = this.hands[side], hv = this.handV[side], kk = mix(70, 520, act), dd = mix(11, 34, act);
      if (this.first) { hp.copy(tg); hv.set(0, 0, 0); }
      const n = Math.ceil(dt / 0.012), h = dt / n;
      for (let q = 0; q < n; q++) { hv.addScaledVector(_v.copy(tg).sub(hp), kk * h).multiplyScalar(Math.exp(-dd * h)); hp.addScaledVector(hv, h); }
      _u.copy(hp).sub(S); if (_u.length() > len) hp.copy(S).addScaledVector(_u.normalize(), len * 0.99);
      this.reach(`arm${side}`, tg.copy(hp), _h.set(sx * (0.75 - 0.3 * act), -0.75 + 0.5 * act, 0.65).clone());
      // wrists hang, claws open for the blow
      _q.setFromEuler(_e.set((this.name === 'eel' ? 0.25 : -0.38) + 0.55 * act + 0.12 * wob(t * 1.4, i * 7), 0, -sx * 0.1)); this.set(`hand${side}`, _q.premultiply(this.abs[`forearm${side}`]));
    });
    const gape = c.jaw * (0.45 + 0.3 * wob(t * 1.1, 6)) + 0.34 * Math.max(blow, wind) + 0.25 * hurt;
    this.set('jaw', _q.setFromEuler(_e.set(-Math.max(0, gape), 0, 0.05 * wob(t, 3))).premultiply(this.abs.head));
    this.settle(dt, lx, lz);
    if (this.upright) for (const [m, bone] of this.upright) m.quaternion.copy(this.abs[bone]).invert();
    this.first = false;
  }

  legs() {
    ['L', 'R'].forEach((side, i) => {
      const f = this.feet[side], sx = i ? 1 : -1;
      this.reach(`leg${side}`, _f.copy(f.p), _v.set(sx * (0.12 + 0.35 * Math.abs(f.yaw)), 0.05, -1).clone());
      this.set(`foot${side}`, turn(f.pitch, f.yaw, 0, _q)); this.set(`toe${side}`, turn(Math.min(0, f.pitch) + Math.max(0, f.pitch) * 0.15, f.yaw, 0, _q));
    });
  }

  /** Weed trails after the body on its own slow spring; then write the hips. */
  settle(dt, lx, lz) {
    _v.set(-lx * 0.035, 0, -lz * 0.035).add(_u.set(0.014 * wob(this.t * 1.5, 1), 0, 0.014 * wob(this.t * 1.2, 5)));
    _v.x += this.vel.y * 0; this.lagV.addScaledVector(_v.sub(this.lag), 60 * dt).multiplyScalar(Math.exp(-dt * 4)); this.lag.addScaledVector(this.lagV, dt).clampLength(0, 0.22);
    this.mat.userData.sway.value.copy(this.lag); this.b.hips.position.copy(this.at.hips);
  }

  die() {
    this.dead = 0;
    const run = clamp(this.speed * 0.32, 0, 1.3);
    this.way = this.name === 'eel' ? 1 : Math.random() < 0.62 ? 1 : -1; // 1: on its face
    this.slide = new V3(this.dir.x * run * this.go, 0, this.dir.z * run * this.go);
    this.spin = (Math.random() - 0.5) * 0.9; this.lean0 = this.c.pitch.slice(); this.hip0 = this.at.hips.clone(); this.glow = this.mat.emissiveIntensity;
    this.from = { L: this.feet.L.p.clone(), R: this.feet.R.p.clone(), hL: this.hands.L.clone(), hR: this.hands.R.clone(), pL: this.feet.L.pitch, pR: this.feet.R.pitch };
    this.limp = [Math.random(), Math.random(), Math.random(), Math.random()];
  }

  /** Knees go, then the weight above them. Returns false once the water has taken it back. */
  fall(dt) {
    if (this.dead < 0) this.die();
    this.dead += dt; this.t += dt;
    const c = this.c, k = this.k, T = c.fallTime, u = this.dead / T, w = this.way, r = this.limp, from = this.from;
    if (u < 1.9) {
      const knees = ease(0, 0.55, u), e0 = clamp((u - 0.18) / 0.82, 0, 1), top = Math.min(1, e0 * e0 * 1.0), hit = u > 1 ? Math.exp(-(u - 1) * 9) * Math.abs(Math.sin((u - 1) * 13)) * 0.05 : 0, after = ease(1, 1.7, u);
      const y = mix(mix(this.hip0.y, 0.5, knees), c.lie, ease(0.3, 1, u)) + hit, tilt = top * 1.5 * w;
      const X = this.hip0.x + this.slide.x * ease(0, 1.1, u), Z = this.hip0.z + this.slide.z * ease(0, 1.1, u) + (w > 0 ? 0.1 : 0.28) * knees;
      const p = this.lean0.map((v, i) => mix(v * this.fit, i === 0 ? 0 : i < 3 ? 0.05 * (r[i] - 0.3) : w > 0 ? 0.02 : 0.1, top)); p[0] += tilt; p[4] = w > 0 ? mix(this.lean0[4], 1.36, top) : mix(this.lean0[4] + 0.5 * knees, -1.25, top);
      this.fit = 1; this.tw[0] = this.tw[2] = 0; this.tw[1] = (r[0] - 0.5) * 1.6 * top; this.nod = 0; this.bob = 0;
      this.spine(p, this.spin * top * 0.5, (r[1] - 0.5) * 0.35 * top, X, y, Z, 0, 0, false);
      ['L', 'R'].forEach((side, i) => {
        const sx = i ? 1 : -1, f = this.feet[side], back = w > 0 ? 1 : -1, sp = 0.13 + 0.14 * r[i + 1];
        _v.set(X + sx * sp, c.lie * 0.6 + 0.02, Z + back * (0.62 + 0.24 * r[i])); f.p.copy(from[side]).lerp(_v, ease(0.35, 1.05, u)); f.p.y = Math.max(0.05, f.p.y); f.pitch = mix(from[`p${side}`], w > 0 ? 1.35 : -1.1, ease(0.3, 1, u)); f.yaw = -sx * mix(0.2, 0.8, top);
      });
      this.legs();
      ['L', 'R'].forEach((side, i) => {
        const sx = i ? 1 : -1; this.set(`clavicle${side}`, _q.copy(this.abs.chest)); this.carry(`upperarm${side}`);
        const S = this.at[`upperarm${side}`], len = k.limbs[`arm${side}`].l1 + k.limbs[`arm${side}`].l2, h = this.hands[side];
        _v.set(S.x + sx * len * (0.45 + 0.3 * r[i + 2]), 0.06, S.z - (w > 0 ? 1 : 0.4) * len * (0.15 + 0.6 * r[i])); h.copy(from[`h${side}`]).lerp(_v, ease(0.1, 0.95, u));
        h.y = Math.max(h.y, 0.05) + (w < 0 ? 0.35 * Math.sin(Math.PI * clamp(u, 0, 1)) : 0);
        this.reach(`arm${side}`, _f.copy(h), _h.set(sx, 0.5 * top, 0.5).clone());
        _q.setFromEuler(_e.set(0.35 * after, 0, 0)); this.set(`hand${side}`, _q.premultiply(this.abs[`forearm${side}`]));
      });
      this.set('jaw', _q.setFromEuler(_e.set(-0.3 * knees, 0, 0.1 * top)).premultiply(this.abs.head));
      this.settle(dt, 0, 0);
    }
    const out = 1 - ease(0.15, 1.1, this.dead); // the light goes out of them
    if (this.lights) for (const l of this.lights) l.visible = this.dead < 0.12;
    this.mat.emissiveIntensity = this.glow * out; this.halo.material.uniforms.power.value = out; this.halo.visible = out > 0.01;
    if (this.dead > 3) this.root.position.y -= dt * 0.35;
    if (this.dead < 4.5) return true;
    this.dispose();
    return false;
  }

  dispose() { this.mat.dispose(); this.halo.material.dispose(); this.root.traverse((o) => { if (o.isSkinnedMesh) o.skeleton.dispose(); }); }
}

/** kind: a key of DROWNED, or its number. */
export const makeDrownedRig = (kind) => new DrownedRig(kind);
