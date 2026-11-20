// Players: teammates are their role's critter (hermit crab, swordfish, jellyfish, octopus, sea
// turtle, pufferfish) holding their weapon, interpolated between states, with a name tag and
// health bar. You see your own weapon in first person (with bob, recoil and muzzle flash).
import * as THREE from 'three';
import { ROLES } from '@shared/constants.js';
import { toWorld } from './world.js';

const mats = new Map();
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...opts }));
  return mats.get(key);
}
function mesh(geo, m, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  return o;
}
function eyes(g, y, z, spread = 0.09, r = 0.05) {
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.SphereGeometry(r, 8, 6), mat('#ffffff'), s * spread, y, z));
    g.add(mesh(new THREE.SphereGeometry(r * 0.55, 6, 6), mat('#111111'), s * spread, y, z + r * 0.6));
  }
}

/** A critter body facing +z, about PLAYER.eye tall. */
function critter(role) {
  const r = ROLES[role];
  const c = r.color;
  const g = new THREE.Group();
  switch (r.key) {
    case 'builder': { // hermit crab in a spiral shell
      const shell = mesh(new THREE.ConeGeometry(0.28, 0.6, 10), mat('#e9c7a1'), 0, 0.55, -0.1);
      shell.rotation.x = -0.5;
      g.add(shell);
      const body = mesh(new THREE.SphereGeometry(0.22, 12, 8), mat(c), 0, 0.3, 0.1);
      body.scale.set(1.2, 0.8, 1);
      g.add(body);
      for (const s of [-1, 1]) g.add(mesh(new THREE.SphereGeometry(0.1, 8, 6), mat('#d9472b'), s * 0.22, 0.32, 0.3));
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) g.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.35, 4), mat('#c23b1f'), s * 0.22, 0.12, -0.05 + i * 0.12).rotateZ(s * 0.9));
      eyes(g, 0.5, 0.25);
      break;
    }
    case 'striker': { // swordfish standing on its tail fin
      const body = mesh(new THREE.SphereGeometry(0.25, 14, 10), mat(c), 0, 0.5, 0);
      body.scale.set(0.8, 1.4, 1);
      g.add(body);
      const sword = mesh(new THREE.ConeGeometry(0.04, 0.5, 6), mat('#e8e3d8'), 0, 0.62, 0.42);
      sword.rotation.x = Math.PI / 2;
      g.add(sword);
      g.add(mesh(new THREE.ConeGeometry(0.15, 0.3, 4), mat('#c2334f'), 0, 0.95, -0.05));
      g.add(mesh(new THREE.ConeGeometry(0.2, 0.25, 4), mat('#c2334f'), 0, 0.12, 0).rotateX(Math.PI));
      eyes(g, 0.66, 0.2);
      break;
    }
    case 'stinger': { // jellyfish floating at head height
      const bell = mesh(new THREE.SphereGeometry(0.3, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(c, { transparent: true, opacity: 0.85, emissive: c, emissiveIntensity: 0.4 }), 0, 0.62, 0);
      bell.scale.y = 0.85;
      g.add(bell);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        g.add(mesh(new THREE.CylinderGeometry(0.02, 0.01, 0.55, 4), mat('#e2c8ff', { emissive: '#b07cff', emissiveIntensity: 0.4 }), Math.cos(a) * 0.18, 0.35, Math.sin(a) * 0.18));
      }
      eyes(g, 0.72, 0.24);
      g.userData.float = true;
      break;
    }
    case 'banker': { // octopus
      const head = mesh(new THREE.SphereGeometry(0.3, 14, 10), mat(c), 0, 0.6, 0);
      head.scale.set(1, 1.15, 1);
      g.add(head);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const t = mesh(new THREE.CapsuleGeometry(0.05, 0.3, 3, 6), mat('#e0b020'), Math.cos(a) * 0.2, 0.2, Math.sin(a) * 0.2);
        t.rotation.set(Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.8);
        g.add(t);
      }
      g.add(mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.03, 12), mat('#2b2b2b'), 0, 0.93, 0)); // a banker's top hat
      g.add(mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.18, 12), mat('#2b2b2b'), 0, 1.04, 0));
      eyes(g, 0.66, 0.26);
      break;
    }
    case 'medic': { // sea turtle standing up
      const shell = mesh(new THREE.SphereGeometry(0.3, 14, 10), mat('#2f8f5b'), 0, 0.45, -0.06);
      shell.scale.set(1, 1.2, 0.75);
      g.add(shell);
      const belly = mesh(new THREE.SphereGeometry(0.24, 12, 8), mat('#c9e6a0'), 0, 0.45, 0.06);
      belly.scale.set(0.9, 1.1, 0.6);
      g.add(belly);
      g.add(mesh(new THREE.SphereGeometry(0.15, 12, 8), mat('#9bd27a'), 0, 0.85, 0.05));
      g.add(mesh(new THREE.BoxGeometry(0.12, 0.04, 0.02), mat('#ff4d6d'), 0, 0.5, 0.21));
      g.add(mesh(new THREE.BoxGeometry(0.04, 0.12, 0.02), mat('#ff4d6d'), 0, 0.5, 0.21));
      eyes(g, 0.9, 0.16, 0.06, 0.04);
      break;
    }
    case 'captain': { // pufferfish with a captain's hat
      const body = mesh(new THREE.SphereGeometry(0.32, 14, 10), mat('#f4d35e'), 0, 0.5, 0);
      g.add(body);
      const sp = new THREE.ConeGeometry(0.025, 0.1, 4);
      for (let i = 0; i < 20; i++) {
        const v = new THREE.Vector3().randomDirection();
        const s = mesh(sp, mat('#c9a227'));
        s.position.copy(v.clone().multiplyScalar(0.33)).add(new THREE.Vector3(0, 0.5, 0));
        s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
        g.add(s);
      }
      g.add(mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.1, 14), mat('#ffffff'), 0, 0.84, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.03, 14), mat(c), 0, 0.8, 0));
      eyes(g, 0.58, 0.28);
      break;
    }
    default:
      g.add(mesh(new THREE.SphereGeometry(0.3, 12, 8), mat(c), 0, 0.5, 0));
  }
  return g;
}

/** The role's weapon, pointing along -z (camera forward) — used in first person and held by teammates. */
export function weaponModel(role) {
  const r = ROLES[role];
  const c = r.color;
  const g = new THREE.Group();
  const body = (len, rad, color = '#4a5560') => {
    const m = mesh(new THREE.CylinderGeometry(rad, rad * 1.15, len, 10), mat(color, { metalness: 0.3 }), 0, 0, -len / 2);
    m.rotation.x = Math.PI / 2;
    return m;
  };
  switch (r.weapon.key) {
    case 'nail':
      g.add(body(0.32, 0.045));
      g.add(mesh(new THREE.BoxGeometry(0.1, 0.12, 0.18), mat(c), 0, 0, 0.02));
      g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 8), mat('#bfc7cc', { metalness: 0.7 }), 0, 0.08, -0.05));
      break;
    case 'harpoon':
      g.add(body(0.55, 0.03, '#8a5a3c'));
      g.add(mesh(new THREE.ConeGeometry(0.035, 0.1, 6), mat('#cfd8dc', { metalness: 0.7 }), 0, 0, -0.6).rotateX(-Math.PI / 2));
      g.add(mesh(new THREE.BoxGeometry(0.09, 0.1, 0.25), mat(c), 0, -0.02, 0.05));
      break;
    case 'zapper':
      g.add(body(0.22, 0.05, '#3c2f5c'));
      g.add(mesh(new THREE.SphereGeometry(0.07, 12, 8), mat('#e2c8ff', { emissive: '#b07cff', emissiveIntensity: 1.2 }), 0, 0, -0.26));
      g.add(mesh(new THREE.BoxGeometry(0.08, 0.14, 0.1), mat(c), 0, -0.06, 0.04));
      break;
    case 'inker':
      g.add(body(0.26, 0.06, '#2a1d40'));
      g.add(mesh(new THREE.SphereGeometry(0.09, 12, 8), mat(c), 0, 0.08, 0.02));
      break;
    case 'spore':
      g.add(body(0.24, 0.05, '#2f5f3a'));
      g.add(mesh(new THREE.SphereGeometry(0.08, 12, 8), mat('#b8ffd9', { emissive: '#3ddc97', emissiveIntensity: 0.8 }), 0, 0.07, 0.02));
      break;
    case 'shotgun':
      g.add(mesh(new THREE.ConeGeometry(0.1, 0.32, 12, 1, true), mat(c, { side: THREE.DoubleSide }), 0, 0, -0.2).rotateX(-Math.PI / 2));
      g.add(mesh(new THREE.BoxGeometry(0.1, 0.12, 0.16), mat('#4a5560'), 0, 0, 0.03));
      break;
    default:
      g.add(body(0.3, 0.05));
  }
  return g;
}

const barBg = new THREE.MeshBasicMaterial({ color: '#1b1b2a', transparent: true, opacity: 0.75, depthTest: false, depthWrite: false });
const barFg = new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, depthTest: false, depthWrite: false });
const barGeo = new THREE.PlaneGeometry(1, 1);

export class PlayerViews {
  constructor(world) {
    this.world = world;
    this.group = new THREE.Group();
    world.scene.add(this.group);
    this.views = new Map();
    // first-person weapon
    this.fp = new THREE.Group();
    this.fp.scale.setScalar(0.3);
    world.camera.add(this.fp);
    this.fpRole = -1;
    this.flash = new THREE.PointLight('#fff2c4', 0, 2.5);
    this.flashMesh = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff6d0', transparent: true, opacity: 0 }));
    this.fp.add(this.flash, this.flashMesh);
    this.recoil = 0;
    this.bob = 0;
  }

  setFirstPerson(role) {
    if (role === this.fpRole) return;
    this.fpRole = role;
    if (this.fpGun) this.fp.remove(this.fpGun);
    if (role < 0) return;
    this.fpGun = weaponModel(role);
    this.fpGun.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.renderOrder = 20; } });
    this.fp.add(this.fpGun);
    const len = { nail: 0.32, harpoon: 0.62, zapper: 0.3, inker: 0.26, spore: 0.24, shotgun: 0.36 }[ROLES[role].weapon.key] || 0.3;
    this.muzzleLocal = new THREE.Vector3(0, 0, -len);
    this.flash.position.copy(this.muzzleLocal);
    this.flashMesh.position.copy(this.muzzleLocal);
  }

  /** Muzzle position in world space (tracers start here). */
  muzzleWorld() {
    if (!this.fpGun) return this.world.camera.position.clone();
    return this.fpGun.localToWorld(this.muzzleLocal.clone());
  }

  fired() {
    this.recoil = 1;
    this.flash.intensity = 4;
    this.flashMesh.material.opacity = 1;
  }

  /** @param {Array} list [[slot, x, y, yaw, pitch, hp, maxHp, respawnT]] */
  sync(list, players, you, now) {
    const seen = new Set();
    for (const [slot, x, y, yaw, pitch, hp, maxHp, respawn] of list) {
      if (slot === you) continue;
      const info = players.get(slot);
      if (!info) continue;
      seen.add(slot);
      let v = this.views.get(slot);
      if (!v || v.role !== info.role) {
        if (v) this.group.remove(v.obj);
        v = this._make(slot, info.role, x, y, yaw);
        this.views.set(slot, v);
      }
      v.fromX = v.x; v.fromY = v.y; v.fromYaw = v.yaw;
      v.toX = x; v.toY = y; v.toYaw = yaw; v.pitch = pitch;
      v.t0 = now;
      v.hp = hp; v.maxHp = maxHp; v.down = respawn > 0;
      v.name = info.name;
    }
    for (const [slot, v] of this.views) if (!seen.has(slot)) { this.group.remove(v.obj); this.views.delete(slot); }
  }

  _make(slot, role, x, y, yaw) {
    const obj = new THREE.Group();
    const body = critter(role);
    obj.add(body);
    const gun = weaponModel(role);
    gun.position.set(0.2, 0.5, 0.15);
    gun.rotation.y = Math.PI; // models point -z; critters face +z
    obj.add(gun);
    const bar = new THREE.Group();
    const bg = new THREE.Mesh(barGeo, barBg);
    const fg = new THREE.Mesh(barGeo, barFg);
    bg.scale.set(0.6, 0.07, 1);
    fg.scale.set(0.56, 0.045, 1);
    bg.renderOrder = 10; fg.renderOrder = 11;
    bar.add(bg, fg);
    bar.position.y = 1.15;
    obj.add(bar);
    toWorld(x, y, obj.position);
    this.group.add(obj);
    return { slot, role, obj, body, gun, bar, fg, x, y, yaw, fromX: x, fromY: y, toX: x, toY: y, fromYaw: yaw, toYaw: yaw, pitch: 0, t0: 0, hp: 100, maxHp: 100, down: false, phase: Math.random() * 6 };
  }

  /** Head position of a teammate (for name tags), or null. */
  headPos(slot) {
    const v = this.views.get(slot);
    return v ? v.obj.position.clone().setY(1.3) : null;
  }
  gunTip(slot) {
    const v = this.views.get(slot);
    return v ? v.obj.position.clone().setY(0.55) : null;
  }

  update(dt, now, moving) {
    for (const v of this.views.values()) {
      const k = Math.min(1, (now - v.t0) / 100);
      const nx = v.fromX + (v.toX - v.fromX) * k, ny = v.fromY + (v.toY - v.fromY) * k;
      const speed = Math.hypot(nx - v.x, ny - v.y) / Math.max(dt, 1e-3);
      v.x = nx; v.y = ny;
      let dy = v.toYaw - v.fromYaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      v.yaw = v.fromYaw + dy * k;
      toWorld(nx, ny, v.obj.position);
      v.obj.rotation.y = v.yaw;
      v.phase += dt * (speed > 0.3 ? 12 : 2);
      v.body.position.y = v.body.userData?.float ? 0.1 + Math.sin(v.phase * 0.3) * 0.05 : Math.abs(Math.sin(v.phase)) * (speed > 0.3 ? 0.06 : 0.01);
      v.body.rotation.z = v.down ? Math.PI / 2 : 0;
      v.body.position.x = v.down ? 0.3 : 0;
      v.gun.visible = !v.down;
      v.gun.rotation.x = -v.pitch * 0.7;
      v.bar.quaternion.copy(this.world.camera.quaternion).premultiply(v.obj.quaternion.clone().invert());
      const f = Math.max(0, v.hp / v.maxHp);
      v.fg.scale.x = Math.max(0.001, 0.56 * f);
      v.fg.position.x = -0.28 * (1 - f);
      v.bar.visible = !v.down && f < 0.999;
    }
    // first-person weapon: sway, walk bob, recoil
    if (this.fpGun) {
      this.bob += dt * (moving ? 10 : 2);
      const amp = moving ? 0.012 : 0.003;
      this.recoil = Math.max(0, this.recoil - dt * 7);
      this.fp.position.set(0.17 + Math.cos(this.bob * 0.5) * amp, -0.14 + Math.abs(Math.sin(this.bob * 0.5)) * amp * 0.6 - this.recoil * 0.005, -0.36 + this.recoil * 0.03);
      this.fp.rotation.x = this.recoil * 0.12;
      this.flash.intensity = Math.max(0, this.flash.intensity - dt * 40);
      this.flashMesh.material.opacity = Math.max(0, this.flashMesh.material.opacity - dt * 14);
    }
  }
}
