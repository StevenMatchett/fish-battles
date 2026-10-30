// Dev-only minimal fake co-op server (?mock=1). Speaks the real protocol (binary snapshots
// via encodeSnapshot) so the client paths are exercised. Rough sim — for visuals only.
// Console helpers: __mock.shop(), __mock.gameover(), __mock.boss(), __mock.cat(), __mock.down()
import {
  TANK, CLASSES, ENEMIES, ENEMY, ITEMS, ITEM_SLOTS, SHOP, GRIME, COUNTDOWN, BOT_NAMES, CAT, SNAPSHOT_RATE, PROJ, CASTLE,
} from '@shared/constants.js';
import { encodeSnapshot, decodeSnapshot, FISH_FACING_LEFT, FISH_ATTACKING, FISH_HURT, FISH_DOWNED, FISH_CLEANING, EN_FACING_LEFT, EN_HURT, EN_CHARGING, EN_STUNNED } from '@shared/protocol.js';
import { emit, state } from './state.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class MockConnection {
  constructor() {
    this.open = false;
    this.players = [];
    this.phase = 'lobby';
    this.wave = 0;
    this.credits = SHOP.startingCredits;
    this.wq = 100;
    this.enemies = [];
    this.grime = [];
    this.proj = [];
    this.items = [];
    this.nextId = 1;
    this.time = 0;
    this.votes = {};
    state.mock = true;
    window.__mock = this;
  }

  connect() {
    if (this.open) return;
    this.open = true;
    setTimeout(() => emit('net:open'), 50);
  }

  isOpen() {
    return this.open;
  }

  out(m) {
    setTimeout(() => emit('net:msg', m), 5);
  }

  lobby() {
    this.out({ t: 'lobby', room: 'MOCK', hostSlot: 0, phase: this.phase, players: this.players.map((p) => ({ slot: p.slot, name: p.name, color: p.color, hat: p.hat, cls: p.cls, connected: true, bot: p.bot })) });
  }

  addPlayer(name, color, hat, cls, bot) {
    const slot = this.players.length;
    const used = new Set(this.players.map((p) => p.color));
    while (used.has(color)) color = (color + 1) % 12;
    const p = { slot, name, color, hat, cls, bot, x: rnd(-10, 10), y: CASTLE.spawnY, ax: 0, ay: 0, hp: CLASSES[cls].hp, maxHp: CLASSES[cls].hp, o2: 100, downed: false, revive: 0, respawn: 0, left: false, flags: 0, abCd: 0, kills: 0, damage: 0, cleaned: 0, revives: 0, downs: 0, atkT: 0 };
    this.players.push(p);
    return p;
  }

  send(msg) {
    const m = msg;
    switch (m.t) {
      case 'join':
        this.me = this.addPlayer(m.name, m.color, m.hat, m.cls ?? 0, false);
        this.out({ t: 'welcome', you: 0, token: 'mock', room: 'MOCK' });
        this.lobby();
        if (new URLSearchParams(location.search).get('auto') === '1') {
          this.send({ t: 'add_bots', count: 3 });
          this.send({ t: 'start' });
        }
        break;
      case 'add_bots':
        for (let i = 0; i < m.count && this.players.length < 12; i++) this.addPlayer(BOT_NAMES[this.players.length % BOT_NAMES.length], this.players.length * 3, ['tophat', 'party', 'pirate', 'propeller'][i % 4], (this.players.length + 1) % 5, true);
        this.lobby();
        break;
      case 'remove_bot':
        this.players = this.players.filter((p) => p.slot !== m.slot);
        this.lobby();
        break;
      case 'set_class':
        this.me.cls = m.cls;
        this.lobby();
        break;
      case 'set_look':
        if (m.color != null) this.me.color = m.color;
        if (m.hat != null) this.me.hat = m.hat;
        this.lobby();
        break;
      case 'start':
        this.startGame();
        break;
      case 'restart':
        this.phase = 'lobby';
        clearInterval(this.timer);
        this.lobby();
        break;
      case 'input':
        this.me.ax = m.ax;
        this.me.ay = m.ay;
        if (m.dash) this.me.dash = 0.25;
        break;
      case 'ability': {
        const p = this.me;
        const ab = CLASSES[p.cls].ability;
        p.o2 -= ab.o2;
        let tx = m.x, ty = m.y;
        if (ab.key === 'lance') {
          const d = Math.hypot(m.x - p.x, m.y - p.y) || 1;
          tx = p.x + ((m.x - p.x) / d) * ab.distance;
          ty = clamp(p.y + ((m.y - p.y) / d) * ab.distance, 1, TANK.H - 1);
          p.x = clamp(tx, -TANK.W / 2, TANK.W / 2);
          p.y = ty;
        }
        if (ab.key === 'barrage') for (let i = -2; i <= 2; i++) this.shoot(p.x, p.y, Math.atan2(m.y - p.y, m.x - p.x) + i * 0.15, PROJ.BIG_BUBBLE, 1);
        if (ab.radius) for (const e of this.enemies) if (Math.hypot(e.x - p.x, e.y - p.y) < ab.radius) this.hurt(e, ab.damage || 10, p);
        if (ab.key === 'scrub') this.grime = this.grime.filter((g) => Math.hypot(g.x - p.x, g.y - p.y) > ab.radius);
        p.puffT = ab.duration || 0.5;
        this.out({ t: 'event', kind: 'ability', slot: 0, ability: ab.key, x: p.x, y: p.y, tx, ty });
        break;
      }
      case 'vote':
        this.votes[0] = m.option;
        this.sendVotes();
        break;
      case 'emote':
        this.out({ t: 'emote', slot: 0, id: m.id });
        break;
      default:
        break;
    }
    return true;
  }

  startGame() {
    this.phase = 'countdown';
    this.wave = 0;
    this.wq = 100;
    this.credits = SHOP.startingCredits;
    this.items = [];
    this.enemies = [];
    this.grime = [];
    this.lobby();
    this.out({ t: 'items', items: [] });
    for (let i = COUNTDOWN; i >= 1; i--) setTimeout(() => this.out({ t: 'countdown', seconds: i }), (COUNTDOWN - i) * 1000);
    setTimeout(() => this.startWave(), COUNTDOWN * 1000);
    clearInterval(this.timer);
    this.last = performance.now();
    this.timer = setInterval(() => this.tick(), 1000 / SNAPSHOT_RATE);
    this.stateAcc = 0;
  }

  startWave() {
    this.wave++;
    this.phase = 'wave';
    const types = [ENEMY.PIRANHA, ENEMY.ALGAE];
    if (this.wave >= 2) types.push(ENEMY.CRAB);
    if (this.wave >= 3) types.push(ENEMY.JELLY, ENEMY.ANGLER);
    if (this.wave >= 4) types.push(ENEMY.GULPER);
    const newE = this.wave === 1 ? [0, 1] : this.wave === 2 ? [2] : this.wave === 3 ? [3, 4] : this.wave === 4 ? [5] : [];
    const boss = this.wave % 5 === 0 ? (this.wave / 5) % 2 ? ENEMY.SHARK_BOSS : ENEMY.OCTOPUS_BOSS : undefined;
    this.toSpawn = [];
    for (let i = 0; i < 6 + this.wave * 3; i++) this.toSpawn.push(types[Math.floor(Math.random() * types.length)]);
    if (boss != null) {
      this.spawnEnemy(boss);
      setTimeout(() => this.out({ t: 'event', kind: 'boss', type: boss }), 500);
    }
    this.out({ t: 'wave_start', wave: this.wave, boss, newEnemies: boss != null ? [...newE, boss] : newE });
    this.lobby();
  }

  spawnEnemy(type) {
    const left = Math.random() < 0.5;
    const def = ENEMIES[type];
    this.enemies.push({ id: this.nextId++, type, x: left ? -TANK.W / 2 - 2 : TANK.W / 2 + 2, y: def.movement === 'floor' ? def.radius : rnd(8, 40), hp: def.hp, def, flags: 0, cd: 0, charge: 0 });
  }

  shoot(x, y, a, kind, owner) {
    const sp = 28;
    this.proj.push({ id: this.nextId++, kind, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, owner });
  }

  hurt(e, dmg, p) {
    e.hp -= dmg;
    e.flags |= EN_HURT;
    if (p) p.damage += dmg;
    if (e.hp <= 0 && p) p.kills++;
  }

  sendVotes() {
    this.out({ t: 'votes', timeLeft: Math.max(0, this.shopEnd - this.time), votes: { ...this.votes } });
  }

  shop(round = 1) {
    this.phase = 'intermission';
    this.enemies = [];
    this.toSpawn = [];
    this.round = round;
    const keys = Object.keys(ITEMS).sort(() => Math.random() - 0.5).slice(0, SHOP.offers);
    this.options = keys.map((k) => {
      const have = this.items.find((i) => i.key === k);
      const level = have ? have.level + 1 : 1;
      const cost = Math.round(ITEMS[k].cost * (1 + 0.75 * (level - 1)));
      return { kind: 'item', key: k, level, cost, affordable: cost <= this.credits };
    });
    this.options.push({ kind: 'save' });
    this.votes = {};
    const t = round > 1 ? SHOP.secondRoundTime : SHOP.roundTime;
    this.shopEnd = this.time + t;
    this.out({ t: 'shop', round, timeLeft: t, credits: this.credits, options: this.options });
    this.lobby();
    // bots vote over time
    this.players.filter((p) => p.bot).forEach((p, i) => setTimeout(() => {
      const ok = this.options.map((o, k) => (o.kind === 'save' || o.affordable ? k : -1)).filter((k) => k >= 0);
      this.votes[p.slot] = ok[Math.floor(Math.random() * ok.length)];
      this.sendVotes();
    }, 1500 + i * 1200));
  }

  resolveShop() {
    const tally = this.options.map(() => 0);
    for (const v of Object.values(this.votes)) tally[v]++;
    let best = tally.length - 1;
    for (let i = 0; i < tally.length; i++) if (tally[i] > tally[best]) best = i;
    const opt = this.options[best];
    this.shopEnd = Infinity;
    if (opt.kind === 'item' && opt.affordable) {
      this.credits -= opt.cost;
      const have = this.items.find((i) => i.key === opt.key);
      if (have) have.level++;
      else this.items.push({ id: this.nextId++, key: opt.key, level: 1, x: ITEM_SLOTS[this.items.length] });
      this.out({ t: 'shop_result', option: best, key: opt.key, level: opt.level, cost: opt.cost, credits: this.credits, tally });
      this.out({ t: 'items', items: this.items.map((i) => ({ ...i })) });
    } else this.out({ t: 'shop_result', option: best, credits: this.credits, tally });
    setTimeout(() => this.startWave(), SHOP.postVoteDelay * 1000 + 1500);
  }

  boss() {
    this.spawnEnemy(ENEMY.SHARK_BOSS);
    this.out({ t: 'event', kind: 'boss', type: ENEMY.SHARK_BOSS });
  }

  cat() {
    const x = this.me.x;
    this.out({ t: 'event', kind: 'cat', x, width: CAT.width, warn: CAT.warnTime });
    setTimeout(() => this.out({ t: 'event', kind: 'cat_strike', x, width: CAT.width }), CAT.warnTime * 1000);
  }

  down(slot = 1) {
    const p = this.players[slot];
    if (p) {
      p.hp = 0;
      p.downed = true;
      p.respawn = 10;
      p.downs++;
      this.out({ t: 'feed', kind: 'downed', slot });
    }
  }

  gameover() {
    clearInterval(this.timer);
    this.phase = 'gameover';
    this.lobby();
    const stats = this.players.map((p) => ({ slot: p.slot, name: p.name, color: p.color, cls: p.cls, bot: p.bot, kills: p.kills, damage: Math.round(p.damage), cleaned: Math.round(p.cleaned), revives: p.revives, downs: p.downs }));
    this.out({
      t: 'gameover', wave: this.wave, reason: this.wq <= 0 ? 'water' : 'wipe', stats,
      awards: [
        { title: 'Top Chomper', emoji: '🦷', slot: 0, value: '12 kills' },
        { title: 'Mr. Clean', emoji: '🧽', slot: 1, value: '340 grime' },
        { title: 'Guardian Angel', emoji: '😇', slot: 2, value: '3 revives' },
        { title: 'Damage Sponge', emoji: '🧽', slot: 3 % this.players.length, value: '420 dmg taken' },
      ],
      highscores: [{ wave: 12, team: ['Alice', 'Bob', 'Cara'], date: new Date().toISOString() }, { wave: this.wave, team: this.players.map((p) => p.name), date: new Date().toISOString() }, { wave: 3, team: ['Solo Sam'], date: new Date().toISOString() }],
      rank: 2,
    });
  }

  tick() {
    const now = performance.now();
    const dt = Math.min(0.2, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    if (this.phase === 'gameover' || this.phase === 'lobby') return;
    // spawn
    if (this.phase === 'wave' && this.toSpawn.length && Math.random() < dt * 1.2) this.spawnEnemy(this.toSpawn.pop());
    if (this.phase === 'wave' && !this.toSpawn.length && !this.enemies.length) {
      const bonus = 20 + this.wave * 6;
      this.credits += bonus;
      this.wq = Math.min(100, this.wq + 15);
      this.out({ t: 'wave_clear', wave: this.wave, bonus, interest: 0 });
      this.shop(1);
    }
    if (this.phase === 'intermission' && this.time > this.shopEnd) this.resolveShop();
    if (this.phase === 'wave' && Math.random() < dt / 4 && this.grime.length < GRIME.maxPatches) this.grime.push({ id: this.nextId++, amount: GRIME.startAmount, x: rnd(-60, 60), y: Math.random() < 0.6 ? 0 : rnd(5, 40) });
    for (const g of this.grime) g.amount = Math.min(100, g.amount + GRIME.growth * dt);
    // players
    for (const p of this.players) {
      p.flags = p.left ? FISH_FACING_LEFT : 0;
      const def = CLASSES[p.cls];
      if (p.downed) {
        p.flags |= FISH_DOWNED;
        p.y = Math.max(1, p.y - dt * 1.5);
        p.respawn -= dt;
        const helper = this.players.find((q) => q !== p && !q.downed && Math.hypot(q.x - p.x, q.y - p.y) < 3.5);
        if (helper) p.revive += dt / 3;
        if (p.revive >= 1 || p.respawn <= 0) {
          p.downed = false;
          p.hp = p.maxHp * 0.5;
          p.revive = 0;
          if (p.respawn <= 0) {
            p.x = 0;
            p.y = CASTLE.spawnY;
            this.out({ t: 'feed', kind: 'respawned', slot: p.slot });
          } else {
            helper.revives++;
            this.out({ t: 'feed', kind: 'revived', slot: p.slot, by: helper.slot });
          }
        }
        continue;
      }
      if (p.bot) {
        const tgt = this.nearest(this.enemies, p) || this.nearest(this.grime, p) || { x: Math.sin(this.time * 0.3 + p.slot) * 30, y: 20 };
        const dx = tgt.x - p.x, dy = tgt.y - p.y, d = Math.hypot(dx, dy) || 1;
        p.ax = d > 2 ? dx / d : 0;
        p.ay = d > 2 ? dy / d : 0;
        if (p.o2 < 30) p.ay = 1;
      }
      const sp = def.speed * (p.dash > 0 ? 2.2 : 1);
      p.dash = Math.max(0, (p.dash || 0) - dt);
      p.x = clamp(p.x + p.ax * sp * dt, -TANK.W / 2 + 1, TANK.W / 2 - 1);
      p.y = clamp(p.y + p.ay * sp * dt, 1, TANK.H - 0.5);
      if (Math.abs(p.ax) > 0.05) p.left = p.ax < 0;
      p.o2 = clamp(p.o2 - dt * 1.2 + (p.y > TANK.H - 4 ? 25 * dt : 0), 0, 100);
      if (this.phase === 'intermission') p.o2 = 100;
      if (p.puffT > 0) {
        p.puffT -= dt;
        p.flags |= 128;
      }
      // attack
      p.atkT -= dt;
      const e = this.nearest(this.enemies, p);
      if (e && Math.hypot(e.x - p.x, e.y - p.y) < def.attack.range + e.def.radius + def.radius && p.atkT <= 0) {
        p.atkT = def.attack.cooldown;
        p.flags |= FISH_ATTACKING;
        if (def.attack.ranged) this.shoot(p.x, p.y, Math.atan2(e.y - p.y, e.x - p.x), PROJ.BUBBLE, p);
        else this.hurt(e, def.attack.damage, p);
      }
      // clean
      for (const g of this.grime) {
        if (Math.hypot(g.x - p.x, g.y - p.y) < 3 && !(e && Math.hypot(e.x - p.x, e.y - p.y) < 8)) {
          g.amount -= def.clean * dt;
          p.cleaned += def.clean * dt;
          p.flags |= FISH_CLEANING;
        }
      }
    }
    this.grime = this.grime.filter((g) => g.amount > 0);
    // enemies
    for (const e of this.enemies) {
      e.flags &= ~EN_HURT;
      const tgt = this.nearest(this.players.filter((p) => !p.downed), e);
      if (tgt) {
        const dx = tgt.x - e.x, dy = tgt.y - e.y, d = Math.hypot(dx, dy) || 1;
        const sp = e.def.speed * (e.def.movement === 'drift' ? 0.6 : 1) * (e.charge > 0 ? 3 : 1);
        if (d > e.def.radius + 1) {
          e.x += (dx / d) * sp * dt;
          if (e.def.movement !== 'floor') e.y += (dy / d) * sp * dt;
        }
        e.flags = dx < 0 ? EN_FACING_LEFT : 0;
        e.cd -= dt;
        if (d < e.def.radius + 2 && e.cd <= 0) {
          e.cd = e.def.cooldown;
          tgt.hp -= e.def.damage * 0.5;
          tgt.flags |= FISH_HURT;
          if (tgt.hp <= 0 && !tgt.downed) {
            tgt.downed = true;
            tgt.respawn = 10;
            tgt.downs++;
            this.out({ t: 'feed', kind: 'downed', slot: tgt.slot });
          }
        }
      }
      if (e.def.boss) {
        e.charge -= dt;
        if (e.charge < -5) e.charge = 1.5;
        if (e.charge > 0) e.flags |= EN_CHARGING;
      }
      if (e.stun > 0) {
        e.stun -= dt;
        e.flags |= EN_STUNNED;
      }
    }
    // projectiles
    for (const pr of this.proj) {
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.life -= dt;
      for (const e of this.enemies) {
        if (pr.life > 0 && Math.hypot(e.x - pr.x, e.y - pr.y) < e.def.radius + 0.5) {
          this.hurt(e, 8, pr.owner);
          pr.life = 0;
        }
      }
    }
    this.proj = this.proj.filter((p) => p.life > 0);
    const dead = this.enemies.filter((e) => e.hp <= 0);
    for (const e of dead) {
      this.credits += e.def.credits;
      if (e.def.grimeOnDeath) this.grime.push({ id: this.nextId++, amount: e.def.grimeOnDeath, x: e.x, y: e.y });
    }
    this.enemies = this.enemies.filter((e) => e.hp > 0);
    this.wq = clamp(this.wq - this.grime.reduce((a, g) => a + g.amount, 0) * 0.0012 * dt - this.enemies.length * 0.02 * dt, 0, 100);
    if (this.wq <= 0) return this.gameover();
    // snapshot
    const fish = this.players.map((p) => ({ slot: p.slot, cls: p.cls, x: p.x, y: p.y, hpPct: (p.hp / p.maxHp) * 100, o2Pct: p.o2, flags: p.flags, revivePct: p.revive * 100 }));
    const enemies = this.enemies.map((e) => ({ id: e.id, type: e.type, x: e.x, y: e.y, hpPct: (e.hp / e.def.hp) * 100, flags: e.flags }));
    const buf = encodeSnapshot(this.time, fish, enemies, this.proj, this.grime, []);
    emit('net:snapshot', decodeSnapshot(buf));
    this.stateAcc += dt;
    if (this.stateAcc > 0.5) {
      this.stateAcc = 0;
      const boss = this.enemies.find((e) => e.def.boss);
      this.out({
        t: 'state', phase: this.phase, wave: this.wave, waterQuality: this.wq, credits: this.credits, enemiesLeft: this.enemies.length + (this.toSpawn?.length || 0),
        bossHp: boss ? boss.hp / boss.def.hp : undefined,
        players: this.players.map((p) => ({ slot: p.slot, downed: p.downed, respawnIn: p.respawn, hp: p.hp, maxHp: p.maxHp, o2: p.o2, abilityCd: 0, dashCd: 0, kills: p.kills, damage: p.damage, cleaned: p.cleaned, revives: p.revives })),
        buffs: { damageMult: 1, hpMult: 1, creditMult: 1 },
      });
    }
  }

  nearest(list, p) {
    let best = null, bd = Infinity;
    for (const e of list) {
      const d = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }
}
