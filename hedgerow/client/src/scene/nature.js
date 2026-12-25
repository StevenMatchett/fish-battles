// Everything that grows or flows: trees, hedges, ivy, grass, weeds, puddles, the canal and the land
// beyond the edge of the map. This draws the 'hedge' and 'bark' boxes of shared/map.js.
import * as THREE from 'three';
import { U } from './nature_foliage.js';
import { buildTrees } from './nature_trees.js';
import { buildHedges, buildPlants, buildPuddles, buildTurf, Grass } from './nature_ground.js';
import { buildFar } from './nature_far.js';
import { Water } from './nature_water.js';

export class Nature {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'nature';
    const g = this.group, trees = buildTrees(g), hedges = buildHedges(g), turf = buildTurf(g), puddles = buildPuddles(g);
    this.plants = buildPlants(g);
    this.grass = new Grass(g);
    buildFar(g);
    this.water = new Water(g, [turf, puddles, this.grass.near, this.grass.far, ...hedges.meshes, ...this.plants.meshes]);
    this.follow = [trees, hedges.follow, this.plants.follow, (v) => this.grass.follow(v)];
    // the camera itself is only seen at draw time; what to show is then decided before the next frame
    this.water.onCamera = (c) => { this.camera = c; };
    this.key = '';
    scene.add(g);
  }
  /** False on weak machines: the canal then reflects only scene.environment. */
  set reflections(on) { this.water.on = on; }
  get reflections() { return this.water.on; }
  setNight(on) { this.water.setNight(on); U.uThru.value = on ? 0.35 : 1; this.plants.material.color.setScalar(on ? 0.6 : 1); }
  /** cam: THREE.Vector3 */
  update(dt, t, cam) {
    U.uTime.value = t % 3600;
    const c = this.camera, e = c?.matrixWorld.elements, l = e ? Math.hypot(e[8], e[10]) || 1 : 1, turn = e ? Math.atan2(e[8], e[10]) : 0, steep = e ? Math.abs(e[9]) : 1;
    const key = `${Math.round(cam.x * 1.5)},${Math.round(cam.z * 1.5)},${Math.round(turn * 7)},${Math.round(steep * 5)},${c ? Math.round(c.fov / 8) : 0}`;
    if (key === this.key) return;
    this.key = key;
    const fx = e ? -e[8] / l : 0, fz = e ? -e[10] / l : 0, half = c ? Math.atan(Math.tan((c.fov * Math.PI) / 360) * c.aspect) : 2;
    const angle = steep > 0.75 ? 4 : half * (1 + steep * 0.8) + 0.3, sin = Math.sin(Math.min(angle, 1.5)), cos = Math.cos(Math.min(angle, 1.5));
    /** Is a circle on the ground inside the (slightly widened) view? */
    const sees = (x, z, r) => {
      const dx = x - cam.x, dz = z - cam.z;
      if (angle > 3 || dx * dx + dz * dz < (r + 2) * (r + 2)) return true;
      return Math.abs(dx * fz - dz * fx) * cos - (dx * fx + dz * fz) * sin < r;
    };
    for (const f of this.follow) f({ x: cam.x, z: cam.z, sees });
  }
}
