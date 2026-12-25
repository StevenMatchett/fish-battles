// Everyone else's bodies: soldiers and the Drowned. One jointed low-poly rig, posed from the
// snapshot (stance, lean, aim, movement); each limb is a single merged mesh.
import * as THREE from 'three';
import { DROWNED, DROWNED_KEYS, WEAPON_KEYS, TEAMS, PRONE, CROUCH } from '@shared/constants.js';
import { bx, cyl, ball, rod, merge } from './build.js';
import { makeGun } from './guns.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
const eyeMat = new THREE.MeshBasicMaterial({ color: 0xc8ff9a });
const SKINS = [0xf0c8a0, 0xc99068, 0x8d5a3c, 0xe3b088, 0x6d432c];
const SOLO = [[0x6b7d4a, 0x424e2d], [0x8a4b4b, 0x552c2c], [0x4d6f7a, 0x2d434b], [0x7b628f, 0x4b3a59], [0xa08243, 0x634f26], [0x55705d, 0x33453a]];

function soldierGeo(cloth, dark, skin, hat) {
  const boot = 0x33261b, strap = 0x5e4630;
  return {
    torso: merge([
      bx(0.4, 0.5, 0.24, 0, 0.27, 0, cloth), bx(0.42, 0.07, 0.26, 0, 0.05, 0, strap), bx(0.36, 0.14, 0.22, 0, -0.04, 0, dark),
      bx(0.07, 0.5, 0.02, 0.1, 0.28, -0.13, strap, 0, 0, 0.35), bx(0.12, 0.1, 0.07, -0.13, 0.1, -0.15, strap), bx(0.3, 0.32, 0.14, 0, 0.32, 0.18, dark),
      cyl(0.08, 0.08, 0.32, 0, 0.52, 0.18, 0x9a8a62, 0, 0, Math.PI / 2), cyl(0.12, 0.14, 0.08, 0, 0.54, 0, hat ? 0xc8553a : 0xd9c27a), // scarf
    ]),
    head: merge([
      cyl(0.055, 0.06, 0.1, 0, 0.03, 0, skin), bx(0.19, 0.23, 0.2, 0, 0.18, 0, skin), bx(0.03, 0.05, 0.04, 0, 0.16, -0.11, skin), bx(0.2, 0.08, 0.05, 0, 0.13, 0.09, 0x3b2a1e),
      bx(0.03, 0.03, 0.01, -0.045, 0.2, -0.102, 0x1b1b1b), bx(0.03, 0.03, 0.01, 0.045, 0.2, -0.102, 0x1b1b1b),
      ...(hat ? [cyl(0.21, 0.23, 0.03, 0, 0.29, 0, dark, 0, 0, 0, 14), cyl(0.11, 0.13, 0.12, 0, 0.35, 0, dark)] // brimmed felt hat
        : [ball(0.16, 0.03, 0.31, 0.01, dark, 1.05, 0.45, 1.05), bx(0.21, 0.04, 0.22, 0, 0.285, 0, cloth)]), // beret
    ]),
    arms: merge([
      rod(V(0.2, -0.03, 0.02), V(0.2, -0.17, -0.16), 0.055, cloth), rod(V(0.2, -0.17, -0.16), V(0.07, -0.08, -0.3), 0.045, cloth), ball(0.045, 0.05, -0.08, -0.32, skin),
      rod(V(-0.2, -0.03, 0.02), V(-0.2, -0.16, -0.26), 0.055, cloth), rod(V(-0.2, -0.16, -0.26), V(0.0, -0.06, -0.55), 0.045, cloth), ball(0.045, 0.02, -0.06, -0.58, skin),
    ]),
    thigh: merge([rod(V(0, 0, 0), V(0, -0.45, 0), 0.085, dark, 0.075)]),
    shin: merge([rod(V(0, 0, 0), V(0, -0.38, 0), 0.07, dark, 0.06), bx(0.11, 0.16, 0.14, 0, -0.34, 0.01, boot), bx(0.11, 0.08, 0.25, 0, -0.42, -0.05, boot)]),
  };
}
function drownedGeo(kind) {
  const skin = [0x7d9a86, 0x93b7a0, 0x5e7a72][kind], rag = [0x4a4a42, 0x3d5561, 0x3f3a33][kind], weed = 0x4c6b2f, dark = 0x2c2f2b, fat = kind === 2 ? 1.5 : kind === 1 ? 0.82 : 1;
  const reach = [];
  for (const s of [-1, 1]) reach.push(rod(V(0.2 * s * fat, -0.02, 0), V(0.22 * s * fat, -0.1, -0.3), 0.05 * fat, rag), rod(V(0.22 * s * fat, -0.1, -0.3), V(0.13 * s, 0.02 + 0.06 * s, -0.6), 0.04 * fat, skin), ball(0.055 * fat, 0.13 * s, 0.02 + 0.06 * s, -0.63, skin), rod(V(0.13 * s, 0.03, -0.64), V(0.11 * s, 0, -0.76), 0.015, dark), rod(V(0.17 * s, 0.03, -0.64), V(0.18 * s, 0, -0.75), 0.015, dark));
  return {
    torso: merge([
      bx(0.4 * fat, 0.5, 0.24 * fat, 0, 0.27, 0, rag), bx(0.2 * fat, 0.3, 0.02, 0.05, 0.3, -0.125 * fat, skin), bx(0.36 * fat, 0.14, 0.22, 0, -0.04, 0, dark),
      ...(kind === 2 ? [cyl(0.36, 0.33, 0.6, 0, 0.26, 0, 0x6a4b2e, 0, 0, 0, 12), cyl(0.375, 0.375, 0.05, 0, 0.45, 0, 0x565b5e, 0, 0, 0, 12), cyl(0.355, 0.355, 0.05, 0, 0.08, 0, 0x565b5e, 0, 0, 0, 12)] : []), // wears a barrel
      bx(0.05, 0.55, 0.03, -0.12 * fat, 0.2, -0.14 * fat, weed, 0, 0, 0.2), bx(0.04, 0.45, 0.03, 0.15 * fat, 0.15, 0.13 * fat, weed, 0, 0, -0.2), bx(0.3, 0.05, 0.28, 0, 0.53, 0, weed),
    ]),
    head: merge([
      cyl(0.05, 0.06, 0.1, 0, 0.03, 0, skin), bx(0.19, 0.24, 0.2, 0, 0.17, 0, skin), bx(0.13, 0.05, 0.03, 0, 0.085, -0.1, 0x161a17),
      bx(0.21, 0.06, 0.22, 0, 0.29, 0.01, weed), bx(0.03, 0.26, 0.03, -0.1, 0.17, -0.05, weed), bx(0.03, 0.3, 0.03, 0.09, 0.15, 0.09, weed), bx(0.03, 0.22, 0.03, 0.1, 0.2, -0.04, weed),
    ]),
    arms: merge(reach),
    thigh: merge([rod(V(0, 0, 0), V(0, -0.45, 0), 0.08 * fat, dark, 0.07 * fat)]),
    shin: merge([rod(V(0, 0, 0), V(0, -0.4, 0), 0.06 * fat, skin, 0.05 * fat), bx(0.1, 0.07, 0.22, 0, -0.42, -0.05, skin)]),
  };
}
const cache = new Map();
const geo = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

class Rig {
  constructor(g, drowned) {
    this.root = new THREE.Group();
    this.hips = new THREE.Group();
    this.hips.rotation.order = 'YXZ';
    const m = (q) => { const o = new THREE.Mesh(q, mat); o.castShadow = true; return o; };
    this.torso = m(g.torso);
    this.head = m(g.head);
    this.head.position.y = 0.55;
    this.arms = m(g.arms);
    this.arms.position.y = 0.44;
    this.torso.add(this.head, this.arms);
    this.hips.add(this.torso);
    this.legs = [-1, 1].map((s) => {
      const thigh = m(g.thigh), shin = m(g.shin);
      thigh.position.set(0.1 * s, 0, 0);
      shin.position.y = -0.45;
      thigh.add(shin);
      this.hips.add(thigh);
      return { s, thigh, shin };
    });
    this.root.add(this.hips);
    this.drowned = drowned;
    if (drowned) for (const s of [-1, 1]) { const e = new THREE.Mesh(eyeGeo, eyeMat); e.position.set(0.047 * s, 0.19, -0.105); this.head.add(e); }
    this.gun = null;
    this.gunKey = '';
    this.phase = Math.random() * 6;
    this.hipY = 0.92;
    this.pitchT = 0;
    this.kick = 0;
    this.swing = 0;
    this.dead = -1;
    this.px = null;
  }

  setGun(key) {
    if (key === this.gunKey) return;
    this.gunKey = key;
    if (this.gun) this.arms.remove(this.gun);
    this.gun = key ? makeGun(key) : null;
    if (this.gun) { this.gun.position.set(0.05, -0.05, -0.32); this.gun.castShadow = true; this.arms.add(this.gun); }
  }

  /** s: {x,y,z,yaw,pitch,stance,lean,air,sprint,down} */
  pose(s, dt) {
    const r = this.root;
    const vx = this.px == null || dt <= 0 ? 0 : (s.x - this.px) / dt, vz = this.px == null || dt <= 0 ? 0 : (s.z - this.pz) / dt;
    this.px = s.x; this.pz = s.z;
    const speed = Math.min(8, Math.hypot(vx, vz));
    this.speed = (this.speed || 0) + (speed - (this.speed || 0)) * Math.min(1, dt * 10);
    r.position.set(s.x, s.y, s.z);
    r.rotation.y = s.yaw;
    const fwd = -(vx * Math.sin(s.yaw) + vz * Math.cos(s.yaw)) >= -0.3 ? 1 : -1;
    const prone = s.stance === PRONE, crouch = s.stance === CROUCH;
    const k = Math.min(1, dt * 11);
    this.hipY += ((prone ? 0.17 : crouch ? 0.47 : 0.92) - this.hipY) * k;
    this.pitchT += ((prone ? 1.38 : crouch ? 0.24 : s.sprint ? 0.3 : 0.06) - this.pitchT) * k;
    this.phase += dt * this.speed * (prone ? 3 : crouch ? 2.6 : 1.95) * fwd;
    const amp = Math.min(1, this.speed / 4) * (prone ? 0.25 : crouch ? 0.35 : 0.62);
    const lie = Math.max(0, (this.pitchT - 0.3) / 1.08); // 0 upright .. 1 flat
    this.hips.position.set((s.lean || 0) * 0.16 * (1 - lie), this.hipY + Math.abs(Math.sin(this.phase)) * 0.04 * amp, 0.62 * lie);
    this.torso.rotation.set(-this.pitchT, 0, -(s.lean || 0) * 0.5);
    this.head.rotation.set(this.pitchT * 0.95 + (s.pitch || 0) * 0.7, 0, (s.lean || 0) * 0.3);
    this.kick *= Math.exp(-dt * 14);
    this.swing = Math.max(0, this.swing - dt * 2.6);
    if (this.drowned) {
      const sway = Math.sin(this.phase * 0.5) * 0.12;
      this.arms.rotation.set(this.pitchT + 0.1 + sway - Math.sin(this.swing * Math.PI) * 1.1, 0, sway);
      this.torso.rotation.z = sway * 0.8;
      this.head.rotation.z = -sway * 1.5 + 0.12;
    } else {
      this.arms.rotation.set(this.pitchT + (s.sprint ? -0.55 : (s.pitch || 0)) + (s.reload ? -0.35 : 0) + this.kick * 0.12 - Math.sin(this.swing * Math.PI) * 0.8, s.sprint ? 0.5 : 0, 0);
      this.arms.position.z = this.kick * 0.05;
    }
    // legs: feet under the hips, two-bone bend to reach the ground
    for (const l of this.legs) {
      const sw = Math.sin(this.phase + (l.s > 0 ? Math.PI : 0)) * amp;
      if (lie > 0.5) { l.thigh.rotation.set(-1.5 + sw * 0.6, 0, l.s * 0.13); l.shin.rotation.x = 0.08 - Math.max(0, sw) * 0.8; continue; }
      const len = Math.min(0.9, Math.max(0.3, this.hipY / Math.max(0.6, Math.cos(sw))));
      const bend = Math.acos(Math.min(1, len / 0.9));
      const lift = Math.max(0, Math.cos(this.phase + (l.s > 0 ? Math.PI : 0))) * amp;
      l.thigh.rotation.set(sw + bend + lift * 0.5 + (s.air ? 0.5 : 0), 0, l.s * 0.03);
      l.shin.rotation.x = -bend * 2 - lift * 1.1 - (s.air ? 0.8 : 0);
    }
  }

  /** Fall over. Returns false once it's time to go. */
  fall(dt) {
    this.dead += dt;
    const k = Math.min(1, this.dead * 3.2), e = k * k * (3 - 2 * k);
    this.hips.rotation.x = e * 1.5 * this.fallDir;
    this.hips.position.y = Math.max(0.16, this.hipY * (1 - e) + 0.16 * e);
    this.legs.forEach((l) => { l.thigh.rotation.x *= 0.9; l.shin.rotation.x *= 0.9; });
    if (this.dead > 3) this.root.position.y -= dt * 0.35;
    return this.dead < 4.5;
  }
  die() { this.dead = 0; this.fallDir = Math.random() < 0.6 ? 1 : -1; }
}
const eyeGeo = new THREE.SphereGeometry(0.02, 6, 5);

export class People {
  constructor(scene) {
    this.scene = scene;
    this.soldiers = new Map(); // slot -> Rig
    this.drowned = new Map(); // id -> Rig
    this.corpses = [];
  }

  clear() {
    for (const r of [...this.soldiers.values(), ...this.drowned.values(), ...this.corpses]) this.scene.remove(r.root);
    this.soldiers.clear();
    this.drowned.clear();
    this.corpses.length = 0;
  }

  soldier(slot, team) {
    const look = team < 0 ? `s${slot % SOLO.length}` : `t${team}`;
    let r = this.soldiers.get(slot);
    if (r && r.look !== look) { this.scene.remove(r.root); r = null; }
    if (!r) {
      const [cloth, dark] = team < 0 ? SOLO[slot % SOLO.length] : [TEAMS[team].cloth, TEAMS[team].dark];
      const skin = SKINS[slot % SKINS.length], hat = team < 0 ? slot % 2 === 1 : team === 1;
      r = new Rig(geo(`${look}.${skin}`, () => soldierGeo(cloth, dark, skin, hat)), false);
      r.look = look;
      this.soldiers.set(slot, r);
      this.scene.add(r.root);
    }
    return r;
  }

  /** players: interpolated poses; you: your slot (never drawn). */
  update(dt, players, tide, you, teamOf) {
    const seen = new Set();
    for (const s of players) {
      if (s.slot === you || !s.alive) continue;
      seen.add(s.slot);
      const r = this.soldier(s.slot, teamOf(s.slot));
      r.setGun(s.down ? '' : WEAPON_KEYS[s.gun] || '');
      r.pose(s, dt);
    }
    for (const [slot, r] of this.soldiers) if (!seen.has(slot)) { this.soldiers.delete(slot); this.bury(r); }
    seen.clear();
    for (const z of tide) {
      seen.add(z.id);
      let r = this.drowned.get(z.id);
      if (!r) {
        r = new Rig(geo(`z${z.kind}`, () => drownedGeo(z.kind)), true);
        r.root.scale.setScalar(DROWNED[DROWNED_KEYS[z.kind]].scale);
        this.drowned.set(z.id, r);
        this.scene.add(r.root);
      }
      r.pose({ ...z, stance: 0, pitch: 0, lean: 0, sprint: z.kind === 1 }, dt);
    }
    for (const [id, r] of this.drowned) if (!seen.has(id)) { this.drowned.delete(id); this.bury(r); }
    this.corpses = this.corpses.filter((r) => r.fall(dt) || (this.scene.remove(r.root), false));
  }
  bury(r) {
    r.die();
    this.corpses.push(r);
    while (this.corpses.length > 14) this.scene.remove(this.corpses.shift().root);
  }

  /** World position of a soldier's muzzle (for flashes and tracers). */
  muzzle(slot, out) {
    const r = this.soldiers.get(slot);
    if (!r?.gun) return false;
    r.gun.updateWorldMatrix(true, false);
    out.set(0, 0.05, r.gun.userData.muzzle).applyMatrix4(r.gun.matrixWorld);
    return true;
  }
}
