// Projectiles (bubbles, ghost bubbles, cannon balls, hostile orbs, ink blobs) and food
// pickups, all drawn with one InstancedMesh per kind.
import * as THREE from 'three';
import { PROJ, PICKUP } from '@shared/constants.js';
import { bubbleTexture, TEX } from './effects.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

function ghostTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(32, 30, 4, 32, 30, 31);
  rg.addColorStop(0, 'rgba(190,255,220,0.55)');
  rg.addColorStop(1, 'rgba(120,255,180,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(235,255,245,0.95)';
  g.beginPath();
  g.arc(32, 26, 15, Math.PI, 0);
  g.lineTo(47, 44);
  for (let i = 0; i < 4; i++) g.quadraticCurveTo(43 - i * 7.5, 50 - (i % 2) * 6, 39.5 - i * 7.5, 44);
  g.closePath();
  g.fill();
  g.fillStyle = '#1b3a2c';
  g.beginPath();
  g.ellipse(26, 27, 2.6, 3.6, 0, 0, Math.PI * 2);
  g.ellipse(38, 27, 2.6, 3.6, 0, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function orbTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(255,255,230,1)');
  rg.addColorStop(0.25, 'rgba(230,255,80,0.95)');
  rg.addColorStop(0.55, 'rgba(180,255,40,0.35)');
  rg.addColorStop(1, 'rgba(160,255,0,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function inkTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(30,12,45,0.95)';
  g.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r = 18 + (i % 2) * 6 + Math.sin(i * 3) * 3;
    g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
  }
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.beginPath();
  g.ellipse(25, 24, 5, 3, -0.6, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const KINDS = {
  [PROJ.BUBBLE]: { tex: bubbleTexture, size: 0.7, cap: 300 },
  [PROJ.BIG_BUBBLE]: { tex: bubbleTexture, size: 1.4, cap: 120, color: '#c8f4ff' },
  [PROJ.GHOST]: { tex: ghostTexture, size: 1.5, cap: 80 },
  [PROJ.CANNON]: { tex: bubbleTexture, size: 2.2, cap: 40, color: '#8fd8ff' },
  [PROJ.ORB]: { tex: orbTexture, size: 1.6, cap: 80, additive: true },
  [PROJ.INK]: { tex: inkTexture, size: 1.8, cap: 40 },
};

export class ProjectileRenderer {
  /** @param {{effects:any, onPop?:(p)=>void}} opts */
  constructor(parent, opts) {
    this.opts = opts;
    this.group = new THREE.Group();
    parent.add(this.group);
    this.meshes = {};
    for (const [kind, d] of Object.entries(KINDS)) {
      const mat = new THREE.MeshBasicMaterial({ map: d.tex(), transparent: true, depthWrite: false, fog: false, color: d.color || '#ffffff', blending: d.additive ? THREE.AdditiveBlending : THREE.NormalBlending });
      const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, d.cap);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.renderOrder = 15;
      m.count = 0;
      this.group.add(m);
      this.meshes[kind] = m;
    }
    this.prev = new Map();
    this.cur = new Map();
    this.primed = false;
  }

  reset() {
    this.prev.clear();
    this.primed = false;
  }

  update(list, dt, t) {
    const counts = {};
    for (const k of Object.keys(this.meshes)) counts[k] = 0;
    const cur = this.cur;
    cur.clear();
    for (const p of list) {
      const mesh = this.meshes[p.kind];
      if (!mesh) continue;
      cur.set(p.id, p);
      const i = counts[p.kind]++;
      if (i >= mesh.instanceMatrix.count) continue;
      const d = KINDS[p.kind];
      let s = d.size;
      let rot = 0;
      let y = p.y;
      if (p.kind === PROJ.GHOST) {
        y += Math.sin(t * 8 + p.id) * 0.15;
        rot = Math.sin(t * 6 + p.id) * 0.25;
      } else if (p.kind === PROJ.ORB) s *= 0.9 + 0.2 * Math.sin(t * 20 + p.id);
      else if (p.kind === PROJ.INK) rot = t * 3 + p.id;
      else s *= 1 + 0.06 * Math.sin(t * 12 + p.id);
      _m.makeRotationZ(rot).scale(_s.set(s, s, 1)).setPosition(p.x, y, 2);
      mesh.setMatrixAt(i, _m);
      // light trails
      const fx = this.opts.effects;
      if (fx && Math.random() < dt * 20) {
        if (p.kind === PROJ.ORB) fx.particles.emit(p.x, p.y, 2, { color: '#e0ff60', speed: 0.6, size: 0.45, life: 0.35 });
        else if (p.kind === PROJ.GHOST) fx.particles.emit(p.x, p.y, 2, { color: '#c8ffe0', speed: 0.4, size: 0.4, life: 0.4 });
        else if (p.kind === PROJ.INK) fx.particles.emit(p.x, p.y, 2, { color: '#2a1a3a', speed: 0.6, size: 0.6, life: 0.6 });
      }
    }
    for (const [k, mesh] of Object.entries(this.meshes)) {
      mesh.count = Math.min(counts[k], mesh.instanceMatrix.count);
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.primed && this.opts.onPop) for (const [id, p] of this.prev) if (!cur.has(id)) this.opts.onPop(p);
    this.prev.clear();
    for (const [id, p] of cur) this.prev.set(id, { id, kind: p.kind, x: p.x, y: p.y });
    this.primed = true;
  }
}

export class PickupRenderer {
  constructor(parent, cap = 128) {
    this.group = new THREE.Group();
    parent.add(this.group);
    const shrimp = new THREE.TorusGeometry(0.75, 0.32, 6, 12, Math.PI * 1.35);
    this.mesh = new THREE.InstancedMesh(shrimp, new THREE.MeshStandardMaterial({ color: '#ff8fa3', roughness: 0.5, emissive: '#ff3060', emissiveIntensity: 0.35 }), cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.group.add(this.mesh);
    this.glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: TEX.glow(), color: '#ffb0c0', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), cap);
    this.glow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.glow.frustumCulled = false;
    this.glow.count = 0;
    this.glow.renderOrder = 6;
    this.group.add(this.glow);
    this.prev = new Map();
    this.primed = false;
  }

  reset() {
    this.prev.clear();
    this.primed = false;
  }

  update(list, dt, t, onGone) {
    let n = 0;
    const cur = new Map();
    for (const f of list) {
      if (f.kind !== PICKUP.FOOD || n >= this.mesh.instanceMatrix.count) continue;
      cur.set(f.id, f);
      const spin = t * 1.2 + f.id;
      _e.set(0, Math.sin(spin) * 0.6, spin * 0.4);
      _q.setFromEuler(_e);
      _p.set(f.x, f.y + Math.sin(t * 3 + f.id) * 0.1, 0.5);
      _s.setScalar(0.75);
      _m.compose(_p, _q, _s);
      this.mesh.setMatrixAt(n, _m);
      const gs = 3.2 * (0.85 + 0.15 * Math.sin(t * 4 + f.id));
      _m.makeScale(gs, gs, 1).setPosition(f.x, f.y, 0.3);
      this.glow.setMatrixAt(n, _m);
      n++;
    }
    this.mesh.count = this.glow.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.glow.instanceMatrix.needsUpdate = true;
    if (this.primed && onGone) for (const [id, f] of this.prev) if (!cur.has(id)) onGone(f);
    this.prev.clear();
    for (const [id, f] of cur) this.prev.set(id, { id, x: f.x, y: f.y });
    this.primed = true;
  }
}
