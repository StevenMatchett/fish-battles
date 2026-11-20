// Server-side buddy bots: each one plays a seat like a sensible new player would. Builds its
// role's towers on spots that cover a lot of path, upgrades, fires its ability when it'll
// matter, picks power-ups and votes, then hits Ready. Its body walks to a post overlooking the
// path and shoots whatever comes near.
import { ROLES, ROLE, TOWERS, ENEMIES, CARDS, PLAYER } from '../shared/constants.js';
import { TILE, buildCost, upgradeCost, moveWithCollision } from '../shared/rules.js';
import { random } from './util.js';

const coverageCache = new Map(); // `${map}:${range}` -> Float32Array per tile

/** How much path lies within `range` of each tile (0 for non-sand tiles). */
function coverage(map, range) {
  const key = `${map.key}:${range.toFixed(1)}`;
  let c = coverageCache.get(key);
  if (c) return c;
  c = new Float32Array(map.w * map.h);
  const rr = range * range;
  for (let y = 0; y < map.h; y++) {
    for (let x = 0; x < map.w; x++) {
      if (map.grid[y * map.w + x] !== TILE.SAND) continue;
      let n = 0;
      for (let py = Math.max(0, Math.floor(y - range)); py <= Math.min(map.h - 1, Math.ceil(y + range)); py++) {
        for (let px = Math.max(0, Math.floor(x - range)); px <= Math.min(map.w - 1, Math.ceil(x + range)); px++) {
          const t = map.grid[py * map.w + px];
          if ((t === TILE.PATH || t === TILE.SPAWN) && (px - x) ** 2 + (py - y) ** 2 <= rr) n++;
        }
      }
      c[y * map.w + x] = n;
    }
  }
  coverageCache.set(key, c);
  return c;
}

export class BotBrain {
  constructor(role) {
    this.role = role;
    this.t = random() * 0.6;
    this.patience = 0; // seconds spent in a build phase with nothing to do
  }

  tick(dt, g, body) {
    if (body) this.tickBody(dt, g, body);
    this.t -= dt;
    if (this.t > 0) return;
    const step = 0.45 + random() * 0.35;
    this.t = step;
    const seat = g.seats.get(this.role);
    if (!seat || g.phase === 'over') return;
    if (g.phase === 'build') {
      if (seat.offer && !seat.picked) return void g.pick(this.role, this.pickCard(seat));
      if (g.boonOffer && seat.vote < 0) g.vote(this.role, Math.floor(random() * g.boonOffer.length));
      const did = this.spend(g, seat, true);
      if (!did) {
        this.patience += step;
        if (this.patience > 1.5) g.setReady(this.role, true);
      } else this.patience = 0;
      return;
    }
    this.patience = 0;
    this.useAbility(g, seat);
    if (random() < 0.5) this.spend(g, seat, false);
  }

  /** Walk to a post next to the path, then hold it and shoot. */
  tickBody(dt, g, p) {
    if (p.down) { this.post = null; return; }
    if (!this.post || this.stuck > 2) {
      this.post = this.pickPost(g);
      this.stuck = 0;
    }
    // nothing to shoot for a while: go stand beside the enemy closest to the Heart
    const range = ROLES[this.role].weapon.range * 0.8;
    const near = g.enemies.some((e) => (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < range * range);
    this.idle = near || g.phase !== 'wave' ? 0 : (this.idle || 0) + dt;
    if (this.idle > 3 && g.enemies.length) {
      this.idle = 0;
      let lead = g.enemies[0];
      for (const e of g.enemies) if (e.path.len - e.d < lead.path.len - lead.d) lead = e;
      const side = this.role % 2 ? 1.5 : -1.5;
      const dir = lead.dir || 0;
      this.post = { x: Math.min(g.map.w - 0.5, Math.max(0.5, lead.x - Math.sin(dir) * side)), y: Math.min(g.map.h - 0.5, Math.max(0.5, lead.y + Math.cos(dir) * side)) };
    }
    const dx = this.post.x - p.x, dy = this.post.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.4) {
      const step = Math.min(d, PLAYER.speed * dt);
      const n = moveWithCollision(g.map, p.x, p.y, (dx / d) * step, (dy / d) * step, g.towers.values());
      this.stuck = Math.hypot(n.x - p.x, n.y - p.y) < step * 0.3 ? (this.stuck || 0) + dt : 0;
      p.x = n.x; p.y = n.y;
      p.yaw = Math.atan2(dx, dy);
    }
    g.botShoot(p);
  }

  /** A sand tile beside the path, roughly spread out between bots (by role). */
  pickPost(g) {
    const map = g.map;
    const path = map.paths[this.role % map.paths.length];
    const d = path.len * (0.25 + ((this.role * 0.13 + Math.random() * 0.2) % 0.6));
    let acc = 0;
    for (let s = 1; s < path.pts.length; s++) {
      const a = path.pts[s - 1], b = path.pts[s];
      const len = path.seg[s] - path.seg[s - 1];
      if (acc + len >= d) {
        const t = (d - acc) / len;
        const px = a.x + (b.x - a.x) * t, py = a.y + (b.y - a.y) * t;
        // step sideways off the trench
        const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
        for (const side of [1.4, -1.4, 2.4, -2.4]) {
          const x = px + nx * side, y = py + ny * side;
          if (map.grid[Math.floor(y) * map.w + Math.floor(x)] === TILE.SAND) return { x, y };
        }
        return { x: px, y: py };
      }
      acc += len;
    }
    return { x: map.heart.x + 0.5, y: map.heart.y + 2 };
  }

  pickCard(seat) {
    // prefer cards for its own role; otherwise whatever
    const own = seat.offer.map((k, i) => [k, i]).filter(([k]) => CARDS[k].role === this.role);
    if (own.length && random() < 0.75) return own[Math.floor(random() * own.length)][1];
    return Math.floor(random() * seat.offer.length);
  }

  nextTowerKey(g) {
    const mine = [...g.towers.values()].filter((t) => t.role === this.role);
    const n = (k) => mine.filter((t) => t.key === k).length;
    switch (this.role) {
      case ROLE.BUILDER: return g.wave >= 1 && n('urchin') < Math.floor(n('popper') / 3) ? 'urchin' : 'popper';
      case ROLE.STRIKER: return n('cannon') <= n('harpoon') ? 'cannon' : 'harpoon';
      case ROLE.STINGER: return n('zap') && n('bubble') < Math.ceil(n('zap') / 2) ? 'bubble' : 'zap';
      case ROLE.BANKER: return g.wave < 11 && n('oyster') < Math.min(4, 1 + Math.floor(g.wave / 2)) ? 'oyster' : 'ink';
      case ROLE.MEDIC: return n('anemone') && n('kelp') < Math.ceil(n('anemone') / 3) ? 'kelp' : 'anemone';
      case ROLE.CAPTAIN: return n('conch') < Math.floor(g.towers.size / 7) ? 'conch' : 'puffer';
      default: return ROLES[this.role].towers[0];
    }
  }

  spotFor(g, key) {
    const map = g.map;
    const def = TOWERS[key];
    const taken = new Set([...g.towers.values()].map((t) => t.y * map.w + t.x));
    for (const w of g.walls) taken.add(w.y * map.w + w.x);
    let best = null, bestScore = -Infinity;
    if (def.onPath) {
      for (const p of map.paths) {
        // somewhere in the back half of the path, away from the spawn
        for (let i = 0; i < 12; i++) {
          const d = p.len * (0.35 + random() * 0.55);
          let acc = 0;
          for (let s = 1; s < p.pts.length; s++) {
            const a = p.pts[s - 1], b = p.pts[s];
            const len = p.seg[s] - p.seg[s - 1];
            if (acc + len >= d) {
              const tt = (d - acc) / len;
              const x = Math.floor(a.x + (b.x - a.x) * tt), y = Math.floor(a.y + (b.y - a.y) * tt);
              const idx = y * map.w + x;
              if (map.grid[idx] === TILE.PATH && !taken.has(idx)) return { x, y };
              break;
            }
            acc += len;
          }
        }
      }
      return null;
    }
    const cov = coverage(map, Math.max(1, def.range));
    const towers = [...g.towers.values()];
    for (let y = 0; y < map.h; y++) {
      for (let x = 0; x < map.w; x++) {
        const idx = y * map.w + x;
        if (map.grid[idx] !== TILE.SAND || taken.has(idx)) continue;
        let score;
        if (def.kind === 'income') score = -cov[idx] - Math.hypot(x - map.heart.x, y - map.heart.y) * 0.05;
        else if (def.kind === 'buff' || def.kind === 'support') {
          const rr = def.range ** 2;
          score = towers.filter((t) => (t.x - x) ** 2 + (t.y - y) ** 2 <= rr && t.key !== key).length * 3 + cov[idx] * 0.2;
        } else score = cov[idx];
        score += random() * 1.2;
        if (score > bestScore) { bestScore = score; best = { x, y }; }
      }
    }
    return best;
  }

  /** Build or upgrade something. Returns true if pearls were spent. */
  spend(g, seat, building) {
    const key = this.nextTowerKey(g);
    const cost = buildCost(key, this.role, seat.mods, g.team);
    const mine = [...g.towers.values()].filter((t) => t.role === this.role);
    const want = 3 + g.wave * 0.9;
    const tryBuild = () => {
      if (seat.pearls < cost) return false;
      const spot = this.spotFor(g, key);
      return !!spot && !g.build(this.role, key, spot.x, spot.y);
    };
    if (mine.length < want && tryBuild()) return true;
    // upgrade: own towers (the builder helps everyone), cheapest first, damage dealers first
    const pool = this.role === ROLE.BUILDER ? [...g.towers.values()] : mine;
    let best = null, bestCost = Infinity;
    for (const t of pool) {
      const c = upgradeCost(t.key, t.level, this.role, seat.mods, g.team);
      if (c == null || c > seat.pearls) continue;
      const weight = TOWERS[t.key].kind === 'income' ? 1.4 : 1;
      if (c * weight < bestCost) { bestCost = c * weight; best = t; }
    }
    if (best && !g.upgrade(this.role, best.id)) return true;
    if (building && mine.length < 30 && tryBuild()) return true;
    return false;
  }

  /** Densest spot of enemies (centered on an enemy) within radius r. */
  cluster(g, r) {
    let best = null, bestN = 0;
    const rr = r * r;
    for (const e of g.enemies) {
      let n = e.def.boss ? 6 : 0;
      for (const o of g.enemies) if ((o.x - e.x) ** 2 + (o.y - e.y) ** 2 <= rr) n += 1;
      if (n > bestN) { bestN = n; best = e; }
    }
    return { e: best, n: bestN };
  }

  useAbility(g, seat) {
    if (seat.cd > 0 || !g.enemies.length) return;
    const ab = ROLES[this.role].ability;
    switch (ab.key) {
      case 'wall': {
        // in front of the enemy closest to the Heart
        let lead = null;
        for (const e of g.enemies) if (!lead || e.path.len - e.d < lead.path.len - lead.d) lead = e;
        if (!lead || lead.d > lead.path.len - 2) return;
        const ahead = Math.min(lead.path.len - 1, lead.d + 1.5);
        const p = pointOn(lead.path, ahead);
        g.ability(this.role, p.x, p.y);
        break;
      }
      case 'charge':
      case 'whirl': {
        const { e, n } = this.cluster(g, ab.radius);
        if (e && n >= 4) g.ability(this.role, e.x, e.y);
        break;
      }
      case 'payday':
        g.ability(this.role, 0, 0);
        break;
      case 'mend': {
        const broken = [...g.towers.values()].filter((t) => t.broken).length;
        if (g.heart < g.heartMax * 0.75 || broken >= 2) g.ability(this.role, 0, 0);
        break;
      }
      case 'rally':
        if (g.enemies.length >= 8 || g.enemies.some((e) => ENEMIES[e.type].boss)) g.ability(this.role, 0, 0);
        break;
      default:
        break;
    }
  }
}

function pointOn(path, d) {
  for (let i = 1; i < path.pts.length; i++) {
    if (path.seg[i] >= d) {
      const a = path.pts[i - 1], b = path.pts[i];
      const t = (d - path.seg[i - 1]) / (path.seg[i] - path.seg[i - 1] || 1);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
  }
  return path.pts[path.pts.length - 1];
}
