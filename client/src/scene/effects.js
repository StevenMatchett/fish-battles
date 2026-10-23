// Visual effects: particles (Points), rising bubbles (InstancedMesh), ping markers,
// eel zaps, the cat paw, the feeding hand and screen shake.
import * as THREE from 'three';
import { TANK, CAT, UNITS, FISH_TYPE } from '@shared/constants.js';
import { getProp, hasModel } from '../models.js';
import { globalUniforms } from './shaders.js';

const _m = new THREE.Matrix4();
const _c = new THREE.Color();

function bubbleTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(32, 32, 18, 32, 32, 31);
  rg.addColorStop(0, 'rgba(200,240,255,0.08)');
  rg.addColorStop(0.75, 'rgba(210,245,255,0.35)');
  rg.addColorStop(0.92, 'rgba(255,255,255,0.9)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg;
  g.beginPath();
  g.arc(32, 32, 31, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.beginPath();
  g.ellipse(22, 21, 7, 4.5, -0.7, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

class Particles {
  constructor(scene, cap = 2500) {
    this.cap = cap;
    this.pos = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 3);
    this.size = new Float32Array(cap);
    this.alpha = new Float32Array(cap);
    this.vel = new Float32Array(cap * 3);
    this.life = new Float32Array(cap);
    this.maxLife = new Float32Array(cap);
    this.baseSize = new Float32Array(cap);
    this.grav = new Float32Array(cap);
    this.drag = new Float32Array(cap);
    this.n = 0;
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('aColor', this.aCol);
    geo.setAttribute('aSize', this.aSize);
    geo.setAttribute('aAlpha', this.aAlpha);
    geo.setDrawRange(0, 0);
    this.uniforms = { uScale: { value: 600 } };
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aColor; attribute float aSize; attribute float aAlpha;
        uniform float uScale; varying vec3 vColor; varying float vAlpha;
        void main() {
          vColor = aColor; vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor; varying float vAlpha;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float d = dot(p, p);
          if (d > 1.0) discard;
          float a = (1.0 - d) * vAlpha;
          gl_FragColor = vec4(vColor + (1.0 - d) * 0.25, a);
        }`,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    scene.add(this.points);
  }

  emit(x, y, z, o = {}) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    const sp = o.speed ?? 4;
    const a = o.angle ?? Math.random() * Math.PI * 2;
    const r = o.exact ? sp : sp * (0.3 + Math.random() * 0.7);
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = Math.cos(a) * r + (o.vx || 0);
    this.vel[i * 3 + 1] = Math.sin(a) * r + (o.vy || 0);
    this.vel[i * 3 + 2] = (Math.random() - 0.5) * sp * 0.5;
    _c.set(o.color || '#ffffff');
    this.col[i * 3] = _c.r;
    this.col[i * 3 + 1] = _c.g;
    this.col[i * 3 + 2] = _c.b;
    const life = (o.life ?? 0.8) * (0.7 + Math.random() * 0.6);
    this.life[i] = life;
    this.maxLife[i] = life;
    this.baseSize[i] = (o.size ?? 0.5) * (0.7 + Math.random() * 0.6);
    this.grav[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 2.5;
  }

  burst(x, y, n, o = {}) {
    for (let k = 0; k < n; k++) this.emit(x + (Math.random() - 0.5) * (o.spread || 0), y + (Math.random() - 0.5) * (o.spread || 0), o.z ?? 1.5, o);
  }

  update(dt) {
    let i = 0;
    while (i < this.n) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        // swap-remove
        const j = --this.n;
        if (i !== j) {
          for (let k = 0; k < 3; k++) {
            this.pos[i * 3 + k] = this.pos[j * 3 + k];
            this.vel[i * 3 + k] = this.vel[j * 3 + k];
            this.col[i * 3 + k] = this.col[j * 3 + k];
          }
          this.life[i] = this.life[j];
          this.maxLife[i] = this.maxLife[j];
          this.baseSize[i] = this.baseSize[j];
          this.grav[i] = this.grav[j];
          this.drag[i] = this.drag[j];
        }
        continue;
      }
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= d;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d + this.grav[i] * dt;
      this.vel[i * 3 + 2] *= d;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.alpha[i] = Math.min(1, t * 2.5);
      this.size[i] = this.baseSize[i] * (0.4 + 0.6 * Math.sqrt(t));
      i++;
    }
    this.points.geometry.setDrawRange(0, this.n);
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSize.needsUpdate = this.aAlpha.needsUpdate = true;
  }
}

class Bubbles {
  constructor(scene, cap = 360) {
    this.cap = cap;
    this.list = [];
    this.mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: bubbleTexture(), transparent: true, depthWrite: false, fog: false }),
      cap,
    );
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  spawn(x, y, z, size = 0.35, vy = 3) {
    if (this.list.length >= this.cap) return;
    this.list.push({ x, y, z, size: size * (0.6 + Math.random() * 0.8), vy: vy * (0.7 + Math.random() * 0.6), ph: Math.random() * 6, life: 0 });
  }

  update(dt, t) {
    let n = 0;
    const out = [];
    for (const b of this.list) {
      b.life += dt;
      b.vy = Math.min(b.vy + dt * 1.5, 7);
      b.y += b.vy * dt;
      b.x += Math.sin(t * 3 + b.ph) * dt * 0.6;
      if (b.y > TANK.H - 0.2) continue;
      out.push(b);
      const s = b.size * Math.min(1, b.life * 4);
      _m.makeScale(s, s, 1).setPosition(b.x, b.y, b.z);
      this.mesh.setMatrixAt(n++, _m);
    }
    this.list = out;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

function ringMaterial(color) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: { uColor: { value: new THREE.Color(color) }, uAlpha: { value: 1 }, uWidth: { value: 0.12 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uAlpha; uniform float uWidth; varying vec2 vUv;
      void main(){
        float d = length(vUv*2.0-1.0);
        float r = smoothstep(1.0-uWidth*2.0, 1.0-uWidth, d) * (1.0 - smoothstep(1.0-uWidth*0.4, 1.0, d));
        if (r <= 0.01) discard;
        gl_FragColor = vec4(uColor + 0.2, r * uAlpha);
      }`,
  });
}

function catColumnMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: globalUniforms.uTime, uAlpha: { value: 0 }, uUrgency: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uAlpha; uniform float uUrgency; varying vec2 vUv;
      void main(){
        float edge = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
        float border = 1.0 - smoothstep(0.0, 0.03, min(vUv.x, 1.0 - vUv.x));
        float stripes = step(0.5, fract((vUv.x * 3.0 + vUv.y * 9.0) - uTime * 1.5));
        float pulse = 0.6 + 0.4 * sin(uTime * (8.0 + uUrgency * 14.0));
        float a = (0.24 + stripes * 0.12) * edge * pulse + border * 0.7;
        gl_FragColor = vec4(1.0, 0.18 + 0.1 * stripes, 0.22, a * uAlpha);
      }`,
  });
}

export class Effects {
  /**
   * @param {THREE.Scene} scene
   * @param {{bubblers: THREE.Vector3[], labelsEl: HTMLElement, project:(x:number,y:number,z:number)=>{x:number,y:number,on:boolean}}} opts
   */
  constructor(scene, opts) {
    this.scene = scene;
    this.opts = opts;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.particles = new Particles(this.group);
    this.bubbles = new Bubbles(this.group);
    this.rings = [];
    this.shakeAmt = 0;
    this.shakeOffset = new THREE.Vector2();
    this.bubbleRushUntil = 0;
    this.time = 0;
    this.bubbleAcc = 0;

    // cat
    this.catCol = new THREE.Mesh(new THREE.PlaneGeometry(1, TANK.H + 8), catColumnMaterial());
    this.catCol.position.set(0, (TANK.H + 8) / 2 - 2, 2.5);
    this.catCol.visible = false;
    this.catCol.renderOrder = 9;
    this.group.add(this.catCol);
    this.paw = this.makePaw();
    this.cat = null; // {x, width, strikeAt, phase}
    this.catLabel = document.createElement('div');
    this.catLabel.className = 'cat-label hidden';
    opts.labelsEl.appendChild(this.catLabel);

    // hand
    this.hand = getProp('hand');
    const hb = new THREE.Box3().setFromObject(this.hand);
    const hs = hb.getSize(new THREE.Vector3());
    // GLB hand: fingertips at y=0, arm up +Y, already in game units. Procedural: scale up.
    const hScale = hasModel('hand') ? 9 / Math.max(0.01, Math.max(hs.x, hs.z, hs.y * 0.6)) : 9 / Math.max(0.01, Math.max(hs.x, hs.y));
    this.handInner = this.hand;
    this.hand = new THREE.Group();
    this.handInner.scale.setScalar(hScale);
    this.hand.add(this.handInner);
    this.hand.visible = false;
    this.group.add(this.hand);
    this.feeding = null;
  }

  makePaw() {
    const p = getProp('paw');
    const box = new THREE.Box3().setFromObject(p);
    const size = box.getSize(new THREE.Vector3());
    const s = (CAT.width * 0.85) / Math.max(0.01, Math.max(size.x, size.z));
    const g = new THREE.Group();
    p.scale.multiplyScalar(s);
    g.add(p);
    // extend the arm far upward so the paw never looks like a floating stump
    g.updateMatrixWorld(true);
    let top = null;
    p.traverse((o) => {
      if (!o.isMesh) return;
      const b = new THREE.Box3().setFromObject(o);
      const sz = b.getSize(new THREE.Vector3());
      const score = sz.y * Math.max(sz.x, sz.z) + b.max.y * 0.5; // the tall arm piece
      if (!top || score > top.score) top = { o, box: b, score };
    });
    if (top) {
      const all = new THREE.Box3().setFromObject(p);
      const r = Math.min(all.getSize(new THREE.Vector3()).x, all.getSize(new THREE.Vector3()).z) * 0.36;
      const mat = Array.isArray(top.o.material) ? top.o.material[0] : top.o.material;
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.05, 80, 20, 1, true), mat);
      const c = all.getCenter(new THREE.Vector3());
      arm.position.set(c.x, all.max.y - 1.5 + 40, c.z);
      g.add(arm);
    }
    g.visible = false;
    this.group.add(g);
    return g;
  }

  setPointScale(viewportHeightPx, fovDeg) {
    this.particles.uniforms.uScale.value = viewportHeightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
  }

  shake(a) {
    this.shakeAmt = Math.max(this.shakeAmt, a);
  }

  // ----------------------------------------------------------- one-shots
  poof(x, y, color, big = false) {
    const n = big ? 46 : 14;
    this.particles.burst(x, y, n, { color, speed: big ? 10 : 6, size: big ? 1.1 : 0.6, life: big ? 1.0 : 0.6, drag: 3 });
    this.particles.burst(x, y, big ? 16 : 5, { color: '#ffffff', speed: big ? 7 : 4, size: big ? 0.8 : 0.45, life: 0.5, drag: 3 });
    for (let i = 0; i < (big ? 14 : 4); i++) this.bubbles.spawn(x + (Math.random() - 0.5) * 2, y + (Math.random() - 0.5) * 2, 1.5, big ? 0.6 : 0.35, 2);
  }

  sparkle(x, y, color = '#fff3a0', n = 6) {
    this.particles.burst(x, y, n, { color, speed: 3.5, size: 0.45, life: 0.45, drag: 3 });
  }

  spawnPuff(x, y) {
    for (let i = 0; i < 6; i++) this.bubbles.spawn(x + (Math.random() - 0.5), y + (Math.random() - 0.5), 1.5, 0.3, 2);
  }

  trail(x, y, dirX) {
    if (Math.random() < 0.6) this.bubbles.spawn(x - dirX * 0.8, y + (Math.random() - 0.5) * 0.6, 1.2, 0.28, 1);
    this.particles.emit(x - dirX * 0.6, y, 1.0, { color: '#d8f6ff', speed: 1, size: 0.4, life: 0.35, vx: -dirX * 3 });
  }

  zap(x, y, range) {
    this.addRing(x, y, '#fff35c', range, 0.3, 0.08);
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2;
      this.particles.emit(x + Math.cos(a) * range * 0.6, y + Math.sin(a) * range * 0.6, 1.5, { color: '#fff7a0', speed: 2, size: 0.35, life: 0.25 });
    }
  }

  ping(x, y, color) {
    this.addRing(x, y, color, 2.6, 0.7, 0.18);
    this.addRing(x, y, '#ffffff', 1.4, 0.5, 0.25, 0.12);
  }

  addRing(x, y, color, radius, life, width, delay = 0) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ringMaterial(color));
    m.material.uniforms.uWidth.value = width;
    m.position.set(x, y, 3);
    m.renderOrder = 12;
    m.scale.setScalar(0.01);
    this.group.add(m);
    this.rings.push({ m, radius, life, t: -delay });
  }

  // ----------------------------------------------------------- events
  catWarn(x, width, warn) {
    this.cat = { x, width, strikeAt: this.time + warn, phase: 'warn', t: 0 };
    this.catCol.visible = true;
    this.catCol.scale.x = width;
    this.catCol.position.x = x;
    this.paw.visible = true;
    this.paw.position.set(x, TANK.H + 40, 2);
    this.catLabel.classList.remove('hidden');
  }

  catStrike(x, width) {
    if (!this.cat) this.catWarn(x, width, 0);
    this.cat.x = x;
    this.cat.phase = 'strike';
    this.cat.t = 0;
    this.catCol.position.x = x;
    this.catCol.scale.x = width;
  }

  feedingTime(duration, x) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    this.feeding = { t: 0, duration: Math.max(2, duration || 8), dir, x0: -dir * (TANK.W / 2 - 10), cx: typeof x === 'number' ? x : null };
    this.hand.visible = true;
  }

  bubbleRush(duration) {
    this.bubbleRushUntil = this.time + (duration || 10);
  }

  clearEvents() {
    this.cat = null;
    this.catCol.visible = false;
    this.paw.visible = false;
    this.catLabel.classList.add('hidden');
    this.feeding = null;
    this.hand.visible = false;
    this.bubbleRushUntil = 0;
  }

  // ----------------------------------------------------------- per frame
  update(dt, t) {
    this.time = t;
    // ambient bubbles
    const rush = this.time < this.bubbleRushUntil;
    this.bubbleAcc += dt * (rush ? 90 : 9);
    while (this.bubbleAcc > 1) {
      this.bubbleAcc -= 1;
      const bs = this.opts.bubblers;
      if (Math.random() < (rush ? 0.5 : 0.75)) {
        const b = bs[Math.floor(Math.random() * bs.length)];
        this.bubbles.spawn(b.x + (Math.random() - 0.5) * 0.8, b.y + 1.2, b.z + 4.5, 0.35 + Math.random() * 0.3, 3);
      } else {
        this.bubbles.spawn(-TANK.W / 2 + Math.random() * TANK.W, 0.5 + Math.random() * (rush ? 20 : 2), -6 + Math.random() * 10, 0.25, 2);
      }
    }

    this.particles.update(dt);
    this.bubbles.update(dt, t);

    // rings
    this.rings = this.rings.filter((r) => {
      r.t += dt;
      if (r.t < 0) return true;
      const k = r.t / r.life;
      if (k >= 1) {
        this.group.remove(r.m);
        r.m.geometry.dispose();
        r.m.material.dispose();
        return false;
      }
      const e = 1 - Math.pow(1 - k, 3);
      r.m.scale.setScalar(Math.max(0.01, r.radius * e));
      r.m.material.uniforms.uAlpha.value = 1 - k;
      return true;
    });

    // cat
    if (this.cat) {
      const c = this.cat;
      const mat = this.catCol.material.uniforms;
      if (c.phase === 'warn') {
        const left = c.strikeAt - this.time;
        mat.uAlpha.value = Math.min(1, mat.uAlpha.value + dt * 4);
        mat.uUrgency.value = 1 - Math.max(0, Math.min(1, left / CAT.warnTime));
        // paw looms above, lowering slowly
        const hover = TANK.H + 14 - (1 - Math.max(0, left) / CAT.warnTime) * 13;
        this.paw.position.set(c.x + Math.sin(t * 3) * 0.6, hover, 2);
        const p = this.opts.project(c.x, TANK.H * 0.6, 2);
        this.catLabel.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
        this.catLabel.textContent = left > 0 ? Math.ceil(left).toString() : '!';
        this.catLabel.classList.toggle('hidden', !p.on);
      } else if (c.phase === 'strike') {
        c.t += dt;
        this.catLabel.classList.add('hidden');
        const down = 0.16, hold = 0.45, up = 0.7;
        let y;
        if (c.t < down) y = TANK.H + 16 - (TANK.H + 16) * (c.t / down) ** 2;
        else if (c.t < down + hold) {
          y = 0;
          if (!c.hit) {
            c.hit = true;
            this.shake(1.6);
            this.particles.burst(c.x, 1, 40, { color: '#e8d8b8', speed: 12, size: 0.7, life: 0.8, gravity: -12, spread: CAT.width * 0.8, z: 2 });
            for (let i = 0; i < 20; i++) this.bubbles.spawn(c.x + (Math.random() - 0.5) * CAT.width, Math.random() * 10, 2, 0.5, 4);
          }
        } else if (c.t < down + hold + up) y = ((c.t - down - hold) / up) ** 2 * (TANK.H + 40);
        else {
          this.clearCat();
          y = null;
        }
        if (y != null) this.paw.position.set(c.x, y, 2);
        mat.uAlpha.value = Math.max(0, mat.uAlpha.value - dt * 3);
      }
    }

    // feeding hand
    if (this.feeding) {
      const f = this.feeding;
      f.t += dt;
      const k = f.t / f.duration;
      if (k >= 1.15) {
        this.feeding = null;
        this.hand.visible = false;
      } else {
        const x = f.cx != null ? f.cx + Math.sin(f.t * 1.3) * 5 : f.x0 + f.dir * k * (TANK.W - 20);
        const appear = Math.min(1, f.t * 2, (f.duration * 1.15 - f.t) * 2);
        this.hand.position.set(x, TANK.H + 8 - appear * 11 + Math.sin(t * 7) * 0.4, 1);
        this.hand.rotation.set(0, f.dir > 0 ? 0 : Math.PI, Math.sin(t * 9) * 0.12 - 0.2);
        if (Math.random() < dt * 30 && k < 1) {
          this.particles.emit(x + f.dir * 3, TANK.H + 2, 1.5, { color: Math.random() < 0.2 ? '#ff9fb0' : '#e0883a', speed: 1, size: 0.4, life: 1.2, gravity: -6, drag: 1 });
        }
      }
    }

    // shake
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.8);
    const s = this.shakeAmt * this.shakeAmt;
    this.shakeOffset.set((Math.random() - 0.5) * s * 1.6, (Math.random() - 0.5) * s * 1.6);
  }

  clearCat() {
    this.cat = null;
    this.catCol.visible = false;
    this.paw.visible = false;
    this.catCol.material.uniforms.uAlpha.value = 0;
  }
}

export const EEL_RANGE = UNITS[FISH_TYPE.EEL].range;
