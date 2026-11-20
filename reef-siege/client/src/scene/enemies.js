// Enemy meshes: procedural sea critters, interpolated between the server's 10 Hz states,
// facing the way they swim, with HP bars, and tinted when slowed / frozen / inked.
import * as THREE from 'three';
import { ENEMIES } from '@shared/constants.js';
import { toWorld } from './world.js';

const mats = new Map();
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...opts }));
  return mats.get(key);
}
function mesh(geo, m, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  return o;
}
const eye = (g, x, y, z, r = 0.06) => {
  g.add(mesh(new THREE.SphereGeometry(r, 8, 6), mat('#ffffff'), x, y, z));
  g.add(mesh(new THREE.SphereGeometry(r * 0.55, 6, 6), mat('#111111'), x + Math.sign(x) * r * 0.1, y, z + r * 0.6));
};

/** Model facing +z, roughly unit-sized; scaled by def.size. */
function fish(color, opts = {}) {
  const g = new THREE.Group();
  const body = mesh(new THREE.SphereGeometry(0.5, 14, 10), mat(color));
  body.scale.set(opts.w ?? 0.55, opts.h ?? 0.6, 1);
  g.add(body);
  const tail = mesh(new THREE.ConeGeometry(0.3, 0.4, 4), mat(opts.fin || color), 0, 0, -0.62);
  tail.rotation.x = -Math.PI / 2;
  tail.scale.x = 0.25;
  g.add(tail);
  const fin = mesh(new THREE.ConeGeometry(0.16, 0.3, 4), mat(opts.fin || color), 0, 0.32, -0.05);
  fin.scale.z = 0.3;
  g.add(fin);
  eye(g, -0.2, 0.1, 0.32, opts.eye ?? 0.09);
  eye(g, 0.2, 0.1, 0.32, opts.eye ?? 0.09);
  g.userData.tail = tail;
  return g;
}

function build(type) {
  const d = ENEMIES[type];
  let g;
  switch (d.key) {
    case 'grouper': g = fish(d.color, { fin: '#5d6f38', w: 0.62 }); break;
    case 'sardine': g = fish(d.color, { fin: '#8ea4b8', w: 0.35, h: 0.45, eye: 0.11 }); break;
    case 'crab': {
      g = new THREE.Group();
      const body = mesh(new THREE.SphereGeometry(0.5, 14, 8), mat(d.color, { roughness: 0.35 }));
      body.scale.set(1, 0.45, 0.75);
      g.add(body);
      for (const s of [-1, 1]) {
        const claw = mesh(new THREE.SphereGeometry(0.2, 8, 6), mat('#b8341d'), s * 0.55, 0.05, 0.4);
        claw.scale.set(1, 0.7, 1.3);
        g.add(claw);
        for (let i = 0; i < 3; i++) {
          const leg = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 4), mat('#b8341d'), s * 0.5, -0.12, -0.2 + i * 0.2);
          leg.rotation.z = s * 1.0;
          g.add(leg);
        }
      }
      eye(g, -0.12, 0.3, 0.3, 0.07);
      eye(g, 0.12, 0.3, 0.3, 0.07);
      g.userData.wobble = 'side';
      break;
    }
    case 'jelly':
    case 'jellyling': {
      g = new THREE.Group();
      const bell = mesh(new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(d.color, { transparent: true, opacity: 0.85, emissive: d.color, emissiveIntensity: 0.3 }), 0, 0.1, 0);
      bell.scale.y = 0.8;
      g.add(bell);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        g.add(mesh(new THREE.CylinderGeometry(0.03, 0.015, 0.6, 4), mat(d.color, { transparent: true, opacity: 0.7 }), Math.cos(a) * 0.28, -0.2, Math.sin(a) * 0.28));
      }
      eye(g, -0.15, 0.3, 0.35, 0.07);
      eye(g, 0.15, 0.3, 0.35, 0.07);
      g.userData.wobble = 'bob';
      break;
    }
    case 'shrimp': {
      g = new THREE.Group();
      for (let i = 0; i < 5; i++) {
        const s = mesh(new THREE.SphereGeometry(0.22 - i * 0.025, 10, 8), mat(d.color), 0, 0.05 * Math.sin(i), 0.3 - i * 0.2);
        g.add(s);
      }
      const claw = mesh(new THREE.SphereGeometry(0.2, 8, 6), mat('#e8611a'), 0.25, 0, 0.5);
      claw.scale.set(0.8, 0.6, 1.6);
      g.add(claw);
      g.add(mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.6, 3), mat('#ffcf9a'), -0.08, 0.2, 0.6).rotateX(1.2));
      g.add(mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.6, 3), mat('#ffcf9a'), 0.08, 0.2, 0.6).rotateX(1.2));
      eye(g, -0.1, 0.15, 0.45, 0.06);
      eye(g, 0.1, 0.15, 0.45, 0.06);
      break;
    }
    case 'slug': {
      g = new THREE.Group();
      const body = mesh(new THREE.CapsuleGeometry(0.22, 0.6, 4, 10), mat(d.color));
      body.rotation.x = Math.PI / 2;
      body.scale.set(1.2, 1, 0.6);
      g.add(body);
      for (let i = 0; i < 6; i++) g.add(mesh(new THREE.ConeGeometry(0.06, 0.25, 5), mat('#ff9f43', { emissive: '#ff9f43', emissiveIntensity: 0.4 }), (i % 2 ? 0.12 : -0.12), 0.2, -0.3 + i * 0.12));
      g.add(mesh(new THREE.SphereGeometry(0.1, 8, 6), mat('#3ddc97', { emissive: '#3ddc97', emissiveIntensity: 1 }), 0, 0.42, 0)); // the healer's cross-ish glow
      break;
    }
    case 'eel': {
      g = new THREE.Group();
      const segs = [];
      for (let i = 0; i < 6; i++) {
        const s = mesh(new THREE.SphereGeometry(0.2 - i * 0.02, 10, 8), mat(i % 2 ? '#4f9a52' : '#3d7d40'), 0, 0, 0.45 - i * 0.22);
        g.add(s);
        segs.push(s);
      }
      eye(g, -0.1, 0.1, 0.55, 0.06);
      eye(g, 0.1, 0.1, 0.55, 0.06);
      g.userData.segs = segs;
      break;
    }
    case 'kraken': {
      g = new THREE.Group();
      const head = mesh(new THREE.SphereGeometry(0.5, 16, 12), mat(d.color), 0, 0.35, -0.1);
      head.scale.set(0.9, 1.1, 1);
      g.add(head);
      const tents = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const t = mesh(new THREE.CapsuleGeometry(0.07, 0.6, 3, 6), mat('#a54ddb'), Math.cos(a) * 0.35, -0.1, Math.sin(a) * 0.35);
        t.rotation.set(Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2);
        t.userData.a = a;
        g.add(t);
        tents.push(t);
      }
      eye(g, -0.18, 0.4, 0.33, 0.12);
      eye(g, 0.18, 0.4, 0.33, 0.12);
      g.userData.tents = tents;
      break;
    }
    case 'shark': {
      g = fish(d.color, { fin: '#a9b8c4', w: 0.5, h: 0.5, eye: 0.06 });
      g.children[0].scale.set(0.45, 0.45, 1.3);
      g.add(mesh(new THREE.ConeGeometry(0.2, 0.45, 4), mat('#a9b8c4'), 0, 0.38, 0));
      const mouth = mesh(new THREE.TorusGeometry(0.12, 0.03, 4, 10, Math.PI), mat('#fff'), 0, -0.08, 0.5);
      mouth.rotation.z = Math.PI;
      g.add(mouth);
      g.add(mesh(new THREE.SphereGeometry(0.6, 12, 10), mat('#d7f4ff', { transparent: true, opacity: 0.12, emissive: '#bdefff', emissiveIntensity: 0.4 })));
      break;
    }
    case 'leviathan': {
      g = new THREE.Group();
      const body = mesh(new THREE.SphereGeometry(0.5, 18, 12), mat(d.color, { roughness: 0.4 }));
      body.scale.set(0.6, 0.45, 1.3);
      g.add(body);
      const belly = mesh(new THREE.SphereGeometry(0.5, 14, 10), mat('#c9e3ef'), 0, -0.08, 0.05);
      belly.scale.set(0.5, 0.35, 1.2);
      g.add(belly);
      const tail = mesh(new THREE.ConeGeometry(0.4, 0.4, 3), mat(d.color), 0, 0.05, -0.75);
      tail.rotation.x = -Math.PI / 2;
      tail.scale.y = 0.2;
      g.add(tail);
      g.userData.tail = tail;
      for (const s of [-1, 1]) g.add(mesh(new THREE.SphereGeometry(0.06, 8, 6), mat('#ffef7a', { emissive: '#ffd23f', emissiveIntensity: 2 }), s * 0.22, 0.12, 0.5));
      for (let i = 0; i < 5; i++) g.add(mesh(new THREE.ConeGeometry(0.05, 0.2, 4), mat('#1b3f5c'), 0, 0.25, 0.3 - i * 0.18));
      break;
    }
    default:
      g = fish(d.color);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  const wrap = new THREE.Group();
  g.scale.setScalar(d.size * 1.7);
  g.position.y = d.size * 0.9 + 0.1;
  wrap.add(g);
  return { wrap, model: g };
}

// HP bars: two planes that always face the camera
const barBg = new THREE.MeshBasicMaterial({ color: '#1b1b2a', transparent: true, opacity: 0.75, depthWrite: false, depthTest: false });
const barGeo = new THREE.PlaneGeometry(1, 1);
// drawn on top of everything, background first (renderOrder), so they never z-fight
const barMat = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, depthTest: false });
const barMats = { hi: barMat('#4ade80'), mid: barMat('#facc15'), lo: barMat('#f43f5e') };
const iceMat = new THREE.MeshStandardMaterial({ color: '#bfefff', transparent: true, opacity: 0.45, roughness: 0.1, emissive: '#8fe3ff', emissiveIntensity: 0.3 });
const iceGeo = new THREE.IcosahedronGeometry(0.5, 0);
const inkMat = new THREE.MeshBasicMaterial({ color: '#2a1046', transparent: true, opacity: 0.55, depthWrite: false });
const inkGeo = new THREE.RingGeometry(0.3, 0.45, 16);
const slowMat = new THREE.MeshBasicMaterial({ color: '#9fe8ff', transparent: true, opacity: 0.5, depthWrite: false });
const slowGeo = new THREE.RingGeometry(0.42, 0.5, 18);

export class EnemyViews {
  constructor(world) {
    this.world = world;
    this.group = new THREE.Group();
    world.scene.add(this.group);
    this.views = new Map();
    this.tmp = new THREE.Vector3();
  }

  /** New authoritative positions arrived. */
  sync(list, now) {
    const seen = new Set();
    for (const [id, type, x, y, hp, flags] of list) {
      seen.add(id);
      let v = this.views.get(id);
      if (!v) {
        v = this._make(id, type, x, y);
        this.views.set(id, v);
      }
      v.fromX = v.x; v.fromY = v.y;
      v.toX = x; v.toY = y;
      v.t0 = now;
      v.hp = hp;
      v.flags = flags;
    }
    for (const [id, v] of this.views) {
      if (!seen.has(id)) {
        this.group.remove(v.wrap);
        this.views.delete(id);
      }
    }
  }

  _make(id, type, x, y) {
    const { wrap, model } = build(type);
    const d = ENEMIES[type];
    const bar = new THREE.Group();
    const bg = new THREE.Mesh(barGeo, barBg);
    const fg = new THREE.Mesh(barGeo, barMats.hi);
    const w = d.boss ? 1.4 : 0.6;
    bg.scale.set(w + 0.06, 0.12, 1);
    fg.scale.set(w, 0.08, 1);
    bg.renderOrder = 10;
    fg.renderOrder = 11;
    bar.add(bg, fg);
    bar.position.y = d.size * 2 + 0.45;
    bar.visible = false;
    wrap.add(bar);
    const ice = new THREE.Mesh(iceGeo, iceMat);
    ice.scale.setScalar(d.size * 2.4);
    ice.position.y = d.size + 0.1;
    ice.visible = false;
    wrap.add(ice);
    const ink = new THREE.Mesh(inkGeo, inkMat);
    ink.rotation.x = -Math.PI / 2;
    ink.position.y = 0.05;
    ink.scale.setScalar(d.size * 2.2);
    ink.visible = false;
    wrap.add(ink);
    const slow = new THREE.Mesh(slowGeo, slowMat);
    slow.rotation.x = -Math.PI / 2;
    slow.position.y = 0.06;
    slow.scale.setScalar(d.size * 2.2);
    slow.visible = false;
    wrap.add(slow);
    toWorld(x, y, wrap.position);
    this.group.add(wrap);
    return { id, type, wrap, model, bar, fg, w, ice, ink, slow, x, y, fromX: x, fromY: y, toX: x, toY: y, t0: 0, hp: 100, flags: 0, yaw: 0, phase: Math.random() * 6 };
  }

  /** Current interpolated world position of an enemy (for projectiles). */
  worldPos(id) {
    const v = this.views.get(id);
    if (!v) return null;
    return v.wrap.position.clone().setY(ENEMIES[v.type].size * 0.9 + 0.1);
  }

  update(dt, now, t, camera) {
    for (const v of this.views.values()) {
      const k = Math.min(1, (now - v.t0) / 100);
      const nx = v.fromX + (v.toX - v.fromX) * k;
      const ny = v.fromY + (v.toY - v.fromY) * k;
      const dx = nx - v.x, dy = ny - v.y;
      if (dx * dx + dy * dy > 1e-6) v.yawT = Math.atan2(dx, dy);
      v.x = nx; v.y = ny;
      toWorld(nx, ny, v.wrap.position);
      if (v.yawT != null) {
        let d = v.yawT - v.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        v.yaw += d * Math.min(1, dt * 10);
      }
      v.model.rotation.y = v.yaw;
      const frozen = v.flags & 2;
      const speed = frozen ? 0 : (v.flags & 1 ? 4 : 9);
      const ud = v.model.userData;
      v.phase += dt * speed;
      if (ud.tail) ud.tail.rotation.y = Math.sin(v.phase) * 0.5;
      if (ud.wobble === 'bob') v.model.position.y = ENEMIES[v.type].size * 0.9 + 0.1 + Math.sin(v.phase * 0.5) * 0.08;
      if (ud.wobble === 'side') v.model.rotation.z = Math.sin(v.phase) * 0.1;
      if (ud.segs) ud.segs.forEach((s, i) => { s.position.x = Math.sin(v.phase - i * 0.9) * 0.12; });
      if (ud.tents) ud.tents.forEach((tt) => { tt.rotation.x = Math.sin(tt.userData.a) * (1.0 + Math.sin(v.phase * 0.5 + tt.userData.a) * 0.3); });
      v.ice.visible = !!frozen;
      v.ink.visible = !!(v.flags & 4);
      v.slow.visible = !!(v.flags & 1) && !frozen;
      if (v.ink.visible) v.ink.rotation.z += dt;
      // HP bar
      const showBar = v.hp < 100 || ENEMIES[v.type].boss;
      v.bar.visible = showBar;
      if (showBar) {
        v.bar.quaternion.copy(camera.quaternion);
        const f = v.hp / 100;
        v.fg.scale.x = Math.max(0.001, v.w * f);
        v.fg.position.x = -v.w * (1 - f) / 2;
        v.fg.material = f > 0.6 ? barMats.hi : f > 0.3 ? barMats.mid : barMats.lo;
      }
    }
  }
}
