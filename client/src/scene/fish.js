// Fish rendering. Army units are drawn with InstancedMesh batches per (type, color);
// leaders and the shark are individual meshes (hats, flashing, name tags).
import * as THREE from 'three';
import { FISH_TYPE, NEUTRAL, TANK } from '@shared/constants.js';
import { FLAG_ATTACKING, FLAG_DASHING, FLAG_FACING_LEFT, FLAG_HURT, FLAG_INVULNERABLE } from '@shared/protocol.js';
import { buildFish, getFishTemplate, partMaterial, TYPE_TO_KEY } from '../models.js';
import { makeHat } from './hats.js';

const SCALE_K = { 0: 1.3, 1: 1.45, 2: 1.15, 3: 1.45, 4: 1.55, 5: 1.25 };
const SHARK_COLOR = '#8d99a6';
const LEFT_YAW = -Math.PI;

const _fm = new THREE.Matrix4();
const _tm = new THREE.Matrix4();
const _rot = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _col = new THREE.Color();
const WHITE = new THREE.Color(1, 1, 1);
const FLASH = new THREE.Color(3.2, 1.4, 1.4);

class Batch {
  constructor(scene, template, colorHex) {
    this.scene = scene;
    this.template = template;
    this.colorHex = colorHex;
    this.capacity = 0;
    this.count = 0;
    this.meshes = [];
    this.grow(24);
  }

  grow(n) {
    const old = this.meshes;
    this.meshes = this.template.parts.map((part, i) => {
      const m = new THREE.InstancedMesh(part.geometry, partMaterial(part, this.colorHex), n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let k = 0; k < n; k++) m.setColorAt(k, WHITE);
      m.instanceColor.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.userData.tail = part.tail;
      m.count = 0;
      if (old[i]) {
        m.instanceMatrix.array.set(old[i].instanceMatrix.array.subarray(0, Math.min(old[i].instanceMatrix.array.length, m.instanceMatrix.array.length)));
        m.instanceColor.array.set(old[i].instanceColor.array.subarray(0, Math.min(old[i].instanceColor.array.length, m.instanceColor.array.length)));
        this.scene.remove(old[i]);
        old[i].dispose();
      }
      this.scene.add(m);
      return m;
    });
    this.capacity = n;
  }

  begin() {
    this.count = 0;
  }

  push(fishM, tailM, color) {
    if (this.count >= this.capacity) this.grow(this.capacity * 2);
    const i = this.count++;
    for (const m of this.meshes) {
      m.setMatrixAt(i, m.userData.tail ? tailM : fishM);
      m.setColorAt(i, color);
    }
  }

  end() {
    for (const m of this.meshes) {
      m.count = this.count;
      m.visible = this.count > 0;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    for (const m of this.meshes) {
      this.scene.remove(m);
      m.dispose();
    }
  }
}

class HpBars {
  constructor(scene, cap = 320) {
    const geo = new THREE.PlaneGeometry(1, 1);
    const mk = (color, order) => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, opacity: 0.92, fog: false }), cap);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.renderOrder = order;
      m.count = 0;
      scene.add(m);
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

  push(x, y, w, hp) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    _fm.makeScale(w + 0.12, 0.3, 1).setPosition(x, y, 3);
    this.bg.setMatrixAt(i, _fm);
    const fw = Math.max(0.02, w * hp);
    _fm.makeScale(fw, 0.18, 1).setPosition(x - w / 2 + fw / 2, y, 3.01);
    this.fill.setMatrixAt(i, _fm);
    _col.setHSL(0.33 * hp, 0.85, 0.55);
    this.fill.setColorAt(i, _col);
  }

  end() {
    this.bg.count = this.fill.count = this.n;
    this.bg.instanceMatrix.needsUpdate = true;
    this.fill.instanceMatrix.needsUpdate = true;
    this.fill.instanceColor.needsUpdate = true;
  }
}

export class FishRenderer {
  /**
   * @param {THREE.Scene} scene
   * @param {{ colorOf:(slot:number)=>string, hatOf:(slot:number)=>string,
   *   onDeath?:(rec)=>void, onSpawn?:(rec)=>void, onTrail?:(rec)=>void, onAttack?:(rec)=>void }} opts
   */
  constructor(scene, opts) {
    this.scene = scene;
    this.opts = opts;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.recs = new Map();
    this.batches = new Map();
    this.leaders = new Map(); // slot -> rec
    this.shark = null;
    this.frame = 0;
    this.primed = false;
    this.hp = new HpBars(this.group);
    // warm templates
    for (const k of TYPE_TO_KEY) getFishTemplate(k);
  }

  reset() {
    for (const rec of this.recs.values()) this.removeRec(rec, false);
    this.recs.clear();
    this.leaders.clear();
    this.primed = false;
  }

  batchFor(type, colorHex) {
    const key = type + '|' + colorHex;
    let b = this.batches.get(key);
    if (!b) {
      b = new Batch(this.group, getFishTemplate(TYPE_TO_KEY[type] || 'guppy'), colorHex);
      this.batches.set(key, b);
    }
    return b;
  }

  makeSingle(rec) {
    const isShark = rec.type === FISH_TYPE.SHARK;
    const color = isShark ? SHARK_COLOR : this.opts.colorOf(rec.owner);
    const hatName = isShark ? 'none' : this.opts.hatOf(rec.owner);
    const f = buildFish(TYPE_TO_KEY[rec.type] || 'goldfish', color, true);
    const hat = makeHat(hatName);
    if (hat) {
      hat.scale.setScalar(0.85);
      hat.rotation.z = 0.22;
      f.hatAnchor.add(hat);
    }
    this.group.add(f.root);
    rec.single = { ...f, hat, color, hatName };
  }

  removeRec(rec, effects = true) {
    if (rec.single) {
      this.group.remove(rec.single.root);
      for (const m of rec.single.mats) m.dispose();
      rec.single = null;
    }
    if (rec.type === FISH_TYPE.LEADER && this.leaders.get(rec.owner) === rec) this.leaders.delete(rec.owner);
    if (rec.type === FISH_TYPE.SHARK) this.shark = null;
    if (effects && this.opts.onDeath) {
      const offEdge = rec.type === FISH_TYPE.SHARK && Math.abs(rec.x) > TANK.W / 2 - 6;
      if (!offEdge) this.opts.onDeath(rec);
    }
  }

  /**
   * @param {Array} list interpolated fish {id, ownerIdx, type, x, y, hpPct, flags, radius, vx, vy}
   */
  update(list, dt, t) {
    this.frame++;
    const frame = this.frame;
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      let rec = this.recs.get(f.id);
      if (rec && (rec.type !== f.type || rec.owner !== f.ownerIdx)) {
        this.removeRec(rec, false);
        this.recs.delete(f.id);
        rec = null;
      }
      if (!rec) {
        const left = (f.flags & FLAG_FACING_LEFT) !== 0;
        rec = {
          id: f.id,
          type: f.type,
          owner: f.ownerIdx,
          x: f.x,
          y: f.y,
          vx: 0,
          vy: 0,
          radius: f.radius,
          hpPct: f.hpPct,
          flags: f.flags,
          yaw: left ? LEFT_YAW : 0,
          pitch: 0,
          wag: Math.random() * 6,
          lunge: 0,
          lastLunge: -1,
          flash: 0,
          seen: frame,
          single: null,
          visible: true,
          born: t,
          z: f.type === FISH_TYPE.LEADER ? 0.8 + (f.ownerIdx % 12) * 0.03 : f.type === FISH_TYPE.SHARK ? 1.2 : (((f.id * 37) % 11) - 5) * 0.09,
        };
        this.recs.set(f.id, rec);
        if (f.type === FISH_TYPE.LEADER || f.type === FISH_TYPE.SHARK) this.makeSingle(rec);
        if (this.primed && this.opts.onSpawn) this.opts.onSpawn(rec);
      }
      rec.seen = frame;
      rec.x = f.x;
      rec.y = f.y;
      rec.vx = f.vx || 0;
      rec.vy = f.vy || 0;
      rec.radius = f.radius;
      rec.hpPct = f.hpPct;
      rec.flags = f.flags;
      if (f.type === FISH_TYPE.LEADER) this.leaders.set(f.ownerIdx, rec);
      if (f.type === FISH_TYPE.SHARK) this.shark = rec;
    }
    for (const [id, rec] of this.recs) {
      if (rec.seen !== frame) {
        this.removeRec(rec, this.primed);
        this.recs.delete(id);
      }
    }
    this.primed = true;

    for (const b of this.batches.values()) b.begin();
    this.hp.begin();
    for (const rec of this.recs.values()) this.animate(rec, dt, t);
    for (const b of this.batches.values()) b.end();
    this.hp.end();
  }

  animate(rec, dt, t) {
    const flags = rec.flags;
    const left = (flags & FLAG_FACING_LEFT) !== 0;
    const targetYaw = left ? LEFT_YAW : 0;
    const dy = targetYaw - rec.yaw;
    const step = dt * 9;
    rec.yaw += Math.max(-step, Math.min(step, dy));
    const speed = Math.hypot(rec.vx, rec.vy);
    const pitchT = Math.max(-0.55, Math.min(0.55, Math.atan2(rec.vy, Math.abs(rec.vx) + 2) * 0.9));
    rec.pitch += (pitchT - rec.pitch) * Math.min(1, dt * 6);
    rec.wag += dt * (5 + speed * 0.75);
    const wagAmp = 0.28 + Math.min(0.32, speed * 0.02);
    const wag = Math.sin(rec.wag) * wagAmp;

    if (flags & FLAG_HURT) rec.flash = Math.max(rec.flash, 0.85);
    rec.flash = Math.max(0, rec.flash - dt * 5);

    if (flags & FLAG_ATTACKING && t - rec.lastLunge > 0.35) {
      rec.lastLunge = t;
      rec.lunge = 1;
      if (this.opts.onAttack) this.opts.onAttack(rec);
    }
    rec.lunge = Math.max(0, rec.lunge - dt * 4);
    if (flags & FLAG_DASHING && this.opts.onTrail) this.opts.onTrail(rec);

    const scale = rec.radius * (SCALE_K[rec.type] || 1.3);
    const lungeOff = Math.sin(Math.PI * (1 - rec.lunge)) * (rec.lunge > 0 ? 1 : 0) * 0.45 * scale;
    const dir = Math.cos(rec.yaw) >= 0 ? 1 : -1;
    const bob = Math.sin(t * 2.2 + rec.id * 1.7) * 0.07 * scale;
    const px = rec.x + dir * lungeOff;
    const py = rec.y + bob;
    rec.renderX = px;
    rec.renderY = py;

    const blink = flags & FLAG_INVULNERABLE ? Math.floor(t * 10) % 2 === 0 : false;
    rec.visible = !blink;
    // puffers puff when hurt
    const puff = rec.type === FISH_TYPE.PUFFER ? 1 + rec.flash * 0.25 : 1;

    if (rec.single) {
      const s = rec.single;
      const wantColor = rec.type === FISH_TYPE.SHARK ? SHARK_COLOR : this.opts.colorOf(rec.owner);
      const wantHat = rec.type === FISH_TYPE.SHARK ? 'none' : this.opts.hatOf(rec.owner);
      if (wantColor !== s.color || wantHat !== s.hatName) {
        this.group.remove(s.root);
        for (const m of s.mats) m.dispose();
        this.makeSingle(rec);
      }
      const ss = rec.single;
      ss.root.visible = rec.visible;
      ss.root.position.set(px, py, rec.z);
      ss.inner.rotation.set(0, 0, 0);
      _e.set(0, rec.yaw, rec.pitch, 'YXZ');
      ss.inner.quaternion.setFromEuler(_e);
      ss.inner.scale.setScalar(scale * puff);
      ss.tail.rotation.y = wag;
      for (const m of ss.mats) {
        if (!m.emissive) continue;
        if (!m.userData.baseEmissive) m.userData.baseEmissive = m.emissive.clone();
        m.emissive.copy(m.userData.baseEmissive).lerp(_col.setRGB(1, 0.35, 0.35), rec.flash);
      }
      if (ss.hat && ss.hat.userData.propeller) ss.hat.userData.propeller.rotation.y += dt * (14 + speed);
    } else {
      if (!rec.visible) return;
      const b = this.batchFor(rec.type, this.opts.colorOf(rec.owner));
      _e.set(0, rec.yaw, rec.pitch, 'YXZ');
      _q.setFromEuler(_e);
      _p.set(px, py, rec.z);
      _s.setScalar(scale * puff);
      _fm.compose(_p, _q, _s);
      _tm.multiplyMatrices(_fm, b.template.tailBase).multiply(_rot.makeRotationY(wag));
      b.push(_fm, _tm, rec.flash > 0 ? _col.copy(WHITE).lerp(FLASH, rec.flash) : WHITE);
      if (rec.hpPct < 100) {
        const w = Math.max(1.1, rec.radius * 2.2);
        this.hp.push(rec.x, rec.y + rec.radius * 1.25 + 0.55, w, rec.hpPct / 100);
      }
    }
  }
}
