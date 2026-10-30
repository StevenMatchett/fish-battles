// Purchased tank items on the gravel: model, level scale, aura domes (bubbler, seaweed,
// fire coral), ambient animation (bubbles, strand sway, embers, glow pulses).
import * as THREE from 'three';
import { ITEMS, TANK } from '@shared/constants.js';
import { getProp } from '../models.js';
import { addCaustics, globalUniforms } from './shaders.js';

// visual size (larger of width/height) at level 1
const SIZE = { bubbler: 4.6, skull: 5, seaweed: 0, snails: 4.5, filter: 7, chest: 6.5, heater: 8, coral: 5.5, feeder: 4.5, helmet: 7.5, pineapple: 9 };
const AURA = { bubbler: '#7fdcff', seaweed: '#5fe08a', coral: '#ff7a3a' };
const Z = -2.6;

function auraMaterial(color) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: globalUniforms.uTime, uPulse: { value: 0 }, uAlpha: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime; uniform float uPulse; uniform float uAlpha; varying vec2 vUv;
      void main(){
        vec2 p = vUv * 2.0 - 1.0;
        float d = length(p);
        if (d > 1.0 || p.y < -0.02) discard;
        float rim = smoothstep(0.9, 0.985, d) * (1.0 - smoothstep(0.985, 1.0, d));
        float dash = step(0.35, fract(atan(p.y, p.x) * 6.0 - uTime * 0.4));
        float fill = 0.05 + 0.08 * d * d;
        float wave = smoothstep(0.06, 0.0, abs(d - fract(uTime * 0.35))) * 0.12;
        float a = (fill + rim * 0.55 * dash + wave + uPulse * 0.1) * uAlpha;
        gl_FragColor = vec4(uColor + rim * 0.3, a);
      }`,
  });
}

function levelScale(level) {
  return 1 + 0.14 * (Math.max(1, level) - 1);
}

export class ItemRenderer {
  /** @param {{effects:any, onPlaced?:(item, isNew:boolean)=>void}} opts */
  constructor(parent, opts) {
    this.opts = opts;
    this.group = new THREE.Group();
    parent.add(this.group);
    this.recs = new Map(); // id -> rec
    this.primed = false;
    this.mats = new Map();
  }

  reset() {
    for (const r of this.recs.values()) this.remove(r);
    this.recs.clear();
    this.primed = false;
  }

  remove(r) {
    this.group.remove(r.obj);
    if (r.aura) {
      this.group.remove(r.aura);
      r.aura.geometry.dispose();
      r.aura.material.dispose();
    }
  }

  build(it) {
    const key = it.key;
    const def = ITEMS[key];
    const lv = def?.levels?.[Math.min(it.level, def.levels.length) - 1] || {};
    const obj = getProp(key);
    obj.traverse((o) => {
      if (!o.isMesh) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (/glow/i.test(m.name || '')) return; // keep shared glow mats unpatched for pulsing
      if (!this.mats.has(m.uuid)) {
        const mm = m.clone();
        if (!mm.transparent) addCaustics(mm, 0.4, 'top');
        this.mats.set(m.uuid, mm);
      }
      o.material = this.mats.get(m.uuid);
    });
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    let target = SIZE[key] || 5;
    if (key === 'seaweed') target = (lv.radius || 9) * 1.5;
    const s = (target / Math.max(0.01, Math.max(size.x, size.y))) * (key === 'seaweed' ? 1 : levelScale(it.level));
    const wrap = new THREE.Group();
    obj.scale.multiplyScalar(s);
    wrap.add(obj);
    const feeder = key === 'feeder';
    const h = size.y * s;
    wrap.position.set(it.x, feeder ? TANK.H - h * 0.55 : 0, key === 'seaweed' ? Z - 3.5 : Z);
    if (key === 'seaweed') obj.scale.z *= 0.6;
    this.group.add(wrap);
    const strands = [];
    obj.traverse((o) => {
      if (/^strand/i.test(o.name)) {
        o.userData.baseRot = o.rotation.clone();
        strands.push(o);
      }
    });
    const glow = [];
    obj.traverse((o) => {
      if (o.isMesh && /glow/i.test(o.material?.name || '') && !glow.includes(o.material)) {
        o.material.userData.baseEI = o.material.userData.baseEI ?? o.material.emissiveIntensity ?? 1;
        glow.push(o.material);
      }
    });
    let aura = null;
    const r = lv.radius;
    if (AURA[key] && r) {
      aura = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), auraMaterial(AURA[key]));
      aura.position.set(it.x, 0, -0.6);
      aura.renderOrder = 4;
      this.group.add(aura);
    }
    return { id: it.id, key, level: it.level, x: it.x, obj: wrap, inner: obj, strands, glow, aura, radius: r || 0, height: h, top: feeder ? TANK.H : h, acc: 0, born: performance.now() };
  }

  /** Full list from the server ('items' message). */
  setItems(items) {
    const seen = new Set();
    for (const it of items) {
      seen.add(it.id);
      const r = this.recs.get(it.id);
      if (r && r.key === it.key && r.level === it.level && r.x === it.x) continue;
      const isNew = !r;
      if (r) this.remove(r);
      const nr = this.build(it);
      this.recs.set(it.id, nr);
      if (this.primed && this.opts.onPlaced) this.opts.onPlaced(nr, isNew);
    }
    for (const [id, r] of this.recs) {
      if (!seen.has(id)) {
        this.remove(r);
        this.recs.delete(id);
      }
    }
    this.primed = true;
  }

  update(dt, t) {
    const fx = this.opts.effects;
    for (const r of this.recs.values()) {
      const age = (performance.now() - r.born) / 1000;
      // pop-in when placed / levelled
      const pop = age < 0.6 ? 1 + Math.sin((age / 0.6) * Math.PI) * 0.25 : 1;
      r.obj.scale.setScalar(Math.min(1, age * 4) * pop);
      for (let i = 0; i < r.strands.length; i++) {
        const s = r.strands[i];
        s.rotation.z = s.userData.baseRot.z + Math.sin(t * 1.1 + i * 0.7) * 0.16;
        s.rotation.x = s.userData.baseRot.x + Math.cos(t * 0.9 + i * 1.3) * 0.08;
      }
      for (const g of r.glow) g.emissiveIntensity = g.userData.baseEI * (0.7 + 0.45 * Math.sin(t * 3 + r.id));
      if (r.aura) r.aura.material.uniforms.uPulse.value = 0.5 + 0.5 * Math.sin(t * 2 + r.id);
      if (!fx) continue;
      r.acc += dt;
      switch (r.key) {
        case 'bubbler':
          if (Math.random() < dt * (10 + r.level * 6)) fx.bubbles.spawn(r.x + (Math.random() - 0.5) * 1.2, r.height * 0.9, 0.5, 0.35 + Math.random() * 0.35, 3.5);
          break;
        case 'filter':
          if (Math.random() < dt * 8) fx.bubbles.spawn(r.x + 1, r.height, Z + 1, 0.3, 4);
          break;
        case 'helmet':
          if (Math.random() < dt * 2) fx.bubbles.spawn(r.x, r.height, Z + 1, 0.4, 3);
          break;
        case 'coral':
          if (Math.random() < dt * (4 + r.level * 3)) fx.particles.emit(r.x + (Math.random() - 0.5) * 3, r.height * 0.8, 0, { color: Math.random() < 0.5 ? '#ffb347' : '#ff5a1f', speed: 0.8, size: 0.4, life: 1.2, gravity: 2.5 });
          break;
        case 'chest':
          if (Math.random() < dt * 1.5) fx.sparkle(r.x + (Math.random() - 0.5) * 4, r.height * 0.8, '#ffe066', 2);
          break;
        case 'snails':
          r.inner.position.x = Math.sin(t * 0.15 + r.id) * 1.5;
          break;
        case 'skull':
        case 'heater':
          if (Math.random() < dt * 2) fx.particles.emit(r.x, r.height * 0.6, 0, { color: r.key === 'skull' ? '#7dffb0' : '#ffa060', speed: 0.5, size: 0.35, life: 1, gravity: 1.5 });
          break;
        default:
          break;
      }
    }
  }

  /** For labels/minimap. */
  list() {
    return [...this.recs.values()];
  }
}
