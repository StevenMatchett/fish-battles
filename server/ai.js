// Server-side AI players ("bots"). A bot is a normal Player in a room slot with no
// socket; its BotBrain reads the world (the same information a human sees on screen +
// minimap) and acts only by feeding ordinary client messages into Room.handle(), so it
// obeys exactly the same rules, cooldowns and validation as a human.
//
// The brain thinks at ~4-5 Hz (staggered per bot) and never acts synchronously from a
// message callback: incoming messages are queued and handled on the next think.
import {
  TANK, UNITS, FISH_TYPE, FOOD_KIND, CAT, MAX_PLAYERS, MAX_ALLIANCE, NEUTRAL, HATS, COLORS,
  EVERY_FISH_FOR_ITSELF, BOT_DIFFICULTIES, BOT_DEFAULT_DIFFICULTY,
} from '../shared/constants.js';
import { clamp, rand, pick } from './util.js';

const HALF_W = TANK.W / 2;

export const BOT_NAMES = [
  'Gill Bates', 'Sir Swims-a-Lot', 'Fin Diesel', 'Bubbles McGee', 'Cod Stewart', 'Salmon Rushdie',
  'Finnegan', 'Nemo Problem', 'Reel Deal', 'Captain Krill', 'Fishy McFishface', 'Guppy Gilmore',
  'Tuna Turner', 'Codzilla', 'Darth Baiter', 'Mackerel Jackson', 'Clam Eastwood', 'Bass Lightyear',
  'Elvis Prawnsley', 'Keanu Reefs', 'Pike Tyson', 'Fishmael', 'Brine Ross', 'Koi Story',
];

// Per-difficulty tuning. Times in seconds, angles in radians.
export const BOT_TUNING = {
  easy: {
    think: 0.25, reaction: 0.9, wobble: 0.55, speed: 0.85, armyCap: 8, minArmy: 4,
    buyCd: 3.0, buyIdle: 0.45, saveChance: 0, dashChance: 0.04, fleeHp: 0.25, fleeRatio: 1.4,
    chaseRange: 9, humanFocus: 0.2, catDodge: 0.65, sharkDodge: 0.6, foodRange: 25,
    replan: [14, 22], zoneNoise: 0.5, zoneJitter: 4, lead: 0,
    acceptHuman: 0.7, acceptBot: 0.4, proposeChance: 0.5, betray: 0.5,
  },
  normal: {
    think: 0.22, reaction: 0.45, wobble: 0.2, speed: 1, armyCap: 14, minArmy: 3,
    buyCd: 1.5, buyIdle: 0.1, saveChance: 0.45, dashChance: 0.3, fleeHp: 0.35, fleeRatio: 1.6,
    chaseRange: 14, humanFocus: 0.8, catDodge: 0.92, sharkDodge: 0.9, foodRange: 35,
    replan: [8, 13], zoneNoise: 0.25, zoneJitter: 1.5, lead: 0.15,
    acceptHuman: 0.6, acceptBot: 0.4, proposeChance: 0.6, betray: 1,
  },
  hard: {
    think: 0.2, reaction: 0.15, wobble: 0.05, speed: 1, armyCap: 20, minArmy: 3,
    buyCd: 0.8, buyIdle: 0, saveChance: 0.75, dashChance: 0.7, fleeHp: 0.4, fleeRatio: 1.8,
    chaseRange: 18, humanFocus: 1, catDodge: 1, sharkDodge: 1, foodRange: 45,
    replan: [5, 8], zoneNoise: 0.1, zoneJitter: 0.5, lead: 0.3,
    acceptHuman: 0.45, acceptBot: 0.35, proposeChance: 0.6, betray: 1.4,
  },
};

const UNIT_MIX = { [FISH_TYPE.GUPPY]: 0.35, [FISH_TYPE.PUFFER]: 0.2, [FISH_TYPE.SWORDFISH]: 0.28, [FISH_TYPE.EEL]: 0.17 };
const UNIT_IDS = Object.keys(UNITS).map(Number);
const EMO = { BLUB: 0, LOL: 1, ANGRY: 2, ALLY: 3 };
const SENSE_R2 = 14 * 14;
const PROPOSE_GAP = 25; // seconds between bot proposals to the same target (room-wide)

export function normalizeDifficulty(d) {
  return BOT_DIFFICULTIES.includes(d) ? d : BOT_DEFAULT_DIFFICULTY;
}

/** Pick a fresh name / free color / random hat for a new bot in `room`. */
export function makeBotIdentity(room) {
  const players = room.players.filter(Boolean);
  const names = new Set(players.map((p) => p.name.toLowerCase()));
  const free = BOT_NAMES.filter((n) => !names.has(n.toLowerCase()));
  let name = free.length ? pick(free) : null;
  for (let i = 2; !name; i++) { const n = `${pick(BOT_NAMES).slice(0, 13)} ${i}`; if (!names.has(n.toLowerCase())) name = n; }
  const used = new Set(players.map((p) => p.color));
  const colors = COLORS.map((_, i) => i).filter((i) => !used.has(i));
  const color = colors.length ? pick(colors) : 0;
  const hat = Math.random() < 0.15 ? 'none' : pick(HATS.filter((h) => h !== 'none'));
  return { name, color, hat };
}

function power(f) {
  const frac = f.maxHp > 0 ? f.hp / f.maxHp : 0;
  if (f.type === FISH_TYPE.LEADER) return 12 * frac;
  const u = UNITS[f.type];
  return u ? u.cost * frac : 0;
}

export class BotBrain {
  constructor(room, player, difficulty) {
    this.room = room;
    this.p = player;
    this.difficulty = normalizeDifficulty(difficulty);
    this.d = BOT_TUNING[this.difficulty];
    this.thinkAcc = Math.random() * this.d.think; // stagger bots across ticks
    this.world = null;
    this.inbox = [];
    this.phase = rand(0, 100);
    this.lastAx = 0;
    this.lastAy = 0;
    this._resetRound();
  }

  _resetRound() {
    const rl = this.room.settings.roundLength;
    this.queue = []; // [{ at, fn }]
    this.inbox.length = 0;
    this.foodId = -1;
    this.goalZone = -1;
    this.armyZone = -1;
    this.hover = rand(-3, 3);
    this.nextBuy = rand(0.5, 2);
    this.nextPlan = rand(2, 5);
    this.nextDefend = 0;
    this.saveFor = 0;
    this.catSeen = -1;
    this.catDodge = false;
    this.sharkSeen = -1;
    this.sharkDodge = false;
    this.threatSince = -1;
    this.recalled = false;
    this.proposeAt = Math.random() < this.d.proposeChance ? Math.max(10, rl * rand(0.15, 0.6)) : Infinity;
    this.nextBetrayCheck = rand(3, 6);
    this.allySince = -1;
    this.allies = new Set();
    this.grudge = -1;
    this.nextIdleEmote = rand(25, 70);
    this.ignoreHuman = Math.random() > this.d.humanFocus;
    this.nextHumanRoll = rand(8, 14);
  }

  /** Called synchronously by Room.send/broadcast. Only queue; act on the next think. */
  onMessage(m) {
    if (m.t === 'ally_request' || m.t === 'ally' || m.t === 'feed') {
      if (this.inbox.length < 64) this.inbox.push(m);
    }
  }

  get alive() {
    return this.room.players[this.p.slot] === this.p;
  }

  _do(msg) {
    if (this.alive) this.room.handle(this.p, msg);
  }

  _later(t, delay, fn) {
    if (this.queue.length < 32) this.queue.push({ at: t + delay, fn });
  }

  _emote(t, id, chance = 1, delay = rand(0.4, 1.4)) {
    if (Math.random() < chance) this._later(t, delay, () => this._do({ t: 'emote', id }));
  }

  update(dt) {
    const room = this.room;
    const w = room.world;
    if (room.state !== 'playing' || !w) { this.inbox.length = 0; return; }
    if (w !== this.world) { this.world = w; this._resetRound(); }
    this.thinkAcc += dt;
    if (this.thinkAcc < this.d.think) return;
    this.thinkAcc = Math.min(this.thinkAcc - this.d.think, this.d.think);
    if (!this.alive) return;
    this._think(w);
  }

  // ------------------------------------------------------------------ think
  _think(w) {
    const t = w.time;
    const p = this.p;
    this._handleInbox(t);
    if (this.queue.length) {
      const due = [];
      this.queue = this.queue.filter((q) => (q.at <= t ? (due.push(q), false) : true));
      for (const q of due) { if (!this.alive || this.room.state !== 'playing') return; q.fn(); }
    }
    this._refreshAllies(t);
    this._social(t);
    if (!this.alive) return;

    const L = p.leader;
    if (!L || !L.alive) { this._input(0, 0, false); return; }
    if (t >= this.nextHumanRoll) { this.nextHumanRoll = t + rand(8, 14); this.ignoreHuman = Math.random() > this.d.humanFocus; }

    this._buy(t);
    this._army(t, w, L);
    this._move(t, w, L);
  }

  _input(ax, ay, dash) {
    if (ax === 0 && ay === 0 && this.lastAx === 0 && this.lastAy === 0 && !dash) return;
    this.lastAx = ax; this.lastAy = ay;
    this._do({ t: 'input', ax, ay, dash: !!dash });
  }

  // ------------------------------------------------------------------ movement
  _move(t, w, L) {
    const p = this.p, d = this.d;
    const me = p.slot;
    let thr = 0, thrX = 0, thrY = 0, mine = power(L), nearestEnemy = Infinity;
    let shark = null, sharkD2 = Infinity;
    let chase = null, chaseScore = 0;
    const cr2 = d.chaseRange * d.chaseRange;
    for (const f of w.fish) {
      if (!f.alive) continue;
      const dx = f.x - L.x, dy = f.y - L.y, d2 = dx * dx + dy * dy;
      if (f.type === FISH_TYPE.SHARK) { if (d2 < sharkD2) { sharkD2 = d2; shark = f; } continue; }
      if (f.owner === me) { if (f !== L && d2 < SENSE_R2) mine += power(f); continue; }
      if (!w.isHostile(me, f.owner)) { if (d2 < SENSE_R2) mine += power(f) * 0.7; continue; }
      if (d2 < SENSE_R2) {
        const pw = power(f);
        thr += pw; thrX += f.x * pw; thrY += f.y * pw;
        if (d2 < nearestEnemy) nearestEnemy = d2;
      }
      if (f.type === FISH_TYPE.LEADER && d2 < cr2 && f.invulnT <= 0) {
        const q = this.room.players[f.owner];
        if (!q || (!q.bot && this.ignoreHuman && f.owner !== this.grudge)) continue;
        const frac = f.hp / f.maxHp;
        const weak = frac < 0.5 || f.hp < L.hp * 0.8;
        if (!weak && f.owner !== this.grudge) continue;
        const s = (1.5 - frac) / (Math.sqrt(d2) + 5) * (f.owner === this.grudge ? 1.6 : 1);
        if (s > chaseScore) { chaseScore = s; chase = f; }
      }
    }
    const hpFrac = L.hp / L.maxHp;
    let gx = L.x, gy = L.y, dash = false, urgent = false, mode = 'idle';

    // 1) The cat: get out of the warned column.
    const cat = w.events.cat;
    if (cat) {
      if (this.catSeen < 0) { this.catSeen = t; this.catDodge = Math.random() < d.catDodge; }
    } else this.catSeen = -1;
    const catHalf = CAT.width / 2 + 2.5;
    if (cat && this.catDodge && t - this.catSeen >= d.reaction && Math.abs(L.x - cat.x) < catHalf + L.radius) {
      let side = L.x >= cat.x ? 1 : -1;
      const out = (s) => cat.x + s * (catHalf + L.radius + 2);
      if (Math.abs(out(side)) > HALF_W - 2) side = -side;
      gx = out(side); gy = L.y; urgent = true; mode = 'cat';
      if (cat.strikeAt - t < 1.3 && Math.random() < d.dashChance + 0.2) dash = true;
    }

    // 2) The shark: dodge vertically out of its lane if it's coming at us.
    if (!urgent && shark) {
      const dx = L.x - shark.x, dy = L.y - shark.y;
      const coming = dx * shark.dir > -4 && Math.abs(dx) < 28 && Math.abs(dy) < 13;
      if (coming) {
        if (this.sharkSeen < 0) { this.sharkSeen = t; this.sharkDodge = Math.random() < d.sharkDodge; }
        if (this.sharkDodge && t - this.sharkSeen >= d.reaction) {
          const lane = shark.laneY;
          let ty = L.y >= lane ? lane + 13 : lane - 13;
          if (ty < 2 || ty > TANK.H - 2) ty = L.y >= lane ? lane - 13 : lane + 13;
          gx = L.x - shark.dir * 2; gy = clamp(ty, 2, TANK.H - 2); urgent = true; mode = 'shark';
          if (Math.abs(dx) < 10 && Math.random() < d.dashChance) dash = true;
        }
      } else this.sharkSeen = -1;
    } else if (!shark) this.sharkSeen = -1;

    // 3) Flee when hurt or outnumbered.
    const danger = thr > 0 && (hpFrac < d.fleeHp || thr > mine * d.fleeRatio);
    if (danger) { if (this.threatSince < 0) this.threatSince = t; } else this.threatSince = -1;
    if (!urgent && danger && t - this.threatSince >= d.reaction * 0.6) {
      const cx = thrX / thr, cy = thrY / thr;
      let vx = L.x - cx, vy = L.y - cy;
      const m = Math.hypot(vx, vy) || 1;
      vx /= m; vy /= m;
      // Walls: slide along instead of pinning ourselves.
      if (L.x > HALF_W - 10 && vx > 0) { vx = -0.3; vy = vy >= 0 ? 1 : -1; }
      if (L.x < -HALF_W + 10 && vx < 0) { vx = 0.3; vy = vy >= 0 ? 1 : -1; }
      if (L.y < 5 && vy < 0) vy = 0.8;
      if (L.y > TANK.H - 5 && vy > 0) vy = -0.8;
      gx = L.x + vx * 12; gy = L.y + vy * 12; urgent = true; mode = 'flee';
      if (nearestEnemy < 36 && Math.random() < d.dashChance) dash = true;
      // Recall the army to protect the leader.
      if (p.mode === 'attack' && p.army.length && !this.recalled) {
        this.recalled = true;
        this._later(t, d.reaction, () => { if (this.p.mode === 'attack') this._do({ t: 'cmd', mode: 'follow' }); });
        this.nextPlan = t + rand(5, 8);
      }
    }

    // 4) Opportunistic chase of a weak enemy leader.
    if (!urgent && chase && thr < mine * 1.1 && hpFrac > d.fleeHp + 0.1) {
      gx = chase.x + chase.vx * d.lead; gy = chase.y + chase.vy * d.lead; mode = 'chase';
      const dd = Math.hypot(chase.x - L.x, chase.y - L.y);
      if (dd < 7 && dd > 2.5 && Math.random() < d.dashChance * 0.6) dash = true;
    }

    // 5) Food, else go hold our zone.
    if (mode === 'idle') {
      const fd = this._pickFood(w, L, cat, shark);
      if (fd) { gx = fd.x; gy = fd.y; mode = 'food'; }
      else {
        let zx, zy;
        if (p.mode === 'attack' && p.army.length) { zx = p.cmdX; zy = p.cmdY; }
        else if (this.goalZone >= 0) { const z = w.zones[this.goalZone].def; zx = z.x; zy = z.y; }
        if (zx !== undefined) { gx = zx + this.hover; gy = zy + 1.5; mode = 'zone'; }
        else { gx = Math.sin(t * 0.1 + this.phase) * HALF_W * 0.7; gy = TANK.H * 0.5; }
      }
    }

    // Steer toward the goal with some difficulty-dependent wobble.
    let ax = gx - L.x, ay = gy - L.y;
    const dist = Math.hypot(ax, ay);
    if (dist < 0.4) { this._input(0, 0, false); return; }
    ax /= dist; ay /= dist;
    const wob = d.wobble * (urgent ? 0.5 : 1) * (Math.sin(t * 1.7 + this.phase) + 0.5 * Math.sin(t * 3.3 + this.phase * 2));
    if (wob) { const c = Math.cos(wob), s = Math.sin(wob); [ax, ay] = [ax * c - ay * s, ax * s + ay * c]; }
    const mag = (mode === 'zone' || mode === 'food') ? Math.min(1, Math.max(0.3, dist / 3)) * d.speed : (urgent ? 1 : d.speed);
    if (dash && (p.dashCd > 0 || mode === 'food' || mode === 'zone')) dash = false;
    if (!dash && mode === 'food' && dist > 12 && p.dashCd <= 0 && Math.random() < d.dashChance * 0.08) dash = true;
    this._input(Math.round(ax * mag * 1000) / 1000, Math.round(ay * mag * 1000) / 1000, dash);
  }

  _pickFood(w, L, cat, shark) {
    const d = this.d, p = this.p;
    let thresh;
    if (p.mode === 'attack' && p.army.length) thresh = 0.15;
    else if (this.goalZone >= 0 && p.army.length >= d.minArmy) thresh = 0.08;
    else thresh = 0;
    const range2 = d.foodRange * d.foodRange;
    let best = null, bs = thresh;
    for (const fd of w.food) {
      if (!fd.alive) continue;
      const dx = fd.x - L.x, dy = fd.y - L.y, d2 = dx * dx + dy * dy;
      const big = fd.kind === FOOD_KIND.GOLDEN || fd.kind === FOOD_KIND.MEGA;
      if (!big && d2 > range2) continue;
      if (cat && Math.abs(fd.x - cat.x) < CAT.width / 2 + 2) continue;
      if (shark && Math.abs(fd.y - shark.laneY) < 10 && (fd.x - shark.x) * shark.dir > -3) continue;
      let s = fd.value / (Math.sqrt(d2) + 3);
      if (fd.id === this.foodId) s *= 1.3; // stick with the current pick
      if (s > bs) { bs = s; best = fd; }
    }
    this.foodId = best ? best.id : -1;
    return best;
  }

  // ------------------------------------------------------------------ economy
  _buy(t) {
    const p = this.p, d = this.d;
    if (t < this.nextBuy) return;
    this.nextBuy = t + d.buyCd * rand(0.7, 1.3);
    if (p.army.length >= d.armyCap || p.food < 3) return;
    if (Math.random() < d.buyIdle) return;
    if (this.saveFor) {
      if (p.food >= UNITS[this.saveFor].cost) { this._do({ t: 'buy', unit: this.saveFor }); this.saveFor = 0; }
      return;
    }
    if (this.difficulty === 'easy') {
      // Impulsive: mostly guppies, random otherwise.
      const ok = UNIT_IDS.filter((u) => UNITS[u].cost <= p.food);
      if (!ok.length) return;
      const u = Math.random() < 0.55 ? FISH_TYPE.GUPPY : pick(ok);
      this._do({ t: 'buy', unit: u });
      return;
    }
    const have = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const u of p.army) have[u.type]++;
    const n = p.army.length + 1;
    let want = FISH_TYPE.GUPPY, def = -Infinity;
    for (const u of UNIT_IDS) {
      const x = UNIT_MIX[u] * n - have[u] + rand(-0.3, 0.3);
      if (x > def) { def = x; want = u; }
    }
    if (UNITS[want].cost <= p.food) { this._do({ t: 'buy', unit: want }); return; }
    if (Math.random() < d.saveChance) { this.saveFor = want; return; }
    if (Math.random() < 0.5) this._do({ t: 'buy', unit: FISH_TYPE.GUPPY });
  }

  // ------------------------------------------------------------------ army
  _army(t, w, L) {
    const p = this.p, d = this.d;
    // Defend: an owned zone is being taken -> replan right away (after reacting).
    if (t >= this.nextDefend) {
      for (const z of w.zones) {
        if (z.owner === p.slot && z.capturer !== p.slot && z.capturer !== NEUTRAL) {
          this.nextDefend = t + 4 + d.reaction * 4;
          if (this.nextPlan > t + d.reaction) this.nextPlan = t + d.reaction;
          break;
        }
      }
    }
    if (t < this.nextPlan) return;
    this.nextPlan = t + rand(d.replan[0], d.replan[1]);
    this.recalled = false;
    if (this.threatSince >= 0) { this.nextPlan = t + 2; return; } // busy surviving

    // Power of hostiles around each zone + our army.
    const zp = w.zones.map(() => 0);
    let armyPow = 0;
    for (const f of w.fish) {
      if (!f.alive || f.type === FISH_TYPE.SHARK) continue;
      if (f.owner === p.slot) { if (f !== L) armyPow += power(f); continue; }
      if (!w.isHostile(p.slot, f.owner)) continue;
      for (let i = 0; i < w.zones.length; i++) {
        const z = w.zones[i].def, dx = f.x - z.x, dy = f.y - z.y, r = z.radius + 3;
        if (dx * dx + dy * dy < r * r) zp[i] += power(f);
      }
    }
    let best = -1, bs = 0;
    for (let i = 0; i < w.zones.length; i++) {
      const z = w.zones[i], def = z.def;
      const base = def.points * (this.room.frenzy ? 1.5 : 1);
      const enemy = zp[i];
      let s;
      if (z.owner === p.slot) s = enemy > 0 ? base * 2.2 : z.progress < 100 ? base * 0.8 : base * 0.15;
      else if (z.owner !== NEUTRAL && !w.isHostile(p.slot, z.owner)) s = enemy > 0 ? base * 0.6 : 0.02;
      else if (z.owner === NEUTRAL) s = base * 1.3;
      else {
        s = base;
        const o = this.room.players[z.owner];
        if (o && !o.bot && this.ignoreHuman) s *= 0.3;
        if (z.owner === this.grudge) s *= 1.5;
      }
      if (enemy > (armyPow + 12) * 1.3) s *= 0.25;
      s /= 1 + Math.hypot(def.x - L.x, def.y - L.y) / 40;
      s *= 1 + rand(-d.zoneNoise, d.zoneNoise);
      if (i === this.goalZone) s *= 1.25;
      if (s > bs) { bs = s; best = i; }
    }
    if (best < 0) return;
    const changed = best !== this.goalZone;
    this.goalZone = best;
    if (changed) this.hover = rand(-3, 3);
    if (p.army.length < d.minArmy) {
      if (p.mode === 'attack') this._do({ t: 'cmd', mode: 'follow' });
      return;
    }
    if (changed || p.mode !== 'attack') {
      const z = w.zones[best].def;
      const j = d.zoneJitter;
      this._do({ t: 'cmd', mode: 'attack', x: z.x + rand(-j, j), y: clamp(z.y + rand(-1, j), 1, TANK.H - 1) });
      this.armyZone = best;
    }
  }

  // ------------------------------------------------------------------ social
  _handleInbox(t) {
    const me = this.p.slot;
    for (const m of this.inbox) {
      if (m.t === 'ally_request') {
        const from = m.from;
        this._later(t, rand(1, 4), () => this._answer(from));
      } else if (m.t === 'ally') {
        if (m.kind === 'formed' && (m.a === me || m.b === me)) {
          this.allySince = t;
          this._emote(t, EMO.ALLY, 0.7);
        } else if (m.kind === 'betrayal') {
          if (m.a === me) this._emote(t, EMO.LOL, 0.4);
          else if (this.allies.has(m.a)) { this.grudge = m.a; this._emote(t, EMO.ANGRY, 0.85); }
        }
      } else if (m.t === 'feed') {
        if (m.killer === me && m.victim !== me) this._emote(t, EMO.BLUB, 0.6);
        else if (m.victim === me && m.killer !== me && m.killer < MAX_PLAYERS && Math.random() < 0.3) this._emote(t, EMO.ANGRY);
      }
    }
    this.inbox.length = 0;
  }

  _refreshAllies(t) {
    const p = this.p;
    this.allies.clear();
    if (p.allianceId === null) { this.allySince = -1; return; }
    if (this.allySince < 0) this.allySince = t;
    const set = this.room.alliances.map.get(p.allianceId);
    if (set) for (const s of set) if (s !== p.slot) this.allies.add(s);
  }

  _otherBest() {
    let best = 0;
    for (const q of this.room.players) if (q && q !== this.p && q.score > best) best = q.score;
    return best;
  }

  _winningBig() {
    const mine = this.p.score;
    return mine >= 25 && mine > this._otherBest() * 1.4 + 10;
  }

  _answer(from) {
    const room = this.room, p = this.p;
    if (room.state !== 'playing') return;
    if (!room.alliances.requests.some((r) => r.from === from && r.to === p.slot)) return;
    const q = room.players[from];
    if (!q) return;
    let chance = q.bot ? this.d.acceptBot : this.d.acceptHuman;
    if (from === this.grudge) chance = 0;
    else if (this._winningBig()) chance = this.difficulty === 'hard' ? 0 : 0.1;
    else if (this.difficulty === 'hard' && q.score > p.score * 1.5 + 15) chance *= 0.4;
    this._do({ t: 'ally_respond', from, accept: Math.random() < chance });
  }

  _social(t) {
    const room = this.room, p = this.p, d = this.d;
    const timeLeft = room.timeLeft;
    // Propose (at most once per round).
    if (t >= this.proposeAt) {
      this.proposeAt = Infinity;
      if (p.allianceId === null && p.betrayCd <= 0 && !room.fishForItself && timeLeft > EVERY_FISH_FOR_ITSELF + 15 && !this._winningBig()) {
        const target = this._proposalTarget(t);
        if (target) {
          room.botSocial.last.set(target.slot, t);
          this._do({ t: 'ally_request', to: target.slot });
        }
      }
    }
    // Betray?
    if (p.allianceId !== null && t >= this.nextBetrayCheck) {
      this.nextBetrayCheck = t + rand(2.5, 4);
      if (!room.fishForItself && t - this.allySince > 15 && p.leader) {
        let allyBest = 0, allyNearWeak = false;
        for (const s of this.allies) {
          const q = room.players[s];
          if (!q) continue;
          allyBest = Math.max(allyBest, q.score);
          const AL = q.leader;
          if (AL && AL.hp / AL.maxHp < 0.35 && Math.hypot(AL.x - p.leader.x, AL.y - p.leader.y) < 8) allyNearWeak = true;
        }
        const leading = allyBest > p.score * 1.25 + 8;
        const nearEnd = timeLeft < Math.max(45, room.settings.roundLength * 0.3);
        let chance = 0.008 + (leading ? 0.05 : 0) + (nearEnd ? 0.07 : 0);
        if (allyNearWeak && this.difficulty !== 'easy') chance += 0.12;
        if (Math.random() < chance * d.betray) this._do({ t: 'ally_leave' });
      }
    }
    // Idle emote.
    if (t >= this.nextIdleEmote) {
      this.nextIdleEmote = t + rand(40, 100);
      if (Math.random() < 0.5) this._do({ t: 'emote', id: Math.random() < 0.6 ? EMO.BLUB : EMO.LOL });
    }
  }

  _proposalTarget(t) {
    const room = this.room, p = this.p;
    const mySize = room.alliances.size(p);
    const leaderScore = this._otherBest();
    const humans = [], bots = [];
    for (const q of room.players) {
      if (!q || q === p || !q.connected || q.betrayCd > 0 || q.slot === this.grudge) continue;
      if (mySize + room.alliances.size(q) > MAX_ALLIANCE) continue;
      const last = room.botSocial.last.get(q.slot);
      if (last !== undefined && t - last < PROPOSE_GAP) continue;
      if (room.alliances.requests.some((r) => (r.from === p.slot && r.to === q.slot) || r.to === q.slot)) continue;
      (q.bot ? bots : humans).push(q);
    }
    if (humans.length && Math.random() < 0.7) return pick(humans);
    // Among bots, prefer someone who isn't the runaway leader.
    const modest = bots.filter((q) => q.score < leaderScore || leaderScore === 0);
    return modest.length ? pick(modest) : bots.length ? pick(bots) : humans.length ? pick(humans) : null;
  }
}
