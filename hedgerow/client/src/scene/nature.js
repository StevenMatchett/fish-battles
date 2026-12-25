// Everything that grows or flows: trees, hedges, ivy, grass, weeds, the canal and the land
// beyond the edge of the map. This draws the 'hedge' and 'bark' boxes of shared/map.js.
import * as THREE from 'three';
import { U } from './nature_foliage.js';
import { buildTrees } from './nature_trees.js';
import { buildHedges, buildPlants, Grass } from './nature_ground.js';
import { buildFar } from './nature_far.js';
import { Water } from './nature_water.js';

export class Nature {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'nature';
    buildTrees(this.group);
    buildHedges(this.group);
    buildFar(this.group);
    const plants = this.plants = buildPlants(this.group); // puddles are part of the paving (materials.js)
    this.grass = new Grass(this.group);
    this.water = new Water(this.group, [plants, this.grass.near, this.grass.far]);
    scene.add(this.group);
  }
  /** False on weak machines: the canal then reflects only scene.environment. */
  set reflections(on) { this.water.on = on; }
  get reflections() { return this.water.on; }
  setNight(on) { this.water.setNight(on); U.uThru.value = on ? 0.6 : 1; this.plants.material.color.setScalar(on ? 0.45 : 1); /* white petals would glow */ }
  /** cam: THREE.Vector3 */
  update(dt, t, cam) { U.uTime.value = t % 3600; }
}
