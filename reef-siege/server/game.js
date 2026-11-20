// The Reef Siege simulation: seats (one per role), the players' bodies (first person: they
// walk, shoot and get bitten), towers, enemies walking the paths, abilities, the shared Coral
// Heart, and the between-wave draft (power-up cards + team boon).
// Pure game logic: the Room feeds it player actions and ships its state over the wire.
import {
  ROLES, ROLE, TOWERS, ENEMIES, ENEMY, FINAL_WAVE, FIRST_BUILD_TIME, BUILD_TIME, START_PEARLS, SELL_REFUND, DIFFICULTY,
  WALL, CHARGE, WHIRL, PAYDAY, MEND, RALLY, WAVE_BONUS, BOUNTY_SHARE, CARDS, BOONS, STINGER_SLOW_BONUS, hpScale, NUM_ROLES, MAPS, PLAYER, BOT_ACCURACY, weaponScale,
} from '../shared/constants.js';
import { buildMap, tileAt, TILE, pathPos, towerStats, buildCost, upgradeCost, emptyMods, emptyTeam, applyCard, applyBoon, cardAvailable,
  spawnPoint, aimDir, rayPoint, enemyCenterH } from '../shared/rules.js';
import { composeWave, waveTypes } from './waves.js';
import { random, shuffled, isNum } from './util.js';

const r2 = (v) => Math.round(v * 100) / 100;
const dist2 = (ax, ay, bx, by) => (ax - bx) ** 2 + (ay - by) ** 2;
// enemy flags (state message)
// after this long a wave's enemies shrug off crowd control and speed up
const STALL_TIME = 150;
const F_SLOW = 1, F_FROZEN = 2, F_MARK = 4, F_BLOCKED = 8;

export class Game {
  /**
   * @param {{emit:(ev:object)=>void, over:(result:object)=>void, towersChanged:()=>void, draft:(role:number)=>void}} hooks
   * @param {{map:string, difficulty:string, roles:number[]}} opts
   */
  constructor(hooks, opts) {
    this.hooks = hooks;
    this.map = buildMap(opts.map);
    this.diff = DIFFICULTY[opts.difficulty] || DIFFICULTY.normal;
    this.hpMult = this.diff.hp * (MAPS[opts.map]?.hp || 1);
    this.heartMax = this.diff.heart;
    this.heart = this.heartMax;
    this.shieldLeft = 0;
    this.phase = 'build'; // build | wave | over
    this.wave = 0; // last wave started
    this.timer = FIRST_BUILD_TIME;
    this.time = 0;
    this.team = emptyTeam();
    this.seats = new Map();
    for (const r of opts.roles) this.addSeat(r, false);
    this.towers = new Map();
    this.players = new Map(); // slot -> body
    this.enemies = [];
    this.walls = [];
    this.charges = [];
    this.queue = [];
    this.waveT = 0;
    this.nextId = 1;
    this.rallyT = 0;
    this.fx = [];
    this.boonOffer = null;
    this.leaked = 0; // this wave
    this.stats = { kills: 0, leaks: 0, peakEnemies: 0 };
    this.nextSched = composeWave(1, this.map.paths.length);
  }

  // ---------------------------------------------------------------- seats
  addSeat(role, late = true) {
    if (this.seats.has(role) || !ROLES[role]) return null;
    const seat = {
      role, pearls: START_PEARLS + (late ? this.wave * 45 : 0), cd: 0, mods: emptyMods(),
      ready: false, offer: null, picked: null, vote: -1,
      dmg: 0, kills: 0, earned: 0, built: 0, abilities: 0,
    };
    this.seats.set(role, seat);
    return seat;
  }
  get seatCount() {
    return Math.min(NUM_ROLES, this.seats.size);
  }
  abilityCd(seat) {
    return ROLES[seat.role].ability.cd * Math.max(0.4, 1 + seat.mods.cd + this.team.cd);
  }
  give(seat, n) {
    seat.pearls += n;
    seat.earned += n;
  }
  giveAll(n) {
    for (const s of this.seats.values()) this.give(s, n);
  }

  // ---------------------------------------------------------------- towers
  towerAt(x, y) {
    for (const t of this.towers.values()) if (t.x === x && t.y === y) return t;
    return null;
  }
  recalc() {
    const list = [...this.towers.values()];
    for (const t of list) {
      const s = towerStats(t.key, t.level, this.seats.get(t.role)?.mods, this.team);
      t.stats = s;
      t.maxHp = s.hp;
      if (t.hp > t.maxHp) t.hp = t.maxHp;
      t.buff = 0;
    }
    // Conch Horns: the strongest horn in range counts (they don't stack)
    for (const c of list) {
      if (c.key !== 'conch') continue;
      const rr = c.stats.range ** 2;
      for (const t of list) if (t !== c && dist2(t.x, t.y, c.x, c.y) <= rr) t.buff = Math.max(t.buff, c.stats.buff);
    }
    this.hooks.towersChanged();
  }

  /** @returns {string|null} error */
  build(role, key, x, y, slot = -1) {
    const seat = this.seats.get(role);
    const def = TOWERS[key];
    if (!seat || !def || this.phase === 'over') return 'Can\'t build right now.';
    const p = this.players.get(slot);
    if (p && p.down) return 'You can\'t build while knocked out.';
    if (p && dist2(p.x, p.y, x + 0.5, y + 0.5) > (PLAYER.reach + 1.5) ** 2) return 'Too far away — walk closer.';
    if (!ROLES[role].towers.includes(key)) return 'That tower belongs to another role.';
    if (!Number.isInteger(x) || !Number.isInteger(y)) return 'Bad spot.';
    const tile = tileAt(this.map, x, y);
    if (def.onPath ? tile !== TILE.PATH : tile !== TILE.SAND) return def.onPath ? 'Spikes go on the path.' : 'You can\'t build there.';
    if (this.towerAt(x, y) || this.walls.some((w) => w.x === x && w.y === y)) return 'Something is already there.';
    const cost = buildCost(key, role, seat.mods, this.team);
    if (seat.pearls < cost) return `Not enough pearls (need ${cost}).`;
    seat.pearls -= cost;
    seat.built++;
    const t = { id: this.nextId++, key, role, x, y, level: 1, hp: 1, maxHp: 1, spent: cost, cdLeft: 0.2, disabled: 0, broken: false, fresh: this.phase === 'build', buff: 0, stats: null };
    this.towers.set(t.id, t);
    this.recalc();
    t.hp = t.maxHp;
    this.hooks.emit({ k: 'built', id: t.id, role, key, x, y });
    return null;
  }

  upgrade(role, id) {
    const seat = this.seats.get(role);
    const t = this.towers.get(id);
    if (!seat || !t || this.phase === 'over') return 'Can\'t upgrade that.';
    if (t.role !== role && role !== ROLE.BUILDER) return 'Only its owner (or the Builder) can upgrade it.';
    const cost = upgradeCost(t.key, t.level, role, seat.mods, this.team);
    if (cost == null) return 'Already max level.';
    if (seat.pearls < cost) return `Not enough pearls (need ${cost}).`;
    seat.pearls -= cost;
    t.spent += cost;
    t.level++;
    const frac = t.hp / t.maxHp;
    this.recalc();
    t.hp = Math.max(frac * t.maxHp, t.maxHp * 0.5);
    this.hooks.emit({ k: 'upgraded', id, role, level: t.level });
    return null;
  }

  sell(role, id) {
    const seat = this.seats.get(role);
    const t = this.towers.get(id);
    if (!seat || !t || this.phase === 'over') return 'Can\'t sell that.';
    if (t.role !== role) return 'Only its owner can sell it.';
    const refund = Math.round(t.spent * (t.fresh ? 1 : SELL_REFUND));
    seat.pearls += refund;
    this.towers.delete(id);
    this.recalc();
    this.hooks.emit({ k: 'sold', id, role, refund });
    return null;
  }

  // ---------------------------------------------------------------- abilities
  ability(role, x, y) {
    const seat = this.seats.get(role);
    if (!seat || this.phase !== 'wave') return 'Abilities work during waves.';
    if (seat.cd > 0) return `${ROLES[role].ability.name} is recharging.`;
    const ab = ROLES[role].ability;
    const pow = 1 + seat.mods.pow;
    if (ab.target !== 'none' && (!isNum(x) || !isNum(y) || x < 0 || y < 0 || x > this.map.w || y > this.map.h)) return 'Pick a spot on the map.';
    switch (ab.key) {
      case 'wall': {
        const tx = Math.floor(x), ty = Math.floor(y);
        if (tileAt(this.map, tx, ty) !== TILE.PATH) return 'The rock wall goes on the path.';
        if (this.walls.some((w) => w.x === tx && w.y === ty)) return 'There\'s already a wall there.';
        const hp = (WALL.hp + WALL.hpPerWave * this.wave) * pow * (0.45 + 0.55 * this.seatCount) / 1.5;
        const stops = this.map.paths.map((p) => tileStop(p, tx, ty));
        this.walls.push({ id: this.nextId++, x: tx, y: ty, hp, maxHp: hp, t: WALL.dur * Math.sqrt(pow), stops });
        x = tx + 0.5; y = ty + 0.5;
        break;
      }
      case 'charge': {
        const dmg = (CHARGE.dmg + CHARGE.dmgPerWave * this.wave) * pow;
        this.charges.push({ x, y, t: CHARGE.fuse, dmg, r: ab.radius, role });
        break;
      }
      case 'whirl': {
        const rr = ab.radius ** 2;
        const dur = WHIRL.dur * pow;
        for (const e of this.enemies) {
          if (e.def.noSlow || dist2(e.x, e.y, x, y) > rr) continue;
          e.frozen = Math.max(e.frozen, e.def.boss ? dur * 0.4 : dur);
        }
        break;
      }
      case 'payday': {
        this.giveAll(Math.round((PAYDAY.base + PAYDAY.perWave * this.wave) * pow));
        break;
      }
      case 'mend': {
        this.healHeart(MEND.heart * pow);
        for (const t of this.towers.values()) { t.hp = t.maxHp; t.broken = false; t.disabled = 0; }
        for (const pl of this.players.values()) if (!pl.down) pl.hp = pl.maxHp;
        this.hooks.towersChanged();
        break;
      }
      case 'rally': {
        this.rallyT = Math.max(this.rallyT, RALLY.dur * pow);
        break;
      }
      default:
        return 'Unknown ability.';
    }
    seat.cd = this.abilityCd(seat);
    seat.abilities++;
    this.fx.push(['ab', role, r2(x || 0), r2(y || 0)]);
    return null;
  }

  healHeart(n) {
    const before = this.heart;
    this.heart = Math.min(this.heartMax, this.heart + n);
    if (this.heart > before) this.fx.push(['hh', Math.round(this.heart - before)]);
  }

  // ---------------------------------------------------------------- draft
  dealDraft() {
    const general = Object.keys(CARDS).filter((k) => CARDS[k].role === -1);
    for (const seat of this.seats.values()) {
      const own = shuffled(Object.keys(CARDS).filter((k) => CARDS[k].role === seat.role && cardAvailable(k, seat.mods)));
      const gen = shuffled(general.filter((k) => cardAvailable(k, seat.mods)));
      const offer = [...own.slice(0, 2), ...gen.slice(0, 3 - Math.min(2, own.length))].slice(0, 3);
      seat.offer = offer;
      seat.picked = null;
      seat.vote = -1;
      this.hooks.draft(seat.role);
    }
    this.boonOffer = shuffled(Object.keys(BOONS)).slice(0, 3);
  }

  pick(role, i) {
    const seat = this.seats.get(role);
    if (!seat || !seat.offer || seat.picked || this.phase !== 'build') return 'Nothing to pick.';
    const key = seat.offer[i];
    if (!key) return 'Pick one of the three cards.';
    seat.picked = key;
    applyCard(seat.mods, key);
    if (CARDS[key].fx.pearls) this.give(seat, CARDS[key].fx.pearls);
    if (CARDS[key].fx.hp) for (const pl of this.players.values()) if (pl.role === role) { pl.maxHp = PLAYER.hp + seat.mods.hp; pl.hp += CARDS[key].fx.hp; }
    this.recalc();
    this.hooks.emit({ k: 'picked', role, card: key });
    return null;
  }

  vote(role, i) {
    const seat = this.seats.get(role);
    if (!seat || !this.boonOffer || this.phase !== 'build' || !Number.isInteger(i) || i < 0 || i >= this.boonOffer.length) return 'Nothing to vote on.';
    seat.vote = i;
    return null;
  }

  voteCounts() {
    if (!this.boonOffer) return null;
    const c = this.boonOffer.map(() => 0);
    for (const s of this.seats.values()) if (s.vote >= 0) c[s.vote]++;
    return c;
  }

  _finishDraft() {
    for (const seat of this.seats.values()) {
      if (seat.offer && !seat.picked && seat.offer.length) this.pick(seat.role, Math.floor(random() * seat.offer.length));
      seat.offer = null;
    }
    if (this.boonOffer) {
      const c = this.voteCounts();
      const top = Math.max(...c);
      const leaders = this.boonOffer.filter((_, i) => c[i] === top);
      const key = leaders[Math.floor(random() * leaders.length)];
      applyBoon(this.team, key);
      const b = BOONS[key].fx;
      if (b.heartMax) this.heartMax += b.heartMax;
      if (b.heal) this.healHeart(b.heal);
      if (b.pearls) this.giveAll(b.pearls);
      this.boonOffer = null;
      this.recalc();
      this.hooks.emit({ k: 'boon', key, votes: c });
    }
  }

  setReady(role, on) {
    const seat = this.seats.get(role);
    if (seat && this.phase === 'build') seat.ready = !!on;
  }

  // ---------------------------------------------------------------- waves
  startWave() {
    this._finishDraft();
    this.wave++;
    this.phase = 'wave';
    this.queue = this.nextSched;
    this.nextSched = null;
    this.waveT = 0;
    this.leaked = 0;
    this.shieldLeft = this.team.shield;
    for (const s of this.seats.values()) s.ready = false;
    let changed = false;
    for (const t of this.towers.values()) if (t.fresh) { t.fresh = false; changed = true; }
    if (changed) this.hooks.towersChanged();
    this.hooks.emit({ k: 'wave_start', wave: this.wave, final: this.wave === FINAL_WAVE, types: waveTypes(this.queue) });
  }

  waveClear() {
    const w = this.wave;
    this.hooks.emit({ k: 'wave_clear', wave: w, leaked: this.leaked });
    if (w >= FINAL_WAVE) return this.finish(true);
    this.phase = 'build';
    this.timer = BUILD_TIME;
    this.walls = [];
    this.charges = [];
    this.rallyT = 0;
    const bonus = WAVE_BONUS.base + WAVE_BONUS.perWave * w;
    let income = 0;
    let heal = this.team.regen;
    for (const t of this.towers.values()) {
      if (t.key === 'oyster') income += t.stats.income;
      if (t.key === 'kelp') heal += t.stats.heartHeal;
      t.hp = t.maxHp; t.broken = false; t.disabled = 0;
    }
    this.giveAll(bonus + income);
    if (heal) this.healHeart(heal);
    this.hooks.towersChanged();
    this.hooks.emit({ k: 'payout', bonus, income, heal: Math.round(heal) });
    this.nextSched = composeWave(w + 1, this.map.paths.length);
    this.dealDraft();
  }

  finish(win) {
    if (this.phase === 'over') return;
    this.phase = 'over';
    this.hooks.over({
      win, wave: this.wave, heart: Math.max(0, Math.round(this.heart)), heartMax: this.heartMax, time: this.time,
      seats: [...this.seats.values()].map((s) => ({ role: s.role, dmg: Math.round(s.dmg), kills: s.kills, earned: s.earned, built: s.built, abilities: s.abilities, cards: s.mods.cards })),
      players: [...this.players.values()].map((p) => ({ slot: p.slot, role: p.role, kills: p.kills, dmg: Math.round(p.dmg), downs: p.downs, shots: p.shots, hits: p.hits })),
    });
  }

  allReady(isAttended) {
    for (const s of this.seats.values()) {
      if (!isAttended(s.role)) continue;
      if (!s.ready) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------- enemies
  spawn(type, pathIdx, d = 0) {
    const def = ENEMIES[type];
    const path = this.map.paths[pathIdx] || this.map.paths[0];
    const hp = def.hp * hpScale(this.wave, this.seatCount, this.hpMult);
    const e = {
      id: this.nextId++, type, def, path, pi: pathIdx, d, hp, maxHp: hp, x: 0, y: 0,
      slow: 0, frozen: 0, stun: 0, ccImmune: 0, knockImmune: 0, heal: 0, mark: 0, markT: 0, actCd: 1 + random() * 1.5, summonCd: def.summon ? def.summon.cd : 0, blocked: false,
    };
    const p = pathPos(path, d);
    e.x = p.x; e.y = p.y;
    this.enemies.push(e);
    return e;
  }

  /** Deal damage from a tower (or ability, src.role) to an enemy. */
  hit(e, dmg, role, pierceArmor = false, shooter = null) {
    if (e.hp <= 0) return;
    let mult = 1;
    if (e.markT > 0) mult += e.mark;
    if (role === ROLE.STINGER && (e.slow > 0 || e.frozen > 0)) mult += STINGER_SLOW_BONUS;
    dmg *= mult;
    if (e.def.armor && !pierceArmor) dmg = Math.max(dmg * 0.25, dmg - e.def.armor);
    const dealt = Math.min(dmg, e.hp);
    e.hp -= dmg;
    const seat = this.seats.get(role);
    if (seat) seat.dmg += dealt;
    if (shooter) shooter.dmg += dealt;
    if (e.hp <= 0) {
      if (shooter) shooter.kills++;
      this.kill(e, seat);
    }
  }

  kill(e, seat) {
    e.hp = 0;
    const bounty = e.summoned ? 0 : (e.def.bounty + (e.markT > 0 ? 1 : 0)) * BOUNTY_SHARE;
    if (bounty) for (const s of this.seats.values()) this.give(s, bounty * (1 + s.mods.bounty));
    if (seat) seat.kills++;
    this.stats.kills++;
    this.fx.push(['x', e.id, e.type, r2(e.x), r2(e.y), r2(bounty)]);
    if (e.def.splits) {
      for (let i = 0; i < e.def.splits; i++) {
        const c = this.spawn(ENEMY.jellyling, e.pi, Math.max(0, e.d + (i ? 0.25 : -0.25)));
        c.hp = c.maxHp = ENEMIES[ENEMY.jellyling].hp * hpScale(this.wave, this.seatCount, this.hpMult);
      }
    }
    if (e.def.key === 'leviathan' || e.def.key === 'shark' || e.def.key === 'kraken') this.hooks.emit({ k: 'boss_down', type: e.type });
  }

  leak(e) {
    e.hp = 0;
    let dmg = e.def.leak;
    const blocked = Math.min(this.shieldLeft, dmg);
    this.shieldLeft -= blocked;
    dmg -= blocked;
    this.heart -= dmg;
    this.leaked += dmg;
    this.stats.leaks++;
    this.fx.push(['l', e.type, Math.round(dmg), blocked]);
    if (this.heart <= 0) {
      this.heart = 0;
      this.finish(false);
    }
  }

  // ---------------------------------------------------------------- tick
  tick(dt, isAttended) {
    if (this.phase === 'over') return;
    this.time += dt;
    this._players(dt);
    if (this.phase === 'build') {
      this.timer -= dt;
      if (this.timer <= 0 || this.allReady(isAttended)) this.startWave();
      return;
    }
    // ---- wave
    this.waveT += dt;
    while (this.queue.length && this.queue[0].t <= this.waveT) {
      const s = this.queue.shift();
      this.spawn(s.type, s.path);
      if (ENEMIES[s.type].boss) this.hooks.emit({ k: 'boss', type: s.type });
    }
    for (const s of this.seats.values()) if (s.cd > 0) s.cd = Math.max(0, s.cd - dt);
    if (this.rallyT > 0) this.rallyT -= dt;

    const stalling = this.waveT > STALL_TIME; // nobody can hold a wave forever
    for (const e of this.enemies) {
      e.slow = 0;
      e.heal = 0;
      if (e.markT > 0) e.markT -= dt;
      if (e.frozen > 0) e.frozen -= dt;
      if (e.knockImmune > 0) e.knockImmune -= dt;
      if (e.ccImmune > 0) e.ccImmune -= dt;
      if (e.stun > 0) { e.stun -= dt; if (e.stun <= 0) e.ccImmune = 1.2; }
      if (stalling) { e.frozen = 0; e.stun = 0; e.ccImmune = 1; e.knockImmune = 1; }
    }
    this._towers(dt);
    this._charges(dt);
    this._enemyActions(dt);
    this._move(dt);
    this.enemies = this.enemies.filter((e) => e.hp > 0);
    this.stats.peakEnemies = Math.max(this.stats.peakEnemies, this.enemies.length);
    if (this.phase === 'wave' && !this.queue.length && !this.enemies.length) this.waveClear();
  }

  _inRange(t, range) {
    const cx = t.x + 0.5, cy = t.y + 0.5;
    const out = [];
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const r = range + e.def.size * 0.5;
      if (dist2(e.x, e.y, cx, cy) <= r * r) out.push(e);
    }
    return out;
  }

  _pickTarget(list, mode) {
    let best = null;
    for (const e of list) {
      if (!best) { best = e; continue; }
      if (mode === 'strong' ? e.hp > best.hp : (e.path.len - e.d) < (best.path.len - best.d)) best = e;
    }
    return best;
  }

  _towers(dt) {
    const rate = this.rallyT > 0 ? 1 + RALLY.rate : 1;
    let hpChanged = false;
    for (const t of this.towers.values()) {
      if (t.disabled > 0) { t.disabled -= dt; if (t.disabled <= 0) hpChanged = true; continue; }
      if (t.broken) continue;
      const s = t.stats;
      const def = TOWERS[t.key];
      const dmgMul = 1 + t.buff;
      if (def.kind === 'support') {
        const rr = s.range ** 2;
        for (const o of this.towers.values()) {
          if (o.hp < o.maxHp && !o.broken && dist2(o.x, o.y, t.x, t.y) <= rr) {
            o.hp = Math.min(o.maxHp, o.hp + s.heal * dt);
            hpChanged = true;
          }
        }
        continue;
      }
      if (def.kind === 'income' || def.kind === 'buff') continue;
      // bubble nets slow continuously
      if (s.slow) for (const e of this._inRange(t, s.range)) if (!e.def.noSlow) e.slow = Math.max(e.slow, e.def.boss ? s.slow * 0.5 : s.slow);
      t.cdLeft -= dt * rate;
      if (t.cdLeft > 0) continue;
      const inRange = this._inRange(t, s.range);
      if (!inRange.length) { t.cdLeft = 0; continue; }
      t.cdLeft += s.cd;
      if (t.cdLeft < 0) t.cdLeft = 0;
      const dmg = s.dmg * dmgMul;
      switch (def.kind) {
        case 'shot': {
          const target = this._pickTarget(inRange, def.target);
          const shots = [target];
          if (s.shots === 2) shots.push(this._pickTarget(inRange.filter((e) => e !== target), def.target) || target);
          for (const e of shots) {
            this.fx.push(['s', t.id, e.id]);
            if (s.mark) { e.mark = Math.max(e.mark, s.mark); e.markT = 3; }
            this.hit(e, dmg, t.role, !!def.pierceArmor);
          }
          if (s.pierce) {
            let behind = null;
            for (const e of this.enemies) if (e !== target && e.hp > 0 && e.path === target.path && e.d < target.d && target.d - e.d < 1.6 && (!behind || e.d > behind.d)) behind = e;
            if (behind) { this.hit(behind, dmg * 0.7, t.role, true); this.fx.push(['s', t.id, behind.id]); }
          }
          break;
        }
        case 'splash': {
          const target = this._pickTarget(inRange, def.target);
          const rr = s.splash ** 2;
          const tx = target.x, ty = target.y;
          for (const e of this.enemies) if (e.hp > 0 && dist2(e.x, e.y, tx, ty) <= rr) this.hit(e, e === target ? dmg : dmg * 0.7, t.role);
          this.fx.push(['c', t.id, r2(tx), r2(ty), r2(s.splash)]);
          break;
        }
        case 'chain': {
          let cur = this._pickTarget(inRange, 'first');
          const hitIds = [];
          let d = dmg;
          const done = new Set();
          for (let i = 0; i < s.chains && cur; i++) {
            done.add(cur);
            hitIds.push(cur.id);
            const cx = cur.x, cy = cur.y;
            this.hit(cur, d, t.role);
            d *= 0.85;
            let next = null, nd = 1.8 * 1.8;
            for (const e of this.enemies) {
              if (e.hp <= 0 || done.has(e)) continue;
              const dd = dist2(e.x, e.y, cx, cy);
              if (dd < nd) { nd = dd; next = e; }
            }
            cur = next;
          }
          this.fx.push(['z', t.id, hitIds]);
          break;
        }
        case 'aura': {
          for (const e of inRange) {
            if (s.stun && !e.def.boss && e.ccImmune <= 0 && e.stun <= 0) e.stun = s.stun;
            this.hit(e, dmg, t.role);
          }
          if (t.key !== 'bubble' || s.dmg > 4) this.fx.push(['a', t.id]);
          break;
        }
        case 'knock': {
          const target = this._pickTarget(inRange, 'first');
          this.fx.push(['k', t.id, target.id]);
          this.hit(target, dmg, t.role);
          if (target.hp > 0 && !target.def.boss && target.knockImmune <= 0) {
            target.d = Math.max(Math.min(target.d, 1), target.d - s.knock);
            target.knockImmune = 2;
          }
          break;
        }
        default:
          break;
      }
    }
    if (hpChanged) this.hooks.towersChanged(true);
  }

  _charges(dt) {
    for (const c of this.charges) {
      c.t -= dt;
      if (c.t > 0) continue;
      const rr = c.r ** 2;
      for (const e of this.enemies) if (e.hp > 0 && dist2(e.x, e.y, c.x, c.y) <= rr) this.hit(e, c.dmg, c.role);
      this.fx.push(['b', r2(c.x), r2(c.y), c.r]);
    }
    this.charges = this.charges.filter((c) => c.t > 0);
  }

  _enemyActions(dt) {
    let towersHit = false;
    const towerList = [...this.towers.values()].filter((t) => !TOWERS[t.key].untargetable);
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const def = e.def;
      if (def.heals) {
        // healers don't stack: each enemy takes the best heal around it (applied in _move)
        const rr = def.heals.range ** 2;
        for (const o of this.enemies) if (o !== e && o.hp > 0 && dist2(o.x, o.y, e.x, e.y) <= rr) o.heal = Math.max(o.heal, def.heals.pct);
      }
      if (e.frozen > 0 || e.stun > 0) continue;
      if (def.summon) {
        e.summonCd -= dt;
        if (e.summonCd <= 0) {
          e.summonCd = def.summon.cd;
          for (let i = 0; i < def.summon.count; i++) this.spawn(def.summon.type, e.pi, Math.max(0, e.d - 0.3 - i * 0.35)).summoned = true;
          this.fx.push(['sm', e.id]);
        }
      }
      if (def.shoots || def.ink) {
        e.actCd -= dt;
        if (e.actCd > 0) continue;
        const a = def.shoots || def.ink;
        const rr = a.range ** 2;
        let best = null, bd = Infinity;
        for (const t of towerList) {
          if (t.broken || (def.ink && t.disabled > 0)) continue;
          const d = dist2(t.x + 0.5, t.y + 0.5, e.x, e.y);
          if (d <= rr && d < bd) { bd = d; best = t; }
        }
        if (!best) { e.actCd = 0.3; continue; }
        e.actCd = a.cd;
        if (def.shoots) {
          best.hp -= a.dmg;
          if (best.hp <= 0) { best.hp = 0; best.broken = true; this.hooks.emit({ k: 'broken', id: best.id }); }
          this.fx.push(['p', e.id, best.id]);
        } else {
          const ir = a.radius ** 2;
          for (const t of towerList) if (dist2(t.x, t.y, best.x, best.y) <= ir) t.disabled = Math.max(t.disabled, a.dur);
          this.fx.push(['i', r2(best.x + 0.5), r2(best.y + 0.5), a.radius]);
        }
        towersHit = true;
      }
    }
    if (towersHit) this.hooks.towersChanged(true);
  }

  _move(dt) {
    const slowAll = 1 - this.team.slow;
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      if (e.heal) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * e.heal * dt);
      e.blocked = false;
      if (e.frozen > 0 || e.stun > 0) continue;
      const step = e.def.speed * (1 - e.slow) * slowAll * (this.waveT > STALL_TIME ? 1.6 : 1) * dt;
      let nd = e.d + step;
      for (const w of this.walls) {
        const stop = w.stops[e.pi];
        if (stop == null || e.d > stop + 0.05) continue;
        const front = stop - e.def.size * 0.4;
        if (nd > front) {
          nd = Math.max(e.d, front);
          e.blocked = true;
          w.hp -= WALL.chew * (e.def.boss ? 6 : 1) * dt;
        }
      }
      e.d = nd;
      if (e.d >= e.path.len) { this.leak(e); if (this.phase === 'over') return; continue; }
      const p = pathPos(e.path, e.d);
      e.x = p.x; e.y = p.y; e.dir = p.dir;
    }
    if (this.walls.length) {
      for (const w of this.walls) {
        w.t -= dt;
        if (w.hp <= 0 || w.t <= 0) this.fx.push(['wb', w.x, w.y]);
      }
      this.walls = this.walls.filter((w) => w.hp > 0 && w.t > 0);
    }
  }

  // ---------------------------------------------------------------- players
  addPlayer(slot, role, bot = false) {
    const old = this.players.get(slot);
    if (old) { old.role = role; return old; }
    const sp = spawnPoint(this.map, slot);
    const seat = this.seats.get(role);
    const p = {
      slot, role, bot, x: sp.x, y: sp.y, yaw: this._faceSpawn(sp), pitch: 0, hp: PLAYER.hp, maxHp: PLAYER.hp + (seat?.mods.hp || 0),
      down: false, respawnT: 0, lastBit: -99, shotAt: -99, lastPosAt: this.time,
      kills: 0, dmg: 0, downs: 0, shots: 0, hits: 0,
    };
    p.hp = p.maxHp;
    this.players.set(slot, p);
    return p;
  }

  removePlayer(slot) {
    this.players.delete(slot);
  }

  /** Spawn facing the way the enemies come from (toward the middle of the map). */
  _faceSpawn(sp) {
    return Math.atan2(this.map.w / 2 - sp.x, this.map.h / 2 - sp.y);
  }

  /** Client-reported position (players own their movement; we only sanity-check it). */
  playerPos(slot, x, y, yaw, pitch) {
    const p = this.players.get(slot);
    if (!p || p.down || ![x, y, yaw, pitch].every(isNum)) return;
    const dt = Math.max(0.05, this.time - p.lastPosAt);
    const maxStep = PLAYER.speed * PLAYER.sprint * dt * 1.6 + 0.6;
    const d = Math.sqrt(dist2(p.x, p.y, x, y));
    if (d > maxStep) { // too far too fast: walk them toward it instead of teleporting
      x = p.x + ((x - p.x) / d) * maxStep;
      y = p.y + ((y - p.y) / d) * maxStep;
    }
    p.x = Math.min(this.map.w - 0.3, Math.max(0.3, x));
    p.y = Math.min(this.map.h - 0.3, Math.max(0.3, y));
    p.yaw = yaw;
    p.pitch = Math.max(-1.5, Math.min(1.5, pitch));
    p.lastPosAt = this.time;
  }

  weaponDamage(p) {
    const seat = this.seats.get(p.role);
    return ROLES[p.role].weapon.dmg * weaponScale(this.wave, this.seatCount) * (1 + (seat?.mods.wdmg || 0));
  }
  weaponCd(p) {
    const seat = this.seats.get(p.role);
    return ROLES[p.role].weapon.cd / (1 + (seat?.mods.wrate || 0));
  }

  /**
   * A shot. The client did the hit test against what it saw (smooth aiming despite lag); we
   * check each claimed hit is plausible (in range, near the aim ray) and apply the damage.
   * hits: enemy ids in the order they were hit (pellets may repeat an id).
   */
  shoot(slot, yaw, pitch, hits) {
    const p = this.players.get(slot);
    if (!p || p.down || this.phase === 'over' || !isNum(yaw) || !isNum(pitch)) return;
    const w = ROLES[p.role].weapon;
    if (this.time - p.shotAt < this.weaponCd(p) * 0.7) return; // a little slack for jitter
    p.shotAt = this.time;
    p.shots++;
    p.yaw = yaw;
    p.pitch = pitch;
    const d = aimDir(yaw, pitch);
    const ids = Array.isArray(hits) ? hits.filter(Number.isInteger).slice(0, w.pellets || (1 + (w.pierce || 0))) : [];
    const dmg = this.weaponDamage(p);
    const byId = new Map(this.enemies.map((e) => [e.id, e]));
    let first = null;
    const knocked = new Set();
    for (const id of ids) {
      const e = byId.get(id);
      if (!e || e.hp <= 0) continue;
      const r = rayPoint(p.x, PLAYER.eye, p.y, d, e.x, enemyCenterH(e.def.size), e.y);
      // generous: the shooter saw the enemy ~100-200 ms ago, and enemies swim up to ~2.5 tiles/s
      if (r.t < -0.5 || r.t > w.range + 1.5 || r.dist > e.def.size * 0.85 + 0.9 + (w.spread || 0) * r.t * 2) continue;
      first ||= e;
      p.hits++;
      if (w.mark) { e.mark = Math.max(e.mark, w.mark); e.markT = 3; }
      this.hit(e, w.pellets ? dmg : first === e ? dmg : dmg * 0.75, p.role, !!w.pierce, p);
      if (w.knock && !e.def.boss && !knocked.has(e) && e.hp > 0 && e.knockImmune <= 0) {
        knocked.add(e);
        e.d = Math.max(Math.min(e.d, 1), e.d - w.knock);
        e.knockImmune = 1;
      }
      if (!w.pellets && !w.pierce) break;
    }
    // zap pistol: lightning jumps from the first enemy hit
    if (w.chain && first) {
      const done = new Set([first]);
      const chainIds = [first.id];
      let cur = first, dd = dmg * 0.6;
      for (let i = 0; i < w.chain; i++) {
        let next = null, nd = 2.2 * 2.2;
        for (const e of this.enemies) {
          if (e.hp <= 0 || done.has(e)) continue;
          const q = dist2(e.x, e.y, cur.x, cur.y);
          if (q < nd) { nd = q; next = e; }
        }
        if (!next) break;
        done.add(next);
        chainIds.push(next.id);
        this.hit(next, dd, p.role, false, p);
        cur = next;
        dd *= 0.7;
      }
      if (chainIds.length > 1) this.fx.push(['pz', slot, chainIds]);
    }
    this.fx.push(['sh', slot, r2(yaw), r2(pitch), first ? first.id : 0]);
  }

  _players(dt) {
    const medics = [];
    for (const p of this.players.values()) if (p.role === ROLE.MEDIC && !p.down) medics.push(p);
    const ar = PLAYER.medicAura.range ** 2;
    for (const p of this.players.values()) {
      if (p.down) {
        p.respawnT -= dt;
        if (p.respawnT <= 0) {
          const sp = spawnPoint(this.map, p.slot + p.downs);
          p.x = sp.x; p.y = sp.y; p.yaw = this._faceSpawn(sp); p.pitch = 0;
          p.down = false;
          p.hp = p.maxHp;
          p.lastPosAt = this.time;
          this.fx.push(['pr', p.slot, r2(p.x), r2(p.y), r2(p.yaw)]);
        }
        continue;
      }
      // enemies that brush past you bite
      if (this.phase === 'wave') {
        let bite = 0;
        for (const e of this.enemies) {
          if (e.hp <= 0 || e.frozen > 0 || e.stun > 0) continue;
          const r = e.def.size * 0.7 + PLAYER.radius + 0.15;
          if (dist2(e.x, e.y, p.x, p.y) < r * r) bite += e.def.bite || 0;
        }
        if (bite) {
          p.hp -= bite * dt;
          p.lastBit = this.time;
          if (p.hp <= 0) {
            p.hp = 0;
            p.down = true;
            p.downs++;
            p.respawnT = PLAYER.respawn;
            this.fx.push(['pd', p.slot]);
            continue;
          }
        }
      }
      let heal = 0;
      if (this.time - p.lastBit > PLAYER.regenDelay) heal += PLAYER.regen;
      for (const m of medics) if (m !== p && dist2(m.x, m.y, p.x, p.y) <= ar) { heal += PLAYER.medicAura.hps; break; }
      if (heal && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + heal * dt);
    }
  }

  /** Server-side shooting for bot bodies: nearest enemy in range, hits BOT_ACCURACY of the time. */
  botShoot(p) {
    const w = ROLES[p.role].weapon;
    if (p.down || this.phase !== 'wave' || this.time - p.shotAt < this.weaponCd(p)) return;
    let best = null, bd = (w.range * 0.8) ** 2;
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const q = dist2(e.x, e.y, p.x, p.y);
      if (q < bd) { bd = q; best = e; }
    }
    if (!best) return;
    const dx = best.x - p.x, dy = best.y - p.y;
    const yaw = Math.atan2(dx, dy);
    const pitch = Math.atan2(enemyCenterH(best.def.size) - PLAYER.eye, Math.sqrt(bd));
    const ids = [];
    const n = w.pellets || 1;
    for (let i = 0; i < n; i++) if (random() < BOT_ACCURACY) ids.push(best.id);
    this.shoot(p.slot, yaw, pitch, ids);
  }

  // ---------------------------------------------------------------- wire
  stateMsg() {
    const fx = this.fx;
    this.fx = [];
    return {
      t: 'state', phase: this.phase, wave: this.wave, timer: r2(Math.max(0, this.timer)),
      heart: Math.ceil(this.heart), heartMax: this.heartMax, shield: this.shieldLeft, rally: r2(Math.max(0, this.rallyT)),
      left: this.queue.length + this.enemies.length,
      next: this.phase === 'build' && this.nextSched ? waveTypes(this.nextSched) : undefined,
      boons: this.boonOffer || undefined, votes: this.voteCounts() || undefined,
      seats: [...this.seats.values()].map((s) => ({
        role: s.role, pearls: Math.floor(s.pearls), cd: r2(s.cd), cdMax: r2(this.abilityCd(s)), ready: s.ready,
        picked: s.picked, drafting: !!(s.offer && !s.picked), vote: s.vote,
      })),
      enemies: this.enemies.map((e) => [e.id, e.type, r2(e.x), r2(e.y), Math.max(1, Math.round((e.hp / e.maxHp) * 100)),
        (e.slow > 0 ? F_SLOW : 0) | (e.frozen > 0 || e.stun > 0 ? F_FROZEN : 0) | (e.markT > 0 ? F_MARK : 0) | (e.blocked ? F_BLOCKED : 0)]),
      walls: this.walls.map((w) => [w.id, w.x, w.y, Math.round((w.hp / w.maxHp) * 100)]),
      charges: this.charges.map((c) => [r2(c.x), r2(c.y), r2(c.t), c.r]),
      players: [...this.players.values()].map((p) => [p.slot, r2(p.x), r2(p.y), r2(p.yaw), r2(p.pitch), Math.ceil(p.hp), p.maxHp, p.down ? r2(p.respawnT) : 0]),
      fx,
    };
  }

  towersMsg() {
    return {
      t: 'towers',
      towers: [...this.towers.values()].map((t) => ({
        id: t.id, key: t.key, role: t.role, x: t.x, y: t.y, level: t.level, hp: Math.ceil(t.hp), maxHp: Math.round(t.maxHp),
        broken: t.broken, disabled: t.disabled > 0, spent: t.spent, fresh: t.fresh, buff: r2(t.buff),
      })),
      team: this.team,
      mods: Object.fromEntries([...this.seats.values()].map((s) => [s.role, s.mods])),
    };
  }

  draftMsg(role) {
    const s = this.seats.get(role);
    if (!s || !s.offer) return null;
    return { t: 'draft', role, wave: this.wave, cards: s.offer, picked: s.picked };
  }
}

/** Distance along `path` at which it enters tile (tx,ty), or null if it doesn't cross it. */
function tileStop(path, tx, ty) {
  const cx = tx + 0.5, cy = ty + 0.5;
  const { pts, seg } = path;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const onX = a.y === b.y && a.y === cy && cx >= Math.min(a.x, b.x) && cx <= Math.max(a.x, b.x);
    const onY = a.x === b.x && a.x === cx && cy >= Math.min(a.y, b.y) && cy <= Math.max(a.y, b.y);
    if (onX || onY) return Math.max(0, seg[i - 1] + Math.abs(cx - a.x) + Math.abs(cy - a.y) - 0.5);
  }
  return null;
}
