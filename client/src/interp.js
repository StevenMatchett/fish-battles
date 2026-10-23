// Snapshot buffer + interpolation (render ~100ms in the past).
import { SNAPSHOT_RATE } from '@shared/constants.js';

const DELAY = 1 / SNAPSHOT_RATE + 0.02; // ~120ms render delay

export class SnapshotBuffer {
  constructor() {
    this.snaps = [];
    this.offset = null; // serverTime - localTime
    this.fishOut = [];
    this.foodOut = [];
    this.pool = [];
    this.lastZones = null;
  }

  clear() {
    this.snaps.length = 0;
    this.offset = null;
    this.lastZones = null;
  }

  push(snap, nowSec) {
    const last = this.snaps[this.snaps.length - 1];
    if (last && snap.time < last.time - 0.5) this.clear(); // new round / clock reset
    if (last && snap.time <= last.time) return;
    const fishMap = new Map();
    for (const f of snap.fish) fishMap.set(f.id, f);
    const foodMap = new Map();
    for (const f of snap.food) foodMap.set(f.id, f);
    snap.fishMap = fishMap;
    snap.foodMap = foodMap;
    this.snaps.push(snap);
    if (this.snaps.length > 30) this.snaps.shift();
    this.lastZones = snap.zones;
    const sample = snap.time - nowSec;
    if (this.offset == null || Math.abs(sample - this.offset) > 1) this.offset = sample;
    else if (sample > this.offset) this.offset += (sample - this.offset) * 0.2; // arrived early: catch up fast
    else this.offset += (sample - this.offset) * 0.03;
  }

  hasData() {
    return this.snaps.length > 0;
  }

  latest() {
    return this.snaps[this.snaps.length - 1] || null;
  }

  /** Returns interpolated {fish, food, zones, time} for local time `nowSec`. */
  sample(nowSec) {
    const fishOut = this.fishOut;
    const foodOut = this.foodOut;
    fishOut.length = 0;
    foodOut.length = 0;
    const n = this.snaps.length;
    if (!n) return null;
    const rt = nowSec + this.offset - DELAY;
    let a = this.snaps[0];
    let b = a;
    if (rt <= a.time) {
      b = a;
    } else {
      let i = 0;
      while (i < n - 1 && this.snaps[i + 1].time <= rt) i++;
      a = this.snaps[i];
      b = this.snaps[Math.min(i + 1, n - 1)];
      // drop old snapshots we no longer need
      if (i > 2) this.snaps.splice(0, i - 2);
    }
    const span = b.time - a.time;
    const alpha = span > 0 ? Math.max(0, Math.min(1, (rt - a.time) / span)) : 1;
    const inv = span > 0 ? 1 / span : 0;
    let pi = 0;
    for (const fa of a.fish) {
      const fb = b.fishMap.get(fa.id);
      let o = this.pool[pi];
      if (!o) o = this.pool[pi] = {};
      pi++;
      o.id = fa.id;
      o.ownerIdx = fa.ownerIdx;
      o.type = fa.type;
      if (fb && fb.type === fa.type) {
        // big jumps (respawn/teleport) snap
        const dx = fb.x - fa.x;
        const dy = fb.y - fa.y;
        const jump = dx * dx + dy * dy > 100;
        o.x = jump ? fb.x : fa.x + dx * alpha;
        o.y = jump ? fb.y : fa.y + dy * alpha;
        o.vx = jump ? 0 : dx * inv;
        o.vy = jump ? 0 : dy * inv;
        o.hpPct = alpha < 0.5 ? fa.hpPct : fb.hpPct;
        o.flags = alpha < 0.5 ? fa.flags : fb.flags;
        o.radius = fa.radius + (fb.radius - fa.radius) * alpha;
      } else {
        o.x = fa.x;
        o.y = fa.y;
        o.vx = 0;
        o.vy = 0;
        o.hpPct = fa.hpPct;
        o.flags = fa.flags;
        o.radius = fa.radius;
      }
      fishOut.push(o);
    }
    for (const pa of a.food) {
      const pb = b.foodMap.get(pa.id);
      let o = this.pool[pi];
      if (!o) o = this.pool[pi] = {};
      pi++;
      o.id = pa.id;
      o.kind = pa.kind;
      if (pb) {
        o.x = pa.x + (pb.x - pa.x) * alpha;
        o.y = pa.y + (pb.y - pa.y) * alpha;
      } else {
        o.x = pa.x;
        o.y = pa.y;
      }
      foodOut.push(o);
    }
    return { fish: fishOut, food: foodOut, zones: b.zones, time: a.time + span * alpha };
  }
}
