// Headless check of the town: winding, triangle counts by material, and cost per view.
//   node hedgerow/art/town/check.mjs   (from the repo root)
import { createServer } from 'vite';
const root = process.cwd();
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }), createElement: () => ({ getContext: () => new Proxy({}, { get: (t, p) => p in t ? t[p] : p === 'measureText' ? () => ({ width: 10 }) : p.startsWith?.('create') ? () => ({ addColorStop() {} }) : () => {}, set: (t, p, v) => ((t[p] = v), true) }) }) };
const s = await createServer({ configFile: root + '/hedgerow/vite.config.js', server: { middlewareMode: true, ws: false }, logLevel: 'error' });
const { buildTown } = await s.ssrLoadModule('/src/scene/town.js');
let t = performance.now(); const g = buildTown(); console.log('ms', Math.round(performance.now() - t), g.userData);
const by = {}; let bad = 0, nan = 0;
for (const m of g.children) {
  const n = ((m.geometry.index?.count ?? 3) / 3) * (m.count || 1); const key = m.count ? m.name : m.name; by[key] = (by[key] || 0) + n;
  const p = m.geometry.attributes.position, q = m.geometry.attributes.normal, ix = m.geometry.index?.array ?? []; let b = 0;
  for (let i = 0; i < ix.length; i += 3) { const [a, c, d] = [ix[i], ix[i + 1], ix[i + 2]]; const u = [0, 1, 2].map((k) => p.array[c * 3 + k] - p.array[a * 3 + k]), v = [0, 1, 2].map((k) => p.array[d * 3 + k] - p.array[a * 3 + k]); const N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const L = Math.hypot(...N); if (Number.isNaN(L)) nan++; if (L < 1e-8) continue; const dot = [0, 1, 2].reduce((s, k) => s + N[k] / L * (q.array[a * 4 + k] + q.array[c * 4 + k] + q.array[d * 4 + k]), 0); if (dot < -20) b++; }
  if (b) console.log('flipped', m.name, b, 'of', ix.length / 3); bad += b;
}
console.log(Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => k + ' ' + Math.round(v)).join('\n')); console.log({ bad, nan });
const T = await import('three'); const views = { street: [-34, 1.6, 2.5, -1.57, 0], canal: [-13.5, 1.6, 12, -0.9, -0.05], square: [-13, 1.6, 21, -1, 0], chapel: [0, 1.6, -3, -0.6, 0.12], inside: [-18, 1.6, -3, 0.9, 0], mill: [-12.6, 1.6, -18.5, 0.25, 0.1] };
let bytes = 0; for (const m of g.children) for (const a of [...Object.values(m.geometry.attributes), m.geometry.index]) bytes += a.array.byteLength;
console.log('geometry MB', (bytes / 1e6).toFixed(1));
const count = (at, f) => { let calls = 0, tris = 0, draws = 0; const by = {}; for (const m of g.children) { if (!at && !m.castShadow) continue; let n = 0; for (const c of m.chunks) if (m.wants(c, at) && (!f || f.intersectsSphere(c.sphere))) { n += c.tris; draws += c.draws.length; } if (n) calls++; tris += n; by[m.name] = n; } return { calls, draws, tris, by }; };
for (const [n, v] of Object.entries(views)) {
  const c = new T.PerspectiveCamera(70, 16 / 9, 0.06, 220); c.position.set(...v.slice(0, 3)); c.rotation.set(v[4], v[3], 0, 'YXZ'); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
  const { by, ...r } = count(c.position, new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)));
  console.log(n, JSON.stringify(r)); if (n === 'canal') console.log('  ', Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 12).map((e) => e.join(' ')).join(', '));
}
const { by: _, ...sh } = count(null); console.log('whole-town shadow map', JSON.stringify(sh));
await s.close(); process.exit(0);
