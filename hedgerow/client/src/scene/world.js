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
import { PRESETS } from './post_quality.js';
import { LAMP_LIFT } from './light_const.js';

const clouds = { day: texture('sky_day.webp'), night: texture('sky_night.webp') };
for (const t of Object.values(clouds)) { t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.format = THREE.RedFormat; /* grey: a quarter of the memory */ t.minFilter = THREE.LinearFilter; }
const grid = loadGrid(`${import.meta.env.BASE_URL}tex/sky_volume.bin`);

const LAMP = new THREE.Color(1, 0.68, 0.38).multiplyScalar(24); // irradiance a metre away
const TOWN_R = 56; // half-size of the whole-town shadow map
const STEP = 3; // metres walked before the nearby still shadows are redrawn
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
    this.hidden = [];
    this.fixed = new THREE.Group(); // everything that never moves: its shadows are cached
    this.fixed.add(this.town);
    scene.add(this.fixed);
    this.nature = new Nature(this.fixed);
    this.sky = new Sky(clouds);
    scene.add(this.sky.mesh);
    scene.fog = new THREE.Fog(0x9aa4ac, 1, 200); // switches the haze in light_chunks.js on; its numbers live there

    // one sun, three shadow maps (light_chunks.js): `sun` moving things near the viewer, `near` the still world
    // near the viewer, `far` the whole town. Order matters. Only `sun` gives light; the others lend their maps.
    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.near = new THREE.DirectionalLight(0xffffff, 0.0001);
    this.far = new THREE.DirectionalLight(0xffffff, 0.0001);
    for (const l of [this.sun, this.near, this.far]) { l.castShadow = true; l.shadow.autoUpdate = false; l.shadow.camera.near = 1; l.shadow.camera.far = 170; scene.add(l, l.target); }
    this.castOnly(this.sun, 'moving'); this.castOnly(this.near, 'still', 'near'); this.castOnly(this.far, 'still', 'far');
    const draw = renderer.shadowMap.render;
    renderer.shadowMap.render = (...a) => { draw.apply(renderer.shadowMap, a); this.unhide(); };

    this.glow = new THREE.Group();
    this.bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd48a });
    this.haloMat = new THREE.SpriteMaterial({ map: haloTexture(), color: 0xffa04a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
    const bulb = new THREE.SphereGeometry(0.07, 12, 8).scale(1, 1.35, 1);
    const bulbs = new THREE.InstancedMesh(bulb, this.bulbMat, lamps.length);
    lamps.forEach((l, i) => {
      bulbs.setMatrixAt(i, BASIS.makeTranslation(l.x, l.y + LAMP_LIFT, l.z));
      const s = new THREE.Sprite(this.haloMat);
      s.position.set(l.x, l.y + LAMP_LIFT, l.z); s.scale.setScalar(2.8);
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
    this.pickCasters();
    this.setQuality(PRESETS.high);
    this.setNight(false);
    grid.then(() => { this.redraw = true; });
  }

  /**
   * The town switches between full and plain versions of its pieces as the viewer moves (town_kit.js). Cached shadow
   * maps must not depend on that, so ask it once how it looks from far off: always the plain boxes, plus, in the map
   * near the viewer, small props that exist only up close.
   */
  pickCasters() {
    const kids = this.town.children, lead = kids.find((m) => Object.hasOwn(m, 'onBeforeRender')), eye = { matrixWorld: new THREE.Matrix4() };
    if (!lead) return;
    const from = (x, y) => { eye.matrixWorld.makeTranslation(x, y, 0); lead.onBeforeRender(this.renderer, this.scene, eye); return kids.map((m) => m.visible); };
    const away = from(0, 5000), here = from(0, 1.6), proto = (m) => m.name.split(':')[0], plain = new Set();
    kids.forEach((m, i) => { if (away[i] && m.isInstancedMesh) plain.add(proto(m)); });
    this.casters = { far: away.map((v, i) => v && kids[i].castShadow), near: away.map((v, i) => (v || (kids[i].isInstancedMesh && !plain.has(proto(kids[i])))) && kids[i].castShadow) };
    kids.forEach((m, i) => { m.visible = here[i]; });
  }

  /** Let a light's shadow map see only the fixed world, or only what moves. */
  castOnly(light, what, set0) {
    const set = light.shadow.updateMatrices;
    light.shadow.updateMatrices = (...a) => {
      set.apply(light.shadow, a);
      this.unhide();
      for (const o of this.scene.children) if (o.visible && !o.isLight && (o === this.fixed) === (what === 'moving')) { o.visible = false; this.hidden.push(o); }
      const pick = this.casters?.[set0];
      if (pick) { this.shown = this.town.children.map((m, i) => { const v = m.visible; m.visible = pick[i]; return v; }); }
    };
  }
  unhide() { for (const o of this.hidden) o.visible = true; this.hidden.length = 0; if (this.shown) { this.town.children.forEach((m, i) => { m.visible = this.shown[i]; }); this.shown = null; } }

  setQuality(p) {
    this.q = p;
    L.hlShade.value = p.shade;
    this.nature.reflections = false; // the canal reflects last frame's picture (light_chunks.js), not a second pass over the scene
    this.nature.grass?.near.geometry.setDrawRange(0, 9 * p.blades); // blades per tuft
    const size = (l, n) => { if (l.shadow.mapSize.x === n) return; l.shadow.mapSize.set(n, n); l.shadow.map?.depthTexture?.dispose(); l.shadow.map?.dispose(); l.shadow.map = null; };
    size(this.sun, p.near / 2); size(this.near, p.near); size(this.far, p.far);
    const box = (l, r, soft, k) => {
      const c = l.shadow.camera, texel = (2 * r) / l.shadow.mapSize.x; // metres per texel
      Object.assign(c, { left: -r, right: r, top: r, bottom: -r }); c.updateProjectionMatrix();
      l.shadow.radius = Math.max(1.3, soft / texel); l.shadow.normalBias = texel * 1.6; l.shadow.bias = k;
    };
    box(this.sun, p.nearR, 0.055, -0.0003); box(this.near, p.nearR + STEP, 0.055, -0.00025); box(this.far, TOWN_R, 0.09, -0.0005);
    while (this.spots.length < p.spots) {
      const s = new THREE.SpotLight(0xffffff, 1, 0, 1.22, 0, 0);
      s.castShadow = true; this.castOnly(s, 'moving'); s.shadow.mapSize.set(512, 512); s.shadow.camera.near = 0.35; s.shadow.camera.far = 14; s.shadow.bias = -0.002; s.shadow.normalBias = 0.03; s.shadow.radius = 2.4;
      this.spots.push(s); this.scene.add(s, s.target);
    }
    this.redraw = true;
  }
  setShadows(on) { if (on === this.shadows) return; this.shadows = on; this.sun.castShadow = on; this.near.visible = this.far.visible = on; this.redraw = true; }

  setNight(on) {
    this.night = on;
    const name = on ? 'night' : 'day', k = LOOK[name];
    this.scene.environment = this.sky.set(name, this.renderer);
    this.scene.environmentIntensity = 1; // the gain is baked in (LOOK.fill); effects and hands rely on 1
    this.dir.fromArray(k.dir);
    this.sun.color.copy(this.sky.sunColor);
    this.sun.intensity = k.sun;
    // turn the shadow boxes so their axes stay put as the viewer walks: snapping to texels then stops crawling
    RIGHT.set(0, 1, 0).cross(this.dir).normalize(); UP.crossVectors(this.dir, RIGHT);
    this.right = RIGHT.clone(); this.up = UP.clone();
    this.far.target.position.set(0, 0, 0); this.far.position.copy(this.dir).multiplyScalar(85);
    // haze: what the air adds at the horizon, away from and towards the sun
    L.hlFogSky.value.copy(this.sky.horizon).lerp(this.sky.zenith, 0.35).multiplyScalar(on ? 0.5 : 0.72);
    L.hlFogSun.value.copy(this.sky.sunColor).multiplyScalar(on ? 0.012 : 0.26);
    if (on) L.hlFogK.value.set(0.0095, 0.0098, 0.0102, 0.09); else L.hlFogK.value.set(0.0018, 0.0023, 0.0031, 0.03);
    L.hlMean.value.copy(this.sky.zenith).lerp(this.sky.horizon, 0.5).multiplyScalar(Math.PI * k.fill * 0.62);
    L.hlBounce.value.copy(this.sky.sunColor).multiplyScalar(k.sun * (on ? 0.6 : 1.9));
    L.hlLamp.value.copy(LAMP).multiplyScalar(on ? 1 : 0);
    L.hlWet.value = on ? 0.8 : 0.35;
    this.nature.setNight(on);
    this.bulbMat.color.set(0xffc27a).multiplyScalar(on ? 16 : 0.35);
    this.haloMat.color.set(0xff9a45).multiplyScalar(0.9);
    this.glow.visible = on;
    this.stalls.visible = on;
    this.redraw = true;
    this.lookT = 0; this.snap = true;
  }

  /** What the post chain needs. */
  frameInfo() {
    return { night: this.night, exposure: this.exposure, sun: { map: this.shadows ? this.far.shadow.map?.depthTexture : null, matrix: this.far.shadow.matrix, color: this.sunLit ||= new THREE.Color() }, lamp: this.lampLit ||= new THREE.Color(), amb: this.ambLit ||= new THREE.Color() };
  }

  aim(l, x, z) {
    const c = l.target.position.set(x, 0, z), texel = (2 * l.shadow.camera.right) / l.shadow.mapSize.x;
    const a = Math.round(c.dot(this.right) / texel) * texel, b = Math.round(c.dot(this.up) / texel) * texel;
    c.copy(this.right).multiplyScalar(a).addScaledVector(this.up, b);
    l.position.copy(c).addScaledVector(this.dir, 85);
  }

  update(dt, t, cam, fwd) {
    this.frame++;
    this.sky.mesh.position.copy(cam);
    this.nature.update(dt, t, cam);
    // shadow boxes sit a little ahead of the viewer and move in whole texels
    const ahead = fwd ? this.q.nearR * 0.55 : 0, x = cam.x + (fwd?.x || 0) * ahead, z = cam.z + (fwd?.z || 0) * ahead;
    if (this.frame % this.q.nearEvery === 0 || this.redraw) { this.aim(this.sun, x, z); this.sun.shadow.needsUpdate = true; }
    if (this.redraw || Math.hypot(x - this.nx, z - this.nz) > STEP) { this.nx = x; this.nz = z; this.aim(this.near, x, z); this.near.shadow.needsUpdate = true; }
    if (this.redraw) this.far.shadow.needsUpdate = true;
    this.redraw = false;

    this.adapt(dt, cam, fwd);
    this.sunLit ||= new THREE.Color(); this.lampLit ||= new THREE.Color(); this.ambLit ||= new THREE.Color();
    this.sunLit.copy(this.sun.color).multiplyScalar(this.sun.intensity * (this.night ? 0.16 : 0.2));
    this.lampLit.copy(L.hlLamp.value).multiplyScalar(0.34);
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
      const seen = this.night ? 0.3 + 0.7 * Math.min(1, sky / w) + Math.min(0.5, (lamp / w) * 2.2) : Math.min(1, sky / w + (bn / w) * 0.5);
      this.expT = this.night ? 1.2 / (0.42 + 0.58 * seen) : 1 / (0.27 + 0.73 * seen ** 0.75);
    }
    const g = this.light, k = this.snap ? 1 : 1 - Math.exp(-dt * (this.expT < this.exposure ? 2.4 : 1.3)), q = this.snap ? 1 : 1 - Math.exp(-dt * 7);
    this.snap = false;
    this.exposure += (this.expT - this.exposure) * k;
    g.sun += ((g.sunT ?? 1) - g.sun) * q;
    const v = L.hlViewer.value;
    v.x += (g.sky - v.x) * q; v.y += (0.1 + 0.9 * g.sun - v.y) * q; v.z += (g.lamp - v.z) * q;
  }
}
