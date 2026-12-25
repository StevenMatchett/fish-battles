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
const T = await import('three'); const views = { street:[-34,1.6,2.5,-1.57,0], canal:[-13.5,1.6,12,-.9,-.05], square:[-13,1.6,21,-1,0], chapel:[0,1.6,-3,-.6,.12], inside:[-18,1.6,-3,.9,0], mill:[-12.6,1.6,-18.5,.25,.1] };
for (const m of g.children) { m.updateMatrixWorld(); m.geometry.computeBoundingSphere(); }
const lead = g.children.find((m) => m.name === 'grass'); let top;
for (const [n, v] of Object.entries(views)) { const c = new T.PerspectiveCamera(70, 16/9, .06, 220); c.position.set(...v.slice(0,3)); c.rotation.set(v[4], v[3], 0, 'YXZ'); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert(); lead.onBeforeRender(0,0,c);
 const f = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); let calls = 0, tris = 0, sc = 0, st = 0; const by = {};
 const size = (m) => (m.geometry.index ? m.geometry.index.count : 3) / 3 * (m.count || 1), nc = {};
 for (const m of g.children) if (m.visible && f.intersectsObject(m)) { calls++; tris += size(m); by[m.name] = (by[m.name] || 0) + size(m); nc[m.name] = (nc[m.name] || 0) + 1; }
 // the shadow pass walks the children in order, and the marks at either end swap the plain meshes in and out
 for (const m of g.children) if (m.visible && m.castShadow) { sc++; st += size(m); m.onBeforeShadow(); }
 console.log(n, JSON.stringify({ calls, tris, shadowCalls: sc, shadowTris: st })); if (n === 'street') { top = by; console.log('  calls:', Object.entries(nc).sort((a, b) => b[1] - a[1]).slice(0, 26).map((e) => e.join(' ')).join(', ')); } }
console.log(Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 14).map((e) => e.join(' ')).join(', '));
await s.close(); process.exit(0);