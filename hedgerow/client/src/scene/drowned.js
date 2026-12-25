// Placeholder until the real Drowned land: a dead-coloured body on the shared rig, arms out.
import { Rig, V, turn } from './rig.js';
import { makeSoldier } from './people_soldier.js';

class Placeholder extends Rig {
  arms(s, dt, C, g) {
    for (const [n, k] of [['L', -1], ['R', 1]]) this.reach(n, V(k * 0.16, 0.02 + Math.sin(g.ph + k) * 0.03, -0.42).add(this.b.chest.p), turn(0.9 - this.swing, k * 0.6, 0), V(k, -0.6, 0.2));
  }
}
export const makeDrownedRig = (kind) => new Placeholder(makeSoldier(kind + 1, -1).object);
