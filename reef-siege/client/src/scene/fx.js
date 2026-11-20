// Short-lived visual effects driven by the server's fx list: projectiles, zap lightning,
// splash / depth-charge explosions, ink clouds, kill pops, ability rings and map pings.
// Also the Builder's rock walls and the Striker's armed charges (from state).
import * as THREE from 'three';
import { ROLES, TOWERS } from '@shared/constants.js';
import { aimDir } from '@shared/rules.js';
import { toWorld } from './world.js';

const PROJ = {
  popper: { color: '#9aa4a8', size: 0.09, speed: 14 },
  harpoon: { color: '#e8e3d8', size: 0.07, speed: 24, long: true },
  cannon: { color: '#d9a679', size: 0.13, speed: 9, arc: 1.2 },
  ink: { color: '#3b1d5c', size: 0.1, speed: 11 },
  puffer: { color: '#f4d35e', size: 0.16, speed: 9, arc: 0.8 },
  shrimp: { color: '#ffe3b0', size: 0.1, speed: 16 },
};
const sphere = new THREE.SphereGeometry(1, 10, 8);
const ringGeo = new THREE.RingGeometry(0.85, 1, 48);
const discGeo = new THREE.CircleGeometry(1, 40);

export class Fx {
  constructor(world, towers, enemies, players) {
    this.world = world;
    this.towers = towers;
    this.enemies = enemies;
    this.players = players;
    this.you = -1; // our own shots are drawn the moment we fire, not when the server echoes them
    this.positions = new Map(); // slot -> [x, y] from the latest state
    this.group = new THREE.Group();
    world.scene.add(this.group);
    this.items = [];
    this.walls = new Map();
    this.charges = [];
    this.projMats = new Map();
    this.projMatSet = new Set(); // shared materials, never disposed
  }

  _projMat(color) {
    if (!this.projMats.has(color)) {
      const m = new THREE.MeshBasicMaterial({ color });
      this.projMats.set(color, m);
      this.projMatSet.add(m);
    }
    return this.projMats.get(color);
  }

  _add(obj, life, update) {
    this.group.add(obj);
    this.items.push({ obj, life, t: 0, update });
  }

  projectile(from, enemyId, kind) {
    const p = PROJ[kind] || PROJ.popper;
    const to = this.enemies.worldPos(enemyId);
    if (!from || !to) return;
    const m = new THREE.Mesh(sphere, this._projMat(p.color));
    m.scale.setScalar(p.size);
    if (p.long) m.scale.set(p.size, p.size, p.size * 5);
    const start = from.clone();
    const dist = start.distanceTo(to);
    const life = Math.max(0.08, dist / p.speed);
    this._add(m, life, (k) => {
      const cur = this.enemies.worldPos(enemyId) || to;
      m.position.lerpVectors(start, cur, k);
      if (p.arc) m.position.y += Math.sin(k * Math.PI) * p.arc;
      if (p.long) m.lookAt(cur);
    });
  }

  ring(x, z, radius, color, life = 0.5, y = 0.08, opacity = 0.8) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.renderOrder = 4;
    this._add(m, life, (k) => {
      m.scale.setScalar(radius * (0.3 + k * 0.7));
      m.material.opacity = opacity * (1 - k);
    });
  }

  boom(x, z, radius, color = '#ffd27a', big = false) {
    const m = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, depthWrite: false }));
    m.position.set(x, 0.2, z);
    this._add(m, big ? 0.7 : 0.4, (k) => {
      m.scale.setScalar(radius * (0.2 + k * 0.9));
      m.scale.y *= 0.6;
      m.material.opacity = 0.7 * (1 - k);
    });
    this.ring(x, z, radius * 1.1, '#ffffff', big ? 0.7 : 0.4);
    if (big) this.bubbleBurst(x, z, 24, radius);
  }

  bubbleBurst(x, z, n = 8, spread = 0.5, color = '#dff8ff') {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }));
      const vx = (Math.random() - 0.5) * spread * 2, vz = (Math.random() - 0.5) * spread * 2, vy = 1 + Math.random() * 2;
      const s = 0.04 + Math.random() * 0.06;
      m.scale.setScalar(s);
      m.position.set(x, 0.4, z);
      this._add(m, 0.6 + Math.random() * 0.4, (k, dt) => {
        m.position.x += vx * dt; m.position.z += vz * dt; m.position.y += vy * dt;
        m.material.opacity = 0.8 * (1 - k);
      });
    }
  }

  zap(points) {
    if (points.length < 2) return;
    const pts = [];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      for (let s = 0; s <= 5; s++) {
        const p = a.clone().lerp(b, s / 5);
        if (s > 0 && s < 5) p.add(new THREE.Vector3((Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.25));
        pts.push(p);
      }
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#e7d4ff', transparent: true, opacity: 1 }));
    this._add(line, 0.22, (k) => { line.material.opacity = 1 - k; });
  }

  inkCloud(x, z, radius) {
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ color: '#1a0b2e', transparent: true, opacity: 0.6, depthWrite: false }));
      const ox = (Math.random() - 0.5) * radius, oz = (Math.random() - 0.5) * radius;
      m.position.set(x + ox, 0.4, z + oz);
      this._add(m, 1.6, (k) => {
        m.scale.setScalar(radius * 0.4 * (0.3 + k));
        m.material.opacity = 0.6 * (1 - k * k);
      });
    }
  }

  heal(x, z) {
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ color: '#7dffb5', transparent: true, opacity: 0.9, depthWrite: false }));
      const a = Math.random() * Math.PI * 2, r = Math.random() * 0.8;
      m.scale.setScalar(0.06);
      m.position.set(x + Math.cos(a) * r, 0.2, z + Math.sin(a) * r);
      this._add(m, 1, (k, dt) => { m.position.y += dt * 1.4; m.material.opacity = 0.9 * (1 - k); });
    }
  }

  ping(x, z, color) {
    for (let i = 0; i < 3; i++) setTimeout(() => this.ring(x, z, 1.1, color, 0.9, 0.1, 1), i * 220);
    const pin = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.5, 8), new THREE.MeshBasicMaterial({ color }));
    pin.rotation.x = Math.PI;
    this._add(pin, 2.5, (k) => {
      pin.position.set(x, 0.6 + Math.abs(Math.sin(k * 12)) * 0.3, z);
      pin.material.transparent = true;
      pin.material.opacity = k > 0.8 ? (1 - k) * 5 : 1;
    });
  }

  whirl(x, z, radius) {
    const m = new THREE.Mesh(discGeo, new THREE.MeshBasicMaterial({ color: '#9fe8ff', transparent: true, opacity: 0.35, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.07, z);
    m.scale.setScalar(radius);
    this._add(m, 1.2, (k) => { m.material.opacity = 0.35 * (1 - k); });
    for (let i = 0; i < 3; i++) setTimeout(() => this.ring(x, z, radius, '#dff8ff', 0.8, 0.09, 0.9), i * 150);
  }

  /** A quick streak from a to b (world space). */
  tracer(a, b, color = '#fff6d0', life = 0.12) {
    const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 }));
    this._add(line, life, (k) => { line.material.opacity = 0.9 * (1 - k); });
    const puff = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }));
    puff.position.copy(b);
    this._add(puff, 0.25, (k) => { puff.scale.setScalar(0.05 + k * 0.15); puff.material.opacity = 0.8 * (1 - k); });
  }

  /** Play one server fx entry. */
  play(f, sfx) {
    const tv = this.towers;
    switch (f[0]) {
      case 's': { // tower shot at enemy
        const to = this.enemies.worldPos(f[2]);
        if (!to) return;
        const from = tv.fired(f[1], to.x, to.z);
        const key = tv.views.get(f[1])?.key;
        this.projectile(from, f[2], key);
        sfx('shot');
        break;
      }
      case 'k': { // puffer knock
        const to = this.enemies.worldPos(f[2]);
        if (!to) return;
        this.projectile(tv.fired(f[1], to.x, to.z), f[2], 'puffer');
        setTimeout(() => this.ring(to.x, to.z, 0.5, '#f4d35e', 0.3), 150);
        sfx('shot');
        break;
      }
      case 'c': { // cannon splash
        const w = toWorld(f[2], f[3]);
        const from = tv.fired(f[1], w.x, w.z);
        if (from) {
          const m = new THREE.Mesh(sphere, this._projMat('#d9a679'));
          m.scale.setScalar(0.13);
          const start = from.clone();
          this._add(m, 0.3, (k) => {
            m.position.lerpVectors(start, w, k);
            m.position.y += Math.sin(k * Math.PI) * 1.2;
            if (k >= 1) m.visible = false;
          });
        }
        setTimeout(() => { this.boom(w.x, w.z, f[4], '#ffcf8a'); sfx('boom'); }, 280);
        break;
      }
      case 'z': { // zap chain
        const from = tv.posOf(f[1]);
        if (!from) return;
        tv.fired(f[1], from.x, from.z + 1);
        const pts = [from.clone().setY(0.6)];
        for (const id of f[2]) { const p = this.enemies.worldPos(id); if (p) pts.push(p); }
        this.zap(pts);
        sfx('zap');
        break;
      }
      case 'a': { // aura pulse
        const v = tv.views.get(f[1]);
        if (!v) return;
        const range = TOWERS[v.key].range + (v.level - 1) * 0.35;
        this.ring(v.obj.position.x, v.obj.position.z, range, v.key === 'urchin' ? '#c084fc' : v.key === 'bubble' ? '#9fe8ff' : '#ff8fb1', 0.35);
        v.kick = 1;
        break;
      }
      case 'b': { // depth charge
        const w = toWorld(f[1], f[2]);
        this.boom(w.x, w.z, f[3], '#ffb347', true);
        sfx('bigboom');
        break;
      }
      case 'x': { // kill
        const w = toWorld(f[3], f[4]);
        this.bubbleBurst(w.x, w.z, 6, 0.6);
        sfx('pop');
        break;
      }
      case 'p': { // shrimp shoots a tower
        const from = this.enemies.worldPos(f[1]);
        const to = tv.posOf(f[2]);
        if (from && to) {
          const m = new THREE.Mesh(sphere, this._projMat('#ffe3b0'));
          m.scale.setScalar(0.1);
          const target = to.clone().setY(0.4);
          this._add(m, 0.15, (k) => m.position.lerpVectors(from, target, k));
          setTimeout(() => this.ring(target.x, target.z, 0.5, '#ffcf6a', 0.25), 150);
        }
        sfx('break');
        break;
      }
      case 'i': { // kraken ink
        const w = toWorld(f[1], f[2]);
        this.inkCloud(w.x, w.z, f[3]);
        break;
      }
      case 'ab': { // ability used
        const role = f[1];
        const w = toWorld(f[2], f[3]);
        const color = ROLES[role]?.color || '#fff';
        const key = ROLES[role]?.ability.key;
        if (key === 'whirl') { this.whirl(w.x, w.z, ROLES[role].ability.radius); sfx('freeze'); }
        else if (key === 'wall') { this.ring(w.x, w.z, 0.8, color, 0.5); sfx('build'); }
        else if (key === 'charge') { sfx('ability'); }
        else if (key === 'mend') { const h = this.world.heartGroup.position; this.heal(h.x, h.z); for (const v of tv.views.values()) this.heal(v.obj.position.x, v.obj.position.z); sfx('heal'); }
        else if (key === 'rally') { for (const v of tv.views.values()) this.ring(v.obj.position.x, v.obj.position.z, 0.7, color, 0.6); sfx('ability'); }
        else if (key === 'payday') { const h = this.world.heartGroup.position; this.bubbleBurst(h.x, h.z, 30, 2, '#ffe680'); sfx('coin'); }
        break;
      }
      case 'sh': { // a teammate fired
        if (f[1] === this.you) break;
        const from = this.players.gunTip(f[1]);
        if (!from) break;
        const to = f[4] ? this.enemies.worldPos(f[4]) : null;
        const d = aimDir(f[2], f[3]);
        const end = to || from.clone().add(new THREE.Vector3(d.x * 8, d.h * 8, d.y * 8));
        const role = this.players.views.get(f[1])?.role;
        this.tracer(from, end, role != null ? ROLES[role].color : '#fff');
        break;
      }
      case 'pz': { // zap pistol chain
        const pts = f[2].map((id) => this.enemies.worldPos(id)).filter(Boolean);
        this.zap(pts);
        if (f[1] === this.you) sfx('zap');
        break;
      }
      case 'pd': { // a player got knocked out
        const pos = this.positions.get(f[1]);
        if (pos) { const w = toWorld(pos[0], pos[1]); this.bubbleBurst(w.x, w.z, 16, 0.8, '#ff9fb5'); }
        break;
      }
      case 'pr': { // respawned at the Heart
        const w = toWorld(f[2], f[3]);
        this.ring(w.x, w.z, 0.8, '#7dffb5', 0.6);
        this.bubbleBurst(w.x, w.z, 10, 0.5);
        break;
      }
      case 'hh': { // heart healed
        const h = this.world.heartGroup.position;
        this.heal(h.x, h.z);
        break;
      }
      case 'l': { // leak
        const h = this.world.heartGroup.position;
        this.ring(h.x, h.z, 1.4, '#ff4d6d', 0.5);
        this.bubbleBurst(h.x, h.z, 10, 1, '#ff9fb5');
        sfx('leak');
        break;
      }
      case 'sm': { // boss summons
        const p = this.enemies.worldPos(f[1]);
        if (p) this.ring(p.x, p.z, 1.6, '#c7d3dd', 0.6);
        break;
      }
      case 'wb': { // wall broke
        const w = toWorld(f[1] + 0.5, f[2] + 0.5);
        this.bubbleBurst(w.x, w.z, 12, 0.8, '#b0a89a');
        sfx('break');
        break;
      }
      default:
        break;
    }
  }

  /** Rock walls + armed charges, from the latest state. */
  syncState(walls, charges) {
    const seen = new Set();
    for (const [id, x, y, hp] of walls) {
      seen.add(id);
      let w = this.walls.get(id);
      if (!w) {
        const g = new THREE.Group();
        const rock = new THREE.MeshStandardMaterial({ color: '#8a8070', roughness: 1, flatShading: true });
        for (let i = 0; i < 4; i++) {
          const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 + Math.random() * 0.12, 0), rock);
          m.position.set((Math.random() - 0.5) * 0.5, 0.25 + Math.random() * 0.2, (Math.random() - 0.5) * 0.5);
          m.castShadow = true;
          g.add(m);
        }
        toWorld(x + 0.5, y + 0.5, g.position);
        g.userData.drop = 0;
        this.group.add(g);
        w = { g };
        this.walls.set(id, w);
      }
      w.g.scale.setScalar(0.6 + 0.4 * (hp / 100));
    }
    for (const [id, w] of this.walls) if (!seen.has(id)) { this.group.remove(w.g); this.walls.delete(id); }
    // charges: blinking target rings
    while (this.charges.length > charges.length) this.group.remove(this.charges.pop());
    while (this.charges.length < charges.length) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ff4d6d', transparent: true, opacity: 0.9, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 4;
      this.group.add(m);
      this.charges.push(m);
    }
    charges.forEach(([x, y, , r], i) => {
      toWorld(x, y, this.charges[i].position).setY(0.09);
      this.charges[i].scale.setScalar(r);
    });
  }

  update(dt, t) {
    for (const c of this.charges) c.material.opacity = 0.4 + Math.abs(Math.sin(t * 14)) * 0.6;
    for (const w of this.walls.values()) {
      if (w.g.userData.drop < 1) {
        w.g.userData.drop = Math.min(1, w.g.userData.drop + dt * 5);
        w.g.position.y = (1 - w.g.userData.drop) * 2;
      }
    }
    for (const it of this.items) {
      it.t += dt;
      const k = Math.min(1, it.t / it.life);
      it.update(k, dt);
    }
    const keep = [];
    for (const it of this.items) {
      if (it.t >= it.life) {
        this.group.remove(it.obj);
        const m = it.obj.material;
        if (m && !this.projMatSet.has(m)) m.dispose();
        if (it.obj.geometry && it.obj.geometry !== sphere && it.obj.geometry !== ringGeo && it.obj.geometry !== discGeo) it.obj.geometry.dispose();
      } else keep.push(it);
    }
    this.items = keep;
  }
}
