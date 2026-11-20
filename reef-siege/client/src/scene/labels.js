// DOM overlay pinned to the 3D scene: teammates' name tags (with emotes), floating
// damage numbers / "+pearls", and Heart heal/hurt numbers.
import * as THREE from 'three';
import { ROLES } from '@shared/constants.js';
import { toWorld } from './world.js';
import { h } from '../ui/dom.js';

export class Labels {
  constructor(root, world, players) {
    this.root = root;
    this.world = world;
    this.players = players;
    this.tags = new Map(); // slot -> el
    this.floats = [];
    this.v = new THREE.Vector3();
  }

  syncTags(players, you) {
    for (const [slot, info] of players) {
      if (slot === you) continue;
      let el = this.tags.get(slot);
      if (!el) {
        el = h('div.tag', {}, h('span.tag-name'));
        this.root.appendChild(el);
        this.tags.set(slot, el);
      }
      el.style.setProperty('--c', ROLES[info.role]?.color || '#fff');
      el.querySelector('.tag-name').textContent = `${ROLES[info.role]?.icon || ''} ${info.name}`;
    }
    for (const [slot, el] of this.tags) if (!players.has(slot) || slot === you) { el.remove(); this.tags.delete(slot); }
  }

  emote(slot, text) {
    const el = this.tags.get(slot);
    if (!el || el.style.display === 'none') return false;
    const e = h('div.tag-emote', {}, text);
    el.appendChild(e);
    setTimeout(() => e.remove(), 2200);
    return true;
  }

  /** Floating text at tile coords (x, y), starting at height `height`. */
  float(x, y, text, cls = '', height = 0.8, lift = 0.6) {
    const el = h('div.float' + (cls ? '.' + cls : ''), {}, text);
    this.root.appendChild(el);
    this.floats.push({ el, x, y, height, t: 0, life: 0.9, lift });
    if (this.floats.length > 60) this.floats.shift().el.remove();
  }

  clear() {
    for (const el of this.tags.values()) el.remove();
    this.tags.clear();
    for (const f of this.floats) f.el.remove();
    this.floats = [];
  }

  _place(el, worldPos, extra = '') {
    const p = this.world.project(worldPos);
    const dist = worldPos.distanceTo(this.world.camera.position);
    if (p.behind || p.x < -50 || p.y < -50 || p.x > innerWidth + 50 || p.y > innerHeight + 50) { el.style.display = 'none'; return dist; }
    el.style.display = '';
    el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%) ${extra}`;
    return dist;
  }

  update(dt) {
    for (const [slot, el] of this.tags) {
      const pos = this.players.headPos(slot);
      if (!pos) { el.style.display = 'none'; continue; }
      const dist = this._place(el, pos);
      el.style.opacity = String(Math.max(0.35, Math.min(1, 1.6 - dist / 20)));
    }
    const keep = [];
    for (const f of this.floats) {
      f.t += dt;
      if (f.t >= f.life) { f.el.remove(); continue; }
      this._place(f.el, toWorld(f.x, f.y, this.v).setY(f.height + f.t * f.lift));
      f.el.style.opacity = String(1 - Math.max(0, f.t / f.life - 0.6) / 0.4);
      keep.push(f);
    }
    this.floats = keep;
  }
}
