// Sky visibility for the whole town, on a coarse grid. Each of a couple of dozen directions is swept once
// through the grid (every cell takes its neighbour's visibility, or none if it is solid), which costs a
// fraction of ray casting and gives soft, room-scale occlusion: dark corners, lit doorways, shaded eaves.
import { boxes, BOUNDS } from '@shared/map.js';

const D = 1 / 3, X0 = -BOUNDS.x - 2, Y0 = -1.7, Z0 = -BOUNDS.z - 2;
const NX = Math.ceil((BOUNDS.x * 2 + 4) / D), NY = 34, NZ = Math.ceil((BOUNDS.z * 2 + 4) / D);
const at = (i, j, k) => (k * NY + j) * NX + i;

/** extra: more occluders {x0,y0,z0,x1,y1,z1} (eaves). Returns occ(x,y,z,nx,ny,nz) -> tint. */
export function skyVolume(extra = []) {
  const N = NX * NY * NZ, cover = new Float32Array(N), free = new Uint8Array(N).fill(1);
  for (const b of [...boxes, ...extra]) {
    if (b.m === 'none' || b.m === 'iron') continue;
    const lo = [b.x0 - X0, b.y0 - Y0, b.z0 - Z0].map((v) => v / D), hi = [b.x1 - X0, b.y1 - Y0, b.z1 - Z0].map((v) => v / D), n = [NX, NY, NZ];
    const a = lo.map((v) => Math.max(0, Math.floor(v))), e = hi.map((v, q) => Math.min(n[q] - 1, Math.floor(v)));
    const ov = (q, i) => Math.min(hi[q], i + 1) - Math.max(lo[q], i);
    for (let k = a[2]; k <= e[2]; k++) for (let j = a[1]; j <= e[1]; j++) for (let i = a[0]; i <= e[0]; i++) cover[at(i, j, k)] += ov(0, i) * ov(1, j) * ov(2, k);
  }
  for (let q = 0; q < N; q++) if (cover[q] > 0.27) free[q] = 0;
  // directions: zenith, a steep ring, a low ring
  const dirs = [[0, 1, 0, 1]];
  for (let q = 0; q < 8; q++) { const a = ((q + 0.5) / 8) * Math.PI * 2; dirs.push([Math.cos(a) * 0.6, 0.8, Math.sin(a) * 0.6, 1]); }
  for (let q = 0; q < 10; q++) { const a = ((q + 0.25) / 10) * Math.PI * 2; dirs.push([Math.cos(a) * 0.92, 0.39, Math.sin(a) * 0.92, 0.8]); }
  const sum = [0, 1, 2, 3, 4].map(() => new Float32Array(N)), tot = [0, 0, 0, 0, 0];
  let vis = new Float32Array(N);
  const st = [1, NX, NX * NY], dim = [NX, NY, NZ];
  for (const d of dirs) {
    const ax = Math.abs(d[1]) >= 0.7 ? 1 : Math.abs(d[0]) > Math.abs(d[2]) ? 0 : 2, [p, q] = [0, 1, 2].filter((v) => v !== ax);
    const s = Math.sign(d[ax]), dp = d[p] / Math.abs(d[ax]), dq = d[q] / Math.abs(d[ax]);
    const ip = Math.floor(dp), iq = Math.floor(dq), fp = dp - ip, fq = dq - iq;
    const w00 = (1 - fp) * (1 - fq), w10 = fp * (1 - fq), w01 = (1 - fp) * fq, w11 = fp * fq;
    const na = dim[ax], np = dim[p], nq = dim[q], sa = st[ax], sp = st[p], sq = st[q];
    for (let u = 0; u < na; u++) {
      const a = s > 0 ? na - 1 - u : u, edge = u === 0;
      for (let y = 0; y < nq; y++) {
        const yi = y + iq, inY = yi >= 0 && yi < nq - 1;
        let c = a * sa + y * sq;
        for (let x = 0; x < np; x++, c += sp) {
          if (!free[c]) { vis[c] = 0; continue; }
          const xi = x + ip;
          if (edge || !inY || xi < 0 || xi >= np - 1) { vis[c] = 1; continue; }
          const o = (a + s) * sa + yi * sq + xi * sp;
          vis[c] = vis[o] * w00 + vis[o + sp] * w10 + vis[o + sq] * w01 + vis[o + sp + sq] * w11;
        }
      }
    }
    [[0, 1], [0, -1], [1, 1], [2, 1], [2, -1]].forEach(([k, g], ch) => {
      const w = Math.max(0, d[k] * g) * d[3];
      if (!w) return;
      tot[ch] += w;
      const S = sum[ch];
      for (let c = 0; c < N; c++) S[c] += vis[c] * w;
    });
  }
  for (let ch = 0; ch < 5; ch++) { const S = sum[ch], k = 1 / tot[ch]; for (let c = 0; c < N; c++) S[c] *= k; }
  vis = null;
  const FLOOR = 0.7; // the light grid does room-scale darkness; this is only contact shading
  return (x, y, z, nx, ny, nz) => {
    const gx = (x + nx * 0.3 - X0) / D - 0.5, gy = (y + ny * 0.3 - Y0) / D - 0.5, gz = (z + nz * 0.3 - Z0) / D - 0.5;
    const i = Math.floor(gx), j = Math.floor(gy), k = Math.floor(gz), fx = gx - i, fy = gy - j, fz = gz - k;
    if (i < 0 || j < 0 || k < 0 || i >= NX - 1 || j >= NY - 1 || k >= NZ - 1) return 1;
    const cx = nx > 0 ? sum[0] : sum[1], cz = nz > 0 ? sum[3] : sum[4], cy = sum[2], ax = nx * nx, ay = ny * ny, az = nz * nz;
    let v = 0, w = 0;
    for (let q = 0; q < 8; q++) {
      const a = q & 1, b = (q >> 1) & 1, c = q >> 2, o = at(i + a, j + b, k + c);
      if (!free[o]) continue;
      const g = (a ? fx : 1 - fx) * (b ? fy : 1 - fy) * (c ? fz : 1 - fz) + 1e-4;
      // undersides see only light bounced off the ground
      v += g * (ax * cx[o] + az * cz[o] + ay * (ny > 0 ? cy[o] : 0.3 * (sum[0][o] + sum[1][o]))); w += g;
    }
    if (!w) return 0.55;
    return FLOOR + (1 - FLOOR) * Math.pow(v / w, 0.75);
  };
}
