// Head offset from the hit capsule and planted-foot slip, per kind.  node measure.cjs <vite base url>
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage();
  p.on('pageerror', (e) => console.log('PAGE ERROR', e.stack.slice(0, 400)));
  await p.goto(`${process.argv[2]}/hedgerow/?debug`, { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => window.__game, { timeout: 120000 });
  console.log(await p.evaluate(async () => {
    const url = performance.getEntriesByType('resource').find((r) => /scene\/drowned/.test(r.name)).name, { makeDrownedRig } = await import(url), out = [];
    const SP = [1.7, 4.9, 1.35], SC = [1, 0.9, 1.3], V = __game.camera.position.constructor;
    for (const kd of [0, 1, 2]) for (const act of ['idle', 'walk', 'swing', 'wade']) {
      let mh = 0, my = 0, slip = 0, plant = 0, low = 9, hz = 0;
      for (let n = 0; n < 4; n++) {
        const q = makeDrownedRig(kd), s = SC[kd]; q.root.scale.setScalar(s); let z = 0; const last = {};
        for (let f = 0; f < 240; f++) {
          const dt = 1 / 40, v = act === 'idle' ? 0 : SP[kd] * (act === 'wade' ? 0.5 : 1); z -= v * dt; if (act === 'swing' && f % 60 === 0) q.swing = 1;
          q.pose({ x: 0, y: act === 'wade' ? -1.2 : 0, z, yaw: 0, hp: 9 }, dt); q.root.updateMatrixWorld(true); if (f < 80) continue;
          const h = new V(0, 0.07, -0.05).applyMatrix4(q.b.head.matrixWorld); mh = Math.max(mh, Math.hypot(h.x, h.z - z)); my = Math.max(my, Math.abs(h.y - q.root.position.y - 1.665 * s)); hz = q.at.hips.z;
          for (const e of ['L', 'R']) { const a = new V().setFromMatrixPosition(q.b[`foot${e}`].matrixWorld), g = q.feet[e], down = g.pitch === 0 && g.p.y < q.k.foot + 0.004; low = Math.min(low, a.y - q.root.position.y); if (down && last[e]) { slip += Math.hypot(a.x - last[e].x, a.z - last[e].z); plant += v * dt; } last[e] = down ? a : null; }
        }
        q.dispose();
      }
      out.push(`${['wader', 'eel', 'barge'][kd]} ${act}: head off ${(mh * 100).toFixed(1)} cm sideways, ${(my * 100).toFixed(1)} cm up/down; planted slip ${plant ? (100 * slip / plant).toFixed(0) : '-'}% of travel; lowest ankle ${(low * 100).toFixed(1)} cm; hips z ${(hz * 100).toFixed(0)} cm`);
    }
    return out.join('\n');
  }));
  await b.close();
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
