// Movement, collision, eyes, hitboxes and ray casts. Runs on the server (bots, the Drowned,
// checking humans and shots) and on the client (your own body, camera, effects).
import { onMap, WATER_Y } from './map.js';
import { PLAYER, STANCES, PRONE, CROUCH, STAND } from './constants.js';

// broad phase: 4 m columns
const CELL = 4, OFF = 72, W = 36;
const cellOf = (v) => Math.max(0, Math.min(W - 1, Math.floor((v + OFF) / CELL)));
let N, B, grid, gates, open; // of the map in play
const known = new Map();
onMap((map) => {
  let k = known.get(map);
  if (!k) {
    const { boxes } = map, n = boxes.length, b6 = new Float64Array(n * 6), g = Array.from({ length: W * W }, () => []);
    boxes.forEach((b, i) => {
      b6.set([b.x0, b.y0, b.z0, b.x1, b.y1, b.z1], i * 6);
      for (let cx = cellOf(b.x0); cx <= cellOf(b.x1); cx++) for (let cz = cellOf(b.z0); cz <= cellOf(b.z1); cz++) g[cz * W + cx].push(i);
    });
    known.set(map, k = { n, b6, g, open: null, gates: boxes.map((b, i) => [i, b]).filter(([, b]) => b.gate !== undefined) });
  }
  ({ n: N, b6: B, g: grid, gates } = k); open = k;
});
/**
 * Gates: boxes marked { gate: n } are there only while gate n is shut, or, with { lowered: true }, only once it is open
 * (a drawbridge). mask: bit n set = gate n is open. A box that isn't there is moved far below the world.
 */
export function setGates(mask) {
  if (open.open === mask) return;
  open.open = mask;
  for (const [i, b] of gates) {
    const there = !!(mask >> b.gate & 1) === !!b.lowered;
    B[i * 6 + 1] = there ? b.y0 : -999; B[i * 6 + 4] = there ? b.y1 : -999;
  }
}

const EPS = 1e-4;
/** Does a body (square of half-width r, feet at y, height h) overlap anything? `top` = highest top it overlaps. */
export const hit = { top: 0 };
export function overlaps(x, y, z, h, r = PLAYER.r) {
  let found = false;
  hit.top = -Infinity;
  const cx0 = cellOf(x - r), cx1 = cellOf(x + r), cz0 = cellOf(z - r), cz1 = cellOf(z + r);
  for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
    for (const i of grid[cz * W + cx]) {
      const o = i * 6;
      if (x + r > B[o] + EPS && x - r < B[o + 3] - EPS && z + r > B[o + 2] + EPS && z - r < B[o + 5] - EPS && y + h > B[o + 1] + EPS && y < B[o + 4] - EPS) {
        found = true;
        if (B[o + 4] > hit.top) hit.top = B[o + 4];
      }
    }
  }
  return found;
}
/** Highest surface under a body's footprint at or below y (+eps). */
export function floorUnder(x, y, z, r = PLAYER.r) {
  let best = -Infinity;
  const cx0 = cellOf(x - r), cx1 = cellOf(x + r), cz0 = cellOf(z - r), cz1 = cellOf(z + r);
  for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
    for (const i of grid[cz * W + cx]) {
      const o = i * 6;
      if (x + r > B[o] + EPS && x - r < B[o + 3] - EPS && z + r > B[o + 2] + EPS && z - r < B[o + 5] - EPS && B[o + 4] <= y + EPS && B[o + 4] > best) best = B[o + 4];
    }
  }
  return best;
}

// ---------------------------------------------------------------- bodies
export function makeBody(x = 0, y = 0, z = 0, yaw = 0) {
  return { x, y, z, vx: 0, vy: 0, vz: 0, yaw, pitch: 0, stance: STAND, eyeH: STANCES[0].eye, lean: 0, ground: true, air: false, moving: false };
}
export const inWater = (b) => b.y < WATER_Y - 0.3;
/** Water deep enough to hide someone lying down: nobody may go prone here. */
export const tooDeep = (y) => y < WATER_Y - 0.15;

/** Change stance if there's headroom, and if it wouldn't put you under water. */
export function setStance(b, s) {
  if (s === b.stance) return true;
  if (s === PRONE && tooDeep(b.y)) return false;
  if (STANCES[s].h > STANCES[b.stance].h && overlaps(b.x, b.y, b.z, STANCES[s].h)) return false;
  b.stance = s;
  return true;
}

function slide(b, dx, dz, h) {
  const nx = b.x + dx, nz = b.z + dz;
  if (!overlaps(nx, b.y, nz, h)) { b.x = nx; b.z = nz; return true; }
  const top = hit.top;
  if (b.ground && top - b.y <= PLAYER.step && !overlaps(nx, top, nz, h)) { b.x = nx; b.z = nz; b.y = top; return true; }
  return false;
}

/**
 * Advance a body. wish: { x, z } world direction (length 0..1), speed: m/s, jump: bool, lean: -1..1 target.
 */
export function stepBody(b, wish, speed, jump, lean, dt) {
  if (b.stance === PRONE && tooDeep(b.y)) setStance(b, CROUCH); // crawled or fell in
  const h = STANCES[b.stance].h;
  if (inWater(b)) speed *= PLAYER.wade;
  const k = Math.min(1, (b.ground ? PLAYER.accel : PLAYER.airAccel) * dt);
  b.vx += (wish.x * speed - b.vx) * k;
  b.vz += (wish.z * speed - b.vz) * k;
  const was = b.ground;
  if (jump && b.ground) { b.vy = PLAYER.jump; b.ground = false; }
  b.vy = Math.max(-30, b.vy - PLAYER.gravity * dt);

  if (!slide(b, b.vx * dt, 0, h)) b.vx = 0;
  if (!slide(b, 0, b.vz * dt, h)) b.vz = 0;

  let ny = b.y + b.vy * dt;
  if (b.vy <= 0) {
    const f = floorUnder(b.x, b.y, b.z);
    // stick to stairs and kerbs on the way down
    if (ny <= f || (was && !jump && b.y - f <= PLAYER.step)) { ny = f; b.vy = 0; b.ground = true; } else b.ground = false;
  } else {
    b.ground = false;
    if (overlaps(b.x, ny, b.z, h)) { ny = b.y; b.vy = 0; }
  }
  b.y = ny;
  b.air = !b.ground;
  b.moving = Math.hypot(b.vx, b.vz) > 0.6;
  settle(b, lean, dt);
}
/** Ease eye height and lean towards their targets. */
export function settle(b, lean, dt) {
  const target = STANCES[b.stance].eye;
  b.eyeH += Math.max(-6 * dt, Math.min(6 * dt, target - b.eyeH));
  if (Math.abs(target - b.eyeH) < 0.002) b.eyeH = target;
  b.lean += Math.max(-PLAYER.leanRate * dt, Math.min(PLAYER.leanRate * dt, lean - b.lean));
}

/** Where a body's eyes are, leaned as far as the wall beside it allows. */
export function eyeOf(b, out = {}) {
  const y = b.y + b.eyeH;
  let side = b.lean * PLAYER.lean * (b.stance === PRONE ? 0.7 : 1);
  if (side) {
    const s = Math.sign(side);
    const d = rayWorld(b.x, y, b.z, Math.cos(b.yaw) * s, 0, -Math.sin(b.yaw) * s, Math.abs(side) + 0.18);
    side = s * Math.max(0, Math.min(Math.abs(side), d - 0.18));
  }
  out.x = b.x + Math.cos(b.yaw) * side;
  out.y = y - Math.abs(side / PLAYER.lean) * PLAYER.leanDrop;
  out.z = b.z - Math.sin(b.yaw) * side;
  out.side = side;
  return out;
}

// ---------------------------------------------------------------- rays
export const rayHit = { nx: 0, ny: 0, nz: 0, box: -1 };
/** Distance along a unit ray to the first box, or `max`. Fills rayHit. */
export function rayWorld(ox, oy, oz, dx, dy, dz, max) {
  let best = max, hb = -1, ha = 0;
  const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
  for (let i = 0, o = 0; i < N; i++, o += 6) {
    let t1 = (B[o] - ox) * ix, t2 = (B[o + 3] - ox) * ix;
    let lo = t1 < t2 ? t1 : t2, hi = t1 < t2 ? t2 : t1, a = 0;
    t1 = (B[o + 1] - oy) * iy; t2 = (B[o + 4] - oy) * iy;
    let l = t1 < t2 ? t1 : t2, g = t1 < t2 ? t2 : t1;
    if (l > lo) { lo = l; a = 1; }
    if (g < hi) hi = g;
    if (hi < 0 || lo > hi || lo >= best) continue;
    t1 = (B[o + 2] - oz) * iz; t2 = (B[o + 5] - oz) * iz;
    l = t1 < t2 ? t1 : t2; g = t1 < t2 ? t2 : t1;
    if (l > lo) { lo = l; a = 2; }
    if (g < hi) hi = g;
    if (hi < 0 || lo > hi || lo >= best) continue;
    best = Math.max(0, lo); hb = i; ha = a;
  }
  rayHit.box = hb;
  rayHit.nx = ha === 0 ? -Math.sign(dx) : 0;
  rayHit.ny = ha === 1 ? -Math.sign(dy) : 0;
  rayHit.nz = ha === 2 ? -Math.sign(dz) : 0;
  return best;
}
export function canSee(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz);
  if (d < 0.01) return true;
  return rayWorld(a.x, a.y, a.z, dx / d, dy / d, dz / d, d) >= d - 0.01;
}

/** Ray against a capsule (segment p-q, radius r): distance along the ray or Infinity. */
function rayCapsule(o, d, px, py, pz, qx, qy, qz, r, max) {
  const ux = qx - px, uy = qy - py, uz = qz - pz;
  const wx = o.x - px, wy = o.y - py, wz = o.z - pz;
  const b = d.x * ux + d.y * uy + d.z * uz, c = ux * ux + uy * uy + uz * uz;
  const dd = d.x * wx + d.y * wy + d.z * wz, e = ux * wx + uy * wy + uz * wz;
  const den = c - b * b;
  let s = den > 1e-8 ? (e - b * dd) / den : 0;
  if (c < 1e-8) s = 0;
  s = Math.max(0, Math.min(1, s));
  const t = b * s - dd;
  if (t < 0 || t > max) return Infinity;
  const ex = wx + d.x * t - ux * s, ey = wy + d.y * t - uy * s, ez = wz + d.z * t - uz * s;
  const q = ex * ex + ey * ey + ez * ez;
  return q <= r * r ? Math.max(0, t - Math.sqrt(r * r - q)) : Infinity;
}

/** What a ray hits on a body: { t, head } or null. `pose` needs x y z yaw stance eyeH lean. */
export function rayBody(o, d, pose, max, scale = 1) {
  const e = eyeOf(pose);
  if (scale !== 1) e.y = pose.y + pose.eyeH * scale;
  const head = rayCapsule(o, d, e.x, e.y - 0.02, e.z, e.x, e.y + 0.07, e.z, 0.16 * scale, max);
  let body;
  if (pose.stance === PRONE) {
    const bx = Math.sin(pose.yaw), bz = Math.cos(pose.yaw);
    body = rayCapsule(o, d, e.x + bx * 0.3, pose.y + 0.26, e.z + bz * 0.3, pose.x + bx * 1.45, pose.y + 0.16, pose.z + bz * 1.45, 0.24, max);
  } else {
    const hip = pose.y + pose.eyeH * scale * 0.52;
    body = Math.min(
      rayCapsule(o, d, e.x, e.y - 0.36 * scale, e.z, pose.x, hip, pose.z, 0.27 * scale, max),
      rayCapsule(o, d, pose.x, hip, pose.z, pose.x, pose.y + 0.15, pose.z, 0.2 * scale, max),
    );
  }
  if (head === Infinity && body === Infinity) return null;
  return head <= body + 0.12 ? { t: head, head: true } : { t: body, head: false };
}
