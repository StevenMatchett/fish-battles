// Visual effects: particles (Points), rising bubbles, textured sprites (heal pluses, stun
// stars, ink clouds), rings/shockwaves, ability VFX, the cat paw and screen shake.
import * as THREE from 'three';
import { TANK, CAT } from '@shared/constants.js';
import { getProp } from '../models.js';
import { globalUniforms } from './shaders.js';

const _m = new THREE.Matrix4();
const _c = new THREE.Color();

export function bubbleTexture() {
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
  constructor(scene, cap = 600) {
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


function canvasTex(draw, size = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const TEX = {
  plus: () => canvasTex((g, s) => {
    g.fillStyle = '#1f7a3a';
    g.fillRect(s * 0.34, s * 0.08, s * 0.32, s * 0.84);
    g.fillRect(s * 0.08, s * 0.34, s * 0.84, s * 0.32);
    g.fillStyle = '#6dff8f';
    g.fillRect(s * 0.39, s * 0.13, s * 0.22, s * 0.74);
    g.fillRect(s * 0.13, s * 0.39, s * 0.74, s * 0.22);
  }),
  star: () => canvasTex((g, s) => {
    g.translate(s / 2, s / 2);
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const r = (i % 2 ? 0.2 : 0.46) * s;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
    g.fillStyle = '#ffe14d';
    g.strokeStyle = '#a86a00';
    g.lineWidth = s * 0.06;
    g.fill();
    g.stroke();
  }),
  cloud: () => canvasTex((g, s) => {
    for (let i = 0; i < 9; i++) {
      const x = s * (0.3 + Math.random() * 0.4), y = s * (0.3 + Math.random() * 0.4), r = s * (0.18 + Math.random() * 0.15);
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(20,10,35,0.85)');
      rg.addColorStop(1, 'rgba(20,10,35,0)');
      g.fillStyle = rg;
      g.fillRect(0, 0, s, s);
    }
  }, 128),
  glow: () => canvasTex((g, s) => {
    const rg = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    rg.addColorStop(0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, s, s);
  }),
  sparkle: () => canvasTex((g, s) => {
    g.translate(s / 2, s / 2);
    g.fillStyle = '#ffffff';
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = (i % 2 ? 0.08 : 0.48) * s;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.fill();
  }),
};

/** Instanced textured billboards with simple physics. */
class Sprites {
  constructor(scene, tex, { cap = 200, additive = false, order = 9, depthTest = true } = {}) {
    this.list = [];
    this.cap = cap;
    const geo = new THREE.PlaneGeometry(1, 1);
    this.alpha = new Float32Array(cap);
    this.aAlpha = new THREE.InstancedBufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aAlpha', this.aAlpha);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uMap: { value: tex } },
      vertexShader: /* glsl */ `
        attribute float aAlpha; varying vec2 vUv; varying float vA; varying vec3 vC;
        void main(){
          vUv = uv; vA = aAlpha;
          #ifdef USE_INSTANCING_COLOR
            vC = instanceColor;
          #else
            vC = vec3(1.0);
          #endif
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; varying vec2 vUv; varying float vA; varying vec3 vC;
        void main(){
          vec4 t = texture2D(uMap, vUv);
          gl_FragColor = vec4(t.rgb * vC, t.a * vA);
        }`,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < cap; i++) this.mesh.setColorAt(i, new THREE.Color(1, 1, 1));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  /** o: {vx, vy, size, life, grow, spin, color, alpha, z, fadeIn, drag} */
  spawn(x, y, o = {}) {
    if (this.list.length >= this.cap) this.list.shift();
    this.list.push({ x, y, z: o.z ?? 3, vx: o.vx || 0, vy: o.vy || 0, size: o.size ?? 1, grow: o.grow ?? 0, life: 0, max: o.life ?? 1, spin: o.spin || 0, rot: Math.random() * 6, color: new THREE.Color(o.color || '#ffffff'), alpha: o.alpha ?? 1, fadeIn: o.fadeIn ?? 0.08, drag: o.drag ?? 1.5 });
  }

  update(dt) {
    let n = 0;
    this.list = this.list.filter((p) => {
      p.life += dt;
      if (p.life >= p.max) return false;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy *= d;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
      const k = p.life / p.max;
      const a = Math.min(1, p.life / Math.max(0.001, p.fadeIn)) * (k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1) * p.alpha;
      const s = Math.max(0.01, p.size + p.grow * p.life);
      _m.makeRotationZ(p.rot).scale(_v3.set(s, s, 1)).setPosition(p.x, p.y, p.z);
      this.mesh.setMatrixAt(n, _m);
      this.mesh.setColorAt(n, p.color);
      this.alpha[n] = a;
      n++;
      return true;
    });
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.aAlpha.needsUpdate = true;
  }

  clear() {
    this.list = [];
  }
}
const _v3 = new THREE.Vector3();

function streakMaterial(color) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uAlpha: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uAlpha; varying vec2 vUv;
      void main(){
        float across = 1.0 - abs(vUv.y * 2.0 - 1.0);
        float along = smoothstep(0.0, 0.25, vUv.x) * (0.4 + 0.6 * vUv.x);
        float a = pow(across, 1.5) * along * uAlpha;
        gl_FragColor = vec4((uColor + across * 0.6) * a, 1.0);
      }`,
  });
}

function domeMaterial(color) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color(color) }, uAlpha: { value: 1 }, uTime: globalUniforms.uTime },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uAlpha; uniform float uTime; varying vec2 vUv;
      void main(){
        float d = length(vUv * 2.0 - 1.0);
        if (d > 1.0) discard;
        float a = (smoothstep(0.55, 1.0, d) * 0.55 + 0.08) * uAlpha;
        gl_FragColor = vec4(uColor + 0.15, a);
      }`,
  });
}

export { Sprites };

export class Effects {
  /**
   * @param {THREE.Scene} scene
   * @param {{labelsEl: HTMLElement, project:(x:number,y:number,z:number)=>{x:number,y:number,on:boolean}}} opts
   */
  constructor(scene, opts) {
    this.scene = scene;
    this.opts = opts;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.particles = new Particles(this.group);
    this.bubbles = new Bubbles(this.group);
    this.plus = new Sprites(this.group, TEX.plus(), { cap: 120, order: 14 });
    this.stars = new Sprites(this.group, TEX.sparkle(), { cap: 200, additive: true, order: 14 });
    this.clouds = new Sprites(this.group, TEX.cloud(), { cap: 80, order: 25, depthTest: false });
    this.glows = new Sprites(this.group, TEX.glow(), { cap: 80, additive: true, order: 13 });
    this.rings = [];
    this.streaks = [];
    this.bolts = [];
    this.inks = [];
    this.shakeAmt = 0;
    this.shakeOffset = new THREE.Vector2();
    this.time = 0;
    this.bubbleAcc = 0;
    this.murk = 0;

    this.catCol = new THREE.Mesh(new THREE.PlaneGeometry(1, TANK.H + 8), catColumnMaterial());
    this.catCol.position.set(0, (TANK.H + 8) / 2 - 2, 2.5);
    this.catCol.visible = false;
    this.catCol.renderOrder = 9;
    this.group.add(this.catCol);
    this.paw = this.makePaw();
    this.cat = null;
    this.catLabel = document.createElement('div');
    this.catLabel.className = 'cat-label hidden';
    opts.labelsEl.appendChild(this.catLabel);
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

  /** Enemy death: gooey splat in the enemy's colors. */
  splat(x, y, color, size = 1) {
    this.particles.burst(x, y, Math.round(16 * size), { color, speed: 7 * Math.sqrt(size), size: 0.7 * Math.sqrt(size), life: 0.7, drag: 3, gravity: -4 });
    this.particles.burst(x, y, 6, { color: '#ffffff', speed: 5, size: 0.5, life: 0.4, drag: 3 });
    this.glows.spawn(x, y, { size: 2 * size, grow: 6 * size, life: 0.3, color: '#ffffff', alpha: 0.6 });
    for (let i = 0; i < 3 + size * 3; i++) this.bubbles.spawn(x + (Math.random() - 0.5) * 2 * size, y + (Math.random() - 0.5) * 2 * size, 1.5, 0.4, 2);
  }

  hit(x, y, color = '#ffffff') {
    this.particles.burst(x, y, 4, { color, speed: 5, size: 0.4, life: 0.25, drag: 4 });
  }

  sparkle(x, y, color = '#fff3a0', n = 6) {
    this.particles.burst(x, y, n, { color, speed: 3.5, size: 0.45, life: 0.45, drag: 3 });
  }

  /** Twinkling "scrub me" glints on a grime patch. */
  glint(x, y) {
    this.stars.spawn(x, y, { size: 0.9, grow: -0.6, life: 0.7, spin: 3, color: '#fffbd0', z: 2.5 });
  }

  /** Cleaning: soapy bubbles and suds. */
  scrub(x, y) {
    if (Math.random() < 0.5) this.bubbles.spawn(x + (Math.random() - 0.5) * 1.5, y + (Math.random() - 0.5), 1.6, 0.3, 2.5);
    this.particles.emit(x + (Math.random() - 0.5) * 1.6, y + (Math.random() - 0.5) * 1.2, 1.8, { color: Math.random() < 0.5 ? '#ffffff' : '#bff7ff', speed: 2, size: 0.45, life: 0.5, gravity: 2 });
  }

  heal(x, y, n = 3) {
    for (let i = 0; i < n; i++) this.plus.spawn(x + (Math.random() - 0.5) * 2, y + Math.random(), { vy: 3 + Math.random() * 2, size: 0.8, life: 1.1, drag: 0.5 });
  }

  spawnPuff(x, y) {
    for (let i = 0; i < 8; i++) this.bubbles.spawn(x + (Math.random() - 0.5) * 1.5, y + (Math.random() - 0.5) * 1.5, 1.5, 0.35, 2);
    this.glows.spawn(x, y, { size: 2, grow: 10, life: 0.45, color: '#bff7ff', alpha: 0.6 });
  }

  trail(x, y, dirX) {
    if (Math.random() < 0.6) this.bubbles.spawn(x - dirX * 0.8, y + (Math.random() - 0.5) * 0.6, 1.2, 0.28, 1);
    this.particles.emit(x - dirX * 0.6, y, 1.0, { color: '#d8f6ff', speed: 1, size: 0.4, life: 0.35, vx: -dirX * 3 });
  }

  zap(x, y, range) {
    this.addRing(x, y, '#fff35c', range, 0.3, 0.08);
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * Math.PI * 2;
      this.bolt(x, y, x + Math.cos(a) * range, y + Math.sin(a) * range, '#fff35c', 0.18);
    }
  }

  ping(x, y, color) {
    this.addRing(x, y, color, 2.6, 0.7, 0.18);
    this.addRing(x, y, '#ffffff', 1.4, 0.5, 0.25, 0.12);
  }

  addRing(x, y, color, radius, life, width, delay = 0, z = 3) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ringMaterial(color));
    m.material.uniforms.uWidth.value = width;
    m.position.set(x, y, z);
    m.renderOrder = 12;
    m.scale.setScalar(0.01);
    this.group.add(m);
    this.rings.push({ m, radius, life, t: -delay });
  }

  /** Expanding filled dome flash (puff / nova / scrub areas). */
  addDome(x, y, color, radius, life = 0.5) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), domeMaterial(color));
    m.position.set(x, y, 2.8);
    m.renderOrder = 11;
    m.scale.setScalar(0.01);
    this.group.add(m);
    this.rings.push({ m, radius, life, t: 0 });
  }

  /** Glowing line from a to b. */
  streak(x0, y0, x1, y1, color, width = 2, life = 0.45) {
    const len = Math.hypot(x1 - x0, y1 - y0) || 0.01;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0.5, 0, 0);
    const m = new THREE.Mesh(geo, streakMaterial(color));
    m.position.set(x0, y0, 2.5);
    m.rotation.z = Math.atan2(y1 - y0, x1 - x0);
    m.scale.set(len, width, 1);
    m.renderOrder = 12;
    this.group.add(m);
    this.streaks.push({ m, t: 0, life });
  }

  /** Jagged lightning bolt. */
  bolt(x0, y0, x1, y1, color = '#fff35c', life = 0.22) {
    const pts = [];
    const n = 7;
    const dx = x1 - x0, dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const j = i === 0 || i === n ? 0 : (Math.random() - 0.5) * len * 0.18;
      pts.push(new THREE.Vector3(x0 + dx * k + nx * j, y0 + dy * k + ny * j, 2.6));
    }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, depthWrite: false, fog: false }));
    line.renderOrder = 13;
    this.group.add(line);
    this.bolts.push({ m: line, t: 0, life });
  }

  /** Octopus ink: a dark cloud that lingers. */
  ink(x, y, radius, duration) {
    const n = Math.max(6, Math.round(radius * 1.2));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * radius * 0.6;
      this.clouds.spawn(x + Math.cos(a) * r, y + Math.sin(a) * r, { size: radius * (0.9 + Math.random() * 0.6), grow: 0.6, life: duration, fadeIn: 0.4, spin: (Math.random() - 0.5) * 0.3, z: 5 + Math.random(), drag: 0, vx: (Math.random() - 0.5), vy: (Math.random() - 0.5) * 0.5, color: '#ffffff' });
    }
    this.particles.burst(x, y, 20, { color: '#2a1a3a', speed: 8, size: 1.0, life: 0.8, drag: 3 });
  }

  /** Tentacle slam: shockwave ring + dust. */
  slam(x, y, radius) {
    this.addRing(x, y, '#ffdd99', radius, 0.6, 0.14);
    this.addRing(x, y, '#ffffff', radius * 0.6, 0.45, 0.2, 0.08);
    this.addDome(x, y, '#ff9966', radius, 0.4);
    this.particles.burst(x, y, 30, { color: '#e8d8b8', speed: 12, size: 0.8, life: 0.7, drag: 3, spread: 2 });
    this.shake(1.1);
  }

  /**
   * Ability VFX for everyone.
   * @param {string} kind barrage|puff|lance|nova|scrub
   * @param {{x,y,tx,ty,color,def}} a def = CLASSES[cls].ability
   */
  ability(kind, a) {
    const { x, y, tx, ty } = a;
    const def = a.def || {};
    const ang = Math.atan2(ty - y, tx - x);
    switch (kind) {
      case 'barrage': {
        const spread = def.spread || 0.6;
        for (let i = -2; i <= 2; i++) {
          const aa = ang + (i / 2) * spread * 0.5;
          this.particles.burst(x + Math.cos(aa) * 1.5, y + Math.sin(aa) * 1.5, 4, { color: '#bff7ff', speed: 9, angle: aa, size: 0.5, life: 0.35, drag: 4 });
        }
        this.addRing(x, y, '#9be8ff', 3, 0.35, 0.2);
        break;
      }
      case 'puff': {
        const r = def.radius || 8;
        this.addDome(x, y, '#ffe27a', r, 0.5);
        this.addRing(x, y, '#ffffff', r, 0.5, 0.1);
        for (let i = 0; i < 24; i++) {
          const aa = (i / 24) * Math.PI * 2;
          this.particles.emit(x, y, 2, { color: '#fff2c4', speed: r * 2.2, angle: aa, size: 0.5, life: 0.4, exact: true, drag: 4 });
        }
        this.shake(0.4);
        break;
      }
      case 'lance': {
        this.streak(x, y, tx, ty, '#9fd8ff', 2.4, 0.5);
        this.streak(x, y, tx, ty, '#ffffff', 0.8, 0.35);
        const len = Math.hypot(tx - x, ty - y);
        for (let i = 0; i < len; i += 1.5) {
          const k = i / Math.max(1, len);
          this.particles.emit(x + (tx - x) * k, y + (ty - y) * k, 2, { color: '#dff4ff', speed: 2, size: 0.5, life: 0.5 });
        }
        break;
      }
      case 'nova': {
        const r = def.radius || 11;
        this.addDome(x, y, '#fff35c', r, 0.45);
        this.addRing(x, y, '#fff35c', r, 0.5, 0.12);
        this.addRing(x, y, '#ffffff', r * 0.7, 0.4, 0.15, 0.06);
        for (let i = 0; i < 8; i++) {
          const aa = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
          this.bolt(x, y, x + Math.cos(aa) * r, y + Math.sin(aa) * r, i % 2 ? '#ffffff' : '#fff35c', 0.3);
        }
        this.shake(0.5);
        break;
      }
      case 'scrub': {
        const r = def.radius || 12;
        this.addDome(x, y, '#7dffb0', r, 0.6);
        this.addRing(x, y, '#c8ffe0', r, 0.6, 0.1);
        for (let i = 0; i < 40; i++) {
          const aa = Math.random() * Math.PI * 2;
          const rr = Math.random() * r;
          this.stars.spawn(x + Math.cos(aa) * rr, y + Math.sin(aa) * rr, { size: 0.9 + Math.random() * 0.6, grow: -1, life: 0.6 + Math.random() * 0.4, spin: 4, color: '#e8fff0' });
          if (i % 2) this.bubbles.spawn(x + Math.cos(aa) * rr, y + Math.sin(aa) * rr, 1.6, 0.4, 3);
        }
        break;
      }
      default:
        this.ping(x, y, a.color || '#ffffff');
    }
  }

  // ----------------------------------------------------------- events
  catWarn(x, width, warn) {
    this.cat = { x, width, strikeAt: this.time + warn, warn, phase: 'warn', t: 0 };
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

  clearEvents() {
    this.clearCat();
    this.catLabel.classList.add('hidden');
    this.clouds.clear();
  }

  // ----------------------------------------------------------- per frame
  update(dt, t) {
    this.time = t;
    // ambient bubbles from the gravel (+ murky gunk motes when the water is dirty)
    this.bubbleAcc += dt * 7;
    while (this.bubbleAcc > 1) {
      this.bubbleAcc -= 1;
      this.bubbles.spawn(-TANK.W / 2 + Math.random() * TANK.W, 0.5 + Math.random() * 2, -6 + Math.random() * 10, 0.25, 2);
    }
    if (this.murk > 0.05 && Math.random() < dt * 40 * this.murk) {
      this.particles.emit(this.opts.viewX() + (Math.random() - 0.5) * 60, Math.random() * TANK.H, -2 + Math.random() * 6, { color: Math.random() < 0.5 ? '#6b7a2a' : '#5a4a22', speed: 0.3, size: 0.35 + Math.random() * 0.3, life: 3, drag: 0.2 });
    }

    this.particles.update(dt);
    this.bubbles.update(dt, t);
    this.plus.update(dt);
    this.stars.update(dt);
    this.clouds.update(dt);
    this.glows.update(dt);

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
    const fade = (list) => list.filter((s) => {
      s.t += dt;
      const k = s.t / s.life;
      if (k >= 1) {
        this.group.remove(s.m);
        s.m.geometry.dispose();
        s.m.material.dispose();
        return false;
      }
      if (s.m.material.uniforms) s.m.material.uniforms.uAlpha.value = 1 - k * k;
      else s.m.material.opacity = 1 - k;
      return true;
    });
    this.streaks = fade(this.streaks);
    this.bolts = fade(this.bolts);

    // cat
    if (this.cat) {
      const c = this.cat;
      const mat = this.catCol.material.uniforms;
      if (c.phase === 'warn') {
        const left = c.strikeAt - this.time;
        mat.uAlpha.value = Math.min(1, mat.uAlpha.value + dt * 4);
        mat.uUrgency.value = 1 - Math.max(0, Math.min(1, left / (c.warn || CAT.warnTime)));
        const hover = TANK.H + 14 - (1 - Math.max(0, left) / (c.warn || CAT.warnTime)) * 13;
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

    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.8);
    const s = this.shakeAmt * this.shakeAmt;
    this.shakeOffset.set((Math.random() - 0.5) * s * 1.6, (Math.random() - 0.5) * s * 1.6);
  }

  clearCat() {
    this.cat = null;
    this.catCol.visible = false;
    this.paw.visible = false;
    this.catCol.material.uniforms.uAlpha.value = 0;
    this.catLabel.classList.add('hidden');
  }
}
