// Everyone else's bodies: soldiers and the Drowned, posed from the interpolated snapshot.
import { DROWNED, DROWNED_KEYS, WEAPON_KEYS, STANCES } from '@shared/constants.js';
import { eyeOf } from '@shared/physics.js';
import { makeSoldier } from './people_soldier.js';
import { makeDrownedRig } from './drowned.js';

const eye = {}, body = {};
const CORPSES = 10;

export class People {
  constructor(scene) {
    this.scene = scene;
    this.soldiers = new Map(); // slot -> Rig
    this.drowned = new Map(); // id -> Rig
    this.corpses = [];
  }

  clear() {
    for (const r of [...this.soldiers.values(), ...this.drowned.values(), ...this.corpses]) this.scene.remove(r.root);
    this.soldiers.clear();
    this.drowned.clear();
    this.corpses.length = 0;
  }

  soldier(slot, team) {
    let r = this.soldiers.get(slot);
    if (r && r.team !== team) { this.scene.remove(r.root); r = null; }
    if (!r) {
      r = makeSoldier(slot, team);
      r.team = team;
      this.soldiers.set(slot, r);
      this.scene.add(r.root);
    }
    return r;
  }

  /** players: interpolated poses; you: your slot (never drawn). */
  update(dt, players, tide, you, teamOf) {
    const seen = new Set();
    for (const s of players) {
      if (s.slot === you || !s.alive) continue;
      seen.add(s.slot);
      const r = this.soldier(s.slot, teamOf(s.slot));
      r.setGun(s.down ? '' : WEAPON_KEYS[s.gun] || '');
      // lean exactly as far as the server lets the eyes go
      Object.assign(body, s, { eyeH: STANCES[s.stance].eye });
      s.side = s.lean ? eyeOf(body, eye).side : 0;
      r.pose(s, dt);
    }
    for (const [slot, r] of this.soldiers) if (!seen.has(slot)) { this.soldiers.delete(slot); this.bury(r); }
    seen.clear();
    for (const z of tide) {
      seen.add(z.id);
      let r = this.drowned.get(z.id);
      if (!r) {
        r = makeDrownedRig(z.kind);
        const size = DROWNED[DROWNED_KEYS[z.kind]].scale;
        r.root.scale.setScalar(size);
        if (r.opts) r.opts.scale = size;
        this.drowned.set(z.id, r);
        this.scene.add(r.root);
      }
      r.pose({ ...z, stance: 0, pitch: 0, lean: 0, sprint: z.kind === 1 }, dt);
    }
    for (const [id, r] of this.drowned) if (!seen.has(id)) { this.drowned.delete(id); this.bury(r); }
    this.corpses = this.corpses.filter((r) => r.fall(dt) || (this.scene.remove(r.root), false));
  }
  bury(r) {
    r.die();
    this.corpses.push(r);
    while (this.corpses.length > CORPSES) this.scene.remove(this.corpses.shift().root);
  }

  /** World position of a soldier's muzzle (for flashes and tracers). */
  muzzle(slot, out) {
    const r = this.soldiers.get(slot);
    if (!r?.gun) return false;
    r.gun.updateWorldMatrix(true, false);
    out.set(0, r.gun.userData.muzzleY ?? 0.05, r.gun.userData.muzzle).applyMatrix4(r.gun.matrixWorld);
    return true;
  }
}
