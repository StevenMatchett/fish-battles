// One match: bodies, shooting (with lag compensation), grenades, scoring for the versus modes, and
// the Night Tide co-op mode. No sockets in here: room.js passes messages in and events out.
import {
  MODES, DIFFICULTY, STANCES, CROUCH, PRONE, MARK, MARK_KINDS, STAND, PLAYER, MELEE, GRENADE, WEAPONS, WEAPON_KEYS, SWAP_TIME, CLASSES,
  DROWNED, NIGHT, SHOP, MAX_REWIND_MS, waveOf, dirOf, shotDirs, spreadOf, falloff,
} from '../shared/constants.js';
import { SPAWNS, STATIONS, BOUNDS, BED_Y, WATER_Y, useMap, mapOf } from '../shared/map.js';
import { setGates, makeBody, setStance, stepBody, settle, eyeOf, rayWorld, rayHit, rayBody, canSee, overlaps, floorUnder, inWater, tooDeep } from '../shared/physics.js';
import { getNav } from '../shared/nav.js';
import { clamp, isNum, rand, pick, random, shuffled } from './util.js';

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const HIST = 14; // ticks of pose history kept for lag compensation

export const canUse = (p) => p.alive && !p.down;

export class Game {
  /** @param {{all:Function, to:Function, over:Function}} out event sinks */
  constructor(out, options) {
    this.out = out;
    this.mode = options.mode;
    this.night = !!MODES[options.mode].coop; // everyone against the Drowned
    this.gates = 0; // bit n: gate n of the map is open
    this.bind();
    this.teams = options.mode === 'tdm';
    this.target = options.score;
    this.diff = DIFFICULTY[options.difficulty] || DIFFICULTY.normal;
    this.nav = getNav();
    this.players = new Map();
    this.drowned = new Map();
    this.nades = [];
    this.time = 0;
    this.left = this.night ? 0 : MODES[this.mode].minutes * 60;
    this.scores = [0, 0];
    this.done = false;
    this.nextId = 1;
    // Night Tide
    this.wave = 0;
    this.prep = NIGHT.prep;
    this.queue = [];
    this.spawnT = 0;
    this.stun = 0;
    this.bellT = 0;
    this.fieldT = 0;
    this.flow = null;
  }

  /** Rooms on different maps share the process: put this match's map in play before touching it. */
  bind() { useMap(mapOf(this.mode)); setGates(this.gates); }
  /** Where a bot with nothing to shoot at should be: { key, x, y, z, r }, or null. */
  orders() { return null; }
  /** Can a bot walk to this shop, and is it worth it? */
  inReach() { return true; }

  // ---------------------------------------------------------------- players
  addPlayer(slot, { name, team, cls, bot }) {
    const p = {
      slot, name, bot, team: this.teams ? team : this.night ? 0 : -1, cls, nextCls: cls,
      body: makeBody(), hist: [], alive: false, down: false, respawnT: 0, hp: 0, maxHp: 100, armor: 0, hurtT: 99, shield: 0,
      guns: [], cur: 0, forge: 0, reloadT: 0, swapT: 0, credit: 0, meleeT: 0, nades: 0, nadeT: 0, seq: 0, ads: false, sprint: false,
      kills: 0, deaths: 0, assists: 0, score: 0, scrap: NIGHT.startScrap, revives: 0, hitBy: new Map(), bleed: 0, reviving: -1, reviveT: 0,
      lastPos: 0, budget: 1, corr: 0, marks: MARK.burst,
    };
    this.players.set(slot, p);
    this.spawn(p);
    return p;
  }

  removePlayer(slot) {
    this.players.delete(slot);
  }

  friendly(a, b) {
    return a === b || this.night || (this.teams && a.team === b.team);
  }

  spawn(p) {
    p.cls = p.nextCls;
    const c = CLASSES[p.cls];
    const s = this.pickSpawn(p);
    const y = Math.max(0, floorUnder(s.x, 0.4, s.z));
    p.body = makeBody(s.x, y, s.z, s.yaw);
    p.hist.length = 0;
    p.alive = true;
    p.down = false;
    p.maxHp = c.hp || PLAYER.hp;
    p.hp = p.maxHp;
    p.armor = 0;
    p.shield = PLAYER.spawnShield;
    p.hurtT = 99;
    p.guns = [c.primary, 'pip'].map((key) => ({ key, ammo: WEAPONS[key].mag, reserve: WEAPONS[key].reserve }));
    p.cur = 0;
    p.reloadT = 0;
    p.swapT = 0;
    p.nades = c.grenades;
    p.hitBy.clear();
    p.budget = 1;
    p.corr++;
    this.out.to(p.slot, { k: 'spawn', x: r3(s.x), y: r3(y), z: r3(s.z), yaw: r3(s.yaw), corr: p.corr, cls: p.cls });
  }

  pickSpawn(p) {
    const foes = [...this.players.values()].filter((q) => q.alive && !this.friendly(p, q));
    const mates = [...this.players.values()].filter((q) => q !== p && q.alive);
    const near = (s, list) => list.reduce((m, q) => Math.min(m, Math.hypot(q.body.x - s.x, q.body.z - s.z)), 99);
    let list = this.night ? SPAWNS.night : this.teams ? SPAWNS.team[p.team] : SPAWNS.dm;
    if (this.teams && list.every((s) => near(s, foes) < 14)) list = SPAWNS.team[1 - p.team]; // home yard overrun: swap ends
    let best = list[0], bs = -Infinity;
    for (const s of list) {
      const d = near(s, foes);
      let v = Math.min(d, 40) + random() * 8 - (near(s, mates) < 1.5 ? 60 : 0);
      if (this.night) v -= near(s, mates) < 99 ? near(s, mates) * 0.7 : 0;
      if (d < 30 && foes.some((q) => canSee({ x: s.x, y: 1.6, z: s.z }, eyeOf(q.body)))) v -= 30;
      if (v > bs) { bs = v; best = s; }
    }
    return best;
  }

  setClass(slot, cls) {
    const p = this.players.get(slot);
    if (p && Number.isInteger(cls) && CLASSES[cls]) p.nextCls = cls;
  }

  gun(p) { return p.guns[p.cur]; }

  /** Speed limit for a body right now. */
  speedOf(p, sprint) {
    const c = CLASSES[p.cls], w = WEAPONS[this.gun(p)?.key || 'pip'];
    const s = sprint && p.body.stance === STAND ? PLAYER.sprint : STANCES[p.body.stance].speed;
    return s * (c.speed || 1) * w.move;
  }

  /** A human client reporting where it moved to. */
  move(slot, m) {
    const p = this.players.get(slot);
    if (!p || !canUse(p) || m.corr !== p.corr) return;
    if (![m.x, m.y, m.z, m.yaw, m.pitch, m.lean].every(isNum)) return;
    const b = p.body;
    b.yaw = m.yaw % (Math.PI * 2);
    b.pitch = clamp(m.pitch, -1.5, 1.5);
    const st = m.st === PRONE ? (tooDeep(m.y) ? CROUCH : PRONE) : m.st === CROUCH ? CROUCH : STAND;
    p.sprint = !!m.sp && st === STAND;
    p.ads = !!m.ads;
    p.leanTo = clamp(m.lean, -1, 1);
    const elapsed = Math.min(0.5, this.time - p.lastPos);
    p.lastPos = this.time;
    p.budget = Math.min(3, p.budget + elapsed * PLAYER.sprint * 1.3);
    const x = clamp(m.x, -BOUNDS.x, BOUNDS.x), z = clamp(m.z, -BOUNDS.z, BOUNDS.z), y = clamp(m.y, BED_Y, 12);
    const d = Math.hypot(x - b.x, z - b.z);
    const mid = 0.5;
    let ok = d <= p.budget + 0.05 && y - b.y < 1.7 && !overlaps(x, y + 0.02, z, STANCES[st].h - 0.04, PLAYER.r - 0.03);
    if (ok && d > 0.35) { // no walking through walls between two reports
      const top = Math.max(b.y, y) + mid;
      ok = rayWorld(b.x, top, b.z, (x - b.x) / d, 0, (z - b.z) / d, d) >= d - 1e-3;
    }
    if (!ok) {
      p.corr++;
      this.out.to(slot, { k: 'corr', x: r3(b.x), y: r3(b.y), z: r3(b.z), corr: p.corr });
      return;
    }
    p.budget -= d;
    b.vx = elapsed > 0 ? (x - b.x) / Math.max(elapsed, 0.03) : 0;
    b.vz = elapsed > 0 ? (z - b.z) / Math.max(elapsed, 0.03) : 0;
    b.moving = Math.hypot(b.vx, b.vz) > 0.6;
    b.x = x; b.y = y; b.z = z;
    b.stance = st;
    b.air = !!m.air;
    if (d > 0.05) p.shield = Math.min(p.shield, 0.6);
  }

  // ---------------------------------------------------------------- shooting
  select(p, i) {
    if (!canUse(p) || i === p.cur || !p.guns[i]) return;
    p.cur = i;
    p.reloadT = 0;
    p.swapT = SWAP_TIME;
  }

  reload(p) {
    const g = this.gun(p), w = g && WEAPONS[g.key];
    if (!canUse(p) || !g || p.reloadT > 0 || g.ammo >= w.mag || g.reserve <= 0) return;
    p.reloadT = w.reload;
    this.out.all({ k: 'reload', s: p.slot });
  }

  /** Where everyone was `rt` (server ms); the shooter's client was drawing that moment. */
  poseAt(p, rt) {
    const h = p.hist;
    if (!h.length || rt >= h[h.length - 1].t) return p.body || p; // the Drowned are their own bodies
    for (let i = h.length - 1; i > 0; i--) {
      const a = h[i - 1], b = h[i];
      if (rt < a.t) continue;
      const k = (rt - a.t) / Math.max(1, b.t - a.t);
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, yaw: b.yaw, stance: b.stance, eyeH: a.eyeH + (b.eyeH - a.eyeH) * k, lean: a.lean + (b.lean - a.lean) * k };
    }
    return h[0];
  }

  /**
   * Fire the current weapon. m: { seq, yaw, pitch, sp?, rt?, o? }. Humans send their own eye position
   * (checked against ours) and the moment they were looking at.
   */
  fire(p, m) {
    const g = this.gun(p);
    if (!g || !canUse(p) || p.swapT > 0.08 || p.reloadT > 0.08) return false;
    const w = WEAPONS[g.key];
    if (![m.yaw, m.pitch].every(isNum) || !Number.isInteger(m.seq)) return false;
    if (g.ammo <= 0) { this.reload(p); return false; }
    if (p.credit < 0.999) return false;
    p.credit -= 1;
    g.ammo--;
    p.shield = 0;
    p.reloadT = 0;
    const b = p.body, yaw = m.yaw, pitch = clamp(m.pitch, -1.55, 1.55);
    const eye = eyeOf(b);
    if (Array.isArray(m.o) && m.o.length === 3 && m.o.every(isNum)) {
      const c = { x: m.o[0], y: m.o[1], z: m.o[2] };
      if (Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z) < 1 && canSee(eye, c)) { eye.x = c.x; eye.y = c.y; eye.z = c.z; }
    }
    const floor = spreadOf(w, { stance: b.stance }, p.ads ? 1 : 0) * 0.6;
    const spread = isNum(m.sp) ? clamp(m.sp, floor, 0.4) : spreadOf(w, b, p.ads ? 1 : 0);
    const now = this.time * 1000;
    const rt = isNum(m.rt) ? clamp(m.rt, now - MAX_REWIND_MS, now) : now;
    const dmgK = 1 + p.forge * NIGHT.forgeBonus;
    const ends = [];
    const dealt = new Map(); // target -> {dmg, head}
    const range = Math.max(90, w.far);
    for (const d of shotDirs(w, yaw, pitch, spread, p.slot, m.seq)) {
      let t = rayWorld(eye.x, eye.y, eye.z, d.x, d.y, d.z, range);
      let kind = t < range ? 1 : 0; // 0 air, 1 wall, 2 body
      let hitOn = null, head = false;
      for (const q of this.players.values()) {
        if (!q.alive || this.friendly(p, q)) continue;
        const h = rayBody(eye, d, this.poseAt(q, rt), t);
        if (h && h.t < t) { t = h.t; hitOn = q; head = h.head; kind = 2; }
      }
      for (const z of this.drowned.values()) {
        const def = DROWNED[z.key];
        const h = rayBody(eye, d, this.poseAt(z, rt), t, def.scale);
        if (h && h.t < t) { t = h.t; hitOn = z; head = h.head; kind = 2; }
      }
      ends.push([r2(eye.x + d.x * t), r2(eye.y + d.y * t), r2(eye.z + d.z * t), kind]);
      if (hitOn) {
        const e = dealt.get(hitOn) || { dmg: 0, head: false };
        e.dmg += w.dmg * falloff(w, t) * (head ? w.head : 1) * dmgK;
        e.head ||= head;
        dealt.set(hitOn, e);
      }
    }
    this.out.all({ k: 'shot', s: p.slot, w: WEAPON_KEYS.indexOf(g.key), o: [r2(eye.x), r2(eye.y), r2(eye.z)], e: ends });
    p.firedAt = this.time;
    for (const [q, e] of dealt) {
      if (q.key) this.hurtDrowned(q, e.dmg, p, e.head);
      else this.hurt(q, e.dmg, p, g.key, e.head);
    }
    return true;
  }

  /**
   * Mark what a player is looking at for everyone on their side. Living things win over the wall behind them,
   * with a little forgiveness; an enemy is marked where they were seen, not followed.
   */
  mark(p, m) {
    if (!p.alive || this.mode === 'dm' || p.marks < 1 || ![m.yaw, m.pitch].every(isNum)) return;
    p.marks--;
    const eye = eyeOf(p.body), d = dirOf(m.yaw, clamp(m.pitch, -1.55, 1.55)), now = this.time * 1000;
    const rt = isNum(m.rt) ? clamp(m.rt, now - MAX_REWIND_MS, now) : now;
    let best = null, off = 1;
    const look = (q, kind, up, extra) => {
      const o = this.poseAt(q, rt), c = { x: o.x, y: o.y + up, z: o.z };
      const dx = c.x - eye.x, dy = c.y - eye.y, dz = c.z - eye.z, l = Math.hypot(dx, dy, dz) || 1;
      const a = Math.acos(clamp((dx * d.x + dy * d.y + dz * d.z) / l, -1, 1)) / (0.025 + 0.5 / l);
      if (a < off && canSee(eye, c)) { off = a; best = { ...c, ty: MARK_KINDS[kind], ...extra }; }
    };
    for (const q of this.players.values()) {
      if (!q.alive || q === p) continue;
      if (!this.friendly(p, q)) look(q, 'foe', q.body.eyeH * 0.75);
      else if (q.down) look(q, 'fallen', 0.4, { id: q.slot });
    }
    for (const z of this.drowned.values()) look(z, 'drowned', 1.1 * DROWNED[z.key].scale, { id: z.id });
    if (!best) {
      let t = rayWorld(eye.x, eye.y, eye.z, d.x, d.y, d.z, MARK.range);
      if (d.y < 0 && eye.y > WATER_Y) { // the canal's surface, not its bed
        const w = (WATER_Y - eye.y) / d.y;
        if (w < t && floorUnder(eye.x + d.x * w, WATER_Y, eye.z + d.z * w) < WATER_Y - 0.1) t = w;
      }
      if (t >= MARK.range) return; // sky
      best = { x: eye.x + d.x * t, y: eye.y + d.y * t, z: eye.z + d.z * t, ty: MARK_KINDS.place };
      if (this.night) {
        const i = STATIONS.findIndex((s) => Math.hypot(s.x - best.x, s.z - best.z) < 1.6 && Math.abs(s.y + 1 - best.y) < 2);
        if (i >= 0) best = { x: STATIONS[i].x, y: STATIONS[i].y + 1.4, z: STATIONS[i].z, ty: MARK_KINDS.shop, id: i };
      }
    }
    const ev = { k: 'mark', s: p.slot, ...best, x: r2(best.x), y: r2(best.y), z: r2(best.z) };
    for (const q of this.players.values()) if (!q.bot && this.friendly(p, q)) this.out.to(q.slot, ev);
  }

  melee(p) {
    if (!canUse(p) || p.meleeT > 0) return;
    p.meleeT = MELEE.cooldown;
    p.reloadT = 0;
    p.shield = 0;
    this.out.all({ k: 'melee', s: p.slot });
    const eye = eyeOf(p.body), f = dirOf(p.body.yaw, p.body.pitch);
    let best = null, bd = MELEE.range + 0.4;
    const consider = (q, scale = 1) => {
      const c = { x: q.body ? q.body.x : q.x, y: (q.body || q).y + 1 * scale, z: q.body ? q.body.z : q.z };
      const dx = c.x - eye.x, dy = c.y - eye.y, dz = c.z - eye.z, d = Math.hypot(dx, dz);
      if (d < bd && Math.abs(dy) < 1.8 && (dx * f.x + dz * f.z) / (d || 1) > 0.6 * Math.hypot(f.x, f.z) && canSee(eye, c)) { bd = d; best = q; }
    };
    for (const q of this.players.values()) if (q.alive && !this.friendly(p, q)) consider(q);
    for (const z of this.drowned.values()) consider(z, DROWNED[z.key].scale);
    if (!best) return;
    if (best.key) this.hurtDrowned(best, MELEE.dmg * (1 + p.forge * 0.5), p, false, 'melee');
    else {
      // from behind is always lethal
      const back = Math.cos(best.body.yaw - p.body.yaw) > 0.5;
      this.hurt(best, back ? 999 : MELEE.dmg, p, 'melee', false);
    }
  }

  throwNade(p, yaw, pitch) {
    if (!canUse(p) || p.nades <= 0 || p.nadeT > 0 || !isNum(yaw) || !isNum(pitch)) return;
    p.nades--;
    p.nadeT = GRENADE.cooldown;
    p.reloadT = 0;
    p.shield = 0;
    const e = eyeOf(p.body), d = dirOf(yaw, clamp(pitch, -1.5, 1.5));
    this.nades.push({ id: this.nextId++, by: p.slot, x: e.x, y: e.y - 0.1, z: e.z, vx: d.x * GRENADE.throw + p.body.vx * 0.4, vy: d.y * GRENADE.throw + GRENADE.up, vz: d.z * GRENADE.throw + p.body.vz * 0.4, t: GRENADE.fuse });
    this.out.all({ k: 'throw', s: p.slot });
  }

  tickNades(dt) {
    for (const n of this.nades) {
      n.t -= dt;
      n.vy -= PLAYER.gravity * dt;
      let left = dt;
      for (let i = 0; i < 3 && left > 1e-4; i++) {
        const v = Math.hypot(n.vx, n.vy, n.vz);
        if (v < 0.05) break;
        const dx = n.vx / v, dy = n.vy / v, dz = n.vz / v, want = v * left;
        const t = rayWorld(n.x, n.y, n.z, dx, dy, dz, want + 0.08);
        const go = Math.max(0, Math.min(want, t - 0.08));
        n.x += dx * go; n.y += dy * go; n.z += dz * go;
        if (t >= want + 0.08) break;
        const { nx, ny, nz } = rayHit;
        const dot = n.vx * nx + n.vy * ny + n.vz * nz;
        n.vx = (n.vx - 2 * dot * nx) * (nx ? 0.4 : 0.68); n.vy = (n.vy - 2 * dot * ny) * (ny ? 0.36 : 0.8); n.vz = (n.vz - 2 * dot * nz) * (nz ? 0.4 : 0.68);
        if (ny > 0 && n.vy < 1) n.vy = 0;
        left -= go / v + 1e-3;
      }
    }
    const boom = this.nades.filter((n) => n.t <= 0);
    if (!boom.length) return;
    this.nades = this.nades.filter((n) => n.t > 0);
    for (const n of boom) this.explode(n);
  }

  explode(n) {
    this.out.all({ k: 'boom', x: r2(n.x), y: r2(n.y), z: r2(n.z) });
    const c = { x: n.x, y: n.y + 0.25, z: n.z };
    const by = this.players.get(n.by);
    const power = (x, y, z) => {
      const d = Math.hypot(x - c.x, y - c.y, z - c.z);
      return d < GRENADE.radius && canSee(c, { x, y, z }) ? GRENADE.dmg * (1 - (d / GRENADE.radius) ** 1.3) : 0;
    };
    for (const q of this.players.values()) {
      if (!q.alive || (by && q !== by && this.friendly(by, q))) continue;
      const b = q.body, dmg = Math.max(power(b.x, b.y + b.eyeH * 0.6, b.z), power(b.x, b.y + b.eyeH, b.z)) * (b.stance === PRONE ? 0.6 : 1) * (q === by && this.night ? 0.4 : 1);
      if (dmg > 1) this.hurt(q, dmg, by || null, 'grenade', false, c);
    }
    for (const z of [...this.drowned.values()]) {
      const dmg = power(z.x, z.y + 1, z.z) * 2;
      if (dmg > 1) this.hurtDrowned(z, dmg, by, false, 'grenade');
    }
  }

  // ---------------------------------------------------------------- damage
  hurt(q, dmg, by, how, head = false, from = null) {
    if (!q.alive || q.down || q.shield > 0 || this.done) return;
    if (q.armor > 0) { const a = Math.min(q.armor, dmg * 0.6); q.armor -= a; dmg -= a; }
    q.hp -= dmg;
    q.hurtT = 0;
    q.reviving = -1;
    const src = from || by?.body || by;
    this.out.to(q.slot, { k: 'hurt', d: Math.round(dmg), x: src ? r2(src.x) : 0, z: src ? r2(src.z) : 0 });
    if (by && by.slot !== undefined && by !== q) {
      q.hitBy.set(by.slot, this.time);
      this.out.to(by.slot, { k: 'hit', head, kill: q.hp <= 0 });
    }
    q.lastHurtBy = by && by.slot !== undefined ? by.slot : -1;
    if (q.hp > 0) return;
    q.hp = 0;
    if (this.night) return this.downPlayer(q);
    this.kill(q, by, how, head);
  }

  kill(q, by, how, head) {
    q.alive = false;
    q.deaths++;
    q.respawnT = PLAYER.respawn;
    const killer = by && by.slot !== undefined && by !== q ? by : null;
    if (killer) {
      killer.kills++;
      killer.score += 100;
      if (this.teams) this.scores[killer.team]++;
      for (const [slot, t] of q.hitBy) {
        const a = this.players.get(slot);
        if (a && a !== killer && this.time - t < 8 && !this.friendly(a, q)) { a.assists++; a.score += 40; }
      }
    } else {
      q.kills = Math.max(0, q.kills - 1);
    }
    this.out.all({ k: 'kill', s: killer ? killer.slot : -1, v: q.slot, h: how, head: !!head });
    if (this.teams ? this.scores.some((s) => s >= this.target) : killer && killer.kills >= this.target) this.finish();
  }

  finish() {
    if (this.done) return;
    this.done = true;
    const list = [...this.players.values()].map((p) => ({ slot: p.slot, name: p.name, bot: p.bot, team: p.team, kills: p.kills, deaths: p.deaths, assists: p.assists, score: p.score, revives: p.revives }));
    list.sort((a, b) => (this.night ? b.score - a.score : b.kills - a.kills || a.deaths - b.deaths));
    const [a, b] = this.scores;
    this.out.over({ mode: this.mode, scores: this.scores, winner: this.teams ? (a === b ? -1 : a > b ? 0 : 1) : list[0]?.slot ?? -1, wave: this.wave, time: Math.round(this.time), players: list });
  }

  // ---------------------------------------------------------------- Night Tide
  downPlayer(p) {
    p.down = true;
    p.bleed = NIGHT.bleedOut;
    p.body.stance = PRONE;
    p.reloadT = 0;
    this.out.all({ k: 'down', s: p.slot });
    this.checkWipe();
  }
  checkWipe() {
    if ([...this.players.values()].every((p) => !p.alive || p.down)) this.finish();
  }

  hurtDrowned(z, dmg, by, head, how = '') {
    if (!this.drowned.has(z.id)) return;
    z.hp -= dmg;
    const dead = z.hp <= 0;
    if (by) {
      const pay = dead ? DROWNED[z.key].pay * (head ? 1.4 : 1) + (how === 'melee' ? 30 : 0) : NIGHT.hitPay;
      by.scrap += Math.round(pay);
      by.score += Math.round(pay);
      if (dead) by.kills++;
      this.out.to(by.slot, { k: 'hit', head, kill: dead });
      z.target = by.slot;
    }
    if (!dead) return;
    this.drowned.delete(z.id);
    this.out.all({ k: 'zdie', id: z.id, x: r2(z.x), y: r2(z.y), z: r2(z.z), ty: DROWNED[z.key].id });
  }

  startWave() {
    this.wave++;
    const w = waveOf(this.wave, this.players.size, this.diff);
    const list = [];
    for (let i = 0; i < w.count; i++) list.push(i < w.barges ? 'barge' : i < w.barges + w.eels ? 'eel' : 'wader');
    this.queue = shuffled(list);
    this.waveInfo = w;
    this.spawnT = 0;
    this.out.all({ k: 'wave', n: this.wave, count: list.length });
  }

  /** @param {{x,y,z}} [at] exactly here, instead of out of the water somewhere */
  spawnDrowned(key, at) {
    const def = DROWNED[key];
    const live = [...this.players.values()].filter(canUse);
    // prefer canal spots that are neither on top of anyone nor on the far side of town
    const spots = SPAWNS.tide.map((s) => ({ s, d: live.reduce((m, p) => Math.min(m, Math.hypot(p.body.x - s.x, p.body.z - s.z)), 99) })).filter((o) => o.d > 7).sort((a, b) => a.d - b.d).slice(0, 5);
    const { s } = at ? { s: at } : spots.length ? pick(spots) : { s: pick(SPAWNS.tide) };
    const j = at ? 0.25 : 1, b = makeBody(s.x + rand(-j, j), s.y ?? BED_Y, s.z + rand(-j, j), rand(0, 6));
    Object.assign(b, { id: this.nextId++, key, hp: def.hp * this.waveInfo.hp, maxHp: def.hp * this.waveInfo.hp, atk: 0, hist: [], speedK: rand(0.88, 1.15) * Math.min(1.35, 1 + this.wave * 0.02), target: -1, stuck: 0, idle: 0, ix: 0, iz: 0 });
    this.drowned.set(b.id, b);
    return b;
  }

  tickNight(dt) {
    this.stun = Math.max(0, this.stun - dt);
    this.bellT = Math.max(0, this.bellT - dt);
    if (this.prep > 0) {
      this.prep -= dt;
      if (this.prep <= 0) this.startWave();
    } else {
      this.spawnT -= dt;
      if (this.queue.length && this.spawnT <= 0 && this.drowned.size < NIGHT.maxAlive) {
        this.spawnT = this.waveInfo.gap * rand(0.7, 1.3);
        this.spawnDrowned(this.queue.pop());
      }
      if (!this.queue.length && !this.drowned.size) this.endWave();
    }
    this.tickTide(dt);
  }

  /** The fallen, and every Drowned. */
  tickTide(dt) {
    for (const p of this.players.values()) this.tickRevive(p, dt);
    if (this.done) return;

    this.fieldT -= dt;
    if (this.drowned.size && (this.fieldT <= 0 || !this.flow)) {
      this.fieldT = 0.4;
      const t = [];
      for (const p of this.players.values()) if (canUse(p)) t.push(this.nav.nodeAt(p.body.x, p.body.y, p.body.z, this.nav.tide));
      this.flow = this.nav.field(t);
    }
    for (const z of this.drowned.values()) this.tickDrowned(z, dt);
  }

  endWave() {
    this.prep = NIGHT.prep;
    for (const p of this.players.values()) {
      p.scrap += NIGHT.wavePay;
      this.bringBack(p);
    }
    this.out.all({ k: 'clear', n: this.wave });
  }

  /** Dead: respawn with the guns they had. Down: on their feet. */
  bringBack(p) {
    if (p.alive) { if (p.down) this.getUp(p); return; }
    const keep = p.guns, f = p.forge;
    this.spawn(p);
    if (keep.length) { p.guns = keep; p.forge = f; for (const g of keep) g.reserve = Math.max(g.reserve, WEAPONS[g.key].mag * 2); }
  }

  getUp(p) {
    p.down = false;
    p.hp = NIGHT.reviveHp;
    p.shield = 1.5;
    p.hurtT = 0;
    this.out.all({ k: 'up', s: p.slot });
  }

  tickRevive(p, dt) {
    if (p.down) {
      const helped = [...this.players.values()].some((q) => q.reviving === p.slot);
      if (!helped) p.bleed -= dt;
      if (p.bleed <= 0) {
        p.down = false;
        p.alive = false;
        p.deaths++;
        this.out.all({ k: 'kill', s: -1, v: p.slot, h: 'tide', head: false });
        this.checkWipe();
      }
      return;
    }
    if (p.reviving < 0) { p.reviveT = 0; return; }
    const q = this.players.get(p.reviving);
    if (!q || !q.down || !p.alive || Math.hypot(q.body.x - p.body.x, q.body.z - p.body.z) > NIGHT.reviveRange + 0.5 || Math.abs(q.body.y - p.body.y) > 1.5) { p.reviving = -1; return; }
    p.reviveT += dt;
    if (p.reviveT >= NIGHT.reviveTime) {
      p.reviving = -1;
      p.revives++;
      p.score += 150;
      p.scrap += 100;
      this.getUp(q);
    }
  }

  /** Hold-to-use on a fallen teammate (on = true/false). */
  setRevive(p, on) {
    if (!this.night || !canUse(p) || !on) { p.reviving = -1; return; }
    if (p.reviving >= 0) return;
    let best = -1, bd = NIGHT.reviveRange;
    for (const q of this.players.values()) {
      const d = Math.hypot(q.body.x - p.body.x, q.body.z - p.body.z);
      if (q.down && d < bd && Math.abs(q.body.y - p.body.y) < 1.5) { bd = d; best = q.slot; }
    }
    p.reviving = best;
  }

  priceOf(p, key) {
    return key === 'forge' ? SHOP.forge.cost * (p.forge + 1) : SHOP[key].cost;
  }

  /** Buy from the station in reach. Returns an error string, or null. */
  buy(p, index) {
    const s = STATIONS[index];
    if (!this.night || !s || !canUse(p)) return null;
    const b = p.body;
    if (Math.hypot(s.x - b.x, s.z - b.z) > NIGHT.useRange + 0.4 || Math.abs(s.y - b.y) > 1.5) return null;
    const key = s.key, cost = this.priceOf(p, key);
    if (key === 'vest' && p.armor >= NIGHT.vest) return 'Your vest is in one piece.';
    if (key === 'forge' && p.forge >= NIGHT.forgeMax) return 'The smith can do no more.';
    if (key === 'bell' && this.bellT > 0) return `The bell is still swinging (${Math.ceil(this.bellT)}s).`;
    if (p.scrap < cost) return `Not enough scrap (${cost} needed).`;
    if (key === 'ammo') {
      if (p.guns.every((g) => g.reserve >= WEAPONS[g.key].reserve) && p.nades >= GRENADE.max) return 'You are fully stocked.';
      for (const g of p.guns) g.reserve = WEAPONS[g.key].reserve;
      p.nades = GRENADE.max;
    } else if (key === 'vest') p.armor = NIGHT.vest;
    else if (key === 'forge') p.forge++;
    else if (key === 'bell') { this.stun = NIGHT.bellStun; this.bellT = NIGHT.bellCooldown; this.out.all({ k: 'bell', s: p.slot }); } else {
      const own = p.guns.find((g) => g.key === key);
      if (own) { own.reserve = WEAPONS[key].reserve; own.ammo = WEAPONS[key].mag; } else { p.guns[0] = { key, ammo: WEAPONS[key].mag, reserve: WEAPONS[key].reserve }; p.cur = 0; p.reloadT = 0; p.swapT = SWAP_TIME; }
    }
    p.scrap -= cost;
    this.out.to(p.slot, { k: 'bought', key });
    return null;
  }

  tickDrowned(z, dt) {
    const def = DROWNED[z.key];
    z.atk = Math.max(0, z.atk - dt);
    let near = null, nd = Infinity;
    for (const p of this.players.values()) {
      if (!canUse(p)) continue;
      const d = Math.hypot(p.body.x - z.x, p.body.z - z.z) + Math.abs(p.body.y - z.y) * 2;
      if (d < nd) { nd = d; near = p; }
    }
    const wish = { x: 0, z: 0 };
    if (near && this.stun <= 0) {
      const dx = near.body.x - z.x, dz = near.body.z - z.z, d = Math.hypot(dx, dz) || 1;
      const eyeZ = { x: z.x, y: z.y + 1.3, z: z.z };
      const level = Math.abs(near.body.y - z.y) < 1.3;
      // someone on the other side of a wall isn't within reach: keep walking round to them
      if (d < def.reach && level && canSee(eyeZ, { x: near.body.x, y: near.body.y + near.body.eyeH * 0.8, z: near.body.z })) {
        z.yaw = Math.atan2(-dx, -dz);
        if (z.atk <= 0) {
          z.atk = def.rate;
          this.out.all({ k: 'swipe', id: z.id });
          this.hurt(near, def.dmg * this.diff.zdmg, z, 'tide');
        }
      } else {
        let tx = near.body.x, tz = near.body.z;
        if (!(d < 5 && Math.abs(near.body.y - z.y) < 0.3 && canSee({ x: z.x, y: z.y + 0.5, z: z.z }, { x: tx, y: near.body.y + 0.5, z: tz })) && this.flow) {
          const n = this.nav.nodeAt(z.x, z.y, z.z);
          if (n >= 0) { const a = this.nav.ahead(this.flow, n, 3); tx = this.nav.X[a]; tz = this.nav.Z[a]; }
        }
        const ex = tx - z.x, ez = tz - z.z, l = Math.hypot(ex, ez) || 1;
        wish.x = ex / l; wish.z = ez / l;
        z.yaw = Math.atan2(-wish.x, -wish.z);
      }
      // shuffle apart
      for (const o of this.drowned.values()) {
        if (o === z) continue;
        const ox = z.x - o.x, oz = z.z - o.z, q = ox * ox + oz * oz;
        if (q < 0.6 && q > 1e-6 && Math.abs(o.y - z.y) < 1) { const f = (0.6 - q) / Math.sqrt(q); wish.x += ox * f; wish.z += oz * f; }
      }
    }
    // going nowhere for a long time: back into the canal and out somewhere else
    if (Math.hypot(z.x - z.ix, z.z - z.iz) > 2 || (nd < 3 && z.atk > 0) || this.stun > 0) { z.idle = 0; z.ix = z.x; z.iz = z.z; } else if ((z.idle += dt) > 15) {
      this.drowned.delete(z.id);
      this.queue.push(z.key);
      return;
    }
    const px = z.x, pz = z.z;
    stepBody(z, wish, def.speed * z.speedK / (inWater(z) ? PLAYER.wade : 1), false, 0, dt);
    // wedged on something: hop loose, sideways
    if ((wish.x || wish.z) && Math.hypot(z.x - px, z.z - pz) < def.speed * dt * 0.15) {
      z.stuck += dt;
      if (z.stuck > 0.8) { z.stuck = 0; z.vy = 4; z.ground = false; z.vx = rand(-3, 3); z.vz = rand(-3, 3); }
    } else z.stuck = 0;
  }

  // ---------------------------------------------------------------- tick
  tick(dt) {
    if (this.done) return;
    this.time += dt;
    for (const p of this.players.values()) {
      if (!p.alive) {
        if (!this.night && (p.respawnT -= dt) <= 0) this.spawn(p);
        continue;
      }
      const g = this.gun(p), w = WEAPONS[g.key];
      p.credit = Math.min(p.bot ? 1 : 1.6, p.credit + w.rate * dt);
      p.shield = Math.max(0, p.shield - dt);
      p.marks = Math.min(MARK.burst, p.marks + MARK.refill * dt);
      p.swapT = Math.max(0, p.swapT - dt);
      p.meleeT = Math.max(0, p.meleeT - dt);
      p.nadeT = Math.max(0, p.nadeT - dt);
      if (p.reloadT > 0 && (p.reloadT -= dt) <= 0) {
        p.reloadT = 0;
        const n = Math.min(w.mag - g.ammo, g.reserve);
        g.ammo += n; g.reserve -= n;
      }
      p.hurtT += dt;
      if (!p.down && p.hurtT > PLAYER.regenDelay && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + PLAYER.regen * dt);
      if (!p.bot) settle(p.body, p.leanTo || 0, dt);
    }
    this.tickNades(dt);
    if (this.night) this.tickNight(dt);
    const t = this.time * 1000;
    const snap = (o, b) => {
      o.hist.push({ t, x: b.x, y: b.y, z: b.z, yaw: b.yaw, stance: b.stance, eyeH: b.eyeH, lean: b.lean });
      if (o.hist.length > HIST) o.hist.shift();
    };
    for (const p of this.players.values()) if (p.alive) snap(p, p.body);
    for (const z of this.drowned.values()) snap(z, z);
    if (!this.night && !this.done) {
      this.left -= dt;
      if (this.left <= 0) this.finish();
    }
  }

  // ---------------------------------------------------------------- snapshots
  /** Shared part of a snapshot (everyone gets the same). */
  snapshot() {
    const p = [];
    for (const q of this.players.values()) {
      const b = q.body;
      const flags = (q.alive ? 1 : 0) | (q.down ? 2 : 0) | (q.ads ? 4 : 0) | (q.sprint ? 8 : 0) | (b.air ? 16 : 0) | (q.reloadT > 0 ? 32 : 0) | (q.shield > 0 ? 64 : 0);
      p.push([q.slot, r2(b.x), r2(b.y), r2(b.z), r3(b.yaw), r3(b.pitch), b.stance, r2(b.lean), flags, WEAPON_KEYS.indexOf(this.gun(q)?.key), q.kills, q.deaths, q.assists, q.score, q.down ? Math.ceil(q.bleed) : this.night ? Math.round(q.hp) : 0]);
    }
    const s = { t: 's', ts: Math.round(this.time * 1000), p, g: this.nades.map((n) => [n.id, r2(n.x), r2(n.y), r2(n.z)]) };
    if (this.night) {
      s.z = [...this.drowned.values()].map((z) => [z.id, DROWNED[z.key].id, r2(z.x), r2(z.y), r2(z.z), r2(z.yaw), r2(z.hp / z.maxHp)]);
      s.n = [this.wave, Math.max(0, Math.ceil(this.prep)), this.queue.length + this.drowned.size, r2(this.stun), Math.ceil(this.bellT)];
    } else {
      s.left = Math.ceil(this.left);
      s.sc = this.scores;
    }
    return s;
  }

  /** A player's private numbers. */
  selfState(p) {
    return {
      hp: Math.ceil(p.hp), mx: p.maxHp, ar: Math.round(p.armor), al: p.alive, dn: p.down, rs: p.alive ? 0 : this.night ? -1 : r2(Math.max(0, p.respawnT)),
      gu: p.guns.map((g) => [g.key, g.ammo, g.reserve]), cur: p.cur, rl: r2(p.reloadT), nd: p.nades, sc: p.scrap, fg: p.forge, corr: p.corr, nc: p.nextCls,
      rv: p.reviving >= 0 ? r2(p.reviveT / NIGHT.reviveTime) : 0,
    };
  }
}
