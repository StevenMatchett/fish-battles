// Grime patches: gross green/brown gunk blobs, sized by amount. Floor patches squat on the
// gravel; others float in the water. Optional "scrub me" glints for new players.
import * as THREE from 'three';
import { GRIME } from '@shared/constants.js';

const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const VARIANTS = 4;

function blobTexture(seed) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  let s = seed * 9301 + 49297;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const lobes = [];
  for (let i = 0; i < 9; i++) lobes.push([64 + (r() - 0.5) * 50, 64 + (r() - 0.5) * 44, 18 + r() * 20]);
  // dark outline
  g.fillStyle = 'rgba(30,40,10,0.9)';
  for (const [x, y, rr] of lobes) {
    g.beginPath();
    g.arc(x, y, rr + 4, 0, Math.PI * 2);
    g.fill();
  }
  // body gradient
  const tones = [['#6f8f2a', '#4a6118'], ['#7a6a2a', '#4f4018'], ['#5f8a3a', '#3a5a20'], ['#8a8a30', '#5a5a18']][seed % 4];
  for (const [x, y, rr] of lobes) {
    const rg = g.createRadialGradient(x - rr * 0.3, y - rr * 0.3, rr * 0.1, x, y, rr);
    rg.addColorStop(0, tones[0]);
    rg.addColorStop(1, tones[1]);
    g.fillStyle = rg;
    g.beginPath();
    g.arc(x, y, rr, 0, Math.PI * 2);
    g.fill();
  }
  // spots & bubbles
  for (let i = 0; i < 14; i++) {
    const [lx, ly, lr] = lobes[Math.floor(r() * lobes.length)];
    const x = lx + (r() - 0.5) * lr, y = ly + (r() - 0.5) * lr;
    g.fillStyle = r() < 0.5 ? 'rgba(40,50,15,0.7)' : 'rgba(150,170,60,0.6)';
    g.beginPath();
    g.arc(x, y, 2 + r() * 5, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 5; i++) {
    const [lx, ly, lr] = lobes[Math.floor(r() * lobes.length)];
    const x = lx + (r() - 0.5) * lr * 0.8, y = ly + (r() - 0.5) * lr * 0.8;
    g.strokeStyle = 'rgba(220,240,160,0.7)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(x, y, 2 + r() * 3, 0, Math.PI * 2);
    g.stroke();
  }
  // glossy highlight
  g.fillStyle = 'rgba(255,255,220,0.35)';
  g.beginPath();
  g.ellipse(48, 44, 12, 6, -0.5, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function grimeRadius(amount) {
  return Math.max(1, GRIME.radius * Math.sqrt(Math.max(0, amount) / 100));
}

export class GrimeRenderer {
  /** @param {{effects:any, onCleared?:(g)=>void}} opts */
  constructor(parent, opts) {
    this.opts = opts;
    this.group = new THREE.Group();
    parent.add(this.group);
    this.meshes = [];
    for (let v = 0; v < VARIANTS; v++) {
      const m = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: blobTexture(v + 1), transparent: true, depthWrite: false, fog: true, color: '#e8eedd' }),
        GRIME.maxPatches + 8,
      );
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.renderOrder = 5;
      m.count = 0;
      this.group.add(m);
      this.meshes.push(m);
    }
    this.prev = new Map();
    this.primed = false;
    this.hints = false; // "scrub me" glints
    this.list = [];
  }

  reset() {
    this.prev.clear();
    this.primed = false;
  }

  update(list, dt, t) {
    const counts = new Array(VARIANTS).fill(0);
    const cur = new Map();
    const fx = this.opts.effects;
    this.list = list;
    for (const g of list) {
      cur.set(g.id, g);
      const v = g.id % VARIANTS;
      const mesh = this.meshes[v];
      const i = counts[v]++;
      if (i >= mesh.instanceMatrix.count) continue;
      const r = grimeRadius(g.amount);
      const floor = g.y < 1.5;
      const wob = 1 + Math.sin(t * 2.2 + g.id) * 0.04;
      const sx = r * 2.1 * wob;
      const sy = r * 2.1 * (2 - wob) * (floor ? 0.62 : 1);
      const y = floor ? Math.max(g.y, 0) + sy * 0.36 : g.y + Math.sin(t * 0.9 + g.id) * 0.2;
      _m.makeRotationZ(floor ? 0 : Math.sin(t * 0.5 + g.id) * 0.2).scale(_s.set(sx, sy, 1)).setPosition(g.x, y, -0.4 + (g.id % 5) * 0.05);
      mesh.setMatrixAt(i, _m);
      const p = this.prev.get(g.id);
      if (fx) {
        if (p && g.amount < p.amount - 0.05 && Math.random() < dt * 20) fx.scrub(g.x + (Math.random() - 0.5) * r * 1.5, y + (Math.random() - 0.5) * r);
        if (this.hints && Math.random() < dt * 1.6) fx.glint(g.x + (Math.random() - 0.5) * r * 1.6, y + (Math.random() - 0.3) * r);
        if (!floor && Math.random() < dt * 0.8) fx.particles.emit(g.x + (Math.random() - 0.5) * r, y - r * 0.5, 0, { color: '#5a6a22', speed: 0.2, size: 0.4, life: 1.6, gravity: -1.2, drag: 0.5 });
      }
    }
    for (let v = 0; v < VARIANTS; v++) {
      const mesh = this.meshes[v];
      mesh.count = Math.min(counts[v], mesh.instanceMatrix.count);
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.primed) {
      for (const [id, g] of this.prev) {
        if (!cur.has(id) && this.opts.onCleared) this.opts.onCleared(g);
      }
    }
    this.prev.clear();
    for (const [id, g] of cur) this.prev.set(id, { id, amount: g.amount, x: g.x, y: g.y });
    this.primed = true;
  }
}
