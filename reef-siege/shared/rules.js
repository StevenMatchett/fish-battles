// Derived rules shared by server and client: map geometry, tower stats after power-ups,
// prices. Pure functions of the tuning in constants.js.
import { MAPS, MAP_W, MAP_H, TOWERS, LEVEL_DMG, LEVEL_RANGE, LEVEL_RATE, TOWER_HP, ROLE, BUILDER_DISCOUNT, CARDS, BOONS } from './constants.js';

export const TILE = { SAND: 0, PATH: 1, DECOR: 2, HEART: 3, SPAWN: 4 };

// Small seeded RNG so every client scatters the same decor.
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mapCache = new Map();

/**
 * @returns {{key:string, name:string, w:number, h:number, grid:Uint8Array, heart:{x:number,y:number},
 *   paths:{pts:{x:number,y:number}[], seg:number[], len:number}[], decor:{x:number,y:number,kind:number}[]}}
 * Path points are tile centers (x+0.5, y+0.5); seg[i] = cumulative length at point i.
 */
export function buildMap(key) {
  if (mapCache.has(key)) return mapCache.get(key);
  const def = MAPS[key] || MAPS.shallows;
  const w = MAP_W, h = MAP_H;
  const grid = new Uint8Array(w * h);
  const paths = [];
  let heart = null;
  for (const wp of def.paths) {
    const pts = wp.map(([x, y]) => ({ x: x + 0.5, y: y + 0.5 }));
    const seg = [0];
    for (let i = 1; i < pts.length; i++) seg.push(seg[i - 1] + Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y));
    paths.push({ pts, seg, len: seg[seg.length - 1] });
    for (let i = 1; i < wp.length; i++) {
      let [x, y] = wp[i - 1];
      const [tx, ty] = wp[i];
      const dx = Math.sign(tx - x), dy = Math.sign(ty - y);
      grid[y * w + x] = TILE.PATH;
      while (x !== tx || y !== ty) {
        x += dx; y += dy;
        grid[y * w + x] = TILE.PATH;
      }
    }
    const [sx, sy] = wp[0];
    grid[sy * w + sx] = TILE.SPAWN;
    const [hx, hy] = wp[wp.length - 1];
    heart = { x: hx, y: hy };
  }
  grid[heart.y * w + heart.x] = TILE.HEART;
  // the tiles around the Heart stay clear so it reads as a landmark
  const nearHeart = (x, y) => Math.abs(x - heart.x) <= 1 && Math.abs(y - heart.y) <= 1;
  const rnd = mulberry(def.seed);
  const decor = [];
  for (let tries = 0; decor.length < def.decor && tries < 2000; tries++) {
    const x = Math.floor(rnd() * w), y = Math.floor(rnd() * h);
    if (grid[y * w + x] !== TILE.SAND || nearHeart(x, y)) continue;
    grid[y * w + x] = TILE.DECOR;
    decor.push({ x, y, kind: Math.floor(rnd() * 3) }); // 0 rock, 1 coral, 2 kelp
  }
  const m = { key, name: def.name, w, h, grid, heart, paths, decor };
  mapCache.set(key, m);
  return m;
}

export const tileAt = (map, x, y) => (x < 0 || y < 0 || x >= map.w || y >= map.h ? -1 : map.grid[y * map.w + x]);

/** Position along a path at distance d (clamped). */
export function pathPos(path, d, out = { x: 0, y: 0, dir: 0 }) {
  const { pts, seg } = path;
  if (d <= 0) { out.x = pts[0].x; out.y = pts[0].y; out.dir = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x); return out; }
  let i = 1;
  while (i < seg.length - 1 && seg[i] < d) i++;
  const a = pts[i - 1], b = pts[i];
  const segLen = seg[i] - seg[i - 1] || 1;
  const t = Math.min(1, (d - seg[i - 1]) / segLen);
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  out.dir = Math.atan2(b.y - a.y, b.x - a.x);
  return out;
}

// ---------------------------------------------------------------------------------
// Power-up modifiers.
export const emptyMods = () => ({ dmg: {}, rate: {}, range: {}, cost: 0, cd: 0, pow: 0, bounty: 0, wdmg: 0, wrate: 0, hp: 0, sp: {}, cards: {} });
export const emptyTeam = () => ({ dmg: 0, range: 0, cost: 0, cd: 0, slow: 0, shield: 0, regen: 0, heartMax: 0, boons: {} });

export function applyCard(mods, key) {
  const c = CARDS[key];
  if (!c) return;
  mods.cards[key] = (mods.cards[key] || 0) + 1;
  const fx = c.fx;
  for (const k of ['dmg', 'rate', 'range']) if (fx[k]) for (const [t, v] of Object.entries(fx[k])) mods[k][t] = (mods[k][t] || 0) + v;
  for (const k of ['cost', 'cd', 'pow', 'bounty', 'wdmg', 'wrate', 'hp']) if (fx[k]) mods[k] += fx[k];
  if (fx.sp) for (const [t, v] of Object.entries(fx.sp)) mods.sp[t] = (mods.sp[t] || 0) + v;
}

export function applyBoon(team, key) {
  const b = BOONS[key];
  if (!b) return;
  team.boons[key] = (team.boons[key] || 0) + 1;
  for (const k of ['dmg', 'range', 'cost', 'cd', 'slow', 'shield', 'regen', 'heartMax']) if (b.fx[k]) team[k] += b.fx[k];
}

const lv = (arr, level) => (Array.isArray(arr) ? arr[level - 1] : arr);

/** Effective stats of a tower at `level` (1..3) for its owner's mods and the team boons. */
export function towerStats(key, level, mods = emptyMods(), team = emptyTeam()) {
  const t = TOWERS[key];
  const sp = mods.sp;
  const dmgMul = 1 + (mods.dmg[key] || 0) + (mods.dmg.all || 0) + team.dmg;
  const rangeMul = 1 + (mods.range[key] || 0) + (mods.range.all || 0) + team.range;
  const rateMul = (1 + (mods.rate[key] || 0) + (mods.rate.all || 0)) * LEVEL_RATE[level - 1];
  const s = {
    range: t.range ? (t.range + LEVEL_RANGE[level - 1]) * rangeMul : 0,
    dmg: (t.dmg || 0) * LEVEL_DMG[level - 1] * dmgMul,
    cd: t.cd ? t.cd / rateMul : 0,
    hp: TOWER_HP[level - 1] * (t.hpMult || 1),
  };
  if (t.onPath) s.range = t.range; // traps stay on their tile
  if (t.slow) s.slow = Math.min(0.75, lv(t.slow, level) + (sp.slow || 0));
  if (t.chains) s.chains = lv(t.chains, level) + (sp.chains || 0);
  if (t.splash) s.splash = lv(t.splash, level) * (1 + (sp.splash || 0));
  if (t.mark) s.mark = lv(t.mark, level) + (sp.mark || 0);
  if (t.income) s.income = Math.round(lv(t.income, level) * (1 + (sp.income || 0)));
  if (t.heal) s.heal = lv(t.heal, level) * (1 + (sp.heal || 0));
  if (t.heartHeal) s.heartHeal = lv(t.heartHeal, level) + (sp.heartHeal || 0);
  if (t.buff) s.buff = lv(t.buff, level) + (sp.buff || 0);
  if (t.knock) s.knock = lv(t.knock, level) * (1 + (sp.knock || 0));
  if (key === 'popper' && sp.doubleShot) s.shots = 2;
  if (key === 'harpoon' && sp.pierce) s.pierce = 1;
  if (key === 'anemone' && sp.stun) s.stun = sp.stun;
  return s;
}

function priceMul(role, mods, team) {
  return Math.max(0.5, 1 - (role === ROLE.BUILDER ? BUILDER_DISCOUNT : 0) + mods.cost + team.cost);
}
export const buildCost = (key, role, mods = emptyMods(), team = emptyTeam()) => Math.round(TOWERS[key].cost * priceMul(role, mods, team));
/** Cost to go from `level` to level+1 (null at max), paid by `role` (the builder may upgrade anyone's). */
export function upgradeCost(key, level, role, mods = emptyMods(), team = emptyTeam()) {
  const up = TOWERS[key].up[level - 1];
  return up == null ? null : Math.round(up * priceMul(role, mods, team));
}

/** Can `card` still be offered to a seat with these mods? */
export const cardAvailable = (key, mods) => (mods.cards[key] || 0) < CARDS[key].max;

// ---------------------------------------------------------------------------------
// First-person movement: players walk anywhere on the seabed except rocks/coral/kelp tiles,
// the Coral Heart and towers. Axis-separated so you slide along obstacles.
const R = 0.3; // player radius

function solid(map, x, y, towers) {
  if (x < R || y < R || x > map.w - R || y > map.h - R) return true;
  for (const [ox, oy] of [[-R, -R], [R, -R], [-R, R], [R, R]]) {
    const t = tileAt(map, Math.floor(x + ox), Math.floor(y + oy));
    if (t === TILE.DECOR || t === TILE.HEART) return true;
  }
  if (towers) for (const t of towers) if ((t.x + 0.5 - x) ** 2 + (t.y + 0.5 - y) ** 2 < 0.62 ** 2) return true;
  return false;
}

/** Move from (x,y) by (dx,dy), sliding along obstacles. towers: iterable of {x,y} tiles. */
export function moveWithCollision(map, x, y, dx, dy, towers) {
  let nx = x + dx, ny = y;
  if (solid(map, nx, ny, towers)) nx = x;
  ny = y + dy;
  if (solid(map, nx, ny, towers)) ny = y;
  return { x: nx, y: ny };
}

/** A free spot near the Coral Heart to (re)spawn on. */
export function spawnPoint(map, i = 0) {
  const { x: hx, y: hy } = map.heart;
  for (let r = 1.6; r < 6; r += 0.5) {
    for (let k = 0; k < 12; k++) {
      const a = (i * 1.7 + k * 0.52 + r) % (Math.PI * 2);
      const x = hx + 0.5 + Math.cos(a) * r, y = hy + 0.5 + Math.sin(a) * r;
      const t = tileAt(map, Math.floor(x), Math.floor(y));
      if ((t === TILE.SAND || t === TILE.PATH) && !solid(map, x, y)) return { x, y };
    }
  }
  return { x: map.w / 2, y: map.h / 2 };
}

/**
 * Distance from a 3D ray to a point, and how far along the ray it is.
 * Ray from (ox, oh, oy) — tile x, height, tile y — along yaw/pitch (yaw 0 = +y / "south",
 * increasing toward +x; pitch > 0 looks up).
 */
export function aimDir(yaw, pitch) {
  const c = Math.cos(pitch);
  return { x: Math.sin(yaw) * c, h: Math.sin(pitch), y: Math.cos(yaw) * c };
}
export function rayPoint(ox, oh, oy, d, px, ph, py) {
  const vx = px - ox, vh = ph - oh, vy = py - oy;
  const t = vx * d.x + vh * d.h + vy * d.y;
  const cx = ox + d.x * t - px, ch = oh + d.h * t - ph, cy = oy + d.y * t - py;
  return { t, dist: Math.sqrt(cx * cx + ch * ch + cy * cy) };
}
/** Height of an enemy's body center (tiles), shared so client hit tests and server checks agree. */
export const enemyCenterH = (size) => size * 0.9 + 0.1;
