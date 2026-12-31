// Drives one bot body: wander between landmarks, notice enemies, turn towards them, and shoot like a
// person (reaction time, aim error, bursts). Bots use the same movement, weapons and shop as humans.
import { WEAPONS, STAND, CROUCH, PRONE, DROWNED, NIGHT, CLASSES, angDiff } from '../shared/constants.js';
import { STATIONS } from '../shared/map.js';
import { stepBody, setStance, eyeOf, canSee } from '../shared/physics.js';
import { canUse } from './game.js';
import { rand, random, clamp } from './util.js';

const PREFER = { warden: 22, wasp: 9, anvil: 24, knocker: 5, heron: 38, pip: 10 };

export class BotBrain {
  constructor() {
    this.goal = -1;
    this.flow = null;
    this.look = 0;
    this.think = 0;
    this.target = null;
    this.seen = 0; // seconds the target has been in view
    this.lost = 99;
    this.err = { yaw: 0, pitch: 0, t: 0 };
    this.strafe = 0;
    this.strafeT = 0;
    this.stanceT = 0;
    this.stance = STAND;
    this.lean = 0;
    this.burst = 0;
    this.rest = 0;
    this.stuck = 0;
    this.fieldT = 0;
    this.seq = 0;
    this.post = null; // upstairs window being held, and for how much longer
  }

  tick(dt, game, p) {
    if (!p) return;
    if (!p.alive) { this.target = null; this.flow = null; this.goal = -1; this.post = null; return; }
    const b = p.body;
    if (p.down) { stepBody(b, { x: 0, z: 0 }, 0, false, 0, dt); return; }
    this.think -= dt;
    if (this.think <= 0) { this.think = 0.15 + random() * 0.1; this.perceive(game, p); }
    // nothing left to shoot with: break off and go shopping
    const dry = game.night && p.scrap >= 250 && p.guns.every((x) => x.ammo + x.reserve === 0);
    if (!this.valid(this.target) || dry) this.target = null;

    const g = game.gun(p), w = WEAPONS[g.key];
    let wish = { x: 0, z: 0 }, sprint = false, jump = false;
    let stance = STAND, lean = 0;
    p.ads = false;
    p.reviving = p.reviving ?? -1;

    if (this.target) {
      const tb = this.target.body || this.target;
      const eye = eyeOf(b);
      const scale = this.target.key ? DROWNED[this.target.key].scale : 1;
      const te = this.target.key ? { x: tb.x, y: tb.y + 1.25 * scale, z: tb.z } : eyeOf(tb);
      const aimY = this.target.key ? te.y : te.y - (tb.stance === PRONE ? 0.02 : 0.28);
      const dx = te.x - eye.x, dz = te.z - eye.z, d = Math.hypot(dx, dz) || 0.01;
      this.err.t -= dt;
      if (this.err.t <= 0) {
        const k = game.diff.spread * (1 + 0.6 * (Math.hypot(tb.vx, tb.vz) > 2 ? 1 : 0)) * (this.seen < 1 ? 1.4 : 0.8);
        this.err = { yaw: (random() + random() - 1) * k, pitch: (random() + random() - 1) * k * 0.7, t: rand(0.2, 0.5) };
      }
      const yaw = Math.atan2(-dx, -dz) + this.err.yaw, pitch = Math.atan2(aimY - eye.y, d) + this.err.pitch;
      const turn = game.diff.turn * dt;
      const dy = angDiff(yaw, b.yaw);
      b.yaw += clamp(dy, -turn, turn);
      b.pitch += clamp(pitch - b.pitch, -turn, turn);
      const visible = this.lost < 0.35;
      if (visible) this.seen += dt; else this.lost += dt;
      p.ads = d > 8 && !w.pellets;

      // feet
      this.strafeT -= dt;
      if (this.strafeT <= 0) { this.strafeT = rand(0.5, 1.6); this.strafe = random() < 0.35 ? 0 : random() < 0.5 ? -1 : 1; this.lean = random() < 0.4 ? (random() < 0.5 ? -1 : 1) : 0; }
      const f = { x: -Math.sin(b.yaw), z: -Math.cos(b.yaw) }, r = { x: Math.cos(b.yaw), z: -Math.sin(b.yaw) };
      if (this.target.key) {
        const back = d < 5.5 ? -1 : d > 22 ? 0.6 : 0;
        wish = { x: f.x * back + r.x * this.strafe * 0.5, z: f.z * back + r.z * this.strafe * 0.5 };
        sprint = d < 3;
      } else {
        const want = PREFER[g.key];
        this.stanceT -= dt;
        if (this.stanceT <= 0) {
          this.stanceT = rand(1, 3);
          const x = random();
          this.stance = d > 18 && x < (CLASSES[p.cls].key === 'gunner' ? 0.5 : 0.12) ? PRONE : d > 9 && x < 0.55 ? CROUCH : STAND;
        }
        stance = this.stance;
        const push = d > want * 1.6 ? 0.8 : d < want * 0.4 && !w.pellets ? -0.5 : 0;
        const side = stance === STAND ? this.strafe : this.strafe * 0.4;
        wish = { x: f.x * push + r.x * side, z: f.z * push + r.z * side };
        if (stance !== STAND || !this.strafe) lean = this.lean;
        if (this.post && this.goal === 'post' && this.flow[game.nav.nodeAt(b.x, b.y, b.z)] < 10) { // at a window: stay up and stay put
          wish = { x: 0, z: 0 }; stance = STAND; lean = 0;
        }
      }
      if (!visible && this.lost > 0.35) wish = this.follow(game, p, dt, tb);

      // hands
      this.rest -= dt;
      if (g.ammo <= 0) {
        if (g.reserve > 0 && !(p.cur === 0 && d < 12 && p.guns[1]?.ammo > 0)) game.reload(p);
        else game.select(p, 1 - p.cur);
      } else if (visible && this.seen > game.diff.react && Math.abs(dy) < (w.pellets ? 0.12 : 0.09) + 0.4 / d && this.rest <= 0 && d < w.far * 1.3) {
        if (game.fire(p, { seq: this.seq++, yaw: b.yaw, pitch: b.pitch })) {
          if (++this.burst > (w.auto ? rand(4, 12) * (this.target.key ? 2 : 1) : 1)) { this.burst = 0; this.rest = w.auto ? rand(0.15, 0.5) : rand(0.03, 0.22); }
        }
      }
      if (d < 1.7) game.melee(p);
      if (visible && p.nades > 0 && d > 9 && d < 22 && random() < dt * 0.06) game.throwNade(p, b.yaw, clamp(d / 45, 0.05, 0.5));
      if (this.lost > 4) this.target = null;
    } else {
      this.seen = 0;
      if (p.cur !== 0 && (p.guns[0].ammo > 0 || p.guns[0].reserve > 0)) game.select(p, 0);
      else if (g.ammo < w.mag * 0.5) game.reload(p);
      wish = this.travel(game, p, dt);
      const m = Math.hypot(wish.x, wish.z);
      if (m > 0.1) {
        const yaw = Math.atan2(-wish.x, -wish.z);
        b.yaw += clamp(angDiff(yaw, b.yaw), -5 * dt, 5 * dt);
        sprint = this.sprintNow && Math.abs(angDiff(yaw, b.yaw)) < 0.5;
      } else {
        this.look -= dt;
        if (this.look <= 0) { this.look = rand(0.8, 2); this.lookYaw = b.yaw + rand(-1.4, 1.4); }
        b.yaw += clamp(angDiff(this.lookYaw ?? b.yaw, b.yaw), -2 * dt, 2 * dt);
      }
      b.pitch += clamp(-b.pitch, -2 * dt, 2 * dt);
    }

    if (p.reviving >= 0) { wish = { x: 0, z: 0 }; stance = CROUCH; }
    const px = b.x, pz = b.z, len = Math.hypot(wish.x, wish.z);
    if (len > 1) { wish.x /= len; wish.z /= len; }
    if (len > 0.3 && this.stuck > 0.5) { jump = true; this.stuck = 0; this.goal = -1; }
    setStance(b, stance);
    p.sprint = sprint && len > 0.5 && b.stance === STAND;
    const speed = game.speedOf(p, p.sprint) * (p.ads ? 0.7 : 1);
    stepBody(b, wish, speed, jump, p.sprint ? 0 : lean, dt);
    this.stuck = len > 0.3 && Math.hypot(b.x - px, b.z - pz) < speed * dt * 0.15 ? this.stuck + dt : 0;
  }

  valid(t) {
    return t && (t.key ? t.hp > 0 : t.alive && !t.down);
  }

  perceive(game, p) {
    const eye = eyeOf(p.body), b = p.body;
    const f = { x: -Math.sin(b.yaw), z: -Math.cos(b.yaw) };
    let best = null, bs = Infinity;
    const consider = (t, tb, ty) => {
      const dx = tb.x - eye.x, dz = tb.z - eye.z, d = Math.hypot(dx, dz);
      if (d > 75) return;
      const cos = (dx * f.x + dz * f.z) / (d || 1);
      const loud = t.firedAt !== undefined && game.time - t.firedAt < 0.4;
      const hears = d < (t.key ? 9 : t.sprint ? 9 : 4) || (loud && d < 30) || (p.lastHurtBy === t.slot && p.hurtT < 1);
      if (cos < 0.35 && !hears) return;
      // lying in the grass far away is hard to spot
      if (tb.stance === PRONE && d > 30 && !loud && random() < 0.85) return;
      if (t.asleep && d > 14) return;
      const s = d * (cos < 0.35 ? 1.6 : 1) * (t === this.target ? 0.7 : 1) * (t.key === 'eel' ? 0.75 : t.key === 'lamplighter' ? 0.5 : t.key === 'elver' ? 0.8 : 1);
      if (s >= bs) return;
      if (!canSee(eye, { x: tb.x, y: ty, z: tb.z }) && !canSee(eye, t.key ? { x: tb.x, y: tb.y + 0.8, z: tb.z } : eyeOf(tb))) return;
      bs = s; best = t;
    };
    for (const q of game.players.values()) if (q.alive && !q.down && !game.friendly(p, q) && q.shield <= 0) consider(q, q.body, q.body.y + q.body.eyeH * 0.7);
    for (const z of game.drowned.values()) consider(z, z, z.y + 1.5);
    if (best) {
      if (best !== this.target) this.seen = best.key ? game.diff.react * 0.6 : 0;
      this.target = best;
      this.lost = 0;
    } else if (this.target && this.lost < 0.35) this.lost = 0.36;
  }

  /** Head for where the target went. */
  follow(game, p, dt, tb) {
    this.fieldT -= dt;
    if (this.fieldT <= 0 || !this.flow || this.goal !== -2) {
      this.fieldT = 1.5;
      this.goal = -2;
      this.flow = game.nav.field([game.nav.nodeAt(tb.x, tb.y, tb.z)]);
    }
    return this.step(game, p);
  }

  /** Pick somewhere to be when nothing is happening. */
  travel(game, p, dt) {
    const { nav } = game;
    const b = p.body;
    if (game.night) {
      const fallen = [...game.players.values()].filter((q) => q.down && ![...game.players.values()].some((o) => o !== p && o.reviving === q.slot))
        .sort((u, v) => dist(u.body, b) - dist(v.body, b))[0];
      if (fallen) {
        this.sprintNow = true;
        if (dist(fallen.body, b) < NIGHT.reviveRange - 0.3) { game.setRevive(p, true); return { x: 0, z: 0 }; }
        return this.errand(game, p, dt, `r${fallen.slot}`, fallen.body);
      }
      const shop = this.shopping(game, p);
      if (shop) {
        this.sprintNow = true;
        const s = STATIONS[shop.i];
        if (dist(s, b) < NIGHT.useRange - 0.5 && Math.abs(s.y - b.y) < 1) { game.buy(p, shop.i); return { x: 0, z: 0 }; }
        return this.errand(game, p, dt, `s${shop.i}`, s);
      }
      const post = game.orders(p);
      if (post) {
        if (dist(post, b) < post.r && Math.abs(post.y - b.y) < 1.2) { if (post.work) game.work(p); return { x: 0, z: 0 }; }
        this.sprintNow = dist(post, b) > 9;
        return this.errand(game, p, dt, post.key, post);
      }
      // otherwise stay near a human, if there is one
      const boss = [...game.players.values()].find((q) => !q.bot && canUse(q));
      if (boss && dist(boss.body, b) > 9) { this.sprintNow = dist(boss.body, b) > 16; return this.errand(game, p, dt, `f${boss.slot}`, boss.body); }
      if (boss || (game.prep <= 0 && !game.drowned.size)) return { x: 0, z: 0 };
    }
    const at = nav.nodeAt(b.x, b.y, b.z);
    if (this.post && this.goal !== 'post') this.post = null; // a fight led us away
    if (this.post && this.flow[at] < 8) { // watch the street for a while, then move on
      this.lookYaw = this.post.yaw + Math.sin(game.time * 0.7 + p.slot) * 0.6; this.look = 1;
      if ((this.post.t -= dt) > 0) return { x: 0, z: 0 };
      this.post = null; this.goal = -1;
    }
    if (this.post && this.flow[at] < 65535 && (this.goalT -= dt) > 0) return this.step(game, p);
    if (typeof this.goal !== 'number' || this.goal < 0 || !this.flow || this.flow[at] < 15 || (this.goalT -= dt) <= 0) {
      this.post = null;
      if (!game.night && nav.posts.length && random() < 0.16) {
        const w = nav.posts[Math.floor(random() * nav.posts.length)];
        if (dist({ x: nav.X[w.n], y: 3, z: nav.Z[w.n] }, b) < 32) { this.post = { yaw: w.yaw, t: rand(5, 12) }; this.goal = 'post'; this.goalT = 25; this.sprintNow = true; this.flow = nav.field([w.n]); return this.step(game, p); }
      }
      this.goal = Math.floor(random() * nav.marks.length);
      this.goalT = 25;
      if (!game.night && random() < 0.5) { // lean towards the action
        const foes = [...game.players.values()].filter((q) => q.alive && !game.friendly(p, q));
        if (foes.length) {
          const q = foes[Math.floor(random() * foes.length)].body;
          let bd = Infinity;
          nav.marks.forEach((m, i) => { const d = Math.hypot(nav.X[m] - q.x, nav.Z[m] - q.z) + random() * 12; if (d < bd) { bd = d; this.goal = i; } });
        }
      }
      this.flow = nav.markField(this.goal);
      this.sprintNow = random() < 0.65;
    }
    return this.step(game, p);
  }

  errand(game, p, dt, key, to) {
    this.fieldT -= dt;
    if (this.goal !== key || this.fieldT <= 0) {
      this.goal = key;
      this.fieldT = 1.2;
      this.flow = game.nav.field([game.nav.nodeAt(to.x, to.y, to.z)]);
    }
    return this.step(game, p);
  }

  shopping(game, p) {
    const g = p.guns[0], w = WEAPONS[g.key];
    if (g.ammo + g.reserve > 0 && game.prep < 2 && game.drowned.size > 3) return null;
    const find = (key) => {
      let i = -1, bd = Infinity;
      STATIONS.forEach((s, k) => { if (s.key === key && game.inReach(s) && dist(s, p.body) < bd) { bd = dist(s, p.body); i = k; } });
      return i < 0 ? null : { i };
    };
    if (g.reserve < w.reserve * 0.35 && p.scrap >= 250) return find('ammo');
    if (p.armor <= 10 && p.scrap >= 900) return find('vest');
    if (p.forge < NIGHT.forgeMax && p.scrap >= game.priceOf(p, 'forge') + 300) return find('forge');
    return null;
  }

  step(game, p) {
    const { nav } = game, b = p.body;
    const n = nav.nodeAt(b.x, b.y, b.z);
    if (n < 0 || !this.flow) return { x: 0, z: 0 };
    if (this.flow[n] === 65535) { this.goal = -1; return { x: rand(-1, 1), z: rand(-1, 1) }; }
    const a = nav.ahead(this.flow, n, 3);
    const dx = nav.X[a] - b.x, dz = nav.Z[a] - b.z, d = Math.hypot(dx, dz);
    return d < 0.1 ? { x: 0, z: 0 } : { x: dx / d, z: dz / d };
  }
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) + Math.abs(a.y - b.y) * 2;
