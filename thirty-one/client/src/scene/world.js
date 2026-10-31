// Renderer, the bar (room.glb), lighting, bloom and a smoothed camera rig.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { cloneModel, modelsInFile } from '../models.js';
import { updateTweens } from './tween.js';
import layout from '@shared/layout.json';

/** Blender (x, y, z) -> three (x, z, -y). */
export const fromBlender = (x, y, z) => new THREE.Vector3(x, z, -y);
export const TABLE_Y = layout.table.top;
// Zoom limits (multiples of the normal camera distance): 0.65 = close over your shoulder without
// entering your own head; 1.7 = high behind your chair, still under the ceiling and off the walls.
export const ZOOM_MIN = 0.65;
export const ZOOM_MAX = 1.7;

export class World {
  constructor(canvas) {
    this.canvas = canvas;
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.renderer = r;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#1a0f0c');
    this.scene.fog = new THREE.Fog('#1a0f0c', 11, 22);
    this.camera = new THREE.PerspectiveCamera(52, 1, 0.05, 60);
    this.scene.add(this.camera);
    this.cam = {
      pos: new THREE.Vector3(0, 3.2, 6),
      look: new THREE.Vector3(0, 0.8, 0),
      goalPos: new THREE.Vector3(0, 3.2, 6),
      goalLook: new THREE.Vector3(0, 0.8, 0),
      fov: 52,
      goalFov: 52,
      // look-around (drag): the camera stays put and turns its head
      yaw: 0,
      pitch: 0,
      goalYaw: 0,
      goalPitch: 0,
      // scroll-wheel zoom: distance multiplier along the camera -> target line
      zoom: 1,
      goalZoom: 1,
      viewOffsetX: 0,
      goalViewOffsetX: 0,
    };
    this.camera.position.copy(this.cam.pos);
    this.spinners = [];
    this.time = 0;
    this.onFrame = new Set();
    this.location = null;
    this.locLights = [];
    this.room = new THREE.Group();
    this.scene.add(this.room);
    this._buildLights();
    this._buildComposer();
    this.raycaster = new THREE.Raycaster();
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  _buildLights() {
    this.hemi = new THREE.HemisphereLight('#ffe6c4', '#3b2015', 1.1);
    this.fill = new THREE.DirectionalLight('#ffe2c0', 0.55);
    this.fill.position.set(3, 6, 4);
    this.scene.add(this.hemi, this.fill);
  }

  /**
   * Build a location's room (every root model of its GLB), its lights at the Blender
   * Light_<kind>_<n> anchors, and its atmosphere. Replaces the previous location.
   * @param {import('../locations.js').LOCATIONS['bar']} loc
   */
  setLocation(loc) {
    if (this.location === loc) return;
    this.location = loc;
    this.scene.remove(this.room);
    for (const l of this.locLights) this.scene.remove(l, l.target || l);
    this.locLights = [];
    this.spinners = [];
    this.room = new THREE.Group();
    this.scene.add(this.room);
    const e = loc.env;
    this.scene.background = new THREE.Color(e.background);
    this.scene.fog = new THREE.Fog(e.background, e.fog[0], e.fog[1]);
    this.hemi.color.set(e.hemi[0]);
    this.hemi.groundColor.set(e.hemi[1]);
    this.hemi.intensity = e.hemi[2];
    this.fill.color.set(e.fill[0]);
    this.fill.intensity = e.fill[1];
    this.renderer.toneMappingExposure = e.exposure;
    // room pieces (location props like chairs/drinks are placed by the table, not here)
    const props = new Set([...loc.chairs, ...loc.drinks, loc.stool]);
    let pieces = 0;
    for (const name of modelsInFile(loc.file)) {
      if (props.has(name)) continue;
      const m = cloneModel(name);
      if (!m) continue;
      const casts = loc.castShadow.includes(name);
      m.traverse((o) => {
        if (o.isMesh) {
          o.receiveShadow = true;
          o.castShadow = casts;
          if (o.material.transparent) o.material.depthWrite = false;
        }
        if (o.name.endsWith('__Spin')) this.spinners.push(o);
      });
      this.room.add(m);
      pieces++;
    }
    if (!pieces) this._fallbackTable();
    this.room.updateMatrixWorld(true);
    const anchors = [];
    this.room.traverse((o) => {
      const m = /__Light_(\w+?)_(\d+)$/.exec(o.name);
      if (m) anchors.push({ o, kind: m[1], i: Number(m[2]) });
    });
    const add = (...ls) => {
      this.scene.add(...ls);
      this.locLights.push(...ls);
    };
    for (const { o, kind, i } of anchors) {
      const def = loc.lights[kind];
      if (!def) continue;
      const p = o.getWorldPosition(new THREE.Vector3());
      const color = Array.isArray(def.color) ? def.color[i % def.color.length] : def.color;
      if (def.spot) {
        const main = i === 1;
        const s = new THREE.SpotLight(color, def.intensity[main ? 1 : 0], 6, 0.95, 0.7, 1.2);
        s.position.copy(p);
        s.target.position.set(p.x * 0.7, TABLE_Y, p.z);
        if (main) {
          s.castShadow = true;
          s.shadow.mapSize.set(2048, 2048);
          s.shadow.bias = -0.0004;
          s.shadow.normalBias = 0.02;
          s.shadow.camera.near = 0.3;
          s.shadow.camera.far = 6;
          s.angle = 1.15;
        }
        add(s, s.target);
      } else if (def.sun) {
        const d = new THREE.DirectionalLight(color, def.intensity);
        d.position.copy(p);
        d.target.position.set(0, 0, 0);
        add(d, d.target);
      } else {
        const l = new THREE.PointLight(color, def.intensity, def.distance, 1.6);
        l.position.copy(p);
        if (def.flicker) l.userData.flicker = { base: def.intensity, seed: Math.random() * 100 };
        add(l);
      }
    }
    if (!anchors.length) {
      const s = new THREE.SpotLight('#ffd9a0', 40, 7, 1.1, 0.6, 1.2);
      s.position.set(0, 2.4, 0);
      s.castShadow = true;
      add(s, s.target);
    }
  }

  _fallbackTable() {
    const t = layout.table;
    const felt = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshStandardMaterial({ color: '#2e8048' }));
    felt.scale.set(t.railA, t.railB, 1);
    felt.rotation.x = -Math.PI / 2;
    felt.position.y = TABLE_Y;
    felt.receiveShadow = true;
    this.room.add(felt);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 11), new THREE.MeshStandardMaterial({ color: '#6b4426' }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.room.add(floor);
  }

  _buildComposer() {
    const c = new EffectComposer(this.renderer);
    c.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.45, 1.6);
    c.addPass(this.bloom);
    c.addPass(new OutputPass());
    this.composer = c;
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.camera.aspect = w / h;
    this._applyViewOffset();
  }

  _applyViewOffset() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const off = this.cam.viewOffsetX;
    if (Math.abs(off) > 1e-3) this.camera.setViewOffset(w, h, -off * w, 0, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  /**
   * Smoothly move the camera. viewOffsetX shifts the image sideways (fraction of the width),
   * e.g. to frame the avatar beside a side panel.
   */
  setCamera(pos, look, { fov = 52, snap = false, viewOffsetX = 0 } = {}) {
    this.cam.goalPos.copy(pos);
    this.cam.goalLook.copy(look);
    this.cam.goalFov = fov;
    this.cam.goalViewOffsetX = viewOffsetX;
    if (snap) {
      this.cam.pos.copy(pos);
      this.cam.look.copy(look);
      this.cam.fov = fov;
      this.cam.viewOffsetX = viewOffsetX;
    }
  }

  /** Turn the view by a drag of (dx, dy) pixels. The camera position never changes. */
  addLook(dx, dy) {
    const c = this.cam;
    const k = (this.camera.fov / 52) * 0.0035;
    // mouse left = look left, mouse up = look up
    c.goalYaw = THREE.MathUtils.clamp(c.goalYaw - dx * k, -2.6, 2.6);
    c.goalPitch = THREE.MathUtils.clamp(c.goalPitch - dy * k, -1.4, 1.4);
  }

  /** Scroll to zoom: wheel deltaY > 0 zooms out. Limits keep it out of your head and the walls. */
  addZoom(deltaY) {
    const c = this.cam;
    c.goalZoom = THREE.MathUtils.clamp(c.goalZoom * Math.exp(deltaY * 0.0012), ZOOM_MIN, ZOOM_MAX);
    return c.goalZoom;
  }

  setZoom(z, snap = false) {
    const c = this.cam;
    c.goalZoom = THREE.MathUtils.clamp(z, ZOOM_MIN, ZOOM_MAX);
    if (snap) c.zoom = c.goalZoom;
  }

  resetLook(snap = false) {
    const c = this.cam;
    c.goalYaw = c.goalPitch = 0;
    if (snap) c.yaw = c.pitch = 0;
  }

  get looking() {
    return Math.abs(this.cam.goalYaw) > 0.02 || Math.abs(this.cam.goalPitch) > 0.02;
  }

  /** Screen position of a world point: {x, y} in CSS pixels, on = in front of the camera. */
  project(v) {
    const p = v.clone().project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * window.innerWidth, y: (-p.y * 0.5 + 0.5) * window.innerHeight, on: p.z < 1 && p.z > -1 };
  }

  pick(clientX, clientY, objects) {
    const v = new THREE.Vector2((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(v, this.camera);
    return this.raycaster.intersectObjects(objects, true);
  }

  frame(dt) {
    this.time += dt;
    updateTweens(dt);
    for (const fn of this.onFrame) fn(dt, this.time);
    for (const s of this.spinners) s.rotation.y += dt * 1.6;
    for (const l of this.locLights) {
      const f = l.userData.flicker; // fires and lanterns
      if (f) l.intensity = f.base * (0.82 + 0.12 * Math.sin(this.time * 9 + f.seed) + 0.08 * Math.sin(this.time * 23 + f.seed * 2));
    }
    const c = this.cam;
    const k = 1 - Math.exp(-dt * 3.2);
    c.pos.lerp(c.goalPos, k);
    c.look.lerp(c.goalLook, k);
    c.fov += (c.goalFov - c.fov) * k;
    const prevOff = c.viewOffsetX;
    c.viewOffsetX += (c.goalViewOffsetX - c.viewOffsetX) * k;
    const kl = 1 - Math.exp(-dt * 18);
    c.yaw += (c.goalYaw - c.yaw) * kl;
    c.pitch += (c.goalPitch - c.pitch) * kl;
    c.zoom += (c.goalZoom - c.zoom) * (1 - Math.exp(-dt * 10));
    // zoom slides the camera along its line to the target (the view direction doesn't change)
    this.camera.position.copy(c.look).addScaledVector(new THREE.Vector3().subVectors(c.pos, c.look), c.zoom);
    const dir = new THREE.Vector3().subVectors(c.look, this.camera.position);
    if (Math.abs(c.yaw) > 1e-4 || Math.abs(c.pitch) > 1e-4) {
      const right = new THREE.Vector3().crossVectors(dir, this.camera.up).normalize();
      dir.applyAxisAngle(this.camera.up, c.yaw);
      right.applyAxisAngle(this.camera.up, c.yaw);
      // clamp the final pitch so you can't flip over the top
      const base = Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
      const pitch = THREE.MathUtils.clamp(base + c.pitch, -1.3, 1.2) - base;
      dir.applyAxisAngle(right, pitch);
    }
    this.camera.lookAt(this.camera.position.clone().add(dir));
    if (Math.abs(this.camera.fov - c.fov) > 1e-3) {
      this.camera.fov = c.fov;
      this.camera.updateProjectionMatrix();
    }
    if (Math.abs(prevOff - c.viewOffsetX) > 1e-4) this._applyViewOffset();
    this.composer.render(dt);
  }
}
