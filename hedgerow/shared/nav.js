// Walkable grid built from the map's boxes (all storeys), and shortest-path fields over it.
// Built once per map, on the server only, as if every gate stood open.
import { BED_Y, MAP } from './map.js';
import { overlaps, floorUnder, setGates } from './physics.js';
import { PLAYER } from './constants.js';

const C = 0.5;
const H = 1.8;
const NR = PLAYER.r + 0.09; // a little wider than a body, so nobody scrapes along stair sides and door posts

const navs = new Map();
export function getNav() {
  if (!navs.has(MAP)) { setGates(-1); navs.set(MAP, build(MAP)); setGates(0); }
  return navs.get(MAP);
}

function build({ BOUNDS, SPAWNS, boxes, decor }) {
  const GX = Math.round((BOUNDS.x * 2) / C), GZ = Math.round((BOUNDS.z * 2) / C);
  const cx = (i) => -BOUNDS.x + (i + 0.5) * C, cz = (j) => -BOUNDS.z + (j + 0.5) * C;
  const cells = Array.from({ length: GX * GZ }, () => []); // cell -> node ids
  const X = [], Y = [], Z = [], CI = [];
  const r = NR;
  const cand = Array.from({ length: GX * GZ }, () => new Set());
  for (const b of boxes) {
    if (b.y1 > 7) continue;
    const i0 = Math.max(0, Math.floor((b.x0 - r + BOUNDS.x) / C - 0.5)), i1 = Math.min(GX - 1, Math.ceil((b.x1 + r + BOUNDS.x) / C));
    const j0 = Math.max(0, Math.floor((b.z0 - r + BOUNDS.z) / C - 0.5)), j1 = Math.min(GZ - 1, Math.ceil((b.z1 + r + BOUNDS.z) / C));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cand[j * GX + i].add(b.y1);
  }
  for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) {
    const c = j * GX + i;
    for (const y of cand[c]) {
      if (overlaps(cx(i), y, cz(j), H, NR) || Math.abs(floorUnder(cx(i), y, cz(j), NR) - y) > 1e-3) continue;
      cells[c].push(X.length);
      X.push(cx(i)); Y.push(y); Z.push(cz(j)); CI.push(c);
    }
  }
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  /** Can a body walk from node a to the column at (i,j)? Returns the node there or -1. */
  const link = (a, i, j) => {
    if (i < 0 || j < 0 || i >= GX || j >= GZ) return -1;
    let best = -1;
    for (const b of cells[j * GX + i]) {
      const dy = Y[b] - Y[a];
      if (dy > 0.85 || dy < -1.7) continue;
      const mx = (X[a] + X[b]) / 2, mz = (Z[a] + Z[b]) / 2;
      if (dy > PLAYER.step) { // stairs: there must be a step in between
        const m = floorUnder(mx, Y[a] + PLAYER.step, mz, NR);
        if (m - Y[a] > PLAYER.step || Y[b] - m > PLAYER.step || overlaps(mx, m, mz, H, NR)) continue;
      } else if (overlaps(mx, Math.max(Y[a], Y[b]), mz, H, NR)) continue;
      if (best < 0 || Y[b] > Y[best]) best = b;
    }
    return best;
  };
  const n0 = X.length;
  const out = new Int32Array(n0 * 8).fill(-1);
  for (let a = 0; a < n0; a++) {
    const i = CI[a] % GX, j = (CI[a] / GX) | 0;
    for (let k = 0; k < 4; k++) out[a * 8 + k] = link(a, i + DIRS[k][0], j + DIRS[k][1]);
    for (let k = 4; k < 8; k++) {
      const [dx, dz] = DIRS[k];
      const p = out[a * 8 + (dx > 0 ? 0 : 1)], q = out[a * 8 + (dz > 0 ? 2 : 3)];
      if (p < 0 || q < 0 || Math.abs(Y[p] - Y[a]) > 0.3 || Math.abs(Y[q] - Y[a]) > 0.3) continue;
      const b = link(a, i + dx, j + dz);
      if (b >= 0 && Math.abs(Y[b] - Y[a]) <= 0.3) out[a * 8 + k] = b;
    }
  }
  const inc = Array.from({ length: n0 }, () => []); // reverse links
  for (let a = 0; a < n0; a++) for (let k = 0; k < 8; k++) if (out[a * 8 + k] >= 0) inc[out[a * 8 + k]].push(a, k < 4 ? 5 : 7);

  /**
   * Node nearest to a point, preferring its own storey. Floors too high to step up to only count when there is nothing
   * else: at the foot of the canal wall the closest cell is the quay overhead. ok: only nodes marked in this array.
   */
  function nodeAt(x, y, z, ok = null) {
    const i = Math.floor((x + BOUNDS.x) / C), j = Math.floor((z + BOUNDS.z) / C);
    let best = -1, bd = Infinity, over = -1, od = Infinity;
    for (let ring = 0; ring <= 3 && best < 0; ring++) {
      for (let jj = j - ring; jj <= j + ring; jj++) for (let ii = i - ring; ii <= i + ring; ii++) {
        if (ii < 0 || jj < 0 || ii >= GX || jj >= GZ) continue;
        for (const n of cells[jj * GX + ii]) {
          if (ok && !ok[n]) continue;
          const d = (X[n] - x) ** 2 + (Z[n] - z) ** 2 + (Y[n] - y) ** 2 * 6;
          if (Math.abs(Y[n] - y) >= 1.6) continue;
          if (Y[n] - y > PLAYER.step + 0.03) { if (d < od) { od = d; over = n; } } else if (d < bd) { bd = d; best = n; }
        }
      }
    }
    return best < 0 ? over : best;
  }

  /** Distance (in tenths of a metre) from every node to the nearest target node. */
  function field(targets) {
    const dist = new Uint16Array(n0).fill(65535);
    const buckets = Array.from({ length: 8 }, () => []);
    let left = 0;
    for (const t of targets) if (t >= 0) { dist[t] = 0; buckets[0].push(t); left++; }
    for (let d = 0; left > 0 && d < 65000; d++) {
      const q = buckets[d & 7];
      for (let i = 0; i < q.length; i++) {
        const b = q[i];
        left--;
        if (dist[b] !== d) continue;
        const l = inc[b];
        for (let k = 0; k < l.length; k += 2) {
          const nd = d + l[k + 1];
          if (nd < dist[l[k]]) { dist[l[k]] = nd; buckets[nd & 7].push(l[k]); left++; }
        }
      }
      q.length = 0;
    }
    return dist;
  }

  /** The node `steps` ahead of node a on the way down a field. */
  function ahead(dist, a, steps) {
    let cur = a;
    for (let s = 0; s < steps; s++) {
      let best = -1, bd = dist[cur];
      for (let k = 0; k < 8; k++) {
        const b = out[cur * 8 + k];
        if (b >= 0 && dist[b] < bd) { bd = dist[b]; best = b; }
      }
      if (best < 0) break;
      // don't cut corners: steer node by node where the floor changes or something is in the way
      if (s > 0 && (Math.abs(Y[best] - Y[a]) > 0.05 || overlaps((X[best] + X[a]) / 2, Y[a], (Z[best] + Z[a]) / 2, H))) break;
      cur = best;
    }
    return cur;
  }

  /** Marks everything that can be walked to from these nodes. */
  const spread = (todo) => {
    const on = new Uint8Array(n0);
    for (const n of todo) on[n] = 1;
    while (todo.length) { const a = todo.pop(); for (let k = 0; k < 8; k++) { const b = out[a * 8 + k]; if (b >= 0 && !on[b]) { on[b] = 1; todo.push(b); } } }
    return on;
  };
  // Landmarks bots wander between, spread evenly over everything both teams can walk to and back from.
  const first = SPAWNS.team[0][0] || SPAWNS.night[0], yard = nodeAt(first.x, 0, first.z), home = field([yard]), there = spread([yard]);
  const marks = [];
  for (let a = 0; a < n0; a += 7) {
    if (home[a] === 65535 || !there[a] || Y[a] < -0.1 || Math.abs(X[a]) > BOUNDS.x - 2 || (Y[a] > 0.1 && Y[a] < 2.9)) continue;
    if (marks.every((m) => (X[m] - X[a]) ** 2 + (Z[m] - Z[a]) ** 2 + (Y[m] - Y[a]) ** 2 * 9 > 64)) marks.push(a);
  }
  // Upstairs windows a rifle can be fired from: the node behind each, and the way it faces.
  const posts = [];
  for (const d of decor) {
    if (d.type !== 'window' || d.y < 3) continue;
    const ox = -Math.sin(d.rot), oz = -Math.cos(d.rot), n = nodeAt(d.x - ox * 0.9, 3, d.z - oz * 0.9);
    if (n >= 0 && there[n] && home[n] < 65535 && Math.hypot(X[n] - d.x, Z[n] - d.z) < 1.6) posts.push({ n, yaw: Math.atan2(-ox, -oz) });
  }
  const markFields = new Map();
  const markField = (i) => {
    let f = markFields.get(i);
    if (!f) markFields.set(i, f = field([marks[i]]));
    return f;
  };
  // Everywhere the Drowned can walk to from the canal. Somebody squeezed against a crate is nearest to the top of it.
  const tide = spread(SPAWNS.tide.map((s) => nodeAt(s.x, s.y ?? BED_Y, s.z)).filter((n) => n >= 0));
  return { posts, tide, X, Y, Z, out, n: n0, nodeAt, field, ahead, marks, markField, reach: home };
}
