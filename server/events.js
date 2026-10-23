// Random tank events: feeding time, the cat, shark visit, bubble rush, golden flake.
import {
  EVENT, EVENT_INTERVAL, EVENT_FIRST_DELAY, CAT, BUBBLE_RUSH, FOOD_KIND, TANK, FISH_TYPE, SHARK,
} from '../shared/constants.js';
import { rand, pick, clamp } from './util.js';

// Optional overrides for testing only (e.g. FB_EVENT_INTERVAL=10 node server/index.js).
const envNum = (k, d) => (Number.isFinite(Number(process.env[k])) && process.env[k] !== '' && process.env[k] !== undefined ? Number(process.env[k]) : d);
const INTERVAL = envNum('FB_EVENT_INTERVAL', EVENT_INTERVAL);
const FIRST_DELAY = envNum('FB_EVENT_FIRST_DELAY', EVENT_FIRST_DELAY);
const JITTER = Math.min(15, INTERVAL / 3);

const FEEDING = { duration: 6, base: 30, perPlayer: 5, spread: 12 };
const MIN_TIME_LEFT = 6; // don't start events in the last few seconds
const HALF_W = TANK.W / 2;

export class EventDirector {
  constructor(world) {
    this.w = world;
    this.nextAt = FIRST_DELAY;
    this.last = null;
    this.feeding = null; // { until, rate, acc, x }
    this.cat = null; // { strikeAt, x }
    this.bubbleUntil = -1;
    this.fired = {}; // kind -> count (stats/debug)
  }

  get speedMult() {
    return this.w.time < this.bubbleUntil ? BUBBLE_RUSH.speedMult : 1;
  }

  update(dt) {
    const w = this.w;
    const t = w.time;
    if (t >= this.nextAt) {
      this.nextAt = t + INTERVAL + rand(-JITTER, JITTER);
      if (w.room.timeLeft > MIN_TIME_LEFT) this.trigger(this._pickKind());
    }
    if (this.feeding) {
      const f = this.feeding;
      f.acc += f.rate * dt;
      while (f.acc >= 1) {
        f.acc -= 1;
        const r = Math.random();
        const kind = r < 0.08 ? FOOD_KIND.GOLDEN : r < 0.3 ? FOOD_KIND.SHRIMP : FOOD_KIND.PELLET;
        w.spawnFood(kind, f.x + rand(-FEEDING.spread, FEEDING.spread), TANK.H - rand(0.3, 2));
      }
      if (t >= f.until) this.feeding = null;
    }
    if (this.cat && t >= this.cat.strikeAt) {
      const { x } = this.cat;
      this.cat = null;
      w.room.broadcast({ t: 'event', kind: 'cat_strike', x: round2(x), width: CAT.width });
      w.catStrike(x, CAT.width, CAT.damage);
    }
  }

  _pickKind() {
    const sharkAlive = this.w.fish.some((f) => f.alive && f.type === FISH_TYPE.SHARK);
    const options = Object.values(EVENT).filter((k) => k !== this.last && !(k === EVENT.SHARK && sharkAlive));
    return pick(options);
  }

  trigger(kind) {
    const w = this.w;
    const t = w.time;
    this.last = kind;
    this.fired[kind] = (this.fired[kind] || 0) + 1;
    switch (kind) {
      case EVENT.FEEDING_TIME: {
        const n = FEEDING.base + FEEDING.perPlayer * w.room.activeCount;
        const x = rand(-HALF_W + FEEDING.spread + 2, HALF_W - FEEDING.spread - 2);
        this.feeding = { until: t + FEEDING.duration, rate: n / FEEDING.duration, acc: 0, x };
        w.room.broadcast({ t: 'event', kind, duration: FEEDING.duration, x: round2(x) });
        break;
      }
      case EVENT.CAT: {
        // Aim near a random living leader for maximum drama.
        const leaders = w.fish.filter((f) => f.alive && f.type === FISH_TYPE.LEADER);
        let x = leaders.length ? pick(leaders).x + rand(-4, 4) : rand(-HALF_W, HALF_W);
        x = clamp(x, -HALF_W + CAT.width / 2, HALF_W - CAT.width / 2);
        this.cat = { strikeAt: t + CAT.warnTime, x };
        w.room.broadcast({ t: 'event', kind, x: round2(x), width: CAT.width, warn: CAT.warnTime });
        break;
      }
      case EVENT.SHARK: {
        const dir = Math.random() < 0.5 ? 1 : -1;
        const y = rand(SHARK.radius + 5, TANK.H - SHARK.radius - 4);
        const s = w.spawnShark(dir, y);
        w.room.broadcast({ t: 'event', kind, dir, y: round2(y), id: s.id });
        break;
      }
      case EVENT.BUBBLE_RUSH: {
        this.bubbleUntil = t + BUBBLE_RUSH.duration;
        w.room.broadcast({ t: 'event', kind, duration: BUBBLE_RUSH.duration });
        break;
      }
      case EVENT.GOLDEN_FLAKE: {
        const x = rand(-4, 4);
        w.spawnFood(FOOD_KIND.MEGA, x, TANK.H - 0.5, { force: true });
        w.room.broadcast({ t: 'event', kind, x: round2(x) });
        break;
      }
    }
  }
}

const round2 = (v) => Math.round(v * 100) / 100;
