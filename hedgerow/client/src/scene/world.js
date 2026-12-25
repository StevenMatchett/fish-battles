// Puts the scene together: town, nature, stalls, sky, sun/moon, street lamps, day and night.
import { L } from './light_chunks.js'; // first: it changes how every material below is lit
import * as THREE from 'three';
import { lamps, STATIONS } from '@shared/map.js';
import { rayWorld } from '@shared/physics.js';
import { texture } from './assets.js';
import { buildTown } from './town.js';
import { Nature } from './nature.js';
import { makeStall } from './stalls.js';
import { Sky, LOOK } from './sky.js';
import { loadGrid, lightAt } from './light_grid.js';
import { LAMP_LIFT } from './light_const.js';

const clouds = { day: texture('sky_day.webp'), night: texture('sky_night.webp') };
for (const t of Object.values(clouds)) { t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
const grid = loadGrid(`${import.meta.env.BASE_URL}tex/sky_volume.bin`);

const LAMP = new THREE.Color(1, 0.68, 0.38).multiplyScalar(13); // irradiance a metre away
const TOWN_R = 56; // half-size of the whole-town shadow map
const BASIS = new THREE.Matrix4(), RIGHT = new THREE.Vector3(), UP = new THREE.Vector3();

/** Soft round glow for lamp glass. */
function haloTexture() {
  const n = 64, d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const r = Math.hypot(x - 31.5, y - 31.5) / 32, v = Math.max(0, 1 - r) ** 2 * (0.12 / (r * r * 6 + 0.12));
    d.set([255, 255, 255, Math.min(255, v * 255)], (y * n + x) * 4);
  }
  const t = new THREE.DataTexture(d, n, n);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.town = buildTown();
    this.fixed = new THREE.Group(); // everything that never moves; the far shadow map draws only this
    this.fixed.add(this.town);
    scene.add(this.fixed);
    this.nature = new Nature(this.fixed);
    this.sky = new Sky(clouds);
    scene.add(this.sky.mesh);
    scene.fog = new THREE.Fog(0x9aa4ac, 1, 200); // switches the haze in light_chunks.js on; its numbers live there

    // two shadow cascades for one sun: see light_chunks.js. `sun` follows the viewer, `far` covers the town.
    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.far = new THREE.DirectionalLight(0xffffff, 1);
    for (const l of [this.sun, this.far]) { l.castShadow = true; l.shadow.camera.near = 1; l.shadow.camera.far = 170; scene.add(l, l.target); }
    Object.assign(this.far.shadow.camera, { left: -TOWN_R, right: TOWN_R, top: TOWN_R, bottom: -TOWN_R });
    this.sun.shadow.autoUpdate = this.far.shadow.autoUpdate = false;

    this.glow = new THREE.Group();
    this.bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd48a });
    this.haloMat = new THREE.SpriteMaterial({ map: haloTexture(), color: 0xffa04a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
    const bulb = new THREE.SphereGeometry(0.07, 12, 8).scale(1, 1.35, 1);
    const bulbs = new THREE.InstancedMesh(bulb, this.bulbMat, lamps.length);
    lamps.forEach((l, i) => {
      bulbs.setMatrixAt(i, BASIS.makeTranslation(l.x, l.y + LAMP_LIFT, l.z));
      const s = new THREE.Sprite(this.haloMat);
      s.position.set(l.x, l.y + LAMP_LIFT, l.z); s.scale.setScalar(2.2);
      this.glow.add(s);
    });
    bulbs.frustumCulled = false;
    this.bulbs = bulbs;
    scene.add(bulbs, this.glow);
    this.spots = [];
    this.stalls = new THREE.Group();
    for (const s of STATIONS) this.stalls.add(makeStall(s));
    scene.add(this.stalls);
    this.dir = new THREE.Vector3();
    this.exposure = 1; this.light = { sky: 1, sun: 1, lamp: 0 }; this.probe = {}; this.frame = 0; this.lookT = 0; this.sunSeen = 1;
    this.shadows = true;
    this.setQuality({ near: 2048, far: 4096, nearR: 20, nearEvery: 1, spots: 2, shade: 9 });
    this.setNight(false);
    grid.then(() => { this.redraw = 2; });
  }

  setQuality(p) {
    this.q = p;
    L.uShade.value = p.shade;
    const size = (l, n) => { if (l.shadow.mapSize.x === n) return; l.shadow.mapSize.set(n, n); l.shadow.map?.depthTexture?.dispose(); l.shadow.map?.dispose(); l.shadow.map = null; };
    size(this.sun, p.near); size(this.far, p.far);
    const r = p.nearR, near = this.sun.shadow, far = this.far.shadow;
    Object.assign(near.camera, { left: -r, right: r, top: r, bottom: -r }); near.camera.updateProjectionMatrix();
    const nt = (2 * r) / p.near, ft = (2 * TOWN_R) / p.far; // metres per texel
    near.radius = 0.055 / nt; near.normalBias = nt * 1.6; near.bias = -0.00025;
    far.radius = Math.max(1.3, 0.09 / ft); far.normalBias = ft * 1.5; far.bias = -0.0005;
    while (this.spots.length < p.spots) {
      const s = new THREE.SpotLight(0xffffff, 1, 0, 1.22, 0, 0);
      s.castShadow = true; s.shadow.mapSize.set(1024, 1024); s.shadow.camera.near = 0.35; s.shadow.camera.far = 14; s.shadow.bias = -0.002; s.shadow.normalBias = 0.03; s.shadow.radius = 2.4;
      this.spots.push(s); this.scene.add(s, s.target);
    }
    this.redraw = 2;
  }
  setShadows(on) { if (on === this.shadows) return; this.shadows = on; this.sun.castShadow = on; this.far.visible = on; this.redraw = 2; }

  setNight(on) {
    this.night = on;
    const name = on ? 'night' : 'day', k = LOOK[name];
    this.scene.environment = this.sky.set(name, this.renderer);
    this.scene.environmentIntensity = on ? 1.7 : 1.7;
    this.dir.fromArray(k.dir);
    this.sun.color.copy(this.sky.sunColor); this.far.color.copy(this.sky.sunColor);
    this.sun.intensity = k.sun; this.far.intensity = 0.0001; // the far light only lends its shadow map
    // turn the shadow boxes so their axes stay put as the viewer walks: snapping to texels then stops crawling
    RIGHT.set(0, 1, 0).cross(this.dir).normalize(); UP.crossVectors(this.dir, RIGHT);
    this.right = RIGHT.clone(); this.up = UP.clone();
    this.far.target.position.set(0, 0, 0); this.far.position.copy(this.dir).multiplyScalar(85);
    // haze: what the air adds at the horizon, away from and towards the sun
    L.uFogSky.value.copy(this.sky.horizon).lerp(this.sky.zenith, 0.35).multiplyScalar(on ? 0.5 : 0.72);
    L.uFogSun.value.copy(this.sky.sunColor).multiplyScalar(on ? 0.012 : 0.42);
    if (on) L.uFogK.value.set(0.0095, 0.0098, 0.0102, 0.09); else L.uFogK.value.set(0.0018, 0.0023, 0.0031, 0.03);
    L.uBounce.value.copy(this.sky.sunColor).multiplyScalar(k.sun * (on ? 0.6 : 1.15));
    L.uLamp.value.copy(LAMP).multiplyScalar(on ? 1 : 0);
    L.uWet.value.set(on ? 0.85 : 0.25, on ? 0.46 : 0.3);
    this.nature.setNight(on);
    this.bulbMat.color.set(0xffc27a).multiplyScalar(on ? 16 : 0.35);
    this.haloMat.color.set(0xff9a45).multiplyScalar(0.9);
    this.glow.visible = on;
    this.stalls.visible = on;
    this.redraw = 2;
    this.lookT = 0; this.snap = true;
  }

  /** Two frames with moving things kept out of the whole-town shadow map; after that it is never drawn again. */
  drawFar() {
    const off = [];
    this.scene.traverse((o) => { if (o.castShadow && o.isMesh) { let p = o; while (p && p !== this.fixed) p = p.parent; if (!p) { o.castShadow = false; off.push(o); } } });
    this.far.shadow.needsUpdate = true;
    this.restore = off;
  }
  /** Call after the frame is drawn. */
  after() { if (this.restore) { for (const o of this.restore) o.castShadow = true; this.restore = null; } }

  /** What the post chain needs. */
  frameInfo() {
    return { night: this.night, exposure: this.exposure, sun: { map: this.shadows ? this.far.shadow.map?.depthTexture : null, matrix: this.far.shadow.matrix, color: this.sunLit ||= new THREE.Color() }, lamp: this.lampLit ||= new THREE.Color(), amb: this.ambLit ||= new THREE.Color() };
  }

  update(dt, t, cam, fwd) {
    this.frame++;
    this.sky.mesh.position.copy(cam);
    this.nature.update(dt, t, cam);
    // near cascade: centred a little ahead of the viewer, moved in whole texels
    const r = this.q.nearR, texel = (2 * r) / this.q.near, ahead = fwd ? r * 0.55 : 0;
    const c = this.sun.target.position.set(cam.x + (fwd?.x || 0) * ahead, 0, cam.z + (fwd?.z || 0) * ahead);
    const a = Math.round(c.dot(this.right) / texel) * texel, b = Math.round(c.dot(this.up) / texel) * texel;
    c.copy(this.right).multiplyScalar(a).addScaledVector(this.up, b);
    this.sun.position.copy(c).addScaledVector(this.dir, 85);
    if (this.redraw > 0) { this.redraw--; this.drawFar(); this.sun.shadow.needsUpdate = true; } else if (this.frame % this.q.nearEvery === 0) this.sun.shadow.needsUpdate = true;

    this.adapt(dt, cam, fwd);
    this.sunLit ||= new THREE.Color(); this.lampLit ||= new THREE.Color(); this.ambLit ||= new THREE.Color();
    this.sunLit.copy(this.sun.color).multiplyScalar(this.sun.intensity * (this.night ? 0.16 : 0.3));
    this.lampLit.copy(L.uLamp.value).multiplyScalar(0.16);
    this.ambLit.copy(this.sky.horizon).multiplyScalar(this.night ? 0.5 : 0);
    if (!this.night) return;
    for (const s of this.stalls.children) s.children.at(-1).position.y = 2 + Math.sin(t * 2 + s.position.x) * 0.06;
    this.lampShadows(cam, fwd);
  }

  /** The nearest lamps in front of the viewer get real shadow maps for whoever walks under them. */
  lampShadows(cam, fwd) {
    if (!this.spots.length) return;
    const near = lamps.map((l) => { const dx = l.x - cam.x, dz = l.z - cam.z, d = Math.hypot(dx, dz, (l.y - cam.y) * 2); return [l, d - (fwd ? (dx * fwd.x + dz * fwd.z) * 0.3 : 0)]; }).sort((p, q) => p[1] - q[1]);
    this.spots.forEach((s, i) => {
      const l = near[i][0];
      if (s.userData.l === l) return;
      s.userData.l = l;
      s.position.set(l.x, l.y + LAMP_LIFT, l.z); s.target.position.set(l.x, 0, l.z + 0.001);
    });
  }

  /** Eyes adjust between street and cellar, and the hands are lit like the place you stand in. */
  adapt(dt, cam, fwd) {
    if ((this.lookT -= dt) <= 0) {
      this.lookT = 0.12;
      const p = lightAt(cam.x, cam.y, cam.z, this.probe), sky0 = p.sky, b0 = p.bounce, l0 = p.lamp;
      let sky = 0, bn = 0, lamp = 0, w = 0;
      for (const d of [0, 2, 5, 9]) { // what you look at counts, not just where you stand
        const x = cam.x + (fwd?.x || 0) * d, y = cam.y + (fwd?.y || 0) * d, z = cam.z + (fwd?.z || 0) * d;
        if (d && fwd && rayWorld(cam.x, cam.y, cam.z, fwd.x, fwd.y, fwd.z, d) < d) break;
        lightAt(x, y, z, p); sky += p.sky; bn += p.bounce; lamp += p.lamp; w++;
      }
      const lit = this.shadows && rayWorld(cam.x, cam.y - 0.15, cam.z, this.dir.x, this.dir.y, this.dir.z, 60) < 60 ? 0 : 1;
      const g = this.light;
      g.sky = sky0 + b0 * 0.35; g.sunT = lit; g.lamp = l0;
      const seen = this.night ? 0.62 + 0.38 * Math.min(1, sky / w) + Math.min(0.5, (lamp / w) * 2.2) : Math.min(1, sky / w + (bn / w) * 0.5);
      this.expT = this.night ? 1.12 / (0.55 + 0.45 * seen) : 1.06 / (0.3 + 0.7 * seen ** 0.75);
    }
    const g = this.light, k = this.snap ? 1 : 1 - Math.exp(-dt * (this.expT < this.exposure ? 2.4 : 1.3)), q = this.snap ? 1 : 1 - Math.exp(-dt * 7);
    this.snap = false;
    this.exposure += (this.expT - this.exposure) * k;
    g.sun += ((g.sunT ?? 1) - g.sun) * q;
    const v = L.uViewer.value;
    v.x += (g.sky - v.x) * q; v.y += (0.1 + 0.9 * g.sun - v.y) * q; v.z += (g.lamp - v.z) * q;
  }
}
