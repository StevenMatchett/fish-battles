// Everything that grows or flows: trees, hedges, ivy, grass, weeds, puddles, the canal and the land
// beyond the edge of the map. This draws the 'hedge' and 'bark' boxes of shared/map.js.
import * as THREE from 'three';
import { U } from './nature_foliage.js';
import { buildTrees } from './nature_trees.js';
import { buildHedges, buildPlants, buildPuddles, Grass } from './nature_ground.js';
import { buildFar } from './nature_far.js';
import { Water } from './nature_water.js';

export class Nature {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'nature';
    const trees = buildTrees(this.group), leaves = buildHedges(this.group);
    buildFar(this.group);
    const plants = buildPlants(this.group), puddles = buildPuddles(this.group);
    this.grass = new Grass(this.group);
    this.water = new Water(this.group, [plants, puddles, this.grass.near, this.grass.far, ...leaves, ...trees.skip], trees.only);
    scene.add(this.group);
  }
  /** False on weak machines: the canal then reflects only scene.environment. */
  set reflections(on) { this.water.on = on; }
  get reflections() { return this.water.on; }
  setNight(on) { this.water.setNight(on); U.uThru.value = on ? 0.6 : 1; }
  /** cam: THREE.Vector3 */
  update(dt, t, cam) { U.uTime.value = t % 3600; }
}
