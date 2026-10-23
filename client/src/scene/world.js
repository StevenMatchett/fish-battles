// Renderer, camera and the composition of all scene modules.
import * as THREE from 'three';
import { TANK, FISH_TYPE, COLORS, HATS, NEUTRAL } from '@shared/constants.js';
import { Tank } from './tank.js';
import { Zones } from './zones.js';
import { FishRenderer } from './fish.js';
import { FoodRenderer } from './food.js';
import { Effects } from './effects.js';
import { Labels } from './labels.js';
import { globalUniforms } from './shaders.js';

const FOV = 40;
const VIEW_W = TANK.W / 3;

export class World {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {HTMLElement} labelsEl
   * @param {{colorOf, hatOf, nameOf, isAlly, you, onDeath, onSpawn, onAttack}} hooks
   */
  constructor(canvas, labelsEl, hooks) {
    this.canvas = canvas;
    this.hooks = hooks;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.maxDpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = this.maxDpr;
    this.renderer.setPixelRatio(this.dpr);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 400);
    this.camPos = new THREE.Vector2(0, TANK.H / 2);
    this.mode = 'attract';
    this.ambient = makeAmbient();
    this.overrideScene = null; // podium

    this.tank = new Tank(this.scene);
    const colorOf = (slot) => (this.mode === 'attract' ? COLORS[slot % COLORS.length] : hooks.colorOf(slot));
    const hatOf = (slot) => (this.mode === 'attract' ? HATS[(slot * 5 + 1) % HATS.length] : hooks.hatOf(slot));
    this.zones = new Zones(this.scene, colorOf);
    this.fish = new FishRenderer(this.scene, {
      colorOf,
      hatOf,
      onDeath: (rec) => this.mode !== 'attract' && hooks.onDeath && hooks.onDeath(rec),
      onSpawn: (rec) => {
        this.effects.spawnPuff(rec.x, rec.y);
        if (this.mode !== 'attract' && hooks.onSpawn) hooks.onSpawn(rec);
      },
      onTrail: (rec) => this.effects.trail(rec.renderX ?? rec.x, rec.renderY ?? rec.y, Math.cos(rec.yaw) >= 0 ? 1 : -1),
      onAttack: (rec) => {
        if (rec.type === FISH_TYPE.EEL) this.effects.zap(rec.renderX ?? rec.x, rec.renderY ?? rec.y, 4.5);
        if (hooks.onAttack) hooks.onAttack(rec);
      },
    });
    this.food = new FoodRenderer(this.scene);
    this.labels = new Labels(labelsEl, (x, y, z) => this.project(x, y, z), {
      nameOf: (s) => (this.mode === 'attract' ? '' : hooks.nameOf(s)),
      colorOf,
      isAlly: (s) => (this.mode === 'attract' ? false : hooks.isAlly(s)),
      you: () => (this.mode === 'attract' ? -1 : hooks.you()),
    });
    this.effects = new Effects(this.scene, {
      bubblers: this.tank.bubblerPositions,
      labelsEl,
      project: (x, y, z) => this.project(x, y, z),
    });
    this.labels.setVisible(false);
    this._v = new THREE.Vector3();
    this.frameTimes = [];
    this.lastDprChange = 0;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.fish.reset();
    this.food.reset();
    this.labels.clear();
    this.effects.clearEvents();
    this.zones.reset();
    this.labels.setVisible(mode === 'game');
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.effects.setPointScale(h * this.dpr, FOV);
    const tanH = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const dW = VIEW_W / 2 / (tanH * this.camera.aspect);
    const dH = (TANK.H + 8) / 2 / tanH;
    this.camDist = Math.min(dW, dH);
    this.halfH = this.camDist * tanH;
    this.halfW = this.halfH * this.camera.aspect;
    if (this.onResize) this.onResize(w, h);
  }

  clampCam(x, y) {
    const minX = -TANK.W / 2 - 3 + this.halfW;
    const maxX = TANK.W / 2 + 3 - this.halfW;
    const minY = -3 + this.halfH;
    const maxY = TANK.H + 2.5 - this.halfH;
    return [minX > maxX ? 0 : Math.max(minX, Math.min(maxX, x)), minY > maxY ? TANK.H / 2 : Math.max(minY, Math.min(maxY, y))];
  }

  /** world -> CSS pixels */
  project(x, y, z = 0) {
    const v = this._v.set(x, y, z).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.width, y: (-v.y * 0.5 + 0.5) * this.height, on: v.z < 1 && v.x > -1.2 && v.x < 1.2 && v.y > -1.3 && v.y < 1.3 };
  }

  /** CSS pixels -> world point on the z=0 plane */
  screenToWorld(px, py) {
    const nx = (px / this.width) * 2 - 1;
    const ny = -((py / this.height) * 2 - 1);
    const tanH = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const d = this.camera.position.z;
    return { x: this.camera.position.x + nx * tanH * this.camera.aspect * d, y: this.camera.position.y + ny * tanH * d };
  }

  /**
   * @param {number} dt
   * @param {number} t seconds
   * @param {{fish, food, zones}|null} frame interpolated world (game mode)
   * @param {{x:number,y:number}|null} follow camera target
   */
  update(dt, t, frame, follow, onFoodGone) {
    globalUniforms.uTime.value = t;
    let fishList, foodList;
    if (this.mode === 'attract') {
      this.ambient.update(dt, t);
      fishList = this.ambient.fish;
      foodList = this.ambient.food;
      const cx = Math.sin(t * 0.05) * (TANK.W / 2 - this.halfW);
      follow = { x: cx, y: TANK.H * 0.42 };
    } else if (frame) {
      fishList = frame.fish;
      foodList = frame.food;
      this.zones.setState(frame.zones);
    } else {
      fishList = [];
      foodList = [];
    }
    this.fish.update(fishList, dt, t);
    this.food.update(foodList, dt, t, onFoodGone, (f, r) => this.effects.sparkle(f.x + (Math.random() - 0.5) * r * 3, f.y + (Math.random() - 0.5) * r * 3, '#fff3a0', 1));
    this.zones.update(dt);
    this.effects.update(dt, t);

    if (follow) {
      const [tx, ty] = this.clampCam(follow.x, follow.y);
      const k = 1 - Math.exp(-dt * (this.mode === 'attract' ? 1 : 4.5));
      if (follow.snap) this.camPos.set(tx, ty);
      else {
        this.camPos.x += (tx - this.camPos.x) * k;
        this.camPos.y += (ty - this.camPos.y) * k;
      }
    }
    const [cx, cy] = this.clampCam(this.camPos.x, this.camPos.y);
    this.camPos.set(cx, cy);
    this.camera.position.set(cx + this.effects.shakeOffset.x, cy + this.effects.shakeOffset.y, this.camDist);
    this.camera.lookAt(cx + this.effects.shakeOffset.x, cy + this.effects.shakeOffset.y, 0);
    this.camera.updateMatrixWorld();
    if (this.mode === 'game') this.labels.update(dt, this.fish.leaders, frame ? frame.zones : null);
  }

  render(dt) {
    if (this.overrideScene) {
      this.overrideScene.render(this.renderer, dt);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.adaptQuality(dt);
  }

  adaptQuality(dt) {
    this.frameTimes.push(dt);
    if (this.frameTimes.length < 90) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes.length = 0;
    const now = performance.now();
    if (now - this.lastDprChange < 3000) return;
    if (avg > 1 / 45 && this.dpr > 1) {
      this.dpr = Math.max(1, this.dpr - 0.25);
      this.lastDprChange = now;
      this.resize();
    } else if (avg < 1 / 58 && this.dpr < this.maxDpr) {
      this.dpr = Math.min(this.maxDpr, this.dpr + 0.25);
      this.lastDprChange = now;
      this.resize();
    }
  }

  get viewRect() {
    return { x: this.camPos.x, y: this.camPos.y, hw: this.halfW, hh: this.halfH };
  }
}

// ---------------------------------------------------------------- ambient attract-mode fish
function makeAmbient() {
  const fish = [];
  const food = [];
  const n = 26;
  const actors = [];
  for (let i = 0; i < n; i++) {
    const type = i < 8 ? FISH_TYPE.LEADER : 1 + (i % 4);
    actors.push({
      id: 60000 + i,
      ownerIdx: i % 12,
      type,
      x0: -TANK.W / 2 + Math.random() * TANK.W,
      y0: 6 + Math.random() * (TANK.H - 14),
      sp: (3 + Math.random() * 4) * (Math.random() < 0.5 ? 1 : -1),
      ph: Math.random() * 6,
      radius: type === 0 ? 1.4 + Math.random() * 0.6 : [0, 0.55, 1.0, 0.8, 0.7][type],
    });
  }
  for (let i = 0; i < 24; i++) food.push({ id: 61000 + i, kind: i % 9 === 0 ? 2 : i % 4 === 0 ? 1 : 0, x: -TANK.W / 2 + Math.random() * TANK.W, y: Math.random() * TANK.H, vy: 0 });
  return {
    fish,
    food,
    update(dt, t) {
      fish.length = 0;
      for (const a of actors) {
        const span = TANK.W + 20;
        let x = ((a.x0 + a.sp * t + span * 10) % span) - span / 2;
        const y = a.y0 + Math.sin(t * 0.5 + a.ph) * 4;
        const vy = Math.cos(t * 0.5 + a.ph) * 2;
        fish.push({ id: a.id, ownerIdx: a.ownerIdx, type: a.type, x, y, vx: a.sp, vy, hpPct: 100, flags: a.sp < 0 ? 1 : 0, radius: a.radius });
      }
      for (const f of food) {
        f.y -= dt * 1.5;
        if (f.y < 0.3) {
          f.y = TANK.H;
          f.x = -TANK.W / 2 + Math.random() * TANK.W;
        }
      }
    },
  };
}

export { NEUTRAL };
