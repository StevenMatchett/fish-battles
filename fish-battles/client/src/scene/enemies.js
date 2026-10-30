// Enemies: pooled per-type models with animated named nodes, hurt flash, slowed tint,
// stunned stars, boss charge telegraph and instanced HP bars.
import * as THREE from 'three';
import { ENEMIES, ENEMY } from '@shared/constants.js';
import { EN_FACING_LEFT, EN_ATTACKING, EN_HURT, EN_STUNNED, EN_SLOWED, EN_CHARGING } from '@shared/protocol.js';
import { buildCreature } from '../models.js';
import { buildNet } from './net.js';
import { TEX } from './effects.js';

export const ENEMY_COLORS = {
  [ENEMY.PIRANHA]: '#e0252d', [ENEMY.ALGAE]: '#5fae3a', [ENEMY.CRAB]: '#e2502e', [ENEMY.JELLY]: '#f26fc2',
  [ENEMY.ANGLER]: '#d8ff3a', [ENEMY.GULPER]: '#9bbf3a', [ENEMY.SHARK_BOSS]: '#8d99a6', [ENEMY.OCTOPUS_BOSS]: '#8e44ad', [ENEMY.NET]: '#2fbf71',
};
// how the model is oriented: 'side' = faces ±X and flips, 'front' = faces camera
const FACING = { [ENEMY.CRAB]: 'front', [ENEMY.JELLY]: 'front', [ENEMY.OCTOPUS_BOSS]: 'front' };

const _m = new THREE.Matrix4();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _c = new THREE.Color();
const _v = new THREE.Vector3();
const WHITE = new THREE.Color(1, 1, 1);
const HURT = new THREE.Color(1, 0.25, 0.2);
const SLOW_TINT = new THREE.Color('#9fd0ff');
const CHARGE = new THREE.Color(1, 0.1, 0.05);

export class HpBars {
  constructor(parent, cap = 200) {
    const geo = new THREE.PlaneGeometry(1, 1);
    const mk = (color, order) => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, opacity: 0.92, fog: false }), cap);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.renderOrder = order;
      m.count = 0;
      parent.add(m);
      return m;
    };
    this.bg = mk('#14202c', 20);
    this.fill = mk('#ffffff', 21);
    for (let i = 0; i < cap; i++) this.fill.setColorAt(i, WHITE);
    this.cap = cap;
    this.n = 0;
  }

  begin() {
    this.n = 0;
  }

  push(x, y, w, hp, color) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    _m.makeScale(w + 0.14, 0.34, 1).setPosition(x, y, 3);
    this.bg.setMatrixAt(i, _m);
    const fw = Math.max(0.02, w * hp);
    _m.makeScale(fw, 0.2, 1).setPosition(x - w / 2 + fw / 2, y, 3.01);
    this.fill.setMatrixAt(i, _m);
    if (color) _c.set(color);
    else _c.setHSL(0.02 + 0.08 * hp, 0.9, 0.55);
    this.fill.setColorAt(i, _c);
  }

  end() {
    this.bg.count = this.fill.count = this.n;
    this.bg.instanceMatrix.needsUpdate = true;
    this.fill.instanceMatrix.needsUpdate = true;
    this.fill.instanceColor.needsUpdate = true;
  }
}

function arrowMesh() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.35);
  s.lineTo(1.2, -0.35);
  s.lineTo(1.2, -0.8);
  s.lineTo(2.2, 0);
  s.lineTo(1.2, 0.8);
  s.lineTo(1.2, 0.35);
  s.lineTo(0, 0.35);
  s.closePath();
  const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color: '#ff2a2a', transparent: true, opacity: 0.7, depthWrite: false, depthTest: false, fog: false }));
  m.renderOrder = 19;
  return m;
}

export class EnemyRenderer {
  /** @param {{effects:any, onDeath?:(rec)=>void, onAttack?:(rec)=>void}} opts */
  constructor(parent, opts) {
    this.opts = opts;
    this.group = new THREE.Group();
    parent.add(this.group);
    this.recs = new Map();
    this.pool = new Map(); // type -> [model]
    this.frame = 0;
    this.primed = false;
    this.hp = new HpBars(this.group);
    this.boss = null;
    const starTex = TEX.star();
    this.stars = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.7, 0.7), new THREE.MeshBasicMaterial({ map: starTex, transparent: true, depthWrite: false, depthTest: false, fog: false }), 120);
    this.stars.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = 22;
    this.stars.count = 0;
    this.group.add(this.stars);
  }

  reset() {
    for (const rec of this.recs.values()) this.release(rec);
    this.recs.clear();
    this.primed = false;
    this.boss = null;
  }

  acquire(type) {
    const list = this.pool.get(type);
    if (list && list.length) return list.pop();
    const def = ENEMIES[type] || ENEMIES[0];
    const model = type === ENEMY.NET ? buildNet() : buildCreature(def.key);
    model.type = type;
    return model;
  }

  release(rec) {
    if (!rec.model) return;
    this.group.remove(rec.model.root);
    for (const k of ['arrow', 'ring', 'ringFill']) {
      if (!rec[k]) continue;
      this.group.remove(rec[k]);
      rec[k].geometry.dispose();
      rec[k].material.dispose();
      rec[k] = null;
    }
    if (!this.pool.has(rec.type)) this.pool.set(rec.type, []);
    const list = this.pool.get(rec.type);
    if (list.length < 40) list.push(rec.model);
    rec.model = null;
  }

  update(list, dt, t) {
    this.frame++;
    this.boss = null;
    for (const e of list) {
      let rec = this.recs.get(e.id);
      if (rec && rec.type !== e.type) {
        this.release(rec);
        this.recs.delete(e.id);
        rec = null;
      }
      if (!rec) {
        const def = ENEMIES[e.type] || ENEMIES[0];
        rec = {
          id: e.id, type: e.type, def, x: e.x, y: e.y, vx: 0, vy: 0, hpPct: e.hpPct, flags: e.flags,
          yaw: e.flags & EN_FACING_LEFT ? Math.PI : 0, flash: 0, attack: 0, lastAtk: -1, ph: Math.random() * 6, seen: 0,
          z: def.boss ? 0.2 : 0.3 + ((e.id * 37) % 7) * 0.05, model: null, arrow: null, born: t,
        };
        rec.model = this.acquire(e.type);
        this.group.add(rec.model.root);
        this.recs.set(e.id, rec);
      }
      rec.seen = this.frame;
      rec.x = e.x;
      rec.y = e.y;
      rec.vx = e.vx || 0;
      rec.vy = e.vy || 0;
      rec.hpPct = e.hpPct;
      rec.flags = e.flags;
      rec.carry = e.carry ?? 255;
      if (rec.def.boss) this.boss = rec;
    }
    for (const [id, rec] of this.recs) {
      if (rec.seen !== this.frame) {
        if (this.primed && this.opts.onDeath) this.opts.onDeath(rec);
        this.release(rec);
        this.recs.delete(id);
      }
    }
    this.primed = true;
    this.hp.begin();
    this.starN = 0;
    for (const rec of this.recs.values()) this.animate(rec, dt, t);
    this.hp.end();
    this.stars.count = this.starN;
    this.stars.instanceMatrix.needsUpdate = true;
  }

  animateNet(rec, dt, t) {
    const m = rec.model;
    const carrying = rec.carry !== 255;
    if (rec.flags & EN_HURT) rec.flash = Math.max(rec.flash, 0.9);
    rec.flash = Math.max(0, rec.flash - dt * 5);
    const sway = Math.sin(t * 1.3 + rec.id) * 0.06 + (carrying ? Math.sin(t * 14) * 0.05 : 0);
    rec.renderX = rec.x;
    rec.renderY = rec.y;
    m.root.position.set(rec.x, rec.y, 0.6);
    m.inner.rotation.z = sway;
    const bulge = carrying ? 1.15 + Math.sin(t * 16) * 0.06 : 1;
    m.nodes.bag.scale.set(bulge, carrying ? 1.1 : 1, bulge);
    for (const mat of m.mats) {
      mat.emissive.setRGB(0, 0, 0);
      if (rec.flash > 0) mat.emissive.lerp(HURT, rec.flash * 0.8);
    }
    // green bar while it holds someone: that's how much is left to break to free them
    if (rec.hpPct < 100 || carrying) this.hp.push(rec.x - 3.4, rec.y - 0.6, 2.4, rec.hpPct / 100, carrying ? '#5dff9c' : null);
  }

  animate(rec, dt, t) {
    if (rec.type === ENEMY.NET) { this.animateNet(rec, dt, t); return; }
    const { model: m, def, flags } = rec;
    const facing = FACING[rec.type] || 'side';
    const left = (flags & EN_FACING_LEFT) !== 0;
    const scale = def.radius * 1.3;
    const speed = Math.hypot(rec.vx, rec.vy);
    const stunned = (flags & EN_STUNNED) !== 0;
    const charging = (flags & EN_CHARGING) !== 0;
    rec.ph += dt * (stunned ? 0.5 : 1);
    if (flags & EN_HURT) rec.flash = Math.max(rec.flash, 0.9);
    rec.flash = Math.max(0, rec.flash - dt * 5);
    if (flags & EN_ATTACKING && t - rec.lastAtk > 0.35) {
      rec.lastAtk = t;
      rec.attack = 1;
      if (this.opts.onAttack) this.opts.onAttack(rec);
    }
    rec.attack = Math.max(0, rec.attack - dt * 3.5);

    let yaw, pitch = 0, roll = 0, sx = 1, sy = 1;
    let px = rec.x, py = rec.y;
    if (facing === 'side') {
      const target = left ? Math.PI : 0;
      const step = dt * (def.boss ? 4 : 8);
      rec.yaw += Math.max(-step, Math.min(step, target - rec.yaw));
      yaw = rec.yaw;
      pitch = Math.max(-0.5, Math.min(0.5, Math.atan2(rec.vy, Math.abs(rec.vx) + 2) * 0.8));
      const dir = Math.cos(yaw) >= 0 ? 1 : -1;
      px += dir * Math.sin(Math.PI * rec.attack) * 0.35 * scale;
      py += Math.sin(t * 2 + rec.id) * 0.06 * scale;
      if (rec.type === ENEMY.ALGAE) {
        sx = 1 + Math.sin(t * 3 + rec.id) * 0.08;
        sy = 1 - Math.sin(t * 3 + rec.id) * 0.08;
      }
    } else if (rec.type === ENEMY.CRAB) {
      yaw = 0;
      roll = 0;
      pitch = Math.sin(t * 9 + rec.id) * Math.min(0.12, speed * 0.03);
      py += Math.abs(Math.sin(t * 9 + rec.id)) * Math.min(0.15, speed * 0.03) * scale;
    } else if (rec.type === ENEMY.JELLY) {
      yaw = -Math.PI / 2 + Math.sin(t * 0.7 + rec.id) * 0.3;
      const pulse = Math.sin(t * 3 + rec.id);
      sx = 1 + pulse * 0.08;
      sy = 1 - pulse * 0.1;
      py += pulse * 0.15;
    } else {
      // octopus: faces the camera, leans toward its movement
      yaw = -Math.PI / 2 + (left ? -0.35 : 0.35);
      pitch = Math.sin(t * 1.2) * 0.05;
      py += Math.sin(t * 1.6) * 0.3;
    }
    rec.renderX = px;
    rec.renderY = py;
    m.root.position.set(px, py, rec.z);
    _e.set(roll, yaw, pitch, 'YXZ');
    m.inner.quaternion.setFromEuler(_e);
    const punch = 1 + rec.flash * 0.08;
    m.inner.scale.set(scale * sx * punch, scale * sy * punch, scale * sx * punch);

    // animated nodes
    const n = m.nodes;
    if (n.tail) n.tail.rotation.y = n.tail.userData.baseRot.y + Math.sin(t * (stunned ? 2 : 8 + speed * 0.4) + rec.id) * 0.35;
    if (n.clawL || n.clawR) {
      const snap = Math.sin(Math.PI * rec.attack) * 0.8 + Math.sin(t * 4 + rec.id) * 0.06;
      if (n.clawL) n.clawL.rotation.z = n.clawL.userData.baseRot.z - snap;
      if (n.clawR) n.clawR.rotation.z = n.clawR.userData.baseRot.z + snap;
    }
    if (n.tentacles) {
      n.tentacles.rotation.z = n.tentacles.userData.baseRot.z + Math.sin(t * 2 + rec.id) * 0.15;
      n.tentacles.rotation.x = n.tentacles.userData.baseRot.x + Math.cos(t * 1.7 + rec.id) * 0.1;
      n.tentacles.scale.y = 1 + Math.sin(t * 3 + rec.id + 1.2) * 0.12;
    }
    for (let k = 0; k < n.tent.length; k++) {
      const tn = n.tent[k];
      const b = tn.userData.baseRot;
      const slam = Math.sin(Math.PI * rec.attack) * 0.5;
      tn.rotation.x = b.x + Math.sin(t * 2.2 + k * 0.8) * 0.25;
      tn.rotation.z = b.z + Math.cos(t * 1.8 + k * 1.1) * 0.25 - slam;
    }

    // materials: flash / slowed / charging / glow pulse
    const slowed = (flags & EN_SLOWED) !== 0;
    const chargePulse = charging ? 0.55 + 0.45 * Math.sin(t * 18) : 0;
    for (const mat of m.mats) {
      if (mat.color && mat.userData.baseColor) {
        mat.color.copy(mat.userData.baseColor);
        if (slowed) mat.color.lerp(SLOW_TINT, 0.45);
        if (stunned) mat.color.lerp(WHITE, 0.15);
      }
      if (mat.emissive && mat.userData.baseEmissive) {
        mat.emissive.copy(mat.userData.baseEmissive);
        if (chargePulse) mat.emissive.lerp(CHARGE, chargePulse * 0.55);
        if (rec.flash > 0) mat.emissive.lerp(HURT, rec.flash * (def.boss ? 0.35 : 0.8));
      }
    }
    for (const g of m.glowMats) g.emissiveIntensity = g.userData.baseEI * (0.75 + 0.35 * Math.sin(t * 4 + rec.id));

    // octopus slam telegraph: pulsing danger ring
    if (charging && rec.type === ENEMY.OCTOPUS_BOSS) {
      if (!rec.ring) {
        rec.ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 64), new THREE.MeshBasicMaterial({ color: '#ff2a2a', transparent: true, opacity: 0.6, depthWrite: false, depthTest: false, fog: false }));
        rec.ring.renderOrder = 19;
        rec.ringFill = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: '#ff2a2a', transparent: true, opacity: 0.12, depthWrite: false, depthTest: false, fog: false }));
        rec.ringFill.renderOrder = 18;
        this.group.add(rec.ring, rec.ringFill);
      }
      const r = def.slamRadius || 9;
      rec.ring.visible = rec.ringFill.visible = true;
      rec.ring.position.set(px, py, 3.1);
      rec.ringFill.position.set(px, py, 3.05);
      rec.ring.scale.setScalar(r);
      rec.ringFill.scale.setScalar(r * (0.3 + 0.7 * ((t * 1.6) % 1)));
      rec.ring.material.opacity = 0.4 + 0.4 * chargePulse;
    } else if (rec.ring) rec.ring.visible = rec.ringFill.visible = false;

    // charge telegraph arrow
    if (charging && rec.type !== ENEMY.OCTOPUS_BOSS) {
      if (!rec.arrow) {
        rec.arrow = arrowMesh();
        this.group.add(rec.arrow);
      }
      const dir = facing === 'side' ? (Math.cos(rec.yaw) >= 0 ? 1 : -1) : left ? -1 : 1;
      const a = rec.arrow;
      a.visible = true;
      const len = def.radius * 0.75;
      a.position.set(px + dir * (def.radius * 1.4), py, 3.2);
      a.rotation.z = dir > 0 ? 0 : Math.PI;
      a.scale.set(len * (0.9 + 0.15 * Math.sin(t * 14)), def.radius * 0.45, 1);
      a.material.opacity = 0.45 + 0.35 * chargePulse;
    } else if (rec.arrow) rec.arrow.visible = false;

    // stunned stars
    if (stunned) {
      for (let i = 0; i < 3 && this.starN < 120; i++) {
        const a = t * 4 + (i / 3) * Math.PI * 2;
        _v.set(px + Math.cos(a) * def.radius * 0.8, py + def.radius * 1.15 + Math.sin(a) * 0.25, 3.5);
        _m.makeRotationZ(t * 3 + i).scale(_v.clone().set(1, 1, 1).multiplyScalar(Math.max(0.6, def.radius * 0.45))).setPosition(_v);
        this.stars.setMatrixAt(this.starN++, _m);
      }
    }

    // hp bar (bosses use the big HUD bar)
    if (rec.hpPct < 100 && !def.boss) {
      const w = Math.max(1.4, def.radius * 1.9);
      this.hp.push(rec.x, rec.y + def.radius * 1.2 + 0.6, w, rec.hpPct / 100);
    }
  }
}
