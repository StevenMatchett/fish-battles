// Dev-only fake server (?mock=1). Speaks the same protocol as the real server, including
// binary snapshots (encoded with encodeSnapshot and decoded through the normal path).
// Extra params: &auto=1 skip join+lobby, &len=SECONDS round length override.
import {
  TANK, ZONES, UNITS, FISH_TYPE, FOOD, FOOD_KIND, LEADER, NEUTRAL, COUNTDOWN, CAT, EVENT,
  MAX_ARMY, CAPTURE_RATE, LEADER_CAPTURE_WEIGHT, RESPAWN_TIME, SHARK, FRENZY_TIME, EVERY_FISH_FOR_ITSELF,
  SNAPSHOT_RATE, SCORES_RATE,
} from '@shared/constants.js';
import { encodeSnapshot, decodeSnapshot, FLAG_FACING_LEFT, FLAG_HURT, FLAG_ATTACKING, FLAG_DASHING, FLAG_INVULNERABLE } from '@shared/protocol.js';
import { emit, state } from './state.js';

const BOT_NAMES = ['Bubbles', 'Captain Flake', 'Gill Bates', 'Wanda', 'Sir Swims', 'Finn', 'Splashy', 'Nemo-ish', 'Blub', 'Guppy McGupface', 'Sushi', 'Cod Almighty', 'Fishy McFishface'];
const BOT_HATS = ['tophat', 'party', 'pirate', 'propeller', 'crown', 'none'];
const DIFF = {
  easy: { speed: 0.55, buy: 0.35, zone: 0.35, army: [0, 2] },
  normal: { speed: 0.8, buy: 0.7, zone: 0.55, army: [2, 5] },
  hard: { speed: 1, buy: 1, zone: 0.75, army: [4, 8] },
};
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class MockConnection {
  constructor() {
    this.params = new URLSearchParams(location.search);
    this.open = false;
    this.players = [];
    this.state = 'lobby';
    this.roundLength = 300;
    this.nextId = 1;
    this.fish = [];
    this.food = [];
    this.zones = ZONES.map(() => ({ owner: NEUTRAL, capturer: NEUTRAL, progress: 0, contested: false }));
    this.time = 0;
    this.timer = null;
    this.alliances = [];
    this.nextAllianceId = 1;
    state.mock = true;
  }

  connect() {
    if (this.open) return;
    this.open = true;
    setTimeout(() => {
      emit('net:open');
      if (this.params.get('auto') === '1' && !this.joined) {
        // pretend the user joined + host started
        this.send({ t: 'join', name: 'You', color: 0, hat: 'crown' });
        setTimeout(() => this.send({ t: 'start', roundLength: 180 }), 300);
      }
    }, 50);
  }

  isOpen() {
    return this.open;
  }

  /** players by slot is a sparse array (bots can be removed) */
  list() {
    return this.players.filter(Boolean);
  }

  freshStats(p) {
    Object.assign(p, { food: 0, score: 0, kills: 0, deaths: 0, foodEaten: 0, unitKills: 0, mode: 'follow', target: null, input: { ax: 0, ay: 0, dash: false }, respawnT: 0, dashCd: 0, betrayCooldown: 0, allianceId: null, betrayals: 0, leader: null });
    return p;
  }

  addBot(difficulty) {
    let slot = 0;
    while (this.players[slot]) slot++;
    if (slot >= 12) return null;
    const used = new Set(this.list().map((p) => p.color));
    let color = (this.players[0] ? this.players[0].color : 0) + 1 + slot * 5;
    color %= 12;
    while (used.has(color)) color = (color + 1) % 12;
    const names = new Set(this.list().map((p) => p.name));
    const name = BOT_NAMES.find((n) => !names.has(n)) || 'Bot ' + slot;
    const p = this.freshStats({ slot, name, color, hat: BOT_HATS[Math.floor(Math.random() * BOT_HATS.length)], bot: true, difficulty: DIFF[difficulty] ? difficulty : 'normal' });
    this.players[slot] = p;
    if (this.state === 'playing' || this.state === 'countdown') {
      p.food = 6;
      this.spawnLeader(p);
    }
    return p;
  }

  removeBot(slot) {
    const p = this.players[slot];
    if (!p || !p.bot) return;
    if (p.allianceId != null) {
      const al = this.alliances.find((x) => x.id === p.allianceId);
      if (al) {
        al.members = al.members.filter((m) => m !== slot);
        if (al.members.length < 2) {
          for (const m of al.members) this.players[m].allianceId = null;
          this.alliances = this.alliances.filter((x) => x !== al);
          if (al.members[0] != null) this.out({ t: 'ally', kind: 'dissolved', a: al.members[0] });
        }
      }
    }
    this.fish = this.fish.filter((f) => f.owner !== slot);
    this.zones.forEach((z, i) => {
      if (z.owner === slot) {
        Object.assign(z, { owner: NEUTRAL, capturer: NEUTRAL, progress: 0 });
        this.out({ t: 'zone', zone: i, owner: NEUTRAL, prev: slot });
      } else if (z.capturer === slot) Object.assign(z, { capturer: NEUTRAL, progress: 0 });
    });
    delete this.players[slot];
  }

  out(msg) {
    setTimeout(() => emit('net:msg', JSON.parse(JSON.stringify(msg))), 0);
  }

  lobbyMsg() {
    return {
      t: 'lobby', room: 'MOCK', hostSlot: 0, state: this.state, settings: { roundLength: this.roundLength },
      players: this.list().map((p) => ({ slot: p.slot, name: p.name, color: p.color, hat: p.hat, connected: true, bot: !!p.bot, ...(p.bot ? { difficulty: p.difficulty } : {}) })),
    };
  }

  send(msg) {
    if (!msg || !msg.t) return false;
    switch (msg.t) {
      case 'join': {
        if (this.joined) {
          this.out({ t: 'welcome', you: 0, token: 'mock-token', room: 'MOCK' });
          this.out(this.lobbyMsg());
          return true;
        }
        this.joined = true;
        this.players = [this.freshStats({ slot: 0, name: msg.name || 'You', color: msg.color ?? 0, hat: msg.hat || 'none', bot: false })];
        // initial bots: &bots=N (default 6 with &auto=1, otherwise none — use add_bots)
        const def = this.params.get('auto') === '1' ? 6 : 0;
        const nBots = Math.max(0, Math.min(11, this.params.has('bots') ? Number(this.params.get('bots')) || 0 : def));
        for (let i = 0; i < nBots; i++) this.addBot(this.params.get('diff') || 'normal');
        this.out({ t: 'welcome', you: 0, token: 'mock-token', room: 'MOCK' });
        this.out(this.lobbyMsg());
        // players trickle in
        setTimeout(() => this.out(this.lobbyMsg()), 500);
        return true;
      }
      case 'start':
        if (this.state !== 'lobby') return true;
        this.roundLength = Number(this.params.get('len')) || msg.roundLength || 300;
        this.startCountdown();
        return true;
      case 'add_bots': {
        const want = Math.max(0, Math.floor(Number(msg.count) || 0));
        const free = 12 - this.list().length;
        if (free <= 0) {
          this.out({ t: 'toast', message: 'The tank is full!' });
          return true;
        }
        const n = Math.min(want, free);
        // bots trickle in like real players
        for (let i = 0; i < n; i++) {
          setTimeout(() => {
            if (this.addBot(msg.difficulty)) this.out(this.lobbyMsg());
          }, 120 + i * 90);
        }
        if (n < want) this.out({ t: 'toast', message: `Only room for ${n} more bot${n === 1 ? '' : 's'}` });
        return true;
      }
      case 'remove_bot':
        this.removeBot(msg.slot);
        this.out(this.lobbyMsg());
        return true;
      case 'restart':
        this.state = 'lobby';
        this.stop();
        this.out(this.lobbyMsg());
        return true;
      case 'input':
        if (this.players[0]) this.players[0].input = { ax: clamp(msg.ax, -1, 1), ay: clamp(msg.ay, -1, 1), dash: !!msg.dash };
        return true;
      case 'buy':
        this.buy(this.players[0], msg.unit);
        return true;
      case 'cmd': {
        const p = this.players[0];
        p.mode = msg.mode === 'attack' ? 'attack' : 'follow';
        p.target = p.mode === 'attack' ? { x: msg.x, y: msg.y } : null;
        return true;
      }
      case 'emote':
        this.out({ t: 'emote', slot: 0, id: msg.id });
        return true;
      case 'ally_request': {
        const to = this.players[msg.to];
        if (!to) return true;
        setTimeout(() => {
          if (Math.random() < 0.7) this.formAlliance(0, msg.to);
          else this.out({ t: 'ally', kind: 'declined', a: 0, b: msg.to });
        }, 1200);
        return true;
      }
      case 'ally_respond':
        if (!this.players[msg.from]) return true;
        if (msg.accept) this.formAlliance(msg.from, 0);
        else this.out({ t: 'ally', kind: 'declined', a: msg.from, b: 0 });
        return true;
      case 'ally_leave':
        this.leaveAlliance(0);
        return true;
      case 'ping':
        this.out({ t: 'pong', ts: msg.ts });
        return true;
      default:
        return true;
    }
  }

  // --------------------------------------------------------- alliances
  formAlliance(a, b) {
    const pa = this.players[a], pb = this.players[b];
    if (pa.allianceId == null && pb.allianceId == null) {
      const id = this.nextAllianceId++;
      this.alliances.push({ id, members: [a, b] });
      pa.allianceId = pb.allianceId = id;
    } else {
      const al = this.alliances.find((x) => x.id === (pa.allianceId ?? pb.allianceId));
      if (al.members.length >= 3) return;
      const other = pa.allianceId == null ? pa : pb;
      other.allianceId = al.id;
      al.members.push(other.slot);
    }
    this.out({ t: 'ally', kind: 'formed', a, b });
  }

  leaveAlliance(slot) {
    const p = this.players[slot];
    if (p.allianceId == null) return;
    const al = this.alliances.find((x) => x.id === p.allianceId);
    al.members = al.members.filter((m) => m !== slot);
    p.allianceId = null;
    p.betrayCooldown = 30;
    p.betrayals++;
    this.out({ t: 'ally', kind: 'betrayal', a: slot });
    if (al.members.length < 2) {
      for (const m of al.members) this.players[m].allianceId = null;
      this.alliances = this.alliances.filter((x) => x !== al);
      if (al.members[0] != null) this.out({ t: 'ally', kind: 'dissolved', a: al.members[0] });
    }
  }

  allied(a, b) {
    if (a === b) return true;
    if (a === NEUTRAL || b === NEUTRAL) return false;
    const pa = this.players[a], pb = this.players[b];
    return pa && pb && pa.allianceId != null && pa.allianceId === pb.allianceId;
  }

  team(slot) {
    const p = this.players[slot];
    return p && p.allianceId != null ? 'a' + p.allianceId : 's' + slot;
  }

  // --------------------------------------------------------- round flow
  startCountdown() {
    this.state = 'countdown';
    this.time = -COUNTDOWN;
    this.fish = [];
    this.food = [];
    this.zones.forEach((z) => Object.assign(z, { owner: NEUTRAL, capturer: NEUTRAL, progress: 0, contested: false }));
    this.alliances = [];
    this.frenzySent = false;
    this.fffSent = false;
    this.askedAlly = false;
    this.botAlly = false;
    for (const p of this.list()) {
      Object.assign(p, { food: !p.bot && this.params.get('rich') ? 400 : 0, score: 0, kills: 0, deaths: 0, foodEaten: 0, mode: 'follow', target: null, allianceId: null, betrayCooldown: 0, betrayals: 0, leader: null });
      this.spawnLeader(p);
      const [a0, a1] = (DIFF[p.difficulty] || DIFF.normal).army;
      const armyN = Number(this.params.get('army')) || a0 + Math.floor(Math.random() * (a1 - a0 + 1));
      if (p.bot) for (let i = 0; i < Math.min(MAX_ARMY, armyN); i++) this.addUnit(p, 1 + Math.floor(Math.random() * 4));
    }
    for (let i = 0; i < 50; i++) this.spawnFood(FOOD_KIND.PELLET, rnd(-TANK.W / 2 + 2, TANK.W / 2 - 2), rnd(0.3, TANK.H - 3));
    this.out(this.lobbyMsg());
    this.out({ t: 'countdown', seconds: COUNTDOWN, roundLength: this.roundLength });
    this.timeLeft = this.roundLength;
    this.eventT = 12;
    this.eventIdx = 0;
    this.lastCountSec = COUNTDOWN;
    this.run();
  }

  run() {
    this.stop();
    let last = performance.now();
    let snapAcc = 0, scoreAcc = 0;
    this.timer = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      this.tick(dt);
      snapAcc += dt;
      scoreAcc += dt;
      if (snapAcc >= 1 / SNAPSHOT_RATE) {
        snapAcc = 0;
        this.sendSnapshot();
      }
      if (scoreAcc >= 1 / SCORES_RATE && this.state === 'playing') {
        scoreAcc = 0;
        this.sendScores();
      }
    }, 50);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  spawnLeader(p) {
    const f = { id: this.nextId++, owner: p.slot, type: FISH_TYPE.LEADER, x: rnd(-TANK.W / 2 + 10, TANK.W / 2 - 10), y: rnd(TANK.H - 12, TANK.H - 4), vx: 0, vy: 0, hp: LEADER.baseHp, maxHp: LEADER.baseHp, radius: LEADER.baseRadius, flags: 0, hurtT: 0, atkT: 0, invuln: 2, wander: { x: 0, y: 20, t: 0 }, dashT: 0 };
    p.leader = f;
    this.fish.push(f);
    return f;
  }

  addUnit(p, type) {
    const u = UNITS[type];
    if (!u) return;
    const l = p.leader;
    const f = { id: this.nextId++, owner: p.slot, type, x: (l ? l.x : 0) + rnd(-3, 3), y: (l ? l.y : 20) + rnd(-3, 3), vx: 0, vy: 0, hp: u.hp, maxHp: u.hp, radius: u.radius, flags: 0, hurtT: 0, atkT: rnd(0, 1), off: { x: rnd(-5, 5), y: rnd(-4, 4) } };
    this.fish.push(f);
  }

  buy(p, type) {
    const u = UNITS[type];
    if (!u || this.state !== 'playing') return;
    const army = this.fish.filter((f) => f.owner === p.slot && f.type !== FISH_TYPE.LEADER).length;
    if (army >= MAX_ARMY) return p.bot ? null : this.out({ t: 'toast', message: 'Your army is full!' });
    if (p.food < u.cost) return p.bot ? null : this.out({ t: 'toast', message: `Not enough food for a ${u.name}` });
    p.food -= u.cost;
    this.addUnit(p, type);
  }

  spawnFood(kind, x, y) {
    if (this.food.length > 170) return;
    this.food.push({ id: this.nextId++, kind, x, y, life: 35 });
  }

  tick(dt) {
    this.time += dt;
    if (this.state === 'countdown') {
      const sec = Math.ceil(-this.time);
      if (sec < this.lastCountSec && sec > 0) {
        this.lastCountSec = sec;
        this.out({ t: 'countdown', seconds: sec, roundLength: this.roundLength });
      }
      if (this.time >= 0) {
        this.state = 'playing';
        this.out({ t: 'go' });
        this.out(this.lobbyMsg());
      }
      return;
    }
    if (this.state !== 'playing') return;
    this.timeLeft -= dt;
    if (!this.frenzySent && this.timeLeft <= FRENZY_TIME) {
      this.frenzySent = true;
      this.out({ t: 'event', kind: 'frenzy' });
    }
    if (!this.fffSent && this.timeLeft <= EVERY_FISH_FOR_ITSELF) {
      this.fffSent = true;
      for (const p of this.list()) p.allianceId = null;
      this.alliances = [];
      this.out({ t: 'event', kind: 'fish_for_itself' });
    }
    if (this.timeLeft <= 0) return this.endRound();

    // food
    if (Math.random() < dt * 5) this.spawnFood(Math.random() < 0.8 ? 0 : Math.random() < 0.85 ? 1 : 2, rnd(-TANK.W / 2 + 2, TANK.W / 2 - 2), TANK.H - 0.5);
    for (const f of this.food) {
      f.life -= dt;
      if (f.y > FOOD[f.kind].radius) f.y = Math.max(FOOD[f.kind].radius, f.y - 2.2 * dt);
    }
    this.food = this.food.filter((f) => f.life > 0);

    // players
    for (const p of this.list()) {
      p.betrayCooldown = Math.max(0, p.betrayCooldown - dt);
      p.dashCd = Math.max(0, p.dashCd - dt);
      if (!p.leader) {
        p.respawnT -= dt;
        if (p.respawnT <= 0) this.spawnLeader(p);
        continue;
      }
      if (p.bot) this.botThink(p, dt);
    }
    // fish movement
    for (const f of this.fish) {
      f.flags &= FLAG_HURT | FLAG_ATTACKING; // sticky until the next snapshot
      f.hurtT = Math.max(0, f.hurtT - dt);
      f.atkT = Math.max(0, f.atkT - dt);
      if (f.invuln) f.invuln = Math.max(0, f.invuln - dt);
      let tx = 0, ty = 0, speed;
      const p = this.players[f.owner];
      if (f.type === FISH_TYPE.SHARK) {
        speed = SHARK.speed;
        tx = f.dir;
        ty = Math.sin(this.time + f.id) * 0.2;
      } else if (f.type === FISH_TYPE.LEADER) {
        speed = LEADER.speed * (this.time < this.rushUntil ? 1.5 : 1);
        tx = p.input.ax;
        ty = p.input.ay;
        if (p.input.dash && p.dashCd <= 0) {
          p.dashCd = LEADER.dashCooldown;
          f.dashT = LEADER.dashTime;
        }
        if (f.dashT > 0) {
          f.dashT -= dt;
          speed = LEADER.dashSpeed;
          f.flags |= FLAG_DASHING;
          const l = Math.hypot(tx, ty) || 1;
          tx /= l;
          ty /= l;
          if (!tx && !ty) tx = f.vx >= 0 ? 1 : -1;
        }
      } else {
        const u = UNITS[f.type];
        speed = u.speed * 0.6;
        let gx, gy;
        const enemy = this.nearestEnemy(f, 10);
        if (enemy) {
          gx = enemy.x;
          gy = enemy.y;
        } else if (p.mode === 'attack' && p.target) {
          gx = p.target.x + f.off.x * 0.6;
          gy = p.target.y + f.off.y * 0.6;
        } else if (p.leader) {
          gx = p.leader.x + f.off.x - (p.leader.vx >= 0 ? 3 : -3);
          gy = p.leader.y + f.off.y;
        } else {
          gx = f.x;
          gy = f.y;
        }
        const dx = gx - f.x, dy = gy - f.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.8) {
          tx = dx / d * Math.min(1, d / 4);
          ty = dy / d * Math.min(1, d / 4);
        }
      }
      const k = Math.min(1, dt * 4);
      f.vx += (tx * speed - f.vx) * k;
      f.vy += (ty * speed - f.vy) * k;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.type !== FISH_TYPE.SHARK) f.x = clamp(f.x, -TANK.W / 2 + f.radius, TANK.W / 2 - f.radius);
      f.y = clamp(f.y, f.radius * 0.6, TANK.H - f.radius * 0.6);
      if (f.vx < -0.3) f.left = true;
      else if (f.vx > 0.3) f.left = false;
      if (f.left) f.flags |= FLAG_FACING_LEFT;
      if (f.invuln > 0) f.flags |= FLAG_INVULNERABLE;
    }
    // eating
    for (const p of this.list()) {
      const l = p.leader;
      if (!l) continue;
      this.food = this.food.filter((fd) => {
        const r = FOOD[fd.kind].radius + l.radius;
        if ((fd.x - l.x) ** 2 + (fd.y - l.y) ** 2 < r * r) {
          p.food += FOOD[fd.kind].value;
          p.foodEaten += FOOD[fd.kind].value;
          l.radius = Math.min(LEADER.maxRadius, LEADER.baseRadius + p.foodEaten * LEADER.growthPerFood);
          l.maxHp = Math.min(LEADER.maxHp, LEADER.baseHp + p.foodEaten * LEADER.hpPerFood);
          return false;
        }
        return true;
      });
    }
    // combat
    for (const f of this.fish) {
      if (f.atkT > 0) continue;
      const isLeader = f.type === FISH_TYPE.LEADER;
      const st = f.type === FISH_TYPE.SHARK ? SHARK : isLeader ? { damage: LEADER.damage, attackCooldown: LEADER.attackCooldown, range: LEADER.attackRange } : UNITS[f.type];
      const targets = st.aoe ? this.fish.filter((o) => this.isEnemy(f, o) && Math.hypot(o.x - f.x, o.y - f.y) < st.range + o.radius) : [this.nearestEnemy(f, f.radius + st.range + 1.2)].filter(Boolean);
      if (!targets.length) continue;
      f.atkT = st.attackCooldown;
      f.flags |= FLAG_ATTACKING;
      for (const o of targets) this.damage(o, st.damage, f);
    }
    this.fish = this.fish.filter((f) => {
      if (f.type === FISH_TYPE.SHARK && Math.abs(f.x) > TANK.W / 2 + 8) return false;
      return f.hp > 0;
    });
    // zones
    ZONES.forEach((zd, i) => {
      const z = this.zones[i];
      const teams = new Map();
      for (const f of this.fish) {
        if (f.owner === NEUTRAL) continue;
        if ((f.x - zd.x) ** 2 + (f.y - zd.y) ** 2 > zd.radius * zd.radius) continue;
        const tk = this.team(f.owner);
        if (!teams.has(tk)) teams.set(tk, new Map());
        const m = teams.get(tk);
        m.set(f.owner, (m.get(f.owner) || 0) + (f.type === FISH_TYPE.LEADER ? LEADER_CAPTURE_WEIGHT : 1));
      }
      z.contested = teams.size > 1;
      if (teams.size === 1) {
        const [, members] = [...teams][0];
        let best = -1, bc = 0, total = 0;
        for (const [s, c] of members) {
          total += c;
          if (c > bc) { bc = c; best = s; }
        }
        const rate = CAPTURE_RATE * Math.sqrt(total) * dt;
        const ownerInTeam = z.owner !== NEUTRAL && members.has(z.owner);
        if (z.owner !== NEUTRAL && !ownerInTeam && !this.allied(z.owner, best)) {
          z.progress -= rate;
          if (z.progress <= 0) {
            const prev = z.owner;
            z.owner = NEUTRAL;
            z.capturer = best;
            z.progress = 0;
            this.out({ t: 'zone', zone: i, owner: NEUTRAL, prev });
          }
        } else if (z.owner === NEUTRAL) {
          if (z.capturer !== best && z.capturer !== NEUTRAL && !this.allied(z.capturer, best)) {
            z.progress -= rate;
            if (z.progress <= 0) { z.capturer = best; z.progress = 0; }
          } else {
            z.capturer = best;
            z.progress += rate;
            if (z.progress >= 100) {
              z.progress = 100;
              z.owner = best;
              this.out({ t: 'zone', zone: i, owner: best, prev: NEUTRAL });
            }
          }
        } else z.progress = Math.min(100, z.progress + rate);
      }
      if (z.owner !== NEUTRAL && this.players[z.owner]) this.players[z.owner].score += zd.points * dt * (this.timeLeft <= FRENZY_TIME ? 2 : 1);
    });
    // events
    this.eventT -= dt;
    if (this.eventT <= 0) {
      this.eventT = 16;
      this.fireEvent();
    }
    if (this.cat && this.time >= this.cat.at) {
      const { x, width } = this.cat;
      this.cat = null;
      this.out({ t: 'event', kind: 'cat_strike', x, width });
      for (const f of this.fish) if (Math.abs(f.x - x) < width / 2 && f.type !== FISH_TYPE.SHARK) this.damage(f, CAT.damage, null, 'cat');
    }
    if (this.feeding && this.time < this.feeding.until) {
      if (Math.random() < dt * 25) this.spawnFood(Math.random() < 0.85 ? 0 : 1, this.feeding.x + rnd(-6, 6), TANK.H - 0.5);
    }
    // bot chatter
    const bots = this.list().filter((p) => p.bot);
    if (bots.length && Math.random() < dt * 0.25) {
      const b = bots[Math.floor(Math.random() * bots.length)];
      this.out({ t: 'emote', slot: b.slot, id: Math.floor(Math.random() * 4) });
    }
    const askAt = Number(this.params.get('askAt')) || 20;
    if (!this.askedAlly && bots.length && this.roundLength - this.timeLeft > askAt) {
      this.askedAlly = true;
      const b = bots.find((x) => x.allianceId == null) || bots[0];
      this.out({ t: 'ally_request', from: b.slot });
    }
    if (!this.botAlly && bots.length >= 4 && this.roundLength - this.timeLeft > 8) {
      this.botAlly = true;
      const [a, b] = [bots[2], bots[3]];
      this.formAlliance(a.slot, b.slot);
      setTimeout(() => this.state === 'playing' && this.players[a.slot] && this.leaveAlliance(a.slot), 30000);
    }
  }

  fireEvent() {
    const kinds = [EVENT.CAT, EVENT.FEEDING_TIME, EVENT.SHARK, EVENT.BUBBLE_RUSH, EVENT.GOLDEN_FLAKE];
    const kind = this.params.get('event') || kinds[this.eventIdx++ % kinds.length];
    const me = this.players[0].leader;
    if (kind === EVENT.CAT) {
      const x = clamp((me ? me.x : 0) + rnd(-10, 10), -TANK.W / 2 + 8, TANK.W / 2 - 8);
      this.cat = { x, width: CAT.width, at: this.time + CAT.warnTime };
      this.out({ t: 'event', kind, x, width: CAT.width, warn: CAT.warnTime });
    } else if (kind === EVENT.FEEDING_TIME) {
      const x = me ? clamp(me.x + rnd(-15, 15), -60, 60) : 0;
      this.feeding = { x, until: this.time + 8 };
      this.out({ t: 'event', kind, duration: 8, x });
    } else if (kind === EVENT.SHARK) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      const y = rnd(10, TANK.H - 10);
      const s = { id: this.nextId++, owner: NEUTRAL, type: FISH_TYPE.SHARK, x: -dir * (TANK.W / 2 + 4), y, vx: 0, vy: 0, hp: SHARK.hp, maxHp: SHARK.hp, radius: SHARK.radius, flags: 0, hurtT: 0, atkT: 0, dir };
      this.fish.push(s);
      this.out({ t: 'event', kind, dir, y, id: s.id });
    } else if (kind === EVENT.BUBBLE_RUSH) {
      this.rushUntil = this.time + 10;
      this.out({ t: 'event', kind, duration: 10 });
    } else if (kind === EVENT.GOLDEN_FLAKE) {
      const x = rnd(-20, 20);
      this.food.push({ id: this.nextId++, kind: FOOD_KIND.MEGA, x, y: TANK.H - 1, life: 60 });
      this.out({ t: 'event', kind, x });
    }
  }

  isEnemy(f, o) {
    if (o === f || o.hp <= 0) return false;
    if (o.invuln > 0) return false;
    if (f.owner === NEUTRAL) return o.owner !== NEUTRAL;
    if (o.owner === NEUTRAL) return false;
    return !this.allied(f.owner, o.owner);
  }

  nearestEnemy(f, range) {
    let best = null, bd = range * range;
    for (const o of this.fish) {
      if (!this.isEnemy(f, o)) continue;
      const d = (o.x - f.x) ** 2 + (o.y - f.y) ** 2;
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  damage(o, dmg, src, cause) {
    if (o.hp <= 0 || o.invuln > 0) return;
    o.hp -= dmg;
    o.flags |= FLAG_HURT;
    if (o.hp > 0) return;
    const killer = src ? src.owner : NEUTRAL;
    if (o.type === FISH_TYPE.LEADER) {
      const p = this.players[o.owner];
      p.leader = null;
      p.deaths++;
      p.respawnT = RESPAWN_TIME;
      const drop = Math.floor(p.food / 2);
      p.food -= drop;
      for (let i = 0; i < Math.min(12, drop); i++) this.spawnFood(0, o.x + rnd(-2, 2), o.y + rnd(-2, 2));
      if (killer !== NEUTRAL && this.players[killer]) {
        this.players[killer].kills++;
        this.players[killer].score += 15;
      }
      this.out({ t: 'feed', killer, victim: o.owner, victimType: 0, cause: cause || (src && src.type === FISH_TYPE.SHARK ? 'shark' : undefined) });
    } else if (killer !== NEUTRAL && this.players[killer]) {
      this.players[killer].score += 1;
      this.players[killer].unitKills++;
    }
  }

  botThink(p, dt) {
    const l = p.leader;
    l.wander.t -= dt;
    if (l.wander.t <= 0) {
      l.wander.t = rnd(3, 7);
      if (Math.random() < (DIFF[p.difficulty] || DIFF.normal).zone) {
        const z = ZONES[Math.floor(Math.random() * ZONES.length)];
        l.wander.x = z.x + rnd(-4, 4);
        l.wander.y = z.y + rnd(-2, 4);
        p.mode = 'attack';
        p.target = { x: z.x, y: z.y };
      } else {
        l.wander.x = rnd(-TANK.W / 2 + 5, TANK.W / 2 - 5);
        l.wander.y = rnd(3, TANK.H - 4);
        p.mode = 'follow';
      }
    }
    // go for close food
    let gx = l.wander.x, gy = l.wander.y;
    let bd = 100;
    for (const f of this.food) {
      const d = (f.x - l.x) ** 2 + (f.y - l.y) ** 2;
      if (d < bd) { bd = d; gx = f.x; gy = f.y; }
    }
    const dx = gx - l.x, dy = gy - l.y, d = Math.hypot(dx, dy) || 1;
    const df = DIFF[p.difficulty] || DIFF.normal;
    const sp = Math.min(1, d / 3) * df.speed;
    p.input = { ax: dx / d * sp, ay: dy / d * sp, dash: Math.random() < dt * 0.15 * df.speed };
    if (p.food >= 8 && Math.random() < dt * df.buy) this.buy(p, 1 + Math.floor(Math.random() * 4));
  }

  sendSnapshot() {
    const fish = this.fish.map((f) => ({
      id: f.id, ownerIdx: f.owner, type: f.type, x: f.x, y: f.y,
      hpPct: (f.hp / f.maxHp) * 100, flags: f.flags, radius: f.radius,
    }));
    const food = this.food.map((f) => ({ id: f.id, kind: f.kind, x: f.x, y: f.y }));
    for (const f of this.fish) f.flags &= ~(FLAG_HURT | FLAG_ATTACKING);
    const buf = encodeSnapshot(this.time, fish, food, this.zones);
    emit('net:snapshot', decodeSnapshot(buf));
  }

  sendScores() {
    this.out({
      t: 'scores', timeLeft: Math.max(0, this.timeLeft), frenzy: this.timeLeft <= FRENZY_TIME,
      players: this.list().map((p) => ({
        slot: p.slot, food: Math.floor(p.food), score: Math.floor(p.score), kills: p.kills, deaths: p.deaths,
        alive: !!p.leader, respawnIn: p.leader ? 0 : Math.max(0, p.respawnT),
        army: this.fish.filter((f) => f.owner === p.slot && f.type !== FISH_TYPE.LEADER).length,
        foodEaten: p.foodEaten, allianceId: p.allianceId, betrayCooldown: p.betrayCooldown,
        dashCooldown: p.dashCd, mode: p.mode, connected: true, unitKills: p.unitKills, bot: !!p.bot,
      })),
      alliances: this.alliances.map((a) => ({ id: a.id, members: [...a.members] })),
    });
  }

  endRound() {
    this.state = 'ended';
    this.stop();
    const list = this.list().sort((a, b) => b.score - a.score);
    const ranking = list.map((p) => ({ slot: p.slot, name: p.name, color: p.color, score: Math.floor(p.score), kills: p.kills, foodEaten: p.foodEaten }));
    const best = (fn) => list.reduce((a, b) => (fn(b) > fn(a) ? b : a));
    const awards = [
      { title: 'Most Food Eaten', slot: best((p) => p.foodEaten).slot, value: best((p) => p.foodEaten).foodEaten },
      { title: 'Most Kills', slot: best((p) => p.kills).slot, value: best((p) => p.kills).kills },
      { title: 'Biggest Traitor', slot: best((p) => p.betrayals).slot, value: best((p) => p.betrayals).betrayals },
      { title: 'Zone Hog', slot: list[0].slot, value: '42s' },
    ];
    this.out({ t: 'end', ranking, awards });
    this.out(this.lobbyMsg());
  }
}
