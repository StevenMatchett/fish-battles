// DOM overlay pinned to the 3D scene: teammates' cursors (with names and emotes), floating
// "+pearls" / damage numbers, and banners over the Heart.
import * as THREE from 'three';
import { ROLES } from '@shared/constants.js';
import { toWorld } from './world.js';
import { h } from '../ui/dom.js';

export class Labels {
  constructor(root, world) {
    this.root = root;
    this.world = world;
    this.cursors = new Map(); // slot -> { el, x, y, tx, ty, seen }
    this.floats = [];
    this.v = new THREE.Vector3();
  }

  /** Teammates' cursors: [[slot, x, y]] in tiles. */
  syncCursors(list, players, you) {
    const now = performance.now();
    for (const [slot, x, y] of list) {
      if (slot === you) continue;
      const p = players.get(slot);
      if (!p) continue;
      let c = this.cursors.get(slot);
      if (!c) {
        const color = ROLES[p.role]?.color || '#fff';
        const el = h('div.cursor', { style: { '--c': color } }, h('div.cursor-dot'), h('div.cursor-name'));
        this.root.appendChild(el);
        c = { el, x, y, tx: x, ty: y };
        this.cursors.set(slot, c);
      }
      c.el.querySelector('.cursor-name').textContent = `${ROLES[p.role]?.icon || ''} ${p.name}`;
      c.el.style.setProperty('--c', ROLES[p.role]?.color || '#fff');
      c.tx = x; c.ty = y; c.seen = now;
    }
    for (const [slot, c] of this.cursors) {
      if (now - c.seen > 1500 || !players.has(slot)) {
        c.el.remove();
        this.cursors.delete(slot);
      }
    }
  }

  emote(slot, text) {
    const c = this.cursors.get(slot);
    if (!c) return false;
    const e = h('div.cursor-emote', {}, text);
    c.el.appendChild(e);
    setTimeout(() => e.remove(), 2200);
    return true;
  }

  /** Floating text at tile coords. */
  float(x, y, text, cls = '', lift = 0.6) {
    const el = h('div.float' + (cls ? '.' + cls : ''), {}, text);
    this.root.appendChild(el);
    this.floats.push({ el, x, y, t: 0, life: 1.2, lift });
    if (this.floats.length > 60) this.floats.shift().el.remove();
  }

  clear() {
    for (const c of this.cursors.values()) c.el.remove();
    this.cursors.clear();
    for (const f of this.floats) f.el.remove();
    this.floats = [];
  }

  update(dt) {
    for (const c of this.cursors.values()) {
      c.x += (c.tx - c.x) * Math.min(1, dt * 12);
      c.y += (c.ty - c.y) * Math.min(1, dt * 12);
      const p = this.world.project(toWorld(c.x, c.y, this.v));
      c.el.style.transform = `translate(${p.x}px, ${p.y}px)`;
    }
    const keep = [];
    for (const f of this.floats) {
      f.t += dt;
      if (f.t >= f.life) { f.el.remove(); continue; }
      const p = this.world.project(toWorld(f.x, f.y, this.v).setY(0.8 + f.t * f.lift * 1.5));
      f.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
      f.el.style.opacity = String(1 - Math.max(0, f.t / f.life - 0.6) / 0.4);
      keep.push(f);
    }
    this.floats = keep;
  }
}
