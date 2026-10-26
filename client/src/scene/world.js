// Renderer, camera and the composition of all scene modules.
import * as THREE from 'three';
import { TANK, COLORS, HATS, CLASS } from '@shared/constants.js';
import { Tank } from './tank.js';
import { PlayerRenderer } from './players.js';
import { EnemyRenderer } from './enemies.js';
import { ProjectileRenderer, PickupRenderer } from './projectiles.js';
import { GrimeRenderer } from './grime.js';
import { ItemRenderer } from './items.js';
import { EggRenderer } from './eggs.js';
import { Effects } from './effects.js';
import { Labels } from './labels.js';
import { globalUniforms } from './shaders.js';

const FOV = 40;
const VIEW_W = TANK.W / 2.9;

export class World {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {HTMLElement} labelsEl
   * @param {object} hooks see main.js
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
    const game = () => this.mode === 'game';
    const h = (name) => (...a) => game() && hooks[name] && hooks[name](...a);

    this.tank = new Tank(this.scene);
    const colorOf = (slot) => (game() ? hooks.colorOf(slot) : COLORS[slot % COLORS.length]);
    const hatOf = (slot) => (game() ? hooks.hatOf(slot) : HATS[(slot * 5 + 1) % HATS.length]);
    this.effects = new Effects(this.scene, {
      labelsEl,
      project: (x, y, z) => this.project(x, y, z),
      viewX: () => this.camPos.x,
    });
    this.items = new ItemRenderer(this.scene, { effects: this.effects, onPlaced: h('onItemPlaced') });
    this.eggs = new EggRenderer(this.scene, { effects: this.effects, onEggHurt: h('onEggHurt'), onEggLost: h('onEggLost') });
    this.grime = new GrimeRenderer(this.scene, { effects: this.effects, onCleared: h('onGrimeCleared') });
    this.fish = new PlayerRenderer(this.scene, {
      colorOf,
      hatOf,
      effects: this.effects,
      onSpawn: (rec) => {
        this.effects.spawnPuff(rec.x, rec.y);
        if (game() && hooks.onFishSpawn) hooks.onFishSpawn(rec);
      },
      onDowned: h('onFishDowned'),
      onRevived: h('onFishRevived'),
      onHurt: h('onFishHurt'),
      onAttack: (rec) => {
        if (rec.cls === CLASS.EEL) this.effects.zap(rec.renderX ?? rec.x, rec.renderY ?? rec.y, 5);
        if (game() && hooks.onFishAttack) hooks.onFishAttack(rec);
      },
    });
    this.enemies = new EnemyRenderer(this.scene, { effects: this.effects, onDeath: h('onEnemyDeath'), onAttack: h('onEnemyAttack') });
    this.projectiles = new ProjectileRenderer(this.scene, { effects: this.effects, onPop: h('onProjPop') });
    this.pickups = new PickupRenderer(this.scene);
    this.labels = new Labels(labelsEl, (x, y, z) => this.project(x, y, z), {
      nameOf: (s) => (game() ? hooks.nameOf(s) : ''),
      colorOf,
      isBot: (s) => (game() ? hooks.isBot(s) : false),
      you: () => (game() ? hooks.you() : -1),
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
    this.enemies.reset();
    this.projectiles.reset();
    this.pickups.reset();
    this.grime.reset();
    this.eggs.reset();
    this.labels.clear();
    this.effects.clearEvents();
    if (mode !== 'game') {
      this.items.reset();
      this.tank.setWaterQuality(100);
    }
    this.labels.setVisible(mode === 'game');
  }

  setItems(items) {
    this.items.setItems(items || []);
  }

  resize() {
    const w = window.innerWidth;
    const hh = window.innerHeight;
    this.width = w;
    this.height = hh;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, hh, false);
    this.camera.aspect = w / hh;
    this.camera.updateProjectionMatrix();
    this.effects.setPointScale(hh * this.dpr, FOV);
    const tanH = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const dW = VIEW_W / 2 / (tanH * this.camera.aspect);
    const dH = (TANK.H + 8) / 2 / tanH;
    this.camDist = Math.min(dW, dH);
    this.halfH = this.camDist * tanH;
    this.halfW = this.halfH * this.camera.aspect;
  }

  clampCam(x, y) {
    const minX = -TANK.W / 2 - 3 + this.halfW;
    const maxX = TANK.W / 2 + 3 - this.halfW;
    const minY = -6.5 + this.halfH; // low enough that the nest on the gravel clears the bottom HUD bar
    const maxY = TANK.H + 10 - this.halfH; // high enough that a fish at the surface (and its air bar) clears the top HUD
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
   * @param {object|null} frame interpolated world (game mode)
   * @param {{x:number,y:number,snap?:boolean}|null} follow camera target
   */
  update(dt, t, frame, follow) {
    globalUniforms.uTime.value = t;
    let fish, enemies = [], projectiles = [], grime = [], pickups = [], eggs = [];
    if (this.mode === 'attract') {
      this.ambient.update(dt, t);
      fish = this.ambient.fish;
      follow = { x: Math.sin(t * 0.05) * (TANK.W / 2 - this.halfW), y: TANK.H * 0.42 };
    } else if (frame) {
      ({ fish, enemies, projectiles, grime, pickups } = frame);
      eggs = frame.eggs || [];
    } else fish = [];
    this.tank.update(dt);
    this.effects.murk = Math.max(0, (60 - this.tank.shownWq) / 60);
    this.fish.update(fish, dt, t);
    this.enemies.update(enemies, dt, t);
    this.projectiles.update(projectiles, dt, t);
    this.pickups.update(pickups, dt, t, this.mode === 'game' ? this.hooks.onPickupGone : null);
    this.grime.update(grime, dt, t);
    this.items.update(dt, t);
    this.eggs.update(eggs, dt, t, this.mode === 'game');
    this.effects.update(dt, t);

    if (follow) {
      const [tx, ty] = this.clampCam(follow.x, follow.y);
      const k = 1 - Math.exp(-dt * (this.mode === 'attract' ? 1 : follow.slow ? 2 : 4.5));
      if (follow.snap) this.camPos.set(tx, ty);
      else {
        this.camPos.x += (tx - this.camPos.x) * k;
        this.camPos.y += (ty - this.camPos.y) * k;
      }
    }
    const [cx, cy] = this.clampCam(this.camPos.x, this.camPos.y);
    this.camPos.set(cx, cy);
    const so = this.effects.shakeOffset;
    this.camera.position.set(cx + so.x, cy + so.y, this.camDist);
    this.camera.lookAt(cx + so.x, cy + so.y, 0);
    this.camera.updateMatrixWorld();
    if (this.mode === 'game') this.labels.update(dt, this.fish.recs, this.items.list(), t);
  }

  render(dt) {
    this.renderer.render(this.scene, this.camera);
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

// ---------------------------------------------------------------- attract-mode fish
function makeAmbient() {
  const fish = [];
  const actors = [];
  for (let i = 0; i < 14; i++) {
    actors.push({
      slot: 100 + i,
      cls: i % 5,
      x0: -TANK.W / 2 + Math.random() * TANK.W,
      y0: 8 + Math.random() * (TANK.H - 16),
      sp: (3 + Math.random() * 4) * (Math.random() < 0.5 ? 1 : -1),
      ph: Math.random() * 6,
    });
  }
  return {
    fish,
    update(dt, t) {
      fish.length = 0;
      for (const a of actors) {
        const span = TANK.W + 20;
        const x = ((a.x0 + a.sp * t + span * 10) % span) - span / 2;
        const y = a.y0 + Math.sin(t * 0.5 + a.ph) * 4;
        fish.push({ slot: a.slot, cls: a.cls, x, y, vx: a.sp, vy: Math.cos(t * 0.5 + a.ph) * 2, hpPct: 100, o2Pct: 100, flags: a.sp < 0 ? 1 : 0, revivePct: 0 });
      }
    },
  };
}
