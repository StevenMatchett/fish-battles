// Short-lived effects: tracers, muzzle flashes, impact puffs, bullet marks, grenades, explosions, the bell.
import * as THREE from 'three';
import { bx, cyl, merge } from './build.js';
import { flashTexture } from './viewmodel.js';

const MAX_P = 900, MAX_T = 60, MAX_H = 90;
const UP = new THREE.Vector3(0, 1, 0), O = new THREE.Object3D(), D = new THREE.Vector3(), COL = new THREE.Color();

export class Fx {
  constructor(scene) {
    this.scene = scene;
    this.parts = [];
    const pg = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), MAX_P);
    pg.frustumCulled = false; pg.count = 0;
    pg.setColorAt(0, COL.set(1, 1, 1));
    this.pm = pg;
    this.tracers = [];
    const tg = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.011, 0.011, 1, 4), new THREE.MeshBasicMaterial({ color: 0xffe3a0, transparent: true, opacity: 0.8 }), MAX_T);
    tg.frustumCulled = false; tg.count = 0;
    this.tm = tg;
    this.holes = [];
    const hg = new THREE.InstancedMesh(new THREE.CircleGeometry(0.035, 7), new THREE.MeshBasicMaterial({ color: 0x1c1a17, polygonOffset: true, polygonOffsetFactor: -2 }), MAX_H);
    hg.frustumCulled = false; hg.count = 0;
    this.hm = hg; this.hi = 0;
    scene.add(pg, tg, hg);
    const ft = flashTexture();
    this.flashes = Array.from({ length: 8 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ft, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); s.visible = false; s.userData.t = 0; scene.add(s); return s; });
    this.fi = 0;
    this.light = new THREE.PointLight(0xffb060, 0, 14, 1.5);
    scene.add(this.light);
    this.nadeGeo = merge([cyl(0.045, 0.045, 0.09, 0, 0.05, 0, 0x4d5638), cyl(0.018, 0.018, 0.16, 0, -0.06, 0, 0x8a6a42), bx(0.02, 0.03, 0.02, 0, 0.11, 0, 0xb58a3c)]);
    this.nadeMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.nades = new Map();
    this.rings = [];
  }

  clear() {
    this.parts.length = this.tracers.length = this.holes.length = 0;
    this.hm.count = 0; this.hi = 0;
    for (const m of this.nades.values()) this.scene.remove(m);
    this.nades.clear();
  }

  puff(x, y, z, n, color, speed, size, life, grav = 6, up = 0) {
    for (let i = 0; i < n && this.parts.length < MAX_P; i++) {
      const a = Math.random() * 6.28, u = Math.random() * 2 - 1, r = Math.sqrt(1 - u * u), v = speed * (0.3 + Math.random() * 0.7);
      this.parts.push({ x, y, z, vx: Math.cos(a) * r * v, vy: u * v + up, vz: Math.sin(a) * r * v, s: size * (0.5 + Math.random()), t: life * (0.5 + Math.random() * 0.5), life, g: grav, c: color, spin: Math.random() * 6 });
    }
  }
  tracer(from, to) {
    D.set(to[0] - from.x, to[1] - from.y, to[2] - from.z);
    const d = D.length();
    if (d < 3) return;
    if (this.tracers.length >= MAX_T) this.tracers.shift();
    this.tracers.push({ x: from.x, y: from.y, z: from.z, dx: D.x / d, dy: D.y / d, dz: D.z / d, d, at: Math.min(1.5, d * 0.2), len: Math.min(5, d * 0.35) });
  }
  /** kind: 1 wall, 2 body. normal: from the client's own ray. */
  impact(p, kind, n, wet) {
    if (kind === 2) return this.puff(p[0], p[1], p[2], 7, wet ? 0x5f8f6c : 0x9c3a30, 2.2, 0.045, 0.45);
    if (kind !== 1) return;
    this.puff(p[0], p[1], p[2], 5, 0xb8ab93, 1.7, 0.04, 0.5);
    if (!n) return;
    O.position.set(p[0] + n.x * 0.006, p[1] + n.y * 0.006, p[2] + n.z * 0.006);
    O.lookAt(p[0] + n.x, p[1] + n.y, p[2] + n.z);
    O.scale.setScalar(1);
    O.updateMatrix();
    this.hm.setMatrixAt(this.hi, O.matrix);
    this.hi = (this.hi + 1) % MAX_H;
    this.hm.count = Math.max(this.hm.count, this.hi || MAX_H);
    this.hm.instanceMatrix.needsUpdate = true;
  }
  flash(p, size = 0.55) {
    const s = this.flashes[this.fi = (this.fi + 1) % this.flashes.length];
    s.position.copy(p); s.scale.setScalar(size); s.material.rotation = Math.random() * 6; s.visible = true; s.userData.t = 0.05;
    this.glow(p, 14);
  }
  glow(p, power) { this.light.position.copy(p); this.light.intensity = Math.max(this.light.intensity, power); }
  boom(x, y, z) {
    this.puff(x, y + 0.2, z, 40, 0xffb347, 9, 0.17, 0.45, 2, 2);
    this.puff(x, y + 0.2, z, 45, 0x6d6457, 7, 0.22, 1.5, 5, 4);
    this.puff(x, y + 0.4, z, 24, 0x8c877c, 2.4, 0.42, 2, -0.6, 1);
    this.flash(D.set(x, y + 0.6, z), 5);
    this.glow(D, 160);
  }
  ring(x, y, z) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd977, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    m.position.set(x, y, z);
    m.userData.t = 0;
    this.scene.add(m);
    this.rings.push(m);
  }

  setNades(list) {
    const seen = new Set();
    for (const [id, x, y, z] of list) {
      seen.add(id);
      let m = this.nades.get(id);
      if (!m) { m = new THREE.Mesh(this.nadeGeo, this.nadeMat); m.castShadow = true; m.position.set(x, y, z); this.nades.set(id, m); this.scene.add(m); }
      m.userData.to = [x, y, z];
    }
    for (const [id, m] of this.nades) if (!seen.has(id)) { this.scene.remove(m); this.nades.delete(id); }
  }

  update(dt) {
    let i = 0;
    this.parts = this.parts.filter((p) => (p.t -= dt) > 0);
    for (const p of this.parts) {
      p.vy -= p.g * dt; p.vx *= 1 - dt * 1.5; p.vz *= 1 - dt * 1.5;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.02 && p.y > -0.2 && p.vy < 0) { p.y = 0.02; p.vx *= 0.7; p.vz *= 0.7; }
      O.position.set(p.x, p.y, p.z); O.rotation.set(p.spin, p.spin * 2, 0); O.scale.setScalar(p.s * Math.min(1, (p.t / p.life) * 2)); O.updateMatrix();
      this.pm.setMatrixAt(i, O.matrix); this.pm.setColorAt(i, COL.set(p.c)); i++;
    }
    this.pm.count = i;
    this.pm.instanceMatrix.needsUpdate = true;
    this.pm.instanceColor.needsUpdate = true;
    i = 0;
    this.tracers = this.tracers.filter((t) => (t.at += dt * 190) < t.d);
    for (const t of this.tracers) {
      const a = Math.max(0, t.at - t.len), m = (a + t.at) / 2;
      O.position.set(t.x + t.dx * m, t.y + t.dy * m, t.z + t.dz * m);
      O.quaternion.setFromUnitVectors(UP, D.set(t.dx, t.dy, t.dz));
      O.scale.set(1, t.at - a, 1); O.updateMatrix();
      this.tm.setMatrixAt(i++, O.matrix);
    }
    this.tm.count = i;
    this.tm.instanceMatrix.needsUpdate = true;
    for (const s of this.flashes) if (s.visible && (s.userData.t -= dt) <= 0) s.visible = false;
    this.light.intensity *= Math.exp(-dt * 16);
    for (const m of this.nades.values()) {
      const [x, y, z] = m.userData.to, k = Math.min(1, dt * 18);
      m.position.x += (x - m.position.x) * k; m.position.y += (y - m.position.y) * k; m.position.z += (z - m.position.z) * k;
      m.rotation.x += dt * 9;
    }
    this.rings = this.rings.filter((m) => {
      m.userData.t += dt;
      m.scale.setScalar(1 + m.userData.t * 34);
      m.material.opacity = Math.max(0, 0.9 - m.userData.t * 0.55);
      if (m.userData.t < 1.7) return true;
      this.scene.remove(m); m.geometry.dispose(); m.material.dispose();
      return false;
    });
  }
}
