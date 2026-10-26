// Snapshot buffer + interpolation (render ~120ms in the past).
import { SNAPSHOT_RATE } from '@shared/constants.js';

const DELAY = 1 / SNAPSHOT_RATE + 0.02;

function indexBy(list, key) {
  const m = new Map();
  for (const o of list) m.set(o[key], o);
  return m;
}

/** Interpolates a list of {id/slot, x, y, ...} entities between snapshot a and b. */
function lerpList(out, pool, listA, mapB, key, alpha, inv, copy, jump2 = 100) {
  out.length = 0;
  for (let i = 0; i < listA.length; i++) {
    const ea = listA[i];
    const eb = mapB.get(ea[key]);
    let o = pool[i];
    if (!o) o = pool[i] = {};
    copy(o, ea, eb && alpha >= 0.5 ? eb : ea);
    if (eb) {
      const dx = eb.x - ea.x;
      const dy = eb.y - ea.y;
      const jump = dx * dx + dy * dy > jump2;
      o.x = jump ? eb.x : ea.x + dx * alpha;
      o.y = jump ? eb.y : ea.y + dy * alpha;
      o.vx = jump ? 0 : dx * inv;
      o.vy = jump ? 0 : dy * inv;
    } else {
      o.x = ea.x;
      o.y = ea.y;
      o.vx = 0;
      o.vy = 0;
    }
    out.push(o);
  }
  return out;
}

const copyFish = (o, a, s) => {
  o.slot = a.slot;
  o.cls = s.cls;
  o.hpPct = s.hpPct;
  o.o2Pct = s.o2Pct;
  o.flags = s.flags;
  o.revivePct = s.revivePct;
  o.flags2 = s.flags2 || 0;
};
const copyEnemy = (o, a, s) => {
  o.id = a.id;
  o.type = a.type;
  o.hpPct = s.hpPct;
  o.flags = s.flags;
  o.carry = s.carry ?? 255;
};
const copyKind = (o, a) => {
  o.id = a.id;
  o.kind = a.kind;
};
const copyGrime = (o, a, s) => {
  o.id = a.id;
  o.amount = s.amount;
};

export class SnapshotBuffer {
  constructor() {
    this.snaps = [];
    this.offset = null; // serverTime - localTime
    this.out = { fish: [], enemies: [], projectiles: [], grime: [], pickups: [], eggs: [], time: 0 };
    this.pools = { fish: [], enemies: [], projectiles: [], grime: [], pickups: [] };
  }

  clear() {
    this.snaps.length = 0;
    this.offset = null;
  }

  push(snap, nowSec) {
    const last = this.snaps[this.snaps.length - 1];
    if (last && snap.time < last.time - 0.5) this.clear(); // new game / clock reset
    if (last && snap.time <= last.time) return;
    snap.fishMap = indexBy(snap.fish, 'slot');
    snap.enemyMap = indexBy(snap.enemies, 'id');
    snap.projMap = indexBy(snap.projectiles, 'id');
    snap.grimeMap = indexBy(snap.grime, 'id');
    snap.pickupMap = indexBy(snap.pickups, 'id');
    this.snaps.push(snap);
    if (this.snaps.length > 30) this.snaps.shift();
    const sample = snap.time - nowSec;
    if (this.offset == null || Math.abs(sample - this.offset) > 1) this.offset = sample;
    else if (sample > this.offset) this.offset += (sample - this.offset) * 0.2;
    else this.offset += (sample - this.offset) * 0.03;
  }

  hasData() {
    return this.snaps.length > 0;
  }

  latest() {
    return this.snaps[this.snaps.length - 1] || null;
  }

  /** Interpolated world for local time `nowSec`. */
  sample(nowSec) {
    const n = this.snaps.length;
    if (!n) return null;
    const rt = nowSec + this.offset - DELAY;
    let a = this.snaps[0];
    let b = a;
    if (rt > a.time) {
      let i = 0;
      while (i < n - 1 && this.snaps[i + 1].time <= rt) i++;
      a = this.snaps[i];
      b = this.snaps[Math.min(i + 1, n - 1)];
      if (i > 2) this.snaps.splice(0, i - 2);
    }
    const span = b.time - a.time;
    const alpha = span > 0 ? Math.max(0, Math.min(1, (rt - a.time) / span)) : 1;
    const inv = span > 0 ? 1 / span : 0;
    const o = this.out;
    const p = this.pools;
    lerpList(o.fish, p.fish, a.fish, b.fishMap, 'slot', alpha, inv, copyFish);
    lerpList(o.enemies, p.enemies, a.enemies, b.enemyMap, 'id', alpha, inv, copyEnemy, 400);
    lerpList(o.projectiles, p.projectiles, a.projectiles, b.projMap, 'id', alpha, inv, copyKind, 400);
    lerpList(o.grime, p.grime, a.grime, b.grimeMap, 'id', alpha, inv, copyGrime);
    lerpList(o.pickups, p.pickups, a.pickups, b.pickupMap, 'id', alpha, inv, copyKind);
    o.eggs = (alpha >= 0.5 ? b : a).eggs || [];
    o.time = a.time + span * alpha;
    return o;
  }
}
