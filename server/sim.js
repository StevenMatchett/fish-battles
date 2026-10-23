// Authoritative world simulation for one room: fish, food, combat, zones, scoring.
import {
  TANK, LEADER, UNITS, SHARK, FISH_TYPE, MAX_ARMY, AGGRO_RANGE, LEASH_RANGE, FOOD_KIND, FOOD,
  FOOD_SINK_SPEED, FOOD_LIFETIME, FOOD_SPAWN_PER_SEC_BASE, FOOD_SPAWN_PER_SEC_PER_PLAYER, MAX_FOOD,
  ZONES, CAPTURE_RATE, LEADER_CAPTURE_WEIGHT, KILL_POINTS_LEADER, KILL_POINTS_UNIT, RESPAWN_TIME,
  DEATH_FOOD_DROP, SPAWN_PROTECTION, NEUTRAL, MAX_PLAYERS,
} from '../shared/constants.js';
import {
  encodeSnapshot, FLAG_FACING_LEFT, FLAG_DASHING, FLAG_ATTACKING, FLAG_INVULNERABLE, FLAG_HURT,
} from '../shared/protocol.js';
import { SpatialGrid, clamp, rand, filterInPlace } from './util.js';
import { EventDirector } from './events.js';

const HALF_W = TANK.W / 2;
const FOOD_HARD_CAP = MAX_FOOD + 100; // events / death drops may exceed MAX_FOOD, never this
const GOLDEN_ANGLE = 2.399963;
const MAX_FISH_RADIUS = Math.max(LEADER.maxRadius, ...Object.values(UNITS).map((u) => u.radius));
const AGGRO2 = AGGRO_RANGE * AGGRO_RANGE;
const DROP_AGGRO2 = (AGGRO_RANGE * 1.5) ** 2;
const LEASH2 = LEASH_RANGE * LEASH_RANGE;
const RETARGET = 0.3; // seconds between unit target scans
const MEGA_SINK_MULT = 0.6;
const MEGA_LIFE_MULT = 1.6;

const SPAWN_WEIGHTS = [FOOD_KIND.PELLET, FOOD_KIND.SHRIMP, FOOD_KIND.GOLDEN].map((k) => [k, FOOD[k].weight]);
const SPAWN_WEIGHT_TOTAL = SPAWN_WEIGHTS.reduce((s, [, w]) => s + w, 0);
function randomFoodKind() {
  let r = Math.random() * SPAWN_WEIGHT_TOTAL;
  for (const [k, w] of SPAWN_WEIGHTS) if ((r -= w) < 0) return k;
  return FOOD_KIND.PELLET;
}

function approach(f, tvx, tvy, maxDv) {
  const dx = tvx - f.vx, dy = tvy - f.vy;
  const m = Math.hypot(dx, dy);
  if (m <= maxDv) { f.vx = tvx; f.vy = tvy; } else { f.vx += (dx / m) * maxDv; f.vy += (dy / m) * maxDv; }
}

function integrate(f, dt) {
  f.x += f.vx * dt;
  f.y += f.vy * dt;
  const r = f.radius;
  if (f.x < -HALF_W + r) { f.x = -HALF_W + r; if (f.vx < 0) f.vx = 0; }
  else if (f.x > HALF_W - r) { f.x = HALF_W - r; if (f.vx > 0) f.vx = 0; }
  if (f.y < r) { f.y = r; if (f.vy < 0) f.vy = 0; }
  else if (f.y > TANK.H - r) { f.y = TANK.H - r; if (f.vy > 0) f.vy = 0; }
  if (f.vx < -0.3) f.left = true;
  else if (f.vx > 0.3) f.left = false;
}

export class World {
  constructor(room) {
    this.room = room;
    this.time = 0; // seconds since round start ('go')
    this.fish = [];
    this.food = [];
    this.ids = new Set();
    this.nextFishId = 1;
    this.nextFoodId = 1;
    this.foodAcc = 0;
    this.zones = ZONES.map((z) => ({ def: z, owner: NEUTRAL, capturer: NEUTRAL, progress: 0, contested: false }));
    this.grid = new SpatialGrid(6);
    this.events = new EventDirector(this);
    this._q = [];
    this._q2 = [];
    this._counts = new Float64Array(MAX_PLAYERS);
  }

  // ---------------------------------------------------------------- helpers
  isHostile(a, b) {
    if (a === b) return false;
    if (a === NEUTRAL || b === NEUTRAL) return true;
    const pa = this.room.players[a], pb = this.room.players[b];
    if (!pa || !pb) return true;
    return pa.allianceId === null || pa.allianceId !== pb.allianceId;
  }

  teamOf(slot) {
    const p = this.room.players[slot];
    return p && p.allianceId !== null ? 1000 + p.allianceId : slot;
  }

  _allocId() {
    for (let i = 0; i < 65535; i++) {
      const id = this.nextFishId;
      this.nextFishId = id >= 65535 ? 1 : id + 1;
      if (!this.ids.has(id)) { this.ids.add(id); return id; }
    }
    return 0;
  }

  makeFish(owner, type, x, y) {
    const f = {
      id: this._allocId(), owner, ownerIdx: owner, type, x, y, vx: 0, vy: 0,
      hp: 1, maxHp: 1, radius: 1, speed: 1, damage: 0, atkCd: 1, atkTimer: 0, range: 0, aoe: false,
      alive: true, invulnT: 0, fAtk: false, fHurt: false, left: Math.random() < 0.5,
      dashT: 0, dashX: 0, dashY: 0, target: null, retarget: 0, idx: 0, arrived: false,
      dir: 0, laneY: 0, hpPct: 100, flags: 0,
    };
    if (type === FISH_TYPE.SHARK) {
      Object.assign(f, { hp: SHARK.hp, maxHp: SHARK.hp, radius: SHARK.radius, speed: SHARK.speed, damage: SHARK.damage, atkCd: SHARK.attackCooldown, range: SHARK.range });
    } else if (type !== FISH_TYPE.LEADER) {
      const d = UNITS[type];
      Object.assign(f, { hp: d.hp, maxHp: d.hp, radius: d.radius, speed: d.speed, damage: d.damage, atkCd: d.attackCooldown, range: d.range, aoe: !!d.aoe });
      f.atkTimer = rand(0, f.atkCd);
    }
    this.fish.push(f);
    return f;
  }

  leaderSize(p) {
    return {
      radius: Math.min(LEADER.maxRadius, LEADER.baseRadius + LEADER.growthPerFood * p.foodEaten),
      maxHp: Math.min(LEADER.maxHp, LEADER.baseHp + LEADER.hpPerFood * p.foodEaten),
    };
  }

  _spawnPoint() {
    // Near the surface, preferring spots away from enemy leaders.
    let best = null, bestD = -1;
    for (let i = 0; i < 6; i++) {
      const x = rand(-HALF_W + 8, HALF_W - 8), y = TANK.H - rand(3, 7);
      let d = Infinity;
      for (const f of this.fish) if (f.alive && f.type === FISH_TYPE.LEADER) d = Math.min(d, Math.abs(f.x - x));
      if (d > bestD) { bestD = d; best = { x, y }; }
    }
    return best;
  }

  spawnLeader(p) {
    if (p.leader && p.leader.alive) return p.leader;
    const { x, y } = this._spawnPoint();
    const f = this.makeFish(p.slot, FISH_TYPE.LEADER, x, y);
    const s = this.leaderSize(p);
    Object.assign(f, {
      radius: s.radius, maxHp: s.maxHp, hp: s.maxHp, speed: LEADER.speed, damage: LEADER.damage,
      atkCd: LEADER.attackCooldown, range: LEADER.attackRange, invulnT: SPAWN_PROTECTION,
    });
    p.leader = f;
    p.respawnT = 0;
    for (const u of p.army) { u.arrived = false; u.target = null; } // regroup
    return f;
  }

  _grow(p) {
    const L = p.leader;
    if (!L) return;
    const s = this.leaderSize(p);
    L.hp += Math.max(0, s.maxHp - L.maxHp);
    L.maxHp = s.maxHp;
    L.radius = s.radius;
  }

  /** @returns {string|null} error message */
  buyUnit(p, type) {
    const def = UNITS[type];
    if (!def) return 'Unknown unit.';
    const L = p.leader;
    if (!L) return 'You can hatch fish once you respawn.';
    if (p.army.length >= MAX_ARMY) return `Your army is full (${MAX_ARMY}).`;
    if (p.food < def.cost) return `${def.name} costs ${def.cost} food.`;
    p.food -= def.cost;
    const a = rand(0, Math.PI * 2), d = L.radius + def.radius + 0.4;
    const u = this.makeFish(p.slot, type, clamp(L.x + Math.cos(a) * d, -HALF_W + def.radius, HALF_W - def.radius), clamp(L.y + Math.sin(a) * d, def.radius, TANK.H - def.radius));
    u.vx = L.vx; u.vy = L.vy;
    u.idx = p.army.length;
    p.army.push(u);
    p.unitsBought++;
    return null;
  }

  command(p, mode, x, y) {
    p.mode = mode;
    if (mode === 'attack') { p.cmdX = x; p.cmdY = y; }
    for (const u of p.army) { u.arrived = false; if (mode === 'follow') { u.target = null; u.retarget = 0; } }
  }

  spawnFood(kind, x, y, opts = {}) {
    if (this.food.length >= FOOD_HARD_CAP) {
      if (!opts.force) return null;
      this.food.shift(); // absolute cap: evict the oldest (never called while iterating food)
    }
    const def = FOOD[kind];
    const id = this.nextFoodId;
    this.nextFoodId = id >= 65535 ? 1 : id + 1;
    const mega = kind === FOOD_KIND.MEGA;
    const fd = {
      id, kind, x: clamp(x, -HALF_W + def.radius, HALF_W - def.radius), y: clamp(y, def.radius, TANK.H - def.radius),
      vx: opts.vx || 0, vy: opts.vy || 0, r: def.radius, value: def.value, age: 0,
      life: FOOD_LIFETIME * (mega ? MEGA_LIFE_MULT : 1), sink: FOOD_SINK_SPEED * (mega ? MEGA_SINK_MULT : 1), alive: true,
    };
    this.food.push(fd);
    return fd;
  }

  /** Break `value` into pellets scattered around (x, y). */
  scatterFood(x, y, value) {
    let v = value, n = 0;
    while (v > 0 && n < 40) {
      const k = v >= 50 ? FOOD_KIND.MEGA : v >= 20 ? FOOD_KIND.GOLDEN : v >= 6 ? FOOD_KIND.SHRIMP : FOOD_KIND.PELLET;
      v -= FOOD[k].value;
      n++;
      const a = rand(0, Math.PI * 2), s = rand(1.5, 5);
      this.spawnFood(k, x + Math.cos(a) * 0.8, y + Math.sin(a) * 0.8, { force: true, vx: Math.cos(a) * s, vy: Math.max(0, Math.sin(a)) * s });
    }
  }

  spawnShark(dir, y) {
    const x = dir > 0 ? -HALF_W - SHARK.radius - 1 : HALF_W + SHARK.radius + 1;
    const s = this.makeFish(NEUTRAL, FISH_TYPE.SHARK, x, y);
    s.dir = dir;
    s.laneY = y;
    s.left = dir < 0;
    return s;
  }

  catStrike(x, width, dmg) {
    const half = width / 2;
    for (const f of this.fish) {
      if (!f.alive || f.type === FISH_TYPE.SHARK) continue;
      if (Math.abs(f.x - x) <= half + f.radius * 0.5) this.damage(f, dmg, null, 'cat');
    }
  }

  damage(target, amount, src, cause) {
    if (!target.alive || target.type === FISH_TYPE.SHARK || target.invulnT > 0) return;
    target.hp -= amount;
    target.fHurt = true;
    if (target.hp <= 0) this._kill(target, src ? src.owner : NEUTRAL, cause);
  }

  _kill(f, killerSlot, cause) {
    f.alive = false;
    f.hp = 0;
    const players = this.room.players;
    const victim = players[f.owner];
    const killer = killerSlot !== NEUTRAL && killerSlot !== f.owner ? players[killerSlot] : null;
    if (f.type === FISH_TYPE.LEADER) {
      if (victim) {
        victim.leader = null;
        victim.deaths++;
        victim.respawnT = RESPAWN_TIME;
        victim.holdX = f.x;
        victim.holdY = f.y;
        for (const u of victim.army) u.arrived = false;
        const drop = Math.floor(victim.food * DEATH_FOOD_DROP);
        if (drop > 0) { victim.food -= drop; this.scatterFood(f.x, f.y, drop); }
      }
      if (killer) { killer.kills++; killer.score += KILL_POINTS_LEADER; }
      const msg = { t: 'feed', killer: killerSlot, victim: f.owner, victimType: f.type };
      if (cause) msg.cause = cause;
      this.room.broadcast(msg);
    } else if (killer) {
      killer.unitKills++;
      killer.score += KILL_POINTS_UNIT;
    }
  }

  /** Silently remove everything a departing player owns. */
  removePlayer(p) {
    for (const f of this.fish) if (f.owner === p.slot) f.alive = false;
    p.leader = null;
    p.army = [];
    for (const z of this.zones) {
      if (z.owner === p.slot) {
        z.owner = NEUTRAL; z.capturer = NEUTRAL; z.progress = 0;
        this.room.broadcast({ t: 'zone', zone: z.def.id, owner: NEUTRAL, prev: p.slot });
      } else if (z.capturer === p.slot) {
        z.capturer = z.owner;
        if (z.owner === NEUTRAL) z.progress = 0;
      }
    }
    this._compact();
  }

  // ---------------------------------------------------------------- tick
  tick(dt) {
    this.time += dt;
    this.events.update(dt);
    this._updateFood(dt);
    this._updatePlayers(dt);
    this._buildGrid(dt);
    this._updateLeaders(dt);
    this._updateUnits(dt);
    this._updateSharks(dt);
    this._updateZones(dt);
    this._compact();
  }

  _updateFood(dt) {
    const rate = FOOD_SPAWN_PER_SEC_BASE + FOOD_SPAWN_PER_SEC_PER_PLAYER * this.room.activeCount;
    this.foodAcc += rate * dt;
    while (this.foodAcc >= 1) {
      this.foodAcc -= 1;
      if (this.food.length < MAX_FOOD) this.spawnFood(randomFoodKind(), rand(-HALF_W + 2, HALF_W - 2), TANK.H - 0.5);
    }
    const damp = Math.max(0, 1 - 2.5 * dt);
    for (const fd of this.food) {
      fd.age += dt;
      if (fd.age >= fd.life) { fd.alive = false; continue; }
      if (fd.vx !== 0 || fd.vy !== 0) {
        fd.x = clamp(fd.x + fd.vx * dt, -HALF_W + fd.r, HALF_W - fd.r);
        fd.y = Math.min(TANK.H - fd.r, fd.y + fd.vy * dt);
        fd.vx *= damp; fd.vy *= damp;
        if (Math.abs(fd.vx) < 0.05) fd.vx = 0;
        if (Math.abs(fd.vy) < 0.05) fd.vy = 0;
      }
      if (fd.y > fd.r) fd.y = Math.max(fd.r, fd.y - fd.sink * dt); // sink, then rest on gravel
    }
  }

  _updatePlayers(dt) {
    for (const p of this.room.players) {
      if (!p) continue;
      if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - dt);
      if (p.betrayCd > 0) p.betrayCd = Math.max(0, p.betrayCd - dt);
      if (!p.leader) {
        p.respawnT -= dt;
        if (p.respawnT <= 0) this.spawnLeader(p);
      }
    }
  }

  _buildGrid(dt) {
    const g = this.grid;
    g.clear();
    for (const f of this.fish) {
      if (!f.alive) continue;
      if (f.atkTimer > 0) f.atkTimer -= dt;
      if (f.invulnT > 0) f.invulnT -= dt;
      g.insert(f);
    }
  }

  _nearestHostile(f, reachExtra) {
    const q = this.grid.query(f.x, f.y, f.radius + MAX_FISH_RADIUS + reachExtra, this._q);
    let best = null, bd = Infinity;
    for (const o of q) {
      if (o === f || !o.alive || o.type === FISH_TYPE.SHARK || o.invulnT > 0 || !this.isHostile(f.owner, o.owner)) continue;
      const dx = o.x - f.x, dy = o.y - f.y;
      const d2 = dx * dx + dy * dy;
      const reach = f.radius + o.radius + reachExtra;
      if (d2 <= reach * reach && d2 < bd) { bd = d2; best = o; }
    }
    return best;
  }

  _updateLeaders(dt) {
    const mult = this.events.speedMult;
    for (const p of this.room.players) {
      if (!p || !p.leader) continue;
      const L = p.leader;
      const ax = p.connected ? p.input.ax : 0, ay = p.connected ? p.input.ay : 0;
      if (p.dashQueued) {
        p.dashQueued = false;
        if (p.dashCd <= 0 && p.connected) {
          let dx = ax, dy = ay, m = Math.hypot(dx, dy);
          if (m < 0.1) { dx = L.vx; dy = L.vy; m = Math.hypot(dx, dy); }
          if (m < 0.1) { dx = L.left ? -1 : 1; dy = 0; m = 1; }
          L.dashX = dx / m; L.dashY = dy / m;
          L.dashT = LEADER.dashTime;
          p.dashCd = LEADER.dashCooldown;
        }
      }
      if (L.dashT > 0) {
        L.dashT -= dt;
        const s = LEADER.dashSpeed * mult;
        L.vx = L.dashX * s; L.vy = L.dashY * s;
      } else {
        approach(L, ax * LEADER.speed * mult, ay * LEADER.speed * mult, LEADER.accel * mult * dt);
      }
      integrate(L, dt);

      // Eat
      let ate = false;
      for (const fd of this.food) {
        if (!fd.alive) continue;
        const r = L.radius + fd.r + 0.25, dx = fd.x - L.x, dy = fd.y - L.y;
        if (dx * dx + dy * dy < r * r) {
          fd.alive = false;
          p.food += fd.value;
          p.foodEaten += fd.value;
          ate = true;
        }
      }
      if (ate) this._grow(p);

      // Auto-bite
      if (L.atkTimer <= 0) {
        const t = this._nearestHostile(L, LEADER.attackRange);
        if (t) {
          L.atkTimer = LEADER.attackCooldown;
          L.fAtk = true;
          this.damage(t, LEADER.damage, L);
        }
      }
    }
  }

  _findUnitTarget(u, leash, lx, ly) {
    const q = this.grid.query(u.x, u.y, AGGRO_RANGE, this._q);
    let bestL = null, bdL = Infinity, best = null, bd = Infinity;
    for (const o of q) {
      if (!o.alive || o.type === FISH_TYPE.SHARK || o.invulnT > 0 || !this.isHostile(u.owner, o.owner)) continue;
      const dx = o.x - u.x, dy = o.y - u.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > AGGRO2) continue;
      if (leash) {
        const ex = o.x - lx, ey = o.y - ly;
        if (ex * ex + ey * ey > LEASH2) continue;
      }
      if (o.type === FISH_TYPE.LEADER) { if (d2 < bdL) { bdL = d2; bestL = o; } }
      else if (d2 < bd) { bd = d2; best = o; }
    }
    return bestL || best;
  }

  _updateUnits(dt) {
    const mult = this.events.speedMult;
    for (const p of this.room.players) {
      if (!p || !p.army.length) continue;
      const L = p.leader;
      let ax, ay, ringBase, spin;
      if (p.mode === 'attack') { ax = p.cmdX; ay = p.cmdY; ringBase = 1.2; spin = 0; }
      else if (L) { ax = L.x; ay = L.y; ringBase = L.radius + 1.6; spin = 0.35; }
      else { ax = p.holdX; ay = p.holdY; ringBase = 1.5; spin = 0; }
      const following = p.mode !== 'attack' && !!L;
      for (let i = 0; i < p.army.length; i++) {
        const u = p.army[i];
        if (!u.alive) continue;
        u.idx = i;
        this._unitStep(u, p, following, ax, ay, ringBase, spin, dt, mult);
      }
    }
  }

  _unitStep(u, p, following, ax, ay, ringBase, spin, dt, mult) {
    const ang = u.idx * GOLDEN_ANGLE + this.time * spin;
    const ring = ringBase + 0.8 * Math.sqrt(u.idx + 1);
    const gx = clamp(ax + Math.cos(ang) * ring, -HALF_W + u.radius, HALF_W - u.radius);
    const gy = clamp(ay + Math.sin(ang) * ring * 0.75, u.radius, TANK.H - u.radius);
    if (!u.arrived) {
      const ex = gx - u.x, ey = gy - u.y;
      if (ex * ex + ey * ey < 9) u.arrived = true;
    }
    // Leash: follow -> around leader; holding (attack point reached, or leader dead) -> around anchor.
    // While travelling to an attack-move point there is no leash (fight on the way).
    const leash = following || u.arrived || p.mode !== 'attack';

    let tg = u.target;
    if (tg) {
      const dx = tg.x - u.x, dy = tg.y - u.y;
      let bad = !tg.alive || tg.invulnT > 0 || !this.isHostile(u.owner, tg.owner) || dx * dx + dy * dy > DROP_AGGRO2;
      if (!bad && leash) { const ex = tg.x - ax, ey = tg.y - ay; bad = ex * ex + ey * ey > LEASH2; }
      if (bad) { tg = u.target = null; u.retarget = 0; }
    }
    u.retarget -= dt;
    if (u.retarget <= 0) {
      u.retarget = RETARGET + Math.random() * 0.15;
      tg = u.target = this._findUnitTarget(u, leash, ax, ay) || tg;
    }

    const spd = u.speed * mult;
    let dvx = 0, dvy = 0, td = 0;
    if (tg) {
      const dx = tg.x - u.x, dy = tg.y - u.y;
      td = Math.hypot(dx, dy) || 1e-6;
      const stand = u.radius + tg.radius + u.range * 0.5;
      if (td > stand) { dvx = (dx / td) * spd; dvy = (dy / td) * spd; }
      else { dvx = tg.vx * 0.8; dvy = tg.vy * 0.8; }
    } else {
      const dx = gx - u.x, dy = gy - u.y;
      const d = Math.hypot(dx, dy);
      if (d > 1e-3) { const s = spd * Math.min(1, d / 3); dvx = (dx / d) * s; dvy = (dy / d) * s; }
    }

    // Separation (don't stack)
    const q = this.grid.query(u.x, u.y, u.radius + MAX_FISH_RADIUS + 0.3, this._q2);
    let sx = 0, sy = 0;
    for (const o of q) {
      if (o === u || !o.alive || o.type === FISH_TYPE.SHARK) continue;
      const min = u.radius + o.radius + 0.25;
      let ddx = u.x - o.x, ddy = u.y - o.y;
      const dd2 = ddx * ddx + ddy * ddy;
      if (dd2 >= min * min) continue;
      let dd = Math.sqrt(dd2);
      if (dd < 0.01) { const a = Math.random() * Math.PI * 2; ddx = Math.cos(a); ddy = Math.sin(a); dd = 1; }
      const push = (min - dd) / min;
      sx += (ddx / dd) * push;
      sy += (ddy / dd) * push;
    }
    dvx += sx * spd * 1.6;
    dvy += sy * spd * 1.6;
    approach(u, dvx, dvy, spd * 4 * dt);
    integrate(u, dt);

    // Attack
    if (tg && u.atkTimer <= 0) {
      const reach = u.radius + tg.radius + u.range;
      const dx = tg.x - u.x, dy = tg.y - u.y;
      if (dx * dx + dy * dy <= reach * reach) {
        u.atkTimer = u.atkCd;
        u.fAtk = true;
        if (u.aoe) {
          const hits = this.grid.query(u.x, u.y, u.radius + u.range + MAX_FISH_RADIUS, this._q);
          for (const o of hits) {
            if (!o.alive || o.type === FISH_TYPE.SHARK || !this.isHostile(u.owner, o.owner)) continue;
            const r = u.radius + o.radius + u.range, ox = o.x - u.x, oy = o.y - u.y;
            if (ox * ox + oy * oy <= r * r) this.damage(o, u.damage, u);
          }
        } else {
          this.damage(tg, u.damage, u);
        }
      }
    }
  }

  _updateSharks(dt) {
    for (const s of this.fish) {
      if (!s.alive || s.type !== FISH_TYPE.SHARK) continue;
      // Drift toward prey slightly ahead, but stay near the lane.
      const q = this.grid.query(s.x + s.dir * 5, s.y, 9, this._q);
      let prey = null, bd = Infinity;
      for (const o of q) {
        if (!o.alive || o.type === FISH_TYPE.SHARK || o.invulnT > 0 || (o.x - s.x) * s.dir < -1) continue;
        const dx = o.x - s.x, dy = o.y - s.y, d2 = dx * dx + dy * dy;
        if (d2 < bd) { bd = d2; prey = o; }
      }
      const ty = prey ? clamp(prey.y, s.laneY - 8, s.laneY + 8) : s.laneY + Math.sin(this.time * 1.3 + s.id) * 2;
      s.vx = s.dir * SHARK.speed;
      s.vy = clamp((ty - s.y) * 1.5, -7, 7);
      s.x += s.vx * dt;
      s.y = clamp(s.y + s.vy * dt, s.radius, TANK.H - s.radius);
      s.left = s.dir < 0;
      if (s.atkTimer <= 0) {
        const t = this._nearestHostile(s, SHARK.range);
        if (t) { s.atkTimer = SHARK.attackCooldown; s.fAtk = true; this.damage(t, SHARK.damage, s, 'shark'); }
      }
      const exit = HALF_W + s.radius + 2;
      if ((s.dir > 0 && s.x > exit) || (s.dir < 0 && s.x < -exit)) s.alive = false;
    }
  }

  _updateZones(dt) {
    const players = this.room.players;
    const counts = this._counts;
    const frenzyMult = this.room.frenzy ? 2 : 1;
    for (const z of this.zones) {
      const d = z.def;
      counts.fill(0);
      const q = this.grid.query(d.x, d.y, d.radius, this._q);
      const r2 = d.radius * d.radius;
      for (const f of q) {
        if (!f.alive || f.owner >= MAX_PLAYERS) continue;
        const dx = f.x - d.x, dy = f.y - d.y;
        if (dx * dx + dy * dy > r2) continue;
        counts[f.owner] += f.type === FISH_TYPE.LEADER ? LEADER_CAPTURE_WEIGHT : 1;
      }
      let team = null, multi = false, total = 0, top = NEUTRAL, topC = 0;
      for (let s = 0; s < MAX_PLAYERS; s++) {
        if (!counts[s]) continue;
        const t = this.teamOf(s);
        if (team === null) team = t;
        else if (t !== team) { multi = true; break; }
        total += counts[s];
        if (counts[s] > topC) { topC = counts[s]; top = s; }
      }
      if (team === null) {
        z.contested = false;
        if (z.owner !== NEUTRAL) z.capturer = z.owner;
      } else if (multi) {
        z.contested = true;
      } else {
        z.contested = false;
        const rate = CAPTURE_RATE * Math.sqrt(total) * dt;
        if (z.owner !== NEUTRAL) {
          if (this.teamOf(z.owner) === team) {
            z.progress = Math.min(100, z.progress + rate);
            z.capturer = z.owner;
          } else {
            z.progress -= rate;
            z.capturer = top;
            if (z.progress <= 0) {
              const prev = z.owner;
              z.owner = NEUTRAL; z.progress = 0;
              this.room.broadcast({ t: 'zone', zone: d.id, owner: NEUTRAL, prev });
            }
          }
        } else if (z.capturer !== NEUTRAL && z.progress > 0 && this.teamOf(z.capturer) !== team) {
          z.progress -= rate; // undo someone else's partial capture first
          if (z.progress <= 0) { z.progress = 0; z.capturer = top; }
        } else {
          z.capturer = top;
          z.progress += rate;
          if (z.progress >= 100) {
            z.progress = 100;
            z.owner = top;
            this.room.broadcast({ t: 'zone', zone: d.id, owner: top, prev: NEUTRAL });
          }
        }
      }
      if (z.owner !== NEUTRAL) {
        const o = players[z.owner];
        if (o) { o.score += d.points * frenzyMult * dt; o.zoneSeconds += dt; }
      }
    }
  }

  _compact() {
    const ids = this.ids;
    filterInPlace(this.fish, (f) => { if (!f.alive) ids.delete(f.id); return f.alive; });
    for (const p of this.room.players) if (p && p.army.length) filterInPlace(p.army, (u) => u.alive);
    filterInPlace(this.food, (fd) => fd.alive);
  }

  // ---------------------------------------------------------------- snapshot
  snapshot(time) {
    for (const f of this.fish) {
      f.hpPct = (f.hp / f.maxHp) * 100;
      f.flags = (f.left ? FLAG_FACING_LEFT : 0) | (f.dashT > 0 ? FLAG_DASHING : 0) | (f.fAtk ? FLAG_ATTACKING : 0)
        | (f.invulnT > 0 ? FLAG_INVULNERABLE : 0) | (f.fHurt ? FLAG_HURT : 0);
      f.fAtk = false;
      f.fHurt = false;
    }
    return encodeSnapshot(time, this.fish, this.food, this.zones);
  }
}
