// The egg clutch: a twig nest in front of the castle with EGGS.positions.length glowing
// eggs. Eggs crack as they lose HP, wobble when hit, glow red while an enemy hunts them,
// shatter when destroyed, and hatch into baby fish on victory.
import * as THREE from 'three';
import { EGGS, COLORS } from '@shared/constants.js';
import { EGG_ALIVE, EGG_HURT, EGG_TARGETED } from '@shared/protocol.js';
import { buildFish } from '../models.js';

const Z = -1.2; // just behind the gameplay plane: fish and raiders draw in front of the eggs
const LIFT = 0.45; // eggs sit on top of the nest, not in it
const ALARM_HOLD = 3; // seconds an egg stays "under attack" after the last threat (raiders retarget constantly)
const _c = new THREE.Color();
const RED = new THREE.Color('#ff3b3b');

function crackTexture(stage) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(70,35,10,0.95)';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  let seed = 7 + stage * 13;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const cracks = [0, 3, 6, 10][stage];
  for (let i = 0; i < cracks; i++) {
    let x = 30 + rnd() * 196, y = 30 + rnd() * 60;
    g.lineWidth = 2.5 + rnd() * 2.5;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 5; k++) {
      x += (rnd() - 0.5) * 40;
      y += (rnd() - 0.3) * 22;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildNest() {
  const g = new THREE.Group();
  const twig = new THREE.MeshStandardMaterial({ color: '#8a5a2b', roughness: 0.95 });
  const dark = new THREE.MeshStandardMaterial({ color: '#5e3b1a', roughness: 1 });
  const span = EGGS.positions[EGGS.positions.length - 1].x - EGGS.positions[0].x + 4;
  const bed = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), dark);
  bed.scale.set(span / 2, 0.5, 1.5);
  bed.rotation.x = Math.PI; // bowl
  bed.position.y = 0.45;
  g.add(bed);
  for (let i = 0; i < 46; i++) {
    const len = 2 + Math.random() * 3;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, len, 5), Math.random() < 0.5 ? twig : dark);
    const a = (i / 46) * Math.PI * 2;
    m.position.set(Math.cos(a) * (span / 2) * (0.85 + Math.random() * 0.2), 0.15 + Math.random() * 0.35, Math.sin(a) * 1.5);
    m.rotation.set(Math.random() * 0.5, a + Math.PI / 2 + (Math.random() - 0.5) * 0.6, Math.PI / 2 + (Math.random() - 0.5) * 0.5);
    g.add(m);
  }
  return g;
}

export class EggRenderer {
  /** @param {{effects:any, onEggHurt?:(i, egg)=>void, onEggLost?:(i, egg)=>void}} opts */
  constructor(parent, opts) {
    this.opts = opts;
    this.group = new THREE.Group();
    this.group.visible = false;
    parent.add(this.group);
    this.nest = buildNest();
    this.nest.position.set(0, 0, Z - 0.3);
    this.group.add(this.nest);
    this.cracks = [null, crackTexture(1), crackTexture(2), crackTexture(3)];
    const shellGeo = new THREE.SphereGeometry(EGGS.radius, 24, 16);
    const halfGeo = new THREE.SphereGeometry(EGGS.radius, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    this.eggs = EGGS.positions.map((p, i) => {
      const root = new THREE.Group();
      root.position.set(p.x, p.y + LIFT, Z);
      const shellMat = new THREE.MeshStandardMaterial({
        color: '#ffe2b8', emissive: new THREE.Color('#ff9a3c'), emissiveIntensity: 0.25,
        roughness: 0.35, transparent: true, opacity: 0.82,
      });
      const shell = new THREE.Mesh(shellGeo, shellMat);
      shell.scale.set(0.9, 1.15, 0.9);
      shell.renderOrder = 2;
      const crackMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
      const crack = new THREE.Mesh(shellGeo, crackMat);
      crack.scale.set(0.92, 1.17, 0.92);
      crack.renderOrder = 3;
      // a little fish curled up inside
      const baby = buildFish('guppy', COLORS[i % COLORS.length], false);
      baby.root.scale.setScalar(0.45);
      baby.root.position.set(0, -0.05, 0);
      const glow = new THREE.Mesh(new THREE.CircleGeometry(1.9, 32), new THREE.MeshBasicMaterial({ color: '#ff3b3b', transparent: true, opacity: 0, depthWrite: false, fog: false }));
      glow.position.set(0, 0, -0.9);
      const halves = [new THREE.Mesh(halfGeo, shellMat), new THREE.Mesh(halfGeo, shellMat)];
      halves[0].position.set(-0.55, -0.6, 0);
      halves[0].rotation.z = 0.5;
      halves[1].position.set(0.6, -0.65, 0.1);
      halves[1].rotation.z = -0.6;
      for (const h of halves) { h.visible = false; root.add(h); }
      const bar = new THREE.Group();
      const barBg = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.3), new THREE.MeshBasicMaterial({ color: '#14202c', transparent: true, opacity: 0.85, depthTest: false, fog: false }));
      const barFill = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.18), new THREE.MeshBasicMaterial({ color: '#ffd23f', depthTest: false, fog: false }));
      barFill.position.z = 0.01;
      barBg.renderOrder = barFill.renderOrder = 20;
      bar.add(barBg, barFill);
      bar.position.set(0, 1.75, 0.5);
      bar.visible = false;
      root.add(glow, baby.root, shell, crack, bar);
      this.group.add(root);
      return {
        i, root, shell, shellMat, crack, crackMat, baby, glow, halves, bar, barFill,
        hp: 100, alive: true, flash: 0, wob: Math.random() * 6, stage: 0, hatch: -1, babyVel: null,
      };
    });
    this.primed = false;
    this.hatching = false;
  }

  reset() {
    this.primed = false;
    this.hatching = false;
    this.group.visible = false;
    for (const e of this.eggs) {
      e.alive = true;
      e.hp = 100;
      e.flash = 0;
      e.hatch = -1;
      e.stage = 0;
      e.shell.visible = e.crack.visible = true;
      e.baby.root.visible = true;
      e.baby.root.position.set(0, -0.05, 0);
      e.baby.root.scale.setScalar(0.45);
      e.baby.root.rotation.set(0, 0, 0);
      for (const h of e.halves) h.visible = false;
    }
  }

  /** Every surviving egg hatches: shells split and the babies swim up. */
  hatch() {
    if (this.hatching) return;
    this.hatching = true;
    this.eggs.forEach((e, k) => { if (e.alive) e.hatch = -0.35 * k; });
  }

  /** @param {{hpPct:number, flags:number}[]} list snapshot eggs (may be empty in old snapshots) */
  update(list, dt, t, visible) {
    this.group.visible = visible && list.length > 0;
    if (!this.group.visible) return;
    for (const e of this.eggs) {
      const s = list[e.i];
      if (!s) continue;
      const alive = (s.flags & EGG_ALIVE) !== 0;
      if (s.flags & EGG_HURT && alive) {
        e.flash = 1;
        if (this.primed && this.opts.onEggHurt) this.opts.onEggHurt(e.i, e);
      }
      if (e.alive && !alive && this.primed) {
        this.opts.effects?.particles?.burst(e.root.position.x, e.root.position.y, 22, { color: '#ffe2b8', speed: 7, size: 0.6, life: 0.8 });
        this.opts.effects?.addRing?.(e.root.position.x, e.root.position.y, '#ff9a3c', 3, 0.5, 0.15);
        if (this.opts.onEggLost) this.opts.onEggLost(e.i, e);
      }
      e.alive = alive;
      e.hp = s.hpPct;
      e.targeted = alive && (s.flags & EGG_TARGETED) !== 0;
      if (e.targeted || (alive && s.flags & EGG_HURT)) e.alarmUntil = t + ALARM_HOLD;
      e.underAttack = alive && t < (e.alarmUntil || 0);
    }
    this.primed = true;
    for (const e of this.eggs) this.animate(e, dt, t);
  }

  animate(e, dt, t) {
    e.flash = Math.max(0, e.flash - dt * 4);
    if (e.hatch >= 0 || (this.hatching && e.hatch > -2)) {
      e.hatch += dt;
      if (e.hatch < 0) return;
      // split the shell, baby wiggles free and swims upward
      e.shell.visible = e.crack.visible = false;
      for (const h of e.halves) h.visible = true;
      const b = e.baby.root;
      const k = Math.min(1, e.hatch / 0.6);
      b.scale.setScalar(0.45 + 0.35 * k);
      b.position.y = -0.05 + e.hatch * 3.2;
      b.position.x = Math.sin(e.hatch * 5 + e.i) * 0.8;
      b.rotation.z = 0.9 + Math.sin(e.hatch * 12) * 0.2;
      if (e.baby.tail) e.baby.tail.rotation.y = Math.sin(e.hatch * 30) * 0.5;
      e.glow.material.opacity = 0;
      e.bar.visible = false;
      return;
    }
    if (!e.alive) {
      e.shell.visible = e.crack.visible = e.baby.root.visible = false;
      for (const h of e.halves) h.visible = true;
      e.glow.material.opacity = 0;
      e.bar.visible = false;
      return;
    }
    e.shell.visible = e.crack.visible = e.baby.root.visible = true;
    for (const h of e.halves) h.visible = false;
    const stage = e.hp >= 75 ? 0 : e.hp >= 45 ? 1 : e.hp >= 20 ? 2 : 3;
    if (stage !== e.stage) {
      e.stage = stage;
      e.crackMat.map = this.cracks[stage];
      e.crackMat.opacity = stage ? 1 : 0;
      e.crackMat.needsUpdate = true;
    }
    e.wob += dt * (1 + e.flash * 18);
    const wobble = Math.sin(e.wob * 2) * (0.04 + e.flash * 0.25);
    e.root.rotation.z = wobble;
    e.root.position.y = EGGS.positions[e.i].y + LIFT + Math.abs(Math.sin(e.wob)) * 0.05;
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + e.i);
    e.shellMat.emissiveIntensity = 0.2 + pulse * 0.2 + e.flash * 0.6;
    e.shellMat.emissive.set('#ff9a3c');
    if (e.flash > 0) e.shellMat.emissive.lerp(RED, e.flash);
    if (e.baby.tail) e.baby.tail.rotation.y = Math.sin(t * 3 + e.i) * 0.3;
    e.glow.material.opacity = e.underAttack ? 0.18 + 0.22 * (0.5 + 0.5 * Math.sin(t * 10)) : 0;
    e.bar.visible = e.hp < 99.5;
    if (e.bar.visible) {
      const f = Math.max(0.02, e.hp / 100);
      e.barFill.scale.x = f;
      e.barFill.position.x = -0.85 * (1 - f);
      e.barFill.material.color.copy(_c.setHSL(0.02 + 0.13 * f, 0.95, 0.55));
    }
  }
}
