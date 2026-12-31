// "Upstream": the co-op campaign. Five holdouts on the way up to the weir (shared/map_weir.js, STAGES).
//
//   go    walk to the next holdout. A few Drowned stand about asleep; now and then some come out of the water.
//   hold  somebody worked the winch (or the exchange, the rope...). It runs while anyone who can fight is inside the
//         holdout, and it is loud: they come in surges with a breather between, from two sides at a time.
//   boss  the keeper, before the last wheel.
//   end   the water goes out.
//
// Winning a holdout opens the next gate, brings everyone back and buys some quiet. If the whole team falls they start
// again from the last gate, a few times. The pacing follows art/LEVEL_DESIGN.md: how often they come bends to how hard
// pressed the players are; how strong they are does not.
import { DROWNED, NIGHT, PLAYER, STORY, WEAPONS } from '../shared/constants.js';
import { MAP, BED_Y } from '../shared/map.js';
import { canSee, eyeOf, floorUnder, overlaps } from '../shared/physics.js';
import { LINES } from '../shared/story.js';
import { Game, canUse } from './game.js';
import { pick, rand, random, shuffled } from './util.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const r2 = (v) => Math.round(v * 100) / 100;

/**
 * What each holdout sends. time: seconds of work; gap: between arrivals in a surge for one player; mix: the crowd, by
 * weight; cards: [how far along the work is, who turns up]. New kinds appear alone first, then in company.
 */
const ACTS = [
  { time: 50, gap: 2.5, mix: { wader: 1, eel: 0.12 }, cards: [[0.5, 'eel'], [0.52, 'eel'], [0.55, 'eel']], roam: { wader: 1 } },
  { time: 60, gap: 2.3, mix: { wader: 1, eel: 0.25 }, cards: [[0.08, 'creel'], [0.4, 'creel'], [0.72, 'creel'], [0.75, 'creel']], roam: { wader: 3, eel: 1 } },
  { time: 70, gap: 2.2, mix: { wader: 1, eel: 0.3 }, cards: [[0.06, 'lamplighter'], [0.35, 'lamplighter'], [0.5, 'creel'], [0.66, 'barge'], [0.7, 'lamplighter']], roam: { wader: 3, eel: 1, creel: 0.4 } },
  { time: 80, gap: 2.1, mix: { wader: 1, eel: 0.35 }, cards: [[0.05, 'dredger'], [0.28, 'dredger'], [0.4, 'lamplighter'], [0.55, 'barge'], [0.62, 'creel'], [0.74, 'dredger'], [0.76, 'lamplighter']], roam: { wader: 3, eel: 1.5, creel: 0.4 } },
  { time: 40, gap: 2, mix: { wader: 1, eel: 0.4 }, cards: [[0.1, 'creel'], [0.3, 'dredger'], [0.5, 'lamplighter'], [0.7, 'barge']], roam: { wader: 2, eel: 1.5, dredger: 0.3 } },
];
const LAST = { time: 25, gap: 1.6, mix: { wader: 1, eel: 0.7 }, cards: [[0.3, 'lamplighter'], [0.5, 'barge']] };
const SURGE = [15, 7]; // seconds on, seconds off
const SPECIAL = new Set(['lamplighter', 'dredger', 'creel', 'barge']);
const draw = (mix) => {
  let r = random() * Object.values(mix).reduce((a, b) => a + b, 0);
  for (const k in mix) if ((r -= mix[k]) <= 0) return k;
  return Object.keys(mix)[0];
};

export class Campaign extends Game {
  constructor(out, options) {
    super(out, options);
    this.stages = MAP.STAGES;
    this.tries = STORY.tries;
    this.told = new Set();
    this.slicks = [];
    this.lobs = [];
    this.brood = []; // elvers about to spill out
    this.press = 0; // how hard pressed the most troubled player is, 0..1
    this.begin(0);
  }

  get stage() { return this.stages[this.at]; }
  get act() { return this.phase === 'hold' && this.wheel === 2 ? LAST : ACTS[this.at]; }
  /** What has to be worked now, and the ground that has to be held for it. */
  get device() { return this.stage.devices?.[this.wheel] || this.stage.device; }
  get zone() { const d = this.device; return this.stage.devices ? [d.x - 2, d.z - 5.5, d.x + 5, d.z + 5.5] : this.stage.hold; }
  inside(b, more = 0) {
    const [x0, z0, x1, z1] = this.zone;
    return b.x > x0 - more && b.x < x1 + more && b.z > z0 - more && b.z < z1 + more && (!this.stage.devices || b.y > 1.5);
  }

  /** The way to holdout i, everyone still asleep. */
  begin(i) {
    this.at = i;
    this.wave = i + 1;
    this.phase = 'go';
    this.prep = 99; // time to shop
    this.wheel = 0;
    this.work_ = 0;
    this.near = false;
    this.quiet = STORY.quiet;
    this.roamT = 0;
    this.queue = [];
    this.keeper = null;
    this.waveInfo = { hp: (1 + i * 0.14) * this.diff.zhp };
    for (const at of this.stage.guard) {
      this.spawnDrowned(draw(ACTS[i].roam), { ...at, y: at.y || Math.max(0, floorUnder(at.x, 0.4, at.z)) }).asleep = true;
    }
  }

  say(id) {
    if (this.told.has(id) || !LINES[id]) return;
    if (id !== 'retry') this.told.add(id);
    this.out.all({ k: 'say', id });
  }

  pickSpawn() {
    const others = [...this.players.values()].filter((p) => canUse(p));
    const free = this.stage.start.filter((s) => others.every((p) => Math.hypot(p.body.x - s.x, p.body.z - s.z) > 0.9));
    return pick(free.length ? free : this.stage.start);
  }

  // ---------------------------------------------------------------- the work
  /** F at the winch, exchange, rope, pump or wheel. Returns an error string, or null. */
  work(p) {
    if (this.phase !== 'go' || !canUse(p)) return null;
    const d = this.device;
    if (flat(p.body, d) > STORY.useRange + 0.4 || Math.abs(p.body.y - d.y) > 1.5) return null;
    if ([...this.drowned.values()].some((z) => this.inside(z))) return 'Clear the holdout first.';
    if (!this.told.has('landing.start')) this.say('landing.start');
    this.start();
    return null;
  }

  start() {
    this.phase = 'hold';
    this.prep = 0;
    this.work_ = 0;
    this.away = 0;
    this.surge = [true, SURGE[0]];
    this.spawnT = 1.5;
    this.cards = this.act.cards.slice();
    this.sides = [];
    for (const z of this.drowned.values()) z.asleep = false;
    if (this.wheel === 0) for (const p of this.players.values()) if (!p.alive) this.bringBack(p);
    this.say(`${this.stage.key}.${this.wheel === 1 ? 'wheel2' : 'hold'}`);
    this.out.all({ k: 'work', i: this.at, w: this.wheel });
  }

  won() {
    if (this.stage.devices) { // the weir: three wheels, and the keeper before the last
      this.out.all({ k: 'shut', i: this.wheel });
      if (this.wheel === 2) return this.end();
      this.wheel++;
      this.phase = 'go';
      this.quiet = 8;
      this.queue = [];
      if (this.wheel === 2) this.wakeKeeper();
      return;
    }
    this.gates |= 1 << this.at;
    this.bind();
    this.say(`${this.stage.key}.won`);
    this.out.all({ k: 'won', i: this.at });
    this.ebb();
    for (const p of this.players.values()) this.clear(p);
    this.begin(this.at + 1); // first: whoever comes back should come back at the new gate
    this.reward();
  }

  /** Standing where a bridge has just come down: up on to it. */
  clear(p) {
    const b = p.body;
    if (!p.alive || !overlaps(b.x, b.y + 0.05, b.z, b.eyeH, PLAYER.r)) return;
    b.y = 0.02; b.vy = 0; p.corr++;
    this.out.to(p.slot, { k: 'corr', x: r2(b.x), y: b.y, z: r2(b.z), corr: p.corr });
  }

  reward() {
    for (const p of this.players.values()) { p.scrap += STORY.wonPay; p.score += 200; this.bringBack(p); }
  }

  /** Whatever is left lies down. */
  ebb() {
    for (const z of this.drowned.values()) this.out.all({ k: 'zdie', id: z.id, x: r2(z.x), y: r2(z.y), z: r2(z.z), ty: DROWNED[z.key].id });
    this.drowned.clear();
    this.queue = []; this.brood = []; this.slicks = []; this.lobs = [];
  }

  wakeKeeper() {
    this.phase = 'boss';
    this.prep = 0;
    this.say('weir.keeper');
    this.keeper = { left: 1, sinks: 2, t: 4 }; // share of her strength left; times she goes under; seconds till she comes up
    this.out.all({ k: 'keeper' });
    this.roamT = 0;
  }

  end() {
    this.phase = 'end';
    this.endT = 19; // long enough for the last words
    this.ebb();
    this.say('weir.won');
    this.out.all({ k: 'ebb' });
    this.reward();
  }

  checkWipe() {
    if (this.phase === 'end' || this.done) return;
    if ([...this.players.values()].some(canUse)) return;
    this.lose();
  }

  /** A holdout is gone: once more from the last gate, or that was the last try. */
  lose() {
    if (this.regroup > 0) return;
    if (!this.players.size || this.tries <= 0) { this.finish(); return; }
    this.tries--;
    this.regroup = 3.5; // time to see it
  }

  /** Everyone back to the last gate; the holdout has to be done again (at the weir: from the wheel you were on). */
  retry() {
    const { wheel, keeper } = this, boss = this.phase === 'boss' || wheel === 2;
    this.ebb();
    this.begin(this.at);
    this.wheel = wheel;
    for (const p of this.players.values()) {
      if (p.down) { p.alive = false; p.down = false; }
      this.bringBack(p);
      for (const g of p.guns) g.reserve = Math.max(g.reserve, WEAPONS[g.key].mag * 3);
      p.nades = Math.max(p.nades, 1);
    }
    if (boss && !this.keeperDead) { this.wakeKeeper(); if (keeper) Object.assign(this.keeper, { left: keeper.left, sinks: keeper.sinks }); } // she keeps her wounds
    this.say('retry');
    this.out.all({ k: 'retry', left: this.tries });
  }

  finish() {
    if (this.done) return;
    const over = this.out.over;
    this.out.over = (r) => over({ ...r, won: this.phase === 'end', wave: this.at + 1 });
    super.finish();
    this.out.over = over;
  }

  // ---------------------------------------------------------------- the tide
  /** A place in the water that nobody is standing over, mostly on the side the surge is coming from. */
  spot(surge) {
    const live = [...this.players.values()].filter(canUse), far = (s) => live.every((p) => flat(p.body, s) > 8);
    let list = this.stage.tide.filter(far);
    if (this.stage.devices) { // the crest is long: come up near enough to matter
      const by = (s) => live.reduce((m, p) => Math.min(m, flat(p.body, s)), 99);
      list = list.sort((a, b) => by(a) - by(b)).slice(0, 5);
    }
    if (surge && this.sides.length) { const s = list.filter((o) => this.sides.includes(o)); if (s.length && random() < 0.85) list = s; }
    const hid = list.filter((s) => !live.some((p) => canSee(eyeOf(p.body), { x: s.x, y: s.y + 1.4, z: s.z })));
    return pick(hid.length ? hid : list.length ? list : this.stage.tide);
  }

  come(key, surge) {
    if (this.drowned.size >= NIGHT.maxAlive + 4) { this.queue.push(key); return null; }
    const s = this.spot(surge), z = this.spawnDrowned(key, { x: s.x + rand(-0.6, 0.6), y: s.y, z: s.z + rand(-0.6, 0.6) });
    if (SPECIAL.has(key)) this.say(key);
    return z;
  }

  get rate() { return (0.55 + 0.45 * this.players.size) * this.diff.zcount; }

  tickNight(dt) {
    this.stun = Math.max(0, this.stun - dt);
    this.bellT = Math.max(0, this.bellT - dt);
    const live = [...this.players.values()].filter(canUse);
    let press = 0;
    for (const p of this.players.values()) press = Math.max(press, p.down ? 0.8 : p.alive ? (1 - p.hp / p.maxHp) * 0.9 : 0);
    this.press = Math.max(press, this.press - dt / 12);
    if (this.regroup > 0) { if ((this.regroup -= dt) <= 0) this.retry(); return; }

    if (this.time > 3 && this.at === 0) this.say('landing.start');
    if (this.phase === 'end') { if ((this.endT -= dt) <= 0) this.finish(); return; }
    if (!this.near && live.some((p) => this.inside(p.body, 9))) { this.near = true; this.say(`${this.stage.key}.near`); }

    if (this.phase === 'hold') this.tickHold(dt, live);
    else {
      if (this.phase === 'boss') this.tickKeeper(dt);
      this.quiet -= dt;
      // on the road: a handful at a time, and nobody new while someone is in real trouble
      if (this.quiet <= 0 && (this.roamT -= dt) <= 0 && this.press < 0.6) {
        const boss = this.phase === 'boss';
        this.roamT = (boss ? 5 : rand(11, 17)) / Math.sqrt(this.rate);
        if (this.drowned.size < (boss ? 12 : 16)) for (let i = 0; i < (boss ? 2 : 1 + Math.round(this.rate / 2)); i++) this.come(draw(ACTS[this.at].roam));
      }
    }
    if (this.queue.length && this.drowned.size < NIGHT.maxAlive) this.come(this.queue.pop());
    this.tickMud(dt);
    this.tickTide(dt);
    for (const b of this.brood.splice(0)) for (let i = 0; i < DROWNED.creel.brood; i++) this.spawnDrowned('elver', b);
  }

  tickHold(dt, live) {
    const { act } = this, was = this.work_;
    this.held = live.some((p) => this.inside(p.body));
    let crowd = 0;
    for (const z of this.drowned.values()) if (this.inside(z)) crowd++;
    this.crowded = crowd >= STORY.crowd;
    if (this.held) this.work_ += dt / act.time * (this.crowded ? 0.5 : 1);
    if (was < 0.5 && this.work_ >= 0.5) this.say(`${this.stage.key}.half`);
    if (this.work_ >= 1) { this.won(); return; }
    this.away = this.held ? 0 : this.away + dt;
    if (this.away > STORY.away) { this.lose(); return; } // nobody came back to it

    // surges and breathers; each surge favours two of the ways in, so it can be read and answered
    if ((this.surge[1] -= dt) <= 0) this.surge = this.surge[0] ? [false, SURGE[1]] : [true, SURGE[0]];
    if (this.surge[0] && !this.surge[2]) { this.surge[2] = true; this.sides = shuffled(this.stage.tide.slice()).slice(0, 3); this.out.all({ k: 'surge' }); }
    if ((this.spawnT -= dt) <= 0 && this.drowned.size < NIGHT.maxAlive) {
      const calm = this.surge[0] ? 1 : 3.2, ease = this.press > 0.75 ? 1.5 : 1;
      this.spawnT = (act.gap / this.rate) * calm * ease * (1.15 - 0.35 * this.work_) * rand(0.7, 1.3);
      this.come(draw(act.mix), true);
    }
    while (this.cards.length && this.cards[0][0] <= this.work_) {
      const [, key] = this.cards.shift(), n = SPECIAL.has(key) ? Math.max(1, Math.round(this.players.size / 3)) : Math.max(1, Math.round(this.rate));
      for (let i = 0; i < n; i++) this.come(key);
    }
  }

  // ---------------------------------------------------------------- the keeper
  tickKeeper(dt) {
    const k = this.keeper;
    if (!k || k.id) {
      const z = k && this.drowned.get(k.id);
      if (z) { // her bell: a few more come at every toll
        k.left = z.hp / z.maxHp;
        if ((z.toll = (z.toll ?? 9) - dt) <= 0) { z.toll = k.left < 0.4 ? 9 : 13; this.out.all({ k: 'toll', x: r2(z.x), z: r2(z.z) }); for (let i = 0; i < 1 + Math.round(this.rate); i++) this.come(pick(['wader', 'eel', 'eel'])); }
      }
      return;
    }
    if ((k.t -= dt) > 0) return;
    const live = [...this.players.values()].filter(canUse), at = k.up ? this.spot() : MAP.boss;
    if (!live.length) return;
    this.waveInfo.hp = (0.35 + 0.65 * this.players.size) * this.diff.zhp;
    const z = this.spawnDrowned('keeper', { x: at.x, y: at.y ?? BED_Y, z: at.z });
    this.waveInfo.hp = (1 + this.at * 0.14) * this.diff.zhp;
    z.hp = z.maxHp * k.left; z.speedK = 1;
    k.id = z.id; k.up = true;
  }

  // ---------------------------------------------------------------- the new Drowned
  hurtDrowned(z, dmg, by, head, how) {
    if (!this.drowned.has(z.id)) return;
    z.asleep = false;
    if (z.key !== 'lamplighter' && this.warded(z)) dmg *= DROWNED.lamplighter.ward;
    if (z.key === 'creel' && z.hp <= dmg && how !== 'grenade') this.brood.push({ x: z.x, y: z.y + 0.1, z: z.z });
    if (z.key === 'keeper') {
      const k = this.keeper, floor = k.sinks / 3 * z.maxHp;
      if (z.hp - dmg <= floor && k.sinks > 0) { // under she goes, and up again somewhere else
        k.sinks--; k.left = floor / z.maxHp; k.id = 0; k.t = 9;
        this.say('weir.sink');
        this.drowned.delete(z.id);
        this.out.all({ k: 'sink', id: z.id, x: r2(z.x), y: r2(z.y), z: r2(z.z), n: k.sinks });
        for (const key of ['wader', 'wader', 'eel', 'eel', 'creel', 'lamplighter']) for (let i = 0; i < Math.max(1, Math.round(this.rate / 2)); i++) this.queue.push(key);
        return;
      }
    }
    super.hurtDrowned(z, dmg, by, head, how);
    if (z.key === 'keeper' && z.hp <= 0) {
      this.keeperDead = true; this.keeper = null; this.phase = 'go'; this.quiet = 12; this.queue = [];
      this.say('weir.last');
      this.out.all({ k: 'fallen' });
    }
  }

  warded(z) {
    for (const o of this.drowned.values()) if (o.key === 'lamplighter' && o !== z && !o.asleep && Math.hypot(o.x - z.x, o.y - z.y, o.z - z.z) < DROWNED.lamplighter.aura) return true;
    return false;
  }

  tickDrowned(z, dt) {
    let near = null, nd = Infinity;
    for (const p of this.players.values()) if (canUse(p)) { const d = flat(p.body, z) + Math.abs(p.body.y - z.y) * 2; if (d < nd) { nd = d; near = p; } }
    if (z.asleep) {
      if (near && (nd < 6 || (nd < 16 && near.firedAt !== undefined && this.time - near.firedAt < 0.3)) && canSee({ x: z.x, y: z.y + 1.4, z: z.z }, eyeOf(near.body))) {
        z.asleep = false;
        for (const o of this.drowned.values()) if (o.asleep && flat(o, z) < 8) o.asleep = false; // it groans, and the next one hears
      } else return;
    }
    const def = DROWNED[z.key];
    if (def.keep && near && this.stun <= 0 && nd < def.keep && nd > 3 && canSee({ x: z.x, y: z.y + 1.4, z: z.z }, eyeOf(near.body))) {
      // near enough: stand off and let the others do the walking
      z.yaw = Math.atan2(-(near.body.x - z.x), -(near.body.z - z.z));
      z.idle = 0; z.ix = z.x; z.iz = z.z;
      z.vx = z.vz = 0;
      if (def.lob && (z.lobT = (z.lobT ?? 0.8) - dt) <= 0) { z.lobT = def.lob * rand(0.85, 1.2); this.throwMud(z, near); }
      return;
    }
    super.tickDrowned(z, dt);
    if (z.key === 'keeper' && this.keeper && !this.drowned.has(z.id)) { // she got nowhere: under, and up again nearer to somebody
      this.queue = this.queue.filter((key) => key !== 'keeper');
      Object.assign(this.keeper, { id: 0, t: 3, left: z.hp / z.maxHp });
      this.out.all({ k: 'sink', id: z.id, x: r2(z.x), y: r2(z.y), z: r2(z.z), n: this.keeper.sinks });
    }
  }

  throwMud(z, p) {
    const t = STORY.slick.flight, x = p.body.x + p.body.vx * 0.5 + rand(-0.6, 0.6), zz = p.body.z + p.body.vz * 0.5 + rand(-0.6, 0.6), y = Math.max(BED_Y, floorUnder(x, p.body.y + 0.6, zz));
    this.lobs.push({ x, y, z: zz, t });
    this.out.all({ k: 'lob', id: z.id, a: [r2(z.x), r2(z.y + 1.9), r2(z.z)], b: [r2(x), r2(y), r2(zz)] });
  }

  tickMud(dt) {
    const S = STORY.slick;
    for (const l of this.lobs) if ((l.t -= dt) <= 0) this.slicks.push({ id: this.nextId++, x: l.x, y: l.y, z: l.z, t: S.life });
    this.lobs = this.lobs.filter((l) => l.t > 0);
    for (const s of this.slicks) s.t -= dt;
    this.slicks = this.slicks.filter((s) => s.t > 0);
    if ((this.mudT = (this.mudT ?? 0) - dt) > 0) return;
    this.mudT = 0.5;
    for (const p of this.players.values()) if (canUse(p) && this.inMud(p.body)) this.hurt(p, S.dmg * 0.5 * this.diff.zdmg, null, 'tide');
  }
  inMud(b) { return this.slicks.some((s) => flat(b, s) < STORY.slick.r && Math.abs(b.y - s.y) < 0.8); }
  speedOf(p, sprint) { return super.speedOf(p, sprint) * (this.slicks.length && this.inMud(p.body) ? STORY.slick.slow : 1); }

  // ---------------------------------------------------------------- bots
  /** Whether this person has stayed on the spot for a while. */
  idle(p) {
    const a = (p.stood ||= { x: p.body.x, z: p.body.z, t: this.time });
    if (flat(a, p.body) > 1.5) p.stood = { x: p.body.x, z: p.body.z, t: this.time };
    return this.time - p.stood.t > STORY.idle;
  }
  inReach(s) { return s.part === this.at || s.part === this.at - 1; }
  orders(p) {
    if (this.phase === 'end') return null;
    const team = [...this.players.values()], lead = team.find((q) => !q.bot && canUse(q) && !this.idle(q));
    const [x0, z0, x1, z1] = this.zone, d = this.device, i = team.indexOf(p);
    if (this.phase === 'hold') { // spread out over the holdout
      if (this.stage.devices) return { key: `h${this.wheel}${i}`, x: -44.4, y: d.y, z: d.z + ((i % 4) - 1.5) * 2.2, r: 1.2 };
      const a = [[0.2, 0.2], [0.8, 0.8], [0.8, 0.2], [0.2, 0.8]][i % 4], n = this.nav.nodeAt(x0 + (x1 - x0) * a[0], 0, z0 + (z1 - z0) * a[1]);
      return n < 0 ? { key: `h${this.at}`, x: d.x, y: d.y, z: d.z, r: 4 } : { key: `h${this.at}${i % 4}`, x: this.nav.X[n], y: this.nav.Y[n], z: this.nav.Z[n], r: 1.6 };
    }
    if (lead) return null; // stay with them
    if (this.phase === 'boss') return { key: `b${i}`, x: -44.4, y: 3, z: (i % 4) * 3 - 5, r: 1.5 };
    // nobody to follow, or they have stood still for a while: go and do it, which also brings back the fallen
    const s = this.stage.devices ? { x: d.x + 1.2, z: d.z } : { x: d.x, z: d.z + (d.kind === 'pump' ? 1.4 : 1.1) };
    return { key: `d${this.at}${this.wheel}`, ...s, y: d.y, r: 1.4, work: this.quiet < 6 };
  }

  // ---------------------------------------------------------------- snapshots
  snapshot() {
    const s = super.snapshot(), all = [...this.drowned.values()], boss = this.keeper;
    all.forEach((z, i) => s.z[i].push((z.asleep ? 1 : 0) | (z.key !== 'lamplighter' && this.warded(z) ? 2 : 0)));
    s.n[1] = 0;
    // holdout, phase, how far the work is, is anyone inside, gates open, tries left, wheel, the keeper's strength (-1: not here)
    s.c = [this.at, ['go', 'hold', 'boss', 'end'].indexOf(this.phase), r2(this.work_), this.phase === 'hold' ? (this.held ? (this.crowded ? 2 : 1) : 0) : 1, this.gates, this.tries, this.wheel, boss ? r2(boss.left) : -1];
    if (this.slicks.length) s.m = this.slicks.map((m) => [m.id, r2(m.x), r2(m.y), r2(m.z), r2(m.t)]);
    return s;
  }
}
