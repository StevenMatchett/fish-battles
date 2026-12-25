// A skinned body posed by hand: planted feet, a pelvis that hangs between them, a spine that puts the
// eyes exactly where the server aims at, two-bone arms and legs, and a verlet ragdoll for the end.
// Works in "rig space" (metres, y up, facing -z, origin on the floor under the body). Every bone is
// animated as a world-space turn away from its rest pose, so rolls and rest poses of the GLB don't matter.
//
//   new Rig(object3D, opts)   object3D: a SkeletonUtils.clone of the gltf scene (bones named as in art/shared_rig.json)
//   rig.root rig.kick rig.swing (0..1, set to 1 to start) rig.setGun(key) rig.pose(s, dt) rig.die() rig.fall(dt)
// Subclass and override `stanceOf(s)` (how it stands) and `arms(s, dt)` (what the hands do; call this.reach).
import * as THREE from 'three';
import { floorUnder } from '@shared/physics.js';
import { STANCES, PRONE, CROUCH, PLAYER } from '@shared/constants.js';
import { makeGun } from './guns.js';

const V3 = THREE.Vector3, Q4 = THREE.Quaternion;
export const V = (x = 0, y = 0, z = 0) => new V3(x, y, z);
const E = new THREE.Euler(0, 0, 0, 'YXZ');
/** Turn: pitch forward (+) / back, yaw left (+), roll to the right (+). */
export const turn = (pitch, yaw = 0, roll = 0, q = new Q4()) => q.setFromEuler(E.set(-pitch, yaw, -roll));
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const mix = (a, b, k) => a + (b - a) * k;
export const ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (dt, rate) => 1 - Math.exp(-dt * rate);

const X = V(), Y = V(), Z = V(), M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4();
/** Rotation taking direction d0 (with bend normal n0) to d1 (with n1). */
function basisTurn(d0, n0, d1, n1, out) {
  const set = (m, d, n) => { X.copy(d).normalize(); Z.crossVectors(X, n).normalize(); Y.crossVectors(Z, X); return m.makeBasis(X, Y, Z); };
  set(M1, d1, n1); set(M2, d0, n0);
  return out.setFromRotationMatrix(M1.multiply(M2.transpose()));
}

export const BONES = [
  ['hips', null], ['spine', 'hips'], ['chest', 'spine'], ['neck', 'chest'], ['head', 'neck'],
  ...['L', 'R'].flatMap((s) => [['clavicle', 'chest'], ['upperarm', 'clavicle'], ['forearm', 'upperarm'], ['hand', 'forearm'], ['thigh', 'hips'], ['shin', 'thigh'], ['foot', 'shin'], ['toe', 'foot']]
    .map(([n, p]) => [`${n}.${s}`, ['clavicle', 'thigh'].includes(n) ? p : `${p}.${s}`])),
];
const PARENT = Object.fromEntries(BONES);
const SIDES = [['L', -1], ['R', 1]];

const a = V(), b = V(), c = V(), d = V(), e = V(), q = new Q4(), q2 = new Q4();

export class Rig {
  /** opts: { scale, eye: eye position at rest [x,y,z], stride: longer/shorter steps, height: size of the hit body } */
  constructor(object, opts = {}) {
    this.opts = { scale: 1, eye: [0, 1.64, -0.064], stride: 1, ...opts };
    this.root = new THREE.Group();
    this.root.scale.setScalar(this.opts.scale);
    this.root.add(object);
    this.object = object;
    this.root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.root.matrixWorld).invert();
    this.b = {};
    const found = {};
    object.traverse((o) => { if (o.isBone) found[o.name.replace(/[._]/g, '')] = o; if (o.isSkinnedMesh) { o.frustumCulled = true; o.boundingSphere = new THREE.Sphere(V(0, 0.9, 0.2), 1.9); } });
    for (const [name] of BONES) {
      const bone = found[name.replace('.', '')];
      if (!bone) throw new Error(`rig: no bone ${name}`);
      M1.multiplyMatrices(inv, bone.matrixWorld);
      const o = { bone, rest: V(), q0: new Q4(), p: V(), d: new Q4() };
      M1.decompose(o.rest, o.q0, c);
      o.p.copy(o.rest);
      this.b[name] = o;
    }
    this.up = { q: new Q4(), m: new THREE.Matrix4() }; // what the hips hang from
    M1.multiplyMatrices(inv, this.b.hips.bone.parent.matrixWorld);
    this.up.m.copy(M1).invert(); M1.decompose(a, this.up.q, c); this.up.q.invert();
    const R = (n) => this.b[n].rest;
    this.len = {
      thigh: R('thigh.L').distanceTo(R('shin.L')), shin: R('shin.L').distanceTo(R('foot.L')),
      upper: R('upperarm.L').distanceTo(R('forearm.L')), fore: R('forearm.L').distanceTo(R('hand.L')),
    };
    this.eye0 = V(...this.opts.eye).sub(R('head')); // eye from the head joint
    this.ankle = R('foot.L').y;
    this.ball = R('foot.L').z - R('toe.L').z;
    this.hipRest = R('hips').y;
    // bend normals of the rest pose (elbows back, knees forward)
    this.n0 = { arm: {}, leg: {} };
    for (const [s] of SIDES) {
      this.n0.arm[s] = V().crossVectors(a.subVectors(R(`forearm.${s}`), R(`upperarm.${s}`)), b.subVectors(R(`hand.${s}`), R(`forearm.${s}`))).normalize();
      this.n0.leg[s] = V(1, 0, 0);
    }
    this.phase = Math.random();
    this.kick = 0; this.swing = 0; this.speed = 0; this.dead = -1;
    this.px = null;
    this.vel = V(); // rig-local, smoothed
    this.feet = SIDES.map(([s, k], i) => ({ s, k, i, x: 0, y: 0, z: 0, yaw: 0, fx: 0, fy: 0, fz: 0, fyaw: 0, up: false, t: 0, pos: V(), pitch: 0, on: false }));
    this.cur = null; // smoothed stance numbers
    this.eyeY = this.opts.eye[1];
    this.look = { gun: null };
    this.gun = null; this.gunKey = '';
    this.time = Math.random() * 9;
  }

  setGun(key) {
    if (key === this.gunKey) return;
    this.gunKey = key;
    if (this.gun) this.root.remove(this.gun);
    this.gun = key ? makeGun(key) : null;
    if (this.gun) { this.gun.traverse((o) => { o.castShadow = true; }); this.root.add(this.gun); }
  }

  // ------------------------------------------------------------ stance: override for other creatures
  /**
   * How the body wants to be held, before gait and lean. All angles in radians.
   *  hips/spine/chest: forward pitch of each part relative to upright; yaw: hips turned away from the aim
   *  eye: eye height; ez: eye forward(-)/back; w: half the distance between the feet; lf/rf: how far ahead (-z) each foot rests
   */
  stanceOf(s) {
    const run = ease(1, 6, this.speed), fwd = this.vel.z < 0.4;
    if (s.stance === PRONE) return { hips: 1.47, spine: 1.32, chest: 1.1, yaw: 0, eye: STANCES[2].eye, ez: -0.05, w: 0.24, lf: 0, rf: 0, lie: 1, kneel: 0 };
    if (s.stance === CROUCH) {
      const still = 1 - ease(0.25, 0.9, this.speed);
      return { hips: mix(0.5, 0.12, still), spine: mix(0.62, 0.3, still), chest: mix(0.62, 0.42, still), yaw: mix(-0.35, -0.5, still), eye: STANCES[1].eye, ez: -0.1, w: mix(0.13, 0.16, still), lf: 0.3 * still, rf: -0.36 * still, lie: 0, kneel: still };
    }
    const lean = s.sprint ? 0.1 : fwd ? 0.09 * run : -0.03 * run;
    return { hips: 0.07 + lean, spine: 0.12 + lean * 1.4, chest: 0.16 + lean * 1.7, yaw: s.sprint ? 0 : -0.62 * (1 - run * 0.45), eye: this.opts.eye[1] - 0.012 - 0.02 * run, ez: -0.1 - (s.sprint ? 0.02 : 0), w: mix(0.15, 0.075, run), lf: 0.13 * (1 - run), rf: -0.13 * (1 - run), lie: 0, kneel: 0 };
  }

  /** s: { x, y, z, yaw, pitch, stance, lean, air, sprint, ads, down, reload } in the world. */
  pose(s, dt) {
    dt = clamp(dt, 0.001, 0.1);
    const sc = this.opts.scale, r = this.root;
    this.time += dt;
    // ---- where we are and how fast we're going
    if (this.px === null) { this.px = s.x; this.pz = s.z; this.py = s.y; this.yaw = s.yaw; this.fresh = true; }
    let vx = (s.x - this.px) / dt / sc, vz = (s.z - this.pz) / dt / sc;
    const fast = Math.hypot(vx, vz) / 7.2; // frames longer than dt admits would look like a rocket
    if (fast > 1) { vx /= fast; vz /= fast; }
    if (Math.hypot(s.x - this.px, s.z - this.pz) > 2) { vx = vz = 0; this.fresh = true; } // teleported
    this.px = s.x; this.pz = s.z;
    this.py = Math.abs(s.y - this.py) > 1.2 || s.air ? s.y : mix(this.py, s.y, damp(dt, 16)); // ease over steps
    const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw);
    const k = damp(dt, 12);
    this.vel.x += (vx * cy - vz * sy - this.vel.x) * k;
    this.vel.z += (vx * sy + vz * cy - this.vel.z) * k;
    this.wv = this.wv || V();
    this.wv.x += (vx - this.wv.x) * k; this.wv.z += (vz - this.wv.z) * k;
    this.speed = Math.min(8, Math.hypot(this.vel.x, this.vel.z));
    this.turned = clamp((s.yaw - this.yaw) / dt, -8, 8); this.yaw = s.yaw;
    r.position.set(s.x, this.py, s.z);
    r.rotation.y = s.yaw;

    // ---- stance, eased
    const want = this.stanceOf(s);
    if (!this.cur || this.fresh) this.cur = { ...want };
    const kk = damp(dt, 9);
    for (const n in want) this.cur[n] += (want[n] - this.cur[n]) * (n === 'eye' ? damp(dt, 13) : kk);
    const C = this.cur, lie = C.lie, lean = s.lean || 0, pitch = clamp(s.pitch || 0, -1.35, 1.35);
    this.air = mix(this.air || 0, s.air ? 1 : 0, damp(dt, 12));
    this.kick *= Math.exp(-dt * 13);
    this.swing = Math.max(0, this.swing - dt * 1.9);

    // ---- gait clock
    const v = this.speed, creep = lie > 0.5;
    const rate = creep ? 0.9 * Math.min(1, v) : v < 0.25 ? 0 : (0.62 + 0.27 * Math.min(v, 5.2)) / this.opts.stride;
    const duty = creep ? 0.6 : mix(0.64, 0.33, ease(1.4, 6, v));
    this.phase = (this.phase + dt * rate) % 1;
    const moving = v > 0.25 && !s.air;
    const amp = ease(0.2, 2.5, v), run = ease(2.2, 5.5, v), ph = this.phase * Math.PI * 2;

    // ---- the trunk: turn each part, then hang it all from the eyes
    const swingYaw = Math.sin(ph) * (0.1 + 0.07 * run) * amp * (this.vel.z > 0.3 ? -1 : 1) * (1 - lie);
    const bob = moving ? (Math.cos(ph * 2 - 0.7) * 0.02 + 0.004) * amp * (1 - lie) : 0;
    const breath = Math.sin(this.time * 1.7) * 0.012;
    const B = this.b, leanRoll = lean * 0.42 * (1 - lie * 0.6), sway = Math.sin(ph) * 0.045 * amp * (1 - lie);
    const travel = clamp(this.vel.x, -3, 3) * 0.022;
    turn(C.hips, C.yaw + swingYaw * 0.9, leanRoll * 0.45 + sway + travel, B.hips.d);
    turn(C.spine + breath - pitch * 0.18 * (1 - lie * 0.7), C.yaw * 0.6 + swingYaw * 0.1, leanRoll * 0.95 + travel, B.spine.d);
    turn(C.chest + breath * 1.6 - pitch * mix(0.42, 0.22, lie), C.yaw * 0.75 - swingYaw * 0.8, leanRoll * 1.25 + travel, B.chest.d);
    const look = pitch * 0.92;
    turn(mix(C.chest * 0.45, C.chest * 0.5, lie) - look * 0.7, C.yaw * 0.2, leanRoll * 0.9, B.neck.d);
    turn(0.03 - look, 0, lean * PLAYER.leanRoll * 0.75, B.head.d);
    this.trunk?.(s, dt, C, ph, amp);

    const side = this.sideOf(s), wantEye = C.eye;
    this.eyeY = wantEye;
    const eye = a.set(side, wantEye - Math.abs(side / PLAYER.lean) * PLAYER.leanDrop + bob + this.air * 0.02, C.ez);
    this.eyeAt = (this.eyeAt || V()).copy(eye);
    // head joint from the eyes, then down the chain to the pelvis
    B.head.p.copy(eye).sub(b.copy(this.eye0).applyQuaternion(B.head.d));
    for (const [up, dn] of [['neck', 'head'], ['chest', 'neck'], ['spine', 'chest'], ['hips', 'spine']]) B[up].p.copy(B[dn].p).sub(b.subVectors(B[dn].rest, B[up].rest).applyQuaternion(B[up].d));

    this.walk(s, dt, C, { moving, rate, duty, run, amp, creep });
    for (const [n] of SIDES) for (const j of ['thigh', 'clavicle']) this.follow(`${j}.${n}`);
    this.legs(s, C, run);
    this.arms(s, dt, C, { ph, amp, run });
    this.write();
    this.fresh = false;
  }

  /** Lean in metres, stopped by walls exactly as the server does it (People passes s.side when it knows). */
  sideOf(s) { return s.side ?? (s.lean || 0) * PLAYER.lean * (s.stance === PRONE ? 0.7 : 1); }

  /** Carry a bone along with its parent. */
  follow(name, keepTurn) {
    const o = this.b[name], p = this.b[PARENT[name]];
    o.p.subVectors(o.rest, p.rest).applyQuaternion(p.d).add(p.p);
    if (!keepTurn) o.d.copy(p.d);
    return o;
  }

  // ------------------------------------------------------------ feet
  /** Decide where each foot is: planted in the world, or swinging to the next plant. */
  walk(s, dt, C, g) {
    const sc = this.opts.scale, cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), hx = this.b.hips.p.x, hz = this.b.hips.p.z;
    const toWorld = (x, z, o) => { o.x = s.x + (x * cy + z * sy) * sc; o.z = s.z + (-x * sy + z * cy) * sc; return o; };
    for (const f of this.feet) {
      // home: under the hips, apart by the stance width
      const ahead = f.k < 0 ? C.lf : C.rf, kneel = C.kneel;
      let lx = hx * 0.75 + f.k * C.w * (1 + Math.abs(s.lean || 0) * 0.5), lz = mix(0.03, hz * 0.55, 1 - C.lie) - ahead;
      if (C.lie > 0.02) { lx = mix(lx, hx * 0.3 + f.k * 0.3, C.lie); lz = mix(lz, hz + 0.8, C.lie); }
      const home = toWorld(lx, lz, f.home ||= {});
      const p = (this.phase + (f.i ? 0.5 : 0)) % 1;
      if (this.fresh) Object.assign(f, { x: home.x, z: home.z, y: s.y, yaw: s.yaw, up: false });
      const land = () => { f.up = false; f.x = f.tx; f.z = f.tz; f.y = f.ty; f.yaw = f.tyaw; };
      const aimAt = (lead) => {
        f.tx = home.x + this.wv.x * sc * lead; f.tz = home.z + this.wv.z * sc * lead;
        const gy = floorUnder(f.tx, s.y + 0.36, f.tz, 0.05);
        f.ty = Number.isFinite(gy) && Math.abs(gy - s.y) < 0.4 && !s.stance ? gy : s.y;
        f.tyaw = s.yaw + (f.k < 0 ? 0.1 : -0.55) * (1 - g.run);
      };
      f.lift = 0; f.roll = 0;
      if (s.air || C.lie > 0.6) {
        // dangling, or dragged along behind
        const wob = g.moving && C.lie > 0.6 ? Math.sin((p) * Math.PI * 2) * 0.13 : 0;
        toWorld(lx + (wob > 0 ? f.k * wob * 0.8 : 0), lz - (s.air ? (f.i ? -0.16 : 0.18) : wob), home);
        const kk = damp(dt, 14);
        f.x = mix(f.x, home.x, kk); f.z = mix(f.z, home.z, kk); f.y = mix(f.y, s.y, kk); f.yaw = s.yaw; f.up = false; f.t = 0;
        if (s.air) f.lift = this.air * (f.i ? 0.16 : 0.24);
        f.cx = f.x; f.cz = f.z; f.cy = f.y; f.cyaw = f.yaw;
        continue;
      }
      // never leave a foot further behind than a leg can reach
      const gone = Math.hypot(f.x - home.x, f.z - home.z) / sc, far = 0.62 + 0.1 * g.run;
      if (!f.up && gone > far) { const pull = 1 - far / gone; f.x += (home.x - f.x) * pull; f.z += (home.z - f.z) * pull; f.cx = f.x; f.cz = f.z; }
      if (g.moving) {
        if (p >= g.duty) { // swinging
          const t = (p - g.duty) / (1 - g.duty);
          if (!f.up || f.mode !== 1) { f.up = true; f.mode = 1; f.fx = f.cx ?? f.x; f.fz = f.cz ?? f.z; f.fy = f.cy ?? f.y; f.fyaw = f.cyaw ?? f.yaw; f.t0 = t; }
          aimAt((1 - t) * (1 - g.duty) / g.rate + (g.duty * 0.5) / g.rate * 0.94);
          this.swingFoot(f, clamp((t - f.t0) / Math.max(0.2, 1 - f.t0), 0, 1), mix(0.07, 0.34, g.run), g.run);
          continue;
        }
        if (f.up) land();
        // late in the step the heel peels off
        f.roll = ease(g.duty * 0.52, g.duty, p) * mix(0.55, 0.75, g.run) * (this.vel.z < 0.5 ? 1 : 0.35);
      } else {
        // standing: shuffle a foot when it is left too far from home
        f.mode = f.mode === 1 && f.up ? 2 : f.mode;
        const off = Math.hypot(f.x - home.x, f.z - home.z) / sc + Math.abs(((s.yaw - f.yaw + 9.42) % 6.283) - 3.1416) * 0.12;
        const other = this.feet[1 - f.i];
        if (!f.up && off > 0.13 && !other.up) { f.up = true; f.mode = 2; f.t = 0; f.fx = f.x; f.fz = f.z; f.fy = f.y; f.fyaw = f.yaw; }
        else if (f.up && f.mode === 2 && f.t === undefined) f.t = 0;
        if (f.up) {
          f.t = (f.t || 0) + dt * 3.6;
          aimAt(0);
          if (f.t >= 1) { land(); f.t = 0; } else { this.swingFoot(f, f.t, 0.06, 0); continue; }
        }
        f.roll = f.k > 0 ? kneel * 1.05 : 0;
      }
      f.cx = f.x; f.cz = f.z; f.cy = f.y; f.cyaw = f.yaw;
    }
  }
  swingFoot(f, t, high, run) {
    const u = t * t * (3 - 2 * t);
    f.cx = mix(f.fx, f.tx, u); f.cz = mix(f.fz, f.tz, u); f.cy = mix(f.fy, f.ty, ease(0, 0.6, t)); f.cyaw = f.fyaw + (f.tyaw - f.fyaw) * u;
    f.lift = Math.sin(Math.PI * Math.pow(t, 0.72)) * high + (f.ty > f.fy ? Math.sin(Math.PI * t) * 0.05 : 0);
    f.roll = mix(0.65, 1.15, run) * Math.sin(Math.PI * clamp(t * 1.15 + 0.22, 0, 1)) * (1 - ease(0.45, 0.85, t)) - 0.28 * ease(0.6, 0.85, t) * (1 - ease(0.93, 1, t));
  }

  legs(s, C, run) {
    const sc = this.opts.scale, cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), L = this.len, max = (L.thigh + L.shin) * 0.995;
    for (const f of this.feet) {
      const dx = (f.cx - s.x) / sc, dz = (f.cz - s.z) / sc, yaw = f.cyaw - s.yaw, n = f.s;
      const gx = dx * cy - dz * sy, gz = dx * sy + dz * cy, gy = (f.cy - this.py) / sc + f.lift;
      const thigh = this.b[`thigh.${n}`], shin = this.b[`shin.${n}`], foot = this.b[`foot.${n}`], toe = this.b[`toe.${n}`];
      // the ball of the foot stays put while the heel rolls up
      const toeOut = yaw - f.k * 0.0, roll = f.roll;
      turn(roll, toeOut, 0, q);
      if (C.lie > 0) q.slerp(turn(1.5, -f.k * 0.75, 0, q2), C.lie);
      foot.d.copy(q);
      const pivot = roll > 0 ? this.ball : -0.06; // roll over the ball, or over the heel
      a.set(0, this.ankle, 0);
      b.set(0, 0, -pivot);
      c.copy(a).sub(b).applyQuaternion(foot.d); // ankle seen from the pivot
      e.set(0, 0, -pivot).applyAxisAngle(Y.set(0, 1, 0), toeOut);
      a.set(gx, gy, gz).add(e).add(c);
      if (C.lie > 0) a.lerp(b.set(gx, 0.1 + f.lift, gz), C.lie);
      const ankle = a;
      // too far: let the heel come up and the foot follow rather than stretching the leg
      d.subVectors(ankle, thigh.p);
      const far = d.length();
      if (far > max) { ankle.copy(thigh.p).addScaledVector(d, max / far); }
      // knees point where the foot does, a little outwards
      const pole = b.set(f.k * mix(0.12, 0.5, C.lie) - Math.sin(toeOut) * 0.8, C.lie > 0.5 ? -0.5 : 0.1 - C.kneel * (f.k > 0 ? 0.8 : -0.3), -1);
      this.solve(thigh, shin, foot, ankle, pole, this.n0.leg[n], L.thigh, L.shin, -1);
      toe.p.subVectors(toe.rest, foot.rest).applyQuaternion(foot.d).add(foot.p);
      // toes stay on the floor while the heel lifts
      if (f.lift < 0.03 && roll > 0 && C.lie < 0.5) turn(roll * 0.25, toeOut, 0, toe.d); else toe.d.copy(foot.d);
    }
  }

  /** Two-bone IK. pole: which way the joint sticks out. flip: sign of the rest bend normal. */
  solve(up, low, end, target, pole, n0, l1, l2, flip = 1) {
    d.subVectors(target, up.p);
    const D = clamp(d.length(), Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.9995);
    d.normalize();
    const cosA = clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1);
    e.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
    low.p.copy(up.p).addScaledVector(d, cosA * l1).addScaledVector(e, Math.sqrt(1 - cosA * cosA) * l1);
    end.p.copy(up.p).addScaledVector(d, D);
    const n = c.crossVectors(d, e).multiplyScalar(-flip).normalize(); // normal of the bend plane
    const n2 = this.n2 ||= V(); n2.copy(n);
    basisTurn(b.subVectors(low.rest, up.rest), n0, d.subVectors(low.p, up.p), n2, up.d);
    basisTurn(b.subVectors(end.rest, low.rest), n0, d.subVectors(end.p, low.p), n2, low.d);
  }

  /** Put a hand somewhere: wrist position, hand turn (from rest), and which way the elbow goes. */
  reach(n, wrist, hand, pole) {
    const cl = this.b[`clavicle.${n}`], up = this.b[`upperarm.${n}`], fo = this.b[`forearm.${n}`], ha = this.b[`hand.${n}`];
    this.follow(`clavicle.${n}`);
    // the shoulder blade gives way first
    a.subVectors(up.rest, cl.rest).applyQuaternion(cl.d);
    b.subVectors(wrist, up.p.copy(cl.p).add(a));
    const stretch = ease(0.55, 1.12, b.length() / (this.len.upper + this.len.fore));
    c.copy(a).addScaledVector(b.normalize(), a.length() * 0.42 * stretch);
    q.setFromUnitVectors(d.copy(a).normalize(), c.normalize());
    cl.d.premultiply(q);
    up.p.subVectors(up.rest, cl.rest).applyQuaternion(cl.d).add(cl.p);
    this.w = (this.w || V()).copy(wrist); this.pl = (this.pl || V()).copy(pole);
    this.solve(up, fo, ha, this.w, this.pl, this.n0.arm[n], this.len.upper, this.len.fore);
    ha.d.copy(hand);
    // share the wrist's twist with the forearm
    b.subVectors(ha.p, fo.p).normalize();
    q.copy(hand).multiply(q2.copy(fo.d).invert());
    const w = q.w, tw = b.x * q.x + b.y * q.y + b.z * q.z;
    let ang = 2 * Math.atan2(tw, w); if (ang > Math.PI) ang -= Math.PI * 2; if (ang < -Math.PI) ang += Math.PI * 2;
    fo.d.premultiply(q.setFromAxisAngle(b, clamp(ang, -2.2, 2.2) * 0.55));
    up.d.premultiply(q.setFromAxisAngle(d.subVectors(fo.p, up.p).normalize(), clamp(ang, -2.2, 2.2) * 0.12));
  }

  /** Default: arms hang and swing. */
  arms(s, dt, C, g) {
    for (const [n, k] of SIDES) {
      this.follow(`clavicle.${n}`); this.follow(`upperarm.${n}`);
      const sw = Math.sin(g.ph + (k > 0 ? 0 : Math.PI)) * (0.15 + 0.2 * g.run) * g.amp;
      const w = V(0.07 * k, -(this.len.upper + this.len.fore) * 0.93, -0.06 - sw).add(this.b[`upperarm.${n}`].p);
      this.reach(n, w, turn(sw * 0.8, k * 0.3, k * -0.75), V(k * 0.35, 0, 1));
    }
  }

  // ------------------------------------------------------------ out to the skeleton
  write() {
    const B = this.b;
    for (const [n, up] of BONES) {
      const o = B[n];
      q.copy(o.d).multiply(o.q0);
      if (up) o.bone.quaternion.copy(q2.copy(B[up].d).multiply(B[up].q0).invert()).multiply(q);
      else { o.bone.position.copy(o.p).applyMatrix4(this.up.m); o.bone.quaternion.copy(this.up.q).multiply(q); }
    }
  }

  // ------------------------------------------------------------ the end
  /** push: optional world-space shove (THREE.Vector3). */
  die(push) {
    this.dead = 0;
    this.root.updateMatrixWorld(true);
    const B = this.b, W = (n) => this.root.localToWorld(B[n].p.clone());
    const sc = this.opts.scale;
    const pts = this.pts = {};
    const add = (n, r, m, at = W(n)) => { pts[n] = { p: at, o: at.clone(), r: r * sc, m, v: 0 }; };
    add('hips', 0.12, 3); add('chest', 0.12, 2); add('neck', 0.09, 2);
    add('top', 0.1, 1.2, this.root.localToWorld(V(0, 0.13, 0.0).applyQuaternion(B.head.d).add(B.head.p)));
    for (const [s] of SIDES) { add(`thigh.${s}`, 0.1, 2); add(`shin.${s}`, 0.065, 1.2); add(`foot.${s}`, 0.06, 0.9); add(`upperarm.${s}`, 0.075, 1.5); add(`forearm.${s}`, 0.05, 0.7); add(`hand.${s}`, 0.045, 0.5); }
    const link = (x, y, lo = 1, hi = 1) => { const l = pts[x].p.distanceTo(pts[y].p); return { x: pts[x], y: pts[y], lo: l * lo, hi: l * hi }; };
    const rest = (x, y, lo, hi) => { const l = B[x].rest.distanceTo(B[y].rest) * sc; return { x: pts[x], y: pts[y], lo: l * lo, hi: l * (hi ?? lo) }; };
    this.links = [link('hips', 'chest'), link('chest', 'neck'), rest('hips', 'neck', 0.88, 1.02), link('neck', 'top'), { x: pts.top, y: pts.chest, lo: 0.36 * sc, hi: 0.6 * sc }, link('thigh.L', 'thigh.R'), link('upperarm.L', 'upperarm.R', 0.97, 1.03)];
    for (const [s, k] of SIDES) {
      const o = k < 0 ? 'R' : 'L';
      this.links.push(link('hips', `thigh.${s}`), link('chest', `thigh.${s}`, 0.95, 1.05), rest(`thigh.${s}`, `shin.${s}`, 1), rest(`shin.${s}`, `foot.${s}`, 1), rest(`thigh.${s}`, `foot.${s}`, 0.5, 0.995),
        link('neck', `upperarm.${s}`), link('chest', `upperarm.${s}`), rest(`upperarm.${s}`, `forearm.${s}`, 1), rest(`forearm.${s}`, `hand.${s}`, 1), rest(`upperarm.${s}`, `hand.${s}`, 0.4, 0.99),
        link(`upperarm.${s}`, `thigh.${o}`, 0.85, 1.08), { x: pts[`shin.${s}`], y: pts[`upperarm.${s}`], lo: 0.32 * sc, hi: 9 });
    }
    this.links.push({ x: pts['shin.L'], y: pts['shin.R'], lo: 0.17 * sc, hi: 0.95 * sc }, { x: pts['foot.L'], y: pts['foot.R'], lo: 0.15 * sc, hi: 1.25 * sc });
    for (const [s] of SIDES) for (const t of ['hips', 'chest']) this.links.push({ x: pts[`hand.${s}`], y: pts[t], lo: 0.2 * sc, hi: 9 }, { x: pts[`forearm.${s}`], y: pts[t], lo: 0.17 * sc, hi: 9 });
    // momentum, plus a shove high on the body
    const yaw = this.root.rotation.y, away = (Math.random() < 0.6 ? 1 : -1) * (0.9 + Math.random() * 0.8), sid = (Math.random() - 0.5) * 1.6;
    const shove = push || V(Math.sin(yaw) * away + Math.cos(yaw) * sid, 0, Math.cos(yaw) * away - Math.sin(yaw) * sid);
    for (const n in pts) { const o = pts[n], h = clamp((o.p.y - this.root.position.y) / 1.5, 0, 1); o.o.x -= ((this.wv?.x || 0) * 0.8 + shove.x * h) / 60; o.o.z -= ((this.wv?.z || 0) * 0.8 + shove.z * h) / 60; }
    this.stiff = 1; this.acc = 0; this.ground = this.root.position.y;
    this.lastD = Object.fromEntries(BONES.map(([n]) => [n, B[n].d.clone()]));
    this.held = this.gun ? { p: this.gun.position.clone(), q: this.gun.quaternion.clone(), vy: 0.4, spin: (Math.random() - 0.5) * 3 } : null;
  }

  step(h) {
    const pts = this.pts;
    this.stiff = Math.max(0, this.stiff - h * 3.2);
    for (const n in pts) {
      const o = pts[n], p = o.p, vx = (p.x - o.o.x) * 0.992, vy = (p.y - o.o.y) * 0.992, vz = (p.z - o.o.z) * 0.992;
      o.o.copy(p);
      p.x += vx; p.z += vz; p.y += vy - (n.startsWith('foot') ? 9.8 : 9.8 * (1 - this.stiff * 0.45)) * h * h;
    }
    for (let i = 0; i < 6; i++) {
      for (const l of this.links) {
        const x = l.x, y = l.y;
        X.subVectors(y.p, x.p);
        const D = X.length() || 1e-6, wantD = clamp(D, l.lo, l.hi);
        if (wantD === D) continue;
        const k = (D - wantD) / D / (x.m + y.m);
        x.p.addScaledVector(X, k * y.m); y.p.addScaledVector(X, -k * x.m);
      }
      // knees bend forwards, elbows backwards
      const f = this.facing(Z);
      for (const [s] of SIDES) this.hinge(`thigh.${s}`, `shin.${s}`, `foot.${s}`, f, 0.012), this.hinge(`upperarm.${s}`, `forearm.${s}`, `hand.${s}`, f, -0.012);
      for (const n in pts) {
        const o = pts[n], fl = this.floorAt(o) + o.r;
        if (o.p.y < fl) { o.p.y = fl; o.o.x = mix(o.o.x, o.p.x, 0.3); o.o.z = mix(o.o.z, o.p.z, 0.3); }
      }
    }
  }
  floorAt(o) {
    if (o.f === undefined || Math.hypot(o.p.x - o.fx, o.p.z - o.fz) > 0.06) { const g = floorUnder(o.p.x, Math.max(o.p.y, this.ground + 0.1), o.p.z, 0.03); o.f = Number.isFinite(g) ? g : this.ground; o.fx = o.p.x; o.fz = o.p.z; }
    return o.f;
  }
  facing(out) { // which way the pelvis and ribs face, in the world
    const p = this.pts;
    b.subVectors(p['thigh.R'].p, p['thigh.L'].p).add(c.subVectors(p['upperarm.R'].p, p['upperarm.L'].p));
    c.subVectors(p.neck.p, p.hips.p);
    return out.crossVectors(c, b).normalize();
  }
  hinge(x, y, z, f, k) {
    const A = this.pts[x].p, K = this.pts[y].p, F = this.pts[z].p;
    b.subVectors(F, A); const L2 = b.lengthSq() || 1;
    c.subVectors(K, A); c.addScaledVector(b, -c.dot(b) / L2);
    const out = c.dot(f) * Math.sign(k);
    if (out < 0.02) { K.addScaledVector(f, Math.sign(k) * (0.02 - out) * 0.5); }
  }

  /** Fall over. Returns false once it's time to go. */
  fall(dt) {
    if (!this.pts) this.die();
    this.dead += dt;
    this.acc = Math.min(0.1, this.acc + dt);
    if (this.dead < 3.2) while (this.acc >= 1 / 60) { this.acc -= 1 / 60; this.step(1 / 60); }
    const p = this.pts, B = this.b, L = {};
    this.root.updateMatrixWorld(true);
    for (const n in p) L[n] = this.root.worldToLocal((p[n].l ||= V()).copy(p[n].p));
    const R = (n) => B[n].rest;
    // trunk from the spine line and the hip / shoulder lines
    basisTurn(d.subVectors(R('chest'), R('hips')), a.subVectors(R('thigh.R'), R('thigh.L')), e.subVectors(L.chest, L.hips), b.subVectors(L['thigh.R'], L['thigh.L']), B.hips.d);
    basisTurn(d.subVectors(R('neck'), R('chest')), a.subVectors(R('upperarm.R'), R('upperarm.L')), e.subVectors(L.neck, L.chest), b.subVectors(L['upperarm.R'], L['upperarm.L']), B.chest.d);
    B.spine.d.copy(B.hips.d).slerp(B.chest.d, 0.5);
    B.hips.p.copy(L.hips);
    for (const n of ['spine', 'chest', 'neck']) this.follow(n, true);
    basisTurn(d.set(0, 1, 0), a.set(1, 0, 0), e.subVectors(L.top, L.neck), b.set(1, 0, 0).applyQuaternion(B.chest.d), B.head.d);
    B.neck.d.copy(B.chest.d).slerp(B.head.d, 0.5);
    this.follow('head', true);
    for (const [s] of SIDES) {
      this.follow(`clavicle.${s}`); this.follow(`upperarm.${s}`); this.follow(`thigh.${s}`);
      const f = V(0, 0, -1).applyQuaternion(B.hips.d), k = V().subVectors(L[`shin.${s}`], L[`thigh.${s}`]);
      this.solve(B[`thigh.${s}`], B[`shin.${s}`], B[`foot.${s}`], V().copy(L[`foot.${s}`]), k.addScaledVector(f, 0.05), this.n0.leg[s], this.len.thigh, this.len.shin, -1);
      B[`foot.${s}`].d.copy(B[`shin.${s}`].d).multiply(turn(0.35)); B[`toe.${s}`].d.copy(B[`foot.${s}`].d);
      const g = V(0, 0, 1).applyQuaternion(B.chest.d), h = V().subVectors(L[`forearm.${s}`], L[`upperarm.${s}`]);
      this.solve(B[`upperarm.${s}`], B[`forearm.${s}`], B[`hand.${s}`], V().copy(L[`hand.${s}`]), h.addScaledVector(g, 0.05), this.n0.arm[s], this.len.upper, this.len.fore);
      B[`hand.${s}`].d.copy(B[`forearm.${s}`].d);
    }
    // ease out of the last living pose
    const k = ease(0, 0.16, this.dead);
    if (k < 1) for (const [n] of BONES) B[n].d.copy(q.copy(this.lastD[n]).slerp(B[n].d, k));
    this.write();
    if (this.gun && this.held) {
      const g = this.held, fl = 0.05 + (this.floorAt(p['hand.R']) - this.root.position.y) / this.opts.scale;
      g.vy -= 9.8 * dt; g.p.y = Math.max(fl, g.p.y + g.vy * dt);
      const flat = ease(0, 0.45, this.dead);
      this.gun.position.copy(g.p);
      this.gun.quaternion.copy(g.q).slerp(turn(0, g.spin, 1.5, q2), flat);
    }
    if (this.dead > 9) this.root.position.y -= dt * 0.25;
    return this.dead < 10.5;
  }
}
