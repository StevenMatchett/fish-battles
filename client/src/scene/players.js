// Player fish: one tinted model per slot (class model + hat). Handles facing, tail wag,
// hurt flash, invulnerability blink, downed (belly-up), cleaning, dashing and ability looks.
import * as THREE from 'three';
import { CLASSES, CLASS } from '@shared/constants.js';
import {
  FISH_FACING_LEFT, FISH_DASHING, FISH_ATTACKING, FISH_INVULNERABLE, FISH_HURT, FISH_DOWNED, FISH_CLEANING, FISH_ABILITY,
  FISH2_CAUGHT,
} from '@shared/protocol.js';
import { buildFish, CLASS_KEYS } from '../models.js';
import { makeHat } from './hats.js';

const LEFT_YAW = -Math.PI;
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _c = new THREE.Color();
const HURT = new THREE.Color(1, 0.3, 0.3);
const GLOW = { [CLASS.EEL]: new THREE.Color(1, 0.95, 0.3), [CLASS.PLECO]: new THREE.Color(0.4, 1, 0.6), [CLASS.GOLDFISH]: new THREE.Color(0.5, 0.9, 1), [CLASS.SWORDFISH]: new THREE.Color(0.6, 0.85, 1), [CLASS.PUFFER]: new THREE.Color(1, 0.85, 0.4) };

export class PlayerRenderer {
  /**
   * @param {THREE.Object3D} parent
   * @param {{colorOf:(slot)=>string, hatOf:(slot)=>string, effects:any,
   *   onSpawn?, onDowned?, onRevived?, onAttack?, onHurt?}} opts
   */
  constructor(parent, opts) {
    this.opts = opts;
    this.group = new THREE.Group();
    parent.add(this.group);
    this.recs = new Map(); // slot -> rec
    this.frame = 0;
    this.primed = false;
  }

  reset() {
    for (const rec of this.recs.values()) this.dispose(rec);
    this.recs.clear();
    this.primed = false;
  }

  dispose(rec) {
    if (!rec.model) return;
    this.group.remove(rec.model.root);
    for (const m of rec.model.mats) m.dispose();
    rec.model = null;
  }

  build(rec) {
    this.dispose(rec);
    const color = this.opts.colorOf(rec.slot);
    const hatName = this.opts.hatOf(rec.slot);
    const f = buildFish(CLASS_KEYS[rec.cls] || 'goldfish', color, true);
    const hat = makeHat(hatName);
    if (hat) {
      hat.scale.setScalar(0.85);
      hat.rotation.z = 0.22;
      f.hatAnchor.add(hat);
    }
    for (const m of f.mats) if (m.emissive) m.userData.baseEmissive = m.emissive.clone();
    this.group.add(f.root);
    rec.model = { ...f, hat, color, hatName, cls: rec.cls };
  }

  /** @param {Array} list interpolated fish */
  update(list, dt, t) {
    this.frame++;
    for (const f of list) {
      let rec = this.recs.get(f.slot);
      if (!rec) {
        rec = {
          slot: f.slot, cls: f.cls, x: f.x, y: f.y, vx: 0, vy: 0, flags: f.flags, hpPct: f.hpPct, o2Pct: f.o2Pct, revivePct: 0,
          yaw: f.flags & FISH_FACING_LEFT ? LEFT_YAW : 0, pitch: 0, roll: 0, wag: Math.random() * 6, lunge: 0, lastLunge: -1,
          flash: 0, puff: 1, glow: 0, model: null, seen: 0, downed: false, visible: true, z: 0.8 + (f.slot % 12) * 0.03,
        };
        this.recs.set(f.slot, rec);
        if (this.primed && this.opts.onSpawn) this.opts.onSpawn(rec);
      }
      rec.seen = this.frame;
      rec.cls = f.cls;
      rec.x = f.x;
      rec.y = f.y;
      rec.vx = f.vx || 0;
      rec.vy = f.vy || 0;
      rec.hpPct = f.hpPct;
      rec.o2Pct = f.o2Pct;
      rec.flags = f.flags;
      rec.revivePct = f.revivePct;
      rec.caught = ((f.flags2 || 0) & FISH2_CAUGHT) !== 0;
      const downed = (f.flags & FISH_DOWNED) !== 0;
      if (downed !== rec.downed) {
        if (this.primed) {
          if (downed && this.opts.onDowned) this.opts.onDowned(rec);
          if (!downed && this.opts.onRevived) this.opts.onRevived(rec);
        }
        rec.downed = downed;
      }
      rec.radius = (CLASSES[f.cls] || CLASSES[0]).radius;
    }
    for (const [slot, rec] of this.recs) {
      if (rec.seen !== this.frame) {
        this.dispose(rec);
        this.recs.delete(slot);
      }
    }
    this.primed = true;
    for (const rec of this.recs.values()) this.animate(rec, dt, t);
  }

  animate(rec, dt, t) {
    const flags = rec.flags;
    const color = this.opts.colorOf(rec.slot);
    const hat = this.opts.hatOf(rec.slot);
    if (!rec.model || rec.model.cls !== rec.cls || rec.model.color !== color || rec.model.hatName !== hat) this.build(rec);
    const m = rec.model;
    const fx = this.opts.effects;
    const left = (flags & FISH_FACING_LEFT) !== 0;
    const step = dt * 9;
    rec.yaw += Math.max(-step, Math.min(step, (left ? LEFT_YAW : 0) - rec.yaw));
    const speed = Math.hypot(rec.vx, rec.vy);
    const downed = rec.downed;
    const pitchT = downed ? 0 : Math.max(-0.55, Math.min(0.55, Math.atan2(rec.vy, Math.abs(rec.vx) + 2) * 0.9));
    rec.pitch += (pitchT - rec.pitch) * Math.min(1, dt * 6);
    rec.roll += ((downed ? Math.PI : 0) - rec.roll) * Math.min(1, dt * 5);
    rec.wag += dt * (downed ? 1.5 : rec.caught ? 26 : 5 + speed * 0.75);
    const wag = Math.sin(rec.wag) * (downed ? 0.1 : rec.caught ? 0.6 : 0.28 + Math.min(0.32, speed * 0.02));
    if (rec.caught) { // thrashing in the net
      rec.roll = Math.sin(t * 17 + rec.slot) * 0.45;
      rec.pitch = 0.5 + Math.sin(t * 11) * 0.25;
    }

    if (flags & FISH_HURT) {
      if (rec.flash < 0.3 && this.opts.onHurt) this.opts.onHurt(rec);
      rec.flash = Math.max(rec.flash, 0.9);
    }
    rec.flash = Math.max(0, rec.flash - dt * 5);
    if (flags & FISH_ATTACKING && t - rec.lastLunge > 0.3 && !downed) {
      rec.lastLunge = t;
      rec.lunge = 1;
      if (this.opts.onAttack) this.opts.onAttack(rec);
    }
    rec.lunge = Math.max(0, rec.lunge - dt * 4);

    const ability = (flags & FISH_ABILITY) !== 0 && !downed;
    const puffT = ability && rec.cls === CLASS.PUFFER ? 1.45 : 1;
    rec.puff += (puffT - rec.puff) * Math.min(1, dt * 10);
    rec.glow += ((ability ? 1 : 0) - rec.glow) * Math.min(1, dt * 8);

    const scale = rec.radius * 1.3;
    const dir = Math.cos(rec.yaw) >= 0 ? 1 : -1;
    const lungeOff = rec.lunge > 0 ? Math.sin(Math.PI * (1 - rec.lunge)) * 0.45 * scale : 0;
    const bob = downed ? Math.sin(t * 1.3 + rec.slot) * 0.15 : Math.sin(t * 2.2 + rec.slot * 1.7) * 0.07 * scale;
    rec.renderX = rec.x + dir * lungeOff;
    rec.renderY = rec.y + bob;
    const blink = flags & FISH_INVULNERABLE ? Math.floor(t * 10) % 2 === 0 : false;
    rec.visible = !blink;

    m.root.visible = !blink;
    m.root.position.set(rec.renderX, rec.renderY, rec.z);
    _e.set(rec.roll, rec.yaw, rec.pitch, 'YXZ');
    m.inner.quaternion.setFromEuler(_e);
    m.inner.scale.setScalar(scale * rec.puff * (1 + rec.flash * 0.06));
    m.tail.rotation.y = wag;
    const glowC = GLOW[rec.cls] || GLOW[0];
    const flick = rec.cls === CLASS.EEL ? 0.6 + 0.4 * Math.sin(t * 40) : 1;
    for (const mat of m.mats) {
      if (!mat.emissive) continue;
      const base = mat.userData.baseEmissive;
      mat.emissive.copy(base);
      if (rec.glow > 0.01) mat.emissive.lerp(_c.copy(glowC).multiplyScalar(0.6), rec.glow * flick);
      if (rec.flash > 0) mat.emissive.lerp(HURT, rec.flash);
      if (downed) mat.emissive.lerp(_c.setRGB(0.12, 0.12, 0.16), 0.5);
    }
    if (m.hat && m.hat.userData.propeller) m.hat.userData.propeller.rotation.y += dt * (14 + speed);

    if (fx && !downed) {
      if (flags & FISH_DASHING || (ability && rec.cls === CLASS.SWORDFISH)) fx.trail(rec.renderX, rec.renderY, dir);
      if (flags & FISH_CLEANING && Math.random() < dt * 14) fx.scrub(rec.renderX + dir * rec.radius * 0.8, rec.renderY - rec.radius * 0.3);
    }
  }
}
