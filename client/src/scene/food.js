// Food pellets rendered with one InstancedMesh per kind (+ glow halos for golden/mega).
import * as THREE from 'three';
import { FOOD, FOOD_KIND } from '@shared/constants.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

function starGeo() {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? 0.45 : 1;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 1 });
  g.translate(0, 0, -0.125);
  return g;
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(255,240,170,1)');
  rg.addColorStop(0.3, 'rgba(255,210,80,0.45)');
  rg.addColorStop(1, 'rgba(255,200,60,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class FoodRenderer {
  constructor(scene, cap = 256) {
    this.group = new THREE.Group();
    scene.add(this.group);
    const pellet = new THREE.CylinderGeometry(1, 0.9, 0.42, 7);
    const shrimp = new THREE.TorusGeometry(0.75, 0.3, 6, 12, Math.PI * 1.35);
    const golden = new THREE.IcosahedronGeometry(1, 0);
    golden.scale(1, 1, 0.55);
    const defs = {
      [FOOD_KIND.PELLET]: [pellet, new THREE.MeshStandardMaterial({ color: '#e0883a', roughness: 0.8, flatShading: true })],
      [FOOD_KIND.SHRIMP]: [shrimp, new THREE.MeshStandardMaterial({ color: '#ff8fa3', roughness: 0.6, emissive: '#5a1020', emissiveIntensity: 0.4 })],
      [FOOD_KIND.GOLDEN]: [golden, new THREE.MeshStandardMaterial({ color: '#ffd23f', metalness: 0.6, roughness: 0.25, emissive: '#ffb000', emissiveIntensity: 0.7, flatShading: true })],
      [FOOD_KIND.MEGA]: [starGeo(), new THREE.MeshStandardMaterial({ color: '#ffe066', metalness: 0.5, roughness: 0.25, emissive: '#ffb000', emissiveIntensity: 1.0 })],
    };
    this.meshes = {};
    for (const [kind, [geo, mat]] of Object.entries(defs)) {
      const m = new THREE.InstancedMesh(geo, mat, kind == FOOD_KIND.MEGA ? 8 : cap);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.count = 0;
      this.group.add(m);
      this.meshes[kind] = m;
    }
    const glowMat = new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), glowMat, 64);
    this.glow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.glow.frustumCulled = false;
    this.glow.count = 0;
    this.glow.renderOrder = 6;
    this.group.add(this.glow);
    this.prev = new Map();
    this.cur = new Map();
    this.primed = false;
  }

  reset() {
    this.prev.clear();
    this.primed = false;
  }

  /**
   * @param {Array<{id,kind,x,y}>} list
   * @param {(f)=>void} onGone called for food that vanished since last frame
   */
  update(list, dt, t, onGone, onSparkle) {
    const counts = { 0: 0, 1: 0, 2: 0, 3: 0 };
    let g = 0;
    const cur = this.cur;
    cur.clear();
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      const mesh = this.meshes[f.kind];
      if (!mesh) continue;
      cur.set(f.id, f);
      const idx = counts[f.kind]++;
      if (idx >= mesh.instanceMatrix.count) continue;
      const r = (FOOD[f.kind] || FOOD[0]).radius;
      const spin = t * (0.6 + (f.id % 7) * 0.12) + f.id;
      if (f.kind === FOOD_KIND.SHRIMP) _e.set(0, Math.sin(spin) * 0.6, spin * 0.3);
      else if (f.kind === FOOD_KIND.MEGA) _e.set(0, spin * 1.2, Math.sin(t * 2) * 0.2);
      else _e.set(spin, spin * 0.7, spin * 0.3);
      _q.setFromEuler(_e);
      const bob = f.kind >= FOOD_KIND.GOLDEN ? Math.sin(t * 3 + f.id) * 0.12 : 0;
      _p.set(f.x, f.y + bob, 0.2);
      _s.setScalar(r * (f.kind === FOOD_KIND.MEGA ? 1.1 : 1));
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(idx, _m);
      if (f.kind >= FOOD_KIND.GOLDEN && g < 64) {
        const gs = r * (f.kind === FOOD_KIND.MEGA ? 7 : 5) * (0.85 + 0.15 * Math.sin(t * 4 + f.id));
        _m.makeScale(gs, gs, 1).setPosition(f.x, f.y + bob, 0.1);
        this.glow.setMatrixAt(g++, _m);
        if (onSparkle && Math.random() < dt * (f.kind === FOOD_KIND.MEGA ? 14 : 4)) onSparkle(f, r);
      }
    }
    for (const [kind, mesh] of Object.entries(this.meshes)) {
      mesh.count = Math.min(counts[kind], mesh.instanceMatrix.count);
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.glow.count = g;
    this.glow.instanceMatrix.needsUpdate = true;
    if (this.primed && onGone) {
      for (const [id, f] of this.prev) if (!cur.has(id)) onGone(f);
    }
    // swap
    this.prev.clear();
    for (const [id, f] of cur) this.prev.set(id, { id, kind: f.kind, x: f.x, y: f.y });
    this.primed = true;
  }
}
