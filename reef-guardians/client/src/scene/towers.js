// Tower meshes: procedural low-poly models, one look per tower type, on a base ring in the
// owner's role color. Level shows as size + gold pips; broken towers tip over and smoke,
// inked (disabled) towers go dark.
import * as THREE from 'three';
import { ROLES, TOWERS } from '@shared/constants.js';
import { toWorld } from './world.js';

const mats = new Map();
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...opts }));
  return mats.get(key);
}
const glow = (color, i = 0.8) => mat(color, { emissive: color, emissiveIntensity: i });

function mesh(geo, m, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  return o;
}

/** @returns {{root:THREE.Group, head:THREE.Object3D, spin?:THREE.Object3D, sway?:THREE.Object3D[], pulse?:THREE.Object3D}} */
function model(key) {
  const root = new THREE.Group();
  const head = new THREE.Group();
  head.position.y = 0.16;
  root.add(head);
  const r = { root, head };
  switch (key) {
    case 'popper': {
      head.add(mesh(new THREE.DodecahedronGeometry(0.26, 0), mat('#8d969b', { flatShading: true }), 0, 0.2, 0));
      const barrel = mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.4, 8), mat('#5b6468'), 0, 0.3, 0.18);
      barrel.rotation.x = Math.PI / 2.4;
      head.add(barrel);
      head.add(mesh(new THREE.SphereGeometry(0.05, 6, 6), mat('#222'), 0.1, 0.36, 0.12));
      break;
    }
    case 'urchin': {
      const body = mesh(new THREE.SphereGeometry(0.2, 10, 8), mat('#3a1f4d'), 0, 0.12, 0);
      head.position.y = 0.02;
      head.add(body);
      const spikeGeo = new THREE.ConeGeometry(0.03, 0.26, 5);
      for (let i = 0; i < 22; i++) {
        const v = new THREE.Vector3().randomDirection();
        if (v.y < -0.3) v.y = -v.y;
        const s = mesh(spikeGeo, mat('#24102f'));
        s.position.copy(v.clone().multiplyScalar(0.25)).add(new THREE.Vector3(0, 0.12, 0));
        s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
        head.add(s);
      }
      r.spin = head;
      break;
    }
    case 'harpoon': {
      root.add(mesh(new THREE.CylinderGeometry(0.1, 0.18, 0.9, 8), mat('#e8e3d8'), 0, 0.55, 0));
      for (let i = 0; i < 3; i++) root.add(mesh(new THREE.TorusGeometry(0.15 - i * 0.02, 0.025, 6, 12), mat('#ff4d6d'), 0, 0.3 + i * 0.25, 0).rotateX(Math.PI / 2));
      head.position.y = 1.05;
      const shaft = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6), mat('#8a5a3c'), 0, 0, 0.1);
      shaft.rotation.x = Math.PI / 2;
      head.add(shaft);
      const tip = mesh(new THREE.ConeGeometry(0.07, 0.2, 6), mat('#cfd8dc', { metalness: 0.6 }), 0, 0, 0.52);
      tip.rotation.x = Math.PI / 2;
      head.add(tip);
      break;
    }
    case 'cannon': {
      const shell = mesh(new THREE.SphereGeometry(0.32, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('#e9c7a1'), 0, 0.22, 0);
      shell.scale.y = 0.6;
      root.add(shell);
      head.position.y = 0.28;
      const lid = mesh(new THREE.SphereGeometry(0.32, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#d9a679'), 0, 0, -0.05);
      lid.scale.y = 0.5;
      lid.rotation.x = -0.6;
      head.add(lid);
      const barrel = mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.4, 10), mat('#4a4f55', { metalness: 0.5 }), 0, 0.08, 0.2);
      barrel.rotation.x = Math.PI / 2.6;
      head.add(barrel);
      head.add(mesh(new THREE.SphereGeometry(0.08, 8, 6), glow('#fff2c4', 0.4), 0, 0.12, -0.05));
      break;
    }
    case 'bubble': {
      const b = mesh(new THREE.SphereGeometry(0.28, 16, 12), mat('#bdf3ff', { transparent: true, opacity: 0.55, roughness: 0.05 }), 0, 0.36, 0);
      head.add(b);
      for (let i = 0; i < 5; i++) head.add(mesh(new THREE.SphereGeometry(0.06 + Math.random() * 0.05, 8, 6), mat('#e6fbff', { transparent: true, opacity: 0.7 }), (Math.random() - 0.5) * 0.5, 0.15 + Math.random() * 0.5, (Math.random() - 0.5) * 0.5));
      r.pulse = b;
      r.spin = head;
      break;
    }
    case 'zap': {
      const bell = mesh(new THREE.SphereGeometry(0.28, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), glow('#b07cff', 0.7), 0, 0.42, 0);
      bell.scale.y = 0.8;
      head.add(bell);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const t = mesh(new THREE.CylinderGeometry(0.015, 0.01, 0.38, 4), glow('#e2c8ff', 0.6), Math.cos(a) * 0.16, 0.24, Math.sin(a) * 0.16);
        head.add(t);
      }
      r.pulse = bell;
      r.bob = head;
      break;
    }
    case 'oyster': {
      const low = mesh(new THREE.SphereGeometry(0.32, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('#9aa3a8'), 0, 0.14, 0);
      low.scale.y = 0.4;
      root.add(low);
      const hinge = new THREE.Group();
      hinge.position.set(0, 0.14, -0.3);
      const top = mesh(new THREE.SphereGeometry(0.32, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#b5bec2'), 0, 0, 0.3);
      top.scale.y = 0.35;
      hinge.add(top);
      hinge.rotation.x = -0.7;
      root.add(hinge);
      const pearl = mesh(new THREE.SphereGeometry(0.12, 14, 10), glow('#fff6d8', 0.5), 0, 0.22, 0);
      root.add(pearl);
      r.pulse = pearl;
      r.lid = hinge;
      break;
    }
    case 'ink': {
      head.add(mesh(new THREE.SphereGeometry(0.22, 14, 10), mat('#7a4fa8'), 0, 0.32, 0));
      head.add(mesh(new THREE.SphereGeometry(0.05, 8, 6), mat('#fff'), -0.09, 0.38, 0.17));
      head.add(mesh(new THREE.SphereGeometry(0.05, 8, 6), mat('#fff'), 0.09, 0.38, 0.17));
      head.add(mesh(new THREE.SphereGeometry(0.025, 6, 6), mat('#111'), -0.09, 0.38, 0.21));
      head.add(mesh(new THREE.SphereGeometry(0.025, 6, 6), mat('#111'), 0.09, 0.38, 0.21));
      const nozzle = mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.16, 8), mat('#5e3a85'), 0, 0.24, 0.22);
      nozzle.rotation.x = Math.PI / 2;
      head.add(nozzle);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const t = mesh(new THREE.CapsuleGeometry(0.035, 0.18, 3, 6), mat('#7a4fa8'), Math.cos(a) * 0.18, 0.08, Math.sin(a) * 0.18);
        t.rotation.set(Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1);
        head.add(t);
      }
      break;
    }
    case 'kelp': {
      const sway = [];
      const geo = new THREE.PlaneGeometry(0.14, 1, 1, 6);
      geo.translate(0, 0.5, 0);
      for (let i = 0; i < 4; i++) {
        const m = mesh(geo, mat(i % 2 ? '#3ddc97' : '#2fae6e', { side: THREE.DoubleSide }), (Math.random() - 0.5) * 0.3, 0.1, (Math.random() - 0.5) * 0.3);
        m.rotation.y = Math.random() * Math.PI;
        m.userData.phase = Math.random() * 6;
        root.add(m);
        sway.push(m);
      }
      root.add(mesh(new THREE.SphereGeometry(0.08, 8, 6), glow('#b8ffd9', 1), 0, 0.85, 0));
      r.sway = sway;
      break;
    }
    case 'anemone': {
      root.add(mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.2, 12), mat('#ff8fb1'), 0, 0.2, 0));
      const sway = [];
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const rr = i % 2 ? 0.17 : 0.09;
        const t = mesh(new THREE.CapsuleGeometry(0.03, 0.22, 3, 6), mat('#ff5d8f'), Math.cos(a) * rr, 0.42, Math.sin(a) * rr);
        t.add(mesh(new THREE.SphereGeometry(0.04, 6, 6), glow('#ffd1e0', 0.9), 0, 0.14, 0));
        t.userData.phase = a;
        root.add(t);
        sway.push(t);
      }
      r.sway = sway;
      break;
    }
    case 'conch': {
      const pts = [];
      for (let i = 0; i <= 10; i++) pts.push(new THREE.Vector2(Math.sin((i / 10) * Math.PI) * 0.2 * (1 - i / 14), i * 0.07));
      const shell = mesh(new THREE.LatheGeometry(pts, 14), mat('#ffb88a'), 0, 0.12, 0);
      shell.rotation.z = 0.9;
      head.add(shell);
      for (let i = 0; i < 5; i++) head.add(mesh(new THREE.ConeGeometry(0.03, 0.1, 5), mat('#f7e1c8'), -0.05 + i * 0.07, 0.3 + Math.sin(i) * 0.05, 0));
      head.add(mesh(new THREE.TorusGeometry(0.1, 0.03, 6, 12), mat('#fff0e0'), 0.32, 0.36, 0).rotateY(Math.PI / 2));
      r.spin = head;
      break;
    }
    case 'puffer': {
      const body = mesh(new THREE.SphereGeometry(0.26, 14, 10), mat('#f4d35e'), 0, 0.32, 0);
      head.add(body);
      const sp = new THREE.ConeGeometry(0.025, 0.1, 4);
      for (let i = 0; i < 18; i++) {
        const v = new THREE.Vector3().randomDirection();
        const s = mesh(sp, mat('#c9a227'));
        s.position.copy(v.clone().multiplyScalar(0.27)).add(new THREE.Vector3(0, 0.32, 0));
        s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
        head.add(s);
      }
      head.add(mesh(new THREE.SphereGeometry(0.06, 8, 6), mat('#fff'), -0.1, 0.38, 0.2));
      head.add(mesh(new THREE.SphereGeometry(0.06, 8, 6), mat('#fff'), 0.1, 0.38, 0.2));
      head.add(mesh(new THREE.SphereGeometry(0.03, 6, 6), mat('#111'), -0.1, 0.38, 0.25));
      head.add(mesh(new THREE.SphereGeometry(0.03, 6, 6), mat('#111'), 0.1, 0.38, 0.25));
      head.add(mesh(new THREE.TorusGeometry(0.05, 0.02, 6, 10), mat('#d1495b'), 0, 0.27, 0.25));
      r.pulse = body;
      break;
    }
    default:
      head.add(mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), mat('#fff'), 0, 0.2, 0));
  }
  return r;
}

const baseGeo = new THREE.CylinderGeometry(0.4, 0.44, 0.12, 20);
const pipGeo = new THREE.SphereGeometry(0.055, 8, 6);
const smokeGeo = new THREE.SphereGeometry(0.12, 8, 6);
const inkGeo = new THREE.SphereGeometry(0.45, 12, 8);

export class TowerViews {
  constructor(world) {
    this.world = world;
    this.group = new THREE.Group();
    world.scene.add(this.group);
    this.views = new Map(); // id -> view
    this.selected = null;
  }

  sync(towers) {
    const seen = new Set();
    for (const t of towers) {
      seen.add(t.id);
      let v = this.views.get(t.id);
      if (!v || v.key !== t.key) {
        if (v) this.group.remove(v.obj);
        v = this._make(t);
        this.views.set(t.id, v);
        v.pop = 0.0001;
      }
      if (v.level !== t.level) {
        if (v.level) v.pop = 0.0001;
        v.level = t.level;
        this._pips(v, t.level);
      }
      v.data = t;
      v.broken = t.broken;
      v.disabled = t.disabled;
    }
    for (const [id, v] of this.views) {
      if (!seen.has(id)) {
        this.group.remove(v.obj);
        this.views.delete(id);
      }
    }
  }

  _make(t) {
    const obj = new THREE.Group();
    toWorld(t.x + 0.5, t.y + 0.5, obj.position);
    const color = ROLES[t.role]?.color || '#ffffff';
    const def = TOWERS[t.key];
    if (!def.onPath) {
      const base = new THREE.Mesh(baseGeo, mat(color, { roughness: 0.4 }));
      base.position.y = 0.06;
      base.castShadow = base.receiveShadow = true;
      obj.add(base);
    } else {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.42, 20), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.04;
      obj.add(ring);
    }
    const m = model(t.key);
    obj.add(m.root);
    const pips = new THREE.Group();
    obj.add(pips);
    const smoke = new THREE.Group();
    for (let i = 0; i < 3; i++) smoke.add(new THREE.Mesh(smokeGeo, new THREE.MeshBasicMaterial({ color: '#333', transparent: true, opacity: 0.4, depthWrite: false })));
    smoke.visible = false;
    obj.add(smoke);
    const ink = new THREE.Mesh(inkGeo, new THREE.MeshBasicMaterial({ color: '#120a1e', transparent: true, opacity: 0.6, depthWrite: false }));
    ink.position.y = 0.3;
    ink.visible = false;
    obj.add(ink);
    obj.userData.id = t.id;
    this.group.add(obj);
    return { id: t.id, key: t.key, obj, m, pips, smoke, ink, level: 0, aim: 0, aimT: 0, kick: 0, pop: 0, phase: Math.random() * 6 };
  }

  _pips(v, level) {
    v.pips.clear();
    for (let i = 1; i < level; i++) {
      const p = new THREE.Mesh(pipGeo, glow('#ffd23f', 0.6));
      p.position.set(-0.32 + (i - 1) * 0.14, 0.14, 0.34);
      v.pips.add(p);
    }
  }

  /** A tower fired at world point (wx, wz). */
  fired(id, wx, wz) {
    const v = this.views.get(id);
    if (!v) return null;
    v.aimT = Math.atan2(wx - v.obj.position.x, wz - v.obj.position.z);
    v.kick = 1;
    const p = v.obj.position.clone();
    p.y = TOWERS[v.key].kind === 'shot' && v.key === 'harpoon' ? 1.05 : 0.5;
    return p;
  }

  posOf(id) {
    const v = this.views.get(id);
    return v ? v.obj.position : null;
  }

  update(dt, t) {
    for (const v of this.views.values()) {
      const lv = 1 + (v.level - 1) * 0.12;
      if (v.pop > 0) {
        v.pop = Math.min(1, v.pop + dt * 4);
        const s = lv * (1 + Math.sin(v.pop * Math.PI) * 0.25) * Math.min(1, 0.4 + v.pop);
        v.m.root.scale.setScalar(s);
        if (v.pop >= 1) v.pop = 0;
      } else v.m.root.scale.setScalar(lv);
      // aim
      let d = v.aimT - v.aim;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      v.aim += d * Math.min(1, dt * 12);
      if (!v.m.spin && !v.m.sway) v.m.head.rotation.y = v.aim;
      if (v.m.spin) v.m.spin.rotation.y += dt * 0.6;
      if (v.m.sway) for (const s of v.m.sway) s.rotation.z = Math.sin(t * 1.6 + s.userData.phase) * 0.2;
      if (v.m.bob) v.m.bob.position.y = 0.16 + Math.sin(t * 2 + v.phase) * 0.05;
      if (v.m.pulse) v.m.pulse.scale.setScalar(1 + Math.sin(t * 3 + v.phase) * 0.05 + v.kick * 0.25);
      if (v.m.lid) v.m.lid.rotation.x = -0.5 - Math.sin(t * 0.8 + v.phase) * 0.25;
      v.kick = Math.max(0, v.kick - dt * 6);
      v.m.head.position.z = -v.kick * 0.06;
      // broken / disabled
      v.m.root.rotation.z = v.broken ? 0.5 : 0;
      v.smoke.visible = v.broken;
      if (v.broken) {
        v.smoke.children.forEach((s, i) => {
          const k = (t * 0.6 + i / 3) % 1;
          s.position.set(Math.sin(i * 2 + t) * 0.1, 0.4 + k * 0.9, 0);
          s.scale.setScalar(0.6 + k * 1.4);
          s.material.opacity = 0.45 * (1 - k);
        });
      }
      v.ink.visible = v.disabled;
      if (v.disabled) v.ink.scale.setScalar(1 + Math.sin(t * 4) * 0.05);
    }
  }

  /** Tower id under a tile, if any. */
  at(tx, ty) {
    for (const v of this.views.values()) if (v.data && v.data.x === tx && v.data.y === ty) return v.data;
    return null;
  }
}

/** A ghost preview of a tower for placement. */
export function ghostModel(key) {
  const m = model(key);
  m.root.traverse((o) => {
    if (o.isMesh) {
      o.material = o.material.clone();
      o.material.transparent = true;
      o.material.opacity = 0.55;
      o.castShadow = false;
    }
  });
  return m.root;
}
