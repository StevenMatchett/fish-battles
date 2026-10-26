// Authoritative co-op simulation for one room: fish, enemies, projectiles, grime, items,
// waves, water quality, the shop intermission. The Room owns lobby/countdown/gameover and
// networking; Game owns everything from wave 1 onwards.
import {
  TANK, MAX_PLAYERS, CLASS, CLASSES, DASH, ACCEL, SPAWN_PROTECTION, OXYGEN, REVIVE, RESPAWN_TIME,
  RESPAWN_PER_WAVE, DOWNED_SINK_SPEED, WATER, GRIME, ENEMY, ENEMIES, WAVES, CAT, PROJ,
  PROJECTILE_SPEED, PICKUP, FOOD_PICKUP, CASTLE, ITEM_SLOTS, ITEMS, LIMITS, PROJ_RADIUS,
  PROJ_LIFETIME, WAVE_TUNING, AI, REVIVE_EXTRA, SHOP, EGGS, EGG_BIAS, FINAL_WAVE, DIFFICULTY,
  DEFAULT_DIFFICULTY, NET, NONE,
} from '../shared/constants.js';
import {
  encodeSnapshot, FISH_FACING_LEFT, FISH_DASHING, FISH_ATTACKING, FISH_INVULNERABLE, FISH_HURT,
  FISH_DOWNED, FISH_CLEANING, FISH_ABILITY, EN_FACING_LEFT, EN_STUNNED, EN_SLOWED, EN_CHARGING,
  EN_ATTACKING, EN_HURT, FISH2_CAUGHT, EGG_ALIVE, EGG_HURT, EGG_TARGETED,
} from '../shared/protocol.js';
import { SpatialGrid, clamp, rand, random, filterInPlace, round1 } from './util.js';
import { planWave, spawnPoint, pollutionTeamMult } from './waves.js';
import { Shop } from './shop.js';

const HALF_W = TANK.W / 2;
const H = TANK.H;
const MAX_ENEMY_R = Math.max(...Object.values(ENEMIES).map((d) => d.radius));
const FLOOR_GRIME_Y = 0.6;
const TURRET_Y = 3;
const PUFF_TAKEN = CLASSES[CLASS.PUFFER].ability.damageTaken;
const nextId = (n) => (n >= 65535 ? 1 : n + 1);
const r2 = (v) => Math.round(v * 100) / 100;

function approach(o, tvx, tvy, maxDv) {
  const dx = tvx - o.vx, dy = tvy - o.vy;
  const m = Math.hypot(dx, dy);
  if (m <= maxDv) { o.vx = tvx; o.vy = tvy; } else { o.vx += (dx / m) * maxDv; o.vy += (dy / m) * maxDv; }
}

/** Squared distance from point (px,py) to segment (ax,ay)-(bx,by). */
function segDist2(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  const qx = ax + dx * t - px, qy = ay + dy * t - py;
  return qx * qx + qy * qy;
}

export const grimeRadius = (amount) => Math.max(1, GRIME.radius * Math.sqrt(Math.max(0, amount) / 100));

export class Game {
  constructor(room) {
    this.room = room;
    this.time = 0;
    this.phase = 'countdown';
    this.over = false;
    this.wave = 0;
    this.waterQuality = WATER.start;
    this.credits = SHOP.startingCredits;
    this.fishBySlot = new Array(MAX_PLAYERS).fill(null);
    this.fish = [];
    this.enemies = [];
    this.projectiles = [];
    this.grime = [];
    this.pickups = [];
    this.items = []; // { id, key, level, x, slotIndex, cd }
    this.ids = { enemy: 0, proj: 0, grime: 0, pickup: 0, item: 0 };
    this.grid = new SpatialGrid(6, 12);
    this.seen = new Set();
    this.plan = null;
    this.planIdx = 0;
    this.waveT = 0;
    this.grimeT = 0;
    this.cats = [];
    this.shop = new Shop(this);
    this.buffs = { damageMult: 1, hpMult: 1, creditMult: 1, respawnMult: 1, pollutionMult: 1, wqRegen: 0 };
    this.log = []; // per-wave summary (sim test / debugging)
    this.purchases = [];
    this.waveStats = null;
    this.pollutionTeamMult = 1;
    this.difficulty = DIFFICULTY[room.difficulty] ? room.difficulty : DEFAULT_DIFFICULTY;
    this.diff = DIFFICULTY[this.difficulty];
    this.eggs = EGGS.positions.map((pos, i) => ({
      i, isEgg: true, x: pos.x, y: pos.y, r: EGGS.radius, vx: 0, vy: 0,
      hp: EGGS.hp, maxHp: EGGS.hp, alive: true, flags: 0, alarmAt: -1e9,
    }));
    this.netQueue = []; // spawn times (wave seconds) of nets still to come this wave
    this.netCount = 0;
    this._q = [];
    this._q2 = [];
  }

  // ================================================================ fish management
  addFish(p) {
    if (this.fishBySlot[p.slot]) return this.fishBySlot[p.slot];
    const def = CLASSES[p.cls];
    const f = {
      slot: p.slot, p, cls: p.cls, def, r: def.radius,
      x: 0, y: 0, vx: 0, vy: 0, left: false,
      hp: 1, maxHp: 1, o2: OXYGEN.max,
      downed: false, respawnT: 0, revive: 0, helpers: null,
      protT: 0, atkCd: 0, abCd: 0, dashCd: 0, dashT: 0, dashX: 1, dashY: 0,
      puffT: 0, lanceT: 0, lanceX: 0, lanceY: 0, lanceSpeed: 0, lanceHit: null,
      stunT: 0, flags: 0, cleaning: false, threat: null, toastAt: -1e9,
      caught: null, scooped: false,
    };
    this.fishBySlot[p.slot] = f;
    this.fish.push(f);
    this._spawnAtCastle(f, SPAWN_PROTECTION);
    return f;
  }

  removeFish(slot) {
    const f = this.fishBySlot[slot];
    if (!f) return;
    this.fishBySlot[slot] = null;
    this.fish.splice(this.fish.indexOf(f), 1);
    for (const e of this.enemies) {
      if (e.target === f) e.target = null;
      if (e.tauntSlot === slot) e.tauntT = 0;
    }
    this.shop.removeVoter(slot);
  }

  setClass(p, cls) {
    const f = this.fishBySlot[p.slot];
    if (!f) return;
    const frac = f.maxHp > 0 ? f.hp / f.maxHp : 1;
    f.cls = cls;
    f.def = CLASSES[cls];
    f.r = f.def.radius;
    f.maxHp = f.def.hp * this.buffs.hpMult;
    f.hp = f.downed ? 0 : Math.max(1, f.maxHp * frac);
    f.abCd = 0;
    f.atkCd = 0;
  }

  _spawnAtCastle(f, prot) {
    f.x = CASTLE.x + rand(-5, 5);
    f.y = CASTLE.spawnY + rand(-1.5, 1.5);
    f.vx = f.vy = 0;
    f.maxHp = f.def.hp * this.buffs.hpMult;
    f.hp = f.maxHp;
    f.o2 = OXYGEN.max;
    f.downed = false;
    f.revive = 0;
    f.respawnT = 0;
    f.protT = prot;
    f.dashT = f.lanceT = f.puffT = f.stunT = 0;
    f.caught = null;
    f.scooped = false;
  }

  /** Fish that count as "on the team" right now (connected humans + bots). */
  _active(f) {
    return f.p.connected && !f.downed && !f.caught && !f.scooped;
  }

  /** Enemy target still worth chasing: an intact egg or an active fish. */
  _validTarget(t) {
    return t.isEgg ? t.alive : this._active(t);
  }

  eggsAlive() {
    let n = 0;
    for (const g of this.eggs) if (g.alive) n++;
    return n;
  }

  // ================================================================ items / buffs
  itemLevel(key) {
    const it = this.items.find((i) => i.key === key);
    return it ? it.level : 0;
  }

  _itemLvl(key) {
    const it = this.items.find((i) => i.key === key);
    return it ? ITEMS[key].levels[it.level - 1] : null;
  }

  buyItem(key) {
    let it = this.items.find((i) => i.key === key);
    if (it) it.level++;
    else {
      const used = new Set(this.items.map((i) => i.slotIndex));
      let slotIndex = ITEM_SLOTS.findIndex((_, i) => !used.has(i));
      if (slotIndex < 0) slotIndex = this.items.length % ITEM_SLOTS.length;
      this.ids.item = nextId(this.ids.item);
      it = { id: this.ids.item, key, level: 1, x: ITEM_SLOTS[slotIndex], slotIndex, cd: 0 };
      this.items.push(it);
    }
    this.purchases.push(`${key}${it.level}@w${this.wave}`);
    this._recomputeBuffs();
    this.room.broadcast(this.itemsMsg());
  }

  _recomputeBuffs() {
    const b = this.buffs;
    const lv = (k) => this._itemLvl(k);
    const oldHp = b.hpMult;
    b.damageMult = lv('heater') ? lv('heater').damageMult : 1;
    b.hpMult = lv('pineapple') ? lv('pineapple').hpMult : 1;
    b.respawnMult = lv('pineapple') ? lv('pineapple').respawnMult : 1;
    b.creditMult = lv('chest') ? lv('chest').creditMult : 1;
    b.pollutionMult = lv('filter') ? lv('filter').pollutionMult : 1;
    b.wqRegen = lv('filter') ? lv('filter').wqRegen : 0;
    if (b.hpMult !== oldHp) {
      for (const f of this.fish) {
        const frac = f.maxHp > 0 ? f.hp / f.maxHp : 1;
        f.maxHp = f.def.hp * b.hpMult;
        if (!f.downed) f.hp = f.maxHp * frac;
      }
    }
  }

  itemsMsg() {
    return { t: 'items', items: this.items.map((i) => ({ id: i.id, key: i.key, level: i.level, x: i.x })) };
  }

  onShopResult(msg) {
    if (this.waveStats) this.waveStats.shop.push(msg.key ? `${msg.key}${msg.level}` : 'save');
  }

  addCredits(v) {
    this.credits += v * this.buffs.creditMult;
  }

  // ================================================================ phases
  /** Called by the room when the countdown ends. */
  begin() {
    this.startWave(1);
  }

  teamSize() {
    let n = 0;
    for (const p of this.room.players) if (p && (p.bot || p.connected)) n++;
    return Math.max(1, n);
  }

  startWave(n) {
    this.wave = n;
    this.phase = 'wave';
    this.plan = planWave(n, this.teamSize(), this.diff.budget);
    this.pollutionTeamMult = pollutionTeamMult(this.teamSize());
    this.planIdx = 0;
    this.waveT = 0;
    this.grimeT = rand(3, GRIME.spawnEvery);
    const types = [...new Set(this.plan.entries.map((e) => e.type))];
    const newEnemies = types.filter((t) => !this.seen.has(t));
    for (const t of types) this.seen.add(t);
    this.cats = [];
    if (n >= WAVES.catFrom && random() < WAVES.catChancePerWave) {
      const strikes = n >= WAVE_TUNING.catSecondStrikeWave && random() < 0.5 ? 2 : 1;
      for (let i = 0; i < strikes; i++) this.cats.push({ t: rand(8, this.plan.duration + 8), stage: 0, x: 0, warn: 0 });
    }
    for (const it of this.items) it.cd = rand(0.5, 2);
    this.netQueue = [];
    if (n >= NET.fromWave && random() < NET.chancePerWave) {
      const extra = Math.floor((n - NET.fromWave) / 4);
      const count = Math.floor(rand(NET.perWave[0], NET.perWave[1] + 1)) + extra;
      for (let i = 0; i < count; i++) this.netQueue.push(rand(6, this.plan.duration + 6));
      this.netQueue.sort((a, b) => a - b);
    }
    this.netCount = this.netQueue.length;
    this.waveStats = {
      wave: n, enemies: this.plan.entries.length, budget: Math.round(this.plan.budget), duration: 0,
      downs: 0, wqStart: Math.round(this.waterQuality), wqMin: this.waterQuality, shop: [],
      hurt: {}, grimePeak: 0, wqGrime: 0, wqPollution: 0, nets: this.netCount, caught: 0, rescued: 0,
      scooped: 0, eggsLost: 0,
    };
    const msg = { t: 'wave_start', wave: n, newEnemies, final: n >= FINAL_WAVE, nets: this.netCount };
    if (this.plan.boss !== undefined) msg.boss = this.plan.boss;
    this.room.setPhase('wave');
    this.room.broadcast(msg);
  }

  _waveClear() {
    this.enemies.length = 0; // only retreating (empty) nets can be left
    if (this.wave >= FINAL_WAVE) {
      if (this.waveStats) {
        this.waveStats.duration = Math.round(this.waveT);
        this.waveStats.wqEnd = Math.round(this.waterQuality);
        this.waveStats.wqMin = Math.round(this.waveStats.wqMin);
        this.log.push(this.waveStats);
        this.waveStats = null;
      }
      this._gameOver('victory');
      return;
    }
    const bonus = Math.round((WAVES.clearBonusBase + WAVES.clearBonusPerWave * this.wave) * this.buffs.creditMult);
    const chest = this._itemLvl('chest');
    const interest = chest
      ? Math.floor(Math.min(Math.floor(this.credits), WAVE_TUNING.interestCap) * chest.interest / 100 * this.buffs.creditMult)
      : 0;
    this.credits += bonus + interest;
    this.room.broadcast({ t: 'wave_clear', wave: this.wave, bonus, interest });
    if (this.waveStats) {
      this.waveStats.duration = Math.round(this.waveT);
      this.waveStats.wqEnd = Math.round(this.waterQuality);
      this.waveStats.wqMin = Math.round(this.waveStats.wqMin);
      this.waveStats.credits = Math.floor(this.credits);
      this.log.push(this.waveStats);
    }
    this._startIntermission();
  }

  _startIntermission() {
    this.phase = 'intermission';
    this.projectiles.length = 0;
    this.cats.length = 0;
    this.waterQuality = Math.min(WATER.max, this.waterQuality + WATER.intermissionRegen);
    for (const g of this.eggs) if (g.alive) g.hp = Math.min(g.maxHp, g.hp + g.maxHp * EGGS.intermissionHeal);
    for (const f of this.fish) {
      if (f.downed || f.scooped || f.caught) {
        this._spawnAtCastle(f, SPAWN_PROTECTION);
        this.room.broadcast({ t: 'feed', kind: 'respawned', slot: f.slot });
      } else {
        f.hp = f.maxHp;
        f.o2 = OXYGEN.max;
        f.stunT = f.lanceT = f.dashT = f.puffT = 0;
      }
    }
    this.room.setPhase('intermission');
    this.shop.open();
  }

  endIntermission() {
    if (this.over) return;
    this.startWave(this.wave + 1);
  }

  _gameOver(reason) {
    if (this.over) return;
    this.over = true;
    if (this.waveStats) {
      this.waveStats.duration = Math.round(this.waveT);
      this.waveStats.lost = reason;
      this.waveStats.wqEnd = Math.round(this.waterQuality);
      this.waveStats.wqMin = Math.round(this.waveStats.wqMin);
      this.log.push(this.waveStats);
    }
    this.room.endGame(reason);
  }

  // ================================================================ tick
  tick(dt) {
    if (this.over) return;
    this.time += dt;
    if (this.phase === 'countdown') {
      this._fishUpdate(dt, false);
      return;
    }
    const combat = this.phase === 'wave';
    if (combat) {
      this.waveT += dt;
      this._spawnFromPlan();
      this._spawnNets();
      this._catsUpdate(dt);
    }
    this._buildGrid();
    this._fishUpdate(dt, combat);
    if (combat) this._enemiesUpdate(dt);
    this._projectilesUpdate(dt);
    this._itemsUpdate(dt, combat);
    this._grimeUpdate(dt, combat);
    this._pickupsUpdate(dt);
    this._downedUpdate(dt);
    filterInPlace(this.enemies, (e) => !e.dead);
    this._waterUpdate(dt, combat);
    if (this.over) return;
    if (combat) {
      this._checkWipe();
      if (this.over) return;
      if (this.planIdx >= this.plan.entries.length && this.netQueue.length === 0
        && this.enemies.every((e) => e.leaving)) this._waveClear();
    } else if (this.phase === 'intermission') {
      this.shop.tick(dt);
    }
  }

  _buildGrid() {
    this.grid.clear();
    for (const e of this.enemies) if (!e.dead) this.grid.insert(e);
  }

  _checkWipe() {
    let any = false;
    for (const f of this.fish) {
      if (!f.p.connected) continue;
      any = true;
      if (!f.downed && !f.scooped) return;
    }
    if (any) this._gameOver('wipe');
  }

  // ================================================================ fish
  _fishUpdate(dt, combat) {
    const surfaceY = H - OXYGEN.surfaceBand;
    for (const f of this.fish) {
      const p = f.p;
      const ghost = !p.connected;
      f.protT -= dt; f.abCd -= dt; f.dashCd -= dt; f.atkCd -= dt; f.puffT -= dt; f.stunT -= dt;
      f.cleaning = false;
      f.threat = null;
      if (f.downed) {
        p.dashQueued = false;
        p.abilityReq = null;
        f.vx = f.vy = 0;
        f.y = Math.max(f.r, f.y - DOWNED_SINK_SPEED * dt);
        continue;
      }
      if (f.scooped || f.caught) {
        p.dashQueued = false;
        p.abilityReq = null;
        f.vx = f.vy = 0;
        f.dashT = f.lanceT = f.puffT = 0;
        if (f.caught) {
          const n = f.caught;
          f.x = n.x;
          f.y = n.y - 0.6;
          // wiggling (any move input) damages the net
          if (!ghost && combat && Math.hypot(p.input.ax, p.input.ay) > 0.3) {
            this.damageEnemy(n, NET.wiggleDps * dt, f.slot);
            if (Math.abs(p.input.ax) > 0.3) f.left = p.input.ax < 0;
          }
        }
        continue;
      }
      const empty = f.o2 <= 0;
      // --- requests
      if (p.dashQueued) {
        p.dashQueued = false;
        if (!ghost && f.dashCd <= 0 && f.stunT <= 0 && f.lanceT <= 0 && f.o2 >= DASH.o2) {
          let dx = p.input.ax, dy = p.input.ay;
          const m = Math.hypot(dx, dy);
          if (m < 0.1) { dx = f.left ? -1 : 1; dy = 0; } else { dx /= m; dy /= m; }
          f.dashX = dx; f.dashY = dy; f.dashT = DASH.time; f.dashCd = DASH.cooldown;
          if (this.phase === 'wave') f.o2 -= DASH.o2;
        }
      }
      if (p.abilityReq) {
        const req = p.abilityReq;
        p.abilityReq = null;
        if (!ghost) this._useAbility(f, req.x, req.y);
      }
      // --- movement
      const x0 = f.x, y0 = f.y;
      let boostEnded = false;
      if (f.lanceT > 0) {
        f.lanceT -= dt;
        f.vx = f.lanceX * f.lanceSpeed;
        f.vy = f.lanceY * f.lanceSpeed;
        boostEnded = f.lanceT <= 0;
      } else if (f.dashT > 0) {
        f.dashT -= dt;
        f.vx = f.dashX * DASH.speed;
        f.vy = f.dashY * DASH.speed;
        boostEnded = f.dashT <= 0;
      } else if (f.stunT > 0) {
        approach(f, 0, 0, ACCEL * dt);
      } else {
        const sp = f.def.speed * (empty ? OXYGEN.emptySpeedMult : 1);
        const ax = ghost ? 0 : p.input.ax, ay = ghost ? 0 : p.input.ay;
        approach(f, ax * sp, ay * sp, ACCEL * dt);
      }
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (boostEnded) { // don't keep sliding at lance / dash speed afterwards
        const vm = Math.hypot(f.vx, f.vy);
        if (vm > f.def.speed) { f.vx *= f.def.speed / vm; f.vy *= f.def.speed / vm; }
      }
      if (f.x < -HALF_W + f.r) { f.x = -HALF_W + f.r; if (f.vx < 0) f.vx = 0; }
      else if (f.x > HALF_W - f.r) { f.x = HALF_W - f.r; if (f.vx > 0) f.vx = 0; }
      if (f.y < f.r) { f.y = f.r; if (f.vy < 0) f.vy = 0; }
      else if (f.y > H - f.r) { f.y = H - f.r; if (f.vy > 0) f.vy = 0; }
      if (f.vx < -0.5) f.left = true; else if (f.vx > 0.5) f.left = false;
      if (f.lanceT > -dt && f.lanceHit) this._lanceSweep(f, x0, y0);
      if (f.lanceT <= 0) f.lanceHit = null;

      // --- oxygen & hazards
      if (combat && !ghost) {
        const drain = OXYGEN.drain * (this.waterQuality < WATER.lowO2Threshold ? 2 : 1);
        f.o2 = Math.max(0, f.o2 - drain * dt);
        if (f.o2 <= 0) this.hurtFish(f, OXYGEN.emptyHpLoss * dt, 'no-o2', true);
        if (this.waterQuality < WATER.poisonThreshold) this.hurtFish(f, WATER.poisonDps * dt, 'poison', true);
      }
      if (f.y >= surfaceY && f.o2 < OXYGEN.max) {
        const gain = Math.min(OXYGEN.max - f.o2, OXYGEN.surfaceRegen * dt);
        f.o2 += gain;
        p.stats.o2Gulped += gain;
      }
      if (f.downed || ghost) continue;

      // --- auto-attack
      const a = f.def.attack;
      const reach = a.range + f.r;
      const near = this.grid.query(f.x, f.y, reach + MAX_ENEMY_R, this._q);
      let best = null, bd = Infinity;
      for (const e of near) {
        if (e.dead || !e.entered) continue;
        const d = Math.hypot(e.x - f.x, e.y - f.y) - e.r;
        if (d > reach) continue;
        const s = e.carrying ? d - 100 : d;
        if (s < bd) { bd = s; best = e; }
      }
      f.threat = best;
      if (!combat || !best || f.atkCd > 0 || f.stunT > 0 || f.lanceT > 0) continue;
      const dmg = a.damage * this.buffs.damageMult * (empty ? OXYGEN.emptyDamageMult : 1);
      if (a.ranged) {
        const dx = best.x - f.x, dy = best.y - f.y;
        const d = Math.hypot(dx, dy) || 1;
        const sp = PROJECTILE_SPEED[PROJ.BUBBLE];
        const tt = d / sp;
        const lx = best.x + best.vx * tt * 0.7 - f.x, ly = best.y + best.vy * tt * 0.7 - f.y;
        const lm = Math.hypot(lx, ly) || 1;
        this._fire(PROJ.BUBBLE, f.x, f.y, lx / lm, ly / lm, dmg, a.range + 6, f.slot);
      } else if (a.aoe) {
        for (const e of near) {
          if (e.dead || !e.entered) continue;
          if (Math.hypot(e.x - f.x, e.y - f.y) - e.r <= reach) this.damageEnemy(e, dmg, f.slot);
        }
      } else {
        this.damageEnemy(best, dmg, f.slot);
      }
      f.atkCd = a.cooldown;
      f.flags |= FISH_ATTACKING;
      if (Math.abs(best.x - f.x) > 0.3 && f.lanceT <= 0 && f.dashT <= 0) f.left = best.x < f.x;
    }
  }

  _toast(f, message) {
    if (this.time - f.toastAt < 1.5) return;
    f.toastAt = this.time;
    this.room.toast(f.p, message);
  }

  _useAbility(f, tx, ty) {
    if (f.downed || f.stunT > 0 || f.lanceT > 0) return;
    if (this.phase !== 'wave' && this.phase !== 'intermission') return;
    const ab = f.def.ability;
    if (f.abCd > 0) return;
    if (f.o2 < ab.o2) { this._toast(f, 'Not enough oxygen! Swim to the surface.'); return; }
    if (this.phase === 'wave') f.o2 -= ab.o2;
    f.abCd = ab.cooldown;
    let dx = tx - f.x, dy = ty - f.y;
    const m = Math.hypot(dx, dy);
    if (m < 0.01) { dx = f.left ? -1 : 1; dy = 0; } else { dx /= m; dy /= m; }
    const dmgMult = this.buffs.damageMult * (f.o2 <= 0 ? OXYGEN.emptyDamageMult : 1);
    let ex = f.x, ey = f.y;
    switch (ab.key) {
      case 'barrage': {
        const base = Math.atan2(dy, dx);
        for (let i = 0; i < ab.count; i++) {
          const ang = base + ab.spread * (ab.count > 1 ? i / (ab.count - 1) - 0.5 : 0);
          this._fire(PROJ.BIG_BUBBLE, f.x, f.y, Math.cos(ang), Math.sin(ang), ab.damage * dmgMult, ab.range, f.slot, true);
        }
        ex = f.x + dx * ab.range; ey = f.y + dy * ab.range;
        f.left = dx < 0;
        break;
      }
      case 'puff': {
        f.puffT = ab.duration;
        for (const e of this.grid.query(f.x, f.y, ab.radius + MAX_ENEMY_R, this._q2)) {
          if (e.dead) continue;
          const ex2 = e.x - f.x, ey2 = e.y - f.y;
          const d = Math.hypot(ex2, ey2);
          if (d - e.r > ab.radius) continue;
          if (e.def.movement === 'net') { this.damageEnemy(e, ab.damage * dmgMult, f.slot); continue; }
          const kb = ab.knockback * (e.def.boss ? AI.bossKnockbackMult : 1);
          e.kbx += (d > 0.01 ? ex2 / d : 1) * kb;
          e.kby += (d > 0.01 ? ey2 / d : 0) * kb;
          e.tauntSlot = f.slot;
          e.tauntT = ab.duration;
          e.target = f;
          this.damageEnemy(e, ab.damage * dmgMult, f.slot);
        }
        break;
      }
      case 'lance': {
        f.lanceT = ab.duration;
        f.lanceX = dx; f.lanceY = dy;
        f.lanceSpeed = ab.distance / ab.duration;
        f.lanceHit = new Set();
        f.dashT = 0;
        f.left = dx < 0;
        ex = clamp(f.x + dx * ab.distance, -HALF_W + f.r, HALF_W - f.r);
        ey = clamp(f.y + dy * ab.distance, f.r, H - f.r);
        break;
      }
      case 'nova': {
        for (const e of this.grid.query(f.x, f.y, ab.radius + MAX_ENEMY_R, this._q2)) {
          if (e.dead) continue;
          if (Math.hypot(e.x - f.x, e.y - f.y) - e.r > ab.radius) continue;
          this.damageEnemy(e, ab.damage * dmgMult, f.slot);
          if (!e.dead) e.stunT = Math.max(e.stunT, ab.stun * (e.def.boss ? AI.bossStunMult : 1));
        }
        break;
      }
      case 'scrub': {
        for (const g of this.grime) {
          if (Math.hypot(g.x - f.x, g.y - f.y) - grimeRadius(g.amount) > ab.radius) continue;
          this._clean(g, ab.clean, f);
        }
        for (const o of this.fish) {
          if (o.downed || !o.p.connected) continue;
          if (Math.hypot(o.x - f.x, o.y - f.y) > ab.radius) continue;
          o.hp = Math.min(o.maxHp, o.hp + ab.heal);
        }
        break;
      }
      default:
        break;
    }
    this.room.broadcast({ t: 'event', kind: 'ability', slot: f.slot, ability: ab.key, x: r2(f.x), y: r2(f.y), tx: r2(ex), ty: r2(ey) });
  }

  _lanceSweep(f, x0, y0) {
    const ab = f.def.ability;
    const half = ab.width / 2;
    const cx = (x0 + f.x) / 2, cy = (y0 + f.y) / 2;
    const span = Math.hypot(f.x - x0, f.y - y0) / 2 + half + MAX_ENEMY_R;
    const dmg = ab.damage * this.buffs.damageMult * (f.o2 <= 0 ? OXYGEN.emptyDamageMult : 1);
    for (const e of this.grid.query(cx, cy, span, this._q2)) {
      if (e.dead || f.lanceHit.has(e.id)) continue;
      const rr = half + e.r + f.r * 0.5;
      if (segDist2(e.x, e.y, x0, y0, f.x, f.y) > rr * rr) continue;
      f.lanceHit.add(e.id);
      this.damageEnemy(e, dmg, f.slot);
    }
  }

  /**
   * Damage a fish. `src` is a label for stats; `silent` = continuous damage (o2/poison).
   * @returns {number} damage actually dealt
   */
  hurtFish(f, dmg, src, silent = false) {
    if (f.downed || f.caught || f.scooped || !f.p.connected || f.protT > 0 || f.lanceT > 0 || dmg <= 0) return 0;
    if (f.puffT > 0 && f.cls === CLASS.PUFFER) dmg *= PUFF_TAKEN;
    if (this.waveStats) this.waveStats.hurt[src] = (this.waveStats.hurt[src] || 0) + dmg;
    f.hp -= dmg;
    f.p.stats.damageTaken += dmg;
    if (!silent) f.flags |= FISH_HURT;
    if (f.hp <= 0) this._down(f);
    return dmg;
  }

  _down(f) {
    f.hp = 0;
    f.downed = true;
    f.revive = 0;
    f.respawnT = (RESPAWN_TIME + RESPAWN_PER_WAVE * this.wave) * this.buffs.respawnMult;
    f.dashT = f.lanceT = f.puffT = f.stunT = 0;
    f.lanceHit = null;
    f.p.stats.downs++;
    if (this.waveStats) this.waveStats.downs++;
    for (const e of this.enemies) if (e.target === f) e.target = null;
    this.room.broadcast({ t: 'feed', kind: 'downed', slot: f.slot });
    if (f.p.brain) f.p.brain.onDowned();
  }

  _downedUpdate(dt) {
    for (const f of this.fish) {
      if (!f.downed) continue;
      f.respawnT -= dt;
      let n = 0, closest = null, cd = Infinity;
      const helpers = [];
      for (const o of this.fish) {
        if (o === f || !this._active(o)) continue;
        const d = Math.hypot(o.x - f.x, o.y - f.y);
        if (d > REVIVE.radius) continue;
        n++;
        helpers.push(o);
        if (d < cd) { cd = d; closest = o; }
      }
      if (n > 0) f.revive += (dt / REVIVE.time) * Math.min(n, REVIVE_EXTRA.maxHelpers);
      else f.revive = Math.max(0, f.revive - REVIVE_EXTRA.decay * dt);
      if (f.revive >= 1) {
        f.downed = false;
        f.revive = 0;
        f.hp = f.maxHp * REVIVE.hpFrac;
        f.protT = REVIVE_EXTRA.protection;
        for (const h of helpers) h.p.stats.revives++;
        this.room.broadcast({ t: 'feed', kind: 'revived', slot: f.slot, by: closest.slot });
        if (closest.p.brain) closest.p.brain.onRevivedSomeone();
      } else if (f.respawnT <= 0) {
        this._spawnAtCastle(f, SPAWN_PROTECTION);
        this.room.broadcast({ t: 'feed', kind: 'respawned', slot: f.slot });
      }
    }
  }

  // ================================================================ enemies
  _spawnFromPlan() {
    const entries = this.plan.entries;
    while (this.planIdx < entries.length && entries[this.planIdx].t <= this.waveT) {
      if (this.enemies.length >= LIMITS.enemies) break;
      const en = entries[this.planIdx++];
      const pos = spawnPoint(en.spawn, en.type);
      this.spawnEnemy(en.type, pos.x, pos.y, en.hpMult, !!en.boss);
    }
  }

  spawnEnemy(type, x, y, hpMult = 1, boss = false) {
    const def = ENEMIES[type];
    const w = this.wave;
    const hpScale = boss ? 1 : 1 + WAVES.hpScalePerWave * (w - 1);
    const net = def.movement === 'net';
    const baseHp = net ? NET.hp + NET.hpPerWave * Math.max(0, w - NET.fromWave) : def.hp * hpScale;
    const maxHp = baseHp * hpMult * this.diff.hp;
    this.ids.enemy = nextId(this.ids.enemy);
    const e = {
      id: this.ids.enemy, type, def, r: def.radius, x, y, vx: 0, vy: 0,
      hp: maxHp, maxHp, dmg: def.damage * (1 + WAVES.damageScalePerWave * (w - 1)) * this.diff.damage,
      atkCd: rand(0, def.cooldown), stunT: 0, slow: 0, kbx: 0, kby: 0,
      tauntSlot: -1, tauntT: 0, target: null, retargetT: 0, grimeT: def.grimeEvery ? rand(1, def.grimeEvery) : 0,
      flags: 0, left: x > 0, entered: false, outT: 0, dead: false, wob: rand(0, Math.PI * 2),
      hopVy: 0, hopCd: 0, onFloor: true,
      sp: 'idle', spT: 0, spCd: 0, spCd2: 0, spX: 0, spY: 0, spHit: null,
      ax: rand(-30, 30), ay: rand(14, 36), anchorT: 0,
      eggHunter: false, eggRollT: 0,
      // nets
      state: 'hunt', victim: null, carrying: null, giveUpT: 12, leaving: false,
    };
    if (def.chargeEvery) e.spCd = def.chargeEvery * 0.6;
    if (def.inkEvery) { e.spCd = def.inkEvery * 0.5; e.spCd2 = def.slamEvery; }
    this.enemies.push(e);
    if (boss) this.room.broadcast({ t: 'event', kind: 'boss', type });
    return e;
  }

  damageEnemy(e, amount, slot) {
    if (e.dead || amount <= 0) return;
    const dmg = amount * (1 - (e.def.armor || 0));
    const dealt = Math.min(e.hp, dmg);
    e.hp -= dmg;
    e.flags |= EN_HURT;
    const p = slot >= 0 ? this.room.players[slot] : null;
    if (p) p.stats.damage += dealt;
    if (e.hp <= 0) this._killEnemy(e, p);
  }

  _killEnemy(e, p) {
    e.dead = true;
    e.hp = 0;
    const held = e.carrying;
    if (held && held.caught === e) {
      held.caught = null;
      held.protT = Math.max(held.protT, 1.5);
      e.carrying = null;
      if (this.waveStats) this.waveStats.rescued++;
      const msg = { t: 'feed', kind: 'rescued', slot: held.slot };
      if (p && p.slot !== held.slot) { msg.by = p.slot; p.stats.rescues++; }
      else if (p) msg.by = p.slot; // wiggled free
      this.room.broadcast(msg);
    }
    this.addCredits(e.def.credits);
    if (p) p.stats.kills++;
    if (e.def.grimeOnDeath) this.addGrime(e.x, e.y, e.def.grimeOnDeath);
    if (e.def.boss) {
      const msg = { t: 'feed', kind: 'boss_killed', type: e.type };
      if (p) msg.by = p.slot;
      this.room.broadcast(msg);
    }
  }

  _pickTarget(e) {
    if (e.tauntT > 0) {
      const tf = this.fishBySlot[e.tauntSlot];
      if (tf && this._active(tf)) return tf;
    }
    if (e.eggRollT <= 0) {
      e.eggHunter = random() < (EGG_BIAS[e.type] || 0);
      e.eggRollT = rand(6, 11);
    }
    if (e.eggHunter && this.eggsAlive() > 0) {
      // fish that get in the way are fought first (body-blocking works)
      let peel = null, pd = EGGS.peelRange + e.r;
      for (const f of this.fish) {
        if (!this._active(f) || f.protT > 0) continue;
        const d = Math.hypot(f.x - e.x, f.y - e.y);
        if (d < pd) { pd = d; peel = f; }
      }
      if (peel) return peel;
      let egg = null, ed = Infinity;
      for (const g of this.eggs) {
        if (!g.alive) continue;
        const d = Math.hypot(g.x - e.x, g.y - e.y);
        if (d < ed) { ed = d; egg = g; }
      }
      if (egg) return egg;
    }
    const floor = e.def.movement === 'floor';
    let best = null, bs = Infinity;
    for (const f of this.fish) {
      if (!this._active(f)) continue;
      let s;
      if (floor) s = Math.abs(f.x - e.x) + Math.max(0, f.y - AI.floorPreferY) * 2.5;
      else s = Math.hypot(f.x - e.x, f.y - e.y);
      if (f.protT > 0) s += 8;
      if (s < bs) { bs = s; best = f; }
    }
    return best;
  }

  _enemiesUpdate(dt) {
    const seaweed = this.items.find((i) => i.key === 'seaweed');
    const sw = seaweed ? ITEMS.seaweed.levels[seaweed.level - 1] : null;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const def = e.def;
      if (def.movement === 'net') { this._netUpdate(e, dt); continue; }
      e.atkCd -= dt; e.stunT -= dt; e.tauntT -= dt; e.retargetT -= dt; e.hopCd -= dt; e.eggRollT -= dt;
      e.slow = sw && Math.hypot(e.x - seaweed.x, e.y) < sw.radius + e.r ? sw.slow : 0;
      if (e.target && !this._validTarget(e.target)) e.target = null;
      if (e.retargetT <= 0 || !e.target || e.tauntT > 0) {
        e.target = this._pickTarget(e);
        e.retargetT = AI.retarget * rand(0.8, 1.2);
      }
      const t = e.target;
      const sp = def.speed * (1 - e.slow);
      let dvx = 0, dvy = 0;
      let accel = AI.enemyAccel;
      const stunned = e.stunT > 0;

      if (!e.entered) {
        // Swim in through the glass / from the surface.
        const tx = clamp(e.x, -HALF_W + e.r + 3, HALF_W - e.r - 3);
        const ty = def.movement === 'floor' ? e.r : clamp(e.y, e.r + 2, H - e.r - 2);
        const dx = tx - e.x, dy = ty - e.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.01) { dvx = (dx / d) * Math.max(sp, 6); dvy = (dy / d) * Math.max(sp, 6); }
        e.outT += dt;
        if (e.outT > WAVE_TUNING.enterTimeout) { e.x = tx; e.y = ty; }
      } else if (stunned) {
        // nothing
      } else if (def.boss && e.sp !== 'idle') {
        ({ dvx, dvy, accel } = this._bossSpecial(e, dt));
      } else {
        switch (def.movement) {
          case 'floor': {
            if (t) {
              const dx = t.x - e.x;
              if (Math.abs(dx) > def.range + e.r + t.r * 0.5) dvx = Math.sign(dx) * sp;
              const rise = t.y - e.y;
              if (e.onFloor && e.hopCd <= 0 && Math.abs(dx) < 5 && rise > 2 && rise < AI.hopMaxRise) {
                e.hopVy = AI.hopSpeed; e.onFloor = false; e.hopCd = AI.hopCooldown;
              }
            } else {
              dvx = Math.sign(-e.x) * sp * 0.4;
            }
            break;
          }
          case 'drift': {
            e.wob += dt * 1.7;
            let dx = 0, dy = 0;
            if (t) { dx = t.x - e.x; dy = t.y - e.y; } else { dx = -e.x; dy = 25 - e.y; }
            const d = Math.hypot(dx, dy) || 1;
            dvx = (dx / d) * sp + Math.cos(e.wob) * sp * 0.6;
            dvy = (dy / d) * sp + Math.sin(e.wob * 1.3) * sp * 0.8;
            accel = AI.enemyAccel * 0.4;
            break;
          }
          default: { // swim
            if (e.type === ENEMY.GULPER) {
              e.anchorT -= dt;
              if (e.anchorT <= 0) { e.ax = rand(-25, 25); e.ay = rand(14, 36); e.anchorT = AI.gulperWander; }
              let tx = e.ax, ty = e.ay;
              if (t && Math.hypot(t.x - e.x, t.y - e.y) < 7) { tx = t.x; ty = t.y; }
              const dx = tx - e.x, dy = ty - e.y;
              const d = Math.hypot(dx, dy);
              if (d > 1) { dvx = (dx / d) * sp; dvy = (dy / d) * sp; }
              break;
            }
            if (!t) { const d = Math.hypot(e.x, e.y - 20) || 1; dvx = (-e.x / d) * sp * 0.5; dvy = ((20 - e.y) / d) * sp * 0.5; break; }
            const dx = t.x - e.x, dy = t.y - e.y;
            const d = Math.hypot(dx, dy) || 1;
            const ux = dx / d, uy = dy / d;
            if (def.ranged) {
              const keep = def.keepAway || 8;
              if (d < keep) { dvx = -ux * sp; dvy = -uy * sp; }
              else if (d > def.range * 0.85) { dvx = ux * sp; dvy = uy * sp; }
              else { e.wob += dt; const s = Math.sin(e.wob) * sp * 0.5; dvx = -uy * s; dvy = ux * s; }
            } else {
              const stop = def.range + e.r + t.r - 0.2;
              if (d > stop) { dvx = ux * sp; dvy = uy * sp; }
            }
            if (def.boss) this._bossTrigger(e, t, d, dt);
            break;
          }
        }
      }

      if (stunned) approach(e, 0, 0, accel * 2 * dt);
      else approach(e, dvx, dvy, accel * dt);
      e.x += (e.vx + e.kbx) * dt;
      e.y += (e.vy + e.kby) * dt;
      const kd = Math.exp(-6 * dt);
      e.kbx *= kd; e.kby *= kd;
      if (def.movement === 'floor' && e.entered) {
        if (!e.onFloor) {
          e.hopVy -= AI.gravity * dt;
          e.y += e.hopVy * dt;
          if (e.y <= e.r) { e.y = e.r; e.onFloor = true; e.hopVy = 0; }
        } else e.y = e.r;
      }
      if (!e.entered) {
        if (Math.abs(e.x) <= HALF_W - e.r && e.y >= e.r && e.y <= H - e.r) e.entered = true;
      } else {
        e.x = clamp(e.x, -HALF_W + e.r, HALF_W - e.r);
        e.y = clamp(e.y, e.r, H - e.r);
      }
      if (e.vx < -0.5) e.left = true; else if (e.vx > 0.5) e.left = false;

      // Pollution trail
      if (def.grimeEvery && e.entered) {
        e.grimeT -= dt;
        if (e.grimeT <= 0) { e.grimeT = def.grimeEvery; this.addGrime(e.x, e.y, WAVE_TUNING.trailGrime); }
      }

      // Attacks
      if (!e.entered || stunned || e.atkCd > 0 || (def.boss && e.sp !== 'idle')) continue;
      let victim = t;
      if (e.type === ENEMY.GULPER || !victim) victim = this._nearestActive(e.x, e.y);
      if (!victim) continue;
      const d = Math.hypot(victim.x - e.x, victim.y - e.y);
      if (victim.isEgg && !def.ranged) {
        if (d <= def.range + e.r + victim.r) {
          this._hurtEgg(victim, e.dmg);
          e.atkCd = def.cooldown;
          e.flags |= EN_ATTACKING;
          if (Math.abs(victim.x - e.x) > 0.3) e.left = victim.x < e.x;
        }
      } else if (def.ranged) {
        if (d <= def.range) {
          const ux = (victim.x - e.x) / (d || 1), uy = (victim.y - e.y) / (d || 1);
          this._fire(PROJ.ORB, e.x, e.y, ux, uy, e.dmg, def.range * 1.5, -1);
          e.atkCd = def.cooldown;
          e.flags |= EN_ATTACKING;
        }
      } else if (d <= def.range + e.r + victim.r) {
        const dealt = this.hurtFish(victim, e.dmg, def.key);
        if (def.stun && dealt > 0 && !(victim.puffT > 0 && victim.cls === CLASS.PUFFER)) {
          victim.stunT = Math.max(victim.stunT, def.stun);
        }
        e.atkCd = def.cooldown;
        e.flags |= EN_ATTACKING;
        if (Math.abs(victim.x - e.x) > 0.3) e.left = victim.x < e.x;
      }
    }
    this._separate();
  }

  _nearestActive(x, y) {
    let best = null, bd = Infinity;
    for (const f of this.fish) {
      if (!this._active(f)) continue;
      const d = (f.x - x) ** 2 + (f.y - y) ** 2;
      if (d < bd) { bd = d; best = f; }
    }
    return best;
  }

  _separate() {
    for (const e of this.enemies) {
      if (e.dead) continue;
      const near = this.grid.query(e.x, e.y, e.r + MAX_ENEMY_R, this._q);
      for (const n of near) {
        if (n.id <= e.id || n.dead || n.def.movement === 'net' || e.def.movement === 'net') continue;
        const dx = n.x - e.x, dy = n.y - e.y;
        const d = Math.hypot(dx, dy);
        const min = (e.r + n.r) * 0.85;
        if (d >= min) continue;
        const push = (min - d) * 0.5;
        const ux = d > 0.001 ? dx / d : 1, uy = d > 0.001 ? dy / d : 0;
        const we = e.def.boss ? 0.1 : n.def.boss ? 0.9 : 0.5;
        const wn = 1 - we;
        e.x -= ux * push * we * 2;
        n.x += ux * push * wn * 2;
        if (e.def.movement !== 'floor') e.y -= uy * push * we * 2;
        if (n.def.movement !== 'floor') n.y += uy * push * wn * 2;
      }
    }
  }

  /** Start boss special moves when ready (called while the boss chases). */
  _bossTrigger(e, t, d, dt) {
    const def = e.def;
    if (def.chargeEvery) {
      e.spCd -= dt;
      if (e.spCd <= 0 && d < 45) {
        e.sp = 'windup';
        e.spT = AI.sharkWindup;
        const ux = (t.x - e.x) / (d || 1), uy = (t.y - e.y) / (d || 1);
        e.spX = ux; e.spY = uy;
      }
    } else if (def.inkEvery) {
      e.spCd -= dt;
      e.spCd2 -= dt;
      if (e.spCd <= 0 && d < AI.octoInkRange) {
        e.spCd = def.inkEvery;
        const ux = (t.x - e.x) / (d || 1), uy = (t.y - e.y) / (d || 1);
        this._fire(PROJ.INK, e.x, e.y, ux, uy, e.dmg * AI.octoInkDamageMult, Math.min(AI.octoInkRange, d + 4), -1);
        e.flags |= EN_ATTACKING;
      }
      if (e.spCd2 <= 0 && d < AI.octoSlamRange) {
        // Slam lands in front of the octopus (visible telegraph: EN_CHARGING on the boss).
        e.sp = 'windup';
        e.spT = AI.octoWindup;
        const reach = Math.min(d, AI.octoSlamReach);
        e.spX = e.x + ((t.x - e.x) / (d || 1)) * reach;
        e.spY = e.y + ((t.y - e.y) / (d || 1)) * reach;
      }
    }
  }

  _bossSpecial(e, dt) {
    const def = e.def;
    e.flags |= EN_CHARGING;
    e.spT -= dt;
    if (def.chargeEvery) {
      if (e.sp === 'windup') {
        if (e.spT <= 0) { e.sp = 'charge'; e.spT = AI.sharkChargeTime; e.spHit = new Set(); }
        e.left = e.spX < 0;
        return { dvx: 0, dvy: 0, accel: AI.enemyAccel * 2 };
      }
      // charging
      for (const f of this.fish) {
        if (!this._active(f) || e.spHit.has(f.slot)) continue;
        if (Math.hypot(f.x - e.x, f.y - e.y) <= e.r + f.r) {
          e.spHit.add(f.slot);
          this.hurtFish(f, e.dmg * AI.sharkChargeDamageMult, 'shark-charge');
        }
      }
      const atWall = (e.x <= -HALF_W + e.r + 0.1 && e.spX < 0) || (e.x >= HALF_W - e.r - 0.1 && e.spX > 0);
      if (e.spT <= 0 || atWall) { e.sp = 'idle'; e.spCd = def.chargeEvery; e.vx *= 0.3; e.vy *= 0.3; }
      return { dvx: e.spX * def.chargeSpeed, dvy: e.spY * def.chargeSpeed, accel: 400 };
    }
    // octopus slam
    if (e.spT <= 0) {
      e.sp = 'idle';
      e.spCd2 = def.slamEvery;
      this.room.broadcast({ t: 'event', kind: 'slam', x: r2(e.spX), y: r2(e.spY), radius: def.slamRadius });
      const dmg = def.slamDamage * (1 + WAVES.damageScalePerWave * (this.wave - 1)) * this.diff.damage;
      for (const f of this.fish) {
        if (!this._active(f)) continue;
        if (Math.hypot(f.x - e.spX, f.y - e.spY) <= def.slamRadius + f.r) this.hurtFish(f, dmg, 'octo-slam');
      }
    }
    return { dvx: 0, dvy: 0, accel: AI.enemyAccel };
  }

  // ================================================================ eggs
  _hurtEgg(g, dmg) {
    if (!g.alive || dmg <= 0 || this.over) return;
    g.hp -= dmg;
    g.flags |= EGG_HURT;
    if (this.waveStats) this.waveStats.hurt.egg = (this.waveStats.hurt.egg || 0) + dmg;
    if (this.time - g.alarmAt > 5) {
      g.alarmAt = this.time;
      this.room.broadcast({ t: 'event', kind: 'egg_alarm', egg: g.i });
    }
    if (g.hp > 0) return;
    g.hp = 0;
    g.alive = false;
    if (this.waveStats) this.waveStats.eggsLost++;
    for (const e of this.enemies) if (e.target === g) e.target = null;
    this.room.broadcast({ t: 'feed', kind: 'egg_lost', egg: g.i });
    if (this.eggsAlive() === 0) this._gameOver('eggs');
  }

  // ================================================================ nets
  _spawnNets() {
    while (this.netQueue.length && this.netQueue[0] <= this.waveT) {
      if (this.enemies.length >= LIMITS.enemies) break;
      this.netQueue.shift();
      const victim = this._netVictim(0, H);
      const x = victim ? clamp(victim.x + rand(-6, 6), -HALF_W + 4, HALF_W - 4) : rand(-50, 50);
      const e = this.spawnEnemy(NET.type, x, H + 3);
      e.victim = victim;
    }
  }

  /** Fish a net would like to scoop: active, unprotected, and preferably far from teammates. */
  _netVictim(x, y) {
    let best = null, bs = -Infinity;
    for (const f of this.fish) {
      if (!this._active(f) || f.protT > 0) continue;
      if (this.enemies.some((e) => e.victim === f && !e.dead && e.state === 'hunt')) continue;
      let iso = 30;
      for (const o of this.fish) {
        if (o === f || !this._active(o)) continue;
        iso = Math.min(iso, Math.hypot(o.x - f.x, o.y - f.y));
      }
      const s = iso - 0.25 * Math.hypot(f.x - x, f.y - y) + rand(0, 6);
      if (s > bs) { bs = s; best = f; }
    }
    return best;
  }

  _netUpdate(e, dt) {
    e.stunT -= dt;
    e.retargetT -= dt;
    if (!e.entered && e.y < H - 0.5) e.entered = true;
    if (e.stunT > 0) { e.vx = e.vy = 0; return; } // stunned nets just hang there
    if (e.state === 'carry') {
      const f = e.carrying;
      if (!f || f.caught !== e) { e.state = 'leave'; e.leaving = true; e.carrying = null; return; }
      e.vx = 0;
      e.vy = NET.liftSpeed;
      e.y += NET.liftSpeed * dt;
      if (e.y >= NET.surfaceY) this._scoop(e, f);
      return;
    }
    if (e.state === 'leave') {
      e.vx = 0;
      e.vy = NET.diveSpeed * 0.6;
      e.y += e.vy * dt;
      if (e.y > H + 6) e.dead = true;
      return;
    }
    // hunting
    e.giveUpT -= dt;
    if (e.giveUpT <= 0) { e.state = 'leave'; e.leaving = true; return; }
    const v = e.victim;
    if (!v || !this._active(v) || v.protT > 0 || e.retargetT <= 0) {
      e.victim = this._netVictim(e.x, e.y);
      e.retargetT = 3;
    }
    const t = e.victim;
    const sp = NET.diveSpeed * (1 - e.slow);
    let dvx = 0, dvy = 0;
    if (t) {
      const dx = t.x - e.x, dy = t.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      dvx = (dx / d) * sp;
      dvy = (dy / d) * sp;
      if (d <= NET.catchRadius + t.r) {
        e.state = 'carry';
        e.carrying = t;
        e.victim = null;
        t.caught = e;
        t.dashT = t.lanceT = t.puffT = 0;
        for (const o of this.enemies) if (o.target === t) o.target = null;
        if (this.waveStats) this.waveStats.caught++;
        this.room.broadcast({ t: 'feed', kind: 'caught', slot: t.slot });
        return;
      }
    } else {
      dvy = (H - 8 - e.y) * 0.5; // hover near the top looking for someone
    }
    approach(e, dvx, dvy, AI.enemyAccel * 1.5 * dt);
    e.x = clamp(e.x + e.vx * dt, -HALF_W + e.r, HALF_W - e.r);
    e.y = Math.min(H + 3, Math.max(e.r, e.y + e.vy * dt));
    if (e.vx < -0.5) e.left = true; else if (e.vx > 0.5) e.left = false;
  }

  _scoop(e, f) {
    e.dead = true; // got away: no credits
    e.carrying = null;
    f.caught = null;
    f.scooped = true;
    f.x = 0;
    f.y = H + 50; // parked outside the tank until the next intermission
    f.p.stats.downs++;
    if (this.waveStats) { this.waveStats.scooped++; this.waveStats.downs++; }
    this.room.broadcast({ t: 'feed', kind: 'scooped', slot: f.slot });
    if (f.p.brain) f.p.brain.onDowned();
  }

  // ================================================================ cat
  _catsUpdate(dt) {
    for (let i = this.cats.length - 1; i >= 0; i--) {
      const c = this.cats[i];
      if (c.stage === 0) {
        if (this.waveT < c.t) continue;
        const alive = this.fish.filter((f) => this._active(f));
        const base = alive.length ? alive[Math.floor(random() * alive.length)].x : rand(-40, 40);
        c.x = clamp(base + rand(-4, 4), -HALF_W + CAT.width / 2, HALF_W - CAT.width / 2);
        c.warn = CAT.warnTime;
        c.stage = 1;
        this.room.broadcast({ t: 'event', kind: 'cat', x: r2(c.x), width: CAT.width, warn: CAT.warnTime });
      } else {
        c.warn -= dt;
        if (c.warn > 0) continue;
        this.room.broadcast({ t: 'event', kind: 'cat_strike', x: r2(c.x), width: CAT.width });
        const half = CAT.width / 2;
        for (const f of this.fish) {
          if (this._active(f) && Math.abs(f.x - c.x) <= half + f.r) this.hurtFish(f, CAT.damage, 'cat');
        }
        for (const e of this.enemies) {
          if (!e.dead && e.entered && Math.abs(e.x - c.x) <= half + e.r) this.damageEnemy(e, CAT.damage, -1);
        }
        this.cats.splice(i, 1);
      }
    }
  }

  // ================================================================ projectiles
  _fire(kind, x, y, ux, uy, damage, range, ownerSlot, big = false, homing = null, splash = 0) {
    if (this.projectiles.length >= LIMITS.projectiles) return null;
    const sp = PROJECTILE_SPEED[kind];
    this.ids.proj = nextId(this.ids.proj);
    const pr = {
      id: this.ids.proj, kind, x, y, vx: ux * sp, vy: uy * sp, sp, damage, range, dist: 0,
      life: PROJ_LIFETIME + range / sp, r: PROJ_RADIUS[kind] || 0.5, owner: ownerSlot,
      friendly: kind !== PROJ.ORB && kind !== PROJ.INK, homing, splash, dead: false, big,
    };
    this.projectiles.push(pr);
    return pr;
  }

  _projectilesUpdate(dt) {
    for (const pr of this.projectiles) {
      if (pr.homing) {
        const t = pr.homing;
        if (t.dead) pr.homing = null;
        else {
          const dx = t.x - pr.x, dy = t.y - pr.y;
          const d = Math.hypot(dx, dy) || 1;
          const k = Math.min(1, 6 * dt);
          let vx = pr.vx + ((dx / d) * pr.sp - pr.vx) * k, vy = pr.vy + ((dy / d) * pr.sp - pr.vy) * k;
          const m = Math.hypot(vx, vy) || 1;
          pr.vx = (vx / m) * pr.sp; pr.vy = (vy / m) * pr.sp;
        }
      }
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.dist += pr.sp * dt;
      pr.life -= dt;
      if (pr.friendly) {
        for (const e of this.grid.query(pr.x, pr.y, pr.r + MAX_ENEMY_R, this._q)) {
          if (e.dead || !e.entered) continue;
          const rr = pr.r + e.r;
          if ((e.x - pr.x) ** 2 + (e.y - pr.y) ** 2 > rr * rr) continue;
          if (pr.splash > 0) this._splash(pr);
          else this.damageEnemy(e, pr.damage, pr.owner);
          pr.dead = true;
          break;
        }
      } else {
        for (const f of this.fish) {
          if (!this._active(f)) continue;
          const rr = pr.r + f.r;
          if ((f.x - pr.x) ** 2 + (f.y - pr.y) ** 2 > rr * rr) continue;
          this.hurtFish(f, pr.damage, pr.kind === PROJ.INK ? 'ink' : 'orb');
          pr.dead = true;
          break;
        }
        if (!pr.dead && pr.y < EGGS.positions[0].y + 4) {
          for (const g of this.eggs) {
            if (!g.alive) continue;
            const rr = pr.r + g.r;
            if ((g.x - pr.x) ** 2 + (g.y - pr.y) ** 2 > rr * rr) continue;
            this._hurtEgg(g, pr.damage);
            pr.dead = true;
            break;
          }
        }
      }
      if (!pr.dead && (pr.dist >= pr.range || pr.life <= 0 || pr.x < -HALF_W - 4 || pr.x > HALF_W + 4 || pr.y < -1 || pr.y > H + 4)) {
        pr.dead = true;
        if (pr.splash > 0 && pr.dist >= pr.range) this._splash(pr);
      }
      if (pr.dead && pr.kind === PROJ.INK) {
        this.room.broadcast({ t: 'event', kind: 'ink', x: r2(pr.x), y: r2(clamp(pr.y, 0, H)), radius: AI.inkRadius, duration: AI.inkDuration });
      }
    }
    filterInPlace(this.projectiles, (pr) => !pr.dead);
  }

  _splash(pr) {
    for (const e of this.grid.query(pr.x, pr.y, pr.splash + MAX_ENEMY_R, this._q2)) {
      if (e.dead) continue;
      if (Math.hypot(e.x - pr.x, e.y - pr.y) - e.r <= pr.splash) this.damageEnemy(e, pr.damage, pr.owner);
    }
  }

  // ================================================================ items
  _itemsUpdate(dt, combat) {
    for (const it of this.items) {
      const lvl = ITEMS[it.key].levels[it.level - 1];
      switch (it.key) {
        case 'bubbler':
        case 'seaweed': {
          for (const f of this.fish) {
            if (f.downed || !f.p.connected) continue;
            if (Math.hypot(f.x - it.x, f.y) > lvl.radius) continue;
            if (lvl.o2Regen && f.o2 < OXYGEN.max) {
              const gain = Math.min(OXYGEN.max - f.o2, lvl.o2Regen * dt);
              f.o2 += gain;
              f.p.stats.o2Gulped += gain;
            }
            f.hp = Math.min(f.maxHp, f.hp + lvl.hpRegen * dt);
          }
          break;
        }
        case 'skull':
        case 'helmet': {
          if (!combat) break;
          it.cd -= dt;
          if (it.cd > 0) break;
          const t = it.key === 'skull' ? this._turretTarget(it.x, lvl.range, 0) : this._turretTarget(it.x, lvl.range, lvl.splash);
          if (!t) { it.cd = 0.2; break; }
          const dx = t.x - it.x, dy = t.y - TURRET_Y;
          const d = Math.hypot(dx, dy) || 1;
          const dmg = lvl.damage * this.buffs.damageMult;
          if (it.key === 'skull') this._fire(PROJ.GHOST, it.x, TURRET_Y, dx / d, dy / d, dmg, lvl.range + 8, -1, false, t);
          else {
            // lead the target a little; splash on hit or at the aim point
            const tt = d / PROJECTILE_SPEED[PROJ.CANNON];
            const ax = t.x + t.vx * tt - it.x, ay = t.y + t.vy * tt - TURRET_Y;
            const am = Math.hypot(ax, ay) || 1;
            this._fire(PROJ.CANNON, it.x, TURRET_Y, ax / am, ay / am, dmg, Math.min(lvl.range + 4, am), -1, false, null, lvl.splash);
          }
          it.cd = lvl.cooldown;
          break;
        }
        case 'coral': {
          if (!combat) break;
          for (const e of this.grid.query(it.x, 0, lvl.radius + MAX_ENEMY_R, this._q)) {
            if (e.dead || !e.entered) continue;
            if (Math.hypot(e.x - it.x, e.y) - e.r <= lvl.radius) this.damageEnemy(e, lvl.dps * this.buffs.damageMult * dt, -1);
          }
          break;
        }
        case 'feeder': {
          if (!combat) break;
          it.cd -= dt;
          if (it.cd > 0) break;
          it.cd = lvl.every;
          const alive = this.fish.filter((f) => this._active(f));
          for (let i = 0; i < lvl.count; i++) {
            const base = alive.length ? alive[Math.floor(random() * alive.length)].x : it.x;
            this._spawnPickup(clamp(base + rand(-8, 8), -HALF_W + 2, HALF_W - 2), H - 1);
          }
          break;
        }
        default:
          break; // global items: handled through buffs / grime / water
      }
    }
  }

  /** Nearest enemy in range of a floor turret; with splash>0 prefer clustered enemies. */
  _turretTarget(x, range, splash) {
    let best = null, bs = Infinity;
    for (const e of this.grid.query(x, TURRET_Y, range + MAX_ENEMY_R, this._q)) {
      if (e.dead || !e.entered) continue;
      const d = Math.hypot(e.x - x, e.y - TURRET_Y) - e.r;
      if (d > range) continue;
      let s = e.carrying ? d - 100 : d;
      if (splash > 0) {
        let n = 0;
        for (const o of this.enemies) if (!o.dead && Math.abs(o.x - e.x) < splash && Math.abs(o.y - e.y) < splash) n++;
        s -= n * 6;
      }
      if (s < bs) { bs = s; best = e; }
    }
    return best;
  }

  // ================================================================ pickups
  _spawnPickup(x, y) {
    if (this.pickups.length >= LIMITS.pickups) return;
    this.ids.pickup = nextId(this.ids.pickup);
    this.pickups.push({ id: this.ids.pickup, kind: PICKUP.FOOD, x, y, life: FOOD_PICKUP.lifetime, dead: false });
  }

  _pickupsUpdate(dt) {
    if (!this.pickups.length) return;
    for (const pk of this.pickups) {
      pk.life -= dt;
      if (pk.life <= 0) { pk.dead = true; continue; }
      pk.y = Math.max(FOOD_PICKUP.radius, pk.y - FOOD_PICKUP.sinkSpeed * dt);
      for (const f of this.fish) {
        if (f.downed || !f.p.connected) continue;
        const rr = f.r + FOOD_PICKUP.radius;
        if ((f.x - pk.x) ** 2 + (f.y - pk.y) ** 2 > rr * rr) continue;
        f.hp = Math.min(f.maxHp, f.hp + FOOD_PICKUP.heal);
        f.o2 = Math.min(OXYGEN.max, f.o2 + FOOD_PICKUP.o2);
        pk.dead = true;
        break;
      }
    }
    filterInPlace(this.pickups, (pk) => !pk.dead);
  }

  // ================================================================ grime & water
  addGrime(x, y, amount) {
    x = clamp(x, -HALF_W + 1, HALF_W - 1);
    y = clamp(y, FLOOR_GRIME_Y, H - 2);
    let nearest = null, nd = Infinity;
    for (const g of this.grime) {
      const d = Math.hypot(g.x - x, g.y - y);
      if (d < nd) { nd = d; nearest = g; }
    }
    if (nearest && (nd < grimeRadius(nearest.amount) + 1.5 || this.grime.length >= GRIME.maxPatches)) {
      nearest.amount = Math.min(100, nearest.amount + amount);
      return nearest;
    }
    this.ids.grime = nextId(this.ids.grime);
    const g = { id: this.ids.grime, x, y, amount: Math.min(100, amount) };
    this.grime.push(g);
    return g;
  }

  _clean(g, amount, f) {
    const c = Math.min(g.amount, amount);
    if (c <= 0) return 0;
    g.amount -= c;
    this.addCredits((c / 100) * GRIME.creditsPer100);
    if (f) { f.p.stats.cleaned += c; f.cleaning = true; }
    return c;
  }

  _grimeUpdate(dt, combat) {
    if (combat) {
      this.grimeT -= dt;
      if (this.grimeT <= 0) {
        this.grimeT = GRIME.spawnEvery / (1 + WAVE_TUNING.grimeSpeedupPerWave * (this.wave - 1));
        const floor = random() < WAVE_TUNING.grimeFloorChance;
        this.addGrime(rand(-HALF_W + 4, HALF_W - 4), floor ? FLOOR_GRIME_Y : rand(5, H - 8), GRIME.startAmount);
      }
      for (const g of this.grime) g.amount = Math.min(100, g.amount + GRIME.growth * dt);
    }
    if (!this.grime.length) return;
    for (const f of this.fish) {
      if (f.downed || !f.p.connected || f.threat) continue;
      let best = null, bd = Infinity;
      for (const g of this.grime) {
        const d = Math.hypot(g.x - f.x, g.y - f.y) - grimeRadius(g.amount) - f.r;
        if (d < 0 && d < bd) { bd = d; best = g; }
      }
      if (best) this._clean(best, f.def.clean * dt, f);
    }
    const snails = this._itemLvl('snails');
    if (snails) {
      const per = (snails.clean * dt) / this.grime.length;
      for (const g of this.grime) this._clean(g, per, null);
    }
    filterInPlace(this.grime, (g) => g.amount > 0.5);
  }

  totalGrime() {
    let s = 0;
    for (const g of this.grime) s += g.amount;
    return s;
  }

  _waterUpdate(dt, combat) {
    const grime = this.totalGrime();
    let pollution = 0;
    if (combat) for (const e of this.enemies) if (e.entered) pollution += e.def.pollute || 0;
    const drain = grime * WATER.grimeDrain * (combat ? 1 : WAVE_TUNING.intermissionDrainMult)
      + pollution * this.buffs.pollutionMult * this.pollutionTeamMult;
    let regen = this.buffs.wqRegen;
    if (grime < 1 && this.enemies.length === 0) regen += WATER.regen;
    this.waterQuality = clamp(this.waterQuality + (regen - drain) * dt, 0, WATER.max);
    const ws = this.waveStats;
    if (ws && combat) {
      ws.grimePeak = Math.max(ws.grimePeak, grime);
      ws.wqGrime += grime * WATER.grimeDrain * dt;
      ws.wqPollution += pollution * this.buffs.pollutionMult * this.pollutionTeamMult * dt;
    }
    if (this.waveStats && this.waterQuality < this.waveStats.wqMin) this.waveStats.wqMin = this.waterQuality;
    if (this.waterQuality <= 0) this._gameOver('water');
  }

  // ================================================================ output
  enemiesLeft() {
    if (this.phase !== 'wave' || !this.plan) return 0;
    let n = this.netQueue.length + (this.plan.entries.length - this.planIdx);
    for (const e of this.enemies) if (!e.leaving) n++;
    return n;
  }

  stateMsg(phase) {
    let bossHp, bh = 0, bm = 0;
    for (const e of this.enemies) if (e.def.boss && !e.dead) { bh += e.hp; bm += e.maxHp; }
    if (bm > 0) bossHp = Math.round((bh / bm) * 1000) / 1000;
    const msg = {
      t: 'state', phase, wave: this.wave, finalWave: FINAL_WAVE,
      eggsAlive: this.eggsAlive(), eggsTotal: this.eggs.length, waterQuality: round1(this.waterQuality),
      credits: Math.floor(this.credits), enemiesLeft: this.enemiesLeft(),
      players: this.fish.map((f) => {
        const s = f.p.stats;
        return {
          slot: f.slot, downed: f.downed, respawnIn: f.downed ? round1(Math.max(0, f.respawnT)) : 0,
          hp: Math.ceil(f.hp), maxHp: Math.round(f.maxHp), o2: Math.round(f.o2),
          abilityCd: round1(Math.max(0, f.abCd)), dashCd: round1(Math.max(0, f.dashCd)),
          kills: s.kills, damage: Math.round(s.damage), cleaned: Math.round(s.cleaned), revives: s.revives,
          downs: s.downs, cls: f.cls, caught: !!f.caught, scooped: f.scooped, rescues: s.rescues,
        };
      }),
      buffs: { damageMult: this.buffs.damageMult, hpMult: this.buffs.hpMult, creditMult: this.buffs.creditMult },
    };
    if (bossHp !== undefined) msg.bossHp = bossHp;
    return msg;
  }

  /** Encodes the binary snapshot and clears per-snapshot transient flags. */
  snapshot() {
    const fish = [];
    for (const f of this.fish) {
      if (f.scooped) { f.flags = 0; continue; }
      let flags = f.flags;
      if (f.left) flags |= FISH_FACING_LEFT;
      if (f.dashT > 0 || f.lanceT > 0) flags |= FISH_DASHING;
      if (f.protT > 0 || f.lanceT > 0) flags |= FISH_INVULNERABLE;
      if (f.downed) flags |= FISH_DOWNED;
      if (f.cleaning) flags |= FISH_CLEANING;
      if ((f.puffT > 0 && f.cls === CLASS.PUFFER) || f.lanceT > 0) flags |= FISH_ABILITY;
      f.flags = 0;
      fish.push({
        slot: f.slot, cls: f.cls, x: f.x, y: f.y, hpPct: f.maxHp > 0 ? (f.hp / f.maxHp) * 100 : 0,
        o2Pct: f.o2, flags, revivePct: f.downed ? f.revive * 100 : 0, flags2: f.caught ? FISH2_CAUGHT : 0,
      });
    }
    const enemies = this.enemies.map((e) => {
      let flags = e.flags;
      if (e.left) flags |= EN_FACING_LEFT;
      if (e.stunT > 0) flags |= EN_STUNNED;
      if (e.slow > 0) flags |= EN_SLOWED;
      if (e.sp !== 'idle') flags |= EN_CHARGING;
      e.flags = 0;
      return {
        id: e.id, type: e.type, x: e.x, y: e.y, hpPct: (e.hp / e.maxHp) * 100, flags,
        carry: e.carrying ? e.carrying.slot : NONE,
      };
    });
    const eggs = this.eggs.map((g) => {
      let flags = g.flags;
      if (g.alive) flags |= EGG_ALIVE;
      if (g.alive && this.enemies.some((e) => e.target === g && !e.dead)) flags |= EGG_TARGETED;
      g.flags = 0;
      return { hpPct: (g.hp / g.maxHp) * 100, flags };
    });
    return encodeSnapshot(this.time, fish, enemies, this.projectiles, this.grime, this.pickups, eggs);
  }
}
